// Zero-dependency Web Audio micro-FX for tactile UI feedback (muted by default)
let audioCtx: AudioContext | null = null;

function getContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playUiTick(enabled: boolean, kind: 'tap' | 'switch' | 'boot' = 'tap') {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === 'boot' ? 'sine' : 'triangle';
    const freq = kind === 'switch' ? 760 : kind === 'boot' ? 420 : 540;
    const dur = kind === 'boot' ? 0.06 : 0.024;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + dur);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.005);
  } catch {
    // Ignore audio context restriction errors
  }
}
