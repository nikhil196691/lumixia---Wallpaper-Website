interface MoodCarouselProps {
  onNavigate: (path: string) => void;
}

interface EmblemItem {
  label: string;
  path: string;
  accent: string;
  icon: (colorClass: string) => React.ReactNode;
}

const ROW_ONE_MARKS: EmblemItem[] = [
  {
    label: '4K Ultra HD',
    path: '/explore?resolution=4k',
    accent: 'group-hover:text-blue-500',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <rect x="3" y="4" width="18" height="14" rx="2.5" />
        <path d="M8 21h8M12 18v3" />
      </svg>
    ),
  },
  {
    label: 'AMOLED Dark',
    path: '/category/amoled-dark',
    accent: 'group-hover:text-violet-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" />
      </svg>
    ),
  },
  {
    label: 'Deep Space',
    path: '/category/space',
    accent: 'group-hover:text-sky-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <circle cx="12" cy="12" r="5" />
        <ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-24 12 12)" />
      </svg>
    ),
  },
  {
    label: 'Alpine Nature',
    path: '/category/nature',
    accent: 'group-hover:text-emerald-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <path d="M3 19L9.5 7l4.5 7 3-4.5L21 19H3Z" />
      </svg>
    ),
  },
  {
    label: 'Minimal Studio',
    path: '/category/minimal',
    accent: 'group-hover:text-slate-900 dark:group-hover:text-white',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <rect x="4" y="4" width="7" height="16" rx="1" />
        <circle cx="16.5" cy="9.5" r="3.5" />
      </svg>
    ),
  },
  {
    label: 'Neon Cyber',
    path: '/category/cyberpunk',
    accent: 'group-hover:text-cyan-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8Z" />
      </svg>
    ),
  },
];

const ROW_TWO_MARKS: EmblemItem[] = [
  {
    label: 'Ultrawide 21:9',
    path: '/explore?deviceType=ultrawide',
    accent: 'group-hover:text-amber-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <rect x="2" y="7" width="20" height="10" rx="2" />
        <path d="M7 12h10" />
      </svg>
    ),
  },
  {
    label: 'Mobile 9:16',
    path: '/category/mobile',
    accent: 'group-hover:text-teal-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
        <path d="M11 18.5h2" />
      </svg>
    ),
  },
  {
    label: 'Automotive',
    path: '/category/cars',
    accent: 'group-hover:text-blue-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="2.5" />
        <path d="M12 3.5v6M4.8 16.5l5.1-3M19.2 16.5l-5.1-3" />
      </svg>
    ),
  },
  {
    label: 'Abstract Form',
    path: '/category/abstract',
    accent: 'group-hover:text-purple-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <polygon points="12,3 21,19 3,19" />
        <polygon points="12,9 16.5,17 7.5,17" />
      </svg>
    ),
  },
  {
    label: 'Anime Worlds',
    path: '/category/anime',
    accent: 'group-hover:text-pink-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <path d="M12 3l2.2 6.3L20.5 11l-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-1.7L12 3Z" />
      </svg>
    ),
  },
  {
    label: 'Gaming Realms',
    path: '/category/gaming',
    accent: 'group-hover:text-indigo-400',
    icon: (cls) => (
      <svg viewBox="0 0 24 24" className={`h-5 w-5 shrink-0 transition-colors ${cls}`} fill="none" stroke="currentColor" strokeWidth="1.75">
        <rect x="3" y="7" width="18" height="10" rx="4" />
        <path d="M8 12h3M9.5 10.5v3M15.5 11h.01M17.5 13h.01" strokeLinecap="round" />
      </svg>
    ),
  },
];

function MarqueeRow({
  items,
  direction,
  onNavigate,
}: {
  items: EmblemItem[];
  direction: 'rtl' | 'ltr';
  onNavigate: (path: string) => void;
}) {
  // Duplicate sequence inside each half so even wide desktop monitors stay completely filled
  const halfSequence = [...items, ...items];

  const renderHalf = (isClone: boolean) => (
    <div
      aria-hidden={isClone}
      className="flex shrink-0 items-center gap-8 sm:gap-12 lg:gap-16 pr-8 sm:pr-12 lg:pr-16"
    >
      {halfSequence.map((item, idx) => (
        <a
          key={`${item.label}-${isClone ? 'clone' : 'base'}-${idx}`}
          href={item.path}
          onClick={(e) => {
            e.preventDefault();
            onNavigate(item.path);
          }}
          tabIndex={isClone || idx >= items.length ? -1 : 0}
          className="group inline-flex items-center gap-2.5 text-slate-400/80 dark:text-slate-500 opacity-75 hover:opacity-100 hover:brightness-110 hover:text-slate-900 dark:hover:text-white transition-all duration-200 whitespace-nowrap shrink-0 py-1 rounded focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          {item.icon(item.accent)}
          <span className="font-display text-sm sm:text-[15px] font-semibold tracking-tight">
            {item.label}
          </span>
        </a>
      ))}
    </div>
  );

  return (
    <div className="marquee-row marquee-mask overflow-hidden">
      <div className={direction === 'rtl' ? 'marquee-track-rtl' : 'marquee-track-ltr'}>
        {renderHalf(false)}
        {renderHalf(true)}
      </div>
    </div>
  );
}

export function MoodCarousel({ onNavigate }: MoodCarouselProps) {
  return (
    <section
      aria-label="Curated wallpaper universes"
      className="w-full overflow-x-clip py-10 sm:py-14"
    >
      <div className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 sm:px-6 lg:px-8 space-y-5 sm:space-y-7">
        <MarqueeRow items={ROW_ONE_MARKS} direction="rtl" onNavigate={onNavigate} />
        <MarqueeRow items={ROW_TWO_MARKS} direction="ltr" onNavigate={onNavigate} />
      </div>
    </section>
  );
}
