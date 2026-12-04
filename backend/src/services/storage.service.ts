import fs from 'node:fs';
import path from 'node:path';
import { SongHistoryItem, VocalProfile } from '../types/index.js';

const ROOT_DIR = path.resolve(process.cwd());
export const STORAGE_DIR = path.join(ROOT_DIR, 'storage');
export const DOWNLOADS_DIR = path.join(STORAGE_DIR, 'downloads');
export const EXPORTS_DIR = path.join(STORAGE_DIR, 'exports');
export const STEMS_DIR = path.join(STORAGE_DIR, 'stems');
export const COVERS_DIR = path.join(STORAGE_DIR, 'covers');
export const LOGOS_DIR = path.join(STORAGE_DIR, 'logos'); // kept permanently, unlike covers/exports
export const BACKGROUNDS_DIR = path.join(STORAGE_DIR, 'backgrounds'); // still images for image-mode export
export const ASSETS_DIR = path.join(ROOT_DIR, 'assets'); // bundled files such as the default logo
export const DATA_DIR = path.join(STORAGE_DIR, 'data');
export const BIN_DIR = path.join(ROOT_DIR, 'bin');

const HISTORY_FILE = path.join(DATA_DIR, 'history.json');
const PROFILE_FILE = path.join(DATA_DIR, 'profile.json');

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
