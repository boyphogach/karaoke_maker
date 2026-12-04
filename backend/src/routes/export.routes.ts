import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import {
  exportEvents,
  getExportJob,
  startExportJob,
} from '../services/ffmpeg.service.js';
import { ASSETS_DIR, BACKGROUNDS_DIR, COVERS_DIR, LOGOS_DIR, ensureStorageDirs } from '../services/storage.service.js';
import { probeVideoSize } from '../services/watermark.service.js';

const router = Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureStorageDirs();
    cb(null, COVERS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.webm';
    cb(null, `cover_${nanoid(8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
});

// Fonts that ship with Windows (same list as the frontend picker)
const LYRIC_FONTS = [
  'Arial',
  'Segoe UI',
  'Tahoma',
  'Verdana',
  'Trebuchet MS',
  'Georgia',
  'Times New Roman',
  'Impact',
  'Comic Sans MS',
  'Bahnschrift',
  'Consolas',
] as const;
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const BACKGROUND_NAME = /^bg_[A-Za-z0-9_-]{6,}\.(png|jpg|webp)$/;
const LOGO_NAME = /^logo_[A-Za-z0-9_-]{6,}\.(png|jpg|webp)$/;

const exportSchema = z.object({
  videoId: z.string().min(1),
  semitones: z.number().min(-12).max(12).default(0),
  tempo: z.number().min(0.5).max(1.5).default(1),
  normalizeLoudness: z.boolean().default(true),
  trimStart: z.number().min(0).optional(),
  trimEnd: z.number().min(0).optional(),
  format: z.enum(['mp4', 'mp3']).default('mp4'),
  aspectRatio: z.enum(['16:9', '9:16']).default('16:9'),
  watermark: z
    .object({
      text: z.string().max(60),
      // 'default' is the bundled channel icon
      logoFilename: z
        .string()
        .refine((v) => v === 'default' || LOGO_NAME.test(v), 'Tên logo không hợp lệ')
        .nullable(),
      logoAspect: z.number().min(0.2).max(5).nullable(),
      logoShape: z.enum(['circle', 'square']).default('circle'),
      position: z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']),
      layout: z.enum(['side', 'stack']),
      opacity: z.number().min(0.2).max(1),
      sizeScale: z.number().min(0.6).max(2),
      textColor: hexColor,
      fontFamily: z.enum(LYRIC_FONTS),
      bold: z.boolean(),
      shadow: z.boolean(),
    })
    .optional(),
  background: z
    .object({
      mode: z.enum(['video', 'image']),
      imageFilename: z.string().regex(BACKGROUND_NAME).nullable(),
    })
    .optional(),
  useVocalRemoved: z.boolean().default(false),
  lrcContent: z.string().optional(),
  lyricStyle: z
    .object({
      fontFamily: z.enum(LYRIC_FONTS),
      sizeScale: z.number().min(0.7).max(1.4),
      baseColor: hexColor,
      activeColor: hexColor,
      outlineColor: hexColor,
      outlineScale: z.number().min(0).max(2),
      bold: z.boolean(),
      italic: z.boolean(),
      uppercase: z.boolean(),
      shadow: z.boolean(),
      layout: z.enum(['alternate', 'center', 'left']),
      raise: z.number().min(0).max(25),
    })
    .optional(),
  coverAudioFilename: z.string().optional(),
});

const LOGO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const logoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureStorageDirs();
      cb(null, LOGOS_DIR);
    },
    // The extension comes from the checked mimetype, never from the client's file name
    filename: (_req, file, cb) => cb(null, `logo_${nanoid(10)}.${LOGO_EXT[file.mimetype]}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype in LOGO_EXT),
});

router.post('/logo-upload', logoUpload.single('logo'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Chỉ nhận ảnh PNG, JPG hoặc WebP (tối đa 5MB)' });
    return;
  }
  const size = await probeVideoSize(req.file.path);
  if (!size) {
    fs.rmSync(req.file.path, { force: true });
    res.status(400).json({ error: 'Không đọc được ảnh logo này' });
    return;
  }
  res.json({ filename: req.file.filename, width: size.width, height: size.height });
});

router.get('/logo/default', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(path.join(ASSETS_DIR, 'default-logo.png'));
});

router.get('/logo/:filename', (req, res) => {
  if (!LOGO_NAME.test(req.params.filename)) {
    res.status(404).json({ error: 'Logo không tồn tại' });
    return;
  }
  const filePath = path.join(LOGOS_DIR, req.params.filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Logo không tồn tại' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

const backgroundUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureStorageDirs();
      cb(null, BACKGROUNDS_DIR);
    },
    filename: (_req, file, cb) => cb(null, `bg_${nanoid(10)}.${LOGO_EXT[file.mimetype]}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, file.mimetype in LOGO_EXT),
});

router.post('/background-upload', backgroundUpload.single('image'), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Chỉ nhận ảnh PNG, JPG hoặc WebP (tối đa 10MB)' });
    return;
  }
  const size = await probeVideoSize(req.file.path);
  if (!size) {
    fs.rmSync(req.file.path, { force: true });
    res.status(400).json({ error: 'Không đọc được ảnh này' });
    return;
  }
  res.json({ filename: req.file.filename, width: size.width, height: size.height });
});

router.get('/background/:filename', (req, res) => {
  const filePath = path.join(BACKGROUNDS_DIR, req.params.filename);
  if (!BACKGROUND_NAME.test(req.params.filename) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Ảnh không tồn tại' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

router.post('/cover-upload', upload.single('audio'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Không nhận được file thu âm' });
    return;
  }
  res.json({ filename: req.file.filename });
});

router.post('/', (req, res) => {
  const parsed = exportSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Tham số export không hợp lệ' });
    return;
  }
  try {
    const job = startExportJob(parsed.data);
    res.json({ jobId: job.id, job });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Không thể tạo job export',
    });
  }
});

router.get('/:jobId/events', (req, res) => {
  const { jobId } = req.params;
  const initial = getExportJob(jobId);
  if (!initial) {
    res.status(404).json({ error: 'Không tìm thấy job export' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'close');
  res.flushHeaders();

  // SSE comment keeps idle streams alive: proxies drop them after ~90s of silence.
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 15000);
  res.on('close', () => clearInterval(heartbeat));

  const send = (data: unknown) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  send(initial);
  if (initial.status === 'done' || initial.status === 'error') {
    res.end();
    return;
  }

  const listener = (updated: typeof initial) => {
    send(updated);
    if (updated.status === 'done' || updated.status === 'error') {
      exportEvents.off(`job:${jobId}`, listener);
      res.end();
    }
  };

  exportEvents.on(`job:${jobId}`, listener);
  req.on('close', () => {
    exportEvents.off(`job:${jobId}`, listener);
  });
});

router.get('/:jobId/download', (req, res) => {
  const job = getExportJob(req.params.jobId);
  if (!job || job.status !== 'done' || !job.outputPath || !fs.existsSync(job.outputPath)) {
    res.status(404).json({ error: 'File xuất chưa sẵn sàng hoặc đã bị xoá' });
    return;
  }
  res.download(job.outputPath, job.outputFilename || path.basename(job.outputPath));
});

export default router;
