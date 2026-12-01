'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2, Music2, Sparkles } from 'lucide-react';
import type { LoadedVideo } from '@/types';
import { DetectedKey, parseLrcLines } from '@/lib/music';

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
  watermarkText: string;
  onTimeUpdate: (time: number) => void;
}

function splitIntoSubLines(text: string, maxChars = 38): string[] {
  const clean = text.trim();
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(/\s+/);
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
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
    const wEnd = nextW ? Math.max(wStart + 0.06, nextW.time) : Math.max(wStart + 0.2, lineEnd);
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
  watermarkText,
  onTimeUpdate,
}: KaraokePlayerProps) {
  const [currentTime, setCurrentTime] = useState(0);

  const lrcLines = useMemo(() => parseLrcLines(lrcContent), [lrcContent]);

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

  const activeLineIdx = useMemo(() => {
    if (lrcLines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lrcLines.length; i++) {
      if (lrcLines[i].time <= currentTime) idx = i;
      else break;
    }
    return idx;
  }, [lrcLines, currentTime]);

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
          } bg-black overflow-hidden`}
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

          {/* Watermark Preview */}
          {watermarkText.trim() && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded bg-black/55 text-white/90 text-xs font-medium pointer-events-none backdrop-blur-xs">
              {watermarkText}
            </div>
          )}

          {/* Synced LRC Karaoke Overlay (60fps Alternating Top-Left / Bottom-Right, White -> Red Sweep) */}
          {lrcLines.length > 0 && (() => {
            // Before the first line starts, show lines 0 & 1 waiting if within 5s of start
            const effectiveIdx = activeLineIdx >= 0 ? activeLineIdx : currentTime >= Math.max(0, lrcLines[0].time - 5) ? 0 : -1;
            if (effectiveIdx < 0) return null;

            const isEvenActive = effectiveIdx % 2 === 0;
            const topIdx = isEvenActive ? effectiveIdx : effectiveIdx + 1;
            const bottomIdx = isEvenActive ? effectiveIdx + 1 : effectiveIdx;

            const renderSlot = (lineIdx: number, align: 'left' | 'right') => {
              const line = lrcLines[lineIdx];
              if (!line) return <div className="h-9 sm:h-11" />;

              const isActive = lineIdx === activeLineIdx;
              const nextLine = lrcLines[lineIdx + 1];
              const lineEnd = nextLine ? Math.min(nextLine.time, line.time + 8) : line.time + 5;
              const overallProgress = isActive
                ? computeLineSweepProgress(line, lineEnd, currentTime)
                : 0;

              const subLines = splitIntoSubLines(line.text, 36);
              const totalChars = Math.max(1, subLines.reduce((acc, s) => acc + s.length, 0));
              let charCursor = 0;

              return (
                <div
                  className={`flex flex-col gap-0.5 max-w-[92%] ${
                    align === 'left' ? 'self-start items-start text-left' : 'self-end items-end text-right'
                  }`}
                >
                  {subLines.map((sub, sIdx) => {
                    const startFrac = charCursor / totalChars;
                    charCursor += sub.length;
                    const endFrac = charCursor / totalChars;
                    const subPct = !isActive
                      ? 0
                      : overallProgress <= startFrac
                      ? 0
                      : overallProgress >= endFrac
                      ? 100
                      : ((overallProgress - startFrac) / Math.max(0.01, endFrac - startFrac)) * 100;

                    return (
                      <div key={`${lineIdx}-${sIdx}`} className="relative inline-block leading-tight">
                        {/* Inactive: crisp white with dark indigo outline */}
                        <span
                          className="block text-xl sm:text-3xl font-extrabold text-white"
                          style={{
                            fontFamily: '"Segoe UI", Arial, sans-serif',
                            WebkitTextStroke: '4px #1E1042',
                            paintOrder: 'stroke fill',
                            textShadow: '0 3px 8px rgba(0,0,0,0.85)',
                          }}
                        >
                          {sub}
                        </span>
                        {/* Active sweep: smooth red with crisp white outline */}
                        {subPct > 0 && (
                          <span
                            aria-hidden="true"
                            className="block text-xl sm:text-3xl font-extrabold text-[#EA2E22] absolute inset-0"
                            style={{
                              fontFamily: '"Segoe UI", Arial, sans-serif',
                              WebkitTextStroke: '3px #FFFFFF',
                              paintOrder: 'stroke fill',
                              clipPath: `inset(0 ${100 - subPct}% 0 0)`,
                              willChange: 'clip-path',
                            }}
                          >
                            {sub}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            };

            return (
              <div className="absolute bottom-14 sm:bottom-16 inset-x-[6%] flex flex-col gap-1.5 pointer-events-none select-none">
                {renderSlot(topIdx, 'left')}
                {renderSlot(bottomIdx, 'right')}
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
