import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Route, Truck } from 'lucide-react';
import type { CorridorId } from '../types/kvt';
import { CORRIDORS } from '../mocks/corridorData';
import { uiEase } from './motionStyle';

const BOOT_STORAGE_KEY = 'kvt-booted-v3';

export function BootSequence({ corridor }: { corridor: CorridorId }) {
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (new URLSearchParams(window.location.search).has('noboot')) return false;
    try {
      return sessionStorage.getItem(BOOT_STORAGE_KEY) !== '1';
    } catch {
      return false;
    }
  });

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(BOOT_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    setVisible(false);
  }, []);

  useEffect(() => {
    if (reduced && visible) {
      dismiss();
      return;
    }
    if (!visible) return;
    const timer = window.setTimeout(dismiss, 850);
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        dismiss();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [dismiss, reduced, visible]);

  const activeCorridor = CORRIDORS[corridor];

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="boot-overlay"
          role="dialog"
          aria-label="KVT Control Tower"
          onClick={dismiss}
          initial={{ opacity: 1, clipPath: 'inset(0% 0% 0% 0%)' }}
          exit={{ opacity: 0, clipPath: 'inset(0% 0% 100% 0%)' }}
          transition={{ duration: 0.28, ease: uiEase }}
        >
          <div className="boot-stage">
            <div className="boot-brand-row">
              <span className="brand-mark" aria-hidden="true"><Route size={20} strokeWidth={2.5} /></span>
              <strong>KVT · {activeCorridor.name}</strong>
            </div>

            <div className="boot-rig-track" aria-hidden="true">
              <motion.span
                className="boot-rig-fill"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.78, ease: uiEase }}
              />
              <motion.span
                className="boot-rig-mover"
                initial={{ x: 0 }}
                animate={{ x: 340 }}
                transition={{ duration: 0.78, ease: uiEase }}
              >
                <Truck size={20} strokeWidth={2} />
              </motion.span>
            </div>

            <button type="button" className="boot-skip" onClick={dismiss}>
              Skip
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
