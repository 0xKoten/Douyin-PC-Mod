'use strict';

const { UI_ELEMENT_META } = require('../core/config');

/**
 * Douyin PC 8.8.1 tailored multi-strategy selectors.
 * Combines stable data-e2e hooks, xgplayer semantic tags, known IDs, and
 * structural + text `data-dmod-role` attributes tagged dynamically on the live PC DOM.
 */
const ELEMENT_SELECTORS = {
  // PC 框架導覽
  sidebar: [
    '#douyin-navigation',
    '[data-e2e="douyin-navigation"]',
    '[data-dmod-role="sidebar"]',
  ],
  sidebarPromo: [
    '[data-dmod-role="sidebarPromo"]',
  ],
  sidebarFooter: [
    '[data-dmod-role="sidebarFooter"]',
  ],
  header: [
    '#douyin-header',
    '[data-e2e="douyin-header"]',
    '[data-dmod-role="header"]',
  ],
  headerTools: [
    '[data-dmod-role="headerTools"]',
  ],

  // 右側互動欄（PC 8.8.1 由上至下：AI → 頭像 → 點讚 → 評論 → 收藏 → 分享 → 聽抖音 → 更多）
  rightBar: [
    '.positionBox',
    '[data-e2e="video-side-bar"]',
    '[data-dmod-role="rightBar"]',
  ],
  rightAI: [
    '[data-e2e="ai-assistant"]',
    '[data-dmod-role="rightAI"]',
  ],
  rightAvatar: [
    '[data-e2e="feed-video-avatar"]',
    '[data-e2e="video-player-avatar"]',
    '[data-dmod-role="rightAvatar"]',
  ],
  rightDigg: [
    '[data-e2e="video-player-digg"]',
    '[data-dmod-role="rightDigg"]',
  ],
  rightComment: [
    '[data-e2e="feed-comment-icon"]',
    '[data-e2e="video-player-comment"]',
    '[data-dmod-role="rightComment"]',
  ],
  rightCollect: [
    '[data-e2e="video-player-collect"]',
    '[data-dmod-role="rightCollect"]',
  ],
  rightShare: [
    '[data-e2e="video-player-share"]',
    '[data-e2e="video-share-container"]',
    '[data-dmod-role="rightShare"]',
  ],
  rightListen: [
    '[data-e2e="video-player-music"]',
    '[data-e2e="music-disc"]',
    '[data-dmod-role="rightListen"]',
  ],
  rightMore: [
    '[data-e2e="video-player-more"]',
    '[data-dmod-role="rightMore"]',
  ],

  // 左下角影片資訊
  videoInfo: [
    '.video-info-detail',
    '[data-e2e="video-info-wrap"]',
    '[data-dmod-role="videoInfo"]',
  ],
  videoAuthor: [
    '[data-e2e="feed-video-nickname"]',
    '.account-name',
    '[data-dmod-role="videoAuthor"]',
  ],
  videoDesc: [
    '[data-e2e="video-desc"]',
    '[data-dmod-role="videoDesc"]',
  ],
  anchors: [
    '[data-e2e="video-anchor"]',
    '[data-e2e="feed-anchor"]',
    '[data-e2e="video-mix-info"]',
    '[data-e2e="video-music-info"]',
    '[data-dmod-role="anchors"]',
  ],

  // 底部播放器控制列（PC 8.8.1）
  playerControls: [
    'xg-controls',
    '.xgplayer-controls',
    '[data-dmod-role="playerControls"]',
  ],
  progressBar: [
    'xg-progress',
    '.xgplayer-progress',
    '[data-dmod-role="progressBar"]',
  ],
  controlsLeft: [
    'xg-controls xg-left-grid',
    'xg-controls .xg-left-grid',
    '[data-dmod-role="controlsLeft"]',
  ],
  danmakuInput: [
    '[data-dmod-role="danmakuInput"]',
  ],
  controlsRight: [
    'xg-controls xg-right-grid',
    'xg-controls .xg-right-grid',
    '[data-dmod-role="controlsRight"]',
  ],

  // 畫面干擾與背景
  danmaku: [
    'xg-danmu',
    '.danmu-container',
    '[data-e2e="danmaku-container"]',
    '[data-dmod-role="danmaku"]',
  ],
  switchArrows: [
    '[data-e2e="video-switch-prev-arrow"]',
    '[data-e2e="video-switch-next-arrow"]',
    '.xgplayer-playswitch-tab',
    '[data-dmod-role="switchArrows"]',
  ],
  gradientMask: [
    '[data-dmod-role="gradientMask"]',
  ],
  blurBg: [
    '[data-dmod-role="blurBg"]',
  ],
};

// Elements normally controlled by Clean Screen
const CLEAN_SCREEN_ELEMENT_IDS = [
  'videoInfo',
  'anchors',
  'rightBar',
  'playerControls',
  'danmaku',
  'switchArrows',
  'gradientMask',
];

// Elements that should collapse layout (`display: none !important`) when explicitly set to `hide`
// so hiding them doesn't leave an empty gap!
const COLLAPSIBLE_ON_HIDE = new Set([
  'sidebar',
  'sidebarPromo',
  'sidebarFooter',
  'header',
  'headerTools',
  'rightAI',
  'rightAvatar',
  'rightDigg',
  'rightComment',
  'rightCollect',
  'rightShare',
  'rightListen',
  'rightMore',
  'videoAuthor',
  'videoDesc',
  'anchors',
  'danmakuInput',
  'controlsLeft',
  'controlsRight',
  'progressBar',
  'blurBg',
]);

// Parent -> child relationships so setting an explicit override on a child doesn't get crushed by parent opacity/hide!
const PARENT_CHILDREN_MAP = {
  rightBar: ['rightAI', 'rightAvatar', 'rightDigg', 'rightComment', 'rightCollect', 'rightShare', 'rightListen', 'rightMore'],
  videoInfo: ['videoAuthor', 'videoDesc', 'anchors'],
  playerControls: ['progressBar', 'controlsLeft', 'danmakuInput', 'controlsRight'],
};

function selectorFor(id) {
  const list = ELEMENT_SELECTORS[id];
  return Array.isArray(list) ? list.join(', ') : '';
}

function generateRuleCss(selector, mode, opacity, hoverRestore, hoverOpacity, smoothTransition, collapseOnHide = false) {
  if (!selector || mode === 'follow') return '';
  const trans = smoothTransition ? 'transition: opacity 0.18s ease !important;' : '';

  if (mode === 'hide') {
    if (collapseOnHide) {
      return `
${selector} {
  display: none !important;
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}`;
    }
    return `
${selector} {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}`;
  }

  if (mode === 'transparent') {
    const op = Math.max(0, Math.min(1, Number(opacity ?? 0.25)));
    const hOp = Math.max(0, Math.min(1, Number(hoverOpacity ?? 0.96)));
    let css = `
${selector} {
  opacity: ${op} !important;
  visibility: visible !important;
  ${trans}
}`;
    if (hoverRestore) {
      const hoverSel = selector
        .split(',')
        .map((s) => `${s.trim()}:hover`)
        .join(', ');
      css += `
${hoverSel} {
  opacity: ${hOp} !important;
}`;
    }
    return css;
  }

  if (mode === 'show') {
    return `
${selector} {
  opacity: 1 !important;
  visibility: visible !important;
}`;
  }

  return '';
}

/**
 * Builds Full-Window Splash Mode CSS (similar to mobile splash ad):
 * - Video fills 100vw x 100vh edge-to-edge across the entire window
 * - NO UI is deleted: Left Sidebar & Top Header float transparently on top of the video
 *   and smoothly reveal on hover, keeping all navigation & window controls clickable!
 */
function buildSplashModeCss(cfg) {
  const sp = cfg.splashMode || {};
  if (!sp.enabled) return '';

  const items = cfg.uiElements?.items || {};
  const fit = ['auto', 'cover', 'contain'].includes(sp.videoFit) ? sp.videoFit : 'auto';
  const posY = Math.max(0, Math.min(100, Number(sp.posY ?? 35)));
  const chromeOp = Math.max(0, Math.min(1, Number(sp.chromeOpacity ?? 0.28)));
  const hoverRestore = sp.chromeHoverRestore !== false;
  const smooth = cfg.cleanScreen?.smoothTransition !== false ? 'transition: opacity 0.18s ease !important;' : '';
  const sidebarPromoForcedShow = items.sidebarPromo?.mode === 'show';

  let css = `
/* === Full-Window Splash Mode (開屏鋪滿，不刪 UI) === */
html.dmod-splash-active,
html.dmod-splash-active body {
  background: #000 !important;
  overflow: hidden !important;
}

/* Prevent any ancestor transform/contain from trapping fixed splashStage */
html.dmod-splash-active [data-dmod-role="splashUnconstrain"] {
  transform: none !important;
  filter: none !important;
  backdrop-filter: none !important;
  contain: none !important;
  overflow: visible !important;
  background: transparent !important;
}

/* Float Left Sidebar transparently ON TOP of the full-window video (UI NOT deleted!).
   Uses measured --dmod-sidebar-top so nav items NEVER collide with the top-left 抖音 logo! */
html.dmod-splash-active [data-dmod-role="sidebar"] {
  position: fixed !important;
  top: var(--dmod-sidebar-top, 60px) !important;
  left: 0 !important;
  bottom: 0 !important;
  z-index: 600 !important;
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  opacity: ${chromeOp} !important;
  pointer-events: none !important;
  ${smooth}
}

/* Keep actual sidebar buttons/links clickable while empty lower-left space passes clicks to video/author */
html.dmod-splash-active [data-dmod-role="sidebar"] a,
html.dmod-splash-active [data-dmod-role="sidebar"] button,
html.dmod-splash-active [data-dmod-role="sidebar"] [role="button"],
html.dmod-splash-active [data-dmod-role="sidebar"] li,
html.dmod-splash-active [data-dmod-role="sidebar"] svg {
  pointer-events: auto !important;
}

/* Float Top-Left 抖音 Logo cleanly if it lives outside sidebar/header */
html.dmod-splash-active [data-dmod-role="splashLogo"] {
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  z-index: 615 !important;
  background: transparent !important;
  background-color: transparent !important;
  opacity: ${chromeOp} !important;
  ${smooth}
}

/* Float Top Header transparently ON TOP of the full-window video.
   Uses measured --dmod-header-left + full remaining width so top-right (- □ ×) controls stay pinned to the right edge! */
html.dmod-splash-active [data-dmod-role="header"] {
  position: fixed !important;
  top: 0 !important;
  left: var(--dmod-header-left, 0px) !important;
  right: 0 !important;
  width: calc(100vw - var(--dmod-header-left, 0px)) !important;
  max-width: none !important;
  z-index: 610 !important;
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  border: none !important;
  box-shadow: none !important;
  opacity: ${chromeOp} !important;
  ${smooth}
}

/* Keep original bottom-left footer container transparent & non-blocking (NO visibility:hidden or opacity:0
   on the container itself so any native Settings popover/dropdown renders at 100% visibility!) */
html.dmod-splash-active [data-dmod-role="sidebarFooter"] {
  position: fixed !important;
  left: 0 !important;
  bottom: 0 !important;
  width: 0 !important;
  height: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  overflow: visible !important;
  opacity: 1 !important;
  visibility: visible !important;
  pointer-events: none !important;
  background: transparent !important;
  border: none !important;
  box-shadow: none !important;
  z-index: 608 !important;
}

html.dmod-splash-active [data-dmod-role="sidebarFooterExtra"] {
  display: none !important;
}

/* Overlay Douyin's REAL native ⚙️ Settings button directly on top of #dmod-nav-settings-item!
   Only its raw trigger icon is opacity:0 so real trusted hover/click/popover/IPC works 100% natively! */
html.dmod-splash-active [data-dmod-role="sidebarSettingsBtn"] {
  position: fixed !important;
  top: var(--dmod-settings-top, -9999px) !important;
  left: var(--dmod-settings-left, -9999px) !important;
  width: var(--dmod-settings-width, 132px) !important;
  height: var(--dmod-settings-height, 40px) !important;
  margin: 0 !important;
  padding: 0 !important;
  background: transparent !important;
  background-color: transparent !important;
  border: none !important;
  box-shadow: none !important;
  border-radius: 10px !important;
  cursor: pointer !important;
  pointer-events: auto !important;
  z-index: 608 !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  opacity: 1 !important;
  visibility: visible !important;
}

html.dmod-splash-active [data-dmod-role="sidebarSettingsTrigger"] {
  width: 100% !important;
  height: 100% !important;
  display: flex !important;
  align-items: center !important;
  justify-content: center !important;
  background: transparent !important;
  background-color: transparent !important;
  border: none !important;
  box-shadow: none !important;
  cursor: pointer !important;
}

html.dmod-splash-active [data-dmod-role="sidebarSettingsIcon"] {
  opacity: 0 !important;
  pointer-events: none !important;
}

/* Native cloned "⚙️ 设置" row injected directly after 小游戏 inside the sidebar list */
#dmod-nav-settings-item {
  display: none;
}

html.dmod-splash-active #dmod-nav-settings-item {
  display: flex !important;
  cursor: pointer !important;
  pointer-events: auto !important;
}

html.dmod-splash-active #dmod-nav-settings-item.dmod-nav-hovered {
  background: rgba(255, 255, 255, 0.08) !important;
  color: #ffffff !important;
}

html.dmod-splash-active #dmod-nav-settings-item.dmod-nav-hovered,
html.dmod-splash-active #dmod-nav-settings-item.dmod-nav-hovered * {
  color: #ffffff !important;
}

html.dmod-splash-active #dmod-nav-settings-item .dmod-nav-icon-slot {
  background: none !important;
  background-color: transparent !important;
  background-image: none !important;
  mask: none !important;
  -webkit-mask: none !important;
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  color: inherit !important;
}

html.dmod-splash-active #dmod-nav-settings-item .dmod-nav-icon-slot::before,
html.dmod-splash-active #dmod-nav-settings-item .dmod-nav-icon-slot::after {
  display: none !important;
  content: none !important;
}

html.dmod-splash-active #dmod-nav-settings-item .dmod-nav-gear-svg {
  width: 20px !important;
  height: 20px !important;
  min-width: 20px !important;
  min-height: 20px !important;
  flex-shrink: 0 !important;
  display: block !important;
  color: inherit !important;
}

/* Strip opaque dark solid backdrops inside Sidebar & Header while keeping buttons/search box readable */
html.dmod-splash-active [data-dmod-role="splashChromeBg"],
html.dmod-splash-active [data-dmod-role="sidebar"] > div,
html.dmod-splash-active [data-dmod-role="header"] > div {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  border-color: transparent !important;
}

/* Expand the outer feed stage to exact 100vw x 100vh (only when video feed is present).
   IMPORTANT: Never override transform/position on the inner slide track or slides so Douyin's
   native up/down video swiping continues to work smoothly! */
html.dmod-splash-active [data-dmod-role="splashStage"]:has([data-e2e="feed-active-video"]) {
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  width: 100vw !important;
  height: 100vh !important;
  max-width: 100vw !important;
  max-height: 100vh !important;
  margin: 0 !important;
  padding: 0 !important;
  border-radius: 0 !important;
  overflow: hidden !important;
  z-index: 10 !important;
}

/* Expand non-sliding intermediate wrappers above the slide track so #slidelist gets full 100vh */
html.dmod-splash-active [data-dmod-role="splashInner"]:has([data-e2e="feed-active-video"]),
html.dmod-splash-active [data-dmod-role="feedShell"]:has([data-e2e="feed-active-video"]),
html.dmod-splash-active #slidelist:has([data-e2e="feed-active-video"]) {
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
  margin: 0 !important;
  padding: 0 !important;
  border-radius: 0 !important;
}

/* Remove rounded corners/margins on slides and fill player, blurBg & video 100% down to the very bottom pixel */
html.dmod-splash-active [data-e2e="feed-active-video"],
html.dmod-splash-active [data-dmod-role="splashPlayerHost"],
html.dmod-splash-active [data-e2e="feed-active-video"] .xgplayer,
html.dmod-splash-active [data-e2e="feed-active-video"] xg-video-container {
  border-radius: 0 !important;
}

html.dmod-splash-active [data-dmod-role="splashPlayerHost"],
html.dmod-splash-active [data-e2e="feed-active-video"] .xgplayer,
html.dmod-splash-active [data-e2e="feed-active-video"] xg-video-container,
html.dmod-splash-active [data-dmod-role="blurBg"] {
  width: 100% !important;
  height: 100% !important;
  top: 0 !important;
  bottom: 0 !important;
  left: 0 !important;
  right: 0 !important;
  max-width: none !important;
  max-height: none !important;
  margin: 0 !important;
  padding: 0 !important;
}

html.dmod-splash-active [data-dmod-role="blurBg"],
html.dmod-splash-active .dmod-full-height-layer {
  height: 100% !important;
  bottom: 0 !important;
  max-height: none !important;
  padding-bottom: 0 !important;
  margin-bottom: 0 !important;
}

html.dmod-splash-active [data-dmod-role="blurBg"] {
  position: absolute !important;
  inset: 0 !important;
  object-fit: cover !important;
}

/* Remove the solid/dark black bar underneath the bottom progress bar (xg-controls) so video fills cleanly to bottom edge */
html.dmod-splash-active xg-controls,
html.dmod-splash-active .xgplayer-controls {
  position: absolute !important;
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: none !important;
}

html.dmod-splash-active .dmod-transparent-bottom-bar,
html.dmod-splash-active .dmod-transparent-bottom-bar::before,
html.dmod-splash-active .dmod-transparent-bottom-bar::after,
html.dmod-splash-active xg-controls::before,
html.dmod-splash-active xg-controls::after,
html.dmod-splash-active .xgplayer-controls::before,
html.dmod-splash-active .xgplayer-controls::after,
html.dmod-splash-active xg-inner-controls,
html.dmod-splash-active xg-inner-controls::before,
html.dmod-splash-active xg-inner-controls::after,
html.dmod-splash-active .xg-inner-controls,
html.dmod-splash-active .xg-inner-controls::before,
html.dmod-splash-active .xg-inner-controls::after,
html.dmod-splash-active xg-left-grid,
html.dmod-splash-active xg-center-grid,
html.dmod-splash-active xg-right-grid,
html.dmod-splash-active .xg-left-grid,
html.dmod-splash-active .xg-center-grid,
html.dmod-splash-active .xg-right-grid,
html.dmod-splash-active xg-controls-bg,
html.dmod-splash-active .xgplayer-controls-bg,
html.dmod-splash-active .xgplayer-bottom-controls,
html.dmod-splash-active xg-controls > div:not([data-dmod-role="danmakuInput"]),
html.dmod-splash-active xg-inner-controls > div:not([data-dmod-role="danmakuInput"]),
html.dmod-splash-active [data-dmod-role="splashBottomBg"],
html.dmod-splash-active [data-dmod-role="splashBottomBg"]::before,
html.dmod-splash-active [data-dmod-role="splashBottomBg"]::after {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border-color: transparent !important;
}

html.dmod-splash-active xg-controls,
html.dmod-splash-active .video-info-detail,
html.dmod-splash-active [data-e2e="video-info-wrap"],
html.dmod-splash-active [data-dmod-role="videoInfo"] {
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85) !important;
}

${items.gradientMask?.mode === 'show' ? '' : `html.dmod-splash-active [data-dmod-role="gradientMask"] {
  background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
  box-shadow: none !important;
  opacity: 0 !important;
}`}

html.dmod-splash-active [data-e2e="feed-active-video"] video,
html.dmod-splash-active [data-e2e="feed-active-video"] xg-video-container video,
html.dmod-splash-active .xgplayer video {
  position: absolute !important;
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
  max-width: none !important;
  max-height: none !important;
  margin: 0 !important;
  object-fit: ${fit === 'contain' ? 'contain' : 'cover'} !important;
  object-position: center ${fit === 'contain' ? '50%' : posY + '%'} !important;
}`;

  if (fit === 'auto') {
    css += `
/* Smart orientation adaptation:
   - Same orientation (Portrait screen + Portrait video, OR Landscape screen + Landscape video) -> Cover (edge-to-edge, zero black bars!)
   - Opposite orientation (Landscape screen + Portrait video, OR Portrait screen + Landscape video) -> Contain (zero clipping + full-height blur bg) */
html.dmod-splash-active.dmod-smart-cover [data-e2e="feed-active-video"] video,
html.dmod-splash-active.dmod-smart-cover [data-e2e="feed-active-video"] xg-video-container video,
html.dmod-splash-active.dmod-smart-cover .xgplayer video {
  object-fit: cover !important;
  object-position: center 50% !important;
}
html.dmod-splash-active.dmod-smart-cover [data-dmod-role="blurBg"] {
  display: none !important;
}
html.dmod-splash-active.dmod-smart-contain [data-e2e="feed-active-video"] video,
html.dmod-splash-active.dmod-smart-contain [data-e2e="feed-active-video"] xg-video-container video,
html.dmod-splash-active.dmod-smart-contain .xgplayer video {
  object-fit: contain !important;
  object-position: center 50% !important;
}`;
  } else if (fit === 'cover') {
    css += `
html.dmod-splash-active.dmod-portrait-viewport.dmod-video-portrait [data-e2e="feed-active-video"] video,
html.dmod-splash-active.dmod-portrait-viewport.dmod-video-portrait .xgplayer video {
  object-position: center 50% !important;
}
html.dmod-splash-active [data-dmod-role="blurBg"] {
  display: none !important;
}`;
  }

  /* Portrait / narrow viewport adaptation (vertical monitors like 1080x1920 or narrow split-screen windows) */
  css += `
html.dmod-splash-active.dmod-portrait-viewport .video-info-detail,
html.dmod-splash-active.dmod-portrait-viewport [data-e2e="video-info-wrap"],
html.dmod-splash-active.dmod-portrait-viewport [data-dmod-role="videoInfo"],
html.dmod-splash-active.dmod-narrow-viewport .video-info-detail,
html.dmod-splash-active.dmod-narrow-viewport [data-e2e="video-info-wrap"],
html.dmod-splash-active.dmod-narrow-viewport [data-dmod-role="videoInfo"] {
  max-width: calc(100vw - 88px) !important;
  box-sizing: border-box !important;
}

html.dmod-splash-active.dmod-portrait-viewport [data-dmod-role="rightBar"],
html.dmod-splash-active.dmod-narrow-viewport [data-dmod-role="rightBar"] {
  right: 8px !important;
}

html.dmod-splash-active.dmod-portrait-viewport [data-dmod-role="header"],
html.dmod-splash-active.dmod-narrow-viewport [data-dmod-role="header"] {
  padding-right: 4px !important;
}`;

  if (hoverRestore) {
    css += `
html.dmod-splash-active [data-dmod-role="sidebar"]:hover,
html.dmod-splash-active [data-dmod-role="sidebar"].dmod-hover-active,
html.dmod-splash-active [data-dmod-role="header"]:hover,
html.dmod-splash-active [data-dmod-role="splashLogo"]:hover {
  opacity: 0.96 !important;
}`;
  }

  if (!sidebarPromoForcedShow) {
    css += `
html.dmod-splash-active [data-dmod-role="sidebarPromo"] {
  display: none !important;
}`;
  }

  if (sp.videoInfoAlignLeft !== false) {
    css += `
html.dmod-splash-active .video-info-detail,
html.dmod-splash-active [data-e2e="video-info-wrap"],
html.dmod-splash-active [data-dmod-role="videoInfo"] {
  padding-left: var(--dmod-align-left, 26px) !important;
  margin-left: 0 !important;
}`;
  } else {
    css += `
html.dmod-splash-active .video-info-detail,
html.dmod-splash-active [data-e2e="video-info-wrap"],
html.dmod-splash-active [data-dmod-role="videoInfo"] {
  padding-left: var(--dmod-sidebar-width, 168px) !important;
}`;
  }

  return css;
}

/**
 * Generates the complete dynamic stylesheet for Splash Mode, Clean Screen (with transparency),
 * and Independent Per-UI Element overrides (tailored to Douyin PC 8.8.1).
 */
function buildUiControlCss(cfg) {
  const cs = cfg.cleanScreen || {};
  const uiCfg = cfg.uiElements || {};
  const items = uiCfg.items || {};
  const customRules = Array.isArray(uiCfg.customRules) ? uiCfg.customRules : [];

  const blocks = [];

  // 0. Full-Window Splash Mode baseline (emitted first so independent UI overrides still take priority)
  const splashCss = buildSplashModeCss(cfg);
  if (splashCss) blocks.push(splashCss);

  // 1. Clean Screen baseline rules (apply to CLEAN_SCREEN_ELEMENT_IDS whose mode === 'follow')
  if (cs.keepClean) {
    const cleanMode = cs.transparentMode ? 'transparent' : 'hide';
    const cleanOpacity = cs.transparentMode ? cs.opacity : 0;

    for (const id of CLEAN_SCREEN_ELEMENT_IDS) {
      const itemCfg = items[id] || { mode: 'follow' };
      if (itemCfg.mode && itemCfg.mode !== 'follow') continue;

      // If any child of this parent container has an independent override (e.g. show/transparent/hide),
      // apply clean screen to the remaining 'follow' children instead of dimming the parent wrapper!
      const childIds = PARENT_CHILDREN_MAP[id];
      if (childIds) {
        const hasChildOverride = childIds.some(
          (cid) => items[cid] && items[cid].mode && items[cid].mode !== 'follow'
        );
        if (hasChildOverride) {
          for (const cid of childIds) {
            if (!items[cid] || items[cid].mode === 'follow') {
              blocks.push(
                generateRuleCss(
                  selectorFor(cid),
                  cleanMode,
                  cleanOpacity,
                  cs.hoverRestore,
                  cs.hoverOpacity,
                  cs.smoothTransition,
                  false
                )
              );
            }
          }
          continue;
        }
      }

      blocks.push(
        generateRuleCss(
          selectorFor(id),
          cleanMode,
          cleanOpacity,
          cs.hoverRestore,
          cs.hoverOpacity,
          cs.smoothTransition,
          false
        )
      );
    }

    // Override Douyin's own native clean-screen CSS hiding if transparentMode is enabled
    if (cs.transparentMode) {
      const op = Math.max(0, Math.min(1, Number(cs.opacity ?? 0.22)));
      blocks.push(`
.xgplayer-immersive .video-info-detail,
.xgplayer-immersive .positionBox,
.xgplayer-immersive [data-dmod-role="videoInfo"],
.xgplayer-immersive [data-dmod-role="rightBar"] {
  opacity: ${op} !important;
  visibility: visible !important;
}`);
    }
  }

  // Keep full-viewport non-interactive overlays click-through so double-click heart animation always works!
  blocks.push(`
xg-danmu, .danmu-container, [data-e2e="danmaku-container"], [data-dmod-role="gradientMask"], [data-dmod-role="blurBg"] {
  pointer-events: none !important;
}`);

  // 2. Independent UI element rules (completely independent of Clean Screen!)
  for (const meta of UI_ELEMENT_META) {
    const itemCfg = items[meta.id];
    if (!itemCfg || !itemCfg.mode || itemCfg.mode === 'follow') continue;
    blocks.push(
      generateRuleCss(
        selectorFor(meta.id),
        itemCfg.mode,
        itemCfg.opacity,
        cs.hoverRestore !== false,
        cs.hoverOpacity ?? 0.96,
        cs.smoothTransition !== false,
        COLLAPSIBLE_ON_HIDE.has(meta.id)
      )
    );
  }

  // 3. User custom Element Picker rules
  for (const rule of customRules) {
    if (!rule || !rule.selector || !rule.mode || rule.mode === 'follow') continue;
    blocks.push(
      generateRuleCss(
        rule.selector,
        rule.mode,
        rule.opacity,
        cs.hoverRestore !== false,
        cs.hoverOpacity ?? 0.96,
        cs.smoothTransition !== false,
        true
      )
    );
  }

  // Never hide or dim our own plugin UI!
  blocks.push(`
#dmod-root, #dmod-root * {
  visibility: visible;
}`);

  return blocks.filter(Boolean).join('\n');
}

class UiElementsController {
  constructor({ configStore, onToast }) {
    this.configStore = configStore;
    this.onToast = onToast || (() => {});
    this.styleEl = null;
    this.observer = null;
    this._tagTimer = null;
    this._tagRaf = null;
    this._inited = false;
    this._bootTime = Date.now();
    this._pickerActive = false;
    this._pickerCleanup = null;
  }

  /**
   * Called at document_start (before DOMContentLoaded) so Clean Screen & Splash Mode CSS
   * take effect on frame 0 with ZERO startup delay!
   */
  initEarly() {
    if (typeof document === 'undefined') return;
    const applyWhenHeadReady = () => {
      if (document.documentElement) {
        // Set sensible defaults immediately so first paint never jumps
        if (!document.documentElement.style.getPropertyValue('--dmod-sidebar-top')) {
          document.documentElement.style.setProperty('--dmod-sidebar-top', '60px');
        }
        if (!document.documentElement.style.getPropertyValue('--dmod-header-left')) {
          document.documentElement.style.setProperty('--dmod-header-left', '160px');
        }
        this._ensureStyleElement();
        this.applyStyles();
      } else {
        setTimeout(applyWhenHeadReady, 10);
      }
    };
    applyWhenHeadReady();
  }

  init() {
    if (typeof document === 'undefined' || this._inited) return;
    this._inited = true;
    this._bootTime = Date.now();
    this._resizeTimer = null;
    this._ensureStyleElement();
    this._syncOrientationState();
    this.applyStyles();
    this._startDomTagger();

    this.configStore.subscribe(() => {
      this._syncOrientationState();
      this.applyStyles();
    });

    // Re-adapt layout & orientation whenever user resizes window or moves between landscape/portrait monitors
    window.addEventListener('resize', () => {
      this._syncOrientationState();
      this._syncSettingsOverlayRect();
      if (this._resizeTimer) clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => {
        this._resizeTimer = null;
        this.tagDomElements();
        this._syncOrientationState();
        this._syncSettingsOverlayRect();
      }, 100);
    });
  }

  _createSettingsGearSvg() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'dmod-nav-gear-svg');

    const hex = document.createElementNS(ns, 'path');
    hex.setAttribute(
      'd',
      'M10.25 3.15a3.5 3.5 0 0 1 3.5 0l5.05 2.92a3.5 3.5 0 0 1 1.75 3.03v5.8a3.5 3.5 0 0 1-1.75 3.03l-5.05 2.92a3.5 3.5 0 0 1-3.5 0l-5.05-2.92a3.5 3.5 0 0 1-1.75-3.03V9.1a3.5 3.5 0 0 1 1.75-3.03l5.05-2.92z'
    );
    const inner = document.createElementNS(ns, 'circle');
    inner.setAttribute('cx', '12');
    inner.setAttribute('cy', '12');
    inner.setAttribute('r', '3.1');

    svg.appendChild(hex);
    svg.appendChild(inner);
    return svg;
  }

  _syncSettingsOverlayRect() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const item = document.getElementById('dmod-nav-settings-item');
    if (!item || !item.isConnected) return;
    const r = item.getBoundingClientRect();
    if (r.width >= 24 && r.height >= 20) {
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--dmod-settings-top', `${Math.round(r.top)}px`);
      rootStyle.setProperty('--dmod-settings-left', `${Math.round(r.left)}px`);
      rootStyle.setProperty('--dmod-settings-width', `${Math.round(r.width)}px`);
      rootStyle.setProperty('--dmod-settings-height', `${Math.round(r.height)}px`);
    }
  }

  _triggerRealSettingsBtn(anchorEl) {
    const realBtn = document.querySelector('[data-dmod-role="sidebarSettingsBtn"]');
    const triggerEl = document.querySelector('[data-dmod-role="sidebarSettingsTrigger"]');
    const targets = [
      triggerEl,
      realBtn?.querySelector('button, a, [role="button"]'),
      realBtn,
    ].filter((el, idx, arr) => el && arr.indexOf(el) === idx);

    const rect = (anchorEl || realBtn)?.getBoundingClientRect?.() || { left: 40, top: 460, width: 100, height: 36 };
    const cx = Math.round(rect.left + rect.width / 2);
    const cy = Math.round(rect.top + rect.height / 2);

    for (const t of targets) {
      try {
        t.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true, clientX: cx, clientY: cy }));
        t.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, clientX: cx, clientY: cy }));
        t.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: cx, clientY: cy }));
        t.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        t.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        t.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        t.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
        if (typeof t.click === 'function') t.click();
        else t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
      } catch (_) {}

      // Fallback: invoke React's own onClick prop directly if present
      try {
        const propsKey = Object.keys(t).find((k) => k.startsWith('__reactProps$'));
        const props = propsKey ? t[propsKey] : null;
        if (props && typeof props.onClick === 'function') {
          props.onClick({ preventDefault() {}, stopPropagation() {}, currentTarget: t, target: t });
          break;
        }
      } catch (_) {}
    }
  }

  _syncOrientationState() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const root = document.documentElement;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const isPortraitViewport = vh > vw;
    const isNarrowViewport = vw <= 1024;

    root.classList.toggle('dmod-portrait-viewport', isPortraitViewport);
    root.classList.toggle('dmod-narrow-viewport', isNarrowViewport);

    // Inspect active <video> dimensions to determine portrait vs landscape video & smart auto-fit
    const activeFeed = document.querySelector('[data-e2e="feed-active-video"]');
    let video = activeFeed?.querySelector('video') || null;
    if (!video) {
      const vids = Array.from(document.querySelectorAll('video')).filter((v) => v.videoWidth > 0);
      video = vids.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return rb.width * rb.height - ra.width * ra.height;
      })[0] || null;
    }

    if (video) {
      if (!video.__dmodOrientBound) {
        video.__dmodOrientBound = true;
        const onMeta = () => this._syncOrientationState();
        video.addEventListener('loadedmetadata', onMeta);
        video.addEventListener('resize', onMeta);
      }

      if (video.videoWidth > 0 && video.videoHeight > 0) {
        const videoRatio = video.videoWidth / video.videoHeight;
        const viewRatio = vw / vh;
        const isPortraitVideo = video.videoHeight > video.videoWidth * 1.04;
        const ratioMismatch = Math.max(videoRatio / viewRatio, viewRatio / videoRatio);
        // Same orientation (e.g. 9:16 video on portrait screen, or 16:9/4:3 video on landscape screen):
        // fill edge-to-edge cleanly without thin black pillarboxes;
        // Opposite orientation (e.g. 9:16 video on wide screen, or 16:9 video on portrait screen):
        // preserve full frame without chopping 65% of the picture!
        const useSmartCover = ratioMismatch <= 1.48;

        root.classList.toggle('dmod-video-portrait', isPortraitVideo);
        root.classList.toggle('dmod-video-landscape', !isPortraitVideo);
        root.classList.toggle('dmod-smart-cover', useSmartCover);
        root.classList.toggle('dmod-smart-contain', !useSmartCover);
      }
    }
  }

  _ensureStyleElement() {
    if (this.styleEl && this.styleEl.isConnected) return this.styleEl;
    let el = document.getElementById('dmod-ui-control-style');
    if (!el) {
      el = document.createElement('style');
      el.id = 'dmod-ui-control-style';
      (document.head || document.documentElement).appendChild(el);
    }
    this.styleEl = el;
    return el;
  }

  applyStyles() {
    if (typeof document === 'undefined') return;
    const cfg = this.configStore.get();
    const prevSplash = this._lastSplashEnabled;
    const nowSplash = Boolean(cfg.splashMode?.enabled);
    this._lastSplashEnabled = nowSplash;

    // Ensure DOM roles (sidebar, header, splashStage, splashUnconstrain) are freshly tagged
    if (nowSplash || prevSplash !== nowSplash) {
      if (!nowSplash) this._restoreBottomBlackBar();
      this.tagDomElements();
    }

    const styleEl = this._ensureStyleElement();
    styleEl.textContent = buildUiControlCss(cfg);

    const root = document.documentElement;
    if (root) {
      root.classList.toggle('dmod-clean-active', Boolean(cfg.cleanScreen?.keepClean));
      root.classList.toggle(
        'dmod-clean-transparent',
        Boolean(cfg.cleanScreen?.keepClean && cfg.cleanScreen?.transparentMode)
      );
      root.classList.toggle('dmod-splash-active', nowSplash);
      root.classList.toggle('dmod-splash-cover', Boolean(nowSplash && cfg.splashMode?.videoFit !== 'contain'));
    }

    this._syncOrientationState();

    // Trigger resize so Douyin's feed/xgplayer recalculates slide dimensions immediately to 100vh
    if (prevSplash !== undefined && prevSplash !== nowSplash) {
      setTimeout(() => {
        this.tagDomElements();
        this._syncOrientationState();
        try { window.dispatchEvent(new Event('resize')); } catch (_) {}
      }, 50);
      setTimeout(() => {
        this._syncOrientationState();
        try { window.dispatchEvent(new Event('resize')); } catch (_) {}
      }, 260);
    }
  }

  _tagIfUnset(el, role) {
    if (!el || el.nodeType !== 1 || el.closest('#dmod-root')) return;
    if (el.getAttribute('data-dmod-role') !== role) {
      el.setAttribute('data-dmod-role', role);
    }
  }

  _hasDarkOverlayStyle(el) {
    const checkStyle = (cs) => {
      if (!cs) return false;
      const bg = cs.backgroundColor || '';
      // Match both comma-separated rgba(r, g, b, a) and CSS Color 4 space-separated rgb(r g b / a)
      const m = bg.match(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+)%?)?\s*\)/);
      if (m) {
        let a = m[4] === undefined ? 1 : Number(m[4]);
        if (bg.includes('%') && a > 1) a /= 100;
        const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
        if (a >= 0.03 && r < 115 && g < 115 && b < 130) return true;
      }
      const bgImg = cs.backgroundImage || '';
      if (bgImg && bgImg !== 'none' && /gradient/i.test(bgImg)) return true;
      const bf = cs.backdropFilter || cs.webkitBackdropFilter || '';
      if (bf && bf !== 'none') return true;
      return false;
    };
    try {
      if (checkStyle(window.getComputedStyle(el))) return true;
      if (checkStyle(window.getComputedStyle(el, '::before'))) return true;
      if (checkStyle(window.getComputedStyle(el, '::after'))) return true;
      return false;
    } catch (_) {
      return false;
    }
  }

  _hasGradientBg(el) {
    const check = (cs) => {
      if (!cs) return false;
      const bgImg = cs.backgroundImage || '';
      return Boolean(bgImg && bgImg !== 'none' && /gradient/i.test(bgImg));
    };
    try {
      return (
        check(window.getComputedStyle(el)) ||
        check(window.getComputedStyle(el, '::before')) ||
        check(window.getComputedStyle(el, '::after'))
      );
    } catch (_) {
      return false;
    }
  }

  _stripBottomBlackBar(activeFeed, vw, vh) {
    const cfg = this.configStore.get();
    if (!cfg.splashMode?.enabled) return;
    const forceShowGradient = cfg.uiElements?.items?.gradientMask?.mode === 'show';
    const seen = new Set();
    const candidates = [];

    const addEl = (el) => {
      if (!el || el.nodeType !== 1 || seen.has(el)) return;
      seen.add(el);
      candidates.push(el);
    };

    // 1. Live hit-testing BOTH below the progress bar AND directly above it (catches color-banding gradient masks!)
    if (typeof document.elementsFromPoint === 'function') {
      const xs = [0.06, 0.22, 0.5, 0.78, 0.94].map((p) => Math.max(4, Math.min(vw - 4, Math.round(vw * p))));
      const ys = [vh - 12, vh - 28, vh - 60, vh - 105].map((y) => Math.max(4, Math.round(y)));
      for (const y of ys) {
        for (const x of xs) {
          try {
            const stack = document.elementsFromPoint(x, y);
            for (const el of stack) addEl(el);
          } catch (_) {}
        }
      }
    }

    // 2. Uncapped scan of ALL elements inside xg-controls (catches pointer-events:none layers too!)
    const controlsList = document.querySelectorAll('xg-controls, .xgplayer-controls');
    for (const ctrl of controlsList) {
      addEl(ctrl);
      if (ctrl.parentElement && ctrl.parentElement !== document.body) addEl(ctrl.parentElement);
      const allInCtrl = ctrl.querySelectorAll('*');
      for (let i = 0; i < allInCtrl.length; i++) addEl(allInCtrl[i]);
    }

    // 3. Uncapped scan of containers inside activeFeed (catches gradient shadows & short blur/veil layers!)
    if (activeFeed) {
      addEl(activeFeed);
      const containers = activeFeed.querySelectorAll('div, section, footer, aside, canvas, img');
      for (let i = 0; i < containers.length; i++) addEl(containers[i]);
    }

    const SKIP_TAGS = new Set([
      'HTML', 'BODY', 'VIDEO', 'SVG', 'PATH', 'CIRCLE', 'RECT', 'POLYGON',
      'INPUT', 'TEXTAREA', 'BUTTON', 'SPAN', 'P', 'A',
      'XG-PROGRESS', 'XG-OUTER', 'XG-INNERS', 'XG-PLAYED', 'XG-CACHE', 'XG-BTN',
    ]);

    const clearBg = (el) => {
      el.classList.add('dmod-transparent-bottom-bar');
      el.style.setProperty('background', 'transparent', 'important');
      el.style.setProperty('background-color', 'transparent', 'important');
      el.style.setProperty('background-image', 'none', 'important');
      el.style.setProperty('backdrop-filter', 'none', 'important');
      el.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
      el.style.setProperty('box-shadow', 'none', 'important');
    };

    for (const el of candidates) {
      if (SKIP_TAGS.has(el.tagName)) continue;
      if (el.closest('#dmod-root')) continue;
      if (el.closest('[data-dmod-role="danmakuInput"]')) continue;
      if (el.closest('xg-progress')) continue;
      const role = el.getAttribute('data-dmod-role');
      if (role === 'danmakuInput' || role === 'sidebar' || role === 'header' || role === 'splashStage') continue;

      const r = el.getBoundingClientRect();

      // Case 0: Full-slide background/blur/dimmer layer that stops ~44-68px above bottom (right at the progress bar!)
      // Stretching it to height:100% / bottom:0 eliminates the horizontal brightness seam on the left/right edges!
      if (
        el !== activeFeed &&
        !el.contains(document.querySelector('xg-controls')) &&
        r.width >= vw * 0.65 &&
        r.top <= 16 &&
        r.bottom >= vh - 76 &&
        r.bottom <= vh - 16
      ) {
        el.classList.add('dmod-full-height-layer');
        el.style.setProperty('height', '100%', 'important');
        el.style.setProperty('bottom', '0px', 'important');
        continue;
      }

      if (el.tagName === 'CANVAS' || el.tagName === 'IMG' || role === 'blurBg') continue;

      // Case 1: Wide horizontal dark bar underneath the progress bar (bottom ~0-24px, height 14-120px)
      if (role !== 'videoInfo' && r.width >= vw * 0.28 && r.height >= 14 && r.height <= 120 && r.bottom >= vh - 24) {
        if (el.querySelector('input[placeholder*="弹幕"], input[placeholder*="彈幕"]') && r.width < vw * 0.65) continue;
        if (this._hasDarkOverlayStyle(el)) {
          clearBg(el);
          continue;
        }
      }

      // Case 2: Wide bottom gradient shadow sitting RIGHT ABOVE the progress bar (causes the grey->white color jump!)
      if (!forceShowGradient && r.width >= vw * 0.4 && r.height >= 24 && r.height <= 440 && r.bottom >= vh - 110) {
        if (this._hasGradientBg(el)) {
          clearBg(el);
        }
      }
    }
  }

  _restoreBottomBlackBar() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.dmod-transparent-bottom-bar').forEach((el) => {
      el.classList.remove('dmod-transparent-bottom-bar');
      el.style.removeProperty('background');
      el.style.removeProperty('background-color');
      el.style.removeProperty('background-image');
      el.style.removeProperty('backdrop-filter');
      el.style.removeProperty('-webkit-backdrop-filter');
      el.style.removeProperty('box-shadow');
    });
    document.querySelectorAll('.dmod-full-height-layer').forEach((el) => {
      el.classList.remove('dmod-full-height-layer');
      el.style.removeProperty('height');
      el.style.removeProperty('bottom');
    });
  }

  _isOpaqueDarkBg(el, minAlpha = 0.25) {
    try {
      const cs = window.getComputedStyle(el);
      const bg = cs.backgroundColor || '';
      const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\)/);
      if (m) {
        const a = m[4] === undefined ? 1 : Number(m[4]);
        const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
        if (a >= minAlpha && r < 68 && g < 68 && b < 88) return true;
      }
      const bgImg = cs.backgroundImage || '';
      if (bgImg && bgImg !== 'none' && /gradient/i.test(bgImg) && /rgba?\(\s*(?:0|[1-5]\d)\s*,\s*(?:0|[1-5]\d)\s*,\s*(?:0|[1-7]\d)/i.test(bgImg)) {
        return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  _findSidebarByGeometry() {
    const direct = document.querySelector('#douyin-navigation, [data-e2e="douyin-navigation"], [data-dmod-role="sidebar"]');
    if (direct) return direct;
    const vh = window.innerHeight || 720;
    const candidates = document.querySelectorAll('nav, aside, div');
    let best = null;
    let bestWidth = Infinity;
    for (let i = 0; i < Math.min(candidates.length, 380); i++) {
      const el = candidates[i];
      if (el.closest('#dmod-root') || el.querySelector('video')) continue;
      const r = el.getBoundingClientRect();
      // Support both expanded (140-200px) and narrow/portrait collapsed icon-only sidebar (40-88px)
      if (r.left > 16 || r.width < 36 || r.width > 260 || r.height < vh * 0.42) continue;
      const txt = el.textContent || '';
      const hasNavText = (txt.includes('推荐') || txt.includes('推薦')) && (txt.includes('关注') || txt.includes('關注') || txt.includes('精选') || txt.includes('精選'));
      const hasCollapsedNavIcons = el.querySelectorAll('svg').length >= 5 && Boolean(el.querySelector('a, [role="link"], [role="button"]'));
      if (hasNavText || hasCollapsedNavIcons) {
        if (r.width < bestWidth) {
          bestWidth = r.width;
          best = el;
        }
      }
    }
    return best;
  }

  _findHeaderByGeometry(nav) {
    const direct = document.querySelector('#douyin-header, [data-e2e="douyin-header"], [data-dmod-role="header"]');
    if (direct) return direct;
    const vw = window.innerWidth || 1280;
    const candidates = document.querySelectorAll('header, div');
    let best = null;
    let bestHeight = Infinity;
    for (let i = 0; i < Math.min(candidates.length, 350); i++) {
      const el = candidates[i];
      if (el.closest('#dmod-root') || el === nav || (nav && nav.contains(el)) || el.querySelector('video')) continue;
      const r = el.getBoundingClientRect();
      if (r.top > 16 || r.height < 36 || r.height > 96 || r.width < vw * 0.45) continue;
      const txt = el.textContent || '';
      const hasSearch = Boolean(el.querySelector('input')) || txt.includes('搜索') || txt.includes('搜尋');
      const hasTools = txt.includes('充钻石') || txt.includes('投稿') || txt.includes('通知');
      if (hasSearch || hasTools) {
        if (r.height < bestHeight) {
          bestHeight = r.height;
          best = el;
        }
      }
    }
    return best;
  }

  /**
   * Douyin PC 8.8.1 Structural + Geometry + Text DOM Tagger:
   * Accurately identifies PC client UI regions even when IDs or CSS module classes change.
   */
  tagDomElements() {
    if (typeof document === 'undefined') return;
    try {
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;

      // ===== 1. Left Navigation Sidebar & "下载抖音精选" Promo =====
      const nav = this._findSidebarByGeometry();
      if (nav) {
        // Measure native top offset BEFORE applying fixed Splash positioning so sidebar NEVER overlaps top-left 抖音 logo!
        if (!nav.hasAttribute('data-dmod-role')) {
          const navRect = nav.getBoundingClientRect();
          const hasLogoInside =
            (nav.textContent || '').trim().startsWith('抖音') ||
            Boolean(nav.querySelector('a[href="/"], [class*="logo" i]'));
          const safeTop = navRect.top >= 36 ? Math.round(navRect.top) : hasLogoInside ? 0 : 60;
          document.documentElement.style.setProperty('--dmod-sidebar-top', `${safeTop}px`);
        }
        this._tagIfUnset(nav, 'sidebar');
        const navLiveRect = nav.getBoundingClientRect();
        if (navLiveRect.width >= 36 && navLiveRect.width <= 260) {
          document.documentElement.style.setProperty('--dmod-sidebar-width', `${Math.round(navLiveRect.width)}px`);
        }

        // Mark ALL opaque dark background wrappers inside sidebar for transparent Splash Mode
        // (supports both expanded wide sidebar and narrow/portrait collapsed sidebar!)
        const navDivs = nav.querySelectorAll('div, nav, aside, ul, section');
        for (let i = 0; i < Math.min(navDivs.length, 90); i++) {
          const d = navDivs[i];
          if (d.hasAttribute('data-dmod-role') || d.id === 'dmod-nav-settings-item') continue;
          const r = d.getBoundingClientRect();
          // Skip small pill/tab buttons so active tab highlight stays intact
          if (r.height < 72 && r.width < 180) continue;
          if (r.width >= 36 && r.height >= 72 && this._isOpaqueDarkBg(d, 0.22)) {
            this._tagIfUnset(d, 'splashChromeBg');
          }
        }

        // Find "下载抖音精选" promo card inside sidebar (robust match across nested spans/icons)
        const promoCandidates = nav.querySelectorAll('div, a, button, span');
        for (const el of promoCandidates) {
          if (el.children.length > 5) continue;
          const t = (el.textContent || '').replace(/\s+/g, '').trim();
          if (t === '下载抖音精选' || t === '下載抖音精選' || t.includes('下载抖音精选') || t.includes('下載抖音精選')) {
            // Walk up to the whole promo card container without swallowing main nav items
            let card = el;
            for (let d = 0; d < 5 && card.parentElement && card.parentElement !== nav; d++) {
              const p = card.parentElement;
              const pTxt = (p.textContent || '').trim();
              const pr = p.getBoundingClientRect();
              if (
                pr.width > 50 &&
                pr.width < 240 &&
                pr.height >= 24 &&
                pr.height <= 96 &&
                !pTxt.includes('小游戏') &&
                !pTxt.includes('推荐') &&
                !pTxt.includes('精选\n')
              ) {
                card = p;
              } else {
                break;
              }
            }
            const r = card.getBoundingClientRect();
            if (r.width > 50 && r.width < 240 && r.height >= 22 && r.height <= 100) {
              this._tagIfUnset(card, 'sidebarPromo');
            }
          }
        }

        // Find the last main nav menu item ("小游戏" / "短剧" / "放映厅") and measure geometry
        // Works in BOTH wide landscape sidebar (132-160px) and collapsed portrait/narrow sidebar (44-80px)!
        let lastMenuRow = null;
        let lastMenuBottom = 0;
        let measuredIconLeft = 0;
        let measuredRowLeft = 0;
        let measuredRowWidth = 0;

        for (const el of nav.querySelectorAll('a, div, li')) {
          if (el.id === 'dmod-nav-settings-item' || el.closest('#dmod-nav-settings-item')) continue;
          if (el.children.length > 4) continue;
          const t = (el.textContent || '').trim();
          if (t === '小游戏' || t === '小遊戲' || t === '短剧' || t === '短劇' || t === '放映厅' || t === '放映廳' || t === '推荐' || t === '推薦') {
            const r = el.getBoundingClientRect();
            if (r.width >= 32 && r.width <= 220 && r.height >= 26 && r.height <= 54) {
              if ((t === '小游戏' || t === '小遊戲' || t === '短剧' || t === '短劇' || t === '放映厅' || t === '放映廳') && r.bottom > lastMenuBottom && r.bottom < vh * 0.85) {
                lastMenuBottom = Math.round(r.bottom);
                lastMenuRow = el;
              }
              if (!measuredRowWidth) {
                measuredRowLeft = Math.round(r.left);
                measuredRowWidth = Math.round(r.width);
              }
            }
            if (!measuredIconLeft) {
              const svg = el.querySelector('svg, img');
              if (svg) {
                const sr = svg.getBoundingClientRect();
                if (sr.left >= 8 && sr.left <= 52) {
                  measuredIconLeft = Math.round(sr.left);
                }
              }
            }
          }
        }
        // Fallback for icon-only collapsed portrait sidebar where text labels are removed from DOM
        if (!lastMenuRow) {
          for (const el of nav.querySelectorAll('a, [role="link"], [role="button"]')) {
            if (el.id === 'dmod-nav-settings-item' || el.closest('#dmod-nav-settings-item') || el.closest('[data-dmod-role="sidebarFooter"]')) continue;
            if (!el.querySelector('svg')) continue;
            const r = el.getBoundingClientRect();
            if (r.left <= 36 && r.width >= 28 && r.width <= 96 && r.height >= 26 && r.height <= 56 && r.bottom > lastMenuBottom && r.bottom < vh * 0.78) {
              lastMenuBottom = Math.round(r.bottom);
              lastMenuRow = el;
              if (!measuredRowWidth) {
                measuredRowLeft = Math.round(r.left);
                measuredRowWidth = Math.round(r.width);
              }
              if (!measuredIconLeft) {
                const sr = el.querySelector('svg').getBoundingClientRect();
                if (sr.left >= 8 && sr.left <= 52) measuredIconLeft = Math.round(sr.left);
              }
            }
          }
        }
        if (lastMenuBottom > 140) {
          document.documentElement.style.setProperty('--dmod-sidebar-footer-top', `${lastMenuBottom + 4}px`);
        }
        if (measuredIconLeft >= 8) {
          document.documentElement.style.setProperty('--dmod-align-left', `${measuredIconLeft}px`);
        }
        if (measuredRowWidth >= 32) {
          document.documentElement.style.setProperty('--dmod-nav-row-left', `${measuredRowLeft}px`);
          document.documentElement.style.setProperty('--dmod-nav-row-width', `${measuredRowWidth}px`);
        }

        // Find bottom-left 3-icon footer (⚙️ 設定 / ❓ 常見問題 / 📄 意見回饋) inside sidebar.
        // Prioritize the outermost footer container that holds ALL 3 SVGs (⚙️ + ❓ + 📄) so we NEVER
        // accidentally grab a 2-icon sub-wrapper containing only [❓, 📄]!
        let footerEl = document.querySelector('[data-dmod-role="sidebarFooter"]');
        const footerCandidates = nav.querySelectorAll('div, footer');
        let bestFooter = footerEl;
        let bestSvgCount = footerEl ? footerEl.querySelectorAll('svg').length : 0;
        let bestArea = footerEl ? footerEl.getBoundingClientRect().width * footerEl.getBoundingClientRect().height : 0;

        for (const el of footerCandidates) {
          if (el.closest('#dmod-root') || el.closest('xg-controls')) continue;
          const r = el.getBoundingClientRect();
          if (r.left > 30 || r.bottom < vh - 36 || r.width < 68 || r.width > 240 || r.height < 26 || r.height > 84) continue;
          const txt = (el.textContent || '').trim();
          if (txt.includes(':') || txt.includes('/') || txt.includes('推荐') || txt.includes('小游戏')) continue;
          const svgCnt = el.querySelectorAll('svg').length;
          if (svgCnt < 2 || svgCnt > 6) continue;
          const area = r.width * r.height;
          if (svgCnt > bestSvgCount || (svgCnt === bestSvgCount && area > bestArea)) {
            bestSvgCount = svgCnt;
            bestArea = area;
            bestFooter = el;
          }
        }

        if (bestFooter && bestFooter !== footerEl) {
          if (footerEl) footerEl.removeAttribute('data-dmod-role');
          this._tagIfUnset(bestFooter, 'sidebarFooter');
          footerEl = bestFooter;
        }

        // Inside sidebarFooter, identify the true ⚙️ Settings button and hide ❓ & 📄!
        if (footerEl) {
          // Collect all leaf clickable icon wrappers (each holding exactly 1 <svg>)
          const allEls = Array.from(footerEl.querySelectorAll('button, a, [role="button"], div, span'));
          const singleSvgEls = allEls.filter((el) => {
            if (el.querySelectorAll('svg').length !== 1) return false;
            const r = el.getBoundingClientRect();
            return r.width >= 16 && r.width <= 54 && r.height >= 16 && r.height <= 54;
          });
          // Deduplicate nested wrappers: keep the outermost single-svg wrapper for each distinct <svg>
          const bySvg = new Map();
          for (const el of singleSvgEls) {
            const svg = el.querySelector('svg');
            if (!svg) continue;
            const prev = bySvg.get(svg);
            if (!prev || el.contains(prev)) {
              bySvg.set(svg, el);
            }
          }
          const btnItems = Array.from(bySvg.values());

          if (btnItems.length >= 2) {
            // Sort strictly left-to-right (in Douyin PC 8.8.1: [0]=⚙️ Settings, [1]=❓ Help, [2]=📄 Feedback)
            btnItems.sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);

            // Prefer explicit settings hint if present; otherwise pick leftmost ONLY when not clearly Help/Feedback
            const isHelpOrFeedback = (el) => {
              const hint = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('data-e2e') || '') + ' ' + (el.className || '')).toLowerCase();
              return /help|question|faq|feedback|service|客服|问题|問題|反馈|反饋/.test(hint);
            };
            const isExplicitSetting = (el) => {
              const hint = ((el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('data-e2e') || '') + ' ' + (el.className || '')).toLowerCase();
              return /setting|config|gear|设置|設置/.test(hint);
            };

            let settingsBtn = btnItems.find(isExplicitSetting) || btnItems.find((b) => !isHelpOrFeedback(b)) || btnItems[0];

            // Walk up from settingsBtn to the direct child of the horizontal multi-button row,
            // then hide EVERY sibling branch (guaranteed to hide ❓ & 📄 regardless of nesting/size!)
            let settingsCol = settingsBtn;
            let rowParent = settingsCol.parentElement;
            while (rowParent && rowParent !== footerEl && rowParent.children.length === 1) {
              settingsCol = rowParent;
              rowParent = settingsCol.parentElement;
            }

            // Clear any previous wrong tagging inside footerEl before applying the exact roles
            footerEl.querySelectorAll('[data-dmod-role="sidebarSettingsBtn"], [data-dmod-role="sidebarSettingsTrigger"], [data-dmod-role="sidebarSettingsIcon"], [data-dmod-role="sidebarFooterExtra"]').forEach((old) => {
              if (old !== settingsCol) old.removeAttribute('data-dmod-role');
            });

            this._tagIfUnset(settingsCol, 'sidebarSettingsBtn');
            // Tag the real clickable child trigger and the single trigger icon (so only the raw icon
            // is opacity:0 while native click/hover/popover remain 100% live and visible!)
            const realTrigger =
              (settingsBtn !== settingsCol && settingsBtn) ||
              settingsCol.querySelector('button, a, [role="button"]') ||
              null;
            if (realTrigger && realTrigger !== settingsCol) {
              this._tagIfUnset(realTrigger, 'sidebarSettingsTrigger');
            }
            const realIconSvg = (realTrigger || settingsCol).querySelector('svg, img');
            if (realIconSvg) {
              this._tagIfUnset(realIconSvg, 'sidebarSettingsIcon');
            }

            if (!settingsCol.__dmodHoverBound) {
              settingsCol.__dmodHoverBound = true;
              settingsCol.addEventListener('mouseenter', () => {
                document.getElementById('dmod-nav-settings-item')?.classList.add('dmod-nav-hovered');
                document.querySelector('[data-dmod-role="sidebar"]')?.classList.add('dmod-hover-active');
                this._syncSettingsOverlayRect();
              });
              settingsCol.addEventListener('mouseleave', () => {
                document.getElementById('dmod-nav-settings-item')?.classList.remove('dmod-nav-hovered');
                document.querySelector('[data-dmod-role="sidebar"]')?.classList.remove('dmod-hover-active');
              });
            }

            if (rowParent) {
              for (const sib of Array.from(rowParent.children)) {
                if (sib !== settingsCol) {
                  this._tagIfUnset(sib, 'sidebarFooterExtra');
                }
              }
            }
            for (const b of btnItems) {
              if (b !== settingsCol && !settingsCol.contains(b)) {
                this._tagIfUnset(b, 'sidebarFooterExtra');
              }
            }

            // Clone the exact native menu row ("小游戏") and insert "⚙️ 设置" DIRECTLY after it
            // inside the same sidebar menu list so icon, font, spacing, hover & opacity are 100% identical!
            // Also auto-rebuilds if sidebar switches between wide & collapsed portrait/narrow modes!
            if (lastMenuRow) {
              let listItem = lastMenuRow;
              while (
                listItem.parentElement &&
                listItem.parentElement !== nav &&
                listItem.parentElement.children.length === 1
              ) {
                listItem = listItem.parentElement;
              }
              const listRect = listItem.getBoundingClientRect();
              const layoutSig = `v2:${listRect.width < 95 ? 'compact' : 'wide'}:${listItem.className || ''}`;
              const existingClone = document.getElementById('dmod-nav-settings-item');
              if (existingClone && existingClone.dataset.dmodLayoutSig !== layoutSig) {
                existingClone.remove();
              }

              if (!document.getElementById('dmod-nav-settings-item')) {
                const clone = listItem.cloneNode(true);
                clone.id = 'dmod-nav-settings-item';
                clone.dataset.dmodLayoutSig = layoutSig;
                clone.removeAttribute('data-e2e');
                clone.removeAttribute('href');
                clone.querySelectorAll('[href]').forEach((a) => a.removeAttribute('href'));
                clone.querySelectorAll('[data-e2e]').forEach((n) => n.removeAttribute('data-e2e'));

                // 1) Replace text node ("小游戏" / "短剧") with "设置" and remember its parent
                const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
                let textReplaced = false;
                let textParent = null;
                let tn;
                while ((tn = walker.nextNode())) {
                  if (tn.nodeValue && tn.nodeValue.trim().length > 0) {
                    if (!textReplaced) {
                      tn.nodeValue = '设置';
                      textParent = tn.parentElement;
                      textReplaced = true;
                    } else {
                      tn.nodeValue = '';
                    }
                  }
                }

                // 2) Replace the cloned joystick icon (works for <svg>, <img>, <canvas>, dual icons,
                //    AND CSS background-image/mask-image sprite <span>/<i>/<div>!) with Douyin's hexagon ⚙️ SVG
                const gearSvg = this._createSettingsGearSvg();
                const allGraphics = Array.from(clone.querySelectorAll('svg, img, canvas'));
                if (allGraphics.length > 0) {
                  const firstG = allGraphics[0];
                  const slot = firstG.parentElement;
                  if (slot && slot !== clone && slot !== textParent && !slot.contains(textParent)) {
                    slot.classList.add('dmod-nav-icon-slot');
                  }
                  if (firstG.getAttribute('class')) {
                    gearSvg.setAttribute('class', `${firstG.getAttribute('class')} dmod-nav-gear-svg`);
                  }
                  firstG.replaceWith(gearSvg);
                  for (let gi = 1; gi < allGraphics.length; gi++) {
                    allGraphics[gi].remove();
                  }
                } else {
                  // No <svg>/<img> found -> icon is a CSS background/mask/::before element (span/i/div)
                  const emptyEls = Array.from(clone.querySelectorAll('span, i, div')).filter((el) => {
                    if (el === textParent || (textParent && el.contains(textParent))) return false;
                    return (el.textContent || '').trim() === '';
                  });
                  const iconSlot =
                    emptyEls.find((el) => /icon|img|svg|pic|logo/i.test(String(el.className || ''))) ||
                    emptyEls.find((el) => el.children.length === 0) ||
                    emptyEls[0];
                  if (iconSlot) {
                    iconSlot.classList.add('dmod-nav-icon-slot');
                    iconSlot.innerHTML = '';
                    iconSlot.appendChild(gearSvg);
                  } else {
                    clone.insertBefore(gearSvg, clone.firstChild);
                  }
                }

                // Clear any leftover inline background-image on non-text descendants inside clone
                for (const el of clone.querySelectorAll('span, i, div')) {
                  if (el === textParent || (textParent && el.contains(textParent))) continue;
                  if (el.style && el.style.backgroundImage) el.style.backgroundImage = 'none';
                }

                // Safety fallback: if a click hits #dmod-nav-settings-item directly instead of the native overlay
                clone.addEventListener('click', (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  this._triggerRealSettingsBtn(clone);
                });

                listItem.insertAdjacentElement('afterend', clone);

                // Keep overlay aligned when sidebar scrolls
                if (!nav.__dmodScrollBound) {
                  nav.__dmodScrollBound = true;
                  nav.addEventListener('scroll', () => this._syncSettingsOverlayRect(), true);
                }
              }
              this._syncSettingsOverlayRect();
            }
          }
        }
      }

      // ===== 2. Top Header & Top-Right Tools (充钻石 / 壁纸 / 通知 / 消息 / 投稿) =====
      const header = this._findHeaderByGeometry(nav);
      if (header) {
        // Measure native left offset BEFORE applying fixed Splash positioning so (- □ ×) stays pinned to far right edge!
        if (!header.hasAttribute('data-dmod-role')) {
          const hRect = header.getBoundingClientRect();
          const safeLeft = hRect.left >= 0 && hRect.left <= 280 ? Math.round(hRect.left) : 0;
          document.documentElement.style.setProperty('--dmod-header-left', `${safeLeft}px`);
        }
        this._tagIfUnset(header, 'header');

        // If header starts to the right of the top-left 抖音 logo, find & float that logo cleanly on top too
        const hLeft = parseInt(document.documentElement.style.getPropertyValue('--dmod-header-left') || '0', 10);
        let logoEl = document.querySelector('[data-dmod-role="splashLogo"]');
        if (hLeft >= 40 && !logoEl) {
          const logoEls = document.querySelectorAll('a, div, header');
          for (let i = 0; i < Math.min(logoEls.length, 200); i++) {
            const el = logoEls[i];
            if (el.closest('#dmod-root') || el === nav || el === header || el.contains(header) || el.contains(nav)) continue;
            const r = el.getBoundingClientRect();
            if (r.left <= 16 && r.top <= 16 && r.width >= 36 && r.width <= hLeft + 24 && r.height >= 28 && r.height <= 80) {
              if (el.querySelector('svg, img') || (el.textContent || '').includes('抖音')) {
                this._tagIfUnset(el, 'splashLogo');
                logoEl = el;
                break;
              }
            }
          }
        }
        // Dynamically re-sync --dmod-header-left when resizing between landscape and portrait/narrow viewports
        if (logoEl && logoEl.isConnected) {
          const lr = logoEl.getBoundingClientRect();
          if (lr.width >= 32 && lr.right <= 260) {
            document.documentElement.style.setProperty('--dmod-header-left', `${Math.round(lr.right)}px`);
          }
        }
        const hDivs = header.querySelectorAll('div, header, nav');
        for (let i = 0; i < Math.min(hDivs.length, 70); i++) {
          const d = hDivs[i];
          if (d.hasAttribute('data-dmod-role')) continue;
          const r = d.getBoundingClientRect();
          if (r.width >= vw * 0.35 && r.height >= 32 && r.height <= 96 && this._isOpaqueDarkBg(d, 0.22)) {
            this._tagIfUnset(d, 'splashChromeBg');
          }
        }
        const spans = header.querySelectorAll('div, ul, nav');
        for (const el of spans) {
          const t = (el.textContent || '').trim();
          if (t.includes('充钻石') && t.includes('投稿') && el.getBoundingClientRect().width < 520) {
            this._tagIfUnset(el, 'headerTools');
            break;
          }
        }
      }

      // ===== 2.5 Full-Window Splash Stage, Player Host & Non-Sliding Inner Wrappers =====
      const activeFeed = document.querySelector('[data-e2e="feed-active-video"]');
      if (activeFeed) {
        // Tag wrappers STRICTLY INSIDE activeFeed between activeFeed and .xgplayer so video/blurBg
        // fill 100% down to bottom: 0 with zero bottom 48px black bar gap (works on both portrait & landscape)!
        const xgPlayer = activeFeed.querySelector('.xgplayer');
        if (xgPlayer) {
          let host = xgPlayer.parentElement;
          while (host && host !== activeFeed && host !== document.body) {
            if (!host.hasAttribute('data-dmod-role')) {
              this._tagIfUnset(host, 'splashPlayerHost');
            }
            host = host.parentElement;
          }
        }

        // Walk up from activeFeed to find the highest container that holds the feed/player
        // WITHOUT containing the left sidebar or top header!
        const chain = [];
        let cur = activeFeed;
        let stage = null;
        while (cur && cur !== document.body && cur !== document.documentElement) {
          const containsChrome = (nav && cur.contains(nav)) || (header && cur.contains(header));
          if (containsChrome) break;
          chain.push(cur);
          stage = cur;
          cur = cur.parentElement;
        }
        if (stage && stage !== document.body) {
          const isNewStage = stage.getAttribute('data-dmod-role') !== 'splashStage';
          this._tagIfUnset(stage, 'splashStage');
          if (isNewStage && this.configStore.get().splashMode?.enabled) {
            setTimeout(() => {
              try { window.dispatchEvent(new Event('resize')); } catch (_) {}
            }, 80);
          }

          // Identify the sliding track (any element with transform != none or multiple video slides)
          // and ONLY tag containers strictly ABOVE the sliding track as splashInner!
          let trackIdx = 1; // at minimum, activeFeed.parentElement is inside the slide track
          for (let i = 1; i < chain.length - 1; i++) {
            const node = chain[i];
            const cs = window.getComputedStyle(node);
            const hasTransform = cs.transform && cs.transform !== 'none';
            const multiVideoChildren = node.querySelectorAll('video').length > 1 && node.children.length >= 2;
            if (hasTransform || multiVideoChildren) {
              trackIdx = Math.max(trackIdx, i);
            }
          }

          for (let i = trackIdx + 1; i < chain.length - 1; i++) {
            const node = chain[i];
            if (node.hasAttribute('data-dmod-role')) continue;
            const r = node.getBoundingClientRect();
            if (r.width > 240 && r.height > 200) {
              this._tagIfUnset(node, 'splashInner');
            }
          }

          // Unconstrain any ancestor above stage that has transform/contain/filter which could trap position:fixed
          let anc = stage.parentElement;
          while (anc && anc !== document.body && anc !== document.documentElement) {
            if (!anc.hasAttribute('data-dmod-role')) {
              const cs = window.getComputedStyle(anc);
              if (
                (cs.transform && cs.transform !== 'none') ||
                (cs.filter && cs.filter !== 'none') ||
                (cs.contain && cs.contain !== 'none')
              ) {
                this._tagIfUnset(anc, 'splashUnconstrain');
              }
            }
            anc = anc.parentElement;
          }
        }
      }

      // ===== 3. Right Action Bar & ALL 8 PC Buttons (AI, Avatar, Digg, Comment, Collect, Share, 听抖音, More) =====
      const diggBtns = document.querySelectorAll('[data-e2e="video-player-digg"]');
      for (const digg of diggBtns) {
        this._tagIfUnset(digg, 'rightDigg');

        // Walk up to find the vertical right-bar container (children >= 4, narrow column on the right)
        let bar = digg.parentElement;
        for (let d = 0; d < 4 && bar; d++) {
          const r = bar.getBoundingClientRect();
          if (bar.children.length >= 4 && r.width > 30 && r.width < 150 && r.height > 180) {
            break;
          }
          bar = bar.parentElement;
        }

        if (bar && bar.children.length >= 4 && !bar.querySelector('video')) {
          this._tagIfUnset(bar, 'rightBar');
          const children = Array.from(bar.children);
          const diggIdx = children.findIndex((c) => c === digg || c.contains(digg));

          children.forEach((child, idx) => {
            if (child.closest('#dmod-root') || child.classList.contains('dmod-rightbar-collects')) return;
            const txt = (child.textContent || '').trim();

            if (child === digg || child.contains(digg)) {
              this._tagIfUnset(child, 'rightDigg');
            } else if (child.matches('[data-e2e="feed-comment-icon"], [data-e2e="video-player-comment"]') || child.querySelector('[data-e2e="feed-comment-icon"], [data-e2e="video-player-comment"]')) {
              this._tagIfUnset(child, 'rightComment');
            } else if (child.matches('[data-e2e="video-player-collect"]') || child.querySelector('[data-e2e="video-player-collect"]')) {
              this._tagIfUnset(child, 'rightCollect');
            } else if (child.matches('[data-e2e="video-player-share"], [data-e2e="video-share-container"]') || child.querySelector('[data-e2e="video-player-share"], [data-e2e="video-share-container"]')) {
              this._tagIfUnset(child, 'rightShare');
            } else if (txt.includes('听抖音') || txt.includes('聽抖音') || child.querySelector('[data-e2e="video-player-music"], [data-e2e="music-disc"]')) {
              this._tagIfUnset(child, 'rightListen');
            } else if (/\bAI\b/i.test(txt) || child.querySelector('[data-e2e="ai-assistant"]')) {
              this._tagIfUnset(child, 'rightAI');
            } else if (diggIdx >= 1 && idx === diggIdx - 1) {
              // Directly above Digg is always the Author Avatar + Follow (+)
              this._tagIfUnset(child, 'rightAvatar');
            } else if (diggIdx >= 2 && idx < diggIdx - 1) {
              // Above Avatar (topmost icon on PC 8.8.1) is the AI button!
              this._tagIfUnset(child, 'rightAI');
            } else if (idx === children.length - 1 && !/\d/.test(txt)) {
              // Bottom-most button with no count is "..." More
              this._tagIfUnset(child, 'rightMore');
            }
          });
        }
      }

      // ===== 4. Bottom-Left Video Info (Overall, Author+Date, Desc+Hashtags, Anchors) =====
      const descs = document.querySelectorAll('[data-e2e="video-desc"]');
      for (const desc of descs) {
        this._tagIfUnset(desc, 'videoDesc');
        const wrap = desc.closest('.video-info-detail, [data-e2e="video-info-wrap"]') || desc.parentElement?.parentElement;
        if (wrap && !wrap.querySelector('video')) {
          this._tagIfUnset(wrap, 'videoInfo');
          // Tag Author + Date row (starts with @ or has nickname e2e)
          const authorEl =
            wrap.querySelector('[data-e2e="feed-video-nickname"], .account-name') ||
            Array.from(wrap.children).find((c) => (c.textContent || '').trim().startsWith('@') && !c.contains(desc));
          if (authorEl) {
            const authorRow = authorEl.parentElement && authorEl.parentElement !== wrap && !authorEl.parentElement.contains(desc)
              ? authorEl.parentElement
              : authorEl;
            this._tagIfUnset(authorRow, 'videoAuthor');
          }
          // Tag music/anchor rows inside videoInfo
          for (const child of Array.from(wrap.children)) {
            if (child.hasAttribute('data-dmod-role') || child.contains(desc)) continue;
            const t = (child.textContent || '').trim();
            if (t && !t.startsWith('@')) {
              this._tagIfUnset(child, 'anchors');
            }
          }
        }
      }

      // ===== 5. Bottom Player Control Bar (PC 8.8.1: Left Play/Time, Danmaku Input, Right Toggles) =====
      const controlsList = document.querySelectorAll('xg-controls, .xgplayer-controls');
      for (const ctrl of controlsList) {
        this._tagIfUnset(ctrl, 'playerControls');
        const leftGrid = ctrl.querySelector('xg-left-grid, .xg-left-grid');
        if (leftGrid) this._tagIfUnset(leftGrid, 'controlsLeft');
        const rightGrid = ctrl.querySelector('xg-right-grid, .xg-right-grid');
        if (rightGrid) this._tagIfUnset(rightGrid, 'controlsRight');

        // Detect Danmaku Input Bar ("发一条友好的弹幕吧" + 弹开关 + 发送)
        const danmuCandidates = ctrl.querySelectorAll('div, form, xg-icon');
        for (const el of danmuCandidates) {
          if (el.hasAttribute('data-dmod-role')) continue;
          const t = (el.textContent || '').trim();
          const hasInput = Boolean(el.querySelector('input[placeholder*="弹幕"], input[placeholder*="彈幕"]'));
          if ((hasInput || t.includes('发一条友好的弹幕吧') || t.includes('發一條友好的彈幕吧')) && !t.includes('连播') && !t.includes('倍速')) {
            const r = el.getBoundingClientRect();
            if (r.width > 120 && r.width < 850 && r.height >= 24 && r.height <= 64) {
              // Prefer the highest wrapper that stays inside xg-inner-controls and doesn't contain play/time or 连播
              if (!el.parentElement || (el.parentElement.textContent || '').includes('连播') || (el.parentElement.textContent || '').includes('/')) {
                this._tagIfUnset(el, 'danmakuInput');
              }
            }
          }
        }

        // Strip any dark/black horizontal strip inside xg-controls (below the progress bar)
        const ctrlChildren = ctrl.querySelectorAll('div, xg-inner-controls, xg-controls-bg');
        for (let i = 0; i < Math.min(ctrlChildren.length, 60); i++) {
          const el = ctrlChildren[i];
          if (el.hasAttribute('data-dmod-role') || el.closest('[data-dmod-role="danmakuInput"]')) continue;
          if (el.tagName === 'INPUT' || el.tagName === 'BUTTON' || el.querySelector('input[placeholder*="弹幕"], input[placeholder*="彈幕"]')) {
            // Only skip compact input pill, not the full-width bottom bar
            const rr = el.getBoundingClientRect();
            if (rr.width < vw * 0.6) continue;
          }
          const r = el.getBoundingClientRect();
          if (r.width >= vw * 0.4 && r.height >= 20 && r.height <= 96 && this._isOpaqueDarkBg(el, 0.18)) {
            this._tagIfUnset(el, 'splashBottomBg');
          }
        }
      }

      // ===== 6. Gradient Masks, Bottom Black Strip & Blurred Side Background =====
      const active = document.querySelector('[data-e2e="feed-active-video"]');
      if (active) {
        const divs = active.querySelectorAll('div, canvas, img');
        for (let i = 0; i < divs.length; i++) {
          const d = divs[i];
          if (d.hasAttribute('data-dmod-role') || d.closest('#dmod-root')) continue;
          const styleAttr = d.getAttribute('style') || '';
          const cls = typeof d.className === 'string' ? d.className : '';
          let computedFilter = '';
          let computedBgImg = '';
          try {
            const cs = window.getComputedStyle(d);
            computedFilter = cs.filter || '';
            computedBgImg = cs.backgroundImage || '';
          } catch (_) {}

          // Blurred side background behind vertical/contain videos (detects CSS-module blur() too!)
          if (
            (d.tagName === 'IMG' || d.tagName === 'CANVAS' || d.tagName === 'DIV') &&
            (/blur/i.test(styleAttr) || /blur-bg|video-blur|gauss/i.test(cls) || /blur\(/i.test(computedFilter))
          ) {
            const r = d.getBoundingClientRect();
            if (r.width > 160 && r.height > 160 && !d.querySelector('video')) {
              this._tagIfUnset(d, 'blurBg');
              // Also ensure blurBg's pure host wrapper extends all the way to bottom: 0 (no side-edge seam!)
              let bp = d.parentElement;
              while (bp && bp !== active && bp !== document.body) {
                if (!bp.hasAttribute('data-dmod-role') && !bp.querySelector('video') && !bp.querySelector('xg-controls')) {
                  this._tagIfUnset(bp, 'splashPlayerHost');
                } else {
                  break;
                }
                bp = bp.parentElement;
              }
              continue;
            }
          }

          if (d.tagName === 'DIV' && d.children.length === 0) {
            if (
              styleAttr.includes('linear-gradient') ||
              /gradient/i.test(computedBgImg) ||
              /shadow|mask|gradient/i.test(cls)
            ) {
              const rect = d.getBoundingClientRect();
              if (rect.width > 160 && rect.height > 28 && rect.height < 440) {
                this._tagIfUnset(d, 'gradientMask');
              }
            }
          }
        }
      }

      // Dynamically locate & strip ANY dark bottom bar underneath the progress bar (elementsFromPoint + uncapped scan)
      this._stripBottomBlackBar(active, vw, vh);
      this._syncOrientationState();
    } catch (_) {}
  }

  _startDomTagger() {
    this.tagDomElements();
    const scheduleTag = () => {
      // During the first 4 seconds after startup (or before splashStage is tagged), use rAF (~16ms)
      // so Full-Window Splash Mode applies IMMEDIATELY on launch with zero lag!
      const isFastBoot =
        Date.now() - this._bootTime < 4000 ||
        (this.configStore.get().splashMode?.enabled && !document.querySelector('[data-dmod-role="splashStage"]'));

      if (isFastBoot) {
        if (this._tagRaf) return;
        this._tagRaf = window.requestAnimationFrame(() => {
          this._tagRaf = null;
          this.tagDomElements();
        });
        return;
      }

      if (this._tagTimer) return;
      this._tagTimer = setTimeout(() => {
        this._tagTimer = null;
        this.tagDomElements();
      }, 240);
    };
    this.observer = new MutationObserver(scheduleTag);
    this.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  static buildSelectorForElement(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id && !/^\d/.test(el.id) && !el.id.startsWith('dmod-')) {
      return `#${CSS.escape(el.id)}`;
    }
    const e2e = el.getAttribute('data-e2e');
    if (e2e) return `[data-e2e="${e2e.replace(/"/g, '\\"')}"]`;

    const tag = el.tagName.toLowerCase();
    const stableClasses = Array.from(el.classList || []).filter(
      (c) => c && !c.startsWith('dmod-') && !/^[a-zA-Z0-9_-]{18,}$/.test(c)
    );
    if (stableClasses.length > 0) {
      return `${tag}.${stableClasses.slice(0, 2).map((c) => CSS.escape(c)).join('.')}`;
    }

    const parts = [];
    let cur = el;
    let depth = 0;
    while (cur && cur.nodeType === 1 && depth < 3) {
      const p = cur.parentElement;
      if (!p) break;
      const curE2e = cur.getAttribute('data-e2e');
      if (curE2e) {
        parts.unshift(`[data-e2e="${curE2e.replace(/"/g, '\\"')}"]`);
        break;
      }
      const siblings = Array.from(p.children).filter((c) => c.tagName === cur.tagName);
      const idx = siblings.indexOf(cur) + 1;
      parts.unshift(siblings.length > 1 ? `${cur.tagName.toLowerCase()}:nth-of-type(${idx})` : cur.tagName.toLowerCase());
      cur = p;
      depth++;
    }
    return parts.join(' > ');
  }

  startElementPicker(onPicked) {
    if (this._pickerActive || typeof document === 'undefined') return;
    this._pickerActive = true;

    const highlight = document.createElement('div');
    highlight.id = 'dmod-picker-highlight';
    Object.assign(highlight.style, {
      position: 'fixed',
      zIndex: '2147483645',
      pointerEvents: 'none',
      border: '2px solid #fe2c55',
      background: 'rgba(254, 44, 85, 0.16)',
      borderRadius: '6px',
      transition: 'all 0.06s ease',
      display: 'none',
    });

    const tip = document.createElement('div');
    tip.id = 'dmod-picker-tip';
    Object.assign(tip.style, {
      position: 'fixed',
      top: '14px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '2147483646',
      background: 'rgba(22, 23, 34, 0.95)',
      color: '#fff',
      padding: '8px 16px',
      borderRadius: '999px',
      border: '1px solid #fe2c55',
      fontSize: '13px',
      fontFamily: 'system-ui, "Microsoft JhengHei", sans-serif',
      boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
      pointerEvents: 'none',
    });
    tip.textContent = '🎯 移動滑鼠點選要控制的畫面元素（按 ESC 取消）';

    const host = document.fullscreenElement || document.webkitFullscreenElement || document.body;
    host.appendChild(highlight);
    host.appendChild(tip);

    let hovered = null;

    const cleanup = () => {
      this._pickerActive = false;
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
      highlight.remove();
      tip.remove();
      this._pickerCleanup = null;
    };

    const onMove = (e) => {
      const target = e.target;
      if (!target || target.closest('#dmod-root') || target === highlight || target === tip) {
        highlight.style.display = 'none';
        hovered = null;
        return;
      }
      hovered = target;
      const rect = target.getBoundingClientRect();
      highlight.style.display = 'block';
      highlight.style.left = `${rect.left}px`;
      highlight.style.top = `${rect.top}px`;
      highlight.style.width = `${rect.width}px`;
      highlight.style.height = `${rect.height}px`;
      const sel = UiElementsController.buildSelectorForElement(target);
      tip.textContent = `🎯 點擊新增控制規則：${sel.slice(0, 60)}（ESC 取消）`;
    };

    const onClick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      const el = hovered || e.target;
      cleanup();
      if (!el || el.closest('#dmod-root')) return;
      const selector = UiElementsController.buildSelectorForElement(el);
      if (!selector) return;

      const cfg = this.configStore.get();
      const rules = Array.isArray(cfg.uiElements?.customRules)
        ? cfg.uiElements.customRules.slice()
        : [];
      const textHint = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 14);
      const label = textHint ? `自訂：${textHint}` : `自訂元素 #${rules.length + 1}`;
      const newRule = {
        id: 'custom-' + Date.now(),
        label,
        selector,
        mode: 'hide',
        opacity: 0.25,
      };
      rules.push(newRule);
      this.configStore.setPath('uiElements.customRules', rules, true);
      this.onToast(`已新增自訂元素規則（預設隱藏）：${label}`, 'success');
      if (typeof onPicked === 'function') onPicked(newRule);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cleanup();
        this.onToast('已取消元素點選', 'info');
        if (typeof onPicked === 'function') onPicked(null);
      }
    };

    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    this._pickerCleanup = cleanup;
  }

  stopElementPicker() {
    if (this._pickerCleanup) this._pickerCleanup();
  }
}

module.exports = {
  UiElementsController,
  ELEMENT_SELECTORS,
  CLEAN_SCREEN_ELEMENT_IDS,
  buildUiControlCss,
};
