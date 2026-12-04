'use client';

import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, RotateCcw, Stamp, Trash2, Upload } from 'lucide-react';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { WatermarkOverlay } from '@/components/WatermarkOverlay';
import { logoUrl, uploadLogo } from '@/lib/api';
import { LYRIC_FONTS } from '@/lib/lyricStyle';
import {
  DEFAULT_LOGO_NAME,
  DEFAULT_WATERMARK,
  WATERMARK_PRESETS,
  applyWatermarkPreset,
  type WatermarkLayout,
  type WatermarkPosition,
  type WatermarkStyle,
} from '@/lib/watermark';

interface WatermarkPanelProps {
  style: WatermarkStyle;
  onChange: (style: WatermarkStyle) => void;
  aspectRatio: '16:9' | '9:16';
}

const POSITIONS: { value: WatermarkPosition; label: string }[] = [
  { value: 'top-left', label: 'Trên trái' },
  { value: 'top-right', label: 'Trên phải' },
  { value: 'bottom-left', label: 'Dưới trái' },
  { value: 'bottom-right', label: 'Dưới phải' },
];

const LAYOUTS: { value: WatermarkLayout; label: string }[] = [
  { value: 'side', label: 'Logo cạnh chữ' },
  { value: 'stack', label: 'Logo trên chữ' },
];

function Toggle({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-9 px-3 rounded-lg text-xs font-medium border transition cursor-pointer ${
        active
          ? 'bg-[#4338CA] border-[#4338CA] text-white'
          : 'bg-[#1B1B30] border-[#312E81]/60 text-[#94A3B8] hover:text-[#F8FAFC]'
      }`}
    >
      {label}
    </button>
  );
}

export function WatermarkPanel({ style, onChange, aspectRatio }: WatermarkPanelProps) {
  const set = <K extends keyof WatermarkStyle>(key: K, value: WatermarkStyle[K]) =>
    onChange({ ...style, [key]: value });

  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Picked file waiting in the crop dialog (object URL, revoked when closed)
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  useEffect(() => {
    return () => {
      if (cropSrc) URL.revokeObjectURL(cropSrc);
    };
  }, [cropSrc]);

  const handleFile = (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setUploadError(null);
    setCropSrc(URL.createObjectURL(file));
  };

  const handleCropped = async (blob: Blob) => {
    setUploading(true);
    try {
      const res = await uploadLogo(blob);
      onChange({ ...style, logo: { filename: res.filename, aspect: res.width / res.height } });
      setCropSrc(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Không tải được logo');
      setCropSrc(null);
    } finally {
      setUploading(false);
    }
  };

  const logoSrc = style.logo ? logoUrl(style.logo.filename) : null;
  const isPortrait = aspectRatio === '9:16';

  return (
    <div className="bg-[#1B1B30] border border-[#312E81] rounded-xl p-5 space-y-5 shadow-lg">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
          <Stamp className="w-4 h-4 text-[#22C55E]" />
          Watermark kênh
        </h3>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-[#F8FAFC] cursor-pointer">
            <input
              type="checkbox"
              checked={style.enabled}
              onChange={(e) => set('enabled', e.target.checked)}
              className="accent-[#22C55E] w-4 h-4"
            />
            Hiện watermark
          </label>
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_WATERMARK, logo: style.logo })}
            className="text-xs text-[#94A3B8] hover:text-[#F8FAFC] flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#27273B] hover:bg-[#312E81] transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Mặc định
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Preview */}
        <div className="space-y-3">
          <div
            className={`relative mx-auto w-full ${
              isPortrait ? 'max-w-[220px] aspect-[9/16]' : 'aspect-video'
            } rounded-lg overflow-hidden bg-gradient-to-br from-[#0b1020] via-[#1a1033] to-[#2b1650] [container-type:inline-size]`}
            aria-label="Xem thử watermark"
          >
            <WatermarkOverlay style={style} aspectRatio={aspectRatio} logoSrc={logoSrc} />
            {!style.enabled && (
              <span className="absolute inset-0 flex items-center justify-center text-xs text-[#94A3B8]">
                Watermark đang tắt
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#94A3B8] text-center">
            Khung xem thử theo tỉ lệ {aspectRatio}. Video xuất ra có vị trí và kích thước tương ứng.
          </p>
        </div>

        {/* Content */}
        <div className="space-y-4">
          <div>
            <label htmlFor="wm-text" className="block text-xs text-[#94A3B8] mb-1.5">
              Chữ (tên kênh)
            </label>
            <input
              id="wm-text"
              type="text"
              value={style.text}
              maxLength={60}
              onChange={(e) => set('text', e.target.value)}
              placeholder="@TenKenh"
              className="w-full h-10 px-3 rounded-lg bg-[#0F0F23] border border-[#312E81] text-sm text-[#F8FAFC] placeholder-[#94A3B8]/60 focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Logo kênh (hiện bên trái chữ)</label>
            <div className="flex items-center gap-3">
              <div
                className={`w-16 h-16 bg-[#0F0F23] border border-[#312E81] flex items-center justify-center overflow-hidden shrink-0 ${
                  style.logoShape === 'circle' ? 'rounded-full' : 'rounded-lg'
                }`}
              >
                {logoSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoSrc} alt="Logo hiện tại" className={`w-full h-full ${style.logoShape === 'circle' ? 'object-cover' : 'object-contain'}`} />
                ) : (
                  <ImageIcon className="w-6 h-6 text-[#94A3B8]/60" />
                )}
              </div>
              <div className="flex flex-col gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                  className="h-9 px-3 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {style.logo ? 'Chọn ảnh khác' : 'Tải logo lên'}
                </button>
                {style.logo?.filename !== DEFAULT_LOGO_NAME && (
                  <button
                    type="button"
                    onClick={() => set('logo', DEFAULT_WATERMARK.logo)}
                    className="h-8 px-3 rounded-lg bg-[#27273B] hover:bg-[#312E81] text-[#94A3B8] hover:text-[#F8FAFC] text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Dùng icon mặc định
                  </button>
                )}
                {style.logo && (
                  <button
                    type="button"
                    onClick={() => set('logo', null)}
                    className="h-8 px-3 rounded-lg bg-[#27273B] hover:bg-[#EF4444]/20 text-[#94A3B8] hover:text-[#EF4444] text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Gỡ logo
                  </button>
                )}
              </div>
            </div>
            {uploadError && <p className="text-xs text-[#EF4444] mt-1.5">{uploadError}</p>}
            <div className="flex gap-2 mt-2">
              <Toggle active={style.logoShape === 'circle'} onClick={() => set('logoShape', 'circle')} label="Logo tròn" />
              <Toggle active={style.logoShape === 'square'} onClick={() => set('logoShape', 'square')} label="Giữ nguyên khung" />
            </div>
            <p className="text-[11px] text-[#94A3B8] mt-1.5">PNG, JPG hoặc WebP, tối đa 5MB. Sau khi chọn ảnh có thể cắt, xoay, chỉnh sáng.</p>
          </div>
        </div>
      </div>

      {/* Presets */}
      <div>
        <label className="block text-xs text-[#94A3B8] mb-1.5">Phong cách có sẵn</label>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {WATERMARK_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(applyWatermarkPreset(style, preset))}
              className="h-10 rounded-lg border border-[#312E81]/60 bg-[#0F0F23] hover:border-[#4338CA] text-xs text-[#F8FAFC] transition cursor-pointer"
              style={{
                fontFamily: `"${preset.patch.fontFamily ?? DEFAULT_WATERMARK.fontFamily}", Arial, sans-serif`,
                color: preset.patch.textColor ?? DEFAULT_WATERMARK.textColor,
                fontWeight: preset.patch.bold === false ? 400 : 700,
              }}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Position + layout */}
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Vị trí</label>
            <div className="grid grid-cols-2 gap-2">
              {POSITIONS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => set('position', p.value)}
                  aria-pressed={style.position === p.value}
                  className={`h-9 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    style.position === p.value
                      ? 'bg-[#4338CA] border-[#4338CA] text-white'
                      : 'bg-[#0F0F23] border-[#312E81] text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Bố cục logo và chữ</label>
            <div className="grid grid-cols-2 gap-2">
              {LAYOUTS.map((l) => (
                <button
                  key={l.value}
                  type="button"
                  onClick={() => set('layout', l.value)}
                  aria-pressed={style.layout === l.value}
                  className={`h-9 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    style.layout === l.value
                      ? 'bg-[#4338CA] border-[#4338CA] text-white'
                      : 'bg-[#0F0F23] border-[#312E81] text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Font + color */}
        <div className="space-y-4">
          <div>
            <label htmlFor="wm-font" className="block text-xs text-[#94A3B8] mb-1.5">
              Font chữ
            </label>
            <select
              id="wm-font"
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 bg-[#0F0F23] border border-[#312E81]/60 rounded-lg px-2.5 h-9 cursor-pointer">
              <span className="text-[11px] text-[#94A3B8]">Màu chữ</span>
              <input
                type="color"
                value={style.textColor}
                onChange={(e) => set('textColor', e.target.value.toUpperCase())}
                aria-label="Màu chữ"
                className="w-6 h-6 rounded border border-[#312E81] bg-transparent cursor-pointer p-0"
              />
            </label>
            <Toggle active={style.bold} onClick={() => set('bold', !style.bold)} label="Đậm" />
            <Toggle active={style.shadow} onClick={() => set('shadow', !style.shadow)} label="Đổ bóng" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-[#0F0F23] border border-[#312E81]/60 rounded-lg p-3">
          <div className="flex justify-between text-xs mb-2">
            <span className="text-[#94A3B8]">Độ đậm / trong suốt</span>
            <span className="font-semibold text-[#F8FAFC]">{Math.round(style.opacity * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.2}
            max={1}
            step={0.05}
            value={style.opacity}
            onChange={(e) => set('opacity', Number(e.target.value))}
            aria-label="Độ trong suốt watermark"
            className="w-full studio-slider"
          />
        </div>
        <div className="bg-[#0F0F23] border border-[#312E81]/60 rounded-lg p-3">
          <div className="flex justify-between text-xs mb-2">
            <span className="text-[#94A3B8]">Kích thước</span>
            <span className="font-semibold text-[#F8FAFC]">{Math.round(style.sizeScale * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.6}
            max={2}
            step={0.05}
            value={style.sizeScale}
            onChange={(e) => set('sizeScale', Number(e.target.value))}
            aria-label="Kích thước watermark"
            className="w-full studio-slider"
          />
        </div>
      </div>
      {cropSrc && (
        <ImageCropDialog
          src={cropSrc}
          title="Cắt logo kênh"
          aspect={1}
          output={{ width: 512, height: 512 }}
          circleGuide={style.logoShape === 'circle'}
          keepAlpha
          onCancel={() => setCropSrc(null)}
          onConfirm={handleCropped}
        />
      )}
    </div>
  );
}
