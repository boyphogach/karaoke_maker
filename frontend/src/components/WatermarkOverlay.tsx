import type { WatermarkStyle } from '@/lib/watermark';

interface WatermarkOverlayProps {
  style: WatermarkStyle;
  aspectRatio: '16:9' | '9:16';
  logoSrc: string | null;
}

/**
 * Same layout as the exported video: sizes are in "1080p pixels" (the shorter side is 1080 tall),
 * converted to container-width units so the preview scales with the player.
 */
export function WatermarkOverlay({ style, aspectRatio, logoSrc }: WatermarkOverlayProps) {
  const text = style.text.trim();
  const showLogo = Boolean(style.logo && logoSrc);
  if (!style.enabled || (!text && !showLogo)) return null;

  const k = aspectRatio === '16:9' ? (9 / 16 / 1080) * 100 : (1 / 1080) * 100; // cqw per px
  const px = (n: number) => `${(n * k).toFixed(4)}cqw`;
  const scale = style.sizeScale;

  const isRight = style.position.endsWith('right');
  const isTop = style.position.startsWith('top');
  const stack = style.layout === 'stack';
  const round = style.logoShape === 'circle';

  return (
    <div
      className="absolute pointer-events-none select-none flex"
      style={{
        [isTop ? 'top' : 'bottom']: px(36),
        [isRight ? 'right' : 'left']: px(36),
        opacity: style.opacity,
        flexDirection: stack ? 'column' : 'row', // logo always sits left of the text
        alignItems: stack ? (isRight ? 'flex-end' : 'flex-start') : 'center',
        gap: px(12 * scale),
      }}
    >
      {showLogo && style.logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoSrc ?? undefined}
          alt=""
          draggable={false}
          style={{
            height: px(64 * scale),
            width: px(64 * scale * (round ? 1 : style.logo.aspect)),
            borderRadius: round ? '50%' : 0,
            objectFit: round ? 'cover' : 'fill',
          }}
        />
      )}
      {text && (
        <span
          className="whitespace-nowrap"
          style={{
            fontFamily: `"${style.fontFamily}", Arial, sans-serif`,
            fontWeight: style.bold ? 700 : 400,
            fontSize: px(34 * scale),
            lineHeight: 1.25,
            color: style.textColor,
            WebkitTextStroke: '0.12em #101010',
            paintOrder: 'stroke fill',
            textShadow: style.shadow ? '0.07em 0.07em 0.05em rgba(0,0,0,0.7)' : 'none',
          }}
        >
          {text}
        </span>
      )}
    </div>
  );
}
