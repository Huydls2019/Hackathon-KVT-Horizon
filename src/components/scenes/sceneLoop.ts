import { observeTabSlotActive } from '../threeEnvCache';

// Own exactly one pending frame per canvas, including during StrictMode remounts.
export function startSceneLoop(
  container: HTMLElement, reduced: boolean | null, resize: () => void,
  render: (time: number) => void,
) {
  let visible = true;
  let active = false;
  let stopped = false;
  let frame: number | undefined;

  function invalidate() {
    if (stopped || !visible || !active || frame !== undefined) return;
    frame = requestAnimationFrame(time => {
      frame = undefined;
      if (stopped || !visible || !active) return;
      render(time);
      if (!reduced) invalidate();
    });
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    invalidate();
  }, { threshold: 0.05 });
  observer.observe(container);
  const unsubscribe = observeTabSlotActive(container, enabled => {
    active = enabled;
    if (active && !stopped) {
      resize();
      invalidate();
    }
  });

  return {
    invalidate,
    stop() {
      stopped = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer.disconnect();
      unsubscribe();
    },
  };
}
