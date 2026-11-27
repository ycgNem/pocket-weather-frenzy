import { BALANCE } from '../data/balance';
import { SIM_DT, totalWater } from './cycle';
import {
  fogTargetShare,
  gustFloor,
  hasFlag,
  offlineCap,
  packTrend,
  slotRules,
  slotWeights,
  steadySnapshot,
  thawing,
} from './derive';
import { clearEffects } from './deskEvents';
import { runAutoBuy } from './economy';
import { tickDryness } from './land';
import { earn } from './state';
import { chargeSeconds, thunderCap, thunderEnabled } from './storm';
import { step } from './tick';
import type { GameState } from './types';

export interface OfflineReport {
  /** Seconds that were paid for, after the cap. */
  seconds: number;
  /** Seconds away before the cap. */
  away: number;
  capped: boolean;
  bloom: number;
  /** Storms the Storm Bell released while away. */
  storms: number;
  /** Gadgets Standing Order bought with what the jar earned. */
  autoBought: number;
}

interface Sample {
  /** Bloom per second averaged over whole Storm cycles. */
  income: number;
  /** Seconds from one Storm ending to the next. */
  cycle: number;
  /** The jar just after a Storm ended. */
  after: GameState;
}

/**
 * With a Storm Bell the jar never settles: it charges, bursts and charges again.
 * Its long-run income is measured by running a copy through a fixed number of
 * whole cycles, which costs the same however long the player was away. A jar whose
 * Storms pay by where the bolts land is run through more of them, so that one lucky
 * or unlucky Storm does not set the pay for a whole night.
 */
function sampleStormCycles(state: GameState): Sample | null {
  if (!thunderEnabled(state) || !hasFlag(state, 'stormBell') || state.stormShare <= 0) return null;
  const copy = structuredClone(state);
  // Snow is put where the temperature is taking it, so that one melt is not averaged into the whole night.
  // What a melt in progress still pays is counted apart (`thawTail`).
  for (const slot of copy.slots) {
    const trend = packTrend(copy, slotRules(slot));
    if (slot.unlocked && trend !== 0) slot.dry = trend > 0 ? 1 : 0;
  }
  copy.nextDeskEventIn = Infinity;
  // The measurement is of the jar as it stands, so nothing may be bought inside it.
  copy.autoBuy = false;
  const limit = Math.round(BALANCE.offline.sampleMaxSeconds / SIM_DT);
  const struck = copy.slots.some((slot) => {
    const rules = slotRules(slot);
    return slot.unlocked && (rules.strikeFill === true || rules.boltDraw !== undefined);
  });
  const wanted = struck ? BALANCE.offline.sampleCyclesStruck : BALANCE.offline.sampleCycles;
  // What has been measured so far, in case time runs out before every cycle wanted has been seen.
  let partial: Sample | null = null;
  let wasStorm = copy.storm !== null;
  let ended = 0;
  let startStep = 0;
  let startBloom = 0;
  for (let i = 1; i <= limit; i++) {
    step(copy);
    const isStorm = copy.storm !== null;
    if (wasStorm && !isStorm) {
      ended += 1;
      if (ended === 1) {
        startStep = i;
        startBloom = copy.bloomAllTime;
      } else {
        const cycles = ended - 1;
        const seconds = (i - startStep) * SIM_DT;
        const sample = { income: (copy.bloomAllTime - startBloom) / seconds, cycle: seconds / cycles, after: copy };
        if (cycles >= wanted) return sample;
        if (cycles >= BALANCE.offline.sampleCycles) partial = { ...sample, after: structuredClone(copy) };
      }
    }
    wasStorm = isStorm;
  }
  return partial;
}

/**
 * What snow that is melting when the jar is left still pays. It goes on melting in a straight line, so
 * what it adds is the area under that line, at the rate the tile earns once the jar has settled.
 */
function thawTail(state: GameState, seconds: number): number {
  if (!thawing(state)) return 0;
  const income = steadySnapshot(state).income;
  let bloom = 0;
  state.slots.forEach((slot, i) => {
    const def = slotRules(slot);
    if (!slot.unlocked || def.thawBonus === undefined || slot.dry <= 0) return;
    const melt = def.meltSeconds ?? 1;
    const lasts = Math.min(seconds, slot.dry * melt);
    const area = slot.dry * lasts - (lasts * lasts) / (2 * melt);
    bloom += (income.slots[i]?.base ?? 0) * income.mult * def.thawBonus * area;
  });
  return bloom;
}

/**
 * Pays for time away without replaying it. The jar is moved to its settled state
 * and paid `settled income × time`. Anything that needs a player (Gust above the
 * fan floor, desk events, catching bolts) is not counted. Absences shorter than
 * `minSeconds` change nothing.
 */
export function applyOffline(
  state: GameState,
  awaySeconds: number,
  minSeconds: number = BALANCE.offline.minSeconds,
): OfflineReport {
  const away = Number.isFinite(awaySeconds) ? Math.max(0, awaySeconds) : 0;
  const cap = offlineCap(state);
  const seconds = Math.min(away, cap);
  if (seconds < minSeconds || seconds <= 0) {
    return { seconds: 0, away, capped: false, bloom: 0, storms: 0, autoBought: 0 };
  }

  // Things that only last while someone is watching are over.
  clearEffects(state);
  state.deskEvent = null;
  state.focusSlot = null;
  state.gust = gustFloor(state);
  if (state.storm) {
    state.water.cloud += state.water.thunder;
    state.water.thunder = 0;
    state.storm = null;
  }

  let bloom: number;
  let storms = 0;
  const melt = thawTail(state, seconds);
  const sample = sampleStormCycles(state);
  if (sample) {
    bloom = sample.income * seconds;
    storms = Math.floor(seconds / sample.cycle);
    state.water = sample.after.water;
    state.thunderCharge = sample.after.thunderCharge;
    state.fogSettle = sample.after.fogSettle;
    state.rng = sample.after.rng;
    state.nextBoltId = sample.after.nextBoltId;
    state.slots.forEach((slot, i) => (slot.dry = sample.after.slots[i]?.dry ?? slot.dry));
    state.stats.stormsReleased += storms;
    state.stats.stormsThisJar += storms;
  } else {
    // A thunderhead left charging fills up at its usual pace, then sits there holding its water back.
    if (thunderEnabled(state) && state.stormShare > 0) {
      const total = totalWater(state.water);
      // What the thunderhead can take is what neither it nor the settled fog is holding.
      const rest = total - state.water.thunder;
      const free = Math.max(0, rest - fogTargetShare(state) * total);
      const room = Math.max(0, thunderCap(state) - state.water.thunder);
      const inflow = state.stormShare * steadySnapshot(state).steady.flow;
      const move = Math.min(room, inflow * seconds, free);
      if (rest > 0 && move > 0) {
        const keep = (rest - move) / rest;
        state.water.pool *= keep;
        state.water.vapor *= keep;
        state.water.cloud *= keep;
        state.water.fog *= keep;
        state.water.soil *= keep;
        state.water.canopy *= keep;
        state.water.thunder += move;
      }
      state.thunderCharge = Math.min(1, state.thunderCharge + seconds / chargeSeconds(state));
    }
    // Fog lies at what the player asked for and goes on settling in a straight line. The stretch it spends
    // settling is paid at the fog level half-way through it, and the rest at the settled level. What a tile
    // earns is a straight line in the fog level, so that is exact until an upgrade ties a flow to the fog
    // as well, and then it is out by a hair for those three minutes.
    const snap = steadySnapshot(state);
    const fogShare = fogTargetShare(state);
    const settleFor = (1 - state.fogSettle) * BALANCE.fog.settleSeconds;
    const settling = fogShare > 0 ? Math.min(seconds, settleFor) : 0;
    const halfWay = state.fogSettle + settling / (2 * BALANCE.fog.settleSeconds);
    const whileSettling = settling > 0 ? steadySnapshot(state, false, fogShare * halfWay).income.total : 0;
    bloom = whileSettling * settling + snap.income.total * (seconds - settling);
    state.water = { ...snap.steady.water, thunder: state.water.thunder, fog: fogShare * totalWater(state.water) };
    state.fogSettle = Math.min(1, state.fogSettle + seconds / BALANCE.fog.settleSeconds);
    // With no Storm to soak it, ground that dries simply keeps drying for the whole absence.
    tickDryness(state, slotWeights(state, false), seconds);
  }

  earn(state, bloom + melt, 'away');
  bloom += melt;
  state.jarTime += seconds;
  state.stats.playTime += seconds;
  state.stats.timeAway += away;
  // Time away is paid at the rate the jar had when it was left. Standing Order shops once, on the way back in.
  const autoBought = runAutoBuy(state, 500);

  return { seconds, away, capped: away > cap, bloom, storms, autoBought };
}
