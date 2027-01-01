import { useEffect, useState } from 'react';
import { CheckCircle2, ImagePlus, ShieldCheck, Upload } from 'lucide-react';
import { ScrollReveal } from '../components/ScrollReveal.tsx';
import { apiJson, formatBytes } from '../lib/api.ts';
import { updateDocumentSeo } from '../lib/seo.ts';
import type { AppUser, Category } from '../types/index.ts';

interface UploadPageProps {
  onNavigate: (path: string) => void;
  userToken?: string | null;
  currentUser?: AppUser | null;
}

export function UploadPage({ onNavigate, userToken, currentUser }: UploadPageProps) {
  const isLoggedIn = Boolean(userToken && currentUser);
  const [categories, setCategories] = useState<Category[]>([]);
  const [mediaType, setMediaType] = useState<'static' | 'live'>('static');
  const [file, setFile] = useState<File | null>(null);
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tags, setTags] = useState('');
  const [email, setEmail] = useState('');
  const [notifyOnReview, setNotifyOnReview] = useState(false);
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);

  const [challengePrompt, setChallengePrompt] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [websiteTrap, setWebsiteTrap] = useState('');

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState<{
    id: number;
    title: string;
    resolution: string;
    fileSize: number;
  } | null>(null);

  const loadChallenge = () => {
    apiJson<{ token: string; prompt: string }>('/api/submissions/challenge')
      .then((res) => {
        setChallengeToken(res.token);
        setChallengePrompt(res.prompt);
        setChallengeAnswer('');
      })
      .catch(() => {});
  };

  useEffect(() => {
    updateDocumentSeo({
      title: 'Upload Wallpaper — Lumixia',
      description:
        'Submit high-resolution desktop or mobile wallpapers to Lumixia without creating an account. All submissions enter moderation review.',
      canonicalPath: '/upload',
    });

    apiJson<{ categories: Category[] }>('/api/categories')
      .then((res) => {
        setCategories(res.categories);
        if (res.categories[0]) setCategoryId(String(res.categories[0].id));
      })
      .catch(() => {});

    loadChallenge();
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (selected: File | null) => {
    setError('');
    setDimensions(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);

    if (!selected) {
      setFile(null);
      setPreviewUrl('');
      return;
    }

    const isLive = isLoggedIn && mediaType === 'live';
    const allowedTypes = isLive
      ? ['video/mp4', 'video/webm', 'image/gif']
      : ['image/jpeg', 'image/png', 'image/webp'];

    if (!allowedTypes.includes(selected.type)) {
      setError(
        isLive
          ? 'Only MP4, WebM, and GIF live wallpaper files are supported.'
          : 'Only JPEG, PNG, and WebP image files are supported.',
      );
      setFile(null);
      setPreviewUrl('');
      return;
    }

    const maxBytes = isLive ? 40 * 1024 * 1024 : 25 * 1024 * 1024;
    if (selected.size > maxBytes) {
      setError(`File size must not exceed ${isLive ? '40' : '25'} MB.`);
      setFile(null);
      setPreviewUrl('');
      return;
    }

    const url = URL.createObjectURL(selected);
    setFile(selected);
    setPreviewUrl(url);

    if (selected.type.startsWith('video/')) {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        if (video.videoWidth && video.videoHeight) {
          setDimensions({ width: video.videoWidth, height: video.videoHeight });
        }
      };
      video.src = url;
    } else {
      const img = new Image();
      img.onload = () => {
        setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.src = url;
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!file) {
      setError('Please choose a wallpaper image to upload.');
      return;
    }
    if (!copyrightConfirmed) {
      setError('Please confirm that you hold the rights or license to share this wallpaper.');
      return;
    }

    const formData = new FormData();
    formData.append('image', file);
    if (isLoggedIn && mediaType === 'live' && posterFile) {
      formData.append('poster', posterFile);
    }
    formData.append('title', title.trim());
    formData.append('description', description.trim());
    formData.append('categoryId', categoryId);
    formData.append('tags', tags.trim());
    formData.append('copyrightConfirmed', String(copyrightConfirmed));
    if (isLoggedIn) {
      formData.append('mediaType', mediaType);
      if (dimensions) {
        formData.append('width', String(dimensions.width));
        formData.append('height', String(dimensions.height));
      }
    } else {
      formData.append('email', email.trim());
      formData.append('notifyOnReview', String(notifyOnReview));
      formData.append('challengeToken', challengeToken);
      formData.append('challengeAnswer', challengeAnswer.trim());
      formData.append('website', websiteTrap);
    }

    setUploading(true);
    setProgress(0);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', isLoggedIn ? '/api/users/me/uploads' : '/api/submissions');
    if (isLoggedIn && userToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${userToken}`);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        setProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      setUploading(false);
      try {
        const res = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          setSubmittedRecord(isLoggedIn ? res.upload : res.submission);
        } else {
          setError(res.error || 'Submission failed. Please check your file and try again.');
          if (!isLoggedIn) loadChallenge();
        }
      } catch {
        setError('Unexpected response from server.');
        if (!isLoggedIn) loadChallenge();
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      setError('Network error while uploading. Please try again.');
    };

    xhr.send(formData);
  };

  if (submittedRecord) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-8 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Submission Received
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            <strong>{submittedRecord.title}</strong> ({submittedRecord.resolution} ·{' '}
            {formatBytes(submittedRecord.fileSize)}) has entered our <strong>Pending Moderation Queue</strong>. It will become publicly visible once reviewed and approved by an administrator.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setSubmittedRecord(null);
                setFile(null);
                setPreviewUrl('');
                setTitle('');
                setDescription('');
                setTags('');
                setCopyrightConfirmed(false);
                loadChallenge();
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Submit Another
            </button>
            {isLoggedIn && (
              <button
                type="button"
                onClick={() => onNavigate('/dashboard?tab=pending')}
                className="rounded-lg border border-blue-500/40 px-4 py-2 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10"
              >
                Track in Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('/explore')}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Explore Gallery
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6 sm:space-y-8">
      <ScrollReveal className="max-w-2xl space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Upload a Wallpaper
        </h1>
        <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
          Contribute high-resolution artwork or photography with no account required. All submissions are reviewed by a moderator before going live.
        </p>
      </ScrollReveal>

      <ScrollReveal delayMs={60}>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Image Upload & Preview Pane */}
        <div className="lg:col-span-5 space-y-4">
          {isLoggedIn && (
            <div className="flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-1 text-xs">
              {(['static', 'live'] as const).map((mt) => (
                <button
                  key={mt}
                  type="button"
                  onClick={() => {
                    setMediaType(mt);
                    setFile(null);
                    setPosterFile(null);
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    setPreviewUrl('');
                    setDimensions(null);
                    setError('');
                  }}
                  className={`flex-1 rounded-lg py-2 font-semibold transition-colors ${
                    mediaType === mt
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {mt === 'static' ? 'Static Wallpaper' : 'Live (MP4 / WebM / GIF)'}
                </button>
              ))}
            </div>
          )}

          <label
            htmlFor="wallpaper-file"
            className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111520] p-5 sm:p-6 text-center cursor-pointer hover:border-blue-600 transition-colors min-h-[220px] sm:min-h-[260px]"
          >
            {previewUrl ? (
              file?.type.startsWith('video/') ? (
                <video
                  src={previewUrl}
                  muted
                  loop
                  autoPlay
                  playsInline
                  className="max-h-72 w-full rounded-xl object-contain"
                />
              ) : (
                <img
                  src={previewUrl}
                  alt="Selected wallpaper preview"
                  className="max-h-72 w-full rounded-xl object-contain"
                />
              )
            ) : (
              <div className="space-y-2">
                <ImagePlus className="mx-auto h-9 w-9 text-slate-400" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {isLoggedIn && mediaType === 'live'
                    ? 'Choose a live wallpaper file'
                    : 'Choose a wallpaper image'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isLoggedIn && mediaType === 'live'
                    ? 'MP4, WebM, or GIF · Max 40 MB'
                    : 'JPEG, PNG, or WebP · Minimum 800×600px · Max 25 MB'}
                </p>
              </div>
            )}
            <input
              id="wallpaper-file"
              type="file"
              accept={
                isLoggedIn && mediaType === 'live'
                  ? 'video/mp4,video/webm,image/gif'
                  : 'image/jpeg,image/png,image/webp'
              }
              className="sr-only"
              onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
            />
          </label>

          {isLoggedIn && mediaType === 'live' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-3.5 text-xs space-y-1.5">
              <label htmlFor="poster-file" className="block font-medium text-slate-700 dark:text-slate-300">
                Optional Poster Thumbnail (JPEG/PNG/WebP)
              </label>
              <input
                id="poster-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setPosterFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-slate-500"
              />
            </div>
          )}

          {file && (
            <div className="liquid-glass rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">File Name</span>
                <span className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                  {file.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">File Size</span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {formatBytes(file.size)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Detected Resolution</span>
                <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {dimensions ? `${dimensions.width}x${dimensions.height}` : 'Reading...'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Metadata Form */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-5 sm:p-6 space-y-5">
          {/* Honeypot */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="website-field">Website</label>
            <input
              id="website-field"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={websiteTrap}
              onChange={(e) => setWebsiteTrap(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="sub-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Wallpaper Title *
            </label>
            <input
              id="sub-title"
              type="text"
              required
              minLength={3}
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Alpine Twilight Ridge"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="sub-category" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Category *
              </label>
              <select
                id="sub-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sub-tags" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Tags (comma-separated)
              </label>
              <input
                id="sub-tags"
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="nature, mountains, dusk"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="sub-desc" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Description (optional)
            </label>
            <textarea
              id="sub-desc"
              rows={3}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Camera details, artistic inspiration, or display notes..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {isLoggedIn ? (
            <div className="rounded-xl border border-blue-500/20 bg-blue-500/5 p-3.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-blue-500 shrink-0" />
              <span>
                Uploading as <strong>@{currentUser?.username}</strong>. Track approval status and edit anytime from your Dashboard.
              </span>
            </div>
          ) : (
            <>
              <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                <div>
                  <label htmlFor="sub-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Email Address (optional — only for review notification)
                  </label>
                  <input
                    id="sub-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                {email.trim().length > 0 && (
                  <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifyOnReview}
                      onChange={(e) => setNotifyOnReview(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                    />
                    <span>Notify me by email when my submission is approved or rejected.</span>
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label htmlFor="sub-challenge" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Spam Verification: {challengePrompt || 'Loading...'} *
                  </label>
                  <input
                    id="sub-challenge"
                    type="text"
                    required
                    value={challengeAnswer}
                    onChange={(e) => setChallengeAnswer(e.target.value)}
                    placeholder="Enter sum"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-600 focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pb-2">
                  <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0" />
                  <span>Files are scanned for format integrity &amp; duplicates.</span>
                </div>
              </div>
            </>
          )}

          <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              required
              checked={copyrightConfirmed}
              onChange={(e) => setCopyrightConfirmed(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span>
              I confirm that I created this artwork or hold valid distribution rights, and grant Lumixia permission to display and distribute it under a free personal wallpaper license.
            </span>
          </label>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                <span>Uploading and validating image...</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full bg-blue-600 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 text-xs font-medium text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={uploading}
            className="flex w-full items-center justify-center gap-2 rounded-xl liquid-glass-primary px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            <Upload className="h-4 w-4" />
            <span>{uploading ? 'Submitting...' : 'Submit for Moderation'}</span>
          </button>
        </div>
      </form>
      </ScrollReveal>
    </div>
  );
}
