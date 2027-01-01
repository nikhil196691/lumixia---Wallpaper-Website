import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { admins } from '../../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  getConfiguredAllowedEmails,
  getConfiguredOwnerEmail,
  normalizeEmail,
  VALID_ADMIN_ROLES,
  verifyAdminToken,
} from '../lib/auth.ts';

export type AdminRole = 'super_admin' | 'admin' | 'moderator';

export interface AdminRecord {
  id: number;
  uid: string | null;
  username: string | null;
  email: string;
  displayName: string;
  role: AdminRole;
  isActive: boolean;
  tokenVersion: number;
}

export interface AdminRequest extends Request {
  admin?: AdminRecord;
}

export type AuthVerifyResult =
  | { ok: true; admin: AdminRecord }
  | { ok: false; status: number; error: string; code?: string };

function toAdminRecord(row: typeof admins.$inferSelect): AdminRecord | null {
  if (!row.isActive || !VALID_ADMIN_ROLES.has(row.role)) {
    return null;
  }
  return {
    id: row.id,
    uid: row.uid,
    username: row.username,
    email: row.email,
    displayName: row.displayName,
    role: row.role as AdminRole,
    isActive: row.isActive,
    tokenVersion: row.tokenVersion,
  };
}

export async function verifyAdminAuthHeader(authHeader: string | undefined): Promise<AuthVerifyResult> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Authentication required.', code: 'MISSING_TOKEN' };
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required.', code: 'MISSING_TOKEN' };
  }

  // 1. Check signed server admin session token
  if (token.startsWith('wls.')) {
    const payload = verifyAdminToken(token);
    if (!payload) {
      return { ok: false, status: 401, error: 'Session expired or invalid. Please sign in again.', code: 'INVALID_SESSION' };
    }

    try {
      const [adminRow] = await db
        .select()
        .from(admins)
        .where(eq(admins.id, payload.adminId))
        .limit(1);

      if (!adminRow || !adminRow.isActive || adminRow.tokenVersion !== payload.tokenVersion) {
        return { ok: false, status: 401, error: 'Session revoked. Please sign in again.', code: 'SESSION_REVOKED' };
      }

      const record = toAdminRecord(adminRow);
      if (!record) {
        return { ok: false, status: 403, error: 'Forbidden: Account does not have an approved admin role.', code: 'INVALID_ROLE' };
      }

      return { ok: true, admin: record };
    } catch (error) {
      console.error('Admin session verification error:', error);
      return { ok: false, status: 500, error: 'Authentication verification failed.' };
    }
  }

  // 2. Otherwise verify Firebase ID Token via firebase-admin
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = normalizeEmail(decoded.email);

    if (!email || decoded.email_verified !== true) {
      return {
        ok: false,
        status: 403,
        error: 'A verified email address is required for administrator access.',
        code: 'EMAIL_NOT_VERIFIED',
      };
    }

    const [byUid] = await db.select().from(admins).where(eq(admins.uid, decoded.uid)).limit(1);
    let adminRow = byUid;

    if (!adminRow) {
      const [byEmail] = await db.select().from(admins).where(eq(admins.email, email)).limit(1);
      if (byEmail) {
        // Prevent account hijacking if the email row is already bound to a different Firebase UID
        if (byEmail.uid && byEmail.uid !== decoded.uid) {
          return {
            ok: false,
            status: 403,
            error: 'Forbidden: Account identity mismatch.',
            code: 'UID_MISMATCH',
          };
        }
        if (!byEmail.isActive) {
          return {
            ok: false,
            status: 403,
            error: 'This administrator account has been disabled or revoked.',
            code: 'ACCOUNT_DISABLED',
          };
        }
        const [updated] = await db
          .update(admins)
          .set({ uid: decoded.uid, lastLoginAt: new Date() })
          .where(eq(admins.id, byEmail.id))
          .returning();
        adminRow = updated;
      } else {
        // Check explicit server-side environment allowlist only (never auto-promote strangers)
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
            .onConflictDoNothing()
            .returning();

          if (inserted) {
            adminRow = inserted;
          } else {
            const [refetched] = await db.select().from(admins).where(eq(admins.email, email)).limit(1);
            adminRow = refetched;
          }
        }
      }
    }

    if (!adminRow) {
      return {
        ok: false,
        status: 403,
        error: 'Forbidden: This account is not approved to administer Lumixia.',
        code: 'NOT_AUTHORIZED',
      };
    }

    if (adminRow.uid && adminRow.uid !== decoded.uid) {
      return {
        ok: false,
        status: 403,
        error: 'Forbidden: Account identity mismatch.',
        code: 'UID_MISMATCH',
      };
    }

    if (!adminRow.isActive) {
      return {
        ok: false,
        status: 403,
        error: 'This administrator account has been disabled or revoked.',
        code: 'ACCOUNT_DISABLED',
      };
    }

    const record = toAdminRecord(adminRow);
    if (!record) {
      return {
        ok: false,
        status: 403,
        error: 'Forbidden: Account does not have an approved admin role.',
        code: 'INVALID_ROLE',
      };
    }

    return { ok: true, admin: record };
  } catch (error) {
    console.error('Firebase token verification error:', error);
    return { ok: false, status: 401, error: 'Unauthorized: Invalid authentication token.', code: 'INVALID_TOKEN' };
  }
}

export const requireAdmin = async (
  req: AdminRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const result = await verifyAdminAuthHeader(req.headers.authorization);
  if (!result.ok) {
    res.status(result.status).json({
      error: result.error,
      ...(result.code ? { code: result.code } : {}),
    });
    return;
  }
  req.admin = result.admin;
  next();
};

export function requireRole(...allowedRoles: AdminRole[]) {
  const allowed = new Set<AdminRole>(allowedRoles);
  return (req: AdminRequest, res: Response, next: NextFunction): void => {
    if (!req.admin) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.has(req.admin.role)) {
      res.status(403).json({
        error: 'Forbidden: Your role does not have permission for this action.',
        code: 'INSUFFICIENT_ROLE',
      });
      return;
    }
    next();
  };
}

export const requireOwner = requireRole('super_admin');
