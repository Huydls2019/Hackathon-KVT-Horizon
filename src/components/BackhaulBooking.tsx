import { useEffect, useRef, useState } from 'react';
import type { FormEvent, PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, Check, ChevronDown, CircleAlert, Clock3, Fan, GripVertical, Package, Plus, ScanLine, Search, ShieldCheck, Snowflake, Trash2, Truck, X } from 'lucide-react';
import { checkCompatibility, createOrder, deleteOrder, getRemainingCapacity, runCompatibilityCase } from '../services/api';
import type { ShipmentOrder, ShipmentInput, CompatibilityResult, Corridor, PhotoReference, SimulationMode, BonusPickup } from '../types/kvt';
import { ImageUploadField, SamplePhoto } from './ImageUploadField';
import { ColdChainScene } from './scenes/ColdChainScene';
import { uiEase, uiEaseDrawer, uiSpring } from './motionStyle';
import { COMPATIBILITY_CASES, ODOR_LABELS } from '../mocks/corridorData';
import { estimateLoadingMinutes, getRoadRoute } from './routeScenario';

const zoneLabels = { chilled: '2–6 °C', frozen: '−18 °C' } as const;
const formatKg = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

type BayLoad = { weight: number; pallets: number; remaining: ReturnType<typeof getRemainingCapacity>; compatibility: CompatibilityResult };
type Candidate = BayLoad & { id: string; label: string; detail: string; photo?: PhotoReference };
type PointerCargo = { candidate: Candidate; id: number; startX: number; startY: number; moved: boolean };
type TestCase = typeof COMPATIBILITY_CASES[number];

function CargoBay({ truck, remaining, requested, pallets, compatible, scanning, over, matched }: {
  truck: Corridor['truck'];
  remaining: ReturnType<typeof getRemainingCapacity>;
  requested: number;
  pallets: number;
  compatible: boolean;
  scanning: boolean;
  over: boolean;
  matched: boolean;
}) {
  const reduced = useReducedMotion();
  const booked = truck.maxPayloadKg - remaining.kg;
  const occupiedPallets = truck.maxPallets - remaining.pallets;
  const proposed = Number.isFinite(requested) ? Math.min(Math.max(requested, 0), remaining.kg) : 0;
  const fill = (kg: number) => kg / truck.maxPayloadKg * 100 + '%';

  return <div className={over ? 'cargo-bay drop-over' : 'cargo-bay'}>
    {matched && !reduced && <motion.i className="cargo-match-ripple" initial={{ opacity: .58, scale: .98 }} animate={{ opacity: 0, scale: 1.03 }} transition={{ duration: .5 }} aria-hidden="true" />}
    <div className="cargo-bay-head">
      <span><Truck size={15} /> 3D Reefer Bay · {truck.maxPallets} pallets</span>
      <strong>{formatKg.format(remaining.kg)} <small>kg free</small></strong>
    </div>
    <div className="cargo-3d-bay">
      <ColdChainScene
        scene="reefer-bay"
        className="tab3-three-stage"
        pallets={Math.min(9, occupiedPallets + pallets)}
        approved={compatible}
        doorsOpen={over || scanning}
        ariaLabel="Interactive 3D 8-pallet refrigerated cargo bay"
      />
    </div>
    <div className="cargo-vehicle cutaway" aria-hidden="true">
      <div className="cargo-cab">
        <Truck size={22} />
        <span className="cab-tru-fan"><Fan size={13} className={reduced ? '' : 'fan-spin'} /></span>
      </div>
      <div className="cargo-compartment">
        <div className="cargo-grid" style={{ gridTemplateColumns: 'repeat(' + truck.maxPallets + ', minmax(0, 1fr))' }}>
          {Array.from({ length: truck.maxPallets }, (_, index) => {
            const occupied = index < occupiedPallets;
            const pending = index < occupiedPallets + pallets;
            const accepted = occupied || (pending && compatible && matched);
            const cls = occupied ? 'occupied' : pending ? (compatible ? matched ? 'occupied' : 'proposed' : 'conflict') : '';
            return <div key={index}>
              <motion.i className={cls}
                initial={false} animate={{ scale: accepted ? 1 : pending ? .86 : .93 }}
                transition={reduced ? { duration: 0 } : { ...uiSpring, delay: matched && pending && !occupied ? (index - occupiedPallets) * .04 : 0 }}>
                <Package size={15} strokeWidth={1.6} />
                <span>{String(index + 1).padStart(2, '0')}</span>
              </motion.i>
            </div>;
          })}
        </div>
        {scanning && <div className="scan-beam" />}
      </div>
      <div className={over ? 'cargo-doors open' : 'cargo-doors'}><i /><i /></div>
    </div>
    <div className="cargo-weight-track" aria-hidden="true">
      <div className="cargo-fill booked" style={{ transform: `scaleX(${Math.min(1, booked / truck.maxPayloadKg)})` }} />
      {proposed > 0 && (
        <motion.div
          className={compatible ? (matched ? 'cargo-fill booked' : 'cargo-fill proposed') : 'cargo-fill proposed conflict'}
          style={{ left: fill(booked) }}
          initial={false}
          animate={{ scaleX: Math.min(1, proposed / truck.maxPayloadKg) }}
          transition={reduced ? { duration: 0 } : uiSpring}
        />
      )}
    </div>
    <div className="cargo-bay-key">
      <span><i />{formatKg.format(booked)} kg</span>
      {requested > 0 && <span><i className={compatible ? 'requested' : 'conflict'} />+{formatKg.format(requested)} kg</span>}
      <span>{remaining.pallets}/{truck.maxPallets} free</span>
    </div>
    <div className="cargo-bay-specs">
      <span className="pill muted kvt-metric"><Snowflake size={12} /> {zoneLabels[truck.temperatureZone]}</span>
      <span className="pill muted kvt-metric"><ShieldCheck size={12} /> {ODOR_LABELS[truck.previousLoad]}</span>
    </div>
  </div>;
}

export function BackhaulBooking({ corridor, orders, bonusPickups, mode, busy, onSaved, washTicketConfirmed, presenting }: {
  corridor: Corridor;
  orders: ShipmentOrder[];
  bonusPickups: BonusPickup[];
  mode: SimulationMode;
  busy: boolean;
  onSaved: () => Promise<void>;
  presenting: boolean;
  washTicketConfirmed: boolean;
}) {
  const [name, setName] = useState('');
  const [zone, setZone] = useState<ShipmentInput['temperatureZone']>('chilled');
  const [odor, setOdor] = useState<ShipmentInput['odorClass']>('neutral');
  const [weight, setWeight] = useState('');
  const [pallets, setPallets] = useState('1');
  const [packaging, setPackaging] = useState('');
  const [sensitivity, setSensitivity] = useState<ShipmentInput['doorSensitivity']>('medium');
  const [pickupId, setPickupId] = useState(corridor.pickupAreas[0].id);
  const [photo, setPhoto] = useState<PhotoReference>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submission, setSubmission] = useState<ShipmentOrder>();
  const [testResult, setTestResult] = useState<Candidate>();
  const [dragged, setDragged] = useState<Candidate>();
  const [over, setOver] = useState(false);
  const bayRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const pointerCargo = useRef<PointerCargo | null>(null);
  const lastPointerDrop = useRef(0);
  const working = useRef(false);
  const [scanVisible, setScanVisible] = useState(false);
  const scanEnd = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(scanEnd.current), []);

  // Keep the beam visible without locking normal input while the animation plays.
  function showScan(duration: number) {
    window.clearTimeout(scanEnd.current);
    if (reduced || presenting) return;
    setScanVisible(true);
    scanEnd.current = window.setTimeout(() => setScanVisible(false), duration);
  }
  const ghostX = useMotionValue(0);
  const ghostY = useMotionValue(0);
  const [ghostCard, setGhostCard] = useState<{ label: string; photo?: PhotoReference }>();
  const [scanningCandidate, setScanningCandidate] = useState<Candidate>();
  const [error, setError] = useState('');
  const reduced = useReducedMotion();
  const [filter, setFilter] = useState<'all' | 'approved' | 'blocked' | 'outbound'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<'default' | 'weight' | 'status'>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string>();
  const [deleteError, setDeleteError] = useState('');
  const [deleteNotice, setDeleteNotice] = useState('');
  const [pickupRoute, setPickupRoute] = useState<{ distanceKm: number; durationMinutes: number }>();
  const [pickupRouteError, setPickupRouteError] = useState('');
  const pickupOptions = [...corridor.pickupAreas, ...bonusPickups];
  const pickup = pickupOptions.find(area => area.id === pickupId) ?? pickupOptions[0];
  const input: ShipmentInput = { corridorId: corridor.id, cargoName: name, direction: 'backhaul', temperatureZone: zone, odorClass: odor, weightKg: Number(weight), pallets: Number(pallets), packaging: packaging.trim(), doorSensitivity: sensitivity, pickup, destination: corridor.depot, photo };
  const estimateReady = Number(weight) > 0 && Number.isInteger(Number(pallets)) && Number(pallets) > 0 && Boolean(packaging.trim());
  const estimatedLoadingMinutes = estimateReady ? estimateLoadingMinutes({ weightKg: Number(weight), pallets: Number(pallets), packaging }) : undefined;
  useEffect(() => {
    const controller = new AbortController();
    setPickupRoute(undefined);
    setPickupRouteError('');
    void getRoadRoute([pickup.coordinates, corridor.depot.coordinates], controller.signal)
      .then(route => setPickupRoute({ distanceKm: route.distanceKm, durationMinutes: route.durationMinutes }))
      .catch(cause => {
        if (!controller.signal.aborted) setPickupRouteError(cause instanceof Error ? cause.message : 'Road route unavailable.');
      });
    return () => controller.abort();
  }, [corridor.depot.coordinates, pickup.coordinates]);
  const preview = checkCompatibility(input, orders, { washTicketConfirmed });
  const approvedCount = orders.filter(order => order.direction === 'backhaul' && order.compatibility.approved).length;
  const remaining = getRemainingCapacity(corridor.id, orders);
  const statusRank = (order: ShipmentOrder) => (order.direction === 'outbound' ? 1 : order.compatibility.approved ? 2 : 0);
  const needle = searchQuery.trim().toLowerCase();
  const filteredOrders = orders.filter(order => {
    const matchesFilter = filter === 'all' || (filter === 'outbound' ? order.direction === 'outbound' : order.direction === 'backhaul' && order.compatibility.approved === (filter === 'approved'));
    if (!matchesFilter) return false;
    if (!needle) return true;
    return `${order.id} ${order.cargoName} ${ODOR_LABELS[order.odorClass]} ${zoneLabels[order.temperatureZone]} ${order.pickup.name}`.toLowerCase().includes(needle);
  });
  const displayed = (sortKey === 'default'
    ? filteredOrders.slice().reverse()
    : filteredOrders.slice().sort((a, b) => {
        const delta = sortKey === 'weight' ? a.weightKg - b.weightKg : statusRank(a) - statusRank(b);
        return sortDir === 'asc' ? delta : -delta;
      }));

  function toggleSort(key: 'weight' | 'status') {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir('desc');
    } else if (sortDir === 'desc') {
      setSortDir('asc');
    } else {
      setSortKey('default');
    }
  }
  const verdict = testResult ?? (submission && { id: submission.id, compatibility: submission.compatibility, detail: `${submission.cargoName} · ${submission.compatibility.reasons[0]}` });
  const awaitingWeight = weight === '' || pallets === '';

  const bayCandidate = (over ? dragged : undefined) ?? scanningCandidate ?? testResult;
  const bayWeight = bayCandidate?.weight ?? input.weightKg;
  const bayPallets = bayCandidate?.pallets ?? (input.weightKg > 0 ? input.pallets : 0);

  useEffect(() => {
    if (!drawerOpen) return;
    const onEsc = (event: KeyboardEvent) => { if (event.key === 'Escape') setDrawerOpen(false); };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [drawerOpen]);

  function forOrder(order: ShipmentOrder): Candidate {
    const companions = orders.filter(item => item.id !== order.id);
    const compatibility = checkCompatibility({ ...order, direction: 'backhaul' }, companions, { washTicketConfirmed });
    return {
      id: order.id, label: order.cargoName, photo: order.photo, compatibility, weight: order.weightKg, pallets: order.pallets,
      remaining: getRemainingCapacity(corridor.id, companions),
      detail: [order.cargoName, compatibility.reasons[0]].filter(Boolean).join(' · '),
    };
  }

  function forPreset(testCase: TestCase): Candidate {
    const result = runCompatibilityCase(testCase);
    const candidate = result.records.find(order => order.id === testCase.candidateId)!;
    const companions = result.records.filter(order => order.id !== candidate.id);
    return {
      id: testCase.id, label: testCase.label, photo: candidate.photo, compatibility: result.compatibility, weight: candidate.weightKg, pallets: candidate.pallets,
      remaining: getRemainingCapacity(corridor.id, companions, candidate.direction),
      detail: `${testCase.orderIds.join(' + ')} · ${formatKg.format(result.weightKg)} kg · ${result.pallets} plts · ${result.compatibility.reasons[0] ?? ''}`,
    };
  }

  async function scan(candidate: Candidate) {
    if (working.current || busy || uploading) return;
    working.current = true;
    showScan(420);
    setSaving(true); setTestResult(undefined); setSubmission(undefined); setError(''); setScanningCandidate(candidate);
    try {
      if (presenting && !reduced) await new Promise<void>(resolve => window.setTimeout(resolve, 420));
      setTestResult(candidate);
    } finally { working.current = false; setSaving(false); setScanningCandidate(undefined); }
  }

  function beginPointer(event: PointerEvent<HTMLElement>, candidate: Candidate) {
    if (event.button !== 0 || !event.isPrimary || working.current || busy || uploading) return;
    pointerCargo.current = { candidate, id: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
    ghostX.set(Math.min(event.clientX + 12, window.innerWidth - 220));
    ghostY.set(event.clientY - 22);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function isOver(target: HTMLDivElement | null, x: number, y: number) {
    const box = target?.getBoundingClientRect();
    return !!box && x > box.left && x < box.right && y > box.top && y < box.bottom;
  }

  function overBay(x: number, y: number) {
    return isOver(bayRef.current, x, y) || isOver(dockRef.current, x, y);
  }

  function followPointer(event: PointerEvent) {
    const drag = pointerCargo.current;
    if (!drag || drag.id !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!drag.moved) {
      if (Math.hypot(x - drag.startX, y - drag.startY) < 6) return;
      drag.moved = true;
      setDragged(drag.candidate);
      setGhostCard({ label: drag.candidate.label, photo: drag.candidate.photo });
    }
    ghostX.set(Math.min(x + 12, window.innerWidth - Math.min(230, window.innerWidth * .44) - 4));
    ghostY.set(y - 22);
    setOver(overBay(x, y));
    if (y < 95) window.scrollBy(0, -18);
    else if (y > window.innerHeight - 58) window.scrollBy(0, 18);
  }

  function finishPointer(event: PointerEvent) {
    const drag = pointerCargo.current;
    if (!drag || drag.id !== event.pointerId) return;
    pointerCargo.current = null;
    setGhostCard(undefined);
    setOver(false);
    setDragged(undefined);
    if (!drag.moved) return;
    lastPointerDrop.current = performance.now();
    if (event.type === 'pointerup' && overBay(event.clientX, event.clientY)) {
      void scan(drag.candidate);
      if (isOver(dockRef.current, event.clientX, event.clientY)) {
        bayRef.current?.scrollIntoView({ block: 'center', behavior: reduced ? 'instant' : 'smooth' });
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working.current || busy || uploading) return;
    working.current = true;
    showScan(600);
    setSaving(true); setSubmission(undefined); setTestResult(undefined); setError('');
    try {
      const [saved] = await Promise.all([
        createOrder(input),
        presenting && !reduced ? new Promise<void>(resolve => window.setTimeout(resolve, 600)) : undefined,
      ]);
      setFilter('all');
      setSubmission(saved);
      setDrawerOpen(false);
      await onSaved().catch(() => {});
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not submit the booking.'); }
    finally { working.current = false; setSaving(false); }
  }

  async function removeOrder(order: ShipmentOrder) {
    if (order.direction !== 'backhaul' || deletingOrderId) return;
    if (!window.confirm(`Delete “${order.cargoName}” from this demo manifest?`)) return;
    setDeletingOrderId(order.id);
    setDeleteError('');
    setDeleteNotice('');
    try {
      await deleteOrder(corridor.id, order.id);
      setExpandedOrderId(current => current === order.id ? null : current);
      setSubmission(current => current?.id === order.id ? undefined : current);
      setTestResult(undefined);
      await onSaved();
      setDeleteNotice(`${order.cargoName} deleted.`);
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : 'Could not delete this order.');
    } finally {
      setDeletingOrderId(undefined);
    }
  }

  const presetCandidates = COMPATIBILITY_CASES.filter(testCase => testCase.corridorId === corridor.id).map(testCase => ({ testCase, candidate: forPreset(testCase) }));

  return <>
    <div className="booking-layout" onPointerMove={followPointer} onPointerUp={finishPointer} onPointerCancel={finishPointer} onLostPointerCapture={finishPointer}>
      {ghostCard && createPortal(<>
        <div ref={dockRef} className={over ? 'cargo-touch-dock active' : 'cargo-touch-dock'} aria-hidden="true"><Truck size={17} />Drop into cargo bay</div>
        <motion.div className="cargo-pointer-preview" style={{ x: ghostX, y: ghostY, left: 0, top: 0 }}
          initial={reduced ? false : { rotate: -3, scale: .96 }} animate={{ rotate: reduced ? 0 : -3, scale: 1 }} transition={uiSpring} aria-hidden="true">
          {ghostCard.photo && <SamplePhoto photo={ghostCard.photo} className="ghost-thumb" />}
          <span>{ghostCard.label}</span>
        </motion.div>
      </>, document.body)}

      <section className="panel booking-form">
        <div className="panel-top">
          <h2>Cargo sandbox</h2>
          <span className="pill muted kvt-metric">{washTicketConfirmed ? 'Wash-ticket OK' : 'Wash-ticket pending'}</span>
        </div>
        <div ref={bayRef} className="cargo-drop" aria-label="Cargo bay drop zone">
          <CargoBay truck={corridor.truck} remaining={bayCandidate?.remaining ?? remaining} requested={bayWeight} pallets={bayPallets}
            compatible={bayCandidate?.compatibility.approved ?? preview.approved} scanning={saving || scanVisible} over={over} matched={!!testResult?.compatibility.approved && !over} />
        </div>

        <div className="compatibility-presets">
          <div className="sample-buttons" role="group" aria-label="Compatibility tests">
            {presetCandidates.map(({ testCase, candidate }) => <button key={testCase.id} type="button"
              className="pointer-drag-source preset-tile"
              disabled={saving || busy || uploading}
              onPointerDown={event => beginPointer(event, candidate)}
              onClick={event => { if (!event.detail || performance.now() - lastPointerDrop.current > 300) void scan(candidate); }}>
              <GripVertical size={13} aria-hidden="true" />
              {candidate.photo && <SamplePhoto photo={candidate.photo} className="sample-thumb" />}
              <span>{testCase.label}</span>
            </button>)}
          </div>
        </div>

        {(saving || verdict) && (
          <div className="sandbox-verdict-box">
            <AnimatePresence mode="wait" initial={false}>
              {verdict ? <motion.div key={verdict.id} className={`booking-verdict ${verdict.compatibility.approved ? 'approved' : 'blocked'}`} role="status"
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, x: verdict.compatibility.approved ? 0 : [0, -7, 4, -2, 0] }}
                exit={{ opacity: reduced ? 1 : 0, transition: { duration: reduced ? 0 : .12 } }} transition={{ duration: reduced ? 0 : .26 }}>
                {verdict.compatibility.approved ? <Check size={16} /> : <X size={16} />}
                <div><strong>{verdict.compatibility.status}</strong><small>{verdict.detail}</small></div>
              </motion.div> : <div key="idle" className="notice scan-active" aria-live="polite">
                <ScanLine size={18} />
                <div><strong>Scanning cargo rules…</strong></div>
              </div>}
            </AnimatePresence>
          </div>
        )}
      </section>

      <section className="panel order-panel" aria-label="Corridor order manifest">
        <div className="panel-top">
          <div className="inline-title">
            <h2>Dispatch manifest</h2>
            <span className="pill green kvt-metric">{approvedCount} matched</span>
          </div>
          <button type="button" className="button primary compact-btn" onClick={() => setDrawerOpen(true)}>
            <Plus size={15} /> Custom Load
          </button>
        </div>
        <div className="order-filters-bar">
          <LayoutGroup id="order-filters">
            <div className="segment-control order-filters" role="group" aria-label="Order filter">
              {(['all', 'approved', 'blocked', 'outbound'] as const).map(key => <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {filter === key && <motion.span className="active-segment" layoutId={reduced ? undefined : 'order-filters'} />}
                <span className="segment-label">{key[0].toUpperCase() + key.slice(1)}{key === 'blocked' && ` (${orders.filter(order => !order.compatibility.approved).length})`}</span>
              </button>)}
            </div>
          </LayoutGroup>
          <div className="manifest-search-wrap">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              className="manifest-search-input"
              aria-label="Search manifest orders"
              placeholder="Search cargo, ID…"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button type="button" className="manifest-search-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
                <X size={12} />
              </button>
            )}
          </div>
          {mode === 'baseline' && <span className="pill orange kvt-metric">Baseline</span>}
        </div>
        <div className="manifest-head-row kvt-metric" role="row">
          <span aria-hidden="true" />
          <span>MANIFEST</span>
          <button type="button" className="manifest-sort-btn" onClick={() => toggleSort('weight')} aria-label="Sort by weight">
            LOAD {sortKey === 'weight' ? (sortDir === 'desc' ? <ArrowDown size={11} /> : <ArrowUp size={11} />) : <ArrowUpDown size={11} />}
          </button>
          <button type="button" className="manifest-sort-btn align-end" onClick={() => toggleSort('status')} aria-label="Sort by status">
            STATUS {sortKey === 'status' ? (sortDir === 'desc' ? <ArrowDown size={11} /> : <ArrowUp size={11} />) : <ArrowUpDown size={11} />}
          </button>
        </div>
        {deleteError && <div className="notice danger" role="alert">{deleteError}</div>}
        {deleteNotice && <div className="notice success" role="status">{deleteNotice}</div>}
        <div className="order-list"><AnimatePresence initial={false} mode="popLayout">
          {displayed.map(order => {
            const isExpanded = expandedOrderId === order.id;
            const statusClass = order.direction === 'outbound' ? 'is-outbound' : order.compatibility.approved ? 'is-approved' : 'is-blocked';
            const statusText = order.direction === 'outbound' ? 'Outbound' : order.compatibility.approved ? 'Approved' : 'Blocked';
            return (
              <motion.article
                key={order.id}
                className={`manifest-row-wrap ${statusClass}${submission?.id === order.id ? ' recent-order' : ''}${isExpanded ? ' is-expanded' : ''}`}
                layout={reduced ? false : 'position'}
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : -4, transition: { duration: reduced ? 0 : 0.13 } }}
                transition={{ duration: reduced ? 0 : 0.2, ease: uiEase }}
              >
                <div
                  className="manifest-row pointer-drag-source"
                  onPointerDown={event => { if (!(event.target as HTMLElement).closest('button')) beginPointer(event, forOrder(order)); }}
                >
                  <span className="cargo-pointer-handle" title="Drag into cargo bay" aria-hidden="true"><GripVertical size={14} /></span>
                  <button
                    type="button"
                    className="manifest-main-btn"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedOrderId(prev => (prev === order.id ? null : order.id))}
                  >
                    <SamplePhoto photo={order.photo} className="manifest-thumb" />
                    <span className="manifest-copy">
                      <span className="manifest-title-line">
                        <strong>{order.cargoName}</strong>
                        <span className="manifest-id kvt-metric">{order.id}</span>
                      </span>
                      <span className="manifest-spec kvt-metric">{zoneLabels[order.temperatureZone]} · {ODOR_LABELS[order.odorClass]}</span>
                    </span>
                    <ChevronDown size={13} className="manifest-chevron" aria-hidden="true" />
                  </button>
                  <div className="manifest-load kvt-metric">
                    <strong>{formatKg.format(order.weightKg)} kg</strong>
                    <small>{order.pallets} plt</small>
                  </div>
                  <div className="manifest-status">
                    <span className={`manifest-state-tag ${statusClass}`}>
                      <i aria-hidden="true" />
                      {statusText}
                      {order.freightSavingsPercent !== null && <small className="kvt-metric">−{order.freightSavingsPercent}%</small>}
                    </span>
                    <button type="button" className="order-check" aria-label={'Check ' + order.cargoName} disabled={saving || busy || uploading} onClick={() => { void scan(forOrder(order)); }}>Check</button>
                    {order.direction === 'backhaul' && <button type="button" className="order-delete" aria-label={'Delete ' + order.cargoName} title="Delete backhaul order" disabled={saving || busy || uploading || Boolean(deletingOrderId)} onClick={() => { void removeOrder(order); }}><Trash2 size={13} />{deletingOrderId === order.id ? 'Deleting…' : 'Delete'}</button>}
                  </div>
                </div>
                {isExpanded && (
                  <div className="manifest-drawer">
                    <div className="manifest-drawer-grid kvt-metric">
                      <span><small>Pickup</small>{order.pickup.name}</span>
                      <span><small>Packaging</small>{order.packaging || 'Standard crate'}</span>
                      <span><small>Door sensitivity</small>{order.doorSensitivity}</span>
                      <span><small>Rule verdict</small>{order.compatibility.reasons[0] ?? statusText}</span>
                    </div>
                  </div>
                )}
              </motion.article>
            );
          })}
          {!displayed.length && <motion.div key="empty" className="empty-state" initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: reduced ? 1 : 0 }} transition={{ duration: reduced ? 0 : 0.13 }}><Package size={22} /><p>{needle ? `No orders match “${searchQuery}”.` : 'No orders.'}</p></motion.div>}
        </AnimatePresence></div>
      </section>
    </div>

    {createPortal(<AnimatePresence>
      {drawerOpen && <>
        <motion.div className="drawer-scrim" initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .18 }} onClick={() => setDrawerOpen(false)} />
        <motion.aside className="custom-load-drawer" role="dialog" aria-modal="true" aria-label="Custom backhaul load"
          initial={reduced ? false : { x: '100%' }} animate={{ x: 0, transition: { ease: uiEaseDrawer, duration: reduced ? 0 : 0.3 } }} exit={reduced ? { opacity: 0 } : { x: '100%', transition: { ease: uiEase, duration: 0.18 } }}>
          <div className="panel-top">
            <h2>Custom backhaul load</h2>
            <button type="button" className="icon-button" aria-label="Close custom load drawer" onClick={() => setDrawerOpen(false)}><X size={17} /></button>
          </div>
          <form onSubmit={submit} className="order-form drawer-form">
            <fieldset className="form-grid booking-fields" disabled={saving}>
              <label>Cargo name<input required maxLength={90} placeholder="e.g. Fresh milk" value={name} onChange={event => setName(event.target.value)} /></label>
              <label>Pickup<select value={pickupId} onChange={event => setPickupId(event.target.value)}>{pickupOptions.map(area => <option key={area.id} value={area.id}>{area.name}{'corridorId' in area ? ' · Bonus pickup' : ''}</option>)}</select></label>
              <label>Temp zone<select value={zone} onChange={event => setZone(event.target.value as typeof zone)}><option value="chilled">Chilled 2–6 °C</option><option value="frozen">Frozen −18 °C</option></select></label>
              <label>Odor class<select value={odor} onChange={event => setOdor(event.target.value as typeof odor)}><option value="neutral">{ODOR_LABELS.neutral}</option><option value="strong">{ODOR_LABELS.strong}</option></select></label>
              <label>Weight (kg)<input required type="number" min="0.1" step="0.1" value={weight} onChange={event => setWeight(event.target.value)} /></label>
              <label>Door sensitivity<select value={sensitivity} onChange={event => setSensitivity(event.target.value as typeof sensitivity)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
              <label>Pallets<input required type="number" min="1" step="1" value={pallets} onChange={event => setPallets(event.target.value)} /></label>
              <label>Packaging<input required maxLength={90} value={packaging} onChange={event => setPackaging(event.target.value)} /></label>
              <div className="booking-photo-field">
                <ImageUploadField label="Cargo photo" photo={photo} samples={[]} onChange={setPhoto} onBusyChange={setUploading} />
              </div>
            </fieldset>
            <div className={`notice ${awaitingWeight ? 'scan-active' : preview.approved ? 'success' : 'danger'}`} aria-live="polite">
              {!awaitingWeight && preview.approved ? <Check size={17} /> : <CircleAlert size={17} />}
              <div><strong>{awaitingWeight ? 'Enter weight & pallets' : preview.approved ? 'Compatible load' : 'Blocked load'}</strong>{!awaitingWeight && <small>{preview.reasons[0]}</small>}</div>
            </div>
            <div className="notice scan-active" aria-live="polite">
              <Clock3 size={16} />
              <div><strong>Simulation estimates</strong><small>
                {pickupRoute ? `${pickupRoute.distanceKm.toFixed(1)} road km · about ${Math.round(pickupRoute.durationMinutes)} min pickup → depot` : pickupRouteError || 'Loading road route…'}
                {estimatedLoadingMinutes !== undefined && ` · about ${estimatedLoadingMinutes} min to load (assumed from weight, pallets and packaging)`}
              </small></div>
            </div>
            <div className="form-footer">
              <button type="submit" className="button primary" disabled={saving || busy || uploading || !photo?.url || !name.trim() || !packaging.trim() || input.weightKg <= 0 || !Number.isInteger(input.pallets) || input.pallets <= 0}>
                {saving ? 'Checking…' : 'Check & book'}<ArrowRight size={16} />
              </button>
              <span className="caption">{washTicketConfirmed ? 'Wash-ticket OK' : 'Wash-ticket pending'}</span>
            </div>
            {error && <p role="alert" className="inline-error">{error}</p>}
          </form>
        </motion.aside>
      </>}
    </AnimatePresence>, document.body)}
  </>;
}
