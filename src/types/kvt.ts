export type CorridorId = 'jeju' | 'da-nang';
export type SimulationMode = 'baseline' | 'optimized';
export type TemperatureZone = 'chilled' | 'frozen';
export type OdorClass = 'neutral' | 'strong';
export type DoorSensitivity = 'low' | 'medium' | 'high';
export type OrderDirection = 'outbound' | 'backhaul';
export type MissionStageId = 'morning-outbound' | 'pre-cool' | 'load-backhaul' | 'green-return';
export type CargoPhotoPreset = 'tangerines' | 'dairy' | 'seafood';
export type DriverPhotoPreset = 'depot-check-in' | 'pre-load-check';
export type Coordinates = readonly [latitude: number, longitude: number];

export interface RoutePoint {
  id: string;
  name: string;
  coordinates: Coordinates;
  kind: 'depot' | 'delivery' | 'pickup';
  scheduledAt: string;
  description: string;
  orderId?: string;
  photo?: PhotoReference;
}

export interface BonusPickup extends RoutePoint {
  corridorId: CorridorId;
}

export interface GeofenceZone {
  id: string;
  name: string;
  polygon: Coordinates[];
  message: string;
  severity: 'caution' | 'restricted';
  coordinates: Coordinates;
  radiusM: number;
}

export interface CarbonHour {
  hour: number;
  label: string;
  gramsCo2PerKwh: number;
  window: 'regular' | 'renewable-surplus' | 'evening-peak';
}

export interface TruckProfile {
  name: string;
  temperatureZone: TemperatureZone;
  previousLoad: OdorClass;
  maxPayloadKg: number;
  maxPallets: number;
}

export interface EnergySchedule {
  id: 'same-day' | 'overnight';
  label: string;
  chargingStartHour: number;
  chargingEndHour: number;
  preCool: string;
  detail: string;
}

export interface Corridor {
  id: CorridorId;
  name: string;
  countryCode: 'KR' | 'VN';
  timeZone: string;
  center: Coordinates;
  initialZoom: number;
  depot: RoutePoint;
  morningStops: RoutePoint[];
  pickupStops: RoutePoint[];
  pickupAreas: RoutePoint[];
  outboundPath: Coordinates[];
  optimizedReturnPath: Coordinates[];
  baselineReturnPath: Coordinates[];
  geofences: GeofenceZone[];
  carbon: CarbonHour[];
  averageCarbonGrams: number;
  curtailmentReference: string;
  gridReference: string;
  middayCarbonRange: readonly [number, number];
  eveningCarbonRange: readonly [number, number];
  photo: PhotoReference;
  route: {
    morningLoopKm?: number;
    morningLegs: { label: string; km: number }[];
    backhauls: BackhaulLane[];
    avoidedVanKm?: number;
  };
  economics: {
    currency: 'KRW' | 'VND';
    dieselPerLitre: number;
    middayPerKwh: number;
    eveningPerKwh: number;
    freightBaseline: number;
    freightOptimized: number;
    approximateNetEnergySavingsUsd: number;
  };
  truck: TruckProfile;
  schedules: EnergySchedule[];
}

export interface BackhaulLane {
  orderId: string;
  returnKm?: number;
  baselineVanRoundTripKm?: number;
  detourKm?: number;
  emptyRatePercent?: number;
  blockedRoundTripKm?: number;
}

export type RejectionCode = 'RULE-01' | 'RULE-02' | 'CAPACITY';

export type CompatibilityResult =
  | { approved: true; status: 'MATCH_APPROVED'; reasons: string[]; loadingSequence?: 'FIRST_DROP_REAR_LOAD' }
  | { approved: false; status: 'REJECT_CONFLICT'; reasons: string[]; codes: RejectionCode[] };

export interface PhotoReference {
  url?: string;
  preset?: CargoPhotoPreset | DriverPhotoPreset;
  alt: string;
}

export interface ShipmentInput {
  corridorId: CorridorId;
  cargoName: string;
  temperatureZone: TemperatureZone;
  odorClass: OdorClass;
  weightKg: number;
  pallets: number;
  direction: OrderDirection;
  packaging: string;
  doorSensitivity: DoorSensitivity;
  pickup: Pick<RoutePoint, 'name' | 'coordinates'>;
  destination: Pick<RoutePoint, 'name' | 'coordinates'>;
  photo?: PhotoReference;
}

export type CreateBackhaulInput = Omit<ShipmentInput, 'direction' | 'destination'>;
export type GridSignal = 'solar' | 'peak' | 'neutral';

export interface ShipmentOrder extends ShipmentInput {
  id: string;
  createdAt?: string;
  compatibility: CompatibilityResult;
  freightSavingsPercent: number | null;
  photo: PhotoReference;
}

export interface ImpactKPIs {
  corridorId: CorridorId;
  mode: SimulationMode;
  coolingDieselLitres: number;
  coolingDieselReductionPercent: number;
  emptyBackhaulPercent: number | null;
  foodLossReductionPercent: number | null;
  freightSavingsPercent: number;
  referenceOrderCount: number;
  referencePmFreightCo2eKg: number | null;
  operatingCostLocal: number;
  energySavingsLocal: number;
  grossDieselSavingsLocal: number;
  shorePowerCostLocal: number;
  matchedBackhauls: number;
  matchedWeightKg: number;
  methodology: string;
}

export interface DriverCheckInInput {
  corridorId: CorridorId;
  stageId: MissionStageId;
  photo: PhotoReference;
  note?: string;
  coordinates?: Coordinates;
  washTicketConfirmed?: boolean;
}

export interface DriverCheckIn extends DriverCheckInInput {
  id: string;
  recordedAt: string;
}
