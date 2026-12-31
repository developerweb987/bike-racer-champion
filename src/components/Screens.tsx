import { useState } from 'react';
import { useSave, update, claimMission, resetAll } from '../store/save';
import { TRACKS, TRACK_ORDER } from '../data/tracks';
import { BIKES } from '../data/bikes';
import { MISSIONS } from '../data/missions';
import type { TimeMode, RunSummary, ControlScheme, Quality, CamMode } from '../types';
import { Bar, Screen, Segmented, fmt, fmtDist, fmtTime, Credit } from './ui';
import { audio } from '../audio/AudioEngine';
import { input } from '../game/input';

const TRACK_ICON: Record<string, string> = { sef: '🌇', dha: '🏖️', airport: '✈️', saddar: '🏮' };
const TRACK_GRAD: Record<string, string> = {
  sef: 'linear-gradient(135deg,#ff9a4a,#7a3a6a)', dha: 'linear-gradient(135deg,#ffb27a,#3a4f8a)', airport: 'linear-gradient(135deg,#1c3a6a,#05070f)', saddar: 'linear-gradient(135deg,#c9308a,#2a0f3a)',
};

export function TimeTraffic() {
  const save = useSave();
  const s = save.settings;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-widest text-white/60">Weather / Time of day</div>
        <Segmented<TimeMode> value={s.time} onChange={(v) => update((d) => { d.settings.time = v; })} options={[
          { id: 'auto', label: 'Track default' }, { id: 'day', label: '☀️ Day' }, { id: 'sunset', label: '🌇 Sunset' }, { id: 'night', label: '🌙 Night' }, { id: 'rain', label: '🌧 Monsoon' },
        ]} />
      </div>
      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-widest text-white/60">Traffic direction</div>
        <Segmented<'one' | 'two'> value={s.twoWay ? 'two' : 'one'} onChange={(v) => update((d) => { d.settings.twoWay = v === 'two'; })} options={[{ id: 'one', label: 'One-way' }, { id: 'two', label: 'Two-way  ×1.5 score & PKR' }]} />
      </div>
    </div>
  );
}

export function Tracks({ onBack, onPlay }: { onBack: () => void; onPlay: (m: 'chill' | 'escape') => void }) {
  const save = useSave();
  return (
    <Screen title="Tracks" onBack={onBack} wide>
      <div className="grid gap-4 md:grid-cols-2">
        {TRACK_ORDER.map((id) => {
          const t = TRACKS[id]; const on = save.track === id;
          return (
            <div key={id} onClick={() => { audio.click(); update((s) => { s.track = id; }); }} className={`relative cursor-pointer overflow-hidden rounded-2xl border-2 p-4 transition ${on ? 'border-amber-400 shadow-[0_0_24px_#ffb02055]' : 'border-white/10 hover:border-white/30'}`} style={{ background: TRACK_GRAD[id] }}>
              <div className="absolute inset-0 bg-black/45" />
              <div className="relative">
                <div className="flex items-center gap-2"><span className="text-3xl">{TRACK_ICON[id]}</span><div><div className="title-font text-xl">{t.name}</div><div className="text-xs font-bold uppercase tracking-widest text-amber-300">{t.area}</div></div>{on && <span className="chip ml-auto !border-amber-400 !text-amber-300">Selected</span>}</div>
                <p className="mt-2 text-xs leading-relaxed text-white/80">{t.desc}</p>
                {on && <div className="mt-3 flex gap-2"><button className="btn btn-primary !py-2 !text-xs" onClick={(e) => { e.stopPropagation(); onPlay('chill'); }}>Chill Ride</button><button className="btn btn-danger !py-2 !text-xs" onClick={(e) => { e.stopPropagation(); onPlay('escape'); }}>Escape Mode</button></div>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-5 border-t border-white/10 pt-4"><TimeTraffic /></div>
    </Screen>
  );
}

export function Record({ onBack }: { onBack: () => void }) {
  const { records: r, nickname: nick } = useSave();
  const cells: [string, string][] = [
    ['Best — Chill Ride', fmt(r.bestChill)], ['Best — Escape', fmt(r.bestEscape)], ['Longest Run', fmtDist(r.longestRun)], ['Best Multiplier', 'x' + r.bestMult], ['Top Speed', Math.round(r.topSpeed) + ' km/h'],
    ['Total Runs', fmt(r.totalRuns)], ['Total Distance', fmtDist(r.totalDistance)], ['Close Calls', fmt(r.closeCalls)], ['Petrol Refills', fmt(r.refills)],
    ['Escapes', fmt(r.escapes)], ['Challans Received', fmt(r.challans)], ['Lifetime PKR Earned', 'Rs ' + fmt(r.totalEarned)],
  ];
  return (
    <Screen title="Driver Record" onBack={onBack}>
      <div className="mb-4 flex items-center gap-3"><div className="stamp text-amber-300">Rider: {nick}</div></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {cells.map(([k, v]) => (
          <div key={k} className="rounded-xl border border-white/10 bg-white/5 p-3"><div className="text-[10px] font-bold uppercase tracking-widest text-white/50">{k}</div><div className="hud-num mt-1 text-xl font-black text-white">{v}</div></div>
        ))}
      </div>
    </Screen>
  );
}

export function MissionList() {
  const save = useSave();
  return (
    <div className="flex flex-col gap-3">
      {MISSIONS.map((m) => {
        const st = save.missions[m.id] ?? { progress: 0, claimed: false };
        const done = st.progress >= m.target;
        return (
          <div key={m.id} className={`rounded-xl border p-3 ${st.claimed ? 'border-emerald-500/30 bg-emerald-500/5 opacity-70' : 'border-white/10 bg-white/5'}`}>
            <div className="flex items-center justify-between gap-3">
              <div><div className="title-font text-base">{m.title}</div><div className="text-xs text-white/70">{m.desc}</div></div>
              {st.claimed ? <span className="chip !border-emerald-400/60 !text-emerald-300">✔ Done</span>
                : <button className={`btn !px-3 !py-1.5 !text-xs ${done ? 'btn-green' : ''}`} disabled={!done} onClick={() => { audio.pickup(); claimMission(m.id); }}>{done ? `Claim Rs ${fmt(m.reward)}` : `Rs ${fmt(m.reward)}`}</button>}
            </div>
            <div className="mt-2"><Bar value={Math.min(st.progress, m.target)} max={m.target} color={done ? '#35e08a' : '#ffb020'} extra={`${fmt(Math.min(st.progress, m.target))} / ${fmt(m.target)}`} /></div>
          </div>
        );
      })}
    </div>
  );
}
export const Missions = ({ onBack }: { onBack: () => void }) => <Screen title="Missions" onBack={onBack}><MissionList /></Screen>;

const CAUSE: Record<string, string> = { crash: 'Crash', fuel: 'Out of petrol', busted: 'Caught by police' };
export function Journal({ onBack, onOpen }: { onBack: () => void; onOpen: (r: RunSummary) => void }) {
  const { journal } = useSave();
  return (
    <Screen title="Journal" onBack={onBack}>
      {journal.length === 0 ? <p className="py-10 text-center text-white/60">No rides yet. Hit the road, champion!</p> : (
        <div className="flex flex-col gap-2">
          {journal.map((j) => (
            <button key={j.id} onClick={() => onOpen(j)} className="btn !justify-between !normal-case !tracking-normal text-left">
              <span className="min-w-0"><span className="title-font block text-base">{j.mode === 'escape' ? '🚨 Escape' : '🏍️ Chill'} · {TRACKS[j.track].name}</span><span className="block text-xs text-white/60">{new Date(j.date).toLocaleString()} · {BIKES[j.bike].name} · {CAUSE[j.cause]} · {fmtDist(j.distance)} · {fmtTime(j.time)}</span></span>
              <span className="hud-num text-lg font-black text-amber-300">{fmt(j.score)}{j.newBest && <span className="ml-1 text-[10px] text-emerald-300">NEW BEST</span>}</span>
            </button>
          ))}
        </div>
      )}
    </Screen>
  );
}

export function Credits({ onBack }: { onBack: () => void }) {
  return (
    <Screen title="Credits" onBack={onBack}>
      <div className="flex flex-col items-center gap-4 py-2 text-center">
        <h3 className="title-font text-4xl text-white">Bike Racer <span className="text-amber-400">Champion</span></h3>
        <p className="italic text-white/70">Karachi Roads. Challan Se Bacho. Champion Bano.</p>
        <div className="stamp text-xl text-amber-300">Developed by HA Khan</div>
        <p className="max-w-lg text-sm leading-relaxed text-white/70">A love letter to Karachi's streets, chai dhabas and CD 70s. Built with Three.js, React and a lot of procedural everything — every texture, model and sound in this game is generated live in your browser.</p>
        <div className="grid w-full max-w-xl grid-cols-2 gap-x-6 gap-y-1 rounded-xl border border-white/10 bg-white/5 p-4 text-left text-xs">
          <div className="col-span-2 mb-1 text-[11px] font-bold uppercase tracking-widest text-amber-300">Controls</div>
          {[['A / D / ← →', 'Steer & lean'], ['W / ↑', 'Gas'], ['S / ↓', 'Brake'], ['Shift', 'Nitro'], ['Space', 'Wheelie'], ['E', 'Use escape tool'], ['H', 'Horn'], ['F', 'Headlight flash'], ['C', 'Camera view'], ['R', 'FM 91 radio'], ['P', 'Missions'], ['Esc', 'Pause']].map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-white/5 py-0.5"><span className="font-bold text-white">{k}</span><span className="text-white/60">{v}</span></div>
          ))}
        </div>
        <Credit />
      </div>
    </Screen>
  );
}

export function SettingsPanel() {
  const save = useSave(); const s = save.settings;
  const set = (fn: (d: typeof s) => void) => update((d) => fn(d.settings));
  const [msg, setMsg] = useState('');
  const [conf, setConf] = useState(false);
  return (
    <div className="flex flex-col gap-5">
      <section>
        <h4 className="mb-1 text-[11px] font-bold uppercase tracking-widest text-amber-300">Graphics quality</h4>
        <Segmented<Quality> value={s.quality} onChange={(v) => set((d) => { d.quality = v; })} options={[{ id: 'low', label: 'Low' }, { id: 'medium', label: 'Medium' }, { id: 'high', label: 'High' }, { id: 'ultra', label: 'Ultra' }]} />
        <p className="mt-1 text-[11px] text-white/50">Low/Medium: blob shadows, no post-processing (smoothest, best for phones; Medium is the mobile default). High: real shadows + rear-view mirror. Ultra (desktop): bloom + 2x pixel ratio.</p>
      </section>
      <section><h4 className="mb-1 text-[11px] font-bold uppercase tracking-widest text-amber-300">Weather &amp; traffic</h4><TimeTraffic /></section>
      <section>
        <h4 className="mb-1 text-[11px] font-bold uppercase tracking-widest text-amber-300">Default camera</h4>
        <Segmented<CamMode> value={s.camera} onChange={(v) => set((d) => { d.camera = v; })} options={[{ id: 'chase', label: 'Chase' }, { id: 'fpv', label: 'Handlebar' }, { id: 'low', label: 'Action low' }]} />
      </section>
      <section>
        <h4 className="mb-1 text-[11px] font-bold uppercase tracking-widest text-amber-300">Mobile controls</h4>
        <Segmented<ControlScheme> value={s.control} onChange={(v) => { set((d) => { d.control = v; }); if (v === 'tilt') void input.requestTilt().then((ok) => setMsg(ok ? 'Tilt enabled' : 'Tilt permission denied or unsupported')); }} options={[{ id: 'arrows', label: 'Arrows' }, { id: 'tilt', label: 'Tilt' }, { id: 'wheel', label: 'Steering wheel' }]} />
        <div className="mt-2"><Segmented<'auto' | 'manual'> value={s.autoThrottle ? 'auto' : 'manual'} onChange={(v) => set((d) => { d.autoThrottle = v === 'auto'; })} options={[{ id: 'auto', label: 'Auto throttle' }, { id: 'manual', label: 'Manual throttle' }]} /></div>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="text-xs text-white/70">Tilt sensitivity: {s.tiltSens.toFixed(1)}×<input type="range" min={0.5} max={2.5} step={0.1} value={s.tiltSens} onChange={(e) => set((d) => { d.tiltSens = +e.target.value; })} /></label>
          <button className="btn !text-xs" onClick={() => { input.calibrate(); set((d) => { d.tiltZero = input.tiltZero; }); setMsg('Tilt calibrated to current phone angle'); }}>Calibrate tilt</button>
        </div>
        {msg && <p className="mt-1 text-xs text-emerald-300">{msg}</p>}
      </section>
      <section>
        <h4 className="mb-1 text-[11px] font-bold uppercase tracking-widest text-amber-300">Race start</h4>
        <Segmented<'on' | 'off'> value={s.countdown ? 'on' : 'off'} onChange={(v) => set((d) => { d.countdown = v === 'on'; })} options={[{ id: 'on', label: '3-2-1-GO countdown' }, { id: 'off', label: 'Instant start' }]} />
      </section>
      <section>
        <h4 className="mb-1 text-[11px] font-bold uppercase tracking-widest text-amber-300">Audio</h4>
        {([['volMaster', 'Everything'], ['volGame', 'Game (engine / sfx)'], ['volRadio', 'FM 91 Radio']] as const).map(([k, label]) => (
          <label key={k} className="block text-xs text-white/70">{label}: {Math.round(s[k] * 100)}%<input type="range" min={0} max={1} step={0.01} value={s[k]} onChange={(e) => set((d) => { d[k] = +e.target.value; })} /></label>
        ))}
      </section>
      <section>
        <h4 className="mb-1 text-[11px] font-bold uppercase tracking-widest text-red-300">Danger zone</h4>
        {!conf ? <button className="btn !text-xs" onClick={() => setConf(true)}>Reset all progress…</button>
          : <div className="flex items-center gap-2 text-xs"><span>Erase PKR, bikes, records and missions?</span><button className="btn btn-danger !py-1.5 !text-xs" onClick={() => { resetAll(); setConf(false); }}>Yes, erase</button><button className="btn !py-1.5 !text-xs" onClick={() => setConf(false)}>Cancel</button></div>}
      </section>
    </div>
  );
}
export const Settings = ({ onBack }: { onBack: () => void }) => <Screen title="Settings" onBack={onBack}><SettingsPanel /></Screen>;
