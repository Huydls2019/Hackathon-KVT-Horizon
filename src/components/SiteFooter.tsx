import { useEffect, useRef } from 'react';
import { ArrowUp, Moon, Sun, Truck } from 'lucide-react';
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

const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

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
  const backtopRef = useRef<HTMLButtonElement>(null);
  const progressCircleRef = useRef<SVGCircleElement>(null);

  useEffect(() => {
    let rafId = 0;

    function updateProgress() {
      rafId = 0;
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, scrollTop / maxScroll));

      if (progressCircleRef.current) {
        progressCircleRef.current.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
      }
      if (backtopRef.current) {
        backtopRef.current.dataset.visible = scrollTop > 360 ? 'true' : 'false';
      }
    }

    function onScroll() {
      if (!rafId) rafId = window.requestAnimationFrame(updateProgress);
    }

    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const universities = PARTNER_LOGOS.filter(item => item.row === 'universities');
  const sponsors = PARTNER_LOGOS.filter(item => item.row === 'sponsors');

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <>
      <footer className="site-foot" aria-label="Site footer">
        <div className="site-foot-inner">
          <div className="foot-grid">
            <div className="foot-brand-col">
              <button
                type="button"
                className="foot-wordmark"
                onClick={() => onNavigateOverview()}
                aria-label="KVT Control Tower home"
              >
                <span className="foot-brand-mark" aria-hidden="true">
                  <Truck size={18} strokeWidth={2.1} />
                </span>
                <strong>KVT Control Tower</strong>
              </button>
              <p className="foot-mission">
                Hybrid e-TRU and solar shore-power dispatch for low-carbon F&amp;B cold chains in Da Nang (VN) and Jeju (KR).
              </p>

              <h3 className="foot-partner-title" id="foot-partners-label">
                Participating organizations
              </h3>
              <ul className="foot-partner-logos is-uni" aria-labelledby="foot-partners-label">
                {universities.map(logo => (
                  <li key={logo.id} title={logo.name}>
                    <img src={`${base}${logo.src}`} alt={logo.name} loading="lazy" decoding="async" />
                  </li>
                ))}
              </ul>
              <ul className="foot-partner-logos is-sponsor" aria-label="Program sponsors and research centers">
                {sponsors.map(logo => (
                  <li key={logo.id} title={logo.name}>
                    <img src={`${base}${logo.src}`} alt={logo.name} loading="lazy" decoding="async" />
                  </li>
                ))}
              </ul>
            </div>

            <nav className="foot-col" aria-label="Explore sections">
              <h3>Explore</h3>
              <ul>
                <li>
                  <button type="button" onClick={() => onNavigateOverview()}>
                    Overview
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigateOverview('overview-footprint')}>
                    Cold Freight Footprint
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigateOverview('overview-flow')}>
                    Daily Operations
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigateOverview('overview-rules')}>
                    Core Constraints
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigateOverview('overview-team')}>
                    Meet Team 08
                  </button>
                </li>
              </ul>
            </nav>

            <nav className="foot-col" aria-label="Control Tower modules">
              <h3>Control Tower</h3>
              <ul>
                <li>
                  <button type="button" onClick={() => onLaunchTab('routing')}>
                    Route Simulation
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onLaunchTab('energy')}>
                    Carbon Scheduler
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onLaunchTab('booking')}>
                    Backhaul Booking
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onLaunchTab('impact')}>
                    Impact &amp; Driver
                  </button>
                </li>
              </ul>
            </nav>

            <nav className="foot-col" aria-label="Governance and links">
              <h3>Governance</h3>
              <ul>
                <li>
                  <button
                    type="button"
                    className={corridor === 'jeju' ? 'is-active' : undefined}
                    onClick={() => onCorridor('jeju')}
                  >
                    Jeju KR Corridor
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className={corridor === 'da-nang' ? 'is-active' : undefined}
                    onClick={() => onCorridor('da-nang')}
                  >
                    Da Nang VN Corridor
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onExportBrief}>
                    Copy Shift Brief
                  </button>
                </li>
                <li>
                  <a
                    href="https://github.com/Huydls2019/Hackathon-KVT-Horizon"
                    target="_blank"
                    rel="noreferrer"
                  >
                    GitHub
                  </a>
                </li>
              </ul>
            </nav>
          </div>

          <div className="foot-bottom">
            <p>Global Net-Zero AI Co-Lab and Hackathon 2026 · Team 08 · VKU · JNU · KMUTNB</p>
            <button
              type="button"
              className="foot-theme-toggle"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={() => onThemeChange(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </footer>

      <button
        ref={backtopRef}
        type="button"
        className="kvt-backtop"
        data-visible="false"
        onClick={scrollToTop}
        aria-label="Back to top"
        title="Back to top"
      >
        <svg className="kvt-backtop-ring" viewBox="0 0 60 60" aria-hidden="true">
          <circle className="kvt-backtop-track" cx="30" cy="30" r={RING_RADIUS} />
          <circle
            ref={progressCircleRef}
            className="kvt-backtop-progress"
            cx="30"
            cy="30"
            r={RING_RADIUS}
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={RING_CIRCUMFERENCE}
          />
        </svg>
        <span className="kvt-backtop-icon" aria-hidden="true">
          <ArrowUp size={16} strokeWidth={2.2} />
        </span>
      </button>
    </>
  );
}
