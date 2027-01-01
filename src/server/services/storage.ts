import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  advertisements,
  categories,
  mediaObjects,
  submissions,
  users,
  wallpapers,
} from '../../db/schema.ts';

const LEGACY_UPLOAD_ROOT = path.resolve(process.cwd(), 'storage', 'uploads');
const BUNDLED_ASSETS_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

export const PUBLIC_MEDIA_PREFIX = '/api/media';

export interface StoredMediaMeta {
  storageKey: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  data: Buffer;
}

export function inferContentType(keyOrPath: string): string {
  const lower = keyOrPath.toLowerCase();
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'image/jpeg';
}

export function normalizeStorageKey(rawKey: string): string {
  if (!rawKey || rawKey.includes('\0')) {
    throw new Error('Invalid storage key');
  }
  const normalized = rawKey.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/');
  if (!normalized || normalized.length > 255) {
    throw new Error('Invalid storage key');
  }
  const segments = normalized.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..' || seg.startsWith('.'))) {
    throw new Error('Invalid storage key');
  }
  if (!/^[a-zA-Z0-9._\-/]+$/.test(normalized)) {
    throw new Error('Invalid storage key');
  }
  return normalized;
}

export function extractKeyFromUrl(imageUrl?: string | null): string | null {
  if (!imageUrl) return null;
  const trimmed = imageUrl.trim();
  if (trimmed.startsWith(`${PUBLIC_MEDIA_PREFIX}/`)) {
    try {
      return normalizeStorageKey(decodeURIComponent(trimmed.slice(`${PUBLIC_MEDIA_PREFIX}/`.length).split('?')[0]));
    } catch {
      return null;
    }
  }
  if (trimmed.startsWith('/uploads/')) {
    try {
      return normalizeStorageKey(decodeURIComponent(trimmed.slice('/uploads/'.length).split('?')[0]));
    } catch {
      return null;
    }
  }
  return null;
}

export function buildPublicMediaUrl(storageKey: string): string {
  const cleanKey = normalizeStorageKey(storageKey);
  return `${PUBLIC_MEDIA_PREFIX}/${cleanKey}`;
}

export function resolveSafeAssetPath(publicPath: string): string | null {
  if (!publicPath.startsWith('/src/assets/images/')) return null;
  const fileName = path.basename(publicPath);
  const resolved = path.resolve(BUNDLED_ASSETS_DIR, fileName);
  if (!resolved.startsWith(BUNDLED_ASSETS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function resolveLegacyUploadPath(key: string): string | null {
  try {
    const cleanKey = normalizeStorageKey(key);
    const resolved = path.resolve(LEGACY_UPLOAD_ROOT, cleanKey);
    if (!resolved.startsWith(LEGACY_UPLOAD_ROOT + path.sep)) {
      return null;
    }
    return resolved;
  } catch {
    return null;
  }
}

export async function storeObject(
  storageKey: string,
  buffer: Buffer,
  contentType: string,
): Promise<{ storageKey: string; url: string }> {
  if (!buffer || buffer.length === 0) {
    throw new Error('Cannot store an empty media buffer.');
  }
  const cleanKey = normalizeStorageKey(storageKey);
  const safeContentType = contentType?.trim() || inferContentType(cleanKey);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const now = new Date();

  await db
    .insert(mediaObjects)
    .values({
      storageKey: cleanKey,
      contentType: safeContentType,
      sizeBytes: buffer.length,
      sha256,
      data: buffer,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: mediaObjects.storageKey,
      set: {
        contentType: safeContentType,
        sizeBytes: buffer.length,
        sha256,
        data: buffer,
        updatedAt: now,
      },
    });

  return {
    storageKey: cleanKey,
    url: buildPublicMediaUrl(cleanKey),
  };
}

export async function readObjectWithMeta(
  storageKey?: string | null,
  imageUrl?: string | null,
): Promise<StoredMediaMeta | null> {
  const candidates: string[] = [];
  if (storageKey) {
    try {
      candidates.push(normalizeStorageKey(storageKey));
    } catch {
      // Ignore invalid key
    }
  }
  const keyFromUrl = extractKeyFromUrl(imageUrl);
  if (keyFromUrl && !candidates.includes(keyFromUrl)) {
    candidates.push(keyFromUrl);
  }

  for (const key of candidates) {
    const [row] = await db
      .select({
        storageKey: mediaObjects.storageKey,
        contentType: mediaObjects.contentType,
        sizeBytes: mediaObjects.sizeBytes,
        sha256: mediaObjects.sha256,
        data: mediaObjects.data,
      })
      .from(mediaObjects)
      .where(eq(mediaObjects.storageKey, key))
      .limit(1);

    if (row && row.data) {
      const data = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
      return {
        storageKey: row.storageKey,
        contentType: row.contentType || inferContentType(row.storageKey),
        sizeBytes: data.length,
        sha256: row.sha256,
        data,
      };
    }
  }

  // Allow reading bundled read-only starter assets referenced directly from /src/assets/images/
  if (imageUrl) {
    const assetPath = resolveSafeAssetPath(imageUrl);
    if (assetPath && fs.existsSync(assetPath)) {
      const data = fs.readFileSync(assetPath);
      return {
        storageKey: path.basename(assetPath),
        contentType: inferContentType(assetPath),
        sizeBytes: data.length,
        sha256: crypto.createHash('sha256').update(data).digest('hex'),
        data,
      };
    }
  }

  return null;
}

export async function readObjectBuffer(
  storageKey?: string | null,
  imageUrl?: string | null,
): Promise<Buffer | null> {
  const meta = await readObjectWithMeta(storageKey, imageUrl);
  return meta ? meta.data : null;
}

export async function deleteObject(storageKey?: string | null): Promise<void> {
  if (!storageKey) return;
  let cleanKey: string;
  try {
    cleanKey = normalizeStorageKey(storageKey);
  } catch {
    return;
  }
  await db.delete(mediaObjects).where(eq(mediaObjects.storageKey, cleanKey));
}

function collectFilesRecursive(dir: string, root: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(fullPath, root, out);
    } else if (entry.isFile()) {
      const rel = path.relative(root, fullPath).replace(/\\/g, '/');
      out.push(rel);
    }
  }
  return out;
}

export interface MediaRecoveryReport {
  filesScanned: number;
  filesImported: number;
  filesAlreadyInDb: number;
  rowsUpdatedToApiMedia: {
    wallpapers: number;
    submissions: number;
    categories: number;
    advertisements: number;
    users: number;
  };
}

/**
 * Idempotently imports any legacy files in storage/uploads into PostgreSQL BYTEA
 * and upgrades legacy /uploads/... URLs to /api/media/... when bytes exist in DB.
 * Never deletes existing files or records.
 */
export async function recoverExistingMediaToDb(): Promise<MediaRecoveryReport> {
  const report: MediaRecoveryReport = {
    filesScanned: 0,
    filesImported: 0,
    filesAlreadyInDb: 0,
    rowsUpdatedToApiMedia: {
      wallpapers: 0,
      submissions: 0,
      categories: 0,
      advertisements: 0,
      users: 0,
    },
  };

  // 1. Scan legacy storage/uploads files and import any missing keys into media_objects
  const relFiles = collectFilesRecursive(LEGACY_UPLOAD_ROOT, LEGACY_UPLOAD_ROOT);
  const candidateKeys: string[] = [];
  for (const rel of relFiles) {
    try {
      candidateKeys.push(normalizeStorageKey(rel));
    } catch {
      // Skip invalid filenames
    }
  }
  report.filesScanned = candidateKeys.length;

  const existingKeys = new Set<string>();
  if (candidateKeys.length > 0) {
    const existingRows = await db
      .select({ storageKey: mediaObjects.storageKey })
      .from(mediaObjects)
      .where(inArray(mediaObjects.storageKey, candidateKeys));
    for (const row of existingRows) {
      existingKeys.add(row.storageKey);
    }
  }

  for (const cleanKey of candidateKeys) {
    if (existingKeys.has(cleanKey)) {
      report.filesAlreadyInDb += 1;
      continue;
    }
    const localPath = resolveLegacyUploadPath(cleanKey);
    if (!localPath || !fs.existsSync(localPath)) continue;
    const buffer = fs.readFileSync(localPath);
    if (buffer.length === 0) continue;
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const contentType = inferContentType(cleanKey);
    const inserted = await db
      .insert(mediaObjects)
      .values({
        storageKey: cleanKey,
        contentType,
        sizeBytes: buffer.length,
        sha256,
        data: buffer,
      })
      .onConflictDoNothing()
      .returning({ storageKey: mediaObjects.storageKey });
    if (inserted.length > 0) {
      report.filesImported += 1;
    } else {
      report.filesAlreadyInDb += 1;
    }
  }

  // 2. Load all available keys in media_objects (metadata only, no BYTEA data)
  const allDbKeysRows = await db
    .select({ storageKey: mediaObjects.storageKey })
    .from(mediaObjects);
  const availableKeys = new Set(allDbKeysRows.map((r) => r.storageKey));

  const upgradeUrl = (url: string, fallbackKey?: string): string | null => {
    const extracted = extractKeyFromUrl(url);
    const key = extracted || (fallbackKey ? (() => {
      try { return normalizeStorageKey(fallbackKey); } catch { return null; }
    })() : null);
    if (!key || !availableKeys.has(key)) return null;
    const target = buildPublicMediaUrl(key);
    return url !== target ? target : null;
  };

  // 3. Upgrade legacy /uploads/... URLs to stable /api/media/... when bytes exist in PostgreSQL
  const wpRows = await db
    .select({
      id: wallpapers.id,
      imageUrl: wallpapers.imageUrl,
      thumbnailUrl: wallpapers.thumbnailUrl,
      storageKey: wallpapers.storageKey,
      thumbnailKey: wallpapers.thumbnailKey,
    })
    .from(wallpapers);
  for (const row of wpRows) {
    const nextImg = upgradeUrl(row.imageUrl, row.storageKey);
    const nextThumb = upgradeUrl(row.thumbnailUrl, row.thumbnailKey);
    if (nextImg || nextThumb) {
      await db
        .update(wallpapers)
        .set({
          ...(nextImg ? { imageUrl: nextImg } : {}),
          ...(nextThumb ? { thumbnailUrl: nextThumb } : {}),
          updatedAt: new Date(),
        })
        .where(eq(wallpapers.id, row.id));
      report.rowsUpdatedToApiMedia.wallpapers += 1;
    }
  }

  const subRows = await db
    .select({
      id: submissions.id,
      imageUrl: submissions.imageUrl,
      thumbnailUrl: submissions.thumbnailUrl,
      storageKey: submissions.storageKey,
      thumbnailKey: submissions.thumbnailKey,
    })
    .from(submissions);
  for (const row of subRows) {
    const nextImg = upgradeUrl(row.imageUrl, row.storageKey);
    const nextThumb = upgradeUrl(row.thumbnailUrl, row.thumbnailKey);
    if (nextImg || nextThumb) {
      await db
        .update(submissions)
        .set({
          ...(nextImg ? { imageUrl: nextImg } : {}),
          ...(nextThumb ? { thumbnailUrl: nextThumb } : {}),
        })
        .where(eq(submissions.id, row.id));
      report.rowsUpdatedToApiMedia.submissions += 1;
    }
  }

  const catRows = await db
    .select({ id: categories.id, coverImageUrl: categories.coverImageUrl })
    .from(categories);
  for (const row of catRows) {
    const nextCover = upgradeUrl(row.coverImageUrl);
    if (nextCover) {
      await db
        .update(categories)
        .set({ coverImageUrl: nextCover, updatedAt: new Date() })
        .where(eq(categories.id, row.id));
      report.rowsUpdatedToApiMedia.categories += 1;
    }
  }

  const adRows = await db
    .select({ id: advertisements.id, imageUrl: advertisements.imageUrl })
    .from(advertisements);
  for (const row of adRows) {
    const nextImg = upgradeUrl(row.imageUrl);
    if (nextImg) {
      await db
        .update(advertisements)
        .set({ imageUrl: nextImg, updatedAt: new Date() })
        .where(eq(advertisements.id, row.id));
      report.rowsUpdatedToApiMedia.advertisements += 1;
    }
  }

  const userRows = await db
    .select({ id: users.id, avatarUrl: users.avatarUrl, avatarKey: users.avatarKey })
    .from(users);
  for (const row of userRows) {
    const nextAvatar = upgradeUrl(row.avatarUrl, row.avatarKey);
    if (nextAvatar) {
      await db
        .update(users)
        .set({ avatarUrl: nextAvatar, updatedAt: new Date() })
        .where(eq(users.id, row.id));
      report.rowsUpdatedToApiMedia.users += 1;
    }
  }

  return report;
}
