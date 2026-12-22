import { formatWindow } from './chargeWindow';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { motion, useInView, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion';
import { ArrowRight, BatteryCharging, MapPin, PackageCheck, Pause, Play, PlugZap, Sun, Truck } from 'lucide-react';
import { CORRIDORS, SURPLUS_WINDOW, ENERGY_MODEL, LFP_SELF_DISCHARGE } from '../mocks/corridorData';
import type { CorridorId } from '../types/kvt';
import { GlowButton } from './MotionPrimitives';
import { PointerNetworkCanvas } from './PointerNetworkCanvas';
import { OverviewScrollBackdrop } from './OverviewScrollBackdrop';
import { OperatingConstraints } from './OperatingConstraints';
import { DailyOperations } from './DailyOperations';
import { CorridorFootprint } from './CorridorFootprint';
import { uiEase, uiSpring } from './motionStyle';

const pipelinePath = 'M100 54H500Q549 54 549 106V110Q549 166 500 166H100';

const energyPaths = [
  'M100 54H300',
  'M100 54H300',
  'M300 54H500',
  'M500 54Q549 54 549 106V110Q549 166 500 166',
  'M500 166H100',
];

const steps = [
  { label: 'Solar & wind', detail: 'Midday surplus charge', value: formatWindow(SURPLUS_WINDOW), icon: Sun },
  { label: 'Shore power', detail: 'Depot shore power', value: ENERGY_MODEL.shorePowerKwh + ' kWh/day', icon: PlugZap },
  { label: 'LFP e-TRU', detail: 'Overnight LFP hold', value: LFP_SELF_DISCHARGE.overnight, icon: BatteryCharging },
  { label: 'Quiet zone', detail: 'Quiet urban battery', value: '300 m radius', icon: Truck },
  { label: 'Backhaul', detail: 'Return bay capacity', value: '8 pallets', icon: PackageCheck },
] as const;

function Pipeline() {
  const [selected, setSelected] = useState<number>();
  const [hovered, setHovered] = useState<number>();
  const [cycle, setCycle] = useState(0);
  const [engaged, setEngaged] = useState(false);
  const [paused, setPaused] = useState(false);
  const scrubbing = useRef<number | null>(null);
  const diagramRef = useRef<HTMLDivElement>(null);
  const nodeRef = useRef<HTMLElement>(null);

  const visible = useInView(nodeRef, { amount: .25 });
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: nodeRef, offset: ['start start', 'end start'] });
  const drift = useTransform(scrollYProgress, [0, 1], [0, 19]);
  const active = hovered ?? selected ?? cycle;
  const node = steps[active];
  const rotating = visible && !reduced && !engaged && !paused && selected === undefined;

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setCycle(index => (index + 1) % steps.length);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [rotating]);

  function scrubToPoint(clientX: number, clientY: number) {
    const nodes = diagramRef.current?.querySelectorAll<HTMLButtonElement>('.pipeline-node');
    if (!nodes?.length) return;
    let best = 0;
    let minDist = Infinity;
    nodes.forEach((button, index) => {
      const box = button.getBoundingClientRect();
      const dist = Math.hypot(clientX - (box.left + box.width / 2), clientY - (box.top + box.height / 2));
      if (dist < minDist) { minDist = dist; best = index; }
    });
    setSelected(best);
  }

  function onDiagramPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    if (scrubbing.current !== null) return;
    scrubbing.current = event.pointerId;
    setHovered(undefined);
    event.currentTarget.dataset.scrubbing = 'true';
    setEngaged(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubToPoint(event.clientX, event.clientY);
  }

  function onDiagramPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (scrubbing.current !== event.pointerId) return;
    scrubToPoint(event.clientX, event.clientY);
  }

  function onDiagramPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (scrubbing.current !== event.pointerId) return;
    scrubbing.current = null;
    delete event.currentTarget.dataset.scrubbing;
    setEngaged(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  return <motion.figure ref={nodeRef} className="pipeline" aria-labelledby="pipeline-title" style={reduced ? undefined : { y: drift }}
    onPointerEnter={() => setEngaged(true)} onPointerLeave={() => { if (scrubbing.current === null) setEngaged(false); }}
    onFocus={() => setEngaged(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setEngaged(false); }}>
    <figcaption className="pipeline-head">
      <h2 id="pipeline-title">Cold-chain system</h2>
      <div className="pipeline-tools"><span>Drag to explore</span>
        {!reduced && <button type="button" className="icon-button pipeline-toggle" aria-label={paused || selected !== undefined ? 'Play pipeline preview' : 'Pause pipeline preview'}
          onClick={() => { if (paused || selected !== undefined) { setPaused(false); setSelected(undefined); } else setPaused(true); }}>
          {paused || selected !== undefined ? <Play size={15} /> : <Pause size={15} />}
        </button>}
      </div>
    </figcaption>
    <div ref={diagramRef} className="pipeline-diagram" onPointerDown={onDiagramPointerDown} onPointerMove={onDiagramPointerMove} onPointerUp={onDiagramPointerUp} onLostPointerCapture={onDiagramPointerUp} onPointerCancel={onDiagramPointerUp}>
      <svg className="pipeline-wiring" viewBox="0 0 600 220" preserveAspectRatio="none" aria-hidden="true">
        <path d={pipelinePath} fill="none" stroke="var(--line)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d={pipelinePath} className="pipeline-active-path" fill="none" stroke="var(--sage)" strokeWidth="2"
          pathLength={100} strokeDasharray={[2, 23, 46, 77, 100][active] + ' 100'} />
        {visible && !reduced && !paused && <g className="pipeline-energy" key={active}>
          {[0, -1.3].map(delay => <g key={delay}><circle r={8} className="orb-halo" /><circle r={3.6} className="orb-core" />
            <animateMotion path={energyPaths[active]} begin={delay + 's'} dur="2.6s" repeatCount="indefinite" />
          </g>)}
        </g>}
        <path d="M177 49l6 5-6 5 M377 49l6 5-6 5 M544 105l5 6 5-6 M288 161l-6 5 6 5" fill="none" stroke="var(--sage)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
      </svg>
      {steps.map(({ icon: Icon, label }, index) => <motion.button whileHover={reduced ? undefined : 'lift'} whileTap={reduced ? undefined : { scale: .97 }} key={label} type="button" aria-pressed={selected === index} className={active === index ? 'pipeline-node current' : 'pipeline-node'}
        onPointerEnter={event => { if (event.pointerType === 'mouse' && scrubbing.current === null) setHovered(index); }} onPointerLeave={() => setHovered(undefined)} onClick={() => setSelected(index)}>
        {active === index && <motion.span className="pipeline-selection" layoutId={reduced ? undefined : 'pipeline-selection'} />}
        <motion.span className="pipeline-symbol" variants={{ lift: { scale: 1.05, y: -3 } }} transition={uiSpring}><Icon size={21} strokeWidth={1.7} /></motion.span>
        <span>{label}</span>
      </motion.button>)}
    </div>
    <div className="pipeline-readout" aria-live={hovered === undefined && selected !== undefined ? 'polite' : 'off'}>
      <motion.div className="pipeline-reading" key={active} initial={reduced ? false : { opacity: .82, y: 3 }}
        animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : .17, ease: uiEase }}>
        <strong className="kvt-metric">{node.value}</strong><span>{node.detail}</span>
      </motion.div>
    </div>
  </motion.figure>;
}

interface Props {
  corridor: CorridorId;
  onCorridor: (id: CorridorId) => void;
  onLaunch: (id?: CorridorId) => void;
}

export function OverviewPage({ corridor, onCorridor, onLaunch }: Props) {
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, uiSpring);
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
    <motion.div className="scroll-progress" style={{ scaleX: reduced ? scrollYProgress : progress }} aria-hidden="true" />
    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="hero-copy">
        <h1 id="landing-title" aria-label="Cold freight on cleaner power">
          <span aria-hidden="true">{['Cold', 'freight'].map((word, index) => <Fragment key={word}>{index > 0 && ' '}<span className="hero-word"><motion.span
            initial={reduced ? false : { y: '104%', filter: 'blur(8px)' }} animate={{ y: '0%', filter: 'blur(0px)' }} whileHover={reduced ? undefined : { y: -4, skewX: -6 }} transition={{ duration: reduced ? 0 : .52, ease: uiEase, delay: reduced ? 0 : .05 * index }}>{word}</motion.span></span></Fragment>)}</span>
          <em aria-hidden="true">{['on', 'cleaner', 'power'].map((word, index) => <Fragment key={word}>{index > 0 && ' '}<span className="hero-word"><motion.span
            initial={reduced ? false : { y: '104%', filter: 'blur(8px)' }} animate={{ y: '0%', filter: 'blur(0px)' }} whileHover={reduced ? undefined : { y: -3, skewX: 5 }} transition={{ duration: reduced ? 0 : .56, ease: uiEase, delay: reduced ? 0 : .1 + .05 * index }}>{word}</motion.span></span></Fragment>)}</em>
        </h1>
        <div className="hero-cta-row">
          <GlowButton className="open-demo" onClick={() => onLaunch(corridor)}>Enter Control Tower <ArrowRight size={18} /></GlowButton>
          <span className="hero-corridor-label"><MapPin size={15} /> {selected.name}, {selected.countryCode}</span>
        </div>
      </div>
      <Pipeline />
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
