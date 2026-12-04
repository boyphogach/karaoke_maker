import { LYRIC_FONTS } from '@/lib/lyricStyle';

export type WatermarkPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type WatermarkLayout = 'side' | 'stack';

export type WatermarkLogoShape = 'circle' | 'square';

export const DEFAULT_LOGO_NAME = 'default'; // the bundled channel icon

export interface WatermarkLogo {
  filename: string; // file on the server in storage/logos, or 'default'
  aspect: number; // width / height
}

export interface WatermarkStyle {
  enabled: boolean;
  text: string;
  logo: WatermarkLogo | null;
  logoShape: WatermarkLogoShape;
  position: WatermarkPosition;
  layout: WatermarkLayout; // side: logo and text in a row; stack: logo above the text
  opacity: number; // 0.2 - 1
  sizeScale: number; // 0.6 - 2
  textColor: string;
  fontFamily: string;
  bold: boolean;
  shadow: boolean;
}

export const DEFAULT_WATERMARK_TEXT = '@SongMaTuDao';

export const DEFAULT_WATERMARK: WatermarkStyle = {
  enabled: true,
  text: DEFAULT_WATERMARK_TEXT,
  logo: { filename: DEFAULT_LOGO_NAME, aspect: 1 },
  logoShape: 'circle',
  position: 'top-right',
  layout: 'side',
  opacity: 0.85,
  sizeScale: 1,
  textColor: '#FFFFFF',
  fontFamily: 'Segoe UI',
  bold: true,
  shadow: true,
};

export interface WatermarkPreset {
  id: string;
  name: string;
  /** Applied on top of the current style, so the logo and text stay as they are */
  patch: Partial<WatermarkStyle>;
}

export const WATERMARK_PRESETS: WatermarkPreset[] = [
  { id: 'channel', name: 'Kênh', patch: { ...DEFAULT_WATERMARK, text: undefined, logo: undefined, enabled: undefined } },
  {
    id: 'minimal',
    name: 'Tối giản',
    patch: { position: 'bottom-right', layout: 'side', opacity: 0.6, sizeScale: 0.8, bold: false, textColor: '#FFFFFF', fontFamily: 'Segoe UI', shadow: true },
  },
  {
    id: 'gold',
    name: 'Vàng sang',
    patch: { position: 'top-left', layout: 'side', opacity: 0.95, sizeScale: 1, bold: true, textColor: '#FDE047', fontFamily: 'Georgia', shadow: true },
  },
  {
    id: 'neon',
    name: 'Neon',
    patch: { position: 'top-right', layout: 'side', opacity: 1, sizeScale: 1, bold: true, textColor: '#67E8F9', fontFamily: 'Bahnschrift', shadow: true },
  },
  {
    id: 'badge',
    name: 'Logo lớn',
    patch: { position: 'bottom-left', layout: 'stack', opacity: 0.9, sizeScale: 1.5, bold: true, textColor: '#FFFFFF', fontFamily: 'Trebuchet MS', shadow: true },
  },
];

export function applyWatermarkPreset(current: WatermarkStyle, preset: WatermarkPreset): WatermarkStyle {
  const patch = Object.fromEntries(Object.entries(preset.patch).filter(([, v]) => v !== undefined));
  return { ...current, ...patch, enabled: true };
}

const STORAGE_KEY = 'karaoke.watermark.v2'; // v2: default round channel icon
const HEX = /^#[0-9a-fA-F]{6}$/;
const LOGO_NAME = /^logo_[A-Za-z0-9_-]{6,}\.(png|jpg|webp)$/;

/** Merges untrusted saved data with the defaults so a stale or broken save never breaks rendering. */
export function sanitizeWatermark(raw: unknown): WatermarkStyle {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<WatermarkStyle>;
  const d = DEFAULT_WATERMARK;
  const num = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  const logo =
    s.logo && typeof s.logo.filename === 'string' && (s.logo.filename === DEFAULT_LOGO_NAME || LOGO_NAME.test(s.logo.filename))
      ? { filename: s.logo.filename, aspect: num(s.logo.aspect, 0.2, 5, 1) }
      : s.logo === null
      ? null
      : d.logo;
  return {
    enabled: typeof s.enabled === 'boolean' ? s.enabled : d.enabled,
    text: typeof s.text === 'string' ? s.text.slice(0, 60) : d.text,
    logo,
    logoShape: s.logoShape === 'square' ? 'square' : 'circle',
    position: ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(s.position as string)
      ? (s.position as WatermarkPosition)
      : d.position,
    layout: s.layout === 'stack' ? 'stack' : 'side',
    opacity: num(s.opacity, 0.2, 1, d.opacity),
    sizeScale: num(s.sizeScale, 0.6, 2, d.sizeScale),
    textColor: typeof s.textColor === 'string' && HEX.test(s.textColor) ? s.textColor.toUpperCase() : d.textColor,
    fontFamily: (LYRIC_FONTS as readonly string[]).includes(s.fontFamily ?? '') ? (s.fontFamily as string) : d.fontFamily,
    bold: typeof s.bold === 'boolean' ? s.bold : d.bold,
    shadow: typeof s.shadow === 'boolean' ? s.shadow : d.shadow,
  };
}

export function loadWatermark(): WatermarkStyle {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return sanitizeWatermark(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_WATERMARK;
  }
}

export function saveWatermark(style: WatermarkStyle): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
  } catch {
    // storage may be unavailable (private mode): the style just will not persist
  }
}

/** Payload for the export API, or undefined when the watermark is off or empty. */
export function toExportWatermark(style: WatermarkStyle) {
  if (!style.enabled) return undefined;
  const text = style.text.trim();
  if (!text && !style.logo) return undefined;
  return {
    text,
    logoFilename: style.logo?.filename ?? null,
    logoAspect: style.logo?.aspect ?? null,
    logoShape: style.logoShape,
    position: style.position,
    layout: style.layout,
    opacity: style.opacity,
    sizeScale: style.sizeScale,
    textColor: style.textColor,
    fontFamily: style.fontFamily,
    bold: style.bold,
    shadow: style.shadow,
  };
}
