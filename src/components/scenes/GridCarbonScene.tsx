import { startSceneLoop } from './sceneLoop';
import { disposeScene } from './disposeScene';
import { createSculptedTurbine, createMiniDetailedTruck } from './gridModels';
import type { GridSignal } from '../../types/kvt';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';
import { getSharedStudioEnvTexture } from '../threeEnvCache';
import { BASELINE_CHARGE_WINDOW, SURPLUS_WINDOW } from '../../mocks/corridorData';
import type { CarbonHour } from '../../types/kvt';

const HOURS = 24;
const CHARGE_HOURS = SURPLUS_WINDOW.endHour - SURPLUS_WINDOW.startHour;
const LAST_START = HOURS - CHARGE_HOURS;
const SPAN_X = 11.4;

function hourToWorldX(h: number) {
  return -SPAN_X / 2 + (h / HOURS) * SPAN_X;
}

function skyDomeY(h: number) {
  const clamped = Math.max(0, Math.min(HOURS, h));
  return 1.78 + Math.sin((clamped / HOURS) * Math.PI) * 0.16;
}

export interface GridCarbonSceneProps {
  carbon: CarbonHour[];
  activeStart: number;
  signal: GridSignal;
  onSelectHour: (hour: number) => void;
  onHoverHour: (hour?: CarbonHour) => void;
}

export function GridCarbonScene({
  carbon,
  activeStart,
  signal,
  onSelectHour,
  onHoverHour,
}: GridCarbonSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [webglFailed, setWebglFailed] = useState(false);
  const [dragging, setDragging] = useState(false);

  const latestRef = useRef({
    carbon,
    activeStart,
    signal,
    onSelectHour,
    onHoverHour,
  });
  latestRef.current = {
    carbon,
    activeStart,
    signal,
    onSelectHour,
    onHoverHour,
  };

  const sceneInteractionRef = useRef({
    smoothStart: activeStart,
    targetYaw: 0,
    targetPitch: 0.045,
    yaw: 0,
    pitch: 0.045,
    hoveredIdx: -1,
    isPointerDown: false,
    mode: 'scrub' as 'scrub' | 'orbit',
    startX: 0,
    startY: 0,
    grabOffsetH: 2,
  });

  const requestRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    requestRenderRef.current?.();
  }, [activeStart, carbon, signal]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.environment = getSharedStudioEnvTexture();

    const camera = new THREE.PerspectiveCamera(31, 2.8, 0.1, 70);
    camera.position.set(0, 3.35, 9.6);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x61768e, 1.15);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffcf5, 2.05);
    keyLight.position.set(4.5, 9, 7.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0007;
    scene.add(keyLight);

    const sunPointLight = new THREE.PointLight(0xe8b663, 2.6, 13);
    scene.add(sunPointLight);

    const world = new THREE.Group();
    scene.add(world);

    // Stepped Beveled Architectural Plinth + Brushed Rim
    const subBaseMat = new THREE.MeshStandardMaterial({
      color: 0x202630,
      roughness: 0.65,
      metalness: 0.3,
    });
    const subBase = new THREE.Mesh(new THREE.BoxGeometry(SPAN_X + 1.45, 0.12, 2.95), subBaseMat);
    subBase.position.set(0, -0.17, 0.05);
    world.add(subBase);

    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x303945,
      roughness: 0.78,
      metalness: 0.15,
    });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(SPAN_X + 1.15, 0.12, 2.65), plinthMat);
    plinth.position.set(0, -0.06, 0.05);
    plinth.receiveShadow = true;
    world.add(plinth);

    const metalTrimMat = new THREE.MeshPhysicalMaterial({
      color: 0x4b5852,
      roughness: 0.3,
      metalness: 0.82,
    });

    // Zone Pads: 10-14h Solar Valley & 18-22h Evening Peak
    const solarZoneW = hourToWorldX(14) - hourToWorldX(10);
    const solarPad = new THREE.Mesh(
      new THREE.BoxGeometry(solarZoneW, 0.026, 2.15),
      new THREE.MeshStandardMaterial({
        color: 0xe8b663,
        emissive: 0xe8b663,
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.26,
      }),
    );
    solarPad.position.set(hourToWorldX(12), 0.014, -0.05);
    world.add(solarPad);

    const peakZoneW = hourToWorldX(22) - hourToWorldX(18);
    const peakPad = new THREE.Mesh(
      new THREE.BoxGeometry(peakZoneW, 0.026, 2.15),
      new THREE.MeshStandardMaterial({
        color: 0xd77f68,
        emissive: 0xd77f68,
        emissiveIntensity: 0.22,
        transparent: true,
        opacity: 0.24,
      }),
    );
    peakPad.position.set(hourToWorldX(20), 0.014, -0.05);
    world.add(peakPad);

    // District 1 (03:00–06:30): Minimalist 3D Urban Dawn Skyline Blocks
    const cityMat = new THREE.MeshPhysicalMaterial({
      color: 0x222a26,
      roughness: 0.42,
      metalness: 0.35,
      clearcoat: 0.3,
    });
    const winGlowMat = new THREE.MeshBasicMaterial({
      color: 0x89b3c8,
      transparent: true,
      opacity: 0.45,
    });
    [
      [3.8, 0.62, 0.28],
      [4.5, 0.92, 0.32],
      [5.2, 0.52, 0.26],
    ].forEach(([hPos, bH, bW]) => {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(bW, bH, bW), cityMat);
      tower.position.set(hourToWorldX(hPos), bH / 2, -0.88);
      tower.castShadow = true;
      world.add(tower);

      const accent = new THREE.Mesh(new THREE.BoxGeometry(bW + 0.01, 0.03, bW + 0.01), winGlowMat);
      accent.position.set(hourToWorldX(hPos), bH - 0.06, -0.88);
      world.add(accent);
    });

    // District 2 (10:00–14:00): Twin Sculpted Wind Turbines + 3 Framed Solar Arrays + Mini Hub
    const mastMat = new THREE.MeshPhysicalMaterial({
      color: 0xe8eeea,
      roughness: 0.24,
      metalness: 0.38,
      clearcoat: 0.6,
    });
    const turbineA = createSculptedTurbine(mastMat);
    turbineA.root.position.set(hourToWorldX(10.65), 0, -0.9);
    world.add(turbineA.root);

    const turbineB = createSculptedTurbine(mastMat);
    turbineB.root.scale.setScalar(0.82);
    turbineB.root.position.set(hourToWorldX(13.55), 0, -0.94);
    world.add(turbineB.root);

    const miniHub = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.44), cityMat);
    miniHub.position.set(hourToWorldX(12.05), 0.21, -0.92);
    miniHub.castShadow = true;
    world.add(miniHub);

    const solarCellMat = new THREE.MeshPhysicalMaterial({
      color: 0x133b28,
      roughness: 0.14,
      metalness: 0.8,
      clearcoat: 1,
    });
    for (let s = 0; s < 3; s += 1) {
      const sPanel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.28), solarCellMat);
      sPanel.position.set(hourToWorldX(11.35 + s * 0.68), 0.47, -0.92);
      sPanel.rotation.x = 0.34;
      world.add(sPanel);
    }

    // District 3 (18:00–22:00): Twin High-Voltage Transmission Towers + Catenary Power Lines
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x8f3c34,
      roughness: 0.45,
      metalness: 0.55,
    });
    [18.8, 21.2].forEach(hPylon => {
      const px = hourToWorldX(hPylon);
      const tower = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.32, 4), pylonMat);
      tower.position.set(px, 0.66, -0.88);
      tower.rotation.y = Math.PI / 4;
      tower.castShadow = true;
      world.add(tower);

      [0.82, 1.08].forEach((armY, idx) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.56 - idx * 0.14, 0.03, 0.03), pylonMat);
        arm.position.set(px, armY, -0.88);
        world.add(arm);
      });
    });

    const catenary = new THREE.CatmullRomCurve3([
      new THREE.Vector3(hourToWorldX(18.8), 1.06, -0.88),
      new THREE.Vector3(hourToWorldX(20.0), 0.88, -0.88),
      new THREE.Vector3(hourToWorldX(21.2), 1.06, -0.88),
    ]);
    world.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(catenary, 20, 0.01, 6, false),
        new THREE.MeshBasicMaterial({ color: 0xd97757, transparent: true, opacity: 0.28 }),
      ),
    );

    // 24 Detailed 3D Glass-&-Metal Hourly Carbon Towers + Crown Caps
    const pillars: THREE.Mesh[] = [];
    const pillarCaps: THREE.Mesh[] = [];
    const pillarGeo = new THREE.BoxGeometry(0.28, 1, 0.38);
    pillarGeo.translate(0, 0.5, 0);

    for (let h = 0; h < HOURS; h += 1) {
      const px = hourToWorldX(h + 0.5);
      const socket = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.44), metalTrimMat);
      socket.position.set(px, 0.02, -0.14);
      world.add(socket);

      const mat = new THREE.MeshPhysicalMaterial({
        color: 0x2a342f,
        roughness: 0.24,
        metalness: 0.18,
        clearcoat: 0.75,
      });
      const mesh = new THREE.Mesh(pillarGeo, mat);
      mesh.position.set(px, 0.04, -0.14);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { hourIndex: h };
      pillars.push(mesh);
      world.add(mesh);

      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.04, 0.4),
        new THREE.MeshStandardMaterial({
          color: 0x89b3c8,
          emissive: 0x89b3c8,
          emissiveIntensity: 0.3,
          roughness: 0.2,
        }),
      );
      cap.position.set(px, 0.54, -0.14);
      pillarCaps.push(cap);
      world.add(cap);
    }

    // Smooth 3D Luminous Spline Crest Rail
    let crestTube: THREE.Mesh | null = null;
    const crestMat = new THREE.MeshStandardMaterial({
      color: 0x89b3c8,
      emissive: 0x89b3c8,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    });

    function rebuildCarbonGeometry(data: CarbonHour[]) {
      const grams = data.map(c => c.gramsCo2PerKwh);
      const minG = Math.min(...grams) * 0.85;
      const maxG = Math.max(...grams) * 1.05;
      const span = Math.max(1, maxG - minG);

      const curvePts: THREE.Vector3[] = [];
      data.forEach((item, idx) => {
        const norm = (item.gramsCo2PerKwh - minG) / span;
        const height = 0.28 + norm * 1.14;
        pillars[idx].userData.baseHeight = height;
        pillars[idx].scale.y = height;
        pillarCaps[idx].position.y = 0.04 + height + 0.02;
        curvePts.push(new THREE.Vector3(hourToWorldX(idx + 0.5), 0.04 + height + 0.07, -0.14));
      });

      if (crestTube) {
        crestTube.geometry.dispose();
        world.remove(crestTube);
      }
      if (curvePts.length >= 2) {
        const curve = new THREE.CatmullRomCurve3(curvePts);
        crestTube = new THREE.Mesh(new THREE.TubeGeometry(curve, 84, 0.012, 10, false), crestMat);
        world.add(crestTube);
      }
    }
    rebuildCarbonGeometry(latestRef.current.carbon);

    // Highlight the four selected columns.
    const windowWidth = hourToWorldX(CHARGE_HOURS) - hourToWorldX(0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe8b663,
      transparent: true,
      opacity: 0.035,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beamVolume = new THREE.Mesh(new THREE.BoxGeometry(windowWidth, 1, 1.38), beamMat);
    world.add(beamVolume);

    // 4 Crisp Vertical Laser Corner Guide Pillars framing the 4h Window
    const laserCornerMat = new THREE.MeshBasicMaterial({
      color: 0xe8b663,
      transparent: true,
      opacity: 0.28,
    });
    const cornerPillars: THREE.Mesh[] = [];
    [
      [-windowWidth / 2, -0.66],
      [windowWidth / 2, -0.66],
      [-windowWidth / 2, 0.66],
      [windowWidth / 2, 0.66],
    ].forEach(([ox, oz]) => {
      const cp = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 8), laserCornerMat);
      cp.userData = { ox, oz };
      cornerPillars.push(cp);
      world.add(cp);
    });

    // Detailed Foreground 3D Hybrid e-TRU Truck + Marked 2-Lane Highway Rail
    const truckBatteryMat = new THREE.MeshStandardMaterial({
      color: 0xe8b663,
      emissive: 0xe8b663,
      emissiveIntensity: 0.85,
    });
    const detailedTruck = createMiniDetailedTruck(truckBatteryMat);
    detailedTruck.group.position.set(hourToWorldX(activeStart + 2), 0.04, 0.82);
    world.add(detailedTruck.group);

    const railMat = new THREE.MeshStandardMaterial({ color: 0x171d1a, roughness: 0.78 });
    const rail = new THREE.Mesh(new THREE.BoxGeometry(SPAN_X + 0.6, 0.025, 0.68), railMat);
    rail.position.set(0, 0.012, 0.82);
    rail.receiveShadow = true;
    world.add(rail);
    const stripe = new THREE.BoxGeometry(0.21, 0.004, 0.021);
    const paint = new THREE.MeshStandardMaterial({ color: 0xcad0d0 });
    const markings = new THREE.InstancedMesh(stripe, paint, HOURS);
    for (let hour = 0; hour < HOURS; hour++) {
      markings.setMatrixAt(hour, new THREE.Matrix4().makeTranslation(hourToWorldX(hour + 0.5), 0.028, 1.11));
    }
    world.add(markings);

    const railGuard = new THREE.Mesh(new THREE.BoxGeometry(SPAN_X + 0.6, 0.05, 0.04), metalTrimMat);
    railGuard.position.set(0, 0.035, 1.17);
    world.add(railGuard);

    function applyTheme() {
      const isDark = document.documentElement.dataset.theme === 'dark';
      plinthMat.color.setHex(isDark ? 0x303945 : 0xd8dfdb);
      subBaseMat.color.setHex(isDark ? 0x202630 : 0xbec7c2);
      railMat.color.setHex(isDark ? 0x46515b : 0xc7d0cb);
      hemi.intensity = isDark ? 1.65 : 1.45;
    }
    applyTheme();

    const themeObserver = new MutationObserver(() => {
      applyTheme();
      renderFrame(performance.now());
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    function resize() {
      if (!container) return;
      const w = Math.max(180, container.clientWidth);
      const h = Math.max(160, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.set(0, 2.45, 9.6);
      camera.zoom = Math.min(1.48, camera.aspect * 0.36);
      camera.updateProjectionMatrix();
    }
    resize();

    const ro = new ResizeObserver(() => {
      resize();
      renderFrame(performance.now());
    });
    ro.observe(container);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const hitPoint = new THREE.Vector3();

    function clientToWorldHour(clientX: number, clientY: number) {
      if (!container) return 10;
      const rect = container.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      if (raycaster.ray.intersectPlane(dragPlane, hitPoint)) {
        world.worldToLocal(hitPoint);
        return ((hitPoint.x + SPAN_X / 2) / SPAN_X) * HOURS;
      }
      return ((clientX - rect.left) / Math.max(1, rect.width)) * HOURS;
    }

    function checkHoverPillar(clientX: number, clientY: number) {
      if (!container) return;
      const rect = container.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(pillars, false);
      const idx = hits.length > 0 ? (hits[0].object.userData.hourIndex as number) : -1;
      if (idx !== sceneInteractionRef.current.hoveredIdx) {
        sceneInteractionRef.current.hoveredIdx = idx;
        latestRef.current.onHoverHour(idx >= 0 ? latestRef.current.carbon[idx] : undefined);
      }
    }

    (
      container as HTMLDivElement & {
        __clientToWorldHour?: typeof clientToWorldHour;
        __checkHoverPillar?: typeof checkHoverPillar;
      }
    ).__clientToWorldHour = clientToWorldHour;
    (
      container as HTMLDivElement & { __checkHoverPillar?: typeof checkHoverPillar }
    ).__checkHoverPillar = checkHoverPillar;

    let lastCarbonRef = latestRef.current.carbon;
    let shadowDirty = true;
    let lastTime = performance.now();

    function syncScene(now: number, dt: number) {
      const t = now * 0.001;
      const cur = latestRef.current;
      const sim = sceneInteractionRef.current;

      if (cur.carbon !== lastCarbonRef) {
        lastCarbonRef = cur.carbon;
        rebuildCarbonGeometry(cur.carbon);
      }

      if (reduced) {
        sim.smoothStart = cur.activeStart;
      } else if (!sim.isPointerDown || sim.mode !== 'scrub') {
        sim.smoothStart += (cur.activeStart - sim.smoothStart) * Math.min(1, dt * 14);
      }

      sim.yaw += (sim.targetYaw - sim.yaw) * Math.min(1, dt * 10);
      sim.pitch += (sim.targetPitch - sim.pitch) * Math.min(1, dt * 10);
      world.rotation.y = sim.yaw;
      world.rotation.x = sim.pitch;

      const toneHex =
        cur.signal === 'solar'
          ? 0xe8b663
          : cur.signal === 'peak'
            ? 0xd77f68
            : 0x89b3c8;

      beamMat.color.setHex(toneHex);
      laserCornerMat.color.setHex(toneHex);
      truckBatteryMat.color.setHex(toneHex);
      truckBatteryMat.emissive.setHex(toneHex);
      sunPointLight.color.setHex(toneHex);

      const centerHour = Math.max(0, Math.min(HOURS, sim.smoothStart + CHARGE_HOURS / 2));
      const centerX = hourToWorldX(centerHour);
      const centerY = skyDomeY(centerHour);

      sunPointLight.position.set(centerX, centerY + 0.45, 1.3);

      if (!reduced) {
        const windSpeed = cur.signal === 'solar' ? 4.6 : 1.7;
        turbineA.rotor.rotation.z = -t * windSpeed;
        turbineB.rotor.rotation.z = -t * windSpeed * 0.88 + 1.1;
      }

      beamVolume.scale.y = centerY;
      beamVolume.position.set(centerX, centerY / 2, 0.26);

      cornerPillars.forEach(cp => {
        const { ox, oz } = cp.userData as { ox: number; oz: number };
        cp.scale.y = centerY;
        cp.position.set(centerX + ox, centerY / 2, 0.26 + oz);
      });

      // Smoothly drive the detailed 3D e-TRU truck along the foreground highway
      const prevTruckX = detailedTruck.group.position.x;
      detailedTruck.group.position.x +=
        (centerX - detailedTruck.group.position.x) * (reduced ? 1 : Math.min(1, dt * 12));
      const velocityX = detailedTruck.group.position.x - prevTruckX;
      detailedTruck.wheels.forEach(w => {
        w.rotation.z -= velocityX * 5.2;
      });

      const isDark = document.documentElement.dataset.theme === 'dark';
      const inactiveHex = isDark ? 0x526477 : 0xb8c3bc;
      pillars.forEach((mesh, idx) => {
        const mat = mesh.material as THREE.MeshPhysicalMaterial;
        const capMat = pillarCaps[idx].material as THREE.MeshStandardMaterial;
        const baseH = (mesh.userData.baseHeight as number) || 0.5;
        const inSelected = idx >= cur.activeStart && idx < cur.activeStart + CHARGE_HOURS;
        const isHov = idx === sim.hoveredIdx;
        const inSolar = idx >= SURPLUS_WINDOW.startHour && idx < SURPLUS_WINDOW.endHour;
        const inPeak = idx >= BASELINE_CHARGE_WINDOW.startHour && idx < BASELINE_CHARGE_WINDOW.endHour;

        if (inSelected) {
          mat.color.setHex(toneHex);
          capMat.color.setHex(toneHex);
          capMat.emissive.setHex(toneHex);
          capMat.emissiveIntensity = isHov ? 0.9 : 0.65;
        } else if (inSolar) {
          mat.color.setHex(isDark ? 0x88704d : 0xdcc07a);
          capMat.color.setHex(0xe8b663);
          capMat.emissive.setHex(0xe8b663);
          capMat.emissiveIntensity = 0.2;
        } else if (inPeak) {
          mat.color.setHex(isDark ? 0x87544b : 0xdca09a);
          capMat.color.setHex(0xd77f68);
          capMat.emissive.setHex(0xd77f68);
          capMat.emissiveIntensity = 0.2;
        } else {
          mat.color.setHex(inactiveHex);
          capMat.color.setHex(0x89b3c8);
          capMat.emissive.setHex(0x000000);
          capMat.emissiveIntensity = 0;
        }

        const targetH = baseH;
        mesh.scale.y += (targetH - mesh.scale.y) * (reduced ? 1 : 0.22);
        pillarCaps[idx].position.y = 0.04 + mesh.scale.y + 0.02;
      });

      camera.lookAt(0, 0.87, 0);
    }

    function renderFrame(now: number) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      syncScene(now, dt);
      if (shadowDirty) {
        renderer.shadowMap.needsUpdate = true;
        shadowDirty = false;
      }
      renderer.render(scene, camera);
    }

    const loop = startSceneLoop(container, reduced, resize, renderFrame);
    requestRenderRef.current = () => loop.boost(600);

    return () => {
      loop.stop();
      requestRenderRef.current = null;
      ro.disconnect();
      themeObserver.disconnect();
      disposeScene(scene, renderer);
    };
  }, [reduced]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 2) return;
    const el = containerRef.current as
      | (HTMLDivElement & { __clientToWorldHour?: (x: number, y: number) => number })
      | null;
    const h = el?.__clientToWorldHour?.(event.clientX, event.clientY) ?? 10;
    const sim = sceneInteractionRef.current;
    sim.isPointerDown = true;
    sim.startX = event.clientX;
    sim.startY = event.clientY;
    sim.mode = event.shiftKey || event.button === 2 ? 'orbit' : 'scrub';

    const curStart = latestRef.current.activeStart;
    const inside = h >= curStart && h <= curStart + CHARGE_HOURS;
    sim.grabOffsetH = inside ? h - curStart : CHARGE_HOURS / 2;

    if (sim.mode === 'scrub' && !inside) {
      const snapped = Math.min(LAST_START, Math.max(0, Math.round(h - CHARGE_HOURS / 2)));
      sim.smoothStart = snapped;
      latestRef.current.onSelectHour(snapped);
    }

    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    requestRenderRef.current?.();
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const el = containerRef.current as
      | (HTMLDivElement & {
          __clientToWorldHour?: (x: number, y: number) => number;
          __checkHoverPillar?: (x: number, y: number) => void;
        })
      | null;
    const sim = sceneInteractionRef.current;

    if (!sim.isPointerDown) {
      el?.__checkHoverPillar?.(event.clientX, event.clientY);
      if (!reduced && event.pointerType === 'mouse' && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const nx = (event.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
        const ny = (event.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
        sim.targetYaw = nx * 0.25;
        sim.targetPitch = 0.045 + ny * 0.14;
      }
      return;
    }

    if (sim.mode === 'orbit') {
      const dx = event.clientX - sim.startX;
      const dy = event.clientY - sim.startY;
      sim.startX = event.clientX;
      sim.startY = event.clientY;
      sim.targetYaw = Math.max(-0.68, Math.min(0.68, sim.targetYaw + dx * 0.008));
      sim.targetPitch = Math.max(-0.18, Math.min(0.36, sim.targetPitch + dy * 0.006));
    } else {
      const h = el?.__clientToWorldHour?.(event.clientX, event.clientY) ?? 10;
      const rawStart = h - sim.grabOffsetH;
      const clamped = Math.max(-0.35, Math.min(LAST_START + 0.35, rawStart));
      sim.smoothStart = clamped;
      const snapped = Math.min(LAST_START, Math.max(0, Math.round(clamped)));
      if (snapped !== latestRef.current.activeStart) {
        latestRef.current.onSelectHour(snapped);
      }
      if (containerRef.current && !reduced) {
        const rect = containerRef.current.getBoundingClientRect();
        const nx = (event.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
        const ny = (event.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
        sim.targetYaw = nx * 0.28;
        sim.targetPitch = 0.045 + ny * 0.18;
      }
    }
    requestRenderRef.current?.();
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    sceneInteractionRef.current.isPointerDown = false;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    requestRenderRef.current?.();
  }

  function onPointerLeave() {
    if (!sceneInteractionRef.current.isPointerDown) {
      sceneInteractionRef.current.hoveredIdx = -1;
      sceneInteractionRef.current.targetYaw = 0;
      sceneInteractionRef.current.targetPitch = 0.045;
      latestRef.current.onHoverHour(undefined);
      requestRenderRef.current?.();
    }
  }

  if (webglFailed) {
    return (
      <div className="solar-3d-fallback">
        <img src={`${import.meta.env.BASE_URL}3d-depot-shorepower.jpg`} alt="3D solar and wind horizon" />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`solar-3d-canvas${dragging ? ' is-dragging' : ''}`}
      onContextMenu={e => e.preventDefault()}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
      aria-hidden="true"
    />
  );
}
