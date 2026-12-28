import { useEffect } from 'react';

export type SparkTone = 'mint' | 'solar';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Spawns a crisp, short-lived geometric spark burst at viewport coordinates (x, y).
 * Uses transform + opacity only, auto-cleans after 400ms, skips under reduced motion.
 */
export function spawnMicroSpark(x: number, y: number, tone: SparkTone = 'mint') {
  if (typeof document === 'undefined' || prefersReducedMotion()) return;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;

  const burst = document.createElement('div');
  burst.className = `kvt-spark-burst tone-${tone}`;
  burst.setAttribute('aria-hidden', 'true');
  burst.style.left = `${x}px`;
  burst.style.top = `${y}px`;

  const ring = document.createElement('span');
  ring.className = 'kvt-spark-ring';
  burst.appendChild(ring);

  const count = 7;
  const baseOffset = Math.random() * Math.PI * 2;
  for (let i = 0; i < count; i += 1) {
    const angle = baseOffset + (i * Math.PI * 2) / count + (Math.random() - 0.5) * 0.28;
    const distance = 18 + Math.random() * 16;
    const length = 5 + Math.random() * 5;
    const mote = document.createElement('span');
    mote.className = 'kvt-spark-mote';
    mote.style.setProperty('--dist', `${distance.toFixed(1)}px`);
    mote.style.setProperty('--rot', `${((angle * 180) / Math.PI).toFixed(1)}deg`);
    mote.style.setProperty('--len', `${length.toFixed(1)}px`);
    burst.appendChild(mote);
  }

  document.body.appendChild(burst);
  window.setTimeout(() => burst.remove(), 400);
}

/**
 * Helper to trigger a spark from a React click event, falling back to the
 * element's center when invoked via keyboard (clientX === 0 && clientY === 0).
 */
export function sparkFromClick(
  event: { clientX: number; clientY: number; currentTarget: EventTarget & HTMLElement },
  tone: SparkTone = 'mint',
) {
  if (event.clientX === 0 && event.clientY === 0) {
    const rect = event.currentTarget.getBoundingClientRect();
    spawnMicroSpark(rect.left + rect.width / 2, rect.top + rect.height / 2, tone);
    return;
  }
  spawnMicroSpark(event.clientX, event.clientY, tone);
}

const GLOW_SELECTOR = '.panel, .cycle-card, .kvt-roster-card, .metric-col, .ce-card';

/**
 * Single delegated passive pointermove listener that writes --gx / --gy CSS vars
 * onto the hovered card surface (zero React re-renders, fine pointers only).
 */
export function useSurfaceSpecularGlow() {
  useEffect(() => {
    if (typeof window === 'undefined' || prefersReducedMotion()) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    let rafId = 0;
    let lastEvent: PointerEvent | null = null;
    let activeEl: HTMLElement | null = null;

    function flush() {
      rafId = 0;
      const event = lastEvent;
      if (!event) return;
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>(GLOW_SELECTOR) : null;
      if (target !== activeEl) {
        if (activeEl) activeEl.removeAttribute('data-specular');
        activeEl = target;
        if (activeEl) activeEl.setAttribute('data-specular', 'true');
      }
      if (!activeEl) return;
      const rect = activeEl.getBoundingClientRect();
      activeEl.style.setProperty('--gx', `${(event.clientX - rect.left).toFixed(1)}px`);
      activeEl.style.setProperty('--gy', `${(event.clientY - rect.top).toFixed(1)}px`);
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return;
      lastEvent = event;
      if (!rafId) rafId = window.requestAnimationFrame(flush);
    }

    function onPointerLeave() {
      if (activeEl) {
        activeEl.removeAttribute('data-specular');
        activeEl = null;
      }
    }

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      if (activeEl) activeEl.removeAttribute('data-specular');
    };
  }, []);
}
