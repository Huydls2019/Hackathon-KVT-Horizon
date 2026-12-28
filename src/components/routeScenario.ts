import type { Coordinates, OdorClass, TemperatureZone } from '../types/kvt';
import { ENERGY_MODEL, SIMULATION_ASSUMPTIONS, TRUCK_STANDARD } from '../mocks/corridorData';
import type { CarbonHour } from '../types/kvt';

export const scenarios = {
  heatwave: { label: 'Heatwave +15m', delayMinutes: 15 },
  pickup: { label: 'Bonus Pickup', delayMinutes: 10 },
} as const;
export type ScenarioId = keyof typeof scenarios;
export type RouteScenario = { id: ScenarioId; location: Coordinates };

export interface RoadRoute {
  path: Coordinates[];
  waypoints: Coordinates[];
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
    waypoints?: Array<{ location: [number, number] }>;
  };
  const candidates = payload.code === 'Ok' ? payload.routes ?? [] : [];
  const minDistance = Math.min(...candidates.map(route => route.distance));
  const minDuration = Math.min(...candidates.map(route => route.duration));
  const route = candidates.slice().sort((a, b) => {
    const score = (candidate: typeof a) => 0.7 * candidate.distance / Math.max(1, minDistance) + 0.3 * candidate.duration / Math.max(1, minDuration);
    return score(a) - score(b);
  })[0];
  if (!route || route.geometry.coordinates.length < 2) throw new Error('No drivable road route found for this pickup.');
  const waypoints = (payload.waypoints ?? []).map(({ location: [lon, lat] }) => [lat, lon] as Coordinates);
  const path = route.geometry.coordinates.map(([lon, lat]) => [lat, lon] as Coordinates);
  // OSRM can simplify geometry around a waypoint. Put each exact snapped
  // waypoint back into the line so the rendered route touches its marker.
  for (const waypoint of waypoints) {
    let nearestIndex = 0;
    let nearestDistance = Infinity;
    for (let index = 0; index < path.length; index += 1) {
      const distance = Math.hypot(path[index][0] - waypoint[0], (path[index][1] - waypoint[1]) * Math.cos(waypoint[0] * Math.PI / 180));
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    }
    path.splice(nearestIndex + 1, 0, waypoint);
  }
  return {
    path,
    waypoints,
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

export interface ChargingWindowPlan {
  startHour: number;
  endHour: number;
  energyKwh: number;
  carbonKg: number;
}

export function optimizeChargingWindows(
  carbon: CarbonHour[],
  arrivalHour: number,
  targetKwh: number,
  departureDeadlineHour: number = SIMULATION_ASSUMPTIONS.nextDepartureHour,
) {
  const powerKw = SIMULATION_ASSUMPTIONS.shorePowerKw;
  const slots: Array<{ start: number; end: number; intensity: number }> = [];
  // The truck is unavailable for charging until its estimated return to the depot.
  for (let hour = Math.floor(arrivalHour); hour < departureDeadlineHour; hour += 1) {
    const start = Math.max(arrivalHour, hour);
    const end = Math.min(departureDeadlineHour, hour + 1);
    if (end <= start) continue;
    const signal = carbon.find(item => item.hour === hour % 24);
    if (signal) slots.push({ start, end, intensity: signal.gramsCo2PerKwh });
  }
  const availableHours = slots.reduce((sum, slot) => sum + slot.end - slot.start, 0);
  const availableKwh = availableHours * powerKw;
  let remainingKwh = targetKwh;
  const selected: ChargingWindowPlan[] = [];
  for (const slot of slots.slice().sort((a, b) => a.intensity - b.intensity || a.start - b.start)) {
    if (remainingKwh <= 0) break;
    const slotEnergy = Math.min(remainingKwh, (slot.end - slot.start) * powerKw);
    const duration = slotEnergy / powerKw;
    selected.push({
      startHour: slot.start,
      endHour: slot.start + duration,
      energyKwh: slotEnergy,
      carbonKg: slotEnergy * slot.intensity / 1000,
    });
    remainingKwh -= slotEnergy;
  }
  selected.sort((a, b) => a.startHour - b.startHour);
  const windows = selected.reduce<ChargingWindowPlan[]>((merged, slot) => {
    const previous = merged.at(-1);
    if (previous && Math.abs(previous.endHour - slot.startHour) < 1e-6) {
      previous.endHour = slot.endHour;
      previous.energyKwh += slot.energyKwh;
      previous.carbonKg += slot.carbonKg;
    } else merged.push({ ...slot });
    return merged;
  }, []);
  return {
    windows,
    targetKwh,
    availableHours,
    availableKwh,
    deliveredKwh: targetKwh - remainingKwh,
    shortfallKwh: Math.max(0, remainingKwh),
    carbonKg: selected.reduce((sum, slot) => sum + slot.carbonKg, 0),
    requiredHours: targetKwh / powerKw,
    feasible: remainingKwh <= 1e-6,
  };
}

export interface MissionStopInput {
  name: string;
  coordinates: Coordinates;
  kind: 'delivery' | 'pickup';
  mandatory: boolean;
  serviceMinutes: number;
  weightKg: number;
  pallets: number;
  temperatureZone: TemperatureZone;
  odorClass: OdorClass;
}

export interface MissionTourPlan {
  path: Coordinates[];
  missionSegments: Array<{ path: Coordinates[]; startHour: number; endHour: number }>;
  stopOrder: string[];
  plannedStops: Array<Pick<MissionStopInput, 'name' | 'coordinates' | 'kind'>>;
  unservedStops: string[];
  allStopsVisited: boolean;
  distanceKm: number;
  driveMinutes: number;
  loadingMinutes: number;
  arrivalHour: number;
  lfpStartKwh: number;
  lfpUsedKwh: number;
  lfpRemainingKwh: number;
  lfpRemainingPercent: number;
  chargeTargetKwh: number;
  nextMissionCoolingKwh: number;
  nextMissionTargetKwh: number;
  charging: ReturnType<typeof optimizeChargingWindows>;
  missionChargingWindows: ChargingWindowPlan[];
  missionDwellWindows: Array<{ startHour: number; endHour: number }>;
  missionChargingMinutes: number;
  missionChargingCarbonKg: number;
  timeFeasible: boolean;
  coldFeasible: boolean;
  capacityFeasible: boolean;
  cargoFeasible: boolean;
}

interface RoadMatrix {
  distances: number[][];
  durations: number[][];
}

async function getRoadMatrix(points: Coordinates[], signal?: AbortSignal): Promise<RoadMatrix> {
  const coordinates = points.map(([lat, lon]) => `${lon},${lat}`).join(';');
  const url = `${ROUTER_URL}/table/v1/driving/${coordinates}?annotations=distance,duration`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Road router returned ${response.status}.`);
  const payload = await response.json() as { code?: string; distances?: number[][]; durations?: number[][] };
  if (payload.code !== 'Ok' || !payload.distances || !payload.durations) {
    throw new Error('Road router did not return a complete distance/time matrix.');
  }
  return { distances: payload.distances, durations: payload.durations };
}

/** Preview an unbooked point by inserting it at the best position in the active mission order. */
export async function getRoadRouteWithInsertedStop(
  depot: Coordinates,
  plannedStops: Array<Pick<MissionStopInput, 'coordinates'>>,
  candidate: Coordinates,
  signal?: AbortSignal,
): Promise<RoadRoute> {
  const matrix = await getRoadMatrix([depot, ...plannedStops.map(stop => stop.coordinates), candidate], signal);
  const candidateIndex = plannedStops.length + 1;
  const orders = Array.from({ length: plannedStops.length + 1 }, (_, insertionIndex) => {
    const existingIndices = Array.from({ length: plannedStops.length }, (_, index) => index + 1);
    existingIndices.splice(insertionIndex, 0, candidateIndex);
    return [0, ...existingIndices, 0];
  });
  const options = orders.map(indices => {
    let distance = 0;
    let duration = 0;
    for (let index = 1; index < indices.length; index += 1) {
      distance += matrix.distances[indices[index - 1]]?.[indices[index]] ?? Infinity;
      duration += matrix.durations[indices[index - 1]]?.[indices[index]] ?? Infinity;
    }
    return { indices, distance, duration };
  });
  const minDistance = Math.min(...options.map(option => option.distance));
  const minDuration = Math.min(...options.map(option => option.duration));
  const best = options.sort((a, b) => {
    const score = (option: typeof a) => 0.7 * option.distance / Math.max(1, minDistance) + 0.3 * option.duration / Math.max(1, minDuration);
    return score(a) - score(b);
  })[0];
  const points = best.indices.map(index => index === 0 ? depot : index === candidateIndex ? candidate : plannedStops[index - 1].coordinates);
  return getRoadRoute(points, signal);
}

/**
 * Routes deliveries and approved pickups in one mission. When e-TRU energy is
 * low, the vehicle returns to the depot, charges for the next leg, then resumes.
 * Every approved pickup is included. A genetic search minimizes charging CO₂,
 * then road distance, among routes that meet operational constraints.
 */
export async function optimizeMissionTour(
  depot: Coordinates,
  stops: MissionStopInput[],
  carbon: CarbonHour[],
  nextMissionCoolingKwh = 0,
  washTicketConfirmed = false,
  signal?: AbortSignal,
): Promise<MissionTourPlan> {
  if (stops.length === 0) throw new Error('At least one mission stop is required.');
  const invalidStops = stops.filter(stop => !stop.coordinates.every(Number.isFinite)
    || !Number.isFinite(stop.weightKg) || stop.weightKg < 0
    || !Number.isFinite(stop.pallets) || stop.pallets < 0
    || !Number.isFinite(stop.serviceMinutes) || stop.serviceMinutes < 0).map(stop => stop.name);
  if (invalidStops.length) {
    throw new Error(`Route inputs have invalid cargo or service values for: ${invalidStops.join(', ')}.`);
  }

  const matrix = await getRoadMatrix([depot, ...stops.map(stop => stop.coordinates)], signal);
  const unreachable = stops.filter((_, index) => {
    const node = index + 1;
    return !Number.isFinite(matrix.distances[0]?.[node])
      || !Number.isFinite(matrix.distances[node]?.[0])
      || !Number.isFinite(matrix.durations[0]?.[node])
      || !Number.isFinite(matrix.durations[node]?.[0]);
  }).map(stop => stop.name);
  if (unreachable.length) {
    throw new Error(`Road router cannot connect these required stops to the depot: ${unreachable.join(', ')}. Check their map locations.`);
  }
  const capacityKwh = SIMULATION_ASSUMPTIONS.lfpCapacityKwh;
  const startKwh = capacityKwh * SIMULATION_ASSUMPTIONS.lfpStartSocPercent / 100;
  const reserveKwh = capacityKwh * SIMULATION_ASSUMPTIONS.lfpReservePercent / 100;
  const nextMissionTargetKwh = Math.min(capacityKwh, reserveKwh + Math.max(0, nextMissionCoolingKwh));
  const coolingKw = ENERGY_MODEL.shorePowerKwh / ENERGY_MODEL.coolingHours;
  const mandatoryStops = stops.flatMap((stop, index) => stop.mandatory ? [index + 1] : []);
  const optionalPickupStops = stops.flatMap((stop, index) => stop.kind === 'pickup' && !stop.mandatory ? [index + 1] : []);

  type Segment = {
    order: number[];
    distanceKm: number;
    driveMinutes: number;
    serviceMinutes: number;
    lfpUsedKwh: number;
    capacityFeasible: boolean;
    cargoFeasible: boolean;
  };
  type Candidate = {
    order: number[];
    missionSegments: Array<{ order: number[]; startHour: number; endHour: number }>;
    distanceKm: number;
    driveMinutes: number;
    serviceMinutes: number;
    missionChargingMinutes: number;
    missionChargingCarbonKg: number;
    missionChargingWindows: ChargingWindowPlan[];
    missionDwellWindows: Array<{ startHour: number; endHour: number }>;
    arrivalHour: number;
    lfpUsedKwh: number;
    lfpRemainingKwh: number;
    timeFeasible: boolean;
    coldFeasible: boolean;
    capacityFeasible: boolean;
    cargoFeasible: boolean;
    chargeTargetKwh: number;
    charging: ReturnType<typeof optimizeChargingWindows>;
  };
  const evaluationFailures = { noFeasibleLfpLeg: 0, midRouteChargeShortfall: 0, legStillUnavailableAfterCharge: 0 };

  const evaluate = (order: number[]): Candidate | undefined => {
    const delivered = new Set<number>();
    const missionSegments: Array<{ order: number[]; startHour: number; endHour: number }> = [];
    const missionChargingWindows: ChargingWindowPlan[] = [];
    const missionDwellWindows: Array<{ startHour: number; endHour: number }> = [];
    let distanceKm = 0;
    let driveMinutes = 0;
    let serviceMinutes = 0;
    let missionChargingMinutes = 0;
    let missionChargingCarbonKg = 0;
    let lfpUsedKwh = 0;
    let lfpRemainingKwh = startKwh;
    let now: number = SIMULATION_ASSUMPTIONS.missionDepartureHour;
    let capacityFeasible = true;
    let cargoFeasible = true;

    const farthestSegment = (offset: number, availableKwh: number) => {
      let selected: Segment | undefined;
      let end = offset;
      const remainingDeliveries = stops.flatMap((stop, index) =>
        stop.kind === 'delivery' && stop.mandatory && !delivered.has(index + 1) ? [stop] : []);
      let activeCargo = [...remainingDeliveries];
      let currentWeightKg = remainingDeliveries.reduce((sum, stop) => sum + stop.weightKg, 0);
      let currentPallets = remainingDeliveries.reduce((sum, stop) => sum + stop.pallets, 0);
      let segmentCapacityFeasible = currentWeightKg <= TRUCK_STANDARD.maxPayloadKg && currentPallets <= TRUCK_STANDARD.maxPallets;
      let segmentCargoFeasible = new Set(activeCargo.map(cargo => cargo.temperatureZone)).size <= 1
        && (washTicketConfirmed || new Set(activeCargo.map(cargo => cargo.odorClass)).size <= 1);
      let distanceToStopMeters = 0;
      let driveToStopMinutes = 0;
      let serviceMinutes = 0;
      let energyToStopKwh = 0;
      let from = 0;
      for (let next = offset + 1; next <= order.length; next += 1) {
        const to = order[next - 1];
        const legMeters = matrix.distances[from]?.[to] ?? Infinity;
        const legMinutes = (matrix.durations[from]?.[to] ?? Infinity) / 60;
        distanceToStopMeters += legMeters;
        driveToStopMinutes += legMinutes;
        const loadFactor = 1
          + currentWeightKg / TRUCK_STANDARD.maxPayloadKg * SIMULATION_ASSUMPTIONS.coolingLoadWeightFactor
          + currentPallets / TRUCK_STANDARD.maxPallets * SIMULATION_ASSUMPTIONS.coolingLoadPalletFactor;
        energyToStopKwh += coolingKw * loadFactor * legMinutes / 60;

        const stop = stops[to - 1];
        const weightAfter = currentWeightKg + (stop.kind === 'pickup' ? stop.weightKg : -stop.weightKg);
        const palletsAfter = currentPallets + (stop.kind === 'pickup' ? stop.pallets : -stop.pallets);
        const serviceLoadFactor = 1
          + Math.max(currentWeightKg, weightAfter) / TRUCK_STANDARD.maxPayloadKg * SIMULATION_ASSUMPTIONS.coolingLoadWeightFactor
          + Math.max(currentPallets, palletsAfter) / TRUCK_STANDARD.maxPallets * SIMULATION_ASSUMPTIONS.coolingLoadPalletFactor;
        serviceMinutes += stop.serviceMinutes;
        energyToStopKwh += coolingKw * serviceLoadFactor * stop.serviceMinutes / 60 * SIMULATION_ASSUMPTIONS.doorOpenCoolingMultiplier;
        if (stop.kind === 'pickup') {
          const mixedCargo = [...activeCargo, stop];
          if (new Set(mixedCargo.map(cargo => cargo.temperatureZone)).size > 1
            || (!washTicketConfirmed && new Set(mixedCargo.map(cargo => cargo.odorClass)).size > 1)) segmentCargoFeasible = false;
          activeCargo = mixedCargo;
        } else activeCargo = activeCargo.filter(cargo => cargo !== stop);
        currentWeightKg = weightAfter;
        currentPallets = palletsAfter;
        if (currentWeightKg < -1e-6 || currentPallets < 0
          || currentWeightKg > TRUCK_STANDARD.maxPayloadKg || currentPallets > TRUCK_STANDARD.maxPallets) segmentCapacityFeasible = false;

        const returnMeters = matrix.distances[to]?.[0] ?? Infinity;
        const returnMinutes = (matrix.durations[to]?.[0] ?? Infinity) / 60;
        const returnLoadFactor = 1
          + currentWeightKg / TRUCK_STANDARD.maxPayloadKg * SIMULATION_ASSUMPTIONS.coolingLoadWeightFactor
          + currentPallets / TRUCK_STANDARD.maxPallets * SIMULATION_ASSUMPTIONS.coolingLoadPalletFactor;
        const segment: Segment = {
          order: order.slice(offset, next),
          distanceKm: (distanceToStopMeters + returnMeters) / 1000,
          driveMinutes: driveToStopMinutes + returnMinutes,
          serviceMinutes,
          lfpUsedKwh: energyToStopKwh + coolingKw * returnLoadFactor * returnMinutes / 60,
          capacityFeasible: segmentCapacityFeasible,
          cargoFeasible: segmentCargoFeasible,
        };
        if (segment.lfpUsedKwh <= availableKwh + 1e-6) {
          selected = segment;
          end = next;
        }
        from = to;
      }
      return { segment: selected, end };
    };

    let offset = 0;
    while (offset < order.length) {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Route optimization was cancelled.', 'AbortError');
      let choice = farthestSegment(offset, lfpRemainingKwh);
      if (!choice.segment) {
        // The depot is the only modeled shore-power site. Recharge there, then
        // resume the same stop order with only the energy the next leg needs.
        const nextWithFullBattery = farthestSegment(offset, capacityKwh);
        if (!nextWithFullBattery.segment) {
          evaluationFailures.noFeasibleLfpLeg += 1;
          return undefined;
        }
        const requiredKwh = Math.max(0, nextWithFullBattery.segment.lfpUsedKwh - lfpRemainingKwh);
        const dwellStart = now;
        // Keep a complete all-stop plan even if the in-route recharge pushes
        // the return past shift end; timeFeasible reports that separately.
        const chargePlan = optimizeChargingWindows(carbon, now, requiredKwh, SIMULATION_ASSUMPTIONS.nextDepartureHour);
        if (!chargePlan.feasible) {
          evaluationFailures.midRouteChargeShortfall += 1;
          return undefined;
        }
        const dwellEnd = chargePlan.windows.reduce<number>((end, window) => Math.max(end, window.endHour), now);
        if (dwellEnd > dwellStart) {
          missionDwellWindows.push({ startHour: dwellStart, endHour: dwellEnd });
          missionChargingWindows.push(...chargePlan.windows);
          missionChargingMinutes += (dwellEnd - dwellStart) * 60;
          missionChargingCarbonKg += chargePlan.carbonKg;
          lfpRemainingKwh = Math.min(capacityKwh, lfpRemainingKwh + chargePlan.deliveredKwh);
          now = dwellEnd;
        }
        choice = farthestSegment(offset, lfpRemainingKwh);
        if (!choice.segment) {
          evaluationFailures.legStillUnavailableAfterCharge += 1;
          return undefined;
        }
      }

      const segment = choice.segment;
      const segmentStartHour = now;
      distanceKm += segment.distanceKm;
      driveMinutes += segment.driveMinutes;
      serviceMinutes += segment.serviceMinutes;
      lfpUsedKwh += segment.lfpUsedKwh;
      capacityFeasible &&= segment.capacityFeasible;
      cargoFeasible &&= segment.cargoFeasible;
      lfpRemainingKwh = Math.max(0, lfpRemainingKwh - segment.lfpUsedKwh);
      for (const index of segment.order) {
        if (stops[index - 1].kind === 'delivery') delivered.add(index);
      }
      now += (segment.driveMinutes + segment.serviceMinutes) / 60;
      missionSegments.push({ order: segment.order, startHour: segmentStartHour, endHour: now });
      offset = choice.end;
    }

    const arrivalHour = now;
    const timeFeasible = arrivalHour <= SIMULATION_ASSUMPTIONS.backhaulShiftEndHour;
    const chargeTargetKwh = Math.min(Math.max(0, nextMissionTargetKwh - lfpRemainingKwh), Math.max(0, capacityKwh - lfpRemainingKwh));
    const charging = optimizeChargingWindows(carbon, arrivalHour, chargeTargetKwh);
    return {
      order,
      missionSegments,
      distanceKm,
      driveMinutes,
      serviceMinutes,
      missionChargingMinutes,
      missionChargingCarbonKg,
      missionChargingWindows,
      missionDwellWindows,
      arrivalHour,
      lfpUsedKwh,
      lfpRemainingKwh,
      timeFeasible,
      coldFeasible: true,
      capacityFeasible,
      cargoFeasible,
      chargeTargetKwh,
      charging,
    };
  };

  const totalChargingCarbon = (candidate: Candidate) => candidate.charging.carbonKg + candidate.missionChargingCarbonKg;
  const isFeasible = (candidate: Candidate) => candidate.timeFeasible && candidate.coldFeasible
    && candidate.capacityFeasible && candidate.cargoFeasible && candidate.charging.feasible;
  const violationCount = (candidate: Candidate) => Number(!candidate.timeFeasible)
    + Number(!candidate.coldFeasible) + Number(!candidate.capacityFeasible) + Number(!candidate.cargoFeasible)
    + Number(!candidate.charging.feasible);
  type Genome = { order: number[] };
  type RatedGenome = { genome: Genome; candidate?: Candidate };
  let seed = 2166136261;
  for (const stop of stops) {
    for (const character of stop.name) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  }
  const random = () => {
    seed += 0x6D2B79F5;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const shuffle = (values: number[]) => {
    const result = [...values];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const other = Math.floor(random() * (index + 1));
      [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
  };
  const allGenes = [...mandatoryStops, ...optionalPickupStops];
  const rate = (genome: Genome): RatedGenome => {
    return { genome, candidate: evaluate(genome.order) };
  };
  const compareRated = (a: RatedGenome, b: RatedGenome) => {
    if (!a.candidate || !b.candidate) return a.candidate ? -1 : b.candidate ? 1 : 0;
    const feasibleA = isFeasible(a.candidate);
    const feasibleB = isFeasible(b.candidate);
    if (feasibleA !== feasibleB) return feasibleA ? -1 : 1;
    if (!feasibleA) {
      const violations = violationCount(a.candidate) - violationCount(b.candidate);
      if (violations) return violations;
    }
    return totalChargingCarbon(a.candidate) - totalChargingCarbon(b.candidate)
      || a.candidate.distanceKm - b.candidate.distanceKm;
  };
  const orderCrossover = (left: number[], right: number[]) => {
    if (left.length < 2) return [...left];
    const start = Math.floor(random() * left.length);
    const end = start + 1 + Math.floor(random() * (left.length - start));
    const child = Array<number>(left.length).fill(-1);
    child.splice(start, end - start, ...left.slice(start, end));
    const remaining = right.filter(gene => !child.includes(gene));
    let cursor = 0;
    return child.map(gene => gene === -1 ? remaining[cursor++] : gene);
  };
  const populationSize = 72;
  const generationCount = 64;
  const population: RatedGenome[] = [];
  population.push(rate({ order: [...allGenes] }));
  population.push(rate({ order: [...allGenes].reverse() }));
  while (population.length < populationSize) population.push(rate({ order: shuffle(allGenes) }));
  const tournament = (pool: RatedGenome[]) => {
    let best = pool[Math.floor(random() * pool.length)];
    for (let pick = 1; pick < 3; pick += 1) {
      const contender = pool[Math.floor(random() * pool.length)];
      if (compareRated(contender, best) < 0) best = contender;
    }
    return best;
  };

  let bestEver: RatedGenome | undefined;
  for (const individual of population) {
    if (individual.candidate && (!bestEver || compareRated(individual, bestEver) < 0)) bestEver = individual;
  }
  // Every chromosome is a permutation of all mission stops; mutations can
  // change order but can never remove an approved pickup.
  for (let generation = 0; generation < generationCount; generation += 1) {
    if (signal?.aborted) throw signal.reason ?? new DOMException('Route optimization was cancelled.', 'AbortError');
    population.sort(compareRated);
    const next = population.slice(0, 8);
    while (next.length < populationSize) {
      const first = tournament(population).genome;
      const second = tournament(population).genome;
      const child: Genome = { order: orderCrossover(first.order, second.order) };
      if (random() < 0.8 && child.order.length > 1) {
        const a = Math.floor(random() * child.order.length);
        const b = Math.floor(random() * child.order.length);
        [child.order[a], child.order[b]] = [child.order[b], child.order[a]];
      }
      if (random() < 0.35 && child.order.length > 2) {
        const a = Math.floor(random() * child.order.length);
        const b = Math.floor(random() * child.order.length);
        const start = Math.min(a, b), end = Math.max(a, b);
        child.order.splice(start, end - start + 1, ...child.order.slice(start, end + 1).reverse());
      }
      const childRate = rate(child);
      if (childRate.candidate && (!bestEver || compareRated(childRate, bestEver) < 0)) bestEver = childRate;
      next.push(childRate);
    }
    population.splice(0, population.length, ...next);
    if (generation % 4 === 3) await new Promise<void>(resolve => setTimeout(resolve, 0));
  }

  population.sort(compareRated);
  const best = bestEver?.candidate;
  if (!best) {
    const { noFeasibleLfpLeg, midRouteChargeShortfall, legStillUnavailableAfterCharge } = evaluationFailures;
    const initialDeliveryWeight = stops.filter(stop => stop.kind === 'delivery' && stop.mandatory).reduce((sum, stop) => sum + stop.weightKg, 0);
    const initialDeliveryPallets = stops.filter(stop => stop.kind === 'delivery' && stop.mandatory).reduce((sum, stop) => sum + stop.pallets, 0);
    const directLegs = stops.map((stop, index) => {
      const node = index + 1;
      const driveMinutes = ((matrix.durations[0]?.[node] ?? 0) + (matrix.durations[node]?.[0] ?? 0)) / 60;
      const afterWeight = initialDeliveryWeight + (stop.kind === 'pickup' ? stop.weightKg : -stop.weightKg);
      const afterPallets = initialDeliveryPallets + (stop.kind === 'pickup' ? stop.pallets : -stop.pallets);
      const loadFactor = 1
        + Math.max(initialDeliveryWeight, afterWeight) / TRUCK_STANDARD.maxPayloadKg * SIMULATION_ASSUMPTIONS.coolingLoadWeightFactor
        + Math.max(initialDeliveryPallets, afterPallets) / TRUCK_STANDARD.maxPallets * SIMULATION_ASSUMPTIONS.coolingLoadPalletFactor;
      const energyKwh = coolingKw * loadFactor * (driveMinutes + stop.serviceMinutes * SIMULATION_ASSUMPTIONS.doorOpenCoolingMultiplier) / 60;
      return `${stop.name}: ${energyKwh.toFixed(1)} kWh, ${driveMinutes.toFixed(0)} drive min`;
    }).join('; ');
    throw new Error(`No all-stop route found. No depot-to-depot leg fits the ${capacityKwh.toFixed(0)} kWh LFP (${noFeasibleLfpLeg} trials); charge shortfall ${midRouteChargeShortfall}; post-charge failures ${legStillUnavailableAfterCharge}. Direct leg estimates: ${directLegs}.`);
  }
  const orderedStops = best.order.map(index => stops[index - 1]);
  const unservedStops = stops.filter((stop, index) => stop.kind === 'pickup' && !best.order.includes(index + 1)).map(stop => stop.name);
  const snappedStops = new Map<number, Coordinates>();
  const missionSegments = await Promise.all(best.missionSegments.map(async segment => {
    const routePoints = [depot, ...segment.order.map(index => stops[index - 1].coordinates), depot];
    const route = await getRoadRoute(routePoints, signal);
    segment.order.forEach((stopIndex, waypointIndex) => {
      const snapped = route.waypoints[waypointIndex + 1];
      if (snapped) snappedStops.set(stopIndex, snapped);
    });
    return { path: route.path, startHour: segment.startHour, endHour: segment.endHour };
  }));
  const path = missionSegments.flatMap((segment, index) => index === 0 ? segment.path : segment.path.slice(1));
  return {
    path,
    missionSegments,
    stopOrder: orderedStops.map(stop => stop.name),
    plannedStops: orderedStops.map((stop, index) => ({
      name: stop.name,
      coordinates: snappedStops.get(best.order[index]) ?? stop.coordinates,
      kind: stop.kind,
    })),
    unservedStops,
    allStopsVisited: unservedStops.length === 0,
    distanceKm: best.distanceKm,
    driveMinutes: best.driveMinutes,
    loadingMinutes: best.serviceMinutes,
    arrivalHour: best.arrivalHour,
    lfpStartKwh: startKwh,
    lfpUsedKwh: best.lfpUsedKwh,
    lfpRemainingKwh: best.lfpRemainingKwh,
    lfpRemainingPercent: best.lfpRemainingKwh / capacityKwh * 100,
    chargeTargetKwh: best.chargeTargetKwh,
    nextMissionCoolingKwh,
    nextMissionTargetKwh,
    charging: best.charging,
    missionChargingWindows: best.missionChargingWindows,
    missionDwellWindows: best.missionDwellWindows,
    missionChargingMinutes: best.missionChargingMinutes,
    missionChargingCarbonKg: best.missionChargingCarbonKg,
    timeFeasible: best.timeFeasible,
    coldFeasible: best.coldFeasible,
    capacityFeasible: best.capacityFeasible,
    cargoFeasible: best.cargoFeasible,
  };
}

/** Estimate cold-system energy for a planned next mission from route and cargo inputs. */
export function estimateColdEnergyKwh(input: {
  driveMinutes: number;
  handlingMinutes: number;
  weightKg: number;
  pallets: number;
}) {
  const coolingKw = ENERGY_MODEL.shorePowerKwh / ENERGY_MODEL.coolingHours;
  const averageLoadFactor = 1
    + Math.max(0, input.weightKg) / (2 * TRUCK_STANDARD.maxPayloadKg) * SIMULATION_ASSUMPTIONS.coolingLoadWeightFactor
    + Math.max(0, input.pallets) / (2 * TRUCK_STANDARD.maxPallets) * SIMULATION_ASSUMPTIONS.coolingLoadPalletFactor;
  return coolingKw * averageLoadFactor * (
    Math.max(0, input.driveMinutes) / 60
    + Math.max(0, input.handlingMinutes) / 60 * SIMULATION_ASSUMPTIONS.doorOpenCoolingMultiplier
  );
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
