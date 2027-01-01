import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  MailWarning,
  Pencil,
  RefreshCw,
  Settings,
  Trash2,
  Upload,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { apiJson, formatBytes, formatCompactNumber, formatDateShort, userFetch, userJson } from '../lib/api.ts';
import { updateDocumentSeo } from '../lib/seo.ts';
import type { AppUser, Category, UserStats, UserUploadItem } from '../types/index.ts';

export type DashboardTab =
  | 'overview'
  | 'uploads'
  | 'pending'
  | 'published'
  | 'rejected'
  | 'profile'
  | 'settings';

const VALID_TABS: DashboardTab[] = [
  'overview',
  'uploads',
  'pending',
  'published',
  'rejected',
  'profile',
  'settings',
];

function UserUploadThumb({
  upload,
  userToken,
  variant = 'thumbnail',
  className = 'h-full w-full object-cover',
}: {
  upload: UserUploadItem;
  userToken: string;
  variant?: 'thumbnail' | 'original';
  className?: string;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [blobMime, setBlobMime] = useState<string>('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let created: string | null = null;
    setObjectUrl(null);
    setFailed(false);

    userFetch(`/api/users/me/uploads/${upload.id}/media?variant=${variant}`, userToken)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active) return;
        if (!blob) {
          setFailed(true);
          return;
        }
        created = URL.createObjectURL(blob);
        setBlobMime(blob.type || upload.mimeType);
        setObjectUrl(created);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [upload.id, upload.mimeType, upload.fileSize, variant, userToken]);

  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-900 text-slate-500">
        {upload.mediaType === 'live' ? <Film className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
      </div>
    );
  }

  if (!objectUrl) {
    return <div className={`animate-pulse bg-slate-800/70 ${className}`} aria-label={upload.title} />;
  }

  if (blobMime.startsWith('video/')) {
    return (
      <video
        src={objectUrl}
        muted
        loop
        autoPlay
        playsInline
        className={className}
        aria-label={upload.title}
      />
    );
  }

  return <img src={objectUrl} alt={upload.title} className={className} />;
}

interface UserDashboardPageProps {
  userToken: string | null;
  user: AppUser | null;
  stats: UserStats | null;
  initialTab?: string | null;
  onUserChange: (user: AppUser) => void;
  onTokenChange: (token: string) => void;
  onStatsChange: (stats: UserStats) => void;
  onLogout: () => void;
  onNavigate: (path: string) => void;
}

export function UserDashboardPage({
  userToken,
  user,
  stats,
  initialTab,
  onUserChange,
  onTokenChange,
  onStatsChange,
  onLogout,
  onNavigate,
}: UserDashboardPageProps) {
  const resolveTab = (t?: string | null): DashboardTab =>
    t && VALID_TABS.includes(t as DashboardTab) ? (t as DashboardTab) : 'overview';

  const [activeTab, setActiveTab] = useState<DashboardTab>(() => resolveTab(initialTab));
  const [uploads, setUploads] = useState<UserUploadItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [bannerMsg, setBannerMsg] = useState('');
  const [bannerErr, setBannerErr] = useState('');
  const [devVerifyLink, setDevVerifyLink] = useState('');

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [upMediaType, setUpMediaType] = useState<'static' | 'live'>('static');
  const [upFile, setUpFile] = useState<File | null>(null);
  const [upPoster, setUpPoster] = useState<File | null>(null);
  const [upTitle, setUpTitle] = useState('');
  const [upDesc, setUpDesc] = useState('');
  const [upCatId, setUpCatId] = useState('');
  const [upTags, setUpTags] = useState('');
  const [upCopyright, setUpCopyright] = useState(false);
  const [upDims, setUpDims] = useState<{ width: number; height: number } | null>(null);
  const [upBusy, setUpBusy] = useState(false);
  const [upError, setUpError] = useState('');

  // Edit metadata modal state
  const [editing, setEditing] = useState<UserUploadItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState('');

  // Replace file modal state
  const [replacing, setReplacing] = useState<UserUploadItem | null>(null);
  const [repFile, setRepFile] = useState<File | null>(null);
  const [repPoster, setRepPoster] = useState<File | null>(null);
  const [repBusy, setRepBusy] = useState(false);
  const [repError, setRepError] = useState('');

  // Delete confirm modal
  const [deleting, setDeleting] = useState<UserUploadItem | null>(null);
  const [delBusy, setDelBusy] = useState(false);

  // Profile form
  const [profUsername, setProfUsername] = useState(user?.username ?? '');
  const [profDisplayName, setProfDisplayName] = useState(user?.displayName ?? '');
  const [profBio, setProfBio] = useState(user?.bio ?? '');
  const [profBusy, setProfBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);

  // Account settings
  const [curPassword, setCurPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [delReason, setDelReason] = useState('');
  const [delReqBusy, setDelReqBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);

  useEffect(() => {
    setActiveTab(resolveTab(initialTab));
  }, [initialTab]);

  useEffect(() => {
    updateDocumentSeo({
      title: 'Dashboard — Lumixia',
      description: 'Manage your Lumixia wallpaper submissions, stats, and profile.',
      canonicalPath: '/dashboard',
    });
  }, []);

  useEffect(() => {
    if (user) {
      setProfUsername(user.username);
      setProfDisplayName(user.displayName);
      setProfBio(user.bio ?? '');
    }
  }, [user]);

  const refreshAll = useCallback(async () => {
    if (!userToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [dashRes, upRes, catRes] = await Promise.all([
        userJson<{ user: AppUser; stats: UserStats }>('/api/users/me/dashboard', userToken),
        userJson<{ uploads: UserUploadItem[] }>('/api/users/me/uploads', userToken),
        apiJson<{ categories: Category[] }>('/api/categories'),
      ]);
      onUserChange(dashRes.user);
      onStatsChange(dashRes.stats);
      setUploads(upRes.uploads);
      setCategories(catRes.categories);
      if (catRes.categories[0] && !upCatId) {
        setUpCatId(String(catRes.categories[0].id));
      }
    } catch (err: unknown) {
      setBannerErr(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [userToken, onUserChange, onStatsChange, upCatId]);

  useEffect(() => {
    refreshAll();
  }, [userToken]);

  const switchTab = (tab: DashboardTab) => {
    setActiveTab(tab);
    setBannerMsg('');
    setBannerErr('');
    const nextUrl = tab === 'overview' ? '/dashboard' : `/dashboard?tab=${tab}`;
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.replaceState({}, '', nextUrl);
    }
  };

  if (!userToken || !user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center space-y-5">
        <div className="liquid-glass rounded-2xl p-8 space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-600/15 text-blue-500">
            <User className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Sign in to view your dashboard
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Track your wallpaper uploads, edit metadata, check review feedback, and manage your creator profile.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="rounded-lg liquid-glass-primary px-5 py-2.5 text-xs font-semibold text-white"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/register')}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Create Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentStats: UserStats = stats ?? {
    totalUploads: uploads.length,
    publishedCount: uploads.filter((u) => u.isPublished).length,
    pendingCount: uploads.filter((u) => u.status === 'pending').length,
    rejectedCount: uploads.filter((u) => u.status === 'rejected').length,
    totalDownloads: uploads.reduce((acc, u) => acc + u.downloadCount, 0),
    totalViews: uploads.reduce((acc, u) => acc + u.viewCount, 0),
  };

  const pendingUploads = uploads.filter((u) => u.status === 'pending');
  const publishedUploads = uploads.filter((u) => u.status === 'approved' && u.isPublished);
  const rejectedUploads = uploads.filter((u) => u.status === 'rejected');

  const handleResendVerification = async () => {
    setResendBusy(true);
    setBannerMsg('');
    setBannerErr('');
    setDevVerifyLink('');
    try {
      const res = await userJson<{ ok: boolean; message: string; devVerificationPath?: string }>(
        '/api/users/auth/resend-verification',
        userToken,
        { method: 'POST' },
      );
      setBannerMsg(res.message);
      if (res.devVerificationPath) {
        setDevVerifyLink(res.devVerificationPath);
      }
    } catch (err: unknown) {
      setBannerErr(err instanceof Error ? err.message : 'Unable to send verification email.');
    } finally {
      setResendBusy(false);
    }
  };

  const handleUploadFilePick = (file: File | null) => {
    setUpError('');
    setUpDims(null);
    setUpFile(file);
    if (!file) return;
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        setUpDims({ width: img.naturalWidth, height: img.naturalHeight });
        URL.revokeObjectURL(url);
      };
      img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
    } else if (file.type.startsWith('video/')) {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        if (video.videoWidth && video.videoHeight) {
          setUpDims({ width: video.videoWidth, height: video.videoHeight });
        }
        URL.revokeObjectURL(url);
      };
      video.onerror = () => URL.revokeObjectURL(url);
      video.src = url;
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpError('');
    if (!upFile) {
      setUpError('Please choose a wallpaper file.');
      return;
    }
    if (!upCopyright) {
      setUpError('Please confirm that you hold the rights to share this wallpaper.');
      return;
    }

    const fd = new FormData();
    fd.append('image', upFile);
    if (upMediaType === 'live' && upPoster) fd.append('poster', upPoster);
    fd.append('mediaType', upMediaType);
    fd.append('title', upTitle.trim());
    fd.append('description', upDesc.trim());
    fd.append('categoryId', upCatId);
    fd.append('tags', upTags.trim());
    fd.append('copyrightConfirmed', String(upCopyright));
    if (upDims) {
      fd.append('width', String(upDims.width));
      fd.append('height', String(upDims.height));
    }

    setUpBusy(true);
    try {
      const res = await userFetch('/api/users/me/uploads', userToken, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || 'Upload failed.');
      }
      setUploadOpen(false);
      setUpFile(null);
      setUpPoster(null);
      setUpTitle('');
      setUpDesc('');
      setUpTags('');
      setUpCopyright(false);
      setUpDims(null);
      setBannerMsg('Wallpaper submitted! It is now waiting for administrator review.');
      await refreshAll();
      switchTab('pending');
    } catch (err: unknown) {
      setUpError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUpBusy(false);
    }
  };

  const openEdit = (item: UserUploadItem) => {
    setEditing(item);
    setEditTitle(item.title);
    setEditDesc(item.description);
    setEditCatId(item.categoryId ? String(item.categoryId) : '');
    setEditTags(item.tagsText);
    setEditError('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setEditBusy(true);
    setEditError('');
    try {
      await userJson(`/api/users/me/uploads/${editing.id}`, userToken, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDesc.trim(),
          categoryId: editCatId ? Number(editCatId) : null,
          tags: editTags.trim(),
        }),
      });
      setEditing(null);
      setBannerMsg('Wallpaper details updated.');
      await refreshAll();
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setEditBusy(false);
    }
  };

  const openReplace = (item: UserUploadItem) => {
    setReplacing(item);
    setRepFile(null);
    setRepPoster(null);
    setRepError('');
  };

  const handleReplaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replacing || !repFile) {
      setRepError('Select a new file to upload.');
      return;
    }
    const fd = new FormData();
    fd.append('image', repFile);
    if (repPoster) fd.append('poster', repPoster);
    if (repFile.type.startsWith('video/') || repFile.type === 'image/gif') {
      fd.append('mediaType', 'live');
    }
    setRepBusy(true);
    setRepError('');
    try {
      const res = await userFetch(`/api/users/me/uploads/${replacing.id}/replace`, userToken, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || 'Replacement failed.');
      }
      setReplacing(null);
      setBannerMsg('File replaced and returned to Pending review until re-approved.');
      await refreshAll();
    } catch (err: unknown) {
      setRepError(err instanceof Error ? err.message : 'Unable to replace file.');
    } finally {
      setRepBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting) return;
    setDelBusy(true);
    try {
      await userJson(`/api/users/me/uploads/${deleting.id}`, userToken, { method: 'DELETE' });
      setDeleting(null);
      setBannerMsg('Submission deleted.');
      await refreshAll();
    } catch (err: unknown) {
      setBannerErr(err instanceof Error ? err.message : 'Unable to delete upload.');
      setDeleting(null);
    } finally {
      setDelBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfBusy(true);
    setBannerMsg('');
    setBannerErr('');
    try {
      const res = await userJson<{ user: AppUser }>('/api/users/me/profile', userToken, {
        method: 'PATCH',
        body: JSON.stringify({
          username: profUsername.trim().toLowerCase(),
          displayName: profDisplayName.trim(),
          bio: profBio.trim(),
        }),
      });
      onUserChange(res.user);
      setBannerMsg('Profile updated.');
    } catch (err: unknown) {
      setBannerErr(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setProfBusy(false);
    }
  };

  const handleAvatarUpload = async (file: File | null) => {
    if (!file) return;
    setAvatarBusy(true);
    setBannerMsg('');
    setBannerErr('');
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      const res = await userFetch('/api/users/me/avatar', userToken, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error || 'Avatar upload failed.');
      onUserChange((data as { user: AppUser }).user);
      setBannerMsg('Profile picture updated.');
    } catch (err: unknown) {
      setBannerErr(err instanceof Error ? err.message : 'Unable to upload profile picture.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleAvatarRemove = async () => {
    setAvatarBusy(true);
    setBannerMsg('');
    setBannerErr('');
    try {
      const res = await userJson<{ user: AppUser }>('/api/users/me/avatar', userToken, {
        method: 'DELETE',
      });
      onUserChange(res.user);
      setBannerMsg('Profile picture removed.');
    } catch (err: unknown) {
      setBannerErr(err instanceof Error ? err.message : 'Unable to remove profile picture.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerMsg('');
    setBannerErr('');
    if (newPassword !== confirmNewPassword) {
      setBannerErr('New passwords do not match.');
      return;
    }
    setPwBusy(true);
    try {
      const res = await userJson<{ ok: boolean; token: string; message: string }>(
        '/api/users/me/change-password',
        userToken,
        {
          method: 'POST',
          body: JSON.stringify({ currentPassword: curPassword, newPassword }),
        },
      );
      onTokenChange(res.token);
      setCurPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setBannerMsg(res.message);
    } catch (err: unknown) {
      setBannerErr(err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setPwBusy(false);
    }
  };

  const handleDeletionRequest = async () => {
    setDelReqBusy(true);
    setBannerMsg('');
    setBannerErr('');
    try {
      const res = await userJson<{ ok: boolean; user: AppUser; message: string }>(
        '/api/users/me/deletion-request',
        userToken,
        {
          method: 'POST',
          body: JSON.stringify({ reason: delReason.trim() }),
        },
      );
      onUserChange(res.user);
      setDelReason('');
      setBannerMsg(res.message);
    } catch (err: unknown) {
      setBannerErr(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setDelReqBusy(false);
    }
  };

  const handleCancelDeletionRequest = async () => {
    setDelReqBusy(true);
    setBannerMsg('');
    setBannerErr('');
    try {
      const res = await userJson<{ ok: boolean; user: AppUser; message: string }>(
        '/api/users/me/deletion-request',
        userToken,
        { method: 'DELETE' },
      );
      onUserChange(res.user);
      setBannerMsg(res.message);
    } catch (err: unknown) {
      setBannerErr(err instanceof Error ? err.message : 'Unable to cancel request.');
    } finally {
      setDelReqBusy(false);
    }
  };

  const renderUploadList = (items: UserUploadItem[], emptyLabel: string, showRejection = false) => {
    if (loading) {
      return <div className="h-44 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />;
    }
    if (items.length === 0) {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-10 text-center space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">{emptyLabel}</p>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg liquid-glass-primary px-4 py-2 text-xs font-semibold text-white"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Wallpaper</span>
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {items.map((item) => {
          const statusStyle =
            item.status === 'approved' && item.isPublished
              ? 'text-emerald-600 dark:text-emerald-400'
              : item.status === 'rejected'
                ? 'text-red-600 dark:text-red-400'
                : 'text-amber-600 dark:text-amber-400';

          const statusText =
            item.status === 'approved'
              ? item.isPublished
                ? 'Published'
                : 'Approved (Hidden)'
              : item.status === 'rejected'
                ? 'Rejected'
                : 'Pending Review';

          return (
            <div
              key={item.id}
              className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-4 min-w-0">
                <div className="relative h-40 w-full sm:h-20 sm:w-32 shrink-0 overflow-hidden rounded-lg bg-slate-900">
                  <UserUploadThumb upload={item} userToken={userToken} />
                  {item.mediaType === 'live' && (
                    <span className="absolute top-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-300">
                      Live
                    </span>
                  )}
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {item.title}
                    </h3>
                    <span className={`text-[11px] font-semibold ${statusStyle}`}>· {statusText}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {item.categoryName} · <span className="font-mono">{item.resolution}</span> ·{' '}
                    {formatBytes(item.fileSize)} · {formatDateShort(item.createdAt)}
                  </p>
                  <p className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <Download className="h-3 w-3" />
                    <span>{formatCompactNumber(item.downloadCount)} downloads</span>
                  </p>
                  {(showRejection || item.status === 'rejected') && item.rejectionReason && (
                    <p className="text-xs text-red-600 dark:text-red-400 pt-0.5">
                      Reason: {item.rejectionReason}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {item.isPublished && item.wallpaperSlug && (
                  <button
                    type="button"
                    onClick={() => onNavigate(`/wallpaper/${item.wallpaperSlug}`)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>View</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => openReplace(item)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Replace</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(item)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  aria-label={`Delete ${item.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  const navItems: Array<{ id: DashboardTab; label: string; icon: typeof LayoutDashboard; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'uploads', label: 'My Uploads', icon: ImageIcon, count: currentStats.totalUploads },
    { id: 'pending', label: 'Pending', icon: Clock, count: currentStats.pendingCount },
    { id: 'published', label: 'Published', icon: CheckCircle2, count: currentStats.publishedCount },
    { id: 'rejected', label: 'Rejected', icon: XCircle, count: currentStats.rejectedCount },
    { id: 'profile', label: 'Profile Settings', icon: User },
    { id: 'settings', label: 'Account Settings', icon: Settings },
  ];

  const initials = (user.displayName || user.username).slice(0, 2).toUpperCase();

  return (
    <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
        {/* Sidebar */}
        <aside className="w-full lg:w-64 shrink-0 space-y-5">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4 flex items-center gap-3">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                className="h-11 w-11 rounded-full object-cover shrink-0 border border-slate-700"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600/20 text-sm font-bold text-blue-500">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {user.displayName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">@{user.username}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-xl liquid-glass-primary px-4 py-2.5 text-xs font-semibold text-white"
          >
            <Upload className="h-4 w-4" />
            <span>Upload Wallpaper</span>
          </button>

          <nav aria-label="Dashboard sections" className="flex lg:flex-col gap-1 max-w-full overflow-x-auto pb-2 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  className={`flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span className={`font-mono text-[11px] tabular-nums ${active ? 'text-white/90' : 'text-slate-400'}`}>
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap lg:flex-col gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
            >
              Browse Gallery
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 space-y-6">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Lumixia Dashboard / {navItems.find((n) => n.id === activeTab)?.label}
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
            </div>
          </div>

          {/* Unverified email notice */}
          {!user.emailVerified && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5 text-amber-700 dark:text-amber-300">
                <MailWarning className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Verify your email address</p>
                  <p className="opacity-90 mt-0.5">
                    Please verify <strong>{user.email}</strong> to keep your account recovery ready.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {devVerifyLink && (
                  <button
                    type="button"
                    onClick={() => onNavigate(devVerifyLink)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                  >
                    Open Verify Link
                  </button>
                )}
                <button
                  type="button"
                  disabled={resendBusy}
                  onClick={handleResendVerification}
                  className="rounded-lg border border-amber-500/40 px-3 py-1.5 font-semibold text-amber-700 dark:text-amber-200 hover:bg-amber-500/15 disabled:opacity-60"
                >
                  {resendBusy ? 'Sending...' : 'Resend Link'}
                </button>
              </div>
            </div>
          )}

          {bannerMsg && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
              {bannerMsg}
            </div>
          )}
          {bannerErr && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
              {bannerErr}
            </div>
          )}

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                {[
                  { label: 'Total Uploads', value: currentStats.totalUploads },
                  { label: 'Published', value: currentStats.publishedCount },
                  { label: 'Pending', value: currentStats.pendingCount },
                  { label: 'Rejected', value: currentStats.rejectedCount },
                  { label: 'Total Downloads', value: currentStats.totalDownloads },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4"
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400">{card.label}</p>
                    <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatCompactNumber(card.value)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Uploads</h2>
                  <button
                    type="button"
                    onClick={() => switchTab('uploads')}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    View all
                  </button>
                </div>
                {renderUploadList(uploads.slice(0, 5), 'You have not uploaded any wallpapers yet.')}
              </div>
            </div>
          )}

          {activeTab === 'uploads' && renderUploadList(uploads, 'You have not uploaded any wallpapers yet.')}
          {activeTab === 'pending' && renderUploadList(pendingUploads, 'No submissions are waiting for review right now.')}
          {activeTab === 'published' && renderUploadList(publishedUploads, 'None of your uploads have been published yet.')}
          {activeTab === 'rejected' && renderUploadList(rejectedUploads, 'No rejected submissions.', true)}

          {/* Profile Settings Tab */}
          {activeTab === 'profile' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 space-y-4 text-center">
                <div className="mx-auto h-24 w-24 overflow-hidden rounded-full border border-slate-700 bg-blue-600/20 flex items-center justify-center">
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.displayName} className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-2xl font-bold text-blue-500">{initials}</span>
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{user.displayName}</p>
                  <p className="text-xs text-slate-500">Joined {formatDateShort(user.createdAt)}</p>
                </div>
                <div className="flex flex-col gap-2">
                  <label className="cursor-pointer rounded-lg liquid-glass-primary px-3 py-2 text-xs font-semibold text-white">
                    {avatarBusy ? 'Uploading...' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={avatarBusy}
                      onChange={(e) => handleAvatarUpload(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {user.avatarUrl && (
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={handleAvatarRemove}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-3 border-t border-slate-200 dark:border-slate-800 pt-4 text-xs">
                  <div>
                    <dt className="text-slate-500">Uploads</dt>
                    <dd className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                      {currentStats.totalUploads}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Downloads</dt>
                    <dd className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                      {formatCompactNumber(currentStats.totalDownloads)}
                    </dd>
                  </div>
                </dl>
              </div>

              <form
                onSubmit={handleSaveProfile}
                className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-6 space-y-4 text-xs"
              >
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Public Profile</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="prof-username" className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                      Username
                    </label>
                    <input
                      id="prof-username"
                      type="text"
                      required
                      minLength={3}
                      maxLength={30}
                      value={profUsername}
                      onChange={(e) => setProfUsername(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-display" className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                      Display Name
                    </label>
                    <input
                      id="prof-display"
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={profDisplayName}
                      onChange={(e) => setProfDisplayName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                    Email Address (private — never shown publicly)
                  </label>
                  <input
                    type="email"
                    disabled
                    value={user.email}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/50 px-3 py-2 text-sm text-slate-500"
                  />
                </div>
                <div>
                  <label htmlFor="prof-bio" className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                    Bio
                  </label>
                  <textarea
                    id="prof-bio"
                    rows={3}
                    maxLength={320}
                    value={profBio}
                    onChange={(e) => setProfBio(e.target.value)}
                    placeholder="Share a short intro about your style or favorite subjects."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={profBusy}
                    className="rounded-lg liquid-glass-primary px-5 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {profBusy ? 'Saving...' : 'Save Profile'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Account Settings Tab */}
          {activeTab === 'settings' && (
            <div className="space-y-6 max-w-2xl">
              <form
                onSubmit={handleChangePassword}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-6 space-y-4 text-xs"
              >
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Change Password</h2>
                <div>
                  <label htmlFor="cur-pw" className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                    Current Password
                  </label>
                  <input
                    id="cur-pw"
                    type="password"
                    required
                    value={curPassword}
                    onChange={(e) => setCurPassword(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-pw" className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                      New Password
                    </label>
                    <input
                      id="new-pw"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="conf-new-pw" className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                      Confirm New Password
                    </label>
                    <input
                      id="conf-new-pw"
                      type="password"
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={pwBusy}
                  className="rounded-lg liquid-glass-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {pwBusy ? 'Updating...' : 'Update Password'}
                </button>
              </form>

              <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#111520] p-6 space-y-4 text-xs">
                <div className="flex items-start gap-2.5 text-red-600 dark:text-red-400">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold">Account Deletion Request</h2>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                      Requesting deletion flags your account for administrator review and removal.
                    </p>
                  </div>
                </div>
                {user.deletionRequestedAt ? (
                  <div className="space-y-3">
                    <p className="text-amber-600 dark:text-amber-300">
                      Deletion requested on {formatDateShort(user.deletionRequestedAt)}. An administrator will review it shortly.
                    </p>
                    <button
                      type="button"
                      disabled={delReqBusy}
                      onClick={handleCancelDeletionRequest}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Cancel Request
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <textarea
                      rows={2}
                      maxLength={400}
                      value={delReason}
                      onChange={(e) => setDelReason(e.target.value)}
                      placeholder="Optional reason for leaving..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={delReqBusy}
                      onClick={handleDeletionRequest}
                      className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      {delReqBusy ? 'Submitting...' : 'Request Account Deletion'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Upload Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 sm:p-4">
          <form
            onSubmit={handleUploadSubmit}
            className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Upload New Wallpaper
              </h2>
              <button type="button" onClick={() => setUploadOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex rounded-lg bg-slate-100 dark:bg-slate-900 p-1">
              {(['static', 'live'] as const).map((mt) => (
                <button
                  key={mt}
                  type="button"
                  onClick={() => {
                    setUpMediaType(mt);
                    setUpFile(null);
                    setUpPoster(null);
                    setUpDims(null);
                  }}
                  className={`flex-1 rounded-md py-1.5 font-semibold capitalize transition-colors ${
                    upMediaType === mt
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-500'
                  }`}
                >
                  {mt === 'static' ? 'Static Image' : 'Live Wallpaper (MP4/WebM/GIF)'}
                </button>
              ))}
            </div>

            <div>
              <label className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                {upMediaType === 'static' ? 'Image File (JPEG, PNG, WebP · max 25 MB) *' : 'Live File (MP4, WebM, GIF · max 40 MB) *'}
              </label>
              <input
                type="file"
                required
                accept={upMediaType === 'static' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm,image/gif'}
                onChange={(e) => handleUploadFilePick(e.target.files?.[0] ?? null)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
              />
              {upFile && (
                <p className="mt-1 text-slate-500">
                  {upFile.name} · {formatBytes(upFile.size)}
                  {upDims ? ` · ${upDims.width}×${upDims.height}` : ''}
                </p>
              )}
            </div>

            {upMediaType === 'live' && (
              <div>
                <label className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                  Optional Poster Thumbnail (JPEG, PNG, WebP)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setUpPoster(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">Title *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={upTitle}
                  onChange={(e) => setUpTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">Category *</label>
                <select
                  value={upCatId}
                  onChange={(e) => setUpCatId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">Description</label>
              <textarea
                rows={2}
                maxLength={1000}
                value={upDesc}
                onChange={(e) => setUpDesc(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">Tags (comma-separated)</label>
              <input
                type="text"
                value={upTags}
                onChange={(e) => setUpTags(e.target.value)}
                placeholder="abstract, neon, loop"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
              />
            </div>

            <label className="flex items-start gap-2 text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={upCopyright}
                onChange={(e) => setUpCopyright(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm I hold the rights to share this wallpaper. All uploads enter Pending Review until approved by an administrator.
              </span>
            </label>

            {upError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-red-700 dark:text-red-300">
                {upError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={upBusy}
                className="rounded-lg liquid-glass-primary px-5 py-2 font-semibold text-white disabled:opacity-60"
              >
                {upBusy ? 'Uploading...' : 'Submit for Review'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 sm:p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Edit Wallpaper Details</h2>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block font-medium mb-1">Title</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Category</label>
              <select
                value={editCatId}
                onChange={(e) => setEditCatId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="">Uncategorized</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Description</label>
              <textarea
                rows={3}
                maxLength={1000}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Tags</label>
              <input
                type="text"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm"
              />
            </div>
            {editError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-red-700 dark:text-red-300">
                {editError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editBusy}
                className="rounded-lg liquid-glass-primary px-5 py-2 font-semibold text-white disabled:opacity-60"
              >
                {editBusy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Replace File Modal */}
      {replacing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 sm:p-4">
          <form
            onSubmit={handleReplaceSubmit}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Replace Wallpaper File</h2>
              <button type="button" onClick={() => setReplacing(null)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              Replacing the file for <strong>{replacing.title}</strong> will return it to <strong>Pending Review</strong> (and temporarily unpublish it if currently live) until an administrator re-approves it.
            </p>
            <div>
              <label className="block font-medium mb-1">New Wallpaper File (JPEG/PNG/WebP/MP4/WebM/GIF) *</label>
              <input
                type="file"
                required
                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                onChange={(e) => setRepFile(e.target.files?.[0] ?? null)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
              />
            </div>
            {repFile && (repFile.type.startsWith('video/') || repFile.type === 'image/gif') && (
              <div>
                <label className="block font-medium mb-1">Optional Poster Thumbnail</label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setRepPoster(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2"
                />
              </div>
            )}
            {repError && (
              <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-red-700 dark:text-red-300">
                {repError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReplacing(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={repBusy}
                className="rounded-lg liquid-glass-primary px-5 py-2 font-semibold text-white disabled:opacity-60"
              >
                {repBusy ? 'Replacing...' : 'Replace & Submit'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 sm:p-4">
          <div className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-6 space-y-4 text-xs">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Delete Submission?</h2>
            <p className="text-slate-600 dark:text-slate-400">
              Are you sure you want to permanently delete <strong>{deleting.title}</strong>? If published, it will also be removed from the public gallery.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={delBusy}
                onClick={handleConfirmDelete}
                className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {delBusy ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
