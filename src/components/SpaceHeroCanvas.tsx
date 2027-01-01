import { useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  r: number;
  depth: number; // 0.15 .. 1.0
  alpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  hue: string;
}

interface Dust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
}

interface SpaceHeroCanvasProps {
  transparent?: boolean;
}

export function SpaceHeroCanvas({ transparent = false }: SpaceHeroCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointerCoarse = window.matchMedia('(pointer: coarse)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let isMobile = false;
    let rafId = 0;
    let isVisible = true;
    let isDocVisible = !document.hidden;

    let stars: Star[] = [];
    let dust: Dust[] = [];
    let shootingStars: ShootingStar[] = [];
    let nextMeteorAt = performance.now() + 2200;

    // Smoothed pointer parallax offset (-1..1)
    let targetPx = 0;
    let targetPy = 0;
    let currentPx = 0;
    let currentPy = 0;

    // Pre-rendered nebula layer for high FPS without recomputing complex gradients every frame
    let nebulaBuffer: HTMLCanvasElement | null = null;

    const buildNebulaBuffer = (w: number, h: number) => {
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.floor(w * 0.5));
      off.height = Math.max(1, Math.floor(h * 0.5));
      const nctx = off.getContext('2d');
      if (!nctx) return off;

      const nw = off.width;
      const nh = off.height;

      const drawCloud = (cx: number, cy: number, rx: number, ry: number, c1: string, c2: string) => {
        nctx.save();
        nctx.translate(cx, cy);
        nctx.scale(1, ry / rx);
        const grad = nctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        grad.addColorStop(0, c1);
        grad.addColorStop(0.45, c2);
        grad.addColorStop(1, 'rgba(5, 8, 22, 0)');
        nctx.fillStyle = grad;
        nctx.beginPath();
        nctx.arc(0, 0, rx, 0, Math.PI * 2);
        nctx.fill();
        nctx.restore();
      };

      // Deep indigo & violet nebula clouds + distant galaxy core
      drawCloud(nw * 0.72, nh * 0.34, nw * 0.44, nh * 0.52, 'rgba(124, 58, 237, 0.24)', 'rgba(37, 99, 235, 0.11)');
      drawCloud(nw * 0.36, nh * 0.72, nw * 0.38, nh * 0.46, 'rgba(37, 99, 235, 0.2)', 'rgba(56, 189, 248, 0.07)');
      drawCloud(nw * 0.84, nh * 0.68, nw * 0.28, nh * 0.34, 'rgba(168, 85, 247, 0.16)', 'rgba(59, 130, 246, 0.06)');

      // Distant galaxy spiral glow
      nctx.save();
      nctx.translate(nw * 0.78, nh * 0.26);
      nctx.rotate(-0.38);
      nctx.scale(1.8, 0.42);
      const gal = nctx.createRadialGradient(0, 0, 0, 0, 0, nw * 0.09);
      gal.addColorStop(0, 'rgba(248, 250, 252, 0.28)');
      gal.addColorStop(0.35, 'rgba(167, 139, 250, 0.16)');
      gal.addColorStop(1, 'rgba(5, 8, 22, 0)');
      nctx.fillStyle = gal;
      nctx.beginPath();
      nctx.arc(0, 0, nw * 0.09, 0, Math.PI * 2);
      nctx.fill();
      nctx.restore();

      return off;
    };

    const seedScene = () => {
      isMobile = width < 768;
      const starCount = isMobile ? 380 : 1250;
      const dustCount = isMobile ? 16 : 42;
      const starColors = ['#F8FAFC', '#E0F2FE', '#DBEAFE', '#EDE9FE', '#BAE6FD'];

      stars = Array.from({ length: starCount }, () => {
        const depth = 0.15 + Math.random() * 0.85;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          r: (0.35 + Math.random() * 1.15) * (0.5 + depth * 0.6),
          depth,
          alpha: 0.25 + Math.random() * 0.75,
          twinkleSpeed: 0.6 + Math.random() * 2.1,
          twinklePhase: Math.random() * Math.PI * 2,
          hue: starColors[Math.floor(Math.random() * starColors.length)]!,
        };
      });

      dust = Array.from({ length: dustCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.14,
        vy: -0.04 - Math.random() * 0.12,
        r: 1.4 + Math.random() * 2.8,
        alpha: 0.06 + Math.random() * 0.14,
      }));

      nebulaBuffer = buildNebulaBuffer(width, height);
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
      seedScene();
    };

    let lastTime = performance.now();

    const renderFrame = (now: number, animate: boolean) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const t = now * 0.001;

      // Smooth parallax easing
      currentPx += (targetPx - currentPx) * 0.05;
      currentPy += (targetPy - currentPy) * 0.05;

      // Deep space gradient base (or transparent when layered over scroll sequence)
      if (transparent) {
        ctx.clearRect(0, 0, width, height);
      } else {
        const base = ctx.createLinearGradient(0, 0, width, height);
        base.addColorStop(0, '#050816');
        base.addColorStop(0.55, '#0B1020');
        base.addColorStop(1, '#070B1A');
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, width, height);
      }

      // Subtle flowing nebula buffer
      if (nebulaBuffer) {
        const driftX = animate ? Math.sin(t * 0.11) * 18 + currentPx * -12 : 0;
        const driftY = animate ? Math.cos(t * 0.09) * 12 + currentPy * -10 : 0;
        ctx.drawImage(nebulaBuffer, driftX - 18, driftY - 12, width + 36, height + 24);
      }

      // Multi-depth starfield
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i]!;
        if (animate) {
          s.x -= s.depth * 4.2 * dt;
          s.y -= s.depth * 0.9 * dt;
          if (s.x < -4) s.x = width + 4;
          if (s.y < -4) s.y = height + 4;
        }

        const px = s.x + currentPx * s.depth * (isMobile ? 0 : 18);
        const py = s.y + currentPy * s.depth * (isMobile ? 0 : 12);
        const twinkle = animate
          ? 0.58 + 0.42 * Math.sin(t * s.twinkleSpeed + s.twinklePhase)
          : 0.85;

        ctx.globalAlpha = s.alpha * twinkle;
        ctx.fillStyle = s.hue;
        ctx.beginPath();
        ctx.arc(px, py, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cosmic dust motes
      for (let i = 0; i < dust.length; i++) {
        const d = dust[i]!;
        if (animate) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.x < -10) d.x = width + 10;
          if (d.x > width + 10) d.x = -10;
          if (d.y < -10) d.y = height + 10;
        }
        ctx.globalAlpha = d.alpha;
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(d.x + currentPx * 10, d.y + currentPy * 8, d.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Occasional shooting stars
      if (animate && now > nextMeteorAt) {
        const startX = width * (0.35 + Math.random() * 0.55);
        const startY = height * (0.06 + Math.random() * 0.35);
        shootingStars.push({
          x: startX,
          y: startY,
          vx: -540 - Math.random() * 240,
          vy: 180 + Math.random() * 140,
          length: 90 + Math.random() * 70,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.35,
        });
        nextMeteorAt = now + (isMobile ? 6500 : 4200) + Math.random() * 4500;
      }

      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const m = shootingStars[i]!;
        m.life += dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const progress = m.life / m.maxLife;
        if (progress >= 1) {
          shootingStars.splice(i, 1);
          continue;
        }

        const fade = Math.sin(progress * Math.PI);
        const speed = Math.hypot(m.vx, m.vy) || 1;
        const tx = m.x - (m.vx / speed) * m.length;
        const ty = m.y - (m.vy / speed) * m.length;

        const grad = ctx.createLinearGradient(m.x, m.y, tx, ty);
        grad.addColorStop(0, `rgba(248, 250, 252, ${0.9 * fade})`);
        grad.addColorStop(0.35, `rgba(56, 189, 248, ${0.55 * fade})`);
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');

        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      if (!isVisible || !isDocVisible || motionQuery.matches) return;
      renderFrame(now, true);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      cancelAnimationFrame(rafId);
      if (motionQuery.matches) {
        renderFrame(performance.now(), false);
        return;
      }
      if (isVisible && isDocVisible) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (pointerCoarse || isMobile || motionQuery.matches) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetPx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      targetPy = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };

    const onVisibilityChange = () => {
      isDocVisible = !document.hidden;
      if (isDocVisible) {
        startLoop();
      } else {
        cancelAnimationFrame(rafId);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isVisible = entry.isIntersecting;
        if (isVisible) {
          startLoop();
        } else {
          cancelAnimationFrame(rafId);
        }
      },
      { threshold: 0.01 },
    );

    resize();
    observer.observe(canvas);
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
    motionQuery.addEventListener('change', startLoop);
    startLoop();

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      motionQuery.removeEventListener('change', startLoop);
    };
  }, [transparent]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
