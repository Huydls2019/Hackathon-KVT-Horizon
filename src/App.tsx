import { lazy, Suspense, startTransition, useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { TopControlBar, tabs } from './components/TopControlBar';
import { DemoControls, DEMO_STEP_MS } from './components/DemoControls';
import type { DemoPhase } from './components/DemoControls';
import type { SurfaceId, TabId, Theme } from './components/TopControlBar';
import { OverviewPage } from './components/OverviewPage';
import { AmbientLightCanvas } from './components/AmbientLightCanvas';
import { BootSequence } from './components/BootSequence';
import { playUiTick } from './components/uiSound';
import { uiEase, uiSpring } from './components/motionStyle';
import { Toast } from './components/MotionPrimitives';
import { getCorridorData, getDriverCheckIns, getImpactMetrics, getOrders, hasConfirmedWashTicket, resetDemoData } from './services/api';
import type { ShipmentOrder, Corridor, CorridorId, DriverCheckIn, ImpactKPIs, SimulationMode } from './types/kvt';

const RouteMap = lazy(() => import('./components/RouteMap').then(module => ({ default: module.RouteMap })));
const ChargingScheduler = lazy(() => import('./components/ChargingScheduler').then(module => ({ default: module.ChargingScheduler })));
const BackhaulBooking = lazy(() => import('./components/BackhaulBooking').then(module => ({ default: module.BackhaulBooking })));
const ImpactAndDriver = lazy(() => import('./components/ImpactAndDriver').then(module => ({ default: module.ImpactAndDriver })));

interface CorridorSnapshot {
  corridor: Corridor;
  orders: ShipmentOrder[];
  checkIns: DriverCheckIn[];
  baseline: ImpactKPIs;
  optimized: ImpactKPIs;
}

const PRELOAD_3D_ASSETS = [
  '3d-urban-dawn.jpg',
  '3d-depot-shorepower.jpg',
  '3d-pallet-scanner.jpg',
  '3d-green-backhaul.jpg',
  '3d-convoy-comparison.jpg',
];

export function App() {
  const [corridorId, setCorridorId] = useState<CorridorId>('jeju');
  const [simulationMode, setSimulationMode] = useState<SimulationMode>('optimized');
  const [activeTabId, setActiveTabId] = useState<TabId>(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    return t === 'routing' || t === 'energy' || t === 'booking' || t === 'impact' ? t : 'routing';
  });
  const [mountedByTabId, setMountedByTabId] = useState<Record<TabId, boolean>>(() => ({
    routing: activeTabId === 'routing',
    energy: activeTabId === 'energy',
    booking: activeTabId === 'booking',
    impact: activeTabId === 'impact',
  }));
  const [instantSwitch, setInstantSwitch] = useState(false);
  const [view, setView] = useState<SurfaceId>(() => new URLSearchParams(window.location.search).get('view') === 'tower' ? 'control-tower' : 'overview');
  const reduced = useReducedMotion();
  const [theme, setTheme] = useState<Theme>(() => {
    const th = new URLSearchParams(window.location.search).get('theme');
    return th === 'light' || th === 'dark' ? th : 'dark';
  });
  const [soundEnabled, setSoundEnabled] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#eaf3ee' : '#070807');
  }, [theme]);

  const [snapshot, setSnapshot] = useState<CorridorSnapshot>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetVersion, setResetVersion] = useState(0);
  const [demo, setDemo] = useState<{ phase: DemoPhase; remaining: number; run: number }>({ phase: 'idle', remaining: DEMO_STEP_MS, run: 0 });
  const [presenting, setPresenting] = useState(false);
  const enteredFullscreen = useRef(false);
  const fullscreenPending = useRef(false);
  const stepStarted = useRef<number | null>(null);
  const current = useRef(corridorId);
  const generation = useRef(0);

  useEffect(() => {
    setMountedByTabId(prev => (prev[activeTabId] ? prev : { ...prev, [activeTabId]: true }));
  }, [activeTabId]);

  const refresh = useCallback(async () => {
    const id = current.current;
    const version = ++generation.current;
    setError('');
    try {
      const [data, orders, checkIns, baseline, optimized] = await Promise.all([
        getCorridorData(id),
        getOrders(id),
        getDriverCheckIns(id),
        getImpactMetrics(id, 'baseline'),
        getImpactMetrics(id, 'optimized'),
      ]);
      if (version === generation.current) setSnapshot({ corridor: data, orders, checkIns, baseline, optimized });
    } catch (cause) {
      if (version === generation.current) setError(cause instanceof Error ? cause.message : 'Could not load the corridor.');
      throw cause;
    }
  }, []);

  useEffect(() => { void refresh().catch(() => {}); }, [corridorId, refresh]);

  const snapshotForCorridor = snapshot?.corridor.id === corridorId ? snapshot : undefined;

  // Staggered idle pre-warming of remaining tabs & 3D studio renders so tab switching hits zero mount delay
  useEffect(() => {
    if (view !== 'control-tower' || !snapshotForCorridor) return;
    const next = tabs.find(({ id }) => !mountedByTabId[id]);
    if (!next) return;
    const timer = window.setTimeout(() => {
      startTransition(() => setMountedByTabId(prev => ({ ...prev, [next.id]: true })));
    }, 650);
    return () => window.clearTimeout(timer);
  }, [mountedByTabId, snapshotForCorridor, view]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      PRELOAD_3D_ASSETS.forEach(file => {
        const img = new Image();
        img.src = `${import.meta.env.BASE_URL}${file}`;
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const warmAllTabs = useCallback(() => {
    if (view !== 'control-tower' || !snapshotForCorridor) return;
    startTransition(() => {
      setMountedByTabId({ routing: true, energy: true, booking: true, impact: true });
    });
  }, [snapshotForCorridor, view]);

  const pauseDemo = useCallback(() => {
    const elapsed = stepStarted.current === null ? 0 : performance.now() - stepStarted.current;
    setDemo(previous => previous.phase === 'playing'
      ? { ...previous, phase: 'paused', remaining: Math.max(0, previous.remaining - elapsed) }
      : previous);
  }, []);

  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden) pauseDemo();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [pauseDemo]);

  useEffect(() => {
    function onFullscreenChange() {
      if (document.fullscreenElement === document.documentElement) {
        enteredFullscreen.current = true;
        setPresenting(true);
      } else if (enteredFullscreen.current) {
        enteredFullscreen.current = false;
        setPresenting(false);
      }
    }
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!presenting) return;
    document.documentElement.classList.add('presentation-mode');
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !document.fullscreenElement && !fullscreenPending.current) setPresenting(false);
    }
    document.addEventListener('keydown', onEscape);
    return () => {
      document.documentElement.classList.remove('presentation-mode');
      document.removeEventListener('keydown', onEscape);
    };
  }, [presenting]);

  async function toggleFullscreen() {
    if (fullscreenPending.current) return;
    fullscreenPending.current = true;
    try {
      if (presenting) {
        if (document.fullscreenElement === document.documentElement) await document.exitFullscreen();
        setPresenting(false);
      } else {
        setPresenting(true);
        if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      }
    } catch {
      if (!presenting) setStatus('Press Esc to exit full screen.');
    } finally {
      fullscreenPending.current = false;
    }
  }

  function changeCorridor(id: CorridorId) {
    if (id === current.current) return;
    playUiTick(soundEnabled, 'switch');
    pauseDemo();
    generation.current += 1;
    current.current = id;
    setCorridorId(id);
    setMountedByTabId({
      routing: activeTabId === 'routing',
      energy: activeTabId === 'energy',
      booking: activeTabId === 'booking',
      impact: activeTabId === 'impact',
    });
    setStatus('');
  }

  function changeView(next: SurfaceId) {
    if (next === view) return;
    playUiTick(soundEnabled, 'switch');
    if (next === 'overview') pauseDemo();
    setView(next);
    const url = new URL(window.location.href);
    if (next === 'control-tower') url.searchParams.set('view', 'tower');
    else url.searchParams.delete('view');
    window.history.replaceState(window.history.state, '', url);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function launch(id?: CorridorId) {
    if (id) changeCorridor(id);
    if (demo.phase !== 'idle') setDemo(previous => ({ ...previous, phase: 'idle' }));
    setInstantSwitch(false);
    setActiveTabId('routing');
    changeView('control-tower');
  }

  function playPauseDemo() {
    if (demo.phase === 'playing') {
      pauseDemo();
      return;
    }
    if (demo.phase === 'paused') {
      changeView('control-tower');
      window.scrollTo({ top: 0, behavior: 'instant' });
      setDemo(previous => ({ ...previous, phase: 'playing' }));
      return;
    }
    setInstantSwitch(false);
    setActiveTabId('routing');
    changeView('control-tower');
    window.scrollTo({ top: 0, behavior: 'instant' });
    setDemo(previous => ({ phase: 'playing', remaining: DEMO_STEP_MS, run: previous.run + 1 }));
  }

  const changeTab = useCallback((next: TabId, viaKeyboard = false) => {
    if (next === activeTabId) return;
    playUiTick(soundEnabled, 'tap');
    setDemo(previous => previous.phase === 'playing' || previous.phase === 'paused'
      ? { ...previous, phase: 'paused', remaining: DEMO_STEP_MS }
      : previous.phase === 'finished' ? { ...previous, phase: 'idle' } : previous);
    setInstantSwitch(Boolean(viaKeyboard || reduced));
    setMountedByTabId(prev => (prev[next] ? prev : { ...prev, [next]: true }));
    setActiveTabId(next);
  }, [activeTabId, soundEnabled, reduced]);

  // Keyboard shortcuts: keys 1–4 switch Control Tower tabs instantly (zero keyboard animation)
  useEffect(() => {
    if (view !== 'control-tower') return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      const idx = Number(event.key) - 1;
      if (idx >= 0 && idx < tabs.length) {
        event.preventDefault();
        changeTab(tabs[idx].id, true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [changeTab, view]);

  async function reset() {
    pauseDemo();
    setBusy(true); setStatus(''); setError('');
    try { await resetDemoData(); await refresh(); setResetVersion(value => value + 1); setStatus('Demo reset'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Demo reset failed.'); }
    finally { setBusy(false); }
  }

  const panelKey = `${corridorId}-${resetVersion}`;
  const tabIndex = tabs.findIndex(item => item.id === activeTabId);
  const demoRunning = demo.phase === 'playing' && view === 'control-tower' && !!snapshotForCorridor && !busy && !error;

  useEffect(() => {
    if (!demoRunning) return;
    stepStarted.current = performance.now();
    const timer = window.setTimeout(() => {
      const next = tabs[tabIndex + 1];
      if (next) {
        setInstantSwitch(false);
        setMountedByTabId(prev => (prev[next.id] ? prev : { ...prev, [next.id]: true }));
        setActiveTabId(next.id);
        setDemo(previous => ({ ...previous, remaining: DEMO_STEP_MS }));
        window.scrollTo({ top: 0, behavior: 'instant' });
      } else {
        setDemo(previous => ({ ...previous, phase: 'finished', remaining: 0 }));
      }
    }, demo.remaining);
    return () => {
      window.clearTimeout(timer);
      stepStarted.current = null;
    };
  }, [demoRunning, demo.remaining, tabIndex]);

  const demoControls = <DemoControls phase={demo.phase} step={tabIndex + 1} total={tabs.length} presenting={presenting} disabled={busy}
    onPlayPause={playPauseDemo} onStop={() => setDemo(previous => ({ ...previous, phase: 'idle' }))} onFullscreen={() => { void toggleFullscreen(); }} />;
  const demoProgress = { stepKey: `${activeTabId}-${demo.run}`, phase: demo.phase, remaining: demo.remaining, running: demoRunning };

  const surfaceMotion = reduced ? { transition: { duration: 0 } } : {
    initial: { opacity: 0, y: 16, scale: .98, filter: 'blur(8px)' },
    animate: { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', transitionEnd: { filter: 'none', transform: 'none' } },
    exit: { opacity: 0, y: -8, scale: .99, filter: 'blur(6px)', transition: { duration: .16, ease: uiEase } },
    transition: { duration: .28, ease: uiEase },
  };

  return <MotionConfig reducedMotion="user" transition={uiSpring}>
    <BootSequence corridor={corridorId} />
    {theme === 'light' && <div className="ambient-canvas" aria-hidden="true">
      <AmbientLightCanvas />
    </div>}
    <a href="#main" className="skip-link">Skip to main content</a>
    <TopControlBar view={view} demoControls={demoControls} demoProgress={demoProgress} theme={theme} onThemeChange={next => { playUiTick(soundEnabled, 'switch'); setTheme(next); }} soundEnabled={soundEnabled} onToggleSound={() => { playUiTick(!soundEnabled, 'boot'); setSoundEnabled(!soundEnabled); }} onViewChange={changeView} onWarmTabs={warmAllTabs} tab={activeTabId} corridor={corridorId} mode={simulationMode} busy={busy} onTab={changeTab} onCorridor={changeCorridor} onMode={next => { if (next !== simulationMode) { playUiTick(soundEnabled, 'switch'); pauseDemo(); setSimulationMode(next); } }} onReset={() => { void reset(); }} />
    <main id="main" className="shell main-shell" tabIndex={-1}>
      <AnimatePresence mode="wait" initial={false}>
      {view === 'overview' ? <motion.div key="overview" {...surfaceMotion}><OverviewPage corridor={corridorId} onCorridor={changeCorridor} onLaunch={launch} /></motion.div> : <motion.div key="tower" {...surfaceMotion}>
      {error && <div className="notice danger load-error" role="alert"><CircleAlert size={20} /><div>{error}</div><button type="button" className="button secondary" onClick={() => { void refresh().catch(() => {}); }}>Retry</button></div>}
      {!snapshotForCorridor ? !error && <div className="empty-state" role="status"><LoaderCircle className="spinner" size={23} /> Loading corridor…</div> : (
        <div className="tab-panels">
          {tabs.map(({ id }, idx) => {
            const isActive = activeTabId === id;
            const offset = idx === tabIndex ? 0 : idx < tabIndex ? -1 : 1;
            const isMounted = mountedByTabId[id];
            return (
              <div
                key={`${panelKey}-${id}`}
                id={`panel-${id}`}
                role="tabpanel"
                aria-labelledby={`tab-${id}`}
                data-tab-active={isActive ? 'true' : 'false'}
                inert={!isActive}
                aria-hidden={isActive ? undefined : true}
                tabIndex={isActive ? 0 : -1}
                className={`tab-slot${isActive ? ' is-active' : ''}${instantSwitch || reduced ? ' no-motion' : ''}`}
                style={{ '--slot-offset': offset } as CSSProperties}
              >
                {isMounted && (
                  <Suspense fallback={<div role="status" className="empty-state">Loading…</div>}>
                    {id === 'routing' && (
                      <RouteMap
                        corridor={snapshotForCorridor.corridor}
                        mode={simulationMode}
                        theme={theme}
                        isActiveTab={isActive}
                        demoPlayback={demo.phase === 'idle' ? undefined : demoRunning ? 'running' : 'paused'}
                        onDemoSeek={pauseDemo}
                      />
                    )}
                    {id === 'energy' && <ChargingScheduler isActiveTab={isActive} corridor={snapshotForCorridor.corridor} mode={simulationMode} />}
                    {id === 'booking' && (
                      <BackhaulBooking
                        presenting={presenting || demoRunning}
                        corridor={snapshotForCorridor.corridor}
                        orders={snapshotForCorridor.orders}
                        mode={simulationMode}
                        busy={busy}
                        onSaved={refresh}
                        washTicketConfirmed={hasConfirmedWashTicket(snapshotForCorridor.checkIns, corridorId)}
                      />
                    )}
                    {id === 'impact' && (
                      <ImpactAndDriver
                        corridor={snapshotForCorridor.corridor}
                        mode={simulationMode}
                        baseline={snapshotForCorridor.baseline}
                        optimized={snapshotForCorridor.optimized}
                        checkIns={snapshotForCorridor.checkIns}
                        onSaved={refresh}
                        busy={busy}
                      />
                    )}
                  </Suspense>
                )}
              </div>
            );
          })}
        </div>
      )}
      </motion.div>}
      </AnimatePresence>
      <footer className="app-footer"><span>KVT · Team 8</span><span>Global Net-Zero AI Co-Lab & Hackathon 2026</span></footer>
    </main>
    <Toast message={status || undefined} onDismiss={() => setStatus('')} duration={2500} />
  </MotionConfig>;
}
