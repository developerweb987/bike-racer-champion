import type { HudState, Settings, CamMode } from '../types';
import { fmt, fmtDist, Stars } from './ui';

const polar = (cx: number, cy: number, r: number, deg: number) => { const a = (deg * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const [x0, y0] = polar(cx, cy, r, a0), [x1, y1] = polar(cx, cy, r, a1);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};

function Speedo({ hud, size, topSpeed }: { hud: HudState; size: number; topSpeed: number }) {
  const max = Math.ceil((topSpeed * 1.35) / 20) * 20;
  const f = Math.min(1, hud.speed / max);
  const A0 = 150, SW = 240;
  const ticks = [];
  for (let s = 0; s <= max; s += 20) {
    const a = A0 + (s / max) * SW; const [x0, y0] = polar(100, 100, 78, a), [x1, y1] = polar(100, 100, 88, a);
    ticks.push(<line key={s} x1={x0} y1={y0} x2={x1} y2={y1} stroke={s % 40 === 0 ? '#fff' : '#ffffff80'} strokeWidth={s % 40 === 0 ? 2.5 : 1.5} />);
    if (s % 40 === 0) { const [tx, ty] = polar(100, 100, 66, a); ticks.push(<text key={'t' + s} x={tx} y={ty + 3} fontSize="9" fill="#ffffffb0" textAnchor="middle">{s}</text>); }
  }
  const col = hud.nitroOn ? '#5ac8ff' : f > 0.85 ? '#ff4d4d' : '#ffb020';
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" className="drop-shadow-[0_4px_18px_rgba(0,0,0,.7)]">
      <circle cx="100" cy="100" r="96" fill="rgba(8,10,15,.7)" stroke="rgba(255,255,255,.15)" strokeWidth="2" />
      <path d={arc(100, 100, 82, A0, A0 + SW)} stroke="#ffffff18" strokeWidth="9" fill="none" strokeLinecap="round" />
      <path d={arc(100, 100, 82, A0, A0 + Math.max(0.5, f * SW))} stroke={col} strokeWidth="9" fill="none" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 6px ${col})` }} />
      <path d={arc(100, 100, 94, A0, A0 + SW * hud.rpm)} stroke="#ff4d4d" strokeWidth="2" fill="none" opacity=".8" />
      {ticks}
      <text x="100" y="108" textAnchor="middle" fontSize="48" fontWeight="900" fill="#fff" className="hud-num" fontStyle="italic">{hud.speed}</text>
      <text x="100" y="124" textAnchor="middle" fontSize="10" fill="#ffffffa0" letterSpacing="2">KM/H</text>
      <rect x="82" y="138" width="36" height="24" rx="6" fill="rgba(255,176,32,.18)" stroke="#ffb020" />
      <text x="100" y="155" textAnchor="middle" fontSize="15" fontWeight="800" fill="#ffb020">{hud.speed < 2 ? 'N' : hud.gear}</text>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const on = hud.rpm > 0.62 + i * 0.05; const red = i >= 5; const flash = hud.shift === 2 && Math.floor(performance.now() / 90) % 2 === 0;
        const c = red ? '#ff2a2a' : i >= 3 ? '#ffb020' : '#35e08a';
        return <circle key={i} cx={64 + i * 12} cy="30" r="4.2" fill={on ? c : '#ffffff14'} opacity={hud.shift === 2 ? (flash ? 1 : 0.25) : 1} style={on ? { filter: `drop-shadow(0 0 4px ${c})` } : undefined} />;
      })}
      <text x="100" y="50" textAnchor="middle" fontSize="7" fill="#ffffff70" letterSpacing="2">RPM {Math.round(hud.rpm * 12)}k</text>
    </svg>
  );
}

function Radar({ hud }: { hud: HudState }) {
  const W = 96, H = 150; const cx = W / 2, by = H - 24;
  return (
    <div className="rounded-xl bg-black/55 p-1.5">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <defs><linearGradient id="rg" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#35e08a" stopOpacity=".25" /><stop offset="1" stopColor="#35e08a" stopOpacity="0" /></linearGradient></defs>
        <polygon points={`${cx - 10},${by} ${cx + 10},${by} ${W - 2},4 2,4`} fill="url(#rg)" stroke="#ffffff22" />
        {[0.33, 0.66].map((f) => <line key={f} x1={cx - 10 - f * 30} x2={cx + 10 + f * 30} y1={by - f * (by - 4)} y2={by - f * (by - 4)} stroke="#ffffff14" />)}
        {hud.radar.map((r, i) => {
          const f = Math.max(0, Math.min(1, -r.z / 90)); // ahead is negative z
          if (r.z > 22) return null;
          const y = by - f * (by - 4) + (r.z > 0 ? r.z * 1.2 : 0); const x = cx + (r.x / 8) * (12 + f * 32);
          const col = r.k === 3 ? '#ff3b3b' : r.k === 2 ? '#ff9a3c' : '#9fb3c8';
          return <rect key={i} x={x - 3} y={y - (r.k === 3 ? 5 : 4)} width={6} height={r.k === 3 ? 10 : 8} rx="1.5" fill={col} style={r.k === 3 ? { filter: 'drop-shadow(0 0 4px #f33)', animation: 'pulse .5s infinite' } : undefined} />;
        })}
        <path d={`M ${cx} ${by - 4} l 5 10 h -10 z`} fill="#ffb020" />
      </svg>
      <div className="text-center text-[8px] font-bold uppercase tracking-widest text-white/50">Radar · <span className="text-orange-300">oncoming</span> <span className="text-red-300">police</span></div>
    </div>
  );
}

function FuelGauge({ fuel, low }: { fuel: number; low: boolean }) {
  const col = low ? '#ff4d4d' : fuel < 40 ? '#ffb020' : '#35e08a';
  return (
    <div className={`flex items-center gap-2 rounded-xl bg-black/55 px-3 py-2 ${low ? 'animate-[pulse_.7s_infinite]' : ''}`}>
      <svg width="46" height="34" viewBox="0 0 60 44">
        <path d={arc(30, 36, 24, 180, 360)} stroke="#ffffff22" strokeWidth="6" fill="none" strokeLinecap="round" />
        <path d={arc(30, 36, 24, 180, 180 + Math.max(2, (fuel / 100) * 180))} stroke={col} strokeWidth="6" fill="none" strokeLinecap="round" />
        <text x="9" y="43" fontSize="8" fill="#fff9">E</text><text x="46" y="43" fontSize="8" fill="#fff9">F</text>
        <text x="30" y="30" fontSize="13" textAnchor="middle" fill="#fff">⛽</text>
      </svg>
      <div className="leading-none"><div className="hud-num text-lg font-black" style={{ color: col }}>{Math.round(fuel)}%</div><div className="text-[9px] uppercase tracking-widest text-white/60">Petrol</div></div>
    </div>
  );
}

export function HUD({ hud, settings, cam, radioOn, touch, topSpeed, onPause, onCam, onRadio, onMissions }: {
  hud: HudState; settings: Settings; cam: CamMode; radioOn: boolean; touch: boolean; topSpeed: number;
  onPause: () => void; onCam: () => void; onRadio: () => void; onMissions: () => void;
}) {
  const tools = { spikes: '🔻 Spikes', oil: '🛢 Oil', fake: '📦 Fake', nitro: '⚡ Nitro' } as const;
  const close = hud.policeGap >= 0 && hud.policeGap < 55;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 select-none">
      {/* speed vignette + streaks (scale with speed) */}
      <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at center, transparent ${70 - hud.speedFrac * 22}%, rgba(0,0,0,${0.08 + hud.speedFrac * 0.42}) 100%)` }} />
      {hud.speedFrac > 0.55 && !hud.nitroOn && (
        <div className="absolute inset-0 overflow-hidden" style={{ opacity: Math.min(0.55, (hud.speedFrac - 0.5) * 0.9) }}>
          {Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * 360; return <div key={i} className="absolute left-1/2 top-1/2 h-px origin-left bg-gradient-to-r from-transparent to-white" style={{ width: '55vmax', transform: `rotate(${a}deg) translateX(${14 + (i % 4) * 3}vmin)`, animation: `spoke ${0.3 + (i % 4) * 0.08}s linear infinite`, animationDelay: `${i * 0.04}s` }} />; })}
        </div>
      )}
      {hud.draft > 0.2 && <div className="absolute inset-x-0 top-44 text-center"><span className="chip !border-cyan-300 !text-cyan-200">💨 Slipstream +{Math.round(hud.draft * 6)}%</span></div>}
      {hud.count >= 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div key={hud.count} className="title-font font-black italic" style={{ fontSize: 'min(32vw, 220px)', color: hud.count === 0 ? '#35e08a' : '#ffb020', textShadow: '0 0 40px currentColor, 0 6px 0 #0008', animation: 'rise .5s ease-out' }}>{hud.count === 0 ? 'GO!' : hud.count}</div>
          {hud.count > 0 && <div className="chip">Hold the throttle · release & tap GAS exactly on GO for a Perfect Launch</div>}
        </div>
      )}
      {hud.split && hud.dist % 1000 < 160 && hud.dist > 900 && <div className="absolute inset-x-0 top-36 text-center"><span className="chip !border-emerald-300 !text-emerald-200">🏁 {hud.split}</span></div>}
      {close && <div className="absolute inset-0" style={{ animation: 'siren .45s steps(1) infinite', opacity: Math.min(1, (55 - hud.policeGap) / 40) }} />}
      {hud.nitroOn && <div className="absolute inset-0 overflow-hidden opacity-70">{Array.from({ length: 14 }, (_, i) => <div key={i} className="absolute h-px w-1/2 bg-gradient-to-r from-transparent via-cyan-200 to-transparent" style={{ top: `${(i * 37) % 100}%`, left: `${(i * 53) % 60}%`, animation: `streak ${0.25 + (i % 5) * 0.07}s linear infinite`, animationDelay: `${i * 0.03}s` }} />)}</div>}
      {hud.lowFuel && <div className="absolute inset-x-0 top-24 text-center"><span className="chip !border-red-400 !bg-red-500/30 !text-red-200" style={{ animation: 'pulse .6s infinite' }}>⚠ Low fuel — find a petrol pump</span></div>}

      {/* top-left */}
      <div className="safe-pad absolute left-0 top-0 flex flex-col gap-2">
        <div className="rounded-xl bg-black/55 px-4 py-2 max-sm:px-2.5 max-sm:py-1">
          <div className="text-[10px] font-bold uppercase tracking-[.2em] text-white/60 max-sm:tracking-wider">Score <span className="text-amber-300">· {hud.nickname}</span></div>
          <div className="hud-num text-3xl font-black leading-none text-white max-sm:text-2xl sm:text-4xl">{fmt(hud.score)}</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="rounded-xl bg-black/55 px-3 py-1.5 max-sm:px-2 max-sm:py-1" style={{ boxShadow: hud.mult > 1 ? `0 0 ${hud.mult * 4}px #ffb02088` : undefined }}>
            <div className="title-font hud-num text-2xl font-black text-amber-300">x{hud.mult}</div>
            <div className="mt-0.5 h-1 w-14 overflow-hidden rounded bg-white/15"><div className="h-full bg-amber-400" style={{ width: `${hud.multT * 100}%` }} /></div>
          </div>
          <div className="rounded-xl bg-black/55 px-3 py-1.5 max-sm:px-2 max-sm:py-1"><div className="hud-num text-lg max-sm:text-base font-extrabold text-emerald-300">Rs {fmt(hud.pkr)}</div><div className="text-[9px] uppercase tracking-widest text-white/50">PKR</div></div>
        </div>
        <div className="rounded-lg bg-black/45 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white/80">{fmtDist(hud.dist)}</div>
      </div>

      {/* top-center wanted */}
      {hud.mode === 'escape' && (
        <div className="absolute left-1/2 top-2 -translate-x-1/2 text-center portrait:top-[13rem]">
          <div className="rounded-xl bg-black/60 px-4 py-1.5">
            <div className="text-[10px] font-bold uppercase tracking-[.25em] text-red-300">Wanted</div>
            <div className="text-xl"><Stars n={hud.wanted} /></div>
            <div className="mt-1 w-40 text-[10px] font-bold uppercase tracking-wider text-white/70">
              Police Dala {hud.policeGap >= 0 ? `${Math.max(0, Math.round(hud.policeGap))} m` : ''}
              <div className="mt-0.5 h-1.5 overflow-hidden rounded bg-white/15"><div className="h-full" style={{ width: `${Math.max(3, Math.min(100, 100 - hud.policeGap / 1.1))}%`, background: hud.policeGap < 25 ? '#ff3b3b' : hud.policeGap < 60 ? '#ffb020' : '#35e08a' }} /></div>
            </div>
          </div>
        </div>
      )}

      {hud.mode === 'escape' && !hud.fpv && (settings.quality === 'high' || settings.quality === 'ultra') && (
        <div className="absolute left-1/2 -translate-x-1/2 rounded-md border-2 border-white/40 shadow-[0_0_20px_rgba(0,0,0,.6)]" style={{ top: 124, width: 'min(30vw, 360px)', aspectRatio: '2.4 / 1' }}>
          <span className="absolute -top-0 left-1 rounded-b bg-black/70 px-1.5 text-[9px] font-bold uppercase tracking-widest text-white/80">Rear view</span>
        </div>
      )}

      {/* top-right */}
      <div className="safe-pad absolute right-0 top-0 flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex gap-1.5">
          <button className="btn !min-h-11 !min-w-11 !px-3 !py-2 !text-xs" onClick={onCam} title="Camera (C)">📷<span className="max-sm:hidden"> {cam === 'chase' ? 'Chase' : cam === 'fpv' ? 'FPV' : 'Low'}</span></button>
          <button className={`btn !min-h-11 !min-w-11 !px-3 !py-2 !text-xs ${radioOn ? 'btn-green' : ''}`} onClick={onRadio} title="FM 91 (R)">📻<span className="max-sm:hidden"> FM 91</span></button>
          <button className="btn !min-h-11 !min-w-11 !px-3 !py-2 !text-xs" onClick={onMissions} title="Missions (P)">🎯</button>
          <button className="btn !min-h-11 !min-w-11 !px-3 !py-2 !text-xs" onClick={onPause} title="Pause (Esc)">⏸</button>
        </div>
        <FuelGauge fuel={hud.fuel} low={hud.lowFuel} />
        {!touch && <Radar hud={hud} />}
        <div className="w-40 rounded-xl bg-black/55 px-3 py-2 max-sm:w-28 max-sm:px-2 max-sm:py-1.5">
          <div className="mb-1 flex justify-between text-[10px] font-bold uppercase tracking-widest"><span className="text-cyan-300">Nitro</span><span className="text-white/60">{Math.round(hud.nitro)}%</span></div>
          <div className="h-2.5 overflow-hidden rounded bg-white/15"><div className="h-full rounded" style={{ width: `${hud.nitro}%`, background: 'linear-gradient(90deg,#2aa4ff,#7be7ff)', boxShadow: hud.nitroOn ? '0 0 14px #5ac8ff' : undefined }} /></div>
        </div>
        {hud.wheelie && <div className="chip !border-amber-400 !text-amber-300">🏍 Wheelie bonus</div>}
      </div>

      {/* speedometer */}
      {!touch ? (
        <div className="safe-pad absolute bottom-0 left-0"><Speedo hud={hud} size={210} topSpeed={topSpeed} /></div>
      ) : (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 text-center portrait:bottom-[6.5rem] portrait:left-3 portrait:translate-x-0">
          <div className="rounded-2xl bg-black/55 px-4 py-1"><span className="title-font hud-num text-3xl font-black">{hud.speed}</span><span className="ml-1 text-[10px] text-white/60">KM/H</span><span className="ml-2 rounded bg-amber-400/20 px-1.5 text-sm font-bold text-amber-300">{hud.speed < 2 ? 'N' : hud.gear}</span></div>
        </div>
      )}

      {/* tools */}
      {hud.mode === 'escape' && (
        <div className={`absolute left-1/2 flex -translate-x-1/2 gap-2 ${touch ? 'bottom-14 portrait:bottom-44' : 'bottom-3'}`}>
          {[0, 1, 2].filter((i) => !touch || hud.tools[i]).map((i) => (
            <div key={i} className={`flex h-12 w-24 items-center justify-center rounded-xl border text-xs font-bold ${hud.tools[i] ? 'border-amber-400/70 bg-amber-400/15 text-amber-200' : 'border-white/10 bg-black/40 text-white/30'}`}>
              {hud.tools[i] ? tools[hud.tools[i]] : 'empty'}{i === 0 && hud.tools[0] && <span className="ml-1 rounded bg-white/20 px-1 text-[9px]">E</span>}
            </div>
          ))}
        </div>
      )}
      {!touch && <div className="absolute bottom-2 right-3 hidden text-right text-[10px] font-semibold uppercase leading-tight tracking-wider text-white/40 lg:block">A/D steer · W gas · S brake · Shift nitro · Space wheelie · E tool · H horn · F flash · C cam · R radio · P missions · Esc pause{settings.autoThrottle ? ' · auto throttle' : ''}</div>}
    </div>
  );
}
