import { useEffect, type RefObject } from 'react';
import { BASELINE_CHARGE_WINDOW } from '../mocks/corridorData';

export const FIRST_MINUTE = 4 * 60;
export const LAST_MINUTE = BASELINE_CHARGE_WINDOW.endHour * 60;

export function useRoutePlayback(
  playRoute: boolean,
  playbackMs: number,
  reduced: boolean | null,
  clock: RefObject<number>,
  setMinute: (minute: number) => void,
  setPlaying: (playing: boolean) => void,
  phases: { morningEnd: number; returnStart: number; returnEnd: number },
  depotDwellWindows: Array<{ startHour: number; endHour: number }> = [],
  chargingWindows: Array<{ startHour: number; endHour: number }> = [],
) {
  useEffect(() => {
    if (!playRoute || clock.current >= LAST_MINUTE) return;
    const boundaries = [
      FIRST_MINUTE,
      Math.max(FIRST_MINUTE, Math.min(phases.morningEnd, phases.returnStart)),
      phases.returnStart,
      Math.max(phases.returnStart, Math.min(phases.returnEnd, LAST_MINUTE)),
      LAST_MINUTE,
    ];
    // A simulation minute consumes more playback time while driving than while parked.
    const baseSegments = boundaries.slice(0, -1).map((start, index) => ({
      start,
      end: boundaries[index + 1],
      weight: index === 0 || index === 2 ? 3 : 0.35,
    })).filter(segment => segment.end > segment.start);
    const dwellMinutes = depotDwellWindows.map(window => ({ start: window.startHour * 60, end: window.endHour * 60 }));
    const chargeMinutes = chargingWindows.map(window => ({ start: window.startHour * 60, end: window.endHour * 60 }));
    const segments = baseSegments.flatMap(segment => {
      const cuts = [segment.start, segment.end];
      for (const window of [...dwellMinutes, ...chargeMinutes]) {
        if (window.start > segment.start && window.start < segment.end) cuts.push(window.start);
        if (window.end > segment.start && window.end < segment.end) cuts.push(window.end);
      }
      cuts.sort((a, b) => a - b);
      return cuts.slice(0, -1).map((start, index) => {
        const end = cuts[index + 1];
        const midpoint = (start + end) / 2;
        const atDepot = dwellMinutes.some(dwell => midpoint >= dwell.start && midpoint < dwell.end);
        const charging = chargeMinutes.some(window => midpoint >= window.start && midpoint < window.end);
        return { start, end, weight: charging ? 3 : atDepot ? 0.35 : segment.weight };
      });
    });
    const totalWeightedMinutes = segments.reduce((sum, segment) => sum + (segment.end - segment.start) * segment.weight, 0);
    const toWeighted = (minute: number) => segments.reduce((sum, segment) =>
      sum + Math.max(0, Math.min(minute, segment.end) - segment.start) * segment.weight, 0);
    const fromWeighted = (weightedMinute: number) => {
      let remaining = weightedMinute;
      for (const segment of segments) {
        const length = (segment.end - segment.start) * segment.weight;
        if (remaining <= length) return segment.start + remaining / segment.weight;
        remaining -= length;
      }
      return LAST_MINUTE;
    };
    let frame: number;
    let last = 0;
    let painted = 0;
    function step(now: number) {
      if (last) {
        const weightedMinute = toWeighted(clock.current) + (now - last) / playbackMs * totalWeightedMinutes;
        clock.current = Math.min(LAST_MINUTE, fromWeighted(weightedMinute));
      }
      last = now;
      if (now - painted >= (reduced ? 130 : 32) || clock.current === LAST_MINUTE) {
        setMinute(clock.current);
        painted = now;
      }
      if (clock.current === LAST_MINUTE) setPlaying(false);
      else frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playRoute, playbackMs, reduced, clock, setMinute, setPlaying, phases.morningEnd, phases.returnStart, phases.returnEnd, depotDwellWindows, chargingWindows]);
}
