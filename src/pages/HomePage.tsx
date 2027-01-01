import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Moon, Sun, Upload } from 'lucide-react';
import { AdSlot } from '../components/AdSlot.tsx';
import { HeroScrollSequence } from '../components/HeroScrollSequence.tsx';
import { MoodCarousel } from '../components/MoodCarousel.tsx';
import { SafeImage } from '../components/SafeImage.tsx';
import { ScrollReveal } from '../components/ScrollReveal.tsx';
import { SearchBar } from '../components/SearchBar.tsx';
import { SpaceHeroCanvas } from '../components/SpaceHeroCanvas.tsx';
import { WallpaperCard } from '../components/WallpaperCard.tsx';
import { apiJson } from '../lib/api.ts';
import { updateDocumentSeo } from '../lib/seo.ts';
import type { Category, SearchSuggestion, Wallpaper } from '../types/index.ts';

interface HomePageProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (path: string) => void;
}

interface HomePayload {
  featured: Wallpaper[];
  trending: Wallpaper[];
  recent: Wallpaper[];
  topDownloads: Wallpaper[];
  categories: Category[];
  settings: Record<string, string>;
}

export function HomePage({ theme, onToggleTheme, onNavigate }: HomePageProps) {
  const heroSectionRef = useRef<HTMLElement>(null);
  const [data, setData] = useState<HomePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    updateDocumentSeo({
      title: 'Lumixia — Wallpapers for Every Mood.',
      description:
        'Discover and download curated 4K desktop, ultrawide, and mobile wallpapers for every mood. Free original-quality downloads with no account required.',
      canonicalPath: '/',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'Lumixia',
        description: 'Wallpapers for Every Mood.',
        url: window.location.origin,
      },
    });

    apiJson<HomePayload>('/api/home')
      .then((res) => setData(res))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Unable to load wallpapers.'))
      .finally(() => setLoading(false));
  }, []);

  const handleSearch = (q: string) => {
    if (!q) {
      onNavigate('/explore');
      return;
    }
    onNavigate(`/search?q=${encodeURIComponent(q)}`);
  };

  const handleSuggestion = (item: SearchSuggestion) => {
    if (item.type === 'category') {
      onNavigate(`/category/${item.slug}`);
    } else if (item.type === 'wallpaper') {
      onNavigate(`/wallpaper/${item.slug}`);
    } else {
      onNavigate(`/search?q=${encodeURIComponent(item.label)}`);
    }
  };

  const heroHeadline = data?.settings['heroHeadline'] || 'Discover Wallpapers That Match Your Mood.';
  const heroSubtext =
    data?.settings['heroSubtext'] ||
    'Curated 4K desktop, ultrawide, and mobile wallpapers. Preview and download original-resolution artwork freely with no account required.';

  return (
    <div className="pb-20">
      {/* Section A: Animated Space Hero Showcase */}
      <section
        ref={heroSectionRef}
        className="relative z-20 border-b border-slate-200/80 dark:border-slate-800/80 bg-[#050816]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 75% 32%, rgba(124, 58, 237, 0.24), transparent 52%), radial-gradient(circle at 28% 76%, rgba(37, 99, 235, 0.2), transparent 54%)',
        }}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <HeroScrollSequence sectionRef={heroSectionRef} />
          <SpaceHeroCanvas transparent />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050816]/85 via-[#050816]/45 to-transparent"
          />
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 inline-flex items-center gap-1.5 rounded-lg liquid-glass-dark px-3 py-1.5 text-xs font-medium text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          aria-label="Toggle light or dark appearance"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>

        <div className="relative z-10 mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 pt-20 pb-14 sm:py-24 lg:py-28">
          <div className="max-w-2xl space-y-5 sm:space-y-6">
            <p className="text-xs font-medium tracking-wide text-sky-300">
              Lumixia · Wallpapers for Every Mood
            </p>

            <h1 className="text-3xl sm:text-5xl xl:text-6xl font-bold tracking-tight text-white leading-[1.1] text-balance drop-shadow-sm">
              {heroHeadline}
            </h1>

            <p className="text-base sm:text-lg text-slate-200/90 leading-relaxed max-w-xl">
              {heroSubtext}
            </p>

            <div className="relative z-30 pt-1 max-w-xl">
              <SearchBar
                size="lg"
                variant="hero"
                onSearch={handleSearch}
                onSelectSuggestion={handleSuggestion}
                placeholder="Search nature, 4K, AMOLED, space, minimal..."
              />
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-3 pt-2">
              <a
                href="/explore"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/explore');
                }}
                className="inline-flex items-center gap-2 rounded-lg liquid-glass-primary px-5 py-2.5 text-sm font-semibold text-white"
              >
                <span>Explore Wallpapers</span>
                <ArrowRight className="h-4 w-4" />
              </a>

              <a
                href="/upload"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/upload');
                }}
                className="inline-flex items-center gap-2 rounded-lg liquid-glass-dark px-5 py-2.5 text-sm font-semibold text-white"
              >
                <Upload className="h-4 w-4" />
                <span>Upload Wallpaper</span>
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Borderless Two-Row Infinite Curated Universes Carousel */}
      <div className="mt-8 sm:mt-12 mb-4 sm:mb-6">
        <MoodCarousel onNavigate={onNavigate} />
      </div>

      <div className="space-y-16 pt-6 sm:pt-8">

      {error && (
        <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8">
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        </div>
      )}

      {/* Section B: Featured Wallpapers */}
      <section className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 space-y-6">
        <ScrollReveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Featured Selection
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Hand-picked flagship releases calibrated for desktop, ultrawide, and mobile displays.
            </p>
          </div>
          <a
            href="/explore?sort=featured"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/explore?sort=featured');
            }}
            className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
          >
            View all
          </a>
        </ScrollReveal>

        {loading ? (
          <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="space-y-2.5">
                <div className="aspect-[16/10] w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
                <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800/70" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-800/70" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.featured ?? []).map((wp, idx) => (
              <ScrollReveal key={wp.id} delayMs={(idx % 3) * 60}>
                <WallpaperCard wallpaper={wp} onNavigate={onNavigate} />
              </ScrollReveal>
            ))}
          </div>
        )}
      </section>

      {/* Sponsored Slot */}
      <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8">
        <AdSlot placement="homepage_mid" />
      </div>

      {/* Section C: Popular Categories */}
      <section className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 space-y-6">
        <ScrollReveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Browse by Category
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Explore curated collections across every visual style and display format.
            </p>
          </div>
          <a
            href="/categories"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/categories');
            }}
            className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
          >
            All categories
          </a>
        </ScrollReveal>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
          {(data?.categories ?? []).slice(0, 14).map((cat, idx) => (
            <ScrollReveal key={cat.id} variant="scale" delayMs={(idx % 7) * 35}>
              <a
                href={`/category/${cat.slug}`}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(`/category/${cat.slug}`);
                }}
                className="group relative block overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 aspect-[4/3] transition-transform duration-300 hover:-translate-y-0.5"
              >
                <SafeImage
                  src={cat.coverImageUrl}
                  alt={`${cat.name} wallpapers`}
                  fallbackColor={cat.accentHex}
                  className="h-full w-full object-cover opacity-80 transition-transform duration-500 ease-out group-hover:scale-108"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                <div className="absolute inset-x-2 bottom-2 rounded-lg liquid-glass-dark px-2.5 py-1.5">
                  <p className="text-xs sm:text-sm font-semibold text-white truncate">{cat.name}</p>
                  <p className="text-[11px] text-slate-300 tabular-nums">
                    {cat.wallpaperCount ?? 0} {cat.wallpaperCount === 1 ? 'wallpaper' : 'wallpapers'}
                  </p>
                </div>
              </a>
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* Section D: Trending Wallpapers */}
      <section className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 space-y-6">
        <ScrollReveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Trending Now
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Most viewed and downloaded backdrops across the community.
            </p>
          </div>
          <a
            href="/explore?sort=popular"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/explore?sort=popular');
            }}
            className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
          >
            View trending
          </a>
        </ScrollReveal>

        <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {(data?.trending ?? []).slice(0, 8).map((wp, idx) => (
            <ScrollReveal key={wp.id} delayMs={(idx % 4) * 50}>
              <WallpaperCard wallpaper={wp} onNavigate={onNavigate} />
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* Section E: Recently Added */}
      <section className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 space-y-6">
        <ScrollReveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Recently Added
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Freshly curated releases added to the collection.
            </p>
          </div>
          <a
            href="/explore?sort=newest"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/explore?sort=newest');
            }}
            className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
          >
            Browse latest
          </a>
        </ScrollReveal>

        <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {(data?.recent ?? []).slice(0, 4).map((wp, idx) => (
            <ScrollReveal key={wp.id} delayMs={idx * 55}>
              <WallpaperCard wallpaper={wp} onNavigate={onNavigate} />
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* Section F: Popular Downloads */}
      <section className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 space-y-6">
        <ScrollReveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Most Downloaded
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              All-time favorites saved in full original resolution.
            </p>
          </div>
          <a
            href="/explore?sort=downloaded"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/explore?sort=downloaded');
            }}
            className="text-sm font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
          >
            Top downloads
          </a>
        </ScrollReveal>

        <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {(data?.topDownloads ?? []).slice(0, 4).map((wp, idx) => (
            <ScrollReveal key={wp.id} delayMs={idx * 55}>
              <WallpaperCard wallpaper={wp} onNavigate={onNavigate} />
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* Section G: Contribute CTA */}
      <section className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8">
        <ScrollReveal>
          <div className="liquid-glass rounded-2xl p-6 sm:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Share Your Photography &amp; Digital Art
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                Submit original high-resolution wallpapers directly without creating an account. Every submission is reviewed by our editorial team for resolution, clarity, and licensing before publication.
              </p>
            </div>
            <a
              href="/upload"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/upload');
              }}
              className="inline-flex items-center gap-2 rounded-lg liquid-glass-primary px-5 py-3 text-sm font-semibold text-white whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4" />
              <span>Submit a Wallpaper</span>
            </a>
          </div>
        </ScrollReveal>
      </section>
      </div>
    </div>
  );
}
