/**
 * Interactive Liquid Glass UI Refraction Engine (inspired by dashersw/liquid-glass-js).
 * Adds smooth pointer-tracked specular rim highlights and organic edge refraction
 * to designated glass surfaces (.ersa-liquid-glass) without blocking video playback
 * or triggering layout thrashing. Respects prefers-reduced-motion automatically.
 */

export function initLiquidGlassFx() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) {
    return () => {};
  }

  const targets = Array.from(document.querySelectorAll('.ersa-liquid-glass'));
  if (!targets.length) return () => {};

  const cleanups = [];

  for (const el of targets) {
    let rafId = 0;
    let nextX = 50;
    let nextY = 50;

    const commit = () => {
      rafId = 0;
      el.style.setProperty('--lg-x', `${nextX.toFixed(1)}%`);
      el.style.setProperty('--lg-y', `${nextY.toFixed(1)}%`);
    };

    const onPointerMove = (event) => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      nextX = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
      nextY = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
      if (!rafId) {
        rafId = window.requestAnimationFrame(commit);
      }
    };

    const onPointerLeave = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      el.style.setProperty('--lg-x', '50%');
      el.style.setProperty('--lg-y', '20%');
    };

    el.addEventListener('pointermove', onPointerMove, { passive: true });
    el.addEventListener('pointerleave', onPointerLeave, { passive: true });

    cleanups.push(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerleave', onPointerLeave);
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}
