import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { reports, wallpapers } from '../../db/schema.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';

export const reportsRouter = Router();

const reportLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Too many reports submitted recently. Please wait before submitting another report.',
});

const ALLOWED_REASONS = new Set(['copyright', 'inappropriate', 'broken', 'other']);

reportsRouter.post('/', reportLimiter, async (req, res) => {
  try {
    const wallpaperId = Number(req.body?.['wallpaperId'] ?? 0);
    const reason = String(req.body?.['reason'] ?? '').trim();
    const details = String(req.body?.['details'] ?? '').trim().slice(0, 1500);
    const reporterEmail = String(req.body?.['reporterEmail'] ?? '').trim().toLowerCase();

    if (!wallpaperId || !ALLOWED_REASONS.has(reason)) {
      res.status(400).json({ error: 'Valid wallpaper and report reason are required.' });
      return;
    }
    if (details.length < 10) {
      res.status(400).json({ error: 'Please provide at least 10 characters explaining the report.' });
      return;
    }
    if (reporterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    const [wp] = await db.select({ id: wallpapers.id }).from(wallpapers).where(eq(wallpapers.id, wallpaperId)).limit(1);
    if (!wp) {
      res.status(404).json({ error: 'Referenced wallpaper was not found.' });
      return;
    }

    const [created] = await db
      .insert(reports)
      .values({
        wallpaperId,
        reason,
        details,
        reporterEmail: reporterEmail || null,
        status: 'open',
      })
      .returning();

    res.status(201).json({
      report: { id: created.id, status: created.status },
      message: 'Your report has been received and logged for review.',
    });
  } catch (error) {
    console.error('Report submission error:', error);
    res.status(500).json({ error: 'Unable to submit report.' });
  }
});
