import { useRef, useState } from 'react';
import { input } from '../game/input';
import type { Settings } from '../types';

type TKey = 'left' | 'right' | 'gas' | 'brake' | 'nitro' | 'wheelie';

function Hold({ k, label, className, big }: { k: TKey; label: string; className?: string; big?: boolean }) {
  const [on, setOn] = useState(false);
  const set = (v: boolean) => { (input.touch as Record<TKey, boolean | number>)[k] = v; setOn(v); };
  return (
    <button
      className={`pointer-events-auto flex items-center justify-center rounded-full border-2 font-black uppercase tracking-wider backdrop-blur ${big ? 'h-20 w-20 text-base' : 'h-[3.75rem] w-[3.75rem] text-[9px]'} ${on ? 'border-amber-300 bg-amber-400/50 text-white' : 'border-white/30 bg-black/45 text-white/90'} ${className ?? ''}`}
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(true); }}
      onPointerUp={() => set(false)} onPointerCancel={() => set(false)} onPointerLeave={() => set(false)} onContextMenu={(e) => e.preventDefault()}
    >{label}</button>
  );
}

function Tap({ label, onTap, className }: { label: string; onTap: () => void; className?: string }) {
  return <button className={`pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-white/30 bg-black/45 text-[9px] font-black uppercase tracking-wider backdrop-blur active:bg-amber-400/50 ${className ?? ''}`} style={{ touchAction: 'none' }} onPointerDown={onTap}>{label}</button>;
}

function Wheel() {
  const ref = useRef<HTMLDivElement>(null);
  const [ang, setAng] = useState(0);
  const act = useRef(false);
  const calc = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const a = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * (180 / Math.PI);
    const c = Math.max(-80, Math.min(80, a)); setAng(c); input.touch.steer = c / 60;
  };
  const end = () => { act.current = false; setAng(0); input.touch.steer = 0; };
  return (
    <div ref={ref} className="pointer-events-auto relative h-36 w-36 rounded-full" style={{ touchAction: 'none' }}
      onPointerDown={(e) => { act.current = true; e.currentTarget.setPointerCapture(e.pointerId); calc(e); }}
      onPointerMove={(e) => { if (act.current) calc(e); }} onPointerUp={end} onPointerCancel={end}>
      <svg viewBox="0 0 100 100" className="h-full w-full drop-shadow-lg" style={{ transform: `rotate(${ang}deg)`, transition: act.current ? 'none' : 'transform .15s' }}>
        <circle cx="50" cy="50" r="44" fill="rgba(10,12,18,.45)" stroke="#fff" strokeOpacity=".6" strokeWidth="7" />
        <circle cx="50" cy="50" r="10" fill="#ffb020" />
        <path d="M50 50 L50 8 M50 50 L12 68 M50 50 L88 68" stroke="#fff" strokeOpacity=".7" strokeWidth="5" strokeLinecap="round" />
        <rect x="46" y="4" width="8" height="12" fill="#ff3b3b" rx="2" />
      </svg>
    </div>
  );
}

export function TouchControls({ settings, escape, onCam }: { settings: Settings; escape: boolean; onCam: () => void }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between px-3 pb-3" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), .75rem)' }}>
      <div className="flex items-end gap-3">
        {settings.control === 'arrows' && (<><Hold k="left" label="◀" big /><Hold k="right" label="▶" big /></>)}
        {settings.control === 'wheel' && <Wheel />}
        {settings.control === 'tilt' && <div className="rounded-xl bg-black/45 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white/70">Tilt to steer<br /><span className="text-white/40">Calibrate in Settings</span></div>}
      </div>
      <div className="flex flex-col items-end gap-2">
        <div className="flex gap-2"><Tap label="📷" onTap={onCam} /><Tap label="Horn" onTap={() => input.pulse('horn')} />{escape && <Tap label="Tool" onTap={() => input.pulse('tool')} />}<Tap label="Flash" onTap={() => input.pulse('flash')} /></div>
        <div className="flex items-end gap-2">
          <Hold k="wheelie" label="Wheelie" />
          <Hold k="nitro" label="Nitro" />
          <div className="flex flex-col gap-2">
            {!settings.autoThrottle && <Hold k="gas" label="Gas" big />}
            <Hold k="brake" label="Brake" big={settings.autoThrottle} />
          </div>
        </div>
      </div>
    </div>
  );
}
