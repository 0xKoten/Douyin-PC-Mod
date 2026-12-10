'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

const DATA_DIR = path.join(
  process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
  'douyin-pc-mod'
);
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const NODE_STATS_PATH = path.join(DATA_DIR, 'node-stats.json');

const UI_ELEMENT_META = [
  // PC 框架導覽
  { id: 'sidebar', label: '左側導航欄（整體）', group: 'PC 框架導覽', desc: '精選、推薦、AI抖音、關注、朋友、我的、直播、短劇等側邊欄' },
  { id: 'sidebarPromo', label: '左下角「下載抖音精選」廣告', group: 'PC 框架導覽', desc: '左側欄底部的青色下載抖音精選推廣按鈕' },
  { id: 'sidebarFooter', label: '左下角・設定／問號／回饋圖示', group: 'PC 框架導覽', desc: '側邊欄最底部的齒輪、常見問題與意見回饋三個圖示' },
  { id: 'header', label: '頂部搜尋與導覽列（整體）', group: 'PC 框架導覽', desc: '左上抖音 Logo、中間搜尋框與右上角功能列' },
  { id: 'headerTools', label: '頂部・右上功能圖示列', group: 'PC 框架導覽', desc: '充鑽石、壁紙、通知、消息、投稿等頂部按鈕' },

  // 右側互動欄（依電腦版由上至下排列）
  { id: 'rightBar', label: '右側互動欄（整體）', group: '右側互動欄', desc: '一次控制右側整排所有按鈕' },
  { id: 'rightAI', label: '右側・AI 助手按鈕', group: '右側互動欄', desc: '右側最上方雲朵形 AI 按鈕' },
  { id: 'rightAvatar', label: '右側・作者頭像與關注', group: '右側互動欄', desc: '作者圓形頭像與紅色「+」關注鈕' },
  { id: 'rightDigg', label: '右側・點讚愛心', group: '右側互動欄', desc: '點讚愛心圖示與讚數' },
  { id: 'rightComment', label: '右側・評論按鈕', group: '右側互動欄', desc: '評論氣泡與留言數' },
  { id: 'rightCollect', label: '右側・收藏星星', group: '右側互動欄', desc: '星星收藏按鈕與收藏數' },
  { id: 'rightShare', label: '右側・分享轉發', group: '右側互動欄', desc: '分享箭頭與轉發數' },
  { id: 'rightListen', label: '右側・聽抖音（耳機）', group: '右側互動欄', desc: '電腦版右下角耳機圖示「聽抖音」入口' },
  { id: 'rightMore', label: '右側・更多選單（…）', group: '右側互動欄', desc: '最下方三個點「…」更多按鈕' },

  // 左下角影片資訊
  { id: 'videoInfo', label: '左下角資訊區（整體）', group: '左下角影片資訊', desc: '一次控制左下角作者、時間、文案與標籤' },
  { id: 'videoAuthor', label: '左下角・作者名稱與日期', group: '左下角影片資訊', desc: '@作者名 · 發布日期列' },
  { id: 'videoDesc', label: '左下角・文案與 #話題標籤', group: '左下角影片資訊', desc: '影片文字描述與 #話題標籤' },
  { id: 'anchors', label: '左下角・原聲／地點／商品掛件', group: '左下角影片資訊', desc: '音樂原聲列、地點 POI、購物車、合集與活動錨點' },

  // 底部播放器控制列（電腦版）
  { id: 'playerControls', label: '底部播放器控制列（整體）', group: '底部控制列', desc: '整條底部控制列（含進度條、彈幕框與右側功能鈕）' },
  { id: 'progressBar', label: '底部・播放進度條', group: '底部控制列', desc: '控制列上緣的播放進度條' },
  { id: 'controlsLeft', label: '底部・播放鈕與時間顯示', group: '底部控制列', desc: '左下角暫停/播放圖示與 00:01 / 00:07 時間' },
  { id: 'danmakuInput', label: '底部・彈幕開關與輸入框', group: '底部控制列', desc: '「發一條友好的彈幕吧」輸入欄與發送鈕' },
  { id: 'controlsRight', label: '底部・右側功能開關群', group: '底部控制列', desc: '連播、清屏、智能清晰度、倍速、小窗、音量、全屏' },

  // 畫面干擾與背景
  { id: 'danmaku', label: '彈幕飄字層', group: '畫面干擾與背景', desc: '畫面上飄過的彈幕文字' },
  { id: 'switchArrows', label: '上下切換影片箭頭', group: '畫面干擾與背景', desc: '右側懸浮的上一支/下一支切換按鈕' },
  { id: 'gradientMask', label: '上下黑色漸層遮罩', group: '畫面干擾與背景', desc: '影片底部與頂部的暗色陰影漸層' },
  { id: 'blurBg', label: '兩側毛玻璃模糊背景', group: '畫面干擾與背景', desc: '豎屏影片左右兩側的模糊色塊（隱藏後變純黑邊）' },
];

function createDefaultUiElements() {
  const out = {};
  for (const item of UI_ELEMENT_META) {
    out[item.id] = { mode: item.id === 'sidebarPromo' ? 'hide' : 'follow', opacity: 0.25 };
  }
  return out;
}

const DEFAULT_CONFIG = {
  version: 1,
  cleanScreen: {
    keepClean: true,
    transparentMode: true,
    opacity: 0.22,
    hoverRestore: true,
    hoverOpacity: 0.96,
    smoothTransition: true,
    syncNativeButton: true,
  },
  splashMode: {
    enabled: false,
    videoFit: 'auto',  // 'auto' (智慧適配橫豎屏) | 'cover' (強制全屏鋪滿) | 'contain' (全視窗完整不裁切)
    posY: 35,          // 垂直構圖焦點 0~100%，預設 35% 避免豎屏裁切人臉
    chromeOpacity: 0.28,
    chromeHoverRestore: true,
    videoInfoAlignLeft: true, // 左下角作者與文案直接貼齊視窗最左邊
    autoMaximize: false,      // 啟動抖音時自動最大化視窗
  },
  uiElements: {
    items: createDefaultUiElements(),
    customRules: [],
  },
  multiCollect: {
    enabled: true,
    showQuickBar: true,
    showInRightBar: true,
    autoFavoriteFirst: true,
    activeAccountId: 'default',
    profiles: {},
    folders: [],
    templates: [
      {
        id: 'tpl-default-1',
        name: '常用精選',
        folderIds: [],
        folderNames: [],
        hotkey: 'Alt+1',
        color: '#fe2c55',
      },
    ],
    learnedApi: null,
  },
  optimizer: {
    enabled: true,
    mode: 'proxy', // 'proxy' | 'reorder'
    reorderUrlList: true,
    multiNodeRace: true,
    hedgeDelayMs: 320,
    parallelChunks: 3,
    chunkSizeKB: 1024,
    prefetchNextCount: 2,
    prefetchBytesMB: 3,
    ramCacheMB: 192,
    stallRecoverySec: 1.8,
    nodeCooldownMin: 30,
    codecPreference: 'auto', // 'auto' | 'h264' | 'h265'
    forceHardwareDecode: true,
    cleanupOffscreenVideos: true,
    reduceTelemetry: true,
    showSpeedHud: true,
    droAutoStart: false,
  },
  downloader: {
    downloadDir: path.join(os.homedir(), 'Downloads', 'DouyinMod'),
    filenameTemplate: '{author}_{desc}_{id}',
    preferHighestQuality: true,
    audioFormat: 'mp3',
    showQuickButtons: true,
    notifyOnComplete: true,
  },
  ui: {
    panelHotkey: 'Alt+M',
    cleanHotkey: 'Alt+C',
    splashHotkey: 'Alt+F',
    rightClickOpenPanel: true,
    badgeCorner: 'top-right',
    badgeAutoFade: true,
    quickDockVisible: true,
    quickDockPosition: 'top-right', // 'top-right' | 'top-center' | 'top-left' | 'bottom-left' | 'custom'
    quickDockPos: null, // { x, y } when dragged manually
    panelRect: null, // { x, y, width, height }
  },
};

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function deepMerge(target, source) {
  const out = Array.isArray(target) ? target.slice() : { ...target };
  if (!isPlainObject(source)) return out;
  for (const key of Object.keys(source)) {
    const srcVal = source[key];
    const tgtVal = out[key];
    if (isPlainObject(srcVal) && isPlainObject(tgtVal)) {
      out[key] = deepMerge(tgtVal, srcVal);
    } else if (srcVal !== undefined) {
      out[key] = Array.isArray(srcVal) ? srcVal.slice() : srcVal;
    }
  }
  return out;
}

class ConfigStore {
  constructor(filePath = CONFIG_PATH) {
    this.filePath = filePath;
    this.dataDir = path.dirname(filePath);
    this.listeners = new Set();
    this._saveTimer = null;
    this.data = this._load();
  }

  _ensureDir() {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
    } catch (_) {}
  }

  _load() {
    this._ensureDir();
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw);
        return deepMerge(DEFAULT_CONFIG, parsed);
      }
    } catch (err) {
      console.warn('[DouyinMod][Config] Failed to load config, using defaults:', err.message);
    }
    const fresh = deepMerge(DEFAULT_CONFIG, {});
    this._writeImmediate(fresh);
    return fresh;
  }

  _writeImmediate(data) {
    this._ensureDir();
    try {
      const tmp = this.filePath + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      try {
        fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
      } catch (e2) {
        console.warn('[DouyinMod][Config] Save error:', e2.message);
      }
    }
  }

  save(immediate = false) {
    if (immediate) {
      if (this._saveTimer) {
        clearTimeout(this._saveTimer);
        this._saveTimer = null;
      }
      this._writeImmediate(this.data);
      return;
    }
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._writeImmediate(this.data);
    }, 150);
  }

  get() {
    return this.data;
  }

  set(partial, immediate = false) {
    this.data = deepMerge(this.data, partial);
    this.save(immediate);
    this._emit();
    return this.data;
  }

  setPath(dotPath, value, immediate = false) {
    const parts = dotPath.split('.');
    let cur = this.data;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts[i];
      if (!isPlainObject(cur[p])) cur[p] = {};
      cur = cur[p];
    }
    cur[parts[parts.length - 1]] = value;
    this.save(immediate);
    this._emit(dotPath);
    return this.data;
  }

  reset() {
    this.data = deepMerge(DEFAULT_CONFIG, {});
    this.save(true);
    this._emit('*');
    return this.data;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(changedPath = '*') {
    for (const fn of this.listeners) {
      try {
        fn(this.data, changedPath);
      } catch (err) {
        console.warn('[DouyinMod][Config] Listener error:', err);
      }
    }
  }
}

module.exports = {
  ConfigStore,
  DEFAULT_CONFIG,
  UI_ELEMENT_META,
  DATA_DIR,
  CONFIG_PATH,
  NODE_STATS_PATH,
  deepMerge,
};
