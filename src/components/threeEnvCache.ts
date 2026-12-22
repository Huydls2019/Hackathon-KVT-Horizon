import * as THREE from 'three';

let sharedEnvTexture: THREE.DataTexture | null = null;

/**
 * Generates and caches a lightweight procedural studio equirectangular environment texture (< 0.3ms)
 * so WebGL scenes get crisp metallic/clearcoat reflections without synchronous PMREMGenerator stalls.
 */
export function getSharedStudioEnvTexture(): THREE.DataTexture {
  if (sharedEnvTexture) return sharedEnvTexture;

  const width = 64;
  const height = 32;
  const data = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    const v = y / (height - 1); // 0 = bottom, 1 = top in Three DataTexture
    // Crisp studio horizon band + bright overhead softbox + warm-green bounce
    const overhead = Math.pow(Math.max(0, v - 0.55) / 0.45, 1.4);
    const horizon = Math.exp(-Math.pow((v - 0.52) / 0.14, 2));
    const ground = Math.max(0, 0.5 - v) * 0.45;

    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      const keyAccent = 0.5 + 0.5 * Math.cos((u - 0.25) * Math.PI * 2);
      const r = Math.min(255, Math.round(34 + overhead * 212 + horizon * 110 + ground * 20 + keyAccent * 16));
      const g = Math.min(255, Math.round(44 + overhead * 208 + horizon * 135 + ground * 36 + keyAccent * 20));
      const b = Math.min(255, Math.round(40 + overhead * 202 + horizon * 118 + ground * 28 + keyAccent * 14));

      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;

  sharedEnvTexture = tex;
  return tex;
}

/**
 * Watches the nearest `[data-tab-active]` keep-alive slot ancestor so WebGL / 2D rAF loops
 * automatically pause at 0% CPU/GPU while an inactive tab is parked with `visibility: hidden`.
 */
export function observeTabSlotActive(
  el: HTMLElement,
  onChange: (active: boolean) => void,
): () => void {
  const slot = el.closest<HTMLElement>('[data-tab-active]');
  if (!slot) {
    onChange(true);
    return () => {};
  }

  const readActive = () => slot.dataset.tabActive === 'true';
  onChange(readActive());

  const observer = new MutationObserver(() => {
    onChange(readActive());
  });
  observer.observe(slot, { attributes: true, attributeFilter: ['data-tab-active'] });

  return () => observer.disconnect();
}
