import { memo, useEffect, useMemo, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { divIcon, latLngBounds } from 'leaflet';
import type { LeafletMouseEvent, Map as LeafletMap } from 'leaflet';
import { CircleMarker, Marker, Polygon, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import type { Coordinates, Corridor, RoutePoint } from '../types/kvt';

import type { PowerState } from './TruckTelemetryPanel';
import type { ScenarioId } from './routeScenario';
import type { Theme } from './TopControlBar';

export type CameraTarget = { kind: 'full' | 'follow' | 'geofence' } | { kind: 'stop'; location: Coordinates };
export const leafletPoint = ([lat, lng]: Coordinates): [number, number] => [lat, lng];
function pointDistanceMeters(a: Coordinates, b: Coordinates) {
  const meanLat = (a[0] + b[0]) * Math.PI / 360;
  return 111_195 * Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos(meanLat));
}

function routeAlignedPoint(point: Coordinates, path: Coordinates[]): Coordinates {
  let nearest = point;
  let nearestDistance = 180;
  for (const candidate of path) {
    const distance = pointDistanceMeters(point, candidate);
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  return nearest;
}
const pinIcons = {
  depot: '<path d="M3 21V9l9-6 9 6v12H3Z"/><path d="M8 21v-8h8v8M8 17h8"/>',
  pickup: '<path d="M4 7l8-4 8 4v10l-8 4-8-4V7Zm0 0 8 4 8-4m-8 4v10"/>',
  guardrail: '<path d="M12 3l9 16H3L12 3Zm0 6v4m0 3.5h.01"/>',
};

function shortStopLabel(name: string): string {
  const first = name.split(/[\s(·–-]+/).filter(Boolean);
  if (first.length <= 1) return name.slice(0, 12);
  if (first[0] === 'E-Mart' || first[0] === 'Starbucks' || first[0] === 'Maison' || first[0] === 'Lotte' || first[0] === 'Vincom') {
    return first.slice(0, 2).join(' ').slice(0, 14);
  }
  return first.slice(0, 2).join(' ').slice(0, 14);
}

export function formatCoords([lat, lng]: Coordinates) {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(3)}°${latDir} · ${Math.abs(lng).toFixed(3)}°${lngDir}`;
}

function buildWaypointIcon(
  kind: 'depot' | 'pickup' | 'delivery' | 'guardrail',
  opts: {
    number?: number;
    offset?: number;
    isSelected?: boolean;
    state?: 'done' | 'active' | 'queued';
    labelTag?: string;
    shoreActive?: boolean;
  } = {},
) {
  const { number, offset = 0, isSelected = false, state = 'queued', labelTag, shoreActive = false } = opts;
  const content = kind === 'delivery'
    ? (number ?? '')
    : `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${pinIcons[kind]}</svg>`;
  const classes = [
    'map-marker',
    kind,
    offset ? 'offset-marker' : '',
    offset < 0 ? 'label-left' : '',
    isSelected ? 'is-selected' : '',
    shoreActive ? 'shore-active' : '',
    kind === 'delivery' ? `state-${state}` : '',
  ].filter(Boolean).join(' ');

  return divIcon({
    className: classes,
    html: `${kind === 'depot' ? '<span class="depot-power-halo" aria-hidden="true"></span>' : ''}${offset ? `<i class="marker-leader" style="--pin-offset:${offset}px"></i>` : ''}<span class="marker-core">${content}</span>${labelTag ? `<span class="marker-label-tag">${labelTag}</span>` : ''}`,
    iconSize: [34, 34],
    iconAnchor: [17 - offset, 17],
  });
}

function buildLegDistanceIcon(km: number, active: boolean) {
  return divIcon({
    className: `map-leg-pill-wrap${active ? ' is-active' : ''}`,
    html: `<span class="map-leg-pill kvt-metric">${km.toFixed(1)} km</span>`,
    iconSize: [52, 18],
    iconAnchor: [26, 9],
  });
}

export function buildTruckIcon(power: PowerState, parked: boolean, isSelected: boolean) {
  const badge = power === 'Quiet' ? 'QUIET' : power === 'Shore' ? 'SHORE' : '';
  const offsetX = parked ? 18 : 0;
  const classes = [
    'map-marker',
    'truck-rig',
    `power-${power.toLowerCase()}`,
    parked ? 'is-parked' : 'is-rolling',
    isSelected ? 'is-selected' : '',
  ].join(' ');

  return divIcon({
    className: classes,
    html: `
      <span class="truck-sonar outer" aria-hidden="true"></span>
      <span class="truck-sonar inner" aria-hidden="true"></span>
      <span class="truck-body" aria-hidden="true">
        <span class="truck-wake-trail" aria-hidden="true"><i></i><i></i></span>
        <svg viewBox="0 0 48 48" width="48" height="48">
          <path class="truck-beam" d="M 19 8 L 8 1 L 40 1 L 29 8 Z" />
          <path class="truck-cab" d="M 17.5 14 L 19 9.5 Q 24 8 29 9.5 L 30.5 14 Z" />
          <path fill="var(--ink)" opacity=".78" d="M 19.2 12.2 L 20.5 10.2 H 27.5 L 28.8 12.2 Z" />
          <rect x="14.5" y="10.8" width="2.2" height="3.6" rx=".6" fill="var(--pine)" />
          <rect x="31.3" y="10.8" width="2.2" height="3.6" rx=".6" fill="var(--pine)" />
          <rect x="15.5" y="14.2" width="17" height="24.5" rx="3" class="truck-chassis" />
          <rect x="17.2" y="16" width="13.6" height="20.8" rx="2" fill="var(--surface)" fill-opacity=".22" />
          <line x1="20.5" y1="17.5" x2="20.5" y2="35.2" stroke="var(--surface)" stroke-opacity=".35" stroke-width="1" />
          <line x1="27.5" y1="17.5" x2="27.5" y2="35.2" stroke="var(--surface)" stroke-opacity=".35" stroke-width="1" />
          <rect x="18.2" y="12.6" width="11.6" height="3.6" rx="1.2" class="truck-tru-node" />
          <rect x="17" y="38.2" width="3.8" height="1.4" rx=".5" fill="var(--terracotta)" />
          <rect x="27.2" y="38.2" width="3.8" height="1.4" rx=".5" fill="var(--terracotta)" />
        </svg>
      </span>
      ${badge ? `<b class="truck-mode-tag">${badge}</b>` : ''}
    `,
    iconSize: [48, 48],
    iconAnchor: [24 - offsetX, 24],
  });
}

function buildScenarioShockwaveIcon(id: ScenarioId) {
  return divIcon({
    className: `scenario-map-marker scenario-shockwave tone-${id}`,
    html: `<i class="shock-ring ring-1"></i><i class="shock-ring ring-2"></i><span class="shock-core"></span>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

export const heatwavePinIcon = buildScenarioShockwaveIcon('heatwave');
export const pickupScenarioPinIcon = buildScenarioShockwaveIcon('pickup');

export function MapInteractions({
  camera,
  location,
  bounds,
  geofence,
  mapRef,
  onCursorCoords,
}: {
  camera: CameraTarget;
  location: Coordinates;
  bounds: ReturnType<typeof latLngBounds>;
  geofence: Corridor['geofences'][number];
  mapRef: { current: LeafletMap | null };
  onCursorCoords: (coords?: Coordinates) => void;
}) {
  const map = useMap();
  const reduced = useReducedMotion();
  const truck = useRef(location);
  const lastPan = useRef(0);
  const followReadyAt = useRef(0);
  truck.current = location;

  useMapEvents({
    mousemove(event: LeafletMouseEvent) {
      onCursorCoords([event.latlng.lat, event.latlng.lng]);
    },
    mouseout() {
      onCursorCoords(undefined);
    },
  });

  useEffect(() => {
    mapRef.current = map;
    return () => { mapRef.current = null; };
  }, [map, mapRef]);

  // Refreshing orders recreates Leaflet bounds even when their coordinates are unchanged.
  const extentKey = bounds.toBBoxString();
  const [zoneLat, zoneLng] = geofence.coordinates;
  useEffect(() => {
    map.stop();
    followReadyAt.current = performance.now() + (reduced ? 0 : 570);
    const options = { animate: !reduced, duration: 0.55 };
    if (camera.kind === 'full') {
      const extent = { ...options, padding: [52, 62] as [number, number], maxZoom: 14 };
      if (reduced) map.fitBounds(bounds, extent);
      else map.flyToBounds(bounds, extent);
      return;
    }
    const target = camera.kind === 'geofence' ? geofence.coordinates : camera.kind === 'stop' ? camera.location : truck.current;
    const zoom = camera.kind === 'geofence' ? 15 : camera.kind === 'follow' ? Math.max(map.getZoom(), 13) : Math.max(map.getZoom(), 14);
    if (reduced) map.setView(leafletPoint(target), zoom, options);
    else map.flyTo(leafletPoint(target), zoom, options);
  }, [map, camera, extentKey, zoneLat, zoneLng, reduced]);

  useEffect(() => {
    if (camera.kind !== 'follow' || !location) return;
    const now = performance.now();
    const distance = map.latLngToContainerPoint(leafletPoint(location)).distanceTo(map.getSize().divideBy(2));
    if (now < followReadyAt.current || now - lastPan.current < 230 || distance < 30) return;
    lastPan.current = now;
    if (reduced) map.panTo(leafletPoint(location), { animate: false });
    else map.panTo(leafletPoint(location), { animate: true, duration: 0.25, easeLinearity: 0.35 });
  }, [map, camera.kind, location, reduced]);

  return null;
}

export const RouteLayers = memo(function RouteLayers({
  corridor,
  optimized,
  outboundPath,
  returnPath,
  traveledPath,
  stops,
  plannedStops = [],
  selected,
  morningProgress,
  engagedZoneId,
  legDistancesKm = [],
  showLegMarkers = true,
  shoreActive = false,
  theme = 'dark',
  onPoint,
}: {
  corridor: Corridor;
  optimized: boolean;
  outboundPath: Coordinates[];
  returnPath: Coordinates[];
  traveledPath: Coordinates[];
  stops: RoutePoint[];
  plannedStops?: Array<{ name: string; coordinates: Coordinates; roadAccessCoordinates?: Coordinates; kind: 'delivery' | 'pickup' }>;
  selected: string;
  morningProgress: number;
  engagedZoneId?: string;
  legDistancesKm?: number[];
  showLegMarkers?: boolean;
  shoreActive?: boolean;
  theme?: Theme;
  onPoint: (point: RoutePoint) => void;
}) {
  const dark = theme === 'dark';
  const palette = {
    glowOutbound: dark ? '#d9ac66' : '#cc8b10',
    glowReturn: dark ? '#85cbb9' : '#16613e',
    casing: dark ? '#191d21' : '#f9fcfa',
    outbound: dark ? '#f0c486' : '#5c3c02',
    flow: dark ? '#191d21' : '#f9fcfa',
    returnOpt: dark ? '#85cbb9' : '#16613e',
    baseline: dark ? '#d17f6c' : '#c24129',
    traveled: '#050706',
  };
  const depotIcon = useMemo(
    () =>
      buildWaypointIcon('depot', {
        offset: corridor.id === 'da-nang' ? -23 : -18,
        isSelected: selected === 'depot',
        labelTag: 'HUB',
        shoreActive,
      }),
    [corridor.id, selected, shoreActive],
  );

  const stopIcons = useMemo(() => {
    const offsets = corridor.id === 'jeju' ? [0, 22, -22] : [0, 0, 0];
    return stops.map((point, index) => {
      const slotCenter = (index + 0.5) / stops.length;
      const passedByTruck = traveledPath.some(position => pointDistanceMeters(position, point.coordinates) <= 85);
      const state: 'done' | 'active' | 'queued' =
        passedByTruck || morningProgress >= slotCenter + 0.14
          ? 'done'
          : (traveledPath.some(position => pointDistanceMeters(position, point.coordinates) <= 180)
            || morningProgress >= index / stops.length && morningProgress > 0)
            ? 'active'
            : 'queued';
      return buildWaypointIcon('delivery', {
        number: index + 1,
        offset: offsets[corridor.morningStops.indexOf(point)] ?? 0,
        isSelected: selected === point.id,
        state,
        labelTag: shortStopLabel(point.name),
      });
    });
  }, [corridor, stops, selected, morningProgress, traveledPath]);

  const alignedDeliveryPositions = useMemo(
    () => stops.map(point => plannedStops.find(stop => stop.kind === 'delivery' && stop.name === point.name)?.coordinates
      ?? routeAlignedPoint(point.coordinates, returnPath)),
    [plannedStops, returnPath, stops],
  );
  const alignedPickupPositions = useMemo(
    () => corridor.pickupStops.map(point => plannedStops.find(stop => stop.kind === 'pickup' && stop.name === point.name)?.coordinates
      ?? point.coordinates),
    [corridor.pickupStops, plannedStops, returnPath],
  );

  const pickupIcons = useMemo(
    () =>
      corridor.pickupStops.map(point =>
        buildWaypointIcon('pickup', {
          isSelected: selected === point.id,
          labelTag: shortStopLabel(point.name),
        }),
      ),
    [corridor.pickupStops, selected],
  );

  const excludedControlSites = useMemo(
    () => corridor.pickupAreas.filter(area => !corridor.pickupStops.some(p => p.id === area.id)),
    [corridor.pickupAreas, corridor.pickupStops],
  );

  const excludedIcons = useMemo(
    () =>
      excludedControlSites.map(area =>
        buildWaypointIcon('guardrail', {
          isSelected: selected === area.id,
          labelTag: 'Blocked',
        }),
      ),
    [excludedControlSites, selected],
  );

  const legMarkers = useMemo(() => {
    if (!stops.length || !showLegMarkers) return [];
    const nodes: Coordinates[] = [corridor.depot.coordinates, ...stops.map(s => s.coordinates)];
    return stops.map((_, idx) => {
      const from = nodes[idx];
      const to = nodes[idx + 1];
      const mid: Coordinates = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      const km = legDistancesKm[idx] ?? 0;
      const slotStart = idx / stops.length;
      const slotEnd = (idx + 1) / stops.length;
      const active = morningProgress > slotStart && morningProgress < slotEnd;
      return {
        key: `leg-${idx}`,
        position: mid,
        icon: buildLegDistanceIcon(km, active),
      };
    });
  }, [corridor.depot.coordinates, legDistancesKm, morningProgress, showLegMarkers, stops]);

  return (
    <>
      {corridor.geofences.map(zone => {
        const engaged = optimized && engagedZoneId === zone.id;
        return (
          <Polygon
            key={zone.id}
            positions={zone.polygon.map(leafletPoint)}
            pathOptions={{
              className: `geofence-pulse${engaged ? ' is-engaged' : ''}`,
              color: engaged ? '#245c42' : zone.severity === 'restricted' ? '#c24129' : '#c88a14',
              weight: engaged ? 2.4 : 1.7,
              fillOpacity: engaged ? 0.28 : 0.17,
              dashArray: engaged ? undefined : '5 4',
            }}
          >
            <Tooltip direction="top">{zone.name} · {zone.radiusM} m{engaged ? ' · QUIET ACTIVE' : ''}</Tooltip>
          </Polygon>
        );
      })}

      {/* Concentric inner acoustic geofence ring */}
      {corridor.geofences.map(zone => {
        const engaged = optimized && engagedZoneId === zone.id;
        return (
          <CircleMarker
            key={`${zone.id}-core`}
            center={leafletPoint(zone.coordinates)}
            radius={engaged ? 10 : 7}
            pathOptions={{
              className: `geofence-inner-ring${engaged ? ' is-engaged' : ''}`,
              color: engaged ? '#85cbb9' : '#d9ac66',
              weight: 1.5,
              fillOpacity: engaged ? 0.35 : 0.16,
              interactive: false,
            }}
          />
        );
      })}

      {/* Ambient route aura glow + high-contrast casing */}
      <Polyline
        positions={outboundPath.map(leafletPoint)}
        pathOptions={{ className: 'route-ambient-glow outbound', color: palette.glowOutbound, opacity: 0.18, weight: 12, interactive: false }}
      />
      {optimized && (
        <Polyline
          positions={returnPath.map(leafletPoint)}
          pathOptions={{ className: 'route-ambient-glow return', color: palette.glowReturn, opacity: 0.22, weight: 11, dashArray: '10 7', interactive: false }}
        />
      )}
      <Polyline
        positions={outboundPath.map(leafletPoint)}
        pathOptions={{ className: 'route-casing', color: palette.casing, opacity: 0.82, weight: 6.8, interactive: false }}
      />
      <Polyline
        positions={returnPath.map(leafletPoint)}
        pathOptions={{ className: 'route-casing', color: palette.casing, opacity: 0.82, weight: 6.4, dashArray: optimized ? '10 7' : '4 8', interactive: false }}
      />

      {/* Main routes + directional energy stream */}
      <Polyline
        positions={outboundPath.map(leafletPoint)}
        pathOptions={{ className: 'route-outbound', color: palette.outbound, opacity: 0.96, weight: 3.6 }}
      />
      <Polyline
        positions={outboundPath.map(leafletPoint)}
        pathOptions={{ className: 'route-flow outbound-flow', color: palette.flow, opacity: 0.9, weight: 2.1, dashArray: '2 15', interactive: false }}
      />
      <Polyline
        positions={returnPath.map(leafletPoint)}
        pathOptions={{
          className: optimized ? 'route-return' : 'route-baseline',
          color: optimized ? palette.returnOpt : palette.baseline,
          opacity: 0.95,
          weight: 3.8,
          dashArray: optimized ? '10 7' : '4 8',
        }}
      />

      {/* Road routing ends at the nearest drivable access point. Show the
          short last-mile connector to the exact booked pickup location. */}
      {optimized && plannedStops.filter(stop => stop.roadAccessCoordinates
        && pointDistanceMeters(stop.coordinates, stop.roadAccessCoordinates) > 18).map(stop => (
        <Polyline
          key={`access-${stop.kind}-${stop.name}`}
          positions={[leafletPoint(stop.roadAccessCoordinates!), leafletPoint(stop.coordinates)]}
          pathOptions={{ color: palette.outbound, opacity: 0.95, weight: 2.4, dashArray: '3 4', interactive: false }}
        />
      ))}

      {/* Dark road trace left behind by the moving truck */}
      {traveledPath.length >= 2 && (
        <>
          <Polyline
            positions={traveledPath.map(leafletPoint)}
            pathOptions={{ className: 'route-traveled-glow', color: '#111111', opacity: 0.18, weight: 8, interactive: false }}
          />
          <Polyline
            positions={traveledPath.map(leafletPoint)}
            pathOptions={{ className: 'route-traveled', color: '#111111', opacity: 0.96, weight: 4.6, interactive: false }}
          />
        </>
      )}

      {/* Mid-leg km telemetry badges */}
      {legMarkers.map(leg => (
        <Marker
          key={leg.key}
          position={leafletPoint(leg.position)}
          icon={leg.icon}
          interactive={false}
          zIndexOffset={650}
        />
      ))}

      <Marker
        position={leafletPoint(corridor.depot.coordinates)}
        icon={depotIcon}
        zIndexOffset={1300}
        title={corridor.depot.name}
        eventHandlers={{ click: () => onPoint(corridor.depot) }}
      />

      {stops.map((point, index) => (
        <Marker
          key={point.id}
          position={leafletPoint(optimized ? alignedDeliveryPositions[index] : point.coordinates)}
          title={point.name}
          icon={stopIcons[index]}
          zIndexOffset={selected === point.id ? 1350 : 900}
          eventHandlers={{ click: () => onPoint(point) }}
        />
      ))}

      {optimized && corridor.pickupStops.map((point, index) => (
        <Marker
          key={point.id}
          position={leafletPoint(alignedPickupPositions[index])}
          icon={pickupIcons[index]}
          title={point.name}
          zIndexOffset={selected === point.id ? 1350 : 880}
          eventHandlers={{ click: () => onPoint(point) }}
        />
      ))}

      {/* Excluded guardrail control sites (RULE-01 / RULE-02 evidence on map) */}
      {optimized && excludedControlSites.map((area, index) => (
        <Marker
          key={area.id}
          position={leafletPoint(area.coordinates)}
          icon={excludedIcons[index]}
          title={area.name}
          zIndexOffset={720}
          eventHandlers={{ click: () => onPoint(area) }}
        >
          <Tooltip direction="top">{area.name} · Excluded by RULE-01 / RULE-02 Guardrail</Tooltip>
        </Marker>
      ))}
    </>
  );
});

