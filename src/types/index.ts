export type BikeId = 'cd70' | 'cg125' | 'gs150';
export type TrackId = 'sef' | 'dha' | 'airport' | 'saddar';
export type GameMode = 'chill' | 'escape';
export type TimeMode = 'auto' | 'day' | 'sunset' | 'night' | 'rain';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type CamMode = 'chase' | 'fpv' | 'low';
export type ControlScheme = 'arrows' | 'tilt' | 'wheel';
export type UpgradeKey = 'engine' | 'exhaust' | 'tires' | 'tank';
export type ToolKind = 'spikes' | 'oil' | 'fake' | 'nitro';
export type View = 'menu' | 'garage' | 'play';

export interface BikeUpgrades { engine: number; exhaust: number; tires: number; tank: number }
export interface BikeSave { owned: boolean; color: string; up: BikeUpgrades }

export interface Settings {
  quality: Quality;
  time: TimeMode;
  twoWay: boolean;
  control: ControlScheme;
  autoThrottle: boolean;
  tiltSens: number;
  tiltZero: number;
  volMaster: number;
  volGame: number;
  volRadio: number;
  camera: CamMode;
  countdown: boolean;
}

export interface Records {
  bestScore: number; bestChill: number; bestEscape: number; longestRun: number; bestMult: number; topSpeed: number;
  totalRuns: number; totalDistance: number; closeCalls: number; refills: number;
  escapes: number; challans: number; totalEarned: number;
}

export interface RunSummary {
  id: number;
  nickname: string;
  date: number;
  mode: GameMode;
  track: TrackId;
  bike: BikeId;
  cause: 'crash' | 'fuel' | 'busted';
  score: number;
  distance: number;
  topSpeed: number;
  closeCalls: number;
  bestMult: number;
  time: number;
  wanted: number;
  escapes: number;
  challans: number;
  earned: number;
  twoWay: boolean;
  newBest: boolean;
}

export interface SaveData {
  nickname: string;
  pkr: number;
  bike: BikeId;
  track: TrackId;
  mode: GameMode;
  bikes: Record<BikeId, BikeSave>;
  records: Records;
  settings: Settings;
  missions: Record<string, { progress: number; claimed: boolean }>;
  journal: RunSummary[];
}

export interface HudState {
  speed: number; gear: number; rpm: number; fuel: number; nitro: number;
  score: number; mult: number; multT: number; pkr: number; dist: number;
  wanted: number; tools: ToolKind[]; policeGap: number; wheelie: boolean;
  nitroOn: boolean; time: number; nickname: string; count: number; draft: number; shift: number; speedFrac: number; radar: { x: number; z: number; k: number }[]; split: string; mode: GameMode; fpv: boolean; lowFuel: boolean;
}

export interface Toast { id: number; text: string; kind: 'good' | 'bad' | 'info' | 'warn' }
