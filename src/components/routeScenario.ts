import type { Coordinates } from '../types/kvt';
import { SIMULATION_ASSUMPTIONS } from '../mocks/corridorData';

export const scenarios = {
  heatwave: { label: 'Heatwave +15m', delayMinutes: 15 },
  pickup: { label: 'Bonus Pickup', delayMinutes: 10 },
} as const;
export type ScenarioId = keyof typeof scenarios;
export type RouteScenario = { id: ScenarioId; location: Coordinates };

export interface RoadRoute {
  path: Coordinates[];
  distanceKm: number;
  durationMinutes: number;
}

const ROUTER_URL = import.meta.env.VITE_ROUTER_URL?.trim() || 'https://router.project-osrm.org';

/** Road-following route from an OSRM driving graph. Never substitutes a straight line. */
export async function getRoadRoute(points: Coordinates[], signal?: AbortSignal): Promise<RoadRoute> {
  if (points.length < 2) throw new Error('A road route needs at least two locations.');
  const coordinates = points.map(([lat, lon]) => `${lon},${lat}`).join(';');
  const url = `${ROUTER_URL}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=true&alternatives=true`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Road router returned ${response.status}.`);
  const payload = await response.json() as {
    code?: string;
    routes?: Array<{ distance: number; duration: number; geometry: { coordinates: [number, number][] } }>;
  };
  const candidates = payload.code === 'Ok' ? payload.routes ?? [] : [];
  const minDistance = Math.min(...candidates.map(route => route.distance));
  const minDuration = Math.min(...candidates.map(route => route.duration));
  const route = candidates.slice().sort((a, b) => {
    const score = (candidate: typeof a) => 0.7 * candidate.distance / Math.max(1, minDistance) + 0.3 * candidate.duration / Math.max(1, minDuration);
    return score(a) - score(b);
  })[0];
  if (!route || route.geometry.coordinates.length < 2) throw new Error('No drivable road route found for this pickup.');
  return {
    path: route.geometry.coordinates.map(([lon, lat]) => [lat, lon]),
    distanceKm: route.distance / 1000,
    durationMinutes: route.duration / 60,
  };
}

export function estimateLoadingMinutes(input: { weightKg: number; pallets: number; packaging: string }) {
  const packaging = input.packaging.toLowerCase();
  const packagingMinutes = /loose|manual|fragile|insulated crate/.test(packaging) ? 6 : /crate|carton|box|case|pallet/.test(packaging) ? 3 : 4;
  // Initial simulation assumptions: 8 min setup + 1.5 min per 100 kg + 4 min per pallet + packaging handling.
  return Math.round(SIMULATION_ASSUMPTIONS.loadingSetupMinutes
    + Math.max(0, input.weightKg) / 100 * SIMULATION_ASSUMPTIONS.loadingMinutesPer100Kg
    + Math.max(0, input.pallets) * SIMULATION_ASSUMPTIONS.loadingMinutesPerPallet
    + packagingMinutes);
}

export function lengthKm(a: Coordinates, b: Coordinates) {
  return 111.195 * Math.hypot(b[0] - a[0], (b[1] - a[1]) * Math.cos((a[0] + b[0]) * Math.PI / 360));
}

export function pathKm(path: Coordinates[]) {
  return path.slice(1).reduce((sum, point, index) => sum + lengthKm(path[index], point), 0);
}

export function scenarioDetour(path: Coordinates[], scenario: RouteScenario) {
  let index = 0;
  let extraKm = Infinity;
  for (let next = 1; next < path.length; next += 1) {
    const added = lengthKm(path[next - 1], scenario.location) + lengthKm(scenario.location, path[next]) - lengthKm(path[next - 1], path[next]);
    if (added < extraKm) {
      extraKm = added;
      index = next - 1;
    }
  }
  const segment = [path[index], scenario.location, path[index + 1]];
  if (scenario.id === 'heatwave') return { path, segment, extraKm: 0 };
  return { path: [...path.slice(0, index + 1), ...segment.slice(1, 2), ...path.slice(index + 1)], segment, extraKm };
}
