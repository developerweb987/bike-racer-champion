import * as THREE from 'three';
import { assetTexture, getImg } from './assets';

/* ---------------------------------------------------------------------------
 * Shared "road bend" uniforms: every material is patched so the world curves
 * gently away from the camera (sweeping DHA curves, hills) without touching
 * any gameplay maths.
 * ------------------------------------------------------------------------- */
export const bendU = { uBend: { value: 0 }, uDrop: { value: 0 } };

export function patch<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBend = bendU.uBend;
    sh.uniforms.uDrop = bendU.uDrop;
    const code = `mvPosition.x += uBend * mvPosition.z * mvPosition.z;
       mvPosition.y -= uDrop * mvPosition.z * mvPosition.z;
       gl_Position = projectionMatrix * mvPosition;`;
    let vs = sh.vertexShader;
    if (vs.includes('#include <project_vertex>')) vs = vs.replace('#include <project_vertex>', '#include <project_vertex>\n' + code);
    else vs = vs.replace('gl_Position = projectionMatrix * mvPosition;', code);
    sh.vertexShader = 'uniform float uBend;\nuniform float uDrop;\n' + vs;
  };
  m.customProgramCacheKey = () => 'bend1';
  return m;
}

const textures: THREE.Texture[] = [];
let aniso = 4;
export const setAnisotropy = (n: number) => { aniso = n; textures.forEach((t) => { t.anisotropy = n; t.needsUpdate = true; }); };

export const cv = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export function toTex(c: HTMLCanvasElement, opts: { repeat?: [number, number]; srgb?: boolean; wrap?: boolean } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opts.wrap !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  t.anisotropy = aniso;
  textures.push(t);
  return t;
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function noiseFill(ctx: CanvasRenderingContext2D, w: number, h: number, base: [number, number, number], amp: number) {
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amp;
    d[i] = base[0] + n; d[i + 1] = base[1] + n; d[i + 2] = base[2] + n * 1.05; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/* ------------------------------------------------------------------ ROAD */
export const ROAD_TILE_W = 22; // metres across (road 14.4 + paved shoulders)
export const ROAD_TILE_L = 40;
export const LANE_W = 3.6;
export const ROAD_HALF = 7.2;

type Layer = 'albedo' | 'rough' | 'bump';
function drawRoad(layer: Layer, twoWay: boolean, wet: boolean, size = 2048): HTMLCanvasElement {
  const W = size, H = size;
  const c = cv(W, H); const g = c.getContext('2d')!;
  const px = W / ROAD_TILE_W, pz = H / ROAD_TILE_L;
  const X = (m: number) => W / 2 + m * px;
  const base: [number, number, number] = layer === 'albedo' ? [66, 67, 71] : layer === 'rough' ? [wet ? 70 : 215, wet ? 70 : 215, wet ? 70 : 215] : [120, 120, 120];
  noiseFill(g, W, H, base, layer === 'albedo' ? 14 : layer === 'rough' ? 14 : 18);
  // real CC0 asphalt photo (Poly Haven asphalt_02), mirrored-seamless, ~3.2 m per repeat; procedural noise stays as fallback underneath
  const ph = layer === 'albedo' ? getImg('asphalt_diff.jpg') : layer === 'rough' ? getImg('asphalt_rough.jpg') : null;
  if (ph) {
    const tw = 3.2 * px, th = 3.2 * pz;
    g.save(); g.globalAlpha = layer === 'rough' && wet ? 0.3 : 1;
    for (let y = 0; y < H; y += th) for (let x = 0; x < W; x += tw) g.drawImage(ph, x, y, tw + 1, th + 1);
    g.restore();
    // dry asphalt: push roughness up so the low sun gives a warm broad sheen instead of a white glare
    if (layer === 'rough' && !wet) { g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(0, 0, W, H); }
  }
  const A = (s: string, rough: string, bump: string) => (layer === 'albedo' ? s : layer === 'rough' ? rough : bump);
  // shoulders slightly lighter / concrete gutters
  g.fillStyle = A('rgba(120,118,110,0.18)', 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0.05)');
  g.fillRect(0, 0, X(-ROAD_HALF), H); g.fillRect(X(ROAD_HALF), 0, W - X(ROAD_HALF), H);
  g.fillStyle = A('#8a8780', '#e0e0e0', '#c0c0c0');
  g.fillRect(X(-10.75), 0, px * 0.5, H); g.fillRect(X(10.25), 0, px * 0.5, H);
  // aggregate grain: coarse stones catching light (albedo), micro height (bump), sparkle roughness
  const grains = Math.round(W * H / 110);
  for (let i = 0; i < grains; i++) {
    const x = rnd(0, W), y = rnd(0, H), s = rnd(0.7, 2.4), v = rnd(0, 1);
    if (layer === 'albedo') g.fillStyle = v > 0.5 ? `rgba(${150 + v * 70},${148 + v * 68},${142 + v * 60},${rnd(0.08, 0.3)})` : `rgba(10,10,12,${rnd(0.1, 0.35)})`;
    else if (layer === 'bump') g.fillStyle = v > 0.5 ? `rgba(255,255,255,${rnd(0.04, 0.14)})` : `rgba(0,0,0,${rnd(0.04, 0.12)})`;
    else g.fillStyle = v > 0.7 ? `rgba(${wet ? 40 : 150},${wet ? 40 : 150},${wet ? 40 : 150},0.5)` : `rgba(255,255,255,${rnd(0.05, 0.2)})`;
    g.fillRect(x, y, s, s);
  }
  // dark rubber wear strips in every lane (tyre polish: smoother = lower roughness in dry, darker albedo)
  for (const lc of [-5.4, -1.8, 1.8, 5.4]) for (const off of [-0.8, 0.8]) {
    const gr = g.createLinearGradient(X(lc + off - 0.42), 0, X(lc + off + 0.42), 0);
    const col = A('rgba(6,6,8,0.34)', wet ? 'rgba(20,20,20,0.35)' : 'rgba(40,40,40,0.38)', 'rgba(60,60,60,0.5)');
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.25, col); gr.addColorStop(0.75, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(X(lc + off - 0.42), 0, px * 0.84, H);
  }
  // patched asphalt (rectangles of newer / darker tarmac with tarry edge seams)
  for (let i = 0; i < 9; i++) {
    const pw = rnd(1.0, 3.2) * px, ph = rnd(1.5, 5) * pz, x = X(rnd(-6.5, 5)), y = rnd(0, H - ph);
    g.fillStyle = A('rgba(22,22,25,0.55)', wet ? 'rgba(90,90,90,0.5)' : 'rgba(240,240,240,0.5)', 'rgba(70,70,70,0.7)');
    g.fillRect(x, y, pw, ph);
    g.strokeStyle = A('rgba(0,0,0,0.75)', 'rgba(0,0,0,0)', 'rgba(255,255,255,0.8)'); g.lineWidth = 3; g.strokeRect(x, y, pw, ph);
  }
  // wheel track polish
  for (const lc of [-5.4, -1.8, 1.8, 5.4]) for (const off of [-0.75, 0.75]) {
    const gr = g.createLinearGradient(X(lc + off - 0.5), 0, X(lc + off + 0.5), 0);
    const col = A('rgba(0,0,0,0.24)', wet ? 'rgba(0,0,0,0.0)' : 'rgba(0,0,0,0.22)', 'rgba(0,0,0,0.0)');
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(X(lc + off - 0.5), 0, px, H);
  }
  // oil stains
  for (let i = 0; i < 14; i++) {
    g.fillStyle = A('rgba(8,8,10,0.35)', 'rgba(60,60,60,0.5)', 'rgba(0,0,0,0)');
    g.beginPath(); g.ellipse(X(rnd(-7, 7)), rnd(0, H), rnd(10, 40), rnd(14, 60), rnd(0, 3), 0, Math.PI * 2); g.fill();
  }
  // tyre skid marks (curved)
  g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const x0 = rnd(-6.5, 6.5), z0 = rnd(0, H - 200), bend = rnd(-30, 30), len = rnd(80, 220);
    for (const o of [-0.45, 0.45]) {
      g.strokeStyle = A('rgba(5,5,6,0.45)', 'rgba(255,255,255,0.0)', 'rgba(0,0,0,0.0)');
      g.lineWidth = rnd(5, 8);
      g.beginPath(); g.moveTo(X(x0 + o), z0); g.quadraticCurveTo(X(x0 + o) + bend, z0 + len / 2, X(x0 + o) + bend * 2, z0 + len); g.stroke();
    }
  }
  // cracks
  g.lineWidth = 1.5; g.lineJoin = 'round';
  for (let i = 0; i < 16; i++) {
    g.strokeStyle = A('rgba(0,0,0,0.55)', 'rgba(0,0,0,0.0)', 'rgba(0,0,0,0.9)');
    g.beginPath(); let x = X(rnd(-10, 10)), y = rnd(0, H); g.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += rnd(-14, 14); y += rnd(8, 26); g.lineTo(x, y); }
    g.stroke();
  }
  // tar-sealed cracks (glossy dark ribbons)
  for (let i = 0; i < 10; i++) {
    g.strokeStyle = A('rgba(4,4,5,0.7)', 'rgba(20,20,20,0.7)', 'rgba(150,150,150,0.5)'); g.lineWidth = 4;
    g.beginPath(); let x = X(rnd(-9, 9)), y = rnd(0, H); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += rnd(-22, 22); y += rnd(18, 50); g.lineTo(x, y); }
    g.stroke();
  }
  // dusty gutter edge: pale sand drifted along the kerbs
  for (const [x0, dir] of [[ROAD_HALF, 1], [-ROAD_HALF, -1]] as const) {
    const gr = g.createLinearGradient(X(x0), 0, X(x0 - dir * 1.6), 0);
    gr.addColorStop(0, A('rgba(176,160,128,0.5)', 'rgba(255,255,255,0.2)', 'rgba(255,255,255,0.15)')); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(Math.min(X(x0), X(x0 - dir * 1.6)), 0, Math.abs(X(x0) - X(x0 - dir * 1.6)), H);
  }
  // lane markings
  const line = (xm: number, wm: number, color: string, dash?: [number, number]) => {
    g.fillStyle = color;
    if (!dash) { g.fillRect(X(xm - wm / 2), 0, wm * px, H); return; }
    for (let z = 0; z < ROAD_TILE_L; z += dash[0] + dash[1]) g.fillRect(X(xm - wm / 2), z * pz, wm * px, dash[0] * pz);
  };
  const white = A('#e9e9e4', '#b0b0b0', '#d0d0d0');
  const yellow = A('#e6b422', '#b0b0b0', '#d0d0d0');
  line(-7.0, 0.2, white); line(7.0, 0.2, white);
  line(-3.6, 0.15, white, [4, 6]); line(3.6, 0.15, white, [4, 6]);
  if (twoWay) { line(-0.14, 0.12, yellow); line(0.14, 0.12, yellow); } else line(0, 0.15, white, [4, 6]);
  // erode lines
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = layer === 'albedo' ? `rgba(46,47,50,${rnd(0.3, 0.9)})` : layer === 'rough' ? 'rgba(215,215,215,0.5)' : 'rgba(120,120,120,0.6)';
    const s = rnd(1, 3.2); g.fillRect(rnd(0, W), rnd(0, H), s, s);
  }
  // worn / faded paint: scuff holes + dirt wash over the markings
  for (let i = 0; i < 2600; i++) {
    const m = [-7.0, -3.6, 0, 3.6, 7.0][i % 5]; const x = X(m + rnd(-0.18, 0.18)), y = rnd(0, H);
    g.fillStyle = layer === 'albedo' ? `rgba(48,48,51,${rnd(0.35, 0.85)})` : layer === 'rough' ? 'rgba(230,230,230,0.6)' : 'rgba(110,110,110,0.7)';
    const s = rnd(1.5, 5); g.fillRect(x, y, s, s * rnd(1, 2.5));
  }
  // reflective road studs (cat's eyes) along dashed lanes + centre / edges: bright albedo + glossy + raised
  const stud = (xm: number, zm: number, col: string) => {
    const x = X(xm), y = zm * pz;
    g.fillStyle = layer === 'albedo' ? col : layer === 'rough' ? 'rgba(20,20,20,1)' : 'rgba(255,255,255,1)';
    g.beginPath(); g.ellipse(x, y, 0.07 * px, 0.045 * pz, 0, 0, Math.PI * 2); g.fill();
  };
  for (let z = 2; z < ROAD_TILE_L; z += 10) {
    for (const m of [-3.6, 3.6]) stud(m, z, '#f4f4e8');
    stud(twoWay ? 0 : 0, z, twoWay ? '#ffc933' : '#f4f4e8');
  }
  for (let z = 1; z < ROAD_TILE_L; z += 5) { stud(-7.0, z, '#f4f4e8'); stud(7.0, z, '#f4f4e8'); }
  return c;
}

export interface RoadTex { map: THREE.Texture; rough: THREE.Texture; bump: THREE.Texture; normal: THREE.Texture }
const roadCache = new Map<string, RoadTex>();
/** Sobel height → tangent-space normal map */
function heightToNormal(src: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const w = src.width, h = src.height; const sx = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = cv(w, h); const og = out.getContext('2d')!; const img = og.createImageData(w, h); const d = img.data;
  const H = (x: number, y: number) => sx[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
    const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
    let nx = -dx * strength, ny = dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  og.putImageData(img, 0, 0); return out;
}

export function roadTextures(twoWay: boolean, wet: boolean): RoadTex {
  const k = `${twoWay}-${wet}`;
  let r = roadCache.get(k);
  if (!r) {
    r = {
      map: toTex(drawRoad('albedo', twoWay, wet, 2048), { repeat: [1, 1] }),
      rough: toTex(drawRoad('rough', twoWay, wet, 1024), { srgb: false }),
      bump: toTex(drawRoad('bump', twoWay, wet, 1024), { srgb: false }),
      normal: toTex(heightToNormal(drawRoad('bump', twoWay, wet, 1024), 0.8), { srgb: false }),
    };
    roadCache.set(k, r);
  }
  return r;
}

/* --------------------------------------------------------------- GENERAL */
export const asphaltFlat = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = cv(256, 256); noiseFill(c.getContext('2d')!, 256, 256, [60, 60, 62], 40);
    t = toTex(c, { repeat: [20, 20] });
    return t;
  };
})();

export const concreteTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = cv(256, 256); const g = c.getContext('2d')!;
    noiseFill(g, 256, 256, [150, 148, 142], 36);
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(40,35,30,${rnd(0.03, 0.12)})`; g.fillRect(rnd(0, 256), rnd(0, 256), rnd(4, 30), rnd(4, 60)); }
    t = toTex(c, { repeat: [2, 1] });
    return t;
  };
})();

export const groundTex = (() => {
  const cache = new Map<string, THREE.Texture>();
  return (hex: string) => {
    let t = cache.get(hex);
    if (!t) {
      const c = cv(256, 256); const g = c.getContext('2d')!;
      g.fillStyle = hex; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${rnd(0.02, 0.07)})`; g.fillRect(rnd(0, 256), rnd(0, 256), rnd(1, 4), rnd(1, 4)); }
      t = toTex(c, { repeat: [10, 10] }); cache.set(hex, t);
    }
    return t;
  };
})();

export const brushedMetal = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = cv(128, 128); const g = c.getContext('2d')!;
    g.fillStyle = '#b8bcc2'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '40,40,50'},${rnd(0.03, 0.14)})`; g.fillRect(0, rnd(0, 128), 128, rnd(0.5, 1.4)); }
    t = toTex(c); return t;
  };
})();

export const tireTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = cv(256, 64); const g = c.getContext('2d')!;
    noiseFill(g, 256, 64, [26, 26, 28], 16);
    g.fillStyle = '#0a0a0b';
    for (let x = 0; x < 256; x += 8) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 5, 32); g.lineTo(x, 56); g.lineTo(x + 3, 56); g.lineTo(x + 8, 32); g.lineTo(x + 3, 8); g.fill(); }
    g.fillStyle = '#16161a'; g.fillRect(0, 30, 256, 4);
    t = toTex(c, { repeat: [1, 1] }); return t;
  };
})();

export const cardboardTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = cv(256, 256); const g = c.getContext('2d')!;
    noiseFill(g, 256, 256, [176, 128, 76], 26);
    g.fillStyle = 'rgba(210,190,150,0.8)'; g.fillRect(0, 108, 256, 40);
    g.strokeStyle = 'rgba(60,35,10,0.5)'; g.lineWidth = 4; g.strokeRect(2, 2, 252, 252);
    g.fillStyle = '#5a3a14'; g.font = 'bold 120px sans-serif'; g.textAlign = 'center'; g.fillText('?', 128, 94);
    g.font = 'bold 28px sans-serif'; g.fillText('FRAGILE', 128, 236);
    t = toTex(c, { wrap: false }); return t;
  };
})();

export const glowTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = cv(128, 128); const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.7)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    t = toTex(c, { wrap: false }); return t;
  };
})();

/** long soft beam laid on the road ahead of headlights */
export const beamTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = cv(128, 256); const g = c.getContext('2d')!;
    const gr = g.createLinearGradient(0, 256, 0, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 256);
    g.globalCompositeOperation = 'destination-in';
    const gx = g.createLinearGradient(0, 0, 128, 0);
    gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.5, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gx; g.fillRect(0, 0, 128, 256);
    t = toTex(c, { wrap: false }); return t;
  };
})();

/** soft elongated pool of coloured light on wet road */
export const poolTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    const c = cv(64, 256); const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(32, 128, 0, 32, 128, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.save(); g.scale(0.25, 1); g.translate(0, 0); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); g.restore();
    t = toTex(c, { wrap: false }); return t;
  };
})();

/* ---------------------------------------------------------------- FACADES */
export type FacadeKind = 'glass' | 'concrete' | 'villa' | 'old';
const facadeCache = new Map<string, { map: THREE.Texture; emissive: THREE.Texture; photo: boolean }>();
/** one tile = 16m wide x 14m tall (4 columns x 4 floors) */
export function facadeTextures(kind: FacadeKind, variant = 0) {
  const key = `${kind}${variant}`;
  const hit = facadeCache.get(key); if (hit) return hit;
  // real CC0 curtain-wall photos (ambientCG Facade012/015) for the tinted glass towers
  if (kind === 'glass' && variant < 2) {
    const m = assetTexture(variant === 0 ? 'facade_office_a.jpg' : 'facade_office_b.jpg', { repeat: [1, 1] });
    const e = assetTexture(variant === 0 ? 'facade_office_a_em.jpg' : 'facade_office_b_em.jpg', { repeat: [1, 1] });
    if (m && e) { const r = { map: m, emissive: e, photo: true }; facadeCache.set(key, r); return r; }
  }
  const S = 512, c = cv(S, S), e = cv(S, S);
  const g = c.getContext('2d')!, ge = e.getContext('2d')!;
  const walls: Record<FacadeKind, string[]> = {
    glass: ['#5d7684', '#566f7e', '#62767f', '#586b78'],
    concrete: ['#b9b3a7', '#a9a9a3', '#c4bca9', '#9d9d9a'],
    villa: ['#e9dfc8', '#eeeadc', '#e0d0b0', '#d6d0c0'],
    old: ['#c9a46a', '#b9915a', '#d2b27c', '#a98458'],
  };
  const wall = walls[kind][variant % 4];
  g.fillStyle = wall; g.fillRect(0, 0, S, S);
  const cols = 4, rows = 5, cw = S / cols, rh = S / rows;
  // plaster grain + weathering streaks under every sill (grime)
  if (kind !== 'glass') for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${rnd(0.015, 0.045)})`; g.fillRect(rnd(0, S), rnd(0, S), rnd(1, 4), rnd(1, 4)); }
  ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
  const glowCol = () => Math.random() < 0.72 ? `rgb(255,${rnd(185, 215) | 0},${rnd(110, 150) | 0})` : `rgb(${rnd(180, 205) | 0},${rnd(220, 238) | 0},255)`;
  const ac = (x: number, y: number) => { // split-AC outdoor unit
    g.fillStyle = '#8d8f90'; g.fillRect(x, y, 26, 18); g.fillStyle = '#5b5e60'; g.fillRect(x + 3, y + 3, 14, 12); g.fillStyle = '#cfd1d2'; g.fillRect(x + 19, y + 3, 5, 12);
    g.fillStyle = 'rgba(40,30,20,0.25)'; g.fillRect(x + 2, y + 18, 22, 12);
  };
  if (kind === 'glass') {
    // curtain wall: continuous tinted glazing, thin mullions, soft sky gradient per floor, only a few lit offices
    for (let r = 0; r < rows; r++) {
      const gr = g.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
      gr.addColorStop(0, '#6f93a6'); gr.addColorStop(1, '#2f4e60'); g.fillStyle = gr; g.fillRect(0, r * rh + 4, S, rh - 8);
      g.fillStyle = '#c9d0d3'; g.fillRect(0, r * rh, S, 4); // spandrel band
    }
    for (let cI = 0; cI <= cols * 2; cI++) { g.fillStyle = '#9aa4a9'; g.fillRect(cI * cw / 2 - 1.5, 0, 3, S); }
    for (let r = 0; r < rows; r++) for (let cI = 0; cI < cols * 2; cI++) if (Math.random() < 0.28) { ge.fillStyle = glowCol(); ge.globalAlpha = 0.8; ge.fillRect(cI * cw / 2 + 3, r * rh + 8, cw / 2 - 6, rh - 16); ge.globalAlpha = 1; }
  } else {
    for (let r = 0; r < rows; r++) for (let cI = 0; cI < cols; cI++) {
      const x = cI * cw, y = r * rh, lit = Math.random() < 0.45;
      if (kind === 'old') {
        const ww = cw * 0.44, wh = rh * 0.6, wx = x + (cw - ww) / 2, wy = y + rh * 0.2;
        g.fillStyle = '#2a1a10'; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx, wy + ww / 2); g.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0); g.lineTo(wx + ww, wy + wh); g.fill();
        g.strokeStyle = '#7d6035'; g.lineWidth = 4; g.stroke();
        g.fillStyle = '#566b4a'; g.fillRect(wx - ww * 0.2, wy + 8, ww * 0.2, wh - 8); g.fillRect(wx + ww, wy + 8, ww * 0.2, wh - 8);
        g.fillStyle = '#6a5030'; g.fillRect(x, y + rh - 7, cw, 7);
        if (Math.random() < 0.2) ac(wx + ww * 0.1, wy + wh + 2);
        if (lit) { ge.fillStyle = glowCol(); ge.beginPath(); ge.moveTo(wx + 3, wy + wh); ge.lineTo(wx + 3, wy + ww / 2); ge.arc(wx + ww / 2, wy + ww / 2, ww / 2 - 3, Math.PI, 0); ge.lineTo(wx + ww - 3, wy + wh); ge.fill(); }
      } else {
        // recessed window: dark frame, tinted glass with sky reflection, projecting sill, optional AC / balcony
        const ww = cw * (kind === 'villa' ? 0.52 : 0.62), wh = rh * 0.52, wx = x + (cw - ww) / 2, wy = y + rh * 0.2;
        g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6); // recess shadow
        g.fillStyle = kind === 'villa' ? '#f6f2e8' : '#35383b'; g.fillRect(wx - 2, wy - 2, ww + 4, wh + 4); // frame
        const gl = g.createLinearGradient(wx, wy, wx, wy + wh); gl.addColorStop(0, '#6e8fa3'); gl.addColorStop(1, '#2c4254');
        g.fillStyle = gl; g.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
        g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.moveTo(wx + 2, wy + wh - 2); g.lineTo(wx + ww * 0.5, wy + 2); g.lineTo(wx + ww * 0.8, wy + 2); g.lineTo(wx + ww * 0.3, wy + wh - 2); g.fill();
        g.fillStyle = '#35383b'; g.fillRect(wx + ww / 2 - 1, wy, 2, wh); // mullion
        g.fillStyle = kind === 'villa' ? '#d3c9b0' : '#8e8c86'; g.fillRect(wx - 5, wy + wh + 2, ww + 10, 5); // sill
        g.fillStyle = 'rgba(60,45,30,0.16)'; g.fillRect(wx, wy + wh + 7, ww, rh * 0.2); // rain stain
        const roll = Math.random();
        if (roll < 0.22) ac(wx + ww - 24, wy + wh + 8);
        else if (roll < 0.34) { // balcony slab + railing
          g.fillStyle = kind === 'villa' ? '#d8cfb8' : '#8a8780'; g.fillRect(x + 6, y + rh - 11, cw - 12, 7);
          g.strokeStyle = '#4a4d50'; g.lineWidth = 2; for (let k = 0; k < 9; k++) { const bx = x + 10 + k * ((cw - 20) / 8); g.beginPath(); g.moveTo(bx, y + rh - 11); g.lineTo(bx, y + rh - 24); g.stroke(); }
          g.beginPath(); g.moveTo(x + 8, y + rh - 24); g.lineTo(x + cw - 8, y + rh - 24); g.stroke();
        }
        if (lit) { ge.fillStyle = glowCol(); ge.globalAlpha = 0.9; ge.fillRect(wx + 3, wy + 3, ww - 6, wh - 6); ge.globalAlpha = 1; }
      }
      if (r > 0) { g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, y, cw, 2); } // floor slab line
    }
    if (kind === 'concrete') { g.fillStyle = 'rgba(0,0,0,0.06)'; for (let cI = 0; cI <= cols; cI++) g.fillRect(cI * cw - 3, 0, 6, S); } // pilasters
  }
  const res = { map: toTex(c), emissive: toTex(e), photo: false };
  facadeCache.set(key, res);
  return res;
}

/**
 * Ground-floor shopfront strip, 16 m x 4 m (1024 x 256 px = 64 px/m). Each variant is a different random run of units of
 * varying width (3–6 m): rolled-down shutters, open glass shops with awnings, arched doors, narrow alleys and blank concrete gaps,
 * with English / Urdu signboards in varied colours. Generated lazily; 8 variants are shared across all buildings.
 */
export const SHOP_VARIANTS = 8;
const shopCache = new Map<number, { map: THREE.Texture; emissive: THREE.Texture }>();
const SIGNS_EN = ['MOBILE ZONE', 'BAKERY', 'PHARMACY', 'FASHION HOUSE', 'KARACHI SWEETS', 'TAILORS', 'ELECTRONICS', 'CHAI DHABA', 'GENERAL STORE', 'OPTICS', 'BIRYANI CENTRE', 'AUTO PARTS', 'BOOK DEPOT', 'JUICE CORNER', 'TYRE SHOP', 'CLINIC', 'FABRICS', 'HARDWARE', 'DRY CLEANERS', 'COMPUTERS'];
const SIGNS_UR = ['ہوٹل', 'چائے خانہ', 'بیکری', 'جنرل اسٹور', 'الیکٹرانکس', 'موبائل شاپ', 'درزی', 'فارمیسی', 'کپڑا ہاؤس', 'بریانی سینٹر', 'ڈرائی کلینر', 'ٹائر شاپ'];
const SIGN_COLS = ['#c8202a', '#1d6fb8', '#1f8a4c', '#e0a100', '#6a2a8a', '#d2561a', '#0e7c86', '#222a33', '#b0286b', '#f2efe6'];
const AWN_COLS = ['#c8202a', '#1d6fb8', '#1f8a4c', '#d98a00', '#7a3a1a', '#2d3d8a'];
const WALL_COLS = ['#a9a398', '#9d9d97', '#b5ac98', '#8f8f8c', '#b8a58a', '#a1948a', '#c0b7a2'];

export function shopTextures(variant = 0) {
  const hit = shopCache.get(variant); if (hit) return hit;
  const W = 1024, H = 256, c = cv(W, H), e = cv(W, H); const g = c.getContext('2d')!, ge = e.getContext('2d')!;
  const pk = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  g.fillStyle = pk(WALL_COLS); g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${rnd(0.02, 0.06)})`; g.fillRect(rnd(0, W), rnd(0, H), rnd(1, 5), rnd(1, 5)); }
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  // units of random width filling the 16 m strip; the strip wraps so the last unit is trimmed to fit
  let x = 0;
  while (x < W - 40) {
    let uw = Math.round(rnd(3, 6) * 64); if (x + uw > W - 90) uw = W - x;
    const roll = Math.random(); const pad = 6, ux = x + pad, w = uw - pad * 2;
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(x, 0, 5, H);                    // party wall
    if (roll < 0.14) {
      // blank concrete gap / pilaster with a faded poster or stain
      g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(ux, 0, w, H);
      if (Math.random() < 0.6) { g.fillStyle = pk(['#d8d2c0', '#c9c0a8', '#bfb4a0']); g.fillRect(ux + w * rnd(0.15, 0.4), rnd(40, 100), w * rnd(0.25, 0.4), rnd(50, 90)); }
      g.fillStyle = 'rgba(50,40,30,0.14)'; g.fillRect(ux, H * 0.55, w, H * 0.35);
      g.fillStyle = '#5b5b58'; g.fillRect(ux + w * 0.2, 150, w * 0.6, 6); // conduit / cables
    } else if (roll < 0.24) {
      // narrow arched doorway to stairs / gali
      const dw = Math.min(w * 0.6, 110), dx = ux + (w - dw) / 2;
      g.fillStyle = '#17120e'; g.beginPath(); g.moveTo(dx, H - 12); g.lineTo(dx, 100); g.arc(dx + dw / 2, 100, dw / 2, Math.PI, 0); g.lineTo(dx + dw, H - 12); g.fill();
      g.fillStyle = '#6a6a66'; g.fillRect(dx - 6, H - 14, dw + 12, 8);
      g.fillStyle = pk(SIGN_COLS); g.fillRect(ux + 6, 22, w - 12, 34); g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(pk(SIGNS_EN), ux + w / 2, 40);
    } else {
      const open = roll < 0.62; const band = pk(SIGN_COLS); const urdu = Math.random() < 0.4;
      // signboard (sometimes with both languages)
      const sh = 62; g.fillStyle = band; g.fillRect(ux, 10, w, sh);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(ux, 10, w, 5); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(ux, 10 + sh - 4, w, 4);
      const light = band === '#f2efe6' || band === '#e0a100'; g.fillStyle = light ? '#1a1a1a' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const en = pk(SIGNS_EN), ur = pk(SIGNS_UR);
      if (urdu) { g.font = `bold ${Math.min(34, w / 5)}px "Noto Nastaliq Urdu", "Segoe UI", Tahoma, sans-serif`; (g as CanvasRenderingContext2D & { direction: string }).direction = 'rtl'; g.fillText(ur, ux + w / 2, 10 + sh * 0.38); (g as CanvasRenderingContext2D & { direction: string }).direction = 'ltr'; g.font = `bold ${Math.min(20, w / 9)}px sans-serif`; g.fillText(en, ux + w / 2, 10 + sh * 0.78); }
      else { g.font = `bold ${Math.min(30, w / (en.length * 0.62))}px sans-serif`; g.fillText(en, ux + w / 2, 10 + sh / 2); }
      ge.fillStyle = band; ge.globalAlpha = 0.5; ge.fillRect(ux, 10, w, sh); ge.globalAlpha = 1;
      if (open) {
        const gy = 88, gh = H - gy - 14;
        g.fillStyle = '#243038'; g.fillRect(ux + 4, gy, w - 8, gh + 6);
        const gl = g.createLinearGradient(0, gy, 0, gy + gh); gl.addColorStop(0, '#5f8296'); gl.addColorStop(1, '#2b3f4c'); g.fillStyle = gl; g.fillRect(ux + 8, gy + 4, w - 16, gh - 2);
        const items = Math.max(2, Math.floor(w / 42)); for (let k = 0; k < items; k++) { g.fillStyle = pk(['#e8e2cf', '#d9b36a', '#c76a4a', '#9fc0a0', '#8d9bb5']); const ih = rnd(24, 62); g.fillRect(ux + 14 + k * ((w - 40) / items), gy + gh - ih, (w - 40) / items - 6, ih); }
        ge.fillStyle = pk(['rgb(255,222,160)', 'rgb(255,236,200)', 'rgb(210,235,255)']); ge.fillRect(ux + 8, gy + 4, w - 16, gh - 2);
        if (Math.random() < 0.7) { const aw = pk(AWN_COLS); for (let k = 0; k < Math.ceil(w / 26); k++) { g.fillStyle = k % 2 ? '#f2efe6' : aw; g.fillRect(ux + k * 26, 72, Math.min(26, ux + w - (ux + k * 26)), 16); } g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(ux, 88, w, 4); }
      } else {
        g.fillStyle = pk(['#8a8d90', '#7d8286', '#6f7378', '#9a8f7e']); g.fillRect(ux + 4, 80, w - 8, H - 92);                 // rolled-down shutter
        for (let k = 0; k < 20; k++) { g.fillStyle = k % 2 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.10)'; g.fillRect(ux + 4, 80 + k * 8.2, w - 8, 4); }
        g.fillStyle = '#3d4043'; g.fillRect(ux + w / 2 - 12, H - 24, 24, 7);
        if (Math.random() < 0.35) { g.fillStyle = pk(['#c8202a', '#e0a100', '#1d6fb8']); g.fillRect(ux + w * rnd(0.1, 0.5), rnd(100, 150), 32, 22); } // sticker / poster
      }
    }
    x += uw;
  }
  g.fillStyle = '#6f6c66'; g.fillRect(0, H - 8, W, 8); // plinth
  const r = { map: toTex(c), emissive: toTex(e) }; shopCache.set(variant, r); return r;
}

/* ------------------------------------------------------------------ SIGNS */
const signCache = new Map<string, THREE.Texture>();
export function signTexture(text: string, fg: string, bg: string, opts: { w?: number; h?: number; font?: string; border?: boolean; sub?: string; neon?: boolean } = {}) {
  const key = `${text}|${fg}|${bg}|${opts.w}|${opts.sub}|${opts.neon}`;
  const hit = signCache.get(key); if (hit) return hit;
  const w = opts.w ?? 1024, h = opts.h ?? 256;
  const c = cv(w, h); const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (opts.border !== false) {
    g.strokeStyle = fg; g.lineWidth = opts.neon ? 10 : 8; g.strokeRect(14, 14, w - 28, h - 28);
  }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const font = opts.font ?? '"Segoe UI", Arial, sans-serif';
  let size = h * (opts.sub ? 0.44 : 0.52);
  g.font = `bold ${size}px ${font}`;
  while (g.measureText(text).width > w - 90 && size > 18) { size -= 4; g.font = `bold ${size}px ${font}`; }
  if (opts.neon) { g.shadowColor = fg; g.shadowBlur = 24; }
  g.fillText(text, w / 2, opts.sub ? h * 0.36 : h / 2 + 4);
  if (opts.sub) { g.font = `bold ${h * 0.24}px ${font}`; g.fillText(opts.sub, w / 2, h * 0.74); }
  const t = toTex(c, { wrap: false }); signCache.set(key, t); return t;
}

export function liveryTexture(base: string, accents: string[], windows = true) {
  const w = 1024, h = 256; const c = cv(w, h); const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  accents.forEach((col, i) => { g.fillStyle = col; g.fillRect(0, 150 + i * 22, w, 14); });
  // truck-art flowers
  for (let i = 0; i < 14; i++) {
    const x = 40 + i * 72, y = 210; g.fillStyle = accents[i % accents.length];
    for (let p = 0; p < 6; p++) { g.beginPath(); g.ellipse(x + Math.cos(p) * 12, y + Math.sin(p) * 12, 7, 11, p, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
  }
  if (windows) {
    for (let i = 0; i < 9; i++) {
      g.fillStyle = '#1a2530'; g.fillRect(40 + i * 108, 26, 92, 80);
      g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(40 + i * 108, 26, 92, 20);
    }
  }
  g.fillStyle = '#fff'; g.font = 'bold 34px Arial'; g.textAlign = 'left';
  g.fillText('KARACHI TRANSPORT', 30, 138);
  return toTex(c, { wrap: false });
}

/* ------------------------------------------------------------- DECALS */
export const decalTex = (() => {
  const cache = new Map<string, THREE.Texture>();
  return (kind: 'pothole' | 'manhole' | 'oil' | 'breaker' | 'fuelzone' | 'skid') => {
    let t = cache.get(kind); if (t) return t;
    const c = cv(256, 256); const g = c.getContext('2d')!;
    g.clearRect(0, 0, 256, 256);
    if (kind === 'pothole') {
      const gr = g.createRadialGradient(128, 128, 20, 128, 128, 120);
      gr.addColorStop(0, '#050505'); gr.addColorStop(0.6, '#161616'); gr.addColorStop(0.82, '#3a3835'); gr.addColorStop(1, 'rgba(60,58,54,0)');
      g.fillStyle = gr; g.beginPath();
      for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI * 2, r = 100 + rnd(-16, 16); g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.8); }
      g.fill();
    } else if (kind === 'manhole') {
      g.fillStyle = '#050505'; g.beginPath(); g.ellipse(128, 128, 100, 100, 0, 0, 7); g.fill();
      g.strokeStyle = '#59595d'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 100, 0, 7); g.stroke();
      g.fillStyle = '#9b9b9f'; g.fillRect(40, 40, 30, 20);
    } else if (kind === 'oil') {
      const gr = g.createRadialGradient(128, 128, 0, 128, 128, 120);
      gr.addColorStop(0, 'rgba(10,10,20,0.9)'); gr.addColorStop(0.7, 'rgba(18,16,40,0.8)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(128, 128, 118, 90, 0.3, 0, 7); g.fill();
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `hsla(${rnd(0, 360)},90%,60%,0.25)`; g.beginPath(); g.ellipse(128 + rnd(-60, 60), 128 + rnd(-45, 45), rnd(6, 24), rnd(4, 14), rnd(0, 3), 0, 7); g.fill();
      }
    } else if (kind === 'breaker') {
      g.fillStyle = '#222'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f2d21c' : '#151515'; g.fillRect(0, i * 32, 256, 32); }
    } else if (kind === 'fuelzone') {
      g.fillStyle = 'rgba(30,255,120,0.28)'; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = 'rgba(120,255,170,0.9)'; g.lineWidth = 8; g.strokeRect(6, 6, 244, 244);
      g.fillStyle = 'rgba(220,255,230,0.95)'; g.font = 'bold 120px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('⛽', 128, 136);
    }
    t = toTex(c, { wrap: false }); cache.set(kind, t); return t;
  };
})();

export const leafTex = (() => {
  let t: THREE.Texture | null = null;
  return () => {
    if (t) return t;
    // feathered palm frond: dark rib + two rows of drooping leaflets that sweep towards the tip
    const c = cv(128, 256); const g = c.getContext('2d')!;
    g.clearRect(0, 0, 128, 256);
    g.strokeStyle = '#2a4d1c'; g.lineWidth = 4; g.beginPath(); g.moveTo(64, 256); g.lineTo(64, 2); g.stroke();
    for (let y = 250; y > 6; y -= 4.5) {
      const f = (256 - y) / 256, len = 6 + 56 * Math.sin(Math.PI * Math.pow(f, 0.75)) * (1 - 0.15 * f);
      for (const sd of [-1, 1]) {
        g.fillStyle = Math.floor(y / 4.5) % 3 ? '#3f7d2b' : '#58a03a';
        g.beginPath(); g.moveTo(64, y); g.lineTo(64 + sd * len, y - len * 0.42 + 6); g.lineTo(64 + sd * len, y - len * 0.42 + 10); g.lineTo(64, y - 3); g.closePath(); g.fill();
      }
    }
    t = toTex(c, { wrap: false }); return t;
  };
})();

/* --------------------------------------------------------- MATERIAL KIT */
export const std = (p: THREE.MeshStandardMaterialParameters) => patch(new THREE.MeshStandardMaterial(p));
/** Formerly MeshPhysicalMaterial (clearcoat). Now a fast MeshStandardMaterial: clearcoat/transmission params are dropped, glossy look kept via lower roughness. */
export const phys = (p: THREE.MeshPhysicalMaterialParameters) => {
  const { clearcoat, clearcoatRoughness, transmission, ior, thickness, sheen, ...rest } = p as Record<string, unknown>;
  void clearcoatRoughness; void transmission; void ior; void thickness; void sheen;
  const q = rest as THREE.MeshStandardMaterialParameters;
  if (typeof clearcoat === 'number' && clearcoat > 0 && typeof q.roughness === 'number') q.roughness = Math.max(0.12, q.roughness * 0.8);
  return patch(new THREE.MeshStandardMaterial(q));
};

/* ---- soft contact / blob shadows (shared geometry + material, zero per-frame cost) ---- */
let _blobTex: THREE.Texture | null = null;
export const blobMat = (() => {
  let m: THREE.MeshBasicMaterial | null = null;
  return () => m ??= patch(new THREE.MeshBasicMaterial({
    map: (_blobTex ??= (() => { const c = cv(128, 128); const g = c.getContext('2d')!; const r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.4, 'rgba(0,0,0,0.7)'); r.addColorStop(0.75, 'rgba(0,0,0,0.12)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return toTex(c, { wrap: false }); })()),
    transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  }));
})();
let _blobGeo: THREE.PlaneGeometry | null = null;
/** dark oval under an object; w/l in metres */
export function blobShadow(w: number, l: number, y = 0.03): THREE.Mesh {
  _blobGeo ??= (() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; })();
  const m = new THREE.Mesh(_blobGeo, blobMat()); m.scale.set(w, 1, l); m.position.y = y; m.renderOrder = 1; m.name = 'blob'; m.frustumCulled = true;
  return m;
}

export const basic = (p: THREE.MeshBasicMaterialParameters) => patch(new THREE.MeshBasicMaterial(p));
export const glowMat = (color: number | string, opacity = 1) =>
  patch(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }));

/* ------------------------------------------------------------ RIDER TEXTURES */
const jacketCache = new Map<string, THREE.Texture>();
/** Riding jacket: panel seams + stitching, darker shoulder yoke and side panels, collar, hem, silver reflective strips. Symmetric front/back so it reads from any angle. */
export function jacketTexture(color: string | number) {
  const key = String(color); const hit = jacketCache.get(key); if (hit) return hit;
  const S = 256, c = cv(S, S), g = c.getContext('2d')!; const base = new THREE.Color(color as THREE.ColorRepresentation);
  const css = (k: number, a = 1) => `rgba(${Math.round(base.r * 255 * k)},${Math.round(base.g * 255 * k)},${Math.round(base.b * 255 * k)},${a})`;
  g.fillStyle = css(1); g.fillRect(0, 0, S, S);
  // fabric weave
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${rnd(0.02, 0.05)})`; g.fillRect(rnd(0, S), rnd(0, S), 2, 1); }
  // darker side panels (u 0.2–0.3 and 0.7–0.8) and shoulder yoke (top 22 %)
  for (const u0 of [0.2, 0.7]) { g.fillStyle = css(0.78, 0.9); g.fillRect(u0 * S, 0, 0.1 * S, S); }
  const yoke = g.createLinearGradient(0, 0, 0, S * 0.3); yoke.addColorStop(0, css(0.55, 0.95)); yoke.addColorStop(1, css(0.85, 0)); g.fillStyle = yoke; g.fillRect(0, 0, S, S * 0.3);
  g.fillStyle = css(0.5); g.fillRect(0, S * 0.22, S, 3);                                                 // yoke seam
  // belly/hem AO
  const hem = g.createLinearGradient(0, S * 0.8, 0, S); hem.addColorStop(0, css(0.7, 0)); hem.addColorStop(1, css(0.45, 0.9)); g.fillStyle = hem; g.fillRect(0, S * 0.8, S, S * 0.2);
  g.fillStyle = '#1b1b1d'; g.fillRect(0, S * 0.955, S, S * 0.045);                                       // elastic hem
  g.fillStyle = '#1b1b1d'; g.fillRect(0, 0, S, S * 0.05);                                                // collar band
  // vertical panel seams with double stitching
  for (const u of [0, 0.25, 0.5, 0.75, 1]) {
    const x = u * S; g.fillStyle = css(0.42); g.fillRect(x - 1.5, S * 0.05, 3, S * 0.9);
    g.strokeStyle = 'rgba(255,240,200,0.55)'; g.lineWidth = 1; g.setLineDash([4, 3]); for (const o of [-4, 4]) { g.beginPath(); g.moveTo(x + o, S * 0.06); g.lineTo(x + o, S * 0.94); g.stroke(); } g.setLineDash([]);
  }
  // reflective strips (3M style): bright silver with fine ribbing, one broad + one thin, plus arm-band at mid height
  for (const [y0, h] of [[0.5, 0.075], [0.62, 0.025]] as [number, number][]) {
    const gr = g.createLinearGradient(0, y0 * S, 0, (y0 + h) * S); gr.addColorStop(0, '#d9dde0'); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(1, '#aeb4b8');
    g.fillStyle = gr; g.fillRect(0, y0 * S, S, h * S);
    g.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < S; x += 4) g.fillRect(x, y0 * S, 1, h * S);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y0 * S - 1, S, 1); g.fillRect(0, (y0 + h) * S, S, 1);
  }
  const t = toTex(c, { wrap: true }); jacketCache.set(key, t); return t;
}

let helmetTex: THREE.Texture | null = null;
/** Pearl-white helmet: top vents, rear exhaust slots, racing stripe, subtle shell shading. */
export function helmetTexture() {
  if (helmetTex) return helmetTex;
  const S = 256, c = cv(S, S), g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#ececec'); gr.addColorStop(1, '#b8bcc0'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (const u of [0, 0.5, 1]) { g.fillStyle = '#c8202a'; g.fillRect(u * S - 7, 0, 14, S * 0.62); g.fillStyle = '#111'; g.fillRect(u * S - 9, 0, 2, S * 0.62); g.fillRect(u * S + 7, 0, 2, S * 0.62); } // racing stripe
  // top vents (chunky slots) and rear exhaust slots
  g.fillStyle = '#16181b';
  for (const u of [0.18, 0.32, 0.68, 0.82]) for (let k = 0; k < 4; k++) g.fillRect(u * S - 9, S * (0.1 + k * 0.045), 18, 5);
  for (const u of [0.38, 0.62]) for (let k = 0; k < 3; k++) g.fillRect(u * S - 10, S * (0.55 + k * 0.04), 20, 4);
  g.fillStyle = '#9aa0a5'; g.fillRect(0, S * 0.78, S, 3);                    // lower shell trim
  g.fillStyle = '#25282b'; g.fillRect(0, S * 0.9, S, S * 0.1);              // neck roll
  helmetTex = toTex(c, { wrap: true }); return helmetTex;
}
