import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } });
try {
  const { disposeScene } = await vite.ssrLoadModule('/src/components/scenes/disposeScene.ts');
  const { startSceneLoop } = await vite.ssrLoadModule('/src/components/scenes/sceneLoop.ts');
  let frames = new Map(), id = 0;
  globalThis.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
  for (let i = 0; i < 20; i++) {
    const loop = startSceneLoop({ closest: () => null }, false, () => {}, () => {});
    loop.invalidate();
    assert.equal(frames.size, 1);
    loop.stop();
    assert.equal(frames.size, 0);
    const scene = new THREE.Scene();
    const geometry = new THREE.BoxGeometry(), mat = new THREE.MeshBasicMaterial();
    const light = new THREE.DirectionalLight();
    scene.add(new THREE.Mesh(geometry, mat), new THREE.Mesh(geometry, [mat, mat]), light);
    let g = 0, m = 0, shadow = 0, renderer = 0;
    geometry.addEventListener('dispose', () => g++);
    mat.addEventListener('dispose', () => m++);
    light.shadow.dispose = () => shadow++;
    disposeScene(scene, { dispose() { renderer++; } });
    assert.deepEqual([g, m, shadow, renderer], [1, 1, 1, 1]);
  }
  console.log('Passed 20 simulated scene mount and disposal cycles.');
} finally { await vite.close(); }
