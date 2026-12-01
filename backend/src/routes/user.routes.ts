import { Router } from 'express';
import { z } from 'zod';
import { searchSyncedLyrics } from '../services/lyrics.service.js';
import {
  getHistory,
  getVocalProfile,
  saveVocalProfile,
} from '../services/storage.service.js';

const router = Router();

const profileSchema = z.object({
  name: z.string().min(1).max(40).default('Giọng của tôi'),
  minNote: z.string().min(1),
  maxNote: z.string().min(1),
  centerNote: z.string().min(1),
  centerFreq: z.number().positive(),
});

router.get('/history', (_req, res) => {
  res.json({ items: getHistory() });
});

router.get('/profile', (_req, res) => {
  res.json({ profile: getVocalProfile() });
});

router.post('/profile', (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Dữ liệu profile không hợp lệ' });
    return;
  }
  const saved = saveVocalProfile({
    ...parsed.data,
    updatedAt: Date.now(),
  });
  res.json({ profile: saved });
});

router.get('/lyrics/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.status(400).json({ error: 'Thiếu từ khoá tìm lời bài hát' });
    return;
  }
  try {
    const results = await searchSyncedLyrics(q);
    res.json({ results });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Không thể tìm lời bài hát',
    });
  }
});

export default router;
