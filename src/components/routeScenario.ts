import type { Coordinates } from '../types/kvt';

export const scenarios = {
  heatwave: { label: 'Heatwave +15m', delayMinutes: 15 },
  pickup: { label: 'Bonus Pickup', delayMinutes: 10 },
} as const;
export type ScenarioId = keyof typeof scenarios;
export type RouteScenario = { id: ScenarioId; location: Coordinates };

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
