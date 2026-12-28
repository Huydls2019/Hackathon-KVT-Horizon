import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';

const CYCLE_SEC = 4.2;
const BASE_SCALE = 0.22;

/**
 * Full-viewport ambient atmospheric wash + 3-second diagonal emerald/solar sweep glow.
 * Caches static ambient color fields onto a low-res offscreen canvas and renders at ~30fps
 * (~97% pixel-bandwidth reduction vs full-res per-frame fills) so WebGL & Leaflet stay at 60fps.
 */
export function AmbientLightCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const baseCanvas = document.createElement('canvas');
    const baseCtx = baseCanvas.getContext('2d');

    let width = 0;
    let height = 0;
    let rafId = 0;
    let lastDrawMs = 0;

    function paintBaseLayer() {
      if (!baseCtx || width < 1 || height < 1) return;
      const dark = document.documentElement.dataset.theme === 'dark';
      baseCtx.clearRect(0, 0, width, height);

      const leftOrb = baseCtx.createRadialGradient(
        width * 0.14,
        height * 0.18,
        0,
        width * 0.14,
        height * 0.18,
        Math.max(width, height) * 0.54,
      );
      if (dark) {
        leftOrb.addColorStop(0, 'rgba(74, 222, 128, 0.08)');
        leftOrb.addColorStop(1, 'rgba(74, 222, 128, 0)');
      } else {
        leftOrb.addColorStop(0, 'rgba(20, 154, 104, 0.16)');
        leftOrb.addColorStop(0.55, 'rgba(130, 212, 174, 0.08)');
        leftOrb.addColorStop(1, 'rgba(20, 154, 104, 0)');
      }
      baseCtx.fillStyle = leftOrb;
      baseCtx.fillRect(0, 0, width, height);

      const solarOrb = baseCtx.createRadialGradient(
        width * 0.88,
        height * 0.16,
        0,
        width * 0.88,
        height * 0.16,
        Math.max(width, height) * 0.48,
      );
      if (dark) {
        solarOrb.addColorStop(0, 'rgba(234, 179, 8, 0.055)');
        solarOrb.addColorStop(1, 'rgba(234, 179, 8, 0)');
      } else {
        solarOrb.addColorStop(0, 'rgba(232, 174, 54, 0.18)');
        solarOrb.addColorStop(0.55, 'rgba(246, 214, 132, 0.08)');
        solarOrb.addColorStop(1, 'rgba(232, 174, 54, 0)');
      }
      baseCtx.fillStyle = solarOrb;
      baseCtx.fillRect(0, 0, width, height);

      const lowerOrb = baseCtx.createRadialGradient(
        width * 0.72,
        height * 0.84,
        0,
        width * 0.72,
        height * 0.84,
        Math.max(width, height) * 0.5,
      );
      if (dark) {
        lowerOrb.addColorStop(0, 'rgba(74, 222, 128, 0.06)');
        lowerOrb.addColorStop(1, 'rgba(74, 222, 128, 0)');
      } else {
        lowerOrb.addColorStop(0, 'rgba(56, 189, 148, 0.19)');
        lowerOrb.addColorStop(1, 'rgba(56, 189, 148, 0)');
      }
      baseCtx.fillStyle = lowerOrb;
      baseCtx.fillRect(0, 0, width, height);
    }

    function resize() {
      if (!canvas) return;
      const box = canvas.getBoundingClientRect();
      width = Math.max(8, Math.round(box.width * BASE_SCALE));
      height = Math.max(8, Math.round(box.height * BASE_SCALE));
      canvas.width = width;
      canvas.height = height;
      baseCanvas.width = width;
      baseCanvas.height = height;
      paintBaseLayer();
    }

    function drawFrame(nowMs: number) {
      if (!ctx) return;
      const dark = document.documentElement.dataset.theme === 'dark';
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(baseCanvas, 0, 0);

      if (reduced) return;

      const sec = (nowMs * 0.001) % CYCLE_SEC;
      const sweepRaw = Math.min(1, sec / 1.85);
      const sweepEase = 1 - Math.pow(1 - sweepRaw, 3);
      const sweepAlpha = Math.sin(sweepRaw * Math.PI);

      if (sweepAlpha > 0.01) {
        const diagSpan = width + height * 0.55;
        const beamX = -width * 0.25 + sweepEase * (diagSpan + width * 0.5);
        const halfBand = Math.max(54, width * 0.17);

        ctx.save();
        ctx.translate(beamX, 0);
        ctx.transform(1, 0, -0.36, 1, 0, 0);
        const band = ctx.createLinearGradient(-halfBand, 0, halfBand, 0);
        if (dark) {
          band.addColorStop(0, 'rgba(74, 222, 128, 0)');
          band.addColorStop(0.45, `rgba(74, 222, 128, ${(0.08 * sweepAlpha).toFixed(3)})`);
          band.addColorStop(0.54, `rgba(234, 179, 8, ${(0.05 * sweepAlpha).toFixed(3)})`);
          band.addColorStop(1, 'rgba(74, 222, 128, 0)');
        } else {
          band.addColorStop(0, 'rgba(22, 163, 74, 0)');
          band.addColorStop(0.38, `rgba(45, 212, 140, ${(0.18 * sweepAlpha).toFixed(3)})`);
          band.addColorStop(0.5, `rgba(255, 255, 255, ${(0.34 * sweepAlpha).toFixed(3)})`);
          band.addColorStop(0.62, `rgba(245, 180, 48, ${(0.14 * sweepAlpha).toFixed(3)})`);
          band.addColorStop(1, 'rgba(245, 180, 48, 0)');
        }
        ctx.fillStyle = band;
        ctx.fillRect(-halfBand, -20, halfBand * 2, height + 60);
        ctx.restore();
      }
    }

    resize();
    drawFrame(performance.now());

    const ro = new ResizeObserver(() => {
      resize();
      drawFrame(performance.now());
    });
    ro.observe(canvas);

    const themeObserver = new MutationObserver(() => {
      paintBaseLayer();
      drawFrame(performance.now());
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    if (reduced) {
      return () => {
        ro.disconnect();
        themeObserver.disconnect();
      };
    }

    function loop(now: number) {
      if (!document.hidden && now - lastDrawMs >= 50) {
        lastDrawMs = now;
        drawFrame(now);
      }
      rafId = window.requestAnimationFrame(loop);
    }

    rafId = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      themeObserver.disconnect();
    };
  }, [reduced]);

  return <canvas ref={canvasRef} className="ambient-vfx-canvas" aria-hidden="true" />;
}
