import { ENERGY_MODEL, SURPLUS_WINDOW } from '../mocks/corridorData';
import type { Corridor, DriverCheckIn, ImpactKPIs, ShipmentOrder, SimulationMode } from '../types/kvt';
import { formatWindow } from './chargeWindow';

export interface ShiftBriefInput {
  corridor: Corridor;
  mode: SimulationMode;
  baseline: ImpactKPIs;
  optimized: ImpactKPIs;
  orders: ShipmentOrder[];
  checkIns: DriverCheckIn[];
}

export function buildShiftBriefMarkdown({
  corridor,
  mode,
  baseline,
  optimized,
  orders,
  checkIns,
}: ShiftBriefInput): string {
  const active = mode === 'optimized' ? optimized : baseline;
  const approvedBackhauls = orders.filter(o => o.direction === 'backhaul' && o.compatibility.approved);
  const blockedOrders = orders.filter(o => o.direction === 'backhaul' && !o.compatibility.approved);
  const usedPallets = approvedBackhauls.reduce((sum, o) => sum + o.pallets, 0);
  const remainingPallets = Math.max(0, corridor.truck.maxPallets - usedPallets);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const dieselRate = mode === 'optimized' ? ENERGY_MODEL.optimizedDieselLph : ENERGY_MODEL.baselineDieselLph;

  return [
    `# KVT Dispatch Shift Brief — ${corridor.name} (${corridor.countryCode})`,
    `Generated: ${stamp}`,
    `Mode: ${mode === 'optimized' ? 'KVT Optimized (Hybrid e-TRU)' : 'Diesel Baseline'}`,
    '',
    '## Corridor & Energy',
    `- Grid intensity (avg): ${corridor.averageCarbonGrams} g CO2/kWh`,
    `- Solar pre-cool window: ${formatWindow(SURPLUS_WINDOW)} (${ENERGY_MODEL.shorePowerKwh} kWh/day shore power)`,
    `- Active cooling diesel burn: ${dieselRate.toFixed(1)} L/h (${active.coolingDieselLitres} L/day)`,
    `- Estimated diesel reduction: ${active.coolingDieselReductionPercent}%`,
    `- Net energy savings: ${active.energySavingsLocal.toLocaleString('en-US')} ${corridor.economics.currency}/day`,
    '',
    '## Backhaul Manifest',
    `- Approved backhaul orders: ${approvedBackhauls.length} (${active.matchedWeightKg.toLocaleString('en-US')} kg)`,
    `- Blocked / incompatible: ${blockedOrders.length}`,
    `- Bay capacity remaining: ${remainingPallets}/${corridor.truck.maxPallets} pallets`,
    '',
    '## Driver Audit Check-ins',
    `- Logged stages: ${checkIns.length}/4`,
    checkIns.length > 0
      ? checkIns.map(c => `  - [${c.stageId}] ${c.recordedAt}${c.washTicketConfirmed ? ' · wash-ticket OK' : ''}`).join('\n')
      : '  - None logged yet',
  ].join('\n');
}

export async function copyShiftBrief(input: ShiftBriefInput): Promise<'copied' | 'downloaded'> {
  const markdown = buildShiftBriefMarkdown(input);
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(markdown);
      return 'copied';
    }
  } catch {
    // Fall through to file download
  }
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `kvt-shift-brief-${input.corridor.id}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
