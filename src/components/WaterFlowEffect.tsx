import React, { useEffect, useRef } from 'react';

interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
  speed: number;
  ringCount: number;
  lineWidth: number;
  hue: 'cyan' | 'azure';
}

interface Droplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

/**
 * Full-viewport 60fps water flow & ripple overlay triggered by mouse clicks,
 * finger taps, and pointer drags. Automatically sleeps at 0% CPU when idle.
 */
export const WaterFlowEffect: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const ripples: Ripple[] = [];
    const droplets: Droplet[] = [];
    let rafId: number | null = null;
    let pointerDown = false;
    let lastTrailAt = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnRipple = (x: number, y: number, strong: boolean) => {
      if (ripples.length > 26) ripples.shift();
      ripples.push({
        x,
        y,
        r: strong ? 5 : 4,
        maxR: strong ? 112 : 68,
        alpha: strong ? 0.62 : 0.42,
        speed: strong ? 2.55 : 2.15,
        ringCount: strong ? 3 : 2,
        lineWidth: strong ? 2.1 : 1.5,
        hue: strong ? 'cyan' : 'azure',
      });

      if (strong) {
        const count = 6;
        for (let i = 0; i < count; i += 1) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
          const speed = 0.7 + Math.random() * 1.45;
          droplets.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 0,
            maxLife: 24 + Math.random() * 14,
            size: 1.4 + Math.random() * 1.8,
          });
        }
        if (droplets.length > 60) droplets.splice(0, droplets.length - 60);
      }

      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      const isDark = document.documentElement.classList.contains('dark');

      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const rp = ripples[i];
        rp.r += rp.speed;
        const progress = rp.r / rp.maxR;
        rp.speed = Math.max(0.85, rp.speed * 0.985);

        if (progress >= 1) {
          ripples.splice(i, 1);
          continue;
        }

        const fade = (1 - progress) * (1 - progress);
        const a = rp.alpha * fade;

        // Soft glowing water splash fill on initial impact
        if (progress < 0.48) {
          const grad = ctx.createRadialGradient(rp.x, rp.y, 0, rp.x, rp.y, rp.r * 1.12);
          if (isDark) {
            grad.addColorStop(0, `rgba(56, 189, 248, ${(a * 0.16).toFixed(3)})`);
            grad.addColorStop(0.65, `rgba(14, 165, 233, ${(a * 0.24).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
          } else {
            grad.addColorStop(0, `rgba(14, 165, 233, ${(a * 0.1).toFixed(3)})`);
            grad.addColorStop(0.65, `rgba(2, 132, 199, ${(a * 0.16).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(2, 132, 199, 0)');
          }
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r * 1.12, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();
        }

        // Concentric liquid ripple rings
        for (let k = 0; k < rp.ringCount; k += 1) {
          const ringR = rp.r - k * 14;
          if (ringR <= 1) continue;
          const ringAlpha = a * (k === 0 ? 1 : k === 1 ? 0.62 : 0.36);
          const stroke = isDark
            ? rp.hue === 'cyan'
              ? `rgba(125, 211, 252, ${ringAlpha.toFixed(3)})`
              : `rgba(56, 189, 248, ${ringAlpha.toFixed(3)})`
            : `rgba(2, 132, 199, ${(ringAlpha * 0.85).toFixed(3)})`;

          ctx.beginPath();
          ctx.arc(rp.x, rp.y, ringR, 0, Math.PI * 2);
          ctx.lineWidth = Math.max(0.6, rp.lineWidth * (1 - progress * 0.55) * (1 - k * 0.22));
          ctx.strokeStyle = stroke;
          ctx.stroke();
        }
      }

      // Micro splash droplets
      for (let i = droplets.length - 1; i >= 0; i -= 1) {
        const d = droplets[i];
        d.x += d.vx;
        d.y += d.vy;
        d.vx *= 0.94;
        d.vy *= 0.94;
        d.life += 1;
        if (d.life >= d.maxLife) {
          droplets.splice(i, 1);
          continue;
        }
        const a = (1 - d.life / d.maxLife) * (isDark ? 0.72 : 0.52);
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size * (1 - (d.life / d.maxLife) * 0.5), 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(186, 230, 253, ${a.toFixed(3)})`
          : `rgba(14, 165, 233, ${a.toFixed(3)})`;
        ctx.fill();
      }

      if (ripples.length > 0 || droplets.length > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDown = true;
      lastTrailAt = performance.now();
      spawnRipple(e.clientX, e.clientY, true);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!pointerDown) return;
      const now = performance.now();
      if (now - lastTrailAt < 58) return;
      lastTrailAt = now;
      spawnRipple(e.clientX, e.clientY, false);
    };

    const handlePointerUp = () => {
      pointerDown = false;
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointercancel', handlePointerUp, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[100]"
    />
  );
};
