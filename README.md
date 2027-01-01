# Wallora — Wallpapers for Every Mood.

A full-stack, PostgreSQL-backed wallpaper discovery, download, and moderation platform built with React, TypeScript, Tailwind CSS, Express.js, Drizzle ORM, and Firebase Authentication.

## Key Capabilities

- **Public Discovery Without Login**: Browse featured, trending, recent, and top-downloaded wallpapers; search across titles, tags, and categories; filter by resolution and device orientation; inspect full details and download original-quality files.
- **Unauthenticated Community Submissions**: Visitors can upload JPEG, PNG, or WebP wallpapers with client-side preview, resolution/file-size inspection, progress tracking, magic-byte validation, SHA-256 duplicate detection, and anti-bot verification. All submissions enter a **Pending** moderation queue.
- **Private Administration Console (`/admin`)**: Protected by Firebase Google Sign-In and scrypt-hashed server-verified credentials with IP rate limiting. Includes dashboard KPIs, wallpaper CRUD & bulk operations, category management & reordering, submission moderation & action logs, advertisement placement & campaign analytics, copyright report resolution, and global site settings.
- **Object Storage Abstraction**: Supports Cloudflare R2 / S3-compatible object storage via environment variables (`R2_*`) with automatic local disk fallback (`/storage/uploads`).
- **SEO & Performance**: Optimized WebP thumbnails, lazy-loaded grids, dynamic document titles/OpenGraph/JSON-LD, `/sitemap.xml`, and `/robots.txt`.

## Folder Structure

- `server.ts` — Express server entry point (REST APIs, SEO endpoints, static uploads, Vite/dist serving).
- `src/db/` — PostgreSQL Drizzle schema (`schema.ts`), connection pool (`index.ts`), `drizzle.config.ts`, and idempotent seed (`seed.ts`).
- `src/server/` — Middleware (`auth.ts`, `rateLimit.ts`), services (`storage.ts`), utilities (`imageProcessor.ts`, `auth.ts`, `mailer.ts`, `helpers.ts`), and modular routes (`public.ts`, `submissions.ts`, `ads.ts`, `reports.ts`, `admin.ts`, `seo.ts`).
- `src/pages/` & `src/components/` — Public SPA pages and the modular Admin Console (`src/pages/admin/`).
- `docs/API.md` — Complete REST API documentation.

## Setup & Running

1. Configure environment variables based on `.env.example`.
2. Install dependencies: `npm install`
3. Push PostgreSQL schema: `npx drizzle-kit push --config=src/db/drizzle.config.ts`
4. Start development server: `npm run dev`
5. Build for production: `npm run build` and run `npm start`
