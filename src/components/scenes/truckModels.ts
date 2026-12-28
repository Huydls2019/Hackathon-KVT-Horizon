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

export function buildDeliveryVan(colorHex = 0xc8553d) {
  const root = new THREE.Group();
  const vanWheel = createDetailedWheel(0.185, 0.115);
  const wheels: THREE.Group[] = [];

  const vanMat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.22,
    metalness: 0.18,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
  });
  const podMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f3,
    roughness: 0.22,
    metalness: 0.08,
    clearcoat: 0.78,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1b2022,
    roughness: 0.56,
    metalness: 0.36,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: 0xaab6c2,
    roughness: 0.28,
    metalness: 0.78,
    clearcoat: 0.35,
  });
  const seamMat = new THREE.MeshStandardMaterial({
    color: 0x16191b,
    roughness: 0.7,
    metalness: 0.2,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x14222c,
    roughness: 0.06,
    metalness: 0.22,
    clearcoat: 1,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xfef08a,
    emissiveIntensity: 0.9,
    roughness: 0.15,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xe6f9f4,
    emissive: 0xc2f2e4,
    emissiveIntensity: 0.95,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.85,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.65,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xeaf0f2,
    roughness: 0.4,
    metalness: 0.1,
  });

  // Sculpted high-roof refrigerated commercial van silhouette (bevelSegments: 4)
  const shape = new THREE.Shape();
  shape.moveTo(-0.88, 0);
  shape.lineTo(0.88, 0);
  shape.lineTo(0.93, 0.26);
  shape.lineTo(0.86, 0.38);
  shape.lineTo(0.62, 0.49);
  shape.lineTo(0.35, 0.77);
  shape.lineTo(-0.84, 0.77);
  shape.lineTo(-0.88, 0.72);
  shape.closePath();

  const vanGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.76,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 4,
  });
  vanGeo.translate(0, 0, -0.38);
  const body = new THREE.Mesh(vanGeo, vanMat);
  body.position.set(0, 0.18, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  // Lower composite rocker skirt cladding along both sides
  [-0.405, 0.405].forEach(zSide => {
    const midSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.09, 0.025), darkMat);
    midSkirt.position.set(0, 0.21, zSide);
    root.add(midSkirt);

    // Flared wheel-arch trim over front & rear wheels
    [0.54, -0.54].forEach(xWheel => {
      const archTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.04), darkMat);
      archTop.position.set(xWheel, 0.41, zSide);
      root.add(archTop);
      const archFront = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.15, 0.04), darkMat);
      archFront.position.set(xWheel + 0.2, 0.34, zSide);
      root.add(archFront);
      const archRear = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.15, 0.04), darkMat);
      archRear.position.set(xWheel - 0.2, 0.34, zSide);
      root.add(archRear);
    });

    // Sliding cargo door track rail + vertical panel seams
    const slideRail = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.018, 0.02), darkMat);
    slideRail.position.set(-0.32, 0.56, zSide + (zSide > 0 ? 0.008 : -0.008));
    root.add(slideRail);

    [-0.56, -0.04, 0.38].forEach(xSeam => {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.62, 0.012), seamMat);
      seam.position.set(xSeam, 0.57, zSide + (zSide > 0 ? 0.008 : -0.008));
      root.add(seam);
    });

    // Door handles (cab + sliding cargo door)
    const cabHandle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.025), darkMat);
    cabHandle.position.set(0.11, 0.57, zSide + (zSide > 0 ? 0.012 : -0.012));
    root.add(cabHandle);

    const cargoHandle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.025), darkMat);
    cargoHandle.position.set(-0.12, 0.54, zSide + (zSide > 0 ? 0.012 : -0.012));
    root.add(cargoHandle);

    // Subtle reflective safety stripe + side amber marker
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.022, 0.014), podMat);
    stripe.position.set(-0.24, 0.44, zSide + (zSide > 0 ? 0.009 : -0.009));
    root.add(stripe);

    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.022, 0.016), amberMat);
    marker.position.set(-0.78, 0.44, zSide + (zSide > 0 ? 0.01 : -0.01));
    root.add(marker);
  });

  // Roof-mounted refrigerated chiller pod (beveled white housing + recessed dark condenser grille)
  const podShape = new THREE.Shape();
  podShape.moveTo(-0.34, 0);
  podShape.lineTo(0.28, 0);
  podShape.lineTo(0.22, 0.14);
  podShape.lineTo(-0.3, 0.14);
  podShape.closePath();

  const podGeo = new THREE.ExtrudeGeometry(podShape, {
    depth: 0.46,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  podGeo.translate(0, 0, -0.23);
  const chillerPod = new THREE.Mesh(podGeo, podMat);
  chillerPod.position.set(-0.08, 0.96, 0);
  chillerPod.castShadow = true;
  root.add(chillerPod);

  const condenserRecess = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.085, 0.34), darkMat);
  condenserRecess.position.set(0.245, 1.03, 0);
  root.add(condenserRecess);

  [-0.08, 0.08].forEach(zLouver => {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.018, 0.12), trimMat);
    louver.position.set(0.252, 1.03, zLouver);
    root.add(louver);
  });

  // Roof structural ribs behind chiller pod
  [-0.24, 0.24].forEach(zRail => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.025), darkMat);
    rail.position.set(-0.62, 0.99, zRail);
    root.add(rail);
  });

  // Sloped tinted windshield + A-pillar frame + side cab windows + wipers
  const ws = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.68), glassMat);
  ws.position.set(0.51, 0.79, 0);
  ws.rotation.z = 0.59;
  root.add(ws);

  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.83), glassMat);
  sideWin.position.set(0.26, 0.78, 0);
  root.add(sideWin);

  // Twin side wing mirrors on stems
  [-0.45, 0.45].forEach(zMir => {
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.022, 0.08), darkMat);
    stem.position.set(0.38, 0.69, zMir > 0 ? zMir - 0.03 : zMir + 0.03);
    root.add(stem);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.12, 0.065), darkMat);
    mirror.position.set(0.37, 0.71, zMir);
    root.add(mirror);
  });

  // Front fascia: bumper + intake lip + license plate + recessed grille with 3 slats
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, 0.82), darkMat);
  frontBumper.position.set(0.92, 0.25, 0);
  root.add(frontBumper);

  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.62), trimMat);
  frontLip.position.set(0.97, 0.19, 0);
  root.add(frontLip);

  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.2), plateMat);
  frontPlate.position.set(0.98, 0.25, 0);
  root.add(frontPlate);

  const grilleFrame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.42), darkMat);
  grilleFrame.position.set(0.915, 0.41, 0);
  root.add(grilleFrame);

  for (let s = 0; s < 3; s += 1) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.014, 0.36), trimMat);
    slat.position.set(0.92, 0.37 + s * 0.038, 0);
    root.add(slat);
  }

  // Layered headlamp clusters (warm halogen + crisp LED DRL strip) + lower fog lamps
  [-0.29, 0.29].forEach(zL => {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.085, 0.15), darkMat);
    housing.position.set(0.905, 0.43, zL);
    root.add(housing);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.05, 0.11), lampMat);
    hl.position.set(0.912, 0.43, zL);
    root.add(hl);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.016, 0.13), drlMat);
    drl.position.set(0.914, 0.466, zL);
    root.add(drl);

    const fog = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.036, 0.07), lampMat);
    fog.position.set(0.965, 0.25, zL * 0.96);
    root.add(fog);
  });

  // Rear fascia: barn-door seam, twin vertical LED tail-lights, 3rd brake light, step bumper & exhaust
  const rearSeam = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.68, 0.014), seamMat);
  rearSeam.position.set(-0.91, 0.59, 0);
  root.add(rearSeam);

  [-0.33, 0.33].forEach(zT => {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.065), tailMat);
    tail.position.set(-0.905, 0.49, zT);
    root.add(tail);
  });

  const brakeTop = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 0.24), tailMat);
  brakeTop.position.set(-0.885, 0.94, 0);
  root.add(brakeTop);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.82), darkMat);
  rearBumper.position.set(-0.9, 0.24, 0);
  root.add(rearBumper);

  const exhaust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.14, 8),
    trimMat,
  );
  exhaust.rotation.z = Math.PI / 2;
  exhaust.position.set(-0.9, 0.16, 0.24);
  root.add(exhaust);

  // 4 detailed alloy wheels
  [
    [0.54, 0.185, 0.39],
    [0.54, 0.185, -0.39],
    [-0.54, 0.185, 0.39],
    [-0.54, 0.185, -0.39],
  ].forEach(([wx, wy, wz]) => {
    const w = vanWheel.clone();
    w.position.set(wx, wy, wz);
    wheels.push(w);
    root.add(w);
  });

  batchBoxes(root);
  return { root, wheels };
}

