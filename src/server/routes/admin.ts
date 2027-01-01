import crypto from 'crypto';
import multer from 'multer';
import { Router } from 'express';
import { and, asc, count, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  adminAccessRequests,
  admins,
  advertisementEvents,
  advertisements,
  categories,
  downloadEvents,
  moderationLogs,
  reports,
  siteSettings,
  submissions,
  users,
  viewEvents,
  wallpapers,
} from '../../db/schema.ts';
import {
  getConfiguredAllowedEmails,
  getConfiguredOwnerEmail,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  safeCompareStrings,
  signAdminToken,
  verifyPassword,
} from '../lib/auth.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getTagsMapForWallpapers, isSafeHttpUrl, slugify, syncWallpaperTags } from '../lib/helpers.ts';
import { validateAndProcessImage } from '../lib/imageProcessor.ts';
import { sendSubmissionDecisionEmail } from '../lib/mailer.ts';
import { requireAdmin, requireOwner, requireRole, type AdminRequest } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { deleteObject, readObjectWithMeta, storeObject } from '../services/storage.ts';

export const adminRouter = Router();

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'Too many login attempts. Please wait 15 minutes before trying again.',
});

const adminUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
    files: 1,
  },
});

async function uniqueWallpaperSlug(baseTitle: string): Promise<string> {
  const base = slugify(baseTitle);
  const existing = await db.select({ id: wallpapers.id }).from(wallpapers).where(eq(wallpapers.slug, base)).limit(1);
  if (!existing[0]) return base;
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

// ---------- AUTH ENDPOINTS ----------

const requestAccessRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many access requests. Please try again later.',
});

const requireContentAdmin = requireRole('super_admin', 'admin');

adminRouter.get('/auth/status', async (_req, res) => {
  try {
    const envPass = process.env['ADMIN_PASSWORD']?.trim();
    const [{ value: totalAdmins }] = await db.select({ value: count() }).from(admins);

    // Bootstrap is strictly locked once ANY admin record exists in the database
    const needsBootstrap = !envPass && Number(totalAdmins) === 0;
    res.json({
      needsBootstrap,
      hasEnvAdmin: Boolean(envPass),
    });
  } catch (error) {
    console.error('Auth status check error:', error);
    res.status(500).json({ error: 'Unable to check admin authentication status.' });
  }
});

adminRouter.post('/auth/bootstrap', loginRateLimiter, async (req, res) => {
  try {
    const envPass = process.env['ADMIN_PASSWORD']?.trim();
    if (envPass) {
      res.status(403).json({ error: 'Bootstrap is disabled because environment admin credentials are active.' });
      return;
    }

    const username = String(req.body?.['username'] ?? '').trim().toLowerCase();
    const email = normalizeEmail(req.body?.['email']);
    const password = String(req.body?.['password'] ?? '');
    const displayName = String(req.body?.['displayName'] ?? 'Lumixia Owner').trim().slice(0, 80) || 'Lumixia Owner';

    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      res.status(400).json({ error: 'Username must be 3-32 characters (letters, numbers, _, ., -).' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid administrator email.' });
      return;
    }
    const configuredOwnerEmail = getConfiguredOwnerEmail();
    if (configuredOwnerEmail && email !== configuredOwnerEmail) {
      res.status(403).json({ error: 'Bootstrap email must match the configured owner email.' });
      return;
    }
    if (password.length < 10) {
      res.status(400).json({ error: 'Password must be at least 10 characters.' });
      return;
    }

    const passwordHash = hashPassword(password);

    const outcome = await db.transaction(async (tx) => {
      // Lock table check so concurrent requests cannot race bootstrap
      await tx.execute(sql`LOCK TABLE admins IN SHARE ROW EXCLUSIVE MODE`);
      const [{ value: totalAdmins }] = await tx.select({ value: count() }).from(admins);
      if (Number(totalAdmins) > 0) {
        return { locked: true as const };
      }

      const [inserted] = await tx
        .insert(admins)
        .values({
          username,
          email,
          passwordHash,
          displayName,
          role: 'super_admin',
          isActive: true,
          approvedAt: new Date(),
          lastLoginAt: new Date(),
        })
        .returning();

      return { locked: false as const, adminRow: inserted };
    });

    if (outcome.locked) {
      res.status(403).json({ error: 'Administrator account has already been initialized.' });
      return;
    }

    const { adminRow } = outcome;
    const token = signAdminToken(adminRow.id, adminRow.tokenVersion);
    res.status(201).json({
      token,
      admin: {
        id: adminRow.id,
        username: adminRow.username,
        email: adminRow.email,
        displayName: adminRow.displayName,
        role: adminRow.role,
      },
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    res.status(500).json({ error: 'Failed to initialize administrator account.' });
  }
});

adminRouter.post('/auth/login', loginRateLimiter, async (req, res) => {
  try {
    const identifier = String(req.body?.['identifier'] ?? '').trim().toLowerCase();
    const password = String(req.body?.['password'] ?? '');

    if (!identifier || !password) {
      res.status(400).json({ error: 'Username or email and password are required.' });
      return;
    }

    // Check env override first if explicitly configured
    const envPass = process.env['ADMIN_PASSWORD']?.trim();
    const envEmail = getConfiguredOwnerEmail() || '';
    const envUser = (process.env['ADMIN_USERNAME']?.trim() || '').toLowerCase();

    const matchesEnvIdentifier = Boolean(
      envPass && ((envEmail && identifier === envEmail) || (envUser && identifier === envUser)),
    );

    if (envPass && matchesEnvIdentifier) {
      if (safeCompareStrings(password, envPass)) {
        const lookupEmail = envEmail || 'owner@lumixia.app';
        const lookupUser = envUser || 'owner';
        const [existing] = await db
          .select()
          .from(admins)
          .where(or(eq(admins.email, lookupEmail), eq(admins.username, lookupUser)))
          .limit(1);

        if (existing && !existing.isActive) {
          res.status(403).json({ error: 'This administrator account has been disabled.' });
          return;
        }

        let adminRow = existing;
        if (!adminRow) {
          const [inserted] = await db
            .insert(admins)
            .values({
              username: lookupUser,
              email: lookupEmail,
              displayName: 'Lumixia Owner',
              role: 'super_admin',
              isActive: true,
              approvedAt: new Date(),
              lastLoginAt: new Date(),
            })
            .returning();
          adminRow = inserted;
        } else {
          const [updated] = await db
            .update(admins)
            .set({ lastLoginAt: new Date() })
            .where(eq(admins.id, adminRow.id))
            .returning();
          adminRow = updated;
        }

        const token = signAdminToken(adminRow.id, adminRow.tokenVersion);
        res.json({
          token,
          admin: {
            id: adminRow.id,
            username: adminRow.username,
            email: adminRow.email,
            displayName: adminRow.displayName,
            role: adminRow.role,
          },
        });
        return;
      }
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    // Otherwise check DB scrypt hash against approved/active allowlist
    const [adminRow] = await db
      .select()
      .from(admins)
      .where(or(eq(admins.email, identifier), eq(admins.username, identifier)))
      .limit(1);

    if (!adminRow || !adminRow.isActive || !adminRow.passwordHash) {
      res.status(401).json({ error: 'Invalid username, email, or password.' });
      return;
    }

    if (!verifyPassword(password, adminRow.passwordHash)) {
      res.status(401).json({ error: 'Invalid username, email, or password.' });
      return;
    }

    await db.update(admins).set({ lastLoginAt: new Date() }).where(eq(admins.id, adminRow.id));

    const token = signAdminToken(adminRow.id, adminRow.tokenVersion);
    res.json({
      token,
      admin: {
        id: adminRow.id,
        username: adminRow.username,
        email: adminRow.email,
        displayName: adminRow.displayName,
        role: adminRow.role,
      },
    });
  } catch (error) {
    console.error('Admin login error:', error);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

adminRouter.post('/auth/google', loginRateLimiter, async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Google ID token.' });
      return;
    }
    const idToken = authHeader.slice('Bearer '.length).trim();
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = normalizeEmail(decoded.email);

    if (!email || decoded.email_verified !== true) {
      res.status(403).json({
        error: 'A verified Google email address is required for administrator sign-in.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }

    const [byUid] = await db.select().from(admins).where(eq(admins.uid, decoded.uid)).limit(1);
    let adminRow = byUid;

    if (!adminRow) {
      const [byEmail] = await db.select().from(admins).where(eq(admins.email, email)).limit(1);
      if (byEmail) {
        if (byEmail.uid && byEmail.uid !== decoded.uid) {
          res.status(403).json({
            error: 'This email is already linked to a different Google identity.',
            code: 'UID_MISMATCH',
          });
          return;
        }
        if (!byEmail.isActive) {
          res.status(403).json({
            error: 'This administrator account has been disabled or revoked.',
            code: 'ACCOUNT_DISABLED',
          });
          return;
        }
        const [updated] = await db
          .update(admins)
          .set({ uid: decoded.uid, lastLoginAt: new Date() })
          .where(eq(admins.id, byEmail.id))
          .returning();
        adminRow = updated;
      } else {
        // Strictly check explicit server-side environment allowlist ONLY (no open auto-provisioning)
        const ownerEmail = getConfiguredOwnerEmail();
        const allowedEmails = getConfiguredAllowedEmails();
        const isEnvOwner = Boolean(ownerEmail && email === ownerEmail);
        const isEnvAllowed = allowedEmails.includes(email);

        if (isEnvOwner || isEnvAllowed) {
          const [inserted] = await db
            .insert(admins)
            .values({
              uid: decoded.uid,
              email,
              displayName: decoded.name || (isEnvOwner ? 'Owner' : 'Administrator'),
              role: isEnvOwner ? 'super_admin' : 'admin',
              isActive: true,
              approvedAt: new Date(),
              lastLoginAt: new Date(),
            })
            .returning();
          adminRow = inserted;
        } else {
          res.status(403).json({
            error: 'This Google account is not approved to administer Lumixia.',
            code: 'NOT_AUTHORIZED',
            canRequestAccess: true,
          });
          return;
        }
      }
    } else {
      if (!adminRow.isActive) {
        res.status(403).json({
          error: 'This administrator account has been disabled or revoked.',
          code: 'ACCOUNT_DISABLED',
        });
        return;
      }
      await db.update(admins).set({ lastLoginAt: new Date() }).where(eq(admins.id, adminRow.id));
    }

    res.json({
      admin: {
        id: adminRow.id,
        username: adminRow.username,
        email: adminRow.email,
        displayName: adminRow.displayName,
        role: adminRow.role,
      },
    });
  } catch (error) {
    console.error('Google admin auth error:', error);
    res.status(401).json({ error: 'Google sign-in verification failed.' });
  }
});

// Allows an unapproved verified Google user to request access (never grants admin privileges)
adminRouter.post('/auth/request-access', requestAccessRateLimiter, async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Verified Google sign-in is required to request access.' });
      return;
    }

    const idToken = authHeader.slice('Bearer '.length).trim();
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = normalizeEmail(decoded.email);
    if (!email || decoded.email_verified !== true) {
      res.status(403).json({ error: 'A verified Google email address is required.' });
      return;
    }

    const note = String(req.body?.['note'] ?? '').trim().slice(0, 300);
    const displayName = String(decoded.name || '').trim().slice(0, 80);

    const [existingAdmin] = await db.select({ id: admins.id, isActive: admins.isActive }).from(admins).where(eq(admins.email, email)).limit(1);
    if (existingAdmin?.isActive) {
      res.status(409).json({ error: 'This account is already approved. Try signing in again.' });
      return;
    }

    const [existingReq] = await db
      .select()
      .from(adminAccessRequests)
      .where(eq(adminAccessRequests.email, email))
      .limit(1);

    if (existingReq) {
      if (existingReq.status === 'pending') {
        res.status(200).json({ ok: true, message: 'Your access request is already pending owner review.' });
        return;
      }
      await db
        .update(adminAccessRequests)
        .set({
          uid: decoded.uid,
          displayName,
          note,
          status: 'pending',
          reviewedBy: null,
          reviewedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(adminAccessRequests.id, existingReq.id));
    } else {
      await db.insert(adminAccessRequests).values({
        uid: decoded.uid,
        email,
        displayName,
        note,
        status: 'pending',
      });
    }

    res.status(201).json({
      ok: true,
      message: 'Access request submitted. The site owner must approve your email before you can sign in.',
    });
  } catch (error) {
    console.error('Access request error:', error);
    res.status(401).json({ error: 'Could not verify your Google account to submit the request.' });
  }
});

adminRouter.post('/auth/logout', requireAdmin, async (req: AdminRequest, res) => {
  try {
    if (req.admin) {
      await db
        .update(admins)
        .set({ tokenVersion: sql`${admins.tokenVersion} + 1` })
        .where(eq(admins.id, req.admin.id));
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

adminRouter.get('/auth/me', requireAdmin, (req: AdminRequest, res) => {
  res.json({ admin: req.admin });
});

// ---------- ANALYTICS & OVERVIEW ----------

adminRouter.get('/analytics', requireAdmin, async (req, res) => {
  try {
    const range = String(req.query['range'] ?? '30d');
    const customFrom = String(req.query['from'] ?? '');
    const customTo = String(req.query['to'] ?? '');

    const now = new Date();
    let startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    let endDate = now;

    if (range === 'today') {
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (range === '7d') {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (range === 'custom' && customFrom) {
      const parsedFrom = new Date(customFrom);
      if (!Number.isNaN(parsedFrom.getTime())) startDate = parsedFrom;
      if (customTo) {
        const parsedTo = new Date(customTo);
        if (!Number.isNaN(parsedTo.getTime())) {
          parsedTo.setHours(23, 59, 59, 999);
          endDate = parsedTo;
        }
      }
    }

    const [
      [{ value: totalWallpapers }],
      [{ value: totalCategories }],
      [{ totalDownloads, totalViews }],
      [{ value: pendingSubmissions }],
      [{ value: approvedSubmissions }],
      [{ value: rejectedSubmissions }],
      [{ value: activeAds }],
      [{ value: openReports }],
      [{ totalImpressions, totalClicks }],
      topDownloaded,
      topViewed,
      popularCategories,
      dailyDownloads,
      dailyViews,
      rangeSubmissions,
    ] = await Promise.all([
      db.select({ value: count() }).from(wallpapers),
      db.select({ value: count() }).from(categories),
      db
        .select({
          totalDownloads: sql<number>`coalesce(sum(${wallpapers.downloadCount}), 0)`,
          totalViews: sql<number>`coalesce(sum(${wallpapers.viewCount}), 0)`,
        })
        .from(wallpapers),
      db.select({ value: count() }).from(submissions).where(eq(submissions.status, 'pending')),
      db.select({ value: count() }).from(submissions).where(eq(submissions.status, 'approved')),
      db.select({ value: count() }).from(submissions).where(eq(submissions.status, 'rejected')),
      db.select({ value: count() }).from(advertisements).where(eq(advertisements.isActive, true)),
      db.select({ value: count() }).from(reports).where(eq(reports.status, 'open')),
      db
        .select({
          totalImpressions: sql<number>`coalesce(sum(${advertisements.impressions}), 0)`,
          totalClicks: sql<number>`coalesce(sum(${advertisements.clicks}), 0)`,
        })
        .from(advertisements),
      db
        .select({
          id: wallpapers.id,
          title: wallpapers.title,
          slug: wallpapers.slug,
          thumbnailUrl: wallpapers.thumbnailUrl,
          resolution: wallpapers.resolution,
          downloadCount: wallpapers.downloadCount,
          viewCount: wallpapers.viewCount,
        })
        .from(wallpapers)
        .orderBy(desc(wallpapers.downloadCount))
        .limit(6),
      db
        .select({
          id: wallpapers.id,
          title: wallpapers.title,
          slug: wallpapers.slug,
          thumbnailUrl: wallpapers.thumbnailUrl,
          resolution: wallpapers.resolution,
          downloadCount: wallpapers.downloadCount,
          viewCount: wallpapers.viewCount,
        })
        .from(wallpapers)
        .orderBy(desc(wallpapers.viewCount))
        .limit(6),
      db
        .select({
          id: categories.id,
          name: categories.name,
          wallpaperCount: count(wallpapers.id),
          downloads: sql<number>`coalesce(sum(${wallpapers.downloadCount}), 0)`,
        })
        .from(categories)
        .leftJoin(wallpapers, eq(wallpapers.categoryId, categories.id))
        .groupBy(categories.id, categories.name)
        .orderBy(desc(sql`coalesce(sum(${wallpapers.downloadCount}), 0)`))
        .limit(8),
      db
        .select({
          day: sql<string>`to_char(${downloadEvents.createdAt}, 'YYYY-MM-DD')`,
          total: count(),
        })
        .from(downloadEvents)
        .where(and(gte(downloadEvents.createdAt, startDate), lte(downloadEvents.createdAt, endDate)))
        .groupBy(sql`to_char(${downloadEvents.createdAt}, 'YYYY-MM-DD')`)
        .orderBy(sql`to_char(${downloadEvents.createdAt}, 'YYYY-MM-DD')`),
      db
        .select({
          day: sql<string>`to_char(${viewEvents.createdAt}, 'YYYY-MM-DD')`,
          total: count(),
        })
        .from(viewEvents)
        .where(and(gte(viewEvents.createdAt, startDate), lte(viewEvents.createdAt, endDate)))
        .groupBy(sql`to_char(${viewEvents.createdAt}, 'YYYY-MM-DD')`)
        .orderBy(sql`to_char(${viewEvents.createdAt}, 'YYYY-MM-DD')`),
      db
        .select({
          status: submissions.status,
          total: count(),
        })
        .from(submissions)
        .where(and(gte(submissions.createdAt, startDate), lte(submissions.createdAt, endDate)))
        .groupBy(submissions.status),
    ]);

    const adEventsRange = await db
      .select({
        eventType: advertisementEvents.eventType,
        total: count(),
      })
      .from(advertisementEvents)
      .where(and(gte(advertisementEvents.createdAt, startDate), lte(advertisementEvents.createdAt, endDate)))
      .groupBy(advertisementEvents.eventType);

    const daySeriesMap = new Map<string, { day: string; downloads: number; views: number }>();
    for (const d of dailyDownloads) {
      daySeriesMap.set(d.day, { day: d.day, downloads: Number(d.total), views: 0 });
    }
    for (const v of dailyViews) {
      const existing = daySeriesMap.get(v.day) ?? { day: v.day, downloads: 0, views: 0 };
      existing.views = Number(v.total);
      daySeriesMap.set(v.day, existing);
    }

    const timeline = Array.from(daySeriesMap.values()).sort((a, b) => a.day.localeCompare(b.day));

    res.json({
      overview: {
        totalWallpapers: Number(totalWallpapers),
        totalCategories: Number(totalCategories),
        totalDownloads: Number(totalDownloads),
        totalViews: Number(totalViews),
        pendingSubmissions: Number(pendingSubmissions),
        approvedSubmissions: Number(approvedSubmissions),
        rejectedSubmissions: Number(rejectedSubmissions),
        activeAds: Number(activeAds),
        openReports: Number(openReports),
        totalAdImpressions: Number(totalImpressions),
        totalAdClicks: Number(totalClicks),
      },
      topDownloaded,
      topViewed,
      popularCategories: popularCategories.map((c) => ({
        ...c,
        wallpaperCount: Number(c.wallpaperCount),
        downloads: Number(c.downloads),
      })),
      timeline,
      rangeSubmissions: rangeSubmissions.map((r) => ({ status: r.status, total: Number(r.total) })),
      rangeAdEvents: adEventsRange.map((e) => ({ eventType: e.eventType, total: Number(e.total) })),
    });
  } catch (error) {
    console.error('Admin analytics error:', error);
    res.status(500).json({ error: 'Unable to load analytics.' });
  }
});

// ---------- WALLPAPER MANAGEMENT ----------

adminRouter.get('/wallpapers', requireAdmin, requireContentAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(wallpapers).orderBy(desc(wallpapers.createdAt));
    const catRows = await db.select().from(categories);
    const catMap = new Map(catRows.map((c) => [c.id, c]));
    const tagsMap = await getTagsMapForWallpapers(rows.map((r) => r.id));

    res.json({
      wallpapers: rows.map((w) => ({
        ...w,
        categoryName: w.categoryId ? catMap.get(w.categoryId)?.name ?? 'Uncategorized' : 'Uncategorized',
        tags: tagsMap.get(w.id) ?? [],
      })),
    });
  } catch (error) {
    console.error('Admin wallpapers fetch error:', error);
    res.status(500).json({ error: 'Unable to load wallpapers.' });
  }
});

adminRouter.get('/wallpapers/:id/media', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid wallpaper id.' });
      return;
    }
    const variant = String(req.query['variant'] ?? 'thumbnail') === 'original' ? 'original' : 'thumbnail';
    const [wp] = await db.select().from(wallpapers).where(eq(wallpapers.id, id)).limit(1);
    if (!wp) {
      res.status(404).json({ error: 'Wallpaper not found.' });
      return;
    }
    const key = variant === 'original' ? wp.storageKey : wp.thumbnailKey || wp.storageKey;
    const url = variant === 'original' ? wp.imageUrl : wp.thumbnailUrl || wp.imageUrl;
    const media = await readObjectWithMeta(key, url);
    if (!media) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    res.setHeader('Content-Type', media.contentType || (variant === 'original' ? wp.mimeType || 'image/jpeg' : 'image/webp'));
    res.setHeader('Content-Length', String(media.sizeBytes));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(media.data);
  } catch (error) {
    console.error('Admin wallpaper media error:', error);
    res.status(500).json({ error: 'Failed to load wallpaper preview.' });
  }
});

adminRouter.post('/wallpapers', requireAdmin, requireContentAdmin, adminUpload.single('image'), async (req, res) => {
  try {
    const title = String(req.body?.['title'] ?? '').trim();
    const description = String(req.body?.['description'] ?? '').trim();
    const categoryId = Number(req.body?.['categoryId'] ?? 0) || null;
    const tagsRaw = String(req.body?.['tags'] ?? '');
    const isFeatured = req.body?.['isFeatured'] === 'true' || req.body?.['isFeatured'] === true;
    const isPublished = req.body?.['isPublished'] !== 'false' && req.body?.['isPublished'] !== false;
    const sourceName = String(req.body?.['sourceName'] ?? 'Lumixia Curated').trim() || 'Lumixia Curated';
    const licenseType =
      String(req.body?.['licenseType'] ?? 'Lumixia Free Personal & Desktop License').trim() ||
      'Lumixia Free Personal & Desktop License';

    if (title.length < 2) {
      res.status(400).json({ error: 'Wallpaper title is required.' });
      return;
    }
    if (!req.file?.buffer) {
      res.status(400).json({ error: 'Wallpaper image file is required.' });
      return;
    }

    const processed = await validateAndProcessImage(req.file.buffer);
    const [dup] = await db
      .select({ id: wallpapers.id })
      .from(wallpapers)
      .where(eq(wallpapers.fileHash, processed.fileHash))
      .limit(1);

    if (dup) {
      res.status(409).json({ error: 'An identical wallpaper image already exists.' });
      return;
    }

    const slug = await uniqueWallpaperSlug(title);
    const uid = crypto.randomUUID();
    const [savedOrig, savedThumb] = await Promise.all([
      storeObject(`wallpapers/originals/${uid}.${processed.extension}`, processed.originalBuffer, processed.mimeType),
      storeObject(`wallpapers/thumbnails/${uid}.webp`, processed.thumbnailBuffer, 'image/webp'),
    ]);

    const [created] = await db
      .insert(wallpapers)
      .values({
        slug,
        title,
        description,
        imageUrl: savedOrig.url,
        thumbnailUrl: savedThumb.url,
        storageKey: savedOrig.storageKey,
        thumbnailKey: savedThumb.storageKey,
        categoryId,
        resolution: processed.resolution,
        width: processed.width,
        height: processed.height,
        deviceType: processed.deviceType,
        fileSize: processed.fileSize,
        mimeType: processed.mimeType,
        fileHash: processed.fileHash,
        dominantColor: processed.dominantColor,
        isFeatured,
        isPublished,
        sourceName,
        licenseType,
      })
      .returning();

    await syncWallpaperTags(created.id, tagsRaw);

    res.status(201).json({ wallpaper: created });
  } catch (error: unknown) {
    console.error('Admin wallpaper upload error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to upload wallpaper.' });
  }
});

adminRouter.patch('/wallpapers/:id', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(wallpapers).where(eq(wallpapers.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Wallpaper not found.' });
      return;
    }

    const title = req.body?.['title'] !== undefined ? String(req.body['title']).trim() : existing.title;
    const description =
      req.body?.['description'] !== undefined ? String(req.body['description']).trim() : existing.description;
    const categoryId =
      req.body?.['categoryId'] !== undefined ? Number(req.body['categoryId']) || null : existing.categoryId;
    const isFeatured =
      req.body?.['isFeatured'] !== undefined ? Boolean(req.body['isFeatured']) : existing.isFeatured;
    const isPublished =
      req.body?.['isPublished'] !== undefined ? Boolean(req.body['isPublished']) : existing.isPublished;
    const sourceName =
      req.body?.['sourceName'] !== undefined ? String(req.body['sourceName']).trim() : existing.sourceName;
    const licenseType =
      req.body?.['licenseType'] !== undefined ? String(req.body['licenseType']).trim() : existing.licenseType;
    const deviceType =
      req.body?.['deviceType'] !== undefined ? String(req.body['deviceType']).trim() : existing.deviceType;

    const [updated] = await db
      .update(wallpapers)
      .set({
        title,
        description,
        categoryId,
        isFeatured,
        isPublished,
        sourceName,
        licenseType,
        deviceType,
        updatedAt: new Date(),
      })
      .where(eq(wallpapers.id, id))
      .returning();

    if (req.body?.['tags'] !== undefined) {
      await syncWallpaperTags(id, req.body['tags']);
    }

    res.json({ wallpaper: updated });
  } catch (error) {
    console.error('Admin wallpaper update error:', error);
    res.status(500).json({ error: 'Failed to update wallpaper.' });
  }
});

adminRouter.post('/wallpapers/:id/replace', requireAdmin, requireContentAdmin, adminUpload.single('image'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(wallpapers).where(eq(wallpapers.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Wallpaper not found.' });
      return;
    }
    if (!req.file?.buffer) {
      res.status(400).json({ error: 'Replacement image file is required.' });
      return;
    }

    const processed = await validateAndProcessImage(req.file.buffer);
    const uid = crypto.randomUUID();
    const [savedOrig, savedThumb] = await Promise.all([
      storeObject(`wallpapers/originals/${uid}.${processed.extension}`, processed.originalBuffer, processed.mimeType),
      storeObject(`wallpapers/thumbnails/${uid}.webp`, processed.thumbnailBuffer, 'image/webp'),
    ]);

    const [updated] = await db
      .update(wallpapers)
      .set({
        imageUrl: savedOrig.url,
        thumbnailUrl: savedThumb.url,
        storageKey: savedOrig.storageKey,
        thumbnailKey: savedThumb.storageKey,
        resolution: processed.resolution,
        width: processed.width,
        height: processed.height,
        deviceType: processed.deviceType,
        fileSize: processed.fileSize,
        mimeType: processed.mimeType,
        fileHash: processed.fileHash,
        dominantColor: processed.dominantColor,
        updatedAt: new Date(),
      })
      .where(eq(wallpapers.id, id))
      .returning();

    await Promise.all([deleteObject(existing.storageKey), deleteObject(existing.thumbnailKey)]);

    res.json({ wallpaper: updated });
  } catch (error: unknown) {
    console.error('Admin wallpaper replace error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to replace wallpaper file.' });
  }
});

adminRouter.post('/wallpapers/bulk', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.['ids']) ? req.body['ids'].map(Number).filter((n: number) => n > 0) : [];
    const action = String(req.body?.['action'] ?? '');

    if (ids.length === 0) {
      res.status(400).json({ error: 'No wallpapers selected.' });
      return;
    }

    if (action === 'publish') {
      await db.update(wallpapers).set({ isPublished: true, updatedAt: new Date() }).where(inArray(wallpapers.id, ids));
    } else if (action === 'hide') {
      await db.update(wallpapers).set({ isPublished: false, updatedAt: new Date() }).where(inArray(wallpapers.id, ids));
    } else if (action === 'feature') {
      await db.update(wallpapers).set({ isFeatured: true, updatedAt: new Date() }).where(inArray(wallpapers.id, ids));
    } else if (action === 'unfeature') {
      await db.update(wallpapers).set({ isFeatured: false, updatedAt: new Date() }).where(inArray(wallpapers.id, ids));
    } else if (action === 'delete') {
      const targets = await db.select().from(wallpapers).where(inArray(wallpapers.id, ids));
      await db.delete(wallpapers).where(inArray(wallpapers.id, ids));
      for (const t of targets) {
        await Promise.all([deleteObject(t.storageKey), deleteObject(t.thumbnailKey)]);
      }
    } else {
      res.status(400).json({ error: 'Unsupported bulk action.' });
      return;
    }

    res.json({ ok: true, affected: ids.length });
  } catch (error) {
    console.error('Bulk action error:', error);
    res.status(500).json({ error: 'Bulk operation failed.' });
  }
});

adminRouter.delete('/wallpapers/:id', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(wallpapers).where(eq(wallpapers.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Wallpaper not found.' });
      return;
    }
    await db.delete(wallpapers).where(eq(wallpapers.id, id));
    await Promise.all([deleteObject(existing.storageKey), deleteObject(existing.thumbnailKey)]);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete wallpaper error:', error);
    res.status(500).json({ error: 'Failed to delete wallpaper.' });
  }
});

// ---------- CATEGORY MANAGEMENT ----------

adminRouter.get('/categories', requireAdmin, async (_req, res) => {
  try {
    const [rows, counts] = await Promise.all([
      db.select().from(categories).orderBy(asc(categories.sortOrder), asc(categories.name)),
      db
        .select({ categoryId: wallpapers.categoryId, total: count() })
        .from(wallpapers)
        .groupBy(wallpapers.categoryId),
    ]);
    const countMap = new Map<number, number>();
    for (const c of counts) {
      if (c.categoryId !== null) countMap.set(c.categoryId, Number(c.total));
    }
    res.json({
      categories: rows.map((c) => ({ ...c, wallpaperCount: countMap.get(c.id) ?? 0 })),
    });
  } catch (error) {
    console.error('Admin categories fetch error:', error);
    res.status(500).json({ error: 'Unable to load categories.' });
  }
});

adminRouter.post('/categories', requireAdmin, requireContentAdmin, adminUpload.single('cover'), async (req, res) => {
  try {
    const name = String(req.body?.['name'] ?? '').trim();
    const description = String(req.body?.['description'] ?? '').trim();
    const accentHex = String(req.body?.['accentHex'] ?? '#2563EB').trim() || '#2563EB';
    const isVisible = req.body?.['isVisible'] !== 'false' && req.body?.['isVisible'] !== false;
    let coverImageUrl = String(req.body?.['coverImageUrl'] ?? '').trim();

    if (name.length < 2) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }

    if (req.file?.buffer) {
      const processed = await validateAndProcessImage(req.file.buffer, { allowLowerMinRes: true });
      const saved = await storeObject(`categories/${crypto.randomUUID()}.webp`, processed.thumbnailBuffer, 'image/webp');
      coverImageUrl = saved.url;
    }

    const [{ value: currentCount }] = await db.select({ value: count() }).from(categories);
    let slug = slugify(name);
    const [clash] = await db.select().from(categories).where(eq(categories.slug, slug)).limit(1);
    if (clash) slug = `${slug}-${crypto.randomBytes(2).toString('hex')}`;

    const [created] = await db
      .insert(categories)
      .values({
        name,
        slug,
        description,
        coverImageUrl,
        accentHex,
        sortOrder: Number(currentCount) + 1,
        isVisible,
      })
      .returning();

    res.status(201).json({ category: created });
  } catch (error: unknown) {
    console.error('Create category error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to create category.' });
  }
});

adminRouter.patch('/categories/:id', requireAdmin, requireContentAdmin, adminUpload.single('cover'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }

    let coverImageUrl =
      req.body?.['coverImageUrl'] !== undefined ? String(req.body['coverImageUrl']).trim() : existing.coverImageUrl;

    if (req.file?.buffer) {
      const processed = await validateAndProcessImage(req.file.buffer, { allowLowerMinRes: true });
      const saved = await storeObject(`categories/${crypto.randomUUID()}.webp`, processed.thumbnailBuffer, 'image/webp');
      coverImageUrl = saved.url;
    }

    const name = req.body?.['name'] !== undefined ? String(req.body['name']).trim() : existing.name;
    const description =
      req.body?.['description'] !== undefined ? String(req.body['description']).trim() : existing.description;
    const accentHex =
      req.body?.['accentHex'] !== undefined ? String(req.body['accentHex']).trim() : existing.accentHex;
    const isVisible =
      req.body?.['isVisible'] !== undefined
        ? req.body['isVisible'] === true || req.body['isVisible'] === 'true'
        : existing.isVisible;
    const sortOrder =
      req.body?.['sortOrder'] !== undefined ? Number(req.body['sortOrder']) : existing.sortOrder;

    const [updated] = await db
      .update(categories)
      .set({
        name,
        description,
        coverImageUrl,
        accentHex,
        isVisible,
        sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(categories.id, id))
      .returning();

    res.json({ category: updated });
  } catch (error: unknown) {
    console.error('Update category error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to update category.' });
  }
});

adminRouter.post('/categories/reorder', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const orderedIds = Array.isArray(req.body?.['orderedIds']) ? req.body['orderedIds'].map(Number) : [];
    for (let i = 0; i < orderedIds.length; i++) {
      await db
        .update(categories)
        .set({ sortOrder: i + 1, updatedAt: new Date() })
        .where(eq(categories.id, orderedIds[i]));
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Reorder categories error:', error);
    res.status(500).json({ error: 'Failed to reorder categories.' });
  }
});

adminRouter.delete('/categories/:id', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    await db.delete(categories).where(eq(categories.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete category error:', error);
    res.status(500).json({ error: 'Failed to delete category.' });
  }
});

// ---------- SUBMISSION MODERATION ----------

adminRouter.get('/submissions', requireAdmin, async (req, res) => {
  try {
    const status = String(req.query['status'] ?? 'all');
    const query =
      status && status !== 'all'
        ? db.select().from(submissions).where(eq(submissions.status, status)).orderBy(desc(submissions.createdAt))
        : db.select().from(submissions).orderBy(desc(submissions.createdAt));

    const [rows, catRows, userRows] = await Promise.all([
      query,
      db.select().from(categories),
      db.select({ id: users.id, username: users.username, displayName: users.displayName }).from(users),
    ]);
    const catMap = new Map(catRows.map((c) => [c.id, c.name]));
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    res.json({
      submissions: rows.map((s) => ({
        ...s,
        categoryName: s.categoryId ? catMap.get(s.categoryId) ?? 'Uncategorized' : 'Uncategorized',
        ownerUsername: s.ownerUserId ? userMap.get(s.ownerUserId)?.username ?? null : null,
        ownerDisplayName: s.ownerUserId ? userMap.get(s.ownerUserId)?.displayName ?? null : null,
      })),
    });
  } catch (error) {
    console.error('Admin submissions fetch error:', error);
    res.status(500).json({ error: 'Unable to load submissions.' });
  }
});

adminRouter.get('/submissions/:id/media', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid submission id.' });
      return;
    }
    const variant = String(req.query['variant'] ?? 'thumbnail') === 'original' ? 'original' : 'thumbnail';
    const [sub] = await db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    const key = variant === 'original' ? sub.storageKey : sub.thumbnailKey || sub.storageKey;
    const url = variant === 'original' ? sub.imageUrl : sub.thumbnailUrl || sub.imageUrl;
    const media = await readObjectWithMeta(key, url);
    if (!media) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    res.setHeader('Content-Type', media.contentType || (variant === 'original' ? sub.mimeType || 'image/jpeg' : 'image/webp'));
    res.setHeader('Content-Length', String(media.sizeBytes));
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(media.data);
  } catch (error) {
    console.error('Admin submission media error:', error);
    res.status(500).json({ error: 'Failed to load submission preview.' });
  }
});

adminRouter.patch('/submissions/:id', requireAdmin, async (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    const title = req.body?.['title'] !== undefined ? String(req.body['title']).trim() : existing.title;
    const description =
      req.body?.['description'] !== undefined ? String(req.body['description']).trim() : existing.description;
    const categoryId =
      req.body?.['categoryId'] !== undefined ? Number(req.body['categoryId']) || null : existing.categoryId;
    const tagsText = req.body?.['tagsText'] !== undefined ? String(req.body['tagsText']).trim() : existing.tagsText;

    const [updated] = await db
      .update(submissions)
      .set({ title, description, categoryId, tagsText })
      .where(eq(submissions.id, id))
      .returning();

    await db.insert(moderationLogs).values({
      submissionId: id,
      adminId: req.admin!.id,
      action: 'edited',
      note: `Updated submission metadata for "${title}"`,
    });

    res.json({ submission: updated });
  } catch (error) {
    console.error('Edit submission error:', error);
    res.status(500).json({ error: 'Failed to update submission.' });
  }
});

adminRouter.post('/submissions/:id/approve', requireAdmin, async (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [sub] = await db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (sub.status === 'approved') {
      res.status(400).json({ error: 'Submission is already approved.' });
      return;
    }

    const finalTitle = String(req.body?.['title'] ?? sub.title).trim() || sub.title;
    const finalDescription =
      req.body?.['description'] !== undefined ? String(req.body['description']).trim() : sub.description;
    const finalCategoryId =
      req.body?.['categoryId'] !== undefined ? Number(req.body['categoryId']) || null : sub.categoryId;
    const isFeatured = Boolean(req.body?.['isFeatured']);

    let publishedWp;
    if (sub.approvedWallpaperId) {
      const [existingWp] = await db
        .select()
        .from(wallpapers)
        .where(eq(wallpapers.id, sub.approvedWallpaperId))
        .limit(1);
      if (existingWp) {
        const [updatedWp] = await db
          .update(wallpapers)
          .set({
            title: finalTitle,
            description: finalDescription,
            imageUrl: sub.imageUrl,
            thumbnailUrl: sub.thumbnailUrl,
            storageKey: sub.storageKey,
            thumbnailKey: sub.thumbnailKey,
            categoryId: finalCategoryId,
            resolution: sub.resolution,
            width: sub.width,
            height: sub.height,
            deviceType: sub.deviceType,
            fileSize: sub.fileSize,
            mimeType: sub.mimeType,
            fileHash: sub.fileHash,
            mediaType: sub.mediaType,
            ownerUserId: sub.ownerUserId ?? existingWp.ownerUserId,
            isFeatured: isFeatured || existingWp.isFeatured,
            isPublished: true,
            updatedAt: new Date(),
          })
          .where(eq(wallpapers.id, existingWp.id))
          .returning();
        publishedWp = updatedWp;
      }
    }

    if (!publishedWp) {
      const slug = await uniqueWallpaperSlug(finalTitle);
      const [insertedWp] = await db
        .insert(wallpapers)
        .values({
          slug,
          title: finalTitle,
          description: finalDescription,
          imageUrl: sub.imageUrl,
          thumbnailUrl: sub.thumbnailUrl,
          storageKey: sub.storageKey,
          thumbnailKey: sub.thumbnailKey,
          categoryId: finalCategoryId,
          resolution: sub.resolution,
          width: sub.width,
          height: sub.height,
          deviceType: sub.deviceType,
          fileSize: sub.fileSize,
          mimeType: sub.mimeType,
          fileHash: sub.fileHash,
          mediaType: sub.mediaType,
          ownerUserId: sub.ownerUserId,
          isFeatured,
          isPublished: true,
          sourceName: 'Community Submission',
          licenseType: 'Lumixia Free Personal & Desktop License',
        })
        .returning();
      publishedWp = insertedWp;
    }

    await syncWallpaperTags(publishedWp.id, sub.tagsText);

    await db
      .update(submissions)
      .set({
        status: 'approved',
        title: finalTitle,
        description: finalDescription,
        categoryId: finalCategoryId,
        approvedWallpaperId: publishedWp.id,
        reviewedBy: req.admin!.id,
        reviewedAt: new Date(),
      })
      .where(eq(submissions.id, id));

    await db.insert(moderationLogs).values({
      submissionId: id,
      adminId: req.admin!.id,
      action: 'approved',
      note: `Approved and published as "${finalTitle}"`,
    });

    if (sub.notifyOnReview && sub.submitterEmail) {
      await sendSubmissionDecisionEmail({
        to: sub.submitterEmail,
        title: finalTitle,
        status: 'approved',
        wallpaperSlug: publishedWp.slug,
      });
    }

    res.json({ wallpaper: publishedWp });
  } catch (error) {
    console.error('Approve submission error:', error);
    res.status(500).json({ error: 'Failed to approve submission.' });
  }
});

adminRouter.post('/submissions/:id/reject', requireAdmin, async (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    const reason = String(req.body?.['reason'] ?? '').trim().slice(0, 500);
    const [sub] = await db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    await db
      .update(submissions)
      .set({
        status: 'rejected',
        rejectionReason: reason || null,
        reviewedBy: req.admin!.id,
        reviewedAt: new Date(),
      })
      .where(eq(submissions.id, id));

    await db.insert(moderationLogs).values({
      submissionId: id,
      adminId: req.admin!.id,
      action: 'rejected',
      note: reason ? `Rejected: ${reason}` : 'Rejected without note',
    });

    if (sub.notifyOnReview && sub.submitterEmail) {
      await sendSubmissionDecisionEmail({
        to: sub.submitterEmail,
        title: sub.title,
        status: 'rejected',
        reason,
      });
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Reject submission error:', error);
    res.status(500).json({ error: 'Failed to reject submission.' });
  }
});

adminRouter.delete('/submissions/:id', requireAdmin, async (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [sub] = await db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    await db.insert(moderationLogs).values({
      submissionId: null,
      adminId: req.admin!.id,
      action: 'deleted',
      note: `Deleted submission #${id} ("${sub.title}")`,
    });

    await db.delete(submissions).where(eq(submissions.id, id));
    if (sub.status !== 'approved') {
      await Promise.all([deleteObject(sub.storageKey), deleteObject(sub.thumbnailKey)]);
    }

    res.json({ ok: true });
  } catch (error) {
    console.error('Delete submission error:', error);
    res.status(500).json({ error: 'Failed to delete submission.' });
  }
});

adminRouter.get('/moderation-logs', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: moderationLogs.id,
        submissionId: moderationLogs.submissionId,
        action: moderationLogs.action,
        note: moderationLogs.note,
        createdAt: moderationLogs.createdAt,
        adminName: admins.displayName,
      })
      .from(moderationLogs)
      .leftJoin(admins, eq(moderationLogs.adminId, admins.id))
      .orderBy(desc(moderationLogs.createdAt))
      .limit(50);

    res.json({ logs: rows });
  } catch (error) {
    console.error('Moderation logs error:', error);
    res.status(500).json({ error: 'Unable to load moderation logs.' });
  }
});

// ---------- ADVERTISEMENT MANAGEMENT ----------

adminRouter.get('/ads', requireAdmin, requireContentAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(advertisements).orderBy(desc(advertisements.createdAt));
    res.json({ ads: rows });
  } catch (error) {
    console.error('Admin ads fetch error:', error);
    res.status(500).json({ error: 'Unable to load advertisements.' });
  }
});

adminRouter.post('/ads', requireAdmin, requireContentAdmin, adminUpload.single('image'), async (req, res) => {
  try {
    const title = String(req.body?.['title'] ?? '').trim();
    const sponsorName = String(req.body?.['sponsorName'] ?? '').trim() || 'Partner';
    const description = String(req.body?.['description'] ?? '').trim();
    const ctaLabel = String(req.body?.['ctaLabel'] ?? 'Learn More').trim() || 'Learn More';
    const placement = String(req.body?.['placement'] ?? 'homepage_mid').trim();
    const targetUrl = String(req.body?.['targetUrl'] ?? '').trim();
    const altText = String(req.body?.['altText'] ?? title).trim();
    const isActive = req.body?.['isActive'] !== 'false' && req.body?.['isActive'] !== false;
    const startsAt = req.body?.['startsAt'] ? new Date(String(req.body['startsAt'])) : null;
    const endsAt = req.body?.['endsAt'] ? new Date(String(req.body['endsAt'])) : null;
    let imageUrl = String(req.body?.['imageUrl'] ?? '').trim();

    if (!title || !isSafeHttpUrl(targetUrl)) {
      res.status(400).json({ error: 'Advertisement title and a valid http/https target URL are required.' });
      return;
    }

    if (req.file?.buffer) {
      const processed = await validateAndProcessImage(req.file.buffer, { allowLowerMinRes: true });
      const saved = await storeObject(`ads/${crypto.randomUUID()}.webp`, processed.thumbnailBuffer, 'image/webp');
      imageUrl = saved.url;
    }

    const [created] = await db
      .insert(advertisements)
      .values({
        title,
        sponsorName,
        description,
        ctaLabel,
        placement,
        imageUrl,
        targetUrl,
        altText,
        isActive,
        startsAt: startsAt && !Number.isNaN(startsAt.getTime()) ? startsAt : null,
        endsAt: endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt : null,
      })
      .returning();

    res.status(201).json({ ad: created });
  } catch (error: unknown) {
    console.error('Create ad error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to create advertisement.' });
  }
});

adminRouter.patch('/ads/:id', requireAdmin, requireContentAdmin, adminUpload.single('image'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.select().from(advertisements).where(eq(advertisements.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }

    const targetUrl =
      req.body?.['targetUrl'] !== undefined ? String(req.body['targetUrl']).trim() : existing.targetUrl;
    if (!isSafeHttpUrl(targetUrl)) {
      res.status(400).json({ error: 'Target URL must be a valid http or https link.' });
      return;
    }

    let imageUrl =
      req.body?.['imageUrl'] !== undefined ? String(req.body['imageUrl']).trim() : existing.imageUrl;

    if (req.file?.buffer) {
      const processed = await validateAndProcessImage(req.file.buffer, { allowLowerMinRes: true });
      const saved = await storeObject(`ads/${crypto.randomUUID()}.webp`, processed.thumbnailBuffer, 'image/webp');
      imageUrl = saved.url;
    }

    const [updated] = await db
      .update(advertisements)
      .set({
        title: req.body?.['title'] !== undefined ? String(req.body['title']).trim() : existing.title,
        sponsorName:
          req.body?.['sponsorName'] !== undefined ? String(req.body['sponsorName']).trim() : existing.sponsorName,
        description:
          req.body?.['description'] !== undefined ? String(req.body['description']).trim() : existing.description,
        ctaLabel: req.body?.['ctaLabel'] !== undefined ? String(req.body['ctaLabel']).trim() : existing.ctaLabel,
        placement: req.body?.['placement'] !== undefined ? String(req.body['placement']).trim() : existing.placement,
        imageUrl,
        targetUrl,
        altText: req.body?.['altText'] !== undefined ? String(req.body['altText']).trim() : existing.altText,
        isActive:
          req.body?.['isActive'] !== undefined
            ? req.body['isActive'] === true || req.body['isActive'] === 'true'
            : existing.isActive,
        startsAt:
          req.body?.['startsAt'] !== undefined
            ? req.body['startsAt']
              ? new Date(String(req.body['startsAt']))
              : null
            : existing.startsAt,
        endsAt:
          req.body?.['endsAt'] !== undefined
            ? req.body['endsAt']
              ? new Date(String(req.body['endsAt']))
              : null
            : existing.endsAt,
        updatedAt: new Date(),
      })
      .where(eq(advertisements.id, id))
      .returning();

    res.json({ ad: updated });
  } catch (error) {
    console.error('Update ad error:', error);
    res.status(500).json({ error: 'Failed to update advertisement.' });
  }
});

adminRouter.delete('/ads/:id', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    await db.delete(advertisements).where(eq(advertisements.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete ad error:', error);
    res.status(500).json({ error: 'Failed to delete advertisement.' });
  }
});

// ---------- REPORTS MANAGEMENT ----------

adminRouter.get('/reports', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: reports.id,
        wallpaperId: reports.wallpaperId,
        wallpaperTitle: wallpapers.title,
        wallpaperSlug: wallpapers.slug,
        wallpaperThumbnail: wallpapers.thumbnailUrl,
        reason: reports.reason,
        details: reports.details,
        reporterEmail: reports.reporterEmail,
        status: reports.status,
        adminNote: reports.adminNote,
        createdAt: reports.createdAt,
      })
      .from(reports)
      .leftJoin(wallpapers, eq(reports.wallpaperId, wallpapers.id))
      .orderBy(desc(reports.createdAt));

    res.json({ reports: rows });
  } catch (error) {
    console.error('Admin reports error:', error);
    res.status(500).json({ error: 'Unable to load reports.' });
  }
});

adminRouter.patch('/reports/:id', requireAdmin, async (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    const status = String(req.body?.['status'] ?? 'resolved');
    const adminNote = String(req.body?.['adminNote'] ?? '').trim();
    const unpublishWallpaper = Boolean(req.body?.['unpublishWallpaper']);

    const [report] = await db.select().from(reports).where(eq(reports.id, id)).limit(1);
    if (!report) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }

    const [updated] = await db
      .update(reports)
      .set({
        status,
        adminNote: adminNote || null,
        resolvedBy: req.admin!.id,
        resolvedAt: new Date(),
      })
      .where(eq(reports.id, id))
      .returning();

    if (unpublishWallpaper) {
      await db
        .update(wallpapers)
        .set({ isPublished: false, updatedAt: new Date() })
        .where(eq(wallpapers.id, report.wallpaperId));
    }

    res.json({ report: updated });
  } catch (error) {
    console.error('Update report error:', error);
    res.status(500).json({ error: 'Failed to update report.' });
  }
});

// ---------- SITE SETTINGS ----------

adminRouter.get('/settings', requireAdmin, requireOwner, async (_req, res) => {
  try {
    const rows = await db.select().from(siteSettings);
    const settings: Record<string, string> = {};
    for (const row of rows) settings[row.key] = row.value;
    res.json({ settings });
  } catch (error) {
    console.error('Admin settings fetch error:', error);
    res.status(500).json({ error: 'Unable to load settings.' });
  }
});

adminRouter.put('/settings', requireAdmin, requireOwner, async (req, res) => {
  try {
    const incoming = req.body?.['settings'];
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }

    const allowedKeys = new Set([
      'siteName',
      'tagline',
      'heroHeadline',
      'heroSubtext',
      'contactEmail',
      'dmcaEmail',
      'submissionsEnabled',
      'adsEnabled',
      'maxUploadMb',
    ]);

    for (const [key, rawVal] of Object.entries(incoming as Record<string, unknown>)) {
      if (!allowedKeys.has(key)) continue;
      const value = String(rawVal ?? '').trim().slice(0, 1000);
      await db
        .insert(siteSettings)
        .values({ key, value, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: siteSettings.key,
          set: { value, updatedAt: new Date() },
        });
    }

    const rows = await db.select().from(siteSettings);
    const settings: Record<string, string> = {};
    for (const row of rows) settings[row.key] = row.value;
    res.json({ settings });
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ error: 'Failed to save settings.' });
  }
});

// ---------- OWNER-ONLY TEAM & ALLOWLIST MANAGEMENT ----------

const ASSIGNABLE_ROLES = new Set(['admin', 'moderator']);

adminRouter.get('/team', requireAdmin, requireOwner, async (_req, res) => {
  try {
    const [members, requests] = await Promise.all([
      db
        .select({
          id: admins.id,
          username: admins.username,
          email: admins.email,
          displayName: admins.displayName,
          role: admins.role,
          isActive: admins.isActive,
          hasGoogleLinked: sql<boolean>`${admins.uid} is not null`,
          hasPassword: sql<boolean>`${admins.passwordHash} is not null`,
          invitedBy: admins.invitedBy,
          approvedAt: admins.approvedAt,
          lastLoginAt: admins.lastLoginAt,
          createdAt: admins.createdAt,
        })
        .from(admins)
        .orderBy(asc(admins.id)),
      db
        .select({
          id: adminAccessRequests.id,
          email: adminAccessRequests.email,
          displayName: adminAccessRequests.displayName,
          note: adminAccessRequests.note,
          status: adminAccessRequests.status,
          reviewedAt: adminAccessRequests.reviewedAt,
          createdAt: adminAccessRequests.createdAt,
        })
        .from(adminAccessRequests)
        .orderBy(desc(adminAccessRequests.updatedAt))
        .limit(100),
    ]);

    res.json({
      members,
      requests,
      envConfig: {
        hasOwnerEmailEnv: Boolean(getConfiguredOwnerEmail()),
        envAllowedCount: getConfiguredAllowedEmails().length,
        hasEnvPassword: Boolean(process.env['ADMIN_PASSWORD']?.trim()),
      },
    });
  } catch (error) {
    console.error('Team fetch error:', error);
    res.status(500).json({ error: 'Unable to load authorized team members.' });
  }
});

adminRouter.post('/team/invite', requireAdmin, requireOwner, async (req: AdminRequest, res) => {
  try {
    const email = normalizeEmail(req.body?.['email']);
    const displayName = String(req.body?.['displayName'] ?? '').trim().slice(0, 80) || email.split('@')[0] || 'Administrator';
    const role = String(req.body?.['role'] ?? 'admin').trim();

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (!ASSIGNABLE_ROLES.has(role)) {
      res.status(400).json({ error: 'Role must be admin or moderator.' });
      return;
    }

    const [existing] = await db.select().from(admins).where(eq(admins.email, email)).limit(1);
    if (existing) {
      if (existing.role === 'super_admin') {
        res.status(409).json({ error: 'This email is already the site owner.' });
        return;
      }
      const [updated] = await db
        .update(admins)
        .set({
          displayName,
          role,
          isActive: true,
          invitedBy: req.admin!.id,
          approvedAt: new Date(),
          tokenVersion: sql`${admins.tokenVersion} + 1`,
        })
        .where(eq(admins.id, existing.id))
        .returning({
          id: admins.id,
          email: admins.email,
          displayName: admins.displayName,
          role: admins.role,
          isActive: admins.isActive,
          approvedAt: admins.approvedAt,
          createdAt: admins.createdAt,
        });
      res.json({ member: updated, reactivated: true });
      return;
    }

    const [created] = await db
      .insert(admins)
      .values({
        email,
        displayName,
        role,
        isActive: true,
        invitedBy: req.admin!.id,
        approvedAt: new Date(),
      })
      .returning({
        id: admins.id,
        email: admins.email,
        displayName: admins.displayName,
        role: admins.role,
        isActive: admins.isActive,
        approvedAt: admins.approvedAt,
        createdAt: admins.createdAt,
      });

    // If they had a pending request, mark it approved
    await db
      .update(adminAccessRequests)
      .set({
        status: 'approved',
        reviewedBy: req.admin!.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(adminAccessRequests.email, email));

    res.status(201).json({ member: created });
  } catch (error) {
    console.error('Invite admin error:', error);
    res.status(500).json({ error: 'Failed to add approved administrator.' });
  }
});

adminRouter.patch('/team/:id', requireAdmin, requireOwner, async (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid member id.' });
      return;
    }

    const [target] = await db.select().from(admins).where(eq(admins.id, id)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Administrator record not found.' });
      return;
    }
    if (target.id === req.admin!.id || target.role === 'super_admin') {
      res.status(400).json({ error: 'The owner account cannot be modified or disabled here.' });
      return;
    }

    const role = req.body?.['role'] !== undefined ? String(req.body['role']).trim() : target.role;
    if (!ASSIGNABLE_ROLES.has(role)) {
      res.status(400).json({ error: 'Role must be admin or moderator.' });
      return;
    }
    const isActive = req.body?.['isActive'] !== undefined ? Boolean(req.body['isActive']) : target.isActive;

    const [updated] = await db
      .update(admins)
      .set({
        role,
        isActive,
        // Revoke active session tokens immediately whenever role or active status changes
        tokenVersion: sql`${admins.tokenVersion} + 1`,
      })
      .where(eq(admins.id, id))
      .returning({
        id: admins.id,
        email: admins.email,
        displayName: admins.displayName,
        role: admins.role,
        isActive: admins.isActive,
      });

    res.json({ member: updated });
  } catch (error) {
    console.error('Update team member error:', error);
    res.status(500).json({ error: 'Failed to update administrator access.' });
  }
});

adminRouter.delete('/team/:id', requireAdmin, requireOwner, async (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid member id.' });
      return;
    }

    const [target] = await db.select().from(admins).where(eq(admins.id, id)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Administrator record not found.' });
      return;
    }
    if (target.id === req.admin!.id || target.role === 'super_admin') {
      res.status(400).json({ error: 'The owner account cannot be removed.' });
      return;
    }

    await db.delete(admins).where(eq(admins.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete team member error:', error);
    res.status(500).json({ error: 'Failed to remove administrator.' });
  }
});

adminRouter.post('/team/requests/:id/approve', requireAdmin, requireOwner, async (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid request id.' });
      return;
    }
    const role = String(req.body?.['role'] ?? 'moderator').trim();
    if (!ASSIGNABLE_ROLES.has(role)) {
      res.status(400).json({ error: 'Role must be admin or moderator.' });
      return;
    }

    const [accessReq] = await db
      .select()
      .from(adminAccessRequests)
      .where(eq(adminAccessRequests.id, id))
      .limit(1);
    if (!accessReq) {
      res.status(404).json({ error: 'Access request not found.' });
      return;
    }

    await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(admins).where(eq(admins.email, accessReq.email)).limit(1);
      if (existing) {
        if (existing.role !== 'super_admin') {
          await tx
            .update(admins)
            .set({
              uid: existing.uid ?? accessReq.uid ?? null,
              displayName: existing.displayName || accessReq.displayName || accessReq.email,
              role,
              isActive: true,
              invitedBy: req.admin!.id,
              approvedAt: new Date(),
              tokenVersion: sql`${admins.tokenVersion} + 1`,
            })
            .where(eq(admins.id, existing.id));
        }
      } else {
        await tx.insert(admins).values({
          uid: accessReq.uid ?? null,
          email: accessReq.email,
          displayName: accessReq.displayName || accessReq.email.split('@')[0] || 'Administrator',
          role,
          isActive: true,
          invitedBy: req.admin!.id,
          approvedAt: new Date(),
        });
      }

      await tx
        .update(adminAccessRequests)
        .set({
          status: 'approved',
          reviewedBy: req.admin!.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(adminAccessRequests.id, id));
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Approve access request error:', error);
    res.status(500).json({ error: 'Failed to approve access request.' });
  }
});

adminRouter.post('/team/requests/:id/deny', requireAdmin, requireOwner, async (req: AdminRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid request id.' });
      return;
    }
    const [updated] = await db
      .update(adminAccessRequests)
      .set({
        status: 'denied',
        reviewedBy: req.admin!.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(adminAccessRequests.id, id))
      .returning({ id: adminAccessRequests.id });

    if (!updated) {
      res.status(404).json({ error: 'Access request not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Deny access request error:', error);
    res.status(500).json({ error: 'Failed to deny access request.' });
  }
});

// ---------- REGISTERED USER MANAGEMENT (ADMIN+) ----------

adminRouter.get('/users', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const q = String(req.query['q'] ?? '').trim().toLowerCase();
    const statusFilter = String(req.query['status'] ?? 'all').trim();

    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        bio: users.bio,
        emailVerified: users.emailVerified,
        status: users.status,
        suspendedReason: users.suspendedReason,
        suspendedAt: users.suspendedAt,
        deletionRequestedAt: users.deletionRequestedAt,
        deletionReason: users.deletionReason,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    const [subCounts, wpStats] = await Promise.all([
      db
        .select({
          ownerUserId: submissions.ownerUserId,
          total: count(),
          pending: sql<number>`count(*) filter (where ${submissions.status} = 'pending')`,
        })
        .from(submissions)
        .groupBy(submissions.ownerUserId),
      db
        .select({
          ownerUserId: wallpapers.ownerUserId,
          published: sql<number>`count(*) filter (where ${wallpapers.isPublished} = true)`,
          downloads: sql<number>`coalesce(sum(${wallpapers.downloadCount}), 0)`,
        })
        .from(wallpapers)
        .groupBy(wallpapers.ownerUserId),
    ]);

    const subMap = new Map<number, { total: number; pending: number }>();
    for (const s of subCounts) {
      if (s.ownerUserId !== null) subMap.set(s.ownerUserId, { total: Number(s.total), pending: Number(s.pending) });
    }
    const wpMap = new Map<number, { published: number; downloads: number }>();
    for (const w of wpStats) {
      if (w.ownerUserId !== null) wpMap.set(w.ownerUserId, { published: Number(w.published), downloads: Number(w.downloads) });
    }

    const filtered = rows
      .filter((u) => {
        if (statusFilter === 'active' && u.status !== 'active') return false;
        if (statusFilter === 'suspended' && u.status !== 'suspended') return false;
        if (statusFilter === 'deletion_requested' && !u.deletionRequestedAt) return false;
        if (q) {
          return (
            u.username.toLowerCase().includes(q) ||
            u.displayName.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .map((u) => ({
        ...u,
        totalUploads: subMap.get(u.id)?.total ?? 0,
        pendingCount: subMap.get(u.id)?.pending ?? 0,
        publishedCount: wpMap.get(u.id)?.published ?? 0,
        totalDownloads: wpMap.get(u.id)?.downloads ?? 0,
      }));

    res.json({ users: filtered });
  } catch (error) {
    console.error('Admin users list error:', error);
    res.status(500).json({ error: 'Unable to load registered users.' });
  }
});

adminRouter.get('/users/:id', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid user id.' });
      return;
    }

    const [userRow] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        bio: users.bio,
        emailVerified: users.emailVerified,
        status: users.status,
        suspendedReason: users.suspendedReason,
        suspendedAt: users.suspendedAt,
        deletionRequestedAt: users.deletionRequestedAt,
        deletionReason: users.deletionReason,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!userRow) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const userSubmissions = await db
      .select({
        id: submissions.id,
        title: submissions.title,
        status: submissions.status,
        resolution: submissions.resolution,
        mediaType: submissions.mediaType,
        rejectionReason: submissions.rejectionReason,
        approvedWallpaperId: submissions.approvedWallpaperId,
        downloadCount: sql<number>`coalesce(${wallpapers.downloadCount}, 0)`,
        isPublished: wallpapers.isPublished,
        createdAt: submissions.createdAt,
      })
      .from(submissions)
      .leftJoin(wallpapers, eq(submissions.approvedWallpaperId, wallpapers.id))
      .where(eq(submissions.ownerUserId, id))
      .orderBy(desc(submissions.createdAt));

    res.json({
      user: userRow,
      uploads: userSubmissions.map((u) => ({
        ...u,
        downloadCount: Number(u.downloadCount ?? 0),
        isPublished: Boolean(u.isPublished),
      })),
    });
  } catch (error) {
    console.error('Admin user detail error:', error);
    res.status(500).json({ error: 'Unable to load user profile.' });
  }
});

adminRouter.patch('/users/:id/status', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid user id.' });
      return;
    }
    const status = String(req.body?.['status'] ?? '').trim();
    const reason = String(req.body?.['reason'] ?? '').trim().slice(0, 300);

    if (status !== 'active' && status !== 'suspended') {
      res.status(400).json({ error: 'Status must be active or suspended.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        status,
        suspendedReason: status === 'suspended' ? reason || 'Account suspended by administrator.' : null,
        suspendedAt: status === 'suspended' ? new Date() : null,
        // Always bump tokenVersion on status change to terminate active sessions immediately
        tokenVersion: sql`${users.tokenVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning({
        id: users.id,
        username: users.username,
        status: users.status,
        suspendedReason: users.suspendedReason,
      });

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({ user: updated });
  } catch (error) {
    console.error('Admin user status update error:', error);
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

adminRouter.delete('/users/:id/uploads/:submissionId', requireAdmin, requireContentAdmin, async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const submissionId = Number(req.params.submissionId);
    if (!Number.isInteger(userId) || userId <= 0 || !Number.isInteger(submissionId) || submissionId <= 0) {
      res.status(400).json({ error: 'Invalid user or upload id.' });
      return;
    }

    const [sub] = await db
      .select()
      .from(submissions)
      .where(and(eq(submissions.id, submissionId), eq(submissions.ownerUserId, userId)))
      .limit(1);

    if (!sub) {
      res.status(404).json({ error: 'Upload not found for this user.' });
      return;
    }

    await db.delete(submissions).where(eq(submissions.id, submissionId));
    if (sub.approvedWallpaperId) {
      const [wp] = await db.select().from(wallpapers).where(eq(wallpapers.id, sub.approvedWallpaperId)).limit(1);
      if (wp) {
        await db.delete(wallpapers).where(eq(wallpapers.id, wp.id));
        await Promise.all([deleteObject(wp.storageKey), deleteObject(wp.thumbnailKey)]);
      }
    }
    await Promise.all([deleteObject(sub.storageKey), deleteObject(sub.thumbnailKey)]);

    res.json({ ok: true });
  } catch (error) {
    console.error('Admin remove user upload error:', error);
    res.status(500).json({ error: 'Failed to remove upload.' });
  }
});
