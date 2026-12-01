'use client';

import { useState } from 'react';
import { History, Link2, Loader2, Play, Sparkles } from 'lucide-react';
import type { SongHistoryItem } from '@/types';
import { formatTime } from '@/lib/music';

interface UrlInputBarProps {
  onLoadUrl: (url: string) => Promise<void>;
  isLoading: boolean;
  history: SongHistoryItem[];
  onSelectHistory: (item: SongHistoryItem) => void;
}

export function UrlInputBar({
  onLoadUrl,
  isLoading,
  history,
  onSelectHistory,
}: UrlInputBarProps) {
  const [url, setUrl] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || isLoading) return;
    await onLoadUrl(url.trim());
  };

  return (
    <div className="bg-[#1B1B30] border border-[#312E81] rounded-xl p-4 shadow-lg">
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Link2 className="w-5 h-5 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Dán link video karaoke hoặc MV YouTube (vd: https://www.youtube.com/watch?v=...)"
            aria-label="URL Video YouTube"
            className="w-full h-12 pl-11 pr-4 rounded-lg bg-[#0F0F23] border border-[#312E81] text-[#F8FAFC] placeholder-[#94A3B8]/60 focus:outline-none focus:ring-2 focus:ring-[#22C55E] focus:border-transparent transition"
          />
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={isLoading || !url.trim()}
            className="h-12 px-6 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 disabled:cursor-not-allowed text-[#0F172A] font-semibold flex items-center justify-center gap-2 transition cursor-pointer min-w-[140px]"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Đang tải...</span>
              </>
            ) : (
              <>
                <Play className="w-5 h-5 fill-current" />
                <span>Tải Video</span>
              </>
            )}
          </button>

          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              aria-label="Lịch sử bài hát"
              title="Lịch sử bài hát đã tải"
              className="h-12 px-4 rounded-lg bg-[#27273B] hover:bg-[#312E81] border border-[#312E81] text-[#F8FAFC] flex items-center gap-2 transition cursor-pointer"
            >
              <History className="w-5 h-5 text-[#94A3B8]" />
              <span className="hidden md:inline text-sm">Lịch sử ({history.length})</span>
            </button>
          )}
        </div>
      </form>

      {showHistory && history.length > 0 && (
        <div className="mt-4 pt-4 border-t border-[#312E81]/60">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#22C55E]" />
              Bài hát gần đây (tự nhớ tone cũ)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1">
            {history.map((item) => (
              <button
                key={item.videoId}
                type="button"
                onClick={() => {
                  setUrl(item.youtubeUrl);
                  setShowHistory(false);
                  onSelectHistory(item);
                }}
                className="flex items-center gap-3 p-2.5 rounded-lg bg-[#0F0F23] hover:bg-[#27273B] border border-[#312E81]/50 text-left transition cursor-pointer group"
              >
                <img
                  src={item.thumbnail}
                  alt={item.title}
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
