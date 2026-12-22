import * as THREE from 'three';

import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Bake rigid parts only. Wheels, fan pivots and charge indicators stay independent.
function batchBoxes(root: THREE.Group, dynamic?: THREE.Mesh) {
  const batches = new Map<THREE.Material, THREE.Mesh<THREE.BoxGeometry>[]>();
  for (const part of root.children) {
    if (!(part instanceof THREE.Mesh) || !(part.geometry instanceof THREE.BoxGeometry)
      || part === dynamic || part.name || part.material.transparent || Array.isArray(part.material)) continue;
    const group = batches.get(part.material) ?? [];
    group.push(part);
    batches.set(part.material, group);
  }
  for (const [material, parts] of batches) {
    if (parts.length < 2) continue;
    const geometry = mergeGeometries(parts.map(part => {
      part.updateMatrix();
      return part.geometry.applyMatrix4(part.matrix);
    }));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = parts.some(part => part.castShadow);
    mesh.receiveShadow = parts.some(part => part.receiveShadow);
    root.remove(...parts);
    parts.forEach(part => part.geometry.dispose());
    root.add(mesh);
  }
}

export function createDetailedWheel(radius = 0.25, width = 0.16) {
  const group = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x161918,
    roughness: 0.76,
    metalness: 0.12,
  });
  const alloyMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4ddd8,
    roughness: 0.22,
    metalness: 0.85,
    clearcoat: 0.5,
  });
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x262d2a,
    roughness: 0.4,
    metalness: 0.7,
  });

  // Main tread cylinder
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 28);
  tireGeo.rotateX(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  group.add(tire);

  // Sidewall torus shoulders for realistic rounded tire profile
  [-width * 0.42, width * 0.42].forEach(zOff => {
    const shoulder = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.84, width * 0.22, 10, 24),
      tireMat,
    );
    shoulder.position.z = zOff;
    group.add(shoulder);
  });

  // Alloy dish rim
  const rimGeo = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.014, 20);
  rimGeo.rotateX(Math.PI / 2);
  group.add(new THREE.Mesh(rimGeo, alloyMat));

  // 5 Radial spokes + center hubcap
  for (let s = 0; s < 5; s += 1) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(radius * 0.98, 0.036, width + 0.022),
      hubMat,
    );
    spoke.rotation.z = (s * Math.PI) / 5;
    group.add(spoke);
  }
  const capGeo = new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width + 0.03, 14);
  capGeo.rotateX(Math.PI / 2);
  group.add(new THREE.Mesh(capGeo, hubMat));

  batchBoxes(group);
  return group;
}

export function createEuroPalletCrate(approved = true) {
  const group = new THREE.Group();

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x3b443f,
    roughness: 0.65,
    metalness: 0.25,
  });
  // Slatted polymer Euro-pallet base
  for (let b = -1; b <= 1; b += 1) {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.08), deckMat);
    runner.position.set(0, 0.025, b * 0.16);
    group.add(runner);
  }
  for (let slat = -1; slat <= 1; slat += 1) {
    const topSlat = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.024, 0.44), deckMat);
    topSlat.position.set(slat * 0.15, 0.06, 0);
    group.add(topSlat);
  }

  // Stacked modular cold-chain cargo crates (2 tiers) with thermal LED band
  const crateMat = new THREE.MeshPhysicalMaterial({
    color: approved ? 0x5eead4 : 0xf87171,
    roughness: 0.28,
    metalness: 0.1,
    clearcoat: 0.6,
    transparent: true,
    opacity: 0.94,
  });
  const lidMat = new THREE.MeshStandardMaterial({
    color: 0xe6ece8,
    roughness: 0.35,
    metalness: 0.2,
  });

  [0.21, 0.48].forEach(yTier => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.23, 0.41), crateMat);
    box.position.set(0, yTier, 0);
    box.castShadow = true;
    box.name = 'cargoTier';
    group.add(box);

    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.025, 0.42), lidMat);
    lid.position.set(0, yTier + 0.12, 0);
    group.add(lid);
  });

  // Vertical strap band
  const strap = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.56, 0.435),
    new THREE.MeshStandardMaterial({ color: 0x1a221e, roughness: 0.5 }),
  );
  strap.position.set(0, 0.35, 0);
  group.add(strap);

  batchBoxes(group);
  return group;
}

export function buildRigidEtruTruck(opts: { cutaway?: boolean; accentHex?: number }) {
  const { cutaway = false, accentHex = 0x85cbb9 } = opts;
  const root = new THREE.Group();
  const wheels: THREE.Group[] = [];
  const condenserFans: THREE.Group[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f7f5,
    roughness: 0.2,
    metalness: 0.08,
    clearcoat: 0.85,
    clearcoatRoughness: 0.15,
    transparent: cutaway,
    opacity: cutaway ? 0.24 : 1,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: 0xb5c1ce,
    roughness: 0.24,
    metalness: 0.82,
    clearcoat: 0.4,
  });
  const cabMat = new THREE.MeshPhysicalMaterial({
    color: 0xecf1ee,
    roughness: 0.18,
    metalness: 0.14,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x252c32,
    roughness: 0.58,
    metalness: 0.52,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x203344,
    roughness: 0.06,
    metalness: 0.18,
    clearcoat: 1,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });

  // Twin I-beam chassis rails + crossmembers + rear underride guard
  [-0.32, 0.32].forEach(zRail => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.13, 0.1), chassisMat);
    rail.position.set(0.02, 0.31, zRail);
    rail.castShadow = true;
    root.add(rail);
  });
  const bumperRear = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 1.14), chassisMat);
  bumperRear.position.set(-1.7, 0.26, 0);
  root.add(bumperRear);

  // Rear LED tail-lights
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.8,
  });
  [-0.44, 0.44].forEach(zTail => {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.18), tailMat);
    tail.position.set(-1.73, 0.26, zTail);
    root.add(tail);
  });

  // Insulated Reefer Trailer Box
  const box = new THREE.Mesh(new THREE.BoxGeometry(2.52, 1.28, 1.22), bodyMat);
  box.position.set(-0.44, 1.02, 0);
  box.castShadow = !cutaway;
  box.receiveShadow = true;
  root.add(box);

  // Anodized Aluminum Edge Frame Rails around the Trailer Box
  const framePositions: [number, number, number, number, number, number][] = [
    [2.54, 0.045, 0.045, -0.44, 1.66, 0.61],
    [2.54, 0.045, 0.045, -0.44, 1.66, -0.61],
    [2.54, 0.045, 0.045, -0.44, 0.38, 0.61],
    [2.54, 0.045, 0.045, -0.44, 0.38, -0.61],
    [0.045, 1.3, 0.045, 0.82, 1.02, 0.61],
    [0.045, 1.3, 0.045, 0.82, 1.02, -0.61],
    [0.045, 1.3, 0.045, -1.7, 1.02, 0.61],
    [0.045, 1.3, 0.045, -1.7, 1.02, -0.61],
  ];
  framePositions.forEach(([w, h, d, px, py, pz]) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trimMat);
    rail.position.set(px, py, pz);
    root.add(rail);
  });

  if (cutaway) {
    // Ribbed aluminum T-rail cold-airflow floor
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(2.44, 0.05, 1.16),
      new THREE.MeshStandardMaterial({ color: 0x2c3530, roughness: 0.45, metalness: 0.6 }),
    );
    floor.position.set(-0.44, 0.41, 0);
    floor.receiveShadow = true;
    root.add(floor);

    for (let g = -4; g <= 4; g += 1) {
      const groove = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.012, 0.03), trimMat);
      groove.position.set(-0.44, 0.44, g * 0.12);
      root.add(groove);
    }

    // Ceiling evaporator chiller unit inside trailer
    const evap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.86), trimMat);
    evap.position.set(0.52, 1.56, 0);
    root.add(evap);
  } else {
    // Exterior corrugated structural vertical ribs + luminous telemetry line
    for (let r = 0; r < 8; r += 1) {
      const ribX = -1.48 + r * 0.3;
      [-0.615, 0.615].forEach(zSide => {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.16, 0.018), bodyMat);
        rib.position.set(ribX, 1.02, zSide);
        root.add(rib);
      });
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.05, 1.245), accentMat);
    stripe.position.set(-0.44, 0.66, 0);
    root.add(stripe);
  }

  // Sculpted Aerodynamic Cab using ExtrudeGeometry for sloped windshield & rounded nose
  const cabShape = new THREE.Shape();
  cabShape.moveTo(0, 0);
  cabShape.lineTo(0.88, 0);
  cabShape.lineTo(0.92, 0.42);
  cabShape.lineTo(0.76, 0.92);
  cabShape.lineTo(0.56, 1.02);
  cabShape.lineTo(0, 1.02);
  cabShape.closePath();

  const cabGeo = new THREE.ExtrudeGeometry(cabShape, {
    depth: 1.08,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  cabGeo.translate(0, 0, -0.54);
  const cabMesh = new THREE.Mesh(cabGeo, cabMat);
  cabMesh.position.set(0.86, 0.36, 0);
  cabMesh.castShadow = true;
  cabMesh.receiveShadow = true;
  root.add(cabMesh);

  // Sloped Tinted Windshield
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.98), glassMat);
  windshield.position.set(1.69, 1.03, 0);
  windshield.rotation.z = 0.31;
  root.add(windshield);

  // Side Cab Windows
  const sideWindows = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 1.165), glassMat);
  sideWindows.position.set(1.33, 1.02, 0);
  root.add(sideWindows);

  // Front Bumper + 3 Metallic Grille Louvers + LED DRL Headlights
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 1.16), chassisMat);
  frontBumper.position.set(1.76, 0.44, 0);
  root.add(frontBumper);

  for (let l = 0; l < 3; l += 1) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.72), chassisMat);
    louver.position.set(1.78, 0.62 + l * 0.07, 0);
    root.add(louver);
  }

  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfefce8,
    emissive: 0xfef08a,
    emissiveIntensity: 1.1,
  });
  [-0.42, 0.42].forEach(zLamp => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.2), headMat);
    lamp.position.set(1.81, 0.48, zLamp);
    root.add(lamp);

    // Side-view mirrors on twin arms
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.16), chassisMat);
    arm.position.set(1.58, 1.08, zLamp > 0 ? 0.62 : -0.62);
    root.add(arm);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.05), chassisMat);
    mirror.position.set(1.58, 1.04, zLamp > 0 ? 0.7 : -0.7);
    root.add(mirror);

    // Front wheel arch fenders
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.045, 8, 16, Math.PI),
      chassisMat,
    );
    arch.position.set(1.28, 0.28, zLamp > 0 ? 0.56 : -0.56);
    root.add(arch);
  });

  // Sculpted Nose-Mount Aerodynamic e-TRU Condenser + Twin Spinning Fans
  const truPod = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.88), trimMat);
  truPod.position.set(0.98, 1.54, 0);
  truPod.castShadow = true;
  root.add(truPod);

  [-0.22, 0.22].forEach(zFan => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.018, 8, 20),
      chassisMat,
    );
    ring.rotation.y = Math.PI / 2;
    ring.position.set(1.175, 1.54, zFan);
    root.add(ring);

    const fanGroup = new THREE.Group();
    fanGroup.position.set(1.17, 1.54, zFan);
    for (let b = 0; b < 3; b += 1) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.18, 0.035), trimMat);
      blade.rotation.x = (b * Math.PI) / 3;
      fanGroup.add(blade);
    }
    condenserFans.push(fanGroup);
    root.add(fanGroup);
  });

  const truLED = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.045, 0.72), accentMat);
  truLED.position.set(0.98, 1.72, 0);
  root.add(truLED);

  // Underbody Finned 33 kWh LFP Battery Enclosure
  const lfpShell = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.2, 1.04), chassisMat);
  lfpShell.position.set(0.16, 0.25, 0);
  lfpShell.castShadow = true;
  root.add(lfpShell);

  const lfpGlow = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.075, 1.07), accentMat);
  lfpGlow.position.set(0.16, 0.25, 0);
  root.add(lfpGlow);

  // Door seals, reflective tape and hardware on the insulated body.
  function detail(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    part.position.set(x, y, z);
    root.add(part);
  }
  const amber = new THREE.MeshStandardMaterial({ color: 0xe5a14e, emissive: 0x603108 });
  for (const side of [-1, 1]) {
    detail(chassisMat, 1.05, .77, side * .585, .12, .035, .028);
    detail(trimMat, 1.02, .35, side * .59, .28, .036, .09);
    detail(chassisMat, 1.45, 1.02, side * .585, .025, .38, .02);
    detail(chassisMat, -1.64, .215, side * .54, .026, .32, .205);
    for (const x of [-1.53, -.42, .67]) {
      detail(amber, x, .425, side * .626, .106, .042, .022);
    }
    if (!cutaway) {
      detail(trimMat, -1.733, 1.02, side * .235, .038, 1.19, .034);
      detail(chassisMat, -1.755, .825, side * .30, .035, .04, .17);
      for (const y of [.55, 1, 1.49]) detail(trimMat, -1.735, y, side * .535, .035, .055, .15);
      detail(chassisMat, .21, 1.01, side * .623, .013, 1.2, .014);
      detail(trimMat, .29, .94, side * .64, .042, .22, .033);
    }
    for (let i = 0; i < 5; i++) detail(chassisMat, .98, 1.45 + i * .04, side * .443, .24, .018, .018);
  }
  if (!cutaway) detail(chassisMat, -1.706, 1.02, 0, .022, 1.24, .022);
  batchBoxes(root, lfpGlow);

  // 6 Detailed Alloy Wheels
  const wheelPositions: [number, number, number][] = [
    [1.28, 0.25, 0.56],
    [1.28, 0.25, -0.56],
    [-0.84, 0.25, 0.56],
    [-0.84, 0.25, -0.56],
    [-1.36, 0.25, 0.56],
    [-1.36, 0.25, -0.56],
  ];
  const wheel = createDetailedWheel(0.25, 0.16);
  wheelPositions.forEach(([wx, wy, wz]) => {
    const w = wheel.clone();
    w.position.set(wx, wy, wz);
    wheels.push(w);
    root.add(w);
  });

  return { root, wheels, condenserFans, accentMat, lfpGlow };
}

export function buildDeliveryVan(colorHex = 0xd94e38) {
  const root = new THREE.Group();
  const vanWheel = createDetailedWheel(0.18, 0.11);
  const wheels: THREE.Group[] = [];

  const vanMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.26,
    metalness: 0.14,
    clearcoat: 0.85,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1b1f1d,
    roughness: 0.55,
    metalness: 0.4,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x101816,
    roughness: 0.08,
    metalness: 0.2,
    clearcoat: 1,
  });

  // Sculpted van profile
  const shape = new THREE.Shape();
  shape.moveTo(-0.82, 0);
  shape.lineTo(0.84, 0);
  shape.lineTo(0.88, 0.28);
  shape.lineTo(0.58, 0.48);
  shape.lineTo(0.32, 0.74);
  shape.lineTo(-0.8, 0.74);
  shape.closePath();

  const vanGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.74,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  vanGeo.translate(0, 0, -0.37);
  const body = new THREE.Mesh(vanGeo, vanMat);
  body.position.set(0, 0.18, 0);
  body.castShadow = true;
  root.add(body);

  // Sloped windshield + side cab glass
  const ws = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.31, 0.66), glassMat);
  ws.position.set(0.47, 0.77, 0);
  ws.rotation.z = 0.58;
  root.add(ws);

  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.79), glassMat);
  sideWin.position.set(0.24, 0.76, 0);
  root.add(sideWin);

  // Roof rack bars + bumper + headlights
  [-0.26, 0.26].forEach(zRack => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.025, 0.025), darkMat);
    rail.position.set(-0.24, 0.955, zRack);
    root.add(rail);
  });
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.78), darkMat);
  bumper.position.set(0.88, 0.24, 0);
  root.add(bumper);

  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.9,
  });
  [-0.26, 0.26].forEach(zL => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.13), lampMat);
    hl.position.set(0.9, 0.36, zL);
    root.add(hl);
  });

  [
    [0.52, 0.18, 0.38],
    [0.52, 0.18, -0.38],
    [-0.52, 0.18, 0.38],
    [-0.52, 0.18, -0.38],
  ].forEach(([wx, wy, wz]) => {
    const w = vanWheel.clone();
    w.position.set(wx, wy, wz);
    wheels.push(w);
    root.add(w);
  });

  batchBoxes(root);
  return { root, wheels };
}

