import { BASELINE_CHARGE_WINDOW } from '../mocks/corridorData';
import type { Coordinates, Corridor, SimulationMode } from '../types/kvt';
import type { PowerState } from './TruckTelemetryPanel';
import { lengthKm } from './routeScenario';

function containsPoint([lat, lng]: Coordinates, polygon: Coordinates[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [aLat, aLng] = polygon[i];
    const [bLat, bLng] = polygon[j];
    if ((aLat > lat) !== (bLat > lat) && lng < ((bLng - aLng) * (lat - aLat)) / (bLat - aLat) + aLng) inside = !inside;
  }
  return inside;
}

function segmentBearing(a: Coordinates, b: Coordinates) {
  const dLat = b[0] - a[0];
  const dLng = (b[1] - a[1]) * Math.cos(((a[0] + b[0]) * Math.PI) / 360);
  if (dLat === 0 && dLng === 0) return 0;
  return ((Math.atan2(dLng, dLat) * 180) / Math.PI + 360) % 360;
}

// Paths are replaced when the route changes, so old indices can be garbage collected.
const distances = new WeakMap<Coordinates[], Float64Array>();
function distanceIndex(path: Coordinates[]) {
  const cached = distances.get(path);
  if (cached) return cached;
  const km = new Float64Array(path.length);
  for (let i = 1; i < path.length; i++) km[i] = km[i - 1] + lengthKm(path[i - 1], path[i]);
  distances.set(path, km);
  return km;
}

export function traceRouteProgress(path: Coordinates[], fraction: number): {
  location: Coordinates;
  bearing: number;
  traveled: Coordinates[];
} {
  if (path.length === 0) {
    return { location: [0, 0], bearing: 0, traveled: [] };
  }
  if (path.length === 1) {
    return { location: path[0], bearing: 0, traveled: [path[0]] };
  }
  const clamped = Math.min(1, Math.max(0, fraction));
  const km = distanceIndex(path);
  const target = km[km.length - 1] * clamped;
  let lo = 1, hi = km.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (km[mid] < target || km[mid] === 0) lo = mid + 1;
    else hi = mid;
  }
  if (km[lo] > km[lo - 1]) {
    const a = path[lo - 1], b = path[lo];
    const f = (target - km[lo - 1]) / (km[lo] - km[lo - 1]);
    const location: Coordinates = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    return { location, bearing: segmentBearing(a, b), traveled: [...path.slice(0, lo), location] };
  }

  const last = path[path.length - 1];
  const prev = path[path.length - 2] ?? last;
  return {
    location: last,
    bearing: segmentBearing(prev, last),
    traveled: path,
  };
}

export function clockLabel(minute: number) {
  const whole = Math.floor(minute);
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

export interface TravelLeg {
  start: number;
  end: number;
  path: Coordinates[];
  label: string;
}

export function getTelemetry(
  corridor: Corridor,
  mode: SimulationMode,
  minute: number,
  legs: TravelLeg[],
  chargingWindows: Array<{ startHour: number; endHour: number }> = [],
  missionDwellWindows: Array<{ startHour: number; endHour: number }> = [],
) {
  const optimized = mode === 'optimized';
  const leg = legs.find(item => minute >= item.start && minute < item.end);
  const dwellWindow = leg && missionDwellWindows.find(window => minute >= window.startHour * 60 && minute < window.endHour * 60);
  const legDwellWindows = leg ? missionDwellWindows.filter(window => window.startHour * 60 >= leg.start && window.endHour * 60 <= leg.end) : [];
  const totalDwellMinutes = legDwellWindows.reduce((sum, window) => sum + (window.endHour - window.startHour) * 60, 0);
  const elapsedDwellMinutes = legDwellWindows.reduce((sum, window) =>
    sum + Math.max(0, Math.min(minute, window.endHour * 60) - window.startHour * 60), 0);
  const activeLegMinutes = leg ? Math.max(1, leg.end - leg.start - totalDwellMinutes) : 1;
  const fraction = leg ? (minute - leg.start - elapsedDwellMinutes) / activeLegMinutes : 0;
  const progress = leg ? traceRouteProgress(leg.path, fraction) : null;
  const location = dwellWindow ? corridor.depot.coordinates : progress ? progress.location : corridor.depot.coordinates;
  const bearing = progress ? progress.bearing : 45;
  // Keep completed route legs visible so the truck's trace remains on the map
  // while it starts the return trip or waits at the hub.
  const traveled = legs
    .filter(item => item.end <= minute)
    .flatMap(item => item.path)
    .concat(progress?.traveled ?? []);
  const zone = corridor.geofences.find(item => containsPoint(location, item.polygon));
  const quiet = optimized && !!zone;
  const hour = minute / 60;
  const chargingNow = optimized && chargingWindows.some(window => hour >= window.startHour && hour < window.endHour);
  const shorePower = chargingNow && (!leg || !!dwellWindow);
  const evening = !optimized && minute >= BASELINE_CHARGE_WINDOW.startHour * 60 && minute < BASELINE_CHARGE_WINDOW.endHour * 60;
  const phase = dwellWindow
    ? shorePower ? 'Depot e-TRU charging' : 'Depot charging wait'
    : leg?.label ?? (shorePower ? 'Solar pre-cool' : evening ? 'Evening grid' : 'Depot standby');
  const power: PowerState = dwellWindow && !shorePower ? 'Standby' : quiet ? 'Quiet' : shorePower || evening ? 'Shore' : leg ? 'Transit' : 'Standby';
  return { location, bearing, traveled, zone, quiet, phase, power };
}

