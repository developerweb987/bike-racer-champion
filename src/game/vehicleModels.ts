import * as THREE from 'three';
import { RB, addMesh, tube, buildBike } from './bikeModel';
import { mergeInto } from './merge';
import { blobShadow, std, phys, glowMat, beamTex, glowTex, liveryTexture, signTexture, basic, cardboardTex } from './textures';

export type VehicleKind = 'hatch' | 'sedan' | 'suv' | 'van' | 'bus' | 'rickshaw' | 'loader' | 'bike';

export interface Vehicle {
  kind: VehicleKind; root: THREE.Group;
  w: number; l: number; h: number;
  paint: THREE.MeshStandardMaterial | null;
  head: THREE.MeshStandardMaterial; tail: THREE.MeshStandardMaterial;
  blinkL: THREE.MeshStandardMaterial; blinkR: THREE.MeshStandardMaterial;
  wheels: THREE.Object3D[]; wheelR: number;
  night: THREE.Object3D[]; // objects visible only when headlights on
  speed: [number, number];
  /** contact radius multiplier for fair hitboxes */
  paintColors: string[];
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rubber = () => std({ color: 0x141416, roughness: 0.9 });
const glassMat = () => phys({ color: 0x0c141c, roughness: 0.06, metalness: 0.2, clearcoat: 1, envMapIntensity: 1.4 });
const chrome = () => phys({ color: 0xdfe3e8, metalness: 1, roughness: 0.14 });
const PALETTE = ['#e8e8e8', '#f5f5f5', '#8e1b1b', '#14253f', '#2b2e33', '#a9aeb4', '#c9c2a8', '#1f4d36', '#c47a14', '#2d5fa8'];

interface Ctx { v: Vehicle; g: THREE.Group }

function lights(c: Ctx, hy: number, hx: number, ty: number, tx: number, hs = 0.12) {
  const { v, g } = c;
  for (const sx of [-1, 1]) {
    addMesh(g, RB(hs, hs * 0.7, 0.05, 0.02), v.head, sx * hx, hy, -v.l / 2 - 0.01, false);
    addMesh(g, RB(hs * 0.9, hs * 0.6, 0.05, 0.02), v.tail, sx * tx, ty, v.l / 2 + 0.01, false);
    const bl = sx < 0 ? v.blinkL : v.blinkR;
    addMesh(g, RB(0.07, 0.05, 0.05, 0.015), bl, sx * (hx + 0.12), hy - 0.02, -v.l / 2 - 0.012, false);
    addMesh(g, RB(0.07, 0.05, 0.05, 0.015), bl, sx * (tx + 0.12), ty, v.l / 2 + 0.012, false);
  }
  // night beams (additive quads on the road) + glow halos
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(v.w * 1.1, 10), glowMat(0xfff0cf, 0.38));
  (beam.material as THREE.MeshBasicMaterial).map = beamTex();
  beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.04, -v.l / 2 - 5); beam.renderOrder = 2; g.add(beam); v.night.push(beam);
  for (const sx of [-1, 1]) {
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), glowMat(0xfff0cf, 0.9)); (gl.material as THREE.MeshBasicMaterial).map = glowTex();
    gl.position.set(sx * hx, hy, -v.l / 2 - 0.12); g.add(gl); v.night.push(gl);
    const rg = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), glowMat(0xff2010, 0.9)); (rg.material as THREE.MeshBasicMaterial).map = glowTex();
    rg.position.set(sx * tx, ty, v.l / 2 + 0.12); rg.rotation.y = Math.PI; g.add(rg);
  }
}

function wheelSet(c: Ctx, pts: [number, number][], R: number, width: number) {
  const tire = rubber(); const hub = chrome();
  for (const [x, z] of pts) {
    const w = new THREE.Group(); w.position.set(x, R, z);
    const spin = new THREE.Group(); w.add(spin);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(R, R, width, 18), tire); t.rotation.z = Math.PI / 2; t.castShadow = true; spin.add(t);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.55, R * 0.55, width + 0.01, 10), hub); h.rotation.z = Math.PI / 2; spin.add(h);
    for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(width + 0.015, 0.03, R * 0.9), tire); s.rotation.x = (i / 5) * Math.PI; spin.add(s); }
    c.g.add(w); c.v.wheels.push(spin);
  }
}

function base(kind: VehicleKind, w: number, l: number, h: number, speed: [number, number], paintColors = PALETTE): Ctx {
  const root = new THREE.Group(); const g = new THREE.Group(); root.add(g);
  const mk = (c: number, e: number) => std({ color: 0x220000, emissive: c, emissiveIntensity: e, roughness: 0.3 });
  const v: Vehicle = {
    kind, root, w, l, h, paint: null,
    head: std({ color: 0xffffff, emissive: 0xfff0cc, emissiveIntensity: 0.35, roughness: 0.1 }),
    tail: mk(0xff1208, 0.7), blinkL: mk(0xff9900, 0.0), blinkR: mk(0xff9900, 0.0),
    wheels: [], wheelR: 0.3, night: [], speed, paintColors,
  };
  v.night.forEach(() => 0);
  return { v, g };
}
const finish = (c: Ctx) => {
  c.v.night.forEach((o) => { o.visible = false; });
  // collapse ~70 tiny meshes into a handful of draw calls; wheels and night beams stay separate
  const keepers = [...c.v.wheels, ...c.v.night];
  for (const w of c.v.wheels) mergeInto(w);
  mergeInto(c.v.root, keepers);
  c.v.root.add(blobShadow(c.v.w * 1.55, c.v.l * 1.25)); return c.v;
};
const plate = (c: Ctx, z: number, y: number, rot = 0) => {
  const tex = signTexture(['KAR-' + (100 + Math.floor(Math.random() * 899)), 'BNA-' + (1000 + Math.floor(Math.random() * 8999))][Math.floor(Math.random() * 2)], '#101010', '#f0f0f0', { w: 256, h: 80, border: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.13), basic({ map: tex }));
  m.position.set(0, y, z); m.rotation.y = rot; c.g.add(m);
};

function carBody(kind: 'hatch' | 'sedan' | 'suv' | 'van'): Vehicle {
  const dims = {
    hatch: { w: 1.5, l: 3.5, bodyH: 0.62, cabH: 0.55, cabL: 2.0, cabZ: 0.25, R: 0.27, sp: [17, 24] as [number, number], h: 1.45 },
    sedan: { w: 1.74, l: 4.4, bodyH: 0.66, cabH: 0.5, cabL: 2.2, cabZ: 0.2, R: 0.31, sp: [20, 28] as [number, number], h: 1.45 },
    suv: { w: 1.9, l: 4.7, bodyH: 0.9, cabH: 0.62, cabL: 2.8, cabZ: 0.35, R: 0.38, sp: [22, 30] as [number, number], h: 1.85 },
    van: { w: 1.85, l: 5.2, bodyH: 1.35, cabH: 0.7, cabL: 5.1, cabZ: 0.0, R: 0.33, sp: [15, 20] as [number, number], h: 2.2 },
  }[kind];
  const c = base(kind, dims.w, dims.l, dims.h, dims.sp, kind === 'van' ? ['#f4f4f4', '#ededed', '#d8dde2'] : PALETTE);
  const { v, g } = c; v.wheelR = dims.R;
  const paint = phys({ color: '#cccccc', metalness: 0.55, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
  v.paint = paint;
  const gm = glassMat();
  const by = dims.R + dims.bodyH / 2 - 0.05;
  addMesh(g, RB(dims.w, dims.bodyH, dims.l, 0.12), paint, 0, by, 0);
  if (kind === 'van') {
    addMesh(g, RB(dims.w * 0.98, 0.7, 1.3, 0.1), gm, 0, by + 0.45, -dims.l / 2 + 1.0).rotation.x = 0.0; // windshield cab glass
    addMesh(g, RB(dims.w * 1.0, 0.1, dims.l * 0.98, 0.05), paint, 0, dims.R + dims.bodyH + 0.0, 0.05);
    addMesh(g, RB(0.02, 0.5, 2.8, 0.01), std({ color: 0x1a2a40 }), dims.w / 2 + 0.002, by + 0.1, 0.6, false);
    addMesh(g, RB(0.02, 0.5, 2.8, 0.01), std({ color: 0x1a2a40 }), -dims.w / 2 - 0.002, by + 0.1, 0.6, false);
  } else {
    const cy = dims.R + dims.bodyH + dims.cabH / 2 - 0.12;
    addMesh(g, RB(dims.w * 0.88, dims.cabH, dims.cabL, 0.14), gm, 0, cy, dims.cabZ);
    addMesh(g, RB(dims.w * 0.84, 0.05, dims.cabL * 0.82, 0.02), paint, 0, cy + dims.cabH / 2 + 0.005, dims.cabZ);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      tube(g, V(sx * dims.w * 0.43, cy - dims.cabH / 2, dims.cabZ + sz * (dims.cabL / 2 - 0.1)), V(sx * dims.w * 0.4, cy + dims.cabH / 2, dims.cabZ + sz * (dims.cabL / 2 - 0.35)), 0.03, paint);
    }
    // mirrors
    for (const sx of [-1, 1]) addMesh(g, RB(0.07, 0.07, 0.12, 0.02), paint, sx * (dims.w / 2 + 0.05), dims.R + dims.bodyH + 0.02, dims.cabZ - dims.cabL / 2 + 0.2);
  }
  addMesh(g, RB(dims.w * 0.96, 0.1, 0.12, 0.03), std({ color: 0x1c1c1e, roughness: 0.6 }), 0, dims.R + 0.1, -dims.l / 2 - 0.0); // bumpers
  addMesh(g, RB(dims.w * 0.96, 0.1, 0.12, 0.03), std({ color: 0x1c1c1e, roughness: 0.6 }), 0, dims.R + 0.1, dims.l / 2);
  addMesh(g, RB(dims.w * 0.5, 0.12, 0.03, 0.02), std({ color: 0x15151a, roughness: 0.5, metalness: 0.5 }), 0, dims.R + dims.bodyH * 0.45, -dims.l / 2 - 0.005); // grille
  wheelSet(c, [[-dims.w / 2 + 0.05, -dims.l / 2 + 0.75], [dims.w / 2 - 0.05, -dims.l / 2 + 0.75], [-dims.w / 2 + 0.05, dims.l / 2 - 0.75], [dims.w / 2 - 0.05, dims.l / 2 - 0.75]], dims.R, 0.22);
  lights(c, dims.R + dims.bodyH * 0.62, dims.w * 0.34, dims.R + dims.bodyH * 0.7, dims.w * 0.36, kind === 'suv' ? 0.16 : 0.13);
  plate(c, dims.l / 2 + 0.02, dims.R + 0.28);
  v.root.userData.dims = dims;
  return finish(c);
}

function rickshaw(): Vehicle {
  const c = base('rickshaw', 1.3, 2.7, 1.75, [9, 13], ['#1d7a3c', '#e8b800', '#1d7a3c']);
  const { v, g } = c; v.wheelR = 0.22;
  const green = phys({ color: '#1d7a3c', metalness: 0.3, roughness: 0.45, clearcoat: 0.8 }); v.paint = green;
  const yellow = std({ color: 0xe8b800, roughness: 0.5 });
  const black = std({ color: 0x15151a, roughness: 0.8 });
  addMesh(g, RB(1.15, 0.55, 1.5, 0.12), green, 0, 0.62, 0.45); // passenger tub
  addMesh(g, RB(1.18, 0.07, 1.55, 0.03), yellow, 0, 0.92, 0.45);
  const nose = addMesh(g, RB(0.7, 0.8, 0.7, 0.18), green, 0, 0.7, -0.95); nose.scale.set(1, 1, 1);
  addMesh(g, RB(0.62, 0.3, 0.05, 0.02), glassMat(), 0, 1.25, -0.75).rotation.x = -0.15; // windscreen
  // roof (curved)
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.9, 14, 1, false, -Math.PI / 2, Math.PI), black);
  roof.rotation.z = 0; roof.rotation.x = Math.PI / 2; roof.scale.set(1, 1, 0.35); roof.position.set(0, 1.55, 0.2); roof.castShadow = true; g.add(roof);
  const roofCover = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 1.95, 14, 1, false, -Math.PI / 2, Math.PI), std({ color: 0x0d0d10, roughness: 0.7 }));
  roofCover.rotation.x = Math.PI / 2; roofCover.rotation.y = 0; roofCover.scale.set(1, 1, 0.34); roofCover.position.set(0, 1.56, 0.2); g.add(roofCover);
  for (const sx of [-1, 1]) { tube(g, V(sx * 0.58, 0.95, -0.55), V(sx * 0.58, 1.55, -0.45), 0.025, yellow); tube(g, V(sx * 0.58, 0.95, 1.0), V(sx * 0.58, 1.55, 1.0), 0.025, yellow); }
  addMesh(g, RB(1.0, 0.1, 0.5, 0.03), black, 0, 0.95, 0.3); // seat
  addMesh(g, RB(1.2, 0.18, 0.12, 0.04), yellow, 0, 0.55, 1.2); // rear bumper strip
  tube(g, V(-0.35, 1.05, -0.95), V(0.35, 1.05, -0.95), 0.015, chrome());
  wheelSet(c, [[0, -1.1], [-0.6, 1.0], [0.6, 1.0]], 0.22, 0.12);
  // lights
  addMesh(g, RB(0.18, 0.1, 0.05, 0.02), v.head, 0, 0.82, -1.31, false);
  for (const sx of [-1, 1]) {
    addMesh(g, RB(0.1, 0.06, 0.05, 0.02), v.tail, sx * 0.5, 0.65, 1.22, false);
    addMesh(g, RB(0.06, 0.05, 0.05, 0.015), sx < 0 ? v.blinkL : v.blinkR, sx * 0.42, 0.82, -1.28, false);
    addMesh(g, RB(0.06, 0.05, 0.05, 0.015), sx < 0 ? v.blinkL : v.blinkR, sx * 0.58, 0.7, 1.22, false);
  }
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 8), glowMat(0xfff0cf, 0.32)); (beam.material as THREE.MeshBasicMaterial).map = beamTex();
  beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.04, -5.3); g.add(beam); v.night.push(beam);
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), glowMat(0xfff0cf, 0.9)); (gl.material as THREE.MeshBasicMaterial).map = glowTex(); gl.position.set(0, 0.82, -1.4); g.add(gl); v.night.push(gl);
  // little festive LED strip
  addMesh(g, RB(1.1, 0.04, 0.04, 0.01), std({ color: 0xffffff, emissive: 0xff4aa0, emissiveIntensity: 0.9 }), 0, 0.92, -0.9, false);
  plate(c, 1.23, 0.45, 0);
  return finish(c);
}

function bus(): Vehicle {
  const c = base('bus', 2.4, 9.2, 3.5, [13, 18], ['#d6392b', '#1f6bb5', '#2a9d4b', '#e8b800', '#8a2be2']);
  const { v, g } = c; v.wheelR = 0.5;
  const col = ['#d6392b', '#1f6bb5', '#2a9d4b', '#e8b800'][Math.floor(Math.random() * 4)];
  const livery = liveryTexture(col, ['#ffffff', '#e8b800', '#1b1b1b'], true);
  const sideMat = std({ map: livery, roughness: 0.5, metalness: 0.2 });
  const plain = std({ color: col, roughness: 0.5, metalness: 0.2 }); v.paint = plain;
  const mats = [sideMat, sideMat, plain, std({ color: 0x222222 }), plain, plain];
  const bodyM = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 9.2), mats); bodyM.position.y = 1.7; bodyM.castShadow = true; bodyM.receiveShadow = true; g.add(bodyM);
  addMesh(g, RB(2.2, 1.0, 0.08, 0.04), glassMat(), 0, 2.15, -4.62); // windscreen
  addMesh(g, RB(0.7, 0.25, 0.05, 0.02), signTexture ? std({ map: signTexture('KARACHI  ★  SADDAR', '#ffcc33', '#111', { w: 512, h: 128, border: false }), emissive: 0xffaa00, emissiveMap: signTexture('KARACHI  ★  SADDAR', '#ffcc33', '#111', { w: 512, h: 128, border: false }), emissiveIntensity: 0.5 }) : plain, 0, 3.0, -4.64, false);
  // roof rack with luggage
  for (const sx of [-1, 1]) tube(g, V(sx * 1.1, 2.95, -3.6), V(sx * 1.1, 2.95, 3.4), 0.03, std({ color: 0x333333 }));
  for (let i = 0; i < 6; i++) tube(g, V(-1.1, 2.95, -3.6 + i * 1.4), V(1.1, 2.95, -3.6 + i * 1.4), 0.025, std({ color: 0x333333 }));
  for (let i = 0; i < 5; i++) addMesh(g, RB(0.7 + Math.random() * 0.5, 0.4 + Math.random() * 0.4, 0.8 + Math.random() * 0.7, 0.05), std({ color: new THREE.Color().setHSL(Math.random(), 0.5, 0.45), roughness: 0.9 }), (Math.random() - 0.5) * 0.9, 3.2, -3 + i * 1.5);
  addMesh(g, RB(2.45, 0.2, 0.3, 0.06), std({ color: 0x1c1c1c }), 0, 0.55, -4.65); addMesh(g, RB(2.45, 0.2, 0.3, 0.06), std({ color: 0x1c1c1c }), 0, 0.55, 4.65);
  wheelSet(c, [[-1.1, -3.1], [1.1, -3.1], [-1.1, 2.9], [1.1, 2.9]], 0.5, 0.3);
  lights(c, 0.85, 0.85, 1.0, 0.95, 0.2);
  plate(c, 4.63, 0.62);
  return finish(c);
}

function loader(): Vehicle {
  const c = base('loader', 2.3, 7.0, 3.2, [10, 14], ['#2a7a9a', '#c8431f', '#e8b800']);
  const { v, g } = c; v.wheelR = 0.5;
  const col = ['#2a7a9a', '#c8431f', '#2e8b57', '#d9a300'][Math.floor(Math.random() * 4)];
  const paint = phys({ color: col, metalness: 0.4, roughness: 0.45, clearcoat: 0.6 }); v.paint = paint;
  const wood = std({ color: 0x8a5a2b, roughness: 0.9 });
  addMesh(g, RB(2.2, 1.9, 1.9, 0.14), paint, 0, 1.75, -2.6); // cab
  addMesh(g, RB(2.0, 0.8, 0.08, 0.04), glassMat(), 0, 2.2, -3.57);
  addMesh(g, RB(2.3, 0.35, 5.0, 0.04), std({ color: 0x222222 }), 0, 0.85, 1.1); // chassis
  // deck + walls
  addMesh(g, RB(2.3, 0.12, 4.6, 0.02), wood, 0, 1.12, 1.1);
  for (const sx of [-1, 1]) { addMesh(g, RB(0.1, 0.95, 4.6, 0.03), paint, sx * 1.12, 1.62, 1.1); }
  addMesh(g, RB(2.3, 0.95, 0.1, 0.03), paint, 0, 1.62, 3.42);
  // artwork back board
  const bk = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.8), basic({ map: liveryTexture(col, ['#fff', '#e8b800', '#d33'], false) })); bk.position.set(0, 1.65, 3.48); bk.rotation.y = 0; g.add(bk);
  // cargo sacks
  for (let i = 0; i < 6; i++) addMesh(g, RB(0.8, 0.5, 0.6, 0.15), std({ color: new THREE.Color().setHSL(0.1 + Math.random() * 0.05, 0.3, 0.6), roughness: 1 }), (i % 2 - 0.5) * 0.9, 2.3 + Math.floor(i / 4) * 0.45, -0.1 + (i >> 1) * 1.1);
  // front grille etc.
  addMesh(g, RB(1.2, 0.5, 0.06, 0.03), chrome(), 0, 1.15, -3.56);
  addMesh(g, RB(2.2, 0.2, 0.2, 0.05), std({ color: 0x1a1a1a }), 0, 0.5, -3.65);
  wheelSet(c, [[-1.05, -2.4], [1.05, -2.4], [-1.05, 2.0], [1.05, 2.0], [-1.05, 3.0], [1.05, 3.0]], 0.5, 0.32);
  lights(c, 1.1, 0.8, 1.15, 0.9, 0.17);
  plate(c, 3.45, 0.9);
  return finish(c);
}

function bikeTraffic(): Vehicle {
  const id = Math.random() < 0.6 ? 'cd70' : 'cg125';
  const col = ['#c8141c', '#0d0d10', '#10246b', '#6b6f76'][Math.floor(Math.random() * 4)];
  const rig = buildBike(id, col, true, ['#2a6bd4', '#d44a2a', '#2aa84a', '#d4c32a'][Math.floor(Math.random() * 4)]);
  const c = base('bike', 0.7, 2.0, 1.55, [11, 17], []);
  c.v.paint = rig.paint; c.v.head = rig.head; c.v.tail = rig.tail; c.v.wheelR = rig.R;
  c.g.add(rig.root);
  c.v.wheels.push(rig.fw, rig.rw);
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 7), glowMat(0xfff0cf, 0.3)); (beam.material as THREE.MeshBasicMaterial).map = beamTex();
  beam.rotation.x = -Math.PI / 2; beam.position.set(0, 0.04, -4.5); c.g.add(beam); c.v.night.push(beam);
  return finish(c);
}

export function buildVehicle(kind: VehicleKind): Vehicle {
  switch (kind) {
    case 'rickshaw': return rickshaw();
    case 'bus': return bus();
    case 'loader': return loader();
    case 'bike': return bikeTraffic();
    default: return carBody(kind);
  }
}

/* ---------------------------------------------------------------- POLICE DALA */
export interface PoliceRig { root: THREE.Group; red: THREE.MeshStandardMaterial; blue: THREE.MeshStandardMaterial; redGlow: THREE.Mesh; blueGlow: THREE.Mesh; light: THREE.PointLight; wheels: THREE.Object3D[]; w: number; l: number }
export function buildPolice(withLight: boolean): PoliceRig {
  const root = new THREE.Group(); const g = new THREE.Group(); root.add(g);
  const white = phys({ color: '#e9ecef', metalness: 0.3, roughness: 0.35, clearcoat: 1 });
  const green = std({ color: 0x0f3f78, roughness: 0.5 });
  const gm = glassMat();
  const dark = std({ color: 0x18181b, roughness: 0.7 });
  const red = std({ color: 0x300000, emissive: 0xff0010, emissiveIntensity: 2, roughness: 0.3 });
  const blue = std({ color: 0x000030, emissive: 0x1030ff, emissiveIntensity: 0.2, roughness: 0.3 });
  const w = 2.0, l = 5.4, R = 0.42;
  addMesh(g, RB(w, 0.8, 2.0, 0.12), white, 0, 0.95, -1.7); // hood + front
  addMesh(g, RB(w, 1.0, 1.9, 0.14), white, 0, 1.45, -0.1); // double cab
  addMesh(g, RB(w * 0.96, 0.62, 1.8, 0.1), gm, 0, 1.55, -0.1);
  addMesh(g, RB(w * 0.92, 0.06, 1.7, 0.02), white, 0, 1.99, -0.1);
  addMesh(g, RB(w, 0.5, 2.0, 0.05), white, 0, 1.15, 1.9); // bed
  for (const sx of [-1, 1]) addMesh(g, RB(0.08, 0.5, 1.9, 0.03), white, sx * 0.96, 1.55, 1.9);
  addMesh(g, RB(w, 0.5, 0.08, 0.03), white, 0, 1.55, 2.86);
  // roll bar + officers
  for (const sx of [-1, 1]) tube(g, V(sx * 0.85, 1.4, 1.1), V(sx * 0.85, 2.3, 1.1), 0.04, dark);
  tube(g, V(-0.85, 2.3, 1.1), V(0.85, 2.3, 1.1), 0.04, dark);
  for (const sx of [-1, 1]) { addMesh(g, new THREE.SphereGeometry(0.15, 10, 8), std({ color: 0x1a3a1a }), sx * 0.45, 2.0, 1.6); addMesh(g, new THREE.CapsuleGeometry(0.17, 0.35, 4, 8), std({ color: 0x3a4a2a }), sx * 0.45, 1.65, 1.6); }
  // livery band + text
  const band = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.4), basic({ map: signTexture('SINDH POLICE', '#ffffff', '#0f3f78', { w: 1024, h: 128, border: false, sub: undefined }) }));
  for (const sx of [-1, 1]) { const b = band.clone(); b.position.set(sx * 1.012, 1.2, 0.5); b.rotation.y = sx * Math.PI / 2; g.add(b); }
  addMesh(g, RB(w * 1.02, 0.12, 1.0, 0.03), green, 0, 0.7, -1.7, false);
  // lightbar
  addMesh(g, RB(1.5, 0.08, 0.35, 0.03), dark, 0, 2.08, -0.5);
  addMesh(g, RB(0.7, 0.14, 0.3, 0.05), red, -0.37, 2.17, -0.5, false);
  addMesh(g, RB(0.7, 0.14, 0.3, 0.05), blue, 0.37, 2.17, -0.5, false);
  // bull bar, lights
  addMesh(g, RB(w * 0.9, 0.4, 0.1, 0.03), chrome(), 0, 0.7, -2.75);
  for (const sx of [-1, 1]) addMesh(g, RB(0.3, 0.16, 0.06, 0.03), std({ color: 0xffffff, emissive: 0xfff2cc, emissiveIntensity: 0.8 }), sx * 0.7, 1.05, -2.72, false);
  for (const sx of [-1, 1]) addMesh(g, RB(0.22, 0.14, 0.05, 0.02), std({ color: 0x300000, emissive: 0xff1208, emissiveIntensity: 0.8 }), sx * 0.82, 1.1, 2.88, false);
  for (const sx of [-1, 1]) for (const sz of [-1.6, 1.6]) {
    const wh = new THREE.Group(); wh.position.set(sx * 0.95, R, sz + 0.2);
    const sp = new THREE.Group(); wh.add(sp);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.3, 18), rubber()); t.rotation.z = Math.PI / 2; t.castShadow = true; sp.add(t);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.55, R * 0.55, 0.31, 10), chrome()); h.rotation.z = Math.PI / 2; sp.add(h);
    g.add(wh);
  }
  const wheels: THREE.Object3D[] = [];
  g.children.forEach((c) => { if (c.position.y === R) wheels.push(c.children[0]); });
  const mkGlow = (col: number, x: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), glowMat(col, 0.85)); (m.material as THREE.MeshBasicMaterial).map = glowTex();
    m.position.set(x, 2.25, -0.5); g.add(m); return m;
  };
  const redGlow = mkGlow(0xff1020, -0.37), blueGlow = mkGlow(0x2040ff, 0.37);
  const light = new THREE.PointLight(0xff0010, 0, 22, 1.6); light.position.set(0, 2.5, -0.5); light.visible = withLight; g.add(light);
  void basic; for (const w2 of wheels) mergeInto(w2); mergeInto(root, [...wheels, redGlow, blueGlow, light]);
  root.add(blobShadow(w * 1.55, l * 1.25));
  return { root, red, blue, redGlow, blueGlow, light, wheels, w, l };
}

export function buildBox(kind: 'box' | 'fake' = 'box') {
  const g = new THREE.Group();
  const m = new THREE.Mesh(RB(0.95, 0.8, 0.95, 0.03, 2), std({ map: cardboardTex(), roughness: 0.95 }));
  m.position.y = 0.45; m.castShadow = true; g.add(m);
  g.userData.kind = kind;
  return { group: g, mesh: m };
}
