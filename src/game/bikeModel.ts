import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BikeId } from '../types';
import { mergeInto } from './merge';
import { std, phys, tireTex, brushedMetal, glowTex, glowMat, patch, signTexture, cv, toTex, basic, jacketTexture, helmetTexture } from './textures';

export const RB = (w: number, h: number, d: number, r = 0.04, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) / 2 - 0.001));

export function addMesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
export function tube(parent: THREE.Object3D, a: THREE.Vector3Like, b: THREE.Vector3Like, r: number, mat: THREE.Material) {
  const va = new THREE.Vector3(a.x, a.y, a.z), vb = new THREE.Vector3(b.x, b.y, b.z);
  const dir = vb.clone().sub(va); const len = dir.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
  m.position.copy(va).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true; parent.add(m); return m;
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** extruded + bevelled side silhouette (x = forward, y = up) -> geometry with long axis along -Z, centred */
function sculpt(shape: THREE.Shape, width: number, bevel = 0.035): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, width - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 20 });
  g.center(); g.rotateY(Math.PI / 2); g.computeVertexNormals();
  return g;
}
/** teardrop tank by lathe: radius profile along the long axis */
function latheTank(len: number, rad: number, hScale: number): THREE.BufferGeometry {
  const pts = new THREE.SplineCurve([[0, -1], [0.45, -0.92], [0.8, -0.6], [1, -0.1], [0.97, 0.35], [0.7, 0.8], [0.3, 0.97], [0, 1]].map(([r, y]) => new THREE.Vector2(r * rad, y * len / 2))).getPoints(28);
  const g = new THREE.LatheGeometry(pts.map((v) => new THREE.Vector2(Math.max(0.001, v.x), v.y)), 28);
  g.rotateX(Math.PI / 2); g.scale(1, hScale, 1); return g;
}

export interface BikeRig {
  pose: (steer: number, tuck: number, lean: number, t: number) => void;
  root: THREE.Group; lean: THREE.Group; pitch: THREE.Group; bars: THREE.Group;
  fw: THREE.Group; rw: THREE.Group; rider: THREE.Group | null;
  paint: THREE.MeshStandardMaterial; tail: THREE.MeshStandardMaterial; head: THREE.MeshStandardMaterial;
  glow: THREE.Mesh; R: number; wb: number; id: BikeId;
}

let kit: ReturnType<typeof makeKit> | null = null;
function makeKit() {
  return {
    chrome: phys({ color: 0xdfe3e8, metalness: 1, roughness: 0.12, envMapIntensity: 1.6 }),
    steel: phys({ color: 0x9aa0a8, metalness: 0.9, roughness: 0.35, map: brushedMetal() }),
    black: std({ color: 0x101012, roughness: 0.55, metalness: 0.4 }),
    engine: std({ color: 0x45484e, roughness: 0.5, metalness: 0.8, map: brushedMetal() }),
    rubber: std({ color: 0xffffff, map: tireTex(), roughness: 0.92, metalness: 0 }),
    seat: std({ color: 0x15151a, roughness: 0.85 }),
    glass: phys({ color: 0xfff6d6, emissive: 0xfff2c0, emissiveIntensity: 0.4, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.95 }),
    spring: std({ color: 0xf2c20f, roughness: 0.4, metalness: 0.5 }),
    gold: phys({ color: 0xc9a227, metalness: 1, roughness: 0.25 }),
  };
}

function wheel(R: number, tw: number, style: 'spoke' | 'alloy', k: ReturnType<typeof makeKit>) {
  const holder = new THREE.Group();
  const spin = new THREE.Group(); holder.add(spin);
  const tr = tw / 2;
  const tire = new THREE.Mesh(new THREE.TorusGeometry(R - tr, tr, 14, 40), k.rubber);
  tire.rotation.y = Math.PI / 2; tire.castShadow = true; spin.add(tire);
  const rimR = R - tr * 1.7;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.012, 8, 36), style === 'alloy' ? k.black : k.chrome);
  rim.rotation.y = Math.PI / 2; spin.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, tw * 0.9, 12), k.steel);
  hub.rotation.z = Math.PI / 2; spin.add(hub);
  if (style === 'spoke') {
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, rimR - 0.04, 4), k.chrome);
      s.position.set(((i % 2) - 0.5) * 0.02, Math.cos(a) * (rimR / 2 + 0.02), Math.sin(a) * (rimR / 2 + 0.02));
      s.rotation.x = -a; spin.add(s);
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.035, rimR - 0.04, 0.05), k.steel);
      s.position.set(0, Math.cos(a) * (rimR / 2 + 0.02), Math.sin(a) * (rimR / 2 + 0.02)); s.rotation.x = -a; spin.add(s);
    }
  }
  return { holder, spin };
}

export function buildBike(id: BikeId, colorHex: string, withRider: boolean, riderColor = '#f0a21b'): BikeRig {
  kit ??= makeKit();
  const k = kit;
  const cfg = {
    cd70: { R: 0.28, tw: 0.07, wb: 1.2, style: 'spoke' as const },
    cg125: { R: 0.3, tw: 0.09, wb: 1.28, style: 'spoke' as const },
    gs150: { R: 0.31, tw: 0.13, wb: 1.32, style: 'alloy' as const },
  }[id];
  const { R, tw, wb } = cfg;
  const paint = phys({ color: colorHex, metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 });
  const tail = std({ color: 0x330000, emissive: 0xff1010, emissiveIntensity: 0.9, roughness: 0.3 });
  const head = std({ color: 0xffffff, emissive: 0xfff0c0, emissiveIntensity: 0.5, roughness: 0.1 });

  const root = new THREE.Group();
  const lean = new THREE.Group(); root.add(lean);
  const pitch = new THREE.Group(); pitch.position.set(0, R, wb / 2); lean.add(pitch);
  const body = new THREE.Group(); body.position.set(0, -R, -wb / 2); pitch.add(body);
  const Zr = wb / 2, Zf = -wb / 2; // axle z in body coords

  // rear wheel
  const rwp = wheel(R, tw * 1.05, cfg.style, k); rwp.holder.position.set(0, R, Zr); body.add(rwp.holder);
  // steering assembly
  const P = V(0, R + 0.62, Zf + 0.24);
  const bars = new THREE.Group(); bars.position.copy(P); body.add(bars);
  const fwp = wheel(R, tw, cfg.style, k); fwp.holder.position.set(0, R - P.y, Zf - P.z); bars.add(fwp.holder);

  // forks
  const forkTop = V(0, 0.02, 0), axle = V(0, R - P.y, Zf - P.z);
  for (const sx of [-0.065, 0.065]) {
    tube(bars, V(sx, forkTop.y, forkTop.z), V(sx, axle.y, axle.z), 0.017, id === 'gs150' ? k.gold : k.chrome);
    if (id !== 'gs150') tube(bars, V(sx, forkTop.y - 0.06, forkTop.z), V(sx, axle.y + 0.18, axle.z + 0.01), 0.022, k.steel);
  }
  addMesh(bars, RB(0.18, 0.03, 0.06, 0.012), k.black, 0, 0.02, 0); // triple clamp
  // front fender
  const ff = new THREE.Mesh(new THREE.TorusGeometry(R + 0.035, 0.018, 6, 20, Math.PI * 0.62), id === 'gs150' ? paint : k.chrome);
  ff.scale.set(1, 1, 1); ff.rotation.y = Math.PI / 2; ff.rotation.z = Math.PI * 0.19; ff.position.copy(axle); ff.castShadow = true; bars.add(ff);
  const ffw = addMesh(bars, RB(tw * 1.6, 0.012, 0.3, 0.005), id === 'gs150' ? paint : k.chrome, 0, axle.y + R + 0.045, axle.z + 0.02);
  ffw.rotation.x = 0.35;
  // handlebar
  const barY = 0.1;
  const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, id === 'gs150' ? 0.6 : 0.68, 8), id === 'gs150' ? k.black : k.chrome);
  hb.rotation.z = Math.PI / 2; hb.position.set(0, barY, 0.06); bars.add(hb);
  for (const sx of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.11, 8), k.black); grip.rotation.z = Math.PI / 2; grip.position.set(sx * (id === 'gs150' ? 0.27 : 0.31), barY, 0.06); bars.add(grip);
    tube(bars, V(sx * 0.18, barY + 0.01, 0.04), V(sx * 0.22, barY + 0.07, -0.02), 0.005, k.black); // brake/clutch lever
    // mirror
    tube(bars, V(sx * 0.27, barY + 0.01, 0.0), V(sx * 0.33, barY + 0.26, 0.05), 0.006, k.black);
    const mir = addMesh(bars, new THREE.CircleGeometry(0.045, 14), std({ color: 0xcfd8e0, metalness: 1, roughness: 0.05 }), sx * 0.34, barY + 0.29, 0.06);
    mir.rotation.y = -sx * 0.3; mir.rotation.x = -0.2;
    addMesh(bars, new THREE.CylinderGeometry(0.047, 0.047, 0.02, 14), k.black, sx * 0.34, barY + 0.29, 0.07).rotation.x = Math.PI / 2;
  }
  // gauge cluster
  addMesh(bars, new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16), k.black, 0, barY + 0.05, 0.02).rotation.x = -0.6;
  // headlight
  const hl = new THREE.Group(); hl.position.set(0, 0.0, -0.17); bars.add(hl);
  if (id === 'cd70') {
    addMesh(hl, new THREE.SphereGeometry(0.1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), k.chrome).rotation.x = -Math.PI / 2;
    addMesh(hl, new THREE.CircleGeometry(0.083, 20), head, 0, 0, -0.08);
  } else if (id === 'cg125') {
    const b = addMesh(hl, new THREE.SphereGeometry(0.115, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), k.chrome); b.rotation.x = -Math.PI / 2; b.scale.set(1, 1, 1.15);
    addMesh(hl, new THREE.CircleGeometry(0.095, 20), head, 0, 0, -0.1);
    addMesh(hl, new THREE.TorusGeometry(0.1, 0.008, 6, 20), k.chrome, 0, 0, -0.1);
  } else {
    addMesh(hl, RB(0.2, 0.13, 0.12, 0.04), paint, 0, 0.02, 0.0);
    const lens = addMesh(hl, new THREE.PlaneGeometry(0.17, 0.085), head, 0, 0.0, -0.062); lens.rotation.x = 0.08;
    // visor / cowl
    addMesh(hl, RB(0.16, 0.06, 0.16, 0.02), paint, 0, 0.1, 0.06).rotation.x = -0.5;
    for (const sx of [-1, 1]) addMesh(hl, RB(0.045, 0.02, 0.01, 0.005), std({ color: 0xff9a00, emissive: 0xff8a00, emissiveIntensity: 0.6 }), sx * 0.095, -0.05, -0.062);
  }
  // beam glow (night)
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), glowMat(0xfff0c8, 0.0));
  (glow.material as THREE.MeshBasicMaterial).map = glowTex();
  glow.position.set(0, 0.0, -0.3); bars.add(glow); glow.visible = false;

  // frame & engine
  const frameMat = id === 'gs150' ? k.black : k.steel;
  tube(body, V(0, R + 0.62, Zf + 0.26), V(0, R + 0.34, 0.1), 0.026, frameMat);
  tube(body, V(0, R + 0.34, 0.1), V(0, R + 0.38, Zr - 0.05), 0.022, frameMat);
  tube(body, V(0, R + 0.2, -0.2), V(0, R + 0.34, 0.1), 0.02, frameMat);
  for (const sx of [-0.07, 0.07]) { tube(body, V(sx, R + 0.18, Zr), V(sx, R + 0.15, 0.1), 0.013, frameMat); tube(body, V(sx, R + 0.15, 0.1), V(sx, R + 0.2, -0.2), 0.013, frameMat); }
  // swingarm
  for (const sx of [-0.07, 0.07]) tube(body, V(sx, R + 0.12, 0.12), V(sx, R, Zr), 0.016, id === 'gs150' ? k.steel : k.black);
  // engine
  addMesh(body, RB(0.2, 0.22, 0.34, 0.05), k.engine, 0, R + 0.1, -0.02);
  const cyl = addMesh(body, new THREE.CylinderGeometry(0.075, 0.08, 0.2, 14), k.engine, 0, R + 0.28, -0.14); cyl.rotation.x = id === 'cg125' ? -0.45 : -0.75;
  for (let i = 0; i < 5; i++) { const fin = addMesh(body, new THREE.CylinderGeometry(0.095, 0.095, 0.012, 14), k.steel, 0, R + 0.2 + i * 0.03 * Math.cos(0.5), -0.1 - i * 0.03, false); fin.rotation.x = cyl.rotation.x; }
  addMesh(body, new THREE.CylinderGeometry(0.075, 0.075, 0.22, 14), k.steel, 0.1, R + 0.1, 0.08).rotation.z = Math.PI / 2; // side cover
  // sculpted fuel tank (lathe / extrude) with clearcoat paint
  if (id === 'cg125') {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0.48, 0); sh.lineTo(0.5, 0.1); sh.quadraticCurveTo(0.48, 0.21, 0.32, 0.225); sh.lineTo(0.08, 0.19); sh.quadraticCurveTo(0, 0.14, 0, 0.07); sh.closePath();
    addMesh(body, sculpt(sh, 0.3, 0.05), paint, 0, R + 0.5, -0.17);
    addMesh(body, RB(0.31, 0.05, 0.28, 0.02), k.chrome, 0, R + 0.385, -0.12); // chrome knee pads
    for (const sx of [-1, 1]) addMesh(body, RB(0.02, 0.1, 0.24, 0.008), k.chrome, sx * 0.168, R + 0.47, -0.15);
    addMesh(body, RB(0.16, 0.012, 0.12, 0.004), std({ color: 0xd8d8d8, metalness: 1, roughness: 0.2 }), 0, R + 0.612, -0.26); // tank badge
  } else if (id === 'cd70') {
    const t = addMesh(body, latheTank(0.56, 0.155, 0.86), paint, 0, R + 0.5, -0.12); t.rotation.x = 0.05;
    addMesh(body, RB(0.2, 0.012, 0.1, 0.004), k.chrome, 0, R + 0.62, -0.2);
  } else {
    const sh = new THREE.Shape(); sh.moveTo(0, 0.02); sh.lineTo(0.5, 0); sh.quadraticCurveTo(0.54, 0.1, 0.46, 0.2); sh.lineTo(0.2, 0.25); sh.quadraticCurveTo(0.05, 0.24, 0, 0.16); sh.closePath();
    const t = addMesh(body, sculpt(sh, 0.27, 0.04), paint, 0, R + 0.5, -0.15); t.rotation.x = 0.1;
    for (const sx of [-1, 1]) { const shr = addMesh(body, latheTank(0.36, 0.06, 1.2), paint, sx * 0.17, R + 0.45, -0.17); shr.rotation.z = sx * 0.3; shr.rotation.x = 0.1; }
    addMesh(body, RB(0.2, 0.02, 0.14, 0.006), std({ color: 0x111111, roughness: 0.4 }), 0, R + 0.64, -0.08).rotation.x = 0.1; // tank pad
  }
  addMesh(body, new THREE.CylinderGeometry(0.04, 0.04, 0.012, 14), k.black, 0, R + (id === 'cg125' ? 0.618 : 0.63), -0.2); // fuel cap
  // sculpted seat: dished profile, bevelled, stitched look
  {
    const sl = id === 'gs150' ? 0.58 : 0.66;
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(sl, 0); sh.quadraticCurveTo(sl + 0.03, 0.06, sl - 0.04, 0.08); sh.quadraticCurveTo(sl * 0.62, 0.02, sl * 0.4, 0.07); sh.quadraticCurveTo(sl * 0.12, 0.1, 0, 0.065); sh.closePath();
    const seat = addMesh(body, sculpt(sh, 0.27, 0.03), k.seat, 0, R + 0.545, 0.28); seat.rotation.x = id === 'gs150' ? -0.08 : -0.02;
    if (id === 'gs150') addMesh(body, sculpt(new THREE.Shape().moveTo(0, 0).lineTo(0.3, 0).quadraticCurveTo(0.34, 0.08, 0.26, 0.12).lineTo(0.04, 0.1).closePath(), 0.2, 0.03), paint, 0, R + 0.6, 0.64).rotation.x = -0.12; // tail cowl
  }
  // rear fender + tail
  addMesh(body, RB(tw * 1.8, 0.015, 0.4, 0.006), id === 'gs150' ? paint : k.chrome, 0, R + (id === 'gs150' ? 0.3 : 0.4), Zr + 0.1).rotation.x = -0.15;
  addMesh(body, RB(0.13, 0.05, 0.05, 0.015), tail, 0, R + (id === 'gs150' ? 0.5 : 0.36), Zr + 0.34);
  for (const sx of [-1, 1]) addMesh(body, new THREE.SphereGeometry(0.022, 8, 6), std({ color: 0xff7a00, emissive: 0xff6a00, emissiveIntensity: 0.4 }), sx * 0.12, R + 0.34, Zr + 0.34);
  // KHI number plate (rear) + small front plate on the 150
  {
    const num = String(1000 + Math.floor(Math.random() * 8999)); const letters = ['KHI', 'KLX', 'BNA', 'AEK'][Math.floor(Math.random() * 4)];
    const tex = signTexture(`${letters} ${num}`, '#111', '#f0eee6', { w: 320, h: 120, border: false, sub: 'KARACHI' });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.075), basic({ map: tex })); pl.position.set(0, R + (id === 'gs150' ? 0.42 : 0.27), Zr + 0.42); pl.rotation.x = -0.25; body.add(pl);
    addMesh(body, RB(0.215, 0.09, 0.012, 0.004), k.black, 0, pl.position.y, Zr + 0.415, false).rotation.x = -0.25;
  }
  // rear shocks
  for (const sx of [-1, 1]) {
    const a = V(sx * 0.14, R + 0.12, Zr - 0.06), b = V(sx * 0.1, R + 0.46, 0.45);
    tube(body, a, b, 0.012, k.black);
    if (id !== 'gs150') for (let i = 1; i < 8; i++) { const p = a.clone().lerp(b, i / 8.2); const c = addMesh(body, new THREE.TorusGeometry(0.02, 0.004, 4, 8), k.spring, p.x, p.y, p.z, false); c.lookAt(b.x + p.x, b.y + p.y, b.z + p.z); }
    else tube(body, a.clone().lerp(b, 0.1), a.clone().lerp(b, 0.65), 0.02, k.gold);
  }
  // exhaust
  const ex = id === 'cg125' ? { len: 0.85, r: 0.042 } : id === 'cd70' ? { len: 0.6, r: 0.036 } : { len: 0.42, r: 0.05 };
  tube(body, V(0.1, R + 0.16, -0.22), V(0.13, R + 0.07, 0.0), 0.018, k.chrome);
  tube(body, V(0.13, R + 0.07, 0.0), V(0.15, R + 0.09, 0.1), 0.02, k.chrome);
  const mf = new THREE.Mesh(new THREE.CylinderGeometry(ex.r, ex.r * 1.12, ex.len, 14), id === 'gs150' ? k.steel : k.chrome);
  mf.rotation.x = Math.PI / 2 + (id === 'gs150' ? -0.18 : -0.05); mf.position.set(0.16, R + (id === 'gs150' ? 0.17 : 0.1), 0.1 + ex.len / 2); mf.castShadow = true; body.add(mf);
  addMesh(body, new THREE.CircleGeometry(ex.r * 0.7, 12), std({ color: 0x050505 }), 0.16, mf.position.y + (id === 'gs150' ? 0.02 : 0.0), 0.1 + ex.len + 0.002).rotation.y = Math.PI;
  addMesh(body, new THREE.CylinderGeometry(ex.r * 1.15, ex.r * 1.15, 0.05, 14), std({ color: 0x1a1a1a, metalness: 0.6, roughness: 0.4 }), 0.16, mf.position.y, 0.1 + ex.len * 0.55).rotation.x = Math.PI / 2; // heat shield band
  // chain & sprocket
  addMesh(body, new THREE.CylinderGeometry(0.06, 0.06, 0.014, 14), k.steel, -0.075, R, Zr).rotation.z = Math.PI / 2;
  tube(body, V(-0.075, R + 0.055, Zr), V(-0.075, R + 0.06, 0.0), 0.004, k.black);
  // disc brake (150)
  if (id === 'gs150') {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.008, 28), phys({ color: 0xc5c9ce, metalness: 1, roughness: 0.25 }));
    disc.rotation.z = Math.PI / 2; disc.position.set(0.04, axle.y, axle.z); bars.add(disc);
    addMesh(bars, RB(0.03, 0.06, 0.05, 0.01), std({ color: 0xdd2222, roughness: 0.5 }), 0.06, axle.y + 0.12, axle.z - 0.02);
  } else { addMesh(bars, new THREE.CylinderGeometry(0.075, 0.075, 0.03, 14), k.steel, 0.045, axle.y, axle.z).rotation.z = Math.PI / 2; }
  // foot pegs + side stand
  for (const sx of [-1, 1]) tube(body, V(sx * 0.1, R + 0.1, 0.12), V(sx * 0.2, R + 0.1, 0.12), 0.01, k.black);

  // articulated rider: torso/helmet pivot at the hip, arms & legs solved with two-bone IK each frame
  let rider: THREE.Group | null = null;
  let pose: BikeRig['pose'] = () => {};
  if (withRider) {
    rider = new THREE.Group(); body.add(rider);
    const jacket = std({ color: 0xffffff, map: jacketTexture(riderColor), roughness: 0.62 });
    const pants = std({ color: 0x24313f, roughness: 0.85 });
    const skin = std({ color: 0xb98a63, roughness: 0.7 });
    const helmetM = std({ color: 0xffffff, map: helmetTexture(), roughness: 0.28, envMapIntensity: 0.7 });
    const bootM = std({ color: 0x141414, roughness: 0.6 });
    const hip = V(0, R + 0.6, 0.36);
    const torsoG = new THREE.Group(); torsoG.position.copy(hip); rider.add(torsoG);
    addMesh(torsoG, new THREE.CapsuleGeometry(0.15, 0.32, 6, 14), jacket, 0, 0.27, 0);
    addMesh(torsoG, RB(0.34, 0.1, 0.22, 0.04), std({ color: 0x222222, roughness: 0.7 }), 0, 0.5, 0.0); // collar / shoulders pad
    const stripe = addMesh(torsoG, new THREE.CylinderGeometry(0.153, 0.153, 0.05, 14, 1, true), std({ color: 0xf4f4f4, roughness: 0.5 }), 0, 0.2, 0); stripe.scale.set(1, 1, 0.95);
    const headG = new THREE.Group(); headG.position.set(0, 0.67, 0.0); torsoG.add(headG);
    addMesh(headG, new THREE.SphereGeometry(0.118, 20, 16), helmetM, 0, 0.04, 0.01).scale.set(1, 1.05, 1.15);
    // dark tinted visor: sphere patch centred on the forward (-z) direction
    const visor = addMesh(headG, new THREE.SphereGeometry(0.12, 18, 10, Math.PI * 1.5 - 0.95, 1.9, Math.PI * 0.3, Math.PI * 0.27), std({ color: 0x05080f, roughness: 0.04, metalness: 0.9 }), 0, 0.04, 0.01, false);
    visor.scale.set(1.04, 1.05, 1.19);
    for (const sd of [-1, 1]) addMesh(torsoG, new THREE.SphereGeometry(0.075, 10, 8), jacket, sd * 0.17, 0.48, 0, false); // shaped shoulders
    addMesh(torsoG, new THREE.SphereGeometry(0.12, 10, 8), jacket, 0, 0.36, 0.1, false).scale.set(1.2, 1, 0.8); // back hump
    addMesh(headG, new THREE.CylinderGeometry(0.06, 0.07, 0.07, 10), jacket, 0, -0.09, 0.03, false); // neck
    const limb = (rU: number, rL: number, mat: THREE.Material) => {
      const mk = (r: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.88, 1, 10), mat); m.castShadow = true; rider!.add(m); return m; };
      const j = new THREE.Mesh(new THREE.SphereGeometry(rU * 1.02, 10, 8), mat); rider!.add(j);
      return { u: mk(rU), l: mk(rL), j };
    };
    // scratch vectors: the rider is re-posed every frame, so nothing may be allocated here
    const UP = new THREE.Vector3(0, 1, 0), sd_ = new THREE.Vector3(), sdir = new THREE.Vector3(), sperp = new THREE.Vector3();
    const elbow = new THREE.Vector3(), endP = new THREE.Vector3(); const sol = { elbow, end: endP };
    const place = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
      sd_.copy(b).sub(a); const len = Math.max(0.001, sd_.length());
      m.position.copy(a).addScaledVector(sd_, 0.5); m.scale.set(1, len, 1); m.quaternion.setFromUnitVectors(UP, sd_.normalize());
    };
    const solve = (root: THREE.Vector3, target: THREE.Vector3, L1: number, L2: number, pole: THREE.Vector3) => {
      sdir.copy(target).sub(root); const full = sdir.length(); const dist = Math.min(full, L1 + L2 - 0.002); sdir.normalize();
      const aa = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist); const h = Math.sqrt(Math.max(0, L1 * L1 - aa * aa));
      sperp.copy(pole).addScaledVector(sdir, -pole.dot(sdir)).normalize();
      elbow.copy(root).addScaledVector(sdir, aa).addScaledVector(sperp, h); endP.copy(root).addScaledVector(sdir, dist);
      return sol;
    };
    const arms = [-1, 1].map((sd) => ({ sd, ...limb(0.04, 0.036, jacket), hand: addMesh(rider!, new THREE.SphereGeometry(0.042, 10, 8), std({ color: 0x1b1b1f, roughness: 0.8 }), 0, 0, 0) }));
    const legs = [-1, 1].map((sd) => ({ sd, ...limb(0.06, 0.048, pants), boot: addMesh(rider!, RB(0.09, 0.075, 0.22, 0.03), bootM, sd * 0.2, R + 0.09, 0.07) }));
    const sh = new THREE.Vector3(), grip = new THREE.Vector3(), hp = new THREE.Vector3(), foot = new THREE.Vector3(), pole = new THREE.Vector3();
    const gripX = id === 'gs150' ? 0.27 : 0.31;
    pose = (steer, tuck, lean, t) => {
      const tk = Math.max(0, Math.min(1.1, tuck));
      torsoG.rotation.set(-(0.1 + 0.12 * tk), 0, lean * 0.25);   // upright commuter posture, only a hint of forward lean
      torsoG.position.set(0, hip.y - tk * 0.01, hip.z - tk * 0.02 + Math.sin(t * 2.1) * 0.003);
      headG.rotation.set((0.1 + 0.12 * tk) * 1.0, -steer * 0.35, -lean * 0.12);   // eyes level, looking down the road
      for (const a of arms) {
        sh.set(a.sd * 0.17, 0.5, 0).applyEuler(torsoG.rotation).add(torsoG.position);
        grip.set(a.sd * gripX, 0.1, 0.06).applyEuler(bars.rotation).add(bars.position);
        const r = solve(sh, grip, 0.3, 0.3, pole.set(a.sd * 0.3, -0.8, 0.1));
        place(a.u, sh, r.elbow); place(a.l, r.elbow, r.end); a.j.position.copy(r.elbow); a.hand.position.copy(r.end);
      }
      for (const l of legs) {
        hp.set(l.sd * 0.1, 0.02, 0).applyEuler(torsoG.rotation).add(torsoG.position); hp.y = Math.min(hp.y, hip.y);
        foot.set(l.sd * 0.15, R + 0.12, 0.12);
        const flare = l.sd * lean < 0 ? Math.min(1, Math.abs(lean) * 1.6) : 0;
        const r = solve(hp, foot, 0.4, 0.4, pole.set(l.sd * (0.05 + flare * 0.3), 0.2, -1));
        place(l.u, hp, r.elbow); place(l.l, r.elbow, r.end); l.j.position.copy(r.elbow);
      }
    };
    mergeInto(headG); mergeInto(torsoG, [headG]);
    pose(0, 0.3, 0, 0);
  }
  // draw-call diet: bake all static parts per material; wheels / steering / rider limbs / glow stay live
  mergeInto(fwp.spin); mergeInto(rwp.spin);
  mergeInto(bars, [fwp.holder, glow]);
  mergeInto(body, [bars, rwp.holder, glow, ...(rider ? [rider] : [])]);
  return { root, lean, pitch, bars, fw: fwp.spin, rw: rwp.spin, rider, paint, tail, head, glow, R, wb, id, pose };
}

export function setBikeColor(rig: BikeRig, hex: string) { rig.paint.color.set(hex); }

/** First-person handlebar view: attached to camera */
export function buildFpv(id: BikeId, colorHex: string) {
  kit ??= makeKit();
  const k = kit;
  const g = new THREE.Group();
  const paint = phys({ color: colorHex, metalness: 0.45, roughness: 0.32, clearcoat: 1 });
  const bars = new THREE.Group(); g.add(bars);
  const barM = id === 'gs150' ? k.black : k.chrome;
  const w = id === 'gs150' ? 0.6 : 0.68;
  const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, w, 8), barM); hb.rotation.z = Math.PI / 2; bars.add(hb);
  const mirrors: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.12, 10), k.black); grip.rotation.z = Math.PI / 2; grip.position.x = sx * (w / 2 - 0.05); bars.add(grip);
    const glove = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.08, 4, 8), std({ color: 0x1b1b1f, roughness: 0.8 })); glove.rotation.z = Math.PI / 2; glove.position.set(sx * (w / 2 - 0.05), 0.005, 0.0); bars.add(glove);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 10), std({ color: 0xe9a01c, roughness: 0.6 })); arm.position.set(sx * (w / 2 - 0.05), 0.02, 0.28); arm.rotation.x = Math.PI / 2 - 0.1; bars.add(arm);
    // brake / clutch levers
    tube(bars, V(sx * 0.2, 0.012, -0.04), V(sx * 0.27, 0.03, -0.17), 0.006, k.chrome);
    tube(bars, V(sx * 0.27, 0.01, -0.05), V(sx * 0.33, 0.24, -0.02), 0.006, k.black);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 20), k.black); rim.rotation.x = Math.PI / 2; rim.position.set(sx * 0.34, 0.27, -0.015); rim.rotation.y = sx * 0.25; bars.add(rim);
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20), new THREE.MeshBasicMaterial({ color: 0x8899aa })); m.position.set(sx * 0.34, 0.27, 0.0); m.rotation.y = Math.PI + sx * 0.25; bars.add(m); mirrors.push(m);
  }
  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), id === 'gs150' ? paint : k.chrome);
  hl.rotation.x = -Math.PI / 2; hl.position.set(0, -0.06, -0.28); bars.add(hl);
  const tank = new THREE.Mesh(RB(0.3, 0.12, 0.45, 0.06), paint); tank.position.set(0, -0.16, 0.05); g.add(tank);
  // live speedo / tacho cluster
  const c = cv(256, 128); const cx = c.getContext('2d')!; const tex = toTex(c, { wrap: false });
  const dial = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.075), new THREE.MeshBasicMaterial({ map: tex }));
  dial.position.set(0, 0.075, -0.02); dial.rotation.x = -0.9; bars.add(dial);
  addMesh(bars, RB(0.165, 0.09, 0.03, 0.012), k.black, 0, 0.068, -0.03, false).rotation.x = -0.9;
  const drawDial = (kmh: number, rpm: number, gear: number, fuel: number) => {
    cx.fillStyle = '#05080c'; cx.fillRect(0, 0, 256, 128);
    cx.lineWidth = 9; cx.strokeStyle = '#1b2733'; cx.beginPath(); cx.arc(70, 78, 50, Math.PI * 0.8, Math.PI * 2.2); cx.stroke();
    cx.strokeStyle = rpm > 0.88 ? '#ff3b3b' : '#ffb020'; cx.beginPath(); cx.arc(70, 78, 50, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * Math.max(0.02, rpm))); cx.stroke();
    cx.fillStyle = '#fff'; cx.font = 'bold 34px sans-serif'; cx.textAlign = 'left'; cx.fillText(String(Math.round(kmh)), 128, 70);
    cx.font = 'bold 14px sans-serif'; cx.fillStyle = '#8fb4d8'; cx.fillText('km/h', 130, 90);
    cx.fillStyle = '#ffb020'; cx.font = 'bold 30px sans-serif'; cx.textAlign = 'center'; cx.fillText(kmh < 2 ? 'N' : String(gear), 70, 90);
    cx.fillStyle = fuel < 22 ? '#ff4d4d' : '#35e08a'; cx.fillRect(128, 104, 100 * (fuel / 100), 8); cx.strokeStyle = '#456'; cx.strokeRect(128, 104, 100, 8);
    tex.needsUpdate = true;
  };
  drawDial(0, 0.1, 1, 100);
  g.traverse((o) => { (o as THREE.Mesh).castShadow = false; });
  void patch;
  return { group: g, bars, mirrors, drawDial };
}
