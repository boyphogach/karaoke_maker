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

          {/* Synced LRC Karaoke Overlay (Classic Karaoke Sweep + Thick Outline) */}
          {lrcLines.length > 0 && activeLineIdx >= 0 && (() => {
            const curr = lrcLines[activeLineIdx];
            const next = lrcLines[activeLineIdx + 1];
            const lineEnd = next ? Math.min(next.time, curr.time + 8) : curr.time + 5;
            const duration = Math.max(0.5, lineEnd - curr.time);
            const sweepPct = Math.min(100, Math.max(0, ((currentTime - curr.time) / duration) * 100));

            return (
              <div className="absolute bottom-14 inset-x-4 flex flex-col items-center text-center pointer-events-none select-none">
                <div className="relative inline-block max-w-[92%] leading-snug">
                  {/* Base white outlined text */}
                  <span
                    className="block text-xl sm:text-2xl md:text-3xl font-extrabold tracking-wide text-white"
                    style={{
                      fontFamily: 'Tahoma, "Segoe UI", sans-serif',
                      WebkitTextStroke: '2px #091238',
                      paintOrder: 'stroke fill',
                      textShadow: '0 3px 8px rgba(0,0,0,0.9), 0 0 2px #091238',
                    }}
                  >
                    {curr.text}
                  </span>
                  {/* Sweeping gold karaoke fill */}
                  <span
                    aria-hidden="true"
                    className="block text-xl sm:text-2xl md:text-3xl font-extrabold tracking-wide text-[#FFD700] absolute inset-0"
                    style={{
                      fontFamily: 'Tahoma, "Segoe UI", sans-serif',
                      WebkitTextStroke: '2px #091238',
                      paintOrder: 'stroke fill',
                      clipPath: `inset(0 ${100 - sweepPct}% 0 0)`,
                    }}
                  >
                    {curr.text}
                  </span>
                </div>

                {next && (
                  <p
                    className="text-sm sm:text-lg font-bold text-white/90 mt-1 max-w-[90%]"
                    style={{
                      fontFamily: 'Tahoma, "Segoe UI", sans-serif',
                      WebkitTextStroke: '1.5px #091238',
                      paintOrder: 'stroke fill',
                      textShadow: '0 2px 6px rgba(0,0,0,0.85)',
                    }}
                  >
                    {next.text}
                  </p>
                )}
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
