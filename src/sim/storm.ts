import { BALANCE } from '../data/balance';
import { BIOMES } from '../data/biomes';
import { DESK_EVENTS } from '../data/deskEvents';
import {
  hasEffect,
  hasFlag,
  hasWorkbenchEffect,
  ownWater,
  rodEfficiency,
  slotRules,
  steadySnapshot,
  workbenchEffects,
} from './derive';
import { earn, random } from './state';
import type { GameState } from './types';

/** Thunderheads, Storms and lightning. */

export function thunderEnabled(state: GameState): boolean {
  return hasFlag(state, 'thunderheads');
}

/** Water the thunderhead needs before it can be released. */
export function ripeAmount(state: GameState): number {
  return BALANCE.thunder.ripeFraction * ownWater(state);
}

export function thunderCap(state: GameState): number {
  return BALANCE.thunder.capFraction * ownWater(state);
}

/** Seconds a thunderhead takes to charge. */
export function chargeSeconds(state: GameState): number {
  let seconds: number = BALANCE.thunder.chargeSeconds / (BIOMES[state.biome].charge ?? 1);
  for (const { effect } of workbenchEffects(state, 'chargeMult')) seconds *= effect.mult;
  return seconds;
}

/** Seconds a Storm lasts. */
export function stormDuration(state: GameState): number {
  let seconds: number = BALANCE.storm.duration;
  for (const { effect } of workbenchEffects(state, 'stormSeconds')) seconds += effect.add;
  return seconds * (BIOMES[state.biome].stormLength ?? 1);
}

/** Seconds between bolts during a Storm. */
export function boltInterval(state: GameState): number {
  let interval: number = BALANCE.storm.boltInterval;
  for (const { effect } of workbenchEffects(state, 'boltRate')) interval /= effect.mult;
  return interval;
}

export function isRipe(state: GameState): boolean {
  return (
    thunderEnabled(state) &&
    state.storm === null &&
    state.thunderCharge >= 1 &&
    state.water.thunder >= ripeAmount(state) * 0.999
  );
}

/** Starts a Storm if the thunderhead is ripe. A Sunbeam in progress makes it a Sunshower. */
export function releaseStorm(state: GameState): boolean {
  if (!isRipe(state)) return false;
  const s = BALANCE.storm;
  const sunshower = hasEffect(state, 'sunbeam');
  const mult = sunshower ? s.sunshowerMult : s.bloomMult;
  // Bolt value is fixed at release from the settled income, so it does not swing
  // with whatever the sky happens to be doing at the moment of the strike. Fog counts
  // as it lies at that moment: a Storm let go over thick fog throws richer bolts.
  const steadyIncome = steadySnapshot(state, true, 'now').income.total;
  // A charge waiting on the desk goes into this Storm and is used up by it.
  let boltMult = 1;
  state.effects = state.effects.filter((active) => {
    const effect = DESK_EVENTS[active.id].effect;
    if (effect.kind !== 'stormCharge') return true;
    boltMult = Math.max(boltMult, effect.boltMult);
    return false;
  });
  state.storm = {
    remaining: stormDuration(state),
    mult,
    sunshower,
    combo: 0,
    nextBoltIn: (boltInterval(state) * 0.5) / boltMult,
    bolts: [],
    boltValue: s.boltSeconds * steadyIncome * (mult / s.bloomMult),
    boltMult,
  };
  state.thunderCharge = 0;
  // A tile that fills on a strike starts the Storm as full as it is ever left, ready for the first drop.
  for (const slot of state.slots) {
    const rules = slotRules(slot);
    if (slot.unlocked && rules.strikeFill) slot.dry = rules.strikeFloor ?? 0;
  }
  if (boltMult > 1) state.stats.chargedStorms += 1;
  if (state.fogSettle >= 1 && state.water.fog > 0) state.stats.fogStorms += 1;
  // The Storm takes the fog with it: its water comes down as Storm rain and the air has to settle again.
  state.water.thunder += state.water.fog;
  state.water.fog = 0;
  state.fogSettle = 0;
  state.stats.stormsReleased += 1;
  state.stats.stormsThisJar += 1;
  if (sunshower) state.stats.sunshowers += 1;
  return true;
}

/**
 * How likely the next bolt is to strike each slot. They add up to 1. Closed ground is never struck, and
 * a tile that draws lightning is struck that many times as often as one that does not.
 */
export function boltChances(state: GameState): number[] {
  const draws = state.slots.map((slot) => (slot.unlocked ? (slotRules(slot).boltDraw ?? 1) : 0));
  let total = 0;
  for (const draw of draws) total += draw;
  return draws.map((draw) => (total > 0 ? draw / total : 0));
}

/** The slot a bolt strikes, picked by its chance from one random number between 0 and 1. */
export function struckSlot(state: GameState, roll: number): number {
  const chances = boltChances(state);
  let last = 0;
  let left = roll;
  for (let i = 0; i < chances.length; i++) {
    const chance = chances[i] ?? 0;
    if (chance <= 0) continue;
    last = i;
    if (left < chance) return i;
    left -= chance;
  }
  // Rounding can leave the roll a hair past the end. The last open slot takes it.
  return last;
}

/** A bolt lands on this slot: it fills every tile within its reach that fills on a strike, itself included. */
function strike(state: GameState, index: number): void {
  const struck = state.slots[index];
  if (!struck) return;
  const reach = slotRules(struck).strikeReach ?? 0;
  state.slots.forEach((slot, i) => {
    if (slot.unlocked && Math.abs(i - index) <= reach && slotRules(slot).strikeFill) slot.dry = 1;
  });
}

/** What a bolt is worth before combo: the Storm's bolt value, times what the tile it struck makes of it. */
export function boltWorth(state: GameState, slotIndex: number): number {
  const storm = state.storm;
  if (!storm) return 0;
  const slot = state.slots[slotIndex];
  return storm.boltValue * (slot?.unlocked ? (slotRules(slot).boltMult ?? 1) : 1);
}

function expireBolt(state: GameState, slotIndex: number): void {
  const storm = state.storm;
  if (!storm) return;
  const rod = rodEfficiency(state);
  if (rod > 0) earn(state, boltWorth(state, slotIndex) * rod, 'rods');
  // A bolt the rods took is not a miss for the combo once the Workbench says so.
  if (!(rod > 0 && hasWorkbenchEffect(state, 'rodKeepsCombo'))) storm.combo = 0;
  state.stats.boltsMissed += 1;
}

/** Moves the thunderhead's charge and any Storm in progress forward by `dt`. */
export function tickStorm(state: GameState, dt: number): void {
  if (!thunderEnabled(state)) {
    // A Storm cannot exist without thunderheads. Clear one that arrived some other way.
    if (state.storm) {
      state.water.cloud += state.water.thunder;
      state.water.thunder = 0;
      state.storm = null;
    }
    return;
  }
  const storm = state.storm;

  if (!storm) {
    if (state.stormShare > 0 || state.water.thunder > 0) {
      state.thunderCharge = Math.min(1, state.thunderCharge + dt / chargeSeconds(state));
    }
    if (hasFlag(state, 'stormBell') && isRipe(state)) releaseStorm(state);
    return;
  }

  storm.remaining -= dt;

  const live = [];
  for (const bolt of storm.bolts) {
    bolt.ttl -= dt;
    if (bolt.ttl > 0) live.push(bolt);
    else expireBolt(state, bolt.slot);
  }
  storm.bolts = live;

  storm.nextBoltIn -= dt;
  if (storm.nextBoltIn <= 0 && storm.remaining > BALANCE.storm.boltLifetime * 0.5) {
    const slot = struckSlot(state, random(state));
    storm.bolts.push({ id: state.nextBoltId++, slot, ttl: BALANCE.storm.boltLifetime });
    strike(state, slot);
    storm.nextBoltIn += boltInterval(state) / storm.boltMult;
  }

  if (storm.remaining <= 0) {
    for (const bolt of storm.bolts) expireBolt(state, bolt.slot);
    // Whatever the thunderhead still holds goes back to ordinary cloud.
    state.water.cloud += state.water.thunder;
    state.water.thunder = 0;
    state.storm = null;
  }
}

/** Catches one bolt. Returns the Bloom it paid, or 0 if that bolt is gone. */
export function catchBolt(state: GameState, boltId: number): number {
  const storm = state.storm;
  if (!storm) return 0;
  const index = storm.bolts.findIndex((bolt) => bolt.id === boltId);
  if (index < 0) return 0;
  const worth = boltWorth(state, storm.bolts[index]?.slot ?? -1);
  storm.bolts.splice(index, 1);
  const paid = worth * (1 + BALANCE.storm.comboStep * storm.combo);
  earn(state, paid, 'bolts');
  storm.combo += 1;
  state.stats.boltsCaught += 1;
  state.stats.bestCombo = Math.max(state.stats.bestCombo, storm.combo);
  return paid;
}

/** Storm Bloom multiplier in force right now. */
export function stormMult(state: GameState): number {
  return state.storm ? state.storm.mult : 1;
}
