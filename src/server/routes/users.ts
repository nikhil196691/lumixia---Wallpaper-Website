import crypto from 'crypto';
import multer from 'multer';
import { Router } from 'express';
import { and, count, desc, eq, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { authTokens, categories, submissions, users, wallpapers } from '../../db/schema.ts';
import {
  generateOneTimeToken,
  hashOneTimeToken,
  hashPassword,
  isValidEmail,
  isValidUsername,
  normalizeEmail,
  signUserToken,
  verifyPassword,
} from '../lib/auth.ts';
import { syncWallpaperTags } from '../lib/helpers.ts';
import {
  processAvatarImage,
  validateAndProcessImage,
  validateAndProcessLiveMedia,
} from '../lib/imageProcessor.ts';
import { sendPasswordResetEmail, sendUserVerificationEmail } from '../lib/mailer.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { requireUser, type UserRequest } from '../middleware/userAuth.ts';
import { deleteObject, readObjectBuffer, storeObject } from '../services/storage.ts';

export const usersRouter = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

const tokenRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'Too many verification or reset requests. Please wait before trying again.',
});

const userUploadRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Upload limit reached for this window. Please try again shortly.',
});

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 40 * 1024 * 1024, files: 2 },
});

function getAppOrigin(req: UserRequest): string {
  const configured = process.env['APP_URL']?.trim().replace(/\/+$/, '');
  if (configured) return configured;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}`;
}

function serializePrivateUser(row: {
  id: number;
  username: string;
  displayName: string;
  email: string;
  avatarUrl: string;
  bio: string;
  emailVerified: boolean;
  status: string;
  deletionRequestedAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    email: row.email,
    avatarUrl: row.avatarUrl,
    bio: row.bio,
    emailVerified: row.emailVerified,
    status: row.status,
    deletionRequestedAt: row.deletionRequestedAt,
    createdAt: row.createdAt,
  };
}

async function computeUserStats(userId: number) {
  const [[subTotal], [subPending], [subRejected], [wpStats]] = await Promise.all([
    db.select({ value: count() }).from(submissions).where(eq(submissions.ownerUserId, userId)),
    db
      .select({ value: count() })
      .from(submissions)
      .where(and(eq(submissions.ownerUserId, userId), eq(submissions.status, 'pending'))),
    db
      .select({ value: count() })
      .from(submissions)
      .where(and(eq(submissions.ownerUserId, userId), eq(submissions.status, 'rejected'))),
    db
      .select({
        publishedCount: count(),
        totalDownloads: sql<number>`coalesce(sum(${wallpapers.downloadCount}), 0)`,
        totalViews: sql<number>`coalesce(sum(${wallpapers.viewCount}), 0)`,
      })
      .from(wallpapers)
      .where(and(eq(wallpapers.ownerUserId, userId), eq(wallpapers.isPublished, true))),
  ]);

  return {
    totalUploads: Number(subTotal?.value ?? 0),
    publishedCount: Number(wpStats?.publishedCount ?? 0),
    pendingCount: Number(subPending?.value ?? 0),
    rejectedCount: Number(subRejected?.value ?? 0),
    totalDownloads: Number(wpStats?.totalDownloads ?? 0),
    totalViews: Number(wpStats?.totalViews ?? 0),
  };
}

async function issueAuthToken(userId: number, purpose: 'email_verify' | 'password_reset', ttlMs: number): Promise<string> {
  // Invalidate prior unused tokens of same purpose for this user
  await db
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(authTokens.userId, userId), eq(authTokens.purpose, purpose), isNull(authTokens.usedAt)));

  const { rawToken, tokenHash } = generateOneTimeToken();
  await db.insert(authTokens).values({
    userId,
    tokenHash,
    purpose,
    expiresAt: new Date(Date.now() + ttlMs),
  });
  return rawToken;
}

// ---------- AUTH ENDPOINTS ----------

usersRouter.post('/auth/register', authRateLimiter, async (req, res) => {
  try {
    const rawUsername = String(req.body?.['username'] ?? '').trim().toLowerCase();
    const displayName = String(req.body?.['displayName'] ?? '').trim().slice(0, 80);
    const email = normalizeEmail(req.body?.['email']);
    const password = String(req.body?.['password'] ?? '');

    if (!isValidUsername(rawUsername)) {
      res.status(400).json({
        error: 'Username must be 3-30 characters, starting with a letter or number (letters, numbers, _, -).',
      });
      return;
    }
    if (!displayName || displayName.length < 2) {
      res.status(400).json({ error: 'Display name must be at least 2 characters.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const [existing] = await db
      .select({ id: users.id, email: users.email, username: users.username })
      .from(users)
      .where(or(eq(users.email, email), eq(users.username, rawUsername)))
      .limit(1);

    if (existing) {
      res.status(409).json({
        error:
          existing.email === email
            ? 'An account with this email already exists.'
            : 'That username is already taken.',
      });
      return;
    }

    const passwordHash = hashPassword(password);
    const [created] = await db
      .insert(users)
      .values({
        username: rawUsername,
        displayName,
        email,
        passwordHash,
        emailVerified: false,
        status: 'active',
        lastLoginAt: new Date(),
      })
      .returning();

    const rawVerifyToken = await issueAuthToken(created.id, 'email_verify', 1000 * 60 * 60 * 24);
    const verifyUrl = `${getAppOrigin(req)}/verify-email?token=${encodeURIComponent(rawVerifyToken)}`;
    const emailSent = await sendUserVerificationEmail({
      to: created.email,
      displayName: created.displayName,
      verifyUrl,
    });
    if (!emailSent && process.env['NODE_ENV'] !== 'production') {
      console.log(`[Lumixia dev] Email verification link for ${created.email}: ${verifyUrl}`);
    }

    const token = signUserToken(created.id, created.tokenVersion);
    res.status(201).json({
      token,
      user: serializePrivateUser(created),
      stats: await computeUserStats(created.id),
      verificationEmailSent: emailSent,
      ...(emailSent || process.env['NODE_ENV'] === 'production' ? {} : { devVerificationPath: `/verify-email?token=${encodeURIComponent(rawVerifyToken)}` }),
    });
  } catch (error) {
    console.error('User registration error:', error);
    res.status(500).json({ error: 'Unable to create your account right now.' });
  }
});

usersRouter.post('/auth/login', authRateLimiter, async (req, res) => {
  try {
    const identifier = String(req.body?.['identifier'] ?? '').trim().toLowerCase();
    const password = String(req.body?.['password'] ?? '');

    if (!identifier || !password) {
      res.status(400).json({ error: 'Email or username and password are required.' });
      return;
    }

    const [userRow] = await db
      .select()
      .from(users)
      .where(or(eq(users.email, identifier), eq(users.username, identifier)))
      .limit(1);

    if (!userRow || !verifyPassword(password, userRow.passwordHash)) {
      res.status(401).json({ error: 'Invalid email, username, or password.' });
      return;
    }

    if (userRow.status === 'suspended') {
      res.status(403).json({
        error: userRow.suspendedReason
          ? `This account is suspended: ${userRow.suspendedReason}`
          : 'This account has been suspended by an administrator.',
        code: 'ACCOUNT_SUSPENDED',
      });
      return;
    }

    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userRow.id));

    const token = signUserToken(userRow.id, userRow.tokenVersion);
    res.json({
      token,
      user: serializePrivateUser(userRow),
      stats: await computeUserStats(userRow.id),
    });
  } catch (error) {
    console.error('User login error:', error);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

usersRouter.post('/auth/logout', requireUser, async (req: UserRequest, res) => {
  try {
    await db
      .update(users)
      .set({ tokenVersion: sql`${users.tokenVersion} + 1`, updatedAt: new Date() })
      .where(eq(users.id, req.user!.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('User logout error:', error);
    res.status(500).json({ error: 'Logout failed.' });
  }
});

usersRouter.get('/auth/me', requireUser, async (req: UserRequest, res) => {
  try {
    const stats = await computeUserStats(req.user!.id);
    res.json({
      user: serializePrivateUser(req.user!),
      stats,
    });
  } catch (error) {
    console.error('User /me error:', error);
    res.status(500).json({ error: 'Unable to load profile.' });
  }
});

usersRouter.post('/auth/verify-email', tokenRateLimiter, async (req, res) => {
  try {
    const rawToken = String(req.body?.['token'] ?? '').trim();
    if (!rawToken) {
      res.status(400).json({ error: 'Verification token is required.' });
      return;
    }
    const tokenHash = hashOneTimeToken(rawToken);
    const [tokenRow] = await db
      .select()
      .from(authTokens)
      .where(
        and(
          eq(authTokens.tokenHash, tokenHash),
          eq(authTokens.purpose, 'email_verify'),
          isNull(authTokens.usedAt),
        ),
      )
      .limit(1);

    if (!tokenRow || tokenRow.expiresAt.getTime() < Date.now()) {
      res.status(400).json({ error: 'This verification link is invalid or has expired.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(authTokens)
        .set({ usedAt: new Date() })
        .where(eq(authTokens.id, tokenRow.id));
      await tx
        .update(users)
        .set({ emailVerified: true, emailVerifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, tokenRow.userId));
    });

    res.json({ ok: true, message: 'Your email address has been verified.' });
  } catch (error) {
    console.error('Email verify error:', error);
    res.status(500).json({ error: 'Unable to verify email right now.' });
  }
});

usersRouter.post('/auth/resend-verification', tokenRateLimiter, requireUser, async (req: UserRequest, res) => {
  try {
    if (req.user!.emailVerified) {
      res.json({ ok: true, message: 'Your email address is already verified.', emailSent: false });
      return;
    }
    const rawToken = await issueAuthToken(req.user!.id, 'email_verify', 1000 * 60 * 60 * 24);
    const verifyUrl = `${getAppOrigin(req)}/verify-email?token=${encodeURIComponent(rawToken)}`;
    const emailSent = await sendUserVerificationEmail({
      to: req.user!.email,
      displayName: req.user!.displayName,
      verifyUrl,
    });
    if (!emailSent && process.env['NODE_ENV'] !== 'production') {
      console.log(`[Lumixia dev] Resent verification link for ${req.user!.email}: ${verifyUrl}`);
    }
    res.json({
      ok: true,
      emailSent,
      message: emailSent
        ? 'Verification email sent. Check your inbox.'
        : 'SMTP is not configured on this server; verification email could not be dispatched.',
      ...(emailSent || process.env['NODE_ENV'] === 'production' ? {} : { devVerificationPath: `/verify-email?token=${encodeURIComponent(rawToken)}` }),
    });
  } catch (error) {
    console.error('Resend verification error:', error);
    res.status(500).json({ error: 'Unable to resend verification email.' });
  }
});

usersRouter.post('/auth/forgot-password', tokenRateLimiter, async (req, res) => {
  const genericResponse = {
    ok: true,
    message: 'If an account matches that email address, a password reset link has been sent.',
  };
  try {
    const email = normalizeEmail(req.body?.['email']);
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const [userRow] = await db
      .select({ id: users.id, email: users.email, displayName: users.displayName, status: users.status })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!userRow || userRow.status === 'suspended') {
      res.json(genericResponse);
      return;
    }

    const rawToken = await issueAuthToken(userRow.id, 'password_reset', 1000 * 60 * 60);
    const resetUrl = `${getAppOrigin(req)}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const emailSent = await sendPasswordResetEmail({
      to: userRow.email,
      displayName: userRow.displayName,
      resetUrl,
    });
    if (!emailSent && process.env['NODE_ENV'] !== 'production') {
      console.log(`[Lumixia dev] Password reset link for ${userRow.email}: ${resetUrl}`);
    }

    res.json(genericResponse);
  } catch (error) {
    console.error('Forgot password error:', error);
    res.json(genericResponse);
  }
});

usersRouter.post('/auth/reset-password', tokenRateLimiter, async (req, res) => {
  try {
    const rawToken = String(req.body?.['token'] ?? '').trim();
    const newPassword = String(req.body?.['password'] ?? '');

    if (!rawToken) {
      res.status(400).json({ error: 'Reset token is required.' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const tokenHash = hashOneTimeToken(rawToken);
    const [tokenRow] = await db
      .select()
      .from(authTokens)
      .where(
        and(
          eq(authTokens.tokenHash, tokenHash),
          eq(authTokens.purpose, 'password_reset'),
          isNull(authTokens.usedAt),
        ),
      )
      .limit(1);

    if (!tokenRow || tokenRow.expiresAt.getTime() < Date.now()) {
      res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
      return;
    }

    const newHash = hashPassword(newPassword);
    await db.transaction(async (tx) => {
      await tx
        .update(authTokens)
        .set({ usedAt: new Date() })
        .where(eq(authTokens.id, tokenRow.id));
      await tx
        .update(users)
        .set({
          passwordHash: newHash,
          tokenVersion: sql`${users.tokenVersion} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, tokenRow.userId));
    });

    res.json({ ok: true, message: 'Password updated. You can now sign in with your new password.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Unable to reset password right now.' });
  }
});

// ---------- PUBLIC PROFILE (NEVER EXPOSES PRIVATE EMAIL) ----------

usersRouter.get('/public/:username', async (req, res) => {
  try {
    const username = String(req.params.username ?? '').trim().toLowerCase();
    const [userRow] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        bio: users.bio,
        createdAt: users.createdAt,
        status: users.status,
      })
      .from(users)
      .where(eq(users.username, username))
      .limit(1);

    if (!userRow || userRow.status !== 'active') {
      res.status(404).json({ error: 'Creator profile not found.' });
      return;
    }

    const [wpStats] = await db
      .select({
        publishedCount: count(),
        totalDownloads: sql<number>`coalesce(sum(${wallpapers.downloadCount}), 0)`,
      })
      .from(wallpapers)
      .where(and(eq(wallpapers.ownerUserId, userRow.id), eq(wallpapers.isPublished, true)));

    res.json({
      profile: {
        username: userRow.username,
        displayName: userRow.displayName,
        avatarUrl: userRow.avatarUrl,
        bio: userRow.bio,
        createdAt: userRow.createdAt,
        publishedCount: Number(wpStats?.publishedCount ?? 0),
        totalDownloads: Number(wpStats?.totalDownloads ?? 0),
      },
    });
  } catch (error) {
    console.error('Public profile error:', error);
    res.status(500).json({ error: 'Unable to load profile.' });
  }
});

// ---------- PROFILE & ACCOUNT SETTINGS ----------

usersRouter.patch('/me/profile', requireUser, async (req: UserRequest, res) => {
  try {
    const userId = req.user!.id;
    const rawUsername =
      req.body?.['username'] !== undefined
        ? String(req.body['username']).trim().toLowerCase()
        : req.user!.username;
    const displayName =
      req.body?.['displayName'] !== undefined
        ? String(req.body['displayName']).trim().slice(0, 80)
        : req.user!.displayName;
    const bio =
      req.body?.['bio'] !== undefined ? String(req.body['bio']).trim().slice(0, 320) : req.user!.bio;

    if (!isValidUsername(rawUsername)) {
      res.status(400).json({
        error: 'Username must be 3-30 characters, starting with a letter or number (letters, numbers, _, -).',
      });
      return;
    }
    if (displayName.length < 2) {
      res.status(400).json({ error: 'Display name must be at least 2 characters.' });
      return;
    }

    if (rawUsername !== req.user!.username) {
      const [taken] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.username, rawUsername), ne(users.id, userId)))
        .limit(1);
      if (taken) {
        res.status(409).json({ error: 'That username is already taken.' });
        return;
      }
    }

    const [updated] = await db
      .update(users)
      .set({
        username: rawUsername,
        displayName,
        bio,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    res.json({
      user: serializePrivateUser(updated),
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

usersRouter.post('/me/avatar', requireUser, avatarUpload.single('avatar'), async (req: UserRequest, res) => {
  try {
    if (!req.file?.buffer) {
      res.status(400).json({ error: 'Please select an image file (JPEG, PNG, or WebP).' });
      return;
    }
    const processedBuffer = await processAvatarImage(req.file.buffer);
    const key = `avatars/${crypto.randomUUID()}.webp`;
    const saved = await storeObject(key, processedBuffer, 'image/webp');

    const [prev] = await db
      .select({ avatarKey: users.avatarKey })
      .from(users)
      .where(eq(users.id, req.user!.id))
      .limit(1);

    const [updated] = await db
      .update(users)
      .set({ avatarUrl: saved.url, avatarKey: saved.storageKey, updatedAt: new Date() })
      .where(eq(users.id, req.user!.id))
      .returning();

    if (prev?.avatarKey) {
      await deleteObject(prev.avatarKey);
    }

    res.json({ user: serializePrivateUser(updated) });
  } catch (error: unknown) {
    console.error('Avatar upload error:', error);
    res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to update avatar.' });
  }
});

usersRouter.delete('/me/avatar', requireUser, async (req: UserRequest, res) => {
  try {
    const [prev] = await db
      .select({ avatarKey: users.avatarKey })
      .from(users)
      .where(eq(users.id, req.user!.id))
      .limit(1);

    const [updated] = await db
      .update(users)
      .set({ avatarUrl: '', avatarKey: '', updatedAt: new Date() })
      .where(eq(users.id, req.user!.id))
      .returning();

    if (prev?.avatarKey) {
      await deleteObject(prev.avatarKey);
    }

    res.json({ user: serializePrivateUser(updated) });
  } catch (error) {
    console.error('Avatar remove error:', error);
    res.status(500).json({ error: 'Unable to remove avatar.' });
  }
});

usersRouter.post('/me/change-password', requireUser, authRateLimiter, async (req: UserRequest, res) => {
  try {
    const currentPassword = String(req.body?.['currentPassword'] ?? '');
    const newPassword = String(req.body?.['newPassword'] ?? '');

    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Current password and new password are required.' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const [userRow] = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (!userRow || !verifyPassword(currentPassword, userRow.passwordHash)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        tokenVersion: sql`${users.tokenVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userRow.id))
      .returning();

    const freshToken = signUserToken(updated.id, updated.tokenVersion);
    res.json({
      ok: true,
      token: freshToken,
      message: 'Your password has been updated and other active sessions were signed out.',
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Unable to update password.' });
  }
});

usersRouter.post('/me/deletion-request', requireUser, async (req: UserRequest, res) => {
  try {
    const reason = String(req.body?.['reason'] ?? '').trim().slice(0, 400);
    const [updated] = await db
      .update(users)
      .set({
        deletionRequestedAt: new Date(),
        deletionReason: reason || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id))
      .returning();

    res.json({
      ok: true,
      user: serializePrivateUser(updated),
      message: 'Your account deletion request has been logged for administrator review.',
    });
  } catch (error) {
    console.error('Deletion request error:', error);
    res.status(500).json({ error: 'Unable to submit deletion request.' });
  }
});

usersRouter.delete('/me/deletion-request', requireUser, async (req: UserRequest, res) => {
  try {
    const [updated] = await db
      .update(users)
      .set({
        deletionRequestedAt: null,
        deletionReason: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id))
      .returning();

    res.json({
      ok: true,
      user: serializePrivateUser(updated),
      message: 'Account deletion request cancelled.',
    });
  } catch (error) {
    console.error('Cancel deletion request error:', error);
    res.status(500).json({ error: 'Unable to cancel deletion request.' });
  }
});

// ---------- USER DASHBOARD & OWNED UPLOADS ----------

usersRouter.get('/me/dashboard', requireUser, async (req: UserRequest, res) => {
  try {
    const stats = await computeUserStats(req.user!.id);
    res.json({
      user: serializePrivateUser(req.user!),
      stats,
    });
  } catch (error) {
    console.error('User dashboard error:', error);
    res.status(500).json({ error: 'Unable to load dashboard.' });
  }
});

usersRouter.get('/me/uploads', requireUser, async (req: UserRequest, res) => {
  try {
    const filter = String(req.query['status'] ?? 'all').trim();
    const userId = req.user!.id;

    const condition =
      filter === 'pending' || filter === 'approved' || filter === 'rejected'
        ? and(eq(submissions.ownerUserId, userId), eq(submissions.status, filter))
        : eq(submissions.ownerUserId, userId);

    const rows = await db
      .select({
        id: submissions.id,
        title: submissions.title,
        description: submissions.description,
        imageUrl: submissions.imageUrl,
        thumbnailUrl: submissions.thumbnailUrl,
        categoryId: submissions.categoryId,
        categoryName: categories.name,
        tagsText: submissions.tagsText,
        resolution: submissions.resolution,
        width: submissions.width,
        height: submissions.height,
        deviceType: submissions.deviceType,
        fileSize: submissions.fileSize,
        mimeType: submissions.mimeType,
        mediaType: submissions.mediaType,
        status: submissions.status,
        rejectionReason: submissions.rejectionReason,
        approvedWallpaperId: submissions.approvedWallpaperId,
        wallpaperSlug: wallpapers.slug,
        isPublished: wallpapers.isPublished,
        downloadCount: sql<number>`coalesce(${wallpapers.downloadCount}, 0)`,
        viewCount: sql<number>`coalesce(${wallpapers.viewCount}, 0)`,
        reviewedAt: submissions.reviewedAt,
        createdAt: submissions.createdAt,
      })
      .from(submissions)
      .leftJoin(categories, eq(submissions.categoryId, categories.id))
      .leftJoin(wallpapers, eq(submissions.approvedWallpaperId, wallpapers.id))
      .where(condition)
      .orderBy(desc(submissions.createdAt));

    res.json({
      uploads: rows.map((r) => ({
        ...r,
        categoryName: r.categoryName ?? 'Uncategorized',
        downloadCount: Number(r.downloadCount ?? 0),
        viewCount: Number(r.viewCount ?? 0),
        isPublished: Boolean(r.isPublished),
      })),
    });
  } catch (error) {
    console.error('User uploads list error:', error);
    res.status(500).json({ error: 'Unable to load your uploads.' });
  }
});

usersRouter.get('/me/uploads/:id/media', requireUser, async (req: UserRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid upload id.' });
      return;
    }
    const variant = String(req.query['variant'] ?? 'thumbnail') === 'original' ? 'original' : 'thumbnail';
    const [sub] = await db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    if (!sub || sub.ownerUserId !== req.user!.id) {
      res.status(404).json({ error: 'Upload not found.' });
      return;
    }
    const key = variant === 'original' ? sub.storageKey : sub.thumbnailKey || sub.storageKey;
    const url = variant === 'original' ? sub.imageUrl : sub.thumbnailUrl || sub.imageUrl;
    const buffer = await readObjectBuffer(key, url);
    if (!buffer) {
      res.status(404).json({ error: 'Media file is currently unavailable.' });
      return;
    }
    const contentType = variant === 'original' ? sub.mimeType || 'image/jpeg' : sub.thumbnailKey ? 'image/webp' : sub.mimeType || 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch (error) {
    console.error('User upload media error:', error);
    res.status(500).json({ error: 'Unable to load media preview.' });
  }
});

usersRouter.post(
  '/me/uploads',
  requireUser,
  userUploadRateLimiter,
  mediaUpload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'poster', maxCount: 1 },
  ]),
  async (req: UserRequest, res) => {
    try {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const primaryFile = files?.['image']?.[0];
      const posterFile = files?.['poster']?.[0];

      const title = String(req.body?.['title'] ?? '').trim();
      const description = String(req.body?.['description'] ?? '').trim().slice(0, 1000);
      const categoryId = Number(req.body?.['categoryId'] ?? 0);
      const tagsText = String(req.body?.['tags'] ?? '').trim().slice(0, 240);
      const requestedMediaType = String(req.body?.['mediaType'] ?? 'static') === 'live' ? 'live' : 'static';
      const copyrightConfirmed =
        req.body?.['copyrightConfirmed'] === 'true' || req.body?.['copyrightConfirmed'] === true;
      const hintWidth = Number(req.body?.['width'] ?? 0) || undefined;
      const hintHeight = Number(req.body?.['height'] ?? 0) || undefined;

      if (title.length < 3 || title.length > 120) {
        res.status(400).json({ error: 'Title must be between 3 and 120 characters.' });
        return;
      }
      if (!copyrightConfirmed) {
        res.status(400).json({ error: 'Please confirm copyright and license rights before uploading.' });
        return;
      }
      if (!primaryFile?.buffer) {
        res.status(400).json({ error: 'Please select a wallpaper file to upload.' });
        return;
      }

      let validCategoryId: number | null = null;
      if (categoryId > 0) {
        const [cat] = await db.select().from(categories).where(eq(categories.id, categoryId)).limit(1);
        if (!cat) {
          res.status(400).json({ error: 'Selected category does not exist.' });
          return;
        }
        validCategoryId = cat.id;
      }

      const isVideoOrGif =
        requestedMediaType === 'live' ||
        primaryFile.mimetype === 'video/mp4' ||
        primaryFile.mimetype === 'video/webm' ||
        primaryFile.mimetype === 'image/gif';

      let savedOrig: { storageKey: string; url: string };
      let savedThumb: { storageKey: string; url: string } = { storageKey: '', url: '' };
      let meta: {
        resolution: string;
        width: number;
        height: number;
        deviceType: string;
        fileSize: number;
        mimeType: string;
        fileHash: string;
        mediaType: 'static' | 'live';
      };

      const uid = crypto.randomUUID();

      if (isVideoOrGif) {
        const processed = await validateAndProcessLiveMedia(
          primaryFile.buffer,
          posterFile?.buffer ?? null,
          { width: hintWidth, height: hintHeight },
        );
        const [existingWp, existingSub] = await Promise.all([
          db.select({ id: wallpapers.id }).from(wallpapers).where(eq(wallpapers.fileHash, processed.fileHash)).limit(1),
          db.select({ id: submissions.id }).from(submissions).where(eq(submissions.fileHash, processed.fileHash)).limit(1),
        ]);
        if (existingWp[0] || existingSub[0]) {
          res.status(409).json({ error: 'Duplicate file detected. This wallpaper already exists.' });
          return;
        }
        savedOrig = await storeObject(
          `submissions/originals/${uid}.${processed.extension}`,
          processed.originalBuffer,
          processed.mimeType,
        );
        if (processed.thumbnailBuffer) {
          savedThumb = await storeObject(
            `submissions/thumbnails/${uid}.webp`,
            processed.thumbnailBuffer,
            'image/webp',
          );
        }
        meta = {
          resolution: processed.resolution,
          width: processed.width,
          height: processed.height,
          deviceType: processed.deviceType,
          fileSize: processed.fileSize,
          mimeType: processed.mimeType,
          fileHash: processed.fileHash,
          mediaType: 'live',
        };
      } else {
        const processed = await validateAndProcessImage(primaryFile.buffer);
        const [existingWp, existingSub] = await Promise.all([
          db.select({ id: wallpapers.id }).from(wallpapers).where(eq(wallpapers.fileHash, processed.fileHash)).limit(1),
          db.select({ id: submissions.id }).from(submissions).where(eq(submissions.fileHash, processed.fileHash)).limit(1),
        ]);
        if (existingWp[0] || existingSub[0]) {
          res.status(409).json({ error: 'Duplicate image detected. This wallpaper already exists.' });
          return;
        }
        [savedOrig, savedThumb] = await Promise.all([
          storeObject(`submissions/originals/${uid}.${processed.extension}`, processed.originalBuffer, processed.mimeType),
          storeObject(`submissions/thumbnails/${uid}.webp`, processed.thumbnailBuffer, 'image/webp'),
        ]);
        meta = {
          resolution: processed.resolution,
          width: processed.width,
          height: processed.height,
          deviceType: processed.deviceType,
          fileSize: processed.fileSize,
          mimeType: processed.mimeType,
          fileHash: processed.fileHash,
          mediaType: 'static',
        };
      }

      // Always enters pending moderation queue — users can never self-publish
      const [created] = await db
        .insert(submissions)
        .values({
          title,
          description,
          imageUrl: savedOrig.url,
          thumbnailUrl: savedThumb.url || savedOrig.url,
          storageKey: savedOrig.storageKey,
          thumbnailKey: savedThumb.storageKey,
          categoryId: validCategoryId,
          tagsText,
          resolution: meta.resolution,
          width: meta.width,
          height: meta.height,
          deviceType: meta.deviceType,
          fileSize: meta.fileSize,
          mimeType: meta.mimeType,
          fileHash: meta.fileHash,
          mediaType: meta.mediaType,
          submitterEmail: req.user!.email,
          notifyOnReview: true,
          copyrightConfirmed: true,
          ownerUserId: req.user!.id,
          status: 'pending',
        })
        .returning();

      res.status(201).json({
        upload: created,
        message: 'Wallpaper uploaded and submitted for administrator approval.',
      });
    } catch (error: unknown) {
      console.error('User wallpaper upload error:', error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to upload wallpaper.' });
    }
  },
);

usersRouter.patch('/me/uploads/:id', requireUser, async (req: UserRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid upload id.' });
      return;
    }

    const [existing] = await db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Upload not found.' });
      return;
    }
    if (existing.ownerUserId !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden: You can only edit your own uploads.' });
      return;
    }

    const title =
      req.body?.['title'] !== undefined ? String(req.body['title']).trim().slice(0, 120) : existing.title;
    const description =
      req.body?.['description'] !== undefined
        ? String(req.body['description']).trim().slice(0, 1000)
        : existing.description;
    const tagsText =
      req.body?.['tags'] !== undefined
        ? String(req.body['tags']).trim().slice(0, 240)
        : req.body?.['tagsText'] !== undefined
          ? String(req.body['tagsText']).trim().slice(0, 240)
          : existing.tagsText;

    let categoryId = existing.categoryId;
    if (req.body?.['categoryId'] !== undefined) {
      const nextCatId = Number(req.body['categoryId']) || null;
      if (nextCatId !== null) {
        const [cat] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, nextCatId)).limit(1);
        if (!cat) {
          res.status(400).json({ error: 'Selected category does not exist.' });
          return;
        }
      }
      categoryId = nextCatId;
    }

    if (title.length < 3) {
      res.status(400).json({ error: 'Title must be at least 3 characters.' });
      return;
    }

    // Never allow user to alter status, ownerUserId, approvedWallpaperId, or isPublished
    const [updated] = await db
      .update(submissions)
      .set({ title, description, categoryId, tagsText })
      .where(and(eq(submissions.id, id), eq(submissions.ownerUserId, req.user!.id)))
      .returning();

    if (existing.approvedWallpaperId) {
      const [linked] = await db
        .select({ id: wallpapers.id, ownerUserId: wallpapers.ownerUserId })
        .from(wallpapers)
        .where(eq(wallpapers.id, existing.approvedWallpaperId))
        .limit(1);
      if (linked && linked.ownerUserId === req.user!.id) {
        await db
          .update(wallpapers)
          .set({ title, description, categoryId, updatedAt: new Date() })
          .where(eq(wallpapers.id, linked.id));
        await syncWallpaperTags(linked.id, tagsText);
      }
    }

    res.json({ upload: updated });
  } catch (error) {
    console.error('Update user upload error:', error);
    res.status(500).json({ error: 'Unable to update upload.' });
  }
});

usersRouter.post(
  '/me/uploads/:id/replace',
  requireUser,
  userUploadRateLimiter,
  mediaUpload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'poster', maxCount: 1 },
  ]),
  async (req: UserRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid upload id.' });
        return;
      }

      const [existing] = await db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Upload not found.' });
        return;
      }
      if (existing.ownerUserId !== req.user!.id) {
        res.status(403).json({ error: 'Forbidden: You can only replace files on your own uploads.' });
        return;
      }

      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const primaryFile = files?.['image']?.[0];
      const posterFile = files?.['poster']?.[0];
      if (!primaryFile?.buffer) {
        res.status(400).json({ error: 'Replacement file is required.' });
        return;
      }

      const isVideoOrGif =
        primaryFile.mimetype === 'video/mp4' ||
        primaryFile.mimetype === 'video/webm' ||
        primaryFile.mimetype === 'image/gif' ||
        req.body?.['mediaType'] === 'live';

      const uid = crypto.randomUUID();
      let savedOrig: { storageKey: string; url: string };
      let savedThumb: { storageKey: string; url: string } = { storageKey: '', url: '' };
      let meta: {
        resolution: string;
        width: number;
        height: number;
        deviceType: string;
        fileSize: number;
        mimeType: string;
        fileHash: string;
        mediaType: 'static' | 'live';
      };

      if (isVideoOrGif) {
        const processed = await validateAndProcessLiveMedia(primaryFile.buffer, posterFile?.buffer ?? null);
        savedOrig = await storeObject(
          `submissions/originals/${uid}.${processed.extension}`,
          processed.originalBuffer,
          processed.mimeType,
        );
        if (processed.thumbnailBuffer) {
          savedThumb = await storeObject(
            `submissions/thumbnails/${uid}.webp`,
            processed.thumbnailBuffer,
            'image/webp',
          );
        }
        meta = {
          resolution: processed.resolution,
          width: processed.width,
          height: processed.height,
          deviceType: processed.deviceType,
          fileSize: processed.fileSize,
          mimeType: processed.mimeType,
          fileHash: processed.fileHash,
          mediaType: 'live',
        };
      } else {
        const processed = await validateAndProcessImage(primaryFile.buffer);
        [savedOrig, savedThumb] = await Promise.all([
          storeObject(`submissions/originals/${uid}.${processed.extension}`, processed.originalBuffer, processed.mimeType),
          storeObject(`submissions/thumbnails/${uid}.webp`, processed.thumbnailBuffer, 'image/webp'),
        ]);
        meta = {
          resolution: processed.resolution,
          width: processed.width,
          height: processed.height,
          deviceType: processed.deviceType,
          fileSize: processed.fileSize,
          mimeType: processed.mimeType,
          fileHash: processed.fileHash,
          mediaType: 'static',
        };
      }

      // Replacing a file ALWAYS requires fresh admin review
      const [updated] = await db
        .update(submissions)
        .set({
          imageUrl: savedOrig.url,
          thumbnailUrl: savedThumb.url || savedOrig.url,
          storageKey: savedOrig.storageKey,
          thumbnailKey: savedThumb.storageKey,
          resolution: meta.resolution,
          width: meta.width,
          height: meta.height,
          deviceType: meta.deviceType,
          fileSize: meta.fileSize,
          mimeType: meta.mimeType,
          fileHash: meta.fileHash,
          mediaType: meta.mediaType,
          status: 'pending',
          rejectionReason: null,
          reviewedBy: null,
          reviewedAt: null,
        })
        .where(and(eq(submissions.id, id), eq(submissions.ownerUserId, req.user!.id)))
        .returning();

      // If this submission was previously live, unpublish it until the replacement is approved
      if (existing.approvedWallpaperId) {
        await db
          .update(wallpapers)
          .set({ isPublished: false, updatedAt: new Date() })
          .where(
            and(
              eq(wallpapers.id, existing.approvedWallpaperId),
              eq(wallpapers.ownerUserId, req.user!.id),
            ),
          );
      }

      await Promise.all([deleteObject(existing.storageKey), deleteObject(existing.thumbnailKey)]);

      res.json({
        upload: updated,
        message: 'File replaced and re-submitted for administrator review.',
      });
    } catch (error: unknown) {
      console.error('Replace user upload error:', error);
      res.status(400).json({ error: error instanceof Error ? error.message : 'Unable to replace file.' });
    }
  },
);

usersRouter.delete('/me/uploads/:id', requireUser, async (req: UserRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid upload id.' });
      return;
    }

    const [existing] = await db.select().from(submissions).where(eq(submissions.id, id)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Upload not found.' });
      return;
    }
    if (existing.ownerUserId !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden: You can only delete your own uploads.' });
      return;
    }

    await db.delete(submissions).where(and(eq(submissions.id, id), eq(submissions.ownerUserId, req.user!.id)));

    if (existing.approvedWallpaperId) {
      const [wp] = await db
        .select()
        .from(wallpapers)
        .where(
          and(
            eq(wallpapers.id, existing.approvedWallpaperId),
            eq(wallpapers.ownerUserId, req.user!.id),
          ),
        )
        .limit(1);
      if (wp) {
        await db.delete(wallpapers).where(eq(wallpapers.id, wp.id));
        await Promise.all([deleteObject(wp.storageKey), deleteObject(wp.thumbnailKey)]);
      }
    }

    await Promise.all([deleteObject(existing.storageKey), deleteObject(existing.thumbnailKey)]);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete user upload error:', error);
    res.status(500).json({ error: 'Unable to delete upload.' });
  }
});
