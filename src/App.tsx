import { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { BackToTopButton } from './components/BackToTopButton.tsx';
import { Footer } from './components/Footer.tsx';
import { Navbar } from './components/Navbar.tsx';
import { SearchBar } from './components/SearchBar.tsx';
import { auth } from './lib/firebase.ts';
import { adminJson, userFetch } from './lib/api.ts';
import { updateDocumentSeo } from './lib/seo.ts';
import { AuthPages } from './pages/AuthPages.tsx';
import { CategoriesPage } from './pages/CategoriesPage.tsx';
import { CategoryDetailPage } from './pages/CategoryDetailPage.tsx';
import { ExplorePage } from './pages/ExplorePage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { InfoPage } from './pages/InfoPage.tsx';
import { UploadPage } from './pages/UploadPage.tsx';
import { UserDashboardPage } from './pages/UserDashboardPage.tsx';
import { WallpaperDetailPage } from './pages/WallpaperDetailPage.tsx';
import { AdminDashboard } from './pages/admin/AdminDashboard.tsx';
import { AdminLoginView } from './pages/admin/AdminLoginView.tsx';
import type { AdminUser, AppUser, SearchSuggestion, UserStats } from './types/index.ts';

export default function App() {
  const [locationUrl, setLocationUrl] = useState(
    () => window.location.pathname + window.location.search,
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('wallora_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [searchModalOpen, setSearchModalOpen] = useState(false);

  // Admin auth state kept strictly in React memory (never persisted in localStorage)
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(false);

  // Registered user auth state kept strictly in React memory (never persisted in localStorage)
  const [userToken, setUserToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [userStats, setUserStats] = useState<UserStats | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('wallora_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onPopState = () => {
      setLocationUrl(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && searchModalOpen) {
        setSearchModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchModalOpen]);

  const navigate = useCallback((path: string) => {
    if (path !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', path);
      setLocationUrl(path);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const { pathname, searchParams } = useMemo(() => {
    const parsed = new URL(locationUrl, window.location.origin);
    return { pathname: parsed.pathname, searchParams: parsed.searchParams };
  }, [locationUrl]);

  // If visiting /admin with an active Firebase Google session, verify admin role automatically
  useEffect(() => {
    if (pathname.startsWith('/admin') && !adminUser && !adminSessionToken) {
      setCheckingAuth(true);
      auth
        .authStateReady()
        .then(async () => {
          if (auth.currentUser) {
            const res = await adminJson<{ admin: AdminUser }>('/api/admin/auth/me', null);
            setAdminUser(res.admin);
          }
        })
        .catch(() => {})
        .finally(() => setCheckingAuth(false));
    }
    if (pathname.startsWith('/admin')) {
      updateDocumentSeo({
        title: 'Administration — Lumixia',
        description: 'Lumixia Administration Console.',
        canonicalPath: '/admin',
      });
    }
  }, [pathname, adminUser, adminSessionToken]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  const handleUserLogout = useCallback(async () => {
    if (userToken) {
      await userFetch('/api/users/auth/logout', userToken, { method: 'POST' }).catch(() => {});
    }
    setUserToken(null);
    setCurrentUser(null);
    setUserStats(null);
    if (window.location.pathname.startsWith('/dashboard')) {
      navigate('/');
    }
  }, [userToken, navigate]);

  const handleGlobalSearch = (q: string) => {
    setSearchModalOpen(false);
    if (!q) {
      navigate('/explore');
    } else {
      navigate(`/search?q=${encodeURIComponent(q)}`);
    }
  };

  const handleGlobalSuggestion = (item: SearchSuggestion) => {
    setSearchModalOpen(false);
    if (item.type === 'category') {
      navigate(`/category/${item.slug}`);
    } else if (item.type === 'wallpaper') {
      navigate(`/wallpaper/${item.slug}`);
    } else {
      navigate(`/search?q=${encodeURIComponent(item.label)}`);
    }
  };

  const renderRoute = () => {
    if (pathname === '/') {
      return <HomePage theme={theme} onToggleTheme={toggleTheme} onNavigate={navigate} />;
    }
    if (pathname === '/explore') {
      return <ExplorePage queryParams={searchParams} onNavigate={navigate} />;
    }
    if (pathname === '/search') {
      return <ExplorePage queryParams={searchParams} isSearchRoute onNavigate={navigate} />;
    }
    if (pathname === '/categories') {
      return <CategoriesPage onNavigate={navigate} />;
    }
    if (pathname.startsWith('/category/')) {
      const slug = decodeURIComponent(pathname.slice('/category/'.length)).replace(/\/+$/, '');
      return <CategoryDetailPage slug={slug} onNavigate={navigate} />;
    }
    if (pathname.startsWith('/wallpaper/')) {
      const slug = decodeURIComponent(pathname.slice('/wallpaper/'.length)).replace(/\/+$/, '');
      return <WallpaperDetailPage slug={slug} onNavigate={navigate} />;
    }
    if (pathname === '/upload') {
      return (
        <UploadPage
          userToken={userToken}
          currentUser={currentUser}
          onNavigate={navigate}
        />
      );
    }
    if (
      pathname === '/login' ||
      pathname === '/register' ||
      pathname === '/forgot-password' ||
      pathname === '/reset-password' ||
      pathname === '/verify-email'
    ) {
      const mode = pathname.slice(1) as
        | 'login'
        | 'register'
        | 'forgot-password'
        | 'reset-password'
        | 'verify-email';
      return (
        <AuthPages
          mode={mode}
          queryParams={searchParams}
          onAuthenticated={(token, user, stats) => {
            setUserToken(token);
            setCurrentUser(user);
            setUserStats(stats);
          }}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
      return (
        <UserDashboardPage
          userToken={userToken}
          user={currentUser}
          stats={userStats}
          initialTab={searchParams.get('tab')}
          onUserChange={setCurrentUser}
          onTokenChange={setUserToken}
          onStatsChange={setUserStats}
          onLogout={handleUserLogout}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/about' || pathname === '/contact' || pathname === '/privacy' || pathname === '/terms' || pathname === '/copyright') {
      const page = pathname.slice(1) as 'about' | 'contact' | 'privacy' | 'terms' | 'copyright';
      return <InfoPage page={page} onNavigate={navigate} />;
    }
    if (pathname === '/admin' || pathname.startsWith('/admin/')) {
      if (checkingAuth) {
        return (
          <div className="mx-auto max-w-md px-4 py-24">
            <div className="h-64 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800/70" />
          </div>
        );
      }
      if (!adminUser) {
        return (
          <AdminLoginView
            onAuthenticated={(user, token) => {
              setAdminUser(user);
              setAdminSessionToken(token);
            }}
            onNavigate={navigate}
          />
        );
      }
      return (
        <AdminDashboard
          admin={adminUser}
          sessionToken={adminSessionToken}
          onLogout={() => {
            setAdminUser(null);
            setAdminSessionToken(null);
          }}
          onNavigate={navigate}
        />
      );
    }

    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center space-y-4">
        <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Page Not Found</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          The page you requested does not exist on Lumixia.
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Back to Home
        </button>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-slate-50 text-slate-900 dark:bg-[#090B10] dark:text-slate-100">
      <Navbar
        currentPath={pathname}
        onNavigate={navigate}
        onOpenSearch={() => setSearchModalOpen(true)}
        user={currentUser}
        onLogout={handleUserLogout}
      />

      <main className="flex-1 min-w-0">
        <div key={pathname} className="page-enter">
          {renderRoute()}
        </div>
      </main>

      <Footer theme={theme} onToggleTheme={toggleTheme} onNavigate={navigate} />

      <BackToTopButton />

      {/* Quick Search Modal */}
      {searchModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 px-3 sm:px-4 pt-12 sm:pt-24 pb-8 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Search Lumixia"
        >
          <div className="liquid-glass w-full max-w-xl rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Search Wallpapers
              </span>
              <button
                type="button"
                onClick={() => setSearchModalOpen(false)}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                aria-label="Close search"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <SearchBar
              size="lg"
              onSearch={handleGlobalSearch}
              onSelectSuggestion={handleGlobalSuggestion}
            />
          </div>
        </div>
      )}
    </div>
  );
}
