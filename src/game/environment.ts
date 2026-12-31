import * as THREE from 'three';
import type { TimeMode } from '../types';
import { glowTex } from './textures';

export interface EnvCfg {
  skyTop: number; skyMid: number; skyBottom: number; fog: number; fogDensity: number;
  sunColor: number; sunInt: number; sunDir: [number, number, number];
  hemiSky: number; hemiGround: number; hemiInt: number; exposure: number;
  lamps: number; windows: number; stars: boolean; rain: boolean; headlights: boolean;
  sunDisc: boolean; bloom: number; envInt: number;
}

export const ENVS: Record<Exclude<TimeMode, 'auto'>, EnvCfg> = {
  day: {
    skyTop: 0x2f6fc4, skyMid: 0x7fb4e6, skyBottom: 0xd5e6f2, fog: 0xc3d8ea, fogDensity: 0.0024,
    sunColor: 0xfff1d8, sunInt: 3.2, sunDir: [0.45, 0.8, -0.35], hemiSky: 0xbdd8ff, hemiGround: 0x6d6a5c, hemiInt: 1.1,
    exposure: 1.0, lamps: 0, windows: 0, stars: false, rain: false, headlights: false, sunDisc: true, bloom: 0.12, envInt: 0.7,
  },
  sunset: {
    skyTop: 0x486fa6, skyMid: 0xf0a468, skyBottom: 0xffdca2, fog: 0xf0b98a, fogDensity: 0.0034,
    sunColor: 0xffb468, sunInt: 3.0, sunDir: [0.35, 0.2, -0.9], hemiSky: 0xffb98a, hemiGround: 0x4a3a46, hemiInt: 0.85,
    exposure: 1.0, lamps: 0.55, windows: 0.35, stars: false, rain: false, headlights: false, sunDisc: true, bloom: 0.35, envInt: 0.7,
  },
  night: {
    skyTop: 0x03050e, skyMid: 0x0b1226, skyBottom: 0x1b2442, fog: 0x141c38, fogDensity: 0.0026,
    sunColor: 0x9bb0ff, sunInt: 0.9, sunDir: [-0.4, 0.8, -0.3], hemiSky: 0x6a7cc0, hemiGround: 0x2a2a36, hemiInt: 1.15,
    exposure: 1.45, lamps: 1, windows: 1, stars: true, rain: false, headlights: true, sunDisc: false, bloom: 0.55, envInt: 0.35,
  },
  rain: {
    skyTop: 0x76828d, skyMid: 0x9aa6b0, skyBottom: 0xc2ccd3, fog: 0xaeb9c1, fogDensity: 0.0036,
    sunColor: 0xaab8c8, sunInt: 0.9, sunDir: [0.2, 0.8, -0.3], hemiSky: 0xc4d0da, hemiGround: 0x4a4c4e, hemiInt: 1.35,
    exposure: 1.15, lamps: 0.8, windows: 0.5, stars: false, rain: true, headlights: true, sunDisc: false, bloom: 0.45, envInt: 0.6,
  },
};

const skyVert = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.9999; }`;
const skyFrag = `
varying vec3 vDir;
uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunCol; uniform float disc; uniform float hdr; uniform float lampGlow;
void main(){
  float h = clamp(vDir.y, -0.2, 1.0);
  vec3 c = mix(bottom, mid, smoothstep(0.0, 0.22, h));
  c = mix(c, top, smoothstep(0.18, 0.85, h));
  float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
  // aerial perspective: a thin hazy band hugging the horizon in the sun's colour
  float haze = exp(-abs(vDir.y) * 11.0);
  c = mix(c, bottom * 1.08 + sunCol * 0.08 * pow(s, 3.0), haze * 0.55);
  // atmospheric scattering halo + bright core + disc (HDR in the reflection probe, so chrome/paint get a real specular hit)
  c += sunCol * (pow(s, 5.0) * 0.22 + pow(s, 32.0) * 0.32 + pow(s, 400.0) * 0.6);
  c += sunCol * disc * smoothstep(0.9987, 0.9996, s) * (3.0 + hdr * 12.0);
  // distant streetlights / city glow ring, only seen by the reflection probe (adds spec highlights on wet asphalt + chrome)
  if (hdr > 0.5 && lampGlow > 0.01) {
    float az = atan(vDir.x, vDir.z); float cell = fract(az * 22.0 / 6.2831853);
    float row = smoothstep(0.012, 0.0, abs(vDir.y - 0.07)) + smoothstep(0.012, 0.0, abs(vDir.y - 0.16)) * 0.6;
    float dot_ = smoothstep(0.32, 0.0, abs(cell - 0.5));
    c += vec3(1.0, 0.72, 0.4) * row * dot_ * lampGlow * 14.0;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const FLARE_T = [0, 0.45, 0.8, -0.35]; const FLARE_O = [0.3, 0.1, 0.08, 0.05];
export class Environment {
  scene: THREE.Scene;
  skyMesh: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  stars: THREE.Points;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  rain: THREE.LineSegments;
  splash: THREE.Points;
  cfg: EnvCfg = ENVS.day;
  key: Exclude<TimeMode, 'auto'> = 'day';
  private rainPos: Float32Array;
  private rainN = 1600;
  private splashPos: Float32Array;
  private pmrem: THREE.PMREMGenerator;
  flares: THREE.Sprite[] = [];
  /** denser fog on Low/Medium hides the shorter draw distance */
  fogMul = 1;
  private t1 = new THREE.Vector3(); private t2 = new THREE.Vector3(); private t3 = new THREE.Vector3(); private t4 = new THREE.Vector3();
  private envRT: THREE.WebGLRenderTarget | null = null;
  rainOn = false;
  sunDirV = new THREE.Vector3();

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bottom: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, disc: { value: 1 }, hdr: { value: 0 }, lampGlow: { value: 0 },
      },
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), this.skyMat);
    this.skyMesh.frustumCulled = false; this.skyMesh.renderOrder = -10;
    scene.add(this.skyMesh);

    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.random() * 0.95 + 0.05, r = 850;
      sp[i * 3] = Math.cos(u) * Math.sqrt(1 - v * v) * r; sp[i * 3 + 1] = v * r; sp[i * 3 + 2] = Math.sin(u) * Math.sqrt(1 - v * v) * r;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, depthWrite: false, transparent: true, opacity: 0.85 }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -9;
    scene.add(this.stars);

    // sun bloom sprites (large soft glow + lens-flare ghosts along the line to screen centre)
    const mk = (s: number, o: number) => { const sp2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, fog: false, opacity: o })); sp2.scale.setScalar(s); sp2.renderOrder = -8; sp2.frustumCulled = false; scene.add(sp2); return sp2; };
    this.flares = [mk(300, 0.3), mk(60, 0.1), mk(30, 0.08), mk(90, 0.05)];
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera; sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 160;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun); scene.add(this.sun.target);

    this.rainPos = new Float32Array(this.rainN * 6);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xd8e4ee, transparent: true, opacity: 0.2, fog: false, depthWrite: false }));
    this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain);
    for (let i = 0; i < this.rainN; i++) this.resetDrop(i, true);

    this.splashPos = new Float32Array(160 * 3);
    const spg = new THREE.BufferGeometry(); spg.setAttribute('position', new THREE.BufferAttribute(this.splashPos, 3));
    this.splash = new THREE.Points(spg, new THREE.PointsMaterial({ color: 0xdde8f2, size: 0.07, map: glowTex(), alphaTest: 0.02, transparent: true, opacity: 0.7, depthWrite: false }));
    this.splash.frustumCulled = false; this.splash.visible = false; scene.add(this.splash);
  }

  private resetDrop(i: number, any: boolean) {
    const x = (Math.random() - 0.5) * 30, z = -Math.random() * 60 + 6, y = any ? Math.random() * 18 : 16 + Math.random() * 4;
    const o = i * 6;
    this.rainPos[o] = x; this.rainPos[o + 1] = y; this.rainPos[o + 2] = z;
    this.rainPos[o + 3] = x + 0.06; this.rainPos[o + 4] = y - 0.7; this.rainPos[o + 5] = z + 0.25;
  }

  apply(key: Exclude<TimeMode, 'auto'>) {
    this.key = key;
    const c = ENVS[key]; this.cfg = c;
    const u = this.skyMat.uniforms;
    u.top.value.set(c.skyTop); u.mid.value.set(c.skyMid); u.bottom.value.set(c.skyBottom);
    this.sunDirV.set(...c.sunDir).normalize();
    u.sunDir.value.copy(this.sunDirV); u.sunCol.value.set(c.sunColor).multiplyScalar(key === 'night' ? 0.25 : 1);
    u.disc.value = c.sunDisc ? 1 : 0;
    this.stars.visible = c.stars;
    this.hemi.color.set(c.hemiSky); this.hemi.groundColor.set(c.hemiGround); this.hemi.intensity = c.hemiInt;
    this.sun.color.set(c.sunColor); this.sun.intensity = c.sunInt;
    // aerial perspective: fog takes the horizon colour so distant buildings melt into the sky
    this.scene.fog = new THREE.FogExp2(new THREE.Color(c.fog).lerp(new THREE.Color(c.skyBottom), 0.55), c.fogDensity * this.fogMul);
    this.rainOn = c.rain; this.rain.visible = c.rain; this.splash.visible = c.rain;
    // reflections environment (sky only)
    const es = new THREE.Scene();
    const em = this.skyMat.clone(); em.uniforms.hdr = { value: 1 }; em.uniforms.lampGlow = { value: c.lamps };
    const m = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), em);
    es.add(m);
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromScene(es, 0.02, 1, 100);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = c.envInt;
    m.geometry.dispose(); (m.material as THREE.Material).dispose();
  }

  update(dt: number, cam: THREE.Camera, bikeX: number, speed: number, shadowsOn: boolean) {
    this.skyMesh.position.copy(cam.position); this.stars.position.copy(cam.position);
    // lens flare: strongest when looking towards the low sun
    const fw = this.t1; cam.getWorldDirection(fw);
    const facing = Math.max(0, fw.dot(this.sunDirV));
    const on = this.cfg.sunDisc && this.sunDirV.y > -0.02;
    if (!on || facing < 0.35) { for (const f of this.flares) f.visible = false; } else {
    const sunW = this.t2.copy(cam.position).addScaledVector(this.sunDirV, 800);
    const ndc = this.t3.copy(sunW).project(cam as THREE.PerspectiveCamera);
    const inFront = ndc.z < 1;
    this.flares.forEach((f, i) => {
      f.visible = inFront;
      const t = FLARE_T[i];
      if (i === 0) f.position.copy(sunW); else { const p2 = this.t4.set(ndc.x * (1 - t * 1.6), ndc.y * (1 - t * 1.6), 0.5).unproject(cam as THREE.PerspectiveCamera); f.position.copy(cam.position).addScaledVector(p2.sub(cam.position).normalize(), 790); }
      (f.material as THREE.SpriteMaterial).color.set(this.cfg.sunColor);
      (f.material as THREE.SpriteMaterial).opacity = FLARE_O[i] * Math.pow(facing, 4) * (this.key === 'sunset' ? 1.0 : 0.6);
    });
    }
    // sun follows bike so the shadow frustum covers the action
    this.sun.position.set(bikeX + this.sunDirV.x * 70, this.sunDirV.y * 70, this.sunDirV.z * 70);
    this.sun.target.position.set(bikeX, 0, -8);
    this.sun.castShadow = shadowsOn;
    if (this.rainOn) {
      const dz = speed * dt;
      for (let i = 0; i < this.rainN; i++) {
        const o = i * 6;
        const fall = 22 * dt;
        this.rainPos[o + 1] -= fall; this.rainPos[o + 2] += dz;
        // thin streak: head = drop, tail trails up and *behind* (further from camera) by an amount that grows with bike speed
        this.rainPos[o + 3] = this.rainPos[o] + 0.015; this.rainPos[o + 4] = this.rainPos[o + 1] + 0.42; this.rainPos[o + 5] = this.rainPos[o + 2] - (0.08 + speed * 0.02);
        if (this.rainPos[o + 1] < 0 || this.rainPos[o + 2] > 8) this.resetDrop(i, false);
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
      this.rain.position.set(cam.position.x, 0, 0);
      for (let i = 0; i < 160; i++) {
        if (Math.random() < 0.35) { this.splashPos[i * 3] = (Math.random() - 0.5) * 16; this.splashPos[i * 3 + 1] = 0.04 + Math.random() * 0.1; this.splashPos[i * 3 + 2] = -Math.random() * 40 + 3; }
      }
      this.splash.geometry.attributes.position.needsUpdate = true;
      this.splash.position.set(cam.position.x, 0, 0);
    }
  }
}
