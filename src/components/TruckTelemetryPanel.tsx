import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { Box, Camera, Flame, ShieldCheck, Truck, Warehouse, X, Zap } from 'lucide-react';
import { BASELINE_CHARGE_WINDOW, ENERGY_MODEL, SIMULATION_ASSUMPTIONS, SURPLUS_WINDOW } from '../mocks/corridorData';
import type { Corridor, SimulationMode } from '../types/kvt';
import { ColdChainScene } from './scenes/ColdChainScene';
import { uiEase } from './motionStyle';

export type TelemetryLens = 'xray' | 'cam';
export type PowerState = 'Quiet' | 'Shore' | 'Transit' | 'Standby';
type LfpPlan = {
  remainingPercent: number;
  usedKwh: number;
  chargingWindows: Array<{ startHour: number; endHour: number; energyKwh: number }>;
  missionChargingWindows: Array<{ startHour: number; endHour: number; energyKwh: number }>;
  missionDwellWindows: Array<{ startHour: number; endHour: number }>;
};

export interface TruckTelemetryPanelProps {
  corridor: Corridor;
  mode: SimulationMode;
  minute: number;
  morningStart: number;
  morningEnd: number;
  returnStart: number;
  returnEnd: number;
  lfpPlan?: LfpPlan;
  power: PowerState;
  quiet: boolean;
  inZone: boolean;
  selected: string;
  summary: string;
  shortSpec: string;
  photo: { url?: string; alt: string };
  coordsLabel: string;
  lens: TelemetryLens;
  onLensChange: (lens: TelemetryLens) => void;
  hasHeatwave: boolean;
  hasBonusPickup: boolean;
  onSelectDepot: () => void;
  onSelectTruck: () => void;
  onCollapse: () => void;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatClock(minute: number) {
  const whole = Math.floor(minute);
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

function deriveTruckMetrics(input: {
  minute: number;
  morningStart: number;
  morningEnd: number;
  returnStart: number;
  returnEnd: number;
  lfpPlan?: LfpPlan;
  mode: SimulationMode;
  power: PowerState;
  quiet: boolean;
  hasHeatwave: boolean;
  hasBonusPickup: boolean;
  maxPallets: number;
  pickupCount: number;
}) {
  const {
    minute, morningStart, morningEnd, returnStart, returnEnd, lfpPlan,
    mode, power, quiet, hasHeatwave, hasBonusPickup, maxPallets, pickupCount,
  } = input;
  const optimized = mode === 'optimized';
  const surplusStart = SURPLUS_WINDOW.startHour * 60;
  const surplusEnd = SURPLUS_WINDOW.endHour * 60;
  const eveningStart = BASELINE_CHARGE_WINDOW.startHour * 60;
  const eveningEnd = 22 * 60;

  const morningFraction = clamp((minute - morningStart) / Math.max(1, morningEnd - morningStart), 0, 1);
  const returnFraction = clamp((minute - returnStart) / Math.max(1, returnEnd - returnStart), 0, 1);
  const inMorning = minute >= morningStart && minute < morningEnd;
  const inReturn = minute >= returnStart && minute < returnEnd;
  const inTransit = inMorning || inReturn;
  const shoreCharging = power === 'Shore';

  let socPercent = 88;
  if (minute < morningEnd) socPercent = 88 - 27 * morningFraction - (quiet ? 4 : 0);
  else if (minute < surplusStart) socPercent = 61;
  else if (minute < surplusEnd) {
    const f = (minute - surplusStart) / (surplusEnd - surplusStart);
    socPercent = optimized ? 61 + 37 * f : 60;
  } else if (minute < returnEnd) {
    socPercent = optimized ? 98 - 26 * returnFraction : 60 - 14 * returnFraction;
  } else if (!optimized && minute >= eveningStart) {
    socPercent = 46 + 46 * clamp((minute - eveningStart) / Math.max(1, eveningEnd - eveningStart), 0, 1);
  } else {
    socPercent = optimized ? 72 : 46;
  }
  if (optimized && lfpPlan) {
    if (minute <= returnEnd) {
      const totalDwellMinutes = lfpPlan.missionDwellWindows.reduce(
        (sum, window) => sum + (window.endHour - window.startHour) * 60, 0);
      const elapsedDwellMinutes = lfpPlan.missionDwellWindows.reduce((sum, window) =>
        sum + Math.max(0, Math.min(minute, window.endHour * 60) - window.startHour * 60), 0);
      const activeMissionMinutes = Math.max(1, returnEnd - morningStart - totalDwellMinutes);
      const activeElapsedMinutes = clamp(minute - morningStart - elapsedDwellMinutes, 0, activeMissionMinutes);
      const missionProgress = activeElapsedMinutes / activeMissionMinutes;
      const currentHour = minute / 60;
      const missionChargedKwh = lfpPlan.missionChargingWindows.reduce((sum, window) => {
        const elapsed = Math.max(0, Math.min(currentHour, window.endHour) - window.startHour);
        return sum + Math.min(window.energyKwh, elapsed * SIMULATION_ASSUMPTIONS.shorePowerKw);
      }, 0);
      const usedKwh = lfpPlan.usedKwh * missionProgress;
      socPercent = SIMULATION_ASSUMPTIONS.lfpStartSocPercent
        + (missionChargedKwh - usedKwh) / SIMULATION_ASSUMPTIONS.lfpCapacityKwh * 100;
    } else {
      const currentHour = minute / 60;
      const chargedKwh = lfpPlan.chargingWindows.reduce((sum, window) => {
        const elapsed = Math.max(0, Math.min(currentHour, window.endHour) - window.startHour);
        return sum + Math.min(window.energyKwh, elapsed * SIMULATION_ASSUMPTIONS.shorePowerKw);
      }, 0);
      socPercent = lfpPlan.remainingPercent + chargedKwh / SIMULATION_ASSUMPTIONS.lfpCapacityKwh * 100;
    }
  }
  socPercent = clamp(socPercent, 0, 100);

  let tempC = 3.4;
  if (optimized && minute >= surplusStart && minute < surplusEnd) {
    tempC = 3.4 - 1.2 * ((minute - surplusStart) / (surplusEnd - surplusStart));
  } else if (optimized && minute >= surplusEnd && minute < returnEnd) {
    tempC = 2.2 + 0.9 * returnFraction;
  } else if (!optimized && inTransit) {
    tempC = 3.8 + 0.3 * Math.sin(minute / 38);
  }
  if (hasHeatwave) tempC += 1.3;
  tempC = clamp(tempC, 2.0, 5.6);

  let burnLph = 0;
  if (power === 'Transit') {
    burnLph = optimized
      ? ENERGY_MODEL.optimizedDieselLph + (hasHeatwave ? 0.3 : 0)
      : ENERGY_MODEL.baselineDieselLph + (hasHeatwave ? 0.5 : 0);
  }

  let activePallets = 0;
  if (inMorning) {
    if (morningFraction < 0.28) activePallets = 6;
    else if (morningFraction < 0.56) activePallets = 4;
    else if (morningFraction < 0.84) activePallets = 2;
  } else if (optimized && minute >= surplusStart + 120 && minute < returnStart) {
    activePallets = Math.min(maxPallets, 2 + pickupCount);
  } else if (inReturn) {
    activePallets = optimized ? Math.min(maxPallets, 3 + pickupCount + (hasBonusPickup ? 1 : 0)) : 0;
  }

  return { socPercent, tempC, burnLph, activePallets, inTransit, shoreCharging, backhaulActive: minute >= returnStart };
}

function MiniArcGauge({
  valueText,
  tag,
  ratio,
  tone,
}: {
  valueText: string;
  tag: string;
  ratio: number;
  tone: 'sage' | 'ochre' | 'terra';
}) {
  const radius = 26;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - clamp(ratio, 0, 1));
  const strokeToken = tone === 'terra' ? 'var(--terracotta)' : tone === 'ochre' ? 'var(--ochre)' : 'var(--sage)';

  return (
    <div className={`vfx-gauge tone-${tone}`}>
      <svg className="vfx-gauge-svg" viewBox="0 0 68 38" aria-hidden="true">
        <path d="M 8 34 A 26 26 0 0 1 60 34" fill="none" stroke="var(--line)" strokeWidth="4.5" strokeLinecap="round" />
        <path
          className="gauge-arc-fill"
          d="M 8 34 A 26 26 0 0 1 60 34"
          fill="none"
          stroke={strokeToken}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <strong className="kvt-metric">{valueText}</strong>
      <small className="kvt-metric">{tag}</small>
    </div>
  );
}

/**
 * Floating Obsidian Glass VFX Pod overlaid over the full-bleed cinema map.
 * Minimal words, animated e-TRU X-Ray cutaway + motion-blur optical Cam crossfade + 3 glowing gauges.
 */
export function TruckTelemetryPanel(props: TruckTelemetryPanelProps) {
  const {
    corridor, mode, minute, morningStart, morningEnd, returnStart, returnEnd, lfpPlan,
    power, quiet, inZone, selected, summary, shortSpec, photo, coordsLabel,
    lens, onLensChange, hasHeatwave, hasBonusPickup, onSelectDepot, onSelectTruck, onCollapse,
  } = props;
  const reduced = useReducedMotion();
  const optimized = mode === 'optimized';

  const metrics = deriveTruckMetrics({
    minute, morningStart, morningEnd, returnStart, returnEnd,
    mode, power, quiet, hasHeatwave, hasBonusPickup,
    lfpPlan,
    maxPallets: corridor.truck.maxPallets,
    pickupCount: corridor.pickupStops.length,
  });

  const statusTone = quiet ? 'green' : metrics.shoreCharging && optimized ? 'ochre' : inZone || metrics.shoreCharging ? 'orange' : 'muted';
  const statusText = quiet ? 'QUIET' : metrics.shoreCharging ? (optimized ? 'SOLAR' : 'PEAK') : inZone ? 'URBAN' : 'LIVE';
  const tempTone = metrics.tempC >= 4.4 ? 'terra' : hasHeatwave ? 'ochre' : 'sage';
  const socTone = metrics.shoreCharging && optimized ? 'ochre' : metrics.socPercent < 42 ? 'terra' : 'sage';
  const burnTone = metrics.burnLph > ENERGY_MODEL.optimizedDieselLph ? 'terra' : 'sage';

  return (
    <motion.aside
      className="vfx-hud-pod"
      aria-label="e-TRU Hologram HUD"
      style={{ transformOrigin: 'bottom right' }}
      initial={reduced ? false : { opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={
        reduced
          ? { opacity: 0 }
          : { opacity: 0, y: 6, scale: 0.98, transition: { duration: 0.14, ease: uiEase } }
      }
      transition={reduced ? { duration: 0 } : { duration: 0.2, ease: uiEase }}
    >
      <div className="vfx-pod-bar">
        <LayoutGroup id="vfx-pod-controls">
          <div className="segment-control compact-segment" role="group" aria-label="Target">
            <button type="button" aria-pressed={selected === 'depot'} onClick={onSelectDepot} title="Hub">
              {selected === 'depot' && <motion.span className="active-segment" layoutId={reduced ? undefined : 'pod-target'} />}
              <span className="segment-label"><Warehouse size={12} /></span>
            </button>
            <button type="button" aria-pressed={selected !== 'depot'} onClick={onSelectTruck} title="e-TRU">
              {selected !== 'depot' && <motion.span className="active-segment" layoutId={reduced ? undefined : 'pod-target'} />}
              <span className="segment-label"><Truck size={12} /></span>
            </button>
          </div>

          <div className="segment-control compact-segment" role="group" aria-label="Lens">
            <button type="button" aria-pressed={lens === 'xray'} onClick={() => onLensChange('xray')}>
              {lens === 'xray' && <motion.span className="active-segment" layoutId={reduced ? undefined : 'pod-lens'} />}
              <span className="segment-label"><Box size={11} /> 3D Rig</span>
            </button>
            <button type="button" aria-pressed={lens === 'cam'} onClick={() => onLensChange('cam')}>
              {lens === 'cam' && <motion.span className="active-segment" layoutId={reduced ? undefined : 'pod-lens'} />}
              <span className="segment-label"><Camera size={11} /> 3D View</span>
            </button>
          </div>
        </LayoutGroup>

        <span className={`pill kvt-metric ${statusTone}`}>{statusText}</span>
        <button type="button" className="spot-close" onClick={onCollapse} aria-label="Hide HUD (Esc)" title="Hide HUD (Esc)">
          <X size={13} />
        </button>
      </div>

      <div className="vfx-pod-stage">
        <AnimatePresence mode="popLayout" initial={false}>
          {lens === 'xray' ? (
            <motion.div
              key={`xray-${corridor.id}`}
              className="xray-stage"
              initial={reduced ? false : { opacity: 0, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
              transition={reduced ? { duration: 0 } : { duration: 0.2, ease: uiEase }}
            >
              <div className="xray-hud-top kvt-metric">
                <span>3D e-TRU · {formatClock(minute)}</span>
                <span className="xray-temp-pill">
                  {hasHeatwave && <Flame size={10} aria-hidden="true" />}
                  {quiet && <ShieldCheck size={10} aria-hidden="true" />}
                  {metrics.shoreCharging && <Zap size={10} aria-hidden="true" />}
                  {metrics.tempC.toFixed(1)}°C
                </span>
              </div>

              <div className="xray-3d-wrap">
                <ColdChainScene
                  scene="telemetry-rig"
                  className="pod-three-stage"
                  inTransit={metrics.inTransit}
                  quiet={quiet}
                  shoreCharging={metrics.shoreCharging}
                  hasHeatwave={hasHeatwave}
                  pallets={metrics.activePallets}
                  socPercent={metrics.socPercent}
                  ariaLabel="Interactive 3D e-TRU truck hologram"
                />
              </div>

              {photo.url && (
                <button type="button" className="xray-cam-pip" onClick={() => onLensChange('cam')} aria-label={`View photo: ${summary}`} title={summary}>
                  <img className="photo" src={photo.url} alt="" />
                  <span><Camera size={10} aria-hidden="true" /></span>
                </button>
              )}
            </motion.div>
          ) : (
            <motion.div
              key={`cam-${selected}-${corridor.id}`}
              className="inspector-photo-card flight-cam-stage"
              initial={reduced ? false : { opacity: 0, scale: 1.03 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
              transition={reduced ? { duration: 0 } : { duration: 0.2, ease: uiEase }}
            >
              {photo.url && <img className="photo route-photo" src={photo.url} alt={photo.alt} />}
              <span className="cam-reticle tl" aria-hidden="true" />
              <span className="cam-reticle tr" aria-hidden="true" />
              <span className="cam-reticle bl" aria-hidden="true" />
              <span className="cam-reticle br" aria-hidden="true" />
              <span className="cam-coord-pill kvt-metric">{coordsLabel}</span>
              <div className="photo-scrim">
                <strong>{summary}</strong>
                <small className="kvt-metric">{shortSpec}</small>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="vfx-pod-gauges">
        <MiniArcGauge valueText={`${Math.round(metrics.socPercent)}%`} tag="LFP" ratio={metrics.socPercent / 100} tone={socTone} />
        <MiniArcGauge valueText={`${metrics.tempC.toFixed(1)}°`} tag="CORE" ratio={(metrics.tempC - 1.5) / 5.0} tone={tempTone} />
        <MiniArcGauge valueText={`${metrics.burnLph.toFixed(1)}L`} tag={`${metrics.activePallets}/${corridor.truck.maxPallets} PLT`} ratio={metrics.burnLph / 3.6} tone={burnTone} />
      </div>
    </motion.aside>
  );
}
