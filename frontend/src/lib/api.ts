import type {
  ExportOptionsPayload,
  LoadedVideo,
  LrclibResult,
  SetupInstallOptions,
  SetupJob,
  SetupStatus,
  SongHistoryItem,
  VocalProfile,
  YoutubeAuthSettings,
} from '@/types';

import type { DetectedKey } from '@/lib/music';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || '';

export function resolveBackendUrl(pathOrUrl: string): string {
  if (pathOrUrl.startsWith('http')) return pathOrUrl;
  return `${API_BASE}${pathOrUrl}`;
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
  }
  return data as T;
}

export async function loadYoutubeVideo(url: string): Promise<LoadedVideo> {
  const res = await fetch(`${API_BASE}/api/videos/load`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  return handleJson<LoadedVideo>(res);
}

export async function getAiStatus(): Promise<{
  demucsAvailable: boolean;
  audioSeparatorAvailable: boolean;
  whisperAvailable: boolean;
}> {
  const res = await fetch(`${API_BASE}/api/videos/ai-status`);
  return handleJson<{
    demucsAvailable: boolean;
    audioSeparatorAvailable: boolean;
    whisperAvailable: boolean;
  }>(res);
}

export async function fetchSongKey(videoId: string): Promise<DetectedKey> {
  const res = await fetch(`${API_BASE}/api/videos/${videoId}/key`);
  return handleJson<DetectedKey>(res);
}

export async function startVocalSeparation(
  videoId: string,
  engine: 'demucs' | 'mdx' = 'demucs',
  force = false
): Promise<{ jobId: string }> {
  const res = await fetch(`${API_BASE}/api/videos/${videoId}/separate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ engine, force }),
  });
  return handleJson<{ jobId: string }>(res);
}

export async function startLyricsTranscription(
  videoId: string,
  language: string,
  modelSize = 'medium',
  promptHint = ''
): Promise<{ jobId: string }> {
  const res = await fetch(`${API_BASE}/api/videos/${videoId}/transcribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language, modelSize, promptHint }),
  });
  return handleJson<{ jobId: string }>(res);
}

export async function uploadCoverAudio(
  blob: Blob
): Promise<{ filename: string }> {
  const form = new FormData();
  form.append('audio', blob, 'cover_recording.webm');
  const res = await fetch(`${API_BASE}/api/export/cover-upload`, {
    method: 'POST',
    body: form,
  });
  return handleJson<{ filename: string }>(res);
}

export async function startExport(
  payload: ExportOptionsPayload
): Promise<{ jobId: string }> {
  const res = await fetch(`${API_BASE}/api/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleJson<{ jobId: string }>(res);
}

export async function fetchHistory(): Promise<SongHistoryItem[]> {
  const res = await fetch(`${API_BASE}/api/history`);
  const data = await handleJson<{ items: SongHistoryItem[] }>(res);
  return data.items;
}

export async function fetchVocalProfile(): Promise<VocalProfile | null> {
  const res = await fetch(`${API_BASE}/api/profile`);
  const data = await handleJson<{ profile: VocalProfile | null }>(res);
  return data.profile;
}

export async function saveVocalProfile(
  profile: Omit<VocalProfile, 'updatedAt'>
): Promise<VocalProfile> {
  const res = await fetch(`${API_BASE}/api/profile`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  const data = await handleJson<{ profile: VocalProfile }>(res);
  return data.profile;
}

export async function searchLyrics(query: string): Promise<LrclibResult[]> {
  const res = await fetch(
    `${API_BASE}/api/lyrics/search?q=${encodeURIComponent(query)}`
  );
  const data = await handleJson<{ results: LrclibResult[] }>(res);
  return data.results;
}

export function logoUrl(filename: string): string {
  return `${API_BASE}/api/export/logo/${encodeURIComponent(filename)}`; // 'default' is the bundled icon
}

export function backgroundUrl(filename: string): string {
  return `${API_BASE}/api/export/background/${encodeURIComponent(filename)}`;
}

/** Uploads a still image (already cropped) used instead of the video picture on export. */
export async function uploadBackground(
  file: Blob,
  name = 'background.jpg'
): Promise<{ filename: string; width: number; height: number }> {
  const form = new FormData();
  form.append('image', file, name);
  const res = await fetch(`${API_BASE}/api/export/background-upload`, { method: 'POST', body: form });
  return handleJson<{ filename: string; width: number; height: number }>(res);
}

export async function uploadLogo(
  file: Blob,
  name = 'logo.png'
): Promise<{ filename: string; width: number; height: number }> {
  const form = new FormData();
  form.append('logo', file, name);
  const res = await fetch(`${API_BASE}/api/export/logo-upload`, { method: 'POST', body: form });
  return handleJson<{ filename: string; width: number; height: number }>(res);
}

export async function fetchSetupStatus(): Promise<SetupStatus> {
  const res = await fetch(`${API_BASE}/api/setup/status`);
  return handleJson<SetupStatus>(res);
}

export async function startSetupInstall(
  options: SetupInstallOptions
): Promise<{ job: SetupJob }> {
  const res = await fetch(`${API_BASE}/api/setup/install`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  return handleJson<{ job: SetupJob }>(res);
}

export function setupEventsUrl(jobId: string): string {
  return `${API_BASE}/api/setup/jobs/${encodeURIComponent(jobId)}/events`;
}

export async function fetchYoutubeAuthSettings(): Promise<YoutubeAuthSettings> {
  const res = await fetch(`${API_BASE}/api/setup/youtube-auth`);
  return handleJson<YoutubeAuthSettings>(res);
}

export async function saveYoutubeAuthSettings(input: {
  mode: 'none' | 'browser' | 'cookies_file';
  browser?: string;
  cookiesText?: string;
}): Promise<YoutubeAuthSettings> {
  const res = await fetch(`${API_BASE}/api/setup/youtube-auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handleJson<YoutubeAuthSettings>(res);
}
