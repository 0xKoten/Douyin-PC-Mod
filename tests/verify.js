'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const projectRoot = path.resolve(__dirname, '..');
const { ConfigStore } = require('../plugin/core/config');
const { MediaStore } = require('../plugin/core/media-store');
const { buildUiControlCss } = require('../plugin/modules/ui-elements');
const { NodeTracker, MultiNodeProxyServer, DroBridge } = require('../plugin/modules/optimizer');
const { sanitizeFilename, formatFilename, streamUrlToFile } = require('../plugin/modules/downloader');

// Verify all other modules syntax-load cleanly
require('../plugin/core/net-hook');
require('../plugin/modules/clean-screen');
require('../plugin/modules/multi-collect');
require('../plugin/ui/styles');
require('../plugin/ui/panel');

function createMockCdnServer(payloadBuf, delayMs = 0, host = '127.0.0.1') {
  return new Promise((resolve) => {
    let requestCount = 0;
    const server = http.createServer((req, res) => {
      requestCount++;
      const send = () => {
        const range = req.headers.range;
        if (range) {
          const m = range.match(/bytes=(\d+)-(\d*)/);
          const start = Number(m[1]);
          const end = m[2] ? Math.min(payloadBuf.length - 1, Number(m[2])) : payloadBuf.length - 1;
          const slice = payloadBuf.subarray(start, end + 1);
          res.writeHead(206, {
            'Content-Type': 'video/mp4',
            'Content-Range': `bytes ${start}-${end}/${payloadBuf.length}`,
            'Content-Length': slice.length,
            'Accept-Ranges': 'bytes',
          });
          res.end(slice);
        } else {
          res.writeHead(200, {
            'Content-Type': 'video/mp4',
            'Content-Length': payloadBuf.length,
          });
          res.end(payloadBuf);
        }
      };
      if (delayMs > 0) setTimeout(send, delayMs);
      else send();
    });
    server.listen(0, host, () => {
      const { port } = server.address();
      resolve({
        server,
        port,
        host,
        url: `http://${host}:${port}/video.mp4`,
        getCount: () => requestCount,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

function httpGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get(url, { headers }, (res) => {
      const parts = [];
      res.on('data', (d) => parts.push(d));
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(parts),
        });
      });
    }).on('error', reject);
  });
}

async function runTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dmod-test-'));
  console.log('Running DouyinMod verification suite in:', tmpDir);

  // 1. ConfigStore persistence & reactivity
  const cfgPath = path.join(tmpDir, 'config.json');
  const store = new ConfigStore(cfgPath);
  let changeEvents = 0;
  store.subscribe(() => changeEvents++);
  store.setPath('cleanScreen.opacity', 0.35, true);
  assert.strictEqual(changeEvents, 1);
  const store2 = new ConfigStore(cfgPath);
  assert.strictEqual(store2.get().cleanScreen.opacity, 0.35);
  console.log('  [PASS] 1. ConfigStore persistence & reactivity');

  // 2. Clean Screen + Transparency + Independent UI CSS generation
  const cfg = store.get();
  cfg.cleanScreen.keepClean = true;
  cfg.cleanScreen.transparentMode = true;
  cfg.cleanScreen.opacity = 0.2;
  cfg.uiElements.items.sidebar = { mode: 'hide', opacity: 0.25 };
  cfg.uiElements.items.rightCollect = { mode: 'show', opacity: 1 };
  cfg.uiElements.customRules = [{ id: 'c1', label: 'Banner', selector: '.promo-banner', mode: 'hide', opacity: 0 }];
  const css = buildUiControlCss(cfg);
  assert(css.includes('opacity: 0.2 !important;'), 'Should include clean screen transparency opacity');
  assert(css.includes('#douyin-navigation'), 'Should include independent sidebar rule');
  assert(css.includes('[data-e2e="video-player-collect"]'), 'Should include independent rightCollect show override');
  assert(css.includes('.promo-banner'), 'Should include custom Element Picker rule');
  assert(!css.includes('.positionBox {\n  opacity: 0.2'), 'Should split rightBar when child override exists');

  // Verify Full-Window Splash Mode CSS (video fills entire window, bottom black bar removed, portrait/auto adapted)
  cfg.splashMode.enabled = true;
  cfg.splashMode.videoFit = 'cover';
  cfg.splashMode.posY = 30;
  const splashCss = buildUiControlCss(cfg);
  assert(splashCss.includes('object-fit: cover !important;'), 'Splash mode should force cover fit');
  assert(splashCss.includes('object-position: center 30% !important;'), 'Splash mode should apply vertical focus posY');
  assert(splashCss.includes('[data-dmod-role="splashBottomBg"]'), 'Splash mode should strip bottom black bar below progress bar');
  assert(splashCss.includes('html.dmod-splash-active.dmod-portrait-viewport'), 'Splash mode should adapt portrait viewports');

  cfg.splashMode.videoFit = 'auto';
  const autoSplashCss = buildUiControlCss(cfg);
  assert(autoSplashCss.includes('html.dmod-splash-active.dmod-smart-cover'), 'Auto splash fit should adapt same-orientation videos to cover');
  assert(autoSplashCss.includes('html.dmod-splash-active.dmod-smart-contain'), 'Auto splash fit should adapt opposite-orientation videos to contain');
  assert(splashCss.includes('width: 100vw !important;'), 'Splash mode should expand player to full viewport width');
  assert(splashCss.includes('position: fixed !important;'), 'Splash mode should float sidebar/header without deleting them');
  console.log('  [PASS] 2. Clean Screen transparency + Splash Mode + Independent UI CSS overrides');

  // 3. MediaStore ingestion & upcoming feed queue
  const mediaStore = new MediaStore();
  const sampleFeed = {
    aweme_list: [
      {
        aweme_id: '7410000000000000001',
        desc: '測試影片一 #特效',
        author: { nickname: '創作者A', uid: '101' },
        video: {
          play_addr: { uri: 'uri_1', url_list: ['https://v26-web.douyinvod.com/a1', 'https://v3-web.douyinvod.com/a1'] },
          bit_rate: [{ gear_name: 'normal_1080', bit_rate: 3000000, is_h265: 0, play_addr: { width: 1080, height: 1920, url_list: ['https://v26-web.douyinvod.com/a1_hd'] } }],
        },
        music: { id_str: 'm1', title: '熱血BGM', author: '樂團A', play_url: { url_list: ['https://sf3-cdn.douyin.com/m1.mp3'] } },
      },
      {
        aweme_id: '7410000000000000002',
        desc: '測試影片二',
        author: { nickname: '創作者B', uid: '102' },
        video: { play_addr: { uri: 'uri_2', url_list: ['https://v9-web.douyinvod.com/a2'] } },
        music: { id_str: 'm2', title: '原聲B', play_url: { url_list: ['https://sf3-cdn.douyin.com/m2.mp3'] } },
      },
      {
        aweme_id: '7410000000000000003',
        desc: '測試影片三',
        author: { nickname: '創作者C', uid: '103' },
        video: { play_addr: { uri: 'uri_3', url_list: ['https://v3-web.douyinvod.com/a3'] } },
      },
    ],
  };
  const ingested = mediaStore.ingestResponseJson(sampleFeed);
  assert.strictEqual(ingested.length, 3);
  const upcoming = mediaStore.getUpcomingVideos('7410000000000000001', 2);
  assert.strictEqual(upcoming.length, 2);
  assert.strictEqual(upcoming[0].awemeId, '7410000000000000002');
  assert.strictEqual(upcoming[1].awemeId, '7410000000000000003');
  console.log('  [PASS] 3. MediaStore feed ingestion & upcoming prefetch queue');

  // 4. End-to-End Multi-Node Hedged Racing Proxy & LRU RAM Cache
  const syntheticVideo = crypto.randomBytes(1600 * 1024); // 1.6 MB
  const slowCdn = await createMockCdnServer(syntheticVideo, 1100, '127.0.0.1');
  const fastCdn = await createMockCdnServer(syntheticVideo, 15, '127.0.0.2');

  const slowUrl = slowCdn.url;
  const fastUrl = fastCdn.url;

  store.setPath('optimizer.hedgeDelayMs', 120, true);
  store.setPath('optimizer.chunkSizeKB', 512, true);
  store.setPath('optimizer.multiNodeRace', true, true);

  const tracker = new NodeTracker(path.join(tmpDir, 'node-stats.json'));
  const proxy = new MultiNodeProxyServer({ configStore: store, nodeTracker: tracker });
  await proxy.start();

  try {
    const key = proxy.registerVideo('7410000000000000001', [slowUrl, fastUrl]);
    const proxyUrl = proxy.buildProxyUrl(key, '7410000000000000001');

    // First Range request: Slow node starts first, hedged race triggers Fast node at 120ms and Fast wins!
    const t0 = Date.now();
    const res1 = await httpGet(proxyUrl, { Range: 'bytes=0-524287' });
    const elapsed1 = Date.now() - t0;
    assert.strictEqual(res1.statusCode, 206);
    assert.strictEqual(res1.body.length, 524288);
    assert(res1.body.equals(syntheticVideo.subarray(0, 524288)), 'Chunk 0 bytes must match bit-for-bit');
    assert(elapsed1 < 800, `Hedged race should beat 1100ms slow CDN (took ${elapsed1}ms)`);
    assert(proxy.metrics.racedWins >= 1, 'Expected racedWins >= 1 when fast node beat slow node');

    // Second request for same range: MUST hit RAM cache instantaneously
    const t1 = Date.now();
    const res2 = await httpGet(proxyUrl, { Range: 'bytes=0-524287' });
    const elapsed2 = Date.now() - t1;
    assert.strictEqual(res2.statusCode, 206);
    assert(res2.body.equals(syntheticVideo.subarray(0, 524288)));
    assert(proxy.metrics.cacheHits >= 1, 'Expected RAM cache hit');
    assert(elapsed2 < 100, `RAM cache hit should be instant (took ${elapsed2}ms)`);

    // Verify NodeTracker ranks fast node above slow node (after giving slow node a failure penalty)
    tracker.recordFailure('127.0.0.1', 30, true);
    const reordered = tracker.sortUrls([slowUrl, fastUrl]);
    assert.strictEqual(reordered[0], fastUrl, 'Fast node should be ranked first');

    console.log(`  [PASS] 4. Multi-Node Hedged Race Proxy (${elapsed1}ms vs 1100ms slow node, RAM hit ${elapsed2}ms)`);
  } finally {
    proxy.stop();
    await slowCdn.close();
    await fastCdn.close();
  }

  // 5. Downloader filename sanitization & streaming download
  assert.strictEqual(sanitizeFilename('作者<>:"/\\|?*名稱'), '作者_________名稱');
  const fname = formatFilename('{author}_{desc}_{id}', { authorName: '測試:作者', desc: '超順暢影片', awemeId: '12345' }, 'mp4');
  assert.strictEqual(fname, '測試_作者_超順暢影片_12345.mp4');

  const dlSample = crypto.randomBytes(64 * 1024);
  const dlServer = await createMockCdnServer(dlSample, 5, '127.0.0.1');
  try {
    const outPath = path.join(tmpDir, 'test_dl.mp4');
    const dlRes = await streamUrlToFile(dlServer.url, outPath);
    assert.strictEqual(dlRes.size, dlSample.length);
    assert(fs.readFileSync(outPath).equals(dlSample), 'Downloaded file bytes must match');
    console.log('  [PASS] 5. MediaDownloader sanitization & Node streaming download');
  } finally {
    await dlServer.close();
  }

  // 6. Integrated DouyinRouteOptimizer presence check
  const dro = new DroBridge(projectRoot);
  assert.strictEqual(dro.isInstalled(), true, 'DouyinRouteOptimizer must be present in tools/');
  console.log('  [PASS] 6. Integrated DouyinRouteOptimizer (WFP) verified');

  // Cleanup temp dir
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('\nALL VERIFICATION TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
