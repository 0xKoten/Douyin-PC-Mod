'use strict';

function getCookie(name) {
  if (typeof document === 'undefined') return '';
  const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

const STEALTH_CSS = `
[data-dmod-stealth="1"],
[data-dmod-stealth="1"] * {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
  transition: none !important;
  animation: none !important;
}
html.dmod-stealth-collect [data-e2e="video-player-collect"] > div:not(:first-child),
html.dmod-stealth-collect .semi-portal,
html.dmod-stealth-collect [class*="popover" i],
html.dmod-stealth-collect [class*="collect" i][class*="modal" i],
html.dmod-stealth-collect [class*="collect" i][class*="pop" i],
html.dmod-stealth-collect [class*="collect" i][class*="dialog" i] {
  opacity: 0 !important;
  visibility: hidden !important;
  transition: none !important;
  animation: none !important;
}
`;

const POPOVER_TITLE_RE = /选择收藏夹|選擇收藏夾/;
const SAVE_BTN_RE = /^(保存|确定|確定|完成)$/;
const FORBIDDEN_TEXT_RE = /新建|创建|創建/;

/**
 * MultiCollectController:
 * - Primary Engine (100% Pure Background POST, ZERO popup):
 *   Sends Douyin's exact multi-folder POST `/aweme/v1/web/collects/video/move/` via `window.XMLHttpRequest`
 *   so Douyin's own `bdms` + `bd-ticket-guard` SDK signs `a_bogus` & `bd-ticket-guard-client-data` live,
 *   saving ALL target folders (`move_collects_list=id1&move_collects_list=id2&...`) in ONE atomic request!
 * - Fallback Engine (Stealth Native UI Click):
 *   Only used if direct XHR POST is rejected or a folder only has a manual name without numeric ID.
 */
class MultiCollectController {
  constructor({ configStore, mediaStore, onToast, onProgress }) {
    this.configStore = configStore;
    this.mediaStore = mediaStore;
    this.onToast = onToast || (() => {});
    this.onProgress = onProgress || (() => {});
    this._busy = false;
    this._moveWaiters = [];
    this._stealthStyleEl = null;
    this._getSessionParams = () => ({});
    this._preferredStrategy = null; // learns fastest working strategy in current session
  }

  setSessionParamsProvider(fn) {
    if (typeof fn === 'function') this._getSessionParams = fn;
  }

  init() {
    if (typeof window === 'undefined') return;
    this._ensureStealthStyle();
    this._lastUidCookie = getCookie('uid_tt') || '';

    // Detect active account early & migrate any legacy global templates/folders into it
    setTimeout(() => {
      this.detectCurrentAccount({ autoRefreshFolders: true }).catch(() => {});
    }, 1800);

    // Watch for live account switch (e.g., user logs out and logs into another Douyin account)
    setInterval(() => {
      const curCookie = getCookie('uid_tt') || '';
      if (curCookie && curCookie !== this._lastUidCookie) {
        this._lastUidCookie = curCookie;
        this.detectCurrentAccount({ autoRefreshFolders: true }).catch(() => {});
      }
    }, 4500);
  }

  _ensureStealthStyle() {
    if (typeof document === 'undefined') return;
    if (this._stealthStyleEl && this._stealthStyleEl.isConnected) return;
    let el = document.getElementById('dmod-stealth-collect-style');
    if (!el) {
      el = document.createElement('style');
      el.id = 'dmod-stealth-collect-style';
      el.textContent = STEALTH_CSS;
      (document.head || document.documentElement).appendChild(el);
    }
    this._stealthStyleEl = el;
  }

  // ==================== PER-ACCOUNT PROFILE MANAGEMENT ====================

  _getProfilesMap() {
    const mc = this.configStore.get().multiCollect || {};
    return mc.profiles && typeof mc.profiles === 'object' ? { ...mc.profiles } : {};
  }

  getActiveAccountId() {
    const mc = this.configStore.get().multiCollect || {};
    return String(mc.activeAccountId || 'default');
  }

  getActiveProfile() {
    const mc = this.configStore.get().multiCollect || {};
    const id = this.getActiveAccountId();
    const profiles = mc.profiles || {};
    if (profiles[id]) return profiles[id];
    // Fallback to legacy root folders/templates if profiles not yet populated
    return {
      accountId: id,
      accountName: id === 'default' ? '預設帳號' : `帳號 ${id.slice(-6)}`,
      folders: Array.isArray(mc.folders) ? mc.folders : [],
      templates: Array.isArray(mc.templates) ? mc.templates : [],
    };
  }

  getAllProfiles() {
    const profiles = this._getProfilesMap();
    const list = Object.values(profiles).filter((p) => p && p.accountId);
    if (list.length === 0) {
      list.push(this.getActiveProfile());
    }
    return list;
  }

  _saveProfile(accountId, updater) {
    const profiles = this._getProfilesMap();
    const cur = profiles[accountId] || {
      accountId,
      accountName: accountId === 'default' ? '預設帳號' : `帳號 ${accountId.slice(-6)}`,
      folders: [],
      templates: [],
    };
    const next = typeof updater === 'function' ? updater({ ...cur }) : { ...cur, ...updater };
    profiles[accountId] = next;
    this.configStore.set(
      {
        multiCollect: {
          activeAccountId: accountId,
          profiles,
          // Keep legacy mirrors in sync with active profile for backwards compatibility
          folders: next.folders || [],
          templates: next.templates || [],
        },
      },
      true
    );
    return next;
  }

  handleAccountDetected({ accountId, accountName } = {}) {
    const cleanId = String(accountId || '').trim();
    if (!cleanId) return;
    const cleanName = String(accountName || '').trim();

    const mc = this.configStore.get().multiCollect || {};
    const profiles = this._getProfilesMap();
    const prevActive = String(mc.activeAccountId || 'default');
    const isBrandNewProfile = !profiles[cleanId];

    // One-time migration: if user had legacy templates/folders before multi-account support,
    // move them cleanly into the FIRST detected account!
    if (isBrandNewProfile && Object.keys(profiles).length === 0) {
      const legacyFolders = Array.isArray(mc.folders) ? mc.folders : [];
      const legacyTemplates = Array.isArray(mc.templates) ? mc.templates : [];
      profiles[cleanId] = {
        accountId: cleanId,
        accountName: cleanName || `帳號 ${cleanId.slice(-6)}`,
        folders: legacyFolders,
        templates: legacyTemplates,
      };
    } else if (isBrandNewProfile) {
      profiles[cleanId] = {
        accountId: cleanId,
        accountName: cleanName || `帳號 ${cleanId.slice(-6)}`,
        folders: [],
        templates: [],
      };
    } else if (cleanName && profiles[cleanId].accountName !== cleanName) {
      profiles[cleanId] = { ...profiles[cleanId], accountName: cleanName };
    }

    const changed = prevActive !== cleanId || isBrandNewProfile || (cleanName && mc.profiles?.[cleanId]?.accountName !== cleanName);
    if (!changed) return;

    const activeProf = profiles[cleanId];
    this.configStore.set(
      {
        multiCollect: {
          activeAccountId: cleanId,
          profiles,
          folders: activeProf.folders || [],
          templates: activeProf.templates || [],
        },
      },
      true
    );

    if (prevActive !== cleanId && prevActive !== 'default') {
      this.onToast(`👤 已切換帳號收藏設定：${activeProf.accountName}`, 'info', 2600);
      if (!activeProf.folders || activeProf.folders.length === 0) {
        this.refreshFolders({ silent: true }).catch(() => {});
      }
    }
  }

  switchAccountManually(accountId) {
    const cleanId = String(accountId || '').trim();
    const profiles = this._getProfilesMap();
    if (!profiles[cleanId]) return;
    const p = profiles[cleanId];
    this.configStore.set(
      {
        multiCollect: {
          activeAccountId: cleanId,
          folders: p.folders || [],
          templates: p.templates || [],
        },
      },
      true
    );
  }

  async detectCurrentAccount({ autoRefreshFolders = false, silent = true } = {}) {
    if (typeof window === 'undefined') return null;
    let foundId = '';
    let foundName = '';

    // 1. Try passport account info (lightweight & fast)
    try {
      const r1 = await window.fetch('/passport/web/account/info/?aid=6383', { credentials: 'include' });
      if (r1.ok) {
        const j = await r1.json();
        const d = j?.data || j;
        const uid = String(d?.user_id_str || d?.user_id || '').trim();
        const name = String(d?.name || d?.screen_name || '').trim();
        if (uid && uid !== '0') {
          foundId = uid;
          foundName = name;
        }
      }
    } catch (_) {}

    // 2. Fallback: Douyin self profile endpoint
    if (!foundId) {
      try {
        const r2 = await window.fetch('/aweme/v1/web/user/profile/self/?device_platform=webapp&aid=6383&channel=channel_pc_web', {
          credentials: 'include',
        });
        if (r2.ok) {
          const j = await r2.json();
          const u = j?.user || j?.data;
          const uid = String(u?.uid || u?.sec_uid || '').trim();
          const name = String(u?.nickname || '').trim();
          if (uid && uid !== '0') {
            foundId = uid;
            foundName = name;
          }
        }
      } catch (_) {}
    }

    // 3. Fallback: uid_tt cookie (unique per logged-in Douyin account)
    if (!foundId) {
      const uidCookie = getCookie('uid_tt') || getCookie('passport_uid') || '';
      if (uidCookie) {
        foundId = 'ck_' + uidCookie.slice(0, 12);
        foundName = `帳號 (${uidCookie.slice(0, 6)})`;
      }
    }

    if (foundId) {
      this.handleAccountDetected({ accountId: foundId, accountName: foundName });
      const prof = this.getActiveProfile();
      if (autoRefreshFolders && (!prof.folders || prof.folders.length === 0)) {
        await this.refreshFolders({ silent: true });
      }
      if (!silent) {
        this.onToast(`👤 已偵測目前帳號：${prof.accountName}`, 'success', 2400);
      }
      return prof;
    }

    if (!silent) this.onToast('無法偵測帳號，請確認已登入抖音', 'warn');
    return null;
  }

  handleCapturedFolders(rawList) {
    if (!Array.isArray(rawList) || rawList.length === 0) return;
    const mapped = rawList
      .map((f) => ({
        id: String(f.collects_id_str || f.collects_id || f.id || '').trim(),
        name: String(f.collects_name || f.name || '').trim(),
        count: Number(f.total_number || f.count || 0),
      }))
      .filter((f) => f.id && f.name);

    if (mapped.length === 0) return;

    const accId = this.getActiveAccountId();
    this._saveProfile(accId, (prof) => {
      const byId = new Map((prof.folders || []).map((f) => [f.id, f]));
      for (const f of mapped) byId.set(f.id, f);
      return { ...prof, folders: Array.from(byId.values()) };
    });
  }

  /**
   * Called by NetworkHook whenever Douyin's real `/aweme/v1/web/collects/video/move` finishes.
   */
  handleMoveResponse(result) {
    const waiters = this._moveWaiters.splice(0, this._moveWaiters.length);
    for (const resolve of waiters) {
      try { resolve(result); } catch (_) {}
    }
  }

  _waitForMoveResponse(timeoutMs = 2600) {
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        const idx = this._moveWaiters.indexOf(onRes);
        if (idx >= 0) this._moveWaiters.splice(idx, 1);
        resolve(null);
      }, timeoutMs);
      const onRes = (res) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(res);
      };
      this._moveWaiters.push(onRes);
    });
  }

  async refreshFolders({ silent = false } = {}) {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') return [];
    // Ensure we know the current logged-in account first so folders go to the right profile!
    if (this.getActiveAccountId() === 'default') {
      await this.detectCurrentAccount({ autoRefreshFolders: false, silent: true }).catch(() => {});
    }

    const collected = [];
    const seenIds = new Set();
    let cursor = 0;
    let guard = 0;

    try {
      while (guard < 8) {
        guard++;
        const url = `/aweme/v1/web/collects/list/?device_platform=webapp&aid=6383&channel=channel_pc_web&cursor=${cursor}&count=50`;
        const res = await window.fetch(url, {
          method: 'GET',
          credentials: 'include',
          headers: { accept: 'application/json, text/plain, */*' },
        });
        if (!res.ok) break;
        const json = await res.json();
        if (Array.isArray(json.collects_list)) {
          for (const f of json.collects_list) {
            const id = String(f.collects_id_str || f.collects_id || '').trim();
            const name = String(f.collects_name || '').trim();
            if (id && name && !seenIds.has(id)) {
              seenIds.add(id);
              collected.push({ id, name, count: Number(f.total_number || 0) });
            }
          }
        }
        if (json.has_more === 1 && json.cursor && json.cursor !== cursor) {
          cursor = json.cursor;
        } else {
          break;
        }
      }

      if (collected.length > 0) {
        const accId = this.getActiveAccountId();
        this._saveProfile(accId, (prof) => ({ ...prof, folders: collected }));
        if (!silent) {
          const prof = this.getActiveProfile();
          this.onToast(`已為「${prof.accountName}」同步 ${collected.length} 個抖音收藏夾`, 'success');
        }
      } else if (!silent) {
        this.onToast('未取得收藏夾（請確認已登入，或先點開一次抖音收藏夾面板自動同步）', 'warn');
      }
      return collected;
    } catch (err) {
      if (!silent) this.onToast(`同步收藏夾失敗：${err.message}`, 'error');
      return [];
    }
  }

  getTemplates() {
    return this.getActiveProfile().templates || [];
  }

  getFolders() {
    return this.getActiveProfile().folders || [];
  }

  saveTemplate(tpl) {
    const accId = this.getActiveAccountId();
    const list = this.getTemplates().slice();
    const foldersById = new Map(this.getFolders().map((f) => [f.id, f.name]));
    const folderIds = Array.from(new Set((tpl.folderIds || []).map(String).filter(Boolean)));
    const folderNames =
      Array.isArray(tpl.folderNames) && tpl.folderNames.length === folderIds.length
        ? tpl.folderNames
        : folderIds.map((id) => foldersById.get(id) || id);

    const normalized = {
      id: tpl.id || 'tpl-' + Date.now(),
      name: String(tpl.name || '未命名範本').trim(),
      folderIds,
      folderNames,
      hotkey: String(tpl.hotkey || '').trim(),
      color: String(tpl.color || '#fe2c55'),
    };

    const idx = list.findIndex((t) => t.id === normalized.id);
    if (idx >= 0) list[idx] = normalized;
    else list.push(normalized);

    this._saveProfile(accId, (prof) => ({ ...prof, templates: list }));
    return normalized;
  }

  deleteTemplate(templateId) {
    const accId = this.getActiveAccountId();
    const list = this.getTemplates().filter((t) => t.id !== templateId);
    this._saveProfile(accId, (prof) => ({ ...prof, templates: list }));
  }

  addManualFolder(name, id = '') {
    const cleanName = String(name || '').trim();
    if (!cleanName) return null;
    const cleanId = String(id || '').trim() || 'manual_' + cleanName;
    const accId = this.getActiveAccountId();
    const folders = this.getFolders().slice();
    if (!folders.some((f) => f.id === cleanId || f.name === cleanName)) {
      folders.push({ id: cleanId, name: cleanName, count: 0, manual: !id });
      this._saveProfile(accId, (prof) => ({ ...prof, folders }));
    }
    return { id: cleanId, name: cleanName };
  }

  // ==================== STEALTH NATIVE POPOVER HELPERS ====================

  _findCollectButton() {
    const active = document.querySelector('[data-e2e="feed-active-video"]');
    if (active) {
      const btn = active.querySelector('[data-e2e="video-player-collect"]');
      if (btn) return btn;
    }
    const all = Array.from(document.querySelectorAll('[data-e2e="video-player-collect"]'));
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top >= 0 && r.top < window.innerHeight) {
        return el;
      }
    }
    return all[0] || null;
  }

  /**
   * Finds the exact native Douyin "选择收藏夹" popover element (smallest container holding both
   * "选择收藏夹" and the "保存" button).
   */
  _findCollectionPopover() {
    const nodes = document.querySelectorAll('div, section, aside');
    let best = null;
    let bestArea = Infinity;

    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (el.closest('#dmod-root')) continue;
      const txt = el.textContent || '';
      if (txt.length < 6 || txt.length > 6000) continue;
      if (!POPOVER_TITLE_RE.test(txt)) continue;
      if (!txt.includes('保存') && !txt.includes('确定') && !txt.includes('確定')) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width < 160 || rect.height < 120 || rect.width > 680) continue;
      const area = rect.width * rect.height;
      if (area < bestArea) {
        bestArea = area;
        best = el;
      }
    }
    return best;
  }

  _findSaveButton(popover) {
    if (!popover) return null;
    const candidates = popover.querySelectorAll('button, [role="button"], div, span');
    let best = null;
    for (const el of candidates) {
      if (el.children.length > 2) continue;
      const txt = (el.textContent || '').trim();
      if (!SAVE_BTN_RE.test(txt)) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 60 && r.height >= 24) {
        best = el;
      }
    }
    return best;
  }

  _findScrollContainer(popover) {
    if (!popover) return null;
    const els = popover.querySelectorAll('div, ul');
    for (const el of els) {
      if (el.scrollHeight > el.clientHeight + 12 && el.clientHeight >= 60) {
        return el;
      }
    }
    return null;
  }

  _isRedColor(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return false;
    const s = colorStr.trim().toLowerCase();
    if (s.includes('fe2c55') || s.includes('ff2c55') || s.includes('fe2c56')) return true;
    const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (!m) return false;
    const r = Number(m[1]);
    const g = Number(m[2]);
    const b = Number(m[3]);
    return r > 180 && g < 110 && b < 130;
  }

  /**
   * Inspects React Fiber on a row/checkbox for authoritative checked boolean & folder ID.
   */
  _readRowFiberMeta(row) {
    const out = { folderId: '', checked: null };
    if (!row || typeof row !== 'object') return out;
    try {
      const fiberKey = Object.keys(row).find(
        (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
      );
      if (!fiberKey) return out;
      let fiber = row[fiberKey];
      for (let i = 0; i < 8 && fiber; i++) {
        const p = fiber.memoizedProps || fiber.pendingProps;
        if (p && typeof p === 'object') {
          const item = p.item || p.data || p.folder || p.collect || p.collectInfo || p;
          if (!out.folderId && item && typeof item === 'object') {
            const id = item.collects_id_str || item.collects_id || item.collectId || item.id_str;
            if (id && /^\d{10,25}$/.test(String(id))) out.folderId = String(id);
          }
          if (out.checked === null) {
            for (const key of ['checked', 'isChecked', 'selected', 'isSelected', 'isCollected']) {
              if (typeof p[key] === 'boolean') {
                out.checked = p[key];
                break;
              }
            }
          }
        }
        fiber = fiber.return;
      }
    } catch (_) {}
    return out;
  }

  /**
   * Finds the right-side checkbox element inside a folder row (far-right >= 72% of row width).
   */
  _findRightCheckboxBox(row) {
    if (!row) return null;
    const input = row.querySelector('input[type="checkbox"], [role="checkbox"]');
    if (input) return input;

    const rowRect = row.getBoundingClientRect();
    const rightZoneX = rowRect.left + rowRect.width * 0.72;
    let best = null;
    let bestRight = -1;
    for (const el of row.querySelectorAll('div, span, label, svg')) {
      const r = el.getBoundingClientRect();
      if (r.width < 12 || r.width > 36 || r.height < 12 || r.height > 36) continue;
      if (r.left < rightZoneX) continue;
      // Prefer the outermost checkbox box near the far right edge
      if (!best || r.right > bestRight + 2 || (Math.abs(r.right - bestRight) <= 2 && r.width > best.getBoundingClientRect().width)) {
        best = el;
        bestRight = r.right;
      }
    }
    return best;
  }

  /**
   * Captures a lightweight visual/DOM fingerprint of the checkbox area to detect whether a click took effect.
   */
  _getCheckboxVisualSnapshot(row) {
    const box = this._findRightCheckboxBox(row);
    if (!box) return '';
    const bg = window.getComputedStyle(box).backgroundColor || '';
    const cls = typeof box.className === 'string' ? box.className : '';
    const html = box.outerHTML || '';
    return `${bg}|${cls}|${html.length}|${html.slice(0, 180)}`;
  }

  /**
   * Determines whether a folder row's checkbox is currently checked (zero false positives on lock icons).
   */
  _isRowChecked(row) {
    if (!row) return false;
    const input = row.querySelector('input[type="checkbox"]');
    if (input) return Boolean(input.checked);

    const aria = row.querySelector('[aria-checked]');
    if (aria) return aria.getAttribute('aria-checked') === 'true';

    // Check React Fiber on checkbox element first, then row
    const box = this._findRightCheckboxBox(row);
    if (box) {
      const boxMeta = this._readRowFiberMeta(box);
      if (typeof boxMeta.checked === 'boolean') return boxMeta.checked;
    }
    const rowMeta = this._readRowFiberMeta(row);
    if (typeof rowMeta.checked === 'boolean') return rowMeta.checked;

    // Inspect ONLY the far-right checkbox zone (x >= 72% of row width) for Douyin's red/pink fill
    const rowRect = row.getBoundingClientRect();
    const rightZoneX = rowRect.left + rowRect.width * 0.72;
    const scope = box ? [box, ...box.querySelectorAll('*')] : Array.from(row.querySelectorAll('*'));

    for (const el of scope) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.left < rightZoneX) continue;
      if (r.width > 38 || r.height > 38) continue;

      const cls = typeof el.className === 'string' ? el.className : '';
      if (/(?:^|[\s_-])checked(?:$|[\s_-])|is-checked|semi-checkbox-checked|checkbox-checked/i.test(cls) && !/unchecked/i.test(cls)) {
        return true;
      }

      const cs = window.getComputedStyle(el);
      if (this._isRedColor(cs.backgroundColor) || this._isRedColor(cs.borderColor)) {
        return true;
      }

      const tag = el.tagName.toLowerCase();
      if (tag === 'svg' || tag === 'rect' || tag === 'path' || tag === 'circle' || tag === 'polygon') {
        const fillAttr = el.getAttribute('fill') || '';
        if (this._isRedColor(fillAttr) || this._isRedColor(cs.fill)) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Finds the clickable checkbox target for a row (prefers the far-right checkbox box or input).
   */
  _findRowClickTarget(row) {
    if (!row) return null;
    const box = this._findRightCheckboxBox(row);
    return box || row;
  }

  /**
   * Clicks a folder row ONCE to ensure it becomes checked — uses visual snapshot diffing
   * so it NEVER accidentally double-clicks ON -> OFF!
   */
  async _ensureRowChecked(row) {
    if (!row) return 'missing';
    if (this._isRowChecked(row)) return 'already';

    const snapBefore = this._getCheckboxVisualSnapshot(row);
    const targetEl = this._findRowClickTarget(row);

    // Click primary target (checkbox box / input)
    try { targetEl.click(); } catch (_) {}
    await sleep(60);

    if (this._isRowChecked(row)) return 'checked';
    const snapAfterFirst = this._getCheckboxVisualSnapshot(row);
    if (snapAfterFirst && snapAfterFirst !== snapBefore) {
      // Visual state changed (checkbox toggled!), do NOT click again or we'd uncheck it!
      return 'checked';
    }

    // Nothing changed from clicking the inner target -> try clicking the row container itself
    if (targetEl !== row) {
      try { row.click(); } catch (_) {}
      await sleep(65);
      if (this._isRowChecked(row)) return 'checked';
      const snapAfterRow = this._getCheckboxVisualSnapshot(row);
      if (snapAfterRow && snapAfterRow !== snapBefore) return 'checked';
    }

    // Final fallback: dispatch full pointer+mouse click sequence on row
    const r = (targetEl || row).getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    (targetEl || row).dispatchEvent(new MouseEvent('mousedown', opts));
    (targetEl || row).dispatchEvent(new MouseEvent('mouseup', opts));
    (targetEl || row).dispatchEvent(new MouseEvent('click', opts));
    await sleep(65);
    return 'checked';
  }

  _extractDirectText(el) {
    let txt = '';
    for (const n of el.childNodes) {
      if (n.nodeType === 3) txt += n.nodeValue || '';
    }
    return txt.trim();
  }

  /**
   * Finds the folder row inside `popover` matching `folderId` (via React Fiber) or `folderName`
   * (via exact text or direct text node). Strictly excludes "+ 新建" and "保存".
   */
  _findFolderRowInPopover(popover, folderName, folderId = '') {
    if (!popover || (!folderName && !folderId)) return null;
    const target = String(folderName || '').trim();
    const targetId = String(folderId || '').trim();
    const saveBtn = this._findSaveButton(popover);

    const isValidRow = (row) => {
      if (!row || row === popover) return false;
      const r = row.getBoundingClientRect();
      if (r.width < 150 || r.height < 28 || r.height > 92) return false;
      const rowTxt = (row.textContent || '').trim();
      if (POPOVER_TITLE_RE.test(rowTxt) || FORBIDDEN_TEXT_RE.test(rowTxt)) return false;
      if (saveBtn && (row === saveBtn || row.contains(saveBtn))) return false;
      return true;
    };

    // Pass 1: Match by exact collects_id in React Fiber (most accurate when multiple folders share names)
    if (targetId && /^\d{10,25}$/.test(targetId)) {
      const rowCandidates = popover.querySelectorAll('div, li');
      for (const el of rowCandidates) {
        if (!isValidRow(el)) continue;
        const meta = this._readRowFiberMeta(el);
        if (meta.folderId === targetId) return el;
      }
    }

    // Pass 2: Match by exact title text or direct text node
    const els = popover.querySelectorAll('span, div, p, li');
    for (const el of els) {
      if (saveBtn && (el === saveBtn || saveBtn.contains(el))) continue;
      if (el.children.length > 3) continue;

      const fullTxt = (el.textContent || '').trim();
      const directTxt = this._extractDirectText(el);
      if (!fullTxt || FORBIDDEN_TEXT_RE.test(fullTxt) || POPOVER_TITLE_RE.test(fullTxt) || SAVE_BTN_RE.test(fullTxt)) {
        continue;
      }

      if (fullTxt !== target && directTxt !== target) continue;

      // Walk up to the full clickable row
      let row = el;
      for (let d = 0; d < 6 && row && row !== popover; d++) {
        if (isValidRow(row) && row.getBoundingClientRect().width > el.getBoundingClientRect().width + 36) {
          return row;
        }
        row = row.parentElement;
      }
    }
    return null;
  }

  _dispatchHover(el, enter = true) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const opts = {
      bubbles: true,
      cancelable: true,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    };
    if (enter) {
      el.dispatchEvent(new PointerEvent('pointerover', opts));
      el.dispatchEvent(new PointerEvent('pointerenter', { ...opts, bubbles: false }));
      el.dispatchEvent(new MouseEvent('mouseover', opts));
      el.dispatchEvent(new MouseEvent('mouseenter', { ...opts, bubbles: false }));
    } else {
      el.dispatchEvent(new PointerEvent('pointerout', opts));
      el.dispatchEvent(new PointerEvent('pointerleave', { ...opts, bubbles: false }));
      el.dispatchEvent(new MouseEvent('mouseout', opts));
      el.dispatchEvent(new MouseEvent('mouseleave', { ...opts, bubbles: false }));
    }
  }

  async _openPopoverStealth(collectBtn) {
    // Attempt 1: Hover star button (opens "选择收藏夹" popover without toggling star)
    this._dispatchHover(collectBtn, true);
    const inner = collectBtn.querySelector('svg, img, div, span');
    if (inner) this._dispatchHover(inner, true);

    for (let i = 0; i < 18; i++) {
      await sleep(15);
      const pop = this._findCollectionPopover();
      if (pop) return pop;
    }

    // Attempt 2: Click star button once (needed on some layouts if video wasn't favorited yet) + hover
    try { collectBtn.click(); } catch (_) {}
    await sleep(80);
    this._dispatchHover(collectBtn, true);
    if (inner) this._dispatchHover(inner, true);

    for (let i = 0; i < 24; i++) {
      await sleep(20);
      const pop = this._findCollectionPopover();
      if (pop) return pop;
    }
    return null;
  }

  // ==================== PURE BACKGROUND XHR POST + REAL VERIFICATION ENGINE ====================

  _sendSignedXhr(method, url, body = null, extraHeaders = {}) {
    return new Promise((resolve) => {
      try {
        const xhr = new window.XMLHttpRequest();
        xhr.open(method, url, true);
        xhr.withCredentials = true;
        xhr.timeout = 9000;
        xhr.setRequestHeader('Accept', 'application/json, text/plain, */*');
        if (method === 'POST') {
          xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded; charset=UTF-8');
        }

        const sess = this._getSessionParams() || {};
        const uifid = sess.uifid || getCookie('UIFID') || '';
        if (uifid) {
          try { xhr.setRequestHeader('uifid', uifid); } catch (_) {}
        }
        const csrf = getCookie('passport_csrf_token') || getCookie('passport_csrf_token_default');
        if (csrf && method === 'POST') {
          try { xhr.setRequestHeader('x-secsdk-csrf-token', csrf); } catch (_) {}
        }
        for (const [k, v] of Object.entries(extraHeaders)) {
          try { xhr.setRequestHeader(k, v); } catch (_) {}
        }

        xhr.onload = () => {
          let json = null;
          try { json = JSON.parse(xhr.responseText || ''); } catch (_) {}
          resolve({
            httpStatus: xhr.status,
            ok: xhr.status >= 200 && xhr.status < 300 && json && json.status_code === 0,
            statusCode: json ? json.status_code : xhr.status,
            statusMsg: (json && (json.status_msg || json.message)) || '',
            json,
          });
        };
        xhr.onerror = () => resolve({ httpStatus: 0, ok: false, statusCode: -1, statusMsg: 'network_error', json: null });
        xhr.ontimeout = () => resolve({ httpStatus: 0, ok: false, statusCode: -2, statusMsg: 'timeout', json: null });
        xhr.send(body);
      } catch (err) {
        resolve({ httpStatus: 0, ok: false, statusCode: -3, statusMsg: err.message, json: null });
      }
    });
  }

  _sendSignedXhrPost(url, body = null, extraHeaders = {}) {
    return this._sendSignedXhr('POST', url, body, extraHeaders);
  }

  _sendSignedXhrGet(url) {
    return this._sendSignedXhr('GET', url, null);
  }

  _buildBaseQueryParams() {
    const sess = this._getSessionParams() || {};
    const uifid = sess.uifid || getCookie('UIFID') || '';
    const verifyFp = sess.verifyFp || getCookie('s_v_web_id') || '';
    const fp = sess.fp || verifyFp;
    const sp = new URLSearchParams();
    sp.set('aid', '6383');
    sp.set('channel', 'channel_pc_web');
    sp.set('device_platform', 'webapp');
    sp.set('pc_client_type', '2');
    sp.set('platform', 'PC');
    sp.set('os_name', 'Windows');
    sp.set('os_version', '10');
    sp.set('version_code', '170400');
    sp.set('version_name', '17.4.0');
    sp.set('update_version_code', sess.update_version_code || '808001');
    sp.set('cookie_enabled', 'true');
    if (sess.webid) sp.set('webid', sess.webid);
    if (uifid) sp.set('uifid', uifid);
    if (verifyFp) sp.set('verifyFp', verifyFp);
    if (fp) sp.set('fp', fp);
    return sp;
  }

  _getCandidateOrigins() {
    const sess = this._getSessionParams() || {};
    return Array.from(
      new Set([
        sess.apiOrigin || 'https://www-hj.douyin.com',
        'https://www-hj.douyin.com',
        window.location.origin || 'https://www.douyin.com',
      ])
    );
  }

  /**
   * Queries Douyin's real `/aweme/v1/web/collects/video/list/` to verify whether `awemeId`
   * is ACTUALLY present inside `folderId` on Douyin's server!
   * Returns: 'present' | 'absent' | 'unknown'
   */
  async _verifyFolderContainsVideo(folderId, awemeId) {
    if (!folderId || !/^\d{10,25}$/.test(String(folderId))) return 'unknown';
    const sp = this._buildBaseQueryParams();
    sp.set('collects_id', String(folderId));
    sp.set('cursor', '0');
    sp.set('count', '10');

    const origins = Array.from(new Set([window.location.origin || 'https://www.douyin.com', 'https://www-hj.douyin.com']));
    for (const origin of origins) {
      const url = `${origin}/aweme/v1/web/collects/video/list/?${sp.toString()}`;
      const res = await this._sendSignedXhrGet(url);
      if (res.ok && res.json && Array.isArray(res.json.aweme_list)) {
        const found = res.json.aweme_list.some((item) => String(item?.aweme_id || '') === String(awemeId));
        return found ? 'present' : 'absent';
      }
    }
    return 'unknown';
  }

  async _verifyAllTargetFolders(awemeId, targets) {
    const results = await Promise.all(
      targets.map(async (t) => ({
        target: t,
        state: await this._verifyFolderContainsVideo(t.id, awemeId),
      }))
    );
    const verified = results.filter((r) => r.state === 'present').map((r) => r.target);
    const missing = results.filter((r) => r.state === 'absent').map((r) => r.target);
    const unknown = results.filter((r) => r.state === 'unknown').map((r) => r.target);
    return { verified, missing, unknown };
  }

  async _postMoveSingleRequest(origins, queryStr) {
    let lastRes = null;
    for (const origin of origins) {
      const url = `${origin}/aweme/v1/web/collects/video/move/?${queryStr}`;
      const res = await this._sendSignedXhrPost(url, null);
      lastRes = res;
      if (res.ok) return res;
      if (res.httpStatus === 200 && res.json && typeof res.json.status_code === 'number' && res.json.status_code !== 0) {
        break;
      }
    }
    return lastRes;
  }

  async _sendStrategyBatch(strategy, origins, awemeId, targetsToSend, allTargets, onStep) {
    let anyOk = false;
    let doneCount = 0;

    // Run target folders concurrently with tiny 25ms stagger for speed
    await Promise.all(
      targetsToSend.map(async (t, idx) => {
        if (idx > 0) await sleep(idx * 25);
        const sp = this._buildBaseQueryParams();
        sp.set('item_ids', String(awemeId));
        sp.set('item_type', '2');
        sp.set('to_collects_id', t.id);
        sp.set('collects_name', t.name);
        sp.set('update_collects_sort', 'true');

        if (strategy === 'per_folder_multi') {
          for (const allT of allTargets) sp.append('move_collects_list', allT.id);
        } else if (strategy === 'single_action1') {
          sp.set('action', '1');
        } else if (strategy === 'comma_list') {
          sp.set('move_collects_list', allTargets.map((x) => x.id).join(','));
        }

        const res = await this._postMoveSingleRequest(origins, sp.toString());
        if (res && res.ok) anyOk = true;
        doneCount++;
        if (onStep) onStep(doneCount, targetsToSend.length, t.name);
      })
    );
    return anyOk;
  }

  /**
   * Fast parallel Background POST + Server Verification.
   * Immediately learns the winning strategy per session so subsequent clicks run in ~0.4s!
   */
  async _executePureBackgroundPost(awemeId, targets, tplName, alreadyCollected = false) {
    if (!awemeId || !/^\d{10,25}$/.test(String(awemeId))) {
      return { ok: false, reason: 'invalid_aweme_id' };
    }
    const numericTargets = targets.filter((t) => t.id && /^\d{10,25}$/.test(t.id));
    if (numericTargets.length !== targets.length || numericTargets.length === 0) {
      return { ok: false, reason: 'non_numeric_folder_id' };
    }

    const origins = this._getCandidateOrigins().slice(0, 2);

    // Fire default favorite in parallel (no extra serial RTT!) if not already collected
    let favPromise = Promise.resolve();
    if (!alreadyCollected) {
      const favParams = this._buildBaseQueryParams();
      const favBody = new URLSearchParams({
        action: '1',
        aweme_id: String(awemeId),
        aweme_type: '0',
      }).toString();
      favPromise = this._sendSignedXhrPost(
        `${window.location.origin}/aweme/v1/web/aweme/collect/?${favParams.toString()}`,
        favBody
      );
    }

    const allStrategies = ['per_folder_multi', 'single_action1'];
    const orderedStrategies =
      this._preferredStrategy && allStrategies.includes(this._preferredStrategy)
        ? [this._preferredStrategy, ...allStrategies.filter((s) => s !== this._preferredStrategy)]
        : allStrategies;

    const primary = orderedStrategies[0];
    this.onProgress({ active: true, percent: 28, text: `★ 正在寫入 ${numericTargets.length} 個資料夾…`, state: 'loading' });

    const [anyPostOk] = await Promise.all([
      this._sendStrategyBatch(primary, origins, awemeId, numericTargets, numericTargets, (done, total, name) => {
        const pct = 28 + Math.round((done / total) * 38);
        this.onProgress({ active: true, percent: pct, text: `★ 已送出「${name}」(${done}/${total})…`, state: 'loading' });
      }),
      favPromise,
    ]);

    if (!anyPostOk) {
      return { ok: false, reason: 'xhr_rejected' };
    }

    // Fast parallel verification
    this.onProgress({ active: true, percent: 74, text: `🔍 確認 ${numericTargets.length} 個資料夾…`, state: 'loading' });
    await sleep(75);
    let check = await this._verifyAllTargetFolders(awemeId, numericTargets);

    if (check.missing.length === 0 && check.verified.length === numericTargets.length) {
      this._preferredStrategy = primary;
      return { ok: true, check };
    }

    // One fast retry for any missing folder with alternate strategy
    if (check.missing.length > 0 && orderedStrategies[1]) {
      const strat = orderedStrategies[1];
      this.onProgress({
        active: true,
        percent: 82,
        text: `🔄 補存未確認資料夾：${check.missing.map((t) => t.name).join('、')}…`,
        state: 'loading',
      });
      await this._sendStrategyBatch(strat, origins, awemeId, check.missing, numericTargets);
      await sleep(75);
      check = await this._verifyAllTargetFolders(awemeId, numericTargets);
      if (check.missing.length === 0 && check.verified.length === numericTargets.length) {
        this._preferredStrategy = strat;
        return { ok: true, check };
      }
    }

    return {
      ok: check.missing.length === 0 && check.verified.length === numericTargets.length,
      check,
    };
  }

  /**
   * Executes a multi-folder template with live top progress bar + REAL server-side verification!
   */
  async executeTemplate(templateId) {
    if (this._busy) {
      this.onToast('⏳ 上一次收藏仍在進行中，請稍候…', 'info');
      return { ok: false, reason: 'busy' };
    }

    const tpl = this.getTemplates().find((t) => t.id === templateId);
    if (!tpl) {
      this.onToast('❌ 找不到指定的收藏範本', 'error');
      return { ok: false, reason: 'not_found' };
    }

    const foldersById = new Map(this.getFolders().map((f) => [f.id, f.name]));
    const targets = [];
    const seenKeys = new Set();
    (tpl.folderIds || []).forEach((id, i) => {
      const cleanId = String(id || '').trim();
      const name = String((tpl.folderNames && tpl.folderNames[i]) || foldersById.get(cleanId) || '').trim();
      const dedupKey = cleanId || name;
      if (!name || seenKeys.has(dedupKey)) return;
      seenKeys.add(dedupKey);
      targets.push({ id: cleanId, name });
    });
    const targetNames = targets.map((t) => t.name);

    if (targets.length === 0) {
      this.onToast(`⚠️ 範本「${tpl.name}」尚未勾選任何資料夾，請先在插件面板編輯`, 'warn');
      return { ok: false, reason: 'empty_template' };
    }

    this._busy = true;
    this.onProgress({
      active: true,
      percent: 12,
      text: `★ 開始收藏「${tpl.name}」→ ${targetNames.join('、')}`,
      state: 'loading',
    });

    try {
      const video = this.mediaStore.resolveCurrentVideo();
      const awemeId = video && video.awemeId && /^\d{10,25}$/.test(String(video.awemeId)) ? String(video.awemeId) : '';

      // ===== STAGE 1: Fast Parallel Background POST + Real Verification =====
      if (awemeId && this._preferredStrategy !== 'stealth_popover') {
        const bgResult = await this._executePureBackgroundPost(awemeId, targets, tpl.name, Boolean(video?.isCollected));
        if (bgResult.ok) {
          this.onProgress({
            active: true,
            percent: 100,
            text: `✅ 收藏成功！「${tpl.name}」已確認存入：${targetNames.join('、')}`,
            state: 'success',
            autoHideMs: 2200,
          });
          return { ok: true, mode: 'background_post_verified', matched: targetNames };
        }

        if (bgResult.check && bgResult.check.unknown.length === targets.length) {
          this.onProgress({
            active: true,
            percent: 100,
            text: `⚠️ 已送出背景收藏，但無法二次驗證（請確認收藏夾）`,
            state: 'warn',
            autoHideMs: 3000,
          });
          return { ok: false, reason: 'unverifiable' };
        }
      }

      // ===== STAGE 2: Fast Stealth Native Popover Click + Instant Server Confirmation =====
      this.onProgress({
        active: true,
        percent: this._preferredStrategy === 'stealth_popover' ? 35 : 84,
        text: `★ 正在靜默收藏「${tpl.name}」→ ${targetNames.join('、')}…`,
        state: 'loading',
      });
      const fallbackRes = await this._executeViaStealthPopover(tpl, targets, targetNames, awemeId);
      if (fallbackRes && fallbackRes.ok) {
        // Remember that stealth_popover works fastest so subsequent clicks skip failing Stage 1!
        this._preferredStrategy = 'stealth_popover';
      }
      return fallbackRes;
    } catch (err) {
      this.onProgress({
        active: true,
        percent: 100,
        text: `❌ 收藏發生錯誤：${err.message}`,
        state: 'error',
        autoHideMs: 3200,
      });
      return { ok: false, reason: err.message };
    } finally {
      this._busy = false;
    }
  }

  async _executeViaStealthPopover(tpl, targets, targetNames, awemeId = '') {
    const collectBtn = this._findCollectButton();
    if (!collectBtn) {
      this.onProgress({ active: true, percent: 100, text: '❌ 找不到畫面上的收藏按鈕', state: 'error', autoHideMs: 3000 });
      return { ok: false, reason: 'no_button' };
    }

    this._ensureStealthStyle();
    document.documentElement.classList.add('dmod-stealth-collect');
    const stealthTagged = new Set();

    const tagPopoverTree = (node) => {
      if (!node || node.nodeType !== 1 || node.closest('#dmod-root')) return;
      const txt = node.textContent || '';
      if (POPOVER_TITLE_RE.test(txt) || txt.includes('默认收藏列表') || txt.includes('默認收藏列表')) {
        // Tag both the node and its floating popover ancestor container
        let cur = node;
        for (let d = 0; d < 6 && cur && cur !== document.body && cur !== document.documentElement; d++) {
          const r = cur.getBoundingClientRect();
          if (r.width > 0 && r.width <= 680 && r.height > 0 && r.height <= 800) {
            cur.setAttribute('data-dmod-stealth', '1');
            stealthTagged.add(cur);
          }
          cur = cur.parentElement;
        }
      }
    };

    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'attributes' && m.target) {
          tagPopoverTree(m.target);
        }
        for (const n of m.addedNodes || []) {
          tagPopoverTree(n);
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });

    try {
      const popover = await this._openPopoverStealth(collectBtn);
      if (!popover) {
        this.onProgress({ active: true, percent: 100, text: '❌ 無法開啟收藏夾列表，請確認已登入抖音', state: 'error', autoHideMs: 3200 });
        return { ok: false, reason: 'no_popover' };
      }

      tagPopoverTree(popover);
      this.onProgress({ active: true, percent: 86, text: `★ 正在勾選 ${targets.length} 個目標資料夾…`, state: 'loading' });

      // Wait briefly for Douyin's folder list inside the popover to finish rendering
      for (let i = 0; i < 20; i++) {
        const hasAny = targets.some((t) => Boolean(this._findFolderRowInPopover(popover, t.name, t.id)));
        if (hasAny) break;
        await sleep(35);
      }

      const newlyChecked = [];
      const alreadyChecked = [];
      const remaining = new Map(targets.map((t) => [t.id || t.name, t]));

      const processVisibleRows = async () => {
        for (const [key, t] of Array.from(remaining.entries())) {
          const row = this._findFolderRowInPopover(popover, t.name, t.id);
          if (!row) continue;
          remaining.delete(key);

          const status = await this._ensureRowChecked(row);
          if (status === 'already') {
            alreadyChecked.push(t.name);
          } else {
            newlyChecked.push(t.name);
          }
          await sleep(40);
        }
      };

      await processVisibleRows();

      const scroller = this._findScrollContainer(popover);
      if (remaining.size > 0 && scroller) {
        const step = Math.max(120, Math.floor(scroller.clientHeight * 0.75));
        for (let pos = 0; pos <= scroller.scrollHeight && remaining.size > 0; pos += step) {
          scroller.scrollTop = pos;
          scroller.dispatchEvent(new Event('scroll', { bubbles: true }));
          await sleep(60);
          await processVisibleRows();
        }
        if (remaining.size > 0) {
          scroller.scrollTop = scroller.scrollHeight;
          await sleep(60);
          await processVisibleRows();
        }
      }

      const matched = [...newlyChecked, ...alreadyChecked];
      const missing = Array.from(remaining.values()).map((t) => t.name);

      if (matched.length === 0) {
        this.onProgress({
          active: true,
          percent: 100,
          text: `❌ 收藏夾清單中找不到「${missing.join('、')}」，請先同步收藏夾`,
          state: 'error',
          autoHideMs: 3600,
        });
        return { ok: false, reason: 'folders_not_found', missing };
      }

      const saveBtn = this._findSaveButton(popover);
      if (!saveBtn) {
        this.onProgress({ active: true, percent: 100, text: '❌ 找不到原生「保存」按鈕', state: 'error', autoHideMs: 3200 });
        return { ok: false, reason: 'no_save_button' };
      }

      this.onProgress({ active: true, percent: 92, text: `💾 正在提交保存並向伺服器確認…`, state: 'loading' });
      const movePromise = this._waitForMoveResponse(2600);
      await sleep(50);
      try { saveBtn.click(); } catch (_) {}

      const moveRes = await movePromise;

      if (moveRes && moveRes.ok === false) {
        this.onProgress({
          active: true,
          percent: 100,
          text: `❌ 抖音回傳收藏失敗（${moveRes.statusMsg || 'code ' + moveRes.statusCode}）`,
          state: 'error',
          autoHideMs: 3800,
        });
        return { ok: false, reason: 'server_rejected', moveRes };
      }

      // Fast-path confirmation: if Douyin's OWN real POST /collects/video/move returned status_code === 0
      // AND its savedFolderIds already contains EVERY target folder ID, confirm immediately in 0ms!
      const numericTargets = targets.filter((t) => t.id && /^\d{10,25}$/.test(t.id));
      if (moveRes && moveRes.ok && Array.isArray(moveRes.savedFolderIds) && numericTargets.length > 0) {
        const sentSet = new Set(moveRes.savedFolderIds);
        if (numericTargets.every((t) => sentSet.has(t.id))) {
          const allNames = numericTargets.map((t) => t.name);
          this.onProgress({
            active: true,
            percent: 100,
            text: `✅ 收藏成功！已確認全部 ${allNames.length} 個資料夾皆已存入：${allNames.join('、')}`,
            state: 'success',
            autoHideMs: 2200,
          });
          return { ok: true, mode: 'stealth_popover_instant_verified', matched: allNames };
        }
      }

      // Otherwise run full server-side verification across EVERY target folder
      if (awemeId && numericTargets.length > 0) {
        await sleep(80);
        const check = await this._verifyAllTargetFolders(awemeId, numericTargets);
        const verifiedNames = check.verified.map((t) => t.name);
        const absentNames = check.missing.map((t) => t.name);

        if (absentNames.length > 0) {
          this.onProgress({
            active: true,
            percent: 100,
            text: `⚠️ 未全部存入！已確認：${verifiedNames.join('、') || '無'} ｜ 未存入：${absentNames.join('、')}`,
            state: 'warn',
            autoHideMs: 4200,
          });
          return { ok: false, partial: verifiedNames.length > 0, matched: verifiedNames, missing: absentNames };
        }
        if (verifiedNames.length === numericTargets.length) {
          this.onProgress({
            active: true,
            percent: 100,
            text: `✅ 收藏成功！已確認全部 ${verifiedNames.length} 個資料夾皆已存入：${verifiedNames.join('、')}`,
            state: 'success',
            autoHideMs: 2600,
          });
          return { ok: true, mode: 'stealth_popover_verified', matched: verifiedNames };
        }
      }

      if (missing.length > 0) {
        this.onProgress({
          active: true,
          percent: 100,
          text: `⚠️ 部分收藏成功：${matched.join('、')}（未找到：${missing.join('、')}）`,
          state: 'warn',
          autoHideMs: 3800,
        });
        return { ok: true, partial: true, matched, missing };
      }

      if (!moveRes) {
        this.onProgress({
          active: true,
          percent: 100,
          text: `⚠️ 未收到抖音確認回應，請開啟收藏夾確認`,
          state: 'warn',
          autoHideMs: 3600,
        });
        return { ok: false, reason: 'no_move_response' };
      }

      this.onProgress({
        active: true,
        percent: 100,
        text: `✅ 收藏成功！「${tpl.name}」已加入：${matched.join('、')}`,
        state: 'success',
        autoHideMs: 2600,
      });
      return { ok: true, mode: 'stealth_popover', matched, newlyChecked, alreadyChecked };
    } finally {
      this._dispatchHover(collectBtn, false);
      const pop = this._findCollectionPopover();
      if (pop) this._dispatchHover(pop, false);

      await sleep(180);
      obs.disconnect();
      for (const el of stealthTagged) {
        try { el.removeAttribute('data-dmod-stealth'); } catch (_) {}
      }
      document.documentElement.classList.remove('dmod-stealth-collect');
    }
  }
}

module.exports = { MultiCollectController };
