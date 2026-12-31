import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { BikeId, BikeUpgrades, CamMode, GameMode, HudState, Quality, RunSummary, Settings, TimeMode, ToolKind, TrackId, View } from '../types';
import { BIKES, computeStats, type BikeStats } from '../data/bikes';
import { TRACKS } from '../data/tracks';
import { audio } from '../audio/AudioEngine';
import { commitRun, getSave } from '../store/save';
import { input } from './input';
import { Environment, ENVS } from './environment';
import { World, SEG_LEN } from './world';
import { buildBike, buildFpv, type BikeRig } from './bikeModel';
import { buildVehicle, buildPolice, buildBox, type Vehicle, type VehicleKind, type PoliceRig } from './vehicleModels';
import { blobMat, blobShadow, bendU, decalTex, setAnisotropy, std, glowMat, glowTex, basic, LANE_W } from './textures';

export interface GameEvents {
  onHud(h: HudState): void;
  onToast(text: string, kind: 'good' | 'bad' | 'info' | 'warn'): void;
  onEnd(s: RunSummary): void;
  onFlash(kind: 'camera' | 'crash' | 'boost'): void;
  onGarageAngle?(a: number): void;
}

interface Veh {
  v: Vehicle; kind: VehicleKind; x: number; d: number; speed: number; dir: 1 | -1; lane: number;
  blink: -1 | 0 | 1; blinkT: number; changeT: number; fromX: number; toX: number; changing: number;
  prevZ: number; passed: boolean; hornCd: number; yieldFlag: boolean;
}
interface Haz { type: 'pothole' | 'manhole' | 'oil' | 'breaker'; mesh: THREE.Mesh; x: number; d: number; r: number; hit: boolean }
interface Pick { g: THREE.Group; x: number; d: number; taken: boolean; t: number }
interface Trap { kind: 'spikes' | 'oil' | 'fake'; g: THREE.Object3D; x: number; d: number; used: boolean }

interface Run {
  mode: GameMode; track: TrackId; bike: BikeId; stats: BikeStats; twoWay: boolean;
  t: number; score: number; dist: number; topSpeed: number; closeCalls: number; mult: number; bestMult: number;
  comboPts: number; comboT: number; refuels: number; cameraDodges: number; challans: number; escapes: number; wheelieTime: number;
  fuelSpent: number; wallet: number; wanted: number; tools: ToolKind[]; ended: boolean; cause: 'crash' | 'fuel' | 'busted'; endT: number;
  nearByTrack: number; hornCd: number;
  cd: number; goT: number; cdShown: number; launch: 'none' | 'perfect' | 'normal' | 'false'; stallT: number; lastKm: number; lastSplit: number; splitTxt: string; goAt: number;
}

const LANE_X = (i: number) => (i - 1.5) * LANE_W;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Game {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(65, 1, 0.1, 900);
  mirrorCam = new THREE.PerspectiveCamera(55, 2.2, 0.5, 400);
  composer: EffectComposer | null = null;
  bloom: UnrealBloomPass | null = null;
  env: Environment;
  world: World;
  events: GameEvents;
  settings: Settings;
  view: View = 'menu';
  paused = false;
  raf = 0;
  last = 0;
  w = 1; h = 1;
  disposed = false;

  // player
  rig: BikeRig | null = null;
  bikeId: BikeId = 'cd70';
  bikeColor = '#c8141c';
  bikeUp: BikeUpgrades = { engine: 0, exhaust: 0, tires: 0, tank: 0 };
  stats: BikeStats = computeStats('cd70', this.bikeUp);
  playerGroup = new THREE.Group();
  fpv: ReturnType<typeof buildFpv> | null = null;
  headSpot: THREE.SpotLight;
  flame: THREE.Mesh;
  p = {
    x: -1.8, vx: 0, v: 0, lean: 0, yaw: 0, wheelie: 0, wheelieHold: 0, wheelieCd: 0, fuel: 100, nitro: 55, nitroOn: false,
    slip: 0, slipDir: 1, gear: 1, rpm: 0.15, spin: 0, braking: false, inStation: false, filled: 0, refueling: false, fullShown: false,
    shake: 0, pitchKick: 0, flashT: 0, hornT: 0, tumble: 0, tumbleV: new THREE.Vector3(), tumbleP: new THREE.Vector3(), lowFuelWarn: 0, wheelieToast: false,
    sp: 0, spv: 0, draft: 0, draftT: 0, flameT: 0, skidAcc: 0, bob: 0, gasPrev: false, gasEdgeAt: -9,
  };
  hitStop = 0; camSwitchT = 0;
  skid!: THREE.InstancedMesh; skidX = new Float32Array(240); skidD = new Float32Array(240).fill(-1e9); skidI = 0;
  lampLights: THREE.PointLight[] = [];
  mirrorRT: THREE.WebGLRenderTarget | null = null;
  dialT = 0; skidAny = false; tmpM = new THREE.Matrix4(); tv1 = new THREE.Vector3(); tv2 = new THREE.Vector3();
  dist = 0;
  run: Run | null = null;

  // entities
  veh: Veh[] = [];
  vehPool: Partial<Record<VehicleKind, Vehicle[]>> = {};
  haz: Haz[] = [];
  hazPool: Record<string, THREE.Mesh[]> = {};
  picks: Pick[] = [];
  pickPool: THREE.Group[] = [];
  traps: Trap[] = [];
  spawnT = 0; nextHazD = 0; nextPickD = 0;
  police: PoliceRig | null = null;
  pol = { gap: 45, x: 0, v: 0, active: false, slowT: 0, skidT: 0, lostT: 0, sirenOn: false, flip: 0, dec: 0 };

  // garage
  garage = new THREE.Group();
  garageSpin = 0; garageDrag = false; garageLast = 0; garageVel = 0.3;
  showcaseT = 0;

  // fx
  parts: { pos: Float32Array; vel: Float32Array; life: Float32Array; col: Float32Array; pts: THREE.Points; n: number };
  camMode: CamMode = 'chase';
  camPos = new THREE.Vector3(0, 2.3, 6); camLook = new THREE.Vector3(0, 1, -8);
  fov = 62;
  hudT = 0;
  clock = 0;
  sirenPhase = 0;
  gearPrev = 1;
  skidOn = false;
  resizeObs: ResizeObserver | null = null;
  rearOn = false;
  starting = false;

  constructor(canvas: HTMLCanvasElement, events: GameEvents, settings: Settings) {
    this.canvas = canvas; this.events = events; this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // PCFShadowMap is the soft-filtered PCF in current three (PCFSoftShadowMap was folded into it)
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setClearColor(0x05070c);
    this.scene.add(this.camera);
    this.env = new Environment(this.scene, this.renderer);
    this.world = new World(this.scene);
    this.scene.add(this.playerGroup);

    // head spot
    this.headSpot = new THREE.SpotLight(0xfff0d0, 0, 55, 0.5, 0.6, 1.2);
    this.headSpot.position.set(0, 1.0, -0.4); this.headSpot.target.position.set(0, 0, -14);
    this.playerGroup.add(this.headSpot); this.playerGroup.add(this.headSpot.target);
    // nitro flame
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 1.0, 8, 1, true), glowMat(0x55aaff, 0.9));
    this.flame.rotation.x = -Math.PI / 2; this.flame.position.set(0.16, 0.38, 1.7); this.flame.visible = false;
    this.playerGroup.add(this.flame);

    // particles
    const N = 200;
    const pg = new THREE.BufferGeometry();
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.16, map: glowTex(), vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; this.scene.add(pts);
    this.parts = { pos, vel: new Float32Array(N * 3), life: new Float32Array(N), col, pts, n: N };
    for (let i = 0; i < N; i++) pos[i * 3 + 1] = -100;

    // tyre skid marks (instanced decals living on the road)
    const sg = new THREE.PlaneGeometry(0.11, 0.9); sg.rotateX(-Math.PI / 2);
    this.skid = new THREE.InstancedMesh(sg, basic({ color: 0x050505, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), 240);
    this.skid.frustumCulled = false; this.skid.count = 240; this.scene.add(this.skid);
    for (let i = 0; i < 240; i++) this.skid.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, -100, 0));
    // pooled real lights that hop between the nearest street lamps (warm/cool pools on the road)
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffd9a0, 0, 26, 1.5); l.visible = false; this.scene.add(l); this.lampLights.push(l); }
    this.playerGroup.add(blobShadow(0.75, 2.1)); for (const zz of [-0.62, 0.68]) { const tb = blobShadow(0.26, 0.5, 0.035); tb.position.z = zz; this.playerGroup.add(tb); }
    this.buildGarage();
    input.attach();
    this.applyQuality(settings.quality);
    this.setBike(getSave().bike, getSave().bikes[getSave().bike].color, getSave().bikes[getSave().bike].up);
    this.rebuildWorld(getSave().track);
    this.resize();
    const par = canvas.parentElement;
    if (par && 'ResizeObserver' in window) { this.resizeObs = new ResizeObserver(() => this.resize()); this.resizeObs.observe(par); }
    window.addEventListener('resize', this.onResize);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.events.onToast('Graphics context lost — reload the page if the game freezes.', 'bad'); });
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ----------------------------------------------------------------- setup */
  private onResize = () => this.resize();
  resize() {
    const par = this.canvas.parentElement;
    const w = Math.max(2, par?.clientWidth ?? window.innerWidth), h = Math.max(2, par?.clientHeight ?? window.innerHeight);
    this.w = w; this.h = h;
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    this.bloom?.setSize(w, h);
  }

  applyQuality(q: Quality) {
    this.settings.quality = q;
    const dpr = window.devicePixelRatio || 1;
    const cap = q === 'low' ? 1 : q === 'medium' ? 1.25 : q === 'high' ? 1.5 : 2;
    const pr = Math.min(dpr, cap);
    this.renderer.setPixelRatio(pr);
    // real shadow maps only on High/Ultra; Low/Medium use cheap blob shadows
    const shadows = q === 'high' || q === 'ultra';
    blobMat().opacity = shadows ? 0.22 : 0.6;
    this.env.fogMul = q === 'low' ? 1.35 : q === 'medium' ? 1.15 : 1;
    this.renderer.shadowMap.enabled = shadows;
    const size = q === 'ultra' ? 4096 : q === 'high' ? 2048 : 1024;
    if (this.env.sun.shadow.mapSize.x !== size) { this.env.sun.shadow.map?.dispose(); this.env.sun.shadow.map = null; this.env.sun.shadow.mapSize.set(size, size); }
    setAnisotropy(q === 'low' ? 2 : q === 'medium' ? 4 : q === 'high' ? 8 : 16);
    // post-processing
    this.composer?.dispose(); this.composer = null; this.bloom = null;
    // post-processing (bloom) is strictly optional: Ultra on non-touch desktop only
    const desktop = !window.matchMedia?.('(pointer: coarse)').matches;
    if (q === 'ultra' && desktop) {
      const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
      const c = new EffectComposer(this.renderer, rt);
      c.setPixelRatio(pr);
      c.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(this.w, this.h), 0.5, 0.6, 0.85);
      c.addPass(this.bloom); c.addPass(new OutputPass());
      this.composer = c;
    }
    this.resize();
    // new shadow settings need materials to refresh
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
    if (this.world.segs.length) this.rebuildWorld(this.world.track, true);
  }

  /** Resolve which look to use for the selected time setting */
  timeKey(track: TrackId): Exclude<TimeMode, 'auto'> {
    return this.settings.time === 'auto' ? TRACKS[track].defaultTime : this.settings.time;
  }
  isWet(track: TrackId, key: string) { return key === 'rain' || (track === 'airport' && key === 'night'); }

  rebuildWorld(track: TrackId, keepDist = false) {
    const key = this.timeKey(track);
    this.env.apply(key);
    const cfg = ENVS[key];
    this.world.setTrack(track, this.settings.twoWay, cfg, this.isWet(track, key), this.settings.quality, keepDist ? this.dist : 0);
    if (!keepDist) this.dist = 0;
    this.bloom && (this.bloom.strength = cfg.bloom);
    this.renderer.toneMappingExposure = cfg.exposure;
    // DHA sweeping curves
    bendU.uBend.value = 0; bendU.uDrop.value = track === 'dha' ? 0.00006 : 0.00004;
    this.clearEntities();
  }

  setSettings(s: Settings) {
    const prev = this.settings;
    this.settings = s;
    audio.setVolumes(s.volMaster, s.volGame, s.volRadio);
    input.tiltSens = s.tiltSens; input.tiltZero = s.tiltZero;
    if (s.control === 'tilt') void input.requestTilt(); else input.tiltEnabled = false;
    if (prev.quality !== s.quality) this.applyQuality(s.quality);
    else if (prev.time !== s.time || prev.twoWay !== s.twoWay) { if (this.view !== 'play') this.rebuildWorld(this.world.track, true); }
    this.camMode = this.view === 'play' ? this.camMode : s.camera;
  }

  setTrack(track: TrackId) { if (this.view === 'play') return; this.rebuildWorld(track); }

  setBike(id: BikeId, color: string, up: BikeUpgrades) {
    this.bikeId = id; this.bikeColor = color; this.bikeUp = up; this.stats = computeStats(id, up);
    const hex = ({ red: '#c8141c', black: '#0d0d10', blue: '#10246b', grey: '#6b6f76', green: '#0c6b3a' } as Record<string, string>)[color] ?? color;
    if (this.rig) {
      this.playerGroup.remove(this.rig.root);
      this.rig.root.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
      this.rig.paint.dispose(); this.rig.tail.dispose(); this.rig.head.dispose();
    }
    this.rig = buildBike(id, hex, true);
    this.rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
    this.playerGroup.add(this.rig.root);
    if (this.fpv) { this.camera.remove(this.fpv.group); }
    this.fpv = buildFpv(id, hex); this.fpv.group.position.set(0, -0.42, -0.72); this.fpv.group.visible = false; this.camera.add(this.fpv.group);
    this.flame.position.set(0.16, this.rig.R + 0.12, 1.75);
    if (this.view === 'garage') this.rig.rider && (this.rig.rider.visible = false);
    audio.ready && this.view === 'play' && audio.startEngine(id, up.exhaust);
  }

  /* ---------------------------------------------------------------- garage */
  private buildGarage() {
    const g = this.garage;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 64), std({ color: 0x15171c, roughness: 0.45, metalness: 0.25, envMapIntensity: 0.3 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.8, 0.12, 64), std({ color: 0x23262d, roughness: 0.4, metalness: 0.5, envMapIntensity: 0.4 }));
    plat.position.y = 0.06 - 0.12; plat.receiveShadow = true; g.add(plat);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.025, 8, 80), new THREE.MeshBasicMaterial({ color: 0xffb020 })); ring.rotation.x = Math.PI / 2; ring.position.y = -0.04; g.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.012, 8, 80), new THREE.MeshBasicMaterial({ color: 0x4488ff })); ring2.rotation.x = Math.PI / 2; ring2.position.y = -0.1; g.add(ring2);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 7, 48, 1, true), new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.9, side: THREE.BackSide }));
    wall.position.y = 3.2; g.add(wall);
    const spot = (c: number, i: number, x: number, y: number, z: number) => {
      const s = new THREE.SpotLight(c, i, 20, 0.55, 0.6, 1.4); s.position.set(x, y, z); s.target.position.set(0, 0.5, 0); g.add(s, s.target); return s;
    };
    const key = spot(0xfff1d8, 55, 3.5, 5.2, 4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005;
    spot(0x5a8cff, 40, -5, 3.5, -2.5); spot(0xff8a3a, 30, 1.5, 3, -5);
    g.add(new THREE.PointLight(0xffffff, 1.5, 8).translateY(1.2));
    g.visible = false; this.scene.add(g);
  }

  private onPointerDown = (e: PointerEvent) => { if (this.view !== 'garage') return; this.garageDrag = true; this.garageLast = e.clientX; this.garageVel = 0; };
  private onPointerMove = (e: PointerEvent) => { if (!this.garageDrag) return; const dx = e.clientX - this.garageLast; this.garageLast = e.clientX; this.garageSpin += dx * 0.01; this.garageVel = dx * 0.01 / 0.016; };
  private onPointerUp = () => { if (this.garageDrag) { this.garageDrag = false; this.garageVel = clamp(this.garageVel, -4, 4) * 0.4 || 0.3; } };

  setView(v: View) {
    if (this.view === v) return;
    const prev = this.view; this.view = v;
    const inGarage = v === 'garage';
    this.garage.visible = inGarage;
    this.world.root.visible = !inGarage;
    this.env.skyMesh.visible = !inGarage; this.env.stars.visible = !inGarage && this.env.cfg.stars;
    for (const o of [this.world['backdrop'], this.world['terminal'], this.world['planeRig'].group] as THREE.Object3D[]) o.visible = !inGarage && (o !== this.world['terminal'] || this.world.track === 'airport') && (o !== this.world['planeRig'].group || this.world.track === 'airport');
    this.veh.forEach((x) => { x.v.root.visible = !inGarage; });
    if (inGarage) {
      this.scene.fog = null;
      this.scene.background = new THREE.Color(0x07080c);
      this.env.hemi.intensity = 0.25; this.env.sun.intensity = 0.0; this.env.rain.visible = false; this.env.splash.visible = false;
      this.playerGroup.position.set(0, 0.0, 0); this.playerGroup.rotation.set(0, 0, 0);
      if (this.rig) { this.rig.root.rotation.set(0, 0, 0); this.rig.lean.rotation.set(0, 0, 0); this.rig.pitch.rotation.set(0, 0, 0); if (this.rig.rider) this.rig.rider.visible = false; }
      this.flame.visible = false; this.headSpot.intensity = 0;
      this.env.apply('day'); this.scene.environmentIntensity = 0.55; this.garageSpin = Math.PI * 0.78; this.garageVel = 0.35; if (this.bloom) this.bloom.strength = 0.25; this.renderer.toneMappingExposure = 0.95;
      this.camMode = 'chase';
    } else {
      this.scene.background = null;
      if (this.rig?.rider) this.rig.rider.visible = true;
      const key = this.timeKey(this.world.track);
      this.env.apply(key);
      this.world.applyEnv(ENVS[key], this.isWet(this.world.track, key));
      if (this.bloom) this.bloom.strength = ENVS[key].bloom; this.renderer.toneMappingExposure = ENVS[key].exposure;
      this.playerGroup.rotation.set(0, 0, 0);
    }
    
  }

  /* ------------------------------------------------------------- entities */
  private clearEntities() {
    for (const e of this.veh) this.releaseVeh(e);
    this.veh = [];
    for (const h of this.haz) { h.mesh.visible = false; this.hazPool[h.type].push(h.mesh); }
    this.haz = [];
    for (const pk of this.picks) { pk.g.visible = false; this.pickPool.push(pk.g); }
    this.picks = [];
    for (const t of this.traps) t.g.parent?.remove(t.g);
    this.traps = [];
    if (this.police) { this.police.root.visible = false; }
    this.pol.active = false; audio.sirenSet(false, 0, 0);
  }
  private releaseVeh(e: Veh) {
    e.v.root.visible = false; (this.vehPool[e.kind] ??= []).push(e.v);
  }

  private pickKind(): VehicleKind {
    const bias = TRACKS[this.world.track].trafficBias; const keys = Object.keys(bias) as VehicleKind[];
    let tot = 0; keys.forEach((k) => (tot += bias[k]));
    let r = Math.random() * tot;
    for (const k of keys) { r -= bias[k]; if (r <= 0) return k; }
    return 'hatch';
  }

  private sameDirLanes(): number[] { return this.settings.twoWay ? [0, 1] : [0, 1, 2, 3]; }

  private spawnVeh(dAhead: number, kindOverride?: VehicleKind, force?: boolean) {
    const cap = this.settings.quality === 'low' ? 14 : 22;
    if (this.veh.length >= cap) return false;
    const kind = kindOverride ?? this.pickKind();
    const oncoming = this.settings.twoWay && Math.random() < 0.46;
    const lanes = oncoming ? [2, 3] : this.sameDirLanes();
    const lane = lanes[Math.floor(Math.random() * lanes.length)];
    const d = this.dist + dAhead;
    for (const o of this.veh) if (o.lane === lane && Math.abs(o.d - d) < (oncoming ? 60 : 30)) return false;
    // never spawn right on top of the player lane when starting out
    if (!force && Math.abs(LANE_X(lane) - this.p.x) < 1.9 && dAhead < 120) return false;
    let v = this.vehPool[kind]?.pop();
    if (!v) { v = buildVehicle(kind); this.scene.add(v.root); }
    if (v.paint && v.paintColors.length) v.paint.color.set(v.paintColors[Math.floor(Math.random() * v.paintColors.length)]);
    v.root.visible = true; v.root.rotation.y = oncoming ? Math.PI : 0;
    const sp = rnd(v.speed[0], v.speed[1]) * (1 + Math.min(0.2, (this.run?.dist ?? 0) / 40000));
    this.veh.push({
      v, kind, x: LANE_X(lane), d, speed: oncoming ? -sp : sp, dir: oncoming ? -1 : 1, lane, blink: 0, blinkT: 0, changeT: rnd(4, 11),
      fromX: LANE_X(lane), toX: LANE_X(lane), changing: 0, prevZ: this.dist - d, passed: false, hornCd: 0, yieldFlag: false,
    });
    return true;
  }

  private spawnHaz() {
    const types: Haz['type'][] = ['pothole', 'pothole', 'pothole', 'manhole', 'oil', 'breaker', 'pothole', 'oil'];
    const type = types[Math.floor(Math.random() * types.length)];
    const pool = (this.hazPool[type] ??= []);
    let mesh = pool.pop();
    const size = { pothole: 2.0, manhole: 1.1, oil: 3.2, breaker: 1 }[type];
    if (!mesh) {
      if (type === 'breaker') {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.1, 1.5), new THREE.MeshStandardMaterial({ map: decalTex('breaker'), roughness: 0.8 }));
        (mesh.material as THREE.MeshStandardMaterial).map!.wrapS = THREE.RepeatWrapping; (mesh.material as THREE.MeshStandardMaterial).map!.repeat.set(7, 1);
      } else {
        const m = new THREE.MeshStandardMaterial({ map: decalTex(type), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: type === 'oil' ? 0.1 : 0.9, metalness: type === 'oil' ? 0.5 : 0 });
        mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); mesh.rotation.x = -Math.PI / 2;
      }
      mesh.receiveShadow = true; this.scene.add(mesh);
    }
    mesh.visible = true;
    const x = type === 'breaker' ? 0 : LANE_X(Math.floor(Math.random() * 4)) + rnd(-0.8, 0.8);
    const d = this.dist + 380;
    const scale = type === 'pothole' ? rnd(0.8, 1.2) : 1;
    if (type !== 'breaker') mesh.scale.set(scale, scale, 1);
    if (type !== 'breaker') mesh.rotation.z = rnd(0, 6);
    mesh.position.set(x, type === 'breaker' ? 0.05 : 0.03, 0);
    this.haz.push({ type, mesh, x, d, r: type === 'breaker' ? 8 : (size * scale) / 2 * 0.8, hit: false });
  }

  private spawnBox() {
    let g = this.pickPool.pop();
    if (!g) { const b = buildBox('box'); g = b.group; const gl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), glowMat(0xffc84a, 0.7)); (gl.material as THREE.MeshBasicMaterial).map = glowTex(); gl.position.y = 0.5; g.add(gl); this.scene.add(g); }
    g.visible = true;
    const lane = Math.floor(Math.random() * 4);
    this.picks.push({ g, x: LANE_X(lane), d: this.dist + 370, taken: false, t: Math.random() * 6 });
  }

  /* ------------------------------------------------------------- run flow */
  startRun(mode: GameMode, track: TrackId) {
    const save = getSave();
    const b = save.bikes[save.bike];
    this.setBike(save.bike, b.color, b.up);
    this.camMode = this.settings.camera;
    this.rebuildWorld(track);
    this.setView('play');
    audio.init();
    audio.setVolumes(this.settings.volMaster, this.settings.volGame, this.settings.volRadio);
    audio.startEngine(save.bike, b.up.exhaust);
    const st = this.stats;
    Object.assign(this.p, { x: LANE_X(1), vx: 0, v: 0, lean: 0, yaw: 0, wheelie: 0, wheelieHold: 0, wheelieCd: 0, fuel: 100, nitro: 55, nitroOn: false, slip: 0, gear: 1, rpm: 0.15, shake: 0, tumble: 0, inStation: false, refueling: false, flashT: 0 });
    this.p.v = this.settings.countdown ? 0 : 9;
    this.run = {
      mode, track, bike: save.bike, stats: st, twoWay: this.settings.twoWay,
      t: 0, score: 0, dist: 0, topSpeed: 0, closeCalls: 0, mult: 1, bestMult: 1, comboPts: 0, comboT: 0, refuels: 0, cameraDodges: 0, challans: 0,
      escapes: 0, wheelieTime: 0, fuelSpent: 0, wallet: save.pkr, wanted: 1, tools: [], ended: false, cause: 'crash', endT: 0, nearByTrack: 0, hornCd: 0,
      cd: this.settings.countdown ? 3 : 0, goT: 0, cdShown: 99, launch: 'none', stallT: 0, lastKm: 0, lastSplit: 0, splitTxt: '', goAt: 0,
    };
    Object.assign(this.p, { sp: 0, spv: 0, draft: 0, flameT: 0, gasPrev: input.gas, gasEdgeAt: -9 });
    this.skidD.fill(-1e9); this.skidAny = false; for (let i = 0; i < 240; i++) { this.tmpM.makeTranslation(0, -100, 0); this.skid.setMatrixAt(i, this.tmpM); } this.skid.instanceMatrix.needsUpdate = true;
    this.paused = false;
    this.spawnT = 1; this.nextHazD = 90; this.nextPickD = 140;
    // hero traffic right in front of the camera: rickshaw, Mehran/Alto-style hatch and a minibus, each in a different lane
    for (const [k, dA] of [['rickshaw', 30], ['hatch', 46], ['bus', 74]] as [VehicleKind, number][]) for (let t = 0; t < 10; t++) if (this.spawnVeh(dA + rnd(0, 6), k)) break;
    for (let i = 0; i < 8; i++) this.spawnVeh(75 + i * 32 + rnd(0, 14), undefined, true);
    this.pol.active = mode === 'escape';
    if (mode === 'escape') {
      if (!this.police) { this.police = buildPolice(this.settings.quality === 'ultra'); this.scene.add(this.police.root); }
      this.police.root.visible = true; this.pol.gap = 42; this.pol.x = this.p.x; this.pol.v = 14; this.pol.lostT = 0; this.pol.slowT = 0; this.pol.skidT = 0;
      this.events.onToast('Sindh Police Dala is chasing you! Collect boxes, press E to use tools.', 'warn');
    }
    this.events.onToast(mode === 'escape' ? 'ESCAPE MODE — keep moving!' : 'CHILL RIDE — ride safe, Karachi!', 'info');
    this.hudT = 0;
  }

  pause(on: boolean) {
    if (this.view !== 'play' || !this.run || this.run.ended) return;
    this.paused = on;
    audio.sirenSet(false, 0, 0); audio.screechSet(0);
    audio.updateEngine(0.1, 0, on);
  }

  quitToMenu() {
    audio.stopEngine(); audio.sirenSet(false, 0, 0); audio.screechSet(0);
    this.run = null; this.paused = false;
    this.fpv && (this.fpv.group.visible = false);
    this.setView('menu');
    this.rebuildWorld(getSave().track);
    this.p.v = 0;
  }

  cycleCamera(): CamMode {
    const order: CamMode[] = ['chase', 'fpv', 'low'];
    this.camMode = order[(order.indexOf(this.camMode) + 1) % 3];
    this.camSwitchT = 0.7;
    return this.camMode;
  }

  useTool() {
    const r = this.run; if (!r || r.ended || r.mode !== 'escape') return;
    const t = r.tools.shift(); if (!t) { this.events.onToast('No escape tool — grab a cardboard box!', 'warn'); return; }
    audio.tool();
    if (t === 'nitro') {
      this.p.nitro = Math.min(100, this.p.nitro + 40); this.pol.gap += 26; this.pol.lostT += 1;
      this.p.v = Math.min(this.p.v + 5, this.stats.topSpeed / 3.6 * 1.3);
      this.events.onToast('NITRO BURST — breaking line of sight!', 'good'); audio.nitro(); this.events.onFlash('boost');
      return;
    }
    let g: THREE.Object3D;
    if (t === 'spikes') {
      const grp = new THREE.Group();
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.06, 0.5), std({ color: 0x222222, metalness: 0.8, roughness: 0.4 })));
      for (let i = 0; i < 14; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 5), std({ color: 0xcfd3d8, metalness: 1, roughness: 0.2 })); c.position.set(-1.45 + i * 0.223, 0.13, (i % 2 - 0.5) * 0.2); grp.add(c); }
      g = grp; this.events.onToast('Spikes dropped!', 'info');
    } else if (t === 'oil') {
      g = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), new THREE.MeshStandardMaterial({ map: decalTex('oil'), transparent: true, depthWrite: false, roughness: 0.05, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
      g.rotation.x = -Math.PI / 2; this.events.onToast('Oil slick dropped!', 'info');
    } else { g = buildBox('fake').group; this.events.onToast('Fake box decoy placed!', 'info'); }
    g.position.set(this.p.x, t === 'oil' ? 0.04 : 0, 0);
    this.scene.add(g);
    this.traps.push({ kind: t, g, x: this.p.x, d: this.dist - 5, used: false });
  }

  /* ---------------------------------------------------------------- frame */
  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    let dt = clamp((now - this.last) / 1000, 0, 0.033); this.last = now;
    if (this.hitStop > 0) { this.hitStop -= dt; dt *= 0.2; }
    this.clock += dt;
    try {
      if (this.view === 'play') { if (!this.paused && this.run) this.stepPlay(dt); }
      else if (this.view === 'menu') this.stepDemo(dt);
      else this.stepGarage(dt);
      this.updateFx(dt);
      this.updateCamera(dt);
      this.render();
    } catch (e) { console.error(e); }
  };

  private render() {
    const comp = this.composer;
    const r = this.renderer;
    const wantRear = this.view === 'play' && this.run?.mode === 'escape' && this.pol.active && (this.settings.quality === 'high' || this.settings.quality === 'ultra') && !this.paused && this.camMode !== 'fpv';
    this.rearOn = wantRear;
    // handlebar-cam working mirrors: render the rear view into a small texture used by the mirror glass
    const fpvLive = this.view === 'play' && this.camMode === 'fpv' && this.fpv && this.fpv.group.visible && (this.settings.quality === 'high' || this.settings.quality === 'ultra');
    if (fpvLive && this.fpv) {
      if (!this.mirrorRT) {
        this.mirrorRT = new THREE.WebGLRenderTarget(192, 192);
        const t = this.mirrorRT.texture; t.wrapS = THREE.RepeatWrapping; t.repeat.x = -1; t.offset.x = 1;
        for (const m of this.fpv.mirrors) (m.material as THREE.MeshBasicMaterial).map = t;
        for (const m of this.fpv.mirrors) (m.material as THREE.MeshBasicMaterial).needsUpdate = true;
      }
      this.mirrorCam.aspect = 1; this.mirrorCam.fov = 40; this.mirrorCam.updateProjectionMatrix();
      this.mirrorCam.position.set(this.p.x, 1.3, 0.3); this.mirrorCam.lookAt(this.p.x, 1.1, 60);
      this.fpv.group.visible = false;
      r.setRenderTarget(this.mirrorRT); r.clear(); r.render(this.scene, this.mirrorCam); r.setRenderTarget(null);
      this.fpv.group.visible = true;
      this.mirrorCam.fov = 55; this.mirrorCam.updateProjectionMatrix();
      this.dialT -= 1 / 60;
      if (this.dialT <= 0) { this.dialT = 0.08; this.fpv.drawDial(this.p.v * 3.6, this.p.rpm, this.p.gear, this.p.fuel); }
    }
    if (comp) comp.render(); else r.render(this.scene, this.camera);
    if (wantRear && this.rig) {
      const pr = r.getPixelRatio();
      const mw = Math.round(Math.min(this.w * 0.3, 360) * pr), mh = Math.round(mw / 2.4);
      const mx = Math.round((this.w * pr - mw) / 2), my = Math.round(this.h * pr - mh - 124 * pr);
      this.mirrorCam.aspect = 2.4; this.mirrorCam.updateProjectionMatrix();
      this.mirrorCam.position.set(this.p.x, 1.25, 0.6); this.mirrorCam.lookAt(this.p.x, 1.1, 60);
      this.rig.root.visible = false;
      const autoClear = r.autoClear;
      r.autoClear = false; r.setScissorTest(true); r.setViewport(mx, my, mw, mh); r.setScissor(mx, my, mw, mh);
      r.clearDepth(); r.render(this.scene, this.mirrorCam);
      r.setScissorTest(false); r.setViewport(0, 0, this.w * pr, this.h * pr); r.autoClear = autoClear;
      this.rig.root.visible = this.camMode !== 'fpv';
    }
  }

  /* --------------------------------------------------------------- common */
  private updateEnvAndWorld(dt: number, speed: number) {
    this.env.update(dt, this.camera, this.p.x, speed, this.renderer.shadowMap.enabled && this.view !== 'garage');
    this.world.update(this.dist, dt, this.camera.position.x);
    bendU.uBend.value = this.world.track === 'dha' ? Math.sin(this.dist * 0.0021) * 0.00022 + Math.sin(this.dist * 0.0007) * 0.00012 : Math.sin(this.dist * 0.0013) * 0.00005;
  }

  private animateBike(dt: number) {
    const rig = this.rig; if (!rig) return;
    const p = this.p;
    p.spin += (p.v / rig.R) * dt;
    rig.fw.rotation.x = -p.spin; rig.rw.rotation.x = -p.spin;
    rig.lean.rotation.z = p.lean;
    rig.pitch.rotation.x = p.wheelie + p.sp; rig.pitch.position.y = rig.R + p.sp * 0.25;
    rig.root.rotation.y = p.yaw;
    rig.bars.rotation.y = p.yaw * 2.2 - p.vx * 0.02;
    this.playerGroup.position.x = p.x;
    const braking = p.braking;
    rig.tail.emissiveIntensity = braking ? 3.2 : 0.8;
    const night = this.env.cfg.headlights;
    rig.head.emissiveIntensity = (night ? 2.4 : 0.5) + (p.flashT > 0 ? 3 : 0);
    rig.glow.visible = night || p.flashT > 0;
    (rig.glow.material as THREE.MeshBasicMaterial).opacity = p.flashT > 0 ? 1 : 0.6;
    this.headSpot.intensity = (night || p.flashT > 0) && this.settings.quality !== 'low' ? 60 : 0;
    this.flame.visible = p.nitroOn || p.flameT > 0;
    if (p.flameT > 0 && !p.nitroOn) { const s = 0.5 + Math.random() * 0.5; this.flame.scale.set(1.3, s, 1.3); this.flame.position.z = 1.75 + s * 0.4; }
    rig.pose(clamp(p.vx / 7, -1, 1), clamp(p.v / (this.stats.topSpeed / 3.6), 0, 1.1) + (p.braking ? -0.3 : 0) + (p.wheelie > 0.2 ? 0.2 : 0), p.lean, this.clock);
    if (p.nitroOn) { const s = 0.8 + Math.random() * 0.6; this.flame.scale.set(1, s, 1); this.flame.position.z = 1.75 + s * 0.45; }
    if (this.fpv) { this.fpv.bars.rotation.y = -p.vx * 0.035 + p.yaw * 2; this.fpv.bars.rotation.z = p.lean * 0.4; }
  }

  /* ------------------------------------------------------------ showcase */
  private stepDemo(dt: number) {
    const p = this.p;
    this.showcaseT += dt;
    p.v = 23;
    this.dist += p.v * dt;
    const tx = Math.sin(this.showcaseT * 0.45) * 4.6;
    p.vx = (tx - p.x) * 1.5; p.x += p.vx * dt;
    p.lean = -p.vx * 0.06; p.yaw = -p.vx * 0.018; p.wheelie = Math.max(0, Math.sin(this.showcaseT * 0.35 - 1.2)) * 0.28; p.braking = false;
    this.animateBike(dt);
    this.updateTraffic(dt, false);
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 1.4; this.spawnVeh(300 + rnd(0, 60)); }
    this.updateEnvAndWorld(dt, p.v);
  }

  private stepGarage(dt: number) {
    if (!this.garageDrag) { this.garageSpin += this.garageVel * dt; this.garageVel = lerp(this.garageVel, 0.35, Math.min(1, dt * 0.8)); }
    if (this.rig) this.rig.root.rotation.y = this.garageSpin;
    this.p.v = 0; this.p.spin += dt * 0.5;
    if (this.rig) { this.rig.fw.rotation.x = this.p.spin; this.rig.rw.rotation.x = this.p.spin; this.rig.head.emissiveIntensity = 1.4; this.rig.glow.visible = false; this.rig.tail.emissiveIntensity = 1.2; }
    this.playerGroup.position.x = 0;
    this.env.skyMesh.position.copy(this.camera.position);
  }

  /* ------------------------------------------------------------ traffic */
  private updateTraffic(dt: number, play: boolean) {
    const p = this.p; const headlights = this.env.cfg.headlights;
    for (let i = this.veh.length - 1; i >= 0; i--) {
      const e = this.veh[i];
      // car-following + lane changes (same direction only)
      if (e.dir === 1) {
        let target = e.v.speed[1] * 0.92 + (e.speed - e.v.speed[1] * 0.92) * 0;
        target = Math.min(target, Math.max(e.speed, e.v.speed[0]));
        for (const o of this.veh) {
          if (o === e || o.dir !== 1) continue;
          if (Math.abs(o.x - e.x) < 2.2 && o.d > e.d && o.d - e.d < 16 + e.v.l * 0.5) { if (o.speed < e.speed) e.speed = Math.max(o.speed - 0.2, e.speed - 6 * dt); }
        }
        e.changeT -= dt;
        if (e.changing > 0) {
          e.changing -= dt / 1.5; const k = clamp(1 - e.changing, 0, 1); const s = k * k * (3 - 2 * k);
          e.x = lerp(e.fromX, e.toX, s);
          if (e.changing <= 0) { e.lane = Math.round(e.toX / LANE_W + 1.5); e.x = e.toX; e.blink = 0; }
        } else if (e.blink !== 0) {
          e.blinkT -= dt;
          if (e.blinkT <= 0) {
            const nl = e.lane + e.blink; const tx = LANE_X(nl);
            let ok = this.sameDirLanes().includes(nl);
            if (ok) for (const o of this.veh) if (o !== e && (Math.abs(o.x - tx) < 2.4 || Math.abs(o.toX - tx) < 2.4) && Math.abs(o.d - e.d) < 14 + e.v.l) ok = false;
            if (ok && play && Math.abs(tx - p.x) < 2 && Math.abs(e.d - this.dist) < 12) ok = false;
            if (ok) { e.fromX = e.x; e.toX = tx; e.changing = 1; } else e.blink = 0;
          }
        } else if (e.changeT <= 0 || e.yieldFlag) {
          e.changeT = rnd(6, 14); e.yieldFlag = false;
          const dirs = [-1, 1].filter((d) => this.sameDirLanes().includes(e.lane + d)); if (dirs.length) { e.blink = dirs[Math.floor(Math.random() * dirs.length)] as -1 | 1; e.blinkT = 1.1; }
        }
      }
      e.d += e.speed * dt;
      const z = this.dist - e.d;
      e.v.root.position.set(e.x, 0, z);
      // blinkers
      const on = Math.sin(this.clock * 12) > 0;
      e.v.blinkL.emissiveIntensity = e.blink === -1 && on ? 3 : 0; e.v.blinkR.emissiveIntensity = e.blink === 1 && on ? 3 : 0;
      if (e.v.root.rotation.y === 0) { /* same dir: blinkL is left side */ } else { const a = e.v.blinkL.emissiveIntensity; e.v.blinkL.emissiveIntensity = e.v.blinkR.emissiveIntensity; e.v.blinkR.emissiveIntensity = a; }
      // wheels
      const sr = (Math.abs(e.speed) - 0) / e.v.wheelR * dt;
      for (const w of e.v.wheels) w.rotation.x -= sr;
      // headlights
      e.v.night.forEach((o) => { o.visible = headlights; });
      e.v.head.emissiveIntensity = headlights ? 2.2 : 0.35;
      e.v.root.rotation.z = e.changing > 0 ? (e.toX - e.fromX) * -0.004 * Math.sin(Math.PI * clamp(1 - e.changing, 0, 1)) : 0;
      e.hornCd -= dt;
      if (play && this.run && !this.run.ended) this.trafficVsPlayer(e, z);
      e.prevZ = z;
      if (z > 40 || z < -560) { this.releaseVeh(e); this.veh.splice(i, 1); }
    }
  }

  private trafficVsPlayer(e: Veh, z: number) {
    const r = this.run!, p = this.p;
    const halfL = e.v.l / 2 * 0.92 + 0.75, halfW = e.v.w / 2 * 0.9 + 0.3;
    const dx = Math.abs(e.x - p.x);
    const lo = Math.min(z, e.prevZ) - halfL, hi = Math.max(z, e.prevZ) + halfL;
    if (lo < 0 && hi > 0 && dx < halfW) { this.crash(e); return; }
    // near miss: crossing z=0 line with a small gap
    if (!e.passed && ((e.prevZ < 0 && z >= 0) || (e.prevZ > 0 && z <= 0))) {
      e.passed = true;
      const gap = dx - (e.v.w / 2 + 0.3);
      if (gap < 0.75 && gap > -0.2) {
        this.closeCall(e.dir === -1 ? 1.6 : 1, e.kind);
        if (gap < 0.12) { const sx = Math.sign(this.p.x - e.x) || 1; this.emit(this.p.x - sx * 0.3, 0.45, 0, 14, [1, 0.75, 0.3], 3, 2.2); this.p.shake = 0.6; this.p.v *= 0.98; this.events.onToast('PAINT TRADED — GRAZE!', 'warn'); }
      }
    }
    // honk when someone cuts close
    if (e.hornCd <= 0 && dx < 2.2 && Math.abs(z) < 7 && p.v > 14) { e.hornCd = 3 + Math.random() * 3; if (Math.random() < 0.5) audio.trafficHorn(); }
    void r;
  }

  private closeCall(bonus: number, kind: string) {
    const r = this.run!, p = this.p;
    r.closeCalls++;
    if (r.track === 'saddar') r.nearByTrack++;
    r.comboPts += bonus >= 1.5 ? 1.5 : 1; r.comboT = 7;
    r.mult = Math.min(7, 1 + Math.floor(r.comboPts / 2)); r.bestMult = Math.max(r.bestMult, r.mult);
    const pts = Math.round(120 * r.mult * bonus * (r.twoWay ? 1.5 : 1));
    r.score += pts;
    p.nitro = Math.min(100, p.nitro + 9 * r.stats.nitroRefill);
    audio.nearMiss(); this.hitStop = 0.07; p.shake = Math.max(p.shake, 0.3);
    this.events.onToast(`CLOSE CALL${kind === 'bus' || kind === 'rickshaw' ? ' — ' + kind.toUpperCase() : ''}  +${pts}`, 'good');
  }

  private crash(e: Veh | null, cause: 'crash' | 'busted' = 'crash') {
    const r = this.run!; if (r.ended) return;
    this.p.tumbleV.set(rnd(-2, 2), rnd(3, 6), -this.p.v * 0.25);
    this.p.shake = 1.2; this.p.tumble = 1;
    audio.crash(); this.events.onFlash('crash');
    void e;
    this.endRun(cause);
  }

  private endRun(cause: 'crash' | 'fuel' | 'busted') {
    const r = this.run!; if (r.ended) return;
    r.ended = true; r.cause = cause; r.endT = cause === 'fuel' ? 0.6 : 1.5;
    audio.stopEngine(); audio.screechSet(0); audio.sirenSet(false, 0, 0);
    if (cause === 'busted') audio.busted();
  }

  private finalize() {
    const r = this.run!;
    const earned = Math.floor(r.score / 25) + r.closeCalls * 10 + r.escapes * 150 - Math.round(r.fuelSpent);
    const sum = commitRun({
      mode: r.mode, track: r.track, bike: r.bike, cause: r.cause, score: Math.round(r.score), distance: Math.round(r.dist), topSpeed: Math.round(r.topSpeed),
      closeCalls: r.closeCalls, bestMult: r.bestMult, time: Math.round(r.t), wanted: r.mode === 'escape' ? r.wanted : 0, escapes: r.escapes, challans: r.challans,
      earned, twoWay: r.twoWay,
    }, {
      refuel: r.refuels, cameraDodge: r.cameraDodges, nearMiss: r.nearByTrack, escape: r.escapes, topSpeed: Math.round(r.topSpeed), distance: Math.round(r.dist),
      mult: r.bestMult, score: Math.round(r.score), wheelie: r.wheelieTime, track: r.track, mode: r.mode,
    }, r.refuels);
    this.events.onEnd(sum);
    this.run = { ...r, endT: -1 };
  }

  /* ----------------------------------------------------------------- play */
  private stepPlay(dt: number) {
    const r = this.run!, p = this.p, st = r.stats;
    const alive = !r.ended;
    r.t += alive ? dt : 0;
    const topMS = st.topSpeed / 3.6;
    const gasNow = input.gas || (this.settings.autoThrottle && input.nitro);
    if (gasNow && !p.gasPrev) p.gasEdgeAt = this.clock;
    p.gasPrev = gasNow;

    // --- 3-2-1-GO starting sequence (world frozen, engine revving)
    if (r.cd > 0) {
      r.cd -= dt;
      const c = Math.ceil(Math.max(r.cd, 0));
      if (r.cd > 0 && c !== r.cdShown) { r.cdShown = c; audio.beep(520, 0.16); }
      p.rpm += ((input.gas ? 0.7 : 0.12) - p.rpm) * Math.min(1, dt * 6);
      p.v = 0; p.braking = false;
      if (r.cd <= 0) { r.goT = 0.9; r.goAt = this.clock; r.cdShown = 0; audio.beep(1040, 0.45); this.events.onToast('GO!  tap GAS now for a perfect launch', 'good'); }
      else {
        this.env.update(dt, this.camera, p.x, 0, this.renderer.shadowMap.enabled);
        this.world.update(this.dist, dt, this.camera.position.x);
        this.animateBike(dt);
        audio.updateEngine(p.rpm, input.gas ? 1 : 0.2, false);
        this.hudT -= dt; if (this.hudT <= 0) { this.hudT = 0.1; this.pushHud(); }
        return;
      }
    }

    // --- input
    const steerIn = alive ? input.steer : 0;
    const wantBrake = alive && input.brake;
    const wantGas = alive && p.fuel > 0 && (this.settings.autoThrottle ? !wantBrake : input.gas);
    const wantNitro = alive && input.nitro && p.nitro > 0.5 && p.v > 4 && p.fuel > 0;
    if (alive) {
      if (input.take('horn')) { audio.horn(); r.hornCd = 0; this.hornEffect(); }
      if (input.take('flash')) { p.flashT = 0.7; audio.flash(); this.flashEffect(); }
      if (input.take('tool')) this.useTool();
    }
    p.flashT = Math.max(0, p.flashT - dt);

    // --- longitudinal
    const wasNitro = p.nitroOn; p.nitroOn = wantNitro;
    if (p.nitroOn && !wasNitro) { audio.nitro(); this.events.onFlash('boost'); this.pop(); }
    if (p.nitroOn) p.nitro = Math.max(0, p.nitro - 26 * (100 / st.nitroCap) * dt);
    if (r.goT > 0) {
      r.goT -= dt;
      if (r.launch === 'none' && p.gasEdgeAt >= r.goAt - 0.15 && p.gasEdgeAt <= r.goAt + 0.5) {
        r.launch = 'perfect'; p.v = Math.max(p.v, 13); p.nitro = Math.min(100, p.nitro + 25);
        this.events.onToast('PERFECT LAUNCH!  +BOOST', 'good'); this.events.onFlash('boost'); audio.nitro(); r.score += 300; this.pop();
      }
    }
    // slipstream: tuck in behind a big vehicle
    let dr = 0;
    for (const e of this.veh) {
      if (e.dir !== 1) continue; const gap = e.d - this.dist;
      if (gap > 3 && gap < 24 && Math.abs(e.x - p.x) < 1.5) { const sz = e.kind === 'bus' || e.kind === 'loader' ? 1 : e.kind === 'van' || e.kind === 'suv' ? 0.8 : 0.55; dr = Math.max(dr, (1 - (gap - 3) / 21) * sz); }
    }
    p.draft += ((p.v > 12 && alive ? dr : 0) - p.draft) * Math.min(1, dt * 3);
    p.draftT -= dt;
    if (p.draft > 0.45 && p.draftT <= 0) { p.draftT = 6; this.events.onToast('SLIPSTREAM  +SPEED', 'info'); }
    if (p.draft > 0.25 && Math.random() < p.draft * 0.7) this.emit(p.x + rnd(-0.6, 0.6), rnd(0.6, 1.4), rnd(-3, -0.5), 1, [0.85, 0.9, 1], 0.3, 0.05);
    const vmax = topMS * (p.nitroOn ? 1.28 : 1) * (1 + 0.06 * p.draft);
    let a: number;
    if (wantBrake) a = -st.braking;
    else if (wantGas) a = st.accel * (p.nitroOn ? 2.1 : 1) * Math.max(0.02, 1 - Math.pow(p.v / vmax, 2)) * (p.wheelie > 0.2 ? 0.85 : 1) + st.accel * 0.7 * p.draft;
    else a = -(0.5 + 0.0016 * p.v * p.v) - (p.fuel <= 0 ? 1.8 : 0);
    if (p.v > vmax * 1.001 && !wantBrake) a = Math.min(a, -4);
    p.braking = wantBrake && p.v > 3;
    p.v = Math.max(0, p.v + a * dt);
    // suspension: squat on throttle, brake nose-dive, spring-damped
    p.spv += (150 * (clamp(a * 0.0045, -0.09, 0.05) - p.sp) - 13 * p.spv) * dt; p.sp += p.spv * dt;
    if (alive && ((wantBrake && p.v > 16) || p.slip > 0)) {
      p.skidAcc += p.v * dt;
      while (p.skidAcc > 0.85) { p.skidAcc -= 0.85; const k = this.skidI++ % 240; this.skidX[k] = p.x; this.skidD[k] = this.dist - 0.62; this.skidAny = true; this.tmpM.makeTranslation(p.x, 0.03, -(this.dist - 0.62)); this.skid.setMatrixAt(k, this.tmpM); this.skid.instanceMatrix.needsUpdate = true; }
    }
    this.dist += p.v * dt; r.dist += alive ? p.v * dt : 0;
    r.topSpeed = Math.max(r.topSpeed, p.v * 3.6);

    // --- fuel
    if (alive) {
      const burn = (0.17 + p.v * 3.6 * 0.0034) * BIKES[r.bike].econ * (p.nitroOn ? 2.3 : 1) * (wantGas ? 1 : 0.45) * (100 / st.fuelCap) * 1.15;
      p.fuel = Math.max(0, p.fuel - burn * dt);
      if (p.fuel < 22 && p.fuel > 0) { p.lowFuelWarn -= dt; if (p.lowFuelWarn <= 0) { p.lowFuelWarn = 6; this.events.onToast('LOW FUEL — find a petrol pump!', 'warn'); } }
      if (p.fuel <= 0 && !p.wheelieToast) { p.wheelieToast = true; this.events.onToast('OUT OF PETROL!', 'bad'); }
      if (p.fuel <= 0 && p.v < 0.8) this.endRun('fuel');
    }

    // --- gears / rpm
    const G = r.bike === 'gs150' ? 6 : 5;
    const ratio = clamp(p.v / (topMS * 1.02), 0, 1);
    const gf = ratio * G; const g = Math.min(G - 1, Math.floor(gf));
    p.gear = g + 1;
    if (p.gear !== this.gearPrev) {
      if (p.gear > this.gearPrev && p.v > 3) { audio.shift(); p.spv -= 0.55; if (wantGas && Math.random() < 0.8) this.pop(); }
      this.gearPrev = p.gear; p.rpm *= 0.72;
    }
    if (!wantGas && alive && p.rpm > 0.55 && p.v > 8 && Math.random() < dt * 2.2) this.pop();
    p.flameT = Math.max(0, p.flameT - dt);
    const trg = p.v < 1.2 ? 0.1 + (wantGas ? 0.3 : 0) : 0.28 + 0.72 * (gf - g) + (p.nitroOn ? 0.06 : 0);
    p.rpm += (clamp(trg, 0.08, 1) - p.rpm) * Math.min(1, dt * 9);

    // --- lateral
    const latMax = (6.8 - Math.min(p.v / topMS, 1) * 2.4) * st.handling;
    const slipF = p.slip > 0 ? 0.3 : 1;
    p.slip = Math.max(0, p.slip - dt);
    const tgt = steerIn * latMax;
    const steerRate = steerIn === 0 ? 20 : 15; // crisp auto-centre, near-instant lane changes
    p.vx += (tgt - p.vx) * Math.min(1, dt * steerRate * Math.sqrt(st.handling) * slipF);
    if (p.slip > 0) p.vx += p.slipDir * 7 * dt;
    p.x += p.vx * dt;
    if (alive && Math.abs(p.x) > 8.55 && p.v > 8 && Math.random() < 0.7) { this.emit(p.x + Math.sign(p.x) * 0.3, 0.2, 0.4, 3, [1, 0.7, 0.25], 2.5, 2); p.shake = Math.max(p.shake, 0.3); }
    if (p.x > 8.55) { p.x = 8.55; p.vx = Math.min(0, p.vx) * 0.2; } else if (p.x < -8.55) { p.x = -8.55; p.vx = Math.max(0, p.vx) * 0.2; }
    p.lean = lerp(p.lean, -clamp(p.vx / 7, -1, 1) * 0.55, Math.min(1, dt * 12));
    p.yaw = lerp(p.yaw, -p.vx * 0.02, Math.min(1, dt * 8));
    audio.screechSet(p.slip > 0 || (wantBrake && p.v > 22) ? clamp(p.v / 30, 0.2, 1) : 0);

    // --- wheelie
    const canW = alive && p.v > 7 && !wantBrake && p.wheelieCd <= 0;
    if (input.wheelie && canW) { p.wheelieHold += dt; if (p.wheelieHold > 6.5) { p.wheelieCd = 2.2; p.wheelieHold = 0; this.events.onToast('Wheelie cooldown…', 'info'); } } else p.wheelieHold = 0;
    p.wheelieCd = Math.max(0, p.wheelieCd - dt);
    const wTarget = input.wheelie && canW && p.wheelieHold > 0 ? 0.38 + 0.3 * BIKES[r.bike].wheelieTorque : 0;
    p.wheelie += (wTarget - p.wheelie) * Math.min(1, dt * (wTarget > 0 ? 4 : 6));
    if (p.wheelie > 0.25 && alive) {
      r.wheelieTime += dt; r.score += 60 * r.mult * dt * (r.twoWay ? 1.5 : 1); p.nitro = Math.min(100, p.nitro + 9 * st.nitroRefill * dt);
    }

    // --- score / combo
    if (alive) {
      r.score += p.v * 3.6 * dt * r.mult * (r.twoWay ? 1.5 : 1) * 0.35;
      if (r.comboT > 0) { r.comboT -= dt; if (r.comboT <= 0 && r.comboPts > 0) { r.comboPts = Math.floor(r.comboPts / 2); r.comboT = r.comboPts > 0 ? 4 : 0; r.mult = Math.min(7, 1 + Math.floor(r.comboPts / 2)); } }
    }

    // --- 1 km split markers
    if (alive && r.dist >= (r.lastKm + 1) * 1000) {
      r.lastKm++; const sp = r.t - r.lastSplit; r.lastSplit = r.t;
      r.splitTxt = `KM ${r.lastKm} · ${Math.floor(sp / 60)}:${String(Math.floor(sp % 60)).padStart(2, '0')}`;
      this.events.onToast(`${r.splitTxt}  split`, 'good'); r.score += 500 * r.mult;
    }

    // --- world & petrol
    this.updateEnvAndWorld(dt, p.v);
    if (alive) this.stationLogic(dt);
    if (alive) this.challanLogic();

    // --- spawns
    if (alive) {
      const diff = clamp(r.dist / 7000, 0, 1);
      this.spawnT -= dt * (0.6 + p.v / 28);
      if (this.spawnT <= 0) { this.spawnT = lerp(1.7, 0.85, diff) / TRACKS[r.track].density; this.spawnVeh(rnd(330, 400)); }
      while (this.dist + 380 > this.nextHazD) { this.spawnHaz(); this.nextHazD += rnd(55, 120) / (0.8 + diff * 0.5); }
      if (r.mode === 'escape') while (this.dist + 370 > this.nextPickD) { this.spawnBox(); this.nextPickD += rnd(170, 260); }
    }
    this.updateTraffic(dt, true);
    if (alive) { this.updateHazards(dt); this.updatePicks(dt); }
    this.updateTraps(dt);
    if (r.mode === 'escape') this.updatePolice(dt, alive);

    // --- crash tumble
    if (p.tumble > 0) {
      p.tumble -= dt * 0.7; const rig = this.rig!;
      rig.root.position.x += p.tumbleV.x * dt; rig.root.position.y = Math.max(0, rig.root.position.y + p.tumbleV.y * dt); p.tumbleV.y -= 14 * dt;
      if (rig.root.position.y <= 0) { p.tumbleV.y *= -0.3; }
      rig.root.rotation.z += 7 * dt; rig.root.rotation.x += 4 * dt;
    } else if (this.rig) { this.rig.root.position.set(0, 0, 0); this.rig.root.rotation.x = 0; this.rig.root.rotation.z = 0; }
    this.animateBike(dt);

    audio.updateEngine(p.rpm, wantGas ? 1 : 0.25, !alive && r.cause !== 'fuel');
    if (r.mode === 'escape' && this.pol.active) {
      const vol = clamp(1.1 - Math.abs(this.pol.gap) / 170, 0.05, 1);
      audio.sirenSet(alive, vol, r.wanted);
    }

    // --- hud
    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.1; this.pushHud(); }

    if (r.ended) {
      r.endT -= dt;
      if (r.endT <= 0 && r.endT > -0.5) this.finalize();
    }
  }

  private pushHud() {
    const r = this.run!, p = this.p;
    const spend = r.fuelSpent; const topMS = r.stats.topSpeed / 3.6;
    const radar: { x: number; z: number; k: number }[] = [];
    for (const e of this.veh) { const z = this.dist - e.d; if (z > -95 && z < 30) radar.push({ x: e.x - p.x, z, k: e.dir === -1 ? 2 : 1 }); }
    if (this.pol.active) radar.push({ x: this.pol.x - p.x, z: this.pol.gap, k: 3 });
    const live = Math.floor(r.score / 25) + r.closeCalls * 10 + r.escapes * 150 - Math.round(spend);
    this.events.onHud({
      speed: Math.round(p.v * 3.6), gear: p.gear, rpm: p.rpm, fuel: p.fuel, nitro: p.nitro, score: Math.floor(r.score), mult: r.mult,
      multT: r.comboT > 0 ? clamp(r.comboT / 7, 0, 1) : 0, pkr: Math.max(0, r.wallet + live), dist: r.dist, wanted: r.wanted, tools: [...r.tools],
      policeGap: this.pol.active ? this.pol.gap : -1, wheelie: p.wheelie > 0.25, nitroOn: p.nitroOn, time: r.t, mode: r.mode, fpv: this.camMode === 'fpv', lowFuel: p.fuel < 22,
      nickname: getSave().nickname, count: r.cd > 0 ? Math.ceil(r.cd) : r.goT > 0 ? 0 : -1, draft: p.draft, shift: p.rpm > 0.9 ? 2 : p.rpm > 0.8 ? 1 : 0, speedFrac: clamp(p.v / topMS, 0, 1.3), radar, split: r.splitTxt,
    });
  }

  private hornEffect() {
    for (const e of this.veh) if (e.dir === 1 && Math.abs(e.x - this.p.x) < 2 && e.d > this.dist && e.d - this.dist < 32) { e.speed = Math.min(e.v.speed[1] * 1.15, e.speed + 3); e.yieldFlag = true; }
  }
  private flashEffect() {
    for (const e of this.veh) if (e.dir === 1 && Math.abs(e.x - this.p.x) < 2.2 && e.d > this.dist && e.d - this.dist < 48) { e.yieldFlag = true; e.changeT = 0; }
  }

  private stationLogic(dt: number) {
    const r = this.run!, p = this.p;
    const z = this.world.stationAt(p.x);
    if (z.inside) {
      if (!p.inStation) { p.inStation = true; p.filled = 0; p.fullShown = false; this.events.onToast('PETROL PUMP — slow down to fill up', 'info'); }
      const want = 100 - p.fuel;
      if (want > 0.2) {
        const rate = 48 * (p.v < 14 ? 1.7 : 1);
        const price = 3.2; // PKR per % of tank
        const live = Math.floor(r.score / 25) + r.closeCalls * 10 + r.escapes * 150 - Math.round(r.fuelSpent);
        const avail = Math.max(0, r.wallet + live);
        let add = Math.min(want, rate * dt);
        if (avail < add * price) add = avail / price;
        if (add > 0.001) {
          if (!p.refueling) { p.refueling = true; audio.refuel(); }
          p.fuel += add; p.filled += add; r.fuelSpent += add * price;
        } else if (!p.fullShown && avail < 1) { p.fullShown = true; this.events.onToast('Not enough PKR for petrol!', 'bad'); }
      } else if (!p.fullShown) { p.fullShown = true; this.events.onToast('+FUEL FULL', 'good'); }
      if (p.fuel > 99.5 && !p.fullShown) { p.fullShown = true; this.events.onToast('+FUEL FULL', 'good'); }
    } else if (p.inStation) {
      p.inStation = false; p.refueling = false;
      if (p.filled > 8) { r.refuels++; this.events.onToast(`Refuelled +${Math.round(p.filled)}%`, 'good'); }
      p.wheelieToast = false;
    }
  }

  private challanLogic() {
    const r = this.run!, p = this.p;
    const cs = this.world.challanCrossing();
    if (cs) {
      cs.challanDone = true;
      const any = cs.lanesActive.some(Boolean);
      if (this.world.laneActive(cs, p.x)) {
        r.score = 0; r.challans++; p.flashT = 0.2;
        audio.shutter(); audio.ticket(); this.events.onFlash('camera');
        this.events.onToast('TRAFFIC E-TICKET — Score Wiped!', 'bad');
      } else if (any) {
        r.cameraDodges++; r.score += 250 * r.mult;
        this.events.onToast('E-CHALLAN CAMERA DODGED  +' + 250 * r.mult, 'good');
      }
    }
    const mask = this.world.upcomingActiveMask();
    if (mask && !this.warnedChallan && this.world.nextChallanDist() < 150) { this.warnedChallan = true; this.events.onToast('E-CHALLAN CAMERA AHEAD — avoid the red lanes!', 'warn'); }
    if (!mask) this.warnedChallan = false;
  }
  warnedChallan = false;

  private updateHazards(dt: number) {
    const p = this.p, r = this.run!;
    for (let i = this.haz.length - 1; i >= 0; i--) {
      const h = this.haz[i]; const z = this.dist - h.d;
      h.mesh.position.z = z;
      if (!h.hit && Math.abs(z) < (h.type === 'breaker' ? 1.1 : 0.9)) {
        const inX = h.type === 'breaker' ? true : Math.abs(h.x - p.x) < h.r + 0.25;
        if (inX) {
          h.hit = true;
          const kmh = p.v * 3.6;
          const jumped = p.wheelie > 0.3 && p.v > 14 && h.type !== 'oil';
          if (jumped) { this.events.onToast('WHEELIE CLEAR!', 'good'); r.score += 100 * r.mult; }
          else if (h.type === 'oil') { p.slip = 1.3; p.slipDir = Math.random() < 0.5 ? -1 : 1; r.comboPts = 0; r.mult = 1; this.events.onToast('OIL SLICK — combo lost!', 'bad'); audio.screechSet(1); this.emit(p.x, 0.1, 0, 14, [0.6, 0.6, 0.7], 3, 1); }
          else if (kmh > (h.type === 'breaker' ? 45 : 25)) {
            p.shake = Math.max(p.shake, h.type === 'breaker' ? 0.55 : 0.8); p.v *= h.type === 'breaker' ? 0.9 : 0.84; p.pitchKick = 1;
            r.comboPts = Math.max(0, h.type === 'breaker' ? r.comboPts - 2 : 0); r.mult = Math.min(7, 1 + Math.floor(r.comboPts / 2)); r.comboT = r.comboPts > 0 ? r.comboT : 0;
            p.spv += h.type === 'breaker' ? 1.3 : 0.9; audio.rattle(); this.emit(p.x, 0.15, 0, 22, [1, 0.7, 0.25], 4, 3); this.emit(p.x, 0.1, 0, 10, [0.55, 0.5, 0.4], 3, 1);
            this.events.onToast(h.type === 'pothole' ? 'POTHOLE! Combo eaten' : h.type === 'manhole' ? 'OPEN MANHOLE! Combo eaten' : 'SPEED BREAKER! Combo hit', 'bad');
          }
        }
      }
      if (z > 30) { h.mesh.visible = false; this.hazPool[h.type].push(h.mesh); this.haz.splice(i, 1); }
    }
    void dt;
  }

  private updatePicks(dt: number) {
    const p = this.p, r = this.run!;
    for (let i = this.picks.length - 1; i >= 0; i--) {
      const b = this.picks[i]; const z = this.dist - b.d;
      b.t += dt; b.g.position.set(b.x, 0.15 + Math.sin(b.t * 3) * 0.08, z); b.g.rotation.y = b.t * 1.6;
      if (!b.taken && Math.abs(z) < 1.2 && Math.abs(b.x - p.x) < 1.0) {
        b.taken = true; b.g.visible = false;
        const roll = Math.random(); const tool: ToolKind = roll < 0.3 ? 'spikes' : roll < 0.55 ? 'oil' : roll < 0.75 ? 'fake' : 'nitro';
        if (r.tools.length >= 3) r.tools.shift();
        r.tools.push(tool); audio.pickup();
        this.events.onToast(`BOX: ${({ spikes: 'SPIKES', oil: 'OIL SLICK', fake: 'FAKE BOX', nitro: 'NITRO BURST' })[tool]} — press E`, 'good');
      }
      if (z > 30 || b.taken) { b.g.visible = false; this.pickPool.push(b.g); this.picks.splice(i, 1); }
    }
  }

  private updateTraps(dt: number) {
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i]; const z = this.dist - t.d;
      t.g.position.z = z;
      if (z > 40) { this.scene.remove(t.g); this.traps.splice(i, 1); }
    }
    void dt;
  }

  /* --------------------------------------------------------------- police */
  private updatePolice(dt: number, alive: boolean) {
    const r = this.run!, p = this.p, pol = this.pol, pr = this.police!;
    if (!pol.active) return;
    const polTop = (r.stats.topSpeed / 3.6) * (0.8 + 0.035 * r.wanted);
    pol.slowT = Math.max(0, pol.slowT - dt); pol.skidT = Math.max(0, pol.skidT - dt);
    let tv = clamp(p.v + (46 - pol.gap) * 0.16, 14, polTop);
    if (pol.slowT > 0) tv *= 0.4;
    if (pol.skidT > 0) tv *= 0.55;
    if (!alive) tv = 0;
    // avoid traffic
    let tx = p.x;
    if (pol.skidT > 0) tx = pol.x + Math.sin(this.clock * 9) * 2.5;
    const pd = this.dist - pol.gap;
    for (const e of this.veh) if (Math.abs(e.x - pol.x) < 2.3 && e.d > pd && e.d - pd < 22) {
      tv = Math.min(tv, Math.max(6, e.speed + 1.5));
      tx = pol.x + (pol.x > 0 ? -3.6 : 3.6);
      if (Math.abs(tx) > 8) tx = pol.x > 0 ? -5.4 : 5.4;
    }
    pol.v += clamp(tv - pol.v, -14 * dt, 9 * dt);
    pol.gap += (p.v - pol.v) * dt;
    const cut = pol.gap < 5 && p.v < pol.v;
    pol.x += clamp(tx - pol.x, -(cut ? 7 : 3.4 + r.wanted * 0.35) * dt, (cut ? 7 : 3.4 + r.wanted * 0.35) * dt);
    pr.root.position.set(pol.x, 0, pol.gap);
    pr.root.rotation.y = clamp((tx - pol.x) * -0.05, -0.15, 0.15) + (pol.skidT > 0 ? Math.sin(this.clock * 12) * 0.25 : 0);
    // flashing lights
    const ph = Math.floor(this.clock * 6) % 2 === 0;
    pr.red.emissiveIntensity = ph ? 3 : 0.2; pr.blue.emissiveIntensity = ph ? 0.2 : 3;
    (pr.redGlow.material as THREE.MeshBasicMaterial).opacity = ph ? 0.9 : 0.05; (pr.blueGlow.material as THREE.MeshBasicMaterial).opacity = ph ? 0.05 : 0.9;
    pr.light.visible = this.settings.quality !== 'low';
    pr.light.color.set(ph ? 0xff1020 : 0x2040ff); pr.light.intensity = 90;
    for (const w of pr.wheels) w.rotation.x -= (pol.v / 0.42) * dt;
    // traps
    for (const t of this.traps) if (!t.used && Math.abs(t.x - pol.x) < 2.1 && Math.abs(t.d - pd) < 2.4) {
      t.used = true;
      if (t.kind === 'spikes') { pol.slowT = 3.2; this.events.onToast('SPIKES! Dala tyres burst!', 'good'); audio.crash(); }
      else if (t.kind === 'oil') { pol.skidT = 2.8; this.events.onToast('Dala skidding on oil!', 'good'); }
      else { pol.slowT = 1.4; this.events.onToast('Dala slowed by the fake box!', 'good'); }
      t.g.visible = false;
    }
    if (!alive) return;
    // busted?
    if (Math.abs(pol.gap) < 2.3 && Math.abs(pol.x - p.x) < 1.9) { this.events.onFlash('crash'); this.crash(null, 'busted'); return; }
    // out of sight → escape
    if (pol.gap > 105) pol.lostT += dt; else pol.lostT = Math.max(0, pol.lostT - dt * 2);
    if (pol.lostT > 5) {
      pol.lostT = 0; r.escapes++; r.wanted = Math.min(5, r.wanted + 1); r.score += 1500 * r.mult;
      pol.gap = 40; pol.v = Math.max(pol.v, 16);
      audio.wanted();
      this.events.onToast(`ESCAPED! WANTED ${'★'.repeat(r.wanted)} — they\u2019re angrier now`, 'warn');
    }
  }

  /* ------------------------------------------------------------------ fx */
  private pop() {
    this.p.flameT = 0.11; audio.pop();
    this.emit(this.p.x + 0.16, 0.35, 1.9, 6, [1, 0.55, 0.15], 0.9, 0.5);
  }

  private emit(x: number, y: number, z: number, n: number, col: [number, number, number], spread: number, up: number) {
    const P = this.parts; let k = 0;
    for (let i = 0; i < P.n && k < n; i++) if (P.life[i] <= 0) {
      P.life[i] = rnd(0.35, 0.8);
      P.pos[i * 3] = x + rnd(-0.3, 0.3); P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z + rnd(-0.3, 0.3);
      P.vel[i * 3] = rnd(-spread, spread); P.vel[i * 3 + 1] = rnd(0.5, 1) * up * 2.2; P.vel[i * 3 + 2] = rnd(-spread, spread) * 0.6;
      P.col[i * 3] = col[0]; P.col[i * 3 + 1] = col[1]; P.col[i * 3 + 2] = col[2]; k++;
    }
  }

  private updateFx(dt: number) {
    const P = this.parts; const p = this.p;
    // skid marks stay glued to the road
    this.skid.position.z = this.dist; this.skid.visible = this.view !== 'garage' && this.skidAny;
    this.updateLampLights();
    const dz = this.view === 'play' || this.view === 'menu' ? p.v * dt : 0;
    for (let i = 0; i < P.n; i++) {
      if (P.life[i] <= 0) { P.pos[i * 3 + 1] = -100; continue; }
      P.life[i] -= dt;
      if (P.pos[i * 3 + 2] > 2.5) { P.life[i] = 0; continue; }
      P.vel[i * 3 + 1] -= 9 * dt;
      P.pos[i * 3] += P.vel[i * 3] * dt; P.pos[i * 3 + 1] = Math.max(0.02, P.pos[i * 3 + 1] + P.vel[i * 3 + 1] * dt); P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt + dz;
    }
    (P.pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (P.pts.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    // exhaust sparks when nitro, dust when wheelie
    if (this.view === 'play' && this.run && !this.run.ended) {
      if (p.nitroOn && Math.random() < 0.6) this.emit(p.x + 0.16, 0.3, 1.8, 1, [0.4, 0.7, 1], 0.5, 0.2);
      if (p.braking && p.v > 12 && Math.random() < 0.5) this.emit(p.x, 0.05, 0.6, 1, [0.5, 0.5, 0.5], 1, 0.4);
    }
    p.shake = Math.max(0, p.shake - dt * 2.2); p.pitchKick = Math.max(0, p.pitchKick - dt * 3);
  }

  private updateLampLights() {
    const n = this.settings.quality === 'ultra' ? 3 : 0;
    const power = this.view === 'garage' ? 0 : this.env.cfg.lamps;
    const spots = n > 0 && power > 0.25 ? this.world.nearestLamps(n) : [];
    this.lampLights.forEach((l, i) => {
      const s = spots[i];
      if (!s) { l.visible = false; l.intensity = 0; return; }
      l.visible = true; l.position.copy(s.pos); l.color.setHex(s.color); l.intensity = 38 * power; l.distance = 30;
    });
  }

  /* -------------------------------------------------------------- camera */
  private updateCamera(dt: number) {
    const cam = this.camera, p = this.p;
    if (this.view === 'garage') {
      cam.position.lerp(this.tv1.set(0.0, 1.15, 3.7), Math.min(1, dt * 4));
      cam.lookAt(0, 0.62, 0); cam.fov = 38; cam.updateProjectionMatrix(); cam.rotation.z = 0;
      if (this.fpv) this.fpv.group.visible = false; if (this.rig) this.rig.root.visible = true;
      return;
    }
    const sp = clamp(p.v / (this.stats.topSpeed / 3.6), 0, 1.3);
    const nitroWarp = p.nitroOn ? 9 : 0;
    let mode = this.view === 'menu' ? 'showcase' : this.camMode;
    const spE = Math.min(1, sp); let tFov = 62 + 17 * spE * spE * (3 - 2 * spE) + nitroWarp;
    const shake = p.shake * 0.12;
    const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
    const sw = this.camSwitchT > 0; this.camSwitchT = Math.max(0, this.camSwitchT - dt);
    const k = Math.min(1, dt * (sw ? 3 : 6));
    let roll = 0;
    const fpvOn = mode === 'fpv' && this.camSwitchT < 0.35;
    if (this.fpv) this.fpv.group.visible = fpvOn;
    if (this.rig) this.rig.root.visible = !fpvOn || this.run?.ended === true;
    if (mode === 'showcase') {
      const a = Math.sin(this.showcaseT * 0.25) * 0.9 + 0.5;
      const rad = 4.2 + Math.sin(this.showcaseT * 0.17) * 0.6;
      const ca = Math.cos(a), sa = Math.sin(a);
      const ty = 1.3 + Math.sin(this.showcaseT * 0.3) * 0.3;
      this.camPos.lerp(this.tv1.set(p.x + sa * rad, ty, ca * rad), Math.min(1, dt * 3));
      // look slightly left of the bike so it sits on the right of the frame (menu panel is on the left)
      this.camLook.set(p.x - ca * 1.7, 0.75, 0.4 + sa * 1.7);
      tFov = 52 + sp * 6; mode = 'chase';
      cam.position.copy(this.camPos);
    } else if (mode === 'chase') {
      const tgt = this.tv1.set(p.x * 0.86, 1.5 + p.wheelie * 0.6, 3.6 + p.wheelie * 0.9);
      this.camPos.lerp(tgt, Math.min(1, k * 0.8)); this.camLook.set(p.x * 0.93, 0.92, -7);
      roll = -p.lean * 0.22;
      cam.position.copy(this.camPos);
    } else if (mode === 'low') {
      const tgt = this.tv1.set(p.x * 0.9 + p.vx * 0.05, 0.55, 3.0);
      this.camPos.lerp(tgt, k); this.camLook.set(p.x, 0.62, -10);
      tFov += 10; roll = -p.lean * 0.3;
      cam.position.copy(this.camPos);
    } else {
      const bobF = 6 + sp * 12, bobA = 0.006 + sp * 0.012;
      const tgt = this.tv1.set(p.x + Math.cos(this.clock * bobF * 0.5) * bobA * 0.5, 1.36 - p.wheelie * 0.2 + Math.sin(this.clock * bobF) * bobA - p.sp * 0.3, 0.15);
      this.camPos.lerp(tgt, Math.min(1, dt * (sw ? 3.5 : 14))); this.camLook.set(p.x + p.vx * 0.15, 1.2 + p.wheelie * 6, -22);
      tFov = 74 + sp * 12 + nitroWarp; roll = -p.lean * 0.55;
      cam.position.copy(this.camPos);
    }
    cam.position.x += sx; cam.position.y += sy + p.pitchKick * Math.sin(this.clock * 40) * 0.03;
    if (this.run?.ended && this.p.tumble > 0) { this.camLook.x = this.rig!.root.position.x + p.x; }
    cam.lookAt(this.camLook);
    cam.rotation.z += roll;
    this.fov = lerp(this.fov, tFov, Math.min(1, dt * 4));
    if (Math.abs(cam.fov - this.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    void basic; void SEG_LEN;
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf);
    this.resizeObs?.disconnect();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    audio.stopEngine(); audio.sirenSet(false, 0, 0); audio.stopRadio();
    this.composer?.dispose();
    this.renderer.dispose();
  }
}
