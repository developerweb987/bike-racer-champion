import type { TrackId } from '../types';

export interface MissionDef {
  id: string;
  title: string;
  desc: string;
  target: number;
  reward: number;
  /** sum = accumulate across runs, max = best single value */
  kind: 'sum' | 'max';
  metric: 'refuel' | 'cameraDodge' | 'nearMiss' | 'escape' | 'topSpeed' | 'distance' | 'mult' | 'score' | 'time' | 'wheelie' | 'runs';
  track?: TrackId;
}

export const MISSIONS: MissionDef[] = [
  { id: 'm_refuel', title: 'Fill It Up', desc: 'Refuel once at a Petrol Pump', target: 1, reward: 600, kind: 'sum', metric: 'refuel' },
  { id: 'm_cam3', title: 'Challan Dodger', desc: 'Dodge 3 Challan Cameras', target: 3, reward: 1000, kind: 'sum', metric: 'cameraDodge' },
  { id: 'm_saddar10', title: 'Saddar Slalom', desc: 'Hit 10 Near Misses in Saddar', target: 10, reward: 1500, kind: 'sum', metric: 'nearMiss', track: 'saddar' },
  { id: 'm_escape', title: 'Dala Ditcher', desc: 'Escape the Police Dala', target: 1, reward: 1800, kind: 'sum', metric: 'escape' },
  { id: 'm_speed120', title: 'Need For Speed', desc: 'Reach 120 km/h', target: 120, reward: 800, kind: 'max', metric: 'topSpeed' },
  { id: 'm_dist5', title: 'Long Haul', desc: 'Ride 5 km in a single run', target: 5000, reward: 1200, kind: 'max', metric: 'distance' },
  { id: 'm_mult7', title: 'Maximum Combo', desc: 'Reach the x7 multiplier', target: 7, reward: 2000, kind: 'max', metric: 'mult' },
  { id: 'm_wheelie', title: 'Wheelie King', desc: 'Hold a wheelie for 30 seconds total', target: 30, reward: 900, kind: 'sum', metric: 'wheelie' },
  { id: 'm_escape5', title: 'Most Wanted', desc: 'Escape the Police Dala 5 times', target: 5, reward: 4000, kind: 'sum', metric: 'escape' },
  { id: 'm_score50k', title: 'Champion', desc: 'Score 50,000 in one run', target: 50000, reward: 3000, kind: 'max', metric: 'score' },
  { id: 'm_runs10', title: 'Daily Commuter', desc: 'Complete 10 runs', target: 10, reward: 1000, kind: 'sum', metric: 'runs' },
];
