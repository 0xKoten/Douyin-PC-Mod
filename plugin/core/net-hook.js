'use strict';

/**
 * Early-stage network hook for window.fetch and XMLHttpRequest.
 * - Extracts feed/detail video & music metadata into MediaStore
 * - Delegates JSON URL reordering / local multi-node proxy rewriting to Optimizer
 * - Passively captures favorite folder lists & collect write patterns for MultiCollect
 * - Optionally suppresses heavy non-essential telemetry beacons to reduce CPU/network jank
 */

const FEED_API_PATTERNS = [
  '/aweme/v1/web/tab/feed',
  '/aweme/v1/web/aweme/detail',
  '/aweme/v1/web/aweme/post',
  '/aweme/v1/web/aweme/favorite',
  '/aweme/v1/web/aweme/listcollection',
  '/aweme/v1/web/follow/feed',
  '/aweme/v1/web/general/search',
  '/aweme/v1/web/search/item',
  '/aweme/v1/web/mix/aweme',
  '/aweme/v1/web/aweme/related',
  '/aweme/v1/web/collects/video/list',
  '/aweme/v1/web/history/read',
];

const COLLECT_LIST_PATTERN = '/aweme/v1/web/collects/list';
const COLLECT_MOVE_PATTERN = '/aweme/v1/web/collects/video/move';
const ACCOUNT_INFO_PATTERNS = [
  '/aweme/v1/web/user/profile/self',
  '/passport/web/account/info',
  '/aweme/v1/web/im/user/info',
];

const TELEMETRY_PATTERNS = [
  'mcs.zijieapi.com/list',
  'mon.zijieapi.com/monitor_browser',
  'i.snssdk.com/log/sentry',
  '/aweme/v1/web/monitor/',
];

function matchesAny(url, patterns) {
  if (!url || typeof url !== 'string') return false;
  for (let i = 0; i < patterns.length; i++) {
    if (url.includes(patterns[i])) return true;
  }
  return false;
}

class NetworkHook {
  constructor({ configStore, mediaStore, onFoldersCaptured, onCollectMoveResult, onAccountDetected, onTransformFeed }) {
    this.configStore = configStore;
    this.mediaStore = mediaStore;
    this.onFoldersCaptured = onFoldersCaptured;
    this.onCollectMoveResult = onCollectMoveResult;
    this.onAccountDetected = onAccountDetected;
    this.onTransformFeed = onTransformFeed;
    this._installed = false;
    this.sessionParams = {
      apiOrigin: 'https://www-hj.douyin.com',
      uifid: '',
      webid: '',
      verifyFp: '',
      fp: '',
      update_version_code: '808001',
    };
  }

  getSessionParams() {
    return { ...this.sessionParams };
  }

  _sniffSessionParams(url) {
    if (!url || typeof url !== 'string' || !url.includes('/aweme/v1/web/')) return;
    try {
      const u = new URL(url, typeof window !== 'undefined' ? window.location.origin : 'https://www.douyin.com');
      if (u.hostname.includes('www-hj.douyin.com')) {
        this.sessionParams.apiOrigin = u.origin;
      }
      for (const k of ['uifid', 'webid', 'verifyFp', 'fp', 'update_version_code']) {
        const val = u.searchParams.get(k);
        if (val) this.sessionParams[k] = val;
      }
    } catch (_) {}
  }

  install() {
    if (this._installed || typeof window === 'undefined') return;
    this._installed = true;
    this._hookFetch();
    this._hookXHR();
  }

  _shouldBlockTelemetry(url) {
    const cfg = this.configStore.get();
    if (!cfg.optimizer?.enabled || !cfg.optimizer?.reduceTelemetry) return false;
    return matchesAny(url, TELEMETRY_PATTERNS);
  }

  _processJsonText(url, text) {
    if (!text || typeof text !== 'string' || text[0] !== '{') return null;

    if (matchesAny(url, ACCOUNT_INFO_PATTERNS)) {
      try {
        const json = JSON.parse(text);
        const u = json.user || json.data || json;
        const uid = String(u.uid || u.user_id_str || u.user_id || u.sec_uid || '').trim();
        const name = String(u.nickname || u.name || u.screen_name || '').trim();
        if (uid && this.onAccountDetected) {
          this.onAccountDetected({ accountId: uid, accountName: name });
        }
      } catch (_) {}
      return null;
    }

    if (url.includes(COLLECT_LIST_PATTERN)) {
      try {
        const json = JSON.parse(text);
        if (Array.isArray(json.collects_list)) {
          // Try extracting owner uid from collects_list entries if present
          const first = json.collects_list[0];
          const ownerUid = String(
            first?.user_info?.uid || first?.owner_id || first?.uid || ''
          ).trim();
          const ownerName = String(first?.user_info?.nickname || '').trim();
          if (ownerUid && this.onAccountDetected) {
            this.onAccountDetected({ accountId: ownerUid, accountName: ownerName });
          }
          if (this.onFoldersCaptured) {
            this.onFoldersCaptured(json.collects_list);
          }
        }
      } catch (_) {}
      return null;
    }

    if (url.includes(COLLECT_MOVE_PATTERN)) {
      try {
        const json = JSON.parse(text);
        let savedFolderIds = [];
        try {
          const parsedUrl = new URL(url, typeof window !== 'undefined' ? window.location.origin : 'https://www.douyin.com');
          savedFolderIds = parsedUrl.searchParams.getAll('move_collects_list');
          const toId = parsedUrl.searchParams.get('to_collects_id');
          if (toId && !savedFolderIds.includes(toId)) savedFolderIds.push(toId);
        } catch (_) {}
        if (this.onCollectMoveResult) {
          this.onCollectMoveResult({
            ok: json.status_code === 0,
            statusCode: json.status_code,
            statusMsg: json.status_msg || '',
            savedFolderIds,
            url,
          });
        }
      } catch (_) {}
      return null;
    }

    if (matchesAny(url, FEED_API_PATTERNS)) {
      try {
        const json = JSON.parse(text);
        this.mediaStore.ingestResponseJson(json);
        if (this.onTransformFeed) {
          const modified = this.onTransformFeed(json, url);
          if (modified) {
            return JSON.stringify(json);
          }
        }
      } catch (_) {}
    }

    return null;
  }

  _hookFetch() {
    const self = this;
    const origFetch = window.fetch;
    if (typeof origFetch !== 'function') return;

    window.fetch = function dmodFetch(input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      self._sniffSessionParams(url);

      if (self._shouldBlockTelemetry(url)) {
        return Promise.resolve(
          new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
        );
      }

      const promise = origFetch.apply(this, arguments);

      const needInspect =
        matchesAny(url, FEED_API_PATTERNS) ||
        matchesAny(url, ACCOUNT_INFO_PATTERNS) ||
        url.includes(COLLECT_LIST_PATTERN) ||
        url.includes(COLLECT_MOVE_PATTERN);
      if (!needInspect) {
        return promise;
      }

      return promise.then(async (res) => {
        try {
          const ct = res.headers.get('content-type') || '';
          if (!ct.includes('json') && !ct.includes('text')) return res;
          const cloned = res.clone();
          const text = await cloned.text();
          const replaced = self._processJsonText(url, text);
          if (replaced) {
            const newHeaders = new Headers(res.headers);
            newHeaders.delete('content-length');
            newHeaders.delete('content-encoding');
            return new Response(replaced, {
              status: res.status,
              statusText: res.statusText,
              headers: newHeaders,
            });
          }
        } catch (_) {}
        return res;
      });
    };

    try {
      Object.defineProperty(window.fetch, '__dmodWrapped', { value: true });
    } catch (_) {}
  }

  _hookXHR() {
    const self = this;
    const XHR = window.XMLHttpRequest;
    if (!XHR || !XHR.prototype) return;

    const origOpen = XHR.prototype.open;
    const origSetHeader = XHR.prototype.setRequestHeader;
    const origSend = XHR.prototype.send;
    const origRespTextDesc = Object.getOwnPropertyDescriptor(XHR.prototype, 'responseText');
    const origRespDesc = Object.getOwnPropertyDescriptor(XHR.prototype, 'response');

    XHR.prototype.open = function (method, url) {
      self._sniffSessionParams(String(url || ''));
      this.__dmodMeta = {
        method: String(method || 'GET'),
        url: String(url || ''),
        headers: {},
        overrideText: null,
        processed: false,
        blocked: false,
      };
      return origOpen.apply(this, arguments);
    };

    XHR.prototype.setRequestHeader = function (k, v) {
      if (this.__dmodMeta) {
        this.__dmodMeta.headers[k] = v;
      }
      return origSetHeader.apply(this, arguments);
    };

    XHR.prototype.send = function (body) {
      const meta = this.__dmodMeta;
      if (meta) {
        if (self._shouldBlockTelemetry(meta.url)) {
          meta.blocked = true;
          setTimeout(() => {
            try {
              Object.defineProperty(this, 'readyState', { value: 4, configurable: true });
              Object.defineProperty(this, 'status', { value: 200, configurable: true });
              Object.defineProperty(this, 'responseText', { value: '{}', configurable: true });
              if (typeof this.onreadystatechange === 'function') this.onreadystatechange();
              if (typeof this.onload === 'function') this.onload();
            } catch (_) {}
          }, 0);
          return;
        }
        if (meta.url.includes(COLLECT_MOVE_PATTERN)) {
          this.addEventListener('load', () => {
            try {
              const rawText = origRespTextDesc ? origRespTextDesc.get.call(this) : '';
              self._processJsonText(meta.url, rawText);
            } catch (_) {}
          });
        }
      }
      return origSend.apply(this, arguments);
    };

    const ensureProcessed = (xhr) => {
      const meta = xhr.__dmodMeta;
      if (!meta || meta.processed || meta.blocked) return;
      if (xhr.readyState !== 4 || xhr.status < 200 || xhr.status >= 300) return;
      if (
        !matchesAny(meta.url, FEED_API_PATTERNS) &&
        !matchesAny(meta.url, ACCOUNT_INFO_PATTERNS) &&
        !meta.url.includes(COLLECT_LIST_PATTERN) &&
        !meta.url.includes(COLLECT_MOVE_PATTERN)
      ) {
        meta.processed = true;
        return;
      }
      meta.processed = true;
      try {
        const rawText = origRespTextDesc ? origRespTextDesc.get.call(xhr) : '';
        const replaced = self._processJsonText(meta.url, rawText);
        if (replaced) {
          meta.overrideText = replaced;
        }
      } catch (_) {}
    };

    if (origRespTextDesc && origRespTextDesc.get) {
      Object.defineProperty(XHR.prototype, 'responseText', {
        configurable: true,
        get() {
          ensureProcessed(this);
          if (this.__dmodMeta && this.__dmodMeta.overrideText !== null) {
            return this.__dmodMeta.overrideText;
          }
          return origRespTextDesc.get.call(this);
        },
      });
    }

    if (origRespDesc && origRespDesc.get) {
      Object.defineProperty(XHR.prototype, 'response', {
        configurable: true,
        get() {
          ensureProcessed(this);
          if (this.__dmodMeta && this.__dmodMeta.overrideText !== null) {
            if (this.responseType === 'json') {
              try {
                return JSON.parse(this.__dmodMeta.overrideText);
              } catch (_) {}
            }
            return this.__dmodMeta.overrideText;
          }
          return origRespDesc.get.call(this);
        },
      });
    }
  }
}

module.exports = { NetworkHook, FEED_API_PATTERNS };
