import type { ReactNode } from 'react';

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
export const fmtDist = (m: number) => (m >= 1000 ? (m / 1000).toFixed(2) + ' km' : Math.round(m) + ' m');
export const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const Credit = ({ className = '' }: { className?: string }) => (
  <div className={`inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-black/50 px-3 py-1 text-[11px] font-bold uppercase tracking-[.18em] text-amber-300 ${className}`}>
    <span className="inline-block h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#ffb020]" /> Game by HA Khan
  </div>
);

export function Screen({ title, onBack, children, right, wide }: { title: string; onBack: () => void; children: ReactNode; right?: ReactNode; wide?: boolean }) {
  return (
    <div className="safe-pad absolute inset-0 z-20 flex items-stretch justify-center bg-gradient-to-b from-black/70 via-black/55 to-black/75">
      <div className={`rise flex h-full w-full ${wide ? 'max-w-6xl' : 'max-w-3xl'} flex-col gap-3 py-2`}>
        <div className="flex items-center gap-3">
          <button className="btn !px-4" onClick={onBack} aria-label="Back">◀ Back</button>
          <h2 className="title-font flex-1 text-2xl text-amber-300 sm:text-3xl">{title}</h2>
          {right}
        </div>
        <div className="glass min-h-0 flex-1 overflow-y-auto p-4 sm:p-6" style={{ touchAction: 'pan-y' }}>{children}</div>
        <div className="flex justify-center"><Credit /></div>
      </div>
    </div>
  );
}

export const Bar = ({ value, max = 100, color = '#ffb020', label, extra }: { value: number; max?: number; color?: string; label?: string; extra?: ReactNode }) => (
  <div>
    {(label || extra) && <div className="mb-1 flex justify-between text-xs font-semibold uppercase tracking-wider text-white/70"><span>{label}</span><span>{extra}</span></div>}
    <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
      <div className="h-full rounded-full transition-all duration-300" style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`, background: `linear-gradient(90deg, ${color}99, ${color})`, boxShadow: `0 0 10px ${color}88` }} />
    </div>
  </div>
);

export const Segmented = <T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) => (
  <div className="flex flex-wrap gap-2">
    {options.map((o) => (
      <button key={o.id} onClick={() => onChange(o.id)} className={`btn !py-2 !text-xs ${value === o.id ? 'btn-primary' : ''}`}>{o.label}</button>
    ))}
  </div>
);

export const Stars = ({ n, max = 5 }: { n: number; max?: number }) => (
  <span className="tracking-widest">{Array.from({ length: max }, (_, i) => <span key={i} className={i < n ? 'text-amber-400 drop-shadow-[0_0_6px_#ffb020]' : 'text-white/20'}>★</span>)}</span>
);
