import { ArrowUp, ArrowUpRight, ClipboardCopy, Moon, Sun } from 'lucide-react';
import { PARTNER_LOGOS } from '../data/teamMembers';
import type { CorridorId } from '../types/kvt';
import type { TabId, Theme } from './TopControlBar';
import './site-footer.css';

interface SiteFooterProps {
  theme: Theme;
  onThemeChange: (next: Theme) => void;
  corridor: CorridorId;
  onCorridor: (id: CorridorId) => void;
  onNavigateOverview: (sectionId?: string) => void;
  onLaunchTab: (tab: TabId) => void;
  onExportBrief: () => void;
}

const OVERVIEW_LINKS: Array<{ num: string; label: string; sectionId?: string }> = [
  { num: '01', label: 'Cold Freight Footprint', sectionId: 'overview-footprint' },
  { num: '02', label: 'Daily Operations', sectionId: 'overview-flow' },
  { num: '03', label: 'Core Constraints', sectionId: 'overview-rules' },
  { num: '04', label: 'Team 08 Roster', sectionId: 'overview-team' },
];

const TOWER_LINKS: Array<{ num: string; label: string; tab: TabId }> = [
  { num: '01', label: 'Route Simulation', tab: 'routing' },
  { num: '02', label: 'Carbon Scheduler', tab: 'energy' },
  { num: '03', label: 'Backhaul Booking', tab: 'booking' },
  { num: '04', label: 'Impact & Driver', tab: 'impact' },
];

export function SiteFooter({
  theme,
  onThemeChange,
  corridor,
  onCorridor,
  onNavigateOverview,
  onLaunchTab,
  onExportBrief,
}: SiteFooterProps) {
  const base = import.meta.env.BASE_URL;

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <footer className="kvt-footer" aria-label="Site footer">
      <div className="kvt-footer-shell">
        <div className="kvt-foot-top">
          <div className="kvt-foot-brand">
            <button
              type="button"
              className="kvt-foot-wordmark"
              onClick={() => onNavigateOverview()}
              aria-label="KVT Control Tower home"
            >
              <span className="kvt-foot-logo-badge">
                <img src={`${base}logos/kvt-horizon-logo.png`} alt="KVT Horizon" />
              </span>
              <span className="kvt-foot-sub">Control Tower</span>
            </button>
            <p className="kvt-foot-desc">
              Hybrid e-TRU and solar shore-power dispatch for low-carbon F&amp;B cold chains across Da Nang (VN) and Jeju (KR).
            </p>
            <div className="kvt-foot-pills" role="group" aria-label="Corridors and quick actions">
              <button
                type="button"
                className={corridor === 'jeju' ? 'kvt-foot-pill is-active' : 'kvt-foot-pill'}
                aria-pressed={corridor === 'jeju'}
                onClick={() => onCorridor('jeju')}
              >
                Jeju KR
              </button>
              <button
                type="button"
                className={corridor === 'da-nang' ? 'kvt-foot-pill is-active' : 'kvt-foot-pill'}
                aria-pressed={corridor === 'da-nang'}
                onClick={() => onCorridor('da-nang')}
              >
                Da Nang VN
              </button>
              <button type="button" className="kvt-foot-pill" onClick={onExportBrief}>
                <ClipboardCopy size={12} aria-hidden="true" />
                <span>Copy Brief</span>
              </button>
              <a
                className="kvt-foot-pill"
                href="https://github.com/Huydls2019/Hackathon-KVT-Horizon"
                target="_blank"
                rel="noreferrer"
              >
                <span>GitHub</span>
                <ArrowUpRight size={12} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="kvt-foot-navs">
            <nav className="kvt-foot-index" aria-label="Overview sections">
              <h3>Overview</h3>
              <ul>
                {OVERVIEW_LINKS.map(item => (
                  <li key={item.num}>
                    <button type="button" onClick={() => onNavigateOverview(item.sectionId)}>
                      <span className="kvt-metric kvt-foot-num">{item.num}</span>
                      <span className="kvt-foot-label">{item.label}</span>
                      <ArrowUpRight className="kvt-foot-arrow" size={13} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </nav>

            <nav className="kvt-foot-index" aria-label="Control Tower tabs">
              <h3>Control Tower</h3>
              <ul>
                {TOWER_LINKS.map(item => (
                  <li key={item.num}>
                    <button type="button" onClick={() => onLaunchTab(item.tab)}>
                      <span className="kvt-metric kvt-foot-num">{item.num}</span>
                      <span className="kvt-foot-label">{item.label}</span>
                      <ArrowUpRight className="kvt-foot-arrow" size={13} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>

        <div className="kvt-foot-partners">
          <span className="kvt-foot-partners-label" id="kvt-partners-heading">
            Participating Organizations
          </span>
          <ul className="kvt-partner-strip" aria-labelledby="kvt-partners-heading">
            {PARTNER_LOGOS.map(logo => (
              <li key={logo.id} className="kvt-partner-tile" title={logo.name}>
                <img src={`${base}${logo.src}`} alt={logo.name} loading="lazy" decoding="async" />
              </li>
            ))}
          </ul>
        </div>

        <div className="kvt-foot-bottom">
          <p className="kvt-foot-legal">
            KVT Control Tower · Team 08 · Global Net-Zero AI Co-Lab &amp; Hackathon 2026
          </p>
          <div className="kvt-foot-utils">
            <button
              type="button"
              className="kvt-foot-util-btn"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={() => onThemeChange(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={13} aria-hidden="true" /> : <Moon size={13} aria-hidden="true" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              className="kvt-foot-util-btn"
              onClick={scrollToTop}
              aria-label="Back to top"
            >
              <span>Back to top</span>
              <ArrowUp size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
