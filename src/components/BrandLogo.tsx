interface BrandLogoProps {
  onClick?: () => void;
}

export function BrandLogo({ onClick }: BrandLogoProps) {
  return (
    <a
      href="/"
      onClick={(e) => {
        if (onClick) {
          e.preventDefault();
          onClick();
        }
      }}
      className="inline-flex items-center gap-2.5 text-lg font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 rounded-md"
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="3" width="20" height="18" rx="4" stroke="currentColor" strokeWidth="1.75" />
        <path
          d="M5.5 16.5L10 11L13.5 15L16 12.5L18.5 16.5H5.5Z"
          fill="#2563EB"
        />
        <circle cx="15.5" cy="8.5" r="1.5" fill="currentColor" />
      </svg>
      <span>Lumixia</span>
    </a>
  );
}
