'use client';

import { CheckCircle2, Disc, Mic, MicOff, Save, Sparkles, Square, Trash2, Wand2 } from 'lucide-react';
import { useVocalDetector } from '@/hooks/useVocalDetector';
import { DetectedKey, suggestSemitonesForVoice } from '@/lib/music';
import type { VocalProfile } from '@/types';

interface MicPitchDetectorProps {
  detectedKey: DetectedKey | null;
  savedProfile: VocalProfile | null;
  onSaveProfile: (profile: Omit<VocalProfile, 'updatedAt'>) => Promise<void>;
  onApplySuggestedTone: (semitones: number) => void;
  coverRecorder: {
    isRecording: boolean;
    isUploading: boolean;
    recordedBlobUrl: string | null;
    uploadedFilename: string | null;
    error: string | null;
    startRecording: () => Promise<void>;
    stopRecording: () => void;
    clearRecording: () => void;
  };
}

export function MicPitchDetector({
  detectedKey,
  savedProfile,
  onSaveProfile,
  onApplySuggestedTone,
  coverRecorder,
}: MicPitchDetectorProps) {
  const {
    isListening,
    currentNote,
    currentFreq,
    clarity,
    result,
    error,
    startListening,
    stopListening,
  } = useVocalDetector();

  const activeCenterFreq = result?.centerFreq ?? savedProfile?.centerFreq ?? null;
  const suggestedSemitones =
    activeCenterFreq && detectedKey
      ? suggestSemitonesForVoice(activeCenterFreq, detectedKey.keyIndex)
      : null;

  return (
    <div className="bg-[#1B1B30] border border-[#312E81] rounded-xl p-5 space-y-5 shadow-lg">
      {/* Section 1: Vocal Pitch Detection */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
            <Mic className="w-4 h-4 text-[#22C55E]" />
            Dò tông giọng qua Mic
          </h3>
          {savedProfile && !result && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#4338CA]/30 text-[#E0E7FF] border border-[#4338CA]/60">
              Profile: {savedProfile.centerNote} ({savedProfile.minNote}–{savedProfile.maxNote})
            </span>
          )}
        </div>

        <p className="text-xs text-[#94A3B8] mb-3">
          Bật Mic và hát/ngân thử 5–10 giây ở quãng giọng thoải mái nhất để app tự tính mức tone phù hợp với bài hát.
        </p>

        <div className="bg-[#0F0F23] border border-[#312E81]/70 rounded-xl p-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs text-[#94A3B8]">Nốt đang hát</div>
              <div className="text-3xl font-bold text-[#22C55E] mt-0.5">
                {isListening ? currentNote : result ? result.centerNote : '--'}
                <span className="text-xs font-normal text-[#94A3B8] ml-2">
                  {isListening && currentFreq > 0
                    ? `${currentFreq} Hz (${clarity}%)`
                    : result
                    ? `${result.centerFreq} Hz`
                    : ''}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={isListening ? stopListening : startListening}
              className={`h-11 px-4 rounded-lg font-semibold text-sm flex items-center gap-2 transition cursor-pointer ${
                isListening
                  ? 'bg-[#EF4444] hover:bg-[#DC2626] text-white animate-pulse'
                  : 'bg-[#4338CA] hover:bg-[#3730A3] text-white'
              }`}
            >
              {isListening ? (
                <>
                  <MicOff className="w-4 h-4" />
                  Dừng & Phân tích
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  Thử giọng Mic
                </>
              )}
            </button>
          </div>

          {error && <p className="text-xs text-[#EF4444] mt-2">{error}</p>}

          {result && (
            <div className="mt-3 pt-3 border-t border-[#312E81]/60 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#F8FAFC]">
                  Quãng giọng: <strong>{result.minNote} – {result.maxNote}</strong> ({result.rangeLabel})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onSaveProfile({
                      name: 'Giọng của tôi',
                      minNote: result.minNote,
                      maxNote: result.maxNote,
                      centerNote: result.centerNote,
                      centerFreq: result.centerFreq,
                    })
                  }
                  className="px-2.5 py-1 rounded bg-[#27273B] hover:bg-[#312E81] text-[#22C55E] flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Lưu Profile giọng
                </button>
              </div>
            </div>
          )}

          {suggestedSemitones !== null && detectedKey && (
            <div className="mt-3 p-3 rounded-lg bg-[#22C55E]/10 border border-[#22C55E]/40 flex items-center justify-between gap-3">
              <div className="text-xs text-[#F8FAFC]">
                <span className="flex items-center gap-1 font-semibold text-[#22C55E]">
                  <Wand2 className="w-3.5 h-3.5" />
                  Gợi ý khớp giọng: {suggestedSemitones > 0 ? `+${suggestedSemitones}` : suggestedSemitones} nửa cung
                </span>
                <span className="text-[#94A3B8]">
                  Bài gốc: {detectedKey.label} • Giọng bạn: {result?.centerNote || savedProfile?.centerNote}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onApplySuggestedTone(suggestedSemitones)}
                className="px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-[#0F172A] text-xs font-semibold shrink-0 cursor-pointer"
              >
                Áp dụng
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Section 2: Cover Mode Mic Recording */}
      <div className="pt-4 border-t border-[#312E81]/60">
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-sm font-semibold text-[#F8FAFC] flex items-center gap-2">
            <Disc className="w-4 h-4 text-[#4338CA]" />
            Thu âm hát Cover (Mix vào MP4)
          </h4>
          {coverRecorder.uploadedFilename && (
            <span className="text-[11px] text-[#22C55E] flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Đã sẵn sàng mix
            </span>
          )}
        </div>
        <p className="text-xs text-[#94A3B8] mb-3">
          Đeo tai nghe, bấm Phát video và bấm Thu âm để ghi lại giọng hát của bạn (tự động thêm Echo nhẹ khi xuất MP4).
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={
              coverRecorder.isRecording
                ? coverRecorder.stopRecording
                : coverRecorder.startRecording
            }
            className={`h-10 px-4 rounded-lg text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              coverRecorder.isRecording
                ? 'bg-[#EF4444] text-white animate-pulse'
                : 'bg-[#27273B] hover:bg-[#312E81] text-[#F8FAFC] border border-[#312E81]'
            }`}
          >
            {coverRecorder.isRecording ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                Dừng thu âm
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-[#22C55E]" />
                Bắt đầu thu Cover
              </>
            )}
          </button>

          {coverRecorder.recordedBlobUrl && (
            <>
              <audio
                src={coverRecorder.recordedBlobUrl}
                controls
                className="h-9 max-w-[200px]"
              />
              <button
                type="button"
                onClick={coverRecorder.clearRecording}
                aria-label="Xoá bản thu âm"
                className="h-9 px-2.5 rounded-lg bg-[#27273B] hover:bg-[#EF4444]/20 text-[#94A3B8] hover:text-[#EF4444] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
        {coverRecorder.isUploading && (
          <p className="text-xs text-[#94A3B8] mt-2">Đang tải bản thu lên server...</p>
        )}
        {coverRecorder.error && (
          <p className="text-xs text-[#EF4444] mt-2">{coverRecorder.error}</p>
        )}
      </div>
    </div>
  );
}
