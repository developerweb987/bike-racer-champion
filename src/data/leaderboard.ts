import type { BikeId, GameMode, TrackId } from '../types';

/**
 * Leaderboard service. The UI and game only talk to the `LeaderboardService` interface, so a Firebase / Supabase
 * implementation (global online board) can be dropped in by replacing `leaderboard` at the bottom of this file —
 * nothing else needs to change. All methods are async for that reason.
 */
export interface LbEntry {
  id: string;
  nickname: string;
  bike: BikeId;
  track: TrackId;
  mode: GameMode;
  score: number;
  distance: number;
  date: number;
  /** true for pre-seeded AI rival rows */
  rival?: boolean;
}

export interface LeaderboardService {
  submit(entry: Omit<LbEntry, 'id'>): Promise<LbEntry>;
  top(limit?: number, filter?: { mode?: GameMode }): Promise<LbEntry[]>;
}

const KEY = 'bike-racer-champion-leaderboard-v1';
const MAX = 20;

const RIVALS: Omit<LbEntry, 'id' | 'date'>[] = [
  { nickname: 'Rickshaw Raja', bike: 'cd70', track: 'saddar', mode: 'chill', score: 14200, distance: 3100 },
  { nickname: 'Dala Dodger', bike: 'cg125', track: 'sef', mode: 'escape', score: 11800, distance: 2650 },
  { nickname: 'Clifton Kid', bike: 'gs150', track: 'dha', mode: 'chill', score: 9600, distance: 2300 },
  { nickname: 'Chai Wala Zain', bike: 'cd70', track: 'airport', mode: 'chill', score: 7400, distance: 1900 },
  { nickname: 'Lyari Lightning', bike: 'cg125', track: 'saddar', mode: 'escape', score: 5200, distance: 1400 },
  { nickname: 'Burger Bilal', bike: 'cd70', track: 'sef', mode: 'chill', score: 3300, distance: 1000 },
  { nickname: 'Challan Chacha', bike: 'cd70', track: 'dha', mode: 'chill', score: 1800, distance: 640 },
];

const seed = (): LbEntry[] => RIVALS.map((r, i) => ({ ...r, id: 'rival-' + i, rival: true, date: Date.now() - (i + 2) * 86400000 }));

class LocalLeaderboard implements LeaderboardService {
  private read(): LbEntry[] {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) { const a = JSON.parse(raw); if (Array.isArray(a)) return a as LbEntry[]; }
    } catch { /* ignore */ }
    const s = seed(); this.write(s); return s;
  }
  private write(a: LbEntry[]) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* quota */ } }

  async submit(e: Omit<LbEntry, 'id'>): Promise<LbEntry> {
    const entry: LbEntry = { ...e, id: `${e.date}-${Math.random().toString(36).slice(2, 7)}` };
    const all = [...this.read(), entry].sort((a, b) => b.score - a.score).slice(0, MAX);
    this.write(all);
    return entry;
  }
  async top(limit = MAX, filter?: { mode?: GameMode }): Promise<LbEntry[]> {
    let a = this.read().sort((x, y) => y.score - x.score);
    if (filter?.mode) a = a.filter((e) => e.mode === filter.mode);
    return a.slice(0, limit);
  }
}

export const leaderboard: LeaderboardService = new LocalLeaderboard();
