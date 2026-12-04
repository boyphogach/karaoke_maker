'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Music,
  Sparkles,
} from 'lucide-react';
import { BackgroundPicker } from '@/components/BackgroundPicker';
import { API_BASE, startExport } from '@/lib/api';
import { toExportBackground, type BackgroundState } from '@/lib/background';
import type { LyricStyle } from '@/lib/lyricStyle';
import { toExportWatermark, type WatermarkStyle } from '@/lib/watermark';
import type { JobProgressEvent, LoadedVideo } from '@/types';

interface ExportPanelProps {
  video: LoadedVideo;
  semitones: number;
  tempo: number;
  trimStart: number;
  trimEnd: number;
  useVocalRemoved: boolean;
  lrcContent: string;
  aspectRatio: '16:9' | '9:16';
  onAspectRatioChange: (r: '16:9' | '9:16') => void;
  watermark: WatermarkStyle;
  background: BackgroundState;
  onBackgroundChange: (b: BackgroundState) => void;
  lyricStyle: LyricStyle;
  coverAudioFilename: string | null;
}

export function ExportPanel({
  video,
  semitones,
  tempo,
  trimStart,
  trimEnd,
  useVocalRemoved,
  lrcContent,
  aspectRatio,
  onAspectRatioChange,
  watermark,
  background,
  onBackgroundChange,
  lyricStyle,
  coverAudioFilename,
}: ExportPanelProps) {
  const [format, setFormat] = useState<'mp4' | 'mp3'>('mp4');
  const [normalizeLoudness, setNormalizeLoudness] = useState(true);
  const [includeCover, setIncludeCover] = useState(true);

  const [exportJob, setExportJob] = useState<JobProgressEvent | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const exportWatermark = toExportWatermark(watermark);

  const handleExport = async () => {
    setExportError(null);
    setExportJob(null);
    try {
      const { jobId } = await startExport({
        videoId: video.id,
        semitones,
        tempo,
        normalizeLoudness,
        trimStart: trimStart > 0 ? trimStart : undefined,
        trimEnd: trimEnd > trimStart && trimEnd < video.duration ? trimEnd : undefined,
        format,
        aspectRatio,
        watermark: exportWatermark,
        background: format === 'mp4' ? toExportBackground(background) : undefined,
        useVocalRemoved,
        lrcContent: lrcContent.trim() || undefined,
        lyricStyle,
        coverAudioFilename:
          includeCover && coverAudioFilename ? coverAudioFilename : undefined,
      });

      const es = new EventSource(`${API_BASE}/api/export/${jobId}/events`);
      es.onmessage = (e) => {
        const data = JSON.parse(e.data) as JobProgressEvent;
        setExportJob(data);
        if (data.status === 'done' || data.status === 'error') {
          es.close();
          if (data.status === 'error') {
            setExportError(data.error || data.message);
          }
        }
      };
      es.onerror = () => {
        es.close();
        setExportError('Mất kết nối theo dõi tiến độ xuất file');
      };
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Lỗi khi bắt đầu xuất file');
    }
  };

  const isExporting =
    exportJob?.status === 'queued' || exportJob?.status === 'processing';

  return (
    <div className="bg-[#1B1B30] border border-[#312E81] rounded-xl p-5 space-y-4 shadow-lg">
      <h3 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-[#22C55E]" />
        Xuất Video / Audio cho Kênh Cá Nhân
      </h3>

      {/* Format & Aspect Ratio */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-[#94A3B8] mb-1.5">Định dạng xuất</label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setFormat('mp4')}
              className={`h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                format === 'mp4'
                  ? 'bg-[#4338CA] border-[#4338CA] text-white'
                  : 'bg-[#0F0F23] border-[#312E81] text-[#94A3B8]'
              }`}
            >
              <Film className="w-4 h-4" />
              MP4 Video
            </button>
            <button
              type="button"
              onClick={() => setFormat('mp3')}
              className={`h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                format === 'mp3'
                  ? 'bg-[#4338CA] border-[#4338CA] text-white'
                  : 'bg-[#0F0F23] border-[#312E81] text-[#94A3B8]'
              }`}
            >
              <Music className="w-4 h-4" />
              MP3 Audio
            </button>
          </div>
        </div>

        {format === 'mp4' && (
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Khung hình</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onAspectRatioChange('16:9')}
                className={`h-10 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  aspectRatio === '16:9'
                    ? 'bg-[#4338CA] border-[#4338CA] text-white'
                    : 'bg-[#0F0F23] border-[#312E81] text-[#94A3B8]'
                }`}
              >
                16:9 YouTube
              </button>
              <button
                type="button"
                onClick={() => onAspectRatioChange('9:16')}
                className={`h-10 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  aspectRatio === '9:16'
                    ? 'bg-[#4338CA] border-[#4338CA] text-white'
                    : 'bg-[#0F0F23] border-[#312E81] text-[#94A3B8]'
                }`}
              >
                9:16 Shorts/TikTok
              </button>
            </div>
          </div>
        )}
      </div>

      {format === 'mp4' && (
        <BackgroundPicker value={background} onChange={onBackgroundChange} aspectRatio={aspectRatio} />
      )}

      {/* Watermark */}
      {format === 'mp4' && (
        <p className="text-xs text-[#94A3B8]">
          Watermark:{' '}
          <strong className="text-[#F8FAFC]">
            {exportWatermark
              ? [watermark.logo ? 'logo' : null, watermark.text.trim() || null].filter(Boolean).join(' + ')
              : 'đang tắt'}
          </strong>{' '}
          (chỉnh ở tab Watermark)
        </p>
      )}

      {/* Toggles */}
      <div className="space-y-2">
        <label className="flex items-center gap-2.5 text-xs text-[#F8FAFC] cursor-pointer">
          <input
            type="checkbox"
            checked={normalizeLoudness}
            onChange={(e) => setNormalizeLoudness(e.target.checked)}
            className="accent-[#22C55E] w-4 h-4"
          />
          <span>Chuẩn hoá âm lượng chuẩn YouTube (-14 LUFS)</span>
        </label>

        {coverAudioFilename && (
          <label className="flex items-center gap-2.5 text-xs text-[#22C55E] cursor-pointer">
            <input
              type="checkbox"
              checked={includeCover}
              onChange={(e) => setIncludeCover(e.target.checked)}
              className="accent-[#22C55E] w-4 h-4"
            />
            <span>Trộn kèm giọng hát Cover đã thu âm (có Echo)</span>
          </label>
        )}
      </div>

      {/* Export CTA */}
      <button
        type="button"
        onClick={handleExport}
        disabled={isExporting}
        className="w-full h-12 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-60 text-[#0F172A] font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#22C55E]/20 transition cursor-pointer"
      >
        {isExporting ? (
          <>
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>{exportJob?.message || 'Đang xử lý...'}</span>
          </>
        ) : (
          <>
            <Download className="w-5 h-5" />
            <span>
              Xuất {format.toUpperCase()} (Tone {semitones > 0 ? `+${semitones}` : semitones} st)
            </span>
          </>
        )}
      </button>

      {/* Progress Bar & Download */}
      {isExporting && exportJob && (
        <div className="space-y-1.5">
          <div className="w-full bg-[#0F0F23] rounded-full h-2.5 overflow-hidden">
            <div
              className="bg-[#22C55E] h-full transition-all duration-300"
              style={{ width: `${exportJob.progress}%` }}
            />
          </div>
          <p className="text-[11px] text-right text-[#94A3B8]">{exportJob.progress}%</p>
        </div>
      )}

      {exportError && (
        <p className="text-xs text-[#EF4444] bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-lg p-3">
          {exportError}
        </p>
      )}

      {exportJob?.status === 'done' && (
        <div className="p-3.5 rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#F8FAFC]">
            <CheckCircle2 className="w-5 h-5 text-[#22C55E] shrink-0" />
            <div>
              <p className="font-semibold">Xuất file thành công!</p>
              <p className="text-[#94A3B8] text-[11px] truncate max-w-[220px]">
                {exportJob.outputFilename}
              </p>
            </div>
          </div>
          <a
            href={`${API_BASE}/api/export/${exportJob.id}/download`}
            download
            className="h-10 px-4 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#0F172A] text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Download className="w-4 h-4" />
            Tải về
          </a>
        </div>
      )}
    </div>
  );
}
