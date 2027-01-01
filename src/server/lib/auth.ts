import crypto from 'crypto';

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  return process.env['SESSION_SECRET']?.trim() || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

export interface AdminTokenPayload {
  adminId: number;
  tokenVersion: number;
  exp: number;
}

export function signAdminToken(adminId: number, tokenVersion: number, ttlMs = 1000 * 60 * 60 * 12): string {
  const payload: AdminTokenPayload = {
    adminId,
    tokenVersion,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  return `wls.${encoded}.${sig}`;
}

export function verifyAdminToken(token: string): AdminTokenPayload | null {
  if (!token.startsWith('wls.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (!payload.adminId || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function createChallengeToken(): { token: string; prompt: string } {
  const a = Math.floor(Math.random() * 9) + 2;
  const b = Math.floor(Math.random() * 9) + 1;
  const exp = Date.now() + 1000 * 60 * 15; // 15 minutes
  const answer = String(a + b);
  const data = Buffer.from(JSON.stringify({ answer, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(data).digest('base64url');
  return {
    token: `${data}.${sig}`,
    prompt: `What is ${a} + ${b}?`,
  };
}

export function verifyChallengeToken(token: string, userAnswer: string): boolean {
  if (!token || !userAnswer) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [data, sig] = parts;
  if (!data || !sig) return false;

  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as { answer: string; exp: number };
    if (Date.now() > parsed.exp) return false;
    return safeCompareStrings(parsed.answer, userAnswer.trim());
  } catch {
    return false;
  }
}

export const VALID_ADMIN_ROLES = new Set(['super_admin', 'admin', 'moderator']);

export function safeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function normalizeEmail(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function getConfiguredOwnerEmail(): string | null {
  const raw =
    process.env['ADMIN_OWNER_EMAIL']?.trim() ||
    process.env['ADMIN_EMAIL']?.trim() ||
    '';
  const normalized = raw.toLowerCase();
  return normalized && isValidEmail(normalized) ? normalized : null;
}

export function getConfiguredAllowedEmails(): string[] {
  const raw = process.env['ADMIN_ALLOWED_EMAILS']?.trim() || '';
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => isValidEmail(e)),
    ),
  );
}

// ---------- STANDARD USER AUTH TOKENS (DISTINCT FROM ADMIN TOKENS) ----------

export interface UserTokenPayload {
  userId: number;
  tokenVersion: number;
  exp: number;
}

export function signUserToken(userId: number, tokenVersion: number, ttlMs = 1000 * 60 * 60 * 24 * 7): string {
  const payload: UserTokenPayload = {
    userId,
    tokenVersion,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(`user:${encoded}`).digest('base64url');
  return `lmu.${encoded}.${sig}`;
}

export function verifyUserToken(token: string): UserTokenPayload | null {
  if (!token.startsWith('lmu.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(`user:${encoded}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as UserTokenPayload;
    if (!payload.userId || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function generateOneTimeToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashOneTimeToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashOneTimeToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function isValidUsername(username: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{2,29}$/.test(username);
}

