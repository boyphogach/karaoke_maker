export interface VideoInfo {
  id: string; // YouTube video ID
  youtubeUrl: string;
  title: string;
  author: string;
  duration: number; // seconds
  thumbnail: string;
  filePath: string;
  hasVocalRemoved: boolean;
  beatAudioPath?: string;
  vocalsAudioPath?: string;
  createdAt: number;
}

export interface ExportOptions {
  videoId: string;
  semitones: number; // -12 to +12
  tempo: number; // 0.75 to 1.25
  normalizeLoudness: boolean;
  trimStart?: number; // seconds
  trimEnd?: number; // seconds
  format: 'mp4' | 'mp3';
  aspectRatio: '16:9' | '9:16';
  watermarkText?: string;
  useVocalRemoved: boolean;
  lrcContent?: string;
  coverAudioFilename?: string;
}

export interface ExportJob {
  id: string;
  videoId: string;
  status: 'queued' | 'processing' | 'done' | 'error';
  progress: number; // 0-100
  message: string;
  outputFilename?: string;
  outputPath?: string;
  error?: string;
  createdAt: number;
}

export interface StemJob {
  id: string;
  videoId: string;
  status: 'queued' | 'processing' | 'done' | 'error';
  progress: number;
  message: string;
  error?: string;
}

export interface TranscribeJob {
  id: string;
  videoId: string;
  status: 'queued' | 'processing' | 'done' | 'error';
  progress: number;
  message: string;
  lrcContent?: string;
  error?: string;
}

export interface VocalProfile {
  name: string;
  minNote: string;
  maxNote: string;
  centerNote: string;
  centerFreq: number;
  updatedAt: number;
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
