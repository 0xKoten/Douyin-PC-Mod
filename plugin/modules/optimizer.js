'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { NODE_STATS_PATH } = require('../core/config');

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

function extractHost(rawUrl) {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch (_) {
    return '';
  }
}

/**
 * Adaptive CDN Node Health & Scoring Table.
 * Tracks per-host TTFB, throughput, errors, stalls, and bad-node cooldowns (persisted to disk).
 */
class NodeTracker {
  constructor(statsFilePath = NODE_STATS_PATH) {
    this.statsFilePath = statsFilePath;
    this.nodes = new Map();
    this._saveTimer = null;
    this._load();
  }

  _load() {
    try {
      if (this.statsFilePath && fs.existsSync(this.statsFilePath)) {
        const raw = JSON.parse(fs.readFileSync(this.statsFilePath, 'utf8'));
        if (raw && typeof raw === 'object') {
          for (const [host, stat] of Object.entries(raw)) {
            if (host && stat && typeof stat === 'object') {
              this.nodes.set(host, {
                emaTtfbMs: Number(stat.emaTtfbMs || 180),
                emaSpeedKBps: Number(stat.emaSpeedKBps || 2500),
                successes: Number(stat.successes || 0),
                errors: Number(stat.errors || 0),
                stalls: Number(stat.stalls || 0),
                cooldownUntil: Number(stat.cooldownUntil || 0),
                lastUsed: Number(stat.lastUsed || 0),
              });
            }
          }
        }
      }
    } catch (_) {}
  }

  _scheduleSave() {
    if (!this.statsFilePath || this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.saveNow();
    }, 3000);
  }

  saveNow() {
    if (!this.statsFilePath) return;
    try {
      fs.mkdirSync(path.dirname(this.statsFilePath), { recursive: true });
      const obj = {};
      for (const [k, v] of this.nodes.entries()) obj[k] = v;
      fs.writeFileSync(this.statsFilePath, JSON.stringify(obj, null, 2), 'utf8');
    } catch (_) {}
  }

  _ensure(host) {
    let s = this.nodes.get(host);
    if (!s) {
      s = {
        emaTtfbMs: 180,
        emaSpeedKBps: 2500,
        successes: 0,
        errors: 0,
        stalls: 0,
        cooldownUntil: 0,
        lastUsed: 0,
      };
      this.nodes.set(host, s);
    }
    return s;
  }

  recordSuccess(host, ttfbMs, bytes, durationMs) {
    if (!host) return;
    const s = this._ensure(host);
    const clampedTtfb = Math.max(5, Math.min(10000, Number(ttfbMs || 150)));
    s.emaTtfbMs = s.successes === 0 ? clampedTtfb : s.emaTtfbMs * 0.7 + clampedTtfb * 0.3;

    if (bytes > 8192 && durationMs > 10) {
      const kbps = (bytes / 1024) / (durationMs / 1000);
      s.emaSpeedKBps = s.successes === 0 ? kbps : s.emaSpeedKBps * 0.7 + kbps * 0.3;
    }

    s.successes++;
    s.lastUsed = Date.now();
    // Clear cooldown if it recovered well
    if (s.cooldownUntil && Date.now() >= s.cooldownUntil) {
      s.cooldownUntil = 0;
    }
    this._scheduleSave();
  }

  recordFailure(host, cooldownMin = 30, isStall = false) {
    if (!host) return;
    const s = this._ensure(host);
    if (isStall) s.stalls++;
    else s.errors++;
    s.lastUsed = Date.now();

    // Put host into cooldown if repeated failures/stalls occur
    const badTotal = s.errors + s.stalls;
    const errorRatio = badTotal / Math.max(1, s.successes + badTotal);
    if (isStall || badTotal >= 2 || errorRatio > 0.35) {
      s.cooldownUntil = Date.now() + Math.max(1, Number(cooldownMin || 30)) * 60 * 1000;
    }
    this._scheduleSave();
  }

  isInCooldown(host) {
    const s = this.nodes.get(host);
    return Boolean(s && s.cooldownUntil && Date.now() < s.cooldownUntil);
  }

  score(host) {
    if (!host) return -99999;
    const s = this.nodes.get(host);
    if (!s) return 500; // neutral score for unexplored nodes so they get sampled
    const now = Date.now();
    if (s.cooldownUntil && now < s.cooldownUntil) {
      return -10000 - (s.cooldownUntil - now) / 1000;
    }
    // Lower TTFB and higher speed yield higher score
    const speedScore = Math.min(4000, s.emaSpeedKBps) * 0.25; // up to +1000
    const ttfbPenalty = Math.min(2000, s.emaTtfbMs) * 0.8;    // up to -1600
    const errRate = (s.errors + s.stalls * 1.5) / Math.max(1, s.successes + s.errors + s.stalls);
    const reliabilityPenalty = errRate * 1200;
    return 1000 + speedScore - ttfbPenalty - reliabilityPenalty;
  }

  /**
   * Sorts candidate URLs by node score while prioritizing distinct CDN hosts first
   * so multi-node racing & failover always span different edge nodes.
   */
  sortUrls(urls) {
    if (!Array.isArray(urls) || urls.length <= 1) return Array.isArray(urls) ? urls.slice() : [];
    const scored = urls
      .filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u))
      .map((url, idx) => {
        const host = extractHost(url);
        return { url, host, score: this.score(host), idx };
      });

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.idx - b.idx;
    });

    // Put one best URL per unique host first, then remaining duplicates
    const seenHosts = new Set();
    const primary = [];
    const secondary = [];
    for (const item of scored) {
      if (!seenHosts.has(item.host)) {
        seenHosts.add(item.host);
        primary.push(item.url);
      } else {
        secondary.push(item.url);
      }
    }
    return primary.concat(secondary);
  }

  getSummary() {
    const now = Date.now();
    const list = [];
    for (const [host, s] of this.nodes.entries()) {
      const inCooldown = Boolean(s.cooldownUntil && now < s.cooldownUntil);
      list.push({
        host,
        ttfbMs: Math.round(s.emaTtfbMs),
        speedKBps: Math.round(s.emaSpeedKBps),
        successes: s.successes,
        errors: s.errors,
        stalls: s.stalls,
        inCooldown,
        cooldownRemainMin: inCooldown ? Math.ceil((s.cooldownUntil - now) / 60000) : 0,
        score: Math.round(this.score(host)),
      });
    }
    list.sort((a, b) => b.score - a.score);
    return list;
  }

  clearAll() {
    this.nodes.clear();
    this.saveNow();
  }
}

/**
 * Local Multi-Node Chunked Streaming Proxy (127.0.0.1:<ephemeral-port>).
 * - Splits videos into fixed-size Range chunks (default 1MB)
 * - Races multiple CDN nodes with hedged requests (cancel slower node once winner responds)
 * - Downloads ahead in parallel across distinct CDN hosts (true multi-node loading!)
 * - Serves Range 206 requests out of bounded LRU RAM cache with 0ms latency on cache hits
 */
class MultiNodeProxyServer {
  constructor({ configStore, nodeTracker, onMetrics }) {
    this.configStore = configStore;
    this.nodeTracker = nodeTracker;
    this.onMetrics = onMetrics || (() => {});

    this.server = null;
    this.port = 0;
    this.ready = false;

    this.httpAgent = new http.Agent({ keepAlive: true, keepAliveMsecs: 15000, maxSockets: 40, maxFreeSockets: 16 });
    this.httpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: 15000, maxSockets: 40, maxFreeSockets: 16 });

    // videoKey -> { awemeId, urls, totalLength, contentType, lastAccess }
    this.registry = new Map();
    // `${videoKey}:${chunkIdx}` -> { buffer, totalLength, contentType, host, size }
    this.chunkCache = new Map();
    this.cacheBytes = 0;
    // `${videoKey}:${chunkIdx}` -> Promise<chunkObj>
    this.inFlight = new Map();

    this.metrics = {
      cacheHits: 0,
      cacheMisses: 0,
      racedWins: 0,
      prefetchedChunks: 0,
      lastHost: '',
      lastTtfbMs: 0,
      lastHit: false,
    };
  }

  start() {
    if (this.server) return Promise.resolve(this.port);
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this._handleRequest(req, res).catch((err) => {
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
          }
          try { res.end('Proxy error: ' + err.message); } catch (_) {}
        });
      });

      this.server.on('error', (err) => {
        this.ready = false;
        reject(err);
      });

      this.server.listen(0, '127.0.0.1', () => {
        const addr = this.server.address();
        this.port = addr && addr.port ? addr.port : 0;
        this.ready = this.port > 0;
        resolve(this.port);
      });
    });
  }

  stop() {
    this.ready = false;
    if (this.server) {
      try { this.server.close(); } catch (_) {}
      this.server = null;
    }
    this.httpAgent.destroy();
    this.httpsAgent.destroy();
    this.clearCache();
  }

  clearCache() {
    this.chunkCache.clear();
    this.cacheBytes = 0;
    this.inFlight.clear();
  }

  _getChunkSize() {
    const kb = Number(this.configStore.get().optimizer?.chunkSizeKB || 1024);
    return Math.max(256, Math.min(4096, kb)) * 1024;
  }

  _getMaxCacheBytes() {
    const mb = Number(this.configStore.get().optimizer?.ramCacheMB || 192);
    return Math.max(32, Math.min(1024, mb)) * 1024 * 1024;
  }

  isOwnProxyUrl(u) {
    if (typeof u !== 'string') return false;
    if (u.includes('dmod_id=')) return true;
    if (this.port && u.startsWith(`http://127.0.0.1:${this.port}/`)) return true;
    return false;
  }

  registerVideo(awemeId, urls) {
    const cleanUrls = (urls || []).filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u) && !this.isOwnProxyUrl(u));
    if (cleanUrls.length === 0) return null;
    const key = crypto
      .createHash('sha1')
      .update(String(awemeId || '') + '|' + cleanUrls[0].split('?')[0])
      .digest('hex')
      .slice(0, 16);

    const existing = this.registry.get(key);
    if (existing) {
      existing.urls = cleanUrls;
      existing.lastAccess = Date.now();
    } else {
      this.registry.set(key, {
        key,
        awemeId: String(awemeId || ''),
        urls: cleanUrls,
        totalLength: 0,
        contentType: 'video/mp4',
        lastAccess: Date.now(),
      });
      if (this.registry.size > 600) {
        const oldestKey = this.registry.keys().next().value;
        this.registry.delete(oldestKey);
      }
    }
    return key;
  }

  buildProxyUrl(key, awemeId) {
    if (!this.ready || !this.port || !key) return null;
    return `http://127.0.0.1:${this.port}/v?k=${encodeURIComponent(key)}&dmod_id=${encodeURIComponent(awemeId || '')}`;
  }

  _putCache(cacheKey, chunkObj) {
    if (this.chunkCache.has(cacheKey)) {
      const old = this.chunkCache.get(cacheKey);
      this.cacheBytes -= old.size;
      this.chunkCache.delete(cacheKey);
    }
    this.chunkCache.set(cacheKey, chunkObj);
    this.cacheBytes += chunkObj.size;

    const limit = this._getMaxCacheBytes();
    while (this.cacheBytes > limit && this.chunkCache.size > 1) {
      const oldestKey = this.chunkCache.keys().next().value;
      const oldest = this.chunkCache.get(oldestKey);
      this.chunkCache.delete(oldestKey);
      if (oldest) this.cacheBytes -= oldest.size;
    }
  }

  _getCache(cacheKey) {
    const val = this.chunkCache.get(cacheKey);
    if (!val) return null;
    // Refresh LRU order
    this.chunkCache.delete(cacheKey);
    this.chunkCache.set(cacheKey, val);
    return val;
  }

  _fetchSingleRange(url, start, end, signalObj, redirects = 3) {
    return new Promise((resolve, reject) => {
      if (signalObj.aborted) return reject(new Error('Aborted'));
      let parsed;
      try {
        parsed = new URL(url);
      } catch (e) {
        return reject(e);
      }

      const host = parsed.hostname.toLowerCase();
      const client = parsed.protocol === 'http:' ? http : https;
      const agent = parsed.protocol === 'http:' ? this.httpAgent : this.httpsAgent;
      const t0 = Date.now();
      let settled = false;

      const req = client.request(
        parsed,
        {
          method: 'GET',
          agent,
          headers: {
            'User-Agent': DEFAULT_UA,
            Referer: 'https://www.douyin.com/',
            Range: `bytes=${start}-${end}`,
            Accept: '*/*',
            Connection: 'keep-alive',
          },
          timeout: 12000,
        },
        (res) => {
          const ttfb = Date.now() - t0;

          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
            res.resume();
            const nextUrl = new URL(res.headers.location, parsed).toString();
            return this._fetchSingleRange(nextUrl, start, end, signalObj, redirects - 1).then(resolve, reject);
          }

          if (res.statusCode !== 206 && res.statusCode !== 200) {
            res.resume();
            this.nodeTracker.recordFailure(host, this.configStore.get().optimizer?.nodeCooldownMin, false);
            return reject(new Error(`HTTP ${res.statusCode} from ${host}`));
          }

          let totalLength = 0;
          const cr = res.headers['content-range'];
          if (cr) {
            const m = cr.match(/\/(\d+)$/);
            if (m) totalLength = Number(m[1]);
          } else if (res.statusCode === 200 && res.headers['content-length']) {
            totalLength = Number(res.headers['content-length']);
          }

          const contentType = res.headers['content-type'] || 'video/mp4';
          const parts = [];
          let len = 0;

          res.on('data', (d) => {
            if (signalObj.aborted) {
              req.destroy();
              return;
            }
            parts.push(d);
            len += d.length;
          });

          res.on('end', () => {
            if (settled) return;
            settled = true;
            if (signalObj.aborted) return reject(new Error('Aborted'));
            const totalDuration = Date.now() - t0;
            let buffer = Buffer.concat(parts, len);
            // If upstream returned 200 (full file ignoring Range), slice requested window
            if (res.statusCode === 200 && start > 0) {
              buffer = buffer.subarray(start, Math.min(buffer.length, end + 1));
            } else if (res.statusCode === 200 && buffer.length > end - start + 1) {
              buffer = buffer.subarray(0, end - start + 1);
            }
            this.nodeTracker.recordSuccess(host, ttfb, buffer.length, totalDuration);
            resolve({
              buffer,
              totalLength,
              contentType,
              host,
              ttfbMs: ttfb,
              size: buffer.length,
            });
          });

          res.on('error', (err) => {
            if (settled) return;
            settled = true;
            this.nodeTracker.recordFailure(host, this.configStore.get().optimizer?.nodeCooldownMin, false);
            reject(err);
          });
        }
      );

      signalObj.onAbort.push(() => {
        try { req.destroy(); } catch (_) {}
      });

      req.on('timeout', () => {
        this.nodeTracker.recordFailure(host, this.configStore.get().optimizer?.nodeCooldownMin, true);
        req.destroy(new Error(`Timeout from ${host}`));
      });

      req.on('error', (err) => {
        if (settled) return;
        settled = true;
        if (!signalObj.aborted) {
          this.nodeTracker.recordFailure(host, this.configStore.get().optimizer?.nodeCooldownMin, false);
        }
        reject(err);
      });

      req.end();
    });
  }

  /**
   * Fetches chunkIdx using multi-node host rotation + hedged racing across distinct CDN nodes.
   */
  async fetchChunk(videoKey, chunkIdx, isPrefetch = false) {
    const entry = this.registry.get(videoKey);
    if (!entry) throw new Error('Video not registered');

    const cacheKey = `${videoKey}:${chunkIdx}`;
    const cached = this._getCache(cacheKey);
    if (cached) {
      if (!isPrefetch) {
        this.metrics.cacheHits++;
        this.metrics.lastHost = cached.host;
        this.metrics.lastHit = true;
        this.onMetrics(this.metrics);
      }
      return cached;
    }

    if (this.inFlight.has(cacheKey)) {
      return this.inFlight.get(cacheKey);
    }

    if (!isPrefetch) this.metrics.cacheMisses++;

    const chunkSize = this._getChunkSize();
    const start = chunkIdx * chunkSize;
    const end =
      entry.totalLength > 0
        ? Math.min(entry.totalLength - 1, start + chunkSize - 1)
        : start + chunkSize - 1;

    if (entry.totalLength > 0 && start >= entry.totalLength) {
      return { buffer: Buffer.alloc(0), totalLength: entry.totalLength, contentType: entry.contentType, host: '', size: 0 };
    }

    const opt = this.configStore.get().optimizer || {};
    const sorted = this.nodeTracker.sortUrls(entry.urls);
    if (sorted.length === 0) throw new Error('No upstream URLs');

    // Rotate starting node across distinct healthy hosts for parallel chunk multi-node striping!
    const healthyCount = Math.max(1, Math.min(sorted.length, Number(opt.parallelChunks || 3)));
    const primaryIdx = chunkIdx % healthyCount;
    const orderedCandidates = [
      sorted[primaryIdx],
      ...sorted.filter((_, idx) => idx !== primaryIdx),
    ];

    const promise = (async () => {
      const useRace = Boolean(opt.multiNodeRace && orderedCandidates.length >= 2);
      const hedgeDelayMs = Math.max(80, Math.min(2000, Number(opt.hedgeDelayMs || 320)));

      if (!useRace) {
        let lastErr;
        for (const u of orderedCandidates) {
          const sig = { aborted: false, onAbort: [] };
          try {
            const res = await this._fetchSingleRange(u, start, end, sig);
            return this._finalizeChunk(entry, cacheKey, res, isPrefetch);
          } catch (e) {
            lastErr = e;
          }
        }
        throw lastErr || new Error('All CDN nodes failed');
      }

      // Hedged multi-node race: start Node A; if slow > hedgeDelayMs, also launch Node B in parallel!
      const racePair = orderedCandidates.slice(0, 2);
      const fallbackRest = orderedCandidates.slice(2);

      try {
        const res = await new Promise((resolve, reject) => {
          const sigs = racePair.map(() => ({ aborted: false, onAbort: [] }));
          let done = false;
          let failedCount = 0;
          let hedgeTimer = null;
          let lastErr = null;

          const abortOthers = (winnerIdx) => {
            if (hedgeTimer) { clearTimeout(hedgeTimer); hedgeTimer = null; }
            sigs.forEach((s, i) => {
              if (i !== winnerIdx && !s.aborted) {
                s.aborted = true;
                s.onAbort.forEach((fn) => fn());
              }
            });
          };

          const launch = (idx) => {
            this._fetchSingleRange(racePair[idx], start, end, sigs[idx])
              .then((chunk) => {
                if (done) return;
                done = true;
                if (idx > 0) this.metrics.racedWins++;
                abortOthers(idx);
                resolve(chunk);
              })
              .catch((err) => {
                if (done) return;
                lastErr = err;
                failedCount++;
                // If primary fails before hedge timer fires, immediately launch node #2!
                if (idx === 0 && hedgeTimer) {
                  clearTimeout(hedgeTimer);
                  hedgeTimer = null;
                  launch(1);
                } else if (failedCount >= racePair.length) {
                  done = true;
                  reject(lastErr || new Error('Raced nodes failed'));
                }
              });
          };

          launch(0);
          hedgeTimer = setTimeout(() => {
            hedgeTimer = null;
            if (!done) launch(1);
          }, hedgeDelayMs);
        });

        return this._finalizeChunk(entry, cacheKey, res, isPrefetch);
      } catch (raceErr) {
        // Try remaining fallback nodes sequentially
        let lastErr = raceErr;
        for (const u of fallbackRest) {
          const sig = { aborted: false, onAbort: [] };
          try {
            const res = await this._fetchSingleRange(u, start, end, sig);
            return this._finalizeChunk(entry, cacheKey, res, isPrefetch);
          } catch (e) {
            lastErr = e;
          }
        }
        throw lastErr;
      }
    })();

    this.inFlight.set(cacheKey, promise);
    try {
      return await promise;
    } finally {
      this.inFlight.delete(cacheKey);
    }
  }

  _finalizeChunk(entry, cacheKey, res, isPrefetch) {
    if (res.totalLength > 0) entry.totalLength = res.totalLength;
    if (res.contentType) entry.contentType = res.contentType;
    this._putCache(cacheKey, res);
    if (isPrefetch) {
      this.metrics.prefetchedChunks++;
    } else {
      this.metrics.lastHost = res.host;
      this.metrics.lastTtfbMs = res.ttfbMs || 0;
      this.metrics.lastHit = false;
    }
    this.onMetrics(this.metrics);
    return res;
  }

  /**
   * Pre-fetches the first N chunks of a video concurrently across distinct CDN nodes.
   */
  prefetchVideo(videoKey, bytesMB = 3) {
    const entry = this.registry.get(videoKey);
    if (!entry) return;
    const chunkSize = this._getChunkSize();
    const numChunks = Math.max(1, Math.min(6, Math.ceil((bytesMB * 1024 * 1024) / chunkSize)));
    for (let i = 0; i < numChunks; i++) {
      const ck = `${videoKey}:${i}`;
      if (!this.chunkCache.has(ck) && !this.inFlight.has(ck)) {
        this.fetchChunk(videoKey, i, true).catch(() => {});
      }
    }
  }

  /**
   * Triggers parallel look-ahead chunk downloads for the currently streaming video.
   */
  _triggerLookahead(videoKey, currentChunkIdx) {
    const entry = this.registry.get(videoKey);
    if (!entry) return;
    const opt = this.configStore.get().optimizer || {};
    const ahead = Math.max(1, Math.min(4, Number(opt.parallelChunks || 3)));
    const chunkSize = this._getChunkSize();

    for (let offset = 1; offset <= ahead; offset++) {
      const nextIdx = currentChunkIdx + offset;
      if (entry.totalLength > 0 && nextIdx * chunkSize >= entry.totalLength) break;
      const ck = `${videoKey}:${nextIdx}`;
      if (!this.chunkCache.has(ck) && !this.inFlight.has(ck)) {
        this.fetchChunk(videoKey, nextIdx, true).catch(() => {});
      }
    }
  }

  async _handleRequest(req, res) {
    const u = new URL(req.url, `http://127.0.0.1:${this.port}`);

    // CORS preflight / health ping
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range',
      });
      return res.end();
    }

    if (u.pathname === '/ping') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      });
      return res.end(JSON.stringify({ ok: true, port: this.port, cacheBytes: this.cacheBytes }));
    }

    if (u.pathname !== '/v') {
      res.writeHead(404);
      return res.end('Not found');
    }

    const videoKey = u.searchParams.get('k');
    const entry = videoKey ? this.registry.get(videoKey) : null;
    if (!entry) {
      res.writeHead(404, { 'Access-Control-Allow-Origin': '*' });
      return res.end('Unknown video');
    }
    entry.lastAccess = Date.now();

    const chunkSize = this._getChunkSize();
    const rangeHeader = req.headers.range || '';
    let reqStart = 0;
    let reqEnd = -1;

    if (rangeHeader) {
      const m = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (m) {
        reqStart = Number(m[1]);
        reqEnd = m[2] ? Number(m[2]) : -1;
      }
    }

    const firstChunkIdx = Math.floor(reqStart / chunkSize);
    const firstChunk = await this.fetchChunk(videoKey, firstChunkIdx, false);
    const totalLength = entry.totalLength || firstChunk.totalLength || firstChunk.buffer.length;
    const contentType = entry.contentType || firstChunk.contentType || 'video/mp4';

    if (req.method === 'HEAD') {
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': totalLength,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
      });
      return res.end();
    }

    // Clamp serving window (cap single un-bounded open range response to 2 chunks so browser asks next smoothly & gets instant TTFB!)
    const maxServeWindow = chunkSize * 2;
    let serveEnd;
    if (reqEnd >= reqStart) {
      serveEnd = Math.min(reqEnd, totalLength > 0 ? totalLength - 1 : reqEnd);
    } else if (rangeHeader) {
      serveEnd = Math.min(reqStart + maxServeWindow - 1, totalLength > 0 ? totalLength - 1 : reqStart + firstChunk.buffer.length - 1);
    } else {
      serveEnd = totalLength > 0 ? totalLength - 1 : firstChunk.buffer.length - 1;
    }

    const serveLen = Math.max(0, serveEnd - reqStart + 1);
    const statusCode = rangeHeader ? 206 : 200;
    const respHeaders = {
      'Content-Type': contentType,
      'Content-Length': serveLen,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    };
    if (statusCode === 206 && totalLength > 0) {
      respHeaders['Content-Range'] = `bytes ${reqStart}-${serveEnd}/${totalLength}`;
    }

    res.writeHead(statusCode, respHeaders);

    // Kick off parallel lookahead across other CDN nodes immediately
    this._triggerLookahead(videoKey, firstChunkIdx);

    // Stream chunks sequentially to response
    let cursor = reqStart;
    while (cursor <= serveEnd && !res.destroyed) {
      const cIdx = Math.floor(cursor / chunkSize);
      const chunk = cIdx === firstChunkIdx ? firstChunk : await this.fetchChunk(videoKey, cIdx, false);
      if (!chunk || !chunk.buffer || chunk.buffer.length === 0) break;

      const chunkStartByte = cIdx * chunkSize;
      const offsetInChunk = cursor - chunkStartByte;
      const takeEnd = Math.min(chunk.buffer.length, serveEnd - chunkStartByte + 1);
      if (offsetInChunk >= takeEnd) break;

      const slice = chunk.buffer.subarray(offsetInChunk, takeEnd);
      res.write(slice);
      cursor += slice.length;
    }

    res.end();
  }
}

/**
 * Bridge to the user's integrated DouyinRouteOptimizer (WFP kernel-level bad-node blocker).
 */
class DroBridge {
  constructor(projectRoot) {
    this.droDir = path.join(projectRoot, 'tools', 'DouyinRouteOptimizer');
    this.cmdPath = path.join(this.droDir, 'DouyinRouteOptimizer.cmd');
    this.launcherPath = path.join(this.droDir, 'Core', 'DRO.Launcher.exe');
    this.configPath = path.join(this.droDir, 'Data', 'config.json');
  }

  isInstalled() {
    return fs.existsSync(this.launcherPath);
  }

  readConfig() {
    try {
      if (fs.existsSync(this.configPath)) {
        return JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
      }
    } catch (_) {}
    return { Language: 'zh-TW', DouyinPath: 'C:\\Program Files (x86)\\ByteDance\\douyin\\douyin.exe', Startup: false, AutoOptimize: true, CooldownMinutes: 30 };
  }

  writeConfig(partial) {
    const cur = this.readConfig();
    const next = {
      ...cur,
      Language: cur.Language || 'zh-TW',
      DouyinPath: cur.DouyinPath || 'C:\\Program Files (x86)\\ByteDance\\douyin\\douyin.exe',
      ...partial,
    };
    try {
      fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
      fs.writeFileSync(this.configPath, JSON.stringify(next, null, 4), 'utf8');
      return next;
    } catch (_) {
      return cur;
    }
  }

  checkRunning() {
    return new Promise((resolve) => {
      execFile(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          "if (Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'DRO.Launcher.exe' -or ($_.CommandLine -like '*DouyinRouteOptimizer*' -and $_.Name -like 'powershell*') }) { 'RUNNING' } else { 'STOPPED' }",
        ],
        { windowsHide: true, timeout: 5000 },
        (err, stdout) => {
          resolve(!err && String(stdout || '').trim().includes('RUNNING'));
        }
      );
    });
  }

  startSilent(cooldownMin = 30) {
    if (!this.isInstalled()) return false;
    this.writeConfig({ CooldownMinutes: cooldownMin, AutoOptimize: true });
    // Launch elevated via UAC so WFP engine can open FwpmEngineOpen0
    const psCmd = `Start-Process -FilePath '${this.launcherPath.replace(/'/g, "''")}' -ArgumentList 'Silent' -WorkingDirectory '${this.droDir.replace(/'/g, "''")}' -Verb RunAs -WindowStyle Hidden`;
    spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psCmd], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
    return true;
  }

  openConsoleMenu() {
    if (!fs.existsSync(this.cmdPath)) return false;
    spawn('cmd.exe', ['/c', 'start', '""', this.cmdPath], {
      cwd: this.droDir,
      detached: true,
      stdio: 'ignore',
    }).unref();
    return true;
  }

  stop() {
    const psCmd = "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'DRO.Launcher.exe' -or ($_.CommandLine -like '*DouyinRouteOptimizer*' -and $_.Name -like 'powershell*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
    spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psCmd], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
    return true;
  }

  clearLearnedData() {
    const dataDir = path.join(this.droDir, 'Data');
    if (!fs.existsSync(dataDir)) return 0;
    let removed = 0;
    for (const name of fs.readdirSync(dataDir)) {
      if (name.toLowerCase() === 'config.json') continue;
      try {
        fs.unlinkSync(path.join(dataDir, name));
        removed++;
      } catch (_) {}
    }
    return removed;
  }
}

/**
 * Main Optimizer Controller combining:
 * 1) Local Multi-Node Chunked Proxy + Hedged Racing + LRU RAM Cache
 * 2) Feed URL Reordering & Codec Preference
 * 3) Next-N Proactive Video Prefetcher
 * 4) Active <video> Stall Watchdog & Failover + Hardware Decode + Offscreen Cleanup
 * 5) Integrated DouyinRouteOptimizer (WFP) Bridge
 */
class OptimizerController {
  constructor({ configStore, mediaStore, projectRoot, onToast, onMetrics }) {
    this.configStore = configStore;
    this.mediaStore = mediaStore;
    this.projectRoot = projectRoot;
    this.onToast = onToast || (() => {});
    this.onMetrics = onMetrics || (() => {});

    this.nodeTracker = new NodeTracker();
    this.proxy = new MultiNodeProxyServer({
      configStore,
      nodeTracker: this.nodeTracker,
      onMetrics: (m) => this.onMetrics(m),
    });
    this.dro = new DroBridge(projectRoot);

    this.proxyHealthy = false;
    this._watchdogTimer = null;
    this._stallSince = 0;
    this._lastVideoEl = null;
    this._prefetchedIds = new Set();
    this._videoKeyByAweme = new Map();
  }

  async init() {
    const opt = this.configStore.get().optimizer || {};
    if (opt.enabled) {
      await this._ensureProxyStarted();
      this._applyElectronHardwareDecode();
      if (opt.droAutoStart && this.dro.isInstalled()) {
        const running = await this.dro.checkRunning();
        if (!running) this.dro.startSilent(opt.nodeCooldownMin || 30);
      }
    }

    // Prefetch upcoming videos whenever active video changes or new feed arrives
    this.mediaStore.subscribe((event, payload) => {
      if (event === 'active-change' && payload?.awemeId) {
        this._prefetchUpcoming(payload.awemeId);
      }
    });

    this._startWatchdog();
  }

  async _ensureProxyStarted() {
    try {
      await this.proxy.start();
      // Self-test local proxy reachability from renderer
      if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
        const res = await window.fetch(`http://127.0.0.1:${this.proxy.port}/ping`).catch(() => null);
        this.proxyHealthy = Boolean(res && res.ok);
      } else {
        this.proxyHealthy = this.proxy.ready;
      }
    } catch (err) {
      console.warn('[DouyinMod][Optimizer] Proxy start failed, falling back to reorder mode:', err.message);
      this.proxyHealthy = false;
    }
  }

  _applyElectronHardwareDecode() {
    const opt = this.configStore.get().optimizer || {};
    if (!opt.forceHardwareDecode) return;
    try {
      if (typeof window !== 'undefined' && window.TTE_ENV?.bridge?.invoke) {
        window.TTE_ENV.bridge.invoke('getHardwareDecodeState').then((state) => {
          if (state === false || (state && state.enable === false)) {
            window.TTE_ENV.bridge.invoke('setHardwareDecodeState', true).catch(() => {});
          }
        }).catch(() => {});
      }
    } catch (_) {}
  }

  sortUrlsByScore(urls) {
    return this.nodeTracker.sortUrls(urls);
  }

  /**
   * Rewrites video url_list in Douyin feed/detail JSON responses:
   * - Sorts CDN URLs by live NodeTracker score
   * - Applies optional H.264 / H.265 codec preference
   * - In 'proxy' mode, prepends local Multi-Node Chunked Proxy URL at index 0 (keeping native CDNs as fallback)
   */
  transformFeedJson(json) {
    const opt = this.configStore.get().optimizer || {};
    if (!opt.enabled) return false;
    if (!json || typeof json !== 'object') return false;

    const items = [];
    if (Array.isArray(json.aweme_list)) items.push(...json.aweme_list);
    if (json.data && Array.isArray(json.data.aweme_list)) items.push(...json.data.aweme_list);
    if (json.aweme_detail) items.push(json.aweme_detail);
    if (items.length === 0) return false;

    let changed = false;
    const useProxy = opt.mode === 'proxy' && this.proxyHealthy && this.proxy.ready;

    const rewriteAddr = (awemeId, addrObj) => {
      if (!addrObj || !Array.isArray(addrObj.url_list) || addrObj.url_list.length === 0) return;
      const orig = addrObj.url_list.filter((u) => typeof u === 'string' && !u.includes('127.0.0.1'));
      if (orig.length === 0) return;

      const sorted = opt.reorderUrlList ? this.nodeTracker.sortUrls(orig) : orig.slice();
      if (useProxy) {
        const key = this.proxy.registerVideo(awemeId, sorted);
        const proxyUrl = this.proxy.buildProxyUrl(key, awemeId);
        if (proxyUrl) {
          if (!this._videoKeyByAweme.has(awemeId)) this._videoKeyByAweme.set(awemeId, key);
          addrObj.url_list = [proxyUrl, ...sorted];
          changed = true;
          return;
        }
      }

      if (opt.reorderUrlList) {
        addrObj.url_list = sorted;
        changed = true;
      }
    };

    for (const raw of items) {
      const item = raw?.aweme_info || raw;
      const awemeId = String(item?.aweme_id || '');
      const video = item?.video;
      if (!awemeId || !video) continue;

      if (video.play_addr) rewriteAddr(awemeId, video.play_addr);
      if (video.play_addr_h264) rewriteAddr(awemeId, video.play_addr_h264);

      if (Array.isArray(video.bit_rate) && video.bit_rate.length > 0) {
        // Optional codec preference
        if (opt.codecPreference === 'h264' || opt.codecPreference === 'h265') {
          const wantH265 = opt.codecPreference === 'h265';
          video.bit_rate.sort((a, b) => {
            const a265 = Boolean(a?.is_h265 === 1 || /265|hevc/i.test(a?.gear_name || ''));
            const b265 = Boolean(b?.is_h265 === 1 || /265|hevc/i.test(b?.gear_name || ''));
            if (a265 !== b265) return a265 === wantH265 ? -1 : 1;
            return Number(b?.bit_rate || 0) - Number(a?.bit_rate || 0);
          });
          changed = true;
        }

        for (const br of video.bit_rate) {
          if (br && br.play_addr) rewriteAddr(awemeId, br.play_addr);
        }
      }
    }

    // Immediately pre-warm the very first 2 videos of a freshly loaded feed
    if (useProxy && items.length > 0) {
      const n = Math.max(0, Math.min(4, Number(opt.prefetchNextCount ?? 2)));
      const mb = Math.max(1, Math.min(6, Number(opt.prefetchBytesMB ?? 3)));
      for (let i = 0; i < Math.min(n, items.length); i++) {
        const id = String((items[i]?.aweme_info || items[i])?.aweme_id || '');
        const key = this._videoKeyByAweme.get(id);
        if (key && !this._prefetchedIds.has(id)) {
          this._prefetchedIds.add(id);
          this.proxy.prefetchVideo(key, mb);
        }
      }
    }

    return changed;
  }

  _prefetchUpcoming(currentAwemeId) {
    const opt = this.configStore.get().optimizer || {};
    if (!opt.enabled || opt.mode !== 'proxy' || !this.proxyHealthy) return;
    const count = Math.max(0, Math.min(4, Number(opt.prefetchNextCount ?? 2)));
    const mb = Math.max(1, Math.min(6, Number(opt.prefetchBytesMB ?? 3)));
    if (count <= 0) return;

    const upcoming = this.mediaStore.getUpcomingVideos(currentAwemeId, count);
    for (const rec of upcoming) {
      if (this._prefetchedIds.has(rec.awemeId)) continue;
      this._prefetchedIds.add(rec.awemeId);
      let key = this._videoKeyByAweme.get(rec.awemeId);
      if (!key && rec.allVideoUrls.length > 0) {
        key = this.proxy.registerVideo(rec.awemeId, rec.allVideoUrls);
        if (key) this._videoKeyByAweme.set(rec.awemeId, key);
      }
      if (key) {
        this.proxy.prefetchVideo(key, mb);
      }
    }
    if (this._prefetchedIds.size > 300) {
      this._prefetchedIds.clear();
    }
  }

  /**
   * Monitors active <video> for stalls & cleans up off-screen paused video elements.
   */
  _startWatchdog() {
    if (typeof document === 'undefined') return;
    this._watchdogTimer = setInterval(() => {
      const opt = this.configStore.get().optimizer || {};
      if (!opt.enabled) return;

      const activeVid = this.mediaStore.getActiveVideoElement();
      if (activeVid) {
        if (activeVid !== this._lastVideoEl) {
          this._lastVideoEl = activeVid;
          this._stallSince = 0;
          const rec = this.mediaStore.resolveCurrentVideo();
          if (rec && rec.awemeId) this._prefetchUpcoming(rec.awemeId);
        }

        // Detect stalled playback (wants to play, not ended, readyState < 3)
        const isStalling = !activeVid.paused && !activeVid.ended && activeVid.readyState < 3;
        if (isStalling) {
          if (!this._stallSince) {
            this._stallSince = Date.now();
          } else {
            const elapsedSec = (Date.now() - this._stallSince) / 1000;
            const threshold = Math.max(0.8, Number(opt.stallRecoverySec || 1.8));
            if (elapsedSec >= threshold) {
              this._stallSince = Date.now() + 4000; // cooldown before next recovery attempt
              this._recoverStalledVideo(activeVid);
            }
          }
        } else {
          this._stallSince = 0;
        }
      }

      // Clean up off-screen videos so Chromium GPU decoders don't accumulate
      if (opt.cleanupOffscreenVideos) {
        const allVideos = document.querySelectorAll('video');
        if (allVideos.length > 5) {
          for (const v of allVideos) {
            if (v === activeVid) continue;
            const rect = v.getBoundingClientRect();
            const farOffscreen = rect.bottom < -window.innerHeight * 2 || rect.top > window.innerHeight * 3;
            if (farOffscreen && !v.paused) {
              try { v.pause(); } catch (_) {}
            }
          }
        }
      }
    }, 600);
  }

  _recoverStalledVideo(videoEl) {
    const src = videoEl.currentSrc || videoEl.src || '';
    const opt = this.configStore.get().optimizer || {};
    const host = extractHost(src);

    if (host && host !== '127.0.0.1') {
      this.nodeTracker.recordFailure(host, opt.nodeCooldownMin || 30, true);
    }

    const rec = this.mediaStore.resolveCurrentVideo();
    if (!rec || !rec.allVideoUrls || rec.allVideoUrls.length < 2) return;

    const candidates = this.nodeTracker.sortUrls(rec.allVideoUrls).filter((u) => u !== src);
    if (candidates.length === 0) return;

    // Only hot-swap if it's a direct non-MSE src (don't break blob: MediaSource managed by xgplayer)
    if (src.startsWith('blob:')) {
      // Penalize current proxy host so next chunk fetch switches node immediately!
      if (this.proxy.metrics.lastHost) {
        this.nodeTracker.recordFailure(this.proxy.metrics.lastHost, opt.nodeCooldownMin || 30, true);
      }
      return;
    }

    const nextUrl = candidates[0];
    const resumeTime = videoEl.currentTime || 0;
    try {
      videoEl.src = nextUrl;
      videoEl.currentTime = resumeTime;
      videoEl.play().catch(() => {});
      this.onToast(`⚡ 偵測到卡頓，已自動切換至高速節點：${extractHost(nextUrl)}`, 'info');
    } catch (_) {}
  }

  getStatsSnapshot() {
    return {
      proxyReady: this.proxyHealthy && this.proxy.ready,
      proxyPort: this.proxy.port,
      cacheMB: +(this.proxy.cacheBytes / (1024 * 1024)).toFixed(1),
      cachedChunks: this.proxy.chunkCache.size,
      metrics: { ...this.proxy.metrics },
      nodes: this.nodeTracker.getSummary(),
    };
  }

  destroy() {
    if (this._watchdogTimer) {
      clearInterval(this._watchdogTimer);
      this._watchdogTimer = null;
    }
    this.proxy.stop();
    this.nodeTracker.saveNow();
  }
}

module.exports = {
  OptimizerController,
  NodeTracker,
  MultiNodeProxyServer,
  DroBridge,
  extractHost,
};
