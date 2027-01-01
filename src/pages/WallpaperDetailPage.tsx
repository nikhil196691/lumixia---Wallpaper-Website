import { useEffect, useState } from 'react';
import { ArrowLeft, Download, Flag, Maximize2, X } from 'lucide-react';
import { AdSlot } from '../components/AdSlot.tsx';
import { ReportModal } from '../components/ReportModal.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { ScrollReveal } from '../components/ScrollReveal.tsx';
import { WallpaperCard } from '../components/WallpaperCard.tsx';
import { apiJson, formatBytes, formatCompactNumber, formatDateShort } from '../lib/api.ts';
import { updateDocumentSeo } from '../lib/seo.ts';
import type { Wallpaper } from '../types/index.ts';

interface WallpaperDetailPageProps {
  slug: string;
  onNavigate: (path: string) => void;
}

export function WallpaperDetailPage({ slug, onNavigate }: WallpaperDetailPageProps) {
  const [wallpaper, setWallpaper] = useState<Wallpaper | null>(null);
  const [related, setRelated] = useState<Wallpaper[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState('');

  useEffect(() => {
    setLoading(true);
    setNotFound(false);
    setDownloadStatus('');
    apiJson<{ wallpaper: Wallpaper; related: Wallpaper[] }>(
      `/api/wallpapers/${encodeURIComponent(slug)}`,
    )
      .then((res) => {
        setWallpaper(res.wallpaper);
        setRelated(res.related);
        updateDocumentSeo({
          title: `${res.wallpaper.title} (${res.wallpaper.resolution}) — Lumixia`,
          description:
            res.wallpaper.description ||
            `Download ${res.wallpaper.title} in ${res.wallpaper.resolution} original resolution on Lumixia.`,
          image: res.wallpaper.thumbnailUrl || res.wallpaper.imageUrl,
          canonicalPath: `/wallpaper/${res.wallpaper.slug}`,
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'ImageObject',
            name: res.wallpaper.title,
            description: res.wallpaper.description,
            contentUrl: `${window.location.origin}/api/wallpapers/${res.wallpaper.id}/download`,
            width: res.wallpaper.width,
            height: res.wallpaper.height,
            license: res.wallpaper.licenseType,
          },
        });
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const handleDownload = async () => {
    if (!wallpaper) return;
    setDownloadStatus('Preparing download...');
    try {
      const response = await fetch(`/api/wallpapers/${wallpaper.id}/download`);
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error((errData as { error?: string }).error || 'Download failed.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const extMap: Record<string, string> = {
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'video/mp4': 'mp4',
        'video/webm': 'webm',
      };
      const ext = extMap[wallpaper.mimeType] || 'jpg';
      a.href = url;
      a.download = `${wallpaper.slug}-${wallpaper.resolution}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setWallpaper((prev) => (prev ? { ...prev, downloadCount: prev.downloadCount + 1 } : prev));
      setDownloadStatus('Original file downloaded.');
    } catch (err: unknown) {
      setDownloadStatus(err instanceof Error ? err.message : 'Unable to download wallpaper.');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 aspect-[16/10] animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800/70" />
          <div className="h-96 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800/70" />
        </div>
      </div>
    );
  }

  if (notFound || !wallpaper) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Wallpaper Not Found</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          This wallpaper may have been removed or unpublished.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/explore')}
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Browse Explore
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 sm:space-y-14">
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => onNavigate('/explore')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Explore</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Large Wallpaper Preview */}
          <div className="lg:col-span-8">
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950">
              {wallpaper.mimeType?.startsWith('video/') ? (
                <video
                  src={wallpaper.imageUrl}
                  poster={
                    wallpaper.thumbnailUrl && wallpaper.thumbnailUrl !== wallpaper.imageUrl
                      ? wallpaper.thumbnailUrl
                      : undefined
                  }
                  controls
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full max-h-[68vh] sm:max-h-[72vh] object-contain mx-auto"
                />
              ) : (
                <SafeImage
                  src={wallpaper.imageUrl || wallpaper.thumbnailUrl}
                  fallbackSrc={
                    wallpaper.thumbnailUrl && wallpaper.imageUrl && wallpaper.thumbnailUrl !== wallpaper.imageUrl
                      ? wallpaper.thumbnailUrl
                      : undefined
                  }
                  alt={`${wallpaper.title} (${wallpaper.resolution})`}
                  fallbackColor={wallpaper.dominantColor}
                  loading="eager"
                  className="w-full max-h-[68vh] sm:max-h-[72vh] object-contain mx-auto"
                />
              )}
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 inline-flex items-center gap-1.5 rounded-lg liquid-glass-dark px-3 py-1.5 text-xs font-medium text-white min-h-[36px]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Full Preview</span>
              </button>
            </div>
          </div>

          {/* Specifications & Actions Panel */}
          <div className="lg:col-span-4 space-y-6">
            <div className="liquid-glass rounded-2xl p-5 sm:p-6 space-y-5 sm:space-y-6">
              <div className="space-y-2">
                <a
                  href={`/category/${wallpaper.categorySlug}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/category/${wallpaper.categorySlug}`);
                  }}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {wallpaper.categoryName}
                </a>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
                  {wallpaper.title}
                </h1>
                {wallpaper.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {wallpaper.description}
                  </p>
                )}
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex w-full items-center justify-center gap-2 rounded-xl liquid-glass-primary px-4 sm:px-5 py-3 text-xs sm:text-sm font-semibold text-white text-center min-h-[44px]"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>Download Original ({wallpaper.resolution})</span>
                </button>
                {downloadStatus && (
                  <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                    {downloadStatus}
                  </p>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-200 dark:border-slate-800 pt-5 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Resolution</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                    {wallpaper.resolution}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">File Size</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                    {formatBytes(wallpaper.fileSize)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Device Compatibility</dt>
                  <dd className="mt-0.5 font-medium capitalize text-slate-900 dark:text-slate-100">
                    {wallpaper.deviceType}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Upload Date</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                    {formatDateShort(wallpaper.createdAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Downloads</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                    {formatCompactNumber(wallpaper.downloadCount)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Views</dt>
                  <dd className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                    {formatCompactNumber(wallpaper.viewCount)}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500 dark:text-slate-400">Source &amp; License</dt>
                  <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 break-words">
                    {wallpaper.sourceName} · {wallpaper.licenseType}
                  </dd>
                </div>
              </dl>

              {wallpaper.tags.length > 0 && (
                <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Tags
                  </p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
                    {wallpaper.tags.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => onNavigate(`/explore?tag=${encodeURIComponent(t)}`)}
                        className="text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 underline underline-offset-2"
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 flex justify-between items-center">
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Report Wallpaper</span>
                </button>
              </div>
            </div>

            <AdSlot placement="detail_sidebar" variant="sidebar" />
          </div>
        </div>
      </div>

      {/* Related Wallpapers */}
      {related.length > 0 && (
        <section className="space-y-5 border-t border-slate-200 dark:border-slate-800/80 pt-10">
          <ScrollReveal>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Related Wallpapers
            </h2>
          </ScrollReveal>
          <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {related.map((item, idx) => (
              <ScrollReveal key={item.id} delayMs={(idx % 4) * 50}>
                <WallpaperCard wallpaper={item} onNavigate={onNavigate} />
              </ScrollReveal>
            ))}
          </div>
        </section>
      )}

      {/* Fullscreen Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Fullscreen wallpaper preview"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="absolute right-3 top-3 sm:right-4 sm:top-4 z-10 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-white/15 p-2.5 text-white hover:bg-white/25"
            aria-label="Close fullscreen preview"
          >
            <X className="h-5 w-5" />
          </button>
          {wallpaper.mimeType?.startsWith('video/') ? (
            <video
              src={wallpaper.imageUrl}
              controls
              autoPlay
              loop
              muted
              playsInline
              className="max-h-[92vh] max-w-[94vw] object-contain rounded-lg"
            />
          ) : (
            <SafeImage
              src={wallpaper.imageUrl || wallpaper.thumbnailUrl}
              fallbackSrc={
                wallpaper.thumbnailUrl && wallpaper.imageUrl && wallpaper.thumbnailUrl !== wallpaper.imageUrl
                  ? wallpaper.thumbnailUrl
                  : undefined
              }
              alt={`${wallpaper.title} (${wallpaper.resolution})`}
              fallbackColor={wallpaper.dominantColor}
              loading="eager"
              className="max-h-[92vh] max-w-[94vw] object-contain rounded-lg"
            />
          )}
        </div>
      )}

      {reportOpen && (
        <ReportModal
          wallpaperId={wallpaper.id}
          wallpaperTitle={wallpaper.title}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  );
}
