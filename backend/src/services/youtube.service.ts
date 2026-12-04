import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type YTDlpWrapClass from 'yt-dlp-wrap';
import { VideoInfo } from '../types/index.js';
import {
  BIN_DIR,
  BUNDLED_BIN_DIR,
  DOWNLOADS_DIR,
  STEMS_DIR,
  YOUTUBE_COOKIES_FILE,
  ensureStorageDirs,
  getFfmpegPath,
  getYoutubeAuthSettings,
  upsertHistoryItem,
} from './storage.service.js';

const require = createRequire(import.meta.url);
const YTDlpWrapModule = require('yt-dlp-wrap');
const YTDlpWrap: typeof YTDlpWrapClass.default =
  YTDlpWrapModule.default || YTDlpWrapModule;

const YTDLP_EXE_NAME = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const YTDLP_BIN_PATH = path.join(BIN_DIR, YTDLP_EXE_NAME);
const BUNDLED_YTDLP_BIN_PATH = path.join(BUNDLED_BIN_DIR, YTDLP_EXE_NAME);

let ytDlpInstance: InstanceType<typeof YTDlpWrap> | null = null;
const videoCache = new Map<string, VideoInfo>();

export function extractYoutubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.replace('/', '').trim();
      return id.length >= 11 ? id.slice(0, 11) : id || null;
    }
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return v.slice(0, 11);
      const shortsMatch = parsed.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
      if (shortsMatch) return shortsMatch[1];
      const liveMatch = parsed.pathname.match(/\/live\/([a-zA-Z0-9_-]{11})/);
      if (liveMatch) return liveMatch[1];
    }
  } catch {
    return null;
  }
  return null;
}

async function getYtDlp(): Promise<InstanceType<typeof YTDlpWrap>> {
  ensureStorageDirs();
  if (ytDlpInstance) return ytDlpInstance;

  if (!fs.existsSync(YTDLP_BIN_PATH)) {
    if (fs.existsSync(BUNDLED_YTDLP_BIN_PATH)) {
      fs.copyFileSync(BUNDLED_YTDLP_BIN_PATH, YTDLP_BIN_PATH);
    } else {
      console.log('[yt-dlp] Binary not found, downloading latest release...');
      await YTDlpWrap.downloadFromGithub(YTDLP_BIN_PATH);
      console.log('[yt-dlp] Downloaded to', YTDLP_BIN_PATH);
    }
  }

  if (process.platform !== 'win32' && fs.existsSync(YTDLP_BIN_PATH)) {
    fs.chmodSync(YTDLP_BIN_PATH, 0o755);
  }

  ytDlpInstance = new YTDlpWrap(YTDLP_BIN_PATH);
  return ytDlpInstance;
}

function getStemPaths(videoId: string): {
  hasVocalRemoved: boolean;
  beatAudioPath?: string;
  vocalsAudioPath?: string;
} {
  const beatPath = path.join(STEMS_DIR, videoId, 'no_vocals.wav');
  const vocalsPath = path.join(STEMS_DIR, videoId, 'vocals.wav');
  if (fs.existsSync(beatPath)) {
    return {
      hasVocalRemoved: true,
      beatAudioPath: beatPath,
      vocalsAudioPath: fs.existsSync(vocalsPath) ? vocalsPath : undefined,
    };
  }
  return { hasVocalRemoved: false };
}

export function getCachedVideo(videoId: string): VideoInfo | null {
  const cached = videoCache.get(videoId);
  if (cached && fs.existsSync(cached.filePath)) {
    const stems = getStemPaths(videoId);
    return { ...cached, ...stems };
  }
  const filePath = path.join(DOWNLOADS_DIR, `${videoId}.mp4`);
  const metaPath = path.join(DOWNLOADS_DIR, `${videoId}.meta.json`);
  if (fs.existsSync(filePath) && fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as VideoInfo;
      const stems = getStemPaths(videoId);
      const info: VideoInfo = { ...meta, filePath, ...stems };
      videoCache.set(videoId, info);
      return info;
    } catch {
      return null;
    }
  }
  return null;
}

function buildYtDlpCommonArgs(): string[] {
  const args: string[] = [];

  const ffmpegPath = getFfmpegPath();
  if (path.isAbsolute(ffmpegPath) && fs.existsSync(ffmpegPath)) {
    args.push('--ffmpeg-location', path.dirname(ffmpegPath));
  }

  const denoExe = path.join(BIN_DIR, process.platform === 'win32' ? 'deno.exe' : 'deno');
  if (fs.existsSync(denoExe)) {
    args.push('--js-runtimes', `deno:${denoExe}`, '--remote-components', 'ejs:github');
  } else if (!process.versions.electron) {
    args.push('--js-runtimes', `node:${process.execPath}`, '--remote-components', 'ejs:github');
  } else {
    args.push('--js-runtimes', 'node', '--remote-components', 'ejs:github');
  }

  const auth = getYoutubeAuthSettings();
  if (auth.mode === 'browser' && auth.browser) {
    args.push('--cookies-from-browser', auth.browser);
  } else if (auth.mode === 'cookies_file' && fs.existsSync(YOUTUBE_COOKIES_FILE)) {
    args.push('--cookies', YOUTUBE_COOKIES_FILE);
  }

  return args;
}

function formatYtDlpError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (/could not copy .* cookie database|dpapi|app-bound/i.test(raw)) {
    return new Error(
      'Không thể đọc trực tiếp cookie từ Chrome/Edge vì trình duyệt đang chạy nền hoặc mã hoá cookie trên Windows. Hãy mở mục "Môi trường" và dùng nút "Đăng nhập YouTube trong App" hoặc dán file cookies.txt.'
    );
  }
  if (/sign in to confirm|not a bot|cookies-from-browser/i.test(raw)) {
    return new Error(
      'YouTube yêu cầu xác thực tài khoản (Sign in to confirm you’re not a bot). Hãy mở mục "Môi trường" ở góc trên để đăng nhập YouTube hoặc nạp file cookies.txt.'
    );
  }
  return err instanceof Error ? err : new Error(raw);
}

export async function loadYoutubeVideo(url: string): Promise<VideoInfo> {
  const videoId = extractYoutubeId(url);
  if (!videoId) {
    throw new Error('URL YouTube không hợp lệ. Vui lòng kiểm tra lại.');
  }

  const existing = getCachedVideo(videoId);
  if (existing) {
    upsertHistoryItem({
      videoId: existing.id,
      youtubeUrl: existing.youtubeUrl,
      title: existing.title,
      author: existing.author,
      thumbnail: existing.thumbnail,
      duration: existing.duration,
      lastSemitones: 0,
      lastTempo: 1,
      updatedAt: Date.now(),
    });
    return existing;
  }

  const ytDlp = await getYtDlp();
  const commonArgs = buildYtDlpCommonArgs();

  let rawJson = '';
  try {
    rawJson = await ytDlp.execPromise([
      url,
      '--dump-json',
      '--no-playlist',
      '--no-warnings',
      ...commonArgs,
    ]);
  } catch (err) {
    throw formatYtDlpError(err);
  }
  const meta = JSON.parse(rawJson) as {
    id: string;
    title?: string;
    uploader?: string;
    channel?: string;
    duration?: number;
    thumbnail?: string;
  };

  const outputPath = path.join(DOWNLOADS_DIR, `${videoId}.mp4`);
  if (!fs.existsSync(outputPath)) {
    try {
      await ytDlp.execPromise([
        url,
        '--no-playlist',
        '--no-warnings',
        ...commonArgs,
        '-f',
        'bestvideo[ext=mp4][vcodec^=avc1]+bestaudio[ext=m4a]/best[ext=mp4]/best',
        '--merge-output-format',
        'mp4',
        '-o',
        outputPath,
      ]);
    } catch (err) {
      throw formatYtDlpError(err);
    }
  }

  if (!fs.existsSync(outputPath)) {
    throw new Error('Không thể tải video từ YouTube. Vui lòng thử video khác.');
  }

  const stems = getStemPaths(videoId);
  const info: VideoInfo = {
    id: videoId,
    youtubeUrl: url,
    title: meta.title || `YouTube Video (${videoId})`,
    author: meta.channel || meta.uploader || 'YouTube',
    duration: Number(meta.duration || 0),
    thumbnail: meta.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    filePath: outputPath,
    ...stems,
    createdAt: Date.now(),
  };

  fs.writeFileSync(
    path.join(DOWNLOADS_DIR, `${videoId}.meta.json`),
    JSON.stringify(info, null, 2),
    'utf-8'
  );
  videoCache.set(videoId, info);

  upsertHistoryItem({
    videoId: info.id,
    youtubeUrl: info.youtubeUrl,
    title: info.title,
    author: info.author,
    thumbnail: info.thumbnail,
    duration: info.duration,
    lastSemitones: 0,
    lastTempo: 1,
    updatedAt: Date.now(),
  });

  return info;
}
