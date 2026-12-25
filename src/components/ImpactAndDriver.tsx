import { useEffect, useRef, useState } from 'react';
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { ArrowDownToLine, ArrowDownRight, ArrowRight, ArrowUpRight, BatteryFull, Check, ClipboardCopy, ClipboardList, Leaf, MapPin, Signal, Truck, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DRIVER_STAGES, ENERGY_MODEL, WTW_G_PER_TKM } from '../mocks/corridorData';
import { submitDriverCheckIn } from '../services/api';
import type { Corridor, DriverCheckIn, ImpactKPIs, MissionStageId, PhotoReference, ShipmentOrder, SimulationMode } from '../types/kvt';
import { ImageUploadField, SamplePhoto } from './ImageUploadField';
import { AnimatedCounter } from './MotionPrimitives';
import { ColdChainScene } from './scenes/ColdChainScene';
import { copyShiftBrief } from './shiftBrief';
import { uiEase, uiSpring } from './motionStyle';

function csvCell(value: string | number) {
  const displayed = typeof value === 'string' && /^[\s]*[=+\-@]/.test(value) ? `'${value}` : String(value);
  return `"${displayed.replaceAll('"', '""')}"`;
}

function exportImpact(corridor: Corridor, baseline: ImpactKPIs, optimized: ImpactKPIs, checkIns: DriverCheckIn[]) {
  const { economics } = corridor;
  const rows: (string | number)[][] = [
    ['Record type','Corridor','Item','Unit','Baseline','KVT Optimized','Timestamp (UTC)','Details'],
    ['Scenario',corridor.name,'Cooling diesel','L/day',baseline.coolingDieselLitres,optimized.coolingDieselLitres,'',''],
    ['Scenario',corridor.name,'Cooling diesel reduction','%',baseline.coolingDieselReductionPercent,optimized.coolingDieselReductionPercent,'',''],
    ['Scenario',corridor.name,'Empty backhaul','%',baseline.emptyBackhaulPercent ?? '',optimized.emptyBackhaulPercent ?? '','','Reference return legs only'],
    ['Scenario',corridor.name,'Post-harvest loss reduction','%',baseline.foodLossReductionPercent ?? '',optimized.foodLossReductionPercent ?? '','','No loss measurements supplied'],
    ['Scenario',corridor.name,'SME freight savings','%',baseline.freightSavingsPercent,optimized.freightSavingsPercent,'',''],
    ['Scenario',corridor.name,'SME freight per trip',`${economics.currency}/trip`,economics.freightBaseline,economics.freightOptimized,'',''],
    ['Scenario',corridor.name,'PM reference orders','orders',baseline.referenceOrderCount,optimized.referenceOrderCount,'','Orders with complete reference data'],
    ['Scenario',corridor.name,'Reference PM freight emissions','kg CO2e',baseline.referencePmFreightCo2eKg ?? '',optimized.referencePmFreightCo2eKg ?? '','',optimized.methodology],
    ['Factor',corridor.name,'WTW freight intensity','g CO2e/tkm',WTW_G_PER_TKM.fragmentedVan,WTW_G_PER_TKM.consolidatedRigid,'','GLEC v3 / ISO 14083 factors supplied in Master Data v2'],
    ['Scenario',corridor.name,'Cooling energy cost',`${economics.currency}/day`,baseline.operatingCostLocal,optimized.operatingCostLocal,'','Diesel plus incremental midday shore power'],
    ['Scenario',corridor.name,'Diesel price',`${economics.currency}/L`,economics.dieselPerLitre,economics.dieselPerLitre,'','Master Data v2'],
    ['Scenario',corridor.name,'TRU diesel rate','L/hr',ENERGY_MODEL.baselineDieselLph,ENERGY_MODEL.optimizedDieselLph,'',`${ENERGY_MODEL.coolingHours} h/day`],
    ['Scenario',corridor.name,'Midday shore power','kWh/day',0,ENERGY_MODEL.shorePowerKwh,'','Incremental offset against baseline diesel'],
    ['Scenario',corridor.name,'Gross diesel savings',`${economics.currency}/day`,0,optimized.grossDieselSavingsLocal,'',''],
    ['Scenario',corridor.name,'Shore power cost',`${economics.currency}/day`,0,optimized.shorePowerCostLocal,'',''],
    ['Scenario',corridor.name,'Net energy savings',`${economics.currency}/day`,0,optimized.energySavingsLocal,'',`Approx. USD ${economics.approximateNetEnergySavingsUsd.toFixed(2)}/day in Master Data v2`],
    ['Scenario',corridor.name,'Matched backhauls','orders',baseline.matchedBackhauls,optimized.matchedBackhauls,'',''],
    ['Scenario',corridor.name,'Matched load','kg',baseline.matchedWeightKg,optimized.matchedWeightKg,'',''],
    ...checkIns.map(checkIn => ['Driver check-in',corridor.name,DRIVER_STAGES.find(stage => stage.id === checkIn.stageId)?.label ?? checkIn.stageId,'','','',checkIn.recordedAt,[checkIn.washTicketConfirmed ? 'Wash-ticket confirmed' : '', checkIn.note || checkIn.photo.alt].filter(Boolean).join(' · ')]),
  ];
  const blob = new Blob(['\uFEFF', rows.map(row => row.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = `kvt-esg-${corridor.id}.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SlideCheckIn({ disabled, saving, confirmed, onConfirm }: { disabled: boolean; saving: boolean; confirmed: boolean; onConfirm: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLButtonElement>(null);
  const suppressClick = useRef(false);
  const [distance, setDistance] = useState(1);
  const x = useMotionValue(0);
  const progress = useTransform(x, [0, distance], [.05, 1]);
  const reduced = useReducedMotion();

  useEffect(() => {
    const rail = track.current;
    if (!rail) return;
    const observer = new ResizeObserver(() => setDistance(Math.max(1, rail.clientWidth - (thumb.current?.offsetWidth ?? 36) - 8)));
    observer.observe(rail);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const target = confirmed || saving ? distance : 0;
    if (reduced) { x.jump(target); return; }
    const movement = animate(x, target, uiSpring);
    return () => movement.stop();
  }, [confirmed, saving, distance, reduced, x]);

  return <div className={`driver-slide${confirmed ? ' confirmed' : ''}`} ref={track}>
    <motion.i className="driver-slide-fill" style={{ scaleX: progress }} aria-hidden="true" />
    <span>{saving ? 'Saving…' : confirmed ? 'Check-in saved' : 'Slide to confirm'}</span>
    <motion.button ref={thumb} type="button" className="driver-thumb" aria-label="Save check-in" title="Drag or select to save check-in" disabled={disabled}
      drag={disabled ? false : 'x'} dragConstraints={{ left: 0, right: distance }} dragElastic={0} dragMomentum={false} style={{ x }}
      onPointerDown={() => { suppressClick.current = false; x.stop(); }}
      onDragStart={() => { suppressClick.current = true; }}
      onDragEnd={(_, info) => {
        if (!disabled && (x.get() >= distance * .88 || info.velocity.x > 320)) { onConfirm(); return; }
        if (reduced) x.jump(0);
        else animate(x, 0, uiSpring);
      }}
      onClick={event => { if (!disabled && (!suppressClick.current || !event.detail)) onConfirm(); }}>
      {confirmed ? <Check size={17} /> : <ArrowRight size={17} />}
      {confirmed && !reduced && <motion.i className="driver-check-burst" initial={{ scale: .6, opacity: .8 }} animate={{ scale: 2, opacity: 0 }} transition={{ duration: .46 }} aria-hidden="true" />}
    </motion.button>
  </div>;
}

export function ImpactAndDriver({ corridor, mode, baseline, optimized, checkIns, orders, busy, onSaved, onNotify }: {
  corridor: Corridor;
  mode: SimulationMode;
  baseline: ImpactKPIs;
  optimized: ImpactKPIs;
  checkIns: DriverCheckIn[];
  orders: ShipmentOrder[];
  busy: boolean;
  onSaved: () => Promise<void>;
  onNotify?: (message: string) => void;
}) {
  const [missionStageId, setMissionStageId] = useState<MissionStageId>('pre-cool');
  const [photo, setPhoto] = useState<PhotoReference>();
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [geofence, setGeofence] = useState<MissionStageId>();
  const [washTicketConfirmed, setWashTicketConfirmed] = useState(false);
  const reduced = useReducedMotion();
  const isOptimized = mode === 'optimized';
  const metrics = mode === 'optimized' ? optimized : baseline;
  const { economics } = corridor;
  const local = (amount: number) => amount.toLocaleString('en-US');
  const hasFreightEstimate = baseline.referencePmFreightCo2eKg !== null && optimized.referencePmFreightCo2eKg !== null;
  const chart = [
    ...(hasFreightEstimate ? [{ name: 'Reference PM CO₂e (kg)', unit: 'kg CO₂e', Baseline: baseline.referencePmFreightCo2eKg, KVT: optimized.referencePmFreightCo2eKg }] : []),
    { name: `Cooling cost (k${economics.currency})`, unit: `k${economics.currency}/day`, Baseline: baseline.operatingCostLocal / 1000, KVT: optimized.operatingCostLocal / 1000 },
  ];
  const emptyDelta = baseline.emptyBackhaulPercent === null || optimized.emptyBackhaulPercent === null ? null : (baseline.emptyBackhaulPercent - optimized.emptyBackhaulPercent).toFixed(1);
  const netSavedRatio = baseline.operatingCostLocal > 0 ? Math.min(1, metrics.energySavingsLocal / baseline.operatingCostLocal * 2.2) : 0;

  const kpis = [
    { label: 'Diesel cut', value: metrics.coolingDieselReductionPercent, suffix: '%', decimals: 0, delta: `−${baseline.coolingDieselLitres - optimized.coolingDieselLitres} L/d`, direction: 'down' as const, detail: `${metrics.coolingDieselLitres} L/day`, ratio: (metrics.coolingDieselReductionPercent ?? 0) / 100 },
    { label: 'Empty backhaul', value: metrics.emptyBackhaulPercent, suffix: '%', decimals: 1, delta: emptyDelta === null ? '' : `−${emptyDelta} pp`, direction: 'down' as const, detail: emptyDelta === null ? 'No lane data' : 'Weighted lanes', ratio: (metrics.emptyBackhaulPercent ?? 0) / 100 },
    { label: 'SME freight cut', value: metrics.freightSavingsPercent, suffix: '%', decimals: 0, delta: `${optimized.matchedBackhauls} matched`, direction: 'up' as const, detail: `${local(economics.freightBaseline)} → ${local(economics.freightOptimized)}`, ratio: (metrics.freightSavingsPercent ?? 0) / 100 },
    { label: `Net saved (${economics.currency}/d)`, value: metrics.energySavingsLocal, suffix: '', decimals: 0, delta: `≈ $${economics.approximateNetEnergySavingsUsd.toFixed(1)}/d`, direction: 'up' as const, detail: `${local(metrics.grossDieselSavingsLocal)} − ${local(metrics.shorePowerCostLocal)}`, ratio: netSavedRatio },
  ];

  const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: corridor.timeZone });
  const timeZoneLabel = corridor.id === 'jeju' ? 'KST' : 'ICT';
  const completedStages = new Set(checkIns.map(checkIn => checkIn.stageId));
  const activeStage = DRIVER_STAGES.find(item => item.id === missionStageId) ?? DRIVER_STAGES[0];
  const driverSamples: { label: string; photo: PhotoReference }[] = [
    { label: 'Dawn 3D', photo: { url: `${import.meta.env.BASE_URL}3d-urban-dawn.jpg`, alt: '3D urban dawn departure render' } },
    { label: 'Depot 3D', photo: { url: `${import.meta.env.BASE_URL}3d-depot-shorepower.jpg`, alt: '3D shore-power depot render', preset: 'depot-check-in' } },
    { label: 'Bay 3D', photo: { url: `${import.meta.env.BASE_URL}3d-pallet-scanner.jpg`, alt: '3D laser pallet scan render', preset: 'pre-load-check' } },
  ];

  useEffect(() => {
    if (!geofence) return;
    const timer = window.setTimeout(() => setGeofence(undefined), 3800);
    return () => window.clearTimeout(timer);
  }, [geofence]);

  function selectStage(id: MissionStageId) {
    setMissionStageId(id);
    setStatus('');
    setGeofence(id === 'morning-outbound' || id === 'green-return' ? id : undefined);
  }

  async function saveCheckIn() {
    if (!photo || writing.current || busy || uploading) return;
    writing.current = true;
    setSaving(true); setError(''); setStatus('');
    try {
      await submitDriverCheckIn({ corridorId: corridor.id, stageId: missionStageId, photo, washTicketConfirmed });
      await onSaved().catch(() => {});
      setPhoto(undefined); setWashTicketConfirmed(false); setStatus('Saved to audit log.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save check-in.'); }
    finally { writing.current = false; setSaving(false); }
  }

  return <div className="impact-layout">
    <div className="impact-main">
      <section className="panel impact-panel">
        <div className="panel-top">
          <div className="inline-title">
            <h2>Impact summary</h2>
            <span className="pill muted kvt-metric"><Leaf size={13} /> Estimates</span>
          </div>
          <div className="impact-header-actions">
            <button
              className="button secondary compact-btn"
              type="button"
              onClick={() => {
                void copyShiftBrief({ corridor, mode, baseline, optimized, orders, checkIns }).then(result => {
                  onNotify?.(result === 'copied' ? 'Shift brief copied to clipboard' : 'Shift brief downloaded (.md)');
                });
              }}
            >
              <ClipboardCopy size={14} /> Copy Shift Brief
            </button>
            <button className="button secondary compact-btn" type="button" onClick={() => exportImpact(corridor, baseline, optimized, checkIns)}>
              <ArrowDownToLine size={15} /> Export ESG CSV
            </button>
          </div>
        </div>

        <div className="impact-3d-banner">
          <ColdChainScene
            scene="highway-convoy"
            className="tab4-three-stage"
            consolidated={isOptimized}
            ariaLabel="Interactive 3D highway convoy impact model"
          />
          <span className="impact-3d-tag kvt-metric">
            {isOptimized ? '3D Consolidated e-TRU · 191 g/tkm' : '3D Fragmented Vans · 842 g/tkm'}
          </span>
        </div>

        <div className="kpi-grid">{kpis.map((kpi, idx) => {
          const Direction = kpi.direction === 'down' ? ArrowDownRight : ArrowUpRight;
          return <div key={kpi.label} className="impact-kpi">
            <span>{kpi.label}</span>
            <div className="impact-kpi-value">
              <strong>{kpi.value === null ? <span className="kvt-metric" aria-label="Unavailable">—</span>
                : <AnimatedCounter value={kpi.value} decimals={Number.isInteger(kpi.value) ? 0 : kpi.decimals} suffix={kpi.suffix} />}</strong>
              {kpi.value !== null && <span className={`impact-delta kvt-metric ${isOptimized ? 'is-optimized' : ''}`}>{isOptimized && <Direction size={12} />}{isOptimized ? kpi.delta : 'Baseline'}</span>}
            </div>
            <small className="kvt-metric">{kpi.detail}</small>
            <div className="impact-kpi-track" aria-hidden="true"><motion.i initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: Math.min(1, Math.max(0, kpi.ratio)) }} transition={{ duration: reduced ? 0 : 0.26, ease: uiEase, delay: reduced ? 0 : idx * 0.04 }} /></div>
          </div>;
        })}</div>

        <div className="impact-chart-title">
          <h3>{hasFreightEstimate ? `PM emissions (${optimized.referenceOrderCount}/${optimized.matchedBackhauls} orders) & cooling cost` : 'Cooling cost · PM emissions unavailable'}</h3>
          <div className="chart-legend"><span><i className="legend-chip slate" /> Baseline</span><span><i className="legend-chip green" /> KVT</span></div>
        </div>
        <div className="impact-chart"><ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
          <BarChart key={corridor.id + mode} data={chart} margin={{ top: 12, right: 20, bottom: 2, left: 0 }} barGap={10}>
            <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4" />
            <XAxis dataKey="name" tick={{ fill: 'var(--muted)', fontSize: 11, fontFamily: 'var(--font-metric)' }} axisLine={false} tickLine={false} tickMargin={8} />
            <YAxis tick={{ fill: 'var(--muted)', fontSize: 11, fontFamily: 'var(--font-metric)' }} axisLine={false} tickLine={false} width={34} />
            <Tooltip cursor={{ fill: 'var(--wash)' }} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10 }} labelStyle={{ color: 'var(--ink)' }} itemStyle={{ color: 'var(--ink)' }} formatter={(value, name, entry) => [`${value} ${entry.payload.unit}`, name]} />
            <Bar dataKey="Baseline" radius={[6,6,0,0]} maxBarSize={64} isAnimationActive={!reduced} animationDuration={550}>{chart.map(row => <Cell key={row.name} className="impact-bar" fill="var(--terracotta)" fillOpacity={isOptimized ? .52 : 1} />)}</Bar>
            <Bar dataKey="KVT" radius={[6,6,0,0]} maxBarSize={64} isAnimationActive={!reduced} animationDuration={550}>{chart.map(row => <Cell key={row.name} className="impact-bar" fill="var(--sage)" fillOpacity={isOptimized ? 1 : .52} />)}</Bar>
          </BarChart>
        </ResponsiveContainer></div>

        <div className="impact-foot">
          <details className="calculation-notes"><summary>Formula</summary>
            <small className="kvt-metric">{local(optimized.grossDieselSavingsLocal)} diesel − {local(optimized.shorePowerCostLocal)} shore ({ENERGY_MODEL.shorePowerKwh} kWh × {local(economics.middayPerKwh)}) · {optimized.methodology}</small>
          </details>
        </div>
      </section>

      <section className="panel audit-panel">
        <div className="panel-top">
          <div className="inline-title"><ClipboardList size={17} /><h2>Audit ledger</h2></div>
          <span className="pill green kvt-metric">{checkIns.length} / 4 logged</span>
        </div>
        <div className="audit-ledger">
          <div className="audit-ledger-head kvt-metric" aria-hidden="true">
            <span>TIME</span>
            <span>STAGE</span>
            <span>WASH</span>
            <span>OK</span>
          </div>
          <AnimatePresence initial={false}>
            {checkIns.map(checkIn => (
              <motion.article
                key={checkIn.id}
                className="audit-ledger-row"
                initial={reduced ? false : { opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={reduced ? { duration: 0 } : { duration: 0.2, ease: uiEase }}
              >
                <time className="kvt-metric audit-time" dateTime={checkIn.recordedAt}>
                  {clock.format(new Date(checkIn.recordedAt))} {timeZoneLabel}
                </time>
                <div className="audit-stage-cell">
                  <SamplePhoto photo={checkIn.photo} className="audit-thumb-sm" />
                  <strong>{DRIVER_STAGES.find(item => item.id === checkIn.stageId)?.label}</strong>
                </div>
                <span className={`audit-wash kvt-metric${checkIn.washTicketConfirmed ? ' ok' : ''}`}>
                  {checkIn.washTicketConfirmed ? 'FSMA OK' : '—'}
                </span>
                <span className="audit-ok" aria-label="Verified"><Check size={13} /></span>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
        {!checkIns.length && <p className="audit-empty">No check-ins logged.</p>}
      </section>
    </div>

    <aside className="phone-shell" aria-label="Driver companion phone demo">
      <div className="phone-screen">
        <div className="phone-statusbar" aria-hidden="true"><span><time>{activeStage.time.slice(0, 5)} {timeZoneLabel}</time></span><i /><span><Signal size={14} /><BatteryFull size={17} /></span></div>
        <div className="phone-top"><Truck size={19} /><div><strong>Driver companion</strong><span className="kvt-metric">{corridor.name} · {completedStages.size}/4 logged</span></div></div>
        <AnimatePresence>
          {geofence && <motion.div key={geofence} className="notice warning driver-alert" role="status" initial={reduced ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={reduced ? { opacity: 0 } : { opacity: 0, y: -5 }} transition={{ duration: reduced ? 0 : .18 }}>
            <MapPin size={16} /><div><strong>{geofence === 'morning-outbound' ? 'Urban zone · Quiet e-TRU' : 'Depot zone · Keep cooling'}</strong></div>
            <button type="button" onClick={() => setGeofence(undefined)} aria-label="Dismiss GPS alert"><X size={14} /></button>
          </motion.div>}
        </AnimatePresence>
        <ol className="driver-stages">{DRIVER_STAGES.map(item => <li key={item.id}>
          <button type="button" aria-pressed={missionStageId === item.id} onClick={() => selectStage(item.id)}>
            <span className={`stage-circle ${completedStages.has(item.id) ? 'complete' : ''}`} aria-hidden="true">
              {completedStages.has(item.id) && <motion.span initial={reduced ? false : { scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.16, ease: uiEase }}><Check size={12} /></motion.span>}
            </span>
            <b>{item.time}</b><span>{item.label}</span>
            {completedStages.has(item.id) && <span className="sr-only">Logged</span>}
          </button>
        </li>)}</ol>
        <div className="driver-upload">
          <ImageUploadField label="Check-in photo" photo={photo} samples={driverSamples} onChange={value => { setPhoto(value); setWashTicketConfirmed(false); setStatus(''); }} onBusyChange={setUploading} />
          <label className="caption"><input type="checkbox" checked={washTicketConfirmed} disabled={!photo?.url || !!photo.preset || saving || uploading} onChange={event => setWashTicketConfirmed(event.target.checked)} /> FSMA bay clean &amp; wash-ticket</label>
          <SlideCheckIn disabled={!photo || saving || busy || uploading} saving={saving} confirmed={Boolean(status)} onConfirm={() => { void saveCheckIn(); }} />
          {error && <p className="inline-error" role="alert">{error}</p>}
          {status && <p className="inline-success" role="status">{status}</p>}
        </div>
        <div className="phone-home" aria-hidden="true" />
      </div>
    </aside>
  </div>;
}
