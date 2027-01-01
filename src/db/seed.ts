import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  advertisements,
  categories,
  downloadEvents,
  siteSettings,
  submissions,
  viewEvents,
  wallpapers,
} from './schema.ts';
import { generateThumbnailOnly } from '../server/lib/imageProcessor.ts';
import { syncWallpaperTags } from '../server/lib/helpers.ts';
import { storeObject } from '../server/services/storage.ts';

let seedPromise: Promise<void> | null = null;

function buildProceduralSvg(variant: {
  width: number;
  height: number;
  bg1: string;
  bg2: string;
  accent1: string;
  accent2: string;
  style: 'waves' | 'eclipse' | 'grid' | 'monolith' | 'anime' | 'topo' | 'flora' | 'prism';
}): string {
  const { width: w, height: h, bg1, bg2, accent1, accent2, style } = variant;

  let shapes = '';
  if (style === 'waves') {
    shapes = `
      <path d="M0,${h * 0.62} C${w * 0.28},${h * 0.44} ${w * 0.65},${h * 0.82} ${w},${h * 0.52} L${w},${h} L0,${h} Z" fill="${accent1}" opacity="0.88"/>
      <path d="M0,${h * 0.74} C${w * 0.36},${h * 0.62} ${w * 0.72},${h * 0.92} ${w},${h * 0.68} L${w},${h} L0,${h} Z" fill="${accent2}" opacity="0.65"/>
      <circle cx="${w * 0.78}" cy="${h * 0.26}" r="${Math.min(w, h) * 0.11}" fill="${accent1}" opacity="0.92"/>
    `;
  } else if (style === 'eclipse') {
    const cx = w * 0.5;
    const cy = h * 0.48;
    const r = Math.min(w, h) * 0.23;
    shapes = `
      <circle cx="${cx}" cy="${cy}" r="${r * 1.45}" fill="url(#halo)"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="#050608"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${accent1}" stroke-width="${Math.max(3, w * 0.0025)}" opacity="0.85"/>
    `;
  } else if (style === 'grid') {
    const horizon = h * 0.56;
    const lines: string[] = [];
    for (let i = -8; i <= 8; i++) {
      lines.push(`<line x1="${w * 0.5 + i * w * 0.04}" y1="${horizon}" x2="${w * 0.5 + i * w * 0.18}" y2="${h}" stroke="${accent1}" stroke-width="2" opacity="0.45"/>`);
    }
    for (let j = 1; j <= 8; j++) {
      const y = horizon + Math.pow(j / 8, 1.7) * (h - horizon);
      lines.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="${accent2}" stroke-width="2" opacity="0.38"/>`);
    }
    shapes = `
      <circle cx="${w * 0.5}" cy="${horizon - h * 0.04}" r="${Math.min(w, h) * 0.18}" fill="url(#halo)"/>
      <rect x="0" y="${horizon}" width="${w}" height="${h - horizon}" fill="#090B14" opacity="0.85"/>
      ${lines.join('\n')}
    `;
  } else if (style === 'monolith') {
    shapes = `
      <polygon points="${w * 0.36},${h * 0.16} ${w * 0.52},${h * 0.16} ${w * 0.52},${h * 0.88} ${w * 0.36},${h * 0.88}" fill="${accent1}" opacity="0.9"/>
      <polygon points="${w * 0.52},${h * 0.16} ${w * 0.61},${h * 0.21} ${w * 0.61},${h * 0.92} ${w * 0.52},${h * 0.88}" fill="${accent2}" opacity="0.72"/>
      <circle cx="${w * 0.24}" cy="${h * 0.32}" r="${Math.min(w, h) * 0.09}" fill="${accent2}" opacity="0.55"/>
    `;
  } else if (style === 'anime') {
    shapes = `
      <circle cx="${w * 0.68}" cy="${h * 0.34}" r="${Math.min(w, h) * 0.16}" fill="${accent1}" opacity="0.9"/>
      <path d="M0,${h * 0.66} Q${w * 0.25},${h * 0.56} ${w * 0.52},${h * 0.64} T${w},${h * 0.58} L${w},${h} L0,${h} Z" fill="${accent2}" opacity="0.4"/>
      <path d="M0,${h * 0.78} L${w * 0.22},${h * 0.68} L${w * 0.44},${h * 0.75} L${w * 0.7},${h * 0.64} L${w},${h * 0.76} L${w},${h} L0,${h} Z" fill="#0B1020" opacity="0.92"/>
      <line x1="${w * 0.15}" y1="${h * 0.16}" x2="${w * 0.32}" y2="${h * 0.27}" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity="0.8"/>
      <line x1="${w * 0.74}" y1="${h * 0.12}" x2="${w * 0.84}" y2="${h * 0.19}" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.6"/>
    `;
  } else if (style === 'topo') {
    const rings: string[] = [];
    for (let i = 1; i <= 11; i++) {
      const rx = w * (0.12 + i * 0.055);
      const ry = h * (0.09 + i * 0.048);
      rings.push(`<ellipse cx="${w * 0.48}" cy="${h * 0.52}" rx="${rx}" ry="${ry}" fill="none" stroke="${i % 2 === 0 ? accent1 : accent2}" stroke-width="2" opacity="0.32" transform="rotate(-12 ${w * 0.48} ${h * 0.52})"/>`);
    }
    shapes = rings.join('\n');
  } else if (style === 'flora') {
    shapes = `
      <circle cx="${w * 0.5}" cy="${h * 0.45}" r="${Math.min(w, h) * 0.32}" fill="url(#halo)"/>
      <path d="M${w * 0.5},${h * 0.9} C${w * 0.45},${h * 0.6} ${w * 0.3},${h * 0.45} ${w * 0.5},${h * 0.18} C${w * 0.7},${h * 0.45} ${w * 0.55},${h * 0.6} ${w * 0.5},${h * 0.9} Z" fill="${accent1}" opacity="0.72"/>
      <path d="M${w * 0.5},${h * 0.88} C${w * 0.25},${h * 0.72} ${w * 0.22},${h * 0.42} ${w * 0.36},${h * 0.34} C${w * 0.46},${h * 0.48} ${w * 0.48},${h * 0.72} ${w * 0.5},${h * 0.88} Z" fill="${accent2}" opacity="0.58"/>
    `;
  } else {
    shapes = `
      <polygon points="${w * 0.2},${h * 0.82} ${w * 0.5},${h * 0.16} ${w * 0.8},${h * 0.82}" fill="none" stroke="${accent1}" stroke-width="${Math.max(4, w * 0.004)}" opacity="0.88"/>
      <polygon points="${w * 0.3},${h * 0.74} ${w * 0.5},${h * 0.28} ${w * 0.7},${h * 0.74}" fill="${accent2}" opacity="0.35"/>
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
      <radialGradient id="halo" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="${accent1}" stop-opacity="0.75"/>
        <stop offset="55%" stop-color="${accent2}" stop-opacity="0.25"/>
        <stop offset="100%" stop-color="${bg2}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#bg)"/>
    ${shapes}
  </svg>`;
}

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeed().catch((err) => {
    seedPromise = null;
    console.error('Seed check error:', err);
  });
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const [{ value: existingCats }] = await db.select({ value: count() }).from(categories);
  if (Number(existingCats) > 0) {
    return;
  }

  console.log('Seeding Wallora initial categories, wallpapers, and settings...');

  // Pre-build thumbnails for generated photographic assets
  const generatedAssets = [
    {
      key: 'alpine',
      path: '/src/assets/images/hero_alpine_dawn_1797499294027.jpg',
      title: 'Dolomites First Light',
      slug: 'dolomites-first-light',
      description: 'Crisp morning mist drifting across snow-dusted Dolomite peaks at golden hour dawn.',
      categorySlug: 'nature',
      tags: ['mountains', 'dawn', 'dolomites', 'alpine', '4k', 'landscape'],
      isFeatured: true,
      downloads: 4820,
      views: 19430,
      source: 'Lumixia Editorial Archive',
    },
    {
      key: 'amoled',
      path: '/src/assets/images/amoled_obsidian_ridges_1797499294883.jpg',
      title: 'Obsidian Moonlight',
      slug: 'obsidian-moonlight',
      description: 'Deep matte basalt ridges bathed in silver moonlight, calibrated for pure-black AMOLED displays.',
      categorySlug: 'amoled-dark',
      tags: ['amoled', 'black', 'moonlight', 'basalt', 'dark', 'minimal'],
      isFeatured: true,
      downloads: 6140,
      views: 24180,
      source: 'Lumixia Dark Studio',
    },
    {
      key: 'space',
      path: '/src/assets/images/space_nebula_horizon_1797499294952.jpg',
      title: 'Carina Cosmic Ridge',
      slug: 'carina-cosmic-ridge',
      description: 'Indigo and burnt-amber interstellar dust clouds spanning across a tranquil deep-space horizon.',
      categorySlug: 'space',
      tags: ['nebula', 'cosmos', 'stars', 'astronomy', '4k', 'space'],
      isFeatured: true,
      downloads: 5390,
      views: 21500,
      source: 'Lumixia Deep Sky',
    },
    {
      key: 'cars',
      path: '/src/assets/images/automotive_grand_tourer_1797499296253.jpg',
      title: 'Nordic Coastal Grand Tourer',
      slug: 'nordic-coastal-grand-tourer',
      description: 'Sculpted silver grand tourer coupe resting on a rain-slicked fjord bridge under twilight skies.',
      categorySlug: 'cars',
      tags: ['automotive', 'coupe', 'twilight', 'coastal', 'supercar', 'pc'],
      isFeatured: true,
      downloads: 3910,
      views: 14820,
      source: 'Lumixia Automotive',
    },
    {
      key: 'mobile',
      path: '/src/assets/images/mobile_botanical_mist_1797499296032.jpg',
      title: 'Morning Fern Dew',
      slug: 'morning-fern-dew',
      description: 'Vertical botanical macro of emerald woodland ferns glistening in soft morning mist.',
      categorySlug: 'mobile',
      tags: ['mobile', 'botanical', 'fern', 'green', 'vertical', 'nature'],
      isFeatured: true,
      downloads: 5720,
      views: 18640,
      source: 'Lumixia Field Study',
    },
    {
      key: 'abstract',
      path: '/src/assets/images/abstract_travertine_light_1797499298176.jpg',
      title: 'Travertine & Slate Form',
      slug: 'travertine-and-slate-form',
      description: 'Architectural curves of carved warm limestone meeting brushed anodized dark slate.',
      categorySlug: 'abstract',
      tags: ['architecture', 'travertine', 'minimal', 'sculpture', 'warm', 'design'],
      isFeatured: true,
      downloads: 3240,
      views: 11900,
      source: 'Lumixia Spatial Studio',
    },
  ];

  const processedGen = new Map<string, {
    imageUrl: string;
    thumbnailUrl: string;
    thumbnailKey: string;
    width: number;
    height: number;
    fileSize: number;
    fileHash: string;
    dominantColor: string;
  }>();

  for (const item of generatedAssets) {
    const absPath = path.resolve(process.cwd(), item.path.replace(/^\/+/, ''));
    if (fs.existsSync(absPath)) {
      const buf = fs.readFileSync(absPath);
      const info = await generateThumbnailOnly(buf);
      const thumbKey = `thumbnails/seed-${item.key}.webp`;
      const savedThumb = await storeObject(thumbKey, info.thumbnailBuffer, 'image/webp');
      processedGen.set(item.key, {
        imageUrl: item.path,
        thumbnailUrl: savedThumb.url,
        thumbnailKey: savedThumb.storageKey,
        width: info.width,
        height: info.height,
        fileSize: info.fileSize,
        fileHash: info.fileHash,
        dominantColor: info.dominantColor,
      });
    }
  }

  // Procedural high-resolution artworks for remaining categories so every category has a rich cover & wallpapers
  const proceduralItems = [
    {
      key: 'anime',
      title: 'Sakura Station Twilight',
      slug: 'sakura-station-twilight',
      description: 'Cel-shaded violet evening sky with drifting meteor streaks above quiet mountain silhouettes.',
      categorySlug: 'anime',
      tags: ['anime', 'twilight', 'sky', 'illustration', 'aesthetic'],
      width: 2560,
      height: 1440,
      bg1: '#1A1336',
      bg2: '#4B285C',
      accent1: '#F472B6',
      accent2: '#818CF8',
      style: 'anime' as const,
      isFeatured: false,
      downloads: 4290,
      views: 16200,
    },
    {
      key: 'gaming',
      title: 'Horizon Vector Grid',
      slug: 'horizon-vector-grid',
      description: 'Crisp retro-futuristic vector horizon bathed in amber glow for high-refresh gaming setups.',
      categorySlug: 'gaming',
      tags: ['gaming', 'synth', 'grid', 'ultrawide', 'setup'],
      width: 2560,
      height: 1080,
      bg1: '#0A0D1C',
      bg2: '#1C1438',
      accent1: '#F59E0B',
      accent2: '#38BDF8',
      style: 'grid' as const,
      isFeatured: false,
      downloads: 3740,
      views: 13800,
    },
    {
      key: 'minimal',
      title: 'Monolith Study IV',
      slug: 'monolith-study-iv',
      description: 'Balanced brutalist slate monolith on warm paper field designed for distraction-free workspaces.',
      categorySlug: 'minimal',
      tags: ['minimal', 'monolith', 'clean', 'workspace', 'geometric'],
      width: 2560,
      height: 1440,
      bg1: '#ECEBE6',
      bg2: '#DDD9CF',
      accent1: '#1E293B',
      accent2: '#64748B',
      style: 'monolith' as const,
      isFeatured: false,
      downloads: 4410,
      views: 15100,
    },
    {
      key: 'movies',
      title: 'Solaris Eclipse Frame',
      slug: 'solaris-eclipse-frame',
      description: 'Widescreen cinema-inspired lunar eclipse suspended in atmospheric amber corona.',
      categorySlug: 'movies',
      tags: ['cinema', 'eclipse', 'scifi', 'widescreen', 'moody'],
      width: 2560,
      height: 1440,
      bg1: '#07090F',
      bg2: '#1A1311',
      accent1: '#F97316',
      accent2: '#9A3412',
      style: 'eclipse' as const,
      isFeatured: false,
      downloads: 2950,
      views: 10400,
    },
    {
      key: 'technology',
      title: 'Topographic Telemetry',
      slug: 'topographic-telemetry',
      description: 'Precision contour rings on anodized carbon slate crafted for developer and workstation monitors.',
      categorySlug: 'technology',
      tags: ['technology', 'contours', 'dark', 'engineering', 'pc'],
      width: 2560,
      height: 1440,
      bg1: '#0B111E',
      bg2: '#131D31',
      accent1: '#38BDF8',
      accent2: '#2563EB',
      style: 'topo' as const,
      isFeatured: false,
      downloads: 3610,
      views: 12950,
    },
    {
      key: 'animals',
      title: 'Emerald Canopy Silhouette',
      slug: 'emerald-canopy-silhouette',
      description: 'Serene botanical and wildlife sanctuary palette inspired by misty rainforest canopies.',
      categorySlug: 'animals',
      tags: ['wildlife', 'forest', 'emerald', 'calm', 'nature'],
      width: 2560,
      height: 1440,
      bg1: '#091B17',
      bg2: '#13352D',
      accent1: '#34D399',
      accent2: '#059669',
      style: 'flora' as const,
      isFeatured: false,
      downloads: 2180,
      views: 8400,
    },
    {
      key: '4k',
      title: 'Prism Refraction 4K',
      slug: 'prism-refraction-4k',
      description: 'Ultra-crisp 3840x2160 geometric prism study engineered for 4K and Retina displays.',
      categorySlug: '4k',
      tags: ['4k', 'uhd', 'prism', 'minimal', 'retina'],
      width: 3840,
      height: 2160,
      bg1: '#0B0F19',
      bg2: '#172033',
      accent1: '#60A5FA',
      accent2: '#2563EB',
      style: 'prism' as const,
      isFeatured: false,
      downloads: 4980,
      views: 17900,
    },
    {
      key: 'pc',
      title: 'Pacific Tide Waves',
      slug: 'pacific-tide-waves',
      description: 'Layered coastal swells in deep navy and mineral teal tuned for multi-monitor desktop setups.',
      categorySlug: 'pc',
      tags: ['pc', 'desktop', 'waves', 'ocean', 'blue'],
      width: 2560,
      height: 1440,
      bg1: '#0D1B2A',
      bg2: '#1B263B',
      accent1: '#3B82F6',
      accent2: '#0EA5E9',
      style: 'waves' as const,
      isFeatured: false,
      downloads: 3420,
      views: 12100,
    },
    {
      key: 'mobile-eclipse',
      title: 'Nocturne Ring Vertical',
      slug: 'nocturne-ring-vertical',
      description: 'Deep obsidian vertical eclipse tailored for OLED lockscreens and clean widget layouts.',
      categorySlug: 'mobile',
      tags: ['mobile', 'lockscreen', 'oled', 'eclipse', 'dark'],
      width: 1080,
      height: 1920,
      bg1: '#030406',
      bg2: '#0E131F',
      accent1: '#E2E8F0',
      accent2: '#3B82F6',
      style: 'eclipse' as const,
      isFeatured: false,
      downloads: 4120,
      views: 14300,
    },
    {
      key: 'minimal-waves',
      title: 'Nordic Sand Dunes',
      slug: 'nordic-sand-dunes',
      description: 'Soft mineral waves in warm limestone and slate blue for calm daytime focus.',
      categorySlug: 'minimal',
      tags: ['minimal', 'dunes', 'light', 'calm', 'desktop'],
      width: 2560,
      height: 1440,
      bg1: '#F5F3EE',
      bg2: '#E7E2D8',
      accent1: '#334155',
      accent2: '#94A3B8',
      style: 'waves' as const,
      isFeatured: false,
      downloads: 2890,
      views: 9800,
    },
  ];

  const processedProc = new Map<string, {
    imageUrl: string;
    thumbnailUrl: string;
    storageKey: string;
    thumbnailKey: string;
    width: number;
    height: number;
    fileSize: number;
    fileHash: string;
    dominantColor: string;
  }>();

  for (const item of proceduralItems) {
    const svg = buildProceduralSvg(item);
    const originalBuf = await sharp(Buffer.from(svg)).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
    const info = await generateThumbnailOnly(originalBuf);
    const origKey = `seeded/${item.slug}.jpg`;
    const thumbKey = `thumbnails/seed-${item.slug}.webp`;
    const savedOrig = await storeObject(origKey, originalBuf, 'image/jpeg');
    const savedThumb = await storeObject(thumbKey, info.thumbnailBuffer, 'image/webp');

    processedProc.set(item.key, {
      imageUrl: savedOrig.url,
      thumbnailUrl: savedThumb.url,
      storageKey: savedOrig.storageKey,
      thumbnailKey: savedThumb.storageKey,
      width: info.width,
      height: info.height,
      fileSize: originalBuf.length,
      fileHash: info.fileHash,
      dominantColor: info.dominantColor,
    });
  }

  // 14 initial categories required by brief
  const categoryDefinitions = [
    {
      name: 'Anime',
      slug: 'anime',
      description: 'Atmospheric cel-shaded skies, twilight worlds, and stylized illustrative scenes.',
      coverImageUrl: processedProc.get('anime')?.thumbnailUrl || '',
      accentHex: '#8B5CF6',
      sortOrder: 1,
    },
    {
      name: 'Nature',
      slug: 'nature',
      description: 'Alpine ridges, coastal mist, lush forests, and golden hour landscapes.',
      coverImageUrl: processedGen.get('alpine')?.thumbnailUrl || '',
      accentHex: '#059669',
      sortOrder: 2,
    },
    {
      name: 'Cars',
      slug: 'cars',
      description: 'Sculpted grand tourers, motorsport frames, and rain-slicked twilight drives.',
      coverImageUrl: processedGen.get('cars')?.thumbnailUrl || '',
      accentHex: '#2563EB',
      sortOrder: 3,
    },
    {
      name: 'Gaming',
      slug: 'gaming',
      description: 'High-contrast vector horizons, battlestation backdrops, and ultrawide scenes.',
      coverImageUrl: processedProc.get('gaming')?.thumbnailUrl || '',
      accentHex: '#D97706',
      sortOrder: 4,
    },
    {
      name: 'Space',
      slug: 'space',
      description: 'Deep-space nebulae, planetary horizons, and quiet astronomical vistas.',
      coverImageUrl: processedGen.get('space')?.thumbnailUrl || '',
      accentHex: '#3B82F6',
      sortOrder: 5,
    },
    {
      name: 'Minimal',
      slug: 'minimal',
      description: 'Quiet geometry, architectural balance, and uncluttered workspace backdrops.',
      coverImageUrl: processedProc.get('minimal')?.thumbnailUrl || '',
      accentHex: '#475569',
      sortOrder: 6,
    },
    {
      name: 'AMOLED / Dark',
      slug: 'amoled-dark',
      description: 'True deep-black compositions crafted for OLED monitors and low-light focus.',
      coverImageUrl: processedGen.get('amoled')?.thumbnailUrl || '',
      accentHex: '#0F172A',
      sortOrder: 7,
    },
    {
      name: 'Movies',
      slug: 'movies',
      description: 'Cinematic framing, dramatic lighting, and moody widescreen storytelling.',
      coverImageUrl: processedProc.get('movies')?.thumbnailUrl || '',
      accentHex: '#EA580C',
      sortOrder: 8,
    },
    {
      name: 'Technology',
      slug: 'technology',
      description: 'Precision telemetry contours, industrial surfaces, and modern engineering aesthetics.',
      coverImageUrl: processedProc.get('technology')?.thumbnailUrl || '',
      accentHex: '#0284C7',
      sortOrder: 9,
    },
    {
      name: 'Animals',
      slug: 'animals',
      description: 'Calm wildlife sanctuaries, natural habitats, and organic textures.',
      coverImageUrl: processedProc.get('animals')?.thumbnailUrl || '',
      accentHex: '#10B981',
      sortOrder: 10,
    },
    {
      name: 'Abstract',
      slug: 'abstract',
      description: 'Tactile mineral curves, sculptural shadows, and expressive color studies.',
      coverImageUrl: processedGen.get('abstract')?.thumbnailUrl || '',
      accentHex: '#7C3AED',
      sortOrder: 11,
    },
    {
      name: '4K',
      slug: '4k',
      description: 'Ultra-high-definition 3840x2160+ wallpapers engineered for crisp retina clarity.',
      coverImageUrl: processedProc.get('4k')?.thumbnailUrl || '',
      accentHex: '#1D4ED8',
      sortOrder: 12,
    },
    {
      name: 'Mobile',
      slug: 'mobile',
      description: 'Vertical 9:16 lockscreen and homescreen compositions tailored for smartphones.',
      coverImageUrl: processedGen.get('mobile')?.thumbnailUrl || '',
      accentHex: '#0D9488',
      sortOrder: 13,
    },
    {
      name: 'PC',
      slug: 'pc',
      description: 'Widescreen desktop and multi-display compositions built for daily flow.',
      coverImageUrl: processedProc.get('pc')?.thumbnailUrl || '',
      accentHex: '#2563EB',
      sortOrder: 14,
    },
  ];

  const insertedCats = await db.insert(categories).values(categoryDefinitions).returning();
  const catBySlug = new Map<string, number>();
  for (const c of insertedCats) {
    catBySlug.set(c.slug, c.id);
  }

  const insertedWallpaperIds: number[] = [];

  for (const item of generatedAssets) {
    const media = processedGen.get(item.key);
    if (!media) continue;
    const deviceType = media.height > media.width ? 'mobile' : media.width / media.height >= 2.1 ? 'ultrawide' : 'desktop';
    const [wp] = await db
      .insert(wallpapers)
      .values({
        slug: item.slug,
        title: item.title,
        description: item.description,
        imageUrl: media.imageUrl,
        thumbnailUrl: media.thumbnailUrl,
        storageKey: '',
        thumbnailKey: media.thumbnailKey,
        categoryId: catBySlug.get(item.categorySlug) ?? null,
        resolution: `${media.width}x${media.height}`,
        width: media.width,
        height: media.height,
        deviceType,
        fileSize: media.fileSize,
        mimeType: 'image/jpeg',
        fileHash: media.fileHash,
        dominantColor: media.dominantColor,
        downloadCount: item.downloads,
        viewCount: item.views,
        isFeatured: item.isFeatured,
        isPublished: true,
        sourceName: item.source,
        licenseType: 'Wallora Free Personal & Desktop License',
      })
      .returning();

    if (wp) {
      insertedWallpaperIds.push(wp.id);
      await syncWallpaperTags(wp.id, item.tags);
    }
  }

  for (const item of proceduralItems) {
    const media = processedProc.get(item.key);
    if (!media) continue;
    const deviceType = media.height > media.width ? 'mobile' : media.width / media.height >= 2.1 ? 'ultrawide' : 'desktop';
    const [wp] = await db
      .insert(wallpapers)
      .values({
        slug: item.slug,
        title: item.title,
        description: item.description,
        imageUrl: media.imageUrl,
        thumbnailUrl: media.thumbnailUrl,
        storageKey: media.storageKey,
        thumbnailKey: media.thumbnailKey,
        categoryId: catBySlug.get(item.categorySlug) ?? null,
        resolution: `${media.width}x${media.height}`,
        width: media.width,
        height: media.height,
        deviceType,
        fileSize: media.fileSize,
        mimeType: 'image/jpeg',
        fileHash: media.fileHash,
        dominantColor: media.dominantColor,
        downloadCount: item.downloads,
        viewCount: item.views,
        isFeatured: item.isFeatured,
        isPublished: true,
        sourceName: 'Lumixia Studio Collection',
        licenseType: 'Lumixia Free Personal & Desktop License',
      })
      .returning();

    if (wp) {
      insertedWallpaperIds.push(wp.id);
      await syncWallpaperTags(wp.id, item.tags);
    }
  }

  // Seed recent download & view analytics events across the past 14 days
  const now = Date.now();
  const dlBatch: Array<{ wallpaperId: number; deviceType: string; createdAt: Date }> = [];
  const viewBatch: Array<{ wallpaperId: number; createdAt: Date }> = [];
  for (let day = 0; day < 14; day++) {
    const baseTime = now - day * 24 * 60 * 60 * 1000;
    const countForDay = 6 + ((14 - day) % 5);
    for (let j = 0; j < countForDay; j++) {
      const wpId = insertedWallpaperIds[(day + j) % insertedWallpaperIds.length];
      if (!wpId) continue;
      dlBatch.push({
        wallpaperId: wpId,
        deviceType: j % 3 === 0 ? 'mobile' : 'desktop',
        createdAt: new Date(baseTime - j * 3600_000),
      });
      viewBatch.push({
        wallpaperId: wpId,
        createdAt: new Date(baseTime - j * 1800_000),
      });
    }
  }
  if (dlBatch.length > 0) await db.insert(downloadEvents).values(dlBatch);
  if (viewBatch.length > 0) await db.insert(viewEvents).values(viewBatch);

  // Seed 1 pending submission so moderators immediately see the workflow
  const sampleMedia = processedProc.get('minimal-waves');
  if (sampleMedia) {
    await db.insert(submissions).values({
      title: 'Dusk Alpine Geometry (Community)',
      description: 'Community-contributed minimalist dune geometry ready for moderator review.',
      imageUrl: sampleMedia.imageUrl,
      thumbnailUrl: sampleMedia.thumbnailUrl,
      storageKey: sampleMedia.storageKey,
      thumbnailKey: sampleMedia.thumbnailKey,
      categoryId: catBySlug.get('abstract') ?? null,
      tagsText: 'community, dunes, geometry, calm',
      resolution: `${sampleMedia.width}x${sampleMedia.height}`,
      width: sampleMedia.width,
      height: sampleMedia.height,
      deviceType: 'desktop',
      fileSize: sampleMedia.fileSize,
      mimeType: 'image/jpeg',
      fileHash: crypto.createHash('sha256').update(`pending-sample-${sampleMedia.fileHash}`).digest('hex'),
      submitterEmail: 'contributor@example.com',
      notifyOnReview: false,
      copyrightConfirmed: true,
      status: 'pending',
    });
  }

  // Seed 2 clearly labeled advertisements
  await db.insert(advertisements).values([
    {
      title: 'Calibrated Studio Displays for Creators',
      sponsorName: 'Lumina Display Labs',
      description: 'Factory-calibrated 4K OLED reference monitors with 99.8% DCI-P3 coverage for photographers and digital artists.',
      ctaLabel: 'View Specs',
      placement: 'homepage_mid',
      imageUrl: processedGen.get('abstract')?.thumbnailUrl || '',
      targetUrl: 'https://example.com/lumina-displays',
      altText: 'Lumina Display Labs sponsored showcase',
      isActive: true,
      impressions: 1240,
      clicks: 48,
    },
    {
      title: 'Cloudflare R2 Zero-Egress Asset Delivery',
      sponsorName: 'EdgeStore Partner',
      description: 'Deliver full-resolution 4K wallpapers globally with zero egress fees and instant edge caching.',
      ctaLabel: 'Learn More',
      placement: 'explore_top',
      imageUrl: processedProc.get('technology')?.thumbnailUrl || '',
      targetUrl: 'https://example.com/edgestore',
      altText: 'EdgeStore sponsored banner',
      isActive: true,
      impressions: 860,
      clicks: 31,
    },
  ]);

  // Seed default website settings
  await db
    .insert(siteSettings)
    .values([
      { key: 'siteName', value: 'Lumixia' },
      { key: 'tagline', value: 'Wallpapers for Every Mood.' },
      { key: 'heroHeadline', value: 'Discover Wallpapers That Match Your Mood.' },
      {
        key: 'heroSubtext',
        value:
          'Curated 4K desktop, ultrawide, and mobile wallpapers. Free to preview and download in original quality with no account required.',
      },
      { key: 'contactEmail', value: 'hello@lumixia.app' },
      { key: 'dmcaEmail', value: 'copyright@lumixia.app' },
      { key: 'submissionsEnabled', value: 'true' },
      { key: 'adsEnabled', value: 'true' },
      { key: 'maxUploadMb', value: '25' },
    ])
    .onConflictDoNothing();

  console.log('Lumixia seed completed successfully.');
}

export async function getSettingValue(key: string, fallback: string): Promise<string> {
  const [row] = await db.select().from(siteSettings).where(eq(siteSettings.key, key)).limit(1);
  return row?.value ?? fallback;
}
