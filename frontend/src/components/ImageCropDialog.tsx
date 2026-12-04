'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FlipHorizontal2, Loader2, RotateCcw, RotateCw, X } from 'lucide-react';

interface ImageCropDialogProps {
  /** Object URL or server URL of the image to edit */
  src: string;
  title: string;
  /** Width / height of the crop frame, e.g. 16/9, 9/16 or 1 */
  aspect: number;
  /** Size in pixels of the image produced on confirm */
  output: { width: number; height: number };
  /** Draw a circle guide over the frame (for round logos) */
  circleGuide?: boolean;
  /** Keep transparency (PNG) instead of flattening to JPEG */
  keepAlpha?: boolean;
  onCancel: () => void;
  onConfirm: (blob: Blob) => Promise<void> | void;
}

interface Adjust {
  zoom: number; // 1 - 4
  rotation: 0 | 90 | 180 | 270;
  flip: boolean;
  brightness: number; // percent, 50 - 150
  contrast: number;
  saturation: number;
  // Pan, as a fraction of the frame size (0 = centered)
  panX: number;
  panY: number;
}

const DEFAULT_ADJUST: Adjust = {
  zoom: 1,
  rotation: 0,
  flip: false,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  panX: 0,
  panY: 0,
};

/** Largest allowed pan (in frame fractions) so the image always covers the whole frame. */
function maxPan(imgW: number, imgH: number, frameW: number, frameH: number, a: Adjust) {
  const swapped = a.rotation === 90 || a.rotation === 270;
  const w = swapped ? imgH : imgW;
  const h = swapped ? imgW : imgH;
  const base = Math.max(frameW / w, frameH / h);
  const scale = base * a.zoom;
  return {
    x: Math.max(0, (w * scale - frameW) / 2 / frameW),
    y: Math.max(0, (h * scale - frameH) / 2 / frameH),
  };
}

function draw(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  frameW: number,
  frameH: number,
  a: Adjust,
  transparentBg: boolean
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.width = frameW;
  canvas.height = frameH;
  ctx.clearRect(0, 0, frameW, frameH);
  if (!transparentBg) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, frameW, frameH);
  }
  const swapped = a.rotation === 90 || a.rotation === 270;
  const w = swapped ? img.naturalHeight : img.naturalWidth;
  const h = swapped ? img.naturalWidth : img.naturalHeight;
  const scale = Math.max(frameW / w, frameH / h) * a.zoom;

  const limit = maxPan(img.naturalWidth, img.naturalHeight, frameW, frameH, a);
  const px = Math.max(-limit.x, Math.min(limit.x, a.panX)) * frameW;
  const py = Math.max(-limit.y, Math.min(limit.y, a.panY)) * frameH;

  ctx.save();
  ctx.filter = `brightness(${a.brightness}%) contrast(${a.contrast}%) saturate(${a.saturation}%)`;
  ctx.translate(frameW / 2 + px, frameH / 2 + py);
  ctx.rotate((a.rotation * Math.PI) / 180);
  ctx.scale(a.flip ? -scale : scale, scale);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  ctx.restore();
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-[#94A3B8]">{label}</span>
        <span className="font-semibold text-[#F8FAFC]">
          {Math.round(value * 100) / 100}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        className="w-full studio-slider"
      />
    </div>
  );
}

export function ImageCropDialog({
  src,
  title,
  aspect,
  output,
  circleGuide = false,
  keepAlpha = false,
  onCancel,
  onConfirm,
}: ImageCropDialogProps) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [adjust, setAdjust] = useState<Adjust>(DEFAULT_ADJUST);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  // On-screen frame size: fit inside 520 x 340 while keeping the aspect
  const frameW = aspect >= 1 ? Math.min(520, 340 * aspect) : 340 * aspect;
  const frameH = frameW / aspect;

  useEffect(() => {
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => !cancelled && setImg(image);
    image.onerror = () => !cancelled && setLoadError(true);
    image.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  useEffect(() => {
    if (img && canvasRef.current) draw(canvasRef.current, img, frameW, frameH, adjust, keepAlpha);
  }, [img, adjust, frameW, frameH, keepAlpha]);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  const update = useCallback((patch: Partial<Adjust>) => setAdjust((a) => ({ ...a, ...patch })), []);

  const clampPan = (a: Adjust, panX: number, panY: number) => {
    if (!img) return { panX, panY };
    const limit = maxPan(img.naturalWidth, img.naturalHeight, frameW, frameH, a);
    return {
      panX: Math.max(-limit.x, Math.min(limit.x, panX)),
      panY: Math.max(-limit.y, Math.min(limit.y, panY)),
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, panX: adjust.panX, panY: adjust.panY };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setAdjust((a) => ({
      ...a,
      ...clampPan(a, d.panX + (e.clientX - d.x) / frameW, d.panY + (e.clientY - d.y) / frameH),
    }));
  };
  const onPointerUp = () => {
    dragRef.current = null;
  };

  const changeZoom = (zoom: number) =>
    setAdjust((a) => {
      const next = { ...a, zoom };
      return { ...next, ...clampPan(next, a.panX, a.panY) };
    });

  const rotate = (dir: 1 | -1) =>
    setAdjust((a) => {
      const next = { ...a, rotation: ((a.rotation + dir * 90 + 360) % 360) as Adjust['rotation'] };
      return { ...next, ...clampPan(next, a.panX, a.panY) };
    });

  const confirm = async () => {
    if (!img) return;
    setBusy(true);
    setError(null);
    try {
      const out = document.createElement('canvas');
      draw(out, img, output.width, output.height, adjust, keepAlpha);
      const blob = await new Promise<Blob | null>((resolve) =>
        out.toBlob(resolve, keepAlpha ? 'image/png' : 'image/jpeg', 0.92)
      );
      if (!blob) throw new Error('Không tạo được ảnh đã cắt');
      await onConfirm(blob);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xử lý được ảnh');
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-4xl max-h-[96vh] overflow-y-auto overflow-x-hidden bg-[#1B1B30] border border-[#312E81] rounded-2xl p-4 shadow-2xl space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#F8FAFC]">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg bg-[#27273B] hover:bg-[#312E81] text-[#94A3B8] flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)] gap-5 items-start">
          <div className="mx-auto">
            <div
              className="relative bg-black rounded-lg overflow-hidden touch-none cursor-grab active:cursor-grabbing select-none"
              style={{ width: frameW, height: frameH }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <canvas ref={canvasRef} style={{ width: frameW, height: frameH }} />
              {circleGuide && (
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle at center, transparent 0, transparent 49.5%, rgba(0,0,0,0.6) 50%)',
                  }}
                />
              )}
              {!img && !loadError && (
                <div className="absolute inset-0 flex items-center justify-center text-[#94A3B8]">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              )}
              {loadError && (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-[#EF4444] p-3 text-center">
                  Không mở được ảnh này
                </div>
              )}
            </div>
            <p className="text-[11px] text-[#94A3B8] text-center mt-2">
              Kéo ảnh để chỉnh vị trí. Ảnh xuất ra: {output.width}×{output.height}px
            </p>
          </div>

          <div className="space-y-3 min-w-0">
            <Slider label="Phóng to" value={adjust.zoom} min={1} max={4} step={0.05} unit="x" onChange={changeZoom} />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => rotate(-1)}
                className="h-9 px-3 rounded-lg bg-[#27273B] hover:bg-[#312E81] text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Xoay trái
              </button>
              <button
                type="button"
                onClick={() => rotate(1)}
                className="h-9 px-3 rounded-lg bg-[#27273B] hover:bg-[#312E81] text-xs text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" /> Xoay phải
              </button>
              <button
                type="button"
                onClick={() => update({ flip: !adjust.flip })}
                aria-pressed={adjust.flip}
                className={`h-9 px-3 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer ${
                  adjust.flip ? 'bg-[#4338CA] text-white' : 'bg-[#27273B] hover:bg-[#312E81] text-[#F8FAFC]'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" /> Lật
              </button>
            </div>
            <Slider label="Độ sáng" value={adjust.brightness} min={50} max={150} step={1} unit="%" onChange={(v) => update({ brightness: v })} />
            <Slider label="Tương phản" value={adjust.contrast} min={50} max={150} step={1} unit="%" onChange={(v) => update({ contrast: v })} />
            <Slider label="Độ bão hoà màu" value={adjust.saturation} min={0} max={200} step={1} unit="%" onChange={(v) => update({ saturation: v })} />
            <button
              type="button"
              onClick={() => setAdjust(DEFAULT_ADJUST)}
              className="text-xs text-[#94A3B8] hover:text-[#F8FAFC] underline cursor-pointer"
            >
              Đặt lại tất cả
            </button>
          </div>
        </div>

        {error && <p className="text-xs text-[#EF4444]">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-10 px-4 rounded-lg bg-[#27273B] hover:bg-[#312E81] text-sm text-[#F8FAFC] cursor-pointer disabled:opacity-50"
          >
            Huỷ
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={busy || !img}
            className="h-10 px-5 rounded-lg bg-[#22C55E] hover:bg-[#16A34A] text-sm font-semibold text-[#0F172A] flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            Dùng ảnh này
          </button>
        </div>
      </div>
    </div>
  );
}
