import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as opentype from 'opentype.js';
import { WatermarkStyle } from '../types/index.js';
import { getFfprobePath } from './storage.service.js';

export interface WatermarkPlan {
  /** ASS script drawing the text part, or null when there is no text */
  assContent: string | null;
  /** logo placement in output pixels, or null when there is no logo */
  logo: { x: number; y: number; width: number; height: number; circle: boolean } | null;
}

// "#RRGGBB" -> ASS "&HBBGGRR"
function hexToAss(hex: string): string {
  const h = hex.replace('#', '');
  return `&H${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`.toUpperCase();
}

/** Width and height of the first video stream (or image), or null if ffprobe cannot read it. */
export function probeVideoSize(filePath: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const proc = spawn(
      getFfprobePath(),
      ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', filePath],
      { windowsHide: true }
    );
    let out = '';
    proc.stdout.on('data', (d) => (out += d.toString()));
    proc.on('error', () => resolve(null));
    proc.on('close', () => {
      const [w, h] = out.trim().split(',').map(Number);
      resolve(w > 0 && h > 0 ? { width: w, height: h } : null);
    });
  });
}

// Windows font files (regular, bold) for the fonts the picker offers
const FONT_FILES: Record<string, [string, string]> = {
  Arial: ['arial.ttf', 'arialbd.ttf'],
  'Segoe UI': ['segoeui.ttf', 'segoeuib.ttf'],
  Tahoma: ['tahoma.ttf', 'tahomabd.ttf'],
  Verdana: ['verdana.ttf', 'verdanab.ttf'],
  'Trebuchet MS': ['trebuc.ttf', 'trebucbd.ttf'],
  Georgia: ['georgia.ttf', 'georgiab.ttf'],
  'Times New Roman': ['times.ttf', 'timesbd.ttf'],
  Impact: ['impact.ttf', 'impact.ttf'],
  'Comic Sans MS': ['comic.ttf', 'comicbd.ttf'],
  Bahnschrift: ['bahnschrift.ttf', 'bahnschrift.ttf'],
  Consolas: ['consola.ttf', 'consolab.ttf'],
};

const fontCache = new Map<string, opentype.Font | null>();

function loadFont(family: string, bold: boolean): opentype.Font | null {
  const files = FONT_FILES[family];
  if (!files) return null;
  const file = files[bold ? 1 : 0];
  const key = `${family}|${file}`;
  if (fontCache.has(key)) return fontCache.get(key) ?? null;
  let font: opentype.Font | null = null;
  try {
    const fontPath = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', file);
    const buf = fs.readFileSync(fontPath);
    font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  } catch {
    font = null;
  }
  fontCache.set(key, font);
  return font;
}

/** Width in pixels the text takes when drawn by libass (0.4px letter spacing included). */
export function measureText(text: string, family: string, bold: boolean, fontSize: number): number {
  const spacing = 0.4 * [...text].length;
  const font = loadFont(family, bold);
  if (!font) return fontSize * 0.58 * [...text].length + spacing; // rough fallback
  return font.getAdvanceWidth(text, fontSize, { kerning: true }) + spacing;
}

/**
 * Lays the watermark out in output pixels.
 * - side: round logo on the left, text to its right; the whole row hugs its corner
 * - stack: logo above the text, both aligned to the corner's side
 */
export function planWatermark(
  wm: WatermarkStyle,
  width: number,
  height: number,
  hasLogo: boolean
): WatermarkPlan {
  const text = wm.text.replace(/[{}\\\r\n]/g, '').trim();
  const showText = text.length > 0;
  const showLogo = hasLogo;
  if (!showText && !showLogo) return { assContent: null, logo: null };

  const circle = wm.logoShape === 'circle';
  const s = Math.min(width, height) / 1080;
  const margin = Math.round(36 * s);
  const fontSize = Math.round(34 * s * wm.sizeScale);
  const logoH = showLogo ? Math.round(64 * s * wm.sizeScale) : 0;
  const aspect = circle ? 1 : Math.min(5, Math.max(0.2, wm.logoAspect ?? 1));
  const logoW = showLogo ? Math.round(logoH * aspect) : 0;
  const gap = Math.round(12 * s * wm.sizeScale);
  const textH = showText ? Math.round(fontSize * 1.25) : 0;
  const textW = showText ? Math.ceil(measureText(text, wm.fontFamily, wm.bold, fontSize)) : 0;

  const isRight = wm.position.endsWith('right');
  const isTop = wm.position.startsWith('top');

  let logoX = 0;
  let logoY = 0;
  let textX = 0;
  let textY = 0;
  let textAlign = 4; // ASS \an: 4 = middle-left, 6 = middle-right

  if (wm.layout === 'side') {
    const rowH = Math.max(logoH, textH);
    const rowW = (showLogo ? logoW + (showText ? gap : 0) : 0) + textW;
    const y0 = isTop ? margin : height - margin - rowH;
    const x0 = isRight ? width - margin - rowW : margin;
    logoX = x0;
    logoY = Math.round(y0 + (rowH - logoH) / 2);
    textX = x0 + (showLogo ? logoW + gap : 0);
    textY = Math.round(y0 + rowH / 2);
  } else {
    const blockH = (showLogo ? logoH + (showText ? gap : 0) : 0) + textH;
    const y0 = isTop ? margin : height - margin - blockH;
    logoY = y0;
    logoX = isRight ? width - margin - logoW : margin;
    textX = isRight ? width - margin : margin;
    textAlign = isRight ? 6 : 4;
    textY = Math.round(y0 + (showLogo ? logoH + gap : 0) + textH / 2);
  }

  let assContent: string | null = null;
  if (showText) {
    const color = hexToAss(wm.textColor);
    const alpha = Math.round((1 - wm.opacity) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
    const outline = Math.max(1, Math.round(fontSize * 0.06 * 10) / 10);
    const shadow = wm.shadow ? Math.max(1, Math.round(fontSize * 0.07)) : 0;
    assContent = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Watermark,${wm.fontFamily},${fontSize},&H00${color.slice(2)},&H00${color.slice(2)},&H00101010,&H66000000,${wm.bold ? -1 : 0},0,0,0,100,100,0.4,0,1,${outline},${shadow},${textAlign},0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 1,0:00:00.00,9:59:59.00,Watermark,,0,0,0,,{\\an${textAlign}\\pos(${textX},${textY})\\alpha&H${alpha}&}${text}
`;
  }

  return {
    assContent,
    logo: showLogo ? { x: logoX, y: logoY, width: logoW, height: logoH, circle } : null,
  };
}
