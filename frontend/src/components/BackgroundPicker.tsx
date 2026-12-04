'use client';

import { useEffect, useRef, useState } from 'react';
import { Crop, ImageIcon, Loader2, Upload, Video } from 'lucide-react';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { backgroundUrl, uploadBackground } from '@/lib/api';
import {
  BACKGROUND_OUTPUT,
  type BackgroundRatio,
  type BackgroundState,
} from '@/lib/background';

interface BackgroundPickerProps {
  value: BackgroundState;
  onChange: (value: BackgroundState) => void;
  aspectRatio: BackgroundRatio;
}

/** Choose between the original video picture and a still image (cropped to the export frame). */
export function BackgroundPicker({ value, onChange, aspectRatio }: BackgroundPickerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [cropIsNew, setCropIsNew] = useState(false); // true: a fresh pick (its URL becomes the re-crop source)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Revoke the object URL of a pick that was cancelled or replaced
  const keepUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = keepUrls.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const image = value.image;
  const mismatch = image !== null && image.ratio !== aspectRatio;
  const output = BACKGROUND_OUTPUT[aspectRatio];

  const handleFile = (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setError(null);
    const url = URL.createObjectURL(file);
    keepUrls.current.add(url);
    setCropIsNew(true);
    setCropSrc(url);
  };

  const handleCropped = async (blob: Blob) => {
    if (!cropSrc) return;
    setBusy(true);
    try {
      const res = await uploadBackground(blob);
      onChange({
        mode: 'image',
        image: { filename: res.filename, ratio: aspectRatio, originalUrl: cropSrc },
      });
      setCropSrc(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được ảnh');
      setCropSrc(null);
    } finally {
      setBusy(false);
    }
  };

  const modeBtn = (mode: 'video' | 'image', label: string, Icon: typeof Video) => (
    <button
      type="button"
      aria-pressed={value.mode === mode}
      onClick={() => onChange({ ...value, mode })}
      className={`h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
        value.mode === mode
          ? 'bg-[#4338CA] border-[#4338CA] text-white'
          : 'bg-[#0F0F23] border-[#312E81] text-[#94A3B8] hover:text-[#F8FAFC]'
      }`}
    >
      <Icon className="w-4 h-4" />
      {label}
    </button>
  );

  return (
    <div className="space-y-3">
      <div>
        <label className="block text-xs text-[#94A3B8] mb-1.5">Hình của video xuất ra</label>
        <div className="grid grid-cols-2 gap-2">
          {modeBtn('video', 'Video gốc', Video)}
          {modeBtn('image', 'Ảnh tĩnh của tôi', ImageIcon)}
        </div>
      </div>

      {value.mode === 'image' && (
        <div className="bg-[#0F0F23] border border-[#312E81]/60 rounded-lg p-3 space-y-3">
          <div className="flex items-center gap-3">
            <div
              className={`bg-[#1B1B30] border border-[#312E81] rounded-md overflow-hidden shrink-0 flex items-center justify-center ${
                image?.ratio === '9:16' ? 'w-12 h-20' : 'w-28 h-16'
              }`}
            >
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={backgroundUrl(image.filename)} alt="Ảnh nền đã chọn" className="w-full h-full object-cover" />
              ) : (
                <ImageIcon className="w-5 h-5 text-[#94A3B8]/60" />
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
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="h-9 px-3 rounded-lg bg-[#4338CA] hover:bg-[#3730A3] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                {image ? 'Chọn ảnh khác' : 'Chọn ảnh'}
              </button>
              {image?.originalUrl && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setCropIsNew(false);
                    setCropSrc(image.originalUrl);
                  }}
                  className="h-8 px-3 rounded-lg bg-[#27273B] hover:bg-[#312E81] text-[#94A3B8] hover:text-[#F8FAFC] text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Crop className="w-3.5 h-3.5" />
                  Cắt / chỉnh lại cho {aspectRatio}
                </button>
              )}
            </div>
          </div>

          {!image && (
            <p className="text-[11px] text-[#FBBF24]">
              Chưa chọn ảnh: khi xuất vẫn dùng video gốc. Hãy chọn ảnh để thay hình video.
            </p>
          )}
          {mismatch && image && (
            <p className="text-[11px] text-[#FBBF24]">
              Ảnh được cắt cho khung {image.ratio} nhưng đang xuất {aspectRatio}. Ảnh sẽ tự căn giữa và cắt bớt
              {image.originalUrl ? '; bấm “Cắt / chỉnh lại” để chọn lại vùng cắt.' : '; hãy chọn lại ảnh để cắt cho đúng.'}
            </p>
          )}
          {image && <p className="text-[11px] text-[#94A3B8]">
            Hình gốc của YouTube sẽ không xuất hiện trong video. Lưu ý: âm thanh bản gốc vẫn có thể bị
            Content ID nhận diện.
          </p>}
          {error && <p className="text-xs text-[#EF4444]">{error}</p>}
        </div>
      )}

      {cropSrc && (
        <ImageCropDialog
          src={cropSrc}
          title={`Cắt ảnh cho video ${aspectRatio}`}
          aspect={output.width / output.height}
          output={output}
          onCancel={() => {
            if (cropIsNew) {
              URL.revokeObjectURL(cropSrc);
              keepUrls.current.delete(cropSrc);
            }
            setCropSrc(null);
          }}
          onConfirm={handleCropped}
        />
      )}
    </div>
  );
}
