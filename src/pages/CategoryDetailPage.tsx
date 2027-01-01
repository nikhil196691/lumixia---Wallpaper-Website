import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { AdSlot } from '../components/AdSlot.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { ScrollReveal } from '../components/ScrollReveal.tsx';
import { SearchBar } from '../components/SearchBar.tsx';
import { WallpaperCard } from '../components/WallpaperCard.tsx';
import { apiJson } from '../lib/api.ts';
import { updateDocumentSeo } from '../lib/seo.ts';
import type { Category, Wallpaper } from '../types/index.ts';

interface CategoryDetailPageProps {
  slug: string;
  onNavigate: (path: string) => void;
}

export function CategoryDetailPage({ slug, onNavigate }: CategoryDetailPageProps) {
  const [category, setCategory] = useState<Category | null>(null);
  const [wallpapers, setWallpapers] = useState<Wallpaper[]>([]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('newest');
  const [deviceType, setDeviceType] = useState('all');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    setLoading(true);
    setNotFound(false);
    apiJson<{ category: Category }>(`/api/categories/${encodeURIComponent(slug)}`)
      .then((res) => {
        setCategory(res.category);
        updateDocumentSeo({
          title: `${res.category.name} Wallpapers — Lumixia`,
          description:
            res.category.description || `Browse and download ${res.category.name} wallpapers in high resolution on Lumixia.`,
          image: res.category.coverImageUrl,
          canonicalPath: `/category/${res.category.slug}`,
        });
      })
      .catch(() => setNotFound(true));
  }, [slug]);

  useEffect(() => {
    if (notFound) return;
    setLoading(true);
    const params = new URLSearchParams({
      category: slug,
      sort,
      limit: '24',
    });
    if (q) params.set('q', q);
    if (deviceType !== 'all') params.set('deviceType', deviceType);

    apiJson<{ wallpapers: Wallpaper[] }>(`/api/wallpapers?${params.toString()}`)
      .then((res) => setWallpapers(res.wallpapers))
      .finally(() => setLoading(false));
  }, [slug, q, sort, deviceType, notFound]);

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Category Not Found</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          This category may have been renamed or hidden.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/categories')}
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Back to Categories
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-16">
      {/* Category Banner */}
      <section className="relative overflow-hidden border-b border-slate-200 dark:border-slate-800 bg-[#090B10]">
        {category?.coverImageUrl && (
          <div className="absolute inset-0">
            <SafeImage
              src={category.coverImageUrl}
              alt={category.name}
              className="h-full w-full object-cover opacity-40"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090B10] via-[#090B10]/70 to-[#090B10]/40" />
          </div>
        )}
        <div className="relative mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-4">
          <button
            type="button"
            onClick={() => onNavigate('/categories')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All Categories</span>
          </button>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
                {category?.name || 'Loading...'}
              </h1>
              {category?.description && (
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  {category.description}
                </p>
              )}
            </div>
            <div className="text-sm font-medium text-slate-300 tabular-nums shrink-0">
              {category?.wallpaperCount ?? 0} {category?.wallpaperCount === 1 ? 'wallpaper' : 'wallpapers'}
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="relative z-20 liquid-glass rounded-xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative z-30 w-full lg:max-w-md">
            <SearchBar
              initialValue={q}
              placeholder={`Search within ${category?.name ?? 'category'}...`}
              onSearch={(val) => setQ(val)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 w-full sm:w-auto">
              {[
                { id: 'all', label: 'All' },
                { id: 'desktop', label: 'Desktop' },
                { id: 'mobile', label: 'Mobile' },
                { id: 'ultrawide', label: 'Ultrawide' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDeviceType(opt.id)}
                  className={`flex-1 sm:flex-initial min-h-[36px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    deviceType === opt.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Sort category wallpapers"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="w-full sm:w-auto min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200"
            >
              <option value="newest">Newest</option>
              <option value="popular">Most Popular</option>
              <option value="downloaded">Most Downloaded</option>
            </select>
          </div>
        </div>

        <AdSlot placement="category_banner" />

        {loading ? (
          <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="aspect-[16/10] animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
            ))}
          </div>
        ) : wallpapers.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-8 sm:p-10 text-center space-y-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              No wallpapers match this filter
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clear your search term or try another device orientation.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {wallpapers.map((wp, idx) => (
              <ScrollReveal key={wp.id} delayMs={(idx % 4) * 50}>
                <WallpaperCard wallpaper={wp} onNavigate={onNavigate} />
              </ScrollReveal>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
