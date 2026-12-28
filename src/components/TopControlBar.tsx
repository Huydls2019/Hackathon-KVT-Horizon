import { BarChart3, Boxes, CalendarClock, MapPin, Moon, RotateCcw, Route, Search, Sun, Volume2, VolumeX } from 'lucide-react';
import { LayoutGroup, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { DemoProgressLine } from './DemoControls';
import type { DemoPhase } from './DemoControls';
import { uiSpring } from './motionStyle';
import { sparkFromClick } from './sparkFx';
import type { CorridorId, SimulationMode } from '../types/kvt';

export const tabs = [
  { id: 'routing', label: 'Route Simulation', icon: Route },
  { id: 'energy', label: 'Carbon Scheduler', icon: CalendarClock },
  { id: 'booking', label: 'Backhaul Booking', icon: Boxes },
  { id: 'impact', label: 'Impact & Driver', icon: BarChart3 },
] as const;
export type TabId = (typeof tabs)[number]['id'];
export type SurfaceId = 'overview' | 'control-tower';
export type Theme = 'light' | 'dark';

interface Props {
  tab: TabId;
  corridor: CorridorId;
  mode: SimulationMode;
  busy: boolean;
  onTab: (tab: TabId, viaKeyboard?: boolean) => void;
  onCorridor: (id: CorridorId) => void;
  onMode: (mode: SimulationMode) => void;
  onReset: () => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  view?: SurfaceId;
  onViewChange?: (view: SurfaceId) => void;
  onWarmTabs?: () => void;
  onOpenCommandPalette?: () => void;
  demoControls?: ReactNode;
  demoProgress?: { stepKey: string; phase: DemoPhase; remaining: number; running: boolean };
}

function LiveUtcClock() {
  const [stamp, setStamp] = useState(() => new Date().toISOString().slice(11, 19));
  useEffect(() => {
    const timer = window.setInterval(() => setStamp(new Date().toISOString().slice(11, 19)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className="utc-clock-pill kvt-metric" title="Live UTC system clock">{stamp} UTC</span>;
}

function Segment({ selected, layoutId, onClick, children }: { selected: boolean; layoutId: string; onClick: () => void; children: ReactNode }) {
  const reduced = useReducedMotion();
  return <motion.button type="button" aria-pressed={selected} onClick={onClick} whileTap={reduced ? undefined : { scale: .96 }}>
    {selected && <motion.span className="active-segment" layoutId={reduced ? undefined : layoutId} aria-hidden="true" />}
    <span className="segment-label">{children}</span>
  </motion.button>;
}

export function TopControlBar({ tab, corridor, mode, busy, onTab, onCorridor, onMode, onReset, theme, onThemeChange, soundEnabled = false, onToggleSound, view = 'control-tower', onViewChange, onWarmTabs, onOpenCommandPalette, demoControls, demoProgress }: Props) {
  const group = useId();
  const towerVisible = view === 'control-tower';

  function onTabsKey(event: KeyboardEvent<HTMLDivElement>) {
    const current = tabs.findIndex(item => item.id === tab);
    const next = ({ ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const id = tabs[(next + tabs.length) % tabs.length].id;
    onTab(id, true);
    document.getElementById(`tab-${id}`)?.focus();
  }

  return <MotionConfig reducedMotion="user" transition={uiSpring}><LayoutGroup id={group}><header className="control-header" onPointerEnter={() => onWarmTabs?.()}>
    <div className="shell nav-frame">
      <div className="header-inner">
        <button
          type="button"
          className="brand brand-logo-btn"
          onClick={() => onViewChange?.('overview')}
          aria-label="KVT Horizon home"
        >
          <img
            src={`${import.meta.env.BASE_URL}logos/kvt-horizon-logo.png`}
            alt="KVT Horizon"
            className="brand-logo-img"
          />
        </button>
        {onViewChange && <div className="segment-control view-control" role="group" aria-label="KVT view">
          <Segment selected={view === 'overview'} layoutId="surface" onClick={() => onViewChange('overview')}>Overview</Segment>
          <Segment selected={towerVisible} layoutId="surface" onClick={() => onViewChange('control-tower')}>Tower</Segment>
        </div>}
        {towerVisible && <div className="header-actions">
          <div className="segment-control corridor-control" role="group" aria-label="Corridor">
            <MapPin size={14} aria-hidden="true" />
            <Segment selected={corridor === 'jeju'} layoutId="corridor" onClick={() => onCorridor('jeju')}>Jeju KR</Segment>
            <Segment selected={corridor === 'da-nang'} layoutId="corridor" onClick={() => onCorridor('da-nang')}>Da Nang VN</Segment>
          </div>
          <div className="segment-control mode-control" role="group" aria-label="Simulation mode">
            <Segment selected={mode === 'baseline'} layoutId="mode" onClick={() => onMode('baseline')}>Baseline</Segment>
            <Segment selected={mode === 'optimized'} layoutId="mode" onClick={() => onMode('optimized')}>
              <i className="mode-live-dot" aria-hidden="true" />Optimized
            </Segment>
          </div>
        </div>}
        <div className="header-utilities">
          {onOpenCommandPalette && (
            <button
              type="button"
              className="cmdk-trigger kvt-metric"
              onClick={onOpenCommandPalette}
              aria-label="Open Command Palette (Ctrl+K)"
              title="Command Palette (Ctrl+K / ⌘K)"
            >
              <Search size={13} aria-hidden="true" />
              <span className="cmdk-trigger-label">Command</span>
              <kbd className="kbd-cap">⌘K</kbd>
            </button>
          )}
          <LiveUtcClock />
          {demoControls}
          {towerVisible && <button className="icon-button reset-button" type="button" aria-label="Reset Demo" title="Reset Demo" onClick={onReset} disabled={busy}>
            <RotateCcw size={15} />
          </button>}
          {onToggleSound && <button className="icon-button sound-button" type="button" aria-pressed={soundEnabled} aria-label={soundEnabled ? 'Mute UI audio' : 'Enable UI audio'} title={soundEnabled ? 'UI Sound: ON' : 'UI Sound: OFF'} onClick={onToggleSound}>
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>}
          <div className="segment-control theme-control" role="group" aria-label="Color theme">
            <Segment selected={theme === 'light'} layoutId="theme" onClick={() => onThemeChange('light')}><Sun size={14} aria-hidden="true" /><span className="sr-only">Light theme</span></Segment>
            <Segment selected={theme === 'dark'} layoutId="theme" onClick={() => onThemeChange('dark')}><Moon size={14} aria-hidden="true" /><span className="sr-only">Dark theme</span></Segment>
          </div>
        </div>
      </div>
      {towerVisible && <nav className="tab-strip" aria-label="Control tower">
        <div className="tab-inner" role="tablist" onKeyDown={onTabsKey}>
          {tabs.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={`tab-${id}`}
                className={active ? 'tower-tab is-active' : 'tower-tab'}
                aria-selected={active}
                aria-controls={`panel-${id}`}
                tabIndex={active ? 0 : -1}
                onClick={event => {
                  sparkFromClick(event, id === 'energy' ? 'solar' : 'mint');
                  onTab(id, false);
                }}
              >
                <span className="tower-tab-icon" aria-hidden="true"><Icon size={15} /></span>
                <span className="tower-tab-label">{label}</span>
              </button>
            );
          })}
        </div>
        {demoProgress && <DemoProgressLine {...demoProgress} />}
      </nav>}
    </div>
  </header></LayoutGroup></MotionConfig>;
}
