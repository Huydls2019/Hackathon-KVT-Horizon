// Cursor glow: mouse only, moved by transform.
if (matchMedia('(pointer: fine) and (prefers-reduced-motion: no-preference)').matches) {
  const glow = document.body.appendChild(document.createElement('div'));
  glow.className = 'fx-glow';
  glow.setAttribute('aria-hidden', 'true');
  addEventListener('pointermove', e => { glow.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`; }, { passive: true });
}
