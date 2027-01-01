# Wallora REST API Reference

## Public Endpoints

- `GET /api/health` — Service health check.
- `GET /api/home` — Homepage sections (`featured`, `trending`, `recent`, `topDownloads`, visible `categories`, `settings`).
- `GET /api/categories` — Visible categories with published wallpaper counts.
- `GET /api/categories/:slug` — Single category metadata and count.
- `GET /api/wallpapers` — Paginated wallpaper search & filter (`q`, `category`, `resolution`, `deviceType`, `tag`, `featured`, `sort`, `page`, `limit`).
- `GET /api/wallpapers/suggestions?q=...` — Live autocomplete suggestions across categories, wallpapers, and tags.
- `GET /api/wallpapers/:slug` — Wallpaper detail, tags, related wallpapers (increments `viewCount`).
- `GET /api/wallpapers/:id/download` — Streams original wallpaper file with `Content-Disposition: attachment` and logs `download_events`.
- `GET /api/settings/public` — Public website configuration.

## Submissions, Ads & Reports

- `GET /api/submissions/challenge` — Generates signed anti-bot verification challenge.
- `POST /api/submissions` — Rate-limited multipart upload (`image`, `title`, `categoryId`, `tags`, `description`, `email`, `notifyOnReview`, `copyrightConfirmed`, `challengeToken`, `challengeAnswer`). Enters `pending` status.
- `GET /api/ads?placement=...` — Active advertisement within campaign window.
- `POST /api/ads/:id/event` — Records `impression` or `click`.
- `POST /api/reports` — Rate-limited copyright/inappropriate/broken content report.

## SEO Endpoints

- `GET /sitemap.xml` — Dynamic XML sitemap for all visible categories and published wallpapers.
- `GET /robots.txt` — Search engine directives disallowing `/admin` and `/api/admin`.

## Protected Admin Endpoints (`/api/admin/*`)

Requires `Authorization: Bearer <token>` (Firebase ID token or signed Admin session token).

- `GET /api/admin/auth/status` — Checks whether first-run bootstrap claim is available.
- `POST /api/admin/auth/bootstrap` — One-time initial admin claim (permanently disabled once claimed or `ADMIN_PASSWORD` is configured).
- `POST /api/admin/auth/login` — Rate-limited username/email + password sign-in.
- `POST /api/admin/auth/google` — Verifies Firebase Google ID token against `admins`.
- `POST /api/admin/auth/logout` — Increments `tokenVersion` to revoke active sessions.
- `GET /api/admin/auth/me` — Current authenticated admin profile.
- `GET /api/admin/analytics` — Overview KPIs and date-filtered charts (`range=today|7d|30d|custom`).
- `GET|POST /api/admin/wallpapers`, `PATCH|DELETE /api/admin/wallpapers/:id`, `POST /api/admin/wallpapers/:id/replace`, `POST /api/admin/wallpapers/bulk`
- `GET|POST /api/admin/categories`, `PATCH|DELETE /api/admin/categories/:id`, `POST /api/admin/categories/reorder`
- `GET /api/admin/submissions`, `PATCH /api/admin/submissions/:id`, `POST /api/admin/submissions/:id/approve`, `POST /api/admin/submissions/:id/reject`, `DELETE /api/admin/submissions/:id`, `GET /api/admin/moderation-logs`
- `GET|POST /api/admin/ads`, `PATCH|DELETE /api/admin/ads/:id`
- `GET /api/admin/reports`, `PATCH /api/admin/reports/:id`
- `GET|PUT /api/admin/settings`
