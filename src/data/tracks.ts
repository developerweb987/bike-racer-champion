import type { TrackId, TimeMode } from '../types';

export interface TrackDef {
  id: TrackId;
  name: string;
  area: string;
  desc: string;
  defaultTime: Exclude<TimeMode, 'auto'>;
  gantry: string[];
  trafficBias: Record<string, number>;
  density: number;
}

export const TRACKS: Record<TrackId, TrackDef> = {
  sef: {
    id: 'sef', name: 'Shahrah-e-Faisal', area: 'Golden Hour',
    desc: 'Wide 4-lane expressway under a warm sunset. Flyovers, pedestrian bridges, palms and glass towers.',
    defaultTime: 'sunset', gantry: ['SHAHRAH-E-FAISAL', 'AIRPORT  →', 'SADDAR  ←', 'DHA  →', 'KORANGI  →'],
    trafficBias: { hatch: 3, sedan: 3, suv: 2, van: 1.5, bus: 1.5, rickshaw: 1, loader: 0.5, bike: 1.5 }, density: 1,
  },
  dha: {
    id: 'dha', name: 'DHA / Defence', area: 'Coastal Dusk',
    desc: 'Upscale boulevards, tall decorative streetlights, sweeping curves and fast SUV / sedan traffic.',
    defaultTime: 'sunset', gantry: ['DHA PHASE 6', 'CLIFTON  →', 'KHAYABAN-E-ITTEHAD', 'SEA VIEW  →', 'PHASE 8  ←'],
    trafficBias: { hatch: 1, sedan: 4, suv: 4, van: 0.6, bus: 0.4, rickshaw: 0.2, loader: 0.2, bike: 1 }, density: 0.85,
  },
  airport: {
    id: 'airport', name: 'Jinnah Airport Road', area: 'Crisp Night',
    desc: 'Wet-look night approach with blue/white guide lights, a glowing terminal and low-flying aircraft overhead.',
    defaultTime: 'night', gantry: ['JINNAH INTL AIRPORT', 'DEPARTURES  →', 'ARRIVALS  →', 'CITY  ←', 'NATIONAL STADIUM  ←'],
    trafficBias: { hatch: 2, sedan: 3, suv: 2.5, van: 2, bus: 1, rickshaw: 0.5, loader: 1, bike: 1 }, density: 0.95,
  },
  saddar: {
    id: 'saddar', name: 'Saddar', area: 'Neon Old City',
    desc: 'Sandstone arches, neon boards, overhead wires and chaos. Rickshaws, loaders and minibuses everywhere.',
    defaultTime: 'night', gantry: ['SADDAR', 'EMPRESS MARKET  →', 'II CHUNDRIGAR  ←', 'BOHRI BAZAAR', 'FRERE HALL  →'],
    trafficBias: { hatch: 1.5, sedan: 1, suv: 0.5, van: 1, bus: 3, rickshaw: 4, loader: 2.5, bike: 2.5 }, density: 1.25,
  },
};
export const TRACK_ORDER: TrackId[] = ['sef', 'dha', 'airport', 'saddar'];
