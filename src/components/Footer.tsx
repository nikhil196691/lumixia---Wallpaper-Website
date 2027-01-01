import { Moon, Sun } from 'lucide-react';
import { AdSlot } from './AdSlot.tsx';
import { BrandLogo } from './BrandLogo.tsx';
import { ScrollReveal } from './ScrollReveal.tsx';

interface FooterProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (path: string) => void;
  tagline?: string;
}

export function Footer({
  theme,
  onToggleTheme,
  onNavigate,
  tagline = 'Wallpapers for Every Mood.',
}: FooterProps) {
  const go = (path: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#090B10]">
      <ScrollReveal className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 pt-10 pb-8 space-y-8">
        <AdSlot placement="footer_strip" />

        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 md:grid-cols-4">
          <div className="md:col-span-2 space-y-3">
            <BrandLogo onClick={() => onNavigate('/')} />
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md leading-relaxed">
              {tagline} High-resolution desktop, ultrawide, and mobile wallpapers curated for clarity and calm, available to download freely without registration.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
                aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5" />
                    <span>Light Mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5" />
                    <span>Dark Mode</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold tracking-wide text-slate-900 dark:text-white">
              Platform
            </h3>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>
                <a href="/explore" onClick={go('/explore')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Explore Wallpapers
                </a>
              </li>
              <li>
                <a href="/categories" onClick={go('/categories')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Categories
                </a>
              </li>
              <li>
                <a href="/upload" onClick={go('/upload')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Upload Wallpaper
                </a>
              </li>
              <li>
                <a href="/about" onClick={go('/about')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  About Lumixia
                </a>
              </li>
              <li>
                <a href="/contact" onClick={go('/contact')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Contact
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold tracking-wide text-slate-900 dark:text-white">
              Policies & Support
            </h3>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>
                <a href="/privacy" onClick={go('/privacy')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="/terms" onClick={go('/terms')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Terms &amp; Conditions
                </a>
              </li>
              <li>
                <a href="/copyright" onClick={go('/copyright')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Copyright Policy
                </a>
              </li>
              <li>
                <a href="/copyright#report" onClick={go('/copyright')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Report Wallpaper
                </a>
              </li>
              <li>
                <a href="/admin" onClick={go('/admin')} className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Admin Console
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-200/80 dark:border-slate-800/80 pt-6 text-xs text-slate-500 dark:text-slate-400 text-center sm:text-left">
          <p>© {new Date().getFullYear()} Lumixia. All rights reserved.</p>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <a href="/sitemap.xml" className="hover:text-slate-800 dark:hover:text-slate-200 transition-colors">
              Sitemap
            </a>
            <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" className="hover:text-slate-800 dark:hover:text-slate-200 transition-colors">
              Instagram
            </a>
            <a href="https://x.com" target="_blank" rel="noopener noreferrer" className="hover:text-slate-800 dark:hover:text-slate-200 transition-colors">
              X / Twitter
            </a>
            <a href="https://pinterest.com" target="_blank" rel="noopener noreferrer" className="hover:text-slate-800 dark:hover:text-slate-200 transition-colors">
              Pinterest
            </a>
          </div>
        </div>
      </ScrollReveal>
    </footer>
  );
}
