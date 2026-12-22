import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import {
    LayoutGroup,
    motion,
    useInView,
    useReducedMotion,
    useScroll,
    useTransform
} from 'framer-motion';
import {
    Activity
} from 'lucide-react';
import {
    CORRIDORS, ENERGY_MODEL,
    REFERENCE_EMPTY_RATE_PERCENT
} from '../mocks/corridorData';
import type { CorridorId } from '../types/kvt';
import { AnimatedCounter } from './MotionPrimitives';


interface FootprintProps {
  corridor: CorridorId;
  onCorridor: (id: CorridorId) => void;
}

export function CorridorFootprint({ corridor, onCorridor }: FootprintProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const inView = useInView(sectionRef, { amount: 0.2 });
  const selected = CORRIDORS[corridor];
  const hasReturnBaseline = selected.route.backhauls.some(lane => lane.emptyRatePercent !== undefined);
  const dieselReduction = (1 - ENERGY_MODEL.optimizedDieselLph / ENERGY_MODEL.baselineDieselLph) * 100;

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start end', 'end start'],
  });
  const scrollSweep = useTransform(scrollYProgress, [0, 1], [0.28, 1]);
  const scrollShift = useTransform(scrollYProgress, [0, 1], [-8, 8]);

  const [autoHour, setAutoHour] = useState(12);
  const [scrubHour, setScrubHour] = useState<number | null>(null);
  const [hoveredCol, setHoveredCol] = useState<number | null>(null);

  useEffect(() => {
    if (reduced || !inView || scrubHour !== null) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setAutoHour(prev => (prev + 1) % 24);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [inView, reduced, scrubHour]);

  const activeHour = scrubHour ?? autoHour;
  const point = selected.carbon[activeHour] ?? selected.carbon[12];
  const minCarbon = Math.min(...selected.carbon.map(item => item.gramsCo2PerKwh));
  const maxCarbon = Math.max(...selected.carbon.map(item => item.gramsCo2PerKwh));
  const carbonSpan = Math.max(maxCarbon - minCarbon, 1);

  const waveWidth = 240;
  const waveHeight = 44;
  const wavePoints = selected.carbon
    .map((item, idx) => {
      const x = (idx / 23) * (waveWidth - 8) + 4;
      const normalized = (item.gramsCo2PerKwh - minCarbon) / carbonSpan;
      const y = waveHeight - 7 - normalized * (waveHeight - 14);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const waveArea = `4,${waveHeight - 4} ${wavePoints} ${waveWidth - 4},${waveHeight - 4}`;
  const cursorX = (activeHour / 23) * (waveWidth - 8) + 4;
  const cursorNorm = (point.gramsCo2PerKwh - minCarbon) / carbonSpan;
  const cursorY = waveHeight - 7 - cursorNorm * (waveHeight - 14);

  const bestReturnEmpty =
    selected.route.backhauls.find(b => b.emptyRatePercent !== undefined)?.emptyRatePercent ?? 4.8;

  function onCarbonPointerMove(event: PointerEvent<HTMLDivElement>) {
    const svg = event.currentTarget.querySelector('.footprint-wave-box');
    const box = (svg ?? event.currentTarget).getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - box.left) / Math.max(box.width, 1)));
    setScrubHour(Math.round(ratio * 23));
  }

  return (
    <section ref={sectionRef} className="overview-section" aria-labelledby="problem-title">
      <div className="overview-section-heading">
        <div className="footprint-heading-group">
          <h2 id="problem-title">Cold freight footprint</h2>
          <div className="footprint-live-ticker" aria-live="off">
            <Activity size={14} className="live-ticker-icon" aria-hidden="true" />
            <span className="kvt-metric">
              {point.label} · {point.gramsCo2PerKwh} g/kWh
            </span>
          </div>
        </div>

        <LayoutGroup id="overview-corridor">
          <div className="segment-control overview-corridors" role="group" aria-label="Demo corridor">
            {(['jeju', 'da-nang'] as const).map(id => (
              <button type="button" aria-pressed={id === corridor} key={id} onClick={() => onCorridor(id)}>
                {id === corridor && (
                  <motion.span className="active-segment" layoutId={reduced ? undefined : 'overview-corridor'} />
                )}
                <span>
                  {CORRIDORS[id].name} {CORRIDORS[id].countryCode}
                </span>
                <small className="kvt-metric">{CORRIDORS[id].averageCarbonGrams} g/kWh</small>
              </button>
            ))}
          </div>
        </LayoutGroup>
      </div>

      <div className="overview-metrics">
        <div
          className={hoveredCol === 0 ? 'metric-col active' : 'metric-col'}
          onPointerEnter={() => setHoveredCol(0)}
          onPointerMove={onCarbonPointerMove}
          onPointerLeave={() => {
            setHoveredCol(null);
            setScrubHour(null);
          }}
        >
          <span className="metric-col-rail" aria-hidden="true" />
          <motion.strong style={reduced ? undefined : { x: scrollShift }}>
            <AnimatedCounter
              value={selected.averageCarbonGrams}
              decimals={Number.isInteger(selected.averageCarbonGrams) ? 0 : 1}
            />
          </motion.strong>
          <h3>Grid carbon</h3>
          <p className="kvt-metric">g CO₂/kWh · {point.label}</p>
          <div className="footprint-wave-box" aria-hidden="true">
            <svg viewBox={`0 0 ${waveWidth} ${waveHeight}`} preserveAspectRatio="none">
              <polygon points={waveArea} className="footprint-wave-area" />
              <polyline points={wavePoints} className="footprint-wave-line" />
              <polyline
                points={wavePoints}
                pathLength={100}
                className={reduced ? 'footprint-wave-trace static' : 'footprint-wave-trace'}
              />
              <line x1={cursorX} y1={4} x2={cursorX} y2={waveHeight - 4} className="footprint-cursor-line" />
              <circle cx={cursorX} cy={cursorY} r={4} className="footprint-cursor-dot" />
            </svg>
          </div>
        </div>

        <div
          className={hoveredCol === 1 ? 'metric-col active' : 'metric-col'}
          onPointerEnter={() => setHoveredCol(1)}
          onPointerLeave={() => setHoveredCol(null)}
        >
          <span className="metric-col-rail" aria-hidden="true" />
          <strong>
            {hasReturnBaseline ? (
              <AnimatedCounter value={REFERENCE_EMPTY_RATE_PERCENT} suffix="%" />
            ) : (
              <span aria-label="Unavailable">—</span>
            )}
          </strong>
          <h3>Empty miles</h3>
          <p className="kvt-metric">
            {hasReturnBaseline ? `→ ${bestReturnEmpty}% KVT loop` : 'Return benchmark'}
          </p>
          <div className="footprint-shuttle-box" aria-hidden="true">
            <svg viewBox="0 0 240 44">
              <line x1="8" y1="15" x2="232" y2="15" className="shuttle-track-dead" />
              <line x1="8" y1="34" x2="232" y2="34" className="shuttle-track-clean" />
              {/* Extruded 3D Isometric Van (Baseline) */}
              <g className={reduced ? 'shuttle-van-dead static' : 'shuttle-van-dead'}>
                <polygon points="14,7 30,7 34,4 18,4" className="iso-van-roof" />
                <rect x="14" y="7" width="16" height="8" rx="1.5" className="iso-van-side" />
                <polygon points="30,9 35,9 37,15 30,15" className="iso-van-cab" />
              </g>
              {/* Extruded 3D Isometric e-TRU Rigid Truck (KVT) */}
              <g className={reduced ? 'shuttle-rig-clean static' : 'shuttle-rig-clean'}>
                <polygon points="184,23 208,23 213,19 189,19" className="iso-rig-roof" />
                <rect x="184" y="23" width="24" height="10" rx="1.5" className="iso-rig-side" />
                <polygon points="177,26 184,25 184,33 177,33" className="iso-rig-cab" />
              </g>
            </svg>
          </div>
        </div>

        <div
          className={hoveredCol === 2 ? 'metric-col active' : 'metric-col'}
          onPointerEnter={() => setHoveredCol(2)}
          onPointerLeave={() => setHoveredCol(null)}
        >
          <span className="metric-col-rail" aria-hidden="true" />
          <strong>
            <AnimatedCounter value={dieselReduction} suffix="%" />
          </strong>
          <h3>Diesel saved</h3>
          <p className="kvt-metric">
            {ENERGY_MODEL.baselineDieselLph.toFixed(1)} → {ENERGY_MODEL.optimizedDieselLph.toFixed(1)} L/h
          </p>
          <div className="footprint-conduit-box" aria-hidden="true">
            <svg viewBox="0 0 240 22" preserveAspectRatio="none" className="conduit-svg">
              <line x1="6" y1="11" x2="234" y2="11" className="conduit-bg" />
              <line
                x1="6"
                y1="11"
                x2="234"
                y2="11"
                className={reduced ? 'conduit-flow static' : 'conduit-flow'}
              />
            </svg>
            <div className="conduit-meter-track">
              <motion.span
                className="conduit-meter-fill"
                style={reduced ? { scaleX: 0.82 } : { scaleX: scrollSweep }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

