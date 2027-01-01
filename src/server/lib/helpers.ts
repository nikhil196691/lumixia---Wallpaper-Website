import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { tags, wallpaperTags } from '../../db/schema.ts';

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'wallpaper';
}

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseTagsInput(raw: string): string[] {
  const unique = new Set<string>();
  for (const part of raw.split(',')) {
    const cleaned = part.trim().replace(/\s+/g, ' ').slice(0, 32);
    if (cleaned.length >= 2) {
      unique.add(cleaned);
    }
  }
  return Array.from(unique).slice(0, 12);
}

export async function syncWallpaperTags(wallpaperId: number, rawTags: string | string[]): Promise<void> {
  const list = Array.isArray(rawTags)
    ? rawTags.map((t) => t.trim()).filter((t) => t.length >= 2).slice(0, 12)
    : parseTagsInput(rawTags);

  await db.delete(wallpaperTags).where(eq(wallpaperTags.wallpaperId, wallpaperId));
  if (list.length === 0) return;

  const tagIds: number[] = [];
  for (const name of list) {
    const slug = slugify(name);
    const existing = await db.select().from(tags).where(eq(tags.slug, slug)).limit(1);
    if (existing[0]) {
      tagIds.push(existing[0].id);
    } else {
      const [inserted] = await db
        .insert(tags)
        .values({ name, slug })
        .onConflictDoNothing()
        .returning();
      if (inserted) {
        tagIds.push(inserted.id);
      } else {
        const [retry] = await db.select().from(tags).where(eq(tags.slug, slug)).limit(1);
        if (retry) tagIds.push(retry.id);
      }
    }
  }

  if (tagIds.length > 0) {
    await db
      .insert(wallpaperTags)
      .values(tagIds.map((tagId) => ({ wallpaperId, tagId })))
      .onConflictDoNothing();
  }
}

export async function getTagsMapForWallpapers(wallpaperIds: number[]): Promise<Map<number, string[]>> {
  const map = new Map<number, string[]>();
  if (wallpaperIds.length === 0) return map;

  const rows = await db
    .select({
      wallpaperId: wallpaperTags.wallpaperId,
      tagName: tags.name,
    })
    .from(wallpaperTags)
    .innerJoin(tags, eq(wallpaperTags.tagId, tags.id))
    .where(inArray(wallpaperTags.wallpaperId, wallpaperIds));

  for (const row of rows) {
    const current = map.get(row.wallpaperId) ?? [];
    current.push(row.tagName);
    map.set(row.wallpaperId, current);
  }
  return map;
}
