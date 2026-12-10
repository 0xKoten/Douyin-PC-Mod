'use strict';

/**
 * DouyinMod Bootstrap Entrypoint
 * Loaded by Douyin PC's resources/app.asar.unpacked/preload.js inside Electron renderer windows.
 * Safe-guarded: only activates on Douyin web windows (MAIN_WINDOW / SUB_WINDOW / MULTI_WINDOW)
 * and catches all errors so Douyin can never crash due to the plugin.
 */

(function initDouyinMod() {
  if (typeof window === 'undefined' || window.__DOUYIN_PC_MOD_LOADED__) return;

  // Skip skeleton/background/tray windows that are not real Douyin UI windows
  try {
    const winArg = (process.argv || []).find((a) => a.startsWith('--window-name='));
    const winName = winArg ? winArg.slice('--window-name='.length) : '';
    if (winName && !['MAIN_WINDOW', 'SUB_WINDOW', 'MULTI_WINDOW', 'LIVE_WINDOW'].includes(winName)) {
      return;
    }
  } catch (_) {}

  window.__DOUYIN_PC_MOD_LOADED__ = true;

  const path = require('path');
  const projectRoot = path.resolve(__dirname, '..');

  const { ConfigStore } = require('./core/config');
  const { MediaStore } = require('./core/media-store');
  const { NetworkHook } = require('./core/net-hook');
  const { UiElementsController } = require('./modules/ui-elements');
  const { CleanScreenController } = require('./modules/clean-screen');
  const { MultiCollectController } = require('./modules/multi-collect');
  const { OptimizerController } = require('./modules/optimizer');
  const { MediaDownloader } = require('./modules/downloader');
  const { ModPanelUI } = require('./ui/panel');

  const configStore = new ConfigStore();
  const mediaStore = new MediaStore();

  let panel = null;
  const toast = (msg, type = 'info') => {
    if (panel) panel.showToast(msg, type);
    else console.log(`[DouyinMod][${type}] ${msg}`);
  };

  const optimizer = new OptimizerController({
    configStore,
    mediaStore,
    projectRoot,
    onToast: toast,
  });

  const multiCollect = new MultiCollectController({
    configStore,
    mediaStore,
    onToast: toast,
    onProgress: (info) => {
      if (panel) panel.updateCollectProgress(info);
    },
  });

  const uiElements = new UiElementsController({
    configStore,
    onToast: toast,
  });

  const cleanScreen = new CleanScreenController({
    configStore,
    uiElements,
    onToast: toast,
  });

  const downloader = new MediaDownloader({
    configStore,
    mediaStore,
    optimizer,
    onToast: toast,
    onTaskUpdate: () => {
      if (panel) panel.onDownloadTaskUpdate();
    },
  });

  panel = new ModPanelUI({
    configStore,
    mediaStore,
    cleanScreen,
    uiElements,
    multiCollect,
    optimizer,
    downloader,
  });

  // 1. Install network hook IMMEDIATELY (at document_start / preload time) before Douyin's feed loads!
  const netHook = new NetworkHook({
    configStore,
    mediaStore,
    onFoldersCaptured: (list) => multiCollect.handleCapturedFolders(list),
    onCollectMoveResult: (res) => multiCollect.handleMoveResponse(res),
    onAccountDetected: (info) => multiCollect.handleAccountDetected(info),
    onTransformFeed: (json) => optimizer.transformFeedJson(json),
  });
  multiCollect.setSessionParamsProvider(() => netHook.getSessionParams());
  netHook.install();

  // 2. Start local multi-node proxy right away so it's ready before first feed response!
  optimizer.init().catch((err) => {
    console.warn('[DouyinMod] Optimizer init warning:', err.message);
  });

  // 2.5 Apply CSS & Splash/Clean-Screen styles IMMEDIATELY at document_start (0ms delay on boot!)
  try {
    uiElements.initEarly();
  } catch (_) {}

  // 3. Mount DOM modules once document.body is ready (only on douyin.com pages)
  function mountDomModules() {
    try {
      const href = String(window.location.href || '');
      if (href === 'about:blank' || (href && !/douyin\.com/i.test(href) && !/^file:/i.test(href))) {
        return;
      }
      uiElements.init();
      cleanScreen.init();
      multiCollect.init();
      panel.init();

      // Optional auto-maximize window on startup via Douyin's native Electron IPC
      if (configStore.get().splashMode?.autoMaximize && window.TTE_ENV?.bridge?.invoke) {
        window.TTE_ENV.bridge.invoke('WINDOW_MAX').catch(() => {});
      }

      // Expose debug handle on window for power users
      window.__DOUYIN_MOD__ = {
        configStore,
        mediaStore,
        uiElements,
        cleanScreen,
        multiCollect,
        optimizer,
        downloader,
        panel,
      };
      console.info('[DouyinMod] Initialized successfully.');
    } catch (err) {
      console.error('[DouyinMod] DOM mount error:', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountDomModules, { once: true });
  } else {
    mountDomModules();
  }

  window.addEventListener('beforeunload', () => {
    try {
      cleanScreen.destroy();
      optimizer.destroy();
    } catch (_) {}
  });
})();
