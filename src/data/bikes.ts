import type { BikeId, UpgradeKey, BikeUpgrades } from '../types';

export interface BikeDef {
  id: BikeId;
  name: string;
  tagline: string;
  desc: string;
  strengths: string[];
  price: number;
  /** km/h */
  topBase: number;
  topMax: number;
  /** m/s^2 */
  accel: number;
  handling: number; // 0..1 lateral agility
  braking: number; // m/s^2
  econ: number; // fuel burn multiplier (lower = better)
  wheelieTorque: number; // 0..1
}

export const BIKES: Record<BikeId, BikeDef> = {
  cd70: {
    id: 'cd70', name: 'CD 70', tagline: '70cc Commuter Classic',
    desc: 'Slim frame, round headlamp, narrow tyres and a kick-start buzz. The Karachi commuter that squeezes through anything.',
    strengths: ['Ultra-nimble lane weaving', 'Best fuel economy', 'Easy control'],
    price: 0, topBase: 95, topMax: 110, accel: 5.2, handling: 1.0, braking: 12, econ: 0.62, wheelieTorque: 0.45,
  },
  cg125: {
    id: 'cg125', name: 'CG 125', tagline: '125cc Street Legend',
    desc: 'Boxy fuel tank, twin rear shocks, chrome fenders and that loud signature thump. A legend of every Karachi gali.',
    strengths: ['Punchy acceleration', 'Signature thump exhaust', 'Strong wheelie torque'],
    price: 15000, topBase: 125, topMax: 145, accel: 7.4, handling: 0.9, braking: 14, econ: 0.9, wheelieTorque: 1.0,
  },
  gs150: {
    id: 'gs150', name: '150cc Street Racer', tagline: 'GS / CB 150 Style',
    desc: 'Muscular tank shrouds, wide tubeless tyres, a front disc brake and a sporty stance. Built for Shahrah-e-Faisal at full tilt.',
    strengths: ['High-speed stability', 'Strongest braking', 'Highest top speed'],
    price: 40000, topBase: 155, topMax: 180, accel: 7.0, handling: 0.82, braking: 19, econ: 1.1, wheelieTorque: 0.75,
  },
};

export const BIKE_ORDER: BikeId[] = ['cd70', 'cg125', 'gs150'];

export const COLORS: { id: string; name: string; hex: string }[] = [
  { id: 'red', name: 'Classic Red', hex: '#c8141c' },
  { id: 'black', name: 'Jet Black', hex: '#0d0d10' },
  { id: 'blue', name: 'Midnight Blue', hex: '#10246b' },
  { id: 'grey', name: 'Matte Grey', hex: '#6b6f76' },
  { id: 'green', name: 'Racing Green', hex: '#0c6b3a' },
];

export const UPGRADES: { key: UpgradeKey; name: string; desc: string; max: number; base: number }[] = [
  { key: 'engine', name: 'Engine', desc: '+ Top speed', max: 5, base: 900 },
  { key: 'exhaust', name: 'Exhaust & Gears', desc: '+ Acceleration, deeper sound', max: 5, base: 800 },
  { key: 'tires', name: 'Tyres & Brakes', desc: '+ Handling, stopping power', max: 5, base: 700 },
  { key: 'tank', name: 'Fuel / Nitro Tank', desc: '+ Capacity, faster nitro refill', max: 5, base: 600 },
];

export const upgradeCost = (key: UpgradeKey, level: number): number => {
  const u = UPGRADES.find((x) => x.key === key)!;
  return Math.round((u.base * Math.pow(1.55, level)) / 50) * 50;
};

export interface BikeStats {
  topSpeed: number; // km/h
  accel: number;
  handling: number;
  braking: number;
  fuelCap: number; // units (100 = base)
  nitroCap: number;
  nitroRefill: number;
}

export const computeStats = (id: BikeId, up: BikeUpgrades): BikeStats => {
  const b = BIKES[id];
  return {
    topSpeed: b.topBase + ((b.topMax - b.topBase) * up.engine) / 5,
    accel: b.accel * (1 + up.exhaust * 0.07),
    handling: b.handling * (1 + up.tires * 0.05),
    braking: b.braking * (1 + up.tires * 0.07),
    fuelCap: 100 * (1 + up.tank * 0.12),
    nitroCap: 100 * (1 + up.tank * 0.1),
    nitroRefill: 1 + up.tank * 0.15,
  };
};

export const defaultUpgrades = (): BikeUpgrades => ({ engine: 0, exhaust: 0, tires: 0, tank: 0 });
