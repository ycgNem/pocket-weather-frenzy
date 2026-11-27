import { BALANCE } from '../data/balance';
import { SIM_DT, lapProfile, stepWater, type Flows, type LapProfile } from './cycle';
import { tickDeskEvents } from './deskEvents';
import {
  computeIncome,
  fernShare,
  fogTarget,
  getRates,
  gustFloor,
  hasEffectKind,
  slotWeights,
  thawing,
  type Income,
} from './derive';
import { runAutoBuy } from './economy';
import { tickDryness, tickFog } from './land';
import { earn } from './state';
import { checkStickers } from './stickers';
import { stormMult, thunderCap, thunderEnabled, tickStorm } from './storm';
import type { GameState, Rates } from './types';

/** What happened in the latest step. The scene and panels draw from this. */
export interface StepReport {
  rates: Rates;
  weights: number[];
  fernShare: number;
  flows: Flows;
  lap: LapProfile;
  income: Income;
}

/** Advances the whole game by exactly one fixed step. */
export function step(state: GameState): StepReport {
  const dt = SIM_DT;
  state.jarTime += dt;
  state.stats.playTime += dt;

  tickDeskEvents(state, dt);

  // Gust: locked full while a desk event holds it there, otherwise decays toward what the fans hold.
  if (hasEffectKind(state, 'gustLock')) state.gust = 1;
  else state.gust = Math.max(gustFloor(state), state.gust - BALANCE.gust.decayPerSec * dt);

  const rates = getRates(state);
  const weights = slotWeights(state);
  const share = fernShare(state, weights);
  const storming = state.storm !== null;

  const flows = stepWater(state.water, rates, {
    dt,
    fernShare: share,
    thunderShare: thunderEnabled(state) && !storming ? state.stormShare : 0,
    thunderCap: thunderCap(state),
    stormRate: storming ? rates.rain * BALANCE.storm.releaseRateMult : 0,
    fogTarget: fogTarget(state),
    fogFill: BALANCE.fog.fillShare,
    fogLift: BALANCE.fog.liftRate,
  });

  const income = computeIncome(state, flows.rain + flows.stormRain, weights, stormMult(state), undefined, undefined, thawing(state));
  // Everything the land earns while a Storm is on counts as the Storm's, apart from what melting snow adds.
  earn(state, (income.total - income.thaw) * dt, storming ? 'storm' : 'rain');
  earn(state, income.thaw * dt, 'thaw');

  tickDryness(state, weights, dt);
  tickStorm(state, dt);
  tickFog(state, dt);

  // Standing Order looks at the shop once per interval of jar time, not every step.
  const every = BALANCE.autoBuySeconds;
  if (state.autoBuy && Math.floor(state.jarTime / every) !== Math.floor((state.jarTime - dt) / every)) runAutoBuy(state);

  const lap = lapProfile(rates, share);
  // The sticker sheet is looked over once a second of play, not every step.
  if (Math.floor(state.stats.playTime) !== Math.floor(state.stats.playTime - dt)) {
    checkStickers(state, { income: income.total, lapTime: lap.lapTime });
  }

  return { rates, weights, fernShare: share, flows, lap, income };
}

/** Runs whole steps until `seconds` have passed. Returns the last report. */
export function advance(state: GameState, seconds: number): StepReport {
  const steps = Math.max(1, Math.round(seconds / SIM_DT));
  let report = step(state);
  for (let i = 1; i < steps; i++) report = step(state);
  return report;
}

// ---- Player input that feeds the wind ----

/** The cursor travelled this many logical pixels through the sky. */
export function sweep(state: GameState, pixels: number): void {
  if (pixels > 0) state.gust = Math.min(1, state.gust + pixels * BALANCE.gust.perPixel);
}

/** The hold-to-gust key or button was held for `dt` seconds. */
export function holdGust(state: GameState, dt: number): void {
  state.gust = Math.min(1, state.gust + BALANCE.gust.holdPerSec * dt);
}

export function setFocus(state: GameState, slot: number | null): void {
  state.focusSlot = slot !== null && state.slots[slot]?.unlocked ? slot : null;
}
