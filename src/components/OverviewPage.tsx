import { formatWindow } from './chargeWindow';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { motion, useInView, useReducedMotion, useScroll } from 'framer-motion';
import { ArrowRight, ArrowUpRight, BatteryCharging, MapPin, PackageCheck, Pause, Play, PlugZap, Sun, Truck } from 'lucide-react';
import { CORRIDORS, SURPLUS_WINDOW, ENERGY_MODEL, LFP_SELF_DISCHARGE } from '../mocks/corridorData';
import type { CorridorId } from '../types/kvt';
import type { TabId } from './TopControlBar';
import { GlowButton } from './MotionPrimitives';
import { PointerNetworkCanvas } from './PointerNetworkCanvas';
import { OverviewScrollBackdrop } from './OverviewScrollBackdrop';
import { OperatingConstraints } from './OperatingConstraints';
import { DailyOperations } from './DailyOperations';
import { CorridorFootprint } from './CorridorFootprint';
import { uiEase } from './motionStyle';

interface ArchStage {
  index: string;
  label: string;
  role: string;
  metric: string;
  detail: string;
  ratio: number;
  targetTab: TabId;
  ctaLabel: string;
  icon: typeof Sun;
}

function getArchitectureStages(corridorId: CorridorId): ArchStage[] {
  const data = CORRIDORS[corridorId];
  const middayRange = `${data.middayCarbonRange[0]}–${data.middayCarbonRange[1]} g/kWh`;
  return [
    {
      index: '01',
      label: 'Solar & wind',
      role: 'Midday surplus dispatch',
      metric: formatWindow(SURPLUS_WINDOW),
      detail: `${data.name} midday grid · ${middayRange}`,
      ratio: corridorId === 'jeju' ? 0.62 : 0.78,
      targetTab: 'energy',
      ctaLabel: 'Open Carbon Scheduler',
      icon: Sun,
    },
    {
      index: '02',
      label: 'Shore power',
      role: '3-phase depot pre-cool',
      metric: `${ENERGY_MODEL.shorePowerKwh} kWh/day`,
      detail: `${data.depot.name}`,
      ratio: 0.84,
      targetTab: 'energy',
      ctaLabel: 'Open Carbon Scheduler',
      icon: PlugZap,
    },
    {
      index: '03',
      label: 'LFP e-TRU',
      role: 'Overnight thermal hold',
      metric: LFP_SELF_DISCHARGE.overnight,
      detail: `Self-discharge reserve · ${ENERGY_MODEL.optimizedDieselLph.toFixed(1)} L/h active`,
      ratio: 0.92,
      targetTab: 'energy',
      ctaLabel: 'Open Carbon Scheduler',
      icon: BatteryCharging,
    },
    {
      index: '04',
      label: 'Quiet zone',
      role: 'Zero-diesel urban geofence',
      metric: '300 m radius',
      detail: `${data.morningStops.length} morning stops · battery mode`,
      ratio: 0.76,
      targetTab: 'routing',
      ctaLabel: 'Open Route Simulation',
      icon: Truck,
    },
    {
      index: '05',
      label: 'Backhaul bay',
      role: '2–6 °C · Class 0 screening',
      metric: `${data.truck.maxPallets} pallets`,
      detail: `${data.truck.maxPayloadKg.toLocaleString('en-US')} kg max · ${data.pickupStops.length} return ${data.pickupStops.length === 1 ? 'farm' : 'farms'}`,
      ratio: 1,
      targetTab: 'booking',
      ctaLabel: 'Open Backhaul Booking',
      icon: PackageCheck,
    },
  ];
}

function SystemArchitectureLedger({
  corridor,
  onLaunch,
}: {
  corridor: CorridorId;
  onLaunch: (id?: CorridorId, tab?: TabId) => void;
}) {
  const stages = getArchitectureStages(corridor);
  const selectedCorridor = CORRIDORS[corridor];
  const [selected, setSelected] = useState<number>();
  const [hovered, setHovered] = useState<number>();
  const [cycle, setCycle] = useState(0);
  const [engaged, setEngaged] = useState(false);
  const [paused, setPaused] = useState(false);
  const scrubbing = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLElement>(null);

  const visible = useInView(figureRef, { amount: 0.25 });
  const reduced = useReducedMotion();
  const active = hovered ?? selected ?? cycle;
  const activeStage = stages[active] ?? stages[0];
  const rotating = visible && !reduced && !engaged && !paused && selected === undefined;

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setCycle(index => (index + 1) % stages.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [rotating, stages.length]);

  function scrubToPointer(clientY: number) {
    const rows = listRef.current?.querySelectorAll<HTMLButtonElement>('.arch-row');
    if (!rows?.length) return;
    let best = 0;
    let minDist = Infinity;
    rows.forEach((row, index) => {
      const box = row.getBoundingClientRect();
      const dist = Math.abs(clientY - (box.top + box.height / 2));
      if (dist < minDist) {
        minDist = dist;
        best = index;
      }
    });
    setSelected(best);
  }

  function onListPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || scrubbing.current !== null) return;
    scrubbing.current = event.pointerId;
    setHovered(undefined);
    event.currentTarget.dataset.scrubbing = 'true';
    setEngaged(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubToPointer(event.clientY);
  }

  function onListPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (scrubbing.current !== event.pointerId) return;
    scrubToPointer(event.clientY);
  }

  function onListPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (scrubbing.current !== event.pointerId) return;
    scrubbing.current = null;
    delete event.currentTarget.dataset.scrubbing;
    setEngaged(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function onListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = ({
      ArrowUp: active - 1,
      ArrowDown: active + 1,
      Home: 0,
      End: stages.length - 1,
    } as Record<string, number>)[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const wrapped = (next + stages.length) % stages.length;
    setSelected(wrapped);
    listRef.current?.querySelectorAll<HTMLButtonElement>('.arch-row')[wrapped]?.focus();
  }

  return (
    <figure
      ref={figureRef}
      className="arch-ledger"
      aria-labelledby="pipeline-title"
      onPointerEnter={() => setEngaged(true)}
      onPointerLeave={() => { if (scrubbing.current === null) setEngaged(false); }}
      onFocus={() => setEngaged(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setEngaged(false); }}
    >
      <span className="arch-corner tl" aria-hidden="true" />
      <span className="arch-corner tr" aria-hidden="true" />
      <span className="arch-corner bl" aria-hidden="true" />
      <span className="arch-corner br" aria-hidden="true" />

      <figcaption className="arch-head">
        <div className="arch-head-left">
          <span className="arch-eyebrow kvt-metric">SYSTEM ARCHITECTURE</span>
          <h2 id="pipeline-title" className="arch-corridor-spec kvt-metric">
            {selectedCorridor.name} {selectedCorridor.countryCode} · {selectedCorridor.averageCarbonGrams} g/kWh
          </h2>
        </div>
        <div className="arch-head-right">
          <span className="arch-step-count kvt-metric">{activeStage.index} / 0{stages.length}</span>
          {!reduced && (
            <button
              type="button"
              className="icon-button arch-toggle"
              aria-label={paused || selected !== undefined ? 'Resume sequence' : 'Pause sequence'}
              title={paused || selected !== undefined ? 'Resume sequence' : 'Pause sequence'}
              onClick={() => {
                if (paused || selected !== undefined) {
                  setPaused(false);
                  setSelected(undefined);
                } else {
                  setPaused(true);
                }
              }}
            >
              {paused || selected !== undefined ? <Play size={13} /> : <Pause size={13} />}
            </button>
          )}
        </div>
      </figcaption>

      <div className="arch-progress-rail" aria-hidden="true">
        <span
          className="arch-progress-fill"
          style={{ transform: `scaleX(${(active + 1) / stages.length})` }}
        />
      </div>

      <div
        ref={listRef}
        className="arch-rows"
        role="listbox"
        aria-label="Cold-chain system stages"
        onPointerDown={onListPointerDown}
        onPointerMove={onListPointerMove}
        onPointerUp={onListPointerUp}
        onPointerCancel={onListPointerUp}
        onLostPointerCapture={onListPointerUp}
        onKeyDown={onListKeyDown}
      >
        {stages.map((stage, index) => {
          const Icon = stage.icon;
          const isCurrent = active === index;
          return (
            <button
              key={stage.index}
              type="button"
              role="option"
              aria-selected={isCurrent}
              className={isCurrent ? 'arch-row is-current' : 'arch-row'}
              onPointerEnter={event => {
                if (event.pointerType === 'mouse' && scrubbing.current === null) setHovered(index);
              }}
              onPointerLeave={() => setHovered(undefined)}
              onClick={() => setSelected(index)}
            >
              <span className="arch-row-bar" aria-hidden="true" />
              <span className="arch-row-idx kvt-metric">{stage.index}</span>
              <span className="arch-row-icon" aria-hidden="true"><Icon size={15} strokeWidth={1.8} /></span>
              <span className="arch-row-main">
                <span className="arch-row-title">{stage.label}</span>
                <span className="arch-row-role">{stage.role}</span>
              </span>
              <strong className="arch-row-metric kvt-metric">{stage.metric}</strong>
            </button>
          );
        })}
      </div>

      <div className="arch-foot" aria-live={hovered === undefined && selected !== undefined ? 'polite' : 'off'}>
        <div className="arch-foot-info">
          <div className="arch-foot-meter-row">
            <span className="arch-foot-detail kvt-metric">{activeStage.detail}</span>
            <span className="arch-foot-pct kvt-metric">{Math.round(activeStage.ratio * 100)}%</span>
          </div>
          <div className="arch-foot-track" aria-hidden="true">
            <span
              className="arch-foot-fill"
              style={{ transform: `scaleX(${activeStage.ratio})` }}
            />
          </div>
        </div>
        <button
          type="button"
          className="arch-jump-btn"
          onClick={() => onLaunch(corridor, activeStage.targetTab)}
        >
          <span>{activeStage.ctaLabel}</span>
          <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>
    </figure>
  );
}

interface Props {
  corridor: CorridorId;
  onCorridor: (id: CorridorId) => void;
  onLaunch: (id?: CorridorId, tab?: TabId) => void;
}

export function OverviewPage({ corridor, onCorridor, onLaunch }: Props) {
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const selected = CORRIDORS[corridor];
  const reveal = {
    initial: reduced ? (false as const) : { opacity: 0, y: 12 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: .14 },
    transition: { duration: reduced ? 0 : .32, ease: uiEase },
  };

  return <div className="landing">
    <PointerNetworkCanvas />
    <OverviewScrollBackdrop corridor={corridor} />
    <motion.div className="scroll-progress" style={{ scaleX: scrollYProgress }} aria-hidden="true" />
    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="hero-copy">
        <h1 id="landing-title" aria-label="Cold freight on cleaner power">
          <span aria-hidden="true">{['Cold', 'freight'].map((word, index) => <Fragment key={word}>{index > 0 && ' '}<span className="hero-word"><motion.span
            initial={reduced ? false : { y: '104%', filter: 'blur(6px)' }} animate={{ y: '0%', filter: 'blur(0px)' }} transition={{ duration: reduced ? 0 : .42, ease: uiEase, delay: reduced ? 0 : .035 * index }}>{word}</motion.span></span></Fragment>)}</span>
          <em aria-hidden="true">{['on', 'cleaner', 'power'].map((word, index) => <Fragment key={word}>{index > 0 && ' '}<span className="hero-word"><motion.span
            initial={reduced ? false : { y: '104%', filter: 'blur(6px)' }} animate={{ y: '0%', filter: 'blur(0px)' }} transition={{ duration: reduced ? 0 : .46, ease: uiEase, delay: reduced ? 0 : .07 + .035 * index }}>{word}</motion.span></span></Fragment>)}</em>
        </h1>
        <div className="hero-cta-row">
          <GlowButton className="open-demo" onClick={() => onLaunch(corridor)}>Enter Control Tower <ArrowRight size={18} /></GlowButton>
          <span className="hero-corridor-label"><MapPin size={15} /> {selected.name}, {selected.countryCode}</span>
        </div>
      </div>
      <SystemArchitectureLedger corridor={corridor} onLaunch={onLaunch} />
    </section>

    <motion.div {...reveal}>
      <CorridorFootprint corridor={corridor} onCorridor={onCorridor} />
    </motion.div>

    <motion.div {...reveal}>
      <DailyOperations corridor={selected} />
    </motion.div>

    <motion.div {...reveal}>
      <OperatingConstraints corridor={selected} />
    </motion.div>
  </div>;
}
