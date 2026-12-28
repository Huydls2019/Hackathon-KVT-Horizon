import { formatWindow } from './chargeWindow';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion, useScroll } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Box, Image as ImageIcon, MapPin, PackageCheck, Pause, Play, Sun, Truck } from 'lucide-react';
import { CORRIDORS, SURPLUS_WINDOW } from '../mocks/corridorData';
import type { CorridorId } from '../types/kvt';
import type { TabId } from './TopControlBar';
import { GlowButton } from './MotionPrimitives';
import { PointerNetworkCanvas } from './PointerNetworkCanvas';
import { OverviewScrollBackdrop } from './OverviewScrollBackdrop';
import { OperatingConstraints } from './OperatingConstraints';
import { DailyOperations } from './DailyOperations';
import { CorridorFootprint } from './CorridorFootprint';
import { TeamSection } from './TeamSection';
import { ColdChainScene, type ColdChainSceneKind } from './scenes/ColdChainScene';
import { sparkFromClick } from './sparkFx';
import { uiEase } from './motionStyle';

interface CycleStep {
  index: string;
  label: string;
  time: string;
  image: string;
  alt: string;
  badge: string;
  summary: string;
  ctaLabel: string;
  targetTab: TabId;
  fxKind: 'dawn' | 'charge' | 'collect';
  threeScene: ColdChainSceneKind;
  icon: typeof Sun;
}

function getCycleSteps(): CycleStep[] {
  const base = import.meta.env.BASE_URL;
  return [
    {
      index: '01',
      label: 'Deliver',
      time: '04:00',
      image: `${base}hero-step-deliver.jpg`,
      alt: 'Electric refrigerated truck delivering quietly along a dawn city avenue',
      badge: '04:00',
      summary: 'Delivers F&B quietly on battery — zero diesel noise in city zones.',
      ctaLabel: 'View Route',
      targetTab: 'routing',
      fxKind: 'dawn',
      threeScene: 'highway-convoy',
      icon: Truck,
    },
    {
      index: '02',
      label: 'Charge',
      time: '10–14h',
      image: `${base}hero-step-charge.jpg`,
      alt: 'Cold-storage depot pre-cooling e-TRU trucks with rooftop solar and wind turbines',
      badge: formatWindow(SURPLUS_WINDOW),
      summary: 'Pre-cools at the depot using clean midday solar & wind power.',
      ctaLabel: 'View Schedule',
      targetTab: 'energy',
      fxKind: 'charge',
      threeScene: 'depot-shorepower',
      icon: Sun,
    },
    {
      index: '03',
      label: 'Collect',
      time: '14:00+',
      image: `${base}hero-step-collect.jpg`,
      alt: 'Electric refrigerated truck loading fresh produce at a sunlit farm cooperative dock',
      badge: '14:00+',
      summary: 'Picks up safe local produce on the way back instead of driving empty.',
      ctaLabel: 'Try 3D Loading',
      targetTab: 'booking',
      fxKind: 'collect',
      threeScene: 'reefer-bay',
      icon: PackageCheck,
    },
  ];
}

function DailyCycleShowcase({
  corridor,
  onLaunch,
}: {
  corridor: CorridorId;
  onLaunch: (id?: CorridorId, tab?: TabId) => void;
}) {
  const steps = getCycleSteps();
  const selectedCorridor = CORRIDORS[corridor];
  const [selected, setSelected] = useState(0);
  const [hovered, setHovered] = useState<number>();
  const [engaged, setEngaged] = useState(false);
  const [paused, setPaused] = useState(false);
  const [live3d, setLive3d] = useState(false);
  const tabsRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const visible = useInView(figureRef, { amount: 0.25 });
  const reduced = useReducedMotion();
  const active = hovered ?? selected;
  const activeStep = steps[active] ?? steps[0];
  const rotating = visible && !reduced && !engaged && !paused && !live3d;
  const fxActive = visible && !reduced && !paused;

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setSelected(index => (index + 1) % steps.length);
    }, 4400);
    return () => window.clearInterval(timer);
  }, [rotating, steps.length]);

  function onStagePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (reduced || live3d || event.pointerType !== 'mouse' || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
    const ny = (event.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
    stageRef.current.style.setProperty('--px', `${(nx * -12).toFixed(2)}px`);
    stageRef.current.style.setProperty('--py', `${(ny * -8).toFixed(2)}px`);
  }

  function resetStageParallax() {
    if (!stageRef.current) return;
    stageRef.current.style.setProperty('--px', '0px');
    stageRef.current.style.setProperty('--py', '0px');
  }

  function onTabsKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = ({
      ArrowLeft: active - 1,
      ArrowRight: active + 1,
      Home: 0,
      End: steps.length - 1,
    } as Record<string, number>)[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const wrapped = (next + steps.length) % steps.length;
    setSelected(wrapped);
    tabsRef.current?.querySelectorAll<HTMLButtonElement>('.cycle-tab')[wrapped]?.focus();
  }

  return (
    <figure
      ref={figureRef}
      className="cycle-card"
      aria-labelledby="pipeline-title"
      onPointerEnter={() => setEngaged(true)}
      onPointerLeave={() => { setEngaged(false); setHovered(undefined); }}
      onFocus={() => setEngaged(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setEngaged(false); }}
    >
      <figcaption className="cycle-head">
        <div className="cycle-head-left">
          <h2 id="pipeline-title">How one KVT truck works</h2>
          <span className="cycle-corridor-tag kvt-metric">
            {selectedCorridor.name} {selectedCorridor.countryCode}
          </span>
        </div>
        <div className="cycle-head-actions">
          <button
            type="button"
            className={live3d ? 'cycle-mode-btn is-active' : 'cycle-mode-btn'}
            aria-pressed={live3d}
            onClick={event => {
              sparkFromClick(event, live3d ? 'mint' : 'solar');
              setLive3d(prev => !prev);
            }}
            title={live3d ? 'Switch to 3D scenic visual' : 'Inspect interactive 3D model'}
          >
            {live3d ? <ImageIcon size={12} aria-hidden="true" /> : <Box size={12} aria-hidden="true" />}
            <span>{live3d ? 'Visual' : '3D Live'}</span>
          </button>
          {!reduced && !live3d && (
            <button
              type="button"
              className="icon-button cycle-toggle"
              aria-label={paused ? 'Play daily cycle preview' : 'Pause daily cycle preview'}
              title={paused ? 'Play preview' : 'Pause preview'}
              onClick={() => setPaused(prev => !prev)}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
            </button>
          )}
        </div>
      </figcaption>

      <div
        ref={stageRef}
        className="cycle-stage"
        data-paused={fxActive ? 'false' : 'true'}
        onPointerMove={onStagePointerMove}
        onPointerLeave={resetStageParallax}
      >
        {live3d ? (
          <div className="cycle-three-wrap">
            <ColdChainScene
              scene={activeStep.threeScene}
              consolidated
              pallets={6}
              approved
              chargeTone="clean"
              ariaLabel={`Interactive 3D view for ${activeStep.label}`}
            />
          </div>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${corridor}-${activeStep.index}`}
              className="cycle-media-wrap"
              initial={reduced ? false : { opacity: 0, scale: 1.015 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.99, transition: { duration: 0.16, ease: uiEase } }}
              transition={{ duration: reduced ? 0 : 0.26, ease: uiEase }}
            >
              <div className="cycle-parallax-layer">
                <img
                  src={activeStep.image}
                  alt={activeStep.alt}
                  className={fxActive ? 'cycle-img is-animated' : 'cycle-img'}
                />
              </div>
              <span className={`cycle-fx-sweep fx-${activeStep.fxKind}`} aria-hidden="true" />
              <span className="cycle-live-vignette" aria-hidden="true" />
            </motion.div>
          </AnimatePresence>
        )}
        <span className="cycle-badge kvt-metric">
          <i className={fxActive ? 'cycle-live-dot is-live' : 'cycle-live-dot'} aria-hidden="true" />
          {activeStep.badge}
        </span>
      </div>

      <div className="cycle-caption-bar" aria-live={hovered === undefined ? 'polite' : 'off'}>
        <p className="cycle-summary">{activeStep.summary}</p>
        <button
          type="button"
          className="cycle-jump-btn"
          onClick={() => onLaunch(corridor, activeStep.targetTab)}
        >
          <span>{activeStep.ctaLabel}</span>
          <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>

      <div
        ref={tabsRef}
        className="cycle-tabs"
        data-rotating={rotating ? 'true' : 'false'}
        role="tablist"
        aria-label="Three daily steps"
        onKeyDown={onTabsKeyDown}
      >
        {steps.map((step, index) => {
          const Icon = step.icon;
          const isCurrent = active === index;
          return (
            <button
              key={step.index}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              tabIndex={isCurrent ? 0 : -1}
              className={isCurrent ? 'cycle-tab is-current' : 'cycle-tab'}
              onPointerEnter={event => {
                if (event.pointerType === 'mouse') setHovered(index);
              }}
              onPointerLeave={() => setHovered(undefined)}
              onClick={event => {
                sparkFromClick(event, step.fxKind === 'charge' ? 'solar' : 'mint');
                setSelected(index);
              }}
            >
              <span className="cycle-tab-bar" aria-hidden="true" />
              <span className="cycle-tab-top">
                <Icon size={14} strokeWidth={1.9} aria-hidden="true" />
                <strong>{step.label}</strong>
              </span>
              <time className="kvt-metric">{step.time}</time>
            </button>
          );
        })}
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
      <DailyCycleShowcase corridor={corridor} onLaunch={onLaunch} />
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

    <TeamSection />
  </div>;
}
