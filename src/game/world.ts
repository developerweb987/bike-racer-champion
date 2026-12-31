import * as THREE from 'three';
import type { TrackId, Quality } from '../types';
import { TRACKS } from '../data/tracks';
import { assetTexture } from './assets';
import type { EnvCfg } from './environment';
import {
  std, roadTextures, groundTex, concreteTex, ROAD_TILE_L, ROAD_TILE_W, signTexture, glowMat, glowTex, basic,
  type FacadeKind, SHOP_VARIANTS,
} from './textures';
import {
  makeBuilding, shopMaterial, buildingGeo, buildingMaterials, setWindowGlow, buildLamp, setLampPower, setLampEmissive, buildPalm, buildGantry, setGantryText,
  buildFlyover, buildPedBridge, buildArch, buildStation, buildNeonBoard, buildAirplane, buildTerminal, skylineTexture,
  type Lamp, type LampStyle, type Gantry, type Station, type Plane,
} from './propModels';

export const SEG_LEN = ROAD_TILE_L;

interface Style {
  kinds: FacadeKind[]; w: number[]; h: number[]; setback: [number, number]; skip: number; lamp: LampStyle;
  palm: number; ground: string; boards: boolean; wires: boolean; guide: boolean; sidewalk: string;
}
const STYLE: Record<TrackId, Style> = {
  sef: { kinds: ['glass', 'concrete', 'glass', 'concrete'], w: [14, 18, 22], h: [18, 26, 38, 54, 70], setback: [3, 9], skip: 0.1, lamp: 'led', palm: 0.85, ground: '#6d6a5c', boards: false, wires: false, guide: false, sidewalk: '#8f8c84' },
  dha: { kinds: ['villa', 'villa', 'glass', 'villa'], w: [14, 18, 22], h: [9, 12, 16, 28, 38], setback: [7, 14], skip: 0.08, lamp: 'tall', palm: 1, ground: '#a99a74', boards: false, wires: false, guide: false, sidewalk: '#b9b3a2' },
  airport: { kinds: ['concrete', 'glass', 'concrete'], w: [18, 22, 26], h: [8, 12, 16, 22], setback: [18, 30], skip: 0.25, lamp: 'airport', palm: 0.35, ground: '#454644', boards: false, wires: false, guide: true, sidewalk: '#77777a' },
  saddar: { kinds: ['old', 'old', 'old'], w: [12, 14, 16], h: [14, 17, 20, 24], setback: [0, 1.2], skip: 0, lamp: 'sodium', palm: 0, ground: '#55504a', boards: true, wires: true, guide: false, sidewalk: '#7d776c' },
};

const SHOPS = [
  ['HOTEL  KARACHI', '#ff4d6d'], ['MOBILE  MARKET', '#35d0ff'], ['BIRYANI  CENTER', '#ffb020'], ['چائے خانہ', '#6bff8a'],
  ['TAILORS  &  CLOTH', '#ff7bf0'], ['ہوٹل ریاض', '#ffd23f'], ['ELECTRONICS', '#4de1ff'], ['CHAI  PARATHA', '#ff8a3d'], ['موبائل مارکیٹ', '#ff4d6d'], ['SADDAR  PHARMACY', '#7dff6b'],
] as const;
const BANNERS = ['EID  MUBARAK', 'MEGA  SALE  50%', 'عید مبارک', 'WELCOME  TO  SADDAR', 'DISCOUNT  BAZAAR'];

interface Seg {
  n: number; group: THREE.Group; road: THREE.Mesh; ground: THREE.Mesh; walkL: THREE.Mesh; walkR: THREE.Mesh;
  bld: THREE.Mesh[]; boards: THREE.Mesh[]; lamps: Lamp[]; palms: THREE.Group[]; wire: THREE.Mesh; banner: THREE.Mesh; guide: THREE.InstancedMesh;
  mods: THREE.Group[]; challan: Gantry | null; station: { side: 1 | -1; mod: Station } | null; challanDone: boolean; info: Gantry | null;
  stationSide: 0 | 1 | -1; hasChallan: boolean; lanesActive: boolean[]; sc: number;
}

const CURB_GEO = new THREE.BoxGeometry(0.36, 0.26, SEG_LEN);
export class World {
  root = new THREE.Group();
  segs: Seg[] = [];
  N = 13;
  track: TrackId = 'sef';
  style: Style = STYLE.sef;
  twoWay = false; wet = false;
  cfg!: EnvCfg;
  quality: Quality = 'medium';
  private roadMats: Record<string, THREE.MeshStandardMaterial> = {};
  private groundMat: THREE.MeshStandardMaterial;
  private walkMat: THREE.MeshStandardMaterial;
  private curbMat: THREE.MeshStandardMaterial;
  private guideMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private boardMats: THREE.MeshStandardMaterial[] = [];
  private bannerMats: THREE.MeshStandardMaterial[] = [];
  private pools: Record<string, { free: THREE.Group[]; make: () => THREE.Group }> = {};
  private gantries: Gantry[] = [];
  private stations: Station[] = [];
  private flyovers: THREE.Group[] = [];
  private peds: THREE.Group[] = [];
  private arch: THREE.Group[] = [];
  private modOwner = new Map<THREE.Group, Seg>();
  private backdrop: THREE.Mesh;
  private terminal: THREE.Group;
  private planeRig: Plane;
  private planeT = 0;
  private clock = 0;
  private wireMat = std({ color: 0x151515, roughness: 0.9 });

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.groundMat = std({ map: groundTex('#6d6a5c'), roughness: 1 });
    this.walkMat = std({ map: assetTexture('pavement.jpg', { repeat: [1.8, 16] }) ?? concreteTex(), color: 0xb5b0a4, roughness: 0.95 });
    this.curbMat = std({ map: assetTexture('concrete.jpg', { repeat: [0.2, 16] }) ?? concreteTex(), color: 0xd4d0c4, roughness: 0.9 });
    this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(900, 140), new THREE.MeshBasicMaterial({ map: skylineTexture(), transparent: true, fog: true, depthWrite: false }));
    this.backdrop.position.set(0, 55, -470); this.backdrop.frustumCulled = false; scene.add(this.backdrop);
    this.terminal = buildTerminal(); this.terminal.position.set(70, 0, -430); this.terminal.visible = false; scene.add(this.terminal);
    this.planeRig = buildAirplane(); this.planeRig.group.visible = false; scene.add(this.planeRig.group);
    // module pools
    for (let i = 0; i < 3; i++) {
      const gi = buildGantry('info'); this.gantries.push(gi);
      const gc = buildGantry('challan'); this.gantries.push(gc);
      this.flyovers.push(buildFlyover()); this.peds.push(buildPedBridge()); this.arch.push(buildArch());
    }
    this.stations.push(buildStation(1), buildStation(-1), buildStation(1), buildStation(-1));
    for (const o of [...this.gantries.map((g) => g.group), ...this.flyovers, ...this.peds, ...this.arch, ...this.stations.map((s) => s.group)]) { o.visible = false; this.root.add(o); }
    SHOPS.forEach(([t, c]) => this.boardMats.push(buildNeonBoard(t, c)));
    BANNERS.forEach((t) => { const tex = signTexture(t, '#ffffff', ['#c41e3a', '#1e5bc4', '#2a8a3a', '#b8860b', '#6a1b9a'][Math.floor(Math.random() * 5)], { w: 512, h: 140, border: false }); this.bannerMats.push(std({ map: tex, roughness: 0.9, side: THREE.DoubleSide })); });
  }

  setQuality(q: Quality) { this.quality = q; }

  private buildSegments() {
    for (const s of this.segs) {
      this.root.remove(s.group);
      s.road.geometry.dispose(); s.ground.geometry.dispose(); s.walkL.geometry.dispose(); s.guide.geometry.dispose(); s.guide.dispose();
      for (const l of s.lamps) l.group.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); });
      for (const b of s.boards) b.geometry.dispose();
      s.wire.geometry.dispose(); s.banner.geometry.dispose();
    }
    this.segs = [];
    const N = this.N;
    for (let i = 0; i < N; i++) {
      const g = new THREE.Group(); this.root.add(g);
      const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_TILE_W, SEG_LEN), this.roadMats[this.twoWay ? 'two' : 'one']);
      road.rotation.x = -Math.PI / 2; road.receiveShadow = true; g.add(road);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, SEG_LEN), this.groundMat); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06; g.add(ground);
      const walkL = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.2, SEG_LEN), this.walkMat); walkL.position.set(-13.25, 0.04, 0); g.add(walkL);
      const walkR = walkL.clone(); walkR.position.x = 13.25; g.add(walkR);
      // crisp raised kerb stones along both road edges
      for (const sx of [-1, 1]) { const kb = new THREE.Mesh(CURB_GEO, this.curbMat); kb.position.set(sx * 11.12, 0.07, 0); g.add(kb); }
      const bld: THREE.Mesh[] = [], boards: THREE.Mesh[] = [];
      for (let k = 0; k < 4; k++) {
        const b = makeBuilding('concrete', 0, 14, 20, 18); g.add(b); bld.push(b);
        const bd = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.0), this.boardMats[0]); bd.visible = false; g.add(bd); boards.push(bd);
      }
      const lamps: Lamp[] = []; const palms: THREE.Group[] = [];
      const wire = new THREE.Mesh(new THREE.BoxGeometry(26, 0.04, 0.04), this.wireMat); wire.visible = false; g.add(wire);
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.3), this.bannerMats[0]); banner.visible = false; g.add(banner);
      const guide = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.1, 0.6), this.guideMat, 16); guide.visible = false; guide.frustumCulled = false; g.add(guide);
      this.segs.push({
        n: i, group: g, road, ground, walkL, walkR, bld, boards, lamps, palms, wire, banner, guide, mods: [], challan: null, station: null, info: null,
        challanDone: false, stationSide: 0, hasChallan: false, lanesActive: [false, false, false, false], sc: 0,
      });
    }
  }

  setTrack(track: TrackId, twoWay: boolean, cfg: EnvCfg, wet: boolean, quality: Quality, startDist: number) {
    this.track = track; this.twoWay = twoWay; this.cfg = cfg; this.wet = wet; this.quality = quality;
    this.style = STYLE[track];
    this.N = quality === 'low' ? 9 : quality === 'medium' ? 11 : quality === 'high' ? 13 : 15;
    // road materials
    for (const k of ['one', 'two'] as const) {
      const t = roadTextures(k === 'two', wet);
      const m = this.roadMats[k] ?? (this.roadMats[k] = std({ roughness: 1 }));
      m.map = t.map; m.roughnessMap = t.rough; m.normalMap = t.normal; m.normalScale.set(0.12, 0.12); m.roughness = 1;
      m.metalness = wet ? 0.2 : 0; m.envMapIntensity = wet ? 1.7 : 0.16; m.needsUpdate = true;
    }
    this.groundMat.map = groundTex(this.style.ground); this.groundMat.needsUpdate = true;
    this.walkMat.color.set(this.style.sidewalk); if (this.walkMat.map?.image) this.walkMat.color.lerp(new THREE.Color(0xffffff), 0.55);
    this.buildSegments();
    // clear module claims
    this.modOwner.clear();
    for (const o of [...this.gantries.map((g) => g.group), ...this.flyovers, ...this.peds, ...this.arch, ...this.stations.map((s) => s.group)]) { o.visible = false; o.parent?.remove(o); this.root.add(o); }
    const first = Math.floor(startDist / SEG_LEN) - 2;
    this.segs.forEach((s, i) => { s.n = first + i; this.dress(s); });
    this.applyEnv(cfg, wet);
    this.terminal.visible = track === 'airport';
    this.planeRig.group.visible = track === 'airport';
    this.planeT = 0;
    this.backdrop.visible = track !== 'airport' || true;
  }

  applyEnv(cfg: EnvCfg, wet: boolean) {
    this.cfg = cfg; this.wet = wet;
    setWindowGlow(cfg.windows);
    setLampEmissive(cfg.lamps);
    for (const s of this.segs) for (const l of s.lamps) setLampPower(l, cfg.lamps, wet);
    const lowQ = this.quality === 'low';
    if (lowQ) for (const s of this.segs) for (const l of s.lamps) l.pool.visible = false;
    for (const m of this.boardMats) m.emissiveIntensity = 0.5 + cfg.lamps * 1.8;
    this.guideMat.color.setScalar(0.25 + cfg.lamps * 2.0);
    for (const s of this.gantries) s.group.traverse(() => 0);
    for (const st of this.stations) st.underMat.emissiveIntensity = 0.5 + cfg.lamps * 1.5;
    (this.backdrop.material as THREE.MeshBasicMaterial).color.setScalar(cfg.lamps > 0.4 ? 1 : 0.55);
    // roads
    for (const k of ['one', 'two'] as const) {
      const t = roadTextures(k === 'two', wet); const m = this.roadMats[k];
      m.map = t.map; m.roughnessMap = t.rough; m.normalMap = t.normal; m.normalScale.set(wet ? 0.06 : 0.12, wet ? 0.06 : 0.12); m.metalness = wet ? 0.2 : 0.0; m.envMapIntensity = wet ? 1.7 : 0.16; m.roughness = wet ? 0.85 : 1.0; m.needsUpdate = true;
    }
  }

  private release(seg: Seg) {
    for (const m of seg.mods) { m.visible = false; seg.group.remove(m); this.root.add(m); this.modOwner.delete(m); }
    seg.mods = []; seg.challan = null; seg.info = null; seg.station = null; seg.stationSide = 0; seg.hasChallan = false;
  }
  private claim<T extends THREE.Group>(seg: Seg, list: T[]): T | null {
    const m = list.find((x) => !this.modOwner.has(x)); if (!m) return null;
    this.modOwner.set(m, seg); this.root.remove(m); seg.group.add(m); m.position.set(0, 0, 0); m.visible = true; seg.mods.push(m); return m;
  }

  /** Re-randomise segment content for absolute index n */
  private dress(seg: Seg) {
    const st = this.style; const n = seg.n; seg.sc = n * SEG_LEN + SEG_LEN / 2;
    this.release(seg);
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    // buildings: [L0, L1, R0, R1]
    for (let k = 0; k < 4; k++) {
      const side = k < 2 ? -1 : 1, b = seg.bld[k];
      const kind = pick(st.kinds), variant = Math.floor(Math.random() * 4);
      const w = pick(st.w), h = pick(st.h) + (Math.random() < 0.3 ? 4 : 0), d = 18;
      const mats = buildingMaterials(kind, variant);
      b.geometry = buildingGeo(w, h, d); b.material = [shopMaterial(Math.floor(Math.random() * SHOP_VARIANTS)), mats[0], mats[1]];
      const sb = rnd(st.setback[0], st.setback[1]);
      b.position.set(side * (15.6 + sb + w / 2), h / 2, (k % 2 ? 1 : -1) * 10);
      b.visible = Math.random() >= st.skip;
      b.rotation.y = 0;
      const bd = seg.boards[k];
      if (st.boards && b.visible && this.quality !== 'low') {
        bd.visible = true; bd.material = pick(this.boardMats);
        bd.position.set(side * (15.6 + sb - 0.05), rnd(3.2, 5.0), b.position.z + rnd(-3, 3));
        bd.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; bd.scale.set(rnd(0.8, 1.3), rnd(0.9, 1.3), 1);
      } else bd.visible = false;
    }
    // lamps (1 per side)
    while (seg.lamps.length < 2) { const l = buildLamp(st.lamp); seg.group.add(l.group); seg.lamps.push(l); }
    if (seg.lamps[0].style !== st.lamp) {
      for (const l of seg.lamps) seg.group.remove(l.group);
      seg.lamps = [buildLamp(st.lamp), buildLamp(st.lamp)]; seg.lamps.forEach((l) => seg.group.add(l.group));
    }
    seg.lamps[0].group.visible = true; seg.lamps[1].group.visible = true;
    seg.lamps[0].group.position.set(-11.7, 0, -10); seg.lamps[0].group.scale.x = -1;
    seg.lamps[1].group.position.set(11.7, 0, 10);
    for (const l of seg.lamps) setLampPower(l, this.cfg?.lamps ?? 0, this.wet);
    // palms
    for (const p of seg.palms) seg.group.remove(p);
    seg.palms = [];
    if (this.quality !== 'low') {
      for (const side of [-1, 1]) if (Math.random() < st.palm) {
        const p = buildPalm(rnd(0.9, 1.25)); p.position.set(side * rnd(12.0, 12.9), 0.1, rnd(-4, 4) + (side < 0 ? 10 : -10)); p.rotation.y = Math.random() * 6;
        seg.group.add(p); seg.palms.push(p);
      }
    }
    // saddar wires + banners
    seg.wire.visible = st.wires; seg.banner.visible = false;
    if (st.wires) {
      seg.wire.position.set(0, rnd(7.2, 8.8), rnd(-14, 14)); seg.wire.rotation.z = rnd(-0.03, 0.03);
      if (Math.random() < 0.5) { seg.banner.visible = true; seg.banner.material = pick(this.bannerMats); seg.banner.position.set(rnd(-3, 3), seg.wire.position.y - 0.9, seg.wire.position.z + 0.1); }
    }
    // airport guide lights
    seg.guide.visible = st.guide;
    if (st.guide) {
      const m = new THREE.Matrix4(); const c = new THREE.Color(); let i = 0;
      for (const side of [-1, 1]) for (let z = -15; z <= 15; z += 10) {
        m.makeTranslation(side * 7.45, 0.05, z); seg.guide.setMatrixAt(i, m); seg.guide.setColorAt(i++, c.setRGB(0.25, 0.55, 1.0));
        m.makeTranslation(side * 10.6, 0.05, z + 5); seg.guide.setMatrixAt(i, m); seg.guide.setColorAt(i++, c.setRGB(1, 1, 1));
      }
      seg.guide.instanceMatrix.needsUpdate = true; if (seg.guide.instanceColor) seg.guide.instanceColor.needsUpdate = true;
    }
    // road material
    seg.road.material = this.roadMats[this.twoWay ? 'two' : 'one'];

    // ---- special modules (deterministic from absolute index) ----
    const track = this.track;
    const stationHere = n > 10 && n % 29 === 14;
    const challanHere = !stationHere && n > 8 && n % 17 === 9;
    const overHere = !stationHere && !challanHere && n % 11 === 5 && track !== 'saddar';
    const infoHere = !stationHere && !challanHere && !overHere && n % 13 === 3 && track !== 'saddar';
    const archHere = track === 'saddar' && !stationHere && !challanHere && n % 6 === 2;
    seg.challanDone = false; seg.hasChallan = false;
    if (stationHere) {
      const side: 1 | -1 = (Math.floor(n / 29) % 2 ? 1 : -1);
      const mod = this.stations.find((s) => !this.modOwner.has(s.group) && (side === 1 ? this.stations.indexOf(s) % 2 === 0 : this.stations.indexOf(s) % 2 === 1));
      if (mod) {
        this.modOwner.set(mod.group, seg); this.root.remove(mod.group); seg.group.add(mod.group); mod.group.position.set(0, 0, 0); mod.group.visible = true; seg.mods.push(mod.group);
        seg.station = { side, mod }; seg.stationSide = side;
        // clear lamps / palms / buildings on that side
        const sideIdx = side < 0 ? 0 : 1;
        seg.lamps[sideIdx].group.visible = false;
        for (const p of seg.palms) if (Math.sign(p.position.x) === side) p.visible = false;
        for (let k = 0; k < 4; k++) if ((k < 2 ? -1 : 1) === side) { seg.bld[k].position.x = side * (30 + (seg.bld[k].geometry.userData.w as number) / 2); seg.boards[k].visible = false; }
      }
    }
    if (challanHere) {
      const gt = this.claim(seg, this.gantries.filter((x) => x.kind === 'challan').map((x) => x.group));
      if (gt) {
        const G = this.gantries.find((x) => x.group === gt)!;
        seg.challan = G; seg.hasChallan = true;
        const count = Math.random() < 0.45 ? 2 : 1;
        const act = [false, false, false, false];
        while (act.filter(Boolean).length < count) act[Math.floor(Math.random() * 4)] = true;
        seg.lanesActive = act; G.active = act;
        G.cams.forEach((c, i) => { c.lens.emissive.set(act[i] ? 0xff2200 : 0x00ff66); });
      }
    }
    if (infoHere) {
      const gt = this.claim(seg, this.gantries.filter((x) => x.kind === 'info').map((x) => x.group));
      if (gt) { const G = this.gantries.find((x) => x.group === gt)!; seg.info = G; const t = TRACKS[track].gantry; setGantryText(G, pick(t), pick(t)); }
    }
    if (overHere) {
      const list = track === 'sef' ? (Math.random() < 0.5 ? this.flyovers : this.peds) : track === 'airport' ? this.flyovers : this.peds;
      this.claim(seg, list);
    }
    if (archHere) { const a = this.claim(seg, this.arch); if (a) a.position.z = 0; }
  }

  update(dist: number, dt: number, camX: number) {
    this.clock += dt;
    for (const s of this.segs) {
      let z = dist - s.sc;
      if (z > SEG_LEN * 1.1) {
        // recycle to far end
        const maxN = this.segs.reduce((m, x) => Math.max(m, x.n), -1e9);
        s.n = maxN + 1; this.dress(s); z = dist - s.sc;
      }
      s.group.position.z = z;
    }
    // challan lens flashing
    for (const s of this.segs) if (s.challan) {
      const G = s.challan; const zRel = s.group.position.z;
      if (zRel < -300 || zRel > 60) continue;
      const blink = 0.5 + 0.5 * Math.sin(this.clock * 9);
      G.cams.forEach((c, i) => {
        if (G.active[i]) {
          c.lens.emissiveIntensity = 0.6 + blink * 3;
          (c.cone.material as THREE.MeshBasicMaterial).opacity = 0.08 + blink * 0.12;
          const strip = c.light.userData.strip as THREE.Mesh; (strip.material as THREE.MeshBasicMaterial).opacity = 0.18 + blink * 0.3;
        } else { c.lens.emissiveIntensity = 1.0; (c.cone.material as THREE.MeshBasicMaterial).opacity = 0; ((c.light.userData.strip as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0; }
      });
    }
    this.backdrop.position.x = camX * 0.9;
    if (this.track === 'airport') {
      this.terminal.position.x = 120 + camX * 0.8;
      const b = this.terminal.userData.beacon as THREE.Mesh; if (b) b.visible = Math.sin(this.clock * 3) > 0;
      this.planeT += dt;
      const P = this.planeRig, cycle = 22, t = (this.planeT % cycle) / cycle;
      P.group.position.set(-260 + t * 520 + camX, 62 + Math.sin(t * 3) * 3, -170 - Math.sin(t * Math.PI) * 40);
      P.group.rotation.y = -Math.PI / 2; P.group.rotation.z = Math.sin(t * 6) * 0.03;
      const on = Math.sin(this.clock * 2.2) > 0.35;
      P.glowW.visible = on; P.strobe.color.setScalar(on ? 1 : 0.2);
      const bl = Math.sin(this.clock * 5) > -0.2; P.glowR.visible = bl; P.glowG.visible = bl;
    }
  }

  /** world positions of the street-lamp heads nearest the bike (for pooled real lights) */
  nearestLamps(n: number): { pos: THREE.Vector3; color: number }[] {
    const col = this.style.lamp === 'sodium' ? 0xffa247 : this.style.lamp === 'airport' ? 0xcfe4ff : this.style.lamp === 'tall' ? 0xffe2b0 : 0xfff0d8;
    const c: { pos: THREE.Vector3; d: number }[] = [];
    for (const s of this.segs) for (const l of s.lamps) {
      if (!l.group.visible) continue;
      const z = s.group.position.z + l.group.position.z;
      if (z > 25 || z < -90) continue;
      c.push({ pos: new THREE.Vector3(l.group.position.x + l.head.position.x * l.group.scale.x, l.head.position.y - 0.5, z), d: Math.abs(z + 15) });
    }
    c.sort((a, b) => a.d - b.d);
    return c.slice(0, n).map((x) => ({ pos: x.pos, color: col }));
  }

  /** Active petrol zone info for the player */
  stationAt(bikeX: number): { inside: boolean; seg: Seg | null } {
    for (const s of this.segs) if (s.station) {
      const z = s.group.position.z;
      if (Math.abs(z) < 12.5) {
        const side = s.station.side, lx = bikeX * side;
        if (lx > 4.25 && lx < 9.1) return { inside: true, seg: s };
      }
    }
    return { inside: false, seg: null };
  }
  /** challan gantry that the bike is crossing right now */
  challanCrossing(): Seg | null {
    for (const s of this.segs) if (s.challan && !s.challanDone && s.group.position.z > -0.4 && s.group.position.z < 6) return s;
    return null;
  }
  laneActive(seg: Seg, x: number): boolean {
    const lane = Math.floor((x + 7.2) / 3.6);
    if (lane < 0 || lane > 3) return false;
    return !!seg.challan?.active[lane];
  }
  /** nearest upcoming challan gantry distance (m) for warnings */
  nextChallanDist(): number {
    let best = 1e9;
    for (const s of this.segs) if (s.challan && !s.challanDone) { const d = -s.group.position.z; if (d > 0 && d < best) best = d; }
    return best;
  }
  upcomingActiveMask(): boolean[] | null {
    let best = 1e9; let mask: boolean[] | null = null;
    for (const s of this.segs) if (s.challan && !s.challanDone) { const d = -s.group.position.z; if (d > -2 && d < best) { best = d; mask = s.challan.active; } }
    return best < 160 ? mask : null;
  }
}
export type { Seg };
