import type { LyricStyle } from '@/lib/lyricStyle';

export interface LoadedVideo {
  id: string;
  youtubeUrl: string;
  title: string;
  author: string;
  duration: number;
  thumbnail: string;
  hasVocalRemoved: boolean;
  streamUrl: string;
  beatUrl: string | null;
}

export interface SongHistoryItem {
  videoId: string;
  youtubeUrl: string;
  title: string;
  author: string;
  thumbnail: string;
  duration: number;
  lastSemitones: number;
  lastTempo: number;
  updatedAt: number;
}

export interface VocalProfile {
  name: string;
  minNote: string;
  maxNote: string;
  centerNote: string;
  centerFreq: number;
  updatedAt: number;
}

export interface LrcWord {
  time: number;
  text: string;
}

export interface LrcLine {
  time: number;
  text: string;
  words?: LrcWord[];
}

export interface LrclibResult {
  id: number;
  trackName: string;
  artistName: string;
  duration: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}

export interface ExportOptionsPayload {
  videoId: string;
  semitones: number;
  tempo: number;
  normalizeLoudness: boolean;
  trimStart?: number;
  trimEnd?: number;
  format: 'mp4' | 'mp3';
  aspectRatio: '16:9' | '9:16';
  watermark?: {
    text: string;
    logoFilename: string | null;
    logoAspect: number | null;
    logoShape: "circle" | "square";
    position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
    layout: "side" | "stack";
    opacity: number;
    sizeScale: number;
    textColor: string;
    fontFamily: string;
    bold: boolean;
    shadow: boolean;
  };
  background?: { mode: "video" | "image"; imageFilename: string | null };
  useVocalRemoved: boolean;
  lrcContent?: string;
  lyricStyle?: LyricStyle;
  coverAudioFilename?: string;
}

export interface JobProgressEvent {
  id: string;
  videoId: string;
  status: 'queued' | 'processing' | 'done' | 'error';
  progress: number;
  message: string;
  outputFilename?: string;
  lrcContent?: string;
  error?: string;
}

export interface SetupStatus {
  platform: string;
  arch: string;
  coreReady: boolean;
  hasNvidiaGpu: boolean;
  pythonPath: string;
  items: {
    ffmpeg: { installed: boolean; path: string; hasRubberband: boolean; hasLibass: boolean };
    ffprobe: { installed: boolean; path: string };
    ytDlp: { installed: boolean; path: string };
    deno: { installed: boolean; path: string };
    uv: { installed: boolean; path: string };
    python: { installed: boolean; path: string };
    whisper: { installed: boolean };
    librosa: { installed: boolean };
    demucs: { installed: boolean };
    audioSeparator: { installed: boolean };
  };
}

export interface SetupInstallOptions {
  installFfmpeg?: boolean;
  installYtDlp?: boolean;
  updateYtDlp?: boolean;
  installAiCore?: boolean;
  installDemucs?: boolean;
  installMdx?: boolean;
  useCuda?: boolean;
}

export interface SetupJob {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  currentStep: string;
  message: string;
  logs: string[];
  error?: string;
  createdAt: number;
}

export interface YoutubeAuthSettings {
  mode: 'none' | 'browser' | 'cookies_file';
  browser?: string;
  hasCookiesFile?: boolean;
}
