import { startSceneLoop } from './sceneLoop';
import { disposeScene } from './disposeScene';
import { createEuroPalletCrate, buildRigidEtruTruck, buildDeliveryVan } from './truckModels';
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';
import { getSharedStudioEnvTexture } from '../threeEnvCache';

export type ColdChainSceneKind =
  | 'highway-convoy'
  | 'depot-shorepower'
  | 'reefer-bay'
  | 'telemetry-rig';

export interface BayScreenProjection {
  bayRect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
  slotScreens: Array<{ x: number; y: number }>;
}

export interface ColdChainSceneProps {
  scene: ColdChainSceneKind;
  className?: string;
  consolidated?: boolean;
  chargeTone?: 'clean' | 'blocked' | 'ochre';
  pallets?: number;
  approved?: boolean;
  doorsOpen?: boolean;
  inTransit?: boolean;
  quiet?: boolean;
  shoreCharging?: boolean;
  hasHeatwave?: boolean;
  socPercent?: number;
  interactive?: boolean;
  ariaLabel?: string;
  previewSlots?: { startIdx: number; count: number; approved: boolean } | null;
  lastAddedRange?: { startIdx: number; count: number; seq: number } | null;
  onBayProjection?: (projection: BayScreenProjection) => void;
  onWebglStatusChange?: (failed: boolean) => void;
}

export function ColdChainScene({
  scene,
  className = '',
  consolidated = true,
  chargeTone = 'clean',
  pallets = 6,
  approved = true,
  doorsOpen = false,
  inTransit = true,
  quiet = false,
  shoreCharging = false,
  hasHeatwave = false,
  socPercent = 84,
  interactive = true,
  ariaLabel,
  previewSlots = null,
  lastAddedRange = null,
  onBayProjection,
  onWebglStatusChange,
}: ColdChainSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [webglFailed, setWebglFailed] = useState(false);

  const propsRef = useRef({
    consolidated,
    chargeTone,
    pallets,
    approved,
    doorsOpen,
    inTransit,
    quiet,
    shoreCharging,
    hasHeatwave,
    socPercent,
    previewSlots,
    lastAddedRange,
    onBayProjection,
  });
  propsRef.current = {
    consolidated,
    chargeTone,
    pallets,
    approved,
    doorsOpen,
    inTransit,
    quiet,
    shoreCharging,
    hasHeatwave,
    socPercent,
    previewSlots,
    lastAddedRange,
    onBayProjection,
  };

  const orbitRef = useRef({
    dragging: false,
    lastX: 0,
    lastY: 0,
    targetYaw: 0,
    targetPitch: 0,
    yaw: 0,
    pitch: 0,
  });
  const shadowDirtyRef = useRef(true);
  const requestRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    shadowDirtyRef.current = true;
    requestRenderRef.current?.();
  }, [
    consolidated,
    chargeTone,
    pallets,
    approved,
    doorsOpen,
    inTransit,
    quiet,
    shoreCharging,
    hasHeatwave,
    socPercent,
    previewSlots,
    lastAddedRange,
  ]);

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
      onWebglStatusChange?.(true);
      return;
    }
    onWebglStatusChange?.(false);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const threeScene = new THREE.Scene();
    threeScene.environment = getSharedStudioEnvTexture();

    const camera = new THREE.PerspectiveCamera(33, 2, 0.1, 70);
    if (scene === 'highway-convoy') {
      camera.position.set(3.9, 2.35, 5.15);
    } else if (scene === 'depot-shorepower') {
      camera.position.set(4.2, 2.75, 5.5);
    } else if (scene === 'reefer-bay') {
      camera.position.set(-3.55, 2.15, 4.45);
    } else {
      camera.position.set(3.45, 2.0, 4.25);
    }

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x293342, 1.05);
    threeScene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffcf5, 2.1);
    keyLight.position.set(5.5, 8.5, 6.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0008;
    threeScene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbddcff, 1.35);
    rimLight.position.set(-5.5, 3.6, -4.5);
    threeScene.add(rimLight);

    const stageGroup = new THREE.Group();
    threeScene.add(stageGroup);

    // Multi-layered Architectural Plinth + Highway Curbs + LED Guardrails
    const plinthBaseMat = new THREE.MeshStandardMaterial({
      color: 0x0c0f0d,
      roughness: 0.65,
      metalness: 0.25,
    });
    const plinthBase = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.14, 4.7), plinthBaseMat);
    plinthBase.position.set(0, -0.11, 0);
    stageGroup.add(plinthBase);

    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x242b32,
      roughness: 0.82,
      metalness: 0.1,
    });
    const road = new THREE.Mesh(new THREE.BoxGeometry(13, 0.08, 4.36), roadMat);
    road.position.set(0, -0.04, 0);
    road.receiveShadow = true;
    stageGroup.add(road);

    // Architectural Brushed Guardrails + Luminous Guide Strips
    const railMetalMat = new THREE.MeshPhysicalMaterial({
      color: 0x49515a,
      roughness: 0.35,
      metalness: 0.8,
    });
    const guideLedMat = new THREE.MeshBasicMaterial({
      color: 0x78bba9,
      transparent: true,
      opacity: 0.65,
    });
    [-2.14, 2.14].forEach(zEdge => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(13, 0.09, 0.12), railMetalMat);
      curb.position.set(0, 0.04, zEdge);
      stageGroup.add(curb);

      const led = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.02, 0.03), guideLedMat);
      led.position.set(0, 0.09, zEdge > 0 ? zEdge - 0.05 : zEdge + 0.05);
      stageGroup.add(led);
    });

    // Subtle Background Architectural Light Gantries for Spatial Depth
    const gantryPosts: THREE.Mesh[] = [];
    if (scene === 'highway-convoy' || scene === 'telemetry-rig') {
      for (let g = 0; g < 4; g += 1) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.55, 0.06), railMetalMat);
        post.position.set(-4.5 + g * 3.1, 0.78, -2.08);
        gantryPosts.push(post);
        stageGroup.add(post);
      }
    }

    // Moving Lane Dashes
    const dashMat = new THREE.MeshBasicMaterial({
      color: 0x78bba9,
      transparent: true,
      opacity: 0.48,
    });
    const dashes: THREE.Mesh[] = [];
    for (let i = 0; i < 10; i += 1) {
      [-0.86, 0.86].forEach(zLane => {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.015, 0.055), dashMat);
        dash.position.set(-5.4 + i * 1.2, 0.01, zLane);
        dashes.push(dash);
        stageGroup.add(dash);
      });
    }

    let mainRig: ReturnType<typeof buildRigidEtruTruck> | null = null;
    const vans: ReturnType<typeof buildDeliveryVan>[] = [];
    let turbineRotor: THREE.Group | null = null;
    const energyOrbs: THREE.Mesh[] = [];
    let cableCurve: THREE.CatmullRomCurve3 | null = null;
    const lfpCells: THREE.Mesh[] = [];
    let lastCargoStatus: boolean | undefined;
    const palletGroups: THREE.Group[] = [];
    const slotBasePositions: THREE.Vector3[] = [];
    const slotPreviewGroups: THREE.Group[] = [];
    let previewBoxMat: THREE.MeshBasicMaterial | null = null;
    let previewEdgeMat: THREE.LineBasicMaterial | null = null;
    const burstStars: THREE.Mesh[] = [];
    const burstStarSeeds: Array<{ vx: number; vy: number; vz: number; rot: number }> = [];
    let burstStarMat: THREE.MeshBasicMaterial | null = null;
    let burstOrigin = new THREE.Vector3(-0.8, 0.72, 0);
    let burstStartMs = -1;
    let lastAddedSeq = 0;
    let slideAnim: { startIdx: number; count: number; startMs: number } | null = null;
    let scanGroup: THREE.Group | null = null;
    let scanSheetMat: THREE.MeshBasicMaterial | null = null;
    let leftDoorPivot: THREE.Group | null = null;
    let rightDoorPivot: THREE.Group | null = null;
    const quietRings: THREE.Mesh[] = [];
    const coldStreamParticles: THREE.Mesh[] = [];

    if (scene === 'highway-convoy') {
      mainRig = buildRigidEtruTruck({ cutaway: false, accentHex: 0x78bba9 });
      stageGroup.add(mainRig.root);

      const vanOffsets: [number, number][] = [
        [-1.55, -1.12],
        [0.55, -1.12],
        [-0.55, 1.05],
        [1.55, 1.05],
      ];
      const fleetColors = [0xc8553d, 0xb94a36, 0xc96240, 0xa84534];
      vanOffsets.forEach(([vx, vz], idx) => {
        const van = buildDeliveryVan(fleetColors[idx % fleetColors.length]);
        van.root.position.set(vx, 0, vz);
        vans.push(van);
        stageGroup.add(van.root);
      });
    } else if (scene === 'depot-shorepower') {
      // Detailed 3D Cold-Storage Logistics Hub + Canopy + Dock Cushions + Solar Truss + Wind Turbine
      const hubWallMat = new THREE.MeshPhysicalMaterial({
        color: 0x222926,
        roughness: 0.48,
        metalness: 0.3,
        clearcoat: 0.25,
      });
      const hub = new THREE.Mesh(new THREE.BoxGeometry(2.25, 1.96, 2.65), hubWallMat);
      hub.position.set(-2.35, 0.98, -0.22);
      hub.castShadow = true;
      hub.receiveShadow = true;
      stageGroup.add(hub);

      // Architectural Dock Overhang Canopy + Rubber Dock Seals
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 2.52), railMetalMat);
      canopy.position.set(-1.05, 1.72, -0.22);
      canopy.castShadow = true;
      stageGroup.add(canopy);

      const sealMat = new THREE.MeshStandardMaterial({ color: 0x111513, roughness: 0.9 });
      [-0.78, 0.34].forEach(zDock => {
        const dockDoor = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 1.25, 0.86),
          new THREE.MeshStandardMaterial({ color: 0x36403b, roughness: 0.4, metalness: 0.55 }),
        );
        dockDoor.position.set(-1.21, 0.92, zDock);
        stageGroup.add(dockDoor);

        const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.32, 0.94), sealMat);
        cushion.position.set(-1.23, 0.92, zDock);
        stageGroup.add(cushion);
      });

      // Framed 3D Photovoltaic Solar Panels on Rooftop Trusses
      const solarCellMat = new THREE.MeshPhysicalMaterial({
        color: 0x253949,
        roughness: 0.14,
        metalness: 0.78,
        clearcoat: 1,
      });
      for (let row = 0; row < 3; row += 1) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.04, 0.62), railMetalMat);
        frame.position.set(-2.35, 2.04, -0.98 + row * 0.76);
        frame.rotation.x = 0.22;
        stageGroup.add(frame);

        const cell = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.046, 0.56), solarCellMat);
        cell.position.copy(frame.position);
        cell.rotation.copy(frame.rotation);
        stageGroup.add(cell);
      }

      // Sculpted 3D Wind Turbine (Tapered Tower + Nacelle Pod + Tapered Airfoil Blades)
      const mastMat = new THREE.MeshPhysicalMaterial({
        color: 0xe6ece8,
        roughness: 0.25,
        metalness: 0.35,
        clearcoat: 0.6,
      });
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.105, 2.6, 18), mastMat);
      mast.position.set(-3.45, 1.3, 0.92);
      mast.castShadow = true;
      stageGroup.add(mast);

      const nacelle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.34), mastMat);
      nacelle.position.set(-3.45, 2.58, 0.96);
      stageGroup.add(nacelle);

      turbineRotor = new THREE.Group();
      turbineRotor.position.set(-3.45, 2.58, 1.15);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.2, 16), mastMat);
      spinner.rotation.x = Math.PI / 2;
      turbineRotor.add(spinner);

      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(-0.045, 0);
      bladeShape.lineTo(0.045, 0);
      bladeShape.lineTo(0.018, 1.05);
      bladeShape.lineTo(-0.012, 1.05);
      bladeShape.closePath();
      const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.018, bevelEnabled: false });

      for (let b = 0; b < 3; b += 1) {
        const bladePivot = new THREE.Group();
        bladePivot.rotation.z = (b * Math.PI * 2) / 3;
        const blade = new THREE.Mesh(bladeGeo, mastMat);
        blade.rotation.y = 0.16;
        blade.castShadow = true;
        bladePivot.add(blade);
        turbineRotor.add(bladePivot);
      }
      stageGroup.add(turbineRotor);

      // 3-Phase Shore-Power Pedestal Charger + Curved Catenary Cable
      const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.86, 0.24), railMetalMat);
      pedestal.position.set(-0.98, 0.43, 0.82);
      pedestal.castShadow = true;
      stageGroup.add(pedestal);

      // Docked Detailed 3D e-TRU Truck
      mainRig = buildRigidEtruTruck({ cutaway: false, accentHex: 0x78bba9 });
      mainRig.root.position.set(1.08, 0, -0.18);
      stageGroup.add(mainRig.root);

      // 4 Visible 3D LFP Battery Modules
      for (let c = 0; c < 4; c += 1) {
        const cell = new THREE.Mesh(
          new THREE.BoxGeometry(0.21, 0.28, 0.15),
          new THREE.MeshStandardMaterial({
            color: 0x78bba9,
            emissive: 0x78bba9,
            emissiveIntensity: 0.5,
            roughness: 0.28,
          }),
        );
        cell.position.set(0.84 + c * 0.26, 0.26, 0.72);
        cell.castShadow = true;
        lfpCells.push(cell);
        stageGroup.add(cell);
      }

      cableCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.88, 0.56, 0.82),
        new THREE.Vector3(-0.42, 0.16, 0.84),
        new THREE.Vector3(0.22, 0.14, 0.8),
        new THREE.Vector3(0.8, 0.26, 0.72),
      ]);
      const cableMesh = new THREE.Mesh(
        new THREE.TubeGeometry(cableCurve, 28, 0.028, 10, false),
        new THREE.MeshStandardMaterial({ color: 0x2a342f, roughness: 0.45, metalness: 0.4 }),
      );
      stageGroup.add(cableMesh);

      for (let o = 0; o < 5; o += 1) {
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.068, 14, 14),
          new THREE.MeshStandardMaterial({
            color: 0x78bba9,
            emissive: 0x78bba9,
            emissiveIntensity: 0.95,
          }),
        );
        energyOrbs.push(orb);
        stageGroup.add(orb);
      }
    } else {
      // 'reefer-bay' & 'telemetry-rig': High-Detail Cutaway 3D e-TRU + 8 Detailed Euro-Pallets
      mainRig = buildRigidEtruTruck({ cutaway: true, accentHex: 0x78bba9 });
      stageGroup.add(mainRig.root);

      const pallet = createEuroPalletCrate(true);
      const previewGeo = new THREE.BoxGeometry(0.46, 0.34, 0.44);
      const previewEdgesGeo = new THREE.EdgesGeometry(previewGeo);
      previewBoxMat = new THREE.MeshBasicMaterial({
        color: 0x78bba9,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      previewEdgeMat = new THREE.LineBasicMaterial({
        color: 0x78bba9,
        transparent: true,
        opacity: 0.88,
      });

      for (let idx = 0; idx < 8; idx += 1) {
        const row = Math.floor(idx / 2);
        const col = idx % 2;
        const basePos = new THREE.Vector3(-1.34 + row * 0.56, 0.44, col === 0 ? -0.27 : 0.27);
        slotBasePositions.push(basePos);

        const pGroup = pallet.clone();
        pGroup.position.copy(basePos);
        palletGroups.push(pGroup);
        stageGroup.add(pGroup);

        const previewGrp = new THREE.Group();
        previewGrp.position.set(basePos.x, basePos.y + 0.16, basePos.z);
        previewGrp.add(new THREE.Mesh(previewGeo, previewBoxMat));
        previewGrp.add(new THREE.LineSegments(previewEdgesGeo, previewEdgeMat));
        previewGrp.visible = false;
        slotPreviewGroups.push(previewGrp);
        stageGroup.add(previewGrp);
      }

      // Shared geometry & material for acceptance star burst at newly placed pallet slot
      const starGeo = new THREE.OctahedronGeometry(0.036, 0);
      burstStarMat = new THREE.MeshBasicMaterial({
        color: 0x78bba9,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      for (let s = 0; s < 14; s += 1) {
        const angle = (s / 14) * Math.PI * 2;
        const star = new THREE.Mesh(starGeo, burstStarMat);
        star.visible = false;
        burstStars.push(star);
        burstStarSeeds.push({
          vx: Math.cos(angle) * (0.48 + (s % 3) * 0.18),
          vy: 0.55 + (s % 4) * 0.22,
          vz: Math.sin(angle) * (0.48 + (s % 2) * 0.2),
          rot: (s % 2 === 0 ? 1 : -1) * 4.5,
        });
        stageGroup.add(star);
      }

      // Cold-air evaporator mist particles flowing along ceiling of reefer bay
      const mistMat = new THREE.MeshBasicMaterial({
        color: 0xa7f3d0,
        transparent: true,
        opacity: 0.45,
      });
      for (let m = 0; m < 10; m += 1) {
        const mist = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.018, 0.04), mistMat);
        mist.userData = { phase: m / 10, zLane: ((m % 3) - 1) * 0.3 };
        coldStreamParticles.push(mist);
        stageGroup.add(mist);
      }

      // Volumetric 3D Laser Scanner Frame + Translucent Laser Sheet
      scanGroup = new THREE.Group();
      scanGroup.position.set(-0.44, 1.02, 0);
      scanSheetMat = new THREE.MeshBasicMaterial({
        color: 0x78bba9,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 1.24), scanSheetMat);
      sheet.rotation.y = Math.PI / 2;
      scanGroup.add(sheet);

      const ringBorder = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(0.02, 1.28, 1.26)),
        new THREE.LineBasicMaterial({ color: 0x78bba9 }),
      );
      scanGroup.add(ringBorder);
      stageGroup.add(scanGroup);

      // Detailed Hinged 3D Rear Double Doors with Stainless Lock Rods
      const doorMat = new THREE.MeshPhysicalMaterial({
        color: 0xeaf0ec,
        roughness: 0.24,
        metalness: 0.2,
        clearcoat: 0.7,
        transparent: true,
        opacity: 0.82,
      });
      leftDoorPivot = new THREE.Group();
      leftDoorPivot.position.set(-1.7, 1.02, -0.59);
      const leftDoor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.22, 0.58), doorMat);
      leftDoor.position.set(0, 0, 0.29);
      leftDoorPivot.add(leftDoor);
      const leftRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.18, 8), railMetalMat);
      leftRod.position.set(-0.035, 0, 0.44);
      leftDoorPivot.add(leftRod);
      stageGroup.add(leftDoorPivot);

      rightDoorPivot = new THREE.Group();
      rightDoorPivot.position.set(-1.7, 1.02, 0.59);
      const rightDoor = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.22, 0.58), doorMat);
      rightDoor.position.set(0, 0, -0.29);
      rightDoorPivot.add(rightDoor);
      const rightRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.18, 8), railMetalMat);
      rightRod.position.set(-0.035, 0, -0.44);
      rightDoorPivot.add(rightRod);
      stageGroup.add(rightDoorPivot);

      for (let q = 0; q < 2; q += 1) {
        const ringGeo = new THREE.RingGeometry(0.72 + q * 0.32, 0.77 + q * 0.32, 32);
        ringGeo.rotateX(-Math.PI / 2);
        const ring = new THREE.Mesh(
          ringGeo,
          new THREE.MeshBasicMaterial({
            color: 0x78bba9,
            transparent: true,
            opacity: 0,
            side: THREE.DoubleSide,
          }),
        );
        ring.position.set(1.28, 0.12, 0);
        quietRings.push(ring);
        stageGroup.add(ring);
      }
    }

    function applyThemeColors() {
      const isDark = document.documentElement.dataset.theme === 'dark';
      roadMat.color.setHex(isDark ? 0x404a54 : 0xd6ddd9);
      plinthBaseMat.color.setHex(isDark ? 0x242d35 : 0xbec7c2);
      hemiLight.groundColor.setHex(isDark ? 0x718192 : 0xcdd4d0);
      hemiLight.intensity = isDark ? 1.65 : 1.35;
      keyLight.intensity = isDark ? 2.1 : 2.25;
    }
    applyThemeColors();

    const themeObserver = new MutationObserver(() => {
      applyThemeColors();
      renderFrame(performance.now());
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    function resize() {
      if (!container) return;
      const w = Math.max(container.clientWidth, 120);
      const h = Math.max(container.clientHeight, 100);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      if (scene === 'depot-shorepower') camera.zoom = Math.min(1.13, camera.aspect * 0.63);
      camera.updateProjectionMatrix();
    }
    resize();

    const resizeObserver = new ResizeObserver(() => {
      resize();
      renderFrame(performance.now());
    });
    resizeObserver.observe(container);

    let lastTime = performance.now();

    function syncDynamicState(now: number, dt: number) {
      const state = propsRef.current;
      const t = now * 0.001;
      const orb = orbitRef.current;
      orb.yaw += (orb.targetYaw - orb.yaw) * 0.12;
      orb.pitch += (orb.targetPitch - orb.pitch) * 0.12;
      stageGroup.rotation.y = orb.yaw;
      stageGroup.rotation.x = orb.pitch;

      const movingRoad =
        scene === 'highway-convoy' ||
        (scene === 'telemetry-rig' && state.inTransit && !state.shoreCharging);
      const roadSpeed = movingRoad && !reduced ? 3.4 : 0;

      dashes.forEach(d => {
        if (roadSpeed > 0) {
          d.position.x -= dt * roadSpeed;
          if (d.position.x < -5.8) d.position.x += 12;
        }
      });

      gantryPosts.forEach(post => {
        if (roadSpeed > 0) {
          post.position.x -= dt * roadSpeed * 0.7;
          if (post.position.x < -6.1) post.position.x += 12.4;
        }
      });

      if (mainRig && !reduced) {
        mainRig.condenserFans.forEach(fan => {
          fan.rotation.x += dt * 14;
        });
      }

      if (scene === 'highway-convoy' && mainRig) {
        mainRig.root.visible = state.consolidated;
        vans.forEach(v => {
          v.root.visible = !state.consolidated;
        });
        const tone = state.consolidated ? 0x78bba9 : 0xd17f6c;
        dashMat.color.setHex(tone);
        guideLedMat.color.setHex(tone);
        rimLight.color.setHex(tone);

        if (!reduced) {
          mainRig.root.position.y = Math.sin(t * 5.2) * 0.012;
          mainRig.wheels.forEach(w => {
            w.rotation.z -= dt * 8.8;
          });
          vans.forEach((v, idx) => {
            v.root.position.y = Math.sin(t * 6 + idx) * 0.014;
            v.wheels.forEach(w => {
              w.rotation.z -= dt * 9.8;
            });
          });
        }
      }

      if (scene === 'depot-shorepower' && mainRig) {
        const toneHex =
          state.chargeTone === 'blocked'
            ? 0xd17f6c
            : state.chargeTone === 'ochre'
              ? 0xd9ac66
              : 0x78bba9;
        const activeBars = state.chargeTone === 'blocked' ? 2 : 4;
        const spinSpeed = state.chargeTone === 'blocked' ? 0.9 : state.chargeTone === 'ochre' ? 2.0 : 4.5;

        rimLight.color.setHex(toneHex);
        dashMat.color.setHex(toneHex);
        guideLedMat.color.setHex(toneHex);
        mainRig.accentMat.color.setHex(toneHex);
        mainRig.accentMat.emissive.setHex(toneHex);

        if (turbineRotor && !reduced) {
          turbineRotor.rotation.z -= dt * spinSpeed;
        }

        lfpCells.forEach((cell, idx) => {
          const mat = cell.material as THREE.MeshStandardMaterial;
          const lit = idx < activeBars;
          mat.color.setHex(lit ? toneHex : 0x262d29);
          mat.emissive.setHex(lit ? toneHex : 0x000000);
          mat.emissiveIntensity = lit ? 0.65 : 0;
        });

        if (cableCurve) {
          energyOrbs.forEach((orbMesh, idx) => {
            const mat = orbMesh.material as THREE.MeshStandardMaterial;
            mat.color.setHex(toneHex);
            mat.emissive.setHex(toneHex);
            const u = reduced
              ? idx / energyOrbs.length
              : (t * (spinSpeed * 0.24) + idx / energyOrbs.length) % 1;
            orbMesh.position.copy(cableCurve!.getPointAt(u));
          });
        }
      }

      if ((scene === 'reefer-bay' || scene === 'telemetry-rig') && mainRig) {
        const ok = scene === 'reefer-bay' ? state.approved && state.pallets <= 8 : !state.hasHeatwave;
        const toneHex = !ok
          ? 0xd17f6c
          : state.shoreCharging
            ? 0xd9ac66
            : 0x78bba9;

        mainRig.accentMat.color.setHex(toneHex);
        mainRig.accentMat.emissive.setHex(toneHex);
        guideLedMat.color.setHex(toneHex);
        rimLight.color.setHex(toneHex);
        mainRig.lfpGlow.scale.x = Math.max(0.15, Math.min(1, state.socPercent / 100));

        if (movingRoad && !reduced) {
          mainRig.root.position.y = Math.sin(t * 5) * 0.011;
          mainRig.wheels.forEach(w => {
            w.rotation.z -= dt * 8.2;
          });
        } else {
          mainRig.root.position.y = 0;
        }

        // Reset slide animation when bay is cleared (e.g., corridor switch / reset)
        if (state.pallets === 0) {
          slideAnim = null;
          if (!state.lastAddedRange) lastAddedSeq = 0;
        }

        // Trigger slide-in & star burst when new pallet(s) are accepted
        if (state.lastAddedRange && state.lastAddedRange.seq > 0 && state.lastAddedRange.seq !== lastAddedSeq) {
          lastAddedSeq = state.lastAddedRange.seq;
          if (!reduced) {
            slideAnim = {
              startIdx: state.lastAddedRange.startIdx,
              count: state.lastAddedRange.count,
              startMs: now,
            };
            const firstPos = slotBasePositions[Math.min(7, state.lastAddedRange.startIdx)] ?? new THREE.Vector3(-0.8, 0.44, 0);
            burstOrigin.set(firstPos.x, firstPos.y + 0.24, firstPos.z);
            burstStartMs = now;
          }
        }

        // Each crate shares the same tier material.
        if (lastCargoStatus !== ok) {
          lastCargoStatus = ok;
          palletGroups[0]?.traverse(child => {
            if (child instanceof THREE.Mesh && child.name === 'cargoTier') {
              child.material.color.setHex(ok ? 0x78bba9 : 0xd17f6c);
            }
          });
        }

        palletGroups.forEach((grp, idx) => {
          const occupied = idx < state.pallets;
          grp.visible = occupied;
          const basePos = slotBasePositions[idx];
          if (!basePos) return;

          if (
            slideAnim &&
            !reduced &&
            idx >= slideAnim.startIdx &&
            idx < slideAnim.startIdx + slideAnim.count
          ) {
            const delay = (idx - slideAnim.startIdx) * 45;
            const rawProgress = Math.max(0, Math.min(1, (now - slideAnim.startMs - delay) / 360));
            const ease = 1 - Math.pow(1 - rawProgress, 3);
            grp.position.x = -2.02 + (basePos.x + 2.02) * ease;
            grp.position.y = basePos.y + (1 - ease) * 0.08;
            grp.position.z = basePos.z;
            grp.scale.y = 0.85 + 0.15 * ease;
          } else {
            grp.position.copy(basePos);
            const targetScale = occupied ? 1 : 0.65;
            grp.scale.y += (targetScale - grp.scale.y) * 0.22;
          }
        });

        // Preview highlight on projected pallet slots during drag-over
        if (previewBoxMat && previewEdgeMat) {
          const preview = state.previewSlots;
          if (preview && preview.count > 0) {
            const pHex = preview.approved ? 0x78bba9 : 0xd17f6c;
            previewBoxMat.color.setHex(pHex);
            previewEdgeMat.color.setHex(pHex);
            const pulse = reduced ? 0.26 : 0.2 + Math.sin(t * 6) * 0.08;
            previewBoxMat.opacity = pulse;
          }
          slotPreviewGroups.forEach((previewGrp, idx) => {
            if (!preview || preview.count <= 0) {
              previewGrp.visible = false;
              return;
            }
            const endIdx = Math.min(8, preview.startIdx + preview.count);
            const inRange = preview.approved
              ? idx >= preview.startIdx && idx < endIdx
              : idx >= Math.min(7, preview.startIdx) && idx < Math.max(Math.min(8, preview.startIdx + 1), endIdx);
            previewGrp.visible = inRange;
          });
        }

        // Acceptance star burst particles at newly placed pallet slot
        if (burstStarMat && burstStartMs > 0) {
          const elapsed = (now - burstStartMs) / 520;
          if (elapsed >= 1 || reduced) {
            burstStartMs = -1;
            burstStarMat.opacity = 0;
            burstStars.forEach(star => {
              star.visible = false;
            });
          } else {
            const ease = 1 - Math.pow(1 - elapsed, 2);
            burstStarMat.opacity = (1 - elapsed) * 0.92;
            burstStars.forEach((star, idx) => {
              const seed = burstStarSeeds[idx];
              star.visible = true;
              star.position.set(
                burstOrigin.x + seed.vx * ease * 0.45,
                burstOrigin.y + seed.vy * ease * 0.42 - elapsed * elapsed * 0.14,
                burstOrigin.z + seed.vz * ease * 0.45,
              );
              star.rotation.y = elapsed * seed.rot;
              const sc = Math.max(0.2, 1 - elapsed * 0.65);
              star.scale.setScalar(sc);
            });
          }
        }

        coldStreamParticles.forEach(mist => {
          const { phase, zLane } = mist.userData as { phase: number; zLane: number };
          const p = reduced ? phase : (phase + t * 0.55) % 1;
          mist.position.set(0.45 - p * 2.0, 1.5 - p * 0.14, zLane);
        });

        if (scanGroup && scanSheetMat) {
          scanSheetMat.color.setHex(toneHex);
          if (!reduced) {
            scanGroup.position.x = -0.44 + Math.sin(t * 2.0) * 1.1;
          }
        }

        const doorTarget = state.doorsOpen || state.pallets > 8 ? 1.2 : 0.16;
        if (leftDoorPivot && rightDoorPivot) {
          leftDoorPivot.rotation.y += (-doorTarget - leftDoorPivot.rotation.y) * 0.16;
          rightDoorPivot.rotation.y += (doorTarget - rightDoorPivot.rotation.y) * 0.16;
        }

        quietRings.forEach((ring, idx) => {
          const mat = ring.material as THREE.MeshBasicMaterial;
          if (scene === 'telemetry-rig' && state.quiet) {
            const pulse = reduced ? 0.5 : (t * 0.9 + idx * 0.5) % 1;
            const s = 0.85 + pulse * 0.65;
            ring.scale.set(s, 1, s);
            mat.opacity = (1 - pulse) * 0.5;
          } else {
            mat.opacity = 0;
          }
        });
      }

      camera.lookAt(0, 0.78, 0);
    }

    const bayCornersLocal = [
      new THREE.Vector3(-1.72, 0.36, -0.62),
      new THREE.Vector3(-1.72, 0.36, 0.62),
      new THREE.Vector3(-1.72, 1.66, -0.62),
      new THREE.Vector3(-1.72, 1.66, 0.62),
      new THREE.Vector3(0.65, 0.36, -0.62),
      new THREE.Vector3(0.65, 0.36, 0.62),
      new THREE.Vector3(0.65, 1.66, -0.62),
      new THREE.Vector3(0.65, 1.66, 0.62),
    ];
    const tmpVec = new THREE.Vector3();
    let lastProjSignature = '';

    function emitBayProjection() {
      const cb = propsRef.current.onBayProjection;
      if (scene !== 'reefer-bay' || !cb || !container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;

      stageGroup.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const corner of bayCornersLocal) {
        tmpVec.copy(corner).applyMatrix4(stageGroup.matrixWorld).project(camera);
        const sx = (tmpVec.x * 0.5 + 0.5) * w;
        const sy = (-tmpVec.y * 0.5 + 0.5) * h;
        if (sx < minX) minX = sx;
        if (sy < minY) minY = sy;
        if (sx > maxX) maxX = sx;
        if (sy > maxY) maxY = sy;
      }

      const slotScreens = slotBasePositions.map(pos => {
        tmpVec.set(pos.x, pos.y + 0.16, pos.z).applyMatrix4(stageGroup.matrixWorld).project(camera);
        return {
          x: (tmpVec.x * 0.5 + 0.5) * w,
          y: (-tmpVec.y * 0.5 + 0.5) * h,
        };
      });

      const sig = `${Math.round(minX)},${Math.round(minY)},${Math.round(maxX)},${Math.round(maxY)},${Math.round(slotScreens[0]?.x ?? 0)}`;
      if (sig === lastProjSignature) return;
      lastProjSignature = sig;

      cb({
        bayRect: {
          left: Math.max(0, minX),
          top: Math.max(0, minY),
          right: Math.min(w, maxX),
          bottom: Math.min(h, maxY),
          width: Math.max(0, Math.min(w, maxX) - Math.max(0, minX)),
          height: Math.max(0, Math.min(h, maxY) - Math.max(0, minY)),
        },
        slotScreens,
      });
    }

    function renderFrame(now: number) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      syncDynamicState(now, dt);
      if (shadowDirtyRef.current) {
        renderer.shadowMap.needsUpdate = true;
        shadowDirtyRef.current = false;
      }
      renderer.render(threeScene, camera);
      emitBayProjection();
    }

    shadowDirtyRef.current = true;
    const loop = startSceneLoop(container, reduced, resize, renderFrame);
    requestRenderRef.current = () => loop.boost(600);

    return () => {
      loop.stop();
      requestRenderRef.current = null;
      resizeObserver.disconnect();
      themeObserver.disconnect();
      disposeScene(threeScene, renderer);
    };
  }, [reduced, scene]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!interactive || event.button !== 0) return;
    orbitRef.current.dragging = true;
    orbitRef.current.lastX = event.clientX;
    orbitRef.current.lastY = event.clientY;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!interactive) return;
    const orb = orbitRef.current;
    if (orb.dragging) {
      const dx = event.clientX - orb.lastX;
      const dy = event.clientY - orb.lastY;
      orb.lastX = event.clientX;
      orb.lastY = event.clientY;
      orb.targetYaw = Math.max(-1.08, Math.min(1.08, orb.targetYaw + dx * 0.011));
      orb.targetPitch = Math.max(-0.28, Math.min(0.35, orb.targetPitch + dy * 0.007));
      requestRenderRef.current?.();
    } else if (!reduced && event.pointerType === 'mouse') {
      const rect = event.currentTarget.getBoundingClientRect();
      const nx = (event.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
      const ny = (event.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
      orb.targetYaw = nx * 0.34;
      orb.targetPitch = ny * 0.16;
    }
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    orbitRef.current.dragging = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function onPointerLeave() {
    if (!orbitRef.current.dragging) {
      orbitRef.current.targetYaw = 0;
      orbitRef.current.targetPitch = 0;
      requestRenderRef.current?.();
    }
  }

  if (webglFailed) {
    return (
      <div
        className={`three-cold-stage fallback ${className}`}
        role="img"
        aria-label={ariaLabel ?? '3D cold-chain model'}
      >
        <img src={`${import.meta.env.BASE_URL}3d-urban-dawn.jpg`} alt="" />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`three-cold-stage ${interactive ? 'is-interactive' : ''} ${className}`}
      role="img"
      aria-label={ariaLabel ?? 'Interactive 3D cold-chain model'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
    />
  );
}
