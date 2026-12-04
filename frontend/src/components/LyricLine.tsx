import type { CSSProperties } from 'react';
import type { LyricStyle } from '@/lib/lyricStyle';

interface LyricLineProps {
  text: string;
  sweepPct: number; // 0-100, how much of the line has been sung
  style: LyricStyle;
  fontSize: string; // base size before style.sizeScale, e.g. "3.45cqw"
  className?: string;
}

/** One lyric line: base color text with the sung part swept over it in the active color. */
export function LyricLine({ text, sweepPct, style, fontSize, className = '' }: LyricLineProps) {
  const shown = style.uppercase ? text.toUpperCase() : text;
  const textStyle: CSSProperties = {
    fontFamily: `"${style.fontFamily}", Arial, sans-serif`,
    fontWeight: style.bold ? 800 : 400,
    fontStyle: style.italic ? 'italic' : 'normal',
    paintOrder: 'stroke fill',
    WebkitTextStroke: `${(0.14 * style.outlineScale).toFixed(3)}em ${style.outlineColor}`,
  };

  return (
    <div
      className={`relative leading-tight whitespace-nowrap ${className}`}
      style={{ fontSize: `calc(${fontSize} * ${style.sizeScale})` }}
    >
      <span
        className="block"
        style={{
          ...textStyle,
          color: style.baseColor,
          textShadow: style.shadow ? '0 3px 8px rgba(0,0,0,0.85)' : 'none',
        }}
      >
        {shown}
      </span>
      {sweepPct > 0 && (
        <span
          aria-hidden="true"
          className="block absolute inset-0"
          style={{
            ...textStyle,
            color: style.activeColor,
            // Outline strokes spill past the text box, so the clip is widened on every side and,
            // once the line is fully sung, on the right too (no unpainted tip on the last letter)
            clipPath: `inset(-0.3em ${sweepPct >= 100 ? "-0.3em" : `${100 - sweepPct}%`} -0.3em -0.3em)`,
            willChange: 'clip-path',
          }}
        >
          {shown}
        </span>
      )}
    </div>
  );
}
