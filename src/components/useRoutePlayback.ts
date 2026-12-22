import { useEffect, type RefObject } from 'react';
import { BASELINE_CHARGE_WINDOW } from '../mocks/corridorData';

export const FIRST_MINUTE = 4 * 60;
export const LAST_MINUTE = BASELINE_CHARGE_WINDOW.endHour * 60;
export function useRoutePlayback(
  playRoute: boolean, playbackMs: number, reduced: boolean | null,
  clock: RefObject<number>, setMinute: (minute: number) => void, setPlaying: (playing: boolean) => void,
) {
  useEffect(() => {
    if (!playRoute || clock.current >= LAST_MINUTE) return;
    let frame: number;
    let last = 0;
    let painted = 0;
    function step(now: number) {
      if (last) clock.current = Math.min(LAST_MINUTE, clock.current + ((now - last) / playbackMs) * (LAST_MINUTE - FIRST_MINUTE));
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
  }, [playRoute, playbackMs, reduced, clock, setMinute, setPlaying]);

}
