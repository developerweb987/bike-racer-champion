export type Pulse = 'tool' | 'horn' | 'flash';

class InputState {
  keys = new Set<string>();
  touch = { left: false, right: false, gas: false, brake: false, nitro: false, wheelie: false, steer: 0 };
  tilt = 0;
  rawTilt = 0;
  tiltZero = 0;
  tiltSens = 1;
  tiltEnabled = false;
  pulses = new Set<Pulse>();
  attached = false;

  attach() {
    if (this.attached) return; this.attached = true;
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) {
        if (k === 'e') this.pulses.add('tool');
        if (k === 'h') this.pulses.add('horn');
        if (k === 'f') this.pulses.add('flash');
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.key.toLowerCase()); });
    window.addEventListener('blur', () => { this.keys.clear(); });
  }

  enableTilt(on: boolean) {
    this.tiltEnabled = on;
    if (!on || (this as unknown as { _t?: boolean })._t) return;
    (this as unknown as { _t?: boolean })._t = true;
    window.addEventListener('deviceorientation', (e) => {
      const ang = (screen.orientation?.angle ?? 0) as number;
      let t = e.gamma ?? 0;
      if (ang === 90) t = e.beta ?? 0; else if (ang === 270 || ang === -90) t = -(e.beta ?? 0);
      else if (ang === 180) t = -t;
      this.rawTilt = t;
      this.tilt = Math.max(-1, Math.min(1, (t - this.tiltZero) / (22 / this.tiltSens)));
    });
  }
  async requestTilt(): Promise<boolean> {
    const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
    try {
      if (D?.requestPermission) { const r = await D.requestPermission(); if (r !== 'granted') return false; }
    } catch { return false; }
    this.enableTilt(true); return true;
  }
  calibrate() { this.tiltZero = this.rawTilt; }

  pulse(p: Pulse) { this.pulses.add(p); }
  take(p: Pulse) { const r = this.pulses.has(p); this.pulses.delete(p); return r; }

  get steer(): number {
    const k = (this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) - (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0);
    const t = (this.touch.right ? 1 : 0) - (this.touch.left ? 1 : 0) + this.touch.steer;
    return Math.max(-1, Math.min(1, k + t + (this.tiltEnabled ? this.tilt : 0)));
  }
  get gas() { return this.keys.has('w') || this.keys.has('arrowup') || this.touch.gas; }
  get brake() { return this.keys.has('s') || this.keys.has('arrowdown') || this.touch.brake; }
  get nitro() { return this.keys.has('shift') || this.touch.nitro; }
  get wheelie() { return this.keys.has(' ') || this.touch.wheelie; }
}

export const input = new InputState();
