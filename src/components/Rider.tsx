import { useEffect, useRef, useState } from 'react';
import { NAME_MAX, getNickname, listRiders, signIn, useSave, validateName } from '../store/save';
import { leaderboard, type LbEntry } from '../data/leaderboard';
import { BIKES } from '../data/bikes';
import { TRACKS } from '../data/tracks';
import { Credit, Screen, Segmented, fmt, fmtDist } from './ui';
import type { GameMode } from '../types';

/** Rider name entry / switcher. `first` = no nickname yet (cannot be dismissed). */
export function RiderModal({ first, onDone, onCancel }: { first: boolean; onDone: () => void; onCancel: () => void }) {
  useSave();
  const [name, setName] = useState(first ? '' : '');
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const riders = listRiders(); const me = getNickname();
  useEffect(() => { ref.current?.focus(); }, []);
  const submit = (n = name) => { const e = signIn(n); if (e) { setErr(e); return; } onDone(); };
  const live = name ? validateName(name) : null;
  return (
    <div className="safe-pad absolute inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm" onKeyDown={(e) => e.stopPropagation()}>
      <div className="glass rise flex max-h-full w-full max-w-md flex-col gap-4 overflow-y-auto p-6" style={{ touchAction: 'pan-y' }}>
        <div className="text-center">
          <div className="text-4xl">🏍️</div>
          <h2 className="title-font text-3xl text-amber-300">{first ? 'Enter Your Rider Name' : 'Switch Rider'}</h2>
          <p className="mt-1 text-xs text-white/60">{first ? 'Your nickname goes on the leaderboard and on every police & accident report.' : 'Pick a rider or create a new one — each keeps their own bikes, PKR and records.'}</p>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex flex-col gap-2">
          <label className="text-[11px] font-bold uppercase tracking-widest text-white/60">Nickname</label>
          <input ref={ref} value={name} maxLength={NAME_MAX} autoComplete="off" spellCheck={false} placeholder="e.g. Karachi Kid"
            onChange={(e) => { setName(e.target.value); setErr(null); }}
            className="rounded-xl border border-white/20 bg-black/50 px-4 py-3 text-lg font-bold text-white outline-none focus:border-amber-400" style={{ userSelect: 'text' }} />
          <div className="flex justify-between text-[11px]"><span className="text-red-300">{err ?? live ?? ''}</span><span className="text-white/40">{name.trim().length}/{NAME_MAX}</span></div>
          <button type="submit" className="btn btn-primary !py-3" disabled={!name.trim() || !!live}>{first ? 'Start riding' : 'Create / switch rider'}</button>
        </form>
        {riders.length > 0 && (
          <div>
            <div className="mb-1 text-[11px] font-bold uppercase tracking-widest text-white/60">Riders on this device</div>
            <div className="flex flex-wrap gap-2">
              {riders.map((r) => <button key={r} className={`btn !py-1.5 !text-xs !normal-case ${r === me ? 'btn-green' : ''}`} onClick={() => submit(r)}>{r === me ? '✔ ' : ''}{r}</button>)}
            </div>
          </div>
        )}
        {!first && <button className="btn" onClick={onCancel}>Cancel</button>}
        <div className="flex justify-center"><Credit /></div>
      </div>
    </div>
  );
}

export function Leaderboard({ onBack }: { onBack: () => void }) {
  const save = useSave();
  const [mode, setMode] = useState<'all' | GameMode>('all');
  const [rows, setRows] = useState<LbEntry[]>([]);
  useEffect(() => { let on = true; void leaderboard.top(20, mode === 'all' ? undefined : { mode }).then((r) => { if (on) setRows(r); }); return () => { on = false; }; }, [mode, save.journal.length]);
  const me = save.nickname;
  return (
    <Screen title="Leaderboard" onBack={onBack} wide right={<Segmented<'all' | GameMode> value={mode} onChange={setMode} options={[{ id: 'all', label: 'All' }, { id: 'chill', label: 'Chill' }, { id: 'escape', label: 'Escape' }]} />}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-[10px] uppercase tracking-widest text-white/50"><tr>
            {['#', 'Rider', 'Bike', 'Track', 'Mode', 'Score', 'Distance', 'Date'].map((h) => <th key={h} className="px-2 py-2 font-bold">{h}</th>)}
          </tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const mine = !r.rival && r.nickname === me;
              return (
                <tr key={r.id} className={`border-t border-white/5 ${mine ? 'bg-amber-400/15 font-bold text-amber-100' : ''}`}>
                  <td className="px-2 py-2 hud-num"><span className={i < 3 ? 'text-lg' : ''}>{['🥇', '🥈', '🥉'][i] ?? '#' + (i + 1)}</span></td>
                  <td className="px-2 py-2">{r.nickname}{r.rival && <span className="chip ml-2 !px-1.5 !py-0 !text-[9px]">AI rival</span>}{mine && <span className="chip ml-2 !border-amber-400 !px-1.5 !py-0 !text-[9px] !text-amber-300">You</span>}</td>
                  <td className="px-2 py-2">{BIKES[r.bike].name}</td>
                  <td className="px-2 py-2">{TRACKS[r.track].name}</td>
                  <td className="px-2 py-2">{r.mode === 'escape' ? '🚨 Escape' : '🏍️ Chill'}</td>
                  <td className="px-2 py-2 hud-num font-black">{fmt(r.score)}</td>
                  <td className="px-2 py-2 hud-num">{fmtDist(r.distance)}</td>
                  <td className="px-2 py-2 text-xs text-white/60">{new Date(r.date).toLocaleDateString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="py-8 text-center text-white/50">No runs yet.</p>}
      </div>
      <p className="mt-4 text-[11px] text-white/40">Top 20 runs saved on this device. “AI rival” rows are fun placeholders that real runs will push off the board.</p>
    </Screen>
  );
}
