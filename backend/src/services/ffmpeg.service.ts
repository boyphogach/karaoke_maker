import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import { ExportJob, ExportOptions } from '../types/index.js';
import { lrcToAss } from './lyrics.service.js';
import {
  COVERS_DIR,
  EXPORTS_DIR,
  ensureStorageDirs,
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

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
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

    if (options.trimEnd && options.trimEnd > trimStart) {
      args.push('-t', String(options.trimEnd - trimStart));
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
      if (Math.abs(tempo - 1) > 0.005) {
        videoSteps.push(`setpts=PTS/${tempo.toFixed(4)}`);
      }
      if (options.aspectRatio === '9:16') {
        videoSteps.push('crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=1080:1920');
      }
      if (options.lrcContent && options.lrcContent.trim().length > 0) {
        const assContent = lrcToAss(options.lrcContent, trimStart, options.aspectRatio);
        const assPath = path.join(EXPORTS_DIR, `${jobId}.ass`);
        fs.writeFileSync(assPath, assContent, 'utf-8');
        tempFiles.push(assPath);
        videoSteps.push(`ass='${escapeAssFilterPath(assPath)}'`);
      }
      if (options.watermarkText && options.watermarkText.trim().length > 0) {
        const safeText = escapeDrawtext(options.watermarkText.trim());
        videoSteps.push(
          `drawtext=text='${safeText}':fontsize=26:fontcolor=white@0.9:box=1:boxcolor=black@0.45:boxborderw=10:x=w-tw-28:y=28`
        );
      }

      if (videoSteps.length > 0) {
        filterComplexParts.push(`[0:v]${videoSteps.join(',')}[vout]`);
        args.push('-filter_complex', filterComplexParts.join(';'));
        args.push('-map', '[vout]');
        args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p');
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
      const proc = spawn('ffmpeg', args, { windowsHide: true });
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
