import { observeTabSlotActive } from '../threeEnvCache';

const IDLE_FRAME_MS = 33; // ~30fps when resting

// Own exactly one pending frame per canvas with adaptive 30fps idle / 60fps interactive pacing.
export function startSceneLoop(
  container: HTMLElement,
  reduced: boolean | null,
  resize: () => void,
  render: (time: number) => void,
) {
  let visible = true;
  let active = false;
  let hidden = typeof document !== 'undefined' ? document.hidden : false;
  let stopped = false;
  let frame: number | undefined;
  let lastRenderTime = -Infinity;
  let boostUntil = 0;

  function schedule() {
    if (stopped || !visible || !active || hidden || frame !== undefined) return;
    frame = requestAnimationFrame(time => {
      frame = undefined;
      if (stopped || !visible || !active || hidden) return;
      const isBoosted = time < boostUntil;
      const minInterval = isBoosted ? 0 : IDLE_FRAME_MS;
      if (reduced || time - lastRenderTime >= minInterval) {
        lastRenderTime = time;
        render(time);
      }
      if (!reduced) schedule();
    });
  }

  function invalidate() {
    lastRenderTime = -Infinity;
    schedule();
  }

  function boost(durationMs = 550) {
    boostUntil = Math.max(boostUntil, performance.now() + durationMs);
    invalidate();
  }

  function onVisibilityChange() {
    hidden = document.hidden;
    if (hidden) {
      if (frame !== undefined) {
        cancelAnimationFrame(frame);
        frame = undefined;
      }
    } else {
      invalidate();
    }
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    if (visible) invalidate();
    else if (frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    }
  }, { threshold: 0.05 });
  observer.observe(container);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const unsubscribe = observeTabSlotActive(container, enabled => {
    active = enabled;
    if (active && !stopped) {
      resize();
      invalidate();
    } else if (!active && frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    }
  });

  return {
    invalidate,
    boost,
    stop() {
      stopped = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsubscribe();
    },
  };
}
