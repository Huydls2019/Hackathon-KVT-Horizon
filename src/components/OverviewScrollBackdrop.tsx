import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import type { CorridorId } from '../types/kvt';

const corridorPaths = {
  mainArc: 'M503 152 C460 228 386 242 332 292 S252 372 206 420',
  jejuLoop: 'M503 152 C466 122 440 158 470 186 C495 208 525 184 503 152',
  daNangLoop: 'M206 420 C248 394 268 436 238 462 C210 484 176 448 206 420',
  coastalFeeder: 'M565 112 C538 130 520 140 503 152 C425 188 318 262 206 420 C184 452 168 480 152 505',
} as const;

function TruckGlyph({ accent }: { accent?: 'solar' | 'pine' }) {
  return (
    <g className={accent === 'solar' ? 'backdrop-truck solar' : 'backdrop-truck'}>
      <ellipse cx="1" cy="2.2" rx="18" ry="6.5" className="truck-ground-shadow" />
      <polygon points="15,-3.2 31,-8.5 31,8.5 15,3.2" className="truck-headbeam" />
      <rect x="-14" y="-5.2" width="21" height="10.4" rx="2" className="truck-box" />
      <polygon points="-13.2,-5 6.4,-5 7.4,-6.4 -12.2,-6.4" className="truck-roof" />
      <line x1="-11" y1="-2.2" x2="3.5" y2="-2.2" className="truck-reefer-line" />
      <line x1="-11" y1="2.2" x2="3.5" y2="2.2" className="truck-reefer-line" />
      <rect x="-11" y="4.1" width="14" height="1.5" rx=".7" className="truck-lfp-rail" />
      <rect x="4.8" y="-3.5" width="3.2" height="7" rx="1" className="truck-tru-pod" />
      <path d="M7.6 -4.6 H13.4 L16 -2.3 V2.3 L13.4 4.6 H7.6 Z" className="truck-cab" />
      <path d="M11.4 -3.6 L14.5 -1.8 V1.8 L11.4 3.6 Z" className="truck-windshield" />
      <rect x="-14.6" y="-4" width="1.2" height="2" rx=".4" className="truck-taillight" />
      <rect x="-14.6" y="2" width="1.2" height="2" rx=".4" className="truck-taillight" />
    </g>
  );
}

/**
 * Lightweight cartographic corridor backdrop.
 * Zero scroll/pointer JS springs and zero SVG CSS blur/hue-rotate filters.
 * Pauses CSS animations automatically when scrolled out of view.
 */
export function OverviewScrollBackdrop({
  corridor,
  variant = 'overview',
}: {
  corridor: CorridorId;
  variant?: 'overview' | 'tower';
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const reduced = useReducedMotion();
  const isJeju = corridor === 'jeju';

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(Boolean(entry?.isIntersecting)),
      { threshold: 0.02 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const shiftTransform =
    reduced || variant === 'tower'
      ? 'translate3d(0, 0, 0)'
      : isJeju
        ? 'translate3d(-12px, 8px, 0)'
        : 'translate3d(14px, -10px, 0)';

  return (
    <div
      ref={wrapRef}
      className={variant === 'tower' ? 'overview-backdrop is-tower' : 'overview-backdrop'}
      data-visible={visible ? 'true' : 'false'}
      aria-hidden="true"
    >
      <div className="backdrop-stage">
        <div
          className="backdrop-map-drift"
          style={{ transform: shiftTransform }}
        >
          <svg className="backdrop-svg" viewBox="0 0 1200 500" preserveAspectRatio="xMidYMid slice">
            <g className="backdrop-graticule">
              {[220, 420, 620, 820, 1020].map(gx => (
                <line key={`vx-${gx}`} x1={gx} y1="0" x2={gx} y2="500" className="backdrop-graticule-line" />
              ))}
              {[110, 230, 350, 450].map(gy => (
                <line key={`hy-${gy}`} x1="0" y1={gy} x2="1200" y2={gy} className="backdrop-graticule-line" />
              ))}
              <text x="1065" y="106" textAnchor="end" className="backdrop-graticule-label">35°N</text>
              <text x="1065" y="226" textAnchor="end" className="backdrop-graticule-label">25°N</text>
              <text x="1065" y="346" textAnchor="end" className="backdrop-graticule-label">15°N</text>
              <text x="424" y="24" className="backdrop-graticule-label">110°E</text>
              <text x="824" y="24" className="backdrop-graticule-label">125°E</text>
            </g>

            <ellipse cx="600" cy="252" rx="490" ry="158" fill="none" stroke="currentColor" strokeOpacity=".12" strokeDasharray="2 8" />
            <ellipse cx="600" cy="252" rx="330" ry="104" fill="none" stroke="currentColor" strokeOpacity=".09" strokeDasharray="4 6" />
            <path d="M-40 120 Q 600 72 1240 148" fill="none" stroke="currentColor" strokeOpacity=".14" strokeDasharray="3 7" />
            <path d="M-40 280 Q 600 232 1240 302" fill="none" stroke="currentColor" strokeOpacity=".12" strokeDasharray="3 7" />
            <path d="M-40 420 Q 600 378 1240 438" fill="none" stroke="currentColor" strokeOpacity=".09" strokeDasharray="3 7" />

            <g transform="translate(155, 8) scale(0.82)">
              <image className="backdrop-land" href={`${import.meta.env.BASE_URL}kvt-east-asia.svg`} width="720" height="560" />

              <path d={corridorPaths.coastalFeeder} className="backdrop-route feeder" fill="none" />
              <path d={corridorPaths.mainArc} className="backdrop-route glow" fill="none" stroke="var(--sage)" />
              <path d={corridorPaths.mainArc} className="backdrop-route dash" fill="none" stroke="var(--pine)" />
              <path d={corridorPaths.jejuLoop} className={isJeju ? 'backdrop-route loop active' : 'backdrop-route loop'} fill="none" />
              <path d={corridorPaths.daNangLoop} className={!isJeju ? 'backdrop-route loop active' : 'backdrop-route loop'} fill="none" />

              {[
                { x: 438, y: 204, tag: 'ECS-R1' },
                { x: 352, y: 276, tag: 'TWS-R2' },
                { x: 272, y: 356, tag: 'HNS-R3' },
              ].map(relay => (
                <g key={relay.tag} transform={`translate(${relay.x}, ${relay.y})`} className="backdrop-relay-node">
                  <path d="M-7 0 H-3 M3 0 H7 M0 -7 V-3 M0 3 V7" stroke="currentColor" strokeWidth="1" />
                  <circle r="2.2" className="relay-core" />
                  <text x="8" y="-5" className="backdrop-graticule-label">{relay.tag}</text>
                </g>
              ))}

              {[
                { x: 534, y: 138, delay: '0s' },
                { x: 548, y: 154, delay: '-1.8s' },
              ].map((turb, idx) => (
                <g key={`turb-${idx}`} transform={`translate(${turb.x}, ${turb.y})`} className={isJeju ? 'backdrop-landmark active' : 'backdrop-landmark'}>
                  <line x1="0" y1="0" x2="0" y2="11" stroke="currentColor" strokeWidth="1.2" />
                  <g className={reduced ? 'backdrop-turbine-rotor static' : 'backdrop-turbine-rotor'} style={{ animationDelay: turb.delay }}>
                    <line x1="0" y1="0" x2="0" y2="-6.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                    <line x1="0" y1="0" x2="5.6" y2="3.3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                    <line x1="0" y1="0" x2="-5.6" y2="3.3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                  </g>
                </g>
              ))}

              <g transform="translate(176, 408)" className={!isJeju ? 'backdrop-landmark solar active' : 'backdrop-landmark solar'}>
                <circle r="4.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
                {[0, 45, 90, 135, 180, 225, 270, 315].map(deg => (
                  <line
                    key={deg}
                    x1="0"
                    y1="-6.2"
                    x2="0"
                    y2="-9"
                    stroke="currentColor"
                    strokeWidth="1.1"
                    strokeLinecap="round"
                    transform={`rotate(${deg})`}
                  />
                ))}
              </g>

              <g transform="translate(503, 152)" className={isJeju ? 'backdrop-hub active' : 'backdrop-hub'}>
                <path d="M-30 0 H-15 M15 0 H30 M0 -30 V-15 M0 15 V30" stroke="currentColor" strokeOpacity=".48" strokeWidth="1" />
                <circle r="32" className="hub-outer-ring" />
                <circle r="22" className="hub-pulse" />
                <circle r="10" className="hub-ring" />
                <circle r="4" className="hub-core" />
                <text x="-16" y="-20" textAnchor="end" className="hub-tag">JEJU · 418 g/kWh</text>
                <text x="-16" y="-8" textAnchor="end" className="hub-subtag">33.5°N · 126.5°E</text>
              </g>

              <g transform="translate(206, 420)" className={!isJeju ? 'backdrop-hub active' : 'backdrop-hub'}>
                <path d="M-30 0 H-15 M15 0 H30 M0 -30 V-15 M0 15 V30" stroke="currentColor" strokeOpacity=".48" strokeWidth="1" />
                <circle r="32" className="hub-outer-ring" />
                <circle r="22" className="hub-pulse" />
                <circle r="10" className="hub-ring" />
                <circle r="4" className="hub-core" />
                <path d="M 14 0 H 82" stroke="currentColor" strokeOpacity=".42" strokeWidth="1" strokeDasharray="2 3" />
                <text x="88" y="-3" className="hub-tag">DA NANG · 618.7 g/kWh</text>
                <text x="88" y="10" className="hub-subtag">16.1°N · 108.2°E</text>
              </g>

              {!reduced && visible ? (
                <>
                  <g>
                    <TruckGlyph />
                    <animateMotion path={corridorPaths.mainArc} dur="13s" repeatCount="indefinite" rotate="auto" />
                  </g>
                  <g>
                    <TruckGlyph accent="solar" />
                    <animateMotion path={isJeju ? corridorPaths.jejuLoop : corridorPaths.daNangLoop} dur="9s" repeatCount="indefinite" rotate="auto" />
                  </g>
                </>
              ) : (
                <>
                  <g transform="translate(345, 282) rotate(-38)"><TruckGlyph /></g>
                  <g transform="translate(474, 158) rotate(12)"><TruckGlyph accent="solar" /></g>
                </>
              )}
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}
