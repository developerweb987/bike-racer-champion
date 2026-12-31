import { useSyncExternalStore } from 'react';
import type { SaveData, RunSummary, BikeId, UpgradeKey } from '../types';
import { BIKES, defaultUpgrades, upgradeCost, UPGRADES } from '../data/bikes';
import { MISSIONS } from '../data/missions';
import { leaderboard } from '../data/leaderboard';

const KEY = 'bike-racer-champion-v1';

const fresh = (): SaveData => ({
  nickname: '',
  pkr: 500,
  bike: 'cd70',
  track: 'sef',
  mode: 'chill',
  bikes: {
    cd70: { owned: true, color: 'red', up: defaultUpgrades() },
    cg125: { owned: false, color: 'black', up: defaultUpgrades() },
    gs150: { owned: false, color: 'blue', up: defaultUpgrades() },
  },
  records: {
    bestScore: 0, bestChill: 0, bestEscape: 0, longestRun: 0, bestMult: 1, topSpeed: 0, totalRuns: 0, totalDistance: 0,
    closeCalls: 0, refills: 0, escapes: 0, challans: 0, totalEarned: 0,
  },
  settings: {
    quality: typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 'medium' : 'high', time: 'auto', twoWay: false, control: 'arrows', autoThrottle: typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches,
    tiltSens: 1, tiltZero: 0, volMaster: 0.8, volGame: 0.9, volRadio: 0.5, camera: 'chase', countdown: true,
  },
  missions: {},
  journal: [],
});

const merge = <T extends object>(base: T, extra: unknown): T => {
  if (!extra || typeof extra !== 'object') return base;
  const out = { ...base } as Record<string, unknown>;
  for (const k of Object.keys(base)) {
    const bv = (base as Record<string, unknown>)[k];
    const ev = (extra as Record<string, unknown>)[k];
    if (ev === undefined) continue;
    if (bv && typeof bv === 'object' && !Array.isArray(bv)) out[k] = merge(bv as object, ev);
    else out[k] = ev;
  }
  // keep dynamic keys (missions map)
  if ('missions' in base) out.missions = (extra as SaveData).missions ?? {};
  if ('journal' in base) out.journal = Array.isArray((extra as SaveData).journal) ? (extra as SaveData).journal : [];
  return out as T;
};

/* ---- multi-rider storage: { active, profiles{ name -> SaveData } } ---- */
const ROOT_KEY = 'bike-racer-champion-v2';
const OLD_KEY = 'bike-racer-champion-v1';
interface Root { active: string | null; profiles: Record<string, SaveData> }
let legacy: SaveData | null = null;

const loadRoot = (): Root => {
  try {
    const raw = localStorage.getItem(ROOT_KEY);
    if (raw) {
      const r = JSON.parse(raw) as Root;
      const profiles: Record<string, SaveData> = {};
      for (const [k, v] of Object.entries(r.profiles ?? {})) profiles[k] = merge(fresh(), v);
      return { active: r.active && profiles[r.active] ? r.active : null, profiles };
    }
    const old = localStorage.getItem(OLD_KEY);
    if (old) legacy = merge(fresh(), JSON.parse(old)); // adopted by the first rider who signs in
  } catch { /* ignore */ }
  return { active: null, profiles: {} };
};

let root: Root = loadRoot();
let state: SaveData = root.active ? root.profiles[root.active] : fresh();
const listeners = new Set<() => void>();

const persist = () => {
  try {
    if (root.active) root.profiles[root.active] = state;
    localStorage.setItem(ROOT_KEY, JSON.stringify(root));
  } catch { /* quota / private mode */ }
};
const notify = () => listeners.forEach((l) => l());

export const NAME_MAX = 16;
export const validateName = (raw: string): string | null => {
  const n = raw.trim().replace(/\s+/g, ' ');
  if (!n) return 'Please enter a rider name';
  if (n.length > NAME_MAX) return `Max ${NAME_MAX} characters`;
  if (!/^[\p{L}\p{N} _.'\-]+$/u.test(n)) return 'Letters, numbers, space . _ - \' only';
  return null;
};
export const getNickname = () => root.active ?? '';
export const listRiders = () => Object.keys(root.profiles);
/** create a rider (or switch to them if the name already exists, case-insensitive) */
export const signIn = (raw: string): string | null => {
  const err = validateName(raw); if (err) return err;
  const n = raw.trim().replace(/\s+/g, ' ');
  const existing = Object.keys(root.profiles).find((k) => k.toLowerCase() === n.toLowerCase());
  if (existing) root.active = existing;
  else {
    const prof = legacy ? { ...legacy } : fresh(); legacy = null;
    prof.nickname = n; root.profiles[n] = prof; root.active = n;
  }
  state = root.profiles[root.active!]; state.nickname = root.active!;
  persist(); notify(); return null;
};
export const getSave = () => state;
export const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export const update = (fn: (s: SaveData) => void) => {
  const next = structuredClone(state);
  fn(next);
  state = next;
  persist();
  notify();
};

export const useSave = (): SaveData => useSyncExternalStore(subscribe, getSave, getSave);

export const buyBike = (id: BikeId): boolean => {
  const price = BIKES[id].price;
  if (state.bikes[id].owned || state.pkr < price) return false;
  update((s) => { s.pkr -= price; s.bikes[id].owned = true; s.bike = id; });
  return true;
};

export const buyUpgrade = (id: BikeId, key: UpgradeKey): boolean => {
  const lvl = state.bikes[id].up[key];
  const def = UPGRADES.find((u) => u.key === key)!;
  if (lvl >= def.max) return false;
  const cost = upgradeCost(key, lvl);
  if (state.pkr < cost) return false;
  update((s) => { s.pkr -= cost; s.bikes[id].up[key] = lvl + 1; });
  return true;
};

export interface RunMetrics {
  refuel: number; cameraDodge: number; nearMiss: number; escape: number; topSpeed: number;
  distance: number; mult: number; score: number; wheelie: number; track: string; mode: string;
}

/** Apply finished run to records, wallet, missions and journal. Returns the summary with newBest set. */
export const commitRun = (sum: Omit<RunSummary, 'id' | 'date' | 'newBest' | 'nickname'>, m: RunMetrics, refills: number): RunSummary => {
  let out!: RunSummary;
  update((s) => {
    const r = s.records;
    const modeBest = sum.mode === 'escape' ? r.bestEscape : r.bestChill;
    const newBest = sum.score > modeBest;
    if (sum.mode === 'escape') r.bestEscape = Math.max(r.bestEscape, sum.score); else r.bestChill = Math.max(r.bestChill, sum.score);
    r.bestScore = Math.max(r.bestScore, sum.score);
    r.longestRun = Math.max(r.longestRun, sum.distance);
    r.bestMult = Math.max(r.bestMult, sum.bestMult);
    r.topSpeed = Math.max(r.topSpeed, sum.topSpeed);
    r.totalRuns++;
    r.totalDistance += sum.distance;
    r.closeCalls += sum.closeCalls;
    r.refills += refills;
    r.escapes += sum.escapes;
    r.challans += sum.challans;
    r.totalEarned += Math.max(0, sum.earned);
    s.pkr = Math.max(0, s.pkr + sum.earned);
    out = { ...sum, nickname: s.nickname || 'Rider', id: Date.now(), date: Date.now(), newBest };
    s.journal.unshift(out);
    s.journal = s.journal.slice(0, 40);
    for (const md of MISSIONS) {
      const cur = s.missions[md.id] ?? { progress: 0, claimed: false };
      if (cur.claimed) { s.missions[md.id] = cur; continue; }
      if (md.track && md.track !== m.track) { s.missions[md.id] = cur; continue; }
      const v = ({
        refuel: m.refuel, cameraDodge: m.cameraDodge, nearMiss: m.nearMiss, escape: m.escape,
        topSpeed: m.topSpeed, distance: m.distance, mult: m.mult, score: m.score, wheelie: m.wheelie,
        runs: 1, time: sum.time,
      } as Record<string, number>)[md.metric] ?? 0;
      cur.progress = md.kind === 'max' ? Math.max(cur.progress, v) : cur.progress + v;
      s.missions[md.id] = cur;
    }
  });
  void leaderboard.submit({ nickname: out.nickname, bike: out.bike, track: out.track, mode: out.mode, score: out.score, distance: out.distance, date: out.date });
  return out;
};

export const claimMission = (id: string) => {
  const md = MISSIONS.find((x) => x.id === id);
  if (!md) return;
  update((s) => {
    const cur = s.missions[id];
    if (cur && !cur.claimed && cur.progress >= md.target) { cur.claimed = true; s.pkr += md.reward; }
  });
};

export const resetAll = () => { const n = state.nickname; state = fresh(); state.nickname = n; persist(); notify(); };
