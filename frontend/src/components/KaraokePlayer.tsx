'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Music2, Sparkles } from 'lucide-react';
import type { LoadedVideo } from '@/types';
import type { LyricStyle } from '@/lib/lyricStyle';
import { LyricLine } from '@/components/LyricLine';
import { WatermarkOverlay } from '@/components/WatermarkOverlay';
import { logoUrl } from '@/lib/api';
import { backgroundUrl } from '@/lib/api';
import { usesImageBackground, type BackgroundState } from '@/lib/background';
import type { WatermarkStyle } from '@/lib/watermark';
import {
  COUNTDOWN_SECONDS,
  DetectedKey,
  KARAOKE_MAX_CHARS,
  MAX_LAST_WORD_SECONDS,
  parseLrcLines,
  scheduleKaraokeLines,
  splitKaraokeLines,
} from '@/lib/music';

interface KaraokePlayerProps {
  video: LoadedVideo;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  streamSrc: string;
  semitones: number;
  tempo: number;
  useVocalRemoved: boolean;
  isDecodingAudio: boolean;
  detectedKey: DetectedKey | null;
  lrcContent: string;
  aspectRatio: '16:9' | '9:16';
  watermark: WatermarkStyle;
  background: BackgroundState;
  lyricStyle: LyricStyle;
  onTimeUpdate: (time: number) => void;
}

function computeLineSweepProgress(
  line: { time: number; text: string; words?: { time: number; text: string }[] },
  lineEnd: number,
  currentTime: number
): number {
  if (currentTime <= line.time) return 0;
  if (currentTime >= lineEnd) return 1;

  const words = line.words;
  if (!words || words.length === 0) {
    const duration = Math.max(0.4, lineEnd - line.time);
    return Math.min(1, Math.max(0, (currentTime - line.time) / duration));
  }

  const totalChars = Math.max(
    1,
    words.reduce((acc, w, idx) => acc + w.text.length + (idx < words.length - 1 ? 1 : 0), 0)
  );

  let charsBefore = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const nextW = words[i + 1];
    const wStart = w.time;
    const wEnd = nextW
      ? Math.max(wStart + 0.06, nextW.time)
      : Math.max(wStart + 0.2, Math.min(lineEnd, wStart + MAX_LAST_WORD_SECONDS));
    const wChars = w.text.length + (i < words.length - 1 ? 1 : 0);

    if (currentTime < wStart) {
      return charsBefore / totalChars;
    }
    if (currentTime <= wEnd) {
      const wFrac = (currentTime - wStart) / Math.max(0.05, wEnd - wStart);
      return (charsBefore + wChars * wFrac) / totalChars;
    }
    charsBefore += wChars;
  }

  return 1;
}

export function KaraokePlayer({
  video,
  videoRef,
  streamSrc,
  semitones,
  tempo,
  useVocalRemoved,
  isDecodingAudio,
  detectedKey,
  lrcContent,
  aspectRatio,
  watermark,
  background,
  lyricStyle,
  onTimeUpdate,
}: KaraokePlayerProps) {
  const [currentTime, setCurrentTime] = useState(0);

  const cues = useMemo(
    () =>
      scheduleKaraokeLines(
        splitKaraokeLines(parseLrcLines(lrcContent), KARAOKE_MAX_CHARS[aspectRatio])
      ),
    [lrcContent, aspectRatio]
  );

  // 60fps smooth time sync while video plays so the red karaoke sweep never stutters
  useEffect(() => {
    let rafId: number | null = null;

    const tick = () => {
      const v = videoRef.current;
      if (v && !v.paused && !v.ended) {
        setCurrentTime(v.currentTime);
        rafId = requestAnimationFrame(tick);
      }
    };

    const v = videoRef.current;
    if (!v) return;

    const onPlay = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    };
    const onPauseOrEnd = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      setCurrentTime(v.currentTime);
    };

    if (!v.paused && !v.ended) {
      rafId = requestAnimationFrame(tick);
    }

    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPauseOrEnd);
    v.addEventListener('ended', onPauseOrEnd);
    v.addEventListener('seeked', onPauseOrEnd);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPauseOrEnd);
      v.removeEventListener('ended', onPauseOrEnd);
      v.removeEventListener('seeked', onPauseOrEnd);
    };
  }, [videoRef, streamSrc]);

  useEffect(() => {
    setCurrentTime(0);
  }, [video.id]);

  const toneLabel =
    semitones === 0 ? 'Gốc (0 st)' : semitones > 0 ? `+${semitones} st` : `${semitones} st`;

  return (
    <div className="bg-[#1B1B30] border border-[#312E81] rounded-xl overflow-hidden shadow-xl">
      {/* Top Info Bar */}
      <div className="px-4 py-3 border-b border-[#312E81]/60 flex flex-wrap items-center justify-between gap-2 bg-[#141426]">
        <div className="min-w-0 flex-1">
          <h2 className="text-base sm:text-lg text-[#F8FAFC] truncate">
            {video.title}
          </h2>
          <p className="text-xs text-[#94A3B8] truncate">{video.author}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {detectedKey && (
            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-[#4338CA]/30 border border-[#4338CA] text-[#E0E7FF] flex items-center gap-1.5">
              <Music2 className="w-3.5 h-3.5" />
              Key: {detectedKey.label}
              {detectedKey.confidence !== undefined &&
                ` (${Math.round(detectedKey.confidence * 100)}%)`}
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#22C55E]/15 border border-[#22C55E]/50 text-[#22C55E]">
            Tone: {toneLabel}
          </span>
          {tempo !== 1 && (
            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-[#27273B] text-[#F8FAFC]">
              {tempo.toFixed(2)}x
            </span>
          )}
          {useVocalRemoved && (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/20 border border-amber-400/50 text-amber-300 flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              Beat AI
            </span>
          )}
        </div>
      </div>

      {/* Video Stage */}
      <div className="relative bg-black flex items-center justify-center">
        <div
          className={`relative w-full ${
            aspectRatio === '9:16' ? 'max-w-[360px] aspect-[9/16]' : 'aspect-video'
          } bg-black overflow-hidden [container-type:inline-size]`}
        >
          <video
            ref={videoRef}
            src={streamSrc}
            controls
            crossOrigin="anonymous"
            playsInline
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              onTimeUpdate(t);
            }}
            className="w-full h-full object-cover"
          />

          {/* Still-image background: covers the video picture but leaves the native control strip usable */}
          {usesImageBackground(background) && background.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={backgroundUrl(background.image.filename)}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
              style={{ clipPath: 'inset(0 0 48px 0)' }}
            />
          )}

          {/* Watermark preview (same layout as the exported video) */}
          <WatermarkOverlay
            style={watermark}
            aspectRatio={aspectRatio}
            logoSrc={watermark.logo ? logoUrl(watermark.logo.filename) : null}
          />

          {/* Synced LRC Karaoke Overlay (60fps Alternating Top-Left / Bottom-Right, White -> Red Sweep) */}
          {cues.length > 0 && (() => {
            const visible = cues.filter((c) => currentTime >= c.showAt && currentTime < c.hideAt);
            if (visible.length === 0) return null;

            // Digit to show: 3, 2, 1 during the last seconds before a countdown line starts
            const counting = visible.find(
              (c) => c.countdown && c.time > currentTime && c.time - currentTime <= COUNTDOWN_SECONDS
            );
            const countdownDigit = counting ? Math.ceil(counting.time - currentTime) : null;

            // Font size follows the player width, in the same proportion as the exported video
            const fontSize = aspectRatio === '9:16' ? '4.8cqw' : '3.45cqw';

            const renderSlot = (slot: 'top' | 'bottom') => {
              const line = visible.find((c) => c.slot === slot);
              // An empty slot keeps its height so the other row never moves
              if (!line) {
                return (
                  <div
                    className="leading-tight"
                    style={{ fontSize: `calc(${fontSize} * ${lyricStyle.sizeScale})` }}
                  >
                    &nbsp;
                  </div>
                );
              }

              const align =
                lyricStyle.layout === 'center'
                  ? 'self-center'
                  : lyricStyle.layout === 'left'
                  ? 'self-start'
                  : slot === 'top'
                  ? 'self-start'
                  : 'self-end';

              return (
                <LyricLine
                  text={line.text}
                  sweepPct={computeLineSweepProgress(line, line.hideAt, currentTime) * 100}
                  style={lyricStyle}
                  fontSize={fontSize}
                  className={align}
                />
              );
            };

            return (
              <div
                className="absolute inset-x-[6%] flex flex-col gap-1.5 pointer-events-none select-none"
                style={{ bottom: `calc(3.75rem + ${lyricStyle.raise}%)` }}
              >
                {countdownDigit !== null && (
                  <span
                    key={countdownDigit}
                    data-countdown
                    className="absolute bottom-full left-0 font-extrabold leading-tight origin-bottom-left animate-[countdown-pop_250ms_ease-out]"
                    style={{
                      fontSize: `calc(${aspectRatio === '9:16' ? '6.2cqw' : '4.5cqw'} * ${lyricStyle.sizeScale})`,
                      fontFamily: `"${lyricStyle.fontFamily}", Arial, sans-serif`,
                      color: lyricStyle.activeColor,
                      WebkitTextStroke: `${(0.12 * lyricStyle.outlineScale).toFixed(3)}em ${lyricStyle.outlineColor}`,
                      paintOrder: 'stroke fill',
                    }}
                  >
                    {countdownDigit}
                  </span>
                )}
                {renderSlot('top')}
                {renderSlot('bottom')}
              </div>
            );
          })()}

          {/* Audio Buffer Decoding Indicator */}
          {isDecodingAudio && (
            <div className="absolute top-3 left-3 px-3 py-1.5 rounded-full bg-[#0F0F23]/85 border border-[#312E81] text-xs text-[#F8FAFC] flex items-center gap-2 pointer-events-none">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22C55E]" />
              <span>Đang nạp bộ xử lý tone real-time...</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
