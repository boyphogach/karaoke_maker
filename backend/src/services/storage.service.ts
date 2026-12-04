import fs from 'node:fs';
import path from 'node:path';
import { SongHistoryItem, VocalProfile } from '../types/index.js';

function resolveEnvDir(envValue: string | undefined, fallback: string): string {
  const trimmed = envValue?.trim();
  return trimmed ? path.resolve(trimmed) : fallback;
}

const CWD = path.resolve(process.cwd());

/** Read-only bundled resources directory (assets, scripts, bundled bin). */
export const APP_RESOURCES_DIR = resolveEnvDir(process.env.KARAOKE_RESOURCES_DIR, CWD);
/** Writable user data directory (downloads, exports, stems, user data, downloaded bins, AI venv). */
export const USER_DATA_DIR = resolveEnvDir(process.env.KARAOKE_DATA_DIR, CWD);

export const STORAGE_DIR = path.join(USER_DATA_DIR, 'storage');
export const DOWNLOADS_DIR = path.join(STORAGE_DIR, 'downloads');
export const EXPORTS_DIR = path.join(STORAGE_DIR, 'exports');
export const STEMS_DIR = path.join(STORAGE_DIR, 'stems');
export const COVERS_DIR = path.join(STORAGE_DIR, 'covers');
export const LOGOS_DIR = path.join(STORAGE_DIR, 'logos'); // kept permanently, unlike covers/exports
export const BACKGROUNDS_DIR = path.join(STORAGE_DIR, 'backgrounds'); // still images for image-mode export
export const DATA_DIR = path.join(STORAGE_DIR, 'data');
export const BIN_DIR = path.join(USER_DATA_DIR, 'bin');
export const AI_VENV_DIR = path.join(USER_DATA_DIR, 'ai-venv');

export const ASSETS_DIR = path.join(APP_RESOURCES_DIR, 'assets'); // bundled files such as the default logo
export const SCRIPTS_DIR = path.join(APP_RESOURCES_DIR, 'scripts'); // bundled Python AI scripts
export const BUNDLED_BIN_DIR = path.join(APP_RESOURCES_DIR, 'bin'); // optional bundled binaries

/** Resolve an external CLI binary from env override, user bin, bundled bin, or system PATH. */
export function resolveBinary(name: string, envVar?: string): string {
  const fromEnv = envVar ? process.env[envVar]?.trim() : undefined;
  if (fromEnv) return fromEnv;

  const exeName = process.platform === 'win32' && !name.endsWith('.exe') ? `${name}.exe` : name;
  for (const dir of [BIN_DIR, BUNDLED_BIN_DIR]) {
    const candidate = path.join(dir, exeName);
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

export function getFfmpegPath(): string {
  return resolveBinary('ffmpeg', 'FFMPEG_BIN');
}

export function getFfprobePath(): string {
  return resolveBinary('ffprobe', 'FFPROBE_BIN');
}

const HISTORY_FILE = path.join(DATA_DIR, 'history.json');
const PROFILE_FILE = path.join(DATA_DIR, 'profile.json');
const YOUTUBE_AUTH_FILE = path.join(DATA_DIR, 'youtube-auth.json');
export const YOUTUBE_COOKIES_FILE = path.join(DATA_DIR, 'youtube-cookies.txt');

export interface YoutubeAuthSettings {
  mode: 'none' | 'browser' | 'cookies_file';
  browser?: string;
  hasCookiesFile?: boolean;
}

export function ensureStorageDirs(): void {
  for (const dir of [
    STORAGE_DIR,
    DOWNLOADS_DIR,
    EXPORTS_DIR,
    STEMS_DIR,
    COVERS_DIR,
    LOGOS_DIR,
    BACKGROUNDS_DIR,
    DATA_DIR,
    BIN_DIR,
  ]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export function getHistory(): SongHistoryItem[] {
  ensureStorageDirs();
  if (!fs.existsSync(HISTORY_FILE)) return [];
  try {
    const raw = fs.readFileSync(HISTORY_FILE, 'utf-8');
    const items = JSON.parse(raw) as SongHistoryItem[];
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function upsertHistoryItem(item: SongHistoryItem): SongHistoryItem[] {
  ensureStorageDirs();
  const list = getHistory().filter((x) => x.videoId !== item.videoId);
  list.unshift(item);
  const trimmed = list.slice(0, 30);
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(trimmed, null, 2), 'utf-8');
  return trimmed;
}

export function updateHistoryTone(
  videoId: string,
  lastSemitones: number,
  lastTempo: number
): void {
  const list = getHistory();
  const idx = list.findIndex((x) => x.videoId === videoId);
  if (idx >= 0) {
    list[idx].lastSemitones = lastSemitones;
    list[idx].lastTempo = lastTempo;
    list[idx].updatedAt = Date.now();
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(list, null, 2), 'utf-8');
  }
}

export function getVocalProfile(): VocalProfile | null {
  ensureStorageDirs();
  if (!fs.existsSync(PROFILE_FILE)) return null;
  try {
    return JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf-8')) as VocalProfile;
  } catch {
    return null;
  }
}

export function saveVocalProfile(profile: VocalProfile): VocalProfile {
  ensureStorageDirs();
  fs.writeFileSync(PROFILE_FILE, JSON.stringify(profile, null, 2), 'utf-8');
  return profile;
}

export function getYoutubeAuthSettings(): YoutubeAuthSettings {
  ensureStorageDirs();
  let parsed: YoutubeAuthSettings = { mode: 'none', browser: 'chrome' };
  if (fs.existsSync(YOUTUBE_AUTH_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(YOUTUBE_AUTH_FILE, 'utf-8')) as YoutubeAuthSettings;
      parsed = {
        mode: raw.mode === 'browser' || raw.mode === 'cookies_file' ? raw.mode : 'none',
        browser: raw.browser || 'chrome',
      };
    } catch {
      // keep default
    }
  }
  return {
    ...parsed,
    hasCookiesFile: fs.existsSync(YOUTUBE_COOKIES_FILE),
  };
}

export function saveYoutubeAuthSettings(input: {
  mode: 'none' | 'browser' | 'cookies_file';
  browser?: string;
  cookiesText?: string;
}): YoutubeAuthSettings {
  ensureStorageDirs();
  if (input.cookiesText !== undefined) {
    const trimmed = input.cookiesText.trim();
    if (trimmed) {
      fs.writeFileSync(YOUTUBE_COOKIES_FILE, trimmed + '\n', 'utf-8');
    } else if (fs.existsSync(YOUTUBE_COOKIES_FILE)) {
      fs.unlinkSync(YOUTUBE_COOKIES_FILE);
    }
  }
  const toSave: YoutubeAuthSettings = {
    mode: input.mode,
    browser: input.browser?.trim() || 'chrome',
  };
  fs.writeFileSync(YOUTUBE_AUTH_FILE, JSON.stringify(toSave, null, 2), 'utf-8');
  return getYoutubeAuthSettings();
}

export function cleanupOldFiles(maxAgeMs = 12 * 60 * 60 * 1000): void {
  const now = Date.now();
  for (const dir of [EXPORTS_DIR, COVERS_DIR]) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, file);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && now - stat.mtimeMs > maxAgeMs) {
          fs.unlinkSync(fullPath);
        }
      } catch {
        // ignore cleanup errors
      }
    }
  }
}
