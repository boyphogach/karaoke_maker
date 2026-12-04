'use client';

import { useEffect, useRef, useState } from 'react';
import { History, Link2, Loader2, Play, Sparkles } from 'lucide-react';
import type { SongHistoryItem } from '@/types';
import { formatTime } from '@/lib/music';
import { useI18n } from '@/lib/i18n';

interface UrlInputBarProps {
  onLoadUrl: (url: string) => Promise<void>;
  isLoading: boolean;
  history: SongHistoryItem[];
  onSelectHistory: (item: SongHistoryItem) => void;
}

/** Compact URL box for the page header: URL field, load button and a history dropdown. */
export function UrlInputBar({
  onLoadUrl,
  isLoading,
  history,
  onSelectHistory,
}: UrlInputBarProps) {
  const { tr } = useI18n();
  const [url, setUrl] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Close the history dropdown on outside click or Escape
  useEffect(() => {
    if (!showHistory) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setShowHistory(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowHistory(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showHistory]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || isLoading) return;
    await onLoadUrl(url.trim());
  };

  return (
    <div ref={rootRef} className="relative">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <div className="relative w-52 sm:w-64 lg:w-80">
          <Link2 className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={tr('Dán link YouTube...', 'Paste YouTube URL...')}
            aria-label={tr('URL Video YouTube', 'YouTube Video URL')}
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0F0F23] border border-[#312E81] text-sm text-[#F8FAFC] placeholder-[#94A3B8]/60 focus:outline-none focus:ring-2 focus:ring-[#22C55E] focus:border-transparent transition"
          />
        </div>

        <button
          type="submit"
          disabled={isLoading || !url.trim()}
          className="h-9 px-3.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 disabled:cursor-not-allowed text-[#0F172A] text-sm font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span className="hidden sm:inline">{tr('Đang tải...', 'Loading...')}</span>
            </>
          ) : (
            <>
              <Play className="w-4 h-4 fill-current" />
              <span className="hidden sm:inline">{tr('Tải Video', 'Load Video')}</span>
            </>
          )}
        </button>

        {history.length > 0 && (
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-label={tr('Lịch sử bài hát', 'Song history')}
            aria-expanded={showHistory}
            title={tr('Lịch sử bài hát đã tải', 'Loaded song history')}
            className="h-9 px-3 rounded-lg bg-[#27273B] hover:bg-[#312E81] border border-[#312E81] text-[#F8FAFC] text-sm flex items-center gap-1.5 transition cursor-pointer"
          >
            <History className="w-4 h-4 text-[#94A3B8]" />
            <span className="hidden md:inline">Lịch sử ({history.length})</span>
          </button>
        )}
      </form>

      {showHistory && history.length > 0 && (
        <div className="absolute right-0 top-full mt-2 w-[min(34rem,calc(100vw-2rem))] bg-[#1B1B30] border border-[#312E81] rounded-xl p-3 shadow-2xl z-40">
          <div className="flex items-center mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#22C55E]" />
              Bài hát gần đây (tự nhớ tone cũ)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
            {history.map((item) => (
              <button
                key={item.videoId}
                type="button"
                onClick={() => {
                  setUrl(item.youtubeUrl);
                  setShowHistory(false);
                  onSelectHistory(item);
                }}
                className="flex items-center gap-3 p-2 rounded-lg bg-[#0F0F23] hover:bg-[#27273B] border border-[#312E81]/50 text-left transition cursor-pointer group"
              >
                <img
                  src={item.thumbnail}
                  alt=""
                  className="w-16 h-10 object-cover rounded shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#F8FAFC] truncate group-hover:text-[#22C55E] transition">
                    {item.title}
                  </p>
                  <p className="text-[11px] text-[#94A3B8] flex items-center gap-2 mt-0.5">
                    <span>{formatTime(item.duration)}</span>
                    <span>•</span>
                    <span className="text-[#22C55E]">
                      Tone {item.lastSemitones > 0 ? `+${item.lastSemitones}` : item.lastSemitones} st
                    </span>
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
