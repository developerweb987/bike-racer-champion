import type { BikeId } from '../types';

interface EngineProfile {
  idle: number; max: number; mainMul: number; sub: number; buzz: number;
  cutLo: number; cutHi: number; chop: number; gain: number; q: number;
}
const PROFILES: Record<BikeId, EngineProfile> = {
  cd70: { idle: 1800, max: 9500, mainMul: 1.0, sub: 0.18, buzz: 0.5, cutLo: 1500, cutHi: 4200, chop: 0.22, gain: 0.22, q: 3 },
  cg125: { idle: 1400, max: 8500, mainMul: 0.72, sub: 0.65, buzz: 0.12, cutLo: 600, cutHi: 2300, chop: 0.6, gain: 0.34, q: 5 },
  gs150: { idle: 1700, max: 11000, mainMul: 1.15, sub: 0.28, buzz: 0.32, cutLo: 1400, cutHi: 6500, chop: 0.08, gain: 0.24, q: 2 },
};

// Hijaz-flavoured scale (semitones from root)
const SCALE = [0, 1, 4, 5, 7, 8, 11, 12, 13, 16];

class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode; game!: GainNode; radioBus!: GainNode;
  private noiseBuf!: AudioBuffer;
  private eng: {
    main: OscillatorNode; sub: OscillatorNode; buzz: OscillatorNode; lfo: OscillatorNode;
    lfoGain: GainNode; filter: BiquadFilterNode; out: GainNode; chopGain: GainNode; prof: EngineProfile; exh: number;
  } | null = null;
  private siren: { osc: OscillatorNode; lfo: OscillatorNode; lfoG: GainNode; gain: GainNode } | null = null;
  private screech: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private radioOn = false;
  private radioTimer = 0;
  private radioStep = 0;
  private radioNext = 0;
  private melody: number[] = [];
  vols = { master: 0.8, game: 0.9, radio: 0.5 };

  get ready() { return !!this.ctx; }
  get radioPlaying() { return this.radioOn; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    this.master = ctx.createGain(); this.game = ctx.createGain(); this.radioBus = ctx.createGain();
    this.game.connect(this.master); this.radioBus.connect(this.master);
    this.master.connect(comp); comp.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.setVolumes(this.vols.master, this.vols.game, this.vols.radio);
  }

  setVolumes(master: number, game: number, radio: number) {
    this.vols = { master, game, radio };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(master, t, 0.05);
    this.game.gain.setTargetAtTime(game, t, 0.05);
    this.radioBus.gain.setTargetAtTime(radio * 0.8, t, 0.05);
  }

  /* ------------------------------ ENGINE ------------------------------ */
  startEngine(bike: BikeId, exhaustLevel: number) {
    const ctx = this.ctx; if (!ctx) return;
    this.stopEngine();
    const prof = PROFILES[bike];
    const main = ctx.createOscillator(); main.type = 'sawtooth';
    const sub = ctx.createOscillator(); sub.type = 'square';
    const buzz = ctx.createOscillator(); buzz.type = 'square';
    const mix = ctx.createGain();
    const gMain = ctx.createGain(); gMain.gain.value = 0.6;
    const gSub = ctx.createGain(); gSub.gain.value = prof.sub;
    const gBuzz = ctx.createGain(); gBuzz.gain.value = prof.buzz * 0.3;
    main.connect(gMain).connect(mix); sub.connect(gSub).connect(mix); buzz.connect(gBuzz).connect(mix);
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = prof.q;
    const chopGain = ctx.createGain(); chopGain.gain.value = 1 - prof.chop * 0.5;
    const lfo = ctx.createOscillator(); lfo.type = 'sine';
    const lfoGain = ctx.createGain(); lfoGain.gain.value = prof.chop * 0.5;
    lfo.connect(lfoGain).connect(chopGain.gain);
    const out = ctx.createGain(); out.gain.value = 0;
    mix.connect(filter).connect(chopGain).connect(out).connect(this.game);
    main.start(); sub.start(); buzz.start(); lfo.start();
    this.eng = { main, sub, buzz, lfo, lfoGain, filter, out, chopGain, prof, exh: exhaustLevel };
  }

  stopEngine() {
    const e = this.eng; if (!e || !this.ctx) return;
    const t = this.ctx.currentTime;
    e.out.gain.setTargetAtTime(0, t, 0.05);
    [e.main, e.sub, e.buzz, e.lfo].forEach((o) => { try { o.stop(t + 0.3); } catch { /* */ } });
    this.eng = null;
  }

  /** rpm01 0..1, throttle 0..1 */
  updateEngine(rpm01: number, throttle: number, paused = false) {
    const e = this.eng, ctx = this.ctx; if (!e || !ctx) return;
    const t = ctx.currentTime;
    const p = e.prof;
    const rpm = p.idle + (p.max - p.idle) * rpm01;
    const f = (rpm / 60) * 2 * p.mainMul;
    e.main.frequency.setTargetAtTime(f, t, 0.03);
    e.sub.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    e.buzz.frequency.setTargetAtTime(f * 3.02, t, 0.03);
    e.lfo.frequency.setTargetAtTime(rpm / 120, t, 0.03);
    const exhBoost = 1 + e.exh * 0.05;
    e.filter.frequency.setTargetAtTime((p.cutLo + (p.cutHi - p.cutLo) * (0.35 * rpm01 + 0.65 * throttle)) * exhBoost, t, 0.05);
    const g = paused ? 0 : p.gain * (0.55 + 0.45 * throttle) * (1 + e.exh * 0.04);
    e.out.gain.setTargetAtTime(g, t, 0.06);
  }

  /* ------------------------------ SFX HELPERS ------------------------------ */
  private noise(dur: number, type: BiquadFilterType, f0: number, f1: number, vol: number, q = 1, delay = 0, bus?: AudioNode) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = type; filt.Q.value = q;
    filt.frequency.setValueAtTime(f0, t); filt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(g).connect(bus ?? this.game);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.game); o.start(t); o.stop(t + dur + 0.05);
  }

  horn(long = false) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime, dur = long ? 0.7 : 0.35;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
    g.gain.setValueAtTime(0.18, t + dur - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2400;
    for (const fr of [415, 520]) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = fr; o.connect(g); o.start(t); o.stop(t + dur + 0.05);
    }
    g.connect(f).connect(this.game);
  }
  /** deeper truck/bus-style horn for traffic reacting */
  trafficHorn() {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500;
    const fr = 260 + Math.random() * 120;
    for (const m of [1, 1.26]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr * m; o.connect(g); o.start(t); o.stop(t + 0.55); }
    g.connect(f).connect(this.game);
  }
  screechSet(level: number) {
    const ctx = this.ctx; if (!ctx) return;
    if (!this.screech) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 7;
      const gain = ctx.createGain(); gain.gain.value = 0;
      src.connect(f).connect(gain).connect(this.game); src.start();
      this.screech = { src, gain };
    }
    this.screech.gain.gain.setTargetAtTime(level * 0.14, ctx.currentTime, 0.04);
  }
  refuel() {
    this.noise(0.9, 'bandpass', 900, 2200, 0.12, 2);
    for (let i = 0; i < 5; i++) this.tone('sine', 700 + i * 160, 800 + i * 160, 0.12, 0.09, i * 0.09);
    this.tone('triangle', 1200, 1800, 0.35, 0.1, 0.5);
  }
  shutter() {
    this.noise(0.05, 'highpass', 3000, 2500, 0.28, 1);
    this.noise(0.07, 'highpass', 2000, 1500, 0.22, 1, 0.07);
    this.tone('square', 1800, 900, 0.08, 0.07, 0.01);
  }
  nitro() { this.noise(1.1, 'bandpass', 400, 4200, 0.25, 1.5); this.tone('sawtooth', 120, 420, 0.8, 0.07); }
  rattle() { for (let i = 0; i < 5; i++) this.tone('square', 90 + Math.random() * 40, 50, 0.07, 0.1, i * 0.045); this.noise(0.2, 'lowpass', 900, 200, 0.18); }
  crash() {
    this.noise(1.2, 'lowpass', 3200, 120, 0.7, 0.8);
    this.noise(0.25, 'highpass', 4000, 1200, 0.3);
    this.tone('sine', 140, 28, 0.7, 0.6);
    this.tone('square', 600, 80, 0.4, 0.1, 0.05);
  }
  pickup() { this.tone('triangle', 520, 900, 0.12, 0.12); this.tone('triangle', 780, 1300, 0.14, 0.1, 0.09); }
  nearMiss() { this.noise(0.18, 'bandpass', 500, 2500, 0.15, 2); this.tone('triangle', 880, 1320, 0.08, 0.05); }
  ticket() { this.tone('sawtooth', 520, 180, 0.6, 0.18); this.tone('square', 300, 200, 0.4, 0.07, 0.15); }
  click() { this.tone('triangle', 900, 700, 0.05, 0.06); }
  beep(freq: number, dur = 0.2) { this.tone('square', freq, freq, dur, 0.09); this.tone('sine', freq * 2, freq * 2, dur, 0.04); }
  pop() { this.noise(0.09, 'bandpass', 1800, 500, 0.3, 1.2); this.tone('square', 160, 60, 0.07, 0.12); }
  shift() { this.noise(0.08, 'bandpass', 800, 400, 0.08); }
  tool() { this.tone('square', 300, 150, 0.15, 0.1); this.noise(0.15, 'lowpass', 1200, 200, 0.12); }
  flash() { this.tone('square', 2400, 2400, 0.05, 0.05); this.tone('square', 2400, 2400, 0.05, 0.05, 0.1); }
  wanted() { this.tone('sawtooth', 300, 800, 0.4, 0.12); this.tone('sawtooth', 800, 300, 0.4, 0.12, 0.4); }
  busted() { this.tone('sawtooth', 700, 200, 1.1, 0.15); this.noise(0.5, 'lowpass', 1400, 150, 0.4); }

  sirenSet(on: boolean, vol: number, anger: number) {
    const ctx = this.ctx; if (!ctx) return;
    if (on && !this.siren) {
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.55;
      const lfoG = ctx.createGain(); lfoG.gain.value = 330;
      const gain = ctx.createGain(); gain.gain.value = 0;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.9;
      osc.frequency.value = 900; lfo.connect(lfoG).connect(osc.frequency);
      osc.connect(f).connect(gain).connect(this.game);
      osc.start(); lfo.start();
      this.siren = { osc, lfo, lfoG, gain };
    }
    const s = this.siren; if (!s) return;
    const t = ctx.currentTime;
    if (!on) {
      s.gain.gain.setTargetAtTime(0, t, 0.1);
      const sr = s; this.siren = null;
      setTimeout(() => { try { sr.osc.stop(); sr.lfo.stop(); } catch { /* */ } }, 600);
      return;
    }
    s.gain.gain.setTargetAtTime(Math.min(0.2, vol * 0.2), t, 0.1);
    s.lfo.frequency.setTargetAtTime(0.55 + anger * 0.35, t, 0.2);
    s.osc.frequency.setTargetAtTime(900 + anger * 90, t, 0.2);
  }

  /* ------------------------------ FM 91 RADIO ------------------------------ */
  toggleRadio(): boolean {
    this.init();
    if (!this.ctx) return false;
    this.radioOn = !this.radioOn;
    if (this.radioOn) {
      this.radioStep = 0; this.radioNext = this.ctx.currentTime + 0.1;
      this.melody = Array.from({ length: 64 }, (_, i) => (Math.random() < (i % 4 === 0 ? 0.9 : 0.5) ? Math.floor(Math.random() * SCALE.length) : -1));
      this.radioTimer = window.setInterval(() => this.radioTick(), 40);
      this.noise(0.5, 'bandpass', 1500, 3000, 0.08, 0.5, 0, this.radioBus); // tuning static
    } else {
      clearInterval(this.radioTimer);
    }
    return this.radioOn;
  }
  stopRadio() { if (this.radioOn) { this.radioOn = false; clearInterval(this.radioTimer); } }

  private radioTick() {
    const ctx = this.ctx; if (!ctx || !this.radioOn) return;
    const spb = 60 / 108 / 4; // 16th note
    while (this.radioNext < ctx.currentTime + 0.25) {
      this.playStep(this.radioStep, this.radioNext);
      this.radioNext += spb; this.radioStep = (this.radioStep + 1) % 64;
    }
  }
  private note(type: OscillatorType, freq: number, t: number, dur: number, vol: number, cutoff = 3000) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.radioBus); o.start(t); o.stop(t + dur + 0.05);
  }
  private playStep(step: number, t: number) {
    const ctx = this.ctx!;
    const bar = Math.floor(step / 16), s = step % 16;
    const roots = [0, 1, 0, -2];
    const root = 38.9 * Math.pow(2, roots[bar] / 12); // ~D#1.. low
    const rootHz = 73.42 * Math.pow(2, roots[bar] / 12);
    void root;
    // kick
    if (s % 4 === 0) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      o.connect(g).connect(this.radioBus); o.start(t); o.stop(t + 0.25);
    }
    // snare / clap
    if (s === 4 || s === 12) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      src.connect(f).connect(g).connect(this.radioBus); src.start(t, Math.random()); src.stop(t + 0.2);
    }
    // hats
    if (s % 2 === 0) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
      const g = ctx.createGain(); g.gain.setValueAtTime(s % 4 === 2 ? 0.16 : 0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      src.connect(f).connect(g).connect(this.radioBus); src.start(t, Math.random()); src.stop(t + 0.06);
    }
    // bass (dholak-ish 8th pattern)
    if ([0, 3, 6, 8, 11, 14].includes(s)) this.note('sawtooth', rootHz, t, 0.2, 0.3, 700);
    // pad on bar start
    if (s === 0) for (const iv of [0, 4, 7]) this.note('triangle', rootHz * 2 * Math.pow(2, iv / 12), t, 1.8, 0.07, 1800);
    // lead
    const m = this.melody[step];
    if (m >= 0 && s % 2 === 0) {
      const hz = rootHz * 4 * Math.pow(2, SCALE[m] / 12);
      this.note('square', hz, t, 0.22, 0.07, 2600);
    }
  }
}

export const audio = new AudioEngine();
