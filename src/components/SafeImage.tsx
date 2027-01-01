import { useEffect, useMemo, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';

interface SafeImageProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  fallbackColor?: string;
  loading?: 'lazy' | 'eager';
}

export function SafeImage({
  src,
  fallbackSrc,
  alt,
  className = '',
  fallbackColor = '#1E293B',
  loading = 'lazy',
}: SafeImageProps) {
  const candidates = useMemo(() => {
    const list: string[] = [];
    for (const candidate of [src, fallbackSrc]) {
      const cleaned = candidate?.trim();
      if (cleaned && !list.includes(cleaned)) {
        list.push(cleaned);
      }
    }
    return list;
  }, [src, fallbackSrc]);

  const [candidateIndex, setCandidateIndex] = useState(0);

  useEffect(() => {
    setCandidateIndex(0);
  }, [candidates]);

  const activeSrc = candidates[candidateIndex];

  if (!activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-4 text-center ${className}`}
        style={{
          background: `linear-gradient(135deg, ${fallbackColor} 0%, #0F172A 100%)`,
        }}
        role="img"
        aria-label={alt}
      >
        <ImageIcon className="h-7 w-7 text-white/50 mb-2" />
        <span className="text-xs font-medium text-white/75 line-clamp-2 max-w-[180px]">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setCandidateIndex((prev) => prev + 1)}
      className={className}
    />
  );
}
