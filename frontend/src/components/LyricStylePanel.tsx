'use client';

import { AlignCenter, AlignLeft, Bold, CaseUpper, Italic, Palette, RotateCcw, Shuffle } from 'lucide-react';
import { LyricLine } from '@/components/LyricLine';
import {
  DEFAULT_LYRIC_STYLE,
  LYRIC_FONTS,
  LYRIC_PRESETS,
  type LyricLayout,
  type LyricStyle,
} from '@/lib/lyricStyle';

interface LyricStylePanelProps {
  style: LyricStyle;
  onChange: (style: LyricStyle) => void;
}

const LAYOUTS: { value: LyricLayout; label: string; hint: string }[] = [
  { value: 'alternate', label: 'So le', hint: 'Dòng trên bên trái, dòng dưới bên phải' },
  { value: 'center', label: 'Giữa', hint: 'Cả hai dòng căn giữa' },
  { value: 'left', label: 'Trái', hint: 'Cả hai dòng căn trái' },
];

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 bg-[#1B1B30] border border-[#312E81]/60 rounded-lg px-2.5 py-2 cursor-pointer">
      <span className="text-[11px] text-[#94A3B8]">{label}</span>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        aria-label={label}
        className="w-7 h-7 rounded border border-[#312E81] bg-transparent cursor-pointer p-0"
      />
    </label>
  );
}

function Toggle({
  active,
  onClick,
  children,
  label,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className={`h-9 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition cursor-pointer ${
        active
          ? 'bg-[#4338CA] border-[#4338CA] text-white'
          : 'bg-[#1B1B30] border-[#312E81]/60 text-[#94A3B8] hover:text-[#F8FAFC]'
      }`}
    >
      {children}
    </button>
  );
}

const SAMPLE_LINES = ['Hát lên cho trọn đêm nay', 'Giai điệu này dành cho em'];

export function LyricStylePanel({ style, onChange }: LyricStylePanelProps) {
  const set = <K extends keyof LyricStyle>(key: K, value: LyricStyle[K]) =>
    onChange({ ...style, [key]: value });

  const sameAs = (a: LyricStyle, b: LyricStyle) => JSON.stringify(a) === JSON.stringify(b);

  const randomize = () => {
    const pick = <T,>(arr: readonly T[]) => arr[Math.floor(Math.random() * arr.length)];
    const base = pick(LYRIC_PRESETS).style;
    onChange({ ...base, fontFamily: pick(LYRIC_FONTS) });
  };

  const align = (slot: 'top' | 'bottom') =>
    style.layout === 'center'
      ? 'self-center'
      : style.layout === 'left'
      ? 'self-start'
      : slot === 'top'
      ? 'self-start'
      : 'self-end';

  return (
    <div className="bg-[#1B1B30] border border-[#312E81] rounded-xl p-5 space-y-5 shadow-lg">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
          <Palette className="w-4 h-4 text-[#22C55E]" />
          Tuỳ chỉnh chữ chạy (Lyrics)
        </h3>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={randomize}
            className="text-xs text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#27273B] hover:bg-[#312E81] transition cursor-pointer"
          >
            <Shuffle className="w-3.5 h-3.5" />
            Ngẫu nhiên
          </button>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_LYRIC_STYLE)}
            className="text-xs text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#27273B] hover:bg-[#312E81] transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Mặc định
          </button>
        </div>
      </div>

      {/* Live sample */}
      <div
        className="relative bg-gradient-to-br from-[#0b1020] to-[#1a1033] rounded-lg overflow-hidden p-4 [container-type:inline-size]"
        aria-label="Xem thử kiểu chữ"
      >
        <div className="flex flex-col gap-1.5">
          <LyricLine
            text={SAMPLE_LINES[0]}
            sweepPct={60}
            style={style}
            fontSize="6cqw"
            className={align('top')}
          />
          <LyricLine
            text={SAMPLE_LINES[1]}
            sweepPct={0}
            style={style}
            fontSize="6cqw"
            className={align('bottom')}
          />
        </div>
      </div>

      {/* Presets */}
      <div>
        <label className="block text-xs text-[#94A3B8] mb-1.5">Phong cách có sẵn</label>
        <div className="grid grid-cols-4 gap-2">
          {LYRIC_PRESETS.map((preset) => {
            const active = sameAs(style, preset.style);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange(preset.style)}
                aria-pressed={active}
                className={`rounded-lg border px-1 py-2 flex flex-col items-center gap-1 transition cursor-pointer ${
                  active
                    ? 'border-[#22C55E] bg-[#22C55E]/10'
                    : 'border-[#312E81]/60 bg-[#0F0F23] hover:border-[#4338CA]'
                }`}
              >
                <span
                  className="text-lg leading-none"
                  style={{
                    fontFamily: `"${preset.style.fontFamily}", Arial, sans-serif`,
                    fontWeight: preset.style.bold ? 800 : 400,
                    color: preset.style.activeColor,
                    WebkitTextStroke: `0.1em ${preset.style.outlineColor}`,
                    paintOrder: 'stroke fill',
                  }}
                >
                  Aa
                </span>
                <span className="text-[10px] text-[#94A3B8]">{preset.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Font */}
      <div>
        <label htmlFor="lyric-font" className="block text-xs text-[#94A3B8] mb-1.5">
          Font chữ
        </label>
        <select
          id="lyric-font"
          value={style.fontFamily}
          onChange={(e) => set('fontFamily', e.target.value)}
          className="w-full h-10 px-3 rounded-lg bg-[#0F0F23] border border-[#312E81] text-sm text-[#F8FAFC] cursor-pointer"
          style={{ fontFamily: `"${style.fontFamily}", Arial, sans-serif` }}
        >
          {LYRIC_FONTS.map((f) => (
            <option key={f} value={f} style={{ fontFamily: `"${f}", Arial, sans-serif` }}>
              {f}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-2 mt-2">
          <Toggle active={style.bold} onClick={() => set('bold', !style.bold)} label="In đậm">
            <Bold className="w-3.5 h-3.5" /> Đậm
          </Toggle>
          <Toggle active={style.italic} onClick={() => set('italic', !style.italic)} label="In nghiêng">
            <Italic className="w-3.5 h-3.5" /> Nghiêng
          </Toggle>
          <Toggle
            active={style.uppercase}
            onClick={() => set('uppercase', !style.uppercase)}
            label="Chữ in hoa"
          >
            <CaseUpper className="w-3.5 h-3.5" /> IN HOA
          </Toggle>
          <Toggle active={style.shadow} onClick={() => set('shadow', !style.shadow)} label="Đổ bóng">
            Đổ bóng
          </Toggle>
        </div>
      </div>

      {/* Colors */}
      <div>
        <label className="block text-xs text-[#94A3B8] mb-1.5">Màu sắc</label>
        <div className="grid grid-cols-3 gap-2">
          <ColorField label="Chưa hát" value={style.baseColor} onChange={(v) => set('baseColor', v)} />
          <ColorField label="Đang hát" value={style.activeColor} onChange={(v) => set('activeColor', v)} />
          <ColorField label="Viền" value={style.outlineColor} onChange={(v) => set('outlineColor', v)} />
        </div>
      </div>

      {/* Sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-[#0F0F23] border border-[#312E81]/60 rounded-lg p-3">
          <div className="flex justify-between text-xs mb-2">
            <span className="text-[#94A3B8]">Cỡ chữ</span>
            <span className="font-semibold text-[#F8FAFC]">{Math.round(style.sizeScale * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.7}
            max={1.4}
            step={0.05}
            value={style.sizeScale}
            onChange={(e) => set('sizeScale', Number(e.target.value))}
            aria-label="Cỡ chữ"
            className="w-full studio-slider"
          />
        </div>
        <div className="bg-[#0F0F23] border border-[#312E81]/60 rounded-lg p-3">
          <div className="flex justify-between text-xs mb-2">
            <span className="text-[#94A3B8]">Độ dày viền</span>
            <span className="font-semibold text-[#F8FAFC]">{Math.round(style.outlineScale * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={2}
            step={0.1}
            value={style.outlineScale}
            onChange={(e) => set('outlineScale', Number(e.target.value))}
            aria-label="Độ dày viền"
            className="w-full studio-slider"
          />
        </div>
        <div className="bg-[#0F0F23] border border-[#312E81]/60 rounded-lg p-3 sm:col-span-2">
          <div className="flex justify-between text-xs mb-2">
            <span className="text-[#94A3B8]">Nâng vị trí chữ lên</span>
            <span className="font-semibold text-[#F8FAFC]">{style.raise}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={25}
            step={1}
            value={style.raise}
            onChange={(e) => set('raise', Number(e.target.value))}
            aria-label="Nâng vị trí chữ"
            className="w-full studio-slider"
          />
        </div>
      </div>

      {/* Layout */}
      <div>
        <label className="block text-xs text-[#94A3B8] mb-1.5">Bố cục 2 dòng</label>
        <div className="grid grid-cols-3 gap-2">
          {LAYOUTS.map((l) => (
            <button
              key={l.value}
              type="button"
              title={l.hint}
              onClick={() => set('layout', l.value)}
              aria-pressed={style.layout === l.value}
              className={`h-10 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                style.layout === l.value
                  ? 'bg-[#4338CA] border-[#4338CA] text-white'
                  : 'bg-[#0F0F23] border-[#312E81] text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              {l.value === 'center' ? <AlignCenter className="w-3.5 h-3.5" /> : <AlignLeft className="w-3.5 h-3.5" />}
              {l.label}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-[#94A3B8]">
        Kiểu chữ này được dùng cho cả bản xem thử lẫn video MP4 xuất ra. Font chỉ gồm các font có sẵn trên Windows.
      </p>
    </div>
  );
}
