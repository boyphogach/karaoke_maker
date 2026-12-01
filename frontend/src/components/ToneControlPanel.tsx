'use client';

import { Minus, Plus, RotateCcw, Scissors, Sliders, Volume2 } from 'lucide-react';
import { formatTime } from '@/lib/music';

interface ToneControlPanelProps {
  semitones: number;
  onSemitonesChange: (val: number) => void;
  tempo: number;
  onTempoChange: (val: number) => void;
  volume: number;
  onVolumeChange: (val: number) => void;
  trimStart: number;
  trimEnd: number;
  duration: number;
  currentTime: number;
  onTrimChange: (start: number, end: number) => void;
}

const PRESETS = [
  { label: 'Nam trầm (-3)', value: -3 },
  { label: 'Hạ nhẹ (-1)', value: -1 },
  { label: 'Tone gốc (0)', value: 0 },
  { label: 'Tăng nhẹ (+1)', value: 1 },
  { label: 'Nữ cao (+2)', value: 2 },
];

export function ToneControlPanel({
  semitones,
  onSemitonesChange,
  tempo,
  onTempoChange,
  volume,
  onVolumeChange,
  trimStart,
  trimEnd,
  duration,
  currentTime,
  onTrimChange,
}: ToneControlPanelProps) {
  const clampSemitones = (v: number) => Math.max(-12, Math.min(12, Math.round(v * 2) / 2));

  return (
    <div className="bg-[#1B1B30] border border-[#312E81] rounded-xl p-5 space-y-5 shadow-lg">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#22C55E]" />
          Điều chỉnh Tone & Tốc độ
        </h3>
        <button
          type="button"
          onClick={() => {
            onSemitonesChange(0);
            onTempoChange(1);
          }}
          className="text-xs text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#27273B] hover:bg-[#312E81] transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset
        </button>
      </div>

      {/* Big Semitone Stepper */}
      <div className="bg-[#0F0F23] border border-[#312E81]/80 rounded-xl p-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSemitonesChange(clampSemitones(semitones - 1))}
            aria-label="Giảm 1 nửa cung"
            className="w-12 h-12 rounded-xl bg-[#27273B] hover:bg-[#4338CA] text-[#F8FAFC] flex items-center justify-center transition cursor-pointer"
          >
            <Minus className="w-5 h-5" />
          </button>

          <div className="text-center">
            <div className="text-3xl font-bold tracking-tight text-[#22C55E]">
              {semitones > 0 ? `+${semitones}` : semitones}
              <span className="text-sm font-normal text-[#94A3B8] ml-1.5">nửa cung</span>
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              {semitones === 0
                ? 'Đang ở tone gốc của video'
                : semitones < 0
                ? `Hạ ${Math.abs(semitones)} nửa cung (dễ hát nốt cao hơn)`
                : `Tăng ${semitones} nửa cung (sáng giọng hơn)`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onSemitonesChange(clampSemitones(semitones + 1))}
            aria-label="Tăng 1 nửa cung"
            className="w-12 h-12 rounded-xl bg-[#27273B] hover:bg-[#4338CA] text-[#F8FAFC] flex items-center justify-center transition cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4">
          <input
            type="range"
            min={-12}
            max={12}
            step={0.5}
            value={semitones}
            onChange={(e) => onSemitonesChange(Number(e.target.value))}
            aria-label="Thanh chỉnh semitones"
            className="w-full studio-slider"
          />
          <div className="flex justify-between text-[11px] text-[#94A3B8] mt-1.5">
            <span>-12 st</span>
            <span>-6 st</span>
            <span>0</span>
            <span>+6 st</span>
            <span>+12 st</span>
          </div>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap gap-1.5 mt-4">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onSemitonesChange(p.value)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                semitones === p.value
                  ? 'bg-[#22C55E] text-[#0F172A]'
                  : 'bg-[#27273B] text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#312E81]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tempo & Volume */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-[#0F0F23] border border-[#312E81]/60 rounded-lg p-3">
          <div className="flex justify-between text-xs mb-2">
            <span className="text-[#94A3B8]">Tốc độ (Tempo)</span>
            <span className="font-semibold text-[#F8FAFC]">{tempo.toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min={0.75}
            max={1.25}
            step={0.05}
            value={tempo}
            onChange={(e) => onTempoChange(Number(e.target.value))}
            aria-label="Tốc độ phát"
            className="w-full studio-slider"
          />
        </div>

        <div className="bg-[#0F0F23] border border-[#312E81]/60 rounded-lg p-3">
          <div className="flex justify-between text-xs mb-2">
            <span className="text-[#94A3B8] flex items-center gap-1">
              <Volume2 className="w-3.5 h-3.5" /> Âm lượng nghe thử
            </span>
            <span className="font-semibold text-[#F8FAFC]">{Math.round(volume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Âm lượng"
            className="w-full studio-slider"
          />
        </div>
      </div>

      {/* Trim Controls */}
      <div className="bg-[#0F0F23] border border-[#312E81]/60 rounded-lg p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-[#94A3B8] flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5 text-[#22C55E]" />
            Cắt đoạn khi xuất (Trim)
          </span>
          <span className="text-[11px] text-[#94A3B8]">
            Tổng: {formatTime(duration)}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between text-[11px] text-[#94A3B8] mb-1">
              <span>Bắt đầu (giây)</span>
              <button
                type="button"
                onClick={() => onTrimChange(Math.floor(currentTime), trimEnd)}
                className="text-[#22C55E] hover:underline cursor-pointer"
              >
                Lấy hiện tại
              </button>
            </div>
            <input
              type="number"
              min={0}
              max={Math.max(0, trimEnd - 1)}
              value={trimStart}
              onChange={(e) => onTrimChange(Math.max(0, Number(e.target.value)), trimEnd)}
              className="w-full h-9 px-2.5 rounded bg-[#1B1B30] border border-[#312E81] text-xs text-[#F8FAFC]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between text-[11px] text-[#94A3B8] mb-1">
              <span>Kết thúc (giây)</span>
              <button
                type="button"
                onClick={() => onTrimChange(trimStart, Math.ceil(currentTime))}
                className="text-[#22C55E] hover:underline cursor-pointer"
              >
                Lấy hiện tại
              </button>
            </div>
            <input
              type="number"
              min={trimStart}
              max={Math.ceil(duration || 9999)}
              value={trimEnd}
              onChange={(e) => onTrimChange(trimStart, Math.max(trimStart, Number(e.target.value)))}
              className="w-full h-9 px-2.5 rounded bg-[#1B1B30] border border-[#312E81] text-xs text-[#F8FAFC]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
