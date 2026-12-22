import type { GridSignal } from '../types/kvt';
import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { MotionValue } from 'framer-motion';
import { observeTabSlotActive } from './threeEnvCache';

/**
 * Architectural Atmospheric Horizon Backdrop for Tab 02.
 * Replaces firework-style dot particles with calm perspective horizon grid lines,
 * orbital compass meridian arcs, and smooth undulating wind/solar wave ribbons.
 */
export function OrbitalCarbonVfx({
  signal,
  continuousStart,
}: {
  signal: GridSignal;
  continuousStart: MotionValue<number>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const signalRef = useRef(signal);
  signalRef.current = signal;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let inViewport = true;
    let tabActive = true;

    function resize() {
      if (!canvas) return;
      const box = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, box.width);
      height = Math.max(1, box.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function readPalette(mode: GridSignal) {
      const dark = document.documentElement.dataset.theme === 'dark';
      if (mode === 'solar') {
        return {
          ribbonA: dark ? 'rgba(234, 179, 8, 0.14)' : 'rgba(180, 120, 12, 0.12)',
          ribbonB: dark ? 'rgba(74, 222, 128, 0.12)' : 'rgba(22, 92, 58, 0.1)',
          strokeA: dark ? 'rgba(250, 204, 21, 0.34)' : 'rgba(180, 120, 12, 0.28)',
          strokeB: dark ? 'rgba(74, 222, 128, 0.28)' : 'rgba(30, 82, 58, 0.24)',
          grid: dark ? 'rgba(242, 242, 238, 0.055)' : 'rgba(20, 22, 20, 0.055)',
          meridian: dark ? 'rgba(234, 179, 8, 0.14)' : 'rgba(180, 120, 12, 0.14)',
          curtain: dark ? 'rgba(234, 179, 8, 0.065)' : 'rgba(200, 138, 20, 0.07)',
        };
      }
      if (mode === 'peak') {
        return {
          ribbonA: dark ? 'rgba(239, 68, 68, 0.13)' : 'rgba(194, 65, 41, 0.11)',
          ribbonB: dark ? 'rgba(234, 179, 8, 0.09)' : 'rgba(180, 90, 20, 0.08)',
          strokeA: dark ? 'rgba(248, 113, 113, 0.32)' : 'rgba(194, 65, 41, 0.26)',
          strokeB: dark ? 'rgba(251, 146, 60, 0.22)' : 'rgba(160, 65, 30, 0.2)',
          grid: dark ? 'rgba(242, 242, 238, 0.05)' : 'rgba(20, 22, 20, 0.05)',
          meridian: dark ? 'rgba(239, 68, 68, 0.14)' : 'rgba(194, 65, 41, 0.13)',
          curtain: dark ? 'rgba(239, 68, 68, 0.06)' : 'rgba(194, 65, 41, 0.065)',
        };
      }
      return {
        ribbonA: dark ? 'rgba(74, 222, 128, 0.11)' : 'rgba(30, 82, 58, 0.09)',
        ribbonB: dark ? 'rgba(148, 163, 154, 0.09)' : 'rgba(22, 56, 40, 0.07)',
        strokeA: dark ? 'rgba(74, 222, 128, 0.28)' : 'rgba(30, 82, 58, 0.24)',
        strokeB: dark ? 'rgba(242, 242, 238, 0.16)' : 'rgba(20, 22, 20, 0.15)',
        grid: dark ? 'rgba(242, 242, 238, 0.05)' : 'rgba(20, 22, 20, 0.05)',
        meridian: dark ? 'rgba(74, 222, 128, 0.13)' : 'rgba(30, 82, 58, 0.13)',
        curtain: dark ? 'rgba(74, 222, 128, 0.055)' : 'rgba(30, 82, 58, 0.06)',
      };
    }

    function drawFrame(now: number) {
      if (!ctx) return;
      const t = reduced ? 0 : now * 0.001;
      const start = continuousStart.get();
      const mode = signalRef.current;
      const pal = readPalette(mode);

      ctx.clearRect(0, 0, width, height);

      const centerX = width * 0.5;
      const horizonY = height * 0.66;

      // 1. Subtle Celestial Meridian Compass Rings behind the 3D Sky Dome
      ctx.save();
      ctx.strokeStyle = pal.meridian;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 7]);
      [0.34, 0.5, 0.68].forEach((rxFactor, idx) => {
        ctx.beginPath();
        ctx.ellipse(
          centerX,
          horizonY + 14,
          width * rxFactor,
          height * (0.3 + idx * 0.13),
          0,
          Math.PI,
          Math.PI * 2,
        );
        ctx.stroke();
      });
      ctx.setLineDash([]);
      ctx.restore();

      // 2. Receding Architectural Perspective Floor Grid
      ctx.save();
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      for (let row = 0; row <= 4; row += 1) {
        const p = row / 4;
        const y = horizonY + Math.pow(p, 1.35) * (height - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      const vanishY = height * 0.24;
      for (let col = -7; col <= 7; col += 1) {
        const topX = centerX + col * (width * 0.048);
        const botX = centerX + col * (width * 0.115);
        ctx.beginPath();
        ctx.moveTo(topX, horizonY);
        ctx.lineTo(botX, height);
        ctx.stroke();
        // subtle upward zenith hairlines on cardinal columns
        if (col % 3 === 0) {
          ctx.beginPath();
          ctx.moveTo(topX, vanishY);
          ctx.lineTo(topX, horizonY);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 3. Undulating Atmospheric Aurora / Wind-Stream Ribbons (Zero firework sparks!)
      const layers = [
        {
          baseY: height * 0.34,
          amp1: height * 0.055,
          amp2: height * 0.028,
          freq1: 1.9,
          freq2: 3.7,
          speed: 0.55,
          thickness: height * 0.09,
          fill: pal.ribbonA,
          stroke: pal.strokeA,
        },
        {
          baseY: height * 0.44,
          amp1: height * 0.045,
          amp2: height * 0.024,
          freq1: 2.4,
          freq2: 4.3,
          speed: -0.42,
          thickness: height * 0.075,
          fill: pal.ribbonB,
          stroke: pal.strokeB,
        },
      ];

      const steps = 44;
      layers.forEach(layer => {
        const upper: [number, number][] = [];
        for (let s = 0; s <= steps; s += 1) {
          const u = s / steps;
          const x = u * width;
          const wave =
            Math.sin(u * Math.PI * layer.freq1 + t * layer.speed) * layer.amp1 +
            Math.cos(u * Math.PI * layer.freq2 - t * layer.speed * 1.3) * layer.amp2;
          upper.push([x, layer.baseY + wave]);
        }

        ctx.beginPath();
        upper.forEach(([x, y], idx) => {
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        for (let s = steps; s >= 0; s -= 1) {
          const [x, y] = upper[s];
          const taper = Math.sin((s / steps) * Math.PI);
          ctx.lineTo(x, y + layer.thickness * (0.35 + 0.65 * taper));
        }
        ctx.closePath();
        ctx.fillStyle = layer.fill;
        ctx.fill();

        ctx.beginPath();
        upper.forEach(([x, y], idx) => {
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      });

      // 4. Soft Architectural Light-Curtain Column synced with 4-Hour Window
      const centerHour = Math.max(0, Math.min(24, start + 2));
      const padX = width * 0.07;
      const spanW = width - padX * 2;
      const beamX = padX + (centerHour / 24) * spanW;
      const beamW = (4 / 24) * spanW;

      ctx.save();
      ctx.fillStyle = pal.curtain;
      ctx.beginPath();
      ctx.moveTo(beamX - beamW * 0.26, height * 0.1);
      ctx.lineTo(beamX + beamW * 0.26, height * 0.1);
      ctx.lineTo(beamX + beamW * 0.62, horizonY + 24);
      ctx.lineTo(beamX - beamW * 0.62, horizonY + 24);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    resize();
    drawFrame(performance.now());

    const ro = new ResizeObserver(() => {
      resize();
      drawFrame(performance.now());
    });
    ro.observe(canvas);

    if (reduced) {
      const unsub = continuousStart.on('change', () => drawFrame(performance.now()));
      return () => {
        unsub();
        ro.disconnect();
      };
    }

    function maybeResumeLoop() {
      if (inViewport && tabActive && !frame) {
        frame = window.requestAnimationFrame(loop);
      }
    }

    function loop(now: number) {
      if (!inViewport || !tabActive) {
        frame = 0;
        return;
      }
      if (!document.hidden) drawFrame(now);
      frame = window.requestAnimationFrame(loop);
    }

    const io = new IntersectionObserver(
      entries => {
        inViewport = entries[0]?.isIntersecting ?? true;
        maybeResumeLoop();
      },
      { threshold: 0.05 },
    );
    io.observe(canvas);

    const stopSlotObserver = observeTabSlotActive(canvas, active => {
      tabActive = active;
      if (active) {
        resize();
        drawFrame(performance.now());
        maybeResumeLoop();
      }
    });

    if (tabActive) {
      frame = window.requestAnimationFrame(loop);
    }

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      stopSlotObserver();
      io.disconnect();
      ro.disconnect();
    };
  }, [continuousStart, reduced]);

  return <canvas ref={canvasRef} className="celestial-vfx-canvas" aria-hidden="true" />;
}
