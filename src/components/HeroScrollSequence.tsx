import { useEffect, useRef, type RefObject } from 'react';

interface HeroScrollSequenceProps {
  sectionRef: RefObject<HTMLElement | null>;
}

interface SequenceKeyframe {
  src: string;
  focalY: number; // 0..1 vertical focal anchor
  tint: string;
}

const SEQUENCE_KEYFRAMES: SequenceKeyframe[] = [
  {
    src: '/src/assets/images/space_nebula_horizon_1797499294952.jpg',
    focalY: 0.45,
    tint: 'rgba(124, 58, 237, 0.16)',
  },
  {
    src: '/api/media/seeded/solaris-eclipse-frame.jpg',
    focalY: 0.48,
    tint: 'rgba(56, 189, 248, 0.16)',
  },
  {
    src: '/src/assets/images/amoled_obsidian_ridges_1797499294883.jpg',
    focalY: 0.55,
    tint: 'rgba(79, 70, 229, 0.18)',
  },
  {
    src: '/api/media/seeded/prism-refraction-4k.jpg',
    focalY: 0.5,
    tint: 'rgba(99, 102, 241, 0.15)',
  },
  {
    src: '/src/assets/images/hero_alpine_dawn_1797499294027.jpg',
    focalY: 0.52,
    tint: 'rgba(37, 99, 235, 0.16)',
  },
];

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
  scale: number,
  panY: number,
  focalY: number,
  rotationRad: number,
  alpha: number,
) {
  if (!img.complete || img.naturalWidth === 0 || alpha <= 0.001) return;

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = canvasW / canvasH;

  let baseW = canvasW;
  let baseH = canvasH;
  if (imgRatio > canvasRatio) {
    baseH = canvasH;
    baseW = canvasH * imgRatio;
  } else {
    baseW = canvasW;
    baseH = canvasW / imgRatio;
  }

  const drawW = baseW * scale;
  const drawH = baseH * scale;
  const offsetX = (canvasW - drawW) * 0.5;
  const offsetY = (canvasH - drawH) * focalY + panY;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(canvasW * 0.5, canvasH * 0.5);
  if (rotationRad !== 0) {
    ctx.rotate(rotationRad);
  }
  ctx.translate(-canvasW * 0.5, -canvasH * 0.5);
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

export function HeroScrollSequence({ sectionRef }: HeroScrollSequenceProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    let width = 0;
    let height = 0;
    let dpr = 1;
    let targetProgress = 0;
    let currentProgress = 0;
    let rafId = 0;
    let isHeroVisible = true;

    const images: (HTMLImageElement | null)[] = SEQUENCE_KEYFRAMES.map(() => null);

    const computeScrollProgress = () => {
      const section = sectionRef.current;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const range = section ? Math.max(section.offsetHeight * 1.12, 520) : 640;
      targetProgress = Math.max(0, Math.min(1, scrollY / range));
    };

    const renderSequenceFrame = (progress: number) => {
      if (width === 0 || height === 0) return;

      ctx.clearRect(0, 0, width, height);

      const totalSegments = SEQUENCE_KEYFRAMES.length - 1;
      const scaled = progress * totalSegments;
      const idxA = Math.min(totalSegments, Math.floor(scaled));
      const idxB = Math.min(totalSegments, idxA + 1);
      const localBlend = idxA === idxB ? 0 : smoothstep(scaled - idxA);

      // Continuous camera push-in, crane drift, and subtle horizon tilt across scroll
      const dollyScaleA = 1.03 + progress * 0.14;
      const dollyScaleB = 1.01 + progress * 0.16;
      const panYA = (0.5 - progress) * 28;
      const panYB = (0.5 - progress) * 36 + 8;
      const tiltRad = (progress - 0.5) * 0.014;

      const imgA = images[idxA];
      const imgB = images[idxB];
      const kfA = SEQUENCE_KEYFRAMES[idxA]!;
      const kfB = SEQUENCE_KEYFRAMES[idxB]!;

      const baseOpacity = 0.68;

      if (imgA) {
        drawCoverImage(
          ctx,
          imgA,
          width,
          height,
          dollyScaleA,
          panYA,
          kfA.focalY,
          tiltRad,
          baseOpacity * (1 - localBlend * 0.85),
        );
      }

      if (imgB && idxB !== idxA && localBlend > 0.002) {
        drawCoverImage(
          ctx,
          imgB,
          width,
          height,
          dollyScaleB,
          panYB,
          kfB.focalY,
          tiltRad * 0.6,
          baseOpacity * localBlend,
        );
      }

      // Dynamic atmospheric horizon bloom linked to scroll frame
      const bloomX = width * (0.68 - progress * 0.24);
      const bloomY = height * (0.36 + progress * 0.18);
      const bloomGrad = ctx.createRadialGradient(
        bloomX,
        bloomY,
        0,
        bloomX,
        bloomY,
        Math.max(width, height) * 0.55,
      );
      bloomGrad.addColorStop(0, localBlend > 0.5 ? kfB.tint : kfA.tint);
      bloomGrad.addColorStop(1, 'rgba(5, 8, 22, 0)');
      ctx.fillStyle = bloomGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle top/bottom vignette to blend cleanly with the deep space hero base
      const vignette = ctx.createLinearGradient(0, 0, 0, height);
      vignette.addColorStop(0, 'rgba(5, 8, 22, 0.28)');
      vignette.addColorStop(0.5, 'rgba(5, 8, 22, 0.06)');
      vignette.addColorStop(1, 'rgba(5, 8, 22, 0.52)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
    };

    const scheduleRender = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(step);
    };

    const step = () => {
      rafId = 0;
      if (!isHeroVisible) return;

      if (motionQuery.matches) {
        currentProgress = 0;
        renderSequenceFrame(0);
        return;
      }

      const diff = targetProgress - currentProgress;
      if (Math.abs(diff) < 0.00035) {
        currentProgress = targetProgress;
        renderSequenceFrame(currentProgress);
        return;
      }

      currentProgress += diff * 0.095;
      renderSequenceFrame(currentProgress);
      scheduleRender();
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      width = parent.clientWidth;
      height = parent.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      computeScrollProgress();
      renderSequenceFrame(motionQuery.matches ? 0 : currentProgress);
    };

    const onScroll = () => {
      if (motionQuery.matches) return;
      computeScrollProgress();
      if (isHeroVisible) {
        scheduleRender();
      }
    };

    // Preload and decode all sequence keyframes
    SEQUENCE_KEYFRAMES.forEach((kf, index) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = kf.src;
      const markReady = () => {
        images[index] = img;
        if (isHeroVisible) {
          renderSequenceFrame(motionQuery.matches ? 0 : currentProgress);
        }
      };
      if (typeof img.decode === 'function') {
        img.decode().then(markReady).catch(() => {
          img.onload = markReady;
        });
      } else {
        img.onload = markReady;
      }
    });

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isHeroVisible = entry.isIntersecting;
        if (isHeroVisible) {
          computeScrollProgress();
          scheduleRender();
        }
      },
      { threshold: 0.01 },
    );

    resize();
    computeScrollProgress();
    currentProgress = motionQuery.matches ? 0 : targetProgress;
    renderSequenceFrame(currentProgress);

    observer.observe(canvas);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', resize);
    motionQuery.addEventListener('change', scheduleRender);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', resize);
      motionQuery.removeEventListener('change', scheduleRender);
    };
  }, [sectionRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
