'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { execFile } = require('child_process');

let electronShell = null;
try {
  electronShell = require('electron').shell;
} catch (_) {}

const ILLEGAL_FILENAME_RE = /[<>:"/\\|?*\x00-\x1f]/g;

function sanitizeFilename(name, maxLen = 80) {
  let s = String(name || '')
    .replace(ILLEGAL_FILENAME_RE, '_')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim();
  if (!s) s = 'douyin_media';
  if (s.length > maxLen) s = s.slice(0, maxLen).trim();
  return s;
}

function formatFilename(template, meta, ext) {
  const author = sanitizeFilename(meta.authorName || '抖音作者', 24);
  const desc = sanitizeFilename(meta.desc || meta.musicTitle || '作品', 42);
  const id = sanitizeFilename(meta.awemeId || String(Date.now()), 24);
  const dateStr = new Date().toISOString().slice(0, 10);

  let base = String(template || '{author}_{desc}_{id}')
    .replace(/\{author\}/g, author)
    .replace(/\{desc\}/g, desc)
    .replace(/\{id\}/g, id)
    .replace(/\{date\}/g, dateStr);
  base = sanitizeFilename(base, 110);
  const cleanExt = ext.startsWith('.') ? ext : '.' + ext;
  return base + cleanExt;
}

function uniqueFilePath(dir, filename) {
  const parsed = path.parse(filename);
  let candidate = path.join(dir, filename);
  let n = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${parsed.name} (${n})${parsed.ext}`);
    n++;
  }
  return candidate;
}

/**
 * Node.js streaming HTTP/HTTPS downloader with redirect following,
 * multi-node fallback, proper Douyin headers, and progress reporting.
 */
function streamUrlToFile(url, destPath, onProgress, redirects = 5) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      return reject(new Error('Invalid URL: ' + url));
    }

    const client = parsed.protocol === 'http:' ? http : https;
    const req = client.get(
      parsed,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          Referer: 'https://www.douyin.com/',
          Accept: '*/*',
        },
        timeout: 20000,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          return streamUrlToFile(nextUrl, destPath, onProgress, redirects - 1).then(resolve, reject);
        }

        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }

        const totalBytes = Number(res.headers['content-length'] || 0);
        let receivedBytes = 0;
        const tmpPath = destPath + '.part';
        const out = fs.createWriteStream(tmpPath);

        res.on('data', (chunk) => {
          receivedBytes += chunk.length;
          if (onProgress) {
            onProgress({
              receivedBytes,
              totalBytes,
              percent: totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : -1,
            });
          }
        });

        res.pipe(out);

        out.on('finish', () => {
          out.close(() => {
            if (receivedBytes < 1024) {
              try { fs.unlinkSync(tmpPath); } catch (_) {}
              return reject(new Error('Empty or invalid media response'));
            }
            try {
              fs.renameSync(tmpPath, destPath);
              resolve({ filePath: destPath, size: receivedBytes });
            } catch (e) {
              reject(e);
            }
          });
        });

        out.on('error', (err) => {
          try { fs.unlinkSync(tmpPath); } catch (_) {}
          reject(err);
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Download timed out'));
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

class MediaDownloader {
  constructor({ configStore, mediaStore, optimizer, onToast, onTaskUpdate }) {
    this.configStore = configStore;
    this.mediaStore = mediaStore;
    this.optimizer = optimizer;
    this.onToast = onToast || (() => {});
    this.onTaskUpdate = onTaskUpdate || (() => {});
    this.tasks = []; // recent download tasks
  }

  getDownloadDir() {
    const dir = this.configStore.get().downloader?.downloadDir;
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  openDownloadDir(specificFile = '') {
    try {
      const target = specificFile && fs.existsSync(specificFile) ? specificFile : this.getDownloadDir();
      if (electronShell) {
        if (specificFile && fs.existsSync(specificFile)) {
          electronShell.showItemInFolder(specificFile);
        } else {
          electronShell.openPath(target);
        }
        return true;
      }
      if (specificFile && fs.existsSync(specificFile)) {
        execFile('explorer.exe', [`/select,${specificFile}`]);
      } else {
        execFile('explorer.exe', [target]);
      }
      return true;
    } catch (err) {
      this.onToast(`無法開啟資料夾：${err.message}`, 'error');
      return false;
    }
  }

  async _hydrateRecordIfNeeded(rec) {
    if (!rec) return null;
    if (!rec.synthetic && rec.music?.urls?.length > 0 && rec.streams?.length > 0) return rec;
    if (!rec.awemeId || !/^\d{10,25}$/.test(rec.awemeId)) return rec;
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') return rec;

    try {
      const res = await window.fetch(
        `/aweme/v1/web/aweme/detail/?aweme_id=${encodeURIComponent(rec.awemeId)}&device_platform=webapp&aid=6383&channel=channel_pc_web`,
        { method: 'GET', credentials: 'include' }
      );
      if (res.ok) {
        const json = await res.json();
        if (json && json.aweme_detail) {
          const fresh = this.mediaStore.ingestAweme(json.aweme_detail, false);
          if (fresh) return fresh;
        }
      }
    } catch (_) {}
    return rec;
  }

  _registerTask(task) {
    this.tasks.unshift(task);
    if (this.tasks.length > 30) this.tasks.length = 30;
    this.onTaskUpdate(task, this.tasks);
    return task;
  }

  async _downloadWithFallback(urls, destPath, task) {
    const ordered = this.optimizer ? this.optimizer.sortUrlsByScore(urls) : urls.slice();
    let lastErr = new Error('No downloadable URL found');
    for (const u of ordered) {
      if (!u || !/^https?:\/\//i.test(u) || u.includes('127.0.0.1')) continue;
      try {
        const result = await streamUrlToFile(u, destPath, (prog) => {
          task.receivedBytes = prog.receivedBytes;
          task.totalBytes = prog.totalBytes;
          task.percent = prog.percent;
          this.onTaskUpdate(task, this.tasks);
        });
        return result;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  async downloadCurrentVideo({ streamIndex = 0 } = {}) {
    let rec = this.mediaStore.resolveCurrentVideo();
    rec = await this._hydrateRecordIfNeeded(rec);
    if (!rec) {
      this.onToast('找不到目前播放的影片，請確認影片已開始載入', 'error');
      return null;
    }

    const streams = rec.streams || [];
    const chosen = streams[streamIndex] || streams[0];
    const urls = (chosen && chosen.urls?.length > 0 ? chosen.urls : rec.allVideoUrls) || [];
    const cleanUrls = urls.filter((u) => /^https?:\/\//i.test(u) && !u.includes('127.0.0.1'));

    if (cleanUrls.length === 0) {
      this.onToast('此影片尚未取得直接下載位址（可能為直播或加密串流）', 'warn');
      return null;
    }

    const dir = this.getDownloadDir();
    const tpl = this.configStore.get().downloader?.filenameTemplate || '{author}_{desc}_{id}';
    const filename = formatFilename(tpl, rec, 'mp4');
    const destPath = uniqueFilePath(dir, filename);

    const task = this._registerTask({
      id: 'dl-' + Date.now(),
      type: 'video',
      awemeId: rec.awemeId,
      title: rec.desc || rec.authorName,
      filename: path.basename(destPath),
      filePath: destPath,
      status: 'downloading',
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      createdAt: Date.now(),
    });

    this.onToast(`⬇ 開始下載影片：${task.filename}`, 'info');

    try {
      const res = await this._downloadWithFallback(cleanUrls, destPath, task);
      task.status = 'done';
      task.percent = 100;
      task.totalBytes = res.size;
      task.receivedBytes = res.size;
      this.onTaskUpdate(task, this.tasks);
      if (this.configStore.get().downloader?.notifyOnComplete !== false) {
        const mb = (res.size / (1024 * 1024)).toFixed(2);
        this.onToast(`✅ 影片下載完成（${mb} MB）：${task.filename}`, 'success');
      }
      return task;
    } catch (err) {
      task.status = 'error';
      task.error = err.message;
      this.onTaskUpdate(task, this.tasks);
      this.onToast(`❌ 影片下載失敗：${err.message}`, 'error');
      return task;
    }
  }

  async downloadCurrentMusic() {
    let rec = this.mediaStore.resolveCurrentVideo();
    rec = await this._hydrateRecordIfNeeded(rec);
    if (!rec) {
      this.onToast('找不到目前播放的影片資訊', 'error');
      return null;
    }

    const musicUrls = (rec.music && rec.music.urls) || [];
    if (musicUrls.length === 0) {
      this.onToast('此作品沒有獨立背景音樂串流（可改為下載影片 MP4）', 'warn');
      return null;
    }

    const firstUrl = musicUrls[0];
    let ext = this.configStore.get().downloader?.audioFormat || 'mp3';
    if (/\.m4a(\?|$)/i.test(firstUrl)) ext = 'm4a';
    else if (/\.aac(\?|$)/i.test(firstUrl)) ext = 'aac';

    const dir = this.getDownloadDir();
    const filename = formatFilename(
      '{author}_{desc}_{id}',
      {
        authorName: rec.music.author || rec.authorName,
        desc: rec.music.title || rec.desc || '背景音樂',
        awemeId: rec.music.id || rec.awemeId,
      },
      ext
    );
    const destPath = uniqueFilePath(dir, filename);

    const task = this._registerTask({
      id: 'dl-' + Date.now(),
      type: 'music',
      awemeId: rec.awemeId,
      title: rec.music.title || rec.desc,
      filename: path.basename(destPath),
      filePath: destPath,
      status: 'downloading',
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      createdAt: Date.now(),
    });

    this.onToast(`🎵 開始下載音樂：${task.filename}`, 'info');

    try {
      const res = await this._downloadWithFallback(musicUrls, destPath, task);
      task.status = 'done';
      task.percent = 100;
      task.totalBytes = res.size;
      task.receivedBytes = res.size;
      this.onTaskUpdate(task, this.tasks);
      if (this.configStore.get().downloader?.notifyOnComplete !== false) {
        const mb = (res.size / (1024 * 1024)).toFixed(2);
        this.onToast(`✅ 音樂下載完成（${mb} MB）：${task.filename}`, 'success');
      }
      return task;
    } catch (err) {
      task.status = 'error';
      task.error = err.message;
      this.onTaskUpdate(task, this.tasks);
      this.onToast(`❌ 音樂下載失敗：${err.message}`, 'error');
      return task;
    }
  }

  async downloadCurrentCover() {
    let rec = this.mediaStore.resolveCurrentVideo();
    rec = await this._hydrateRecordIfNeeded(rec);
    if (!rec || !rec.coverUrls || rec.coverUrls.length === 0) {
      this.onToast('找不到目前影片的封面圖', 'warn');
      return null;
    }

    const dir = this.getDownloadDir();
    const first = rec.coverUrls[0];
    const ext = /\.webp(\?|$)/i.test(first) ? 'webp' : /\.png(\?|$)/i.test(first) ? 'png' : 'jpg';
    const filename = formatFilename('{author}_{desc}_{id}_cover', rec, ext);
    const destPath = uniqueFilePath(dir, filename);

    const task = this._registerTask({
      id: 'dl-' + Date.now(),
      type: 'cover',
      awemeId: rec.awemeId,
      title: rec.desc || rec.authorName,
      filename: path.basename(destPath),
      filePath: destPath,
      status: 'downloading',
      percent: 0,
      receivedBytes: 0,
      totalBytes: 0,
      createdAt: Date.now(),
    });

    try {
      const res = await this._downloadWithFallback(rec.coverUrls, destPath, task);
      task.status = 'done';
      task.percent = 100;
      task.totalBytes = res.size;
      this.onTaskUpdate(task, this.tasks);
      this.onToast(`🖼️ 封面下載完成：${task.filename}`, 'success');
      return task;
    } catch (err) {
      task.status = 'error';
      task.error = err.message;
      this.onTaskUpdate(task, this.tasks);
      this.onToast(`❌ 封面下載失敗：${err.message}`, 'error');
      return task;
    }
  }
}

module.exports = {
  MediaDownloader,
  sanitizeFilename,
  formatFilename,
  streamUrlToFile,
};
