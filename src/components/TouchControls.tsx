import { useEffect, useRef, useState } from 'react';
import { input } from '../game/input';
import type { Settings } from '../types';

type TKey = 'left' | 'right' | 'gas' | 'brake' | 'nitro' | 'wheelie';

function Hold({ k, label, className, big }: { k: TKey; label: string; className?: string; big?: boolean }) {
  const [on, setOn] = useState(false);
  const ptr = useRef<number | null>(null);               // the one finger that owns this button (so a 2nd finger can't release it)
  const set = (v: boolean) => { (input.touch as Record<TKey, boolean | number>)[k] = v; setOn(v); };
  const release = (e: React.PointerEvent) => { if (ptr.current !== null && e.pointerId !== ptr.current) return; ptr.current = null; set(false); };
  useEffect(() => () => { (input.touch as Record<TKey, boolean | number>)[k] = false; }, [k]);   // never leave a key stuck when the controls unmount (pause / menu)
  return (
    <button
      className={`pointer-events-auto flex select-none items-center justify-center rounded-full border-2 font-black uppercase leading-none tracking-tight backdrop-blur transition-transform duration-75 ${big ? 'h-20 w-20 text-sm' : 'h-16 w-16 text-[9px]'} ${on ? 'scale-90 border-amber-300 bg-amber-400/60 text-white shadow-[0_0_18px_rgba(255,176,32,.6)]' : 'border-white/30 bg-black/45 text-white/90'} ${className ?? ''}`}
      style={{ touchAction: 'none', WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
      onPointerDown={(e) => { e.preventDefault(); if (ptr.current !== null) return; ptr.current = e.pointerId; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } set(true); }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onContextMenu={(e) => e.preventDefault()}
    >{label}</button>
  );
}

function Tap({ label, onTap, className }: { label: string; onTap: () => void; className?: string }) {
  return <button className={`pointer-events-auto flex h-14 w-14 select-none items-center justify-center rounded-full border-2 border-white/30 bg-black/45 text-[9px] font-black uppercase leading-none tracking-tight backdrop-blur transition-transform duration-75 active:scale-90 active:bg-amber-400/60 ${className ?? ''}`} style={{ touchAction: 'none', WebkitTouchCallout: 'none' }} onPointerDown={(e) => { e.preventDefault(); onTap(); }} onContextMenu={(e) => e.preventDefault()}>{label}</button>;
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
    <div ref={ref} className="pointer-events-auto relative h-32 w-32 rounded-full portrait:h-28 portrait:w-28" style={{ touchAction: 'none' }}
      onPointerDown={(e) => { e.preventDefault(); act.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } calc(e); }}
      onPointerMove={(e) => { if (act.current) calc(e); }} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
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
  // safety net: if the page loses focus / is hidden with fingers down, release everything
  useEffect(() => {
    const clear = () => { const t = input.touch as Record<string, boolean | number>; for (const k of ['left', 'right', 'gas', 'brake', 'nitro', 'wheelie']) t[k] = false; t.steer = 0; };
    const vis = () => { if (document.hidden) clear(); };
    window.addEventListener('blur', clear); document.addEventListener('visibilitychange', vis);
    return () => { window.removeEventListener('blur', clear); document.removeEventListener('visibilitychange', vis); clear(); };
  }, []);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-2" style={{ touchAction: 'none', paddingBottom: 'max(env(safe-area-inset-bottom), .6rem)', paddingLeft: 'max(env(safe-area-inset-left), .6rem)', paddingRight: 'max(env(safe-area-inset-right), .6rem)' }}>
      <div className="flex items-end gap-2">
        {settings.control === 'arrows' && (<><Hold k="left" label="◀" big className="!text-2xl portrait:!h-[4.5rem] portrait:!w-[4.5rem]" /><Hold k="right" label="▶" big className="!text-2xl portrait:!h-[4.5rem] portrait:!w-[4.5rem]" /></>)}
        {settings.control === 'wheel' && <Wheel />}
        {settings.control === 'tilt' && <div className="rounded-xl bg-black/45 px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-white/70">Tilt to steer<br /><span className="text-white/40">Calibrate in Settings</span></div>}
      </div>
      <div className="flex flex-col items-end gap-2">
        <div className="flex gap-1.5 portrait:grid portrait:grid-cols-2"><Tap label="📷" onTap={onCam} /><Tap label="Horn" onTap={() => input.pulse('horn')} />{escape && <Tap label="Tool" onTap={() => input.pulse('tool')} />}<Tap label="Flash" onTap={() => input.pulse('flash')} /></div>
        <div className="flex items-end gap-2">
          <div className="flex gap-2 portrait:flex-col"><Hold k="wheelie" label="Wheelie" /><Hold k="nitro" label="Nitro" /></div>
          <div className="flex flex-col gap-2">
            {!settings.autoThrottle && <Hold k="gas" label="Gas" big />}
            <Hold k="brake" label="Brake" big={settings.autoThrottle} />
          </div>
        </div>
      </div>
    </div>
  );
}
