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
import { COVERS_DIR, ensureStorageDirs } from '../services/storage.service.js';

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

const exportSchema = z.object({
  videoId: z.string().min(1),
  semitones: z.number().min(-12).max(12).default(0),
  tempo: z.number().min(0.5).max(1.5).default(1),
  normalizeLoudness: z.boolean().default(true),
  trimStart: z.number().min(0).optional(),
  trimEnd: z.number().min(0).optional(),
  format: z.enum(['mp4', 'mp3']).default('mp4'),
  aspectRatio: z.enum(['16:9', '9:16']).default('16:9'),
  watermarkText: z.string().max(60).optional(),
  useVocalRemoved: z.boolean().default(false),
  lrcContent: z.string().optional(),
  coverAudioFilename: z.string().optional(),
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
