import { Router } from 'express';
import { z } from 'zod';
import {
  getSetupJob,
  getSetupStatus,
  setupEvents,
  startSetupInstallJob,
} from '../services/setup.service.js';
import {
  getYoutubeAuthSettings,
  saveYoutubeAuthSettings,
} from '../services/storage.service.js';

const router = Router();

const installSchema = z.object({
  installFfmpeg: z.boolean().optional(),
  installYtDlp: z.boolean().optional(),
  updateYtDlp: z.boolean().optional(),
  installAiCore: z.boolean().optional(),
  installDemucs: z.boolean().optional(),
  installMdx: z.boolean().optional(),
  useCuda: z.boolean().optional(),
});

router.get('/status', async (_req, res) => {
  try {
    const status = await getSetupStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Không thể kiểm tra trạng thái môi trường',
    });
  }
});

router.post('/install', (req, res) => {
  const parsed = installSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Tham số cài đặt không hợp lệ' });
    return;
  }
  const job = startSetupInstallJob(parsed.data);
  res.json({ job });
});

router.get('/jobs/:jobId', (req, res) => {
  const job = getSetupJob(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Không tìm thấy tiến trình cài đặt' });
    return;
  }
  res.json({ job });
});

router.get('/jobs/:jobId/events', (req, res) => {
  const { jobId } = req.params;
  const initial = getSetupJob(jobId);
  if (!initial) {
    res.status(404).json({ error: 'Không tìm thấy tiến trình cài đặt' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'close');
  res.flushHeaders();

  const heartbeat = setInterval(() => res.write(': ping\n\n'), 15000);
  res.on('close', () => clearInterval(heartbeat));

  const send = (data: unknown) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  send(initial);
  if (initial.status === 'completed' || initial.status === 'failed') {
    res.end();
    return;
  }

  const listener = (updated: typeof initial) => {
    send(updated);
    if (updated.status === 'completed' || updated.status === 'failed') {
      setupEvents.off(`job:${jobId}`, listener);
      res.end();
    }
  };

  setupEvents.on(`job:${jobId}`, listener);
  req.on('close', () => {
    setupEvents.off(`job:${jobId}`, listener);
  });
});

const youtubeAuthSchema = z.object({
  mode: z.enum(['none', 'browser', 'cookies_file']),
  browser: z.string().max(40).optional(),
  cookiesText: z.string().max(500_000).optional(),
});

router.get('/youtube-auth', (_req, res) => {
  res.json(getYoutubeAuthSettings());
});

router.post('/youtube-auth', (req, res) => {
  const parsed = youtubeAuthSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Cấu hình xác thực YouTube không hợp lệ' });
    return;
  }
  const saved = saveYoutubeAuthSettings(parsed.data);
  res.json(saved);
});

export default router;
