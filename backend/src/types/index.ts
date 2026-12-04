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

// Look of the running lyrics. Mirrors frontend/src/lib/lyricStyle.ts.
export interface LyricStyle {
  fontFamily: string;
  sizeScale: number;
  baseColor: string; // "#RRGGBB"
  activeColor: string;
  outlineColor: string;
  outlineScale: number;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  shadow: boolean;
  layout: 'alternate' | 'center' | 'left';
  raise: number; // % of video height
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
  watermark?: WatermarkStyle;
  // Image mode renders a still picture instead of the source video's frames (audio is unchanged)
  background?: { mode: 'video' | 'image'; imageFilename: string | null };
  useVocalRemoved: boolean;
  lrcContent?: string;
  lyricStyle?: LyricStyle;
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

// Channel watermark (text and/or logo). Mirrors frontend/src/lib/watermark.ts.
export interface WatermarkStyle {
  text: string;
  logoFilename: string | null; // file in storage/logos
  logoAspect: number | null; // width / height of the logo
  logoShape: 'circle' | 'square';
  position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  layout: 'side' | 'stack';
  opacity: number; // 0.2 - 1
  sizeScale: number; // 0.6 - 2
  textColor: string; // "#RRGGBB"
  fontFamily: string;
  bold: boolean;
  shadow: boolean;
}
