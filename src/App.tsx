import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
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
import { SiteFooter } from './components/SiteFooter';
import { useSurfaceSpecularGlow } from './components/sparkFx';
import { CommandPalette, ShortcutSheet, commandIcons, type CommandItem } from './components/CommandPalette';
import { copyShiftBrief } from './components/shiftBrief';
import { estimateColdEnergyKwh, estimateLoadingMinutes, optimizeMissionTour, pathKm } from './components/routeScenario';
import type { ChargingWindowPlan } from './components/routeScenario';
import { createBonusPickup, deleteBonusPickup, getBonusPickups, getCorridorData, getDriverCheckIns, getImpactMetrics, getOrders, hasConfirmedWashTicket, resetDemoData } from './services/api';
import type { ShipmentOrder, Corridor, CorridorId, DriverCheckIn, ImpactKPIs, SimulationMode, BonusPickup, Coordinates } from './types/kvt';
import { SIMULATION_ASSUMPTIONS } from './mocks/corridorData';

const RouteMap = lazy(() => import('./components/RouteMap').then(module => ({ default: module.RouteMap })));
const ChargingScheduler = lazy(() => import('./components/ChargingScheduler').then(module => ({ default: module.ChargingScheduler })));
const BackhaulBooking = lazy(() => import('./components/BackhaulBooking').then(module => ({ default: module.BackhaulBooking })));
const ImpactAndDriver = lazy(() => import('./components/ImpactAndDriver').then(module => ({ default: module.ImpactAndDriver })));

interface CorridorSnapshot {
  corridor: Corridor;
  orders: ShipmentOrder[];
  bonusPickups: BonusPickup[];
  checkIns: DriverCheckIn[];
  baseline: ImpactKPIs;
  optimized: ImpactKPIs;
  backhaulPlan?: {
    distanceKm: number; driveMinutes: number; loadingMinutes: number; arrivalHour: number;
    availableChargeHours: number; requiredChargeHours: number;
    timeFeasible: boolean; chargeFeasible: boolean; coldFeasible: boolean; capacityFeasible: boolean; cargoFeasible: boolean; allStopsVisited: boolean;
    chargingWindows: ChargingWindowPlan[]; chargeKwh: number; chargeShortfallKwh: number; chargingCarbonKg: number;
    lfpRemainingPercent: number; lfpUsedKwh: number; stopOrder: string[]; unservedStops: string[];
    plannedStops: Array<{ name: string; coordinates: Coordinates; roadAccessCoordinates?: Coordinates; kind: 'delivery' | 'pickup' }>;
    missionSegments: Array<{ path: Coordinates[]; startHour: number; endHour: number }>;
    missionChargingWindows: ChargingWindowPlan[]; missionDwellWindows: Array<{ startHour: number; endHour: number }>;
    missionChargingMinutes: number; missionChargingCarbonKg: number;
    nextMissionCoolingKwh: number; nextMissionTargetKwh: number;
  };
}

const PRELOAD_3D_ASSETS = [
  '3d-urban-dawn.jpg',
  '3d-depot-shorepower.jpg',
  '3d-pallet-scanner.jpg',
  '3d-green-backhaul.jpg',
  '3d-convoy-comparison.jpg',
];

export function App() {
  useSurfaceSpecularGlow();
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
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f4f6f5' : '#070807');
  }, [theme]);

  const [snapshot, setSnapshot] = useState<CorridorSnapshot>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetVersion, setResetVersion] = useState(0);
  const [demo, setDemo] = useState<{ phase: DemoPhase; remaining: number; run: number }>({ phase: 'idle', remaining: DEMO_STEP_MS, run: 0 });
  const [presenting, setPresenting] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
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
      const [data, orders, checkIns, baseline, optimized, bonusPickups] = await Promise.all([
        getCorridorData(id),
        getOrders(id),
        getDriverCheckIns(id),
        getImpactMetrics(id, 'baseline'),
        getImpactMetrics(id, 'optimized'),
        getBonusPickups(id),
      ]);
      const approved = orders.filter(order => order.direction === 'backhaul' && order.compatibility.approved);
      const nextMissionOrders = orders.filter(order => order.direction === 'outbound' && order.compatibility.approved);
      const nextMissionCoolingKwh = estimateColdEnergyKwh({
        driveMinutes: pathKm(data.outboundPath) / SIMULATION_ASSUMPTIONS.averageRoadSpeedKmh * 60,
        handlingMinutes: nextMissionOrders.reduce((sum, order) => sum + estimateLoadingMinutes(order), 0),
        weightKg: nextMissionOrders.reduce((sum, order) => sum + order.weightKg, 0),
        pallets: nextMissionOrders.reduce((sum, order) => sum + order.pallets, 0),
      });
      const deliveryStops = nextMissionOrders.reduce((points, order) => {
        const existing = points.find(point => point.name === order.destination.name
          && point.temperatureZone === order.temperatureZone && point.odorClass === order.odorClass
          && point.coordinates.every((value, index) => value === order.destination.coordinates[index]));
        const loadingMinutes = estimateLoadingMinutes(order);
        if (existing) {
          existing.loadingMinutes += loadingMinutes;
          existing.weightKg += order.weightKg;
          existing.pallets += order.pallets;
        } else points.push({ name: order.destination.name, coordinates: order.destination.coordinates, kind: 'delivery' as const, mandatory: true, loadingMinutes, weightKg: order.weightKg, pallets: order.pallets, temperatureZone: order.temperatureZone, odorClass: order.odorClass });
        return points;
      }, [] as Array<{ name: string; coordinates: Coordinates; kind: 'delivery'; mandatory: true; loadingMinutes: number; weightKg: number; pallets: number; temperatureZone: ShipmentOrder['temperatureZone']; odorClass: ShipmentOrder['odorClass'] }>);
      const pickupStops = approved.reduce((points, order) => {
        const existing = points.find(point => point.name === order.pickup.name
          && point.temperatureZone === order.temperatureZone && point.odorClass === order.odorClass
          && point.coordinates.every((value, index) => value === order.pickup.coordinates[index]));
        const loadingMinutes = estimateLoadingMinutes(order);
        if (existing) {
          existing.loadingMinutes += loadingMinutes;
          existing.weightKg += order.weightKg;
          existing.pallets += order.pallets;
        } else points.push({ name: order.pickup.name, coordinates: order.pickup.coordinates, kind: 'pickup' as const, mandatory: false, loadingMinutes, weightKg: order.weightKg, pallets: order.pallets, temperatureZone: order.temperatureZone, odorClass: order.odorClass });
        return points;
      }, [] as Array<{ name: string; coordinates: Coordinates; kind: 'pickup'; mandatory: false; loadingMinutes: number; weightKg: number; pallets: number; temperatureZone: ShipmentOrder['temperatureZone']; odorClass: ShipmentOrder['odorClass'] }>);
      const missionStops = [...deliveryStops, ...pickupStops].map(stop => ({
        ...stop,
        serviceMinutes: stop.loadingMinutes,
      }));
      let backhaulPlan: CorridorSnapshot['backhaulPlan'];
      if (missionStops.length) {
        try {
          const plan = await optimizeMissionTour(data.depot.coordinates, missionStops, data.carbon, nextMissionCoolingKwh, hasConfirmedWashTicket(checkIns, id));
          // Plan all required deliveries and as many safe approved pickups as possible.
          data.optimizedReturnPath = plan.path;
          backhaulPlan = {
            distanceKm: plan.distanceKm, driveMinutes: plan.driveMinutes, loadingMinutes: plan.loadingMinutes,
            arrivalHour: plan.arrivalHour, availableChargeHours: plan.charging.availableHours,
            requiredChargeHours: plan.charging.requiredHours,
            timeFeasible: plan.timeFeasible, coldFeasible: plan.coldFeasible,
            capacityFeasible: plan.capacityFeasible,
            cargoFeasible: plan.cargoFeasible,
            allStopsVisited: plan.allStopsVisited,
            chargeFeasible: plan.charging.feasible, chargingWindows: plan.charging.windows,
            chargeKwh: plan.charging.deliveredKwh, chargeShortfallKwh: plan.charging.shortfallKwh,
            chargingCarbonKg: plan.charging.carbonKg, lfpRemainingPercent: plan.lfpRemainingPercent,
            lfpUsedKwh: plan.lfpUsedKwh, stopOrder: plan.stopOrder, unservedStops: plan.unservedStops,
            plannedStops: plan.plannedStops,
            missionSegments: plan.missionSegments,
            missionChargingWindows: plan.missionChargingWindows,
            missionDwellWindows: plan.missionDwellWindows,
            missionChargingMinutes: plan.missionChargingMinutes,
            missionChargingCarbonKg: plan.missionChargingCarbonKg,
            nextMissionCoolingKwh: plan.nextMissionCoolingKwh, nextMissionTargetKwh: plan.nextMissionTargetKwh,
          };
        } catch (cause) {
          // Never leave the sample route on screen as if it included the
          // approved pickups when the road-matrix calculation failed.
          data.optimizedReturnPath = [];
          backhaulPlan = undefined;
          if (version === generation.current) {
            const reason = cause instanceof Error ? cause.message : 'Unknown routing error.';
            setError(`Route optimization failed: ${reason}`);
          }
        }
      }
      if (version === generation.current) setSnapshot({ corridor: data, orders, bonusPickups, checkIns, baseline, optimized, backhaulPlan });
    } catch (cause) {
      if (version === generation.current) setError(cause instanceof Error ? cause.message : 'Could not load the corridor.');
      throw cause;
    }
  }, []);

  const saveBonusPickup = useCallback(async (input: { name: string; coordinates: Coordinates; description?: string }) => {
    const pickup = await createBonusPickup({ corridorId: current.current, ...input });
    await refresh();
    setStatus('Bonus pickup saved and added to Backhaul Booking.');
    return pickup;
  }, [refresh]);

  const removeBonusPickup = useCallback(async (pickupId: string) => {
    await deleteBonusPickup(current.current, pickupId);
    await refresh();
    setStatus('Bonus pickup and its linked demo booking were removed.');
  }, [refresh]);

  useEffect(() => { void refresh().catch(() => {}); }, [corridorId, refresh]);

  const snapshotForCorridor = snapshot?.corridor.id === corridorId ? snapshot : undefined;

  // Staggered idle JS prefetch of 3D studio renders (async decoding keeps main thread clear)
  const prefetchedChunks = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      PRELOAD_3D_ASSETS.forEach(file => {
        const img = new Image();
        img.decoding = 'async';
        img.src = `${import.meta.env.BASE_URL}${file}`;
      });
    }, 2000);
    return () => window.clearTimeout(timer);
  }, []);

  // Hovering the header prefetches lazy JS chunks ONLY — no hidden WebGL canvases are mounted.
  const warmAllTabs = useCallback(() => {
    if (prefetchedChunks.current) return;
    prefetchedChunks.current = true;
    void import('./components/RouteMap');
    void import('./components/ChargingScheduler');
    void import('./components/BackhaulBooking');
    void import('./components/ImpactAndDriver');
  }, []);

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

  function launch(id?: CorridorId, targetTab: TabId = 'routing') {
    if (id) changeCorridor(id);
    if (demo.phase !== 'idle') setDemo(previous => ({ ...previous, phase: 'idle' }));
    setInstantSwitch(false);
    setMountedByTabId(prev => (prev[targetTab] ? prev : { ...prev, [targetTab]: true }));
    setActiveTabId(targetTab);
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

  // Global keyboard shortcuts: Cmd/Ctrl+K Command Palette, ? Shortcuts, J/D corridors, M mode, 1-4 Tower tabs
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShortcutsOpen(false);
        setCmdOpen(prev => !prev);
        return;
      }
      if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (cmdOpen) return;

      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen(prev => !prev);
        return;
      }
      if (shortcutsOpen) return;

      const lower = event.key.toLowerCase();
      if (lower === 'j') {
        changeCorridor('jeju');
        return;
      }
      if (lower === 'd') {
        changeCorridor('da-nang');
        return;
      }
      if (lower === 'm') {
        playUiTick(soundEnabled, 'switch');
        pauseDemo();
        setSimulationMode(prev => (prev === 'optimized' ? 'baseline' : 'optimized'));
        return;
      }
      if (view !== 'control-tower') return;
      const idx = Number(event.key) - 1;
      if (idx >= 0 && idx < tabs.length) {
        event.preventDefault();
        changeTab(tabs[idx].id, true);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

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
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -4, transition: { duration: 0.12, ease: uiEase } },
    transition: { duration: 0.18, ease: uiEase },
  };

  const triggerShiftBrief = useCallback(() => {
    if (!snapshotForCorridor) {
      setStatus('Corridor data loading…');
      return;
    }
    void copyShiftBrief({
      corridor: snapshotForCorridor.corridor,
      mode: simulationMode,
      baseline: snapshotForCorridor.baseline,
      optimized: snapshotForCorridor.optimized,
      orders: snapshotForCorridor.orders,
      checkIns: snapshotForCorridor.checkIns,
    }).then(result => {
      setStatus(result === 'copied' ? 'Shift brief copied to clipboard' : 'Shift brief downloaded (.md)');
    });
  }, [simulationMode, snapshotForCorridor]);

  const commands: CommandItem[] = [
    { id: 'nav-overview', group: 'Navigate', label: 'Overview', detail: 'Architecture & 3D lab', icon: commandIcons.LayoutDashboard, keywords: 'home landing map', run: () => changeView('overview') },
    { id: 'nav-routing', group: 'Navigate', label: 'Route Simulation', detail: 'Live map & geofence', shortcut: '1', icon: commandIcons.Route, keywords: 'map quiet zone jeju', run: () => launch(corridorId, 'routing') },
    { id: 'nav-energy', group: 'Navigate', label: 'Carbon Scheduler', detail: '24h solar window', shortcut: '2', icon: commandIcons.CalendarClock, keywords: 'shore power lfp solar', run: () => launch(corridorId, 'energy') },
    { id: 'nav-booking', group: 'Navigate', label: 'Backhaul Booking', detail: 'Manifest & 3D bay', shortcut: '3', icon: commandIcons.Boxes, keywords: 'cargo pallet order compatibility', run: () => launch(corridorId, 'booking') },
    { id: 'nav-impact', group: 'Navigate', label: 'Impact & Driver', detail: 'ESG KPIs & audit', shortcut: '4', icon: commandIcons.BarChart3, keywords: 'csv audit check-in co2', run: () => launch(corridorId, 'impact') },
    { id: 'cor-jeju', group: 'Corridor', label: 'Switch to Jeju KR', detail: '418 g CO₂/kWh', shortcut: 'J', icon: commandIcons.MapPin, keywords: 'korea island', run: () => changeCorridor('jeju') },
    { id: 'cor-dn', group: 'Corridor', label: 'Switch to Da Nang VN', detail: '618.7 g CO₂/kWh', shortcut: 'D', icon: commandIcons.MapPin, keywords: 'vietnam danang', run: () => changeCorridor('da-nang') },
    { id: 'sim-opt', group: 'Simulation', label: 'KVT Optimized mode', detail: '1.8 L/h e-TRU', shortcut: 'M', icon: commandIcons.Zap, keywords: 'hybrid optimized', run: () => { pauseDemo(); setSimulationMode('optimized'); } },
    { id: 'sim-base', group: 'Simulation', label: 'Diesel Baseline mode', detail: '3.0 L/h diesel', shortcut: 'M', icon: commandIcons.Zap, keywords: 'baseline legacy diesel', run: () => { pauseDemo(); setSimulationMode('baseline'); } },
    { id: 'op-demo', group: 'Operations', label: demo.phase === 'playing' ? 'Pause Auto Demo' : 'Play Auto Demo', detail: '4-tab tour', icon: commandIcons.Play, keywords: 'presentation autoplay', run: playPauseDemo },
    { id: 'op-brief', group: 'Operations', label: 'Copy Live Shift Dispatch Brief', detail: 'Markdown summary', icon: commandIcons.ClipboardCopy, keywords: 'clipboard export report', run: triggerShiftBrief },
    { id: 'op-theme', group: 'Operations', label: theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme', icon: theme === 'dark' ? commandIcons.Sun : commandIcons.Moon, keywords: 'color mode dark light', run: () => { playUiTick(soundEnabled, 'switch'); setTheme(theme === 'dark' ? 'light' : 'dark'); } },
    { id: 'op-fs', group: 'Operations', label: presenting ? 'Exit Fullscreen Presentation' : 'Enter Fullscreen Presentation', icon: commandIcons.Maximize, keywords: 'present screen', run: () => { void toggleFullscreen(); } },
    { id: 'op-sound', group: 'Operations', label: soundEnabled ? 'Mute UI audio' : 'Enable UI audio', icon: commandIcons.Volume2, keywords: 'tick sound mute', run: () => { playUiTick(!soundEnabled, 'boot'); setSoundEnabled(!soundEnabled); } },
    { id: 'op-reset', group: 'Operations', label: 'Reset Demo Data', icon: commandIcons.RotateCcw, keywords: 'clear restore', run: () => { void reset(); } },
    { id: 'op-keys', group: 'Operations', label: 'Keyboard Shortcuts', shortcut: '?', icon: commandIcons.Keyboard, keywords: 'hotkeys help', run: () => setShortcutsOpen(true) },
  ];

  function navigateOverview(sectionId?: string) {
    if (view !== 'overview') {
      playUiTick(soundEnabled, 'switch');
      pauseDemo();
      setView('overview');
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      window.history.replaceState(window.history.state, '', url);
    }
    if (!sectionId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const delay = view !== 'overview' ? 260 : 0;
    window.setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, delay);
  }

  return <MotionConfig reducedMotion="user" transition={uiSpring}>
    <BootSequence corridor={corridorId} />
    {theme === 'light' && <div className="ambient-canvas" aria-hidden="true">
      <AmbientLightCanvas />
    </div>}
    <a href="#main" className="skip-link">Skip to main content</a>
    <TopControlBar view={view} demoControls={demoControls} demoProgress={demoProgress} theme={theme} onThemeChange={next => { playUiTick(soundEnabled, 'switch'); setTheme(next); }} soundEnabled={soundEnabled} onToggleSound={() => { playUiTick(!soundEnabled, 'boot'); setSoundEnabled(!soundEnabled); }} onViewChange={changeView} onWarmTabs={warmAllTabs} onOpenCommandPalette={() => { setShortcutsOpen(false); setCmdOpen(true); }} tab={activeTabId} corridor={corridorId} mode={simulationMode} busy={busy} onTab={changeTab} onCorridor={changeCorridor} onMode={next => { if (next !== simulationMode) { playUiTick(soundEnabled, 'switch'); pauseDemo(); setSimulationMode(next); } }} onReset={() => { void reset(); }} />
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
                        onCreateBonusPickup={saveBonusPickup}
                        onDeleteBonusPickup={removeBonusPickup}
                        bonusPickups={snapshotForCorridor.bonusPickups}
                        returnTripMinutes={snapshotForCorridor.backhaulPlan ? snapshotForCorridor.backhaulPlan.driveMinutes + snapshotForCorridor.backhaulPlan.loadingMinutes + snapshotForCorridor.backhaulPlan.missionChargingMinutes : undefined}
                        returnPlanFeasible={snapshotForCorridor.backhaulPlan ? snapshotForCorridor.backhaulPlan.timeFeasible && snapshotForCorridor.backhaulPlan.coldFeasible && snapshotForCorridor.backhaulPlan.capacityFeasible && snapshotForCorridor.backhaulPlan.cargoFeasible && snapshotForCorridor.backhaulPlan.chargeFeasible && snapshotForCorridor.backhaulPlan.allStopsVisited : undefined}
                        chargingWindows={snapshotForCorridor.backhaulPlan?.chargingWindows}
                        missionChargingWindows={snapshotForCorridor.backhaulPlan?.missionChargingWindows}
                        missionDwellWindows={snapshotForCorridor.backhaulPlan?.missionDwellWindows}
                        missionSegments={snapshotForCorridor.backhaulPlan?.missionSegments}
                        lfpRemainingPercent={snapshotForCorridor.backhaulPlan?.lfpRemainingPercent}
                        lfpUsedKwh={snapshotForCorridor.backhaulPlan?.lfpUsedKwh}
                        plannedStops={snapshotForCorridor.backhaulPlan?.plannedStops}
                      />
                    )}
                    {id === 'energy' && <ChargingScheduler isActiveTab={isActive} corridor={snapshotForCorridor.corridor} mode={simulationMode} backhaulPlan={snapshotForCorridor.backhaulPlan} />}
                    {id === 'booking' && (
                      <BackhaulBooking
                        presenting={presenting || demoRunning}
                        corridor={snapshotForCorridor.corridor}
                        orders={snapshotForCorridor.orders}
                        bonusPickups={snapshotForCorridor.bonusPickups}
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
                        orders={snapshotForCorridor.orders}
                        onSaved={refresh}
                        onNotify={setStatus}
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
    </main>
    <SiteFooter
      theme={theme}
      onThemeChange={next => { playUiTick(soundEnabled, 'switch'); setTheme(next); }}
      corridor={corridorId}
      onCorridor={changeCorridor}
      onNavigateOverview={navigateOverview}
      onLaunchTab={tab => launch(corridorId, tab)}
      onExportBrief={triggerShiftBrief}
    />
    <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} commands={commands} />
    <ShortcutSheet open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    <Toast message={status || undefined} onDismiss={() => setStatus('')} duration={2500} />
  </MotionConfig>;
}
