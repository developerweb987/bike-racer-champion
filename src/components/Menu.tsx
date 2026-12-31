import { useEffect, useState } from 'react';
import { useSave } from '../store/save';
import { BIKES } from '../data/bikes';
import { TRACKS } from '../data/tracks';
import { Credit, fmt } from './ui';

export function Splash({ onDone }: { onDone: () => void }) {
  const [p, setP] = useState(0);
  useEffect(() => {
    const t0 = performance.now(); let raf = 0;
    const tick = () => { const v = Math.min(1, (performance.now() - t0) / 2400); setP(v); if (v < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => {
    if (p < 1) return;
    const k = () => onDone();
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [p, onDone]);
  const ready = p >= 1;
  return (
    <div className="absolute inset-0 z-50 flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#05070c]" onClick={() => ready && onDone()}>
      <div className="absolute inset-0 opacity-70" style={{ background: 'radial-gradient(ellipse at 50% 120%, #ff7a1a55, transparent 60%), radial-gradient(ellipse at 50% -20%, #2a3a7a66, transparent 55%)' }} />
      <div className="absolute inset-x-0 bottom-[18%] h-px bg-gradient-to-r from-transparent via-amber-400 to-transparent opacity-60" />
      <div className="absolute inset-x-0 bottom-[18%] overflow-hidden"><div className="h-16 w-full opacity-30" style={{ background: 'repeating-linear-gradient(90deg, transparent 0 60px, #ffb02066 60px 100px)', animation: 'streak 1.4s linear infinite' }} /></div>
      <div className="relative z-10 flex flex-col items-center px-6 text-center" style={{ animation: 'rise .8s ease both' }}>
        <div className="mb-3 text-6xl drop-shadow-[0_0_24px_#ffb020]" style={{ transform: `translateX(${(1 - p) * -40}px)` }}>🏍️</div>
        <h1 className="title-font text-5xl leading-none text-white sm:text-7xl" style={{ textShadow: '0 0 40px #ff9a10aa, 0 4px 0 #b36000' }}>Bike Racer<br /><span className="text-amber-400">Champion</span></h1>
        <p className="mt-4 text-sm font-semibold italic tracking-wider text-white/80 sm:text-lg">Karachi Roads. Challan Se Bacho. Champion Bano.</p>
        <div className="mt-8 w-72 max-w-[80vw]">
          <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-amber-500 to-amber-200" style={{ width: `${p * 100}%`, boxShadow: '0 0 14px #ffb020' }} /></div>
          <div className="mt-2 text-[11px] font-bold uppercase tracking-[.25em] text-white/50">{ready ? 'Ready' : 'Loading Karachi…'}</div>
        </div>
        <div className="mt-7 text-sm font-bold uppercase tracking-[.3em] text-amber-300">Developed by HA Khan</div>
        <div className="mt-8 h-6 text-xs font-bold uppercase tracking-[.3em] text-white/80" style={{ animation: ready ? 'pulse 1.2s infinite' : undefined, opacity: ready ? 1 : 0 }}>Tap or press any key to start</div>
      </div>
    </div>
  );
}

type Dest = 'leaderboard' | 'rider' | 'garage' | 'tracks' | 'record' | 'missions' | 'journal' | 'settings' | 'credits';

export function MainMenu({ onPlay, onGo }: { onPlay: (m: 'chill' | 'escape') => void; onGo: (d: Dest) => void }) {
  const save = useSave();
  const bike = BIKES[save.bike], track = TRACKS[save.track];
  const items: { id: Dest; label: string; icon: string }[] = [
    { id: 'leaderboard', label: 'Leaderboard', icon: '🏅' }, { id: 'garage', label: 'Garage', icon: '🔧' }, { id: 'tracks', label: 'Tracks', icon: '🗺️' }, { id: 'record', label: 'Driver Record', icon: '🏆' },
    { id: 'missions', label: 'Missions', icon: '🎯' }, { id: 'journal', label: 'Journal', icon: '📓' }, { id: 'settings', label: 'Settings', icon: '⚙️' }, { id: 'credits', label: 'Credits', icon: 'ℹ️' },
  ];
  const doneMissions = Object.values(save.missions).filter((m) => m.claimed).length;
  return (
    <div className="safe-pad absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-r from-black/75 via-black/20 to-transparent">
      <div className="flex items-start justify-between">
        <div className="rise">
          <h1 className="title-font menu-title text-4xl leading-none text-white sm:text-6xl" style={{ textShadow: '0 4px 0 #b36000, 0 0 30px #ff9a1066' }}>Bike Racer <span className="text-amber-400">Champion</span></h1>
          <p className="menu-sub mt-2 text-xs font-semibold italic tracking-wider text-white/75 sm:text-sm">Karachi Roads. Challan Se Bacho. Champion Bano.</p>
        </div>
        <div className="glass rise hidden !rounded-xl px-4 py-2 text-right sm:block">
          <button className="btn !mb-1 !px-3 !py-1 !text-[11px] !normal-case" onClick={() => onGo('rider')} title="Switch rider">👤 {save.nickname || 'Rider'} <span className="text-white/50">✎ Switch</span></button>
          <div className="hud-num text-2xl font-black text-emerald-300">Rs {fmt(save.pkr)}</div>
          <div className="text-[10px] font-bold uppercase tracking-widest text-white/50">{bike.name} · {track.name}</div>
        </div>
      </div>

      <div className="flex min-h-0 flex-col gap-3 sm:max-w-sm" style={{ animation: 'rise .5s .1s ease both' }}>
        <div className="glass menu-panel flex flex-col gap-2 p-3">
          <button className="btn btn-primary btn-lg !py-4 !text-lg" onClick={() => onPlay('chill')}>🏍️ Chill Ride <span className="chip !bg-black/20 !text-[10px] !text-amber-950">Endless</span></button>
          <button className="btn btn-danger btn-lg !py-4 !text-lg" onClick={() => onPlay('escape')}>🚨 Escape Mode <span className="chip !bg-black/25 !text-[10px] !text-white">Police Dala</span></button>
          <div className="menu-grid mt-1 grid grid-cols-2 gap-2">
            {items.map((i) => (
              <button key={i.id} className={`btn !py-2.5 !text-xs ${i.id === 'credits' ? 'col-span-1' : ''}`} onClick={() => onGo(i.id)}>
                <span>{i.icon}</span> {i.label}
                {i.id === 'missions' && doneMissions > 0 && <span className="chip !px-1.5 !py-0 !text-[9px]">{doneMissions}</span>}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-end justify-between gap-3">
        <Credit />
        <div className="hidden text-right text-[10px] font-semibold uppercase tracking-wider text-white/40 md:block">WebGL · Three.js · Karachi, Pakistan</div>
      </div>
    </div>
  );
}
