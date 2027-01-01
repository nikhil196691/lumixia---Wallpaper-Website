import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { apiJson } from '../lib/api.ts';
import type { Advertisement } from '../types/index.ts';
import { SafeImage } from './SafeImage.tsx';

interface AdSlotProps {
  placement: 'homepage_mid' | 'explore_top' | 'category_banner' | 'detail_sidebar' | 'footer_strip';
  variant?: 'banner' | 'sidebar';
}

export function AdSlot({ placement, variant = 'banner' }: AdSlotProps) {
  const [ad, setAd] = useState<Advertisement | null>(null);
  const trackedRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiJson<{ ad: Advertisement | null }>(`/api/ads?placement=${encodeURIComponent(placement)}`)
      .then((res) => {
        if (!cancelled && res.ad) {
          setAd(res.ad);
        }
      })
      .catch(() => {
        // Non-blocking ad load
      });
    return () => {
      cancelled = true;
    };
  }, [placement]);

  useEffect(() => {
    if (ad && trackedRef.current !== ad.id) {
      trackedRef.current = ad.id;
      fetch(`/api/ads/${ad.id}/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventType: 'impression' }),
      }).catch(() => {});
    }
  }, [ad]);

  if (!ad) return null;

  const handleClick = () => {
    fetch(`/api/ads/${ad.id}/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventType: 'click' }),
      keepalive: true,
    }).catch(() => {});
  };

  if (variant === 'sidebar') {
    return (
      <aside
        aria-label="Sponsored advertisement"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4"
      >
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-400 mb-3">
          <span>Advertisement</span>
          <span>{ad.sponsorName}</span>
        </div>
        {ad.imageUrl && (
          <div className="mb-3 overflow-hidden rounded-lg aspect-[16/9] bg-slate-100 dark:bg-slate-900">
            <SafeImage src={ad.imageUrl} alt={ad.altText || ad.title} className="h-full w-full object-cover" />
          </div>
        )}
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{ad.title}</h3>
        {ad.description && (
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {ad.description}
          </p>
        )}
        <a
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleClick}
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
        >
          <span>{ad.ctaLabel || 'Learn More'}</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Sponsored advertisement"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-4 sm:p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
        <div className="flex items-center gap-4 min-w-0">
          {ad.imageUrl && (
            <div className="hidden sm:block h-16 w-28 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-900">
              <SafeImage src={ad.imageUrl} alt={ad.altText || ad.title} className="h-full w-full object-cover" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
              <span>Advertisement</span>
              <span aria-hidden="true">·</span>
              <span>{ad.sponsorName}</span>
            </div>
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
              {ad.title}
            </h3>
            {ad.description && (
              <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 line-clamp-1">
                {ad.description}
              </p>
            )}
          </div>
        </div>

        <a
          href={ad.targetUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleClick}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          <span>{ad.ctaLabel || 'Learn More'}</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </aside>
  );
}
