'use strict';

/**
 * CleanScreenController:
 * - Persists and enforces Clean Screen state across video switches, route transitions, and restarts.
 * - Coordinates with Douyin's native Clean Screen switch (`J` shortcut / player `清屏` button):
 *   * When Transparent Mode is ON, intercepts native Clean Screen so Douyin does NOT unmount UI nodes,
 *     allowing our CSS transparency + hover-to-reveal layer to work cleanly!
 *   * When Transparent Mode is OFF (pure hide), enforces hidden UI on every video consistently.
 */
class CleanScreenController {
  constructor({ configStore, uiElements, onToast }) {
    this.configStore = configStore;
    this.uiElements = uiElements;
    this.onToast = onToast || (() => {});
    this._syncTimer = null;
    this._suppressNativeSync = false;
  }

  init() {
    if (typeof document === 'undefined') return;
    this._bindNativeSync();
    this._startEnforcer();
    this.syncState();

    this.configStore.subscribe(() => {
      this.syncState();
    });
  }

  /**
   * Finds Douyin's native "清屏" toggle switch inside the active xgplayer control bar, if present.
   */
  _findNativeCleanButton() {
    const active = document.querySelector('[data-e2e="feed-active-video"]') || document;
    const candidates = active.querySelectorAll(
      'xg-controls [class*="immersive"], xg-controls [data-e2e*="clean"], xg-controls [data-e2e*="immersive"], xg-controls button, xg-controls div'
    );
    for (const el of candidates) {
      if (el.children.length > 3) continue;
      const text = (el.textContent || '').trim();
      if (text === '清屏' || text === '退出清屏') {
        return el;
      }
    }
    return null;
  }

  _isNativeCleanActive(btn) {
    if (!btn) return false;
    const text = (btn.textContent || '').trim();
    if (text === '退出清屏') return true;
    const switchEl = btn.querySelector('input[type="checkbox"], [role="switch"], [aria-checked]');
    if (switchEl) {
      if (switchEl.checked === true || switchEl.getAttribute('aria-checked') === 'true') return true;
    }
    const cls = (btn.className || '') + ' ' + (btn.parentElement?.className || '');
    if (/checked|active|switch-on|immersive-on/i.test(cls)) return true;
    if (document.querySelector('.xgplayer-immersive')) return true;
    return false;
  }

  /**
   * Keeps Douyin's native clean-screen state harmonized with our plugin:
   * - If transparentMode is ON and Douyin's native clean-screen actually unmounted elements,
   *   keep native clean-screen OFF so the DOM remains mounted and semi-transparent via CSS!
   */
  syncState() {
    const cfg = this.configStore.get();
    const cs = cfg.cleanScreen || {};

    // Always re-apply CSS rules via UiElementsController
    if (this.uiElements) {
      this.uiElements.applyStyles();
    }

    // If transparent mode is active, make sure Douyin's native clean screen doesn't unmount the DOM
    if (cs.keepClean && cs.transparentMode) {
      const btn = this._findNativeCleanButton();
      if (btn && this._isNativeCleanActive(btn)) {
        // Check whether Douyin actually unmounted .video-info-detail or .positionBox
        const active = document.querySelector('[data-e2e="feed-active-video"]');
        const hasOverlayDom = active && active.querySelector('[data-e2e="video-player-digg"], [data-e2e="video-desc"]');
        if (!hasOverlayDom && !this._suppressNativeSync) {
          this._suppressNativeSync = true;
          try {
            btn.click();
          } catch (_) {}
          setTimeout(() => {
            this._suppressNativeSync = false;
          }, 400);
        }
      }
    }
  }

  toggleKeepClean() {
    const cfg = this.configStore.get();
    const next = !cfg.cleanScreen?.keepClean;
    this.configStore.setPath('cleanScreen.keepClean', next, true);
    const modeLabel = next
      ? cfg.cleanScreen?.transparentMode
        ? `清屏透明化已開啟（透明度 ${Math.round((cfg.cleanScreen?.opacity ?? 0.22) * 100)}%）`
        : '清屏鎖定已開啟'
      : '清屏已關閉';
    this.onToast(modeLabel, 'info');
    return next;
  }

  _bindNativeSync() {
    // Intercept native `J` shortcut in Douyin when syncNativeButton is ON
    window.addEventListener(
      'keydown',
      (e) => {
        const cfg = this.configStore.get();
        if (!cfg.cleanScreen?.syncNativeButton) return;
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;

        // Native Douyin Clean Screen hotkey is `J`
        if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key && e.key.toLowerCase() === 'j') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          this.toggleKeepClean();
        }
      },
      true
    );

    // Intercept clicks on Douyin's native "清屏" button inside xg-controls
    document.addEventListener(
      'click',
      (e) => {
        if (this._suppressNativeSync) return;
        const cfg = this.configStore.get();
        if (!cfg.cleanScreen?.syncNativeButton) return;
        const target = e.target;
        if (!target || target.closest('#dmod-root')) return;
        const inControls = target.closest && target.closest('xg-controls');
        if (!inControls) return;
        const text = (target.textContent || '').trim();
        if (text === '清屏' || text === '退出清屏') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          this.toggleKeepClean();
        }
      },
      true
    );
  }

  _startEnforcer() {
    // Periodically verify Clean Screen remains intact across SPA navigations & video swipes
    this._syncTimer = setInterval(() => {
      const cfg = this.configStore.get();
      if (cfg.cleanScreen?.keepClean) {
        this.syncState();
      }
    }, 1500);
  }

  destroy() {
    if (this._syncTimer) {
      clearInterval(this._syncTimer);
      this._syncTimer = null;
    }
  }
}

module.exports = { CleanScreenController };
