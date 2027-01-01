import { useEffect, useState } from 'react';
import { SafeImage } from '../components/SafeImage.tsx';
import { ScrollReveal } from '../components/ScrollReveal.tsx';
import { apiJson } from '../lib/api.ts';
import { updateDocumentSeo } from '../lib/seo.ts';
import type { Category } from '../types/index.ts';

interface CategoriesPageProps {
  onNavigate: (path: string) => void;
}

export function CategoriesPage({ onNavigate }: CategoriesPageProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    updateDocumentSeo({
      title: 'Wallpaper Categories — Lumixia',
      description:
        'Browse wallpapers by category on Lumixia: Nature, AMOLED Dark, Space, Minimal, Anime, Cars, Gaming, 4K, Mobile, and PC.',
      canonicalPath: '/categories',
    });

    apiJson<{ categories: Category[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-6 sm:space-y-8">
      <ScrollReveal className="max-w-2xl">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Categories
        </h1>
        <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
          Explore curated wallpaper collections organized by subject, mood, and display format.
        </p>
      </ScrollReveal>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="aspect-[16/10] animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {categories.map((cat, idx) => (
            <ScrollReveal key={cat.id} variant="scale" delayMs={(idx % 4) * 50}>
              <a
                href={`/category/${cat.slug}`}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(`/category/${cat.slug}`);
                }}
                className="group relative block overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 aspect-[16/10] transition-transform duration-300 hover:-translate-y-0.5"
              >
                <SafeImage
                  src={cat.coverImageUrl}
                  alt={`${cat.name} wallpapers`}
                  fallbackColor={cat.accentHex}
                  className="h-full w-full object-cover opacity-85 transition-transform duration-500 ease-out group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
                <div className="absolute inset-x-3 bottom-3 sm:inset-x-4 sm:bottom-4 rounded-xl liquid-glass-dark px-3.5 py-2.5 sm:px-4 sm:py-3 space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-white truncate">{cat.name}</h2>
                    <span className="text-xs font-medium text-slate-300 tabular-nums shrink-0">
                      {cat.wallpaperCount ?? 0} {cat.wallpaperCount === 1 ? 'wallpaper' : 'wallpapers'}
                    </span>
                  </div>
                  {cat.description && (
                    <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                      {cat.description}
                    </p>
                  )}
                </div>
              </a>
            </ScrollReveal>
          ))}
        </div>
      )}
    </div>
  );
}
