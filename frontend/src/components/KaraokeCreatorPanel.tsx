'use client';

import { useState } from 'react';
import {
  FileText,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { API_BASE, searchLyrics, startLyricsTranscription, startVocalSeparation } from '@/lib/api';
import type { JobProgressEvent, LoadedVideo, LrclibResult } from '@/types';

interface KaraokeCreatorPanelProps {
  video: LoadedVideo;
  demucsAvailable: boolean;
  audioSeparatorAvailable: boolean;
  whisperAvailable: boolean;
  useVocalRemoved: boolean;
  onToggleVocalRemoved: (val: boolean) => void;
  onBeatReady: () => void;
  lrcContent: string;
  onLrcChange: (lrc: string) => void;
}

export function KaraokeCreatorPanel({
  video,
  demucsAvailable,
  audioSeparatorAvailable,
  whisperAvailable,
  useVocalRemoved,
  onToggleVocalRemoved,
  onBeatReady,
  lrcContent,
  onLrcChange,
}: KaraokeCreatorPanelProps) {
  const [stemEngine, setStemEngine] = useState<'demucs' | 'mdx'>('demucs');
  const [stemJob, setStemJob] = useState<JobProgressEvent | null>(null);
  const [stemError, setStemError] = useState<string | null>(null);

  const [transcribeLang, setTranscribeLang] = useState<'vi' | 'en' | 'auto'>('vi');
  const [transcribeModel, setTranscribeModel] = useState<'small' | 'medium' | 'turbo'>('small');
  const [promptHint, setPromptHint] = useState('');
  const [transcribeJob, setTranscribeJob] = useState<JobProgressEvent | null>(null);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);

  const [lyricQuery, setLyricQuery] = useState(video.title);
  const [lyricResults, setLyricResults] = useState<LrclibResult[]>([]);
  const [searchingLyrics, setSearchingLyrics] = useState(false);
  const [lyricError, setLyricError] = useState<string | null>(null);

  const handleSeparateVocals = async (force = false) => {
    setStemError(null);
    setStemJob(null);
    try {
      const { jobId } = await startVocalSeparation(video.id, stemEngine, force);
      const es = new EventSource(`${API_BASE}/api/videos/separate/${jobId}/events`);
      es.onmessage = (e) => {
        const data = JSON.parse(e.data) as JobProgressEvent;
        setStemJob(data);
        if (data.status === 'done') {
          es.close();
          onBeatReady();
          onToggleVocalRemoved(true);
        } else if (data.status === 'error') {
          es.close();
          setStemError(data.error || data.message);
        }
      };
      es.onerror = () => {
        es.close();
        setStemError('Mất kết nối theo dõi tiến độ tách giọng');
      };
    } catch (err) {
      setStemError(err instanceof Error ? err.message : 'Lỗi tách giọng AI');
    }
  };

  const handleSearchLyrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lyricQuery.trim()) return;
    setSearchingLyrics(true);
    setLyricError(null);
    try {
      const results = await searchLyrics(lyricQuery);
      setLyricResults(results);
      if (results.length === 0) {
        setLyricError('Không tìm thấy lời đồng bộ (.lrc) phù hợp. Bạn có thể dán file .lrc thủ công.');
      }
    } catch (err) {
      setLyricError(err instanceof Error ? err.message : 'Lỗi tìm kiếm lời bài hát');
    } finally {
      setSearchingLyrics(false);
    }
  };

  const handleUploadLrc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onLrcChange(text);
  };

  const handleAutoTranscribe = async () => {
    setTranscribeError(null);
    setTranscribeJob(null);
    try {
      const { jobId } = await startLyricsTranscription(
        video.id,
        transcribeLang,
        transcribeModel,
        promptHint
      );
      const es = new EventSource(`${API_BASE}/api/videos/transcribe/${jobId}/events`);
      es.onmessage = (e) => {
        const data = JSON.parse(e.data) as JobProgressEvent;
        setTranscribeJob(data);
        if (data.status === 'done') {
          es.close();
          if (data.lrcContent) {
            onLrcChange(data.lrcContent);
          }
        } else if (data.status === 'error') {
          es.close();
          setTranscribeError(data.error || data.message);
        }
      };
      es.onerror = () => {
        es.close();
        setTranscribeError('Mất kết nối theo dõi tiến độ tạo lời AI');
      };
    } catch (err) {
      setTranscribeError(err instanceof Error ? err.message : 'Lỗi tạo lời AI');
    }
  };

  const isSeparating =
    stemJob?.status === 'queued' || stemJob?.status === 'processing';
  const isTranscribing =
    transcribeJob?.status === 'queued' || transcribeJob?.status === 'processing';

  return (
    <div className="bg-[#1B1B30] border border-[#312E81] rounded-xl p-5 space-y-5 shadow-lg">
      {/* AI Vocal Removal */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-[#22C55E]" />
            Tạo Beat Karaoke (Tách giọng AI)
          </h3>
          {video.hasVocalRemoved && (
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={useVocalRemoved}
                onChange={(e) => onToggleVocalRemoved(e.target.checked)}
                className="accent-[#22C55E] w-4 h-4"
              />
              <span className="text-[#22C55E] font-medium">Dùng bản Beat AI</span>
            </label>
          )}
        </div>

        <p className="text-xs text-[#94A3B8] mb-3">
          Nếu video là MV hoặc Lyric Video còn giọng ca sĩ, chọn AI tách bỏ giọng hát và giữ lại nhạc beat.
        </p>

        <div className="mb-3">
          <label className="block text-[11px] text-[#94A3B8] mb-1">
            Bộ tách giọng AI (Engine)
          </label>
          <select
            value={stemEngine}
            onChange={(e) => setStemEngine(e.target.value as 'demucs' | 'mdx')}
            aria-label="Chọn bộ tách giọng AI"
            className="w-full h-9 px-2.5 rounded-lg bg-[#0F0F23] border border-[#312E81] text-xs text-[#F8FAFC]"
          >
            <option value="demucs">Demucs (htdemucs — Ổn định, cân bằng nhạc cụ)</option>
            <option value="mdx">UVR / MDX-Net (audio-separator — Liveshow sạch hơn)</option>
          </select>
        </div>

        {(() => {
          const engineReady =
            stemEngine === 'mdx' ? audioSeparatorAvailable : demucsAvailable;

          if (!video.hasVocalRemoved) {
            return (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleSeparateVocals(false)}
                  disabled={isSeparating || !engineReady}
                  className="w-full h-11 px-4 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {isSeparating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{stemJob?.message || 'Đang tách giọng...'}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {stemEngine === 'mdx'
                          ? 'Tách giọng bằng UVR / MDX-Net'
                          : 'Tách giọng bằng AI (Demucs)'}
                      </span>
                    </>
                  )}
                </button>

                {!engineReady && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5">
                    {stemEngine === 'mdx' ? (
                      <>
                        Máy chưa cài <code>audio-separator</code>. Chạy: <code>pip install &quot;audio-separator[cpu]&quot;</code>
                      </>
                    ) : (
                      <>
                        Máy chưa cài <code>demucs</code>. Chạy: <code>pip install demucs soundfile</code>
                      </>
                    )}
                  </p>
                )}

                {isSeparating && stemJob && (
                  <div className="w-full bg-[#0F0F23] rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-[#22C55E] h-full transition-all duration-300"
                      style={{ width: `${stemJob.progress}%` }}
                    />
                  </div>
                )}

                {stemError && <p className="text-xs text-[#EF4444]">{stemError}</p>}
              </div>
            );
          }

          return (
            <div className="space-y-2">
              <div className="p-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/40 text-xs text-[#F8FAFC] flex items-center justify-between gap-2">
                <span>
                  Đã có bản Beat AI! Bật <strong>Dùng bản Beat AI</strong> ở trên để nghe thử &amp; xuất MP4.
                </span>
                <button
                  type="button"
                  onClick={() => handleSeparateVocals(true)}
                  disabled={isSeparating || !engineReady}
                  className="px-2.5 py-1.5 rounded bg-[#27273B] hover:bg-[#312E81] text-[#F8FAFC] text-[11px] shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isSeparating ? 'Đang tách...' : 'Tách lại'}
                </button>
              </div>
              {isSeparating && stemJob && (
                <div className="w-full bg-[#0F0F23] rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-[#22C55E] h-full transition-all duration-300"
                    style={{ width: `${stemJob.progress}%` }}
                  />
                </div>
              )}
              {stemError && <p className="text-xs text-[#EF4444]">{stemError}</p>}
            </div>
          );
        })()}
      </div>

      {/* Synced Lyrics (.lrc) */}
      <div className="pt-4 border-t border-[#312E81]/60 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-[#F8FAFC] flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#4338CA]" />
            Chữ chạy Karaoke (.LRC) cho MV chưa có chữ
          </h4>
          <div className="flex items-center gap-2">
            <label className="text-xs text-[#22C55E] hover:underline flex items-center gap-1 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Nạp .lrc
              <input
                type="file"
                accept=".lrc,.txt"
                onChange={handleUploadLrc}
                className="hidden"
              />
            </label>
            {lrcContent && (
              <button
                type="button"
                onClick={() => onLrcChange('')}
                className="text-xs text-[#EF4444] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Xoá
              </button>
            )}
          </div>
        </div>

        {/* AI Auto-Transcribe Lyrics (Whisper) */}
        <div className="p-3 rounded-lg bg-[#0F0F23] border border-[#312E81]/70 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#F8FAFC]">
              AI tự nghe giọng hát & tạo lời (.LRC)
            </span>
            <div className="flex items-center gap-1.5">
              <select
                value={transcribeModel}
                onChange={(e) => setTranscribeModel(e.target.value as 'small' | 'medium' | 'turbo')}
                aria-label="Độ chính xác Whisper"
                className="h-8 px-2 rounded bg-[#1B1B30] border border-[#312E81] text-xs text-[#F8FAFC]"
              >
                <option value="small">Nhẹ &amp; Nhanh (small - khuyên dùng)</option>
                <option value="medium">Chuẩn cao (medium - cần nhiều RAM)</option>
                <option value="turbo">Tốt nhất (turbo - cần &gt;6GB RAM)</option>
              </select>
              <select
                value={transcribeLang}
                onChange={(e) => setTranscribeLang(e.target.value as 'vi' | 'en' | 'auto')}
                aria-label="Ngôn ngữ bài hát"
                className="h-8 px-2 rounded bg-[#1B1B30] border border-[#312E81] text-xs text-[#F8FAFC]"
              >
                <option value="vi">Tiếng Việt</option>
                <option value="en">Tiếng Anh</option>
                <option value="auto">Tự động</option>
              </select>
            </div>
          </div>

          <textarea
            rows={4}
            value={promptHint}
            onChange={(e) => setPromptHint(e.target.value)}
            placeholder="Dán lời bài hát chuẩn vào đây (mỗi câu 1 dòng). Nếu có lời chuẩn, AI sẽ giữ nguyên 100% lời của bạn và chỉ căn timestamp theo giây!"
            className="w-full p-2.5 rounded bg-[#1B1B30] border border-[#312E81]/80 text-[11px] text-[#F8FAFC] placeholder-[#94A3B8]/50"
          />

          <button
            type="button"
            onClick={handleAutoTranscribe}
            disabled={isTranscribing || !whisperAvailable}
            className="w-full h-9 px-3 rounded-lg bg-[#22C55E]/15 hover:bg-[#22C55E]/25 border border-[#22C55E]/50 disabled:opacity-50 text-[#22C55E] text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            {isTranscribing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{transcribeJob?.message || 'AI đang nghe lời...'}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {promptHint.trim().includes('\n')
                    ? 'Căn chuẩn .LRC theo lời bài hát đã dán'
                    : video.hasVocalRemoved
                    ? 'Tự tạo .LRC từ giọng hát đã tách (Chuẩn nhất)'
                    : 'Tự tạo .LRC từ video gốc (Whisper AI)'}
                </span>
              </>
            )}
          </button>

          {!whisperAvailable && (
            <p className="text-[11px] text-amber-300">
              Chưa cài <code>openai-whisper</code>. Chạy: <code>pip install openai-whisper</code>
            </p>
          )}
          {transcribeError && (
            <p className="text-xs text-[#EF4444]">{transcribeError}</p>
          )}
        </div>

        <form onSubmit={handleSearchLyrics} className="flex gap-2">
          <input
            type="text"
            value={lyricQuery}
            onChange={(e) => setLyricQuery(e.target.value)}
            placeholder="Tên bài hát để tìm lời đồng bộ..."
            className="flex-1 h-9 px-3 rounded-lg bg-[#0F0F23] border border-[#312E81] text-xs text-[#F8FAFC]"
          />
          <button
            type="submit"
            disabled={searchingLyrics}
            className="h-9 px-3 rounded-lg bg-[#27273B] hover:bg-[#312E81] text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer"
          >
            {searchingLyrics ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            Tìm lời
          </button>
        </form>

        {lyricError && <p className="text-xs text-[#94A3B8]">{lyricError}</p>}

        {lyricResults.length > 0 && (
          <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
            {lyricResults.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.syncedLyrics) {
                    onLrcChange(item.syncedLyrics);
                    setLyricResults([]);
                  }
                }}
                className="w-full text-left p-2 rounded-lg bg-[#0F0F23] hover:bg-[#27273B] border border-[#312E81]/50 text-xs flex items-center justify-between cursor-pointer"
              >
                <span className="truncate text-[#F8FAFC]">
                  {item.trackName} — <span className="text-[#94A3B8]">{item.artistName}</span>
                </span>
                <span className="text-[#22C55E] text-[11px] shrink-0 ml-2">Chọn</span>
              </button>
            ))}
          </div>
        )}

        <textarea
          rows={3}
          value={lrcContent}
          onChange={(e) => onLrcChange(e.target.value)}
          placeholder="Dán nội dung .lrc (vd: [00:12.50] Dòng lời bài hát...) để hiển thị phụ đề karaoke khi phát & xuất MP4"
          className="w-full p-2.5 rounded-lg bg-[#0F0F23] border border-[#312E81] text-xs text-[#F8FAFC] placeholder-[#94A3B8]/50 font-mono"
        />
      </div>
    </div>
  );
}
