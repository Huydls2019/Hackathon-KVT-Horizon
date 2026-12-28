import { COMPATIBILITY_CASES, CORRIDORS, ENERGY_MODEL, MASTER_ORDERS, ODOR_LABELS, REFERENCE_EMPTY_RATE_PERCENT, WTW_G_PER_TKM } from '../mocks/corridorData';
import type {
  ShipmentOrder, ShipmentInput, CreateBackhaulInput, CompatibilityResult, Coordinates, Corridor, CorridorId, BonusPickup,
  DriverCheckIn, DriverCheckInInput, ImpactKPIs, OdorClass, RejectionCode, SimulationMode,
} from '../types/kvt';

export const USE_MOCK = true;
const STORAGE_KEY = 'kvt-control-tower:master:v2';
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_EDGE = 800;

interface DemoState {
  orders: ShipmentOrder[];
  checkIns: DriverCheckIn[];
  bonusPickups: BonusPickup[];
}

const freshState = (): DemoState => ({ orders: initialOrders(), checkIns: [], bonusPickups: [] });
let memoryState: DemoState | undefined;

function accessibleStorage(): Storage | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}

function readState(): DemoState {
  const store = accessibleStorage();
  if (!store) return memoryState ?? freshState();
  let raw: string | null;
  try { raw = store.getItem(STORAGE_KEY); } catch { return memoryState ?? freshState(); }
  if (!raw) return memoryState ?? freshState();
  try {
    const parsed: DemoState = JSON.parse(raw);
    if (Array.isArray(parsed.orders) && Array.isArray(parsed.checkIns)) {
      return { ...parsed, bonusPickups: Array.isArray(parsed.bonusPickups) ? parsed.bonusPickups : [] };
    }
  } catch { /* A corrupt demo snapshot falls back to the seeded state. */ }
  return freshState();
}

function saveState(state: DemoState): void {
  const store = accessibleStorage();
  try { store?.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'SecurityError') {
      throw new Error('Demo storage is full or unavailable. Try a smaller photo or reset demo data.');
    }
  }
  memoryState = state;
}

// The future Hono Worker should expose these same-origin JSON contracts.
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, init);
  if (!response.ok) throw new Error(`KVT API request failed (${response.status}).`);
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

function postJson<T>(path: string, body: object): Promise<T> {
  return request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function query(path: string, params: Record<string, string>): string {
  return `${path}?${new URLSearchParams(params)}`;
}

function validCoordinates([lat, lng]: Coordinates): boolean {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

function forCorridor(state: DemoState, corridorId: CorridorId): ShipmentOrder[] {
  return state.orders.filter(order => order.corridorId === corridorId);
}

const sumWeight = (orders: ShipmentOrder[]) => orders.reduce((sum, order) => sum + order.weightKg, 0);

export function getRemainingCapacity(corridorId: CorridorId, orders: ShipmentOrder[], direction: ShipmentOrder['direction'] = 'backhaul') {
  const truck = CORRIDORS[corridorId].truck;
  const accepted = orders.filter(order => order.corridorId === corridorId && order.direction === direction && order.compatibility.approved);
  return {
    kg: Math.max(0, truck.maxPayloadKg - sumWeight(accepted)),
    pallets: Math.max(0, truck.maxPallets - accepted.reduce((sum, order) => sum + order.pallets, 0)),
  };
}

interface HygieneContext {
  previousLoad?: OdorClass;
  washTicketConfirmed?: boolean;
}

export function hasConfirmedWashTicket(checkIns: DriverCheckIn[], corridorId: CorridorId): boolean {
  return checkIns.some(checkIn => checkIn.corridorId === corridorId && checkIn.washTicketConfirmed === true && Boolean(checkIn.photo.url) && !checkIn.photo.preset);
}

export function checkCompatibility(input: ShipmentInput, orders: ShipmentOrder[], hygiene: HygieneContext = {}): CompatibilityResult {
  const { truck } = CORRIDORS[input.corridorId];
  const acceptedOrders = orders.filter(order => order.corridorId === input.corridorId && order.direction === input.direction && order.compatibility.approved);
  const codes: RejectionCode[] = [];
  const reasons: string[] = [];
  if (input.temperatureZone !== truck.temperatureZone || acceptedOrders.some(order => order.temperatureZone !== input.temperatureZone)) {
    codes.push('RULE-01');
    reasons.push('RULE-01 · Chilled 2–6 °C and frozen −18 °C cargo require separate loads.');
  }
  const previousLoad = hygiene.previousLoad ?? truck.previousLoad;
  const remainingOdors = [input.odorClass, ...acceptedOrders.map(order => order.odorClass)];
  if (!hygiene.washTicketConfirmed) remainingOdors.push(previousLoad);
  if (remainingOdors.includes('strong') && remainingOdors.includes('neutral')) {
    codes.push('RULE-02');
    reasons.push(`RULE-02 · ${ODOR_LABELS.strong} cargo or unwashed residue conflicts with ${ODOR_LABELS.neutral} cargo.`);
  }
  const remaining = getRemainingCapacity(input.corridorId, acceptedOrders, input.direction);
  if (!Number.isFinite(input.weightKg) || input.weightKg <= 0 || input.weightKg > remaining.kg ||
      !Number.isInteger(input.pallets) || input.pallets <= 0 || input.pallets > remaining.pallets) {
    codes.push('CAPACITY');
    reasons.push(`CAPACITY · Fit within ${remaining.kg.toLocaleString('en-US')} kg and ${remaining.pallets} available pallets.`);
  }
  if (codes.length) return { approved: false, status: 'REJECT_CONFLICT', codes, reasons };
  const firstDrop = input.doorSensitivity === 'high' && hygiene.washTicketConfirmed;
  return {
    approved: true, status: 'MATCH_APPROVED', loadingSequence: firstDrop ? 'FIRST_DROP_REAR_LOAD' : undefined,
    reasons: [
      'Temperature zone, odor class and available capacity match.',
      ...(firstDrop ? ['RULE-03 · FIRST_DROP_REAR_LOAD · stage at the rear doors for the first drop.']
        : input.doorSensitivity === 'high' ? ['RULE-03 · Confirm the mobile FSMA wash-ticket before first-drop rear loading.'] : []),
    ],
  };
}

function freightSavingsPercent(corridorId: CorridorId) {
  const { freightBaseline, freightOptimized } = CORRIDORS[corridorId].economics;
  return (freightBaseline - freightOptimized) / freightBaseline * 100;
}

function initialOrders(): ShipmentOrder[] {
  const orders: ShipmentOrder[] = [];
  for (const order of MASTER_ORDERS) {
    const compatibility = checkCompatibility(order, orders);
    orders.push({ ...order, compatibility, freightSavingsPercent: compatibility.approved && order.direction === 'backhaul' ? freightSavingsPercent(order.corridorId) : null });
  }
  return orders;
}

export function runCompatibilityCase(testCase: typeof COMPATIBILITY_CASES[number]) {
  const records = initialOrders().filter(order => (testCase.orderIds as readonly string[]).includes(order.id));
  const candidate = records.find(order => order.id === testCase.candidateId);
  if (!candidate) throw new Error(`Missing candidate for ${testCase.id}.`);
  const companions = records.filter(order => order.id !== candidate.id);
  // TC-03 is a conditional exercise, with confirmation provided as a test input only.
  const compatibility = checkCompatibility(candidate, companions, { washTicketConfirmed: testCase.id === 'TC-03' });
  return { records, compatibility, weightKg: sumWeight(records), pallets: records.reduce((sum, order) => sum + order.pallets, 0) };
}

export async function getCorridorData(corridorId: CorridorId): Promise<Corridor> {
  if (!USE_MOCK) return request<Corridor>(query('/corridor', { corridorId }));
  const { default: geometry } = await import('../mocks/osrmGeometry.json');
  const coordinates = (rows: number[][]): Coordinates[] => rows.map(([latitude, longitude]) => [latitude, longitude]);
  const routes = corridorId === 'jeju' ? [geometry.jejuAm, geometry.jejuPm] : [geometry.dnAm, geometry.dnPm];
  const returnPath = coordinates(routes[1]);
  const state = readState();
  const corridor: Corridor = {
    ...structuredClone(CORRIDORS[corridorId]),
    outboundPath: coordinates(routes[0]), optimizedReturnPath: returnPath, baselineReturnPath: returnPath,
  };
  const availablePickups = [...corridor.pickupAreas, ...state.bonusPickups.filter(point => point.corridorId === corridorId)];
  const booked = forCorridor(state, corridorId).filter(order => order.direction === 'backhaul' && order.compatibility.approved);
  corridor.pickupStops = availablePickups.flatMap(point => {
    const orders = booked.filter(order => order.pickup.name === point.name && order.pickup.coordinates.every((value, index) => value === point.coordinates[index]));
    return orders.length ? [{ ...point, orderId: orders[0].id, description: orders.map(order => order.cargoName).join(' · ') }] : [];
  });
  return corridor;
}

export async function getBonusPickups(corridorId: CorridorId): Promise<BonusPickup[]> {
  if (!USE_MOCK) return request<BonusPickup[]>(query('/bonus-pickups', { corridorId }));
  return structuredClone(readState().bonusPickups.filter(point => point.corridorId === corridorId));
}

export async function createBonusPickup(input: { corridorId: CorridorId; name: string; coordinates: Coordinates; description?: string }): Promise<BonusPickup> {
  if (!USE_MOCK) return postJson<BonusPickup>('/bonus-pickups', input);
  if (!input.name.trim() || !validCoordinates(input.coordinates)) throw new Error('Enter a pickup name and a valid map location.');
  const state = readState();
  const pickup: BonusPickup = {
    id: crypto.randomUUID(), corridorId: input.corridorId, kind: 'pickup', name: input.name.trim(),
    coordinates: [...input.coordinates] as Coordinates, scheduledAt: '14:00+',
    description: input.description?.trim() || 'User-defined bonus pickup',
  };
  saveState({ ...state, bonusPickups: [...state.bonusPickups, pickup] });
  return structuredClone(pickup);
}

export async function deleteBonusPickup(corridorId: CorridorId, pickupId: string): Promise<void> {
  if (!USE_MOCK) return request<void>(`/bonus-pickups/${encodeURIComponent(pickupId)}?${new URLSearchParams({ corridorId })}`, { method: 'DELETE' });
  const state = readState();
  const pickup = state.bonusPickups.find(item => item.id === pickupId && item.corridorId === corridorId);
  if (!pickup) return;
  saveState({
    ...state,
    bonusPickups: state.bonusPickups.filter(item => item.id !== pickupId),
    orders: state.orders.filter(order => !(order.corridorId === corridorId && order.direction === 'backhaul' && order.pickup.name === pickup.name && order.pickup.coordinates.every((value, index) => value === pickup.coordinates[index]))),
  });
}

export async function getOrders(corridorId: CorridorId): Promise<ShipmentOrder[]> {
  if (!USE_MOCK) return request<ShipmentOrder[]>(query('/orders', { corridorId }));
  return structuredClone(forCorridor(readState(), corridorId));
}

export async function deleteOrder(corridorId: CorridorId, orderId: string): Promise<void> {
  if (!USE_MOCK) return request<void>(`/orders/${encodeURIComponent(orderId)}?${new URLSearchParams({ corridorId })}`, { method: 'DELETE' });
  const state = readState();
  saveState({
    ...state,
    orders: state.orders.filter(order => !(order.corridorId === corridorId && order.id === orderId)),
  });
}

export async function createOrder(input: CreateBackhaulInput): Promise<ShipmentOrder> {
  if (!USE_MOCK) return postJson<ShipmentOrder>('/orders', input);
  const corridor = CORRIDORS[input.corridorId];
  const state = readState();
  const pickup = [...corridor.pickupAreas, ...state.bonusPickups.filter(point => point.corridorId === input.corridorId)]
    .find(point => point.name === input.pickup.name && point.coordinates.every((value, index) => value === input.pickup.coordinates[index]));
  if (!input.cargoName.trim() || !pickup) {
    throw new Error('Enter a cargo name and select a valid pickup location.');
  }
  if (!input.photo?.url) throw new Error('Upload a cargo photo to submit a booking.');
  if (!input.packaging.trim()) throw new Error('Enter the cargo packaging.');
  if (!Number.isFinite(input.weightKg) || input.weightKg <= 0 || !Number.isInteger(input.pallets) || input.pallets <= 0) {
    throw new Error('Enter a positive cargo weight and a whole pallet count.');
  }
  const booking = { ...input, direction: 'backhaul' as const, packaging: input.packaging.trim(), pickup, destination: corridor.depot, photo: input.photo };
  const compatibility = checkCompatibility(booking, state.orders, { washTicketConfirmed: hasConfirmedWashTicket(state.checkIns, input.corridorId) });
  const order: ShipmentOrder = {
    ...structuredClone(booking), cargoName: input.cargoName.trim(), id: crypto.randomUUID(),
    createdAt: new Date().toISOString(), compatibility,
    freightSavingsPercent: compatibility.approved ? freightSavingsPercent(input.corridorId) : null,
  };
  saveState({ ...state, orders: [...state.orders, order] });
  return structuredClone(order);
}

export async function uploadImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG, WebP, AVIF or GIF image.');
  }
  if (!file.size || file.size > MAX_IMAGE_BYTES) throw new Error('Choose an image between 1 byte and 20 MB.');
  if (!USE_MOCK) {
    const body = new FormData();
    body.append('file', file);
    const uploaded = await request<{ url: string }>('/upload', { method: 'POST', body });
    return uploaded.url;
  }
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image processing is unavailable in this browser.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.76);
  } finally {
    URL.revokeObjectURL(source);
  }
}

export async function getImpactMetrics(corridorId: CorridorId, mode: SimulationMode): Promise<ImpactKPIs> {
  if (!USE_MOCK) return request<ImpactKPIs>(query('/impact', { corridorId, mode }));
  const optimized = mode === 'optimized';
  const corridor = CORRIDORS[corridorId];
  const { economics } = corridor;
  const data = forCorridor(readState(), corridorId);
  const referenceOrders = data.filter(order => order.direction === 'backhaul' && order.compatibility.approved);
  const matched = optimized ? referenceOrders : [];
  const lanes = corridor.route.backhauls.flatMap(lane => {
    const order = referenceOrders.find(order => order.id === lane.orderId);
    return order && lane.returnKm !== undefined && lane.baselineVanRoundTripKm !== undefined && lane.emptyRatePercent !== undefined
      ? [{ orderId: order.id, weightT: order.weightKg / 1000, returnKm: lane.returnKm, vanKm: lane.baselineVanRoundTripKm, emptyRate: lane.emptyRatePercent }]
      : [];
  });
  const baselineDiesel = ENERGY_MODEL.baselineDieselLph * ENERGY_MODEL.coolingHours;
  const optimizedDiesel = ENERGY_MODEL.optimizedDieselLph * ENERGY_MODEL.coolingHours;
  const coolingDieselLitres = optimized ? optimizedDiesel : baselineDiesel;
  const grossDieselSavingsLocal = optimized ? (baselineDiesel - optimizedDiesel) * economics.dieselPerLitre : 0;
  const shorePowerCostLocal = optimized ? ENERGY_MODEL.shorePowerKwh * economics.middayPerKwh : 0;
  const returnKm = lanes.reduce((sum, lane) => sum + lane.returnKm, 0);
  // tkm uses loaded distance. The input gives the full rigid return leg and
  // reference van round trips; use the specified van km as the scenario basis.
  const referenceCo2eKg = lanes.reduce((sum, lane) => sum + lane.weightT * (optimized ? lane.returnKm * WTW_G_PER_TKM.consolidatedRigid : lane.vanKm * WTW_G_PER_TKM.fragmentedVan) / 1000, 0);
  return {
    corridorId, mode, coolingDieselLitres,
    coolingDieselReductionPercent: (baselineDiesel - coolingDieselLitres) / baselineDiesel * 100,
    emptyBackhaulPercent: returnKm ? optimized ? Number((lanes.reduce((sum, lane) => sum + lane.emptyRate * lane.returnKm, 0) / returnKm).toFixed(1)) : REFERENCE_EMPTY_RATE_PERCENT : null,
    foodLossReductionPercent: null,
    freightSavingsPercent: optimized ? freightSavingsPercent(corridorId) : 0,
    referenceOrderCount: new Set(lanes.map(lane => lane.orderId)).size,
    referencePmFreightCo2eKg: lanes.length ? Number(referenceCo2eKg.toFixed(2)) : null,
    operatingCostLocal: coolingDieselLitres * economics.dieselPerLitre + shorePowerCostLocal,
    grossDieselSavingsLocal, shorePowerCostLocal, energySavingsLocal: grossDieselSavingsLocal - shorePowerCostLocal,
    matchedBackhauls: matched.length, matchedWeightKg: sumWeight(matched),
    methodology: `GLEC v3 / ISO 14083 WTW factors: ${WTW_G_PER_TKM.fragmentedVan} g CO₂e/tkm for vans and ${WTW_G_PER_TKM.consolidatedRigid} for rigid trucks. ${lanes.length ? 'Reference PM legs only. New bookings without distances are excluded. The van baseline uses round-trip distance. Empty rates are weighted by return distance.' : 'Afternoon trip distances and empty rates are unavailable.'}`,
  };
}

export async function getDriverCheckIns(corridorId: CorridorId): Promise<DriverCheckIn[]> {
  if (!USE_MOCK) return request<DriverCheckIn[]>(query('/driver-checkin', { corridorId }));
  return structuredClone(readState().checkIns.filter(item => item.corridorId === corridorId));
}

export async function submitDriverCheckIn(input: DriverCheckInInput): Promise<DriverCheckIn> {
  if (!USE_MOCK) return postJson<DriverCheckIn>('/driver-checkin', input);
  if (!input.photo.url && !input.photo.preset) throw new Error('Attach a check-in photo or choose a sample.');
  if (input.washTicketConfirmed && (!input.photo.url || input.photo.preset)) throw new Error('Upload the actual wash-ticket photo to confirm the checklist.');
  if (input.coordinates && !validCoordinates(input.coordinates)) throw new Error('Check-in coordinates are out of range.');
  const state = readState();
  const entry: DriverCheckIn = {
    ...structuredClone(input), id: crypto.randomUUID(), recordedAt: new Date().toISOString(),
  };
  saveState({ ...state, checkIns: [entry, ...state.checkIns] });
  return structuredClone(entry);
}

export async function resetDemoData(): Promise<void> {
  if (!USE_MOCK) return request<void>('/demo/reset', { method: 'POST' });
  accessibleStorage()?.removeItem(STORAGE_KEY);
  memoryState = freshState();
}
