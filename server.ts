import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import dotenv from 'dotenv';
import { and, eq, or } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import { wallpapers } from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import { verifyAdminAuthHeader } from './src/server/middleware/auth.ts';
import { adminRouter } from './src/server/routes/admin.ts';
import { adsRouter } from './src/server/routes/ads.ts';
import { publicRouter } from './src/server/routes/public.ts';
import { reportsRouter } from './src/server/routes/reports.ts';
import { seoRouter } from './src/server/routes/seo.ts';
import { submissionsRouter } from './src/server/routes/submissions.ts';
import { usersRouter } from './src/server/routes/users.ts';
import {
  buildPublicMediaUrl,
  normalizeStorageKey,
  readObjectWithMeta,
  recoverExistingMediaToDb,
} from './src/server/services/storage.ts';

dotenv.config();

async function serveMediaObject(req: Request, res: Response) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(405).end();
    return;
  }

  let relPath = '';
  try {
    relPath = normalizeStorageKey(decodeURIComponent(req.path));
  } catch {
    res.status(400).end();
    return;
  }

  try {
    // Submission uploads remain private until linked to a published wallpaper (or accessed by an approved admin)
    let isPrivateAdminRead = false;
    if (relPath.startsWith('submissions/')) {
      const apiMediaUrl = buildPublicMediaUrl(relPath);
      const legacyUrl = `/uploads/${relPath}`;
      const [published] = await db
        .select({ id: wallpapers.id })
        .from(wallpapers)
        .where(
          and(
            eq(wallpapers.isPublished, true),
            or(
              eq(wallpapers.imageUrl, apiMediaUrl),
              eq(wallpapers.thumbnailUrl, apiMediaUrl),
              eq(wallpapers.imageUrl, legacyUrl),
              eq(wallpapers.thumbnailUrl, legacyUrl),
              eq(wallpapers.storageKey, relPath),
              eq(wallpapers.thumbnailKey, relPath),
            ),
          ),
        )
        .limit(1);

      if (!published) {
        const authCheck = await verifyAdminAuthHeader(req.headers.authorization);
        if (!authCheck.ok) {
          res.status(403).json({ error: 'Forbidden: Unapproved submissions are private.' });
          return;
        }
        isPrivateAdminRead = true;
      }
    }

    const media = await readObjectWithMeta(relPath);
    if (!media) {
      res.status(404).end();
      return;
    }

    const etag = `"${media.sha256}"`;
    const cacheHeader = isPrivateAdminRead
      ? 'private, max-age=300'
      : 'public, max-age=31536000, immutable';

    res.setHeader('Content-Type', media.contentType);
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', cacheHeader);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }

    const isVideo = media.contentType.startsWith('video/');
    if (isVideo) {
      res.setHeader('Accept-Ranges', 'bytes');
    }

    const rangeHeader = isVideo ? req.headers.range : undefined;
    if (rangeHeader && rangeHeader.startsWith('bytes=')) {
      const parts = rangeHeader.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : media.sizeBytes - 1;
      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end >= media.sizeBytes ||
        start > end
      ) {
        res.status(416).setHeader('Content-Range', `bytes */${media.sizeBytes}`).end();
        return;
      }
      const chunk = media.data.subarray(start, end + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${media.sizeBytes}`);
      res.setHeader('Content-Length', String(chunk.length));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      res.send(chunk);
      return;
    }

    res.setHeader('Content-Length', String(media.sizeBytes));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    res.send(media.data);
  } catch (error) {
    console.error('Media serve error:', error);
    res.status(500).end();
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env['PORT'] || 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  // Trigger idempotent seed + legacy media recovery safely in background on first API/media request
  let initialized = false;
  const ensureInitialized = async () => {
    if (initialized) return;
    initialized = true;
    try {
      await ensureSeeded();
      await recoverExistingMediaToDb();
    } catch (err) {
      initialized = false;
      console.error('Startup DB/media init error:', err);
    }
  };

  app.use(['/api', '/uploads'], async (_req, _res, next) => {
    await ensureInitialized();
    next();
  });

  // Stable public PostgreSQL BYTEA media routes (both /api/media/* and legacy /uploads/*)
  app.use('/api/media', serveMediaObject);
  app.use('/uploads', serveMediaObject);

  // SEO endpoints
  app.use('/', seoRouter);

  // Modular REST APIs
  app.use('/api', publicRouter);
  app.use('/api/submissions', submissionsRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/ads', adsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/admin', adminRouter);

  // Clean JSON errors for upload validation limits
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Uploaded file exceeds the maximum allowed size limit.' });
        return;
      }
      res.status(400).json({ error: err.message || 'Invalid file upload.' });
      return;
    }
    next(err);
  });

  // Vite dev middleware or production static assets
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = fs.existsSync(path.resolve(import.meta.dirname, 'dist', 'index.html'))
      ? path.resolve(import.meta.dirname, 'dist')
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (
        (req.method !== 'GET' && req.method !== 'HEAD') ||
        req.path === '/api' ||
        req.path.startsWith('/api/') ||
        req.path === '/uploads' ||
        req.path.startsWith('/uploads/')
      ) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Lumixia server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Lumixia server:', err);
  process.exit(1);
});
