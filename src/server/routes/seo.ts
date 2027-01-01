import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { categories, wallpapers } from '../../db/schema.ts';

export const seoRouter = Router();

const CANONICAL_SITE_ORIGIN = 'https://lumixia.ai.studio';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildCanonicalUrl(pathname: string): string {
  const normalizedPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${CANONICAL_SITE_ORIGIN}${normalizedPath}`;
}

seoRouter.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /api/admin',
      '',
      `Sitemap: ${buildCanonicalUrl('/sitemap.xml')}`,
    ].join('\n'),
  );
});

seoRouter.get('/sitemap.xml', async (_req, res) => {
  try {
    const [catRows, wpRows] = await Promise.all([
      db.select({ slug: categories.slug, updatedAt: categories.updatedAt }).from(categories).where(eq(categories.isVisible, true)),
      db.select({ slug: wallpapers.slug, updatedAt: wallpapers.updatedAt }).from(wallpapers).where(eq(wallpapers.isPublished, true)),
    ]);

    const staticPaths = ['/', '/explore', '/categories', '/upload', '/about', '/contact', '/privacy', '/terms', '/copyright'];

    const urls = [
      ...staticPaths.map((p) => `<url><loc>${escapeXml(buildCanonicalUrl(p))}</loc><changefreq>weekly</changefreq><priority>${p === '/' ? '1.0' : '0.8'}</priority></url>`),
      ...catRows.map((c) => `<url><loc>${escapeXml(buildCanonicalUrl(`/category/${encodeURIComponent(c.slug)}`))}</loc><lastmod>${c.updatedAt.toISOString()}</lastmod><changefreq>daily</changefreq><priority>0.8</priority></url>`),
      ...wpRows.map((w) => `<url><loc>${escapeXml(buildCanonicalUrl(`/wallpaper/${encodeURIComponent(w.slug)}`))}</loc><lastmod>${w.updatedAt.toISOString()}</lastmod><changefreq>weekly</changefreq><priority>0.9</priority></url>`),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`;
    res.type('application/xml').send(xml);
  } catch (error) {
    console.error('Sitemap error:', error);
    res.status(500).type('text/plain').send('Failed to generate sitemap');
  }
});
