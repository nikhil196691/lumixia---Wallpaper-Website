import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { apiJson } from '../lib/api.ts';
import type { SearchSuggestion } from '../types/index.ts';

interface SearchBarProps {
  initialValue?: string;
  placeholder?: string;
  onSearch: (query: string) => void;
  onSelectSuggestion?: (item: SearchSuggestion) => void;
  size?: 'md' | 'lg';
  variant?: 'default' | 'hero';
}

export function SearchBar({
  initialValue = '',
  placeholder = 'Search by mood, title, resolution, or tag...',
  onSearch,
  onSelectSuggestion,
  size = 'md',
  variant = 'default',
}: SearchBarProps) {
  const [value, setValue] = useState(initialValue);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setValue(initialValue);
  }, [initialValue]);

  useEffect(() => {
    const trimmed = value.trim();
    if (trimmed.length < 1) {
      setSuggestions([]);
      setLoading(false);
      setHasSearched(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiJson<{ suggestions: SearchSuggestion[] }>(
          `/api/wallpapers/suggestions?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setSuggestions(res.suggestions);
          setHasSearched(true);
          setLoading(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setHasSearched(true);
          setLoading(false);
        }
      }
    }, 160);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  useEffect(() => {
    const handleOutside = (e: Event) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('mousedown', handleOutside);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('mousedown', handleOutside);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOpen(false);
    inputRef.current?.blur();
    onSearch(value.trim());
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const trimmed = value.trim();
  const showDropdown = open && trimmed.length >= 1 && (suggestions.length > 0 || loading || hasSearched);
  const isHero = variant === 'hero';

  return (
    <div
      ref={containerRef}
      onKeyDown={handleKeyDown}
      className={`relative w-full ${showDropdown ? 'z-50' : 'z-10'}`}
    >
      <form onSubmit={handleSubmit} className="relative flex items-center" role="search">
        <Search
          className={`pointer-events-none absolute left-4 z-10 ${
            isHero ? 'text-slate-300' : 'text-slate-400'
          } ${size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'}`}
        />
        <input
          ref={inputRef}
          type="search"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          aria-label="Search wallpapers"
          aria-expanded={showDropdown}
          aria-haspopup="listbox"
          autoComplete="off"
          className={`w-full rounded-xl transition-all duration-200 focus:outline-none focus:ring-2 ${
            isHero
              ? 'liquid-glass-dark text-white placeholder:text-slate-300/80 focus:border-sky-400/60 focus:ring-sky-400/30'
              : 'liquid-glass text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500/70 focus:ring-blue-500/25'
          } ${size === 'lg' ? 'h-12 sm:h-13 pl-10 sm:pl-12 pr-28 sm:pr-32 text-base' : 'h-11 pl-10 sm:pl-11 pr-24 sm:pr-28 text-base sm:text-sm'}`}
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              setValue('');
              setSuggestions([]);
              setHasSearched(false);
              setOpen(false);
              onSearch('');
            }}
            aria-label="Clear search"
            className={`absolute z-10 rounded-md p-1.5 transition-colors ${
              size === 'lg' ? 'right-[5.25rem] sm:right-[5.75rem]' : 'right-[4.75rem] sm:right-20'
            } ${
              isHero
                ? 'text-slate-300 hover:text-white'
                : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <button
          type="submit"
          className={`absolute right-1.5 z-10 rounded-lg liquid-glass-primary font-semibold text-white whitespace-nowrap shrink-0 ${
            size === 'lg' ? 'px-3 sm:px-4 py-2 text-xs sm:text-sm' : 'px-3 sm:px-3.5 py-1.5 text-xs'
          }`}
        >
          Search
        </button>
      </form>

      {showDropdown && (
        <div
          role="listbox"
          aria-label="Search suggestions"
          className={`absolute left-0 right-0 top-full z-50 mt-2 max-h-[min(18rem,45vh)] overflow-y-auto overscroll-contain rounded-xl border shadow-2xl ${
            isHero
              ? 'bg-[#0B0F1A] border-slate-700/90 shadow-black/75'
              : 'bg-white dark:bg-[#0B0F1A] border-slate-200 dark:border-slate-700/90 shadow-slate-900/15 dark:shadow-black/75'
          }`}
        >
          {suggestions.length > 0 ? (
            <ul
              className={`divide-y ${
                isHero ? 'divide-slate-800/90' : 'divide-slate-100 dark:divide-slate-800/90'
              }`}
            >
              {suggestions.map((item, idx) => (
                <li key={`${item.type}-${item.slug}-${idx}`}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => {
                      setOpen(false);
                      inputRef.current?.blur();
                      if (onSelectSuggestion) {
                        onSelectSuggestion(item);
                      } else {
                        setValue(item.label);
                        onSearch(item.label);
                      }
                    }}
                    className={`flex w-full items-center justify-between px-3.5 sm:px-4 py-2.5 text-left text-sm transition-colors ${
                      isHero
                        ? 'text-slate-100 hover:bg-slate-800/90 focus-visible:bg-slate-800/90 focus-visible:outline-none'
                        : 'text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/90 focus-visible:bg-slate-100 dark:focus-visible:bg-slate-800/90 focus-visible:outline-none'
                    }`}
                  >
                    <span className="font-medium truncate">{item.label}</span>
                    <span
                      className={`text-xs capitalize shrink-0 ml-3 ${
                        isHero ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.type}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : loading ? (
            <div
              className={`px-4 py-3 text-xs ${
                isHero ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Searching...
            </div>
          ) : (
            <div
              className={`px-4 py-3 text-xs ${
                isHero ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              No matching wallpapers found for &ldquo;{trimmed}&rdquo;.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
