import { relations } from 'drizzle-orm';
import {
  boolean,
  customType,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const admins = pgTable('admins', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(),
  username: text('username').unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull().default('Administrator'),
  role: text('role').notNull().default('admin'),
  isActive: boolean('is_active').notNull().default(true),
  tokenVersion: integer('token_version').notNull().default(1),
  invitedBy: integer('invited_by'),
  approvedAt: timestamp('approved_at'),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    username: text('username').notNull().unique(),
    displayName: text('display_name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    avatarUrl: text('avatar_url').notNull().default(''),
    avatarKey: text('avatar_key').notNull().default(''),
    bio: text('bio').notNull().default(''),
    emailVerified: boolean('email_verified').notNull().default(false),
    emailVerifiedAt: timestamp('email_verified_at'),
    status: text('status').notNull().default('active'),
    suspendedReason: text('suspended_reason'),
    suspendedAt: timestamp('suspended_at'),
    tokenVersion: integer('token_version').notNull().default(1),
    deletionRequestedAt: timestamp('deletion_requested_at'),
    deletionReason: text('deletion_reason'),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_status_idx').on(table.status),
    index('users_created_at_idx').on(table.createdAt),
  ],
);

export const authTokens = pgTable(
  'auth_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    purpose: text('purpose').notNull(), // 'email_verify' | 'password_reset'
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('auth_tokens_user_purpose_idx').on(table.userId, table.purpose),
    index('auth_tokens_expires_at_idx').on(table.expiresAt),
  ],
);

export const adminAccessRequests = pgTable(
  'admin_access_requests',
  {
    id: serial('id').primaryKey(),
    uid: text('uid'),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull().default(''),
    note: text('note').notNull().default(''),
    status: text('status').notNull().default('pending'),
    reviewedBy: integer('reviewed_by').references(() => admins.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('admin_access_requests_status_idx').on(table.status)],
);

export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    description: text('description').notNull().default(''),
    coverImageUrl: text('cover_image_url').notNull().default(''),
    accentHex: text('accent_hex').notNull().default('#2563EB'),
    sortOrder: integer('sort_order').notNull().default(0),
    isVisible: boolean('is_visible').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('categories_sort_order_idx').on(table.sortOrder)],
);

export const mediaObjects = pgTable(
  'media_objects',
  {
    storageKey: text('storage_key').primaryKey(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    data: bytea('data').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('media_objects_sha256_idx').on(table.sha256)],
);

export const wallpapers = pgTable(
  'wallpapers',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    imageUrl: text('image_url').notNull(),
    thumbnailUrl: text('thumbnail_url').notNull(),
    storageKey: text('storage_key').notNull().default(''),
    thumbnailKey: text('thumbnail_key').notNull().default(''),
    categoryId: integer('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    resolution: text('resolution').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    deviceType: text('device_type').notNull().default('desktop'),
    fileSize: integer('file_size').notNull().default(0),
    mimeType: text('mime_type').notNull().default('image/jpeg'),
    fileHash: text('file_hash').unique(),
    dominantColor: text('dominant_color').notNull().default('#1E293B'),
    downloadCount: integer('download_count').notNull().default(0),
    viewCount: integer('view_count').notNull().default(0),
    isFeatured: boolean('is_featured').notNull().default(false),
    isPublished: boolean('is_published').notNull().default(true),
    sourceName: text('source_name').notNull().default('Lumixia Curated'),
    licenseType: text('license_type').notNull().default('Free for Personal & Desktop Use'),
    ownerUserId: integer('owner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    mediaType: text('media_type').notNull().default('static'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('wallpapers_category_idx').on(table.categoryId),
    index('wallpapers_published_featured_idx').on(table.isPublished, table.isFeatured),
    index('wallpapers_downloads_idx').on(table.downloadCount),
    index('wallpapers_created_at_idx').on(table.createdAt),
    index('wallpapers_owner_user_idx').on(table.ownerUserId),
  ],
);

export const tags = pgTable('tags', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
});

export const wallpaperTags = pgTable(
  'wallpaper_tags',
  {
    wallpaperId: integer('wallpaper_id')
      .notNull()
      .references(() => wallpapers.id, { onDelete: 'cascade' }),
    tagId: integer('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.wallpaperId, table.tagId] })],
);

export const submissions = pgTable(
  'submissions',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    imageUrl: text('image_url').notNull(),
    thumbnailUrl: text('thumbnail_url').notNull(),
    storageKey: text('storage_key').notNull().default(''),
    thumbnailKey: text('thumbnail_key').notNull().default(''),
    categoryId: integer('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    tagsText: text('tags_text').notNull().default(''),
    resolution: text('resolution').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    deviceType: text('device_type').notNull().default('desktop'),
    fileSize: integer('file_size').notNull().default(0),
    mimeType: text('mime_type').notNull().default('image/jpeg'),
    fileHash: text('file_hash').notNull(),
    submitterEmail: text('submitter_email'),
    notifyOnReview: boolean('notify_on_review').notNull().default(false),
    copyrightConfirmed: boolean('copyright_confirmed').notNull().default(true),
    status: text('status').notNull().default('pending'),
    rejectionReason: text('rejection_reason'),
    approvedWallpaperId: integer('approved_wallpaper_id').references(() => wallpapers.id, {
      onDelete: 'set null',
    }),
    reviewedBy: integer('reviewed_by').references(() => admins.id, {
      onDelete: 'set null',
    }),
    ownerUserId: integer('owner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    mediaType: text('media_type').notNull().default('static'),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('submissions_status_idx').on(table.status),
    index('submissions_hash_idx').on(table.fileHash),
    index('submissions_owner_user_idx').on(table.ownerUserId),
  ],
);

export const advertisements = pgTable(
  'advertisements',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    sponsorName: text('sponsor_name').notNull().default('Partner'),
    description: text('description').notNull().default(''),
    ctaLabel: text('cta_label').notNull().default('Explore'),
    placement: text('placement').notNull(),
    imageUrl: text('image_url').notNull().default(''),
    targetUrl: text('target_url').notNull(),
    altText: text('alt_text').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    startsAt: timestamp('starts_at'),
    endsAt: timestamp('ends_at'),
    impressions: integer('impressions').notNull().default(0),
    clicks: integer('clicks').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('advertisements_placement_active_idx').on(table.placement, table.isActive)],
);

export const downloadEvents = pgTable(
  'download_events',
  {
    id: serial('id').primaryKey(),
    wallpaperId: integer('wallpaper_id')
      .notNull()
      .references(() => wallpapers.id, { onDelete: 'cascade' }),
    deviceType: text('device_type').notNull().default('desktop'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('download_events_created_at_idx').on(table.createdAt)],
);

export const viewEvents = pgTable(
  'view_events',
  {
    id: serial('id').primaryKey(),
    wallpaperId: integer('wallpaper_id')
      .notNull()
      .references(() => wallpapers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('view_events_created_at_idx').on(table.createdAt)],
);

export const advertisementEvents = pgTable(
  'advertisement_events',
  {
    id: serial('id').primaryKey(),
    advertisementId: integer('advertisement_id')
      .notNull()
      .references(() => advertisements.id, { onDelete: 'cascade' }),
    eventType: text('event_type').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ad_events_created_at_idx').on(table.createdAt)],
);

export const reports = pgTable(
  'reports',
  {
    id: serial('id').primaryKey(),
    wallpaperId: integer('wallpaper_id')
      .notNull()
      .references(() => wallpapers.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    details: text('details').notNull(),
    reporterEmail: text('reporter_email'),
    status: text('status').notNull().default('open'),
    adminNote: text('admin_note'),
    resolvedBy: integer('resolved_by').references(() => admins.id, {
      onDelete: 'set null',
    }),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reports_status_idx').on(table.status)],
);

export const siteSettings = pgTable('site_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const moderationLogs = pgTable(
  'moderation_logs',
  {
    id: serial('id').primaryKey(),
    submissionId: integer('submission_id').references(() => submissions.id, {
      onDelete: 'set null',
    }),
    adminId: integer('admin_id').references(() => admins.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('moderation_logs_created_at_idx').on(table.createdAt)],
);

// Relations
export const categoriesRelations = relations(categories, ({ many }) => ({
  wallpapers: many(wallpapers),
  submissions: many(submissions),
}));

export const usersRelations = relations(users, ({ many }) => ({
  wallpapers: many(wallpapers),
  submissions: many(submissions),
  authTokens: many(authTokens),
}));

export const authTokensRelations = relations(authTokens, ({ one }) => ({
  user: one(users, {
    fields: [authTokens.userId],
    references: [users.id],
  }),
}));

export const wallpapersRelations = relations(wallpapers, ({ one, many }) => ({
  category: one(categories, {
    fields: [wallpapers.categoryId],
    references: [categories.id],
  }),
  owner: one(users, {
    fields: [wallpapers.ownerUserId],
    references: [users.id],
  }),
  wallpaperTags: many(wallpaperTags),
  downloadEvents: many(downloadEvents),
  viewEvents: many(viewEvents),
  reports: many(reports),
}));

export const tagsRelations = relations(tags, ({ many }) => ({
  wallpaperTags: many(wallpaperTags),
}));

export const wallpaperTagsRelations = relations(wallpaperTags, ({ one }) => ({
  wallpaper: one(wallpapers, {
    fields: [wallpaperTags.wallpaperId],
    references: [wallpapers.id],
  }),
  tag: one(tags, {
    fields: [wallpaperTags.tagId],
    references: [tags.id],
  }),
}));

export const submissionsRelations = relations(submissions, ({ one, many }) => ({
  category: one(categories, {
    fields: [submissions.categoryId],
    references: [categories.id],
  }),
  reviewer: one(admins, {
    fields: [submissions.reviewedBy],
    references: [admins.id],
  }),
  owner: one(users, {
    fields: [submissions.ownerUserId],
    references: [users.id],
  }),
  moderationLogs: many(moderationLogs),
}));

export const advertisementsRelations = relations(advertisements, ({ many }) => ({
  events: many(advertisementEvents),
}));

export const moderationLogsRelations = relations(moderationLogs, ({ one }) => ({
  submission: one(submissions, {
    fields: [moderationLogs.submissionId],
    references: [submissions.id],
  }),
  admin: one(admins, {
    fields: [moderationLogs.adminId],
    references: [admins.id],
  }),
}));
