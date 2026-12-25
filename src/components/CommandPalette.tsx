import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Boxes,
  CalendarClock,
  ClipboardCopy,
  Command,
  Keyboard,
  LayoutDashboard,
  MapPin,
  Maximize,
  Moon,
  Play,
  RotateCcw,
  Route,
  Search,
  Sun,
  Volume2,
  X,
  Zap,
} from 'lucide-react';

export interface CommandItem {
  id: string;
  group: 'Navigate' | 'Corridor' | 'Simulation' | 'Operations';
  label: string;
  detail?: string;
  shortcut?: string;
  icon: typeof Command;
  keywords?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: CommandItem[];
}

/**
 * Raycast/Linear-style Command Palette.
 * Strictly ZERO open/close animation per Emil Kowalski's frequency rule (100+ times/day keyboard UI).
 */
export function CommandPalette({ open, onClose, commands }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    inputRef.current?.focus();

    function onCaptureKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', onCaptureKey, { capture: true });
    return () => window.removeEventListener('keydown', onCaptureKey, { capture: true });
  }, [onClose, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(item =>
      `${item.group} ${item.label} ${item.detail ?? ''} ${item.keywords ?? ''}`.toLowerCase().includes(q),
    );
  }, [commands, query]);

  const grouped = useMemo(() => {
    const order: CommandItem['group'][] = ['Navigate', 'Corridor', 'Simulation', 'Operations'];
    return order
      .map(group => ({ group, items: filtered.filter(item => item.group === group) }))
      .filter(section => section.items.length > 0);
  }, [filtered]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-cmd-index="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  let flatIdx = -1;

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!filtered.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex(prev => (prev + 1) % filtered.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(prev => (prev - 1 + filtered.length) % filtered.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = filtered[activeIndex];
      if (target) {
        onClose();
        target.run();
      }
    }
  }

  return (
    <div className="cmdk-overlay" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmdk-dialog" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="cmdk-search">
          <Search size={15} className="cmdk-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-listbox"
            aria-autocomplete="list"
            className="cmdk-input"
            placeholder="Jump to module, corridor, or action…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
          />
          <kbd className="kbd-cap">Esc</kbd>
        </div>

        <div ref={listRef} id="cmdk-listbox" className="cmdk-list" role="listbox" aria-label="Commands">
          {grouped.length === 0 ? (
            <div className="cmdk-empty">No commands match “{query}”.</div>
          ) : (
            grouped.map(section => (
              <div key={section.group} className="cmdk-group" role="group" aria-label={section.group}>
                <div className="cmdk-group-label kvt-metric">{section.group}</div>
                {section.items.map(item => {
                  flatIdx += 1;
                  const idx = flatIdx;
                  const isActive = idx === activeIndex;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      data-cmd-index={idx}
                      className={isActive ? 'cmdk-item is-active' : 'cmdk-item'}
                      onPointerEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onClose();
                        item.run();
                      }}
                    >
                      <span className="cmdk-item-icon" aria-hidden="true"><Icon size={14} /></span>
                      <span className="cmdk-item-label">{item.label}</span>
                      {item.detail && <span className="cmdk-item-detail kvt-metric">{item.detail}</span>}
                      {item.shortcut && <kbd className="kbd-cap">{item.shortcut}</kbd>}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="cmdk-footer kvt-metric">
          <span><kbd className="kbd-cap">↑↓</kbd> navigate</span>
          <span><kbd className="kbd-cap">↵</kbd> execute</span>
          <span><kbd className="kbd-cap">⌘K</kbd> toggle</span>
        </div>
      </div>
    </div>
  );
}

interface ShortcutSheetProps {
  open: boolean;
  onClose: () => void;
}

const shortcutRows = [
  { keys: ['⌘K', 'Ctrl K'], label: 'Open Command Palette' },
  { keys: ['1', '4'], label: 'Switch Control Tower tabs' },
  { keys: ['J'], label: 'Switch corridor to Jeju KR' },
  { keys: ['D'], label: 'Switch corridor to Da Nang VN' },
  { keys: ['M'], label: 'Toggle Optimized / Baseline mode' },
  { keys: ['?'], label: 'Show / hide keyboard shortcuts' },
  { keys: ['Esc'], label: 'Close overlay or toggle map HUD' },
] as const;

export function ShortcutSheet({ open, onClose }: ShortcutSheetProps) {
  useEffect(() => {
    if (!open) return;
    function onCaptureKey(event: KeyboardEvent) {
      if (event.key === 'Escape' || event.key === '?') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', onCaptureKey, { capture: true });
    return () => window.removeEventListener('keydown', onCaptureKey, { capture: true });
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div className="cmdk-overlay" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmdk-dialog shortcuts-dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
        <div className="shortcuts-head">
          <span className="inline-title"><Keyboard size={15} /><strong>Keyboard shortcuts</strong></span>
          <button type="button" className="spot-close" onClick={onClose} aria-label="Close shortcuts">
            <X size={15} />
          </button>
        </div>
        <ul className="shortcuts-list">
          {shortcutRows.map(row => (
            <li key={row.label} className="shortcuts-row">
              <span>{row.label}</span>
              <span className="shortcuts-keys">
                {row.keys.map((key, idx) => (
                  <span key={key}>
                    {idx > 0 && <span className="shortcuts-sep">{row.label.includes('tabs') ? '–' : '/'}</span>}
                    <kbd className="kbd-cap">{key}</kbd>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export const commandIcons = {
  LayoutDashboard,
  Route,
  CalendarClock,
  Boxes,
  BarChart3,
  MapPin,
  Zap,
  Play,
  ClipboardCopy,
  Sun,
  Moon,
  Maximize,
  Volume2,
  RotateCcw,
  Keyboard,
};
