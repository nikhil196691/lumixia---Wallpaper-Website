import crypto from 'crypto';
import multer from 'multer';
import { Router } from 'express';
import { eq, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { categories, submissions, wallpapers } from '../../db/schema.ts';
import { getSettingValue } from '../../db/seed.ts';
import { createChallengeToken, verifyChallengeToken } from '../lib/auth.ts';
import { validateAndProcessImage } from '../lib/imageProcessor.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { verifyUserAuthHeader } from '../middleware/userAuth.ts';
import { storeObject } from '../services/storage.ts';

export const submissionsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB
    files: 1,
  },
});

const uploadRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 8,
  message: 'Too many submissions from your connection. Please wait a few minutes before uploading again.',
});

submissionsRouter.get('/challenge', (_req, res) => {
  res.json(createChallengeToken());
});

submissionsRouter.post('/', uploadRateLimiter, upload.single('image'), async (req, res) => {
  try {
    const enabled = await getSettingValue('submissionsEnabled', 'true');
    if (enabled !== 'true') {
      res.status(503).json({ error: 'Community submissions are temporarily paused.' });
      return;
    }

    // Honeypot spam check
    const websiteTrap = String(req.body?.['website'] ?? '').trim();
    if (websiteTrap.length > 0) {
      res.status(400).json({ error: 'Submission rejected by spam protection.' });
      return;
    }

    // Anti-bot challenge check
    const challengeToken = String(req.body?.['challengeToken'] ?? '');
    const challengeAnswer = String(req.body?.['challengeAnswer'] ?? '');
    if (!verifyChallengeToken(challengeToken, challengeAnswer)) {
      res.status(400).json({ error: 'Verification answer is incorrect or expired. Please try again.' });
      return;
    }

    const title = String(req.body?.['title'] ?? '').trim();
    const description = String(req.body?.['description'] ?? '').trim().slice(0, 1000);
    const categoryId = Number(req.body?.['categoryId'] ?? 0);
    const tagsText = String(req.body?.['tags'] ?? '').trim().slice(0, 240);
    const submitterEmail = String(req.body?.['email'] ?? '').trim().toLowerCase();
    const notifyOnReview = req.body?.['notifyOnReview'] === 'true' || req.body?.['notifyOnReview'] === true;
    const copyrightConfirmed = req.body?.['copyrightConfirmed'] === 'true' || req.body?.['copyrightConfirmed'] === true;

    if (title.length < 3 || title.length > 120) {
      res.status(400).json({ error: 'Title must be between 3 and 120 characters.' });
      return;
    }
    if (!copyrightConfirmed) {
      res.status(400).json({ error: 'You must confirm copyright and license rights before submitting.' });
      return;
    }
    if (submitterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submitterEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address or leave it blank.' });
      return;
    }
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'Please select a valid wallpaper image file (JPEG, PNG, or WebP).' });
      return;
    }

    // Verify category exists
    let validCategoryId: number | null = null;
    if (categoryId > 0) {
      const [cat] = await db.select().from(categories).where(eq(categories.id, categoryId)).limit(1);
      if (!cat) {
        res.status(400).json({ error: 'Selected category does not exist.' });
        return;
      }
      validCategoryId = cat.id;
    }

    // Rigorous magic-byte, resolution, corruption & thumbnail processing
    const processed = await validateAndProcessImage(req.file.buffer);

    // Duplicate check against existing published wallpapers or non-rejected submissions
    const [existingWp, existingSub] = await Promise.all([
      db.select({ id: wallpapers.id }).from(wallpapers).where(eq(wallpapers.fileHash, processed.fileHash)).limit(1),
      db
        .select({ id: submissions.id })
        .from(submissions)
        .where(
          or(
            eq(submissions.fileHash, processed.fileHash),
          ),
        )
        .limit(1),
    ]);

    if (existingWp[0] || existingSub[0]) {
      res.status(409).json({
        error: 'Duplicate image detected. This wallpaper already exists in Lumixia or our review queue.',
      });
      return;
    }

    const uid = crypto.randomUUID();
    const origKey = `submissions/originals/${uid}.${processed.extension}`;
    const thumbKey = `submissions/thumbnails/${uid}.webp`;

    const [savedOrig, savedThumb] = await Promise.all([
      storeObject(origKey, processed.originalBuffer, processed.mimeType),
      storeObject(thumbKey, processed.thumbnailBuffer, 'image/webp'),
    ]);

    const userAuth = req.headers.authorization?.startsWith('Bearer lmu.')
      ? await verifyUserAuthHeader(req.headers.authorization)
      : null;
    const ownerUserId = userAuth && userAuth.ok ? userAuth.user.id : null;

    const [created] = await db
      .insert(submissions)
      .values({
        title,
        description,
        imageUrl: savedOrig.url,
        thumbnailUrl: savedThumb.url,
        storageKey: savedOrig.storageKey,
        thumbnailKey: savedThumb.storageKey,
        categoryId: validCategoryId,
        tagsText,
        resolution: processed.resolution,
        width: processed.width,
        height: processed.height,
        deviceType: processed.deviceType,
        fileSize: processed.fileSize,
        mimeType: processed.mimeType,
        fileHash: processed.fileHash,
        ownerUserId,
        submitterEmail: userAuth && userAuth.ok ? userAuth.user.email : submitterEmail || null,
        notifyOnReview: Boolean(submitterEmail && notifyOnReview),
        copyrightConfirmed: true,
        status: 'pending',
      })
      .returning();

    res.status(201).json({
      submission: {
        id: created.id,
        title: created.title,
        resolution: created.resolution,
        deviceType: created.deviceType,
        fileSize: created.fileSize,
        status: created.status,
        createdAt: created.createdAt,
      },
      message: 'Your wallpaper has been submitted to our moderation queue for review.',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to process wallpaper upload.';
    console.error('Submission upload error:', error);
    res.status(400).json({ error: message });
  }
});
