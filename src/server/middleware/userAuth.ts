import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';
import { verifyUserToken } from '../lib/auth.ts';

export interface AuthenticatedUser {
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
}

export interface UserRequest extends Request {
  user?: AuthenticatedUser;
}

type UserAuthResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; status: number; error: string; code: string };

export async function verifyUserAuthHeader(authHeader: string | undefined): Promise<UserAuthResult> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Please sign in to continue.', code: 'MISSING_TOKEN' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || !token.startsWith('lmu.')) {
    return { ok: false, status: 401, error: 'Invalid or expired session token.', code: 'INVALID_TOKEN' };
  }

  const payload = verifyUserToken(token);
  if (!payload) {
    return { ok: false, status: 401, error: 'Your session has expired. Please sign in again.', code: 'EXPIRED_SESSION' };
  }

  try {
    const [row] = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        email: users.email,
        avatarUrl: users.avatarUrl,
        bio: users.bio,
        emailVerified: users.emailVerified,
        status: users.status,
        tokenVersion: users.tokenVersion,
        deletionRequestedAt: users.deletionRequestedAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, payload.userId))
      .limit(1);

    if (!row || row.tokenVersion !== payload.tokenVersion) {
      return { ok: false, status: 401, error: 'Your session has been revoked. Please sign in again.', code: 'SESSION_REVOKED' };
    }

    if (row.status === 'suspended') {
      return { ok: false, status: 403, error: 'Your account has been suspended by an administrator.', code: 'ACCOUNT_SUSPENDED' };
    }

    return {
      ok: true,
      user: {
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
      },
    };
  } catch (error) {
    console.error('User auth verification error:', error);
    return { ok: false, status: 500, error: 'Unable to verify session.', code: 'AUTH_ERROR' };
  }
}

export const requireUser = async (
  req: UserRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const result = await verifyUserAuthHeader(req.headers.authorization);
  if (!result.ok) {
    res.status(result.status).json({ error: result.error, code: result.code });
    return;
  }
  req.user = result.user;
  next();
};
