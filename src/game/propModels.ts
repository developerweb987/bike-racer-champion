import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RB, addMesh, tube } from './bikeModel';
import {
  blobShadow,
  std, phys, basic, glowMat, glowTex, poolTex, facadeTextures, shopTextures, SHOP_VARIANTS, signTexture, concreteTex, leafTex, decalTex, type FacadeKind, LANE_W, cv, toTex,
} from './textures';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/* --------------------------------------------------------------- BUILDINGS */
const bMat = new Map<string, THREE.MeshStandardMaterial[]>();
export function buildingMaterials(kind: FacadeKind, variant: number) {
  const key = `${kind}${variant}`;
  let m = bMat.get(key);
  if (!m) {
    const f = facadeTextures(kind, variant);
    // photo curtain walls are tinted a cohesive blue-grey; everything is matte-ish (cheap, no mirror-like checkerboards)
    const side = std({
      map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 0, color: f.photo ? 0xdbe6ee : 0xffffff,
      roughness: kind === 'glass' ? 0.45 : 0.9, metalness: kind === 'glass' ? 0.15 : 0.0, envMapIntensity: kind === 'glass' ? 0.7 : 0.25,
    });
    const roof = std({ color: 0xffffff, vertexColors: true, roughness: 0.95 });
    m = [side, roof, shopMaterial(0)];
    bMat.set(key, m);
  }
  return m;
}
const shopMats: THREE.MeshStandardMaterial[] = []; let glowNow = 0;
/** one of SHOP_VARIANTS shared storefront materials (textures generated on first use) */
export function shopMaterial(i: number) {
  i = ((i % SHOP_VARIANTS) + SHOP_VARIANTS) % SHOP_VARIANTS;
  if (!shopMats[i]) { const sf = shopTextures(i); shopMats[i] = std({ map: sf.map, emissiveMap: sf.emissive, emissive: 0xffffff, emissiveIntensity: glowNow, roughness: 0.8, envMapIntensity: 0.2 }); }
  return shopMats[i];
}
export function setWindowGlow(v: number) { glowNow = v * 1.0; bMat.forEach((m) => { m[0].emissiveIntensity = v * 0.8; }); shopMats.forEach((m) => { if (m) m.emissiveIntensity = glowNow; }); }

const bGeo = new Map<string, THREE.BufferGeometry>();
const SHOP_H = 4.0;
/**
 * Building shell with 3 draw groups: [0] ground-floor shopfront band (8 m tile, never repeats vertically),
 * [1] upper storeys (16 x 14 m tile), [2] roof. One shared geometry per size.
 */
export function buildingGeo(w: number, h: number, d: number) {
  const key = `${w}x${h}x${d}`;
  let g = bGeo.get(key);
  if (g) return g;
  const gh = Math.min(SHOP_H, h * 0.5), hw = w / 2, hd = d / 2, y0 = -h / 2, y1 = y0 + gh, y2 = h / 2;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = []; let cr = 1, cg = 1, cb = 1;
  const quad = (a: number[], b: number[], c: number[], dd: number[], n: number[], uvs: number[][]) => {
    for (const i of [0, 1, 2, 0, 2, 3]) { const p = [a, b, c, dd][i]; pos.push(...p); nor.push(...n); uv.push(...uvs[i]); col.push(cr, cg, cb); }
  };
  const sides = [ // [x0,z0,x1,z1, nx,nz] walking so the outside faces the normal
    [hw, hd, hw, -hd, 1, 0, d], [-hw, -hd, -hw, hd, -1, 0, d], [-hw, hd, hw, hd, 0, 1, w], [hw, -hd, -hw, -hd, 0, -1, w],
  ];
  const starts: number[] = [];
  const band = (ya: number, yb: number, shop: boolean) => {
    starts.push(pos.length / 3);
    for (const [ax, az, bx, bz, nx, nz, len] of sides) {
      const u1 = len / 16;
      const va = shop ? 0 : (ya - y1) / 14, vb = shop ? 1 : (yb - y1) / 14;
      quad([ax, ya, az], [bx, ya, bz], [bx, yb, bz], [ax, yb, az], [nx, 0, nz], [[0, va], [u1, va], [u1, vb], [0, vb]]);
    }
    return pos.length / 3;
  };
  const e0 = band(y0, y1, true); const e1 = band(y1, y2, false);
  starts.push(pos.length / 3);
  cr = 0.34; cg = 0.34; cb = 0.35;
  quad([-hw, y2, hd], [hw, y2, hd], [hw, y2, -hd], [-hw, y2, -hd], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  // rooftop clutter (same draw group, vertex-coloured): parapet, stair-head, black / white water tanks — seeded per size so shapes vary
  let seed = Math.floor(w * 131 + h * 17 + d * 7); const rr = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const prop = (geo: THREE.BufferGeometry, x: number, y: number, z: number, c: [number, number, number]) => {
    const t = geo.index ? geo.toNonIndexed() : geo; t.translate(x, y, z);
    const p = t.attributes.position, n = t.attributes.normal;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(0, 0); col.push(c[0], c[1], c[2]); }
  };
  const par: [number, number, number] = [0.62, 0.6, 0.57];
  prop(new THREE.BoxGeometry(w, 0.7, 0.3), 0, y2 + 0.35, hd - 0.15, par); prop(new THREE.BoxGeometry(w, 0.7, 0.3), 0, y2 + 0.35, -hd + 0.15, par);
  prop(new THREE.BoxGeometry(0.3, 0.7, d - 0.6), hw - 0.15, y2 + 0.35, 0, par); prop(new THREE.BoxGeometry(0.3, 0.7, d - 0.6), -hw + 0.15, y2 + 0.35, 0, par);
  if (w > 8) prop(new THREE.BoxGeometry(2.6, 2.4, 2.8), (rr() - 0.5) * (w - 5), y2 + 1.2, (rr() - 0.5) * (d - 6), [0.52, 0.5, 0.47]);
  const tanks = 1 + Math.floor(rr() * 3);
  for (let k = 0; k < tanks; k++) {
    const black = rr() < 0.65, tc: [number, number, number] = black ? [0.06, 0.06, 0.07] : [0.82, 0.84, 0.86];
    const tx = (rr() - 0.5) * (w - 3), tz = (rr() - 0.5) * (d - 4);
    prop(new THREE.CylinderGeometry(0.85, 0.85, 1.5, 12), tx, y2 + 0.75 + 0.5, tz, tc);                    // tank
    prop(new THREE.CylinderGeometry(0.2, 0.9, 0.3, 12), tx, y2 + 0.5 + 1.65, tz, tc);                      // lid cone
    prop(new THREE.BoxGeometry(1.8, 0.5, 1.8), tx, y2 + 0.25, tz, [0.5, 0.48, 0.45]);                      // plinth
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.addGroup(0, e0, 0); g.addGroup(e0, e1 - e0, 1); g.addGroup(e1, pos.length / 3 - e1, 2);
  g.userData.w = w;
  bGeo.set(key, g);
  return g;
}
/** Box mesh: material order = [shop, upper, roof] */
export function makeBuilding(kind: FacadeKind, variant: number, w: number, h: number, d: number) {
  const [side, roof] = buildingMaterials(kind, variant);
  const mesh = new THREE.Mesh(buildingGeo(w, h, d), [shopMaterial(Math.floor(Math.random() * SHOP_VARIANTS)), side, roof]);
  mesh.position.y = h / 2; mesh.receiveShadow = false; mesh.castShadow = false;
  return mesh;
}

/* ---------------------------------------------------------------- LAMPS */
export type LampStyle = 'sodium' | 'led' | 'tall' | 'airport';
export interface Lamp { group: THREE.Group; head: THREE.Mesh; glow: THREE.Mesh; pool: THREE.Mesh; pole: THREE.Mesh; headMat: THREE.MeshStandardMaterial; style: LampStyle }
const LAMP_COL: Record<LampStyle, number> = { sodium: 0xffa247, led: 0xfff0d8, tall: 0xffe2b0, airport: 0xcfe4ff };
const poleMat = std({ color: 0x6a6e74, roughness: 0.5, metalness: 0.7 });
const lampMats = new Map<LampStyle, THREE.MeshStandardMaterial>();
export function buildLamp(style: LampStyle): Lamp {
  const H = { sodium: 8, led: 9.5, tall: 10.5, airport: 13 }[style];
  const arm = style === 'airport' ? 0 : style === 'tall' ? 3.2 : 2.8;
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const cyl = new THREE.CylinderGeometry(0.1, 0.18, H, 8); cyl.translate(0, H / 2, 0); geos.push(cyl);
  const base = new THREE.CylinderGeometry(0.28, 0.32, 0.5, 8); base.translate(0, 0.25, 0); geos.push(base);
  if (arm > 0) {
    const a = new THREE.CylinderGeometry(0.06, 0.08, arm, 6); a.rotateZ(Math.PI / 2 - 0.12); a.translate(-arm / 2, H + 0.1, 0); geos.push(a);
    if (style === 'tall') { const b = a.clone(); b.scale(1, 1, 1); b.translate(0, -1.4, 0); geos.push(b); }
  }
  const pole = new THREE.Mesh(mergeGeometries(geos)!, poleMat); pole.castShadow = false; group.add(pole);
  let hm = lampMats.get(style);
  if (!hm) { hm = std({ color: 0x222222, emissive: LAMP_COL[style], emissiveIntensity: 0, roughness: 0.3 }); lampMats.set(style, hm); }
  const headGeo = style === 'airport' ? new THREE.BoxGeometry(2.2, 0.18, 0.5) : new THREE.BoxGeometry(0.8, 0.12, 0.35);
  const head = new THREE.Mesh(headGeo, hm); head.position.set(-arm, H + 0.02, 0); group.add(head);
  let head2: THREE.Mesh | null = null;
  if (style === 'tall') { head2 = new THREE.Mesh(headGeo, hm); head2.position.set(-arm, H - 1.38, 0); group.add(head2); }
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), glowMat(LAMP_COL[style], 0.75)); (glow.material as THREE.MeshBasicMaterial).map = glowTex();
  glow.position.set(-arm, H - 0.1, 0.2); group.add(glow);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 12), glowMat(LAMP_COL[style], 0.28)); (pool.material as THREE.MeshBasicMaterial).map = poolTex();
  pool.rotation.x = -Math.PI / 2; pool.position.set(-arm - 0.5, 0.05, 0); pool.renderOrder = 1; group.add(pool);
  group.add(blobShadow(1.4, 1.4));
  return { group, head, glow, pool, pole, headMat: hm, style };
}
export function setLampPower(l: Lamp, p: number, wet: boolean) {
  l.glow.visible = p > 0.05; l.pool.visible = p > 0.05;
  (l.glow.material as THREE.MeshBasicMaterial).opacity = 0.75 * p;
  (l.pool.material as THREE.MeshBasicMaterial).opacity = (wet ? 0.5 : 0.22) * p;
}
export function setLampEmissive(p: number) { lampMats.forEach((m) => { m.emissiveIntensity = p * 3.2; }); }

/* ---------------------------------------------------------------- PALMS */
let palmGeo: THREE.BufferGeometry | null = null;
let crownGeo: THREE.BufferGeometry | null = null;
const trunkMat = std({ color: 0x7a6248, roughness: 1 });
const frondMat = std({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide, alphaTest: 0.4 });
export function buildPalm(scale = 1): THREE.Group {
  const g = new THREE.Group();
  if (!palmGeo) {
    // gently curved, tapering trunk (one tube, shared by every palm)
    const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.05, 2.2, 0.02), V(0.3, 4.6, 0.05), V(0.55, 6.6, 0.0), V(0.62, 7.7, 0)]);
    const tube = new THREE.TubeGeometry(curve, 14, 0.2, 8, false);
    const p = tube.attributes.position as THREE.BufferAttribute, n = tube.attributes.normal as THREE.BufferAttribute;
    const ringN = 9; // radial+1 vertices per ring
    for (let r = 0; r <= 14; r++) {
      const t = r / 14, taper = 1 - 0.42 * t + (r % 2 ? 0.03 : 0); // faint ring ridges
      const c = curve.getPointAt(t);
      for (let k = 0; k < ringN; k++) { const i = r * ringN + k; p.setXYZ(i, c.x + (p.getX(i) - c.x) * taper, p.getY(i), c.z + (p.getZ(i) - c.z) * taper); }
    }
    void n; tube.computeVertexNormals(); palmGeo = tube;
  }
  frondMat.map = leafTex();
  const trunk = new THREE.Mesh(palmGeo, trunkMat); g.add(trunk);
  if (!crownGeo) {
    // 13 arching, drooping fronds: parabolic rib, tapered blade, V-fold across the width
    const fr: THREE.BufferGeometry[] = []; const SEGS = 8, L = 3.4, N = 13;
    for (let i = 0; i < N; i++) {
      const yaw = (i / N) * Math.PI * 2 + (i % 3) * 0.12, len = L * (0.82 + ((i * 37) % 10) / 40), up = 0.75 + (i % 3) * 0.16;
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let sI = 0; sI <= SEGS; sI++) {
        const t = sI / SEGS, rr = len * t, yy = len * (up * t - 0.95 * t * t);
        const w = len * 0.2 * (Math.sin(Math.PI * Math.pow(t, 0.7)) + 0.18);
        for (const sd of [-1, 0, 1]) { pos.push(rr, yy - (sd === 0 ? 0 : w * 0.3), sd * w * 0.5); uv.push((sd + 1) / 2, t); } // rib higher than the blade edges = V-fold
        if (sI < SEGS) { const a0 = sI * 3; idx.push(a0, a0 + 1, a0 + 4, a0, a0 + 4, a0 + 3, a0 + 1, a0 + 2, a0 + 5, a0 + 1, a0 + 5, a0 + 4); }
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setIndex(idx); fg.computeVertexNormals();
      fg.rotateY(yaw); fg.translate(0.58, 7.65 + (i % 2) * 0.12, 0); fr.push(fg);
    }
    crownGeo = mergeGeometries(fr)!;
    // coconut / date cluster under the crown
    const nut: THREE.BufferGeometry[] = []; for (let k = 0; k < 4; k++) { const s2 = new THREE.SphereGeometry(0.16, 6, 5); s2.translate(0.58 + Math.cos(k * 1.6) * 0.22, 7.35, Math.sin(k * 1.6) * 0.22); nut.push(s2); }
    nutGeo = mergeGeometries(nut)!;
  }
  const crown = new THREE.Mesh(crownGeo, frondMat); g.add(crown);
  g.add(new THREE.Mesh(nutGeo!, nutMat));
  g.scale.setScalar(scale);
  return g;
}
let nutGeo: THREE.BufferGeometry | null = null;
const nutMat = std({ color: 0x4a3a1c, roughness: 0.9 });

/* ---------------------------------------------------------------- GANTRY */
export interface Gantry {
  group: THREE.Group; panels: THREE.Mesh[]; cams: { lens: THREE.MeshStandardMaterial; cone: THREE.Mesh; light: THREE.Mesh }[]; flashMat: THREE.MeshBasicMaterial;
  kind: 'info' | 'challan'; active: boolean[];
}
const greenMat = () => std({ color: 0x0b6b3a, roughness: 0.6 });
export function buildGantry(kind: 'info' | 'challan'): Gantry {
  const g = new THREE.Group();
  const steel = std({ color: 0x9aa0a6, roughness: 0.45, metalness: 0.85 });
  const H = 6.4;
  for (const sx of [-1, 1]) { addMesh(g, new THREE.BoxGeometry(0.5, H + 0.6, 0.5), steel, sx * 12.0, (H + 0.6) / 2, 0, false); addMesh(g, new THREE.BoxGeometry(1.2, 0.4, 1.2), std({ color: 0x777 as number }), sx * 12, 0.2, 0, false); }
  const beamGeo = new THREE.BoxGeometry(24.5, 0.5, 0.7);
  addMesh(g, beamGeo, steel, 0, H, 0, false);
  addMesh(g, new THREE.BoxGeometry(24.5, 0.12, 0.12), steel, 0, H + 0.55, 0, false);
  for (let i = -11; i <= 11; i += 2) tube(g, V(i, H + 0.3, 0), V(i + 1, H + 0.6, 0), 0.04, steel);
  const panels: THREE.Mesh[] = [];
  const cams: Gantry['cams'] = [];
  if (kind === 'info') {
    for (const [x, w] of [[-4.4, 7.4], [4.4, 7.4]] as const) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.6), basic({ color: 0xffffff }));
      p.position.set(x, H + 1.9, 0.38); g.add(p); panels.push(p);
      const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 2.8, 0.2), greenMat()); back.position.set(x, H + 1.9, 0.22); g.add(back);
      for (const sx of [-0.35, 0.35]) tube(g, V(x + sx * w, H + 0.4, 0.2), V(x + sx * w, H + 0.7, 0.2), 0.05, steel);
    }
  } else {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.7), basic({ map: signTexture('E-CHALLAN  CAMERA  AHEAD', '#ffe033', '#0a2f6b', { w: 1024, h: 180 }) }));
    p.position.set(0, H + 1.55, 0.38); g.add(p); panels.push(p);
    const back = new THREE.Mesh(new THREE.BoxGeometry(10.2, 1.9, 0.2), std({ color: 0x0a2f6b })); back.position.set(0, H + 1.55, 0.22); g.add(back);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * LANE_W;
      const lens = std({ color: 0x111111, emissive: 0x00ff66, emissiveIntensity: 1.2 });
      addMesh(g, RB(0.9, 0.55, 1.1, 0.08), std({ color: 0x222428, roughness: 0.5, metalness: 0.6 }), x, H - 0.55, 0, false);
      addMesh(g, new THREE.CylinderGeometry(0.17, 0.17, 0.12, 14), lens, x, H - 0.65, -0.58, false).rotation.x = Math.PI / 2 + 0.5;
      const light = addMesh(g, new THREE.SphereGeometry(0.1, 10, 8), lens, x + 0.28, H - 0.3, -0.56, false);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5, H - 0.4, 20, 1, true), glowMat(0xff2200, 0.0));
      cone.position.set(x, (H - 0.4) / 2 - 0.2, -0.5); cone.renderOrder = 3; g.add(cone);
      cams.push({ lens, cone, light });
    }
    // lane arrows
    for (let i = 0; i < 4; i++) {
      const sq = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W * 0.7, 0.4), glowMat(0xff3010, 0.0)); sq.rotation.x = -Math.PI / 2; sq.position.set((i - 1.5) * LANE_W, 0.06, -1.0); g.add(sq);
      cams[i].light.userData.strip = sq;
    }
  }
  const flashMat = new THREE.MeshBasicMaterial({ visible: false });
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  return { group: g, panels, cams, flashMat, kind, active: [false, false, false, false] };
}
export function setGantryText(gt: Gantry, a: string, b: string) {
  const pw = 7.4;
  const apply = (m: THREE.Mesh, t: string) => { (m.material as THREE.MeshBasicMaterial).map = signTexture(t, '#ffffff', '#0b6b3a', { w: 1024, h: 360, sub: undefined }); (m.material as THREE.Material).needsUpdate = true; };
  apply(gt.panels[0], a); apply(gt.panels[1], b); void pw;
}

/* ------------------------------------------------------------- OVERPASSES */
export function buildFlyover(): THREE.Group {
  const g = new THREE.Group();
  const conc = std({ color: 0xb8b4ab, map: concreteTex(), roughness: 0.95 });
  const dark = std({ color: 0x3a3a3d, roughness: 0.9 });
  addMesh(g, new THREE.BoxGeometry(46, 1.4, 14), conc, 0, 7.4, 0, false); // deck
  addMesh(g, new THREE.BoxGeometry(46, 0.06, 13), dark, 0, 8.13, 0, false); // asphalt
  for (const sz of [-1, 1]) addMesh(g, new THREE.BoxGeometry(46, 1.1, 0.5), conc, 0, 8.6, sz * 6.7, false);
  for (const px of [-12.2, -7.2, 7.2, 12.2]) for (const pz of [-3.5, 3.5]) { if (Math.abs(px) < 8) continue; addMesh(g, new THREE.CylinderGeometry(0.7, 0.85, 7.4, 12), conc, px, 3.7, pz, false); }
  addMesh(g, new THREE.BoxGeometry(2.4, 0.8, 13), conc, -12.2, 6.8, 0, false); addMesh(g, new THREE.BoxGeometry(2.4, 0.8, 13), conc, 12.2, 6.8, 0, false);
  // ramps hint
  for (const sx of [-1, 1]) { const r = addMesh(g, new THREE.BoxGeometry(30, 1.0, 14), conc, sx * 38, 6.4, 0, false); r.rotation.z = -sx * 0.12; }
  // under-deck lights
  for (let i = -2; i <= 2; i++) addMesh(g, new THREE.BoxGeometry(0.8, 0.1, 0.5), std({ color: 0x222222, emissive: 0xfff0c0, emissiveIntensity: 1.8 }), i * 4, 6.62, 0, false);
  return g;
}
export function buildPedBridge(): THREE.Group {
  const g = new THREE.Group();
  const steel = std({ color: 0x3d5a80, roughness: 0.5, metalness: 0.6 });
  const rail = std({ color: 0xd8dde3, roughness: 0.4, metalness: 0.8 });
  const adBoard = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.5), basic({ map: signTexture('KARACHI  •  DRIVE SAFE  •  HA KHAN GAMES', '#ffffff', '#c41e3a', { w: 1024, h: 110, border: false }) }));
  addMesh(g, new THREE.BoxGeometry(25, 0.4, 2.4), steel, 0, 5.6, 0, false);
  for (const sz of [-1, 1]) { addMesh(g, new THREE.BoxGeometry(25, 0.1, 0.1), rail, 0, 6.7, sz * 1.1, false); for (let x = -12; x <= 12; x += 1.5) addMesh(g, new THREE.BoxGeometry(0.05, 1.1, 0.05), rail, x, 6.1, sz * 1.1, false); }
  const roof = addMesh(g, new THREE.BoxGeometry(25.4, 0.1, 3.0), std({ color: 0x9aa5b1, roughness: 0.5, metalness: 0.6 }), 0, 7.6, 0, false);
  void roof;
  for (const x of [-12, -6, 0, 6, 12]) tube(g, V(x, 5.8, 1.1), V(x, 7.55, 1.1), 0.05, rail), tube(g, V(x, 5.8, -1.1), V(x, 7.55, -1.1), 0.05, rail);
  for (const sz of [-1, 1]) { const b = adBoard.clone(); b.position.set(0, 6.3, sz * 1.15); b.rotation.y = sz > 0 ? 0 : Math.PI; g.add(b); }
  for (const sx of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(0.7, 5.6, 0.7), steel, sx * 11.6, 2.8, 0, false);
    const st = addMesh(g, new THREE.BoxGeometry(6, 0.3, 2.2), steel, sx * 14.5, 3.4, 0, false); st.rotation.z = sx * 0.55;
  }
  return g;
}

/* ----------------------------------------------------------------- ARCH */
export function buildArch(): THREE.Group {
  const g = new THREE.Group();
  const W = 17, H = 14, aw = 12.4, ah = 8.6;
  const shape = new THREE.Shape();
  shape.moveTo(-W, 0); shape.lineTo(W, 0); shape.lineTo(W, H); shape.lineTo(-W, H); shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-aw, 0); hole.lineTo(-aw, ah - 3.2);
  hole.quadraticCurveTo(-aw, ah + 1.6, 0, ah + 3.2); hole.quadraticCurveTo(aw, ah + 1.6, aw, ah - 3.2); hole.lineTo(aw, 0); hole.closePath();
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 3.4, bevelEnabled: false, curveSegments: 18 });
  const sand = std({ color: 0xc89a5c, map: concreteTex(), roughness: 0.95 });
  const m = new THREE.Mesh(geo, sand); m.position.z = -1.7; g.add(m);
  // crenellations & domes
  for (let i = -7; i <= 7; i++) addMesh(g, RB(1.3, 1.1, 3.4, 0.1), sand, i * 2.3, H + 0.55, 0, false);
  for (const sx of [-1, 1]) {
    const dome = addMesh(g, new THREE.SphereGeometry(2.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0x3f8f7a, roughness: 0.4, metalness: 0.5 }), sx * 13.5, H + 1.0, 0, false); void dome;
    addMesh(g, new THREE.CylinderGeometry(2.0, 2.2, 2.4, 14), sand, sx * 13.5, H + 0.4, 0, false);
    addMesh(g, new THREE.CylinderGeometry(0.06, 0.06, 2.0, 6), std({ color: 0xd4af37, metalness: 1, roughness: 0.2 }), sx * 13.5, H + 4.4, 0, false);
  }
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.4), basic({ map: signTexture('SADDAR  BAZAAR', '#ffd27a', '#3a1f0a', { w: 900, h: 140 }) }));
  plaque.position.set(0, H - 1.6, 1.74); g.add(plaque);
  const plaque2 = plaque.clone(); plaque2.position.z = -1.74; plaque2.rotation.y = Math.PI; g.add(plaque2);
  for (let i = 0; i < 9; i++) { const b = addMesh(g, new THREE.SphereGeometry(0.2, 6, 5), std({ color: 0xffffff, emissive: 0xffc060, emissiveIntensity: 2 }), -8 + i * 2, ah + 3.0 - Math.abs(i - 4) * -0.0, 1.8, false); void b; }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  return g;
}

/* ------------------------------------------------------------ PETROL PUMP */
export interface Station { group: THREE.Group; zone: THREE.Mesh; underMat: THREE.MeshStandardMaterial }
export function buildStation(s: 1 | -1): Station {
  const g = new THREE.Group();
  const white = std({ color: 0xf3f3f0, roughness: 0.5 });
  const red = std({ color: 0xd6202a, roughness: 0.5 });
  const underMat = std({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 1.4 });
  addMesh(g, RB(9.6, 0.6, 24, 0.08), white, s * 8.9, 5.2, 0, false);
  addMesh(g, RB(9.6, 0.25, 24.2, 0.05), red, s * 8.9, 5.6, 0, false);
  addMesh(g, new THREE.BoxGeometry(9.2, 0.05, 23.6), underMat, s * 8.9, 4.88, 0, false);
  for (const z of [-10.5, 0, 10.5]) addMesh(g, new THREE.CylinderGeometry(0.28, 0.28, 5.2, 10), white, s * 12.9, 2.6, z, false);
  for (const z of [-7, -2.5, 2.5, 7]) {
    addMesh(g, RB(0.8, 1.7, 0.6, 0.06), red, s * 10.6, 0.95, z, false);
    addMesh(g, RB(0.5, 0.3, 0.05, 0.02), std({ color: 0x111111, emissive: 0x77ff99, emissiveIntensity: 1.2 }), s * 10.25, 1.45, z, false);
    addMesh(g, new THREE.BoxGeometry(1.2, 0.18, 1.2), std({ color: 0x888888, roughness: 0.9 }), s * 10.6, 0.09, z, false);
  }
  addMesh(g, RB(5, 3.4, 9, 0.1), white, s * 16.5, 1.7, 0, false);
  addMesh(g, new THREE.BoxGeometry(0.1, 1.6, 7), std({ color: 0x182430, emissive: 0xfff0c0, emissiveIntensity: 0.9 }), s * 13.95, 1.5, 0, false);
  addMesh(g, new THREE.CylinderGeometry(0.2, 0.25, 11, 10), white, s * 12.4, 5.5, -14, false);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.0, 4.2), std({ color: 0xd6202a, emissive: 0xd6202a, emissiveIntensity: 0.5 })); sign.position.set(s * 12.4, 11.2, -14); g.add(sign);
  const tex = signTexture('PETROL', '#ffffff', '#d6202a', { w: 512, h: 360, sub: 'FUEL  24h', border: false });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 2.7), basic({ map: tex }));
  face.position.set(s * 12.18, 11.2, -14); face.rotation.y = -Math.PI / 2; g.add(face);
  const face2 = face.clone(); face2.position.x = s * 12.62; face2.rotation.y = Math.PI / 2; g.add(face2);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), glowMat(0xff8844, 0.45)); (glow.material as THREE.MeshBasicMaterial).map = glowTex(); glow.position.set(s * 12.0, 11.2, -14); glow.rotation.y = -Math.PI / 2; g.add(glow);
  const zone = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 24), new THREE.MeshBasicMaterial({ map: decalTex('fuelzone').clone(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  zone.rotation.x = -Math.PI / 2; zone.position.set(s * 6.5, 0.05, 0); g.add(zone);
  const zmat = zone.material as THREE.MeshBasicMaterial; zmat.map!.wrapS = zmat.map!.wrapT = THREE.RepeatWrapping; zmat.map!.repeat.set(1, 4); zmat.map!.needsUpdate = true;
  addMesh(g, new THREE.BoxGeometry(0.25, 0.1, 24), std({ color: 0x1ee06a, emissive: 0x1ee06a, emissiveIntensity: 1.2 }), s * 4.2, 0.06, 0, false);
  addMesh(g, new THREE.BoxGeometry(0.25, 0.1, 24), std({ color: 0x1ee06a, emissive: 0x1ee06a, emissiveIntensity: 1.2 }), s * 8.8, 0.06, 0, false);
  return { group: g, zone, underMat };
}

/* ---------------------------------------------------------------- SCENERY */
export function buildNeonBoard(text: string, color: string, w = 3.2, h = 1.0) {
  const tex = signTexture(text, color, '#0a0610', { w: 512, h: Math.round(512 * h / w), neon: true });
  return std({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.6 });
}

export interface Plane { group: THREE.Group; strobe: THREE.MeshBasicMaterial; red: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial; glowR: THREE.Mesh; glowG: THREE.Mesh; glowW: THREE.Mesh }
export function buildAirplane(): Plane {
  const g = new THREE.Group();
  const white = std({ color: 0xf1f2f4, roughness: 0.35, metalness: 0.4 });
  const fus = new THREE.Mesh(new THREE.CapsuleGeometry(2.1, 36, 8, 16), white); fus.rotation.x = Math.PI / 2; g.add(fus);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2.1, 12, 10), white); nose.position.z = -20; nose.scale.set(1, 1, 1.4); g.add(nose);
  const win = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.35, 30), std({ color: 0x0a0f18, emissive: 0xffe3a0, emissiveIntensity: 0.6 })); win.position.set(0, 0.5, -2); g.add(win);
  for (const sx of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(17, 0.35, 5.5), white); w.position.set(sx * 9.5, -0.6, 3); w.rotation.y = sx * 0.5; w.rotation.z = sx * 0.05; g.add(w);
    const e = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.0, 4, 12), std({ color: 0x8e949c, metalness: 0.8, roughness: 0.3 })); e.rotation.x = Math.PI / 2; e.position.set(sx * 8, -1.9, -1.2); g.add(e);
    const t = new THREE.Mesh(new THREE.BoxGeometry(7, 0.25, 3), white); t.position.set(sx * 3.8, 1.2, 19); t.rotation.y = sx * 0.4; g.add(t);
  }
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 7, 5), std({ color: 0x18715b, roughness: 0.4 })); fin.position.set(0, 4.5, 18.5); fin.rotation.x = -0.25; g.add(fin);
  const red = new THREE.MeshBasicMaterial({ color: 0xff2222 }), green = new THREE.MeshBasicMaterial({ color: 0x22ff55 }), strobe = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mkL = (m: THREE.MeshBasicMaterial, x: number, y: number, z: number, col: number) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), m); s.position.set(x, y, z); g.add(s);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), glowMat(col, 0.9)); (gl.material as THREE.MeshBasicMaterial).map = glowTex(); gl.position.set(x, y, z); g.add(gl); return gl;
  };
  const glowR = mkL(red, -17, -0.2, 6, 0xff2222), glowG = mkL(green, 17, -0.2, 6, 0x22ff55), glowW = mkL(strobe, 0, 8, 20, 0xffffff);
  g.scale.setScalar(0.9);
  return { group: g, strobe, red, green, glowR, glowG, glowW };
}

export function buildTerminal(): THREE.Group {
  const g = new THREE.Group();
  const glass = std({ color: 0x20323f, roughness: 0.1, metalness: 0.8, emissive: 0x6fb0ff, emissiveIntensity: 0.5 });
  const white = std({ color: 0xe8eef4, roughness: 0.4, emissive: 0x9fc4ff, emissiveIntensity: 0.35 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), white); dome.scale.set(1.6, 0.55, 1); g.add(dome);
  const hall = new THREE.Mesh(new THREE.BoxGeometry(190, 16, 40), glass); hall.position.set(0, 8, 28); g.add(hall);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(200, 2, 56), white); canopy.position.set(0, 17, 30); g.add(canopy);
  for (let i = -4; i <= 4; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 17, 8), white); p.position.set(i * 22, 8.5, 56); g.add(p); }
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(5, 7, 70, 12), white); tower.position.set(-110, 35, 10); g.add(tower);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(10, 6, 9, 12), glass); cab.position.set(-110, 74, 10); g.add(cab);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3030 })); beacon.position.set(-110, 82, 10); g.add(beacon);
  g.userData.beacon = beacon;
  const lbl = new THREE.Mesh(new THREE.PlaneGeometry(80, 10), basic({ map: signTexture('JINNAH INTERNATIONAL', '#ffffff', '#0c1a2a', { w: 1024, h: 128, border: false }) })); lbl.position.set(0, 21, 59); lbl.rotation.y = 0; g.add(lbl);
  return g;
}

export function skylineTexture(): THREE.Texture { // distant city silhouette strip
  const c = cv(1024, 256); const g = c.getContext('2d')!;
  g.clearRect(0, 0, 1024, 256);
  let x = 0;
  while (x < 1024) {
    const w = 24 + Math.random() * 60, h = 40 + Math.random() * 190;
    g.fillStyle = `rgb(${14 + Math.random() * 14},${18 + Math.random() * 14},${28 + Math.random() * 18})`; g.fillRect(x, 256 - h, w, h);
    for (let wy = 256 - h + 8; wy < 250; wy += 9) for (let wx = x + 4; wx < x + w - 4; wx += 8) if (Math.random() < 0.4) { g.fillStyle = Math.random() < 0.7 ? 'rgba(255,214,140,0.85)' : 'rgba(180,220,255,0.85)'; g.fillRect(wx, wy, 3, 4); }
    x += w + Math.random() * 6;
  }
  return toTex(c, { wrap: false });
}

export { phys };
