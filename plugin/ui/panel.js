'use strict';

const { UI_ELEMENT_META } = require('../core/config');
const { PANEL_CSS } = require('./styles');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function matchHotkeyEvent(e, hotkeyStr) {
  if (!hotkeyStr || !e || !e.key) return false;
  const parts = hotkeyStr.toLowerCase().split('+').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return false;
  const key = parts[parts.length - 1];
  const needCtrl = parts.includes('ctrl') || parts.includes('control');
  const needAlt = parts.includes('alt');
  const needShift = parts.includes('shift');
  return (
    Boolean(e.ctrlKey) === needCtrl &&
    Boolean(e.altKey) === needAlt &&
    Boolean(e.shiftKey) === needShift &&
    e.key.toLowerCase() === key
  );
}

class ModPanelUI {
  constructor({ configStore, mediaStore, cleanScreen, uiElements, multiCollect, optimizer, downloader }) {
    this.configStore = configStore;
    this.mediaStore = mediaStore;
    this.cleanScreen = cleanScreen;
    this.uiElements = uiElements;
    this.multiCollect = multiCollect;
    this.optimizer = optimizer;
    this.downloader = downloader;

    this.isOpen = false;
    this.activeTab = 'clean'; // 'clean' | 'ui' | 'collect' | 'opt' | 'dl'
    this.editingTemplateId = null;
    this.droRunning = false;
    this._selectedStreamIdx = 0;

    this.rootEl = null;
    this.fabEl = null;
    this.dockEl = null;
    this.drawerEl = null;
    this.bodyEl = null;
    this.toastWrapEl = null;
    this.topProgressEl = null;
    this._topProgressHideTimer = null;
    this.speedHudEl = null;
    this._hudTimer = null;
  }

  init() {
    if (typeof document === 'undefined') return;
    this._injectStyles();
    this._mountRoot();
    this._bindFullscreenSync();
    this._bindContextMenu();
    this._bindGlobalHotkeys();

    this.configStore.subscribe(() => {
      this._renderFab();
      this._renderDock();
      this._syncRightBarCollectButtons();
      if (this.isOpen) this._renderBody();
    });

    this.mediaStore.subscribe((ev) => {
      if (ev === 'active-change') {
        this._syncRightBarCollectButtons();
        if (this.isOpen && this.activeTab === 'dl') {
          this._selectedStreamIdx = 0;
          this._renderBody();
        }
      }
    });

    this._hudTimer = setInterval(() => {
      this._updateSpeedHud();
      this._syncRightBarCollectButtons();
      if (this.isOpen && this.activeTab === 'opt') {
        this._updateOptLiveSection();
      }
    }, 1200);

    // Initial right-bar sync
    setTimeout(() => this._syncRightBarCollectButtons(), 1200);

    // Check DRO status once
    this._refreshDroStatus();
  }

  updateCollectProgress({ active = true, percent = 0, text = '', state = 'loading', autoHideMs = 0 } = {}) {
    this._syncFullscreenHost();
    if (!this.topProgressEl) return;

    if (this._topProgressHideTimer) {
      clearTimeout(this._topProgressHideTimer);
      this._topProgressHideTimer = null;
    }

    if (!active) {
      this.topProgressEl.classList.remove('active', 'success', 'warn', 'error');
      return;
    }

    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    this.topProgressEl.classList.remove('success', 'warn', 'error');
    if (state === 'success' || state === 'warn' || state === 'error') {
      this.topProgressEl.classList.add(state);
    }
    this.topProgressEl.classList.add('active');

    const lineFill = this.topProgressEl.querySelector('.dmod-top-line-fill');
    const pillFill = this.topProgressEl.querySelector('.dmod-top-pill-bar > div');
    const textEl = this.topProgressEl.querySelector('.dmod-top-pill-text');
    const pctEl = this.topProgressEl.querySelector('.dmod-top-pill-pct');

    if (lineFill) lineFill.style.width = `${clamped}%`;
    if (pillFill) pillFill.style.width = `${clamped}%`;
    if (textEl && text) textEl.textContent = text;
    if (pctEl) pctEl.textContent = `${clamped}%`;

    if (autoHideMs > 0) {
      this._topProgressHideTimer = setTimeout(() => {
        this._topProgressHideTimer = null;
        this.topProgressEl?.classList.remove('active', 'success', 'warn', 'error');
      }, autoHideMs);
    }
  }

  showToast(message, type = 'info', durationMs = 3000) {
    this._syncFullscreenHost();
    if (!this.toastWrapEl) return;
    const el = document.createElement('div');
    el.className = `dmod-toast ${type}`;
    el.textContent = message;
    this.toastWrapEl.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, durationMs);
  }

  _injectStyles() {
    if (document.getElementById('dmod-panel-style')) return;
    const style = document.createElement('style');
    style.id = 'dmod-panel-style';
    style.textContent = PANEL_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  _mountRoot() {
    if (document.getElementById('dmod-root')) return;
    const root = document.createElement('div');
    root.id = 'dmod-root';

    const fab = document.createElement('div');
    fab.id = 'dmod-fab';
    fab.title = '開啟抖音增強插件設定 (Alt+M)';
    fab.addEventListener('click', () => this.toggleDrawer());

    const dock = document.createElement('div');
    dock.id = 'dmod-dock';

    const drawer = document.createElement('div');
    drawer.id = 'dmod-drawer';
    drawer.innerHTML = `
      <div class="dmod-header" id="dmod-header" title="按住拖曳移動視窗，雙擊重置位置與大小">
        <div class="dmod-title">
          <span>⚡ 抖音 PC 增強插件</span>
          <span class="dmod-badge">v1.0</span>
        </div>
        <div style="display:flex;gap:4px;align-items:center;">
          <button class="dmod-icon-btn" id="dmod-reset-rect-btn" title="重置視窗位置與大小">↺</button>
          <button class="dmod-icon-btn" id="dmod-quick-clean-btn" title="快速切換清屏 (J / Alt+C)">✨</button>
          <button class="dmod-icon-btn" id="dmod-close-btn" title="關閉面板 (右鍵 / ESC / Alt+M)">✕</button>
        </div>
      </div>
      <div class="dmod-tabs">
        <button class="dmod-tab active" data-tab="clean">清屏透明</button>
        <button class="dmod-tab" data-tab="ui">獨立UI</button>
        <button class="dmod-tab" data-tab="collect">多夾收藏</button>
        <button class="dmod-tab" data-tab="opt">流暢優化</button>
        <button class="dmod-tab" data-tab="dl">影片下載</button>
      </div>
      <div class="dmod-body" id="dmod-body"></div>
      <div class="dmod-resize-handle n" data-dir="n"></div>
      <div class="dmod-resize-handle s" data-dir="s"></div>
      <div class="dmod-resize-handle e" data-dir="e"></div>
      <div class="dmod-resize-handle w" data-dir="w"></div>
      <div class="dmod-resize-handle ne" data-dir="ne"></div>
      <div class="dmod-resize-handle nw" data-dir="nw"></div>
      <div class="dmod-resize-handle se" data-dir="se"></div>
      <div class="dmod-resize-handle sw" data-dir="sw"></div>
    `;

    const topProgress = document.createElement('div');
    topProgress.id = 'dmod-top-progress';
    topProgress.innerHTML = `
      <div class="dmod-top-line-track"><div class="dmod-top-line-fill"></div></div>
      <div class="dmod-top-pill">
        <div class="dmod-top-pill-row">
          <span class="dmod-top-pill-text">正在收藏…</span>
          <span class="dmod-top-pill-pct">0%</span>
        </div>
        <div class="dmod-top-pill-bar"><div></div></div>
      </div>
    `;

    const toasts = document.createElement('div');
    toasts.id = 'dmod-toasts';

    root.appendChild(fab);
    root.appendChild(dock);
    root.appendChild(drawer);
    root.appendChild(topProgress);
    root.appendChild(toasts);
    const mountHost = document.fullscreenElement || document.webkitFullscreenElement || document.body;
    mountHost.appendChild(root);

    this.rootEl = root;
    this.fabEl = fab;
    this.dockEl = dock;
    this.drawerEl = drawer;
    this.bodyEl = drawer.querySelector('#dmod-body');
    this.topProgressEl = topProgress;
    this.toastWrapEl = toasts;

    drawer.querySelector('#dmod-close-btn').addEventListener('click', () => this.setOpen(false));
    drawer.querySelector('#dmod-quick-clean-btn').addEventListener('click', () => this.cleanScreen.toggleKeepClean());
    drawer.querySelector('#dmod-reset-rect-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      this._resetPanelRect();
    });

    drawer.querySelectorAll('.dmod-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab;
        drawer.querySelectorAll('.dmod-tab').forEach((b) => b.classList.toggle('active', b === btn));
        if (this.activeTab === 'opt') this._refreshDroStatus();
        this._renderBody();
      });
    });

    this._bindPanelDragAndResize();
    this._applyPanelRect();
    this._renderFab();
    this._renderDock();
  }

  /**
   * Re-parents #dmod-root into document.fullscreenElement when entering HTML5 Fullscreen,
   * and back to document.body on exit so all plugin UI works seamlessly in Fullscreen!
   */
  _syncFullscreenHost() {
    if (!this.rootEl || typeof document === 'undefined') return;
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    const targetHost = fsEl || document.body;
    if (targetHost && this.rootEl.parentElement !== targetHost) {
      targetHost.appendChild(this.rootEl);
    }
    this._applyPanelRect();
    this._applyDockPosition();
  }

  _bindFullscreenSync() {
    const sync = () => {
      this._syncFullscreenHost();
      setTimeout(() => this._syncFullscreenHost(), 120);
    };
    document.addEventListener('fullscreenchange', sync, true);
    document.addEventListener('webkitfullscreenchange', sync, true);
    window.addEventListener('resize', () => {
      this._applyPanelRect();
      this._applyDockPosition();
    });
  }

  _findDouyinContextMenu(clickX, clickY) {
    const MENU_KW_RE = /清屏|壁纸|壁紙|复制|複製|不感兴趣|不感興趣|举报|舉報|下载|下載|小窗|全屏|画中画|畫中畫|链接|連結|分享|倍速|连播|連播|反馈|回饋|动态壁纸|詳情|详情|收藏|点赞|點讚/;
    const rootScope = document.fullscreenElement || document.webkitFullscreenElement || document.body;
    const candidates = rootScope.querySelectorAll('ul, div, menu, nav');

    let bestMenu = null;
    let bestScore = -1;

    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (el.closest('#dmod-root')) continue;
      if (el.children.length < 2 || el.children.length > 24) continue;

      const r = el.getBoundingClientRect();
      if (r.width < 95 || r.width > 360 || r.height < 48 || r.height > 640) continue;

      // Must be near the right-click coordinates
      const dx = Math.max(0, r.left - clickX, clickX - r.right);
      const dy = Math.max(0, r.top - clickY, clickY - r.bottom);
      if (dx > 280 || dy > 280) continue;

      const txt = (el.textContent || '').trim();
      if (txt.length < 4 || txt.length > 600) continue;
      // Exclude the collection folder picker popover ("选择收藏夹")
      if (/选择收藏夹|選擇收藏夾|默认收藏列表|默認收藏列表/.test(txt)) continue;

      // Check how many direct children look like stacked menu items
      let itemLikeCount = 0;
      let kwHits = 0;
      for (const child of Array.from(el.children)) {
        if (child.classList.contains('dmod-ctx-item') || child.classList.contains('dmod-ctx-divider')) {
          itemLikeCount++;
          continue;
        }
        const cr = child.getBoundingClientRect();
        if (cr.width >= r.width * 0.55 && cr.height >= 20 && cr.height <= 56) {
          itemLikeCount++;
          if (MENU_KW_RE.test(child.textContent || '')) kwHits++;
        }
      }

      if (itemLikeCount < 2) continue;
      if (kwHits === 0 && !MENU_KW_RE.test(txt)) continue;

      // Prefer the tightest list container with the most matching menu rows closest to click
      const dist = dx + dy;
      const score = kwHits * 100 + itemLikeCount * 10 - dist * 0.1 - (r.width * r.height) * 0.0001;
      if (score > bestScore) {
        bestScore = score;
        bestMenu = el;
      }
    }
    return bestMenu;
  }

  _injectContextMenuItem(menuEl) {
    if (!menuEl || menuEl.querySelector('.dmod-ctx-item')) return false;

    const divider = document.createElement('div');
    divider.className = 'dmod-ctx-divider';

    const item = document.createElement('div');
    item.className = 'dmod-ctx-item';
    item.innerHTML = `<span class="dmod-ctx-ico">⚡</span><span>模塊設定</span>`;

    const openFromMenu = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      // Close Douyin's context menu cleanly
      try {
        menuEl.style.display = 'none';
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 2, clientY: 2 }));
      } catch (_) {}
      this._syncFullscreenHost();
      this.setOpen(true);
    };

    item.addEventListener('mousedown', openFromMenu, true);
    item.addEventListener('click', openFromMenu, true);

    menuEl.appendChild(divider);
    menuEl.appendChild(item);
    return true;
  }

  /**
   * Preserves Douyin's original right-click context menu and injects a native-looking
   * "⚡ 模塊設定" item right inside it (works in both windowed mode and Fullscreen!).
   */
  _bindContextMenu() {
    document.addEventListener(
      'contextmenu',
      (e) => {
        const cfg = this.configStore.get();
        if (cfg.ui?.rightClickOpenPanel === false) return;
        const target = e.target;
        if (!target || (target.closest && target.closest('#dmod-root'))) return;
        const tag = target.tagName || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return;

        const clickX = e.clientX;
        const clickY = e.clientY;
        let injected = false;

        const tryInject = () => {
          if (injected) return true;
          const menu = this._findDouyinContextMenu(clickX, clickY);
          if (menu) {
            injected = this._injectContextMenuItem(menu);
            return injected;
          }
          return false;
        };

        // Observe DOM briefly so "⚡ 模塊設定" appears instantaneously inside Douyin's menu
        const scope = document.fullscreenElement || document.webkitFullscreenElement || document.body;
        const obs = new MutationObserver(() => {
          if (tryInject()) obs.disconnect();
        });
        obs.observe(scope, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });

        setTimeout(tryInject, 20);
        setTimeout(tryInject, 80);
        setTimeout(tryInject, 180);
        setTimeout(() => obs.disconnect(), 650);
      },
      true
    );
  }

  _getDefaultPanelRect() {
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const width = Math.min(460, Math.max(340, vw - 24));
    const height = Math.min(760, Math.max(360, vh - 84));
    const x = Math.max(12, vw - width - 16);
    const y = Math.max(12, Math.min(56, vh - height - 12));
    return { x, y, width, height };
  }

  _applyPanelRect() {
    if (!this.drawerEl) return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const saved = this.configStore.get().ui?.panelRect;
    const base = saved && typeof saved.width === 'number' ? saved : this._getDefaultPanelRect();

    const minW = Math.min(340, Math.max(260, vw - 16));
    const width = Math.max(minW, Math.min(vw - 16, Math.round(base.width)));
    const height = Math.max(300, Math.min(vh - 16, Math.round(base.height)));
    const x = Math.max(8, Math.min(vw - width - 8, Math.round(base.x)));
    const y = Math.max(8, Math.min(vh - height - 8, Math.round(base.y)));

    this.drawerEl.style.left = `${x}px`;
    this.drawerEl.style.top = `${y}px`;
    this.drawerEl.style.right = 'auto';
    this.drawerEl.style.bottom = 'auto';
    this.drawerEl.style.width = `${width}px`;
    this.drawerEl.style.height = `${height}px`;
  }

  _resetPanelRect() {
    this.configStore.setPath('ui.panelRect', null, true);
    this._applyPanelRect();
    this.showToast('已重置設定視窗位置與大小', 'info');
  }

  _bindPanelDragAndResize() {
    if (!this.drawerEl) return;
    const header = this.drawerEl.querySelector('#dmod-header');

    // Double-click header to reset position & size
    header?.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      this._resetPanelRect();
    });

    // Drag header to move
    header?.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      e.stopPropagation();

      const startRect = this.drawerEl.getBoundingClientRect();
      const offsetX = e.clientX - startRect.left;
      const offsetY = e.clientY - startRect.top;
      let moved = false;

      this.drawerEl.classList.add('dmod-interacting');

      const onMove = (ev) => {
        moved = true;
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 720;
        const x = Math.max(8, Math.min(vw - startRect.width - 8, ev.clientX - offsetX));
        const y = Math.max(8, Math.min(vh - startRect.height - 8, ev.clientY - offsetY));
        this.drawerEl.style.left = `${Math.round(x)}px`;
        this.drawerEl.style.top = `${Math.round(y)}px`;
      };

      const onUp = () => {
        document.removeEventListener('mousemove', onMove, true);
        document.removeEventListener('mouseup', onUp, true);
        this.drawerEl.classList.remove('dmod-interacting');
        if (moved) {
          const r = this.drawerEl.getBoundingClientRect();
          this.configStore.setPath(
            'ui.panelRect',
            { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
            true
          );
        }
      };

      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('mouseup', onUp, true);
    });

    // 8-direction Resize handles
    this.drawerEl.querySelectorAll('.dmod-resize-handle').forEach((handle) => {
      handle.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();

        const dir = handle.dataset.dir || 'se';
        const startX = e.clientX;
        const startY = e.clientY;
        const startRect = this.drawerEl.getBoundingClientRect();
        const minW = 340;
        const minH = 320;

        this.drawerEl.classList.add('dmod-interacting');

        const onMove = (ev) => {
          const vw = window.innerWidth || 1280;
          const vh = window.innerHeight || 720;
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;

          let left = startRect.left;
          let top = startRect.top;
          let width = startRect.width;
          let height = startRect.height;

          if (dir.includes('e')) {
            width = Math.max(minW, Math.min(vw - left - 8, startRect.width + dx));
          }
          if (dir.includes('s')) {
            height = Math.max(minH, Math.min(vh - top - 8, startRect.height + dy));
          }
          if (dir.includes('w')) {
            const maxLeft = startRect.right - minW;
            left = Math.max(8, Math.min(maxLeft, startRect.left + dx));
            width = startRect.right - left;
          }
          if (dir.includes('n')) {
            const maxTop = startRect.bottom - minH;
            top = Math.max(8, Math.min(maxTop, startRect.top + dy));
            height = startRect.bottom - top;
          }

          this.drawerEl.style.left = `${Math.round(left)}px`;
          this.drawerEl.style.top = `${Math.round(top)}px`;
          this.drawerEl.style.width = `${Math.round(width)}px`;
          this.drawerEl.style.height = `${Math.round(height)}px`;
        };

        const onUp = () => {
          document.removeEventListener('mousemove', onMove, true);
          document.removeEventListener('mouseup', onUp, true);
          this.drawerEl.classList.remove('dmod-interacting');
          const r = this.drawerEl.getBoundingClientRect();
          this.configStore.setPath(
            'ui.panelRect',
            { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
            true
          );
        };

        document.addEventListener('mousemove', onMove, true);
        document.addEventListener('mouseup', onUp, true);
      });
    });
  }

  toggleDrawer() {
    this.setOpen(!this.isOpen);
  }

  setOpen(open) {
    this._syncFullscreenHost();
    this.isOpen = Boolean(open);
    if (this.drawerEl) this.drawerEl.classList.toggle('open', this.isOpen);
    if (this.fabEl) this.fabEl.classList.toggle('dmod-open', this.isOpen);
    if (this.isOpen) {
      this._applyPanelRect();
      if (this.activeTab === 'opt') this._refreshDroStatus();
      this._renderBody();
    }
  }

  _bindGlobalHotkeys() {
    window.addEventListener(
      'keydown',
      (e) => {
        const tag = (e.target && e.target.tagName) || '';
        const typing = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable);
        if (e.key === 'Escape' && this.isOpen) {
          this.setOpen(false);
          return;
        }
        if (typing) return;

        const cfg = this.configStore.get();
        if (matchHotkeyEvent(e, cfg.ui?.panelHotkey || 'Alt+M')) {
          e.preventDefault();
          this.toggleDrawer();
          return;
        }
        if (matchHotkeyEvent(e, cfg.ui?.cleanHotkey || 'Alt+C')) {
          e.preventDefault();
          this.cleanScreen.toggleKeepClean();
          return;
        }
        if (matchHotkeyEvent(e, cfg.ui?.splashHotkey || 'Alt+F')) {
          e.preventDefault();
          this._toggleSplashMode();
          return;
        }

        // Check multi-folder collection template hotkeys (scoped to active account)
        if (cfg.multiCollect?.enabled) {
          const templates = this.multiCollect.getTemplates();
          for (const tpl of templates) {
            if (tpl.hotkey && matchHotkeyEvent(e, tpl.hotkey)) {
              e.preventDefault();
              this.multiCollect.executeTemplate(tpl.id);
              return;
            }
          }
        }
      },
      true
    );
  }

  _toggleSplashMode() {
    const cur = Boolean(this.configStore.get().splashMode?.enabled);
    const next = !cur;
    this.configStore.setPath('splashMode.enabled', next, true);
    this.showToast(next ? '📺 全視窗開屏鋪滿模式已開啟（不刪 UI）' : '📺 全視窗開屏鋪滿模式已關閉', 'info', 2200);
    return next;
  }

  _renderFab() {
    if (!this.fabEl) return;
    const cfg = this.configStore.get();
    const cleanOn = Boolean(cfg.cleanScreen?.keepClean);
    this.fabEl.classList.toggle('dmod-autofade', Boolean(cfg.ui?.badgeAutoFade));
    this.fabEl.innerHTML = `<span class="dmod-dot ${cleanOn ? '' : 'off'}"></span><span>MOD</span>`;
  }

  _applyDockPosition() {
    if (!this.dockEl) return;
    const ui = this.configStore.get().ui || {};
    const pos = ui.quickDockPosition || 'top-right';
    const custom = ui.quickDockPos;

    this.dockEl.classList.remove('pos-top-right', 'pos-top-center', 'pos-top-left', 'pos-bottom-left', 'pos-custom');
    this.dockEl.style.left = '';
    this.dockEl.style.top = '';
    this.dockEl.style.right = '';
    this.dockEl.style.bottom = '';
    this.dockEl.style.transform = '';

    if (pos === 'custom' && custom && typeof custom.x === 'number' && typeof custom.y === 'number') {
      this.dockEl.classList.add('pos-custom');
      const dockW = this.dockEl.offsetWidth || 160;
      const dockH = this.dockEl.offsetHeight || 60;
      const maxX = Math.max(8, (window.innerWidth || 1280) - dockW - 8);
      const maxY = Math.max(8, (window.innerHeight || 720) - dockH - 8);
      this.dockEl.style.left = `${Math.max(8, Math.min(maxX, custom.x))}px`;
      this.dockEl.style.top = `${Math.max(8, Math.min(maxY, custom.y))}px`;
    } else {
      const valid = ['top-right', 'top-center', 'top-left', 'bottom-left'].includes(pos) ? pos : 'top-right';
      this.dockEl.classList.add(`pos-${valid}`);
    }
  }

  _bindDockDrag(handleEl) {
    if (!handleEl || !this.dockEl) return;
    handleEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const rect = this.dockEl.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const offsetY = e.clientY - rect.top;
      let moved = false;

      this.dockEl.classList.remove('pos-top-right', 'pos-top-center', 'pos-top-left', 'pos-bottom-left');
      this.dockEl.classList.add('pos-custom', 'dmod-dragging');
      this.dockEl.style.right = 'auto';
      this.dockEl.style.bottom = 'auto';
      this.dockEl.style.transform = 'none';
      this.dockEl.style.left = `${rect.left}px`;
      this.dockEl.style.top = `${rect.top}px`;

      const onMove = (ev) => {
        moved = true;
        const maxX = Math.max(12, window.innerWidth - this.dockEl.offsetWidth - 8);
        const maxY = Math.max(12, window.innerHeight - this.dockEl.offsetHeight - 8);
        const x = Math.max(8, Math.min(maxX, ev.clientX - offsetX));
        const y = Math.max(8, Math.min(maxY, ev.clientY - offsetY));
        this.dockEl.style.left = `${Math.round(x)}px`;
        this.dockEl.style.top = `${Math.round(y)}px`;
      };

      const onUp = () => {
        document.removeEventListener('mousemove', onMove, true);
        document.removeEventListener('mouseup', onUp, true);
        this.dockEl.classList.remove('dmod-dragging');
        if (moved) {
          const finalRect = this.dockEl.getBoundingClientRect();
          this.configStore.set(
            {
              ui: {
                quickDockPosition: 'custom',
                quickDockPos: { x: Math.round(finalRect.left), y: Math.round(finalRect.top) },
              },
            },
            true
          );
        }
      };

      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('mouseup', onUp, true);
    });
  }

  _renderDock() {
    if (!this.dockEl) return;
    const cfg = this.configStore.get();
    if (!cfg.ui?.quickDockVisible) {
      this.dockEl.style.display = 'none';
      return;
    }
    this.dockEl.style.display = 'flex';
    this.dockEl.classList.toggle('dmod-autofade', Boolean(cfg.ui?.badgeAutoFade));
    this._applyDockPosition();

    const parts = [];

    // 1. Multi-folder favorite template quick buttons (scoped to active account)
    if (cfg.multiCollect?.enabled && cfg.multiCollect?.showQuickBar) {
      const tpls = this.multiCollect.getTemplates();
      if (tpls.length > 0) {
        const tplBtns = tpls
          .map(
            (t) =>
              `<button class="dmod-dock-btn tpl-btn" style="--tpl-color:${escapeHtml(t.color || '#fe2c55')}" data-exec-tpl="${escapeHtml(t.id)}" title="一鍵收藏到：${escapeHtml((t.folderNames || []).join('、') || '尚未選取資料夾')}${t.hotkey ? ' (' + escapeHtml(t.hotkey) + ')' : ''}">★ ${escapeHtml(t.name)}</button>`
          )
          .join('');
        parts.push(`<div class="dmod-dock-row">${tplBtns}</div>`);
      }
    }

    // 2. Quick Download + Clean toggle + Drag Handle row
    const utilBtns = [];
    utilBtns.push(`<span class="dmod-dock-drag" id="dmod-dock-drag" title="按住拖曳移動快捷列位置">⋮⋮</span>`);
    if (cfg.downloader?.showQuickButtons !== false) {
      utilBtns.push(`<button class="dmod-dock-btn" data-act="dl-video" title="下載目前影片 MP4">⬇ 影片</button>`);
      utilBtns.push(`<button class="dmod-dock-btn" data-act="dl-music" title="下載背景音樂/原聲">🎵 音樂</button>`);
    }
    const cleanLabel = cfg.cleanScreen?.keepClean
      ? cfg.cleanScreen?.transparentMode
        ? `✨ 透明 ${Math.round((cfg.cleanScreen?.opacity ?? 0.22) * 100)}%`
        : '✨ 清屏中'
      : '✨ 清屏關';
    utilBtns.push(`<button class="dmod-dock-btn" data-act="toggle-clean">${cleanLabel}</button>`);
    const splashOn = Boolean(cfg.splashMode?.enabled);
    utilBtns.push(
      `<button class="dmod-dock-btn" data-act="toggle-splash" style="${splashOn ? 'border-color:#25f4ee;color:#25f4ee;' : ''}" title="全視窗開屏鋪滿模式 (Alt+F)">${splashOn ? '📺 鋪滿中' : '📺 鋪滿'}</button>`
    );
    parts.push(`<div class="dmod-dock-row">${utilBtns.join('')}</div>`);

    // 3. Speed HUD (also draggable)
    if (cfg.optimizer?.enabled && cfg.optimizer?.showSpeedHud) {
      parts.push(`<div id="dmod-speed-hud" style="cursor:grab;" title="按住可拖曳快捷列位置">⚡ 多節點優化就緒</div>`);
    }

    this.dockEl.innerHTML = parts.join('');
    this.speedHudEl = this.dockEl.querySelector('#dmod-speed-hud');
    this._updateSpeedHud();
    this._bindDockDrag(this.dockEl.querySelector('#dmod-dock-drag'));
    if (this.speedHudEl) this._bindDockDrag(this.speedHudEl);

    this.dockEl.querySelectorAll('[data-exec-tpl]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.multiCollect.executeTemplate(btn.dataset.execTpl);
      });
    });

    this.dockEl.querySelector('[data-act="dl-video"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.downloader.downloadCurrentVideo();
    });
    this.dockEl.querySelector('[data-act="dl-music"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.downloader.downloadCurrentMusic();
    });
    this.dockEl.querySelector('[data-act="toggle-clean"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.cleanScreen.toggleKeepClean();
    });
    this.dockEl.querySelector('[data-act="toggle-splash"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._toggleSplashMode();
    });
  }

  /**
   * Injects / updates one-click favorite template buttons directly inside Douyin's
   * right-side action bar (right underneath the native ⭐ Collect icon) when enabled.
   */
  _syncRightBarCollectButtons() {
    if (typeof document === 'undefined') return;
    const cfg = this.configStore.get();
    const enabled = Boolean(cfg.multiCollect?.enabled && cfg.multiCollect?.showInRightBar);
    const tpls = enabled ? this.multiCollect.getTemplates() : [];

    // Remove all injected groups if feature disabled or no templates
    if (!enabled || tpls.length === 0) {
      document.querySelectorAll('.dmod-rightbar-collects').forEach((el) => el.remove());
      return;
    }

    const sig = tpls.map((t) => `${t.id}:${t.name}:${t.color}:${(t.folderNames || []).join(',')}`).join('|');

    // Find every right-side collect button in visible/active feed items
    const collectNodes = document.querySelectorAll('[data-e2e="video-player-collect"]');
    for (const collectEl of collectNodes) {
      // Find the direct child of rightBar containing collectEl
      let bar = collectEl.closest('[data-dmod-role="rightBar"], .positionBox, [data-e2e="video-side-bar"]');
      if (!bar) {
        let p = collectEl.parentElement;
        for (let d = 0; d < 4 && p; d++) {
          if (p.children.length >= 4 && p.getBoundingClientRect().width < 150) {
            bar = p;
            break;
          }
          p = p.parentElement;
        }
      }
      if (!bar || bar.querySelector('video')) continue;

      let anchor = collectEl;
      while (anchor.parentElement && anchor.parentElement !== bar) {
        anchor = anchor.parentElement;
      }

      let group = bar.querySelector('.dmod-rightbar-collects');
      if (group && group.dataset.dmodSig === sig) continue;

      if (!group) {
        group = document.createElement('div');
        group.className = 'dmod-rightbar-collects';
        if (anchor.parentElement === bar) {
          anchor.insertAdjacentElement('afterend', group);
        } else {
          bar.appendChild(group);
        }
      }

      group.dataset.dmodSig = sig;
      group.innerHTML = tpls
        .map(
          (t) => `
          <button class="dmod-rb-tpl-btn" style="--tpl-color:${escapeHtml(t.color || '#fe2c55')}" data-rb-tpl="${escapeHtml(t.id)}" title="一鍵收藏「${escapeHtml(t.name)}」→ ${escapeHtml((t.folderNames || []).join('、') || '尚未選取資料夾')}${t.hotkey ? ' (' + escapeHtml(t.hotkey) + ')' : ''}">
            <span class="dmod-rb-tpl-icon">★</span>
            <span class="dmod-rb-tpl-label">${escapeHtml(t.name)}</span>
          </button>
        `
        )
        .join('');

      group.querySelectorAll('[data-rb-tpl]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          this.multiCollect.executeTemplate(btn.dataset.rbTpl);
        });
      });
    }
  }

  _updateSpeedHud() {
    if (!this.speedHudEl || !this.optimizer) return;
    const snap = this.optimizer.getStatsSnapshot();
    const m = snap.metrics;
    const hostShort = m.lastHost ? m.lastHost.split('.')[0] : snap.proxyReady ? '多節點待命' : '節點重排';
    const hitBadge = m.lastHit ? 'RAM秒載' : m.lastTtfbMs ? `${m.lastTtfbMs}ms` : '';
    const cacheInfo = snap.proxyReady ? ` · ${snap.cacheMB}MB` : '';
    this.speedHudEl.textContent = `⚡ ${hostShort}${hitBadge ? ' · ' + hitBadge : ''}${cacheInfo}`;
  }

  async _refreshDroStatus() {
    if (!this.optimizer?.dro) return;
    this.droRunning = await this.optimizer.dro.checkRunning();
    if (this.isOpen && this.activeTab === 'opt') {
      const badge = this.bodyEl?.querySelector('#dmod-dro-status');
      if (badge) {
        badge.textContent = this.droRunning ? '● 運行中' : '○ 未啟動';
        badge.style.color = this.droRunning ? '#22c55e' : '#9aa0b4';
      }
    }
  }

  _renderBody() {
    if (!this.bodyEl) return;
    if (this.activeTab === 'clean') this._renderCleanTab();
    else if (this.activeTab === 'ui') this._renderUiTab();
    else if (this.activeTab === 'collect') this._renderCollectTab();
    else if (this.activeTab === 'opt') this._renderOptTab();
    else if (this.activeTab === 'dl') this._renderDlTab();
  }

  // ==================== TAB 1: CLEAN SCREEN & TRANSPARENCY ====================
  _renderCleanTab() {
    const cfg = this.configStore.get();
    const cs = cfg.cleanScreen;
    const sp = cfg.splashMode || {};
    const opPct = Math.round((cs.opacity ?? 0.22) * 100);
    const hoverPct = Math.round((cs.hoverOpacity ?? 0.96) * 100);
    const chromeOpPct = Math.round((sp.chromeOpacity ?? 0.28) * 100);
    const posY = Math.round(sp.posY ?? 35);

    this.bodyEl.innerHTML = `
      <div class="dmod-card">
        <div class="dmod-card-title">
          <span>📺 全視窗開屏鋪滿模式（不刪 UI）</span>
          <span class="dmod-badge">Alt+F</span>
        </div>
        <div class="dmod-hint">類似開屏廣告效果：影片直接鋪滿整個抖音視窗（含左側欄與頂部欄下方），所有 UI 都不會刪除，而是半透明懸浮在影片上方、滑鼠移過去自動浮現。</div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>開啟全視窗開屏鋪滿</strong>
            <span>整個視窗佔滿影片，不留側邊欄與頂部黑框</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="splashMode.enabled" ${sp.enabled ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>畫面填滿方式（支援橫屏／豎屏自動適配）</strong>
            <span>「智慧適配」同方向滿版無黑邊、異方向不裁切；亦可強制鋪滿或完整顯示</span>
          </div>
          <select class="dmod-select" id="dmod-splash-fit">
            <option value="auto" ${(sp.videoFit || 'auto') === 'auto' ? 'selected' : ''}>智慧適配橫豎屏（推薦）</option>
            <option value="cover" ${sp.videoFit === 'cover' ? 'selected' : ''}>強制全屏鋪滿 (Cover・塞滿視窗)</option>
            <option value="contain" ${sp.videoFit === 'contain' ? 'selected' : ''}>全視窗完整顯示 (Contain)</option>
          </select>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>垂直構圖焦點（Cover 鋪滿時）</strong>
            <span>豎屏影片鋪滿寬螢幕時，調小偏上（看人臉）、調大偏下（看全身）</span>
          </div>
          <div class="dmod-range-wrap">
            <input class="dmod-range" type="range" min="0" max="100" step="1" value="${posY}" id="dmod-splash-posy">
            <span class="dmod-range-val" id="dmod-splash-posy-val">${posY}%</span>
          </div>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>懸浮側邊欄／頂部欄平時透明度</strong>
            <span>背景自動透明，只保留選單文字浮在影片上</span>
          </div>
          <div class="dmod-range-wrap">
            <input class="dmod-range" type="range" min="0" max="100" step="1" value="${chromeOpPct}" id="dmod-splash-chrome-op">
            <span class="dmod-range-val" id="dmod-splash-chrome-op-val">${chromeOpPct}%</span>
          </div>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>滑鼠移到側邊欄／頂部欄自動恢復清晰</strong>
            <span>方便隨時點擊推薦、搜尋、我的或視窗控制鈕</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="splashMode.chromeHoverRestore" ${sp.chromeHoverRestore !== false ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>左下角影片文案貼齊視窗最左邊</strong>
            <span>關閉「下載抖音精選」後讓 @作者與文案與側邊欄切齊顯示</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="splashMode.videoInfoAlignLeft" ${sp.videoInfoAlignLeft !== false ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>開啟抖音時自動最大化視窗</strong>
            <span>打開抖音 PC 版時直接最大化，配合鋪滿模式秒進滿版觀看</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="splashMode.autoMaximize" ${sp.autoMaximize ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">✨ 永久清屏鎖定 & 透明化模式</div>
        <div class="dmod-hint">開啟「一直維持清屏狀態」後，切換影片或重開抖音都會自動保持；啟用「UI 透明化」可讓原本被清屏隱藏的資訊改以半透明顯示，不遮擋畫面又方便點擊。</div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>一直維持清屏狀態</strong>
            <span>自動鎖定清屏，不會因滑動影片或重啟而失效</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="cleanScreen.keepClean" ${cs.keepClean ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>清屏隱藏的 UI 改為透明化</strong>
            <span>關閉＝完全隱藏；開啟＝半透明保留（可自訂透明度）</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="cleanScreen.transparentMode" ${cs.transparentMode ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>清屏 UI 透明度</strong>
            <span>調整清屏狀態下各 UI 元素的可見程度</span>
          </div>
          <div class="dmod-range-wrap">
            <input class="dmod-range" type="range" min="0" max="100" step="1" value="${opPct}" id="dmod-clean-opacity">
            <span class="dmod-range-val" id="dmod-clean-opacity-val">${opPct}%</span>
          </div>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>滑鼠懸停時自動恢復清晰</strong>
            <span>滑鼠移到透明 UI 上時自動浮現，方便按讚/留言/收藏</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="cleanScreen.hoverRestore" ${cs.hoverRestore ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>懸停恢復透明度</strong>
            <span>滑鼠移上去時的顯示不透明度</span>
          </div>
          <div class="dmod-range-wrap">
            <input class="dmod-range" type="range" min="30" max="100" step="1" value="${hoverPct}" id="dmod-hover-opacity">
            <span class="dmod-range-val" id="dmod-hover-opacity-val">${hoverPct}%</span>
          </div>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>平滑漸變過渡動畫</strong>
            <span>淡入淡出過渡，視覺更柔和</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="cleanScreen.smoothTransition" ${cs.smoothTransition ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>接管原生清屏鍵（J 鍵 / 播放器清屏鈕）</strong>
            <span>按下 J 或點清屏鈕時同步切換本插件的清屏透明化狀態</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="cleanScreen.syncNativeButton" ${cs.syncNativeButton ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">🎛️ 插件介面與快捷鍵</div>
        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>在抖音原生右鍵選單中加入「⚡ 模塊設定」</strong>
            <span>完整保留抖音原本的右鍵選單，並在最下方多加一個「模塊設定」入口（全屏適用）</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="ui.rightClickOpenPanel" ${cfg.ui.rightClickOpenPanel !== false ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>
        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>顯示浮動快捷操作列</strong>
            <span>一鍵收藏範本、影片/音樂下載、清屏切換（可按住 ⋮⋮ 自由拖曳）</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="ui.quickDockVisible" ${cfg.ui.quickDockVisible ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>
        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>浮動快捷列位置</strong>
            <span>預設在右上角（避開音量條與右側互動鈕），亦可直接拖曳調整</span>
          </div>
          <select class="dmod-select" id="dmod-dock-pos">
            <option value="top-right" ${(cfg.ui.quickDockPosition || 'top-right') === 'top-right' ? 'selected' : ''}>右上角（推薦）</option>
            <option value="top-center" ${cfg.ui.quickDockPosition === 'top-center' ? 'selected' : ''}>頂部置中</option>
            <option value="top-left" ${cfg.ui.quickDockPosition === 'top-left' ? 'selected' : ''}>左上角</option>
            <option value="bottom-left" ${cfg.ui.quickDockPosition === 'bottom-left' ? 'selected' : ''}>左下角</option>
            ${cfg.ui.quickDockPosition === 'custom' ? '<option value="custom" selected>自由拖曳自訂</option>' : ''}
          </select>
        </div>
        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>閒置時淡化插件按鈕</strong>
            <span>沒碰到時自動變半透明不擋畫面</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="ui.badgeAutoFade" ${cfg.ui.badgeAutoFade ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>
        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>快捷鍵說明</strong>
            <span>開啟面板：Alt+M ｜ 全視窗鋪滿：Alt+F ｜ 切換清屏：Alt+C 或 J ｜ 收藏範本：可於「多夾收藏」自訂</span>
          </div>
        </div>
      </div>
    `;

    this._bindCheckboxPaths();

    this.bodyEl.querySelector('#dmod-splash-fit')?.addEventListener('change', (e) => {
      this.configStore.setPath('splashMode.videoFit', e.target.value, true);
    });

    const posYSlider = this.bodyEl.querySelector('#dmod-splash-posy');
    const posYVal = this.bodyEl.querySelector('#dmod-splash-posy-val');
    posYSlider?.addEventListener('input', () => {
      const v = Number(posYSlider.value);
      posYVal.textContent = `${v}%`;
      this.configStore.setPath('splashMode.posY', v);
    });

    const chromeOpSlider = this.bodyEl.querySelector('#dmod-splash-chrome-op');
    const chromeOpVal = this.bodyEl.querySelector('#dmod-splash-chrome-op-val');
    chromeOpSlider?.addEventListener('input', () => {
      const pct = Number(chromeOpSlider.value);
      chromeOpVal.textContent = `${pct}%`;
      this.configStore.setPath('splashMode.chromeOpacity', +(pct / 100).toFixed(2));
    });

    this.bodyEl.querySelector('#dmod-dock-pos')?.addEventListener('change', (e) => {
      const val = e.target.value;
      this.configStore.set(
        {
          ui: {
            quickDockPosition: val,
            quickDockPos: val === 'custom' ? this.configStore.get().ui?.quickDockPos : null,
          },
        },
        true
      );
    });

    const opSlider = this.bodyEl.querySelector('#dmod-clean-opacity');
    const opVal = this.bodyEl.querySelector('#dmod-clean-opacity-val');
    opSlider?.addEventListener('input', () => {
      const pct = Number(opSlider.value);
      opVal.textContent = `${pct}%`;
      this.configStore.setPath('cleanScreen.opacity', +(pct / 100).toFixed(2));
    });

    const hovSlider = this.bodyEl.querySelector('#dmod-hover-opacity');
    const hovVal = this.bodyEl.querySelector('#dmod-hover-opacity-val');
    hovSlider?.addEventListener('input', () => {
      const pct = Number(hovSlider.value);
      hovVal.textContent = `${pct}%`;
      this.configStore.setPath('cleanScreen.hoverOpacity', +(pct / 100).toFixed(2));
    });
  }

  // ==================== TAB 2: INDEPENDENT UI ELEMENTS ====================
  _renderUiTab() {
    const cfg = this.configStore.get();
    const items = cfg.uiElements?.items || {};
    const customRules = cfg.uiElements?.customRules || [];

    const groups = new Map();
    for (const meta of UI_ELEMENT_META) {
      if (!groups.has(meta.group)) groups.set(meta.group, []);
      groups.get(meta.group).push(meta);
    }

    let groupHtml = '';
    for (const [groupName, metas] of groups.entries()) {
      const rows = metas
        .map((m) => {
          const st = items[m.id] || { mode: 'follow', opacity: 0.25 };
          const pct = Math.round((st.opacity ?? 0.25) * 100);
          return `
            <div class="dmod-row" style="flex-direction:column;align-items:stretch;gap:6px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <div class="dmod-row-label">
                  <strong>${escapeHtml(m.label)}</strong>
                  <span>${escapeHtml(m.desc)}</span>
                </div>
                <div class="dmod-seg" data-ui-id="${escapeHtml(m.id)}">
                  <button data-mode="follow" class="${st.mode === 'follow' ? 'active mode-follow' : ''}">跟隨</button>
                  <button data-mode="hide" class="${st.mode === 'hide' ? 'active' : ''}">隱藏</button>
                  <button data-mode="transparent" class="${st.mode === 'transparent' ? 'active mode-transparent' : ''}">透明</button>
                  <button data-mode="show" class="${st.mode === 'show' ? 'active mode-show' : ''}">顯示</button>
                </div>
              </div>
              ${
                st.mode === 'transparent'
                  ? `<div class="dmod-range-wrap" style="padding-left:4px;">
                       <span style="font-size:11px;color:#9aa0b4;">獨立透明度</span>
                       <input class="dmod-range" type="range" min="0" max="100" value="${pct}" data-ui-opacity="${escapeHtml(m.id)}">
                       <span class="dmod-range-val">${pct}%</span>
                     </div>`
                  : ''
              }
            </div>
          `;
        })
        .join('');

      groupHtml += `
        <div class="dmod-card">
          <div class="dmod-card-title">${escapeHtml(groupName)}</div>
          ${rows}
        </div>
      `;
    }

    const customHtml =
      customRules.length === 0
        ? `<div class="dmod-hint" style="margin:0;">尚未新增自訂元素。若抖音改版或出現新浮動角標，可用上方「點選畫面元素」直接指定！</div>`
        : customRules
            .map((r) => {
              const pct = Math.round((r.opacity ?? 0.25) * 100);
              return `
                <div class="dmod-row" style="flex-direction:column;align-items:stretch;gap:6px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                    <div class="dmod-row-label">
                      <strong>${escapeHtml(r.label)}</strong>
                      <span style="font-family:monospace;">${escapeHtml(r.selector)}</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:4px;">
                      <div class="dmod-seg" data-custom-id="${escapeHtml(r.id)}">
                        <button data-mode="hide" class="${r.mode === 'hide' ? 'active' : ''}">隱藏</button>
                        <button data-mode="transparent" class="${r.mode === 'transparent' ? 'active mode-transparent' : ''}">透明</button>
                        <button data-mode="show" class="${r.mode === 'show' ? 'active mode-show' : ''}">顯示</button>
                      </div>
                      <button class="dmod-btn sm danger" data-del-custom="${escapeHtml(r.id)}">刪</button>
                    </div>
                  </div>
                  ${
                    r.mode === 'transparent'
                      ? `<div class="dmod-range-wrap"><span style="font-size:11px;color:#9aa0b4;">透明度</span><input class="dmod-range" type="range" min="0" max="100" value="${pct}" data-custom-opacity="${escapeHtml(r.id)}"><span class="dmod-range-val">${pct}%</span></div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('');

    this.bodyEl.innerHTML = `
      <div class="dmod-card">
        <div class="dmod-card-title">🧩 獨立元素控制（與清屏分開運作）</div>
        <div class="dmod-hint">每個 UI 元素皆可獨立於「清屏狀態」控制：設為<b>隱藏/透明</b>即使沒開清屏也會生效；設為<b>顯示</b>即使開著清屏也會強制保留該元件；設為<b>跟隨</b>則依清屏設定運作。</div>
        <div class="dmod-btn-row">
          <button class="dmod-btn primary" id="dmod-start-picker">🎯 點選畫面元素新增規則</button>
          <button class="dmod-btn" id="dmod-reset-ui-all">全部恢復跟隨清屏</button>
        </div>
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">🎯 自訂點選規則（${customRules.length}）</div>
        ${customHtml}
      </div>

      ${groupHtml}
    `;

    this.bodyEl.querySelector('#dmod-start-picker')?.addEventListener('click', () => {
      this.setOpen(false);
      this.uiElements.startElementPicker(() => {
        this.setOpen(true);
      });
    });

    this.bodyEl.querySelector('#dmod-reset-ui-all')?.addEventListener('click', () => {
      const next = {};
      for (const m of UI_ELEMENT_META) next[m.id] = { mode: 'follow', opacity: 0.25 };
      this.configStore.setPath('uiElements.items', next, true);
      this.showToast('已將全部內建 UI 元素重設為跟隨清屏', 'info');
    });

    this.bodyEl.querySelectorAll('.dmod-seg[data-ui-id]').forEach((seg) => {
      const id = seg.dataset.uiId;
      seg.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.configStore.setPath(`uiElements.items.${id}.mode`, btn.dataset.mode, true);
        });
      });
    });

    this.bodyEl.querySelectorAll('input[data-ui-opacity]').forEach((slider) => {
      const id = slider.dataset.uiOpacity;
      const valSpan = slider.nextElementSibling;
      slider.addEventListener('input', () => {
        const pct = Number(slider.value);
        if (valSpan) valSpan.textContent = `${pct}%`;
        this.configStore.setPath(`uiElements.items.${id}.opacity`, +(pct / 100).toFixed(2));
      });
    });

    this.bodyEl.querySelectorAll('.dmod-seg[data-custom-id]').forEach((seg) => {
      const id = seg.dataset.customId;
      seg.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          const list = (this.configStore.get().uiElements?.customRules || []).map((r) =>
            r.id === id ? { ...r, mode: btn.dataset.mode } : r
          );
          this.configStore.setPath('uiElements.customRules', list, true);
        });
      });
    });

    this.bodyEl.querySelectorAll('input[data-custom-opacity]').forEach((slider) => {
      const id = slider.dataset.customOpacity;
      const valSpan = slider.nextElementSibling;
      slider.addEventListener('input', () => {
        const pct = Number(slider.value);
        if (valSpan) valSpan.textContent = `${pct}%`;
        const list = (this.configStore.get().uiElements?.customRules || []).map((r) =>
          r.id === id ? { ...r, opacity: +(pct / 100).toFixed(2) } : r
        );
        this.configStore.setPath('uiElements.customRules', list);
      });
    });

    this.bodyEl.querySelectorAll('[data-del-custom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delCustom;
        const list = (this.configStore.get().uiElements?.customRules || []).filter((r) => r.id !== id);
        this.configStore.setPath('uiElements.customRules', list, true);
      });
    });
  }

  // ==================== TAB 3: MULTI-FOLDER FAVORITES ====================
  _renderCollectTab() {
    const cfg = this.configStore.get();
    const mc = cfg.multiCollect || {};
    const activeProfile = this.multiCollect.getActiveProfile();
    const allProfiles = this.multiCollect.getAllProfiles();
    const folders = this.multiCollect.getFolders();
    const templates = this.multiCollect.getTemplates();
    const editing = templates.find((t) => t.id === this.editingTemplateId) || null;
    const selectedSet = new Set(editing ? editing.folderIds : []);

    const accountOptions = allProfiles
      .map(
        (p) =>
          `<option value="${escapeHtml(p.accountId)}" ${p.accountId === activeProfile.accountId ? 'selected' : ''}>${escapeHtml(p.accountName || p.accountId)}（${(p.templates || []).length}範本 / ${(p.folders || []).length}夾）</option>`
      )
      .join('');

    const tplListHtml =
      templates.length === 0
        ? `<div class="dmod-hint">尚未建立收藏範本，請在下方新增。</div>`
        : templates
            .map(
              (t) => `
              <div class="dmod-row" style="flex-direction:column;align-items:stretch;gap:6px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <div style="display:flex;align-items:center;gap:7px;">
                    <span style="width:10px;height:10px;border-radius:50%;background:${escapeHtml(t.color || '#fe2c55')};display:inline-block;"></span>
                    <strong>${escapeHtml(t.name)}</strong>
                    ${t.hotkey ? `<span class="dmod-badge">${escapeHtml(t.hotkey)}</span>` : ''}
                  </div>
                  <div style="display:flex;gap:4px;">
                    <button class="dmod-btn sm primary" data-run-tpl="${escapeHtml(t.id)}">★ 一鍵收藏</button>
                    <button class="dmod-btn sm" data-edit-tpl="${escapeHtml(t.id)}">編輯</button>
                    <button class="dmod-btn sm danger" data-del-tpl="${escapeHtml(t.id)}">刪</button>
                  </div>
                </div>
                <div style="font-size:11.5px;color:#9aa0b4;">
                  資料夾（${(t.folderIds || []).length}）：${escapeHtml((t.folderNames || []).join('、') || '尚未選取，請按「編輯」勾選資料夾')}
                </div>
              </div>
            `
            )
            .join('');

    const folderChipsHtml =
      folders.length === 0
        ? `<div class="dmod-hint" style="margin:6px 0 0;">尚未同步到收藏夾：請按上方「🔄 同步抖音收藏夾」，或先點一次抖音畫面上的收藏夾彈窗即可自動匯入；也可以直接手動輸入資料夾名稱。</div>`
        : `<div class="dmod-chips" id="dmod-folder-chips">
            ${folders
              .map(
                (f) =>
                  `<label class="dmod-chip ${selectedSet.has(f.id) ? 'selected' : ''}" data-fid="${escapeHtml(f.id)}" data-fname="${escapeHtml(f.name)}">
                     <input type="checkbox" style="display:none;" ${selectedSet.has(f.id) ? 'checked' : ''}>
                     <span>${escapeHtml(f.name)}</span>
                     ${f.count ? `<span style="opacity:.6;font-size:10.5px;">(${f.count})</span>` : ''}
                   </label>`
              )
              .join('')}
          </div>`;

    this.bodyEl.innerHTML = `
      <div class="dmod-card">
        <div class="dmod-card-title">
          <span>👤 帳號獨立收藏設定</span>
          <button class="dmod-btn sm" id="dmod-detect-account">🔍 重新偵測帳號</button>
        </div>
        <div class="dmod-hint" style="margin-bottom:8px;">每個抖音帳號會自動分開儲存自己的收藏夾與一鍵收藏範本，切換帳號後自動載入對應範本。</div>
        <div style="display:flex;align-items:center;gap:8px;">
          <select class="dmod-select" id="dmod-account-select" style="flex:1;">${accountOptions}</select>
        </div>
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">
          <span>⭐ 一鍵多資料夾收藏</span>
          <button class="dmod-btn sm cyan" id="dmod-sync-folders">🔄 同步抖音收藏夾（${folders.length}）</button>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>在右側互動欄按鈕排顯示一鍵收藏</strong>
            <span>直接嵌入右側「收藏星星」下方，與點讚／評論／分享對齊</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="multiCollect.showInRightBar" ${mc.showInRightBar !== false ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>在浮動快捷列顯示一鍵收藏範本</strong>
            <span>可與右側按鈕排分開獨立開關</span>
          </div>
          <label class="dmod-switch"><input type="checkbox" data-bind="multiCollect.showQuickBar" ${mc.showQuickBar ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label">
            <strong>高速背景收藏 ＋ 伺服器二次確認</strong>
            <span>自動記憶最快寫入路徑、頂部顯示進度條，確認全部資料夾存入才報成功</span>
          </div>
          <span class="dmod-badge" style="background:rgba(34,197,94,0.16);color:#4ade80;border-color:rgba(34,197,94,0.35);">已啟用</span>
        </div>

        <div style="display:flex;gap:6px;margin-top:8px;">
          <input class="dmod-input" id="dmod-manual-folder" placeholder="手動新增收藏夾名稱（備用）" style="flex:1;">
          <button class="dmod-btn sm" id="dmod-add-manual-folder">＋ 加入清單</button>
        </div>
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">
          <span>📂 收藏範本清單（${templates.length}）</span>
          <button class="dmod-btn sm" id="dmod-new-tpl">＋ 新建範本</button>
        </div>
        ${tplListHtml}
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">${editing ? `✏️ 編輯範本：${escapeHtml(editing.name)}` : '➕ 新增收藏範本'}</div>
        <div style="display:grid;grid-template-columns:1fr 100px 44px;gap:6px;margin-bottom:8px;">
          <input class="dmod-input" id="dmod-tpl-name" placeholder="範本名稱（如：剪輯素材）" value="${escapeHtml(editing?.name || '')}">
          <input class="dmod-input" id="dmod-tpl-hotkey" placeholder="Alt+1" value="${escapeHtml(editing?.hotkey || '')}">
          <input class="dmod-input" id="dmod-tpl-color" type="color" value="${escapeHtml(editing?.color || '#fe2c55')}" style="padding:2px;height:31px;cursor:pointer;">
        </div>
        <div style="font-size:12px;color:#cbd5e1;margin-bottom:4px;">點選要納入此範本的多個收藏資料夾：</div>
        ${folderChipsHtml}
        <div class="dmod-btn-row" style="margin-top:12px;">
          <button class="dmod-btn primary" id="dmod-save-tpl">${editing ? '💾 儲存修改' : '＋ 建立範本'}</button>
          ${editing ? `<button class="dmod-btn" id="dmod-cancel-edit-tpl">取消編輯</button>` : ''}
        </div>
      </div>
    `;

    this._bindCheckboxPaths();

    this.bodyEl.querySelector('#dmod-detect-account')?.addEventListener('click', async () => {
      await this.multiCollect.detectCurrentAccount({ autoRefreshFolders: true, silent: false });
      this._renderBody();
    });

    this.bodyEl.querySelector('#dmod-account-select')?.addEventListener('change', (e) => {
      this.editingTemplateId = null;
      this.multiCollect.switchAccountManually(e.target.value);
      this._renderBody();
    });

    this.bodyEl.querySelector('#dmod-sync-folders')?.addEventListener('click', async () => {
      await this.multiCollect.refreshFolders();
      this._renderBody();
    });

    this.bodyEl.querySelector('#dmod-add-manual-folder')?.addEventListener('click', () => {
      const inp = this.bodyEl.querySelector('#dmod-manual-folder');
      const name = (inp?.value || '').trim();
      if (!name) return;
      this.multiCollect.addManualFolder(name);
      this.showToast(`已將「${name}」加入資料夾清單`, 'info');
      this._renderBody();
    });

    this.bodyEl.querySelector('#dmod-new-tpl')?.addEventListener('click', () => {
      this.editingTemplateId = null;
      this._renderBody();
    });

    this.bodyEl.querySelector('#dmod-cancel-edit-tpl')?.addEventListener('click', () => {
      this.editingTemplateId = null;
      this._renderBody();
    });

    this.bodyEl.querySelectorAll('[data-run-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => this.multiCollect.executeTemplate(btn.dataset.runTpl));
    });

    this.bodyEl.querySelectorAll('[data-edit-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.editingTemplateId = btn.dataset.editTpl;
        this._renderBody();
      });
    });

    this.bodyEl.querySelectorAll('[data-del-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.delTpl;
        if (this.editingTemplateId === id) this.editingTemplateId = null;
        this.multiCollect.deleteTemplate(id);
        this.showToast('已刪除收藏範本', 'info');
      });
    });

    this.bodyEl.querySelectorAll('#dmod-folder-chips .dmod-chip').forEach((chip) => {
      chip.addEventListener('click', (e) => {
        e.preventDefault();
        const cb = chip.querySelector('input');
        cb.checked = !cb.checked;
        chip.classList.toggle('selected', cb.checked);
      });
    });

    this.bodyEl.querySelector('#dmod-save-tpl')?.addEventListener('click', () => {
      const name = (this.bodyEl.querySelector('#dmod-tpl-name')?.value || '').trim();
      const hotkey = (this.bodyEl.querySelector('#dmod-tpl-hotkey')?.value || '').trim();
      const color = this.bodyEl.querySelector('#dmod-tpl-color')?.value || '#fe2c55';
      if (!name) {
        this.showToast('請輸入範本名稱', 'warn');
        return;
      }
      const folderIds = [];
      const folderNames = [];
      this.bodyEl.querySelectorAll('#dmod-folder-chips .dmod-chip.selected').forEach((chip) => {
        folderIds.push(chip.dataset.fid);
        folderNames.push(chip.dataset.fname);
      });
      this.multiCollect.saveTemplate({
        id: editing ? editing.id : null,
        name,
        hotkey,
        color,
        folderIds,
        folderNames,
      });
      this.editingTemplateId = null;
      this.showToast(`已儲存範本「${name}」（含 ${folderIds.length} 個資料夾）`, 'success');
    });
  }

  // ==================== TAB 4: MULTI-NODE OPTIMIZER & DRO ====================
  _renderOptTab() {
    const cfg = this.configStore.get();
    const opt = cfg.optimizer || {};
    const snap = this.optimizer.getStatsSnapshot();
    const droInstalled = this.optimizer.dro.isInstalled();
    const droCfg = this.optimizer.dro.readConfig();

    const totalReq = snap.metrics.cacheHits + snap.metrics.cacheMisses;
    const hitRate = totalReq > 0 ? Math.round((snap.metrics.cacheHits / totalReq) * 100) : 0;

    const nodesHtml =
      snap.nodes.length === 0
        ? `<div class="dmod-hint" style="margin:0;">開始滑動觀看影片後，此處會即時顯示各 CDN 節點延遲、速度與評分。</div>`
        : snap.nodes
            .slice(0, 12)
            .map(
              (n) => `
              <div class="dmod-node-item ${n.inCooldown ? 'cooldown' : 'healthy'}">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:190px;" title="${escapeHtml(n.host)}">${escapeHtml(n.host)}</span>
                <span>${n.ttfbMs}ms · ${(n.speedKBps / 1024).toFixed(1)}MB/s ${n.inCooldown ? `⛔冷卻${n.cooldownRemainMin}m` : `★${n.score}`}</span>
              </div>
            `
            )
            .join('');

    this.bodyEl.innerHTML = `
      <div class="dmod-card">
        <div class="dmod-card-title">
          <span>🚀 多節點併發加速引擎</span>
          <span style="font-size:11px;color:${snap.proxyReady ? '#22c55e' : '#f59e0b'};">${snap.proxyReady ? `● 本地多節點代理 :${snap.proxyPort}` : '● 節點重排模式'}</span>
        </div>

        <div class="dmod-stats-grid" id="dmod-opt-stats">
          <div class="dmod-stat-box"><div class="k">RAM 預載緩存</div><div class="v">${snap.cacheMB} MB (${snap.cachedChunks}片)</div></div>
          <div class="dmod-stat-box"><div class="k">緩存秒載命中率</div><div class="v">${hitRate}% (${snap.metrics.cacheHits}次)</div></div>
          <div class="dmod-stat-box"><div class="k">多節點競速救援</div><div class="v">${snap.metrics.racedWins} 次</div></div>
          <div class="dmod-stat-box"><div class="k">預載影片分片數</div><div class="v">${snap.metrics.prefetchedChunks} 片</div></div>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>啟用流暢度加速引擎</strong><span>攔截影片流進行多節點分片併發、預載與卡頓切換</span></div>
          <label class="dmod-switch"><input type="checkbox" data-bind="optimizer.enabled" ${opt.enabled ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>加速架構模式</strong><span>「本地多節點代理」可多線程分片+預載下一支影片（類手機版秒開）</span></div>
          <select class="dmod-select" id="dmod-opt-mode">
            <option value="proxy" ${opt.mode === 'proxy' ? 'selected' : ''}>多節點併發代理 (推薦)</option>
            <option value="reorder" ${opt.mode === 'reorder' ? 'selected' : ''}>僅節點評分重排</option>
          </select>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>多節點併發競速（Hedged Racing）</strong><span>主節點逾時未回應即同時向次快節點拉取，誰快用誰</span></div>
          <label class="dmod-switch"><input type="checkbox" data-bind="optimizer.multiNodeRace" ${opt.multiNodeRace ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>競速觸發門檻（ms）</strong><span>越低越激進（建議 250~400ms）</span></div>
          <div class="dmod-range-wrap">
            <input class="dmod-range" type="range" min="120" max="900" step="20" value="${opt.hedgeDelayMs || 320}" data-opt-num="hedgeDelayMs" data-unit="ms">
            <span class="dmod-range-val">${opt.hedgeDelayMs || 320}ms</span>
          </div>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>同時多節點併發分片數</strong><span>同時向幾個不同 CDN 節點拉取後續分片</span></div>
          <div class="dmod-range-wrap">
            <input class="dmod-range" type="range" min="1" max="4" step="1" value="${opt.parallelChunks || 3}" data-opt-num="parallelChunks" data-unit="節點">
            <span class="dmod-range-val">${opt.parallelChunks || 3}節點</span>
          </div>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>預載接下來影片數量</strong><span>像手機版一樣預先緩存下幾支影片，滑動 0 延遲秒開</span></div>
          <div class="dmod-range-wrap">
            <input class="dmod-range" type="range" min="0" max="4" step="1" value="${opt.prefetchNextCount ?? 2}" data-opt-num="prefetchNextCount" data-unit="支">
            <span class="dmod-range-val">${opt.prefetchNextCount ?? 2}支</span>
          </div>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>每支預載大小 / RAM 緩存上限</strong><span>單支預載 ${opt.prefetchBytesMB || 3}MB ｜ 緩存上限 ${opt.ramCacheMB || 192}MB</span></div>
          <div style="display:flex;gap:6px;">
            <select class="dmod-select" id="dmod-opt-prefetch-mb">
              ${[1, 2, 3, 4, 6].map((v) => `<option value="${v}" ${(opt.prefetchBytesMB || 3) == v ? 'selected' : ''}>預載 ${v}MB</option>`).join('')}
            </select>
            <select class="dmod-select" id="dmod-opt-ram-mb">
              ${[96, 192, 320, 512].map((v) => `<option value="${v}" ${(opt.ramCacheMB || 192) == v ? 'selected' : ''}>緩存 ${v}MB</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>編碼偏好（改善電腦版掉幀卡頓）</strong><span>若 GPU 解 H.265 掉幀可改「優先 H.264」；若頻寬較窄可選 H.265</span></div>
          <select class="dmod-select" id="dmod-opt-codec">
            <option value="auto" ${opt.codecPreference === 'auto' ? 'selected' : ''}>自動預設</option>
            <option value="h264" ${opt.codecPreference === 'h264' ? 'selected' : ''}>優先 H.264 (最順暢)</option>
            <option value="h265" ${opt.codecPreference === 'h265' ? 'selected' : ''}>優先 H.265 (省頻寬)</option>
          </select>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>強制開啟硬體解碼 & 清理離屏解碼器</strong><span>降低長時間滑動後的記憶體膨脹與掉幀</span></div>
          <label class="dmod-switch"><input type="checkbox" data-bind="optimizer.cleanupOffscreenVideos" ${opt.cleanupOffscreenVideos ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>精簡非必要埋點上報</strong><span>減少背景監控請求佔用的連線與 CPU</span></div>
          <label class="dmod-switch"><input type="checkbox" data-bind="optimizer.reduceTelemetry" ${opt.reduceTelemetry ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>

        <div class="dmod-row">
          <div class="dmod-row-label"><strong>顯示迷你節點延遲 HUD</strong><span>在右下角顯示當前命中 CDN 與毫秒數</span></div>
          <label class="dmod-switch"><input type="checkbox" data-bind="optimizer.showSpeedHud" ${opt.showSpeedHud ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">
          <span>🛡️ 整合：DouyinRouteOptimizer（WFP 系統層避讓）</span>
          <span id="dmod-dro-status" style="font-size:11.5px;color:${this.droRunning ? '#22c55e' : '#9aa0b4'};">${this.droRunning ? '● 運行中' : '○ 未啟動'}</span>
        </div>
        <div class="dmod-hint">已整合你提供的 <b>DouyinRouteOptimizer</b>，在系統層 (WFP) 針對底層 TCP/UDP 連線自動隔離卡頓 IP，與上方「多節點併發代理」互補使用效果最佳。</div>
        ${
          droInstalled
            ? `
            <div class="dmod-row">
              <div class="dmod-row-label"><strong>壞節點冷卻時間</strong><span>同步設定給本地引擎與 WFP 工具</span></div>
              <select class="dmod-select" id="dmod-dro-cooldown">
                ${[15, 30, 60, 120].map((m) => `<option value="${m}" ${(droCfg.CooldownMinutes || opt.nodeCooldownMin || 30) == m ? 'selected' : ''}>${m} 分鐘</option>`).join('')}
              </select>
            </div>
            <div class="dmod-row">
              <div class="dmod-row-label"><strong>開啟抖音時自動背景啟動 WFP</strong><span>會跳出 UAC 管理員確認</span></div>
              <label class="dmod-switch"><input type="checkbox" data-bind="optimizer.droAutoStart" ${opt.droAutoStart ? 'checked' : ''}><span class="dmod-slider"></span></label>
            </div>
            <div class="dmod-btn-row" style="margin-top:8px;">
              <button class="dmod-btn primary sm" id="dmod-dro-start">▶ 靜默啟動 WFP</button>
              <button class="dmod-btn sm" id="dmod-dro-console">🖥 開啟監控視窗</button>
              <button class="dmod-btn danger sm" id="dmod-dro-stop">■ 停止 WFP</button>
              <button class="dmod-btn sm" id="dmod-dro-clear">清除 WFP 紀錄</button>
            </div>
            `
            : `<div class="dmod-hint" style="color:#f59e0b;">未在 tools/DouyinRouteOptimizer 偵測到 DRO.Launcher.exe</div>`
        }
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">
          <span>📊 CDN 節點即時評分排行</span>
          <div style="display:flex;gap:5px;">
            <button class="dmod-btn sm" id="dmod-clear-ram">清緩存</button>
            <button class="dmod-btn sm" id="dmod-clear-nodes">重置節點</button>
          </div>
        </div>
        <div class="dmod-node-list" id="dmod-node-list">${nodesHtml}</div>
      </div>
    `;

    this._bindCheckboxPaths();

    this.bodyEl.querySelector('#dmod-opt-mode')?.addEventListener('change', (e) => {
      this.configStore.setPath('optimizer.mode', e.target.value, true);
      this.showToast('加速模式已更新（新載入的影片立即生效）', 'info');
    });
    this.bodyEl.querySelector('#dmod-opt-codec')?.addEventListener('change', (e) => {
      this.configStore.setPath('optimizer.codecPreference', e.target.value, true);
    });
    this.bodyEl.querySelector('#dmod-opt-prefetch-mb')?.addEventListener('change', (e) => {
      this.configStore.setPath('optimizer.prefetchBytesMB', Number(e.target.value), true);
    });
    this.bodyEl.querySelector('#dmod-opt-ram-mb')?.addEventListener('change', (e) => {
      this.configStore.setPath('optimizer.ramCacheMB', Number(e.target.value), true);
    });

    this.bodyEl.querySelectorAll('input[data-opt-num]').forEach((sl) => {
      const key = sl.dataset.optNum;
      const unit = sl.dataset.unit || '';
      const valEl = sl.nextElementSibling;
      sl.addEventListener('input', () => {
        const v = Number(sl.value);
        if (valEl) valEl.textContent = `${v}${unit}`;
        this.configStore.setPath(`optimizer.${key}`, v);
      });
    });

    this.bodyEl.querySelector('#dmod-dro-cooldown')?.addEventListener('change', (e) => {
      const m = Number(e.target.value);
      this.configStore.setPath('optimizer.nodeCooldownMin', m, true);
      this.optimizer.dro.writeConfig({ CooldownMinutes: m });
      this.showToast(`已更新壞節點冷卻時間為 ${m} 分鐘`, 'info');
    });

    this.bodyEl.querySelector('#dmod-dro-start')?.addEventListener('click', () => {
      this.optimizer.dro.startSilent(this.configStore.get().optimizer?.nodeCooldownMin || 30);
      this.showToast('已請求啟動 WFP 靜默優化（請在管理員視窗按「是」）', 'info');
      setTimeout(() => this._refreshDroStatus(), 2500);
    });
    this.bodyEl.querySelector('#dmod-dro-console')?.addEventListener('click', () => {
      this.optimizer.dro.openConsoleMenu();
    });
    this.bodyEl.querySelector('#dmod-dro-stop')?.addEventListener('click', () => {
      this.optimizer.dro.stop();
      this.showToast('已停止 DouyinRouteOptimizer WFP 服務', 'info');
      setTimeout(() => this._refreshDroStatus(), 1500);
    });
    this.bodyEl.querySelector('#dmod-dro-clear')?.addEventListener('click', () => {
      const n = this.optimizer.dro.clearLearnedData();
      this.showToast(`已清除 ${n} 份 WFP 節點學習紀錄`, 'info');
    });

    this.bodyEl.querySelector('#dmod-clear-ram')?.addEventListener('click', () => {
      this.optimizer.proxy.clearCache();
      this.showToast('已清空 RAM 影片預載緩存', 'info');
      this._renderBody();
    });
    this.bodyEl.querySelector('#dmod-clear-nodes')?.addEventListener('click', () => {
      this.optimizer.nodeTracker.clearAll();
      this.showToast('已重置所有 CDN 節點評分紀錄', 'info');
      this._renderBody();
    });
  }

  _updateOptLiveSection() {
    if (!this.bodyEl) return;
    const statsEl = this.bodyEl.querySelector('#dmod-opt-stats');
    const nodesEl = this.bodyEl.querySelector('#dmod-node-list');
    if (!statsEl || !nodesEl) return;

    const snap = this.optimizer.getStatsSnapshot();
    const totalReq = snap.metrics.cacheHits + snap.metrics.cacheMisses;
    const hitRate = totalReq > 0 ? Math.round((snap.metrics.cacheHits / totalReq) * 100) : 0;

    statsEl.innerHTML = `
      <div class="dmod-stat-box"><div class="k">RAM 預載緩存</div><div class="v">${snap.cacheMB} MB (${snap.cachedChunks}片)</div></div>
      <div class="dmod-stat-box"><div class="k">緩存秒載命中率</div><div class="v">${hitRate}% (${snap.metrics.cacheHits}次)</div></div>
      <div class="dmod-stat-box"><div class="k">多節點競速救援</div><div class="v">${snap.metrics.racedWins} 次</div></div>
      <div class="dmod-stat-box"><div class="k">預載影片分片數</div><div class="v">${snap.metrics.prefetchedChunks} 片</div></div>
    `;

    if (snap.nodes.length > 0) {
      nodesEl.innerHTML = snap.nodes
        .slice(0, 12)
        .map(
          (n) => `
          <div class="dmod-node-item ${n.inCooldown ? 'cooldown' : 'healthy'}">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:190px;" title="${escapeHtml(n.host)}">${escapeHtml(n.host)}</span>
            <span>${n.ttfbMs}ms · ${(n.speedKBps / 1024).toFixed(1)}MB/s ${n.inCooldown ? `⛔冷卻${n.cooldownRemainMin}m` : `★${n.score}`}</span>
          </div>
        `
        )
        .join('');
    }
  }

  // ==================== TAB 5: VIDEO & MUSIC DOWNLOADER ====================
  _renderDlTab() {
    const cfg = this.configStore.get();
    const dl = cfg.downloader || {};
    const rec = this.mediaStore.resolveCurrentVideo();
    const streams = (rec && rec.streams) || [];
    const tasks = this.downloader.tasks || [];

    const streamOptions =
      streams.length > 0
        ? streams
            .map((s, idx) => {
              const sizeMB = s.dataSize ? ` · ${(s.dataSize / (1024 * 1024)).toFixed(1)}MB` : '';
              const res = s.width && s.height ? `${s.width}×${s.height}` : s.gearName;
              const codec = s.codec ? s.codec.toUpperCase() : '';
              return `<option value="${idx}" ${idx === this._selectedStreamIdx ? 'selected' : ''}>${escapeHtml(`${res} ${codec}${sizeMB}`)}</option>`;
            })
            .join('')
        : `<option value="0">自動最高畫質</option>`;

    const tasksHtml =
      tasks.length === 0
        ? `<div class="dmod-hint" style="margin:0;">尚無下載紀錄。</div>`
        : tasks
            .slice(0, 10)
            .map((t) => {
              const icon = t.type === 'music' ? '🎵' : t.type === 'cover' ? '🖼️' : '🎬';
              const statusTxt =
                t.status === 'done'
                  ? `✅ ${(t.totalBytes / (1024 * 1024)).toFixed(2)} MB`
                  : t.status === 'error'
                  ? `❌ ${t.error || '失敗'}`
                  : `${t.percent >= 0 ? t.percent + '%' : (t.receivedBytes / (1024 * 1024)).toFixed(1) + ' MB'}`;
              return `
                <div class="dmod-dl-item">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;font-weight:600;font-size:12px;" title="${escapeHtml(t.filename)}">${icon} ${escapeHtml(t.filename)}</div>
                    <span style="font-size:11px;color:#cbd5e1;white-space:nowrap;">${escapeHtml(statusTxt)}</span>
                    ${t.status === 'done' ? `<button class="dmod-btn sm" data-open-file="${escapeHtml(t.filePath)}">開啟</button>` : ''}
                  </div>
                  ${
                    t.status === 'downloading'
                      ? `<div class="dmod-progress"><div style="width:${Math.max(8, t.percent)}%"></div></div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('');

    this.bodyEl.innerHTML = `
      <div class="dmod-card">
        <div class="dmod-card-title">
          <span>🎬 目前偵測作品</span>
          <button class="dmod-btn sm" id="dmod-refresh-cur">🔄 重新偵測</button>
        </div>
        ${
          rec
            ? `
              <div style="font-weight:700;margin-bottom:4px;">@${escapeHtml(rec.authorName)}</div>
              <div class="dmod-hint" style="color:#d1d5db;margin-bottom:8px;">${escapeHtml((rec.desc || '（無文案）').slice(0, 100))}</div>
              <div style="font-size:11px;color:#9aa0b4;margin-bottom:10px;">
                ID：${escapeHtml(rec.awemeId)} ｜ 音樂：${escapeHtml(rec.music?.title || '偵測中')} ${rec.music?.urls?.length ? '✅' : '(下載時自動拉取)'}
              </div>
              <div class="dmod-row" style="padding-top:0;">
                <span style="font-size:12px;">選擇下載畫質</span>
                <select class="dmod-select" id="dmod-dl-stream" style="max-width:220px;">${streamOptions}</select>
              </div>
              <div class="dmod-btn-row" style="margin-top:10px;">
                <button class="dmod-btn primary" id="dmod-dl-video-btn">⬇ 下載無浮水印影片</button>
                <button class="dmod-btn cyan" id="dmod-dl-music-btn">🎵 下載音樂/原聲</button>
                <button class="dmod-btn" id="dmod-dl-cover-btn">🖼️ 封面</button>
              </div>
            `
            : `<div class="dmod-hint">尚未偵測到正在播放的影片，請先播放任一支影片再按「重新偵測」。</div>`
        }
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">
          <span>📁 下載設定</span>
          <button class="dmod-btn sm" id="dmod-open-dl-dir">📂 開啟資料夾</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div>
            <div style="font-size:11.5px;color:#9aa0b4;margin-bottom:4px;">下載儲存路徑</div>
            <div style="display:flex;gap:6px;">
              <input class="dmod-input" id="dmod-dl-dir" value="${escapeHtml(dl.downloadDir || '')}" style="flex:1;">
              <button class="dmod-btn sm" id="dmod-save-dl-dir">儲存</button>
            </div>
          </div>
          <div>
            <div style="font-size:11.5px;color:#9aa0b4;margin-bottom:4px;">檔名格式（支援 {author} {desc} {id} {date}）</div>
            <input class="dmod-input" id="dmod-dl-tpl" value="${escapeHtml(dl.filenameTemplate || '{author}_{desc}_{id}')}" style="width:100%;">
          </div>
        </div>
        <div class="dmod-row" style="margin-top:6px;">
          <div class="dmod-row-label"><strong>在右下浮動列顯示快捷下載鈕</strong></div>
          <label class="dmod-switch"><input type="checkbox" data-bind="downloader.showQuickButtons" ${dl.showQuickButtons !== false ? 'checked' : ''}><span class="dmod-slider"></span></label>
        </div>
      </div>

      <div class="dmod-card">
        <div class="dmod-card-title">📥 最近下載任務</div>
        <div id="dmod-dl-tasks">${tasksHtml}</div>
      </div>
    `;

    this._bindCheckboxPaths();

    this.bodyEl.querySelector('#dmod-refresh-cur')?.addEventListener('click', () => this._renderBody());
    this.bodyEl.querySelector('#dmod-dl-stream')?.addEventListener('change', (e) => {
      this._selectedStreamIdx = Number(e.target.value || 0);
    });
    this.bodyEl.querySelector('#dmod-dl-video-btn')?.addEventListener('click', () => {
      this.downloader.downloadCurrentVideo({ streamIndex: this._selectedStreamIdx });
    });
    this.bodyEl.querySelector('#dmod-dl-music-btn')?.addEventListener('click', () => {
      this.downloader.downloadCurrentMusic();
    });
    this.bodyEl.querySelector('#dmod-dl-cover-btn')?.addEventListener('click', () => {
      this.downloader.downloadCurrentCover();
    });
    this.bodyEl.querySelector('#dmod-open-dl-dir')?.addEventListener('click', () => {
      this.downloader.openDownloadDir();
    });
    this.bodyEl.querySelector('#dmod-save-dl-dir')?.addEventListener('click', () => {
      const dir = (this.bodyEl.querySelector('#dmod-dl-dir')?.value || '').trim();
      const tpl = (this.bodyEl.querySelector('#dmod-dl-tpl')?.value || '').trim();
      if (dir) this.configStore.setPath('downloader.downloadDir', dir, true);
      if (tpl) this.configStore.setPath('downloader.filenameTemplate', tpl, true);
      this.showToast('下載設定已儲存', 'success');
    });
    this.bodyEl.querySelectorAll('[data-open-file]').forEach((btn) => {
      btn.addEventListener('click', () => this.downloader.openDownloadDir(btn.dataset.openFile));
    });
  }

  onDownloadTaskUpdate() {
    if (this.isOpen && this.activeTab === 'dl') {
      this._renderDlTab();
    }
  }

  _bindCheckboxPaths() {
    this.bodyEl.querySelectorAll('input[type="checkbox"][data-bind]').forEach((cb) => {
      cb.addEventListener('change', () => {
        this.configStore.setPath(cb.dataset.bind, cb.checked, true);
      });
    });
  }
}

module.exports = { ModPanelUI };
