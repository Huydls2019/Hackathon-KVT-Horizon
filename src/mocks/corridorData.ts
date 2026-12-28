import type {
  ShipmentInput, CarbonHour, Coordinates, Corridor, CorridorId, EnergySchedule,
  GeofenceZone, MissionStageId, PhotoReference, RoutePoint,
} from '../types/kvt';

export const CARTO_VOYAGER = {
  url: 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  maxZoom: 19,
} as const;

export const OPEN_STREET_MAP = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
} as const;

export const SURPLUS_WINDOW = { startHour: 10, endHour: 14 } as const;
export const BASELINE_CHARGE_WINDOW = { startHour: 18, endHour: 22 } as const;
export const TRUCK_STANDARD = { maxPayloadKg: 4000, maxPallets: 8 } as const;
export const WTW_G_PER_TKM = { fragmentedVan: 842, consolidatedRigid: 191 } as const;
export const ENERGY_MODEL = { coolingHours: 10, baselineDieselLph: 3, optimizedDieselLph: 1.8, shorePowerKwh: 33 } as const;
export const SIMULATION_ASSUMPTIONS = {
  averageRoadSpeedKmh: 35,
  shorePowerKw: 7,
  lfpCapacityKwh: 33,
  lfpStartSocPercent: 88,
  lfpReservePercent: 20,
  doorOpenCoolingMultiplier: 1.25,
  coolingLoadWeightFactor: 0.15,
  coolingLoadPalletFactor: 0.10,
  loadingSetupMinutes: 8,
  loadingMinutesPer100Kg: 1.5,
  loadingMinutesPerPallet: 4,
  backhaulDepartureHour: 14,
  missionDepartureHour: 4,
  backhaulShiftEndHour: 22,
  nextDepartureHour: 28,
} as const;
export const REFERENCE_EMPTY_RATE_PERCENT = 50;
export const LFP_SELF_DISCHARGE = { overnight: '<0.1%', monthly: '1–2%/month' } as const;
export const ODOR_LABELS = { neutral: 'Class 0 (Odor-free)', strong: 'Class 3 (Strong)' } as const;
export const JEJU_CURTAILMENT_MWH = { 2020: 19449, 2021: 12016, 2022: 25633, 2023: 26201, 2024: 9370 } as const;

export const DRIVER_STAGES = [
  { id: 'morning-outbound', time: '04:00', label: 'Morning outbound' },
  { id: 'pre-cool', time: '10:00', label: 'Shore power pre-cool' },
  { id: 'load-backhaul', time: '10:00–14:00', label: 'Backhaul load' },
  { id: 'green-return', time: '14:00+', label: 'Green return' },
] satisfies { id: MissionStageId; time: string; label: string }[];

const schedules: EnergySchedule[] = [
  {
    id: 'same-day', label: 'Same-day afternoon backhaul', chargingStartHour: SURPLUS_WINDOW.startHour,
    chargingEndHour: SURPLUS_WINDOW.endHour, preCool: 'Pre-cool ahead of 14:00 loading',
    detail: 'Use the midday shore-power window and pre-cool before loading.',
  },
  {
    id: 'overnight', label: 'Next-morning outbound', chargingStartHour: SURPLUS_WINDOW.startHour,
    chargingEndHour: SURPLUS_WINDOW.endHour, preCool: '02:00–04:00 pre-cooling before departure',
    detail: `Store midday energy overnight. LFP self-discharge is ${LFP_SELF_DISCHARGE.overnight} overnight (${LFP_SELF_DISCHARGE.monthly}).`,
  },
];

function asset(file: string, alt: string): PhotoReference {
  return { url: `${import.meta.env.BASE_URL}${file}`, alt };
}

export const cargoPhotos = {
  milk: asset('food-dairy.jpg', 'Reference photo of dairy cartons'),
  citrus: asset('food-tangerines.jpg', 'Reference photo of fresh citrus'),
  tea: asset('food-tea.jpg', 'Reference photo of green tea'),
  broccoli: asset('food-broccoli.jpg', 'Reference photo of fresh broccoli'),
  yogurt: asset('food-yogurt.jpg', 'Reference photo of yogurt'),
  hairtail: asset('food-hairtail.jpg', 'Reference photo of hairtail at a fish market'),
  dragonFruit: asset('food-dragon-fruit.jpg', 'Reference photo of dragon fruit'),
  coffee: asset('food-coffee.jpg', 'Reference photo of iced coffee'),
  greens: asset('food-leafy-greens.jpg', 'Reference photo of assorted leafy greens'),
  herbs: asset('food-lemongrass.jpg', 'Reference photo of lemongrass'),
  shrimp: asset('food-shrimp.jpg', 'Reference photo of black tiger shrimp'),
  facility: asset('kvt-depot-reference.jpg', 'Reference photo of a refrigerated distribution warehouse'),
};

function point(id: string, name: string, coordinates: Coordinates, kind: RoutePoint['kind'], scheduledAt: string, description: string, photo: PhotoReference, orderId?: string): RoutePoint {
  return { id, name, coordinates, kind, scheduledAt, description, photo, orderId };
}

function zone(id: string, name: string, coordinates: Coordinates, context: string): GeofenceZone {
  const radiusM = 300;
  const [lat, lng] = coordinates;
  const polygon = Array.from({ length: 48 }, (_, index): Coordinates => {
    const angle = index * Math.PI / 24;
    return [lat + Math.sin(angle) * radiusM / 111195, lng + Math.cos(angle) * radiusM / (111195 * Math.cos(lat * Math.PI / 180))];
  });
  return { id, name, coordinates, radiusM, polygon, severity: 'caution', message: `${context} · Quiet Battery SOP` };
}

// The chart connects scenario midpoints, not observed hourly readings.
function carbonCurve(average: number, midday: Corridor['middayCarbonRange'], evening: Corridor['eveningCarbonRange']): CarbonHour[] {
  const midpoint = ([low, high]: readonly [number, number]) => (low + high) / 2;
  const regular = (average * 24 - midpoint(midday) * 4 - midpoint(evening) * 4) / 16;
  return Array.from({ length: 24 }, (_, hour) => {
    const surplus = hour >= SURPLUS_WINDOW.startHour && hour < SURPLUS_WINDOW.endHour;
    const peak = hour >= BASELINE_CHARGE_WINDOW.startHour && hour < BASELINE_CHARGE_WINDOW.endHour;
    return {
      hour, label: `${String(hour).padStart(2, '0')}:00`,
      gramsCo2PerKwh: Number((surplus ? midpoint(midday) : peak ? midpoint(evening) : regular).toFixed(1)),
      window: surplus ? 'renewable-surplus' : peak ? 'evening-peak' : 'regular',
    };
  });
}

const jejuDepot = point('jeju-depot', 'JBL Logistics Hwabuk Cold Storage Center', [33.51426, 126.56257], 'depot', '04:00', '9 Seonban-ro 6-gil, Jeju-si · 3-Phase Shore Power Hub (0°C/−25°C)', cargoPhotos.facility);
const jejuDeliveries = [
  point('jeju-d1', 'Starbucks Jeju City Hall', [33.50048, 126.52953], 'delivery', 'AM', '215 Jungang-ro · Chilled 2–6°C · High sensitivity first drop', cargoPhotos.milk, 'ORD-01'),
  point('jeju-d2', 'Maison Glad Jeju F&B Receiving Dock', [33.48498, 126.48846], 'delivery', 'AM', '80 Noyeon-ro · Chilled 2–6°C · Hotel F&B', cargoPhotos.citrus, 'ORD-02'),
  point('jeju-d3', 'E-Mart Shin-Jeju F&B Delivery Zone', [33.48509, 126.48026], 'delivery', 'AM', '3348 1100-ro · Chilled 2–6°C · Retail F&B', cargoPhotos.tea, 'ORD-03'),
];
const jejuPickups = [
  point('jeju-p1', 'Aewol Nonghyup APC', [33.45866, 126.32374], 'pickup', '14:00+', '69 Aewon-ro, Aewol-eup · Chilled 2–6°C · Class 0', cargoPhotos.broccoli, 'ORD-04'),
  point('jeju-p2', 'Achim Miso Farm (Local Dairy SME)', [33.45444, 126.58649], 'pickup', '14:00+', '160-20 Cheomdandong-gil · Chilled 2–6°C · Class 0', cargoPhotos.yogurt, 'ORD-05'),
  point('jeju-p3', 'Hallim Suhyup FPC', [33.41504, 126.26095], 'pickup', '14:00+', '127 Hallimhaean-ro · Frozen −18°C · Class 3 strong fish odor · Blocked control', cargoPhotos.hairtail, 'ORD-06'),
];
const dnDepot = point('danang-depot', 'Hoa Khanh Cold Logistics Hub', [16.07480, 108.15140], 'depot', '04:00', 'Lien Chieu Industrial Zone · 3-Phase Shore Power Hub', cargoPhotos.facility);
const dnDeliveries = [
  point('danang-d1', 'Lotte Mart Da Nang F&B Dock', [16.03450, 108.22920], 'delivery', 'AM', 'Hai Chau · Chilled 2–6°C · Retail produce', cargoPhotos.dragonFruit, 'ORD-07'),
  point('danang-d2', 'Vincom Plaza & Han River F&B Hub', [16.07190, 108.22890], 'delivery', 'AM', 'Son Tra · Chilled 2–6°C · F&B beverages', cargoPhotos.coffee, 'ORD-08'),
];
const dnPickups = [
  point('danang-p1', 'Hoa Vang Safe Vegetable Co-op (Tuy Loan)', [15.99360, 108.13420], 'pickup', '14:00+', 'Hoa Vang · Chilled 2–6°C · Class 0 odor-free', cargoPhotos.greens, 'ORD-11'),
  point('danang-p2', 'Hoa Phong Culinary Herbs Farm', [16.00210, 108.16150], 'pickup', '14:00+', 'Hoa Vang · Chilled 2–6°C · Class 3 strong herb odor · Blocked control', cargoPhotos.herbs, 'ORD-09'),
  point('danang-p3', 'Tho Quang Seafood Cold Processing', [16.09850, 108.23480], 'pickup', '14:00+', 'Son Tra · Frozen −18°C · Class 3 strong seafood odor · Blocked control', cargoPhotos.shrimp, 'ORD-10'),
];

const jejuMidday = [305, 320] as const;
const jejuPeak = [500, 520] as const;
const daNangMidday = [450, 480] as const;
const daNangPeak = [710, 740] as const;

export const CORRIDORS: Record<CorridorId, Omit<Corridor, 'outboundPath' | 'optimizedReturnPath' | 'baselineReturnPath'>> = {
  jeju: {
    id: 'jeju', name: 'Jeju', countryCode: 'KR', timeZone: 'Asia/Seoul', center: jejuDepot.coordinates, initialZoom: 12,
    depot: jejuDepot, morningStops: jejuDeliveries, pickupStops: jejuPickups.slice(0, 2), pickupAreas: jejuPickups, photo: cargoPhotos.facility,
    geofences: [
      zone('jeju-gwangyang', 'Gwangyang Intersection', [33.50071, 126.52903], 'Stop 1 → 2 bottleneck'),
      zone('jeju-nohyeong', 'Nohyeong 5-Way Intersection', [33.48595, 126.47948], 'Stop 2 → 3 anti-idling bottleneck'),
    ],
    carbon: carbonCurve(418, jejuMidday, jejuPeak), averageCarbonGrams: 418, middayCarbonRange: jejuMidday, eveningCarbonRange: jejuPeak,
    gridReference: 'Ember 2024–25 / Korea GIR 417.3 g CO₂e/kWh',
    curtailmentReference: '9,370 MWh · KPX 2024 wind curtailment, 51 events',
    truck: { name: 'Jeju return truck', temperatureZone: 'chilled', previousLoad: 'neutral', ...TRUCK_STANDARD },
    route: {
      morningLoopKm: 18.64,
      morningLegs: [{ label: 'Hub → Starbucks', km: 3.70 }, { label: 'Starbucks → Maison Glad via Gwangyang', km: 5.04 }, { label: 'Maison Glad → E-Mart via Nohyeong', km: .96 }, { label: 'E-Mart → Hub', km: 8.94 }],
      backhauls: [
        { orderId: 'ORD-04', returnKm: 27.08, baselineVanRoundTripKm: 49.31, detourKm: 2.5, emptyRatePercent: 4.8 },
        { orderId: 'ORD-05', returnKm: 12.49, baselineVanRoundTripKm: 22.06, detourKm: 2, emptyRatePercent: 8.3 },
        { orderId: 'ORD-06', blockedRoundTripKm: 66.09, detourKm: 9.33 },
      ],
      avoidedVanKm: 71.37,
    },
    economics: { currency: 'KRW', dieselPerLitre: 1870, middayPerKwh: 150, eveningPerKwh: 180, freightBaseline: 100000, freightOptimized: 75000, approximateNetEnergySavingsUsd: 12.60 },
    schedules,
  },
  'da-nang': {
    id: 'da-nang', name: 'Da Nang', countryCode: 'VN', timeZone: 'Asia/Ho_Chi_Minh', center: dnDepot.coordinates, initialZoom: 12,
    depot: dnDepot, morningStops: dnDeliveries, pickupStops: dnPickups.slice(0, 1), pickupAreas: dnPickups, photo: cargoPhotos.facility,
    geofences: [
      zone('danang-dragon', 'Dragon Bridge – Nguyen Van Linh Jct.', [16.06110, 108.22480], 'Urban congestion zone'),
      zone('danang-hue', 'Hue Overpass (Nga Ba Hue)', [16.06090, 108.18430], 'Freight corridor bottleneck'),
    ],
    carbon: carbonCurve(618.7, daNangMidday, daNangPeak), averageCarbonGrams: 618.7, middayCarbonRange: daNangMidday, eveningCarbonRange: daNangPeak,
    gridReference: 'Dispatch 11232/BNNMT-BĐKH, 0.6187 tCO₂/MWh',
    curtailmentReference: '15–25% midday solar curtailment · solar irradiance proxy',
    truck: { name: 'Da Nang return truck', temperatureZone: 'chilled', previousLoad: 'neutral', ...TRUCK_STANDARD },
    route: { morningLegs: [], backhauls: [] },
    economics: { currency: 'VND', dieselPerLitre: 23805, middayPerKwh: 1900, eveningPerKwh: 3300, freightBaseline: 1200000, freightOptimized: 900000, approximateNetEnergySavingsUsd: 8.90 },
    schedules,
  },
};

type MasterOrder = ShipmentInput & { id: string; photo: PhotoReference };

function record(id: string, corridorId: CorridorId, direction: MasterOrder['direction'], pickup: RoutePoint, destination: RoutePoint, cargoName: string, weightKg: number, pallets: number, doorSensitivity: MasterOrder['doorSensitivity'], packaging: string, temperatureZone: MasterOrder['temperatureZone'] = 'chilled', odorClass: MasterOrder['odorClass'] = 'neutral'): MasterOrder {
  return { id, corridorId, direction, pickup, destination, cargoName, weightKg, pallets, doorSensitivity, packaging, temperatureZone, odorClass, photo: (direction === 'outbound' ? destination : pickup).photo ?? cargoPhotos.facility };
}

export const MASTER_ORDERS = [
  record('ORD-01', 'jeju', 'outbound', jejuDepot, jejuDeliveries[0], 'Jeju Fresh Dairy & Bakery Goods', 350, 1, 'high', 'Sealed Insulated Crates'),
  record('ORD-02', 'jeju', 'outbound', jejuDepot, jejuDeliveries[1], 'Hotel Chilled F&B & Citrus Provisions', 550, 1, 'medium', 'Ventilated Carton'),
  record('ORD-03', 'jeju', 'outbound', jejuDepot, jejuDeliveries[2], 'Jeju Green Tea & Chilled Beverages', 600, 1, 'low', 'Shrink-Wrapped Cases'),
  record('ORD-04', 'jeju', 'backhaul', jejuPickups[0], jejuDepot, 'Fresh Jeju Cabbage & Broccoli', 650, 1, 'medium', 'Perforated Produce Crates'),
  record('ORD-05', 'jeju', 'backhaul', jejuPickups[1], jejuDepot, 'Artisan Jeju Yogurt & Cheese', 300, 1, 'high', 'Sealed Dairy Containers'),
  record('ORD-06', 'jeju', 'backhaul', jejuPickups[2], jejuDepot, 'Frozen Hairtail & Yellow Croaker', 700, 2, 'medium', 'Standard Fish Master Box', 'frozen', 'strong'),
  record('ORD-07', 'da-nang', 'outbound', dnDepot, dnDeliveries[0], 'Fresh Da Nang Mango & Dragon Fruit', 550, 1, 'medium', 'Perforated Export Boxes'),
  record('ORD-08', 'da-nang', 'outbound', dnDepot, dnDeliveries[1], 'Cold-Brew Vietnamese Coffee Concentrate', 400, 1, 'low', 'Sealed HDPE Jerrycans'),
  record('ORD-11', 'da-nang', 'backhaul', dnPickups[0], dnDepot, 'Fresh Hoa Vang Safe Greens & Tomatoes', 450, 1, 'medium', 'Perforated Produce Crates'),
  record('ORD-09', 'da-nang', 'backhaul', dnPickups[1], dnDepot, 'Fresh Cut Culinary Herbs & Lemongrass', 250, 1, 'high', 'Micro-Perforated Bags', 'chilled', 'strong'),
  record('ORD-10', 'da-nang', 'backhaul', dnPickups[2], dnDepot, 'Frozen Black Tiger Shrimp', 700, 2, 'medium', 'Master Carton (IQF)', 'frozen', 'strong'),
] as const;

export const COMPATIBILITY_CASES = [
  { id: 'TC-01', corridorId: 'jeju', label: 'Jeju approve', orderIds: ['ORD-04', 'ORD-05'], candidateId: 'ORD-05' },
  { id: 'TC-02', corridorId: 'jeju', label: 'Thermal and odor block', orderIds: ['ORD-04', 'ORD-06'], candidateId: 'ORD-06' },
  { id: 'TC-03', corridorId: 'jeju', label: 'AM rear-load', orderIds: ['ORD-01', 'ORD-02', 'ORD-03'], candidateId: 'ORD-01' },
  { id: 'TC-04', corridorId: 'da-nang', label: 'Odor-only block', orderIds: ['ORD-11', 'ORD-09'], candidateId: 'ORD-09' },
] as const;

