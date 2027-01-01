import { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { AdSlot } from '../components/AdSlot.tsx';
import { ScrollReveal } from '../components/ScrollReveal.tsx';
import { SearchBar } from '../components/SearchBar.tsx';
import { WallpaperCard } from '../components/WallpaperCard.tsx';
import { apiJson } from '../lib/api.ts';
import { updateDocumentSeo } from '../lib/seo.ts';
import type { Category, SearchSuggestion, Wallpaper } from '../types/index.ts';

interface ExplorePageProps {
  queryParams: URLSearchParams;
  isSearchRoute?: boolean;
  onNavigate: (path: string) => void;
}

export function ExplorePage({ queryParams, isSearchRoute = false, onNavigate }: ExplorePageProps) {
  const [q, setQ] = useState(queryParams.get('q') ?? '');
  const [category, setCategory] = useState(queryParams.get('category') ?? 'all');
  const [resolution, setResolution] = useState(queryParams.get('resolution') ?? 'all');
  const [deviceType, setDeviceType] = useState(queryParams.get('deviceType') ?? 'all');
  const [tag, setTag] = useState(queryParams.get('tag') ?? '');
  const [sort, setSort] = useState(queryParams.get('sort') ?? 'newest');
  const [page, setPage] = useState(Math.max(1, Number(queryParams.get('page') ?? 1)));

  const [categories, setCategories] = useState<Category[]>([]);
  const [wallpapers, setWallpapers] = useState<Wallpaper[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setQ(queryParams.get('q') ?? '');
    setCategory(queryParams.get('category') ?? 'all');
    setResolution(queryParams.get('resolution') ?? 'all');
    setDeviceType(queryParams.get('deviceType') ?? 'all');
    setTag(queryParams.get('tag') ?? '');
    setSort(queryParams.get('sort') ?? 'newest');
    setPage(Math.max(1, Number(queryParams.get('page') ?? 1)));
  }, [queryParams]);

  useEffect(() => {
    apiJson<{ categories: Category[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const title = q
      ? `Search: "${q}" — Lumixia`
      : isSearchRoute
        ? 'Search Wallpapers — Lumixia'
        : 'Explore All Wallpapers — Lumixia';

    updateDocumentSeo({
      title,
      description: 'Browse, filter, and search high-resolution 4K, desktop, ultrawide, and mobile wallpapers on Lumixia.',
      canonicalPath: isSearchRoute ? '/search' : '/explore',
    });

    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category !== 'all') params.set('category', category);
    if (resolution !== 'all') params.set('resolution', resolution);
    if (deviceType !== 'all') params.set('deviceType', deviceType);
    if (tag) params.set('tag', tag);
    if (sort) params.set('sort', sort);
    params.set('page', String(page));
    params.set('limit', '12');

    apiJson<{ wallpapers: Wallpaper[]; total: number; totalPages: number }>(
      `/api/wallpapers?${params.toString()}`,
    )
      .then((res) => {
        setWallpapers(res.wallpapers);
        setTotal(res.total);
        setTotalPages(Math.max(1, res.totalPages));
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Unable to load wallpapers.');
      })
      .finally(() => setLoading(false));
  }, [q, category, resolution, deviceType, tag, sort, page, isSearchRoute]);

  const pushFilters = (overrides: Record<string, string | number>) => {
    const next = {
      q,
      category,
      resolution,
      deviceType,
      tag,
      sort,
      page: 1,
      ...overrides,
    };
    const params = new URLSearchParams();
    if (next.q) params.set('q', String(next.q));
    if (next.category && next.category !== 'all') params.set('category', String(next.category));
    if (next.resolution && next.resolution !== 'all') params.set('resolution', String(next.resolution));
    if (next.deviceType && next.deviceType !== 'all') params.set('deviceType', String(next.deviceType));
    if (next.tag) params.set('tag', String(next.tag));
    if (next.sort && next.sort !== 'newest') params.set('sort', String(next.sort));
    if (Number(next.page) > 1) params.set('page', String(next.page));

    const base = isSearchRoute ? '/search' : '/explore';
    const qs = params.toString();
    onNavigate(qs ? `${base}?${qs}` : base);
  };

  const resetAll = () => {
    onNavigate(isSearchRoute ? '/search' : '/explore');
  };

  const handleSuggestion = (item: SearchSuggestion) => {
    if (item.type === 'category') {
      onNavigate(`/category/${item.slug}`);
    } else if (item.type === 'wallpaper') {
      onNavigate(`/wallpaper/${item.slug}`);
    } else {
      pushFilters({ q: item.label, page: 1 });
    }
  };

  const hasActiveFilters = Boolean(q || category !== 'all' || resolution !== 'all' || deviceType !== 'all' || tag);

  return (
    <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 sm:space-y-8">
      <ScrollReveal className="relative z-20 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white break-words">
              {q ? `Results for "${q}"` : isSearchRoute ? 'Search Wallpapers' : 'Explore Wallpapers'}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
              {loading ? 'Loading collection...' : `${total} ${total === 1 ? 'wallpaper' : 'wallpapers'} available`}
              {tag ? ` · Filtered by tag "${tag}"` : ''}
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAll}
              className="self-start md:self-auto text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Clear all filters
            </button>
          )}
        </div>

        <div className="relative z-30 max-w-2xl">
          <SearchBar
            initialValue={q}
            onSearch={(nextQ) => pushFilters({ q: nextQ, page: 1 })}
            onSelectSuggestion={handleSuggestion}
          />
        </div>
      </ScrollReveal>

      {/* Filter & Sort Bar */}
      <div className="liquid-glass flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-xl p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full lg:w-auto">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filters</span>
          </span>

          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => pushFilters({ category: e.target.value, page: 1 })}
            className="w-full sm:w-auto min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by resolution"
            value={resolution}
            onChange={(e) => pushFilters({ resolution: e.target.value, page: 1 })}
            className="w-full sm:w-auto min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 focus:border-blue-600 focus:outline-none"
          >
            <option value="all">All Resolutions</option>
            <option value="4k">4K UHD (3840px+)</option>
            <option value="2k">2K QHD (2560px+)</option>
            <option value="1080p">Full HD (1920px+)</option>
          </select>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 w-full sm:w-auto">
            {[
              { id: 'all', label: 'All Devices' },
              { id: 'desktop', label: 'Desktop' },
              { id: 'mobile', label: 'Mobile' },
              { id: 'ultrawide', label: 'Ultrawide' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => pushFilters({ deviceType: opt.id, page: 1 })}
                className={`flex-1 sm:flex-initial min-h-[36px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  deviceType === opt.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          <label htmlFor="explore-sort" className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Sort by
          </label>
          <select
            id="explore-sort"
            value={sort}
            onChange={(e) => pushFilters({ sort: e.target.value, page: 1 })}
            className="flex-1 sm:flex-initial min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 focus:border-blue-600 focus:outline-none"
          >
            <option value="newest">Newest</option>
            <option value="popular">Most Popular</option>
            <option value="downloaded">Most Downloaded</option>
            <option value="featured">Featured</option>
          </select>
        </div>
      </div>

      <AdSlot placement="explore_top" />

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="space-y-2.5">
              <div className="aspect-[16/10] w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800/70" />
            </div>
          ))}
        </div>
      ) : wallpapers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111520] p-8 sm:p-12 text-center space-y-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            No matching wallpapers found
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Try clearing one of your active filters or searching with broader keywords like nature, space, or minimal.
          </p>
          <button
            type="button"
            onClick={resetAll}
            className="mt-2 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Reset Filters
          </button>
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

      {totalPages > 1 && (
        <nav aria-label="Pagination" className="flex items-center justify-center gap-2 pt-4">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => pushFilters({ page: page - 1 })}
            className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="px-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => pushFilters({ page: page + 1 })}
            className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
