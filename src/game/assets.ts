import * as THREE from 'three';

/**
 * Optional CC0 image assets (public/textures/*.jpg — see CREDITS.md). Everything is preloaded once at start-up;
 * every consumer asks `getImg(name)` and falls back to its procedural texture when the file is missing / failed.
 */
const base = (import.meta.env.BASE_URL || '/') + 'textures/';
const imgs = new Map<string, HTMLImageElement>();
export const ASSET_FILES = [
  'asphalt_diff.jpg', 'asphalt_rough.jpg', 'pavement.jpg', 'concrete.jpg',
  'facade_office_a.jpg', 'facade_office_a_em.jpg', 'facade_office_b.jpg', 'facade_office_b_em.jpg', 'facade_panel.jpg',
];
const loadOne = (name: string) => new Promise<void>((res) => {
  const im = new Image(); im.decoding = 'async';
  im.onload = () => { imgs.set(name, im); res(); };
  im.onerror = () => { console.info('[assets] optional texture missing, using procedural fallback:', name); res(); };
  im.src = base + name;
});
export function preloadAssets(timeoutMs = 6000): Promise<void> {
  return Promise.race([Promise.all(ASSET_FILES.map(loadOne)).then(() => undefined), new Promise<void>((r) => setTimeout(r, timeoutMs))]);
}
export const getImg = (name: string): HTMLImageElement | null => imgs.get(name) ?? null;

const texCache = new Map<string, THREE.Texture>();
/** repeating colour/data texture from a bundled image, or null when unavailable */
export function assetTexture(name: string, opts: { srgb?: boolean; repeat?: [number, number]; aniso?: number } = {}): THREE.Texture | null {
  const key = name + JSON.stringify(opts);
  const hit = texCache.get(key); if (hit) return hit;
  const im = getImg(name); if (!im) return null;
  const t = new THREE.Texture(im);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (opts.repeat) t.repeat.set(...opts.repeat);
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso ?? 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  texCache.set(key, t); return t;
}
