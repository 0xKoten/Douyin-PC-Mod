'use strict';

/**
 * MediaStore: Indexes all Douyin videos seen from network feeds/details and React DOM,
 * and reliably resolves the currently playing video + upcoming feed videos for prefetch.
 */
class MediaStore {
  constructor(maxItems = 400) {
    this.maxItems = maxItems;
    this.byId = new Map();
    this.byUri = new Map();
    this.byUrlKey = new Map();
    this.feedOrder = []; // ordered aweme_ids from recent feeds
    this.currentId = null;
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(event, payload) {
    for (const fn of this.listeners) {
      try {
        fn(event, payload);
      } catch (_) {}
    }
  }

  static extractUrlKey(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    try {
      const u = new URL(rawUrl, 'https://www.douyin.com');
      const vid = u.searchParams.get('video_id') || u.searchParams.get('id');
      if (vid) return vid;
      const parts = u.pathname.split('/').filter(Boolean);
      const last = parts[parts.length - 1] || '';
      if (last.length >= 12) return last;
      return u.pathname;
    } catch (_) {
      return '';
    }
  }

  static normalizeAweme(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const item = raw.aweme_info || raw;
    const awemeId = String(item.aweme_id || item.awemeId || item.id || '').trim();
    if (!awemeId || !/^\d{10,25}$/.test(awemeId)) return null;

    const video = item.video || {};
    const author = item.author || item.authorInfo || {};
    const music = item.music || {};

    const streams = [];
    const seenUrls = new Set();

    const addUrls = (arr, meta) => {
      if (!Array.isArray(arr)) return;
      const clean = [];
      for (const u of arr) {
        if (typeof u === 'string' && /^https?:\/\//i.test(u) && !u.includes('127.0.0.1')) {
          clean.push(u);
          seenUrls.add(u);
        }
      }
      if (clean.length > 0) {
        streams.push({ ...meta, urls: clean });
      }
    };

    // Collect bit_rate variants (sorted highest bitrate first)
    if (Array.isArray(video.bit_rate)) {
      for (const br of video.bit_rate) {
        const pa = br && br.play_addr;
        if (!pa || !Array.isArray(pa.url_list)) continue;
        const isH265 = Boolean(br.is_h265 === 1 || /265|hevc|bytevc1/i.test(br.gear_name || ''));
        addUrls(pa.url_list, {
          gearName: br.gear_name || `${pa.width || ''}x${pa.height || ''}`,
          bitRate: Number(br.bit_rate || 0),
          qualityType: Number(br.quality_type || 99),
          isH265,
          codec: isH265 ? 'h265' : 'h264',
          width: Number(pa.width || video.width || 0),
          height: Number(pa.height || video.height || 0),
          fps: Number(br.FPS || br.fps || 0),
          dataSize: Number(pa.data_size || 0),
          uri: pa.uri || video.play_addr?.uri || '',
        });
      }
    }

    // Main play_addr (no-watermark)
    if (video.play_addr && Array.isArray(video.play_addr.url_list)) {
      addUrls(video.play_addr.url_list, {
        gearName: 'default',
        bitRate: 0,
        qualityType: 50,
        isH265: false,
        codec: 'h264',
        width: Number(video.play_addr.width || video.width || 0),
        height: Number(video.play_addr.height || video.height || 0),
        fps: 0,
        dataSize: Number(video.play_addr.data_size || 0),
        uri: video.play_addr.uri || '',
      });
    }

    // Play addr H264 fallback
    if (video.play_addr_h264 && Array.isArray(video.play_addr_h264.url_list)) {
      addUrls(video.play_addr_h264.url_list, {
        gearName: 'h264_fallback',
        bitRate: 0,
        qualityType: 60,
        isH265: false,
        codec: 'h264',
        width: Number(video.play_addr_h264.width || video.width || 0),
        height: Number(video.play_addr_h264.height || video.height || 0),
        fps: 0,
        dataSize: Number(video.play_addr_h264.data_size || 0),
        uri: video.play_addr_h264.uri || '',
      });
    }

    streams.sort((a, b) => {
      if (b.height !== a.height) return b.height - a.height;
      return b.bitRate - a.bitRate;
    });

    // Music URLs
    const musicUrls = [];
    const musicPlay = music.play_url || music.playUrl || {};
    if (Array.isArray(musicPlay.url_list)) {
      for (const u of musicPlay.url_list) {
        if (typeof u === 'string' && /^https?:\/\//i.test(u)) musicUrls.push(u);
      }
    } else if (typeof musicPlay.uri === 'string' && /^https?:\/\//i.test(musicPlay.uri)) {
      musicUrls.push(musicPlay.uri);
    }

    // Cover URLs
    const coverUrls = [];
    const coverObj = video.origin_cover || video.cover || video.dynamic_cover || {};
    if (Array.isArray(coverObj.url_list)) {
      for (const u of coverObj.url_list) {
        if (typeof u === 'string' && /^https?:\/\//i.test(u)) coverUrls.push(u);
      }
    }

    // Image album (圖文)
    const images = [];
    if (Array.isArray(item.images)) {
      for (const img of item.images) {
        const list = img?.url_list || img?.download_url_list || [];
        if (list.length > 0) images.push(list[0]);
      }
    }

    return {
      awemeId,
      desc: String(item.desc || '').trim(),
      authorName: String(author.nickname || author.unique_id || author.short_id || '未知作者').trim(),
      authorUid: String(author.uid || author.sec_uid || ''),
      createTime: Number(item.create_time || 0),
      duration: Number(video.duration || item.duration || 0),
      videoUri: String(video.play_addr?.uri || streams[0]?.uri || ''),
      streams,
      allVideoUrls: Array.from(seenUrls),
      music: {
        id: String(music.id_str || music.id || ''),
        title: String(music.title || '').trim() || `${String(author.nickname || '抖音').trim()}的原聲`,
        author: String(music.author || author.nickname || '').trim(),
        urls: musicUrls,
      },
      coverUrls,
      images,
      isCollected: Boolean(item.collect_stat === 1),
      updatedAt: Date.now(),
    };
  }

  ingestAweme(raw, isFeedItem = false) {
    const rec = MediaStore.normalizeAweme(raw);
    if (!rec) return null;

    const existing = this.byId.get(rec.awemeId);
    const merged = existing
      ? {
          ...existing,
          ...rec,
          streams: rec.streams.length > 0 ? rec.streams : existing.streams,
          allVideoUrls: rec.allVideoUrls.length > 0 ? rec.allVideoUrls : existing.allVideoUrls,
          music: rec.music.urls.length > 0 ? rec.music : existing.music,
          coverUrls: rec.coverUrls.length > 0 ? rec.coverUrls : existing.coverUrls,
        }
      : rec;

    this.byId.set(merged.awemeId, merged);
    if (merged.videoUri) this.byUri.set(merged.videoUri, merged.awemeId);
    for (const u of merged.allVideoUrls) {
      const k = MediaStore.extractUrlKey(u);
      if (k) this.byUrlKey.set(k, merged.awemeId);
    }

    if (isFeedItem) {
      const idx = this.feedOrder.indexOf(merged.awemeId);
      if (idx === -1) this.feedOrder.push(merged.awemeId);
      if (this.feedOrder.length > this.maxItems) {
        this.feedOrder.splice(0, this.feedOrder.length - this.maxItems);
      }
    }

    // Evict oldest if over limit
    if (this.byId.size > this.maxItems) {
      const oldestKey = this.byId.keys().next().value;
      if (oldestKey && oldestKey !== this.currentId) {
        this.byId.delete(oldestKey);
      }
    }

    return merged;
  }

  ingestResponseJson(json) {
    if (!json || typeof json !== 'object') return [];
    const added = [];
    const lists = [
      json.aweme_list,
      json.data && json.data.aweme_list,
      json.data && Array.isArray(json.data) ? json.data : null,
      json.aweme_details,
      json.items,
    ];
    for (const list of lists) {
      if (Array.isArray(list)) {
        for (const entry of list) {
          const rec = this.ingestAweme(entry, true);
          if (rec) added.push(rec);
        }
      }
    }
    if (json.aweme_detail) {
      const rec = this.ingestAweme(json.aweme_detail, false);
      if (rec) added.push(rec);
    }
    if (added.length > 0) {
      this._emit('ingested', added);
    }
    return added;
  }

  getById(awemeId) {
    return this.byId.get(String(awemeId || '')) || null;
  }

  findByUrl(url) {
    if (!url) return null;
    try {
      const u = new URL(url, 'https://www.douyin.com');
      const proxyId = u.searchParams.get('dmod_id');
      if (proxyId && this.byId.has(proxyId)) return this.byId.get(proxyId);
    } catch (_) {}
    const key = MediaStore.extractUrlKey(url);
    if (key && this.byUrlKey.has(key)) {
      return this.byId.get(this.byUrlKey.get(key)) || null;
    }
    for (const rec of this.byId.values()) {
      if (rec.videoUri && url.includes(rec.videoUri)) return rec;
    }
    return null;
  }

  getUpcomingVideos(currentId, count = 2) {
    if (!currentId || count <= 0) return [];
    const idx = this.feedOrder.indexOf(String(currentId));
    if (idx === -1) return [];
    const out = [];
    for (let i = idx + 1; i < this.feedOrder.length && out.length < count; i++) {
      const rec = this.byId.get(this.feedOrder[i]);
      if (rec && rec.allVideoUrls.length > 0) out.push(rec);
    }
    return out;
  }

  /**
   * Extract aweme data from React Fiber tree of an element as an extra resilient fallback.
   */
  extractFromReactFiber(el) {
    if (!el || typeof el !== 'object') return null;
    try {
      let node = el;
      let steps = 0;
      while (node && steps < 12) {
        const fiberKey = Object.keys(node).find(
          (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
        );
        if (fiberKey) {
          let fiber = node[fiberKey];
          let fSteps = 0;
          while (fiber && fSteps < 28) {
            const props = fiber.memoizedProps || fiber.pendingProps;
            if (props && typeof props === 'object') {
              const candidates = [
                props.awemeInfo,
                props.aweme,
                props.data,
                props.item,
                props.videoInfo,
                props.currentAweme,
              ];
              for (const c of candidates) {
                if (c && typeof c === 'object' && (c.aweme_id || c.awemeId)) {
                  const rec = this.ingestAweme(c, false);
                  if (rec) return rec;
                }
              }
              if (props.awemeId || props.aweme_id) {
                const id = String(props.awemeId || props.aweme_id);
                if (this.byId.has(id)) return this.byId.get(id);
              }
            }
            fiber = fiber.return;
            fSteps++;
          }
        }
        node = node.parentElement;
        steps++;
      }
    } catch (_) {}
    return null;
  }

  getActiveVideoElement() {
    if (typeof document === 'undefined') return null;
    // 1. Official Douyin active feed marker
    const activeContainer = document.querySelector('[data-e2e="feed-active-video"]');
    if (activeContainer) {
      const vid = activeContainer.querySelector('video');
      if (vid) return vid;
    }
    // 2. Modal / detail player
    const videos = Array.from(document.querySelectorAll('video'));
    if (videos.length === 0) return null;

    let best = null;
    let bestScore = -1;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;

    for (const v of videos) {
      const rect = v.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 80) continue;
      const iw = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
      const ih = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
      const visibleArea = iw * ih;
      if (visibleArea <= 0) continue;
      const playingBonus = !v.paused && v.readyState >= 2 ? 1e9 : 0;
      const score = visibleArea + playingBonus;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  resolveCurrentVideo() {
    if (typeof document === 'undefined') return null;

    // 1. Check active feed container attribute & React Fiber
    const activeContainer = document.querySelector('[data-e2e="feed-active-video"]');
    if (activeContainer) {
      const vidAttr =
        activeContainer.getAttribute('data-e2e-vid') ||
        activeContainer.getAttribute('data-aweme-id') ||
        activeContainer.dataset?.awemeId;
      if (vidAttr && this.byId.has(vidAttr)) {
        return this._markCurrent(this.byId.get(vidAttr));
      }
      const fromFiber = this.extractFromReactFiber(activeContainer);
      if (fromFiber) return this._markCurrent(fromFiber);
    }

    // 2. Check active <video> src / currentSrc
    const videoEl = this.getActiveVideoElement();
    if (videoEl) {
      const src = videoEl.currentSrc || videoEl.src || videoEl.querySelector('source')?.src || '';
      const fromUrl = this.findByUrl(src);
      if (fromUrl) return this._markCurrent(fromUrl);

      const fromVideoFiber = this.extractFromReactFiber(videoEl);
      if (fromVideoFiber) return this._markCurrent(fromVideoFiber);
    }

    // 3. Check page URL (/video/12345 or ?modal_id=12345)
    try {
      const href = window.location.href;
      const m = href.match(/\/video\/(\d{10,25})/) || href.match(/[?&]modal_id=(\d{10,25})/);
      if (m && m[1]) {
        if (this.byId.has(m[1])) return this._markCurrent(this.byId.get(m[1]));
      }
    } catch (_) {}

    // 4. Fallback: construct synthetic record from active <video> element so download still works
    if (videoEl && (videoEl.currentSrc || videoEl.src)) {
      const src = videoEl.currentSrc || videoEl.src;
      const descEl =
        activeContainer?.querySelector('[data-e2e="video-desc"]') ||
        document.querySelector('[data-e2e="video-desc"]');
      const authorEl =
        activeContainer?.querySelector('[data-e2e="feed-video-nickname"], .account-name') ||
        document.querySelector('[data-e2e="feed-video-nickname"], .account-name');
      return {
        awemeId: this.currentId || String(Date.now()),
        desc: (descEl?.textContent || '').trim(),
        authorName: (authorEl?.textContent || '抖音用戶').replace(/^@/, '').trim(),
        authorUid: '',
        streams: [{ gearName: 'current', bitRate: 0, codec: 'h264', width: videoEl.videoWidth, height: videoEl.videoHeight, urls: [src] }],
        allVideoUrls: [src],
        music: { id: '', title: '', author: '', urls: [] },
        coverUrls: [],
        images: [],
        synthetic: true,
      };
    }

    return this.currentId ? this.byId.get(this.currentId) || null : null;
  }

  _markCurrent(rec) {
    if (rec && rec.awemeId !== this.currentId) {
      this.currentId = rec.awemeId;
      this._emit('active-change', rec);
    }
    return rec;
  }
}

module.exports = { MediaStore };
