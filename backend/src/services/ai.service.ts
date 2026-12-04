import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { nanoid } from 'nanoid';
import { StemJob, TranscribeJob } from '../types/index.js';
import {
  AI_VENV_DIR,
  APP_RESOURCES_DIR,
  SCRIPTS_DIR,
  STEMS_DIR,
  ensureStorageDirs,
  getFfmpegPath,
} from './storage.service.js';
import { getCachedVideo } from './youtube.service.js';

const stemJobs = new Map<string, StemJob>();
export const stemEvents = new EventEmitter();

const transcribeJobs = new Map<string, TranscribeJob>();
export const transcribeEvents = new EventEmitter();

export function getStemJob(jobId: string): StemJob | undefined {
  return stemJobs.get(jobId);
}

export function getTranscribeJob(jobId: string): TranscribeJob | undefined {
  return transcribeJobs.get(jobId);
}

function updateStemJob(jobId: string, patch: Partial<StemJob>): void {
  const curr = stemJobs.get(jobId);
  if (!curr) return;
  const next = { ...curr, ...patch };
  stemJobs.set(jobId, next);
  stemEvents.emit(`job:${jobId}`, next);
}

// Where the AI libraries live: PYTHON_BIN, desktop AI_VENV_DIR, a .venv next to the project/resources, else PATH
export function getPythonPath(): string {
  const fromEnv = process.env.PYTHON_BIN?.trim();
  if (fromEnv) return fromEnv;

  const exe = process.platform === 'win32' ? path.join('Scripts', 'python.exe') : path.join('bin', 'python');
  const desktopVenv = path.join(AI_VENV_DIR, exe);
  if (fs.existsSync(desktopVenv)) return desktopVenv;

  for (const base of [
    path.resolve(process.cwd(), '..'),
    path.resolve(process.cwd(), '..', '..'),
    path.resolve(APP_RESOURCES_DIR, '..'),
  ]) {
    const candidate = path.join(base, '.venv', exe);
    if (fs.existsSync(candidate)) return candidate;
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

function runProcess(cmd: string, args: string[]): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    const proc = spawn(cmd, args, { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('close', (code) => {
      resolve({ code: code ?? 1, stderr });
    });
    proc.on('error', (err) => {
      resolve({ code: 1, stderr: err.message });
    });
  });
}

export async function checkDemucsAvailable(): Promise<boolean> {
  const res = await runProcess(getPythonPath(), ['-m', 'demucs', '--help']);
  return res.code === 0;
}

export async function checkAudioSeparatorAvailable(): Promise<boolean> {
  const res = await runProcess(getPythonPath(), ['-c', 'import audio_separator']);
  return res.code === 0;
}

export async function checkWhisperAvailable(): Promise<boolean> {
  const res = await runProcess(getPythonPath(), ['-c', 'import whisper']);
  return res.code === 0;
}

export interface SongKeyResult {
  keyIndex: number;
  mode: 'Major' | 'Minor';
  label: string;
  confidence: number;
  tuningCents: number;
  alternatives: { label: string; score: number }[];
}

const keyInflight = new Map<string, Promise<SongKeyResult>>();

// Detects the song key with librosa (scripts/detect_key.py); the result is cached on disk per video.
export function detectSongKey(videoId: string): Promise<SongKeyResult> {
  const existing = keyInflight.get(videoId);
  if (existing) return existing;
  const task = processDetectKey(videoId).finally(() => keyInflight.delete(videoId));
  keyInflight.set(videoId, task);
  return task;
}

async function processDetectKey(videoId: string): Promise<SongKeyResult> {
  const video = getCachedVideo(videoId);
  if (!video) throw new Error('Không tìm thấy video đã tải.');

  const outDir = path.join(STEMS_DIR, video.id);
  const cacheFile = path.join(outDir, 'key.json');
  if (fs.existsSync(cacheFile)) {
    try {
      return JSON.parse(fs.readFileSync(cacheFile, 'utf-8')) as SongKeyResult;
    } catch {
      // corrupt cache: recompute
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  const wav = path.join(outDir, 'key_input.wav');
  try {
    const extractRes = await runProcess(getFfmpegPath(), [
      '-y', '-i', video.filePath, '-vn', '-ac', '1', '-ar', '22050', '-t', '240', wav,
    ]);
    if (extractRes.code !== 0 || !fs.existsSync(wav)) {
      throw new Error('Không thể trích xuất audio để dò tone.');
    }

    const scriptPath = path.join(SCRIPTS_DIR, 'detect_key.py');
    const stdout = await new Promise<string>((resolve, reject) => {
      const proc = spawn(getPythonPath(), [scriptPath, wav], {
        windowsHide: true,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });
      let out = '';
      let err = '';
      proc.stdout.on('data', (d) => (out += d.toString()));
      proc.stderr.on('data', (d) => (err = (err + d.toString()).slice(-1000)));
      proc.on('close', (code) =>
        code === 0 ? resolve(out) : reject(new Error(`Dò tone thất bại (code ${code}): ${err.slice(-400)}`))
      );
      proc.on('error', reject);
    });

    const line = stdout.trim().split(/\r?\n/).pop() ?? '';
    const result = JSON.parse(line) as SongKeyResult;
    fs.writeFileSync(cacheFile, JSON.stringify(result), 'utf-8');
    return result;
  } finally {
    fs.rmSync(wav, { force: true });
  }
}

export function startVocalRemovalJob(
  videoId: string,
  engine: 'demucs' | 'mdx' = 'demucs',
  force = false
): StemJob {
  ensureStorageDirs();
  const video = getCachedVideo(videoId);
  if (!video) {
    throw new Error('Không tìm thấy video đã tải.');
  }

  const jobId = nanoid(10);
  const job: StemJob = {
    id: jobId,
    videoId,
    status: 'queued',
    progress: 0,
    message:
      engine === 'mdx'
        ? 'Đang chuẩn bị tách giọng AI (UVR / MDX-Net)...'
        : 'Đang chuẩn bị tách giọng AI (Demucs)...',
  };
  stemJobs.set(jobId, job);

  void processVocalRemoval(jobId, video.id, video.filePath, engine, force);
  return job;
}

async function processVocalRemoval(
  jobId: string,
  videoId: string,
  videoPath: string,
  engine: 'demucs' | 'mdx',
  force: boolean
): Promise<void> {
  const outDir = path.join(STEMS_DIR, videoId);
  const finalBeat = path.join(outDir, 'no_vocals.wav');

  if (!force && fs.existsSync(finalBeat)) {
    updateStemJob(jobId, {
      status: 'done',
      progress: 100,
      message: 'Đã có sẵn bản beat tách giọng!',
    });
    return;
  }

  try {
    fs.mkdirSync(outDir, { recursive: true });
    if (engine === 'mdx') {
      const hasMdx = await checkAudioSeparatorAvailable();
      if (!hasMdx) {
        throw new Error(
          'Chưa cài đặt audio-separator (Python). Hãy chạy: pip install "audio-separator[cpu]"'
        );
      }
    } else {
      const hasDemucs = await checkDemucsAvailable();
      if (!hasDemucs) {
        throw new Error(
          'Chưa cài đặt Demucs (Python). Hãy chạy: pip install demucs soundfile'
        );
      }
    }

    updateStemJob(jobId, {
      status: 'processing',
      progress: 10,
      message: 'Đang trích xuất audio từ video...',
    });

    const rawWav = path.join(outDir, 'source.wav');
    const extractRes = await runProcess(getFfmpegPath(), [
      '-y',
      '-i',
      videoPath,
      '-vn',
      '-acodec',
      'pcm_s16le',
      '-ar',
      '44100',
      '-ac',
      '2',
      rawWav,
    ]);
    if (extractRes.code !== 0 || !fs.existsSync(rawWav)) {
      throw new Error('Không thể trích xuất audio từ video.');
    }

    updateStemJob(jobId, {
      progress: 25,
      message:
        engine === 'mdx'
          ? 'UVR / MDX-Net đang tách giọng ca sĩ (lần đầu tải model ~70MB)...'
          : 'AI Demucs đang tách giọng ca sĩ (có thể mất 1-3 phút trên CPU)...',
    });

    const scriptFile =
      engine === 'mdx' ? 'separate_vocals_mdx.py' : 'separate_vocals.py';
    const scriptPath = path.join(SCRIPTS_DIR, scriptFile);
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(
        getPythonPath(),
        [scriptPath, rawWav, outDir],
        {
          windowsHide: true,
          env: {
            ...process.env,
            HF_HUB_DISABLE_SYMLINKS_WARNING: '1',
            PYTHONUNBUFFERED: '1',
            PYTHONIOENCODING: 'utf-8',
          },
        }
      );
      let stderrBuf = '';
      proc.stdout.on('data', (chunk) => {
        const lines = chunk.toString().split(/\r?\n/);
        for (const line of lines) {
          if (line.startsWith('STATUS:')) {
            updateStemJob(jobId, {
              progress: 50,
              message: line.replace('STATUS:', '').trim(),
            });
          }
        }
      });
      proc.stderr.on('data', (chunk) => {
        const text = chunk.toString();
        stderrBuf = (stderrBuf + text).slice(-2500);
        const pctMatch = text.match(/(\d{1,3})%\|/);
        if (pctMatch) {
          const pct = Math.min(95, 25 + Math.round(Number(pctMatch[1]) * 0.7));
          updateStemJob(jobId, {
            progress: pct,
            message:
              engine === 'mdx'
                ? `UVR / MDX-Net đang tách giọng (${pctMatch[1]}%)...`
                : `AI Demucs đang tách giọng (${pctMatch[1]}%)...`,
          });
        }
      });
      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(finalBeat)) resolve();
        else reject(new Error(`${engine === 'mdx' ? 'MDX-Net' : 'Demucs'} thất bại (code ${code}): ${stderrBuf.slice(-600)}`));
      });
      proc.on('error', (err) => reject(err));
    });

    if (!fs.existsSync(finalBeat)) {
      throw new Error('Không tìm thấy file no_vocals.wav sau khi tách.');
    }

    // Cleanup intermediate files
    try {
      fs.rmSync(rawWav, { force: true });
      fs.rmSync(path.join(outDir, 'demucs_raw'), { recursive: true, force: true });
    } catch {
      // ignore
    }

    updateStemJob(jobId, {
      status: 'done',
      progress: 100,
      message: 'Tách giọng hoàn tất! Đã sẵn sàng nghe beat & chỉnh tone.',
    });
  } catch (err) {
    updateStemJob(jobId, {
      status: 'error',
      message: err instanceof Error ? err.message : 'Lỗi tách giọng AI',
      error: err instanceof Error ? err.message : 'Unknown error',
    });
  }
}

function updateTranscribeJob(jobId: string, patch: Partial<TranscribeJob>): void {
  const curr = transcribeJobs.get(jobId);
  if (!curr) return;
  const next = { ...curr, ...patch };
  transcribeJobs.set(jobId, next);
  transcribeEvents.emit(`job:${jobId}`, next);
}

export function startTranscribeJob(
  videoId: string,
  language = 'vi',
  modelSize = 'small',
  promptHint = ''
): TranscribeJob {
  ensureStorageDirs();
  const video = getCachedVideo(videoId);
  if (!video) {
    throw new Error('Không tìm thấy video đã tải.');
  }

  const jobId = nanoid(10);
  const job: TranscribeJob = {
    id: jobId,
    videoId,
    status: 'queued',
    progress: 0,
    message: 'Đang chuẩn bị nhận diện lời bài hát bằng AI...',
  };
  transcribeJobs.set(jobId, job);

  void processTranscribe(jobId, video, language, modelSize, promptHint);
  return job;
}

async function processTranscribe(
  jobId: string,
  video: NonNullable<ReturnType<typeof getCachedVideo>>,
  language: string,
  modelSize: string,
  promptHint: string
): Promise<void> {
  const outDir = path.join(STEMS_DIR, video.id);
  const outLrc = path.join(outDir, `auto_${language}_${modelSize}.lrc`);
  let tempWav: string | null = null;

  try {
    fs.mkdirSync(outDir, { recursive: true });
    const hasWhisper = await checkWhisperAvailable();
    if (!hasWhisper) {
      throw new Error('Chưa cài đặt openai-whisper. Chạy: pip install openai-whisper');
    }

    const sourceInput =
      video.vocalsAudioPath && fs.existsSync(video.vocalsAudioPath)
        ? video.vocalsAudioPath
        : video.filePath;
    const isUsingSeparatedVocals = sourceInput === video.vocalsAudioPath;

    updateTranscribeJob(jobId, {
      status: 'processing',
      progress: 15,
      message: isUsingSeparatedVocals
        ? 'Đang chuẩn hoá track giọng (vocals.wav) để Whisper nghe rõ từng câu...'
        : 'Đang trích xuất & chuẩn hoá âm thanh từ video...',
    });

    tempWav = path.join(outDir, 'transcribe_input.wav');
    const extractRes = await runProcess(getFfmpegPath(), [
      '-y',
      '-i',
      sourceInput,
      '-vn',
      '-af',
      'highpass=f=80,dynaudnorm=f=150:g=15',
      '-ac',
      '1',
      '-ar',
      '16000',
      tempWav,
    ]);
    if (extractRes.code !== 0 || !fs.existsSync(tempWav)) {
      throw new Error('Không thể trích xuất audio để nhận diện lời.');
    }

    const safeModel = ['small', 'medium', 'turbo'].includes(modelSize)
      ? modelSize
      : 'small';
    const scriptPath = path.join(SCRIPTS_DIR, 'transcribe_lyrics.py');
    let refLyricsPath = '';
    if (promptHint.trim()) {
      refLyricsPath = path.join(outDir, 'ref_lyrics.txt');
      fs.writeFileSync(refLyricsPath, promptHint.trim(), 'utf-8');
    }

    await new Promise<void>((resolve, reject) => {
      const args = [scriptPath, tempWav!, outLrc, language, safeModel];
      if (refLyricsPath) args.push(refLyricsPath);
      // Raw (un-normalised) vocals let the script find where singing really is
      if (refLyricsPath && isUsingSeparatedVocals) args.push(sourceInput);
      const proc = spawn(
        getPythonPath(),
        args,
        {
          windowsHide: true,
          env: {
            ...process.env,
            HF_HUB_DISABLE_SYMLINKS_WARNING: '1',
            PYTHONUNBUFFERED: '1',
            PYTHONIOENCODING: 'utf-8',
          },
        }
      );

      let stderrBuf = '';
      proc.stdout.on('data', (chunk) => {
        const lines = chunk.toString().split(/\r?\n/);
        for (const line of lines) {
          if (line.startsWith('STATUS:')) {
            updateTranscribeJob(jobId, {
              progress: 45,
              message: line.replace('STATUS:', '').trim(),
            });
          }
        }
      });

      proc.stderr.on('data', (chunk) => {
        stderrBuf = (stderrBuf + chunk.toString()).slice(-2000);
      });

      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outLrc)) resolve();
        else reject(new Error(`Whisper thất bại (code ${code}): ${stderrBuf.slice(-500)}`));
      });
      proc.on('error', (err) => reject(err));
    });

    const lrcContent = fs.readFileSync(outLrc, 'utf-8');
    updateTranscribeJob(jobId, {
      status: 'done',
      progress: 100,
      message: 'Đã tự động tạo xong lời karaoke (.LRC)!',
      lrcContent,
    });
  } catch (err) {
    updateTranscribeJob(jobId, {
      status: 'error',
      message: err instanceof Error ? err.message : 'Lỗi nhận diện lời AI',
      error: err instanceof Error ? err.message : 'Unknown error',
    });
  } finally {
    if (tempWav && fs.existsSync(tempWav)) {
      try {
        fs.unlinkSync(tempWav);
      } catch {
        // ignore
      }
    }
  }
}
