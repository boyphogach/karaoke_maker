export type LyricLayout = 'alternate' | 'center' | 'left';

export interface LyricStyle {
  fontFamily: string;
  sizeScale: number; // 0.7 - 1.4, multiplies the default text size
  baseColor: string; // text before the sweep reaches it
  activeColor: string; // sweep (sung) color
  outlineColor: string;
  outlineScale: number; // 0 - 2, multiplies the default outline thickness
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  shadow: boolean;
  layout: LyricLayout;
  raise: number; // 0 - 25, % of video height to lift the lyrics from their default position
}

// Only fonts that ship with Windows, because FFmpeg renders the exported video with the system fonts.
export const LYRIC_FONTS = [
  'Arial',
  'Segoe UI',
  'Tahoma',
  'Verdana',
  'Trebuchet MS',
  'Georgia',
  'Times New Roman',
  'Impact',
  'Comic Sans MS',
  'Bahnschrift',
  'Consolas',
] as const;

export const DEFAULT_LYRIC_STYLE: LyricStyle = {
  fontFamily: 'Arial',
  sizeScale: 1,
  baseColor: '#FFFFFF',
  activeColor: '#EA2E22',
  outlineColor: '#1E1042',
  outlineScale: 1,
  bold: true,
  italic: false,
  uppercase: false,
  shadow: true,
  layout: 'alternate',
  raise: 0,
};

export interface LyricPreset {
  id: string;
  name: string;
  style: LyricStyle;
}

const p = (id: string, name: string, patch: Partial<LyricStyle>): LyricPreset => ({
  id,
  name,
  style: { ...DEFAULT_LYRIC_STYLE, ...patch },
});

export const LYRIC_PRESETS: LyricPreset[] = [
  p('classic', 'Cổ điển', {}),
  p('gold', 'Vàng kim', {
    activeColor: '#FACC15',
    outlineColor: '#3B2506',
    fontFamily: 'Georgia',
  }),
  p('mint', 'Xanh lá', { activeColor: '#22C55E', outlineColor: '#052E16' }),
  p('sky', 'Xanh trời', {
    activeColor: '#38BDF8',
    outlineColor: '#0C2A4A',
    fontFamily: 'Segoe UI',
  }),
  p('rose', 'Hồng pastel', {
    baseColor: '#FFF1F2',
    activeColor: '#FB7185',
    outlineColor: '#4C0519',
    fontFamily: 'Trebuchet MS',
  }),
  p('neon', 'Neon', {
    baseColor: '#A5F3FC',
    activeColor: '#F0ABFC',
    outlineColor: '#1E1B4B',
    outlineScale: 1.3,
    fontFamily: 'Bahnschrift',
  }),
  p('retro', 'Retro', {
    baseColor: '#FDE68A',
    activeColor: '#F97316',
    outlineColor: '#1C1917',
    fontFamily: 'Impact',
    uppercase: true,
    bold: false,
  }),
  p('minimal', 'Tối giản', {
    baseColor: '#E5E7EB',
    activeColor: '#FDE047',
    outlineColor: '#000000',
    outlineScale: 0.6,
    bold: false,
    shadow: false,
    fontFamily: 'Segoe UI',
    layout: 'center',
  }),
];

const STORAGE_KEY = 'karaoke.lyricStyle';
const HEX = /^#[0-9a-fA-F]{6}$/;

/** Merges untrusted saved data with the defaults so a stale or broken save never breaks rendering. */
export function sanitizeLyricStyle(raw: unknown): LyricStyle {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<LyricStyle>;
  const num = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  const color = (v: unknown, fallback: string) =>
    typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : fallback;
  const d = DEFAULT_LYRIC_STYLE;
  return {
    fontFamily: (LYRIC_FONTS as readonly string[]).includes(s.fontFamily ?? '')
      ? (s.fontFamily as string)
      : d.fontFamily,
    sizeScale: num(s.sizeScale, 0.7, 1.4, d.sizeScale),
    baseColor: color(s.baseColor, d.baseColor),
    activeColor: color(s.activeColor, d.activeColor),
    outlineColor: color(s.outlineColor, d.outlineColor),
    outlineScale: num(s.outlineScale, 0, 2, d.outlineScale),
    bold: typeof s.bold === 'boolean' ? s.bold : d.bold,
    italic: typeof s.italic === 'boolean' ? s.italic : d.italic,
    uppercase: typeof s.uppercase === 'boolean' ? s.uppercase : d.uppercase,
    shadow: typeof s.shadow === 'boolean' ? s.shadow : d.shadow,
    layout: s.layout === 'center' || s.layout === 'left' ? s.layout : 'alternate',
    raise: num(s.raise, 0, 25, d.raise),
  };
}

export function loadLyricStyle(): LyricStyle {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return sanitizeLyricStyle(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_LYRIC_STYLE;
  }
}

export function saveLyricStyle(style: LyricStyle): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(style));
  } catch {
    // storage may be unavailable (private mode): the style just will not persist
  }
}
