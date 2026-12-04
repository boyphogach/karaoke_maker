export type BackgroundMode = 'video' | 'image';
export type BackgroundRatio = '16:9' | '9:16';

export interface BackgroundImage {
  filename: string; // cropped picture on the server (storage/backgrounds)
  ratio: BackgroundRatio; // frame it was cropped for
  originalUrl: string | null; // object URL of the picked file, kept in memory so it can be re-cropped
}

export interface BackgroundState {
  mode: BackgroundMode;
  image: BackgroundImage | null;
}

export const DEFAULT_BACKGROUND: BackgroundState = { mode: 'video', image: null };

export const BACKGROUND_OUTPUT: Record<BackgroundRatio, { width: number; height: number }> = {
  '16:9': { width: 1920, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
};

/** True when the still image should replace the video picture. */
export function usesImageBackground(state: BackgroundState): boolean {
  return state.mode === 'image' && state.image !== null;
}

export function toExportBackground(state: BackgroundState) {
  if (!usesImageBackground(state)) return undefined;
  return { mode: 'image' as const, imageFilename: state.image?.filename ?? null };
}
