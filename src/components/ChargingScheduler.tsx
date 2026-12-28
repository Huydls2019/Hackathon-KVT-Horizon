import { formatHour, formatWindow } from './chargeWindow';
import type { GridSignal } from '../types/kvt';
import { useCallback, useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowDownRight,
  BatteryCharging,
  CheckCircle2,
  Clock3,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  Snowflake,
  Sun,
  Zap,
} from 'lucide-react';
import {
  BASELINE_CHARGE_WINDOW,
  ENERGY_MODEL,
  JEJU_CURTAILMENT_MWH,
  LFP_SELF_DISCHARGE,
  SIMULATION_ASSUMPTIONS,
  SURPLUS_WINDOW,
} from '../mocks/corridorData';
import type { CarbonHour, Corridor, EnergySchedule, SimulationMode } from '../types/kvt';
import { AnimatedCounter } from './MotionPrimitives';
import { ColdChainScene } from './scenes/ColdChainScene';
import { GridCarbonScene } from './scenes/GridCarbonScene';
import { uiEase } from './motionStyle';

const HOURS = 24;
const CHARGE_HOURS = SURPLUS_WINDOW.endHour - SURPLUS_WINDOW.startHour;
const LAST_START = HOURS - CHARGE_HOURS;

const snapHour = (hour: number) => Math.min(LAST_START, Math.max(0, Math.round(hour)));
const inWindow = (hour: number, window: { startHour: number; endHour: number }) =>
  hour >= window.startHour && hour < window.endHour;
const windowLabel = (start: number) => formatWindow({ startHour: start, endHour: start + CHARGE_HOURS });

function tariffProjection(start: number, { economics }: Corridor, chargeKwh: number) {
  const prices = Array.from({ length: CHARGE_HOURS }, (_, index) => {
    const hour = start + index;
    if (inWindow(hour, SURPLUS_WINDOW)) return economics.middayPerKwh;
    if (inWindow(hour, BASELINE_CHARGE_WINDOW)) return economics.eveningPerKwh;
    return undefined;
  });
  const low = Math.min(economics.middayPerKwh, economics.eveningPerKwh);
  const high = Math.max(economics.middayPerKwh, economics.eveningPerKwh);
  const diesel = ENERGY_MODEL.optimizedDieselLph * ENERGY_MODEL.coolingHours * economics.dieselPerLitre;
  const total = (fallback: number) => {
    let remaining = Math.max(0, chargeKwh);
    const orderedPrices = prices.map(price => price ?? fallback).sort((a, b) => a - b);
    const chargeCost = orderedPrices.reduce((sum, price) => {
      const energy = Math.min(remaining, SIMULATION_ASSUMPTIONS.shorePowerKw);
      remaining -= energy;
      return sum + price * energy;
    }, 0);
    return diesel + chargeCost;
  };
  return { low: total(low), high: total(high), missingTariff: prices.includes(undefined) };
}

function PowerSourceVisual({ signal, animated }: { signal: GridSignal; animated: boolean }) {
  const base = import.meta.env.BASE_URL;
  const src =
    signal === 'solar'
      ? `${base}3d-grid-surplus.jpg`
      : signal === 'peak'
        ? `${base}3d-grid-peak.jpg`
        : `${base}3d-grid-standard.jpg`;
  const alt =
    signal === 'solar'
      ? '3D diorama of solar and wind surplus cold-storage depot charging e-TRU trucks'
      : signal === 'peak'
        ? '3D diorama of evening peak thermal substation beside idle cold-storage depot'
        : '3D diorama of cold-storage depot connected to standard utility grid mix';
  const badgeText =
    signal === 'solar'
      ? 'Solar / wind surplus · Charge now'
      : signal === 'peak'
        ? 'Peak fossil grid · Avoid charging'
        : 'Standard grid mix';
  return (
    <div className={`ce-rig ce-rig-media tone-${signal}`}>
      <img src={src} alt={alt} className={animated ? 'ce-3d-img is-living' : 'ce-3d-img'} />
      {animated && <span className={`ce-3d-sheen tone-${signal}`} aria-hidden="true" />}
      <span className={`ce-source-tag kvt-metric tone-${signal}`}>{badgeText}</span>
    </div>
  );
}

function TruckChargeVisual({ signal }: { signal: GridSignal; overnight: boolean }) {
  const chargeTone = signal === 'peak' ? 'blocked' : signal === 'solar' ? 'clean' : 'ochre';
  return (
    <div className={`ce-rig ce-rig-3d tone-${signal}`}>
      <ColdChainScene
        scene="depot-shorepower"
        className="tab2-three-stage"
        chargeTone={chargeTone}
        ariaLabel="Interactive 3D e-TRU shore-power dock"
      />
    </div>
  );
}

export function ChargingScheduler({ corridor, mode, isActiveTab, backhaulPlan }: {
  corridor: Corridor;
  mode: SimulationMode;
  isActiveTab: boolean;
  backhaulPlan?: {
    distanceKm: number; driveMinutes: number; loadingMinutes: number; arrivalHour: number;
    availableChargeHours: number; requiredChargeHours: number;
    timeFeasible: boolean; chargeFeasible: boolean; coldFeasible: boolean; capacityFeasible: boolean; cargoFeasible: boolean; allStopsVisited: boolean;
    chargingWindows: Array<{ startHour: number; endHour: number; energyKwh: number; carbonKg: number }>;
    missionChargingWindows: Array<{ startHour: number; endHour: number; energyKwh: number; carbonKg: number }>;
    missionChargingMinutes: number; missionChargingCarbonKg: number;
    chargeKwh: number; chargeShortfallKwh: number; chargingCarbonKg: number;
    lfpRemainingPercent: number; lfpUsedKwh: number; stopOrder: string[]; unservedStops: string[];
    nextMissionCoolingKwh: number; nextMissionTargetKwh: number;
  };
}) {
  const [scheduleId, setScheduleId] = useState<EnergySchedule['id']>('same-day');
  const [custom, setCustom] = useState<{ mode: SimulationMode; start: number }>();
  const [hoveredHour, setHoveredHour] = useState<CarbonHour>();
  const [autoSweep, setAutoSweep] = useState(false);
  const reduced = useReducedMotion();

  const activeStart =
    custom?.mode === mode
      ? custom.start
      : mode === 'optimized'
        ? SURPLUS_WINDOW.startHour
        : BASELINE_CHARGE_WINDOW.startHour;
  const activeEnd = activeStart + CHARGE_HOURS;
  const chargeTargetKwh = backhaulPlan?.chargeKwh ?? ENERGY_MODEL.shorePowerKwh;
  const requiredChargeHours = backhaulPlan?.requiredChargeHours ?? chargeTargetKwh / SIMULATION_ASSUMPTIONS.shorePowerKw;
  const energyPerSelectedWindow = Math.min(chargeTargetKwh, CHARGE_HOURS * SIMULATION_ASSUMPTIONS.shorePowerKw);

  const selectHour = useCallback(
    (hour: number) => {
      setCustom({ mode, start: snapHour(hour) });
    },
    [mode],
  );

  useEffect(() => {
    if (!isActiveTab || !autoSweep || reduced) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        setCustom(prev => {
          const cur =
            prev?.mode === mode
              ? prev.start
              : mode === 'optimized'
                ? SURPLUS_WINDOW.startHour
                : BASELINE_CHARGE_WINDOW.startHour;
          return { mode, start: (cur + 1) % (LAST_START + 1) };
        });
      }
    }, 1500);
    return () => window.clearInterval(timer);
  }, [autoSweep, mode, reduced, isActiveTab]);

  function onSliderKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const next = (
      {
        ArrowLeft: activeStart - 1,
        ArrowDown: activeStart - 1,
        ArrowRight: activeStart + 1,
        ArrowUp: activeStart + 1,
        Home: 0,
        End: LAST_START,
      } as Record<string, number>
    )[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setAutoSweep(false);
    selectHour(next);
  }

  const chargeHours = corridor.carbon.filter(hour => hour.hour >= activeStart && hour.hour < activeEnd);
  const values = chargeHours.flatMap(hour =>
    inWindow(hour.hour, SURPLUS_WINDOW)
      ? corridor.middayCarbonRange
      : inWindow(hour.hour, BASELINE_CHARGE_WINDOW)
        ? corridor.eveningCarbonRange
        : [hour.gramsCo2PerKwh],
  );
  const minCarbon = Math.min(...values);
  const maxCarbon = Math.max(...values);
  const carbonRange = minCarbon === maxCarbon ? String(minCarbon) : `${minCarbon}–${maxCarbon}`;

  const signal =
    activeStart < SURPLUS_WINDOW.endHour && activeEnd > SURPLUS_WINDOW.startHour
      ? 'solar'
      : activeStart < BASELINE_CHARGE_WINDOW.endHour && activeEnd > BASELINE_CHARGE_WINDOW.startHour
        ? 'peak'
        : 'neutral';

  const overnight = scheduleId === 'overnight';
  const deadline = overnight ? HOURS + 4 : SURPLUS_WINDOW.endHour;
  const targetFits = backhaulPlan
    ? backhaulPlan.chargeFeasible
    : activeStart + requiredChargeHours <= deadline;
  const timing = targetFits
    ? `Estimated top-up fits in the available depot time`
    : `Estimated top-up needs ${requiredChargeHours.toFixed(1)} h; not enough depot time`;

  const cost = tariffProjection(activeStart, corridor, chargeTargetKwh);
  const peakCost = tariffProjection(BASELINE_CHARGE_WINDOW.startHour, corridor, chargeTargetKwh);
  const selectedCarbonMid = (minCarbon + maxCarbon) / 2;
  const peakCarbonMid = (corridor.eveningCarbonRange[0] + corridor.eveningCarbonRange[1]) / 2;
  const carbonCutPct = Math.round((1 - selectedCarbonMid / Math.max(1, peakCarbonMid)) * 100);
  const savedLocal = Math.round(peakCost.high - cost.low);

  const formatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  const localCost =
    formatter.format(cost.low) + (cost.high !== cost.low ? `–${formatter.format(cost.high)}` : '');
  const zone = corridor.id === 'jeju' ? 'KST' : 'ICT';
  const formatPlanHour = (hour: number) => `${String(Math.floor(hour) % 24).padStart(2, '0')}:${String(Math.round((hour % 1) * 60) % 60).padStart(2, '0')}${hour >= HOURS ? ' (+1d)' : ''}`;

  const peakMaxG = Math.max(peakCarbonMid, ...corridor.carbon.map(c => c.gramsCo2PerKwh));
  const carbonBarPct = Math.min(100, Math.round((selectedCarbonMid / Math.max(1, peakMaxG)) * 100));
  const peakCarbonBarPct = Math.min(100, Math.round((peakCarbonMid / Math.max(1, peakMaxG)) * 100));
  const costBarPct = Math.min(100, Math.round((cost.low / Math.max(1, peakCost.high)) * 100));

  const SignalIcon = signal === 'solar' ? Sun : signal === 'peak' ? Zap : BatteryCharging;

  return (
    <div className="celestial-layout">
      <section
        className={`panel celestial-panel tone-${signal}`}
        aria-label="3D 24-hour solar and grid carbon scheduler"
      >
        <div className="panel-top celestial-header">
          <div className="celestial-title-group">
            <h2>Grid carbon intensity</h2>
            <span className="pill kvt-metric sage">
              <AnimatedCounter
                value={corridor.averageCarbonGrams}
                decimals={Number.isInteger(corridor.averageCarbonGrams) ? 0 : 1}
                suffix=" g CO₂/kWh avg."
              />
            </span>
          </div>

          <div className="celestial-controls" role="group" aria-label="3D charging window presets">
            <button
              type="button"
              className="button secondary compact-btn preset-solar"
              aria-pressed={activeStart === SURPLUS_WINDOW.startHour}
              onClick={() => {
                setAutoSweep(false);
                selectHour(SURPLUS_WINDOW.startHour);
              }}
            >
              <Sun size={13} /> Solar 10–14
            </button>
            <button
              type="button"
              className="button secondary compact-btn preset-peak"
              aria-pressed={activeStart === BASELINE_CHARGE_WINDOW.startHour}
              onClick={() => {
                setAutoSweep(false);
                selectHour(BASELINE_CHARGE_WINDOW.startHour);
              }}
            >
              <Zap size={13} /> Peak 18–22
            </button>
            {!reduced && (
              <button
                type="button"
                className="icon-button orbital-step-btn"
                aria-pressed={autoSweep}
                aria-label={autoSweep ? 'Pause 24h 3D sweep' : 'Play 24h 3D sweep'}
                title={autoSweep ? 'Pause 24h 3D sweep' : 'Play 24h 3D sweep'}
                onClick={() => setAutoSweep(prev => !prev)}
              >
                {autoSweep ? <Pause size={14} /> : <Play size={14} />}
              </button>
            )}
            <button
              type="button"
              className="icon-button orbital-step-btn"
              aria-label="Start one hour earlier"
              disabled={activeStart === 0}
              onClick={() => {
                setAutoSweep(false);
                selectHour(activeStart - 1);
              }}
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="icon-button orbital-step-btn"
              aria-label="Start one hour later"
              disabled={activeStart === LAST_START}
              onClick={() => {
                setAutoSweep(false);
                selectHour(activeStart + 1);
              }}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        {backhaulPlan && (
          <div className="notice scan-active" role="status">
            <Clock3 size={16} />
            <div>
              <strong>Continuous route · {backhaulPlan.timeFeasible && backhaulPlan.coldFeasible && backhaulPlan.capacityFeasible && backhaulPlan.cargoFeasible && backhaulPlan.chargeFeasible && backhaulPlan.allStopsVisited ? 'within assumptions' : 'check required'}</strong>
              <small>
                {backhaulPlan.distanceKm.toFixed(1)} road km · {Math.round(backhaulPlan.driveMinutes)} min driving + {backhaulPlan.loadingMinutes} min assumed stop service · depot ETA {formatPlanHour(backhaulPlan.arrivalHour)}.
                {` Route order: ${backhaulPlan.stopOrder.join(' → ')}.`}
                {backhaulPlan.timeFeasible ? ' Return fits before 22:00.' : ' Return is after the assumed 22:00 shift end.'}
                {` LFP/e-TRU uses an estimated ${backhaulPlan.lfpUsedKwh.toFixed(1)} kWh on this route and returns at ${backhaulPlan.lfpRemainingPercent.toFixed(0)}%.`}
                {backhaulPlan.missionChargingWindows.length > 0 && ` To continue the route, the truck returns to the depot for ${backhaulPlan.missionChargingMinutes.toFixed(0)} min of e-TRU charging (${backhaulPlan.missionChargingWindows.reduce((sum, window) => sum + window.energyKwh, 0).toFixed(1)} kWh, ${backhaulPlan.missionChargingCarbonKg.toFixed(2)} kg CO₂e).`}
                {backhaulPlan.missionChargingWindows.length > 0 && ` In-route depot charge slots: ${backhaulPlan.missionChargingWindows.map(window => `${formatPlanHour(window.startHour)}–${formatPlanHour(window.endHour)}`).join(', ')}.`}
                {` Next mission estimate: ${backhaulPlan.nextMissionCoolingKwh.toFixed(1)} kWh for cooling + reserve; it needs ${backhaulPlan.nextMissionTargetKwh.toFixed(1)} kWh available.`}
                {backhaulPlan.chargeKwh <= 0.05
                  ? ' LFP already covers that estimate, so no recharge is scheduled.'
                  : ` ${backhaulPlan.availableChargeHours.toFixed(1)} depot hours available; recharge only ${backhaulPlan.chargeKwh.toFixed(1)} kWh (${backhaulPlan.requiredChargeHours.toFixed(1)} h at ${SIMULATION_ASSUMPTIONS.shorePowerKw} kW)`}
                {backhaulPlan.chargeKwh > 0.05 && !backhaulPlan.chargeFeasible && `; short ${backhaulPlan.chargeShortfallKwh.toFixed(1)} kWh before next departure.`}
                {backhaulPlan.chargingWindows.length > 0 && ` Lowest-carbon slots: ${backhaulPlan.chargingWindows.map(window => `${formatPlanHour(window.startHour)}–${formatPlanHour(window.endHour)} (${window.energyKwh.toFixed(1)} kWh)`).join(', ')}. Estimated charging carbon ${backhaulPlan.chargingCarbonKg.toFixed(2)} kg CO₂e.`}
                {!backhaulPlan.coldFeasible && ' LFP/e-TRU energy is insufficient to complete a depot-to-depot leg.'}
                {!backhaulPlan.capacityFeasible && ' Cargo exceeds vehicle payload or pallet capacity during this order.'}
                {!backhaulPlan.cargoFeasible && ' The selected order mixes incompatible temperature or odor classes.'}
                {backhaulPlan.unservedStops.length > 0 && ` These pickups do not fit this safe route: ${backhaulPlan.unservedStops.join(', ')}.`}
                {' '}Cold-system draw, depot shore-power and shift values are simulation assumptions.
              </small>
            </div>
          </div>
        )}

        <div className="celestial-canvas-wrap celestial-3d-stage">

          <GridCarbonScene
            carbon={corridor.carbon}
            activeStart={activeStart}
            signal={signal}
            onSelectHour={hour => {
              setAutoSweep(false);
              selectHour(hour);
            }}
            onHoverHour={setHoveredHour}
          />

          {/* Charging window and keyboard controls */}
          <button
            type="button"
            className={`celestial-window-pill tone-${signal}`}
            role="slider"
            aria-label="Charging start time"
            aria-valuemin={0}
            aria-valuemax={LAST_START}
            aria-valuenow={activeStart}
            aria-valuetext={windowLabel(activeStart)}
            onKeyDown={onSliderKeyDown}
            title="Drag 3D stage, Shift+drag to orbit camera, or use Left/Right keys"
          >
            <SignalIcon size={14} aria-hidden="true" />
            <strong className="kvt-metric" data-testid="charging-window">
              {windowLabel(activeStart)}
            </strong>
            <span className="kvt-metric">
              {zone} ·{' '}
              {hoveredHour
                ? `${hoveredHour.label} · ${hoveredHour.gramsCo2PerKwh}g`
                : `${carbonRange} g/kWh`}
            </span>
          </button>

          {/* Four-hour shortcuts */}
          <div className="horizon-3d-ticks" role="group" aria-label="Jump to hour on 3D horizon">
            <span className="charge-interval" aria-hidden="true"
              style={{ transform: `translateX(${activeStart / CHARGE_HOURS * 100}%)` }} />
            {[0, 4, 8, 12, 16, 20].map(h => {
              const inActive = h === activeStart;
              return (
                <button
                  key={h}
                  aria-pressed={inActive}
                  type="button"
                  className={inActive ? `tick-3d-btn active tone-${signal}` : 'tick-3d-btn'}
                  onClick={() => {
                    setAutoSweep(false);
                    selectHour(h);
                  }}
                >
                  <span className="kvt-metric">{formatHour(h)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom 3-Step Visual Narrative: 01 Source -> 02 3D Truck Pre-Cool -> 03 Direct Savings */}
      <div className="cause-effect-grid" aria-label="Grid scheduling cause and effect summary">
        <article className={`panel ce-card tone-${signal}`}>
          <div className="ce-head">
            <span className="kvt-metric ce-step">Power source</span>
            <span className={`pill kvt-metric ${signal === 'solar' ? 'green' : signal === 'peak' ? 'red' : 'muted'}`}>
              {signal === 'solar' ? 'Clean surplus' : signal === 'peak' ? 'Peak · Avoid' : 'Standard grid'}
            </span>
          </div>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={signal}
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={reduced ? { duration: 0 } : { duration: 0.2, ease: uiEase }}
            >
              <PowerSourceVisual signal={signal} animated={Boolean(isActiveTab && !reduced)} />
            </motion.div>
          </AnimatePresence>
          <div className="ce-foot">
            <strong className="kvt-metric">{carbonRange} g/kWh</strong>
            <span className={`pill kvt-metric ${signal === 'solar' ? 'green' : signal === 'peak' ? 'red' : 'muted'}`}>
              {signal === 'solar'
                ? corridor.id === 'jeju'
                  ? `${formatter.format(JEJU_CURTAILMENT_MWH[2024])} MWh wind`
                  : '15–25% midday solar'
                : signal === 'peak'
                  ? 'High fossil load'
                  : 'Regular grid mix'}
            </span>
          </div>
        </article>

        <article className={`panel ce-card tone-${signal}`}>
          <div className="ce-head">
            <span className="kvt-metric ce-step">LFP/e-TRU · {chargeTargetKwh.toFixed(1)} kWh estimated top-up</span>
            <span className={`pill kvt-metric ${targetFits ? 'green' : 'orange'}`}>
              <CheckCircle2 size={11} aria-hidden="true" /> {targetFits ? 'Target fits' : 'Partial window'}
            </span>
          </div>
          <TruckChargeVisual signal={signal} overnight={overnight} />
          <div className="ce-foot ce-cycle-foot">
            <LayoutGroup id="celestial-cycle">
              <div className="segment-control compact-segment cycle-switch" role="group" aria-label="Cooling cycle">
                {corridor.schedules.map(option => {
                  const Icon = option.id === 'same-day' ? Clock3 : Moon;
                  const active = scheduleId === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setScheduleId(option.id)}
                    >
                      {active && (
                        <motion.span
                          className="active-segment"
                          layoutId={reduced ? undefined : 'celestial-cycle'}
                        />
                      )}
                      <span className="segment-label">
                        <Icon size={12} /> {option.id === 'same-day' ? '14:00 Return' : '04:00 Next AM'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>
            <small className="kvt-metric ce-status-line">
              <Snowflake size={11} aria-hidden="true" /> Up to {energyPerSelectedWindow.toFixed(1)} kWh in this {CHARGE_HOURS} h comparison window · {requiredChargeHours.toFixed(1)} h estimated top-up at {SIMULATION_ASSUMPTIONS.shorePowerKw} kW · {timing}
              {overnight && ` · ${LFP_SELF_DISCHARGE.overnight}`}
            </small>
          </div>
        </article>

        <article className={`panel ce-card ce-impact tone-${signal}`}>
          <div className="ce-head">
            <span className="kvt-metric ce-step">Compared with peak</span>
            <span className={`pill kvt-metric ${carbonCutPct > 0 ? 'green' : 'red'}`}>
              {carbonCutPct > 0 ? `−${carbonCutPct}% CO₂` : 'PEAK'}
            </span>
          </div>

          <div className="compare-meters">
            <div className="compare-row">
              <div className="compare-labels">
                <span>CO₂ per kWh</span>
                <strong className="kvt-metric">
                  {carbonRange} <small>/ {corridor.eveningCarbonRange.join('–')}g</small>
                </strong>
              </div>
              <div className="compare-track" aria-hidden="true">
                <span className="compare-ref" style={{ width: `${peakCarbonBarPct}%` }} />
                <span className={`compare-fill tone-${signal}`} style={{ transform: `scaleX(${carbonBarPct / 100})` }} />
              </div>
            </div>

            <div className="compare-row">
              <div className="compare-labels">
                <span>Daily cost</span>
                <strong className="kvt-metric">
                  {localCost} {corridor.economics.currency}
                </strong>
              </div>
              <div className="compare-track" aria-hidden="true">
                <span className="compare-ref" style={{ width: '100%' }} />
                <span className={`compare-fill tone-${signal}`} style={{ transform: `scaleX(${costBarPct / 100})` }} />
              </div>
            </div>
          </div>

          <div className="ce-foot">
            <span className="ce-delta-label kvt-metric">
              <ArrowDownRight size={13} aria-hidden="true" />
              {savedLocal > 0
                ? `${cost.missingTariff ? "Save up to " : "Save "}${formatter.format(savedLocal)} ${corridor.economics.currency}/d`
                : 'Peak tariff'}
            </span>
            <span className={`pill kvt-metric ${savedLocal > 0 ? 'green' : 'red'}`}>
              {cost.missingTariff ? 'Estimate' : savedLocal > 0 ? 'Below peak' : 'Peak rate'}
            </span>
          </div>
        </article>
      </div>
    </div>
  );
}
