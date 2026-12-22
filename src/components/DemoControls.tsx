import { Maximize, Minimize, Pause, Play, RotateCcw, Square } from 'lucide-react';
import { motion } from 'framer-motion';

export const DEMO_STEP_MS = 10_000;

export type DemoPhase = 'idle' | 'playing' | 'paused' | 'finished';

interface Props {
  phase: DemoPhase;
  step?: number;
  total?: number;
  presenting: boolean;
  disabled: boolean;
  onPlayPause: () => void;
  onStop: () => void;
  onFullscreen: () => void;
}

export function DemoControls({ phase, step = 1, total = 4, presenting, disabled, onPlayPause, onStop, onFullscreen }: Props) {
  const playing = phase === 'playing';
  const PlayIcon = playing ? Pause : phase === 'finished' ? RotateCcw : Play;
  const playLabel = playing ? `Pause ${step}/${total}` : phase === 'paused' ? `Resume ${step}/${total}` : phase === 'finished' ? 'Replay' : 'Auto Demo';
  const ScreenIcon = presenting ? Minimize : Maximize;
  const screenLabel = presenting ? 'Exit Full Screen' : 'Full Screen';
  return <div className="demo-controls" role="group" aria-label="Hackathon presentation">
    <button type="button" className="button primary" onClick={onPlayPause} disabled={disabled}>
      <PlayIcon size={14} aria-hidden="true" /><span>{playLabel}</span>
    </button>
    {(playing || phase === 'paused') && <button type="button" className="icon-button" aria-label="Stop Demo" title="Stop Demo" onClick={onStop}>
      <Square size={13} aria-hidden="true" />
    </button>}
    <button type="button" className="icon-button" aria-pressed={presenting} aria-label={screenLabel} title={screenLabel} onClick={onFullscreen}>
      <ScreenIcon size={15} aria-hidden="true" />
    </button>
  </div>;
}

export function DemoProgressLine({ stepKey, phase, remaining, running }: {
  stepKey: string; phase: DemoPhase; remaining: number; running: boolean;
}) {
  if (phase === 'idle') return null;
  const progress = phase === 'finished' ? 1 : 1 - remaining / DEMO_STEP_MS;
  return <div className="demo-progress-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Auto Demo step progress">
    <motion.i key={`${stepKey}-${phase}-${remaining}-${running}`}
      initial={{ scaleX: progress }} animate={{ scaleX: running ? 1 : progress }}
      transition={{ ease: 'linear', duration: running ? remaining / 1000 : 0 }} />
  </div>;
}
