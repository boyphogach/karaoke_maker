import { Router } from 'express';
import fs from 'node:fs';
import { z } from 'zod';
import {
  checkAudioSeparatorAvailable,
  checkDemucsAvailable,
  checkWhisperAvailable,
  detectSongKey,
  getStemJob,
  getTranscribeJob,
  startTranscribeJob,
  startVocalRemovalJob,
  stemEvents,
  transcribeEvents,
} from '../services/ai.service.js';
import { getCachedVideo, loadYoutubeVideo } from '../services/youtube.service.js';

const router = Router();

const loadSchema = z.object({
  url: z.string().url('URL không hợp lệ'),
});

function streamFileWithRange(
  filePath: string,
  contentType: string,
  req: import('express').Request,
  res: import('express').Response
): void {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'File không tồn tại' });
    return;
  }
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunkSize = end - start + 1;
    const file = fs.createReadStream(filePath, { start, end });
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
    });
    file.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
    });
    fs.createReadStream(filePath).pipe(res);
  }
}

router.get('/ai-status', async (_req, res) => {
  const [demucsAvailable, audioSeparatorAvailable, whisperAvailable] = await Promise.all([
    checkDemucsAvailable(),
    checkAudioSeparatorAvailable(),
    checkWhisperAvailable(),
  ]);
  res.json({ demucsAvailable, audioSeparatorAvailable, whisperAvailable });
});

router.post('/load', async (req, res) => {
  try {
    const parsed = loadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors[0]?.message || 'URL không hợp lệ' });
      return;
    }
    const info = await loadYoutubeVideo(parsed.data.url);
    res.json({
      id: info.id,
      youtubeUrl: info.youtubeUrl,
      title: info.title,
      author: info.author,
      duration: info.duration,
      thumbnail: info.thumbnail,
      hasVocalRemoved: info.hasVocalRemoved,
      streamUrl: `/api/videos/${info.id}/stream`,
      beatUrl: info.hasVocalRemoved ? `/api/videos/${info.id}/beat` : null,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Không thể tải video YouTube',
    });
  }
});

router.get('/:id/stream', (req, res) => {
  const video = getCachedVideo(req.params.id);
  if (!video) {
    res.status(404).json({ error: 'Video không tồn tại trong cache' });
    return;
  }
  streamFileWithRange(video.filePath, 'video/mp4', req, res);
});

router.get('/:id/beat', (req, res) => {
  const video = getCachedVideo(req.params.id);
  if (!video || !video.beatAudioPath) {
    res.status(404).json({ error: 'Chưa có bản beat tách giọng cho video này' });
    return;
  }
  streamFileWithRange(video.beatAudioPath, 'audio/wav', req, res);
});

router.get('/:id/key', async (req, res) => {
  try {
    res.json(await detectSongKey(req.params.id));
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Không thể dò tone bài hát',
    });
  }
});

router.post('/:id/separate', (req, res) => {
  try {
    const engine = req.body?.engine === 'mdx' ? 'mdx' : 'demucs';
    const force = Boolean(req.body?.force);
    const job = startVocalRemovalJob(req.params.id, engine, force);
    res.json({ jobId: job.id, job });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Không thể bắt đầu tách giọng',
    });
  }
});

router.get('/separate/:jobId/events', (req, res) => {
  const { jobId } = req.params;
  const initial = getStemJob(jobId);
  if (!initial) {
    res.status(404).json({ error: 'Không tìm thấy job tách giọng' });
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
      stemEvents.off(`job:${jobId}`, listener);
      res.end();
    }
  };

  stemEvents.on(`job:${jobId}`, listener);
  req.on('close', () => {
    stemEvents.off(`job:${jobId}`, listener);
  });
});

router.post('/:id/transcribe', (req, res) => {
  try {
    const language = typeof req.body?.language === 'string' ? req.body.language : 'vi';
    const modelSize = typeof req.body?.modelSize === 'string' ? req.body.modelSize : 'medium';
    const promptHint = typeof req.body?.promptHint === 'string' ? req.body.promptHint : '';
    const job = startTranscribeJob(req.params.id, language, modelSize, promptHint);
    res.json({ jobId: job.id, job });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Không thể bắt đầu nhận diện lời',
    });
  }
});

router.get('/transcribe/:jobId/events', (req, res) => {
  const { jobId } = req.params;
  const initial = getTranscribeJob(jobId);
  if (!initial) {
    res.status(404).json({ error: 'Không tìm thấy job nhận diện lời' });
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
      transcribeEvents.off(`job:${jobId}`, listener);
      res.end();
    }
  };

  transcribeEvents.on(`job:${jobId}`, listener);
  req.on('close', () => {
    transcribeEvents.off(`job:${jobId}`, listener);
  });
});

export default router;
