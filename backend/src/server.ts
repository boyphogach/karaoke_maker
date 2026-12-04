import fs from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import exportRoutes from './routes/export.routes.js';
import setupRoutes from './routes/setup.routes.js';
import userRoutes from './routes/user.routes.js';
import videoRoutes from './routes/video.routes.js';
import { cleanupOldFiles, ensureStorageDirs } from './services/storage.service.js';

dotenv.config();

export interface StartServerOptions {
  port?: number;
  host?: string;
  staticDir?: string;
}

export interface RunningServer {
  app: express.Express;
  server: Server;
  port: number;
  close: () => Promise<void>;
}

export function createApp(options: { staticDir?: string } = {}): express.Express {
  ensureStorageDirs();

  const app = express();
  app.use(cors({ origin: '*' }));
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.use('/api/videos', videoRoutes);
  app.use('/api/export', exportRoutes);
  app.use('/api/setup', setupRoutes);
  app.use('/api', userRoutes);

  const staticDir = options.staticDir?.trim() || process.env.KARAOKE_STATIC_DIR?.trim();
  if (staticDir && fs.existsSync(staticDir)) {
    const resolvedStatic = path.resolve(staticDir);
    app.use(express.static(resolvedStatic));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexFile = path.join(resolvedStatic, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
        return;
      }
      next();
    });
  }

  return app;
}

export function startServer(options: StartServerOptions = {}): Promise<RunningServer> {
  const app = createApp({ staticDir: options.staticDir });
  const envPort = process.env.PORT !== undefined ? Number(process.env.PORT) : 4000;
  const requestedPort = options.port ?? (Number.isFinite(envPort) ? envPort : 4000);
  const host = options.host ?? process.env.HOST?.trim();

  // Cleanup expired exports/covers every 30 minutes
  const cleanupTimer = setInterval(() => {
    cleanupOldFiles();
  }, 30 * 60 * 1000);
  cleanupTimer.unref();

  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      clearInterval(cleanupTimer);
      reject(err);
    };

    const server = host
      ? app.listen(requestedPort, host)
      : app.listen(requestedPort);

    server.once('error', onError);
    server.once('listening', () => {
      server.off('error', onError);
      const addr = server.address() as AddressInfo | null;
      const actualPort = addr?.port ?? requestedPort;
      console.log(`🎤 Karaoke Maker Backend running on http://${host || 'localhost'}:${actualPort}`);

      resolve({
        app,
        server,
        port: actualPort,
        close: () =>
          new Promise<void>((resClose, rejClose) => {
            clearInterval(cleanupTimer);
            server.close((err) => (err ? rejClose(err) : resClose()));
          }),
      });
    });
  });
}

if (process.env.KARAOKE_EMBEDDED !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start Karaoke Maker Backend:', err);
    process.exit(1);
  });
}
