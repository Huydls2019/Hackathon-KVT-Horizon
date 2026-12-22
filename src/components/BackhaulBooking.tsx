import { useEffect, useRef, useState } from 'react';
import type { FormEvent, PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, CircleAlert, Fan, GripVertical, Package, Plus, ScanLine, ShieldCheck, Snowflake, Truck, X } from 'lucide-react';
import { checkCompatibility, createOrder, getRemainingCapacity, runCompatibilityCase } from '../services/api';
import type { ShipmentOrder, ShipmentInput, CompatibilityResult, Corridor, PhotoReference, SimulationMode } from '../types/kvt';
import { ImageUploadField, SamplePhoto } from './ImageUploadField';
import { ColdChainScene } from './scenes/ColdChainScene';
import { uiEase, uiSpring } from './motionStyle';
import { COMPATIBILITY_CASES, ODOR_LABELS } from '../mocks/corridorData';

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
      <div className="cargo-fill booked" style={{ width: fill(booked) }} />
      {proposed > 0 && <motion.div className={compatible ? (matched ? 'cargo-fill booked' : 'cargo-fill proposed') : 'cargo-fill proposed conflict'} style={{ left: fill(booked) }}
        initial={false} animate={{ width: fill(proposed) }} transition={reduced ? { duration: 0 } : uiSpring} />}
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

export function BackhaulBooking({ corridor, orders, mode, busy, onSaved, washTicketConfirmed, presenting }: {
  corridor: Corridor;
  orders: ShipmentOrder[];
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
  const pickup = corridor.pickupAreas.find(area => area.id === pickupId) ?? corridor.pickupAreas[0];
  const input: ShipmentInput = { corridorId: corridor.id, cargoName: name, direction: 'backhaul', temperatureZone: zone, odorClass: odor, weightKg: Number(weight), pallets: Number(pallets), packaging: packaging.trim(), doorSensitivity: sensitivity, pickup, destination: corridor.depot, photo };
  const preview = checkCompatibility(input, orders, { washTicketConfirmed });
  const approvedCount = orders.filter(order => order.direction === 'backhaul' && order.compatibility.approved).length;
  const remaining = getRemainingCapacity(corridor.id, orders);
  const displayed = orders.filter(order => filter === 'all' || (filter === 'outbound' ? order.direction === 'outbound' : order.direction === 'backhaul' && order.compatibility.approved === (filter === 'approved'))).slice().reverse();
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
            <h2>Corridor orders</h2>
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
          {mode === 'baseline' && <span className="pill orange kvt-metric">Baseline mode</span>}
        </div>
        <div className="order-list"><AnimatePresence initial={false} mode="popLayout">
          {displayed.map(order => <motion.article key={order.id} className={`order-row pointer-drag-source ${submission?.id === order.id ? 'recent-order' : ''}`} layout={reduced ? false : 'position'}
            onPointerDown={event => { if (!(event.target as HTMLElement).closest('button')) beginPointer(event, forOrder(order)); }}
            initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: reduced ? 1 : 0, y: reduced ? 0 : -5, transition: { duration: reduced ? 0 : .13 } }} transition={{ duration: reduced ? 0 : .22 }}>
          <SamplePhoto photo={order.photo} className="order-thumb" />
          <div className="order-copy">
            <h3>{order.cargoName}</h3>
            <p className="kvt-metric">{formatKg.format(order.weightKg)} kg · {order.pallets} plts</p>
            <div className="row-badges"><span className="pill muted">{zoneLabels[order.temperatureZone]}</span><span className="pill muted">{ODOR_LABELS[order.odorClass]}</span></div>
            {!order.compatibility.approved && <p className="inline-error">{order.compatibility.reasons[0]}</p>}
          </div>
          <div className="order-state">
            <span className="cargo-pointer-handle" title="Drag into cargo bay" aria-hidden="true"><GripVertical size={15} /></span>
            <span className={`pill ${order.direction === 'outbound' ? 'muted' : order.compatibility.approved ? 'green' : 'red'}`}>{order.compatibility.approved ? <Check size={12} /> : <X size={12} />}{order.direction === 'outbound' ? 'Outbound' : order.compatibility.approved ? 'Approved' : 'Blocked'}</span>
            {order.freightSavingsPercent !== null && <small className="inline-success kvt-metric">−{order.freightSavingsPercent}%</small>}
            <button type="button" className="order-check" aria-label={'Check ' + order.cargoName} disabled={saving || busy || uploading} onClick={() => { void scan(forOrder(order)); }}>Check</button>
          </div>
          </motion.article>)}
          {!displayed.length && <motion.div key="empty" className="empty-state" initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: reduced ? 1 : 0 }} transition={{ duration: reduced ? 0 : .13 }}><Package size={24} /><p>No orders.</p></motion.div>}
        </AnimatePresence></div>
      </section>
    </div>

    {createPortal(<AnimatePresence>
      {drawerOpen && <>
        <motion.div className="drawer-scrim" initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .18 }} onClick={() => setDrawerOpen(false)} />
        <motion.aside className="custom-load-drawer" role="dialog" aria-modal="true" aria-label="Custom backhaul load"
          initial={reduced ? false : { x: '100%' }} animate={{ x: 0 }} exit={reduced ? { opacity: 0 } : { x: '100%' }} transition={{ ease: uiEase, duration: reduced ? 0 : .26 }}>
          <div className="panel-top">
            <h2>Custom backhaul load</h2>
            <button type="button" className="icon-button" aria-label="Close custom load drawer" onClick={() => setDrawerOpen(false)}><X size={17} /></button>
          </div>
          <form onSubmit={submit} className="order-form drawer-form">
            <fieldset className="form-grid booking-fields" disabled={saving}>
              <label>Cargo name<input required maxLength={90} placeholder="e.g. Fresh milk" value={name} onChange={event => setName(event.target.value)} /></label>
              <label>Pickup<select value={pickupId} onChange={event => setPickupId(event.target.value)}>{corridor.pickupAreas.map(area => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label>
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
