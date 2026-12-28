import { FIRST_MINUTE, LAST_MINUTE, useRoutePlayback } from './useRoutePlayback';
import { type CameraTarget, leafletPoint, buildTruckIcon, formatCoords, heatwavePinIcon, pickupScenarioPinIcon, RouteLayers, MapInteractions } from './RouteLayers';
import { clockLabel, getTelemetry, type TravelLeg } from './routeTelemetry';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, Reorder, useInView, useMotionValue, useReducedMotion } from 'framer-motion';
import {
    Check, Cpu, Crosshair, Flame, Gauge, GripVertical, Layers, MapPin, Navigation,
    PackagePlus, Pause, Play, RotateCcw, ScanLine,
} from 'lucide-react';
import { latLngBounds } from 'leaflet';
import type { Map as LeafletMap, Marker as LeafletMarker } from 'leaflet';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip } from 'react-leaflet';
import { CARTO_VOYAGER, ENERGY_MODEL, OPEN_STREET_MAP, SIMULATION_ASSUMPTIONS, SURPLUS_WINDOW } from '../mocks/corridorData';
import type { BonusPickup, Coordinates, Corridor, RoutePoint, SimulationMode } from '../types/kvt';

import type { Theme } from './TopControlBar';
import { uiEase, uiSpring } from './motionStyle';
import { AnimatedCounter, Toast } from './MotionPrimitives';
import { TruckTelemetryPanel } from './TruckTelemetryPanel';
import type { TelemetryLens } from './TruckTelemetryPanel';
import { getRoadRoute, getRoadRouteWithInsertedStop, lengthKm, pathKm, scenarioDetour, scenarios } from './routeScenario';
import type { ChargingWindowPlan, RouteScenario, ScenarioId } from './routeScenario';

type MapStyleMode = 'terrain' | 'blueprint';

const MORNING_END = 570;
const RETURN_START = SURPLUS_WINDOW.endHour * 60;

const PLAYBACK_MS = 34_000;
const DEMO_PLAYBACK_MS = 8_500;

const cartoKey = import.meta.env.VITE_CARTO_API_KEY?.trim();
const cartoQuery = cartoKey ? '?key=' + encodeURIComponent(cartoKey) : '';

// Keyless Carto Voyager, Positron (Blueprint), and Dark Matter basemaps with OSM fallback
const CARTO_TERRAIN_LIGHT = { ...CARTO_VOYAGER, url: CARTO_VOYAGER.url.replace('https://', 'https://{s}.') + cartoQuery };
const CARTO_BLUEPRINT_LIGHT = { ...CARTO_VOYAGER, url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png' + cartoQuery };
const CARTO_DARK_MATTER = { ...CARTO_VOYAGER, url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png' + cartoQuery };

export function RouteMap({
  corridor,
  mode,
  theme,
  isActiveTab = true,
  demoPlayback,
  onDemoSeek,
  onCreateBonusPickup,
  onDeleteBonusPickup,
  bonusPickups,
  returnTripMinutes,
  returnPlanFeasible,
  chargingWindows,
  missionChargingWindows,
  missionDwellWindows,
  missionSegments,
  lfpRemainingPercent,
  lfpUsedKwh,
  plannedStops,
}: {
  corridor: Corridor;
  mode: SimulationMode;
  theme: Theme;
  isActiveTab?: boolean;
  demoPlayback?: 'running' | 'paused';
  onDemoSeek?: () => void;
  onCreateBonusPickup?: (input: { name: string; coordinates: Coordinates; description?: string }) => Promise<BonusPickup>;
  onDeleteBonusPickup?: (pickupId: string) => Promise<void>;
  bonusPickups: BonusPickup[];
  returnTripMinutes?: number;
  returnPlanFeasible?: boolean;
  chargingWindows?: ChargingWindowPlan[];
  missionChargingWindows?: ChargingWindowPlan[];
  missionDwellWindows?: Array<{ startHour: number; endHour: number }>;
  missionSegments?: Array<{ path: Coordinates[]; startHour: number; endHour: number }>;
  lfpRemainingPercent?: number;
  lfpUsedKwh?: number;
  plannedStops?: Array<{ name: string; coordinates: Coordinates; roadAccessCoordinates?: Coordinates; kind: 'delivery' | 'pickup' }>;
}) {
  const [selected, setSelected] = useState('depot');
  const [lens, setLens] = useState<TelemetryLens>('xray');
  const [mapStyle, setMapStyle] = useState<MapStyleMode>('terrain');
  const [tilesFailed, setTilesFailed] = useState(false);
  const [allowCarto, setAllowCarto] = useState(true);
  const [minute, setMinute] = useState(FIRST_MINUTE);
  const [playing, setPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2.5>(1);
  const [sequence, setSequence] = useState(() => corridor.morningStops.map(stop => stop.id));
  const [camera, setCamera] = useState<CameraTarget>({ kind: 'full' });
  const [scenario, setScenario] = useState<RouteScenario>();
  const [toast, setToast] = useState('');
  const [draggingScenario, setDraggingScenario] = useState<ScenarioId>();
  const [dragOverMap, setDragOverMap] = useState(false);
  const [hudOpen, setHudOpen] = useState(() => (typeof window !== 'undefined' ? window.innerWidth > 640 : true));
  const [cursorCoords, setCursorCoords] = useState<Coordinates>();
  const [pendingPickup, setPendingPickup] = useState<Coordinates>();
  const [pickupName, setPickupName] = useState('');
  const [pickupDescription, setPickupDescription] = useState('');
  const [pickupError, setPickupError] = useState('');
  const [savingPickup, setSavingPickup] = useState(false);
  const [activeBonusPickupId, setActiveBonusPickupId] = useState<string>();
  const [morningDriveMinutes, setMorningDriveMinutes] = useState<number>();
  const [morningRoadPath, setMorningRoadPath] = useState<Coordinates[]>();
  const [roadDetour, setRoadDetour] = useState<{ path: Coordinates[]; segment: Coordinates[]; extraKm: number; durationMinutes: number }>();
  const [routingError, setRoutingError] = useState('');

  const playRoute = isActiveTab && (demoPlayback === undefined ? playing : demoPlayback === 'running');
  const basePlaybackMs = demoPlayback === undefined ? PLAYBACK_MS : DEMO_PLAYBACK_MS;
  const playbackMs = basePlaybackMs / speedMultiplier;

  const clock = useRef(FIRST_MINUTE);
  const mapFrame = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const truckMarkerRef = useRef<LeafletMarker | null>(null);
  const unwrappedBearingRef = useRef<number | null>(null);
  const mapVisible = useInView(mapFrame, { amount: 0.1 });
  const reduced = useReducedMotion();

  const dragMeta = useRef<{ id: ScenarioId; pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
  const lastDragDrop = useRef(0);
  const ghostX = useMotionValue(0);
  const ghostY = useMotionValue(0);
  const dropX = useMotionValue(0);
  const dropY = useMotionValue(0);

  // App keys panels by corridor and reset version. Preserve manual edits across saves.
  useEffect(() => {
    const ids = corridor.morningStops.map(stop => stop.id);
    setSequence(previous => {
      const next = [...previous.filter(id => ids.includes(id)), ...ids.filter(id => !previous.includes(id))];
      return previous.length === next.length && previous.every((id, i) => id === next[i]) ? previous : next;
    });
  }, [corridor.morningStops]);

  // Esc toggles floating VFX HUD for pure full-bleed cinema map mode
  useEffect(() => {
    if (!isActiveTab) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if (!document.documentElement.classList.contains('presentation-mode') && !event.defaultPrevented && !event.repeat && event.key === 'Escape') setHudOpen(open => !open);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isActiveTab]);

  useEffect(() => {
    if (!isActiveTab) return;
    const raf = window.requestAnimationFrame(() => {
      mapRef.current?.invalidateSize({ pan: false });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isActiveTab]);

  const optimized = mode === 'optimized';
  // Gate Carto CDN behind VITE_CARTO_API_KEY (unkeyed Carto tiles show "API KEY REQUIRED"); otherwise use color-graded OSM
  const baseMap = allowCarto && cartoKey
    ? theme === 'dark'
      ? CARTO_DARK_MATTER
      : mapStyle === 'blueprint'
        ? CARTO_BLUEPRINT_LIGHT
        : CARTO_TERRAIN_LIGHT
    : OPEN_STREET_MAP;

  const stops = useMemo(
    () => sequence.map(id => corridor.morningStops.find(stop => stop.id === id) ?? corridor.morningStops[0]),
    [sequence, corridor],
  );
  const reordered = stops.some((stop, index) => stop !== corridor.morningStops[index]);
  const depot = corridor.depot.coordinates;
  const outboundPath = useMemo(
    () => (reordered ? [depot, ...stops.map(stop => stop.coordinates), depot] : corridor.outboundPath),
    [corridor, depot, reordered, stops],
  );
  useEffect(() => {
    const controller = new AbortController();
    setMorningRoadPath(undefined);
    const routePoints = [depot, ...stops.map(stop => stop.coordinates), depot];
    void getRoadRoute(routePoints, controller.signal)
      .then(route => {
        setMorningRoadPath(route.path);
        setMorningDriveMinutes(route.durationMinutes);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setMorningRoadPath(undefined);
          setMorningDriveMinutes(pathKm(outboundPath) / SIMULATION_ASSUMPTIONS.averageRoadSpeedKmh * 60);
        }
      });
    return () => controller.abort();
  }, [depot, outboundPath, stops]);
  const morningDisplayPath = morningRoadPath ?? corridor.outboundPath;
  const returnPath = optimized ? corridor.optimizedReturnPath : corridor.baselineReturnPath;
  const returnKm = useMemo(() => pathKm(returnPath), [returnPath]);
  const estimatedMorningDriveMinutes = morningDriveMinutes ?? pathKm(outboundPath) / SIMULATION_ASSUMPTIONS.averageRoadSpeedKmh * 60;
  const estimatedReturnTripMinutes = returnTripMinutes ?? returnKm / SIMULATION_ASSUMPTIONS.averageRoadSpeedKmh * 60;
  const unifiedMission = optimized && returnTripMinutes !== undefined;
  const missionEndMinute = FIRST_MINUTE + Math.max(1, estimatedReturnTripMinutes);
  const morningEndMinute = unifiedMission ? missionEndMinute : FIRST_MINUTE + Math.max(1, estimatedMorningDriveMinutes);
  const activeReturnStart = unifiedMission ? FIRST_MINUTE : RETURN_START;
  const returnEndMinute = unifiedMission ? missionEndMinute : RETURN_START + Math.max(1, estimatedReturnTripMinutes);
  const displayedOutboundPath = unifiedMission ? [depot] : morningDisplayPath;
  const heatwaveDetour = useMemo(
    () => scenario?.id === 'heatwave' ? scenarioDetour(morningDisplayPath, scenario) : undefined,
    [morningDisplayPath, scenario],
  );
  useEffect(() => {
    if (scenario?.id !== 'pickup') {
      setRoadDetour(undefined);
      setRoutingError('');
      return;
    }
    const alreadyBooked = corridor.pickupStops.some(point => lengthKm(point.coordinates, scenario.location) < 0.03);
    if (alreadyBooked) {
      setRoadDetour({ path: returnPath, segment: returnPath, extraKm: 0, durationMinutes: estimatedReturnTripMinutes });
      setRoutingError('');
      return;
    }
    const controller = new AbortController();
    setRoadDetour(undefined);
    setRoutingError('');
    void getRoadRouteWithInsertedStop(depot, plannedStops ?? [], scenario.location, controller.signal)
      .then(route => setRoadDetour({
        path: route.path,
        segment: route.path,
        extraKm: Math.max(0, route.distanceKm - returnKm),
        durationMinutes: route.durationMinutes,
      }))
      .catch(cause => {
        if (!controller.signal.aborted) setRoutingError(cause instanceof Error ? cause.message : 'Road route unavailable.');
      });
    return () => controller.abort();
  }, [corridor.pickupStops, depot, estimatedReturnTripMinutes, plannedStops, returnKm, returnPath, scenario]);
  const detour = scenario?.id === 'pickup' ? roadDetour : heatwaveDetour;
  const activePickupApproved = scenario?.id === 'pickup'
    && corridor.pickupStops.some(point => lengthKm(point.coordinates, scenario.location) < 0.03);

  const morningKm = useMemo(() => corridor.route.morningLoopKm ?? pathKm(corridor.outboundPath), [corridor]);
  const sketchKm = useMemo(() => pathKm(outboundPath), [outboundPath]);
  const referenceSketchKm = useMemo(() => pathKm([depot, ...corridor.morningStops.map(stop => stop.coordinates), depot]), [corridor.morningStops, depot]);
  const sequenceDelta = reordered ? Math.round((sketchKm / Math.max(0.1, referenceSketchKm) - 1) * (MORNING_END - FIRST_MINUTE)) : 0;

  const legDistancesKm = useMemo(() => {
    if (!reordered && corridor.route.morningLegs.length >= stops.length) {
      return stops.map((_, idx) => corridor.route.morningLegs[idx]?.km ?? 0);
    }
    const scale = morningKm / Math.max(0.1, referenceSketchKm);
    return stops.map((stop, idx) => {
      const from = idx === 0 ? depot : stops[idx - 1].coordinates;
      return lengthKm(from, stop.coordinates) * scale;
    });
  }, [reordered, corridor.route.morningLegs, stops, morningKm, referenceSketchKm, depot]);

  const scenarioDelay = scenario
    ? scenario.id === 'pickup' && !activePickupApproved ? 0 : scenarios[scenario.id].delayMinutes + (scenario.id === 'pickup' && roadDetour
      ? Math.max(0, Math.round(roadDetour.durationMinutes - estimatedReturnTripMinutes))
      : 0)
    : 0;
  const extraDiesel = (scenarioDelay / 60) * (optimized ? ENERGY_MODEL.optimizedDieselLph : ENERGY_MODEL.baselineDieselLph);

  const legs = useMemo<TravelLeg[]>(() => unifiedMission
    ? missionSegments?.length
      ? missionSegments.map((segment, index) => ({
        start: segment.startHour * 60,
        end: segment.endHour * 60 + (index === missionSegments.length - 1 ? scenarioDelay : 0),
        path: segment.path,
        label: 'Delivery + pickup mission',
      }))
      : [{ start: FIRST_MINUTE, end: missionEndMinute + scenarioDelay, path: returnPath, label: 'Delivery + pickup mission' }]
    : [
      { start: FIRST_MINUTE, end: morningEndMinute + (scenario?.id === 'heatwave' ? scenarioDelay : 0), path: morningDisplayPath, label: 'Morning loop' },
      { start: RETURN_START, end: returnEndMinute + (scenario?.id === 'pickup' ? scenarioDelay : 0), path: scenario?.id === 'pickup' ? detour?.path ?? returnPath : returnPath, label: optimized ? 'Green return' : 'Empty return' },
    ], [unifiedMission, missionSegments, missionEndMinute, scenarioDelay, returnPath, morningEndMinute, scenario, morningDisplayPath, optimized, returnEndMinute, detour]);
  const timelineChargingWindows = useMemo(
    () => [...(chargingWindows ?? []), ...(missionChargingWindows ?? [])],
    [chargingWindows, missionChargingWindows],
  );

  const bounds = useMemo(() => latLngBounds([
    ...morningDisplayPath, ...corridor.baselineReturnPath, ...returnPath, ...corridor.geofences.flatMap(zone => zone.polygon),
  ].map(leafletPoint)), [corridor, morningDisplayPath, returnPath]);

  const telemetry = getTelemetry(corridor, mode, minute, legs, timelineChargingWindows, missionDwellWindows);
  const isParked = lengthKm(depot, telemetry.location) < 0.12;
  const truckMarkerIcon = useMemo(
    () => buildTruckIcon(telemetry.power, isParked, selected === 'truck'),
    [telemetry.power, isParked, selected],
  );

  // Shortest-arc unwrapped truck rotation prevents 350deg spin across -180/+180 deg boundary
  useEffect(() => {
    unwrappedBearingRef.current = null;
  }, [corridor.id]);

  useEffect(() => {
    const el = truckMarkerRef.current?.getElement();
    if (!el) return;
    if (unwrappedBearingRef.current === null) {
      unwrappedBearingRef.current = telemetry.bearing;
    } else {
      const delta = ((telemetry.bearing - unwrappedBearingRef.current + 540) % 360) - 180;
      unwrappedBearingRef.current += delta;
    }
    el.style.setProperty('--truck-heading', `${unwrappedBearingRef.current.toFixed(1)}deg`);
  }, [telemetry.bearing, truckMarkerIcon]);

  const chosen = [...corridor.morningStops, ...corridor.pickupAreas].find(stop => stop.id === selected);
  const activePoint: RoutePoint = chosen ?? corridor.depot;
  const summary = selected === 'truck' ? corridor.truck.name : activePoint.name;
  const shortSpec = selected === 'truck'
    ? `${corridor.truck.maxPayloadKg.toLocaleString('en-US')} kg · ${corridor.truck.maxPallets} pallets`
    : (activePoint.scheduledAt ? `${activePoint.scheduledAt} · ${corridor.id === 'jeju' ? 'KST' : 'ICT'}` : `${corridor.countryCode} Shore Power Hub`);
  const photo = selected === 'truck'
    ? { url: `${import.meta.env.BASE_URL}3d-urban-dawn.jpg`, alt: '3D render of moving hybrid e-TRU refrigerated truck' }
    : activePoint.photo ?? corridor.photo;
  const coordsLabel = formatCoords(selected === 'truck' ? telemetry.location : activePoint.coordinates);

  const pickPoint = useCallback((point: RoutePoint) => {
    setSelected(point.kind === 'depot' ? 'depot' : point.id);
    setLens('cam');
    setHudOpen(true);
    setCamera({ kind: 'stop', location: point.coordinates });
  }, []);

  const pickTruck = useCallback(() => {
    setSelected('truck');
    setLens('xray');
    setHudOpen(true);
    setCamera({ kind: 'stop', location: telemetry.location });
  }, [telemetry.location]);

  const applyScenario = useCallback((id: ScenarioId, location: Coordinates) => {
    setScenario({ id, location });
    setLens('xray');
    setHudOpen(true);
    setCamera({ kind: 'stop', location });
    setToast(scenarios[id].label);
    if (id === 'pickup') {
      setActiveBonusPickupId(undefined);
      setPendingPickup(location);
      setPickupName('');
      setPickupDescription('');
      setPickupError('');
    }
  }, []);

  async function savePickup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingPickup || !pickupName.trim() || savingPickup || !onCreateBonusPickup) return;
    setSavingPickup(true);
    setPickupError('');
    try {
      const pickup = await onCreateBonusPickup({ name: pickupName.trim(), coordinates: pendingPickup, description: pickupDescription.trim() });
      setActiveBonusPickupId(pickup.id);
      setPendingPickup(undefined);
    } catch (cause) {
      setPickupError(cause instanceof Error ? cause.message : 'Could not save this pickup.');
    } finally {
      setSavingPickup(false);
    }
  }

  async function clearScenario() {
    const pickupId = scenario?.id === 'pickup' ? activeBonusPickupId : undefined;
    setPendingPickup(undefined);
    setScenario(undefined);
    setActiveBonusPickupId(undefined);
    setCamera({ kind: 'full' });
    if (pickupId && onDeleteBonusPickup) await onDeleteBonusPickup(pickupId);
  }

  function previewSavedBonusPickup(pickup: BonusPickup) {
    setScenario({ id: 'pickup', location: pickup.coordinates });
    setActiveBonusPickupId(pickup.id);
    setLens('xray');
    setHudOpen(true);
    setCamera({ kind: 'stop', location: pickup.coordinates });
    setToast(`Pickup preview · ${pickup.name}`);
  }

  function moveStop(index: number, direction: number) {
    const next = [...sequence];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setSequence(next);
  }

  function onTileKey(event: KeyboardEvent<HTMLLIElement>, index: number) {
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      moveStop(index, -1);
    } else if (event.key === 'ArrowRight' && index < stops.length - 1) {
      event.preventDefault();
      moveStop(index, 1);
    }
  }

  function setMapDropHighlight(active: boolean) {
    setDragOverMap(active);
    const container = mapRef.current?.getContainer();
    if (!container) return;
    if (active) container.dataset.scenarioOver = 'true';
    else delete container.dataset.scenarioOver;
  }

  function isOverMap(clientX: number, clientY: number) {
    const box = mapRef.current?.getContainer().getBoundingClientRect();
    return !!box && clientX >= box.left && clientX <= box.right && clientY >= box.top && clientY <= box.bottom ? box : null;
  }

  function startScenarioPointer(event: ReactPointerEvent<HTMLButtonElement>, id: ScenarioId) {
    if (event.button !== 0 || !event.isPrimary) return;
    dragMeta.current = { id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
    ghostX.set(event.clientX + 12);
    ghostY.set(event.clientY - 18);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveScenarioPointer(event: ReactPointerEvent<HTMLButtonElement>) {
    const meta = dragMeta.current;
    if (!meta || meta.pointerId !== event.pointerId) return;
    if (!meta.moved) {
      if (Math.hypot(event.clientX - meta.startX, event.clientY - meta.startY) < 6) return;
      meta.moved = true;
      setDraggingScenario(meta.id);
    }
    ghostX.set(event.clientX + 12);
    ghostY.set(event.clientY - 18);
    const box = isOverMap(event.clientX, event.clientY);
    if (box) {
      dropX.set(event.clientX - box.left);
      dropY.set(event.clientY - box.top);
      setMapDropHighlight(true);
    } else {
      setMapDropHighlight(false);
    }
  }

  function endScenarioPointer(event: ReactPointerEvent<HTMLButtonElement>) {
    const meta = dragMeta.current;
    if (!meta || meta.pointerId !== event.pointerId) return;
    dragMeta.current = null;
    setDraggingScenario(undefined);
    setMapDropHighlight(false);
    if (!meta.moved) return;
    lastDragDrop.current = performance.now();
    const box = event.type === 'pointerup' ? isOverMap(event.clientX, event.clientY) : null;
    if (box && mapRef.current) {
      const latLng = mapRef.current.containerPointToLatLng([event.clientX - box.left, event.clientY - box.top]);
      applyScenario(meta.id, [latLng.lat, latLng.lng]);
    }
  }

  useRoutePlayback(playRoute, playbackMs, reduced, clock, setMinute, setPlaying, {
    morningEnd: morningEndMinute + (scenario?.id === 'heatwave' ? scenarioDelay : 0),
    returnStart: activeReturnStart,
    returnEnd: returnEndMinute + (scenario?.id === 'pickup' ? scenarioDelay : 0),
  }, unifiedMission ? missionDwellWindows : undefined, timelineChargingWindows);

  useEffect(() => {
    setAllowCarto(true);
    setTilesFailed(false);
  }, [theme, mapStyle]);

  function seek(value: number) {
    clock.current = value;
    setMinute(value);
  }

  function togglePlayback() {
    if (!playing && clock.current >= LAST_MINUTE) seek(FIRST_MINUTE);
    if (!playing) setLens('xray');
    setPlaying(value => !value);
  }

  const morningProgress = minute < morningEndMinute
    ? Math.max(0, (minute - FIRST_MINUTE) / Math.max(1, morningEndMinute - FIRST_MINUTE))
    : 1;
  const dockPercent = ((minute - FIRST_MINUTE) / (LAST_MINUTE - FIRST_MINUTE)) * 100;

  return (
    <>
      {pendingPickup && createPortal(
        <div className="bonus-pickup-dialog-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !savingPickup) setPendingPickup(undefined); }}>
          <form className="bonus-pickup-dialog panel" role="dialog" aria-modal="true" aria-labelledby="bonus-pickup-title" onSubmit={savePickup}>
            <div className="panel-top">
              <div><h2 id="bonus-pickup-title">Save bonus pickup</h2><p className="caption">This map location will be available in Backhaul Booking.</p></div>
              <button className="icon-button" type="button" aria-label="Close" disabled={savingPickup} onClick={() => setPendingPickup(undefined)}>×</button>
            </div>
            <label>Pickup name<input autoFocus required maxLength={90} value={pickupName} onChange={event => setPickupName(event.target.value)} placeholder="e.g. Local produce cooperative" /></label>
            <label>Notes (optional)<input maxLength={120} value={pickupDescription} onChange={event => setPickupDescription(event.target.value)} placeholder="Cargo or pickup details" /></label>
            <p className="caption kvt-metric">Map location: {formatCoords(pendingPickup)}</p>
            {pickupError && <p className="inline-error" role="alert">{pickupError}</p>}
            <div className="form-footer"><button className="button primary" type="submit" disabled={savingPickup || !pickupName.trim()}>{savingPickup ? 'Saving…' : 'Save pickup'}</button></div>
          </form>
        </div>, document.body,
      )}
      {draggingScenario && createPortal(
        <motion.div
          className={`cargo-pointer-preview scenario-ghost tone-${draggingScenario}`}
          style={{ x: ghostX, y: ghostY, left: 0, top: 0 }}
          initial={reduced ? false : { scale: 0.94, rotate: -3 }}
          animate={{ scale: 1, rotate: -3 }}
          transition={uiSpring}
          aria-hidden="true"
        >
          {draggingScenario === 'heatwave' ? <Flame size={14} /> : <PackagePlus size={14} />}
          {scenarios[draggingScenario].label}
        </motion.div>,
        document.body,
      )}

      <div className="routing-layout cinema-stage">
        <section className="panel map-panel full-stage cinema-map" aria-label="Interactive corridor map">
          <div
            ref={mapFrame}
            className="map-frame"
            data-map-visible={mapVisible && isActiveTab ? 'true' : undefined}
            data-map-style={mapStyle}
          >
            {/* Drafting reticle corners + perimeter cartographic tick scale + radar scanline */}
            <svg className="map-tactical-grid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <line x1="50" y1="0" x2="50" y2="2.2" stroke="currentColor" strokeWidth=".22" />
              <line x1="50" y1="97.8" x2="50" y2="100" stroke="currentColor" strokeWidth=".22" />
              <line x1="0" y1="50" x2="1.4" y2="50" stroke="currentColor" strokeWidth=".22" />
              <line x1="98.6" y1="50" x2="100" y2="50" stroke="currentColor" strokeWidth=".22" />
            </svg>

            {/* Drag crosshair locked to pointer over map */}
            {draggingScenario && dragOverMap && (
              <motion.div className={`map-drop-reticle tone-${draggingScenario}`} style={{ x: dropX, y: dropY }} aria-hidden="true">
                <span className="reticle-ring" />
                <span className="reticle-plus" />
              </motion.div>
            )}

            <motion.div
              className="map-float-left"
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.24, ease: uiEase }}
            >
              <div className="map-corridor-row">
                <span className="map-corridor-badge"><MapPin size={13} /> {corridor.name}, {corridor.countryCode}</span>
                <span className="map-coord-hud kvt-metric">{formatCoords(cursorCoords ?? telemetry.location)}</span>
              </div>
              <div className="map-chip-row">
                {(Object.keys(scenarios) as ScenarioId[]).map(id => (
                  <button
                    key={id}
                    type="button"
                    className={`button secondary scenario-chip tone-${id}`}
                    aria-pressed={scenario?.id === id}
                    onPointerDown={event => startScenarioPointer(event, id)}
                    onPointerMove={moveScenarioPointer}
                    onPointerUp={endScenarioPointer}
                    onPointerCancel={endScenarioPointer}
                    onClick={event => {
                      if (event.detail && performance.now() - lastDragDrop.current < 260) return;
                      applyScenario(id, id === 'heatwave' ? corridor.geofences[0].coordinates : (corridor.pickupAreas.at(-1)?.coordinates ?? depot));
                    }}
                  >
                    <GripVertical size={13} aria-hidden="true" />
                    {id === 'heatwave' ? <Flame size={12} aria-hidden="true" /> : <PackagePlus size={12} aria-hidden="true" />}
                    {scenarios[id].label}
                  </button>
                ))}
                {scenario && (
                  <button
                    type="button"
                    className="button secondary scenario-chip"
                    onClick={() => { void clearScenario(); }}
                  >
                    Clear
                  </button>
                )}
                {scenario && (
                  scenario.id === 'pickup' && !activePickupApproved
                    ? <span className="pill orange kvt-metric">Candidate only · needs approved booking</span>
                    : <span className="pill orange kvt-metric">+{scenarioDelay}m · +{extraDiesel.toFixed(2)}L</span>
                )}
                {scenario?.id === 'pickup' && !detour && !routingError && <span className="pill muted kvt-metric">Routing pickup on road network…</span>}
                {scenario?.id === 'pickup' && routingError && <span className="pill red kvt-metric">Road route unavailable · no straight-line fallback</span>}
              </div>
            </motion.div>

            <motion.div
              className="map-camera"
              role="group"
              aria-label="Camera and map controls"
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.24, ease: uiEase, delay: reduced ? 0 : 0.035 }}
            >
              <button type="button" aria-pressed={camera.kind === 'full'} onClick={() => setCamera({ kind: 'full' })}>
                <ScanLine size={13} /> Full
              </button>
              <button type="button" aria-pressed={camera.kind === 'follow'} onClick={() => { setSelected('truck'); setLens('xray'); setHudOpen(true); setCamera({ kind: 'follow' }); }}>
                <Navigation size={13} /> Follow
              </button>
              <button type="button" aria-pressed={camera.kind === 'geofence'} onClick={() => setCamera({ kind: 'geofence' })}>
                <Crosshair size={13} /> Zone
              </button>
              <button
                type="button"
                className="map-style-toggle"
                aria-pressed={mapStyle === 'blueprint'}
                onClick={() => setMapStyle(prev => prev === 'terrain' ? 'blueprint' : 'terrain')}
                title="Switch map layer style"
              >
                <Layers size={13} /> {mapStyle === 'terrain' ? 'Color' : 'Blueprint'}
              </button>
              <button
                type="button"
                aria-pressed={hudOpen}
                onClick={() => setHudOpen(open => !open)}
                title="Toggle floating e-TRU HUD (Esc)"
              >
                <Cpu size={13} /> HUD
              </button>
            </motion.div>

            <MapContainer
              className={`route-map${baseMap === OPEN_STREET_MAP ? ' osm-map' : ''}`}
              center={leafletPoint(depot)}
              zoom={11}
              scrollWheelZoom
              zoomAnimation={!reduced}
              fadeAnimation={false}
              markerZoomAnimation={!reduced}
            >
              <TileLayer
                key={baseMap.url}
                url={baseMap.url}
                attribution={baseMap.attribution}
                maxZoom={baseMap.maxZoom}
                keepBuffer={4}
                updateWhenZooming={false}
                eventHandlers={{
                  tileerror: () => {
                    if (baseMap !== OPEN_STREET_MAP) setAllowCarto(false);
                    else setTilesFailed(true);
                  },
                  tileload: () => setTilesFailed(false),
                }}
              />
              <MapInteractions
                camera={camera}
                location={telemetry.location}
                bounds={bounds}
                geofence={corridor.geofences[0]}
                mapRef={mapRef}
                onCursorCoords={setCursorCoords}
              />
              <RouteLayers
                corridor={corridor}
                optimized={optimized}
                outboundPath={displayedOutboundPath}
                returnPath={scenario?.id === 'pickup' ? detour?.path ?? returnPath : returnPath}
                traveledPath={telemetry.traveled}
                stops={stops}
                plannedStops={plannedStops}
                selected={selected}
                morningProgress={morningProgress}
                engagedZoneId={telemetry.zone?.id}
                legDistancesKm={legDistancesKm}
                showLegMarkers={!unifiedMission}
                shoreActive={telemetry.power === 'Shore'}
                theme={theme}
                onPoint={pickPoint}
              />

              {bonusPickups
                .filter(point => !corridor.pickupStops.some(stop => stop.name === point.name && lengthKm(stop.coordinates, point.coordinates) < 0.03))
                .filter(point => !scenario || scenario.id !== 'pickup' || lengthKm(point.coordinates, scenario.location) >= 0.03)
                .map(point => (
                  <Marker
                    key={`bonus-${point.id}`}
                    position={leafletPoint(point.coordinates)}
                    icon={pickupScenarioPinIcon}
                    title={`${point.name} · not booked`}
                    zIndexOffset={700}
                    eventHandlers={{ click: () => previewSavedBonusPickup(point) }}
                  >
                    <Tooltip>{point.name} · not booked</Tooltip>
                  </Marker>
                ))}

              {scenario?.id === 'pickup' && !activePickupApproved && <Marker
                position={leafletPoint(scenario.location)}
                icon={pickupScenarioPinIcon}
                zIndexOffset={1400}
                title="Bonus pickup candidate · needs approved booking"
              ><Tooltip>Bonus pickup candidate · needs approved booking</Tooltip></Marker>}

              {scenario && detour && (scenario.id === 'heatwave' || activePickupApproved) && (
                <>
                  <Polyline
                    key={scenario.id}
                    positions={detour.segment.map(leafletPoint)}
                    pathOptions={{
                      className: `scenario-line ${scenario.id}`,
                      color: scenario.id === 'heatwave'
                        ? (theme === 'dark' ? '#d17f6c' : '#c24129')
                        : (theme === 'dark' ? '#d9ac66' : '#cc8b10'),
                      opacity: 0.95,
                      weight: 4.5,
                      dashArray: '8 6',
                    }}
                  />
                  {scenario.id === 'heatwave' && <Marker
                      position={leafletPoint(scenario.location)}
                      icon={heatwavePinIcon}
                      zIndexOffset={1400}
                      title={scenarios.heatwave.label}
                    >
                      <Tooltip>{scenarios.heatwave.label}</Tooltip>
                    </Marker>}
                </>
              )}

              <Marker
                ref={truckMarkerRef}
                position={leafletPoint(telemetry.location)}
                icon={truckMarkerIcon}
                zIndexOffset={1450}
                title="Inspect moving e-TRU truck"
                eventHandlers={{ click: pickTruck }}
              />
            </MapContainer>

            {/* Floating Bottom-Left Horizontal Photo-Tile Stop Strip (Drag X to reorder!) */}
            <motion.div
              className="vfx-stop-strip"
              aria-label={unifiedMission ? 'Delivery stops in the optimized mission' : 'Draggable morning delivery stop strip'}
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.24, ease: uiEase, delay: reduced ? 0 : 0.07 }}
            >
              <Reorder.Group axis="x" values={sequence} onReorder={unifiedMission ? () => undefined : setSequence} className="vfx-strip-list">
                {stops.map((point, index) => {
                  const slotCenter = (index + 0.5) / stops.length;
                  const done = minute >= morningEndMinute || morningProgress >= slotCenter + 0.14;
                  const active = !done && minute >= FIRST_MINUTE && morningProgress >= index / stops.length;
                  const isSel = selected === point.id;
                  return (
                    <Reorder.Item
                      key={point.id}
                      value={point.id}
                      className={`vfx-stop-tile${done ? ' is-done' : ''}${active ? ' is-active' : ''}${isSel ? ' is-selected' : ''}`}
                      tabIndex={unifiedMission ? -1 : 0}
                      dragListener={!unifiedMission}
                      aria-label={unifiedMission ? `${index + 1}. ${point.name}` : `${index + 1}. ${point.name}. Drag left or right to reorder`}
                      onKeyDown={event => { if (!unifiedMission) onTileKey(event, index); }}
                      transition={reduced ? { duration: 0 } : uiSpring}
                      whileDrag={reduced ? undefined : { scale: 1.08, zIndex: 20 }}
                    >
                      <button type="button" className="vfx-tile-btn" onClick={() => pickPoint(point)} title={point.name}>
                        {point.photo?.url && <img className="photo vfx-tile-img" src={point.photo.url} alt="" />}
                        <span className="vfx-tile-idx kvt-metric">
                          {done ? <Check size={10} strokeWidth={2.8} /> : String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="vfx-tile-km kvt-metric">{(legDistancesKm[index] ?? 0).toFixed(1)}k</span>
                      </button>
                      <span className="vfx-tile-tip">{point.name}</span>
                    </Reorder.Item>
                  );
                })}
              </Reorder.Group>
              <div className="vfx-strip-meta kvt-metric">
                <AnimatedCounter value={reordered ? sketchKm : morningKm} decimals={1} suffix=" km" />
                <span className="vfx-strip-sub" title="Road distance for the approved return route">
                  {unifiedMission
                    ? `Continuous route ${returnKm.toFixed(1)} km · delivery + pickup sequence`
                    : `Return ${returnKm.toFixed(1)} km · ${optimized ? corridor.pickupStops.length : 0} approved pickups`}
                </span>
                {returnPlanFeasible === false && <span className="pill red kvt-metric">Review time, cargo or charging plan</span>}
                {reordered ? (
                  <button type="button" className="reset-link" onClick={() => setSequence(corridor.morningStops.map(stop => stop.id))}>
                    {sequenceDelta > 0 ? `+${sequenceDelta}m` : `${sequenceDelta}m`} · Reset
                  </button>
                ) : null}
              </div>
            </motion.div>

            {/* Floating Bottom-Right Obsidian Glass VFX e-TRU Hologram Pod */}
            <AnimatePresence>
              {hudOpen && (
                <TruckTelemetryPanel
                  corridor={corridor}
                  mode={mode}
                  minute={minute}
                  morningStart={FIRST_MINUTE}
                  morningEnd={morningEndMinute + (scenario?.id === 'heatwave' ? scenarioDelay : 0)}
                  returnStart={activeReturnStart}
                  returnEnd={returnEndMinute + (scenario?.id === 'pickup' ? scenarioDelay : 0)}
                  lfpPlan={lfpRemainingPercent === undefined || lfpUsedKwh === undefined ? undefined : {
                    remainingPercent: lfpRemainingPercent,
                    usedKwh: lfpUsedKwh,
                    chargingWindows: chargingWindows ?? [],
                    missionChargingWindows: missionChargingWindows ?? [],
                    missionDwellWindows: missionDwellWindows ?? [],
                  }}
                  power={telemetry.power}
                  quiet={telemetry.quiet}
                  inZone={!!telemetry.zone}
                  selected={selected}
                  summary={summary}
                  shortSpec={shortSpec}
                  photo={photo}
                  coordsLabel={coordsLabel}
                  lens={lens}
                  onLensChange={setLens}
                  hasHeatwave={scenario?.id === 'heatwave'}
                  hasBonusPickup={scenario?.id === 'pickup'}
                  onSelectDepot={() => pickPoint(corridor.depot)}
                  onSelectTruck={pickTruck}
                  onCollapse={() => setHudOpen(false)}
                />
              )}
            </AnimatePresence>

            <motion.div
              className="map-playback-dock"
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.24, ease: uiEase, delay: reduced ? 0 : 0.105 }}
            >
              {demoPlayback === undefined ? (
                <div className="dock-left-controls">
                  <button type="button" className="button playback-action" onClick={togglePlayback}>
                    {playing ? <Pause size={14} /> : <Play size={14} />}
                    {playing ? 'Pause' : 'Play 24h'}
                  </button>
                  <button
                    type="button"
                    className="button secondary speed-toggle kvt-metric"
                    aria-pressed={speedMultiplier === 2.5}
                    onClick={() => setSpeedMultiplier(s => (s === 1 ? 2.5 : 1))}
                    title="Toggle simulation playback speed"
                  >
                    <Gauge size={12} aria-hidden="true" /> {speedMultiplier}×
                  </button>
                </div>
              ) : (
                <span className="demo-route-status"><Play size={14} aria-hidden="true" /> Demo</span>
              )}

              <strong className="dock-clock kvt-metric" data-testid="simulation-clock">{clockLabel(minute)}</strong>
              <span className={`pill kvt-metric dock-phase ${telemetry.quiet ? 'green' : telemetry.power === 'Shore' ? 'ochre' : 'muted'}`}>
                {telemetry.phase}
              </span>

              <label className="playback-slider">
                <span className="slider-bands" aria-hidden="true">
                  <i className="band-solar" />
                  <i className="band-peak" />
                  <i className="band-progress" style={{ width: `${dockPercent.toFixed(1)}%` }} />
                </span>
                <input
                  type="range"
                  aria-label="Simulation time"
                  aria-valuetext={clockLabel(minute)}
                  min={FIRST_MINUTE}
                  max={LAST_MINUTE}
                  step={1}
                  value={Math.round(minute)}
                  onChange={event => {
                    if (demoPlayback === 'running') onDemoSeek?.();
                    seek(Number(event.target.value));
                  }}
                />
                <span className="slider-ticks kvt-metric" aria-hidden="true">
                  <i>04</i><i>10</i><i>14</i><i>18</i><i>22</i>
                </span>
              </label>

              {demoPlayback === undefined && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Reset simulation clock"
                  onClick={() => { setPlaying(false); seek(FIRST_MINUTE); }}
                >
                  <RotateCcw size={14} />
                </button>
              )}
            </motion.div>
          </div>
          {tilesFailed && <span role="status" className="tile-notice">Offline route layer</span>}
        </section>
      </div>

      <Toast message={toast || undefined} onDismiss={() => setToast('')} />
    </>
  );
}
