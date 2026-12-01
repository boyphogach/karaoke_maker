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
  watermarkText?: string;
  useVocalRemoved: boolean;
  lrcContent?: string;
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
