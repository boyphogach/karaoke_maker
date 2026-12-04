import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { nanoid } from 'nanoid';
import type YTDlpWrapClass from 'yt-dlp-wrap';
import {
  checkAudioSeparatorAvailable,
  checkDemucsAvailable,
  checkWhisperAvailable,
  getPythonPath,
} from './ai.service.js';
import {
  AI_VENV_DIR,
  BIN_DIR,
  ensureStorageDirs,
  getFfmpegPath,
  getFfprobePath,
  resolveBinary,
} from './storage.service.js';

const require = createRequire(import.meta.url);
const YTDlpWrapModule = require('yt-dlp-wrap');
const YTDlpWrap: typeof YTDlpWrapClass.default =
  YTDlpWrapModule.default || YTDlpWrapModule;

export interface SetupStatus {
  platform: NodeJS.Platform;
  arch: string;
  coreReady: boolean;
  hasNvidiaGpu: boolean;
  pythonPath: string;
  items: {
    ffmpeg: { installed: boolean; path: string; hasRubberband: boolean; hasLibass: boolean };
    ffprobe: { installed: boolean; path: string };
    ytDlp: { installed: boolean; path: string };
    deno: { installed: boolean; path: string };
    uv: { installed: boolean; path: string };
    python: { installed: boolean; path: string };
    whisper: { installed: boolean };
    librosa: { installed: boolean };
    demucs: { installed: boolean };
    audioSeparator: { installed: boolean };
  };
}

export interface SetupInstallOptions {
  installFfmpeg?: boolean;
  installYtDlp?: boolean;
  updateYtDlp?: boolean;
  installAiCore?: boolean;
  installDemucs?: boolean;
  installMdx?: boolean;
  useCuda?: boolean;
}

export interface SetupJob {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  currentStep: string;
  message: string;
  logs: string[];
  error?: string;
  createdAt: number;
}

const setupJobs = new Map<string, SetupJob>();
export const setupEvents = new EventEmitter();

export function getSetupJob(jobId: string): SetupJob | undefined {
  return setupJobs.get(jobId);
}

function updateSetupJob(jobId: string, patch: Partial<SetupJob>): void {
  const curr = setupJobs.get(jobId);
  if (!curr) return;
  const next = { ...curr, ...patch };
  setupJobs.set(jobId, next);
  setupEvents.emit(`job:${jobId}`, next);
}

function appendJobLog(jobId: string, line: string): void {
  const curr = setupJobs.get(jobId);
  if (!curr) return;
  const trimmed = line.trim();
  if (!trimmed) return;
  const logs = [...curr.logs, trimmed].slice(-120);
  updateSetupJob(jobId, { logs });
}

function runCmd(
  cmd: string,
  args: string[],
  onLine?: (line: string) => void
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const proc = spawn(cmd, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    const emitLines = (chunk: Buffer, isErr: boolean) => {
      const text = chunk.toString();
      if (isErr) stderr += text;
      else stdout += text;
      if (onLine) {
        for (const l of text.split(/\r?\n/)) {
          if (l.trim()) onLine(l);
        }
      }
    };
    proc.stdout.on('data', (d) => emitLines(d, false));
    proc.stderr.on('data', (d) => emitLines(d, true));
    proc.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    proc.on('error', (err) => resolve({ code: 1, stdout, stderr: err.message }));
  });
}

function getUvPath(): string {
  return resolveBinary('uv', 'UV_BIN');
}

function getDenoPath(): string {
  return resolveBinary('deno', 'DENO_BIN');
}

function getYtDlpPath(): string {
  return resolveBinary('yt-dlp', 'YTDLP_BIN');
}

async function checkFfmpeg(): Promise<{
  installed: boolean;
  path: string;
  hasRubberband: boolean;
  hasLibass: boolean;
}> {
  const ffmpegPath = getFfmpegPath();
  const ver = await runCmd(ffmpegPath, ['-version']);
  if (ver.code !== 0) {
    return { installed: false, path: ffmpegPath, hasRubberband: false, hasLibass: false };
  }
  const filters = await runCmd(ffmpegPath, ['-filters']);
  const out = filters.stdout + filters.stderr;
  return {
    installed: true,
    path: ffmpegPath,
    hasRubberband: /\brubberband\b/.test(out),
    hasLibass: /\bass\b/.test(out) || /\bsubtitles\b/.test(out),
  };
}

async function checkBinaryVersion(binPath: string, args = ['--version']): Promise<boolean> {
  const res = await runCmd(binPath, args);
  return res.code === 0;
}

async function checkNvidiaGpu(): Promise<boolean> {
  if (process.platform === 'darwin') return false;
  const res = await runCmd('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader']);
  return res.code === 0 && res.stdout.trim().length > 0;
}

async function checkLibrosaAvailable(): Promise<boolean> {
  const res = await runCmd(getPythonPath(), ['-c', 'import librosa, soundfile']);
  return res.code === 0;
}

export async function getSetupStatus(): Promise<SetupStatus> {
  ensureStorageDirs();
  const pythonPath = getPythonPath();
  const ffprobePath = getFfprobePath();
  const ytDlpPath = getYtDlpPath();
  const denoPath = getDenoPath();
  const uvPath = getUvPath();

  const [
    ffmpeg,
    ffprobeOk,
    ytDlpOk,
    denoOk,
    uvOk,
    pythonOk,
    hasNvidiaGpu,
    whisperOk,
    librosaOk,
    demucsOk,
    audioSepOk,
  ] = await Promise.all([
    checkFfmpeg(),
    checkBinaryVersion(ffprobePath, ['-version']),
    checkBinaryVersion(ytDlpPath, ['--version']),
    checkBinaryVersion(denoPath, ['--version']),
    checkBinaryVersion(uvPath, ['--version']),
    checkBinaryVersion(pythonPath, ['--version']),
    checkNvidiaGpu(),
    checkWhisperAvailable(),
    checkLibrosaAvailable(),
    checkDemucsAvailable(),
    checkAudioSeparatorAvailable(),
  ]);

  const coreReady =
    ffmpeg.installed &&
    ffmpeg.hasRubberband &&
    ffmpeg.hasLibass &&
    ffprobeOk &&
    ytDlpOk &&
    denoOk;

  return {
    platform: process.platform,
    arch: process.arch,
    coreReady,
    hasNvidiaGpu,
    pythonPath,
    items: {
      ffmpeg,
      ffprobe: { installed: ffprobeOk, path: ffprobePath },
      ytDlp: { installed: ytDlpOk, path: ytDlpPath },
      deno: { installed: denoOk, path: denoPath },
      uv: { installed: uvOk, path: uvPath },
      python: { installed: pythonOk, path: pythonPath },
      whisper: { installed: whisperOk },
      librosa: { installed: librosaOk },
      demucs: { installed: demucsOk },
      audioSeparator: { installed: audioSepOk },
    },
  };
}

async function downloadFile(
  url: string,
  destPath: string,
  onProgress?: (pct: number) => void
): Promise<void> {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`Tải thất bại (${res.status}): ${url}`);
  }
  const total = Number(res.headers.get('content-length') || 0);
  let loaded = 0;
  let lastPct = -1;

  const nodeStream = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);
  nodeStream.on('data', (chunk: Buffer) => {
    loaded += chunk.length;
    if (total > 0 && onProgress) {
      const pct = Math.min(100, Math.round((loaded / total) * 100));
      if (pct !== lastPct && pct % 10 === 0) {
        lastPct = pct;
        onProgress(pct);
      }
    }
  });

  await pipeline(nodeStream, fs.createWriteStream(destPath));
}

async function extractArchive(archivePath: string, destDir: string): Promise<void> {
  fs.mkdirSync(destDir, { recursive: true });
  const lower = archivePath.toLowerCase();

  if (lower.endsWith('.zip')) {
    if (process.platform === 'win32') {
      const escapedArchive = archivePath.replace(/'/g, "''");
      const escapedDest = destDir.replace(/'/g, "''");
      const res = await runCmd('powershell', [
        '-NoProfile',
        '-Command',
        `Expand-Archive -LiteralPath '${escapedArchive}' -DestinationPath '${escapedDest}' -Force`,
      ]);
      if (res.code !== 0) throw new Error(`Giải nén zip thất bại: ${res.stderr}`);
      return;
    }
    const res = await runCmd('unzip', ['-o', '-q', archivePath, '-d', destDir]);
    if (res.code !== 0) throw new Error(`Giải nén zip thất bại: ${res.stderr}`);
    return;
  }

  // .tar.gz or .tar.xz
  const res = await runCmd('tar', ['-xf', archivePath, '-C', destDir]);
  if (res.code !== 0) throw new Error(`Giải nén archive thất bại: ${res.stderr}`);
}

function findFileRecursive(dir: string, targetName: string): string | null {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFileRecursive(full, targetName);
      if (found) return found;
    } else if (entry.name === targetName) {
      return full;
    }
  }
  return null;
}

function makeExecutable(filePath: string): void {
  if (process.platform !== 'win32' && fs.existsSync(filePath)) {
    fs.chmodSync(filePath, 0o755);
  }
}

async function installFfmpegBinaries(jobId: string): Promise<void> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'km-ffmpeg-'));
  try {
    const exeSuffix = process.platform === 'win32' ? '.exe' : '';
    const ffmpegDest = path.join(BIN_DIR, `ffmpeg${exeSuffix}`);
    const ffprobeDest = path.join(BIN_DIR, `ffprobe${exeSuffix}`);

    if (process.platform === 'darwin') {
      const ffZip = path.join(tmpDir, 'ffmpeg.zip');
      const fpZip = path.join(tmpDir, 'ffprobe.zip');
      appendJobLog(jobId, 'Đang tải ffmpeg & ffprobe cho macOS...');
      await downloadFile('https://evermeet.cx/ffmpeg/getrelease/zip', ffZip);
      await downloadFile('https://evermeet.cx/ffmpeg/getrelease/ffprobe/zip', fpZip);
      await extractArchive(ffZip, tmpDir);
      await extractArchive(fpZip, tmpDir);
      const ffSrc = findFileRecursive(tmpDir, 'ffmpeg');
      const fpSrc = findFileRecursive(tmpDir, 'ffprobe');
      if (!ffSrc || !fpSrc) throw new Error('Không tìm thấy binary ffmpeg/ffprobe sau khi giải nén.');
      fs.copyFileSync(ffSrc, ffmpegDest);
      fs.copyFileSync(fpSrc, ffprobeDest);
      makeExecutable(ffmpegDest);
      makeExecutable(ffprobeDest);
      return;
    }

    let url = '';
    let archiveName = '';
    if (process.platform === 'win32') {
      url = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip';
      archiveName = 'ffmpeg.zip';
    } else if (process.platform === 'linux' && process.arch === 'arm64') {
      url = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linuxarm64-gpl.tar.xz';
      archiveName = 'ffmpeg.tar.xz';
    } else {
      url = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-linux64-gpl.tar.xz';
      archiveName = 'ffmpeg.tar.xz';
    }

    const archivePath = path.join(tmpDir, archiveName);
    appendJobLog(jobId, `Đang tải FFmpeg (${process.platform}/${process.arch})...`);
    await downloadFile(url, archivePath, (pct) => {
      appendJobLog(jobId, `Tải FFmpeg: ${pct}%`);
    });
    appendJobLog(jobId, 'Đang giải nén FFmpeg...');
    await extractArchive(archivePath, tmpDir);

    const ffSrc = findFileRecursive(tmpDir, `ffmpeg${exeSuffix}`);
    const fpSrc = findFileRecursive(tmpDir, `ffprobe${exeSuffix}`);
    if (!ffSrc || !fpSrc) throw new Error('Không tìm thấy ffmpeg/ffprobe trong gói tải về.');

    fs.copyFileSync(ffSrc, ffmpegDest);
    fs.copyFileSync(fpSrc, ffprobeDest);
    makeExecutable(ffmpegDest);
    makeExecutable(ffprobeDest);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function installYtDlpBinary(jobId: string): Promise<void> {
  const exeName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
  const dest = path.join(BIN_DIR, exeName);
  appendJobLog(jobId, 'Đang tải yt-dlp phiên bản mới nhất từ GitHub...');
  await YTDlpWrap.downloadFromGithub(dest);
  makeExecutable(dest);
  appendJobLog(jobId, `Đã cài yt-dlp tại ${dest}`);
}

async function installArchiveSingleBinary(
  jobId: string,
  url: string,
  archiveName: string,
  binaryName: string,
  label: string
): Promise<string> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `km-${binaryName}-`));
  try {
    const exeName = process.platform === 'win32' ? `${binaryName}.exe` : binaryName;
    const dest = path.join(BIN_DIR, exeName);
    const archivePath = path.join(tmpDir, archiveName);
    appendJobLog(jobId, `Đang tải ${label} (${archiveName})...`);
    await downloadFile(url, archivePath);
    await extractArchive(archivePath, tmpDir);

    const src = findFileRecursive(tmpDir, exeName);
    if (!src) throw new Error(`Không tìm thấy binary ${exeName} sau khi giải nén.`);
    fs.copyFileSync(src, dest);
    makeExecutable(dest);
    return dest;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function installDenoBinary(jobId: string): Promise<void> {
  let asset = '';
  if (process.platform === 'win32') asset = 'deno-x86_64-pc-windows-msvc.zip';
  else if (process.platform === 'darwin' && process.arch === 'arm64') asset = 'deno-aarch64-apple-darwin.zip';
  else if (process.platform === 'darwin') asset = 'deno-x86_64-apple-darwin.zip';
  else if (process.arch === 'arm64') asset = 'deno-aarch64-unknown-linux-gnu.zip';
  else asset = 'deno-x86_64-unknown-linux-gnu.zip';

  const url = `https://github.com/denoland/deno/releases/latest/download/${asset}`;
  const dest = await installArchiveSingleBinary(jobId, url, asset, 'deno', 'Deno JS runtime');
  appendJobLog(jobId, `Đã cài Deno tại ${dest}`);
}

async function ensureUvBinary(jobId: string): Promise<string> {
  const existing = getUvPath();
  if (await checkBinaryVersion(existing, ['--version'])) {
    return existing;
  }

  let asset = '';
  if (process.platform === 'win32') asset = 'uv-x86_64-pc-windows-msvc.zip';
  else if (process.platform === 'darwin' && process.arch === 'arm64') asset = 'uv-aarch64-apple-darwin.tar.gz';
  else if (process.platform === 'darwin') asset = 'uv-x86_64-apple-darwin.tar.gz';
  else if (process.arch === 'arm64') asset = 'uv-aarch64-unknown-linux-gnu.tar.gz';
  else asset = 'uv-x86_64-unknown-linux-gnu.tar.gz';

  const url = `https://github.com/astral-sh/uv/releases/latest/download/${asset}`;
  return installArchiveSingleBinary(jobId, url, asset, 'uv', 'uv Python manager');
}

async function ensureAiVenv(jobId: string, uvBin: string): Promise<string> {
  const pyExe =
    process.platform === 'win32'
      ? path.join(AI_VENV_DIR, 'Scripts', 'python.exe')
      : path.join(AI_VENV_DIR, 'bin', 'python');

  if (fs.existsSync(pyExe)) return pyExe;

  appendJobLog(jobId, 'Đang tạo môi trường Python 3.12 độc lập (ai-venv)...');
  const res = await runCmd(
    uvBin,
    ['venv', '--python', '3.12', '--managed-python', AI_VENV_DIR],
    (line) => appendJobLog(jobId, line)
  );
  if (res.code !== 0 || !fs.existsSync(pyExe)) {
    throw new Error(`Không thể tạo Python venv: ${res.stderr.slice(-400)}`);
  }
  return pyExe;
}

export function startSetupInstallJob(options: SetupInstallOptions): SetupJob {
  ensureStorageDirs();
  const jobId = nanoid(10);
  const job: SetupJob = {
    id: jobId,
    status: 'queued',
    progress: 0,
    currentStep: 'init',
    message: 'Đang chuẩn bị cài đặt...',
    logs: [],
    createdAt: Date.now(),
  };
  setupJobs.set(jobId, job);

  void runSetupInstallJob(jobId, options);
  return job;
}

async function runSetupInstallJob(jobId: string, options: SetupInstallOptions): Promise<void> {
  try {
    const status = await getSetupStatus();
    const needFfmpeg =
      options.installFfmpeg ||
      !status.items.ffmpeg.installed ||
      !status.items.ffmpeg.hasRubberband ||
      !status.items.ffmpeg.hasLibass ||
      !status.items.ffprobe.installed;
    const needYtDlp = options.updateYtDlp || options.installYtDlp || !status.items.ytDlp.installed;
    const needDeno = !status.items.deno.installed;
    const needAi = Boolean(options.installAiCore || options.installDemucs || options.installMdx);

    const stepsCount =
      (needFfmpeg ? 1 : 0) + (needYtDlp ? 1 : 0) + (needDeno ? 1 : 0) + (needAi ? 2 : 0);
    let completedSteps = 0;
    const advance = (step: string, message: string) => {
      const pct = stepsCount > 0 ? Math.min(95, Math.round((completedSteps / stepsCount) * 100)) : 50;
      updateSetupJob(jobId, { status: 'running', currentStep: step, message, progress: pct });
    };

    if (needFfmpeg) {
      advance('ffmpeg', 'Đang cài đặt FFmpeg & FFprobe...');
      await installFfmpegBinaries(jobId);
      completedSteps++;
    }

    if (needYtDlp) {
      advance('yt-dlp', 'Đang cài đặt yt-dlp...');
      await installYtDlpBinary(jobId);
      completedSteps++;
    }

    if (needDeno) {
      advance('deno', 'Đang cài đặt Deno JS runtime cho yt-dlp...');
      await installDenoBinary(jobId);
      completedSteps++;
    }

    if (needAi) {
      advance('python', 'Đang chuẩn bị Python Runtime (uv)...');
      const uvBin = await ensureUvBinary(jobId);
      const venvPython = await ensureAiVenv(jobId, uvBin);
      completedSteps++;

      advance('ai-packages', 'Đang cài đặt thư viện AI (có thể mất vài phút)...');
      if (options.useCuda && process.platform !== 'darwin') {
        appendJobLog(jobId, 'Đang cài đặt PyTorch CUDA...');
        const cudaRes = await runCmd(
          uvBin,
          [
            'pip',
            'install',
            '--python',
            venvPython,
            'torch',
            'torchaudio',
            '--index-url',
            'https://download.pytorch.org/whl/cu124',
          ],
          (line) => appendJobLog(jobId, line)
        );
        if (cudaRes.code !== 0) {
          throw new Error(`Cài PyTorch CUDA thất bại: ${cudaRes.stderr.slice(-400)}`);
        }
      }

      const pkgs: string[] = [];
      if (options.installAiCore) pkgs.push('openai-whisper', 'librosa', 'soundfile');
      if (options.installDemucs) pkgs.push('demucs', 'soundfile');
      if (options.installMdx) {
        pkgs.push(options.useCuda && process.platform !== 'darwin' ? 'audio-separator[gpu]' : 'audio-separator[cpu]');
      }

      const uniquePkgs = [...new Set(pkgs)];
      if (uniquePkgs.length > 0) {
        appendJobLog(jobId, `Đang cài gói: ${uniquePkgs.join(', ')}`);
        const pipRes = await runCmd(
          uvBin,
          ['pip', 'install', '--python', venvPython, ...uniquePkgs],
          (line) => appendJobLog(jobId, line)
        );
        if (pipRes.code !== 0) {
          throw new Error(`Cài đặt thư viện AI thất bại: ${pipRes.stderr.slice(-400)}`);
        }
      }
      completedSteps++;
    }

    updateSetupJob(jobId, {
      status: 'completed',
      progress: 100,
      currentStep: 'done',
      message: 'Hoàn tất cài đặt môi trường!',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cài đặt thất bại';
    appendJobLog(jobId, `LỖI: ${message}`);
    updateSetupJob(jobId, {
      status: 'failed',
      message,
      error: message,
    });
  }
}
