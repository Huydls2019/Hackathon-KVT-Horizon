import { formatWindow } from './chargeWindow';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
    AnimatePresence,
    LayoutGroup,
    motion,
    useInView,
    useReducedMotion
} from 'framer-motion';
import {
    ArrowRight,
    Box,
    ChevronLeft,
    ChevronRight,
    Expand,
    Image as ImageIcon, PackageCheck,
    PlugZap, Rotate3d,
    Route, Truck,
    X
} from 'lucide-react';
import {
    CORRIDORS, SURPLUS_WINDOW,
    DRIVER_STAGES, cargoPhotos
} from '../mocks/corridorData';
import type { CorridorId, PhotoReference } from '../types/kvt';
import { ColdChainScene } from './scenes/ColdChainScene';
import type { ColdChainSceneKind } from './scenes/ColdChainScene';
import { uiEase, uiEaseDrawer } from './motionStyle';

type Corridor = (typeof CORRIDORS)[CorridorId];

const stageStory = [
  {
    title: 'Morning delivery',
    caption: '04:00 quiet urban battery',
    icon: Truck,
    threeScene: 'highway-convoy' as ColdChainSceneKind,
  },
  {
    title: 'Midday shore power',
    caption: `${formatWindow(SURPLUS_WINDOW)} 3-phase pre-cool`,
    icon: PlugZap,
    threeScene: 'depot-shorepower' as ColdChainSceneKind,
  },
  {
    title: 'Cargo screening',
    caption: '2–6 °C · Class 0 bay scan',
    icon: PackageCheck,
    threeScene: 'reefer-bay' as ColdChainSceneKind,
  },
  {
    title: 'Green return',
    caption: 'Consolidated farm backhaul',
    icon: Route,
    threeScene: 'highway-convoy' as ColdChainSceneKind,
  },
] as const;

interface GalleryFrame {
  stageIndex: number;
  title: string;
  time: string;
  photo: PhotoReference;
}

export function DailyOperations({ corridor }: { corridor: Corridor }) {
  const [stageIndex, setStageIndex] = useState(0);
  const [galleryFrameIndex, setGalleryFrameIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [zoomed, setZoomed] = useState(false);
  const [zoomMode, setZoomMode] = useState<'render' | '3d'>('render');
  const [instantMotion, setInstantMotion] = useState(false);

  const flowRef = useRef<HTMLElement>(null);
  const inView = useInView(flowRef, { amount: 0.2 });
  const reduced = useReducedMotion();
  const skipMotion = Boolean(reduced || instantMotion);

  const base = import.meta.env.BASE_URL;
  const gallery: GalleryFrame[] = [
    {
      stageIndex: 0,
      time: '04:00',
      title: 'Urban quiet-zone e-TRU',
      photo: { url: `${base}3d-urban-dawn.jpg`, alt: '3D render of electric refrigerated truck at 04:00 dawn' },
    },
    {
      stageIndex: 0,
      time: '04:30',
      title: 'Chilled F&B dairy drop',
      photo: corridor.morningStops[0]?.photo ?? cargoPhotos.milk,
    },
    {
      stageIndex: 1,
      time: '10:00',
      title: 'Solar & wind shore-power hub',
      photo: { url: `${base}3d-depot-shorepower.jpg`, alt: '3D cutaway render of solar cold-storage shore-power hub' },
    },
    {
      stageIndex: 1,
      time: '11:30',
      title: 'Pre-cooled beverage crate',
      photo: corridor.morningStops[1]?.photo ?? cargoPhotos.tea,
    },
    {
      stageIndex: 2,
      time: '12:30',
      title: '8-pallet thermal laser scan',
      photo: { url: `${base}3d-pallet-scanner.jpg`, alt: '3D cutaway render of 8-pallet refrigerated bay laser scan' },
    },
    {
      stageIndex: 2,
      time: '13:30',
      title: 'Class 0 produce crate',
      photo: corridor.pickupStops[0]?.photo ?? cargoPhotos.citrus,
    },
    {
      stageIndex: 3,
      time: '14:00+',
      title: 'Rural farm backhaul dock',
      photo: { url: `${base}3d-green-backhaul.jpg`, alt: '3D architectural diorama of rural cold-packing farm dock' },
    },
    {
      stageIndex: 3,
      time: '16:00',
      title: 'Consolidated e-TRU highway',
      photo: { url: `${base}3d-convoy-comparison.jpg`, alt: '3D highway comparison of consolidated e-TRU rig vs vans' },
    },
  ];

  const stats = [
    {
      value: corridor.route.morningLoopKm === undefined ? '04:00' : corridor.route.morningLoopKm.toFixed(2) + ' km',
      label: 'Morning loop',
      primaryFrame: 0,
    },
    {
      value: corridor.middayCarbonRange.join('–'),
      label: 'g CO₂/kWh',
      primaryFrame: 2,
    },
    {
      value: `${corridor.truck.maxPallets} pallets`,
      label: `${corridor.truck.maxPayloadKg.toLocaleString('en-US')} kg`,
      primaryFrame: 4,
    },
    {
      value: `${corridor.pickupStops.length} stops`,
      label: 'Return farms',
      primaryFrame: 6,
    },
  ];

  const story = stageStory[stageIndex];
  const Icon = story.icon;
  const currentStat = stats[stageIndex];
  const activeFrame = gallery[galleryFrameIndex] ?? gallery[0];
  const inlinePhoto = gallery[currentStat.primaryFrame].photo;

  function selectStage(nextStage: number, openZoom = true) {
    const wrapped = (nextStage + DRIVER_STAGES.length) % DRIVER_STAGES.length;
    setInstantMotion(false);
    setDirection(wrapped >= stageIndex ? 1 : -1);
    setStageIndex(wrapped);
    setGalleryFrameIndex(stats[wrapped].primaryFrame);
    if (openZoom) setZoomed(true);
  }

  function stepInlineStage(delta: number) {
    const wrapped = (stageIndex + delta + DRIVER_STAGES.length) % DRIVER_STAGES.length;
    setInstantMotion(false);
    setDirection(delta >= 0 ? 1 : -1);
    setStageIndex(wrapped);
    setGalleryFrameIndex(stats[wrapped].primaryFrame);
  }

  function stepGalleryFrame(delta: number) {
    const next = (galleryFrameIndex + delta + gallery.length) % gallery.length;
    setInstantMotion(false);
    setDirection(delta >= 0 ? 1 : -1);
    setGalleryFrameIndex(next);
    setStageIndex(gallery[next].stageIndex);
  }

  function jumpToFrame(nextFrame: number) {
    if (nextFrame === galleryFrameIndex) return;
    setInstantMotion(false);
    setDirection(nextFrame > galleryFrameIndex ? 1 : -1);
    setGalleryFrameIndex(nextFrame);
    setStageIndex(gallery[nextFrame].stageIndex);
  }

  function onStageKey(event: KeyboardEvent<HTMLDivElement>) {
    const next = (
      { ArrowUp: stageIndex - 1, ArrowDown: stageIndex + 1, Home: 0, End: DRIVER_STAGES.length - 1 } as Record<string, number>
    )[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const wrapped = (next + DRIVER_STAGES.length) % DRIVER_STAGES.length;
    setInstantMotion(true);
    setStageIndex(wrapped);
    setGalleryFrameIndex(stats[wrapped].primaryFrame);
    event.currentTarget.querySelectorAll('button')[wrapped]?.focus();
  }

  useEffect(() => {
    if (!zoomed) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') setZoomed(false);
      else if (event.key === 'ArrowRight') {
        setInstantMotion(true);
        setDirection(1);
        setGalleryFrameIndex(prev => {
          const next = (prev + 1) % gallery.length;
          setStageIndex(gallery[next].stageIndex);
          return next;
        });
      } else if (event.key === 'ArrowLeft') {
        setInstantMotion(true);
        setDirection(-1);
        setGalleryFrameIndex(prev => {
          const next = (prev - 1 + gallery.length) % gallery.length;
          setStageIndex(gallery[next].stageIndex);
          return next;
        });
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gallery.length, zoomed]);

  return (
    <section id="overview-flow" ref={flowRef} className="overview-section" aria-labelledby="flow-title">
      <div className="overview-section-heading">
        <h2 id="flow-title">Daily operations</h2>
        <button
          type="button"
          className="flow-expand-pill"
          onClick={() => setZoomed(prev => !prev)}
          aria-expanded={zoomed}
        >
          <Expand size={14} aria-hidden="true" />
          <span>{zoomed ? 'Close 3D stage' : 'Open 3D gallery (8)'}</span>
        </button>
      </div>

      <LayoutGroup id="daily-flow">
        <div className="flow-layout">
          <div
            className="flow-tabs"
            role="tablist"
            aria-label="Daily corridor stages"
            aria-orientation="vertical"
            onKeyDown={onStageKey}
          >
            {DRIVER_STAGES.map(({ id, time, label }, index) => {
              const StageIcon = stageStory[index].icon;
              return (
                <button
                  type="button"
                  key={id}
                  id={'stage-' + id}
                  role="tab"
                  aria-controls="flow-preview"
                  aria-selected={index === stageIndex}
                  tabIndex={index === stageIndex ? 0 : -1}
                  onClick={() => selectStage(index, true)}
                >
                  {index === stageIndex && (
                    <motion.span
                      className="stage-selection"
                      layoutId={reduced ? undefined : 'stage-selection'}
                      aria-hidden="true"
                    />
                  )}
                  <StageIcon size={18} />
                  <span>
                    <time>{time}</time>
                    <strong>{label}</strong>
                  </span>
                  <ArrowRight className="stage-arrow" size={16} />
                </button>
              );
            })}
          </div>

          <div
            id="flow-preview"
            className="flow-preview"
            tabIndex={0}
            role="tabpanel"
            aria-labelledby={'stage-' + DRIVER_STAGES[stageIndex].id}
          >
            <AnimatePresence mode="popLayout" custom={direction} initial={false}>
              <motion.div
                key={stageIndex}
                custom={direction}
                className="flow-card"
                initial={skipMotion ? false : { opacity: 0, x: direction * 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={skipMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, x: direction * -16, transition: { duration: 0.14, ease: uiEase } }}
                transition={{ duration: skipMotion ? 0 : 0.2, ease: uiEase }}
              >
                <div className="flow-copy">
                  <div>
                    <Icon size={21} />
                    <h3>{story.title}</h3>
                    <p>{story.caption}</p>
                    <div className="flow-reading">
                      <strong className="kvt-metric">{currentStat.value}</strong>
                      <span>{currentStat.label}</span>
                    </div>
                  </div>
                  <div className="flow-inline-nav">
                    <button type="button" onClick={() => stepInlineStage(-1)} aria-label="Previous stage">
                      <ChevronLeft size={16} />
                    </button>
                    <span className="kvt-metric">
                      0{stageIndex + 1} / 0{DRIVER_STAGES.length}
                    </span>
                    <button type="button" onClick={() => stepInlineStage(1)} aria-label="Next stage">
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>

                <figure className="flow-photo">
                  <button
                    type="button"
                    className="flow-photo-trigger"
                    onClick={() => {
                      setGalleryFrameIndex(currentStat.primaryFrame);
                      setZoomed(true);
                    }}
                    aria-label={`Zoom ${story.title} 3D visual`}
                  >
                    <img
                      src={inlinePhoto.url}
                      alt={inlinePhoto.alt}
                      className={inView && !reduced ? 'flow-img is-living' : 'flow-img'}
                    />
                    {inView && !reduced && <span className="photo-live-sheen" aria-hidden="true" />}
                    <span className="flow-zoom-badge">
                      <Expand size={13} aria-hidden="true" />
                      <span>3D · 50%</span>
                    </span>
                  </button>
                </figure>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </LayoutGroup>

      {/* Half-Viewport Floating 3D Showcase rendered via Portal (never clipped or stretched by scroll wrappers) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {zoomed && (
              <motion.div
                className="flow-zoom-overlay"
                initial={reduced ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.16 } }}
                transition={{ duration: reduced ? 0 : 0.2 }}
              >
                <div className="flow-zoom-scrim" onClick={() => setZoomed(false)} aria-hidden="true" />
                <motion.aside
                  className="flow-zoom-card"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`3D view: ${activeFrame.title}`}
                  initial={
                    reduced
                      ? false
                      : { x: 28, opacity: 0, scale: 0.97 }
                  }
                  animate={{
                    x: 0,
                    opacity: 1,
                    scale: 1,
                    transition: { duration: reduced ? 0 : 0.26, ease: uiEaseDrawer },
                  }}
                  exit={
                    reduced
                      ? { opacity: 0 }
                      : {
                          x: 24,
                          opacity: 0,
                          scale: 0.97,
                          transition: { duration: 0.18, ease: uiEase },
                        }
                  }
                >
                  <header className="flow-zoom-header">
                    <div className="flow-zoom-title">
                      <span className="kvt-metric flow-zoom-time">{activeFrame.time}</span>
                      <h3>{activeFrame.title}</h3>
                    </div>
                    <div className="flow-zoom-actions">
                      <div className="flow-mode-toggle" role="group" aria-label="3D view mode">
                        <button
                          type="button"
                          className={zoomMode === 'render' ? 'active' : ''}
                          onClick={() => setZoomMode('render')}
                        >
                          <ImageIcon size={13} /> 3D Render
                        </button>
                        <button
                          type="button"
                          className={zoomMode === '3d' ? 'active' : ''}
                          onClick={() => setZoomMode('3d')}
                        >
                          <Box size={13} /> 3D Live
                        </button>
                      </div>
                      <span className="kvt-metric flow-zoom-counter">
                        0{galleryFrameIndex + 1}/0{gallery.length}
                      </span>
                      <button
                        type="button"
                        className="flow-zoom-close"
                        onClick={() => setZoomed(false)}
                        aria-label="Close zoomed showcase"
                      >
                        <X size={17} />
                      </button>
                    </div>
                  </header>

                  <div className="flow-zoom-stage">
                    {zoomMode === '3d' ? (
                      <div className="flow-zoom-three-wrap">
                        <ColdChainScene
                          scene={story.threeScene}
                          consolidated
                          pallets={6}
                          approved
                          chargeTone="clean"
                          ariaLabel={`Interactive 3D model for ${story.title}`}
                        />
                        <span className="three-orbit-hint" aria-hidden="true"><Rotate3d size={13} /></span>
                      </div>
                    ) : (
                      <AnimatePresence mode="popLayout" custom={direction} initial={false}>
                        <motion.figure
                          key={galleryFrameIndex}
                          custom={direction}
                          className="flow-zoom-figure"
                          drag={reduced ? false : 'x'}
                          dragConstraints={{ left: 0, right: 0 }}
                          dragElastic={0.2}
                          onDragEnd={(_, info) => {
                            if (info.offset.x < -50 || info.velocity.x < -260) stepGalleryFrame(1);
                            else if (info.offset.x > 50 || info.velocity.x > 260) stepGalleryFrame(-1);
                          }}
                          initial={
                            skipMotion
                              ? false
                              : { x: direction * 48, opacity: 0, scale: 0.98 }
                          }
                          animate={{ x: 0, opacity: 1, scale: 1 }}
                          exit={
                            skipMotion
                              ? { opacity: 0, transition: { duration: 0 } }
                              : { x: direction * -40, opacity: 0, scale: 0.98, transition: { duration: 0.14, ease: uiEase } }
                          }
                          transition={{ duration: skipMotion ? 0 : 0.24, ease: uiEase }}
                        >
                          <img
                            src={activeFrame.photo.url}
                            alt={activeFrame.photo.alt}
                            draggable={false}
                            className={!reduced ? 'flow-img is-living' : 'flow-img'}
                          />
                          {!reduced && <span className="photo-live-sheen" aria-hidden="true" />}
                        </motion.figure>
                      </AnimatePresence>
                    )}

                    <div className="flow-zoom-floating-stat">
                      <strong className="kvt-metric">{currentStat.value}</strong>
                      <span>{story.caption}</span>
                    </div>

                    {zoomMode === 'render' && (
                      <>
                        <button
                          type="button"
                          className="flow-zoom-nav prev"
                          onClick={() => stepGalleryFrame(-1)}
                          aria-label="Previous 3D image"
                        >
                          <ChevronLeft size={19} />
                        </button>
                        <button
                          type="button"
                          className="flow-zoom-nav next"
                          onClick={() => stepGalleryFrame(1)}
                          aria-label="Next 3D image"
                        >
                          <ChevronRight size={19} />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flow-zoom-stages" role="group" aria-label="Jump to operation stage">
                    {DRIVER_STAGES.map(({ id, time, label }, idx) => (
                      <button
                        key={id}
                        type="button"
                        className={idx === stageIndex ? 'flow-stage-btn active' : 'flow-stage-btn'}
                        onClick={() => {
                          setZoomMode('render');
                          selectStage(idx, true);
                        }}
                      >
                        <time className="kvt-metric">{time}</time>
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>

                  <nav className="flow-zoom-thumbs" aria-label="3D render filmstrip">
                    {gallery.map((item, idx) => (
                      <button
                        key={`${item.time}-${item.title}`}
                        type="button"
                        aria-current={idx === galleryFrameIndex ? 'true' : undefined}
                        className={idx === galleryFrameIndex ? 'flow-thumb active' : 'flow-thumb'}
                        onClick={() => {
                          setZoomMode('render');
                          jumpToFrame(idx);
                        }}
                      >
                        <img src={item.photo.url} alt="" />
                        <time className="kvt-metric">{item.time}</time>
                      </button>
                    ))}
                  </nav>
                </motion.aside>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </section>
  );
}

