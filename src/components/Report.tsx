import type { RunSummary } from '../types';
import { BIKES } from '../data/bikes';
import { TRACKS } from '../data/tracks';
import { fmt, fmtDist, fmtTime, Credit, Stars } from './ui';
import { useSave } from '../store/save';

const OFFENCE: Record<string, string> = {
  busted: 'Fleeing Sindh Police Dala at high speed',
  crash: 'Reckless riding — collided with traffic while fleeing',
  fuel: 'Ran out of petrol during pursuit (suspect on foot)',
};
const CAUSE: Record<string, string> = { crash: 'Crash', fuel: 'Out of Petrol', busted: 'Crash' };

function Row({ k, v }: { k: string; v: string | number }) {
  return <div className="flex items-baseline justify-between gap-3 border-b border-dashed border-amber-900/30 py-1"><span className="text-[11px] font-bold uppercase tracking-wider text-amber-950/70">{k}</span><span className="hud-num text-right text-sm font-extrabold">{v}</span></div>;
}

export function Report({ r, onAgain, onGarage, onMenu, onShare }: { r: RunSummary; onAgain: () => void; onGarage: () => void; onMenu: () => void; onShare: () => void }) {
  const save = useSave();
  const police = r.mode === 'escape';
  const bike = BIKES[r.bike].name, loc = TRACKS[r.track].name;
  const best = save.records.bestScore;
  return (
    <div className="safe-pad absolute inset-0 z-30 flex overflow-y-auto bg-black/70" style={{ touchAction: 'pan-y' }}>
      <div className="rise m-auto flex w-full max-w-xl flex-col gap-3 py-2">
        <div className="paper relative overflow-hidden rounded-lg p-5 shadow-[0_20px_60px_rgba(0,0,0,.7)]">
          {police && r.cause === 'busted' && (
            <div className="mb-3 rounded border-4 border-double border-red-800 bg-[#f6ecd0] p-3 text-center">
              <div className="title-font text-4xl tracking-widest text-red-800">WANTED</div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-red-900">Reckless Rider · Reward: one chai</div>
              <div className="my-1 text-2xl"><Stars n={Math.max(1, r.wanted)} /></div>
            </div>
          )}
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[.3em] text-amber-950/60">{police ? 'Sindh Police · Karachi' : 'Karachi Road Safety'}</div>
              <h3 className="title-font text-3xl leading-none text-stone-900">{police ? 'Police Report' : r.cause === 'fuel' ? 'Breakdown Report' : 'Accident Report'}</h3>
            </div>
            {r.newBest && <div className="stamp stamp-in text-emerald-700">New Best</div>}
          </div>
          <div className="mt-3">
            {police ? (<>
              <Row k="Accused" v={r.nickname} /><Row k="Bike model" v={bike} /><Row k="Offence" v={OFFENCE[r.cause]} />
              <Row k="Wanted level" v={'★'.repeat(Math.max(1, r.wanted)) + '☆'.repeat(5 - Math.max(1, r.wanted))} /><Row k="Escapes" v={r.escapes} />
              <Row k="Close calls" v={r.closeCalls} /><Row k="Best multiplier" v={'x' + r.bestMult} /><Row k="Distance" v={fmtDist(r.distance)} />
              <Row k="Top speed" v={r.topSpeed + ' km/h'} /><Row k="Time on run" v={fmtTime(r.time)} /><Row k="E-Challans" v={r.challans} />
              <Row k="Score" v={fmt(r.score)} />
            </>) : (<>
              <Row k="Rider" v={r.nickname} /><Row k="Bike model" v={bike} /><Row k="Location" v={loc + (r.twoWay ? ' (two-way)' : '')} /><Row k="Cause" v={CAUSE[r.cause]} />
              <Row k="Score" v={fmt(r.score)} /><Row k="Best" v={fmt(Math.max(best, r.score))} /><Row k="Top speed" v={r.topSpeed + ' km/h'} />
              <Row k="Close calls" v={r.closeCalls} /><Row k="Distance" v={fmtDist(r.distance)} /><Row k="Best multiplier" v={'x' + r.bestMult} />
              <Row k="E-Challans" v={r.challans} /><Row k="Time" v={fmtTime(r.time)} />
            </>)}
            <Row k="PKR earned" v={(r.earned >= 0 ? '+Rs ' : '-Rs ') + fmt(Math.abs(r.earned))} />
          </div>
          <div className="mt-4 flex items-end justify-between">
            <div className="text-[10px] font-bold uppercase leading-tight tracking-widest text-amber-950/60">Location: {loc}<br />{new Date(r.date).toLocaleDateString()}</div>
            <div className="stamp stamp-in !text-[10px] text-red-800">Bike Racer Champion<br />— By HA Khan</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <button className="btn" onClick={onShare}>📤 Share Score</button>
          <button className="btn btn-primary" onClick={onAgain}>🏍️ Drive Again</button>
          <button className="btn" onClick={onGarage}>🔧 Garage</button>
          <button className="btn" onClick={onMenu}>🏠 Main Menu</button>
        </div>
        <div className="flex justify-center"><Credit /></div>
      </div>
    </div>
  );
}
