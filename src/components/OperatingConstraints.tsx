import { formatWindow } from './chargeWindow';
import { checkCompatibility, getRemainingCapacity } from '../services/api';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import {
    AnimatePresence,
    LayoutGroup,
    animate,
    motion,
    useMotionValue,
    useReducedMotion
} from 'framer-motion';
import {
    GripVertical, Minus, Plus,
    Rotate3d, RotateCcw, ScanLine,
    ShieldAlert,
    ShieldCheck,
    Snowflake,
    Sun,
    Truck,
    X
} from 'lucide-react';
import {
    CORRIDORS, MASTER_ORDERS, BASELINE_CHARGE_WINDOW, SURPLUS_WINDOW,
    WTW_G_PER_TKM
} from '../mocks/corridorData';
import type { CompatibilityResult, CorridorId, ShipmentOrder } from '../types/kvt';
import { AnimatedCounter } from './MotionPrimitives';
import { ColdChainScene, type BayScreenProjection } from './scenes/ColdChainScene';
import { LogisticsAmbientLayer } from './LogisticsAmbientLayer';
import { uiEase, uiSpring } from './motionStyle';

type Corridor = (typeof CORRIDORS)[CorridorId];

const sampleLoads = {
  jeju: [['ORD-02', 'Jeju Citrus'], ['ORD-05', 'Local Dairy'], ['ORD-06', 'Hairtail Fish']],
  'da-nang': [['ORD-11', 'Safe Greens'], ['ORD-08', 'Cold Brew'], ['ORD-10', 'Tiger Shrimp']],
} as const;

export function OperatingConstraints({ corridor }: { corridor: Corridor }) {
  const reduced = useReducedMotion();
  const [activeRule, setActiveRule] = useState(0);
  const [chargeMode, setChargeMode] = useState<'surplus' | 'peak' | 'overnight'>('surplus');
  const [selectedCargoId, setSelectedCargoId] = useState('ORD-02');
  const [palletCount, setPalletCount] = useState(2);
  const [consolidatedMode, setConsolidatedMode] = useState<'consolidated' | 'fragmented'>('consolidated');
  const [loadedOrders, setLoadedOrders] = useState<ShipmentOrder[]>([]);
  const [lastAddedRange, setLastAddedRange] = useState<{ startIdx: number; count: number; seq: number } | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [bayFeedback, setBayFeedback] = useState<{
    kind: 'approved' | 'rejected';
    title: string;
    reason: string;
  } | null>(null);

  const cargoProbes = sampleLoads[corridor.id].map(([id, name]) => {
    const order = MASTER_ORDERS.find(item => item.id === id && item.corridorId === corridor.id);
    if (!order) throw new Error(`Missing cargo sample ${id}`);
    return {
      id, name, order, photo: order.photo,
      tempLabel: order.temperatureZone === 'chilled' ? '2–6 °C' : '−18 °C',
      odorLabel: order.odorClass === 'neutral' ? 'Class 0' : 'Class 3',
    };
  });

  type CargoProbe = (typeof cargoProbes)[number];

  const bay3dRef = useRef<HTMLDivElement>(null);
  const fallbackBayRef = useRef<HTMLDivElement>(null);
  const bayProjectionRef = useRef<BayScreenProjection | null>(null);
  const slotRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const dragX = useMotionValue(0);
  const dragY = useMotionValue(0);
  const dragScale = useMotionValue(1);
  const dragOpacity = useMotionValue(1);

  const gestureRef = useRef<{
    pointerId: number;
    probe: CargoProbe;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    originLeft: number;
    originTop: number;
    width: number;
    height: number;
    moved: boolean;
    active: boolean;
    overBay: boolean;
    el: HTMLButtonElement;
  } | null>(null);
  const dropLockRef = useRef(false);
  const suppressClick = useRef(false);

  const [dragSession, setDragSession] = useState<{
    probe: CargoProbe;
    originLeft: number;
    originTop: number;
    width: number;
    height: number;
    overBay: boolean;
    compat: CompatibilityResult;
  } | null>(null);

  // Reset bay state cleanly when switching corridors
  useEffect(() => {
    setLoadedOrders([]);
    setLastAddedRange(null);
    setBayFeedback(null);
    setDragSession(null);
    dropLockRef.current = false;
    gestureRef.current = null;
  }, [corridor.id]);

  const handleBayProjection = useCallback((projection: BayScreenProjection) => {
    bayProjectionRef.current = projection;
  }, []);

  const palletLimit = corridor.truck.maxPallets;
  const loadedPalletCount = loadedOrders.reduce((sum, o) => sum + o.pallets, 0);
  const remaining = getRemainingCapacity(corridor.id, loadedOrders, 'backhaul');
  const activeCargo = cargoProbes.find(item => item.id === selectedCargoId) ?? cargoProbes[0];

  function evaluateCargo(probe: CargoProbe): CompatibilityResult {
    const unitWeight = probe.order.weightKg / Math.max(1, probe.order.pallets);
    return checkCompatibility(
      { ...probe.order, pallets: palletCount, weightKg: Math.round(unitWeight * palletCount) },
      loadedOrders,
    );
  }

  function isPointInProjectedBay(clientX: number, clientY: number): boolean {
    if (!webglFailed && bay3dRef.current && bayProjectionRef.current) {
      const box = bay3dRef.current.getBoundingClientRect();
      const { bayRect } = bayProjectionRef.current;
      const pad = 18;
      return (
        clientX >= box.left + bayRect.left - pad &&
        clientX <= box.left + bayRect.right + pad &&
        clientY >= box.top + bayRect.top - pad &&
        clientY <= box.top + bayRect.bottom + pad
      );
    }
    const fallbackRect = fallbackBayRef.current?.getBoundingClientRect();
    return Boolean(
      fallbackRect &&
      clientX >= fallbackRect.left - 12 &&
      clientX <= fallbackRect.right + 12 &&
      clientY >= fallbackRect.top - 12 &&
      clientY <= fallbackRect.bottom + 12,
    );
  }

  function getTargetSlotScreen(slotIndex: number, fallbackWidth: number, fallbackHeight: number) {
    if (!webglFailed && bay3dRef.current && bayProjectionRef.current) {
      const box = bay3dRef.current.getBoundingClientRect();
      const slot = bayProjectionRef.current.slotScreens[Math.min(7, Math.max(0, slotIndex))];
      if (slot) {
        return {
          left: box.left + slot.x - fallbackWidth * 0.5,
          top: box.top + slot.y - fallbackHeight * 0.5,
        };
      }
    }
    const fallbackRect = fallbackBayRef.current?.getBoundingClientRect();
    if (fallbackRect) {
      return {
        left: fallbackRect.left + fallbackRect.width * 0.5 - fallbackWidth * 0.5,
        top: fallbackRect.top + fallbackRect.height * 0.5 - fallbackHeight * 0.5,
      };
    }
    return null;
  }

  function commitCargoLoad(probe: CargoProbe) {
    const compat = evaluateCargo(probe);
    setSelectedCargoId(probe.id);
    if (!compat.approved) {
      setBayFeedback({
        kind: 'rejected',
        title: probe.name,
        reason: compat.reasons[0] ?? 'Incompatible with bay rules.',
      });
      return false;
    }

    const unitWeight = probe.order.weightKg / Math.max(1, probe.order.pallets);
    const newOrder: ShipmentOrder = {
      ...probe.order,
      id: `${probe.order.id}#${Date.now()}`,
      pallets: palletCount,
      weightKg: Math.round(unitWeight * palletCount),
      compatibility: compat,
      freightSavingsPercent: null,
    };
    const startIdx = loadedPalletCount;
    setLoadedOrders(prev => [...prev, newOrder]);
    setLastAddedRange(prev => ({
      startIdx,
      count: palletCount,
      seq: (prev?.seq ?? 0) + 1,
    }));
    setBayFeedback({
      kind: 'approved',
      title: `${probe.name} (+${palletCount} plt)`,
      reason: compat.reasons[0] ?? 'Temperature zone, odor class & capacity verified.',
    });
    return true;
  }

  async function settleDrag(
    mode: 'accept' | 'reject' | 'cancel',
    originLeft: number,
    originTop: number,
    width: number,
    height: number,
    slotIndex: number,
  ) {
    if (reduced) {
      setDragSession(null);
      dropLockRef.current = false;
      return;
    }

    if (mode === 'accept') {
      const target = getTargetSlotScreen(slotIndex, width, height);
      if (target) {
        await Promise.all([
          animate(dragX, target.left, { duration: 0.25, ease: uiEase }).finished,
          animate(dragY, target.top, { duration: 0.25, ease: uiEase }).finished,
          animate(dragScale, 0.56, { duration: 0.25, ease: uiEase }).finished,
          animate(dragOpacity, 0, { duration: 0.24, ease: uiEase }).finished,
        ]);
      }
    } else if (mode === 'reject') {
      await Promise.all([
        animate(dragX, originLeft, { type: 'spring', stiffness: 420, damping: 26, mass: 0.85 }).finished,
        animate(dragY, originTop, { type: 'spring', stiffness: 420, damping: 26, mass: 0.85 }).finished,
        animate(dragScale, 1, { duration: 0.22, ease: uiEase }).finished,
      ]);
    } else {
      await Promise.all([
        animate(dragX, originLeft, { duration: 0.18, ease: uiEase }).finished,
        animate(dragY, originTop, { duration: 0.18, ease: uiEase }).finished,
        animate(dragScale, 1, { duration: 0.18, ease: uiEase }).finished,
      ]);
    }

    setDragSession(null);
    dropLockRef.current = false;
  }

  function cancelActiveGesture() {
    const g = gestureRef.current;
    if (!g || !g.active) return;
    g.active = false;
    gestureRef.current = null;
    if (g.el.hasPointerCapture(g.pointerId)) {
      g.el.releasePointerCapture(g.pointerId);
    }
    if (g.moved) {
      suppressClick.current = true;
      dropLockRef.current = true;
      void settleDrag('cancel', g.originLeft, g.originTop, g.width, g.height, loadedPalletCount);
    }
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && gestureRef.current?.active) {
        e.preventDefault();
        cancelActiveGesture();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function startDrag(e: PointerEvent<HTMLButtonElement>, probe: CargoProbe) {
    if (dropLockRef.current || !e.isPrimary || e.button !== 0 || gestureRef.current) return;
    suppressClick.current = false;
    const rect = e.currentTarget.getBoundingClientRect();
    gestureRef.current = {
      pointerId: e.pointerId,
      probe,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      originLeft: rect.left,
      originTop: rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
      active: true,
      overBay: false,
      el: e.currentTarget,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moveDrag(e: PointerEvent<HTMLButtonElement>) {
    const g = gestureRef.current;
    if (!g || !g.active || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (!g.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      g.moved = true;
      const overBay = isPointInProjectedBay(e.clientX, e.clientY);
      g.overBay = overBay;
      dragX.set(e.clientX - g.offsetX);
      dragY.set(e.clientY - g.offsetY);
      dragScale.set(1.04);
      dragOpacity.set(1);
      setDragSession({
        probe: g.probe,
        originLeft: g.originLeft,
        originTop: g.originTop,
        width: g.width,
        height: g.height,
        overBay,
        compat: evaluateCargo(g.probe),
      });
      return;
    }

    dragX.set(e.clientX - g.offsetX);
    dragY.set(e.clientY - g.offsetY);
    const overBay = isPointInProjectedBay(e.clientX, e.clientY);
    if (overBay !== g.overBay) {
      g.overBay = overBay;
      setDragSession(prev => (prev ? { ...prev, overBay } : null));
    }
  }

  function finishDrag(e: PointerEvent<HTMLButtonElement>, cancelled = false) {
    const g = gestureRef.current;
    if (!g || !g.active || g.pointerId !== e.pointerId) return;
    g.active = false;
    gestureRef.current = null;
    if (g.el.hasPointerCapture(e.pointerId)) {
      g.el.releasePointerCapture(e.pointerId);
    }

    if (!g.moved) return;
    suppressClick.current = true;
    dropLockRef.current = true;

    const droppedInBay = !cancelled && isPointInProjectedBay(e.clientX, e.clientY);
    if (!droppedInBay) {
      void settleDrag('cancel', g.originLeft, g.originTop, g.width, g.height, loadedPalletCount);
      return;
    }

    const slotStart = loadedPalletCount;
    const accepted = commitCargoLoad(g.probe);
    void settleDrag(
      accepted ? 'accept' : 'reject',
      g.originLeft,
      g.originTop,
      g.width,
      g.height,
      slotStart,
    );
  }

  const activeCompat = evaluateCargo(activeCargo);
  const previewCompat = dragSession?.overBay ? dragSession.compat : activeCompat;
  const previewToneOk = bayFeedback
    ? bayFeedback.kind === 'approved'
    : previewCompat.approved;
  const previewSlotsFor3D =
    dragSession?.overBay
      ? { startIdx: loadedPalletCount, count: palletCount, approved: dragSession.compat.approved }
      : null;

  const middayMid = Math.round((corridor.middayCarbonRange[0] + corridor.middayCarbonRange[1]) / 2);
  const peakMid = Math.round((corridor.eveningCarbonRange[0] + corridor.eveningCarbonRange[1]) / 2);

  const solarWindow = formatWindow(SURPLUS_WINDOW);
  const peakWindow = formatWindow(BASELINE_CHARGE_WINDOW);
  const chargeMetrics = {
    surplus: {
      value: middayMid,
      unit: 'g CO₂/kWh',
      windowLabel: solarWindow,
      status: 'Renewable surplus',
      chargeTone: 'clean' as const,
    },
    peak: {
      value: peakMid,
      unit: 'g CO₂/kWh',
      windowLabel: peakWindow,
      status: 'Peak deferred',
      chargeTone: 'blocked' as const,
    },
    overnight: {
      value: 0.1,
      unit: '% LFP drift',
      windowLabel: '04:00',
      status: 'LFP hold',
      chargeTone: 'ochre' as const,
    },
  }[chargeMode];

  const rulesMeta = [
    {
      title: 'Surplus window',
      metric: solarWindow,
      icon: Sun,
    },
    {
      title: 'Cargo compatibility',
      metric: '2–6 °C / −18 °C',
      icon: ScanLine,
    },
    {
      title: 'Freight emissions',
      metric: `${WTW_G_PER_TKM.fragmentedVan} → ${WTW_G_PER_TKM.consolidatedRigid} g/tkm`,
      icon: Truck,
    },
  ] as const;

  const wtwValue =
    consolidatedMode === 'consolidated' ? WTW_G_PER_TKM.consolidatedRigid : WTW_G_PER_TKM.fragmentedVan;
  const wtwReduction = Math.round(
    (1 - WTW_G_PER_TKM.consolidatedRigid / WTW_G_PER_TKM.fragmentedVan) * 100,
  );

  return (
    <section id="overview-rules" className="overview-section constraints-ambient-host" aria-labelledby="architecture-title">
      <LogisticsAmbientLayer variant="cargo" />
      <h2 id="architecture-title">Cooling, cargo and emissions</h2>

      <div className="rules-lab">
        <LayoutGroup id="core-rules-nav">
          <div className="rules-nav" role="tablist" aria-label="Core engineering constraints">
            {rulesMeta.map((rule, idx) => {
              const RuleIcon = rule.icon;
              const isSelected = activeRule === idx;
              return (
                <button
                  key={rule.title}
                  type="button"
                  role="tab"
                  id={`constraint-${idx}`}
                  aria-controls="constraint-panel"
                  tabIndex={isSelected ? 0 : -1}
                  onKeyDown={event => {
                    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
                    if (!keys.includes(event.key)) return;
                    event.preventDefault();
                    const count = rulesMeta.length;
                    const next = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1
                      : (idx + (event.key === 'ArrowLeft' ? -1 : 1) + count) % count;
                    setActiveRule(next);
                    document.getElementById(`constraint-${next}`)?.focus();
                  }}
                  aria-selected={isSelected}
                  className={isSelected ? 'rule-tab active' : 'rule-tab'}
                  onClick={() => setActiveRule(idx)}
                >
                  {isSelected && (
                    <motion.span
                      className="rule-tab-fill"
                      layoutId={reduced ? undefined : 'core-rule-active'}
                      aria-hidden="true"
                    />
                  )}
                  <span className="rule-tab-head">
                    <RuleIcon size={18} aria-hidden="true" />
                    <strong>{rule.title}</strong>
                  </span>
                  <span className="kvt-metric rule-tab-metric">{rule.metric}</span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>

        <div className="rules-stage" role="tabpanel" id="constraint-panel" aria-labelledby={`constraint-${activeRule}`}>
          <AnimatePresence mode="wait">
            {/* RULE 1: 3D SOLAR & WIND SHORE-POWER HUB */}
            {activeRule === 0 && (
              <motion.div
                key="rule-charging"
                className="rule-panel"
                initial={reduced ? false : { opacity: 0, y: 8, filter: 'blur(3px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, filter: 'blur(3px)' }}
                transition={{ duration: reduced ? 0 : 0.2, ease: uiEase }}
              >
                <div className="rule-scene">
                  <ColdChainScene
                    scene="depot-shorepower"
                    chargeTone={chargeMetrics.chargeTone}
                    ariaLabel="Interactive 3D solar and wind cold-storage shore-power hub"
                  />
                  <div className="charge-readout" role="status" aria-atomic="true">
                    <div>
                      <strong>{chargeMetrics.windowLabel}</strong>
                      <span className={chargeMetrics.chargeTone}>{chargeMetrics.status}</span>
                    </div>
                    <div>
                      <strong>{chargeMode === 'overnight' ? '<' : ''}{chargeMetrics.value}</strong>
                      <span>{chargeMetrics.unit}</span>
                    </div>
                  </div>
                  <span className="three-orbit-hint" aria-hidden="true"><Rotate3d size={13} /></span>
                </div>

                <div className="rule-controls">
                  <div className="rule-control-row charge-options" role="group" aria-label="Charging window mode">
                    <button
                      type="button"
                      className={chargeMode === 'surplus' ? 'rule-chip active' : 'rule-chip'}
                      aria-pressed={chargeMode === 'surplus'}
                      onClick={() => setChargeMode('surplus')}
                    >
                      <span>Solar</span><strong>{solarWindow}</strong>
                    </button>
                    <button
                      type="button"
                      className={chargeMode === 'peak' ? 'rule-chip active blocked' : 'rule-chip'}
                      aria-pressed={chargeMode === 'peak'}
                      onClick={() => setChargeMode('peak')}
                    >
                      <span>Peak</span><strong>{peakWindow}</strong>
                    </button>
                    <button
                      type="button"
                      className={chargeMode === 'overnight' ? 'rule-chip active' : 'rule-chip'}
                      aria-pressed={chargeMode === 'overnight'}
                      onClick={() => setChargeMode('overnight')}
                    >
                      <span>LFP hold</span><strong>04:00</strong>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}

            {/* RULE 2: 3D REEFER BAY CUTAWAY & 3D CARGO CRATE SCANNER */}
            {activeRule === 1 && (
              <motion.div
                key="rule-cargo"
                className="rule-panel"
                initial={reduced ? false : { opacity: 0, y: 8, filter: 'blur(3px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, filter: 'blur(3px)' }}
                transition={{ duration: reduced ? 0 : 0.2, ease: uiEase }}
              >
                <div
                  className="rule-scene rule-bay-scene"
                  data-drop={dragSession ? (dragSession.overBay ? 'over' : 'ready') : undefined}
                >
                  <div className="rule-bay-photo">
                    <img
                      src={(dragSession?.probe ?? activeCargo).photo.url}
                      alt={(dragSession?.probe ?? activeCargo).photo.alt}
                    />
                  </div>

                  <div ref={bay3dRef} className="rule-bay-3d">
                    {!webglFailed ? (
                      <ColdChainScene
                        scene="reefer-bay"
                        pallets={loadedPalletCount}
                        approved={loadedOrders.length > 0 ? true : previewToneOk}
                        doorsOpen={Boolean(dragSession?.overBay) || Boolean(lastAddedRange)}
                        previewSlots={previewSlotsFor3D}
                        lastAddedRange={lastAddedRange}
                        onBayProjection={handleBayProjection}
                        onWebglStatusChange={setWebglFailed}
                        ariaLabel="Interactive 3D 8-pallet refrigerated truck bay scanner"
                      />
                    ) : (
                      <div
                        ref={fallbackBayRef}
                        className="bay-fallback-grid"
                        aria-label="Fallback 8-pallet bay slots"
                      >
                        {Array.from({ length: palletLimit }, (_, idx) => {
                          const occupied = idx < loadedPalletCount;
                          const inPreview =
                            previewSlotsFor3D &&
                            idx >= previewSlotsFor3D.startIdx &&
                            idx < previewSlotsFor3D.startIdx + previewSlotsFor3D.count;
                          return (
                            <div
                              key={idx}
                              className={`bay-fallback-slot ${occupied ? 'occupied' : ''} ${
                                inPreview
                                  ? previewSlotsFor3D.approved
                                    ? 'preview-ok'
                                    : 'preview-blocked'
                                  : ''
                              }`}
                            >
                              <span className="kvt-metric">P{idx + 1}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="rule-scene-overlay" aria-live="polite">
                      <span
                        className={`rule-status-pill ${
                          dragSession?.overBay
                            ? dragSession.compat.approved
                              ? 'clean'
                              : 'blocked'
                            : bayFeedback
                              ? bayFeedback.kind === 'approved'
                                ? 'clean'
                                : 'blocked'
                              : 'clean'
                        }`}
                      >
                        {dragSession?.overBay ? (
                          dragSession.compat.approved ? (
                            <>
                              <ShieldCheck size={14} />
                              <span>Accept · +{palletCount} plt</span>
                            </>
                          ) : (
                            <>
                              <ShieldAlert size={14} />
                              <span>Blocked · {dragSession.compat.codes[0] ?? 'RULE'}</span>
                            </>
                          )
                        ) : bayFeedback ? (
                          bayFeedback.kind === 'approved' ? (
                            <>
                              <ShieldCheck size={14} />
                              <span>Loaded · {loadedPalletCount}/{palletLimit} plt</span>
                            </>
                          ) : (
                            <>
                              <ShieldAlert size={14} />
                              <span>Rejected · {bayFeedback.title}</span>
                            </>
                          )
                        ) : (
                          <>
                            <ShieldCheck size={14} />
                            <span>Bay ready · {remaining.pallets}/{palletLimit} free</span>
                          </>
                        )}
                      </span>
                      <span className="rule-status-pill">
                        <Snowflake size={13} aria-hidden="true" />
                        <span>
                          {(dragSession?.probe ?? activeCargo).tempLabel} · {(dragSession?.probe ?? activeCargo).odorLabel}
                        </span>
                      </span>
                    </div>
                    <span className="three-orbit-hint" aria-hidden="true"><Rotate3d size={13} /></span>
                  </div>
                </div>

                <div className="rule-controls">
                  <div className="cargo-instruction-row">
                    <div className="cargo-instruction" role="status" aria-live="polite">
                      {dragSession
                        ? dragSession.overBay
                          ? dragSession.compat.approved
                            ? `Release to load ${dragSession.probe.name} (${palletCount} plt)`
                            : dragSession.compat.reasons[0]
                          : 'Drop onto the 3D truck bay — Escape cancels'
                        : bayFeedback
                          ? bayFeedback.reason
                          : `Drag a cargo card into the 3D bay or tap/Enter to load (${remaining.pallets} of ${palletLimit} plt free).`}
                    </div>
                    {loadedOrders.length > 0 && (
                      <div className="loaded-bay-chips">
                        {loadedOrders.map(order => (
                          <span key={order.id} className="loaded-bay-chip">
                            <span>{order.cargoName} ({order.pallets}p)</span>
                            <button
                              type="button"
                              aria-label={`Remove ${order.cargoName} from bay`}
                              onClick={() => {
                                setLoadedOrders(prev => prev.filter(o => o.id !== order.id));
                                setBayFeedback(null);
                              }}
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                        <button
                          type="button"
                          className="loaded-bay-reset"
                          onClick={() => {
                            setLoadedOrders([]);
                            setLastAddedRange(null);
                            setBayFeedback(null);
                          }}
                        >
                          <RotateCcw size={12} />
                          <span>Reset</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="rule-cargo-bar">
                    <div className="rule-control-row" role="group" aria-label="Test 3D cargo crate">
                      {cargoProbes.map(probe => {
                        const isDraggingThis = dragSession?.probe.id === probe.id;
                        const compat = evaluateCargo(probe);
                        return (
                          <div key={probe.id} className="cargo-card-slot">
                            {isDraggingThis && <div className="cargo-slot-placeholder" aria-hidden="true" />}
                            <button
                              ref={el => { slotRefs.current[probe.id] = el; }}
                              type="button"
                              className={
                                activeCargo.id === probe.id
                                  ? compat.approved
                                    ? 'rule-cargo-btn active'
                                    : 'rule-cargo-btn active blocked'
                                  : 'rule-cargo-btn'
                              }
                              style={isDraggingThis ? { visibility: 'hidden', pointerEvents: 'none' } : undefined}
                              aria-pressed={activeCargo.id === probe.id}
                              onPointerDown={e => startDrag(e, probe)}
                              onPointerMove={moveDrag}
                              onPointerUp={e => finishDrag(e, false)}
                              onPointerCancel={e => finishDrag(e, true)}
                              onLostPointerCapture={e => finishDrag(e, true)}
                              onClick={() => {
                                if (suppressClick.current) {
                                  suppressClick.current = false;
                                  return;
                                }
                                commitCargoLoad(probe);
                              }}
                            >
                              <GripVertical size={14} aria-hidden="true" />
                              <img draggable={false} src={probe.photo.url} alt="" />
                              <span>
                                <strong>{probe.name}</strong>
                                <small className="kvt-metric">{probe.tempLabel}</small>
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rule-pallet-stepper" aria-label="Adjust pallet count">
                      <span className="kvt-metric">Try plt</span>
                      <button
                        type="button"
                        onClick={() => setPalletCount(prev => Math.max(1, prev - 1))}
                        aria-label="Decrease pallets"
                      >
                        <Minus size={14} />
                      </button>
                      <strong className="kvt-metric">{palletCount}</strong>
                      <button
                        type="button"
                        onClick={() => setPalletCount(prev => Math.min(palletLimit + 1, prev + 1))}
                        aria-label="Increase pallets"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                </div>

                {dragSession && (
                  <motion.div
                    className={`rule-cargo-btn is-floating ${
                      dragSession.overBay
                        ? dragSession.compat.approved
                          ? 'active'
                          : 'active blocked'
                        : ''
                    }`}
                    style={{
                      x: dragX,
                      y: dragY,
                      scale: dragScale,
                      opacity: dragOpacity,
                      width: dragSession.width,
                      height: dragSession.height,
                    }}
                    aria-hidden="true"
                  >
                    <GripVertical size={14} />
                    <img draggable={false} src={dragSession.probe.photo.url} alt="" />
                    <span>
                      <strong>{dragSession.probe.name}</strong>
                      <small className="kvt-metric">
                        {dragSession.overBay
                          ? dragSession.compat.approved
                            ? `Fits · +${palletCount}p`
                            : dragSession.compat.codes[0] ?? 'Blocked'
                          : dragSession.probe.tempLabel}
                      </small>
                    </span>
                  </motion.div>
                )}
              </motion.div>
            )}

            {/* RULE 3: REAL 3D MOVING HIGHWAY CONVOY (1 e-TRU RIG vs 4 VANS) */}
            {activeRule === 2 && (
              <motion.div
                key="rule-wtw"
                className="rule-panel"
                initial={reduced ? false : { opacity: 0, y: 8, filter: 'blur(3px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, filter: 'blur(3px)' }}
                transition={{ duration: reduced ? 0 : 0.2, ease: uiEase }}
              >
                <div className="rule-scene">
                  <ColdChainScene
                    scene="highway-convoy"
                    consolidated={consolidatedMode === 'consolidated'}
                    ariaLabel="Interactive 3D highway fleet comparison: consolidated e-TRU rig vs 4 vans"
                  />
                  <div className="rule-scene-overlay">
                    <span className={`rule-status-pill ${consolidatedMode === 'consolidated' ? 'clean' : 'blocked'}`}>
                      <Truck size={14} />
                      <span>
                        {consolidatedMode === 'consolidated'
                          ? `1 e-TRU rig · −${wtwReduction}%`
                          : '4 diesel vans'}
                      </span>
                    </span>
                    <div className="rule-big-counter">
                      <strong className="kvt-metric">
                        <AnimatedCounter value={wtwValue} />
                      </strong>
                      <span>g/tkm</span>
                    </div>
                  </div>
                  <span className="three-orbit-hint" aria-hidden="true"><Rotate3d size={13} /></span>
                </div>

                <div className="rule-controls">
                  <div className="rule-wtw-footer">
                    <div className="rule-control-row" role="group" aria-label="3D fleet mode">
                      <button
                        type="button"
                        className={consolidatedMode === 'consolidated' ? 'rule-chip active' : 'rule-chip'}
                        onClick={() => setConsolidatedMode('consolidated')}
                      >
                        1 e-TRU Rig · 191 g/tkm
                      </button>
                      <button
                        type="button"
                        className={consolidatedMode === 'fragmented' ? 'rule-chip active blocked' : 'rule-chip'}
                        onClick={() => setConsolidatedMode('fragmented')}
                      >
                        4 Vans · 842 g/tkm
                      </button>
                    </div>

                    <div className="wtw-mini-meter" aria-hidden="true">
                      <motion.span
                        className={
                          consolidatedMode === 'consolidated' ? 'wtw-bar-fill clean' : 'wtw-bar-fill peak'
                        }
                        animate={{ width: `${(wtwValue / 900) * 100}%` }}
                        transition={reduced ? { duration: 0 } : uiSpring}
                      />
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
