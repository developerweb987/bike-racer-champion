import { useState } from 'react';
import { BIKES, BIKE_ORDER, COLORS, UPGRADES, computeStats, upgradeCost } from '../data/bikes';
import { buyBike, buyUpgrade, update, useSave } from '../store/save';
import type { BikeId } from '../types';
import { audio } from '../audio/AudioEngine';
import { Bar, Credit, fmt } from './ui';

export function Garage({ onBack, onPreview }: { onBack: () => void; onPreview: (id: BikeId) => void }) {
  const save = useSave();
  const [sel, setSel] = useState<BikeId>(save.bike);
  const b = BIKES[sel], sv = save.bikes[sel];
  const stats = computeStats(sel, sv.up);
  const pick = (id: BikeId) => { setSel(id); onPreview(id); audio.click(); if (save.bikes[id].owned) update((s) => { s.bike = id; }); };
  const color = (c: string) => { if (!sv.owned) return; audio.click(); update((s) => { s.bikes[sel].color = c; }); };
  return (
    <div className="safe-pad absolute inset-0 z-20 flex flex-col justify-between pointer-events-none">
      <div className="pointer-events-auto flex items-center gap-3">
        <button className="btn !px-4" onClick={onBack}>◀ Back</button>
        <h2 className="title-font text-2xl text-amber-300 sm:text-3xl">Showroom Garage</h2>
        <div className="glass ml-auto !rounded-xl px-4 py-1.5"><span className="hud-num text-xl font-black text-emerald-300">Rs {fmt(save.pkr)}</span></div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 py-2 md:flex-row md:items-stretch md:justify-between">
        <div className="pointer-events-auto glass rise flex gap-2 overflow-x-auto p-2 md:w-60 md:flex-col md:overflow-y-auto">
          {BIKE_ORDER.map((id) => (
            <button key={id} onClick={() => pick(id)} className={`btn !flex-col !items-start !gap-0 !text-left !normal-case min-w-[9.5rem] md:min-w-0 ${sel === id ? '!border-amber-400 !bg-amber-400/15' : ''}`}>
              <span className="title-font text-lg">{BIKES[id].name}</span>
              <span className="text-[11px] font-medium tracking-normal text-white/60">{BIKES[id].tagline}</span>
              <span className="mt-1 text-[11px] font-bold tracking-wider">{save.bikes[id].owned ? (save.bike === id ? '✔ SELECTED' : 'OWNED') : `🔒 Rs ${fmt(BIKES[id].price)}`}</span>
            </button>
          ))}
        </div>

        <div className="pointer-events-auto glass rise flex max-h-[52vh] w-full flex-col gap-3 overflow-y-auto p-4 md:max-h-none md:w-[24rem]" style={{ touchAction: 'pan-y' }}>
          <div>
            <div className="title-font text-2xl text-white">{b.name}</div>
            <p className="text-xs leading-relaxed text-white/70">{b.desc}</p>
            <ul className="mt-1 flex flex-wrap gap-1.5">{b.strengths.map((s) => <li key={s} className="chip !normal-case !tracking-normal">{s}</li>)}</ul>
          </div>
          <div className="grid grid-cols-1 gap-2">
            <Bar label="Top speed" value={stats.topSpeed} max={185} extra={`${Math.round(stats.topSpeed)} km/h`} />
            <Bar label="Acceleration" value={stats.accel} max={10} color="#ff6a3d" />
            <Bar label="Handling" value={stats.handling * 100} max={130} color="#35e08a" />
            <Bar label="Braking" value={stats.braking} max={30} color="#5ac8ff" />
            <Bar label="Fuel / nitro tank" value={stats.fuelCap} max={180} color="#c58bff" />
          </div>

          {!sv.owned ? (
            <button className="btn btn-primary !py-3" disabled={save.pkr < b.price} onClick={() => { if (buyBike(sel)) { audio.pickup(); onPreview(sel); } }}>
              Buy {b.name} — Rs {fmt(b.price)} {save.pkr < b.price && '(not enough PKR)'}
            </button>
          ) : (
            <>
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-widest text-white/60">Paint</div>
                <div className="flex flex-wrap gap-2">
                  {COLORS.map((c) => (
                    <button key={c.id} title={c.name} onClick={() => color(c.id)} className={`h-9 w-9 rounded-full border-2 ${sv.color === c.id ? 'border-amber-300 shadow-[0_0_12px_#ffb020]' : 'border-white/25'}`} style={{ background: `radial-gradient(circle at 30% 30%, ${c.hex}ee, ${c.hex})` }} />
                  ))}
                </div>
                <div className="mt-1 text-[11px] text-white/50">{COLORS.find((c) => c.id === sv.color)?.name}</div>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-widest text-white/60">Upgrades</div>
                <div className="flex flex-col gap-2">
                  {UPGRADES.map((u) => {
                    const lvl = sv.up[u.key]; const maxed = lvl >= u.max; const cost = upgradeCost(u.key, lvl);
                    return (
                      <div key={u.key} className="rounded-xl border border-white/10 bg-white/5 p-2.5">
                        <div className="flex items-center justify-between">
                          <div><div className="text-sm font-bold">{u.name}</div><div className="text-[11px] text-white/50">{u.desc}</div></div>
                          <button className="btn !px-3 !py-1.5 !text-xs" disabled={maxed || save.pkr < cost} onClick={() => { if (buyUpgrade(sel, u.key)) { audio.pickup(); onPreview(sel); } }}>{maxed ? 'MAX' : `Rs ${fmt(cost)}`}</button>
                        </div>
                        <div className="mt-1.5 flex gap-1">{Array.from({ length: u.max }, (_, i) => <div key={i} className={`h-1.5 flex-1 rounded ${i < lvl ? 'bg-amber-400' : 'bg-white/15'}`} />)}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
              {save.bike !== sel ? <button className="btn btn-green" onClick={() => update((s) => { s.bike = sel; })}>Ride this bike</button> : <div className="chip self-start !border-emerald-400/60 !text-emerald-300">✔ Selected for riding</div>}
            </>
          )}
        </div>
      </div>
      <div className="pointer-events-auto flex items-center justify-between">
        <Credit /><span className="hidden text-[11px] text-white/50 sm:block">Drag to rotate the turntable</span>
      </div>
    </div>
  );
}
