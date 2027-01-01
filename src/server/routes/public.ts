import { Router } from 'express';
import { and, asc, count, desc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  categories,
  downloadEvents,
  siteSettings,
  tags,
  viewEvents,
  wallpaperTags,
  wallpapers,
} from '../../db/schema.ts';
import { getTagsMapForWallpapers } from '../lib/helpers.ts';
import { readObjectWithMeta } from '../services/storage.ts';

export const publicRouter = Router();

publicRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'lumixia-api' });
});

const PUBLIC_SETTING_KEYS = new Set([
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

publicRouter.get('/settings/public', async (_req, res) => {
  try {
    const rows = await db.select().from(siteSettings);
    const settings: Record<string, string> = {};
    for (const row of rows) {
      if (PUBLIC_SETTING_KEYS.has(row.key)) {
        settings[row.key] = row.value;
      }
    }
    res.json({ settings });
  } catch (error) {
    console.error('Failed to load public settings:', error);
    res.status(500).json({ error: 'Unable to load website settings.' });
  }
});

async function formatWallpapersWithMeta(rows: Array<typeof wallpapers.$inferSelect>) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const catIds = Array.from(new Set(rows.map((r) => r.categoryId).filter((v): v is number => v !== null)));

  const [tagsMap, catRows] = await Promise.all([
    getTagsMapForWallpapers(ids),
    catIds.length > 0 ? db.select().from(categories).where(inArray(categories.id, catIds)) : Promise.resolve([]),
  ]);

  const catMap = new Map(catRows.map((c) => [c.id, c]));

  return rows.map((w) => {
    const cat = w.categoryId ? catMap.get(w.categoryId) : undefined;
    return {
      ...w,
      categoryName: cat?.name ?? 'Uncategorized',
      categorySlug: cat?.slug ?? 'uncategorized',
      tags: tagsMap.get(w.id) ?? [],
    };
  });
}

publicRouter.get('/home', async (_req, res) => {
  try {
    const [featuredRows, trendingRows, recentRows, popularDownloadRows, catRows, settingsRows] =
      await Promise.all([
        db
          .select()
          .from(wallpapers)
          .where(and(eq(wallpapers.isPublished, true), eq(wallpapers.isFeatured, true)))
          .orderBy(desc(wallpapers.createdAt))
          .limit(6),
        db
          .select()
          .from(wallpapers)
          .where(eq(wallpapers.isPublished, true))
          .orderBy(desc(sql`${wallpapers.downloadCount} * 2 + ${wallpapers.viewCount}`))
          .limit(8),
        db
          .select()
          .from(wallpapers)
          .where(eq(wallpapers.isPublished, true))
          .orderBy(desc(wallpapers.createdAt))
          .limit(8),
        db
          .select()
          .from(wallpapers)
          .where(eq(wallpapers.isPublished, true))
          .orderBy(desc(wallpapers.downloadCount))
          .limit(8),
        db
          .select()
          .from(categories)
          .where(eq(categories.isVisible, true))
          .orderBy(asc(categories.sortOrder), asc(categories.name)),
        db.select().from(siteSettings),
      ]);

    const catCounts = await db
      .select({
        categoryId: wallpapers.categoryId,
        total: count(),
      })
      .from(wallpapers)
      .where(eq(wallpapers.isPublished, true))
      .groupBy(wallpapers.categoryId);

    const countMap = new Map<number, number>();
    for (const row of catCounts) {
      if (row.categoryId !== null) countMap.set(row.categoryId, Number(row.total));
    }

    const [featured, trending, recent, topDownloads] = await Promise.all([
      formatWallpapersWithMeta(featuredRows),
      formatWallpapersWithMeta(trendingRows),
      formatWallpapersWithMeta(recentRows),
      formatWallpapersWithMeta(popularDownloadRows),
    ]);

    const settings: Record<string, string> = {};
    for (const s of settingsRows) settings[s.key] = s.value;

    res.json({
      featured,
      trending,
      recent,
      topDownloads,
      categories: catRows.map((c) => ({
        ...c,
        wallpaperCount: countMap.get(c.id) ?? 0,
      })),
      settings,
    });
  } catch (error) {
    console.error('Home endpoint error:', error);
    res.status(500).json({ error: 'Unable to load homepage data.' });
  }
});

publicRouter.get('/categories', async (_req, res) => {
  try {
    const [catRows, catCounts] = await Promise.all([
      db
        .select()
        .from(categories)
        .where(eq(categories.isVisible, true))
        .orderBy(asc(categories.sortOrder), asc(categories.name)),
      db
        .select({
          categoryId: wallpapers.categoryId,
          total: count(),
        })
        .from(wallpapers)
        .where(eq(wallpapers.isPublished, true))
        .groupBy(wallpapers.categoryId),
    ]);

    const countMap = new Map<number, number>();
    for (const row of catCounts) {
      if (row.categoryId !== null) countMap.set(row.categoryId, Number(row.total));
    }

    res.json({
      categories: catRows.map((c) => ({
        ...c,
        wallpaperCount: countMap.get(c.id) ?? 0,
      })),
    });
  } catch (error) {
    console.error('Categories list error:', error);
    res.status(500).json({ error: 'Unable to load categories.' });
  }
});

publicRouter.get('/categories/:slug', async (req, res) => {
  try {
    const [category] = await db
      .select()
      .from(categories)
      .where(and(eq(categories.slug, req.params.slug), eq(categories.isVisible, true)))
      .limit(1);

    if (!category) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }

    const [{ value: totalCount }] = await db
      .select({ value: count() })
      .from(wallpapers)
      .where(and(eq(wallpapers.categoryId, category.id), eq(wallpapers.isPublished, true)));

    res.json({
      category: {
        ...category,
        wallpaperCount: Number(totalCount),
      },
    });
  } catch (error) {
    console.error('Category detail error:', error);
    res.status(500).json({ error: 'Unable to load category.' });
  }
});

publicRouter.get('/wallpapers/suggestions', async (req, res) => {
  try {
    const q = String(req.query['q'] ?? '').trim();
    if (q.length < 1) {
      res.json({ suggestions: [] });
      return;
    }

    const pattern = `%${q}%`;
    const [wpRows, catRows, tagRows] = await Promise.all([
      db
        .select({ title: wallpapers.title, slug: wallpapers.slug })
        .from(wallpapers)
        .where(and(eq(wallpapers.isPublished, true), ilike(wallpapers.title, pattern)))
        .limit(5),
      db
        .select({ name: categories.name, slug: categories.slug })
        .from(categories)
        .where(and(eq(categories.isVisible, true), ilike(categories.name, pattern)))
        .limit(3),
      db
        .select({ name: tags.name, slug: tags.slug })
        .from(tags)
        .where(ilike(tags.name, pattern))
        .limit(4),
    ]);

    const suggestions = [
      ...catRows.map((c) => ({ type: 'category' as const, label: c.name, slug: c.slug })),
      ...wpRows.map((w) => ({ type: 'wallpaper' as const, label: w.title, slug: w.slug })),
      ...tagRows.map((t) => ({ type: 'tag' as const, label: t.name, slug: t.slug })),
    ];

    res.json({ suggestions });
  } catch (error) {
    console.error('Suggestions error:', error);
    res.status(500).json({ error: 'Search suggestion failed.' });
  }
});

publicRouter.get('/wallpapers', async (req, res) => {
  try {
    const q = String(req.query['q'] ?? '').trim();
    const categorySlug = String(req.query['category'] ?? '').trim();
    const resolution = String(req.query['resolution'] ?? '').trim();
    const deviceType = String(req.query['deviceType'] ?? '').trim();
    const tagQuery = String(req.query['tag'] ?? '').trim();
    const featuredOnly = req.query['featured'] === 'true';
    const sort = String(req.query['sort'] ?? 'newest');
    const page = Math.max(1, Number(req.query['page'] ?? 1));
    const limit = Math.min(48, Math.max(1, Number(req.query['limit'] ?? 24)));
    const offset = (page - 1) * limit;

    const conditions = [eq(wallpapers.isPublished, true)];

    if (featuredOnly) {
      conditions.push(eq(wallpapers.isFeatured, true));
    }

    if (categorySlug && categorySlug !== 'all') {
      const [cat] = await db
        .select()
        .from(categories)
        .where(eq(categories.slug, categorySlug))
        .limit(1);
      if (!cat) {
        res.json({ wallpapers: [], total: 0, page, limit, totalPages: 0 });
        return;
      }
      conditions.push(eq(wallpapers.categoryId, cat.id));
    }

    if (deviceType && deviceType !== 'all') {
      conditions.push(eq(wallpapers.deviceType, deviceType));
    }

    if (resolution && resolution !== 'all') {
      if (resolution === '4k') {
        conditions.push(sql`${wallpapers.width} >= 3840 OR ${wallpapers.height} >= 2160`);
      } else if (resolution === '2k') {
        conditions.push(sql`${wallpapers.width} >= 2560`);
      } else if (resolution === '1080p') {
        conditions.push(sql`${wallpapers.width} >= 1920 OR ${wallpapers.height} >= 1920`);
      } else {
        conditions.push(eq(wallpapers.resolution, resolution));
      }
    }

    if (tagQuery) {
      const matchingTagWp = await db
        .select({ wallpaperId: wallpaperTags.wallpaperId })
        .from(wallpaperTags)
        .innerJoin(tags, eq(wallpaperTags.tagId, tags.id))
        .where(or(eq(tags.slug, tagQuery.toLowerCase()), ilike(tags.name, `%${tagQuery}%`)));

      const ids = matchingTagWp.map((r) => r.wallpaperId);
      if (ids.length === 0) {
        res.json({ wallpapers: [], total: 0, page, limit, totalPages: 0 });
        return;
      }
      conditions.push(inArray(wallpapers.id, ids));
    }

    if (q) {
      const pattern = `%${q}%`;
      const [matchingTagWp, matchingCats] = await Promise.all([
        db
          .select({ wallpaperId: wallpaperTags.wallpaperId })
          .from(wallpaperTags)
          .innerJoin(tags, eq(wallpaperTags.tagId, tags.id))
          .where(ilike(tags.name, pattern)),
        db.select({ id: categories.id }).from(categories).where(ilike(categories.name, pattern)),
      ]);

      const tagWpIds = matchingTagWp.map((r) => r.wallpaperId);
      const catIds = matchingCats.map((c) => c.id);

      const searchOr = [ilike(wallpapers.title, pattern), ilike(wallpapers.description, pattern)];
      if (tagWpIds.length > 0) searchOr.push(inArray(wallpapers.id, tagWpIds));
      if (catIds.length > 0) searchOr.push(inArray(wallpapers.categoryId, catIds));

      const combined = or(...searchOr);
      if (combined) conditions.push(combined);
    }

    const whereClause = and(...conditions);

    let orderExpr;
    if (sort === 'popular') {
      orderExpr = [desc(sql`${wallpapers.downloadCount} * 2 + ${wallpapers.viewCount}`), desc(wallpapers.createdAt)];
    } else if (sort === 'downloaded') {
      orderExpr = [desc(wallpapers.downloadCount), desc(wallpapers.createdAt)];
    } else if (sort === 'featured') {
      orderExpr = [desc(wallpapers.isFeatured), desc(wallpapers.downloadCount)];
    } else {
      orderExpr = [desc(wallpapers.createdAt)];
    }

    const [[{ value: totalCount }], rows] = await Promise.all([
      db.select({ value: count() }).from(wallpapers).where(whereClause),
      db
        .select()
        .from(wallpapers)
        .where(whereClause)
        .orderBy(...orderExpr)
        .limit(limit)
        .offset(offset),
    ]);

    const formatted = await formatWallpapersWithMeta(rows);
    const total = Number(totalCount);

    res.json({
      wallpapers: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error('Wallpapers query error:', error);
    res.status(500).json({ error: 'Unable to load wallpapers.' });
  }
});

publicRouter.get('/wallpapers/:slug', async (req, res) => {
  try {
    const slugOrId = req.params.slug;
    const isNumeric = /^\d+$/.test(slugOrId);

    const [wp] = await db
      .select()
      .from(wallpapers)
      .where(
        and(
          isNumeric ? eq(wallpapers.id, Number(slugOrId)) : eq(wallpapers.slug, slugOrId),
          eq(wallpapers.isPublished, true),
        ),
      )
      .limit(1);

    if (!wp) {
      res.status(404).json({ error: 'Wallpaper not found.' });
      return;
    }

    // Increment view counter & log event asynchronously
    await Promise.all([
      db
        .update(wallpapers)
        .set({ viewCount: sql`${wallpapers.viewCount} + 1` })
        .where(eq(wallpapers.id, wp.id)),
      db.insert(viewEvents).values({ wallpaperId: wp.id }),
    ]);

    const [formatted] = await formatWallpapersWithMeta([
      { ...wp, viewCount: wp.viewCount + 1 },
    ]);

    // Related wallpapers by same category or matching tags
    const wpTagRows = await db
      .select({ tagId: wallpaperTags.tagId })
      .from(wallpaperTags)
      .where(eq(wallpaperTags.wallpaperId, wp.id));
    const tagIds = wpTagRows.map((t) => t.tagId);

    let relatedTagWpIds: number[] = [];
    if (tagIds.length > 0) {
      const matches = await db
        .select({ wallpaperId: wallpaperTags.wallpaperId })
        .from(wallpaperTags)
        .where(and(inArray(wallpaperTags.tagId, tagIds), ne(wallpaperTags.wallpaperId, wp.id)));
      relatedTagWpIds = Array.from(new Set(matches.map((m) => m.wallpaperId)));
    }

    const relatedConditions = [eq(wallpapers.isPublished, true), ne(wallpapers.id, wp.id)];
    const relOr = [];
    if (wp.categoryId !== null) relOr.push(eq(wallpapers.categoryId, wp.categoryId));
    if (relatedTagWpIds.length > 0) relOr.push(inArray(wallpapers.id, relatedTagWpIds));

    let relatedRows: Array<typeof wallpapers.$inferSelect> = [];
    if (relOr.length > 0) {
      relatedRows = await db
        .select()
        .from(wallpapers)
        .where(and(...relatedConditions, or(...relOr)))
        .orderBy(desc(wallpapers.downloadCount))
        .limit(6);
    }

    if (relatedRows.length < 4) {
      const fallbackRows = await db
        .select()
        .from(wallpapers)
        .where(and(eq(wallpapers.isPublished, true), ne(wallpapers.id, wp.id)))
        .orderBy(desc(wallpapers.downloadCount))
        .limit(6);
      const seen = new Set(relatedRows.map((r) => r.id));
      for (const f of fallbackRows) {
        if (!seen.has(f.id) && relatedRows.length < 6) {
          relatedRows.push(f);
          seen.add(f.id);
        }
      }
    }

    const related = await formatWallpapersWithMeta(relatedRows);

    res.json({
      wallpaper: formatted,
      related,
    });
  } catch (error) {
    console.error('Wallpaper detail error:', error);
    res.status(500).json({ error: 'Unable to load wallpaper details.' });
  }
});

publicRouter.get('/wallpapers/:id/download', async (req, res) => {
  try {
    const idParam = req.params.id;
    const isNumeric = /^\d+$/.test(idParam);
    const [wp] = await db
      .select()
      .from(wallpapers)
      .where(
        and(
          isNumeric ? eq(wallpapers.id, Number(idParam)) : eq(wallpapers.slug, idParam),
          eq(wallpapers.isPublished, true),
        ),
      )
      .limit(1);

    if (!wp) {
      res.status(404).json({ error: 'Wallpaper not found.' });
      return;
    }

    const media = await readObjectWithMeta(wp.storageKey, wp.imageUrl);
    if (!media) {
      res.status(404).json({ error: 'Original wallpaper file is currently unavailable.' });
      return;
    }

    await Promise.all([
      db
        .update(wallpapers)
        .set({ downloadCount: sql`${wallpapers.downloadCount} + 1` })
        .where(eq(wallpapers.id, wp.id)),
      db.insert(downloadEvents).values({
        wallpaperId: wp.id,
        deviceType: wp.deviceType,
      }),
    ]);

    const contentType = media.contentType || wp.mimeType || 'image/jpeg';
    const ext =
      contentType === 'image/png'
        ? 'png'
        : contentType === 'image/webp'
          ? 'webp'
          : contentType === 'image/gif'
            ? 'gif'
            : contentType === 'video/mp4'
              ? 'mp4'
              : contentType === 'video/webm'
                ? 'webm'
                : 'jpg';
    const safeSlug = wp.slug.replace(/[^a-zA-Z0-9._-]/g, '-');
    const safeRes = wp.resolution.replace(/[^a-zA-Z0-9x_-]/g, '');
    const safeFileName = `${safeSlug}-${safeRes}.${ext}`;

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', String(media.sizeBytes));
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(media.data);
  } catch (error) {
    console.error('Download error:', error);
    res.status(500).json({ error: 'Failed to download wallpaper.' });
  }
});
