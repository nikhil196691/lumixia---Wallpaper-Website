import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Image as ImageIcon, LayoutDashboard, LogOut, Menu, Search, Settings, X } from 'lucide-react';
import type { AppUser } from '../types/index.ts';
import { BrandLogo } from './BrandLogo.tsx';

interface NavbarProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  onOpenSearch: () => void;
  user?: AppUser | null;
  onLogout?: () => void;
}

export function Navbar({ currentPath, onNavigate, onOpenSearch, user, onLogout }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const navItems = [
    { label: 'Home', path: '/' },
    { label: 'Explore', path: '/explore' },
    { label: 'Categories', path: '/categories' },
    { label: 'About', path: '/about' },
  ];

  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const handleLink = (path: string) => {
    setMobileOpen(false);
    setMenuOpen(false);
    onNavigate(path);
  };

  const handleSignOut = () => {
    setMobileOpen(false);
    setMenuOpen(false);
    onLogout?.();
  };

  const initials = user ? (user.displayName || user.username).slice(0, 2).toUpperCase() : '';

  return (
    <header className="sticky top-0 z-40 liquid-glass-nav transition-colors duration-200">
      <div className="mx-auto flex h-16 max-w-7xl 2xl:max-w-[1680px] items-center justify-between gap-3 sm:gap-4 lg:gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Title */}
        <BrandLogo onClick={() => handleLink('/')} />

        {/* Zone 2: Concise single-line nav links */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6 xl:gap-7">
          {navItems.map((item) => {
            const isActive =
              item.path === '/'
                ? currentPath === '/'
                : currentPath === item.path || currentPath.startsWith(item.path + '/');
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleLink(item.path);
                }}
                data-active={isActive ? 'true' : 'false'}
                className={`nav-link-underline text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 ${
                  isActive
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </a>
            );
          })}
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
            aria-label="Open wallpaper search"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Search</span>
          </button>
        </nav>

        {/* Zone 3: Auth controls + Upload CTA + mobile menu trigger */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {user ? (
            <div ref={menuRef} className="relative hidden lg:block">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.displayName}
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600/20 text-[10px] font-bold text-blue-500">
                    {initials}
                  </span>
                )}
                <span className="max-w-[96px] truncate">{user.username}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-52 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111520] shadow-xl py-1.5 z-50"
                >
                  <div className="border-b border-slate-100 dark:border-slate-800 px-3.5 py-2">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {user.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      @{user.username}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleLink('/dashboard')}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <LayoutDashboard className="h-3.5 w-3.5" />
                    <span>My Dashboard</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleLink('/dashboard?tab=uploads')}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>My Uploads</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleLink('/dashboard?tab=settings')}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    <span>Account Settings</span>
                  </button>
                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden lg:flex items-center gap-2">
              <a
                href="/login"
                onClick={(e) => {
                  e.preventDefault();
                  handleLink('/login');
                }}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
              >
                Login
              </a>
              <a
                href="/register"
                onClick={(e) => {
                  e.preventDefault();
                  handleLink('/register');
                }}
                className="rounded-lg border border-slate-300/80 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Register
              </a>
            </div>
          )}

          <a
            href="/upload"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/upload');
            }}
            className="hidden sm:inline-flex items-center justify-center rounded-lg liquid-glass-primary px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Upload Wallpaper
          </a>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex lg:hidden items-center justify-center rounded-lg p-2.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 min-h-[44px] min-w-[44px]"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden liquid-glass max-h-[calc(100vh-4rem)] overflow-y-auto overscroll-contain border-x-0 border-b-0 px-4 py-4 space-y-2">
          {navItems.map((item) => (
            <a
              key={item.path}
              href={item.path}
              onClick={(e) => {
                e.preventDefault();
                handleLink(item.path);
              }}
              className="block rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
            >
              {item.label}
            </a>
          ))}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenSearch();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
          >
            <Search className="h-4 w-4" />
            <span>Search Wallpapers</span>
          </button>

          <div className="my-2 border-t border-slate-200 dark:border-slate-800 pt-2 space-y-1.5">
            {user ? (
              <>
                <div className="flex items-center gap-2.5 px-3 py-1.5">
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user.displayName} className="h-7 w-7 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600/20 text-xs font-bold text-blue-500">
                      {initials}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.displayName}</p>
                    <p className="text-[11px] text-slate-500 truncate">@{user.username}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleLink('/dashboard')}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  <span>My Dashboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleLink('/dashboard?tab=uploads')}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
                >
                  <ImageIcon className="h-4 w-4" />
                  <span>My Uploads</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleLink('/dashboard?tab=settings')}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/60"
                >
                  <Settings className="h-4 w-4" />
                  <span>Account Settings</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="/login"
                  onClick={(e) => {
                    e.preventDefault();
                    handleLink('/login');
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-center text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  Login
                </a>
                <a
                  href="/register"
                  onClick={(e) => {
                    e.preventDefault();
                    handleLink('/register');
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2.5 text-center text-sm font-semibold text-slate-700 dark:text-slate-200"
                >
                  Register
                </a>
              </div>
            )}
          </div>

          <a
            href="/upload"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/upload');
            }}
            className="block rounded-lg liquid-glass-primary px-3 py-2.5 text-center text-sm font-semibold text-white"
          >
            Upload Wallpaper
          </a>
        </div>
      )}
    </header>
  );
}
