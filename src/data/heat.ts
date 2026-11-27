import { BAND_IDS, type BandId, type FlowId } from './ids';

/**
 * Temperature. A jar with a climate (a `heat` row on its biome) has three bands, each standing at one of
 * five steps. Heat is moved between bands that touch, never made: the steps always add up to what the
 * biome gives plus what its tiles add. Each band drives one flow, and the two ends of the jar are about snow.
 */

/** The coldest and hottest a band can be. Steps are whole numbers in between, with Mild at 0. */
export const HEAT_MIN = -2;
export const HEAT_MAX = 2;

const STEP_NAMES = ['Frozen', 'Cold', 'Mild', 'Warm', 'Hot'] as const;

export interface BandDef {
  name: string;
  /** The flow this band's temperature speeds up or slows down. */
  flow: FlowId;
  /** What it multiplies that flow by at each step, Frozen first. */
  mult: readonly [number, number, number, number, number];
  /** Which way it wants to go, for the panel. */
  wants: string;
}

export const BANDS: Record<BandId, BandDef> = {
  ground: {
    name: 'Ground',
    flow: 'evaporate',
    mult: [0.5, 0.75, 1, 1.25, 1.5],
    wants: 'Warm ground speeds up Evaporate.',
  },
  lowSky: {
    name: 'Low Sky',
    flow: 'condense',
    mult: [2, 1.5, 1, 0.75, 0.5],
    wants: 'A cold low sky speeds up Condense.',
  },
  highSky: {
    name: 'High Sky',
    flow: 'rain',
    mult: [0.8, 0.9, 1, 1.15, 1.3],
    wants: 'A warm high sky speeds up Rain. A frozen one snows.',
  },
};

export const HEAT = {
  /** It snows while the high sky is at this step or colder. */
  snowAt: -2,
  /** Snow settles on a Peak while it snows and the ground is at this step or colder. */
  packAt: -1,
  /** Snow melts off a Peak while the ground is at this step or warmer: a Thaw. One step above `packAt`. */
  thawAt: 0,
} as const;

/**
 * The two places a Heat Pump can work, lower band first. A jar remembers one number for each: how many
 * steps have been brought down from the upper band to the lower. Below zero, they were sent up.
 */
export const PUMP_PAIRS: readonly (readonly [BandId, BandId])[] = [
  ['ground', 'lowSky'],
  ['lowSky', 'highSky'],
];

export function clampStep(step: number): number {
  return Math.max(HEAT_MIN, Math.min(HEAT_MAX, Math.round(step)));
}

export function stepName(step: number): string {
  return STEP_NAMES[clampStep(step) - HEAT_MIN] ?? 'Mild';
}

/** What a band at this step multiplies its flow by. */
export function bandMult(band: BandId, step: number): number {
  return BANDS[band].mult[clampStep(step) - HEAT_MIN] ?? 1;
}

/** Bands from the top of the jar down, the way the panel lists them. */
export const BANDS_TOP_DOWN: readonly BandId[] = [...BAND_IDS].reverse();
