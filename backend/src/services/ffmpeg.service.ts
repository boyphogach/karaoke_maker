import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import { ExportJob, ExportOptions } from '../types/index.js';
import { lrcToAss } from './lyrics.service.js';
import { planWatermark, probeVideoSize } from './watermark.service.js';
import {
  COVERS_DIR,
  EXPORTS_DIR,
  ASSETS_DIR,
  BACKGROUNDS_DIR,
  LOGOS_DIR,
  ensureStorageDirs,
  getFfmpegPath,
  updateHistoryTone,
} from './storage.service.js';
import { getCachedVideo } from './youtube.service.js';

const exportJobs = new Map<string, ExportJob>();
export const exportEvents = new EventEmitter();

export function getExportJob(jobId: string): ExportJob | undefined {
  return exportJobs.get(jobId);
}

function updateJob(jobId: string, patch: Partial<ExportJob>): void {
  const curr = exportJobs.get(jobId);
  if (!curr) return;
  const next = { ...curr, ...patch };
  exportJobs.set(jobId, next);
  exportEvents.emit(`job:${jobId}`, next);
}

function parseTimeToSeconds(timeStr: string): number {
  const parts = timeStr.split(':').map(Number);
  if (parts.length !== 3) return 0;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function escapeAssFilterPath(filePath: string): string {
  // FFmpeg filter path escaping on Windows: forward slashes + escape colon
  return filePath.replace(/\\/g, '/').replace(/:/g, '\\:');
}

export function startExportJob(options: ExportOptions): ExportJob {
  ensureStorageDirs();
  const video = getCachedVideo(options.videoId);
  if (!video) {
    throw new Error('Video chưa được tải hoặc đã hết hạn cache.');
  }

  updateHistoryTone(options.videoId, options.semitones, options.tempo);

  const jobId = nanoid(10);
  const safeSlug = video.title
    .replace(/[^a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF _-]/g, '')
    .trim()
    .slice(0, 48)
    .replace(/\s+/g, '_') || video.id;
  const toneTag =
    options.semitones === 0
      ? 'orig'
      : options.semitones > 0
      ? `plus${options.semitones}`
      : `minus${Math.abs(options.semitones)}`;
  const ext = options.format === 'mp3' ? 'mp3' : 'mp4';
  const outputFilename = `${safeSlug}_tone_${toneTag}_${jobId}.${ext}`;
  const outputPath = path.join(EXPORTS_DIR, outputFilename);

  const job: ExportJob = {
    id: jobId,
    videoId: video.id,
    status: 'queued',
    progress: 0,
    message: 'Đang khởi tạo tiến trình xuất file...',
    outputFilename,
    outputPath,
    createdAt: Date.now(),
  };
  exportJobs.set(jobId, job);

  void runFfmpegExport(jobId, video, options, outputPath);
  return job;
}

async function runFfmpegExport(
  jobId: string,
  video: NonNullable<ReturnType<typeof getCachedVideo>>,
  options: ExportOptions,
  outputPath: string
): Promise<void> {
  const tempFiles: string[] = [];

  try {
    updateJob(jobId, {
      status: 'processing',
      progress: 5,
      message: 'Đang cấu hình bộ lọc âm thanh & hình ảnh...',
    });

    const trimStart = Math.max(0, options.trimStart ?? 0);
    const rawEnd = options.trimEnd && options.trimEnd > trimStart ? options.trimEnd : video.duration;
    const effectiveDuration = Math.max(1, (rawEnd || video.duration || 60) - trimStart);
    const tempo = Math.min(1.5, Math.max(0.5, options.tempo || 1));
    const pitchScale = Math.pow(2, (options.semitones || 0) / 12);

    const args: string[] = ['-y'];
    if (trimStart > 0) {
      args.push('-ss', String(trimStart));
    }
    args.push('-i', video.filePath);

    const useBeat = Boolean(options.useVocalRemoved && video.beatAudioPath && fs.existsSync(video.beatAudioPath));
    const coverPath = options.coverAudioFilename
      ? path.join(COVERS_DIR, path.basename(options.coverAudioFilename))
      : undefined;
    const hasCover = Boolean(coverPath && fs.existsSync(coverPath));

    let inputIdx = 1;
    let beatIdx = -1;
    let coverIdx = -1;

    if (useBeat && video.beatAudioPath) {
      if (trimStart > 0) args.push('-ss', String(trimStart));
      args.push('-i', video.beatAudioPath);
      beatIdx = inputIdx++;
    }

    if (hasCover && coverPath) {
      args.push('-i', coverPath);
      coverIdx = inputIdx++;
    }

    // Watermark logo (still image, repeated for the whole video by the overlay filter)
    const wm = options.watermark;
    const logoPath =
      options.format === 'mp4' && wm?.logoFilename
        ? wm.logoFilename === 'default'
          ? path.join(ASSETS_DIR, 'default-logo.png')
          : path.join(LOGOS_DIR, path.basename(wm.logoFilename))
        : undefined;
    const hasLogo = Boolean(logoPath && fs.existsSync(logoPath));
    let logoIdx = -1;
    if (hasLogo && logoPath) {
      args.push('-i', logoPath);
      logoIdx = inputIdx++;
    }

    // Still-image mode: the picture replaces the source frames (the source file only supplies audio)
    const imagePath =
      options.format === 'mp4' && options.background?.mode === 'image' && options.background.imageFilename
        ? path.join(BACKGROUNDS_DIR, path.basename(options.background.imageFilename))
        : undefined;
    if (options.background?.mode === 'image' && (!imagePath || !fs.existsSync(imagePath))) {
      throw new Error('Không tìm thấy ảnh nền đã chọn, hãy tải lại ảnh.');
    }
    let imageIdx = -1;
    if (imagePath) {
      args.push('-loop', '1', '-framerate', '30', '-i', imagePath);
      imageIdx = inputIdx++;
    }

    if (imagePath) {
      // A looped image never ends, so the length must be set explicitly
      args.push('-t', (effectiveDuration / tempo).toFixed(3));
    } else if (options.trimEnd && options.trimEnd > trimStart) {
      args.push('-t', ((options.trimEnd - trimStart) / tempo).toFixed(3));
    }

    // Build Audio Filter
    const musicInput = beatIdx >= 0 ? `[${beatIdx}:a]` : '[0:a]';
    const audioSteps: string[] = [];
    if (Math.abs(options.semitones) > 0.01 || Math.abs(tempo - 1) > 0.005) {
      audioSteps.push(`rubberband=pitch=${pitchScale.toFixed(6)}:tempo=${tempo.toFixed(4)}`);
    }
    if (options.normalizeLoudness) {
      audioSteps.push('loudnorm=I=-14:TP=-1.5:LRA=11');
    }

    const filterComplexParts: string[] = [];
    let finalAudioLabel = 'aout';

    if (hasCover && coverIdx >= 0) {
      const musicChain = audioSteps.length > 0 ? `${musicInput}${audioSteps.join(',')}[music]` : `${musicInput}anull[music]`;
      const vocalChain = `[${coverIdx}:a]aresample=44100,aecho=0.8:0.88:55:0.35,volume=1.25[vox]`;
      const mixChain = `[music][vox]amix=inputs=2:duration=first:dropout_transition=2[${finalAudioLabel}]`;
      filterComplexParts.push(musicChain, vocalChain, mixChain);
    } else if (audioSteps.length > 0 || beatIdx >= 0) {
      const chain = audioSteps.length > 0 ? audioSteps.join(',') : 'anull';
      filterComplexParts.push(`${musicInput}${chain}[${finalAudioLabel}]`);
    } else {
      finalAudioLabel = '';
    }

    // MP3-only export
    if (options.format === 'mp3') {
      if (filterComplexParts.length > 0) {
        args.push('-filter_complex', filterComplexParts.join(';'));
        args.push('-map', `[${finalAudioLabel}]`);
      } else {
        args.push('-map', '0:a');
      }
      args.push('-vn', '-c:a', 'libmp3lame', '-b:a', '320k', outputPath);
    } else {
      // MP4 export: Build Video Filters if needed
      const videoSteps: string[] = [];
      const outW = options.aspectRatio === '9:16' ? 1080 : 1920;
      const outH = options.aspectRatio === '9:16' ? 1920 : 1080;
      const videoSrc = imageIdx >= 0 ? `[${imageIdx}:v]` : '[0:v]';
      if (imageIdx >= 0) {
        videoSteps.push(
          `scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},setsar=1,fps=30,format=yuv420p`
        );
      } else if (options.aspectRatio === '9:16') {
        videoSteps.push('crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=1080:1920');
      }
      if (options.lrcContent && options.lrcContent.trim().length > 0) {
        const assContent = lrcToAss(options.lrcContent, trimStart, options.aspectRatio, options.lyricStyle);
        const assPath = path.join(EXPORTS_DIR, `${jobId}.ass`);
        fs.writeFileSync(assPath, assContent, 'utf-8');
        tempFiles.push(assPath);
        videoSteps.push(`ass='${escapeAssFilterPath(assPath)}'`);
      }
      // Keep after the subtitle filter: lyric times are on the original speed
      if (Math.abs(tempo - 1) > 0.005) {
        videoSteps.push(`setpts=PTS/${tempo.toFixed(4)}`);
      }
      let logoOverlay: { x: number; y: number; width: number; height: number; circle: boolean } | null = null;
      if (wm) {
        // Output size: portrait is cropped and scaled to 1080x1920, landscape keeps the source size
        const size =
          imageIdx >= 0 || options.aspectRatio === '9:16'
            ? { width: outW, height: outH }
            : (await probeVideoSize(video.filePath)) ?? { width: 1920, height: 1080 };
        const plan = planWatermark(wm, size.width, size.height, hasLogo);
        if (plan.assContent) {
          const wmAssPath = path.join(EXPORTS_DIR, `${jobId}_wm.ass`);
          fs.writeFileSync(wmAssPath, plan.assContent, 'utf-8');
          tempFiles.push(wmAssPath);
          videoSteps.push(`ass='${escapeAssFilterPath(wmAssPath)}'`);
        }
        logoOverlay = plan.logo;
      }

      if (videoSteps.length > 0 || (logoOverlay && logoIdx >= 0)) {
        if (logoOverlay && logoIdx >= 0 && wm) {
          const { width: lw, height: lh } = logoOverlay;
          const fit = `scale=${lw}:${lh}:force_original_aspect_ratio=increase,crop=${lw}:${lh},format=rgba`;
          // Round logo: multiply alpha by an anti-aliased disc
          const round = logoOverlay.circle
            ? `,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*clip(${lh / 2}-hypot(X-${lw / 2}+0.5\,Y-${lh / 2}+0.5)+0.5\,0\,1)'`
            : '';
          filterComplexParts.push(`${videoSrc}${videoSteps.length > 0 ? videoSteps.join(',') : 'null'}[vbase]`);
          filterComplexParts.push(`[${logoIdx}:v]${fit}${round},colorchannelmixer=aa=${wm.opacity.toFixed(2)}[wm]`);
          filterComplexParts.push(`[vbase][wm]overlay=${logoOverlay.x}:${logoOverlay.y}[vout]`);
        } else {
          filterComplexParts.push(`${videoSrc}${videoSteps.join(',')}[vout]`);
        }
        args.push('-filter_complex', filterComplexParts.join(';'));
        args.push('-map', '[vout]');
        args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p');
        if (imageIdx >= 0) args.push('-tune', 'stillimage');
      } else {
        if (filterComplexParts.length > 0) {
          args.push('-filter_complex', filterComplexParts.join(';'));
        }
        args.push('-map', '0:v:0');
        args.push('-c:v', 'copy');
      }

      if (finalAudioLabel) {
        args.push('-map', `[${finalAudioLabel}]`);
      } else {
        args.push('-map', '0:a:0');
      }
      args.push('-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outputPath);
    }

    updateJob(jobId, {
      progress: 10,
      message: 'Đang render file với FFmpeg...',
    });

    await new Promise<void>((resolve, reject) => {
      const proc = spawn(getFfmpegPath(), args, { windowsHide: true });
      let stderrTail = '';

      proc.stderr.on('data', (chunk) => {
        const text = chunk.toString();
        stderrTail = (stderrTail + text).slice(-1200);
        const timeMatch = text.match(/time=(\d{2}:\d{2}:\d{2}\.\d{2})/);
        if (timeMatch) {
          const currentSec = parseTimeToSeconds(timeMatch[1]);
          const expectedTotal = effectiveDuration / tempo;
          const pct = Math.min(98, Math.max(10, Math.round((currentSec / expectedTotal) * 100)));
          updateJob(jobId, {
            progress: pct,
            message: `Đang xuất ${options.format.toUpperCase()}... ${pct}%`,
          });
        }
      });

      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outputPath)) {
          resolve();
        } else {
          reject(new Error(`FFmpeg lỗi (code ${code}): ${stderrTail.slice(-300)}`));
        }
      });
      proc.on('error', (err) => reject(err));
    });

    updateJob(jobId, {
      status: 'done',
      progress: 100,
      message: 'Xuất file thành công!',
    });
  } catch (err) {
    updateJob(jobId, {
      status: 'error',
      message: err instanceof Error ? err.message : 'Lỗi khi xuất file',
      error: err instanceof Error ? err.message : 'Unknown error',
    });
  } finally {
    for (const f of tempFiles) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
  }
}
