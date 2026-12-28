import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { PointerEvent as ReactPointerEvent } from 'react';

type GlyphKind = 'wind' | 'battery' | 'snowflake' | 'leaf' | 'pallet' | 'truck' | 'pin';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  accent: boolean;
}

interface AnchorSpec {
  id: string;
  label: string;
  xPct: number;
  yPct: number;
  kind: GlyphKind;
  solar: boolean;
}

interface IconNode extends AnchorSpec {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tilt: number;
  anchorIdx: number;
  dragging: boolean;
  hovered: boolean;
  phase: number;
}

const HERO_ANCHORS: AnchorSpec[] = [
  { id: 'h-wind', label: 'Offshore wind feed', xPct: 0.055, yPct: 0.14, kind: 'wind', solar: false },
  { id: 'h-snow', label: 'Cold chain 2–6 °C', xPct: 0.36, yPct: 0.15, kind: 'snowflake', solar: false },
  { id: 'h-truck', label: 'e-TRU route corridor', xPct: 0.445, yPct: 0.48, kind: 'truck', solar: true },
  { id: 'h-pin', label: 'Corridor hub waypoint', xPct: 0.42, yPct: 0.78, kind: 'pin', solar: true },
  { id: 'h-leaf', label: 'Green return backhaul', xPct: 0.27, yPct: 0.87, kind: 'leaf', solar: false },
  { id: 'h-bat', label: 'LFP battery node', xPct: 0.945, yPct: 0.13, kind: 'battery', solar: true },
  { id: 'h-plt', label: '8-pallet capacity', xPct: 0.935, yPct: 0.86, kind: 'pallet', solar: false },
];

const SECTION_ANCHORS: AnchorSpec[] = [
  { id: 's-snow', label: 'Cryo thermal zone', xPct: 0.025, yPct: 0.16, kind: 'snowflake', solar: false },
  { id: 's-wind', label: 'Renewable shore power', xPct: 0.975, yPct: 0.18, kind: 'wind', solar: true },
  { id: 's-leaf', label: 'Net-zero backhaul', xPct: 0.975, yPct: 0.84, kind: 'leaf', solar: false },
  { id: 's-plt', label: 'Pallet bay check', xPct: 0.025, yPct: 0.84, kind: 'pallet', solar: true },
];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function drawConstellationGlyph(
  ctx: CanvasRenderingContext2D,
  node: IconNode,
  nowMs: number,
  color: string,
  reduced: boolean | null,
) {
  ctx.save();
  ctx.translate(node.x, node.y);
  ctx.rotate(node.tilt);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = node.dragging || node.hovered ? 1.45 : 1.15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const s = node.dragging || node.hovered ? 1.12 : 1;
  ctx.scale(s, s);

  // Subtle vertex dot tying the frameless glyph into the constellation threads
  ctx.beginPath();
  ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
  ctx.fill();

  switch (node.kind) {
    case 'wind': {
      ctx.beginPath();
      ctx.moveTo(0, 0.5);
      ctx.lineTo(0, 8.2);
      ctx.stroke();

      const spin = reduced ? 0.3 : nowMs * 0.0018 + node.phase;
      for (let b = 0; b < 3; b += 1) {
        const a = spin + (b * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 6.4, Math.sin(a) * 6.4);
        ctx.stroke();
      }
      break;
    }

    case 'battery': {
      ctx.beginPath();
      ctx.roundRect(-6.5, -3.6, 11.2, 7.2, 1.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(4.8, -1.6, 1.8, 3.2, 0.6);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-0.4, -2.1);
      ctx.lineTo(-2.1, 0.2);
      ctx.lineTo(0.2, 0.2);
      ctx.lineTo(-1.1, 2.3);
      ctx.stroke();
      break;
    }

    case 'snowflake': {
      for (let a = 0; a < 3; a += 1) {
        const angle = (a * Math.PI) / 3 + (reduced ? 0 : node.phase * 0.2);
        const cx = Math.cos(angle) * 6.3;
        const cy = Math.sin(angle) * 6.3;
        ctx.beginPath();
        ctx.moveTo(-cx, -cy);
        ctx.lineTo(cx, cy);
        ctx.stroke();

        // Tiny crystalline end tips
        const tipA = angle + 0.55;
        const tipB = angle - 0.55;
        ctx.beginPath();
        ctx.moveTo(cx * 0.68, cy * 0.68);
        ctx.lineTo(cx * 0.68 - Math.cos(tipA) * 2.1, cy * 0.68 - Math.sin(tipA) * 2.1);
        ctx.moveTo(cx * 0.68, cy * 0.68);
        ctx.lineTo(cx * 0.68 - Math.cos(tipB) * 2.1, cy * 0.68 - Math.sin(tipB) * 2.1);
        ctx.stroke();
      }
      break;
    }

    case 'leaf': {
      ctx.beginPath();
      ctx.moveTo(-5.2, 4.8);
      ctx.quadraticCurveTo(-5.2, -4.4, 5.2, -4.8);
      ctx.quadraticCurveTo(4.8, 4.8, -5.2, 4.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-5.2, 4.8);
      ctx.lineTo(2.4, -2.2);
      ctx.stroke();
      break;
    }

    case 'pallet': {
      ctx.beginPath();
      ctx.moveTo(0, -6.2);
      ctx.lineTo(5.6, -2.9);
      ctx.lineTo(5.6, 3.1);
      ctx.lineTo(0, 6.2);
      ctx.lineTo(-5.6, 3.1);
      ctx.lineTo(-5.6, -2.9);
      ctx.closePath();
      ctx.moveTo(-5.6, -2.9);
      ctx.lineTo(0, 0.2);
      ctx.lineTo(5.6, -2.9);
      ctx.moveTo(0, 0.2);
      ctx.lineTo(0, 6.2);
      ctx.stroke();
      break;
    }

    case 'truck': {
      ctx.beginPath();
      ctx.roundRect(-7.2, -4, 9.4, 6.2, 1);
      ctx.moveTo(2.2, -2.2);
      ctx.lineTo(5.6, -2.2);
      ctx.lineTo(7, -0.2);
      ctx.lineTo(7, 2.2);
      ctx.lineTo(2.2, 2.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-4.2, 3.6, 1.4, 0, Math.PI * 2);
      ctx.arc(4.2, 3.6, 1.4, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'pin': {
      ctx.beginPath();
      ctx.moveTo(0, 6.8);
      ctx.quadraticCurveTo(-5, 1.2, -5, -1.8);
      ctx.arc(0, -1.8, 5, Math.PI, 0, false);
      ctx.quadraticCurveTo(5, 1.2, 0, 6.8);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

/**
 * 60fps interactive constellation network with frameless thin-stroke KVT icons.
 * Clicking or dragging any constellation icon stretches neighboring threads elastically.
 */
export function PointerNetworkCanvas({
  variant = 'hero',
  className = 'kinetic-vfx-wrap',
}: {
  variant?: 'hero' | 'section';
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hitRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const iconsRef = useRef<IconNode[]>([]);
  const dragStateRef = useRef<{
    idx: number;
    pointerId: number;
    offsetX: number;
    offsetY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
  } | null>(null);
  const reduced = useReducedMotion();

  const anchors = variant === 'hero' ? HERO_ANCHORS : SECTION_ANCHORS;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let cachedRect: DOMRect | null = null;
    const hitCoords: Array<{ x: number; y: number }> = anchors.map(() => ({ x: -9999, y: -9999 }));
    const pointer = { x: -999, y: -999, vx: 0, vy: 0, active: false };
    const particles: Particle[] = [];

    if (iconsRef.current.length !== anchors.length) {
      iconsRef.current = anchors.map((spec, idx) => ({
        ...spec,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        tilt: 0,
        anchorIdx: idx,
        dragging: false,
        hovered: false,
        phase: idx * 1.37,
      }));
    }

    function syncHitHandle(idx: number, node: IconNode) {
      const btn = hitRefs.current[idx];
      if (!btn) return;
      const prev = hitCoords[idx];
      if (prev && Math.abs(node.x - prev.x) < 0.5 && Math.abs(node.y - prev.y) < 0.5) return;
      if (prev) {
        prev.x = node.x;
        prev.y = node.y;
      }
      btn.style.transform = `translate3d(${(node.x - 13).toFixed(1)}px, ${(node.y - 13).toFixed(1)}px, 0)`;
    }

    function refreshRect() {
      if (!canvas) return;
      cachedRect = canvas.getBoundingClientRect();
    }

    function resize() {
      if (!canvas) return;
      const box = canvas.getBoundingClientRect();
      cachedRect = box;
      dpr = 1;
      width = Math.max(1, box.width);
      height = Math.max(1, box.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (particles.length === 0) {
        const areaDiv = variant === 'hero' ? 32000 : 42000;
        const count = Math.min(26, Math.max(variant === 'hero' ? 16 : 10, Math.floor((width * height) / areaDiv)));
        for (let i = 0; i < count; i += 1) {
          particles.push({
            x: Math.random() * width,
            y: Math.random() * height,
            vx: (Math.random() - 0.5) * 0.42,
            vy: (Math.random() - 0.5) * 0.34,
            size: Math.random() > 0.78 ? 2.1 : 1.25,
            accent: i % 5 === 0,
          });
        }
      }

      iconsRef.current.forEach((node, idx) => {
        if (!node.dragging) {
          const anchor = anchors[node.anchorIdx] ?? anchors[idx];
          node.x = anchor.xPct * width;
          node.y = anchor.yPct * height;
          syncHitHandle(idx, node);
        }
      });
    }

    function readColors() {
      const dark = document.documentElement.dataset.theme === 'dark';
      return {
        node: dark ? 'rgba(238, 241, 243, 0.46)' : 'rgba(18, 61, 40, 0.34)',
        accent: dark ? 'rgba(133, 203, 185, 0.90)' : 'rgba(22, 97, 62, 0.86)',
        solar: dark ? 'rgba(217, 172, 102, 0.88)' : 'rgba(180, 120, 14, 0.84)',
        link: dark ? 'rgba(133, 203, 185, 0.14)' : 'rgba(18, 61, 40, 0.11)',
        pulse: dark ? 'rgba(133, 203, 185, 0.44)' : 'rgba(22, 97, 62, 0.34)',
        solarPulse: dark ? 'rgba(217, 172, 102, 0.42)' : 'rgba(180, 120, 14, 0.34)',
      };
    }

    function drawFrame(nowMs: number) {
      if (!ctx) return;
      const colors = readColors();
      ctx.clearRect(0, 0, width, height);

      const cycleSec = (nowMs * 0.001) % 3.0;
      const sweepEase = 1 - Math.pow(1 - Math.min(1, cycleSec / 1.85), 3);
      const sweepFrontX = -width * 0.25 + sweepEase * (width * 1.5);
      const sweepStrength = Math.sin(Math.min(1, cycleSec / 1.85) * Math.PI);

      const maxLinkDist = 128;
      const maxLinkDistSq = maxLinkDist * maxLinkDist;
      const iconParticleDist = 165;
      const iconParticleDistSq = iconParticleDist * iconParticleDist;
      const iconIconDist = 210;
      const iconIconDistSq = iconIconDist * iconIconDist;
      const pointerRadius = 175;
      const pointerRadiusSq = pointerRadius * pointerRadius;
      const t = nowMs * 0.001;
      const iconNodes = iconsRef.current;

      // Update icon physics (gentle sinusoidal anchor drift + spring return after drag)
      for (let i = 0; i < iconNodes.length; i += 1) {
        const node = iconNodes[i];
        const anchor = anchors[node.anchorIdx] ?? anchors[i];
        const targetX =
          anchor.xPct * width + (reduced ? 0 : Math.sin(t * 0.7 + node.phase) * 6);
        const targetY =
          anchor.yPct * height + (reduced ? 0 : Math.cos(t * 0.58 + node.phase) * 5);

        if (reduced) {
          node.x = targetX;
          node.y = targetY;
          node.vx = 0;
          node.vy = 0;
          node.tilt = 0;
        } else if (!node.dragging) {
          if (pointer.active) {
            const pdx = pointer.x - node.x;
            const pdy = pointer.y - node.y;
            const pdistSq = pdx * pdx + pdy * pdy;
            if (pdistSq > 4 && pdistSq < 16900) {
              const pdist = Math.sqrt(pdistSq);
              const pull = (1 - pdist / 130) * 0.55;
              node.vx += (pdx / pdist) * pull;
              node.vy += (pdy / pdist) * pull;
            }
          }

          node.vx += (targetX - node.x) * 0.055;
          node.vy += (targetY - node.y) * 0.055;
          node.vx *= 0.84;
          node.vy *= 0.84;
          node.x += node.vx;
          node.y += node.vy;
          node.tilt = clamp(node.vx * 0.08, -0.24, 0.24);
        }

        syncHitHandle(i, node);
      }

      // Batch standard link threads into one path for drastically fewer Canvas draw calls.
      ctx.beginPath();
      const pulseLines: Array<[number, number, number, number, number, string]> = [];

      // Particle updates & particle-particle constellation threads
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (!reduced) {
          if (pointer.active) {
            const dx = p.x - pointer.x;
            const dy = p.y - pointer.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > 1 && distSq < pointerRadiusSq) {
              const dist = Math.sqrt(distSq);
              const force = (1 - dist / pointerRadius) * 0.62;
              p.vx += (dx / dist) * force + pointer.vx * 0.015;
              p.vy += (dy / dist) * force + pointer.vy * 0.015;
            }
          }

          for (let k = 0; k < iconNodes.length; k += 1) {
            const ic = iconNodes[k];
            if (!ic.dragging) continue;
            const idx = ic.x - p.x;
            const idy = ic.y - p.y;
            const idistSq = idx * idx + idy * idy;
            if (idistSq > 64 && idistSq < iconParticleDistSq) {
              const idist = Math.sqrt(idistSq);
              const pull = (1 - idist / iconParticleDist) * 0.35;
              p.vx += (idx / idist) * pull + ic.vx * 0.025;
              p.vy += (idy / idist) * pull + ic.vy * 0.025;
            }
          }

          p.vx *= 0.965;
          p.vy *= 0.965;
          p.x += p.vx + 0.14;
          p.y += p.vy;
          if (p.x > width + 12) p.x = -12;
          if (p.x < -12) p.x = width + 12;
          if (p.y > height + 12) p.y = -12;
          if (p.y < -12) p.y = height + 12;
        }

        const waveProximity = reduced
          ? 0
          : Math.max(0, 1 - Math.abs(p.x + p.y * 0.36 - sweepFrontX) / 140) * sweepStrength;

        for (let j = i + 1; j < particles.length; j += 1) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < maxLinkDistSq) {
            if (waveProximity > 0.35 || ((p.accent || q.accent) && dSq < 7744)) {
              const d = Math.sqrt(dSq);
              pulseLines.push([p.x, p.y, q.x, q.y, (1 - d / maxLinkDist) * (1.1 + waveProximity * 0.8), colors.pulse]);
            } else {
              ctx.moveTo(p.x, p.y);
              ctx.lineTo(q.x, q.y);
            }
          }
        }
      }

      // Connect icon nodes to nearby particles & peers (batching muted links)
      for (let i = 0; i < iconNodes.length; i += 1) {
        const node = iconNodes[i];
        const activeThreadColor = node.solar ? colors.solarPulse : colors.pulse;

        for (let j = 0; j < particles.length; j += 1) {
          const p = particles[j];
          const dx = node.x - p.x;
          const dy = node.y - p.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < iconParticleDistSq) {
            const strength = 1 - Math.sqrt(dSq) / iconParticleDist;
            if (node.dragging || node.hovered || strength > 0.45) {
              pulseLines.push([node.x, node.y, p.x, p.y, strength * (node.dragging || node.hovered ? 1.45 : 1.05), activeThreadColor]);
            } else {
              ctx.moveTo(node.x, node.y);
              ctx.lineTo(p.x, p.y);
            }
          }
        }

        for (let j = i + 1; j < iconNodes.length; j += 1) {
          const other = iconNodes[j];
          const dx = node.x - other.x;
          const dy = node.y - other.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < iconIconDistSq) {
            const strength = 1 - Math.sqrt(dSq) / iconIconDist;
            if (node.dragging || other.dragging || node.hovered || other.hovered) {
              pulseLines.push([node.x, node.y, other.x, other.y, strength * 1.15, activeThreadColor]);
            } else {
              ctx.moveTo(node.x, node.y);
              ctx.lineTo(other.x, other.y);
            }
          }
        }

        if (pointer.active && !reduced) {
          const pdx = pointer.x - node.x;
          const pdy = pointer.y - node.y;
          const pdSq = pdx * pdx + pdy * pdy;
          if (pdSq < pointerRadiusSq) {
            const pd = Math.sqrt(pdSq);
            pulseLines.push([node.x, node.y, pointer.x, pointer.y, (1 - pd / pointerRadius) * 1.3, activeThreadColor]);
          }
        }
      }

      // Single batched stroke for all muted constellation threads
      ctx.strokeStyle = colors.link;
      ctx.lineWidth = 0.85;
      ctx.stroke();

      // Highlighted active threads + travelling energy spark packets (no shadowBlur)
      for (let i = 0; i < pulseLines.length; i += 1) {
        const [x1, y1, x2, y2, lw, col] = pulseLines[i];
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.stroke();

        if (!reduced && i < 5) {
          const t = (nowMs * 0.00052 + i * 0.31) % 1;
          const sx = x1 + (x2 - x1) * t;
          const sy = y1 + (y2 - y1) * t;
          const isSolar = i % 2 === 1;
          ctx.beginPath();
          ctx.arc(sx, sy, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = isSolar ? 'rgba(230, 179, 90, 0.22)' : 'rgba(133, 203, 185, 0.24)';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
          ctx.fillStyle = isSolar ? colors.solar : colors.accent;
          ctx.fill();
        }
      }

      // Particle dots with crisp wave glints
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const waveProximity = reduced
          ? 0
          : Math.max(0, 1 - Math.abs(p.x + p.y * 0.36 - sweepFrontX) / 140) * sweepStrength;
        if (!reduced && waveProximity > 0.35) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size + 3.2, 0, Math.PI * 2);
          ctx.fillStyle = waveProximity > 0.55 ? 'rgba(230, 179, 90, 0.16)' : 'rgba(133, 203, 185, 0.18)';
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size + waveProximity * 1.1, 0, Math.PI * 2);
        ctx.fillStyle =
          waveProximity > 0.45 ? colors.solar : p.accent ? colors.accent : colors.node;
        ctx.fill();
      }

      // Frameless thin-stroke icons with soft hover/drag halo
      for (let i = 0; i < iconNodes.length; i += 1) {
        const node = iconNodes[i];
        if (node.dragging || node.hovered) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, 14, 0, Math.PI * 2);
          ctx.fillStyle = node.solar ? 'rgba(230, 179, 90, 0.16)' : 'rgba(133, 203, 185, 0.16)';
          ctx.fill();
        }
        drawConstellationGlyph(ctx, node, nowMs, node.solar ? colors.solar : colors.accent, reduced);
      }

      if (pointer.active && !reduced) {
        const speed = Math.min(24, Math.hypot(pointer.vx, pointer.vy));
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 18 + speed * 0.9, 0, Math.PI * 2);
        ctx.strokeStyle = colors.pulse;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      pointer.vx *= 0.85;
      pointer.vy *= 0.85;
    }

    resize();
    drawFrame(performance.now());

    if (reduced) {
      window.addEventListener('resize', resize);
      return () => window.removeEventListener('resize', resize);
    }

    function onPointerMove(event: PointerEvent) {
      if (!cachedRect) return;
      const nx = event.clientX - cachedRect.left;
      const ny = event.clientY - cachedRect.top;
      if (pointer.active) {
        pointer.vx = nx - pointer.x;
        pointer.vy = ny - pointer.y;
      }
      pointer.x = nx;
      pointer.y = ny;
      pointer.active = nx >= 0 && nx <= width && ny >= 0 && ny <= height;
    }

    function onPointerLeave() {
      pointer.active = false;
    }

    let previous = -Infinity;
    function loop(nowMs: number) {
      const interval = dragStateRef.current ? 16 : 34;
      if (!document.hidden && nowMs - previous >= interval) {
        previous = nowMs;
        drawFrame(nowMs);
      }
      frame = requestAnimationFrame(loop);
    }

    window.addEventListener('resize', resize);
    window.addEventListener('scroll', refreshRect, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave);
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry?.isIntersecting) {
        refreshRect();
        frame = requestAnimationFrame(loop);
      }
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', refreshRect);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [anchors, reduced, variant]);

  function onHandlePointerDown(event: ReactPointerEvent<HTMLButtonElement>, idx: number) {
    if (!event.isPrimary || event.button !== 0 || !canvasRef.current) return;
    const node = iconsRef.current[idx];
    if (!node) return;
    if (reduced) {
      node.hovered = !node.hovered;
      return;
    }
    const box = canvasRef.current.getBoundingClientRect();
    const px = event.clientX - box.left;
    const py = event.clientY - box.top;
    node.dragging = true;
    node.vx = 0;
    node.vy = 0;
    dragStateRef.current = {
      idx,
      pointerId: event.pointerId,
      offsetX: px - node.x,
      offsetY: py - node.y,
      lastX: px,
      lastY: py,
      lastTime: performance.now(),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onHandlePointerMove(event: ReactPointerEvent<HTMLButtonElement>, idx: number) {
    const g = dragStateRef.current;
    if (!g || g.idx !== idx || g.pointerId !== event.pointerId || !canvasRef.current) return;
    const node = iconsRef.current[idx];
    if (!node) return;
    const box = canvasRef.current.getBoundingClientRect();
    const px = event.clientX - box.left - g.offsetX;
    const py = event.clientY - box.top - g.offsetY;
    const now = performance.now();
    const dt = Math.max(8, now - g.lastTime);
    node.vx = clamp(((px - g.lastX) / dt) * 16, -18, 18);
    node.vy = clamp(((py - g.lastY) / dt) * 16, -18, 18);
    node.x = px;
    node.y = py;
    node.tilt = clamp(node.vx * 0.08, -0.32, 0.32);
    g.lastX = px;
    g.lastY = py;
    g.lastTime = now;
  }

  function onHandlePointerUp(event: ReactPointerEvent<HTMLButtonElement>, idx: number) {
    const g = dragStateRef.current;
    if (!g || g.idx !== idx || g.pointerId !== event.pointerId) return;
    dragStateRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const node = iconsRef.current[idx];
    if (!node || !canvasRef.current) return;
    node.dragging = false;

    const box = canvasRef.current.getBoundingClientRect();
    const coastX = node.x + node.vx * 2.2;
    const coastY = node.y + node.vy * 2.2;
    let nearest = node.anchorIdx;
    let bestDist = Infinity;
    anchors.forEach((candidate, aIdx) => {
      const dist = Math.hypot(coastX - candidate.xPct * box.width, coastY - candidate.yPct * box.height);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = aIdx;
      }
    });
    node.anchorIdx = nearest;
  }

  return (
    <div ref={wrapRef} className={className}>
      <canvas ref={canvasRef} className="kinetic-vfx-canvas" aria-hidden="true" />
      <div className="constellation-hit-layer">
        {anchors.map((spec, idx) => (
          <button
            key={spec.id}
            ref={el => {
              hitRefs.current[idx] = el;
            }}
            type="button"
            className="constellation-hit-node"
            aria-label={`${spec.label} (interactive constellation icon)`}
            title={spec.label}
            onPointerEnter={() => {
              if (iconsRef.current[idx]) iconsRef.current[idx].hovered = true;
            }}
            onPointerLeave={() => {
              if (iconsRef.current[idx]) iconsRef.current[idx].hovered = false;
            }}
            onFocus={() => {
              if (iconsRef.current[idx]) iconsRef.current[idx].hovered = true;
            }}
            onBlur={() => {
              if (iconsRef.current[idx]) iconsRef.current[idx].hovered = false;
            }}
            onPointerDown={e => onHandlePointerDown(e, idx)}
            onPointerMove={e => onHandlePointerMove(e, idx)}
            onPointerUp={e => onHandlePointerUp(e, idx)}
            onPointerCancel={e => onHandlePointerUp(e, idx)}
          />
        ))}
      </div>
    </div>
  );
}
