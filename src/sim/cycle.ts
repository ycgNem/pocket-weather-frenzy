import { TICK_HZ } from '../config';
import { FLOWS, RESERVOIRS, type FlowId } from '../data/ids';
import type { Rates, Water } from './types';

/** Length of one simulation step in seconds. The sim only ever steps by this amount. */
export const SIM_DT = 1 / TICK_HZ;

/**
 * The water cycle as pure maths. Nothing here knows about gadgets, tiles or Bloom.
 *
 *   pool --evaporate--> vapor --condense--> cloud --rain--> soil --collect--> pool
 *                         ^                   |               (fern share of rain)
 *                         |                   +--> thunder    canopy --transpire--> vapor
 *                         |                   +--> fog --lift (only what is over its target)--+
 *                         +-------------------------------------------------------------------+
 *
 * Every flow moves a fraction of its source each second, so water waits `1 / rate`
 * seconds in each place on average and a reservoir can never go negative.
 */

export function totalWater(water: Water): number {
  let sum = 0;
  for (const id of RESERVOIRS) sum += water[id];
  return sum;
}

/** Water that is actually going round. The thunderhead and the fog hold theirs still. */
export function circulatingWater(water: Water): number {
  return totalWater(water) - water.thunder - water.fog;
}

export interface StepOptions {
  dt: number;
  /** Share of rain that lands on recycling (Fern) tiles, 0 to 1. */
  fernShare: number;
  /** Share of new cloud diverted to the thunderhead, 0 to 1. */
  thunderShare: number;
  /** Most water the thunderhead may hold. */
  thunderCap: number;
  /** Rate at which the thunderhead empties. Zero outside a Storm. */
  stormRate: number;
  /** Water the fog is meant to hold, ml. Zero for no fog. */
  fogTarget?: number;
  /** Share of new cloud that goes to the fog while it is short of its target, 0 to 1. */
  fogFill?: number;
  /** Rate at which fog over its target lifts back into vapor. */
  fogLift?: number;
}

/** Flows during one step, in ml per second. */
export interface Flows {
  evaporate: number;
  condense: number;
  toThunder: number;
  /** Cloud settling as fog, and fog lifting back into vapor. */
  toFog: number;
  fogLift: number;
  rain: number;
  stormRain: number;
  collect: number;
  transpire: number;
}

/** Fraction of a reservoir that leaves in `dt` seconds at rate `k`. Exact for any `dt`. */
function moved(k: number, dt: number): number {
  return 1 - Math.exp(-k * dt);
}

/**
 * Average seconds water waits at a flow with rate `k`, for a sim that steps in
 * `SIM_DT`. It is `1 / k` for slow flows and can never drop below one step, which
 * is the jar's built-in speed limit: a lap takes at least one step per stage.
 */
export function waitFor(k: number): number {
  return SIM_DT / moved(k, SIM_DT);
}

/**
 * Advances the water by one step, in place. Every flow is computed from the amounts
 * at the start of the step, so the order of the lines below cannot change the result.
 */
export function stepWater(water: Water, rates: Rates, opts: StepOptions): Flows {
  const { dt, fernShare, thunderShare, thunderCap, stormRate } = opts;

  const evap = water.pool * moved(rates.evaporate, dt);
  const cond = water.vapor * moved(rates.condense, dt);
  const rain = water.cloud * moved(rates.rain, dt);
  const coll = water.soil * moved(rates.collect, dt);
  const tran = water.canopy * moved(rates.transpire, dt);
  const stormRain = stormRate > 0 ? water.thunder * moved(stormRate, dt) : 0;

  const thunderRoom = Math.max(0, thunderCap - water.thunder);
  const toThunder = Math.min(cond * thunderShare, thunderRoom);

  // Fog takes its share of what the thunderhead left until it holds its target. Anything over lifts away.
  const fogTarget = opts.fogTarget ?? 0;
  const toFog = Math.min((cond - toThunder) * (opts.fogFill ?? 0), Math.max(0, fogTarget - water.fog));
  const lift = Math.max(0, water.fog - fogTarget) * moved(opts.fogLift ?? 0, dt);

  const landed = rain + stormRain;

  water.pool += coll - evap;
  water.vapor += evap + tran + lift - cond;
  water.cloud += cond - toThunder - toFog - rain;
  water.thunder += toThunder - stormRain;
  water.fog += toFog - lift;
  water.soil += landed * (1 - fernShare) - coll;
  water.canopy += landed * fernShare - tran;

  return {
    evaporate: evap / dt,
    condense: cond / dt,
    toThunder: toThunder / dt,
    toFog: toFog / dt,
    fogLift: lift / dt,
    rain: rain / dt,
    stormRain: stormRain / dt,
    collect: coll / dt,
    transpire: tran / dt,
  };
}

export interface LapProfile {
  /** Seconds for an average drop to go all the way round. */
  lapTime: number;
  /** Seconds of each lap spent waiting for each flow. They add up to `lapTime`. */
  wait: Record<FlowId, number>;
  /** The flow water waits longest for. */
  bottleneck: FlowId;
}

/**
 * Where a lap's time goes. Rain on Fern tiles skips Collect and Evaporate and
 * takes the transpire path instead.
 */
export function lapProfile(rates: Rates, fernShare: number): LapProfile {
  const viaPool = 1 - fernShare;
  const wait: Record<FlowId, number> = {
    evaporate: viaPool * waitFor(rates.evaporate),
    condense: waitFor(rates.condense),
    rain: waitFor(rates.rain),
    collect: viaPool * waitFor(rates.collect),
    transpire: fernShare > 0 ? fernShare * waitFor(rates.transpire) : 0,
  };
  let lapTime = 0;
  let bottleneck: FlowId = 'evaporate';
  for (const flow of FLOWS) {
    lapTime += wait[flow];
    if (wait[flow] > wait[bottleneck]) bottleneck = flow;
  }
  return { lapTime, wait, bottleneck };
}

export interface SteadyState {
  /** Rain in ml per second once the cycle has settled. */
  flow: number;
  lap: LapProfile;
  /** Where the circulating water settles. `thunder` and `fog` are always 0 here. */
  water: Water;
}

/**
 * The settled answer for a given amount of circulating water. This is what the
 * step function converges to, and what offline progress pays from.
 */
export function steadyState(circulating: number, rates: Rates, fernShare: number): SteadyState {
  const lap = lapProfile(rates, fernShare);
  const flow = circulating / lap.lapTime;
  return {
    flow,
    lap,
    water: {
      pool: flow * lap.wait.evaporate,
      vapor: flow * lap.wait.condense,
      cloud: flow * lap.wait.rain,
      thunder: 0,
      fog: 0,
      soil: flow * lap.wait.collect,
      canopy: flow * lap.wait.transpire,
    },
  };
}
