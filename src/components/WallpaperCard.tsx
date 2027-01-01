import { Download, Eye } from 'lucide-react';
import { formatCompactNumber } from '../lib/api.ts';
import type { Wallpaper } from '../types/index.ts';
import { SafeImage } from './SafeImage.tsx';

interface WallpaperCardProps {
  wallpaper: Wallpaper;
  onNavigate: (path: string) => void;
  aspectClass?: string;
}

export function WallpaperCard({
  wallpaper,
  onNavigate,
  aspectClass = 'aspect-[16/10]',
}: WallpaperCardProps) {
  const detailPath = `/wallpaper/${wallpaper.slug}`;

  return (
    <article className="group flex flex-col">
      <div
        className={`relative overflow-hidden rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-100 dark:bg-slate-900 ${aspectClass}`}
      >
        <a
          href={detailPath}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(detailPath);
          }}
          className="block h-full w-full focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          {wallpaper.mediaType === 'live' &&
          wallpaper.mimeType?.startsWith('video/') &&
          (!wallpaper.thumbnailUrl || wallpaper.thumbnailUrl === wallpaper.imageUrl) ? (
            <video
              src={wallpaper.imageUrl}
              muted
              loop
              autoPlay
              playsInline
              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
              aria-label={`${wallpaper.title} live wallpaper`}
            />
          ) : (
            <SafeImage
              src={wallpaper.thumbnailUrl || wallpaper.imageUrl}
              fallbackSrc={
                wallpaper.thumbnailUrl && wallpaper.imageUrl && wallpaper.thumbnailUrl !== wallpaper.imageUrl
                  ? wallpaper.imageUrl
                  : undefined
              }
              alt={`${wallpaper.title} — ${wallpaper.resolution} ${wallpaper.categoryName ?? ''} wallpaper`}
              fallbackColor={wallpaper.dominantColor}
              className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
            />
          )}
        </a>

        {wallpaper.mediaType === 'live' && (
          <span className="pointer-events-none absolute left-2.5 top-2.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-300 backdrop-blur-sm">
            Live
          </span>
        )}

        {/* Subtle hover overlay with measured scrim and Liquid Glass actions */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100" />

        <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 opacity-0 translate-y-1.5 transition-all duration-200 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0">
          <a
            href={detailPath}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(detailPath);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg liquid-glass-dark px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>Preview</span>
          </a>

          <a
            href={`/api/wallpapers/${wallpaper.id}/download`}
            download
            className="inline-flex items-center gap-1.5 rounded-lg liquid-glass-primary px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            aria-label={`Download ${wallpaper.title}`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download</span>
          </a>
        </div>
      </div>

      {/* Zero-pill unboxed metadata below card */}
      <div className="pt-2.5 px-0.5 flex flex-col gap-0.5">
        <a
          href={detailPath}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(detailPath);
          }}
          className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate"
        >
          {wallpaper.title}
        </a>
        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
          <span className="truncate">{wallpaper.categoryName || 'Wallpaper'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{wallpaper.resolution}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{formatCompactNumber(wallpaper.downloadCount)} downloads</span>
        </div>
      </div>
    </article>
  );
}
