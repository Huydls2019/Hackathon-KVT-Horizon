import * as THREE from 'three';

export function createSculptedTurbine(mastMat: THREE.Material) {
  const root = new THREE.Group();
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.064, 1.52, 16), mastMat);
  mast.position.y = 0.76;
  mast.castShadow = true;
  root.add(mast);

  const nacelle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.2), mastMat);
  nacelle.position.set(0, 1.52, 0.02);
  root.add(nacelle);

  const rotor = new THREE.Group();
  rotor.position.set(0, 1.52, 0.13);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.12, 14), mastMat);
  cone.rotation.x = Math.PI / 2;
  rotor.add(cone);

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.028, 0);
  bladeShape.lineTo(0.028, 0);
  bladeShape.lineTo(0.01, 0.62);
  bladeShape.lineTo(-0.008, 0.62);
  bladeShape.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.012, bevelEnabled: false });

  for (let b = 0; b < 3; b += 1) {
    const pivot = new THREE.Group();
    pivot.rotation.z = (b * Math.PI * 2) / 3;
    const blade = new THREE.Mesh(bladeGeo, mastMat);
    blade.rotation.y = 0.16;
    blade.castShadow = true;
    pivot.add(blade);
    rotor.add(pivot);
  }
  root.add(rotor);
  return { root, rotor };
}

export function createMiniDetailedTruck(batteryMat: THREE.MeshStandardMaterial) {
  const group = new THREE.Group();
  const wheels: THREE.Group[] = [];

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f7f5,
    roughness: 0.2,
    metalness: 0.1,
    clearcoat: 0.9,
  });
  const trimMat = new THREE.MeshPhysicalMaterial({
    color: 0xc8d2cd,
    roughness: 0.26,
    metalness: 0.82,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1a1f1d,
    roughness: 0.6,
    metalness: 0.45,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x223644,
    roughness: 0.06,
    metalness: 0.2,
    clearcoat: 1,
  });

  // Chassis
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, 0.42), darkMat);
  frame.position.set(0, 0.13, 0);
  group.add(frame);

  // Corrugated Reefer Box + Aluminum Roof Trim
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.5, 0.48), bodyMat);
  box.position.set(-0.18, 0.41, 0);
  box.castShadow = true;
  group.add(box);

  const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.025, 0.5), trimMat);
  roofTrim.position.set(-0.18, 0.665, 0);
  group.add(roofTrim);

  // Sculpted Sloped Cab
  const cabShape = new THREE.Shape();
  cabShape.moveTo(0, 0);
  cabShape.lineTo(0.38, 0);
  cabShape.lineTo(0.4, 0.18);
  cabShape.lineTo(0.32, 0.4);
  cabShape.lineTo(0.22, 0.44);
  cabShape.lineTo(0, 0.44);
  cabShape.closePath();
  const cabGeo = new THREE.ExtrudeGeometry(cabShape, {
    depth: 0.44,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  cabGeo.translate(0, 0, -0.22);
  const cab = new THREE.Mesh(cabGeo, bodyMat);
  cab.position.set(0.33, 0.15, 0);
  cab.castShadow = true;
  group.add(cab);

  const ws = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.18, 0.4), glassMat);
  ws.position.set(0.69, 0.44, 0);
  ws.rotation.z = 0.32;
  group.add(ws);

  // Nose-mount e-TRU condenser pod
  const tru = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.34), trimMat);
  tru.position.set(0.38, 0.61, 0);
  group.add(tru);

  // Side glazing, refrigerated body ribs, door handles and marker lights.
  function detail(size: [number, number, number], position: [number, number, number], material: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    group.add(mesh);
  }
  const reflector = new THREE.MeshStandardMaterial({ color: 0xc15b3f });
  for (const side of [-1, 1]) {
    detail([0.225, 0.145, 0.015], [0.511, 0.445, side * 0.236], glassMat);
    detail([0.061, 0.016, 0.019], [0.43, 0.334, side * 0.236], darkMat);
    detail([0.04, 0.076, 0.038], [0.625, 0.425, side * 0.272], darkMat);
    detail([0.024, 0.06, 0.018], [-0.65, 0.2, side * 0.244], reflector);
    detail([0.89, 0.028, 0.014], [-0.18, 0.225, side * 0.242], batteryMat);
    for (let index = 0; index < 8; index++) {
      detail([0.012, 0.37, 0.009], [-0.59 + index * 0.115, 0.445, side * 0.24], trimMat);
    }
  }

  // Headlights
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 1.1,
  });
  [-0.16, 0.16].forEach(zPos => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, 0.08), headMat);
    hl.position.set(0.74, 0.22, zPos);
    group.add(hl);
  });

  // Glowing LFP Underbody Battery
  const lfp = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.065, 0.46), batteryMat);
  lfp.position.set(0.02, 0.11, 0);
  group.add(lfp);

  // 6 Alloy-Rim Wheels
  const tireGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.07, 18);
  tireGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.076, 14);
  rimGeo.rotateX(Math.PI / 2);

  [
    [0.52, 0.1, 0.23],
    [0.52, 0.1, -0.23],
    [-0.34, 0.1, 0.23],
    [-0.34, 0.1, -0.23],
    [-0.56, 0.1, 0.23],
    [-0.56, 0.1, -0.23],
  ].forEach(([wx, wy, wz]) => {
    const wg = new THREE.Group();
    wg.add(new THREE.Mesh(tireGeo, darkMat));
    wg.add(new THREE.Mesh(rimGeo, trimMat));
    wg.position.set(wx, wy, wz);
    wheels.push(wg);
    group.add(wg);
  });

  return { group, wheels };
}

