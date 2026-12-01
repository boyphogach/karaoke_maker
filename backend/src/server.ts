import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import exportRoutes from './routes/export.routes.js';
import userRoutes from './routes/user.routes.js';
import videoRoutes from './routes/video.routes.js';
import { cleanupOldFiles, ensureStorageDirs } from './services/storage.service.js';

dotenv.config();
ensureStorageDirs();

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '5mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: Date.now() });
});

app.use('/api/videos', videoRoutes);
app.use('/api/export', exportRoutes);
app.use('/api', userRoutes);

// Cleanup expired exports/covers every 30 minutes
setInterval(() => {
  cleanupOldFiles();
}, 30 * 60 * 1000);

app.listen(PORT, () => {
  console.log(`🎤 Karaoke Maker Backend running on http://localhost:${PORT}`);
});
