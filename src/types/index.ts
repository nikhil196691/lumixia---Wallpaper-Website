export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string;
  coverImageUrl: string;
  accentHex: string;
  sortOrder: number;
  isVisible: boolean;
  wallpaperCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Wallpaper {
  id: number;
  slug: string;
  title: string;
  description: string;
  imageUrl: string;
  thumbnailUrl: string;
  categoryId: number | null;
  categoryName?: string;
  categorySlug?: string;
  resolution: string;
  width: number;
  height: number;
  deviceType: 'desktop' | 'mobile' | 'ultrawide' | string;
  fileSize: number;
  mimeType: string;
  dominantColor: string;
  downloadCount: number;
  viewCount: number;
  isFeatured: boolean;
  isPublished: boolean;
  sourceName: string;
  licenseType: string;
  mediaType?: 'static' | 'live' | string;
  ownerUserId?: number | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Advertisement {
  id: number;
  title: string;
  sponsorName: string;
  description: string;
  ctaLabel: string;
  placement: 'homepage_mid' | 'explore_top' | 'category_banner' | 'detail_sidebar' | 'footer_strip' | string;
  imageUrl: string;
  targetUrl: string;
  altText: string;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  impressions: number;
  clicks: number;
}

export interface Submission {
  id: number;
  title: string;
  description: string;
  imageUrl: string;
  thumbnailUrl: string;
  categoryId: number | null;
  categoryName?: string;
  tagsText: string;
  resolution: string;
  width: number;
  height: number;
  deviceType: string;
  fileSize: number;
  mimeType: string;
  submitterEmail: string | null;
  notifyOnReview: boolean;
  copyrightConfirmed: boolean;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason: string | null;
  mediaType?: 'static' | 'live' | string;
  ownerUserId?: number | null;
  ownerUsername?: string | null;
  ownerDisplayName?: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface ReportItem {
  id: number;
  wallpaperId: number;
  wallpaperTitle: string | null;
  wallpaperSlug: string | null;
  wallpaperThumbnail: string | null;
  reason: string;
  details: string;
  reporterEmail: string | null;
  status: 'open' | 'resolved' | 'dismissed';
  adminNote: string | null;
  createdAt: string;
}

export interface ModerationLogItem {
  id: number;
  submissionId: number | null;
  action: string;
  note: string;
  createdAt: string;
  adminName: string | null;
}

export interface AdminUser {
  id: number;
  username: string | null;
  email: string;
  displayName: string;
  role: 'super_admin' | 'admin' | 'moderator' | string;
}

export interface TeamMember {
  id: number;
  username: string | null;
  email: string;
  displayName: string;
  role: 'super_admin' | 'admin' | 'moderator' | string;
  isActive: boolean;
  hasGoogleLinked: boolean;
  hasPassword: boolean;
  invitedBy: number | null;
  approvedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AccessRequestItem {
  id: number;
  email: string;
  displayName: string;
  note: string;
  status: 'pending' | 'approved' | 'denied' | string;
  reviewedAt: string | null;
  createdAt: string;
}

export interface SearchSuggestion {
  type: 'category' | 'wallpaper' | 'tag';
  label: string;
  slug: string;
}

export interface AnalyticsData {
  overview: {
    totalWallpapers: number;
    totalCategories: number;
    totalDownloads: number;
    totalViews: number;
    pendingSubmissions: number;
    approvedSubmissions: number;
    rejectedSubmissions: number;
    activeAds: number;
    openReports: number;
    totalAdImpressions: number;
    totalAdClicks: number;
  };
  topDownloaded: Array<{
    id: number;
    title: string;
    slug: string;
    thumbnailUrl: string;
    resolution: string;
    downloadCount: number;
    viewCount: number;
  }>;
  topViewed: Array<{
    id: number;
    title: string;
    slug: string;
    thumbnailUrl: string;
    resolution: string;
    downloadCount: number;
    viewCount: number;
  }>;
  popularCategories: Array<{
    id: number;
    name: string;
    wallpaperCount: number;
    downloads: number;
  }>;
  timeline: Array<{
    day: string;
    downloads: number;
    views: number;
  }>;
  rangeSubmissions: Array<{ status: string; total: number }>;
  rangeAdEvents: Array<{ eventType: string; total: number }>;
}

export interface AppUser {
  id: number;
  username: string;
  displayName: string;
  email: string;
  avatarUrl: string;
  bio: string;
  emailVerified: boolean;
  status: 'active' | 'suspended' | string;
  deletionRequestedAt: string | null;
  createdAt: string;
}

export interface UserStats {
  totalUploads: number;
  publishedCount: number;
  pendingCount: number;
  rejectedCount: number;
  totalDownloads: number;
  totalViews: number;
}

export interface UserUploadItem {
  id: number;
  title: string;
  description: string;
  imageUrl: string;
  thumbnailUrl: string;
  categoryId: number | null;
  categoryName: string;
  tagsText: string;
  resolution: string;
  width: number;
  height: number;
  deviceType: string;
  fileSize: number;
  mimeType: string;
  mediaType: 'static' | 'live' | string;
  status: 'pending' | 'approved' | 'rejected' | string;
  rejectionReason: string | null;
  approvedWallpaperId: number | null;
  wallpaperSlug: string | null;
  isPublished: boolean;
  downloadCount: number;
  viewCount: number;
  reviewedAt: string | null;
  createdAt: string;
}

export interface AdminManagedUser {
  id: number;
  username: string;
  displayName: string;
  email: string;
  avatarUrl: string;
  bio: string;
  emailVerified: boolean;
  status: 'active' | 'suspended' | string;
  suspendedReason: string | null;
  suspendedAt: string | null;
  deletionRequestedAt: string | null;
  deletionReason: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  totalUploads: number;
  pendingCount: number;
  publishedCount: number;
  totalDownloads: number;
}

export interface AdminUserDetailUpload {
  id: number;
  title: string;
  status: string;
  resolution: string;
  mediaType: string;
  rejectionReason: string | null;
  approvedWallpaperId: number | null;
  downloadCount: number;
  isPublished: boolean;
  createdAt: string;
}
