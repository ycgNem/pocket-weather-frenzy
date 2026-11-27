import { BALANCE } from '../data/balance';
import { BIOMES } from '../data/biomes';
import { DESK_EVENTS, type DeskEventEffect } from '../data/deskEvents';
import { GADGETS } from '../data/gadgets';
import { BANDS, HEAT, PUMP_PAIRS, bandMult, clampStep } from '../data/heat';
import {
  BAND_IDS,
  FLOWS,
  GADGET_IDS,
  TILE_IDS,
  type BandId,
  type BiomeId,
  type DeskEventId,
  type GadgetId,
  type FlagId,
  type FlowId,
  type Requirement,
  type StageId,
  type TileId,
  type UpgradeId,
  type WorkbenchId,
} from '../data/ids';
import {
  TILES,
  tileCapacity,
  tileComfortShare,
  tileFlowBonus,
  tileFogMult,
  tileNeighborBonus,
  tilePoolMult,
  tileRules,
  tileStormMult,
  tileThawMult,
  tileValue,
  tileWatered,
  type TileDef,
} from '../data/tiles';
import { STICKER_BLOOM } from '../data/stickers';
import { UPGRADES } from '../data/upgrades';
import { WORKBENCH, type WorkbenchEffect } from '../data/workbench';
import { corksFor } from './corks';
import { lapProfile, steadyState, totalWater, type LapProfile, type SteadyState } from './cycle';
import type { GameState, Rates, ShelfJar, SlotState } from './types';

/** Everything the rest of the game needs to know that is worked out from state. Nothing here changes state. */

/** The rules the tile in this slot follows at its level. Read a tile's rules from here, not from `TILES`. */
export function slotRules(slot: SlotState): TileDef {
  return tileRules(TILES[slot.tile], slot.level);
}

export function hasFlag(state: GameState, flag: FlagId): boolean {
  for (const id of state.upgrades) {
    const effect = UPGRADES[id].effect;
    if (effect.kind === 'flag' && effect.flag === flag) return true;
  }
  return false;
}

export function hasWorkbench(state: GameState, id: WorkbenchId): boolean {
  return state.workbench.includes(id);
}

type EffectOf<K extends WorkbenchEffect['kind']> = Extract<WorkbenchEffect, { kind: K }>;

/** Every owned Workbench node with this kind of effect. This is how the sim reads the Workbench: by effect, never by name. */
export function workbenchEffects<K extends WorkbenchEffect['kind']>(
  state: GameState,
  kind: K,
): { id: WorkbenchId; effect: EffectOf<K> }[] {
  const found: { id: WorkbenchId; effect: EffectOf<K> }[] = [];
  for (const id of state.workbench) {
    const effect = WORKBENCH[id].effect;
    if (effect.kind === kind) found.push({ id, effect: effect as EffectOf<K> });
  }
  return found;
}

export function hasWorkbenchEffect(state: GameState, kind: WorkbenchEffect['kind']): boolean {
  for (const id of state.workbench) if (WORKBENCH[id].effect.kind === kind) return true;
  return false;
}

export function hasEffect(state: GameState, id: DeskEventId): boolean {
  return state.effects.some((effect) => effect.id === id);
}

/** Whether any running desk event has this kind of effect. The sim reads effects by kind, not by name. */
export function hasEffectKind(state: GameState, kind: DeskEventEffect['kind']): boolean {
  return state.effects.some((effect) => DESK_EVENTS[effect.id].effect.kind === kind);
}

export function hasTile(state: GameState, tile: Requirement['tile']): boolean {
  return state.slots.some((slot) => slot.unlocked && slot.tile === tile);
}

/** How many different kinds of plant are growing in open slots. Bare dirt is not a plant. */
export function plantKinds(state: GameState): number {
  const kinds = new Set<TileId>();
  for (const slot of state.slots) if (slot.unlocked && slot.tile !== 'dirt') kinds.add(slot.tile);
  return kinds.size;
}

/** The levels of every planted tile in an open slot, added up. Bare dirt has none. */
export function plantLevels(state: GameState): number {
  let levels = 0;
  for (const slot of state.slots) if (slot.unlocked && slot.tile !== 'dirt') levels += slot.level;
  return levels;
}

/** How many open slots are planted with this tile. */
export function tileCount(state: GameState, tile: TileId): number {
  let count = 0;
  for (const slot of state.slots) if (slot.unlocked && slot.tile === tile) count += 1;
  return count;
}

/**
 * The jar's own water, ml: everything in it but what a Kettle has lent. Whatever is measured as a
 * share of the jar (a ripe thunderhead, the fog's target, how full it is) is a share of this, so a
 * Kettle coming or going never makes a thunderhead unripe or thins the fog.
 */
export function ownWater(state: GameState): number {
  return Math.max(0, totalWater(state.water) - state.steam);
}

/** How full the jar is, 0 to 1. Water held in the thunderhead counts. Steam on loan does not. */
export function jarFill(state: GameState): number {
  const capacity = jarCapacity(state) - state.steam;
  return capacity > 0 ? Math.max(0, Math.min(1, ownWater(state) / capacity)) : 0;
}

/** Share of the jar's own water lying in the pool right now, 0 to 1. */
export function poolShare(state: GameState): number {
  const own = ownWater(state);
  return own > 0 ? Math.max(0, Math.min(1, state.water.pool / own)) : 0;
}

export function meets(state: GameState, req: Requirement | undefined): boolean {
  if (!req) return true;
  if (req.gadgets) {
    for (const need of req.gadgets) {
      if (state.gadgets[need.id] < need.count) return false;
    }
  }
  if (req.bloomThisJar !== undefined && state.bloomThisJar < req.bloomThisJar) return false;
  if (req.upgrade !== undefined && !state.upgrades.includes(req.upgrade)) return false;
  if (req.tile !== undefined && !hasTile(state, req.tile)) return false;
  if (req.storms !== undefined && state.stats.stormsReleased < req.storms) return false;
  if (req.heat !== undefined && heatOn(state) !== req.heat) return false;
  return true;
}

// ---- Temperature ----

/** Whether this kind of jar has temperature. */
export function heatOn(state: GameState): boolean {
  return BIOMES[state.biome].heat !== undefined;
}

/** Steps of heat the tiles add to the ground. */
export function groundWarmth(state: GameState): number {
  let steps = 0;
  for (const slot of state.slots) {
    if (slot.unlocked) steps += slotRules(slot).warmth ?? 0;
  }
  return steps;
}

/**
 * Where each band would stand if the scale had no ends: the jar's climate, what the tiles add to the
 * ground, and what the pumps have moved. Null in a jar without temperature.
 */
export function rawHeat(state: GameState): Record<BandId, number> | null {
  const climate = BIOMES[state.biome].heat;
  if (!climate) return null;
  const raw = { ...climate };
  raw.ground += groundWarmth(state);
  PUMP_PAIRS.forEach(([lower, upper], i) => {
    const moved = state.pumped[i] ?? 0;
    raw[lower] += moved;
    raw[upper] -= moved;
  });
  return raw;
}

/** The step a band stands at. Mild in a jar without temperature. */
export function bandStep(state: GameState, band: BandId): number {
  const raw = rawHeat(state);
  return raw ? clampStep(raw[band]) : 0;
}

/** Heat Pumps at work: one for every step that has been moved between two bands. */
export function pumpsInUse(state: GameState): number {
  let used = 0;
  for (const moved of state.pumped) used += Math.abs(moved);
  return used;
}

/** Whether it is snowing: the high sky is cold enough. */
export function snowing(state: GameState): boolean {
  return heatOn(state) && bandStep(state, 'highSky') <= HEAT.snowAt;
}

/** Whether the ground is warm enough to melt snow. */
export function thawing(state: GameState): boolean {
  return heatOn(state) && bandStep(state, 'ground') >= HEAT.thawAt;
}

/** Where a snowpack on this tile is headed as things stand: 1 building, -1 melting, 0 holding. */
export function packTrend(state: GameState, def: TileDef): number {
  if (def.thawBonus === undefined || !heatOn(state)) return 0;
  const ground = bandStep(state, 'ground');
  if (ground >= HEAT.thawAt) return -1;
  return snowing(state) && ground <= HEAT.packAt ? 1 : 0;
}

// ---- Wind ----

/** The Gust level the Desk Fans hold on their own. */
export function gustFloor(state: GameState): number {
  return Math.min(1, BALANCE.gust.fanFloorPerLevel * state.gadgets.deskFan);
}

export function patternUnlocked(state: GameState): boolean {
  return state.gadgets.deskFan > 0;
}

/** Share of all rain that lands on the slot the wind is aimed at. */
export function focusShare(state: GameState): number {
  let share: number = BALANCE.gust.focusShare;
  for (const { effect } of workbenchEffects(state, 'focusShare')) share = Math.max(share, effect.share);
  return share;
}

/**
 * Share of rain landing on each slot. They add up to 1. Rain falls across the whole
 * jar floor, so locked slots take an even share too, and that rain earns nothing.
 * With `useFocus`, a set share of all rain goes to the slot the wind is aimed at.
 */
export function slotWeights(state: GameState, useFocus = true): number[] {
  const n = state.slots.length;
  const usePattern = patternUnlocked(state);
  const { minNotch, maxNotch } = BALANCE.wind;
  const notch = (i: number): number =>
    usePattern ? Math.max(minNotch, Math.min(maxNotch, state.pattern[i] ?? minNotch)) : 1;
  let open = 0;
  let notches = 0;
  state.slots.forEach((slot, i) => {
    if (!slot.unlocked) return;
    open += 1;
    notches += notch(i);
  });
  // Locked ground always takes its even share. The pattern only moves rain between open slots,
  // so it can neither starve the jar nor win back the rain that locked slots waste.
  const weights = state.slots.map((slot, i) => (slot.unlocked ? (open * notch(i)) / (n * notches) : 1 / n));

  const focus = state.focusSlot;
  if (useFocus && focus !== null && state.slots[focus]?.unlocked) {
    const share = focusShare(state);
    for (let i = 0; i < weights.length; i++) weights[i] = (weights[i] ?? 0) * (1 - share);
    weights[focus] = (weights[focus] ?? 0) + share;
  }
  return weights;
}

/** Share of rain landing on tiles that send it straight back to vapor. */
export function fernShare(state: GameState, weights: readonly number[]): number {
  let share = 0;
  state.slots.forEach((slot, i) => {
    if (slot.unlocked && slotRules(slot).recycles) share += weights[i] ?? 0;
  });
  return share;
}

// ---- Fog ----

export function fogEnabled(state: GameState): boolean {
  return hasFlag(state, 'fog');
}

/** Share of the jar's water the player is keeping as fog. Zero until fog is unlocked. */
export function fogTargetShare(state: GameState): number {
  if (!fogEnabled(state)) return 0;
  return Math.max(0, Math.min(BALANCE.fog.maxShare, state.fogShare));
}

/** Water the fog is meant to hold, ml. A Storm tears the fog down, so there is none to aim for while one is on. */
export function fogTarget(state: GameState): number {
  return state.storm ? 0 : fogTargetShare(state) * ownWater(state);
}

/**
 * How much fog is on the tiles right now: its share of the jar's water, times how settled it is.
 * This is the number a tile's `fogBonus` multiplies.
 */
export function fogLevel(state: GameState): number {
  const total = ownWater(state);
  return total > 0 ? Math.min(1, state.water.fog / total) * Math.max(0, Math.min(1, state.fogSettle)) : 0;
}

// ---- Rates ----

/**
 * One thing that multiplies a rate or the Bloom total. Rates and Bloom are worked out
 * as the product of these, so the breakdown the player sees can never disagree with the number.
 */
export type Factor =
  | { from: 'biome'; id: BiomeId; mult: number }
  | { from: 'heat'; band: BandId; step: number; mult: number }
  | { from: 'gadgets'; mult: number }
  | { from: 'tiles'; tile: TileId; mult: number; count: number }
  | { from: 'upgrade'; id: UpgradeId; mult: number; detail?: FactorDetail }
  | { from: 'deskEvent'; id: DeskEventId; mult: number }
  | { from: 'gust'; mult: number; gust: number }
  | { from: 'workbench'; id: WorkbenchId; mult: number; detail?: FactorDetail }
  | { from: 'shelf'; mult: number; jars: number }
  | { from: 'stickers'; mult: number; count: number };

/** What a relationship upgrade or Workbench node is reading from the jar right now. */
export interface FactorDetail {
  what: 'jarFill' | 'tiles' | 'gadgets' | 'slowestShare' | 'storms' | 'kinds' | 'levels' | 'corks' | 'fog';
  value: number;
}

function product(factors: readonly Factor[]): number {
  let mult = 1;
  for (const factor of factors) mult *= factor.mult;
  return mult;
}

/** Gadget bonus per stage: the rate is base × (1 + bonus). */
export function stageBonus(state: GameState): Record<StageId, number> {
  const bonus: Record<StageId, number> = { evaporate: 0, condense: 0, rain: 0, collect: 0 };
  for (const id of GADGET_IDS) {
    const effect = GADGETS[id].effect;
    if (effect.kind === 'stage') bonus[effect.stage] += effect.perLevel * state.gadgets[id];
  }
  if (hasFlag(state, 'prism')) bonus.condense += BALANCE.prismShare * bonus.evaporate;
  return bonus;
}

/** What a full Gust adds to a flow before the kind of jar multiplies it. */
function plainGustBonus(state: GameState, flow: FlowId): number {
  let bonus = flow === 'condense' ? BALANCE.gust.condenseBonus : flow === 'rain' ? BALANCE.gust.rainBonus : 0;
  // Where the wind drives a flow of its own, it does as much for it as it does for Condense in any jar.
  if (BIOMES[state.biome].gustFlows?.includes(flow)) bonus = Math.max(bonus, BALANCE.gust.condenseBonus);
  for (const id of state.upgrades) {
    const effect = UPGRADES[id].effect;
    if (effect.kind === 'gustBonus' && effect.flow === flow) bonus = Math.max(bonus, effect.bonus);
  }
  if (flow === 'evaporate' || flow === 'collect') {
    for (const { effect } of workbenchEffects(state, 'gustSpread')) {
      bonus = Math.max(bonus, effect.share * plainGustBonus(state, 'condense'));
    }
  }
  return bonus;
}

/** How much a full Gust adds to a flow: the rate is multiplied by 1 + this × Gust. */
export function gustBonus(state: GameState, flow: FlowId): number {
  return plainGustBonus(state, flow) * (BIOMES[state.biome].gust ?? 1);
}

/** The fog level the rates read: what the slider asks for once the jar has settled, or what is on the tiles now. */
function ratesFog(state: GameState, steady: boolean): number {
  return steady ? fogTargetShare(state) : fogLevel(state);
}

function flowFactorsWith(
  state: GameState,
  flow: FlowId,
  steady: boolean,
  bonus: Record<StageId, number>,
  fog: number,
): Factor[] {
  const factors: Factor[] = [];
  const biome = BIOMES[state.biome].flows?.[flow];
  if (biome !== undefined && biome !== 1) factors.push({ from: 'biome', id: state.biome, mult: biome });
  const heat = rawHeat(state);
  if (heat) {
    for (const band of BAND_IDS) {
      if (BANDS[band].flow !== flow) continue;
      const step = clampStep(heat[band]);
      const mult = bandMult(band, step);
      if (mult !== 1) factors.push({ from: 'heat', band, step, mult });
    }
  }
  if (flow !== 'transpire' && bonus[flow] > 0) factors.push({ from: 'gadgets', mult: 1 + bonus[flow] });
  for (const tile of TILE_IDS) {
    let add = 0;
    let count = 0;
    for (const slot of state.slots) {
      if (!slot.unlocked || slot.tile !== tile) continue;
      const rules = slotRules(slot);
      if (!rules.flowBonus?.flows.includes(flow)) continue;
      add += tileFlowBonus(rules, slot.level);
      count += 1;
    }
    if (count > 0) factors.push({ from: 'tiles', tile, mult: 1 + add, count });
  }
  for (const id of state.upgrades) {
    const effect = UPGRADES[id].effect;
    if (effect.kind === 'flowMult') {
      if (effect.flow === flow) factors.push({ from: 'upgrade', id, mult: effect.mult });
    } else if (effect.kind === 'flowPerFill') {
      if (effect.flow !== flow) continue;
      const fill = jarFill(state);
      factors.push({ from: 'upgrade', id, mult: 1 + effect.atFull * fill, detail: { what: 'jarFill', value: fill } });
    } else if (effect.kind === 'flowPerTile') {
      if (effect.flow !== flow) continue;
      const count = tileCount(state, effect.tile);
      factors.push({ from: 'upgrade', id, mult: 1 + effect.perTile * count, detail: { what: 'tiles', value: count } });
    } else if (effect.kind === 'flowPerGadget') {
      if (effect.flow !== flow) continue;
      const count = state.gadgets[effect.gadget];
      factors.push({ from: 'upgrade', id, mult: 1 + effect.perLevel * count, detail: { what: 'gadgets', value: count } });
    } else if (effect.kind === 'flowPerKinds') {
      if (effect.flow !== flow) continue;
      const kinds = plantKinds(state);
      factors.push({ from: 'upgrade', id, mult: 1 + effect.perKind * kinds, detail: { what: 'kinds', value: kinds } });
    } else if (effect.kind === 'flowPerLevels') {
      if (effect.flow !== flow) continue;
      const levels = plantLevels(state);
      factors.push({ from: 'upgrade', id, mult: 1 + effect.perLevel * levels, detail: { what: 'levels', value: levels } });
    } else if (effect.kind === 'flowPerStorms') {
      if (effect.flow !== flow) continue;
      const storms = state.stats.stormsThisJar;
      const mult = 1 + Math.min(effect.max, effect.perStorm * storms);
      factors.push({ from: 'upgrade', id, mult, detail: { what: 'storms', value: storms } });
    } else if (effect.kind === 'flowPerCork') {
      if (effect.flow !== flow) continue;
      const corks = corksFor(state.bloomThisJar);
      factors.push({ from: 'upgrade', id, mult: 1 + effect.perCork * corks, detail: { what: 'corks', value: corks } });
    } else if (effect.kind === 'flowPerFog') {
      if (effect.flow !== flow) continue;
      factors.push({ from: 'upgrade', id, mult: 1 + effect.atFull * fog, detail: { what: 'fog', value: fog } });
    }
  }
  if (!steady) {
    for (const active of state.effects) {
      const effect = DESK_EVENTS[active.id].effect;
      if ((effect.kind === 'flowMult' && effect.flow === flow) || effect.kind === 'allFlowsMult') {
        factors.push({ from: 'deskEvent', id: active.id, mult: effect.mult });
      }
    }
  }
  const gust = steady ? gustFloor(state) : state.gust;
  const windy = gustBonus(state, flow);
  if (windy > 0 && gust > 0) factors.push({ from: 'gust', mult: 1 + windy * gust, gust });
  return factors;
}

/** Everything multiplying one flow's base rate right now, in the order it is applied. */
export function flowFactors(state: GameState, flow: FlowId, steady = false): Factor[] {
  return flowFactorsWith(state, flow, steady, stageBonus(state), ratesFog(state, steady));
}

/**
 * Current rate of every flow. With `steady`, leaves out everything that only
 * happens while someone is playing (Gust above the fan floor, desk event effects). `fog` is the fog
 * level to read, for a caller that has worked out its own.
 */
export function getRates(state: GameState, steady = false, fog = ratesFog(state, steady)): Rates {
  const bonus = stageBonus(state);
  const rates = {} as Rates;
  for (const flow of FLOWS) {
    rates[flow] = BALANCE.baseRates[flow] * product(flowFactorsWith(state, flow, steady, bonus, fog));
  }
  return rates;
}

/**
 * The slowest flow's share of the settled lap, 0 to 1. It is 0.25 when the four stages
 * take equal time. Read from what is built, not from the Gust of the moment, so it holds still.
 */
export function slowestShare(state: GameState): number {
  const lap = lapProfile(getRates(state, true), fernShare(state, slotWeights(state, false)));
  return lap.lapTime > 0 ? lap.wait[lap.bottleneck] / lap.lapTime : 1;
}

// ---- Bloom ----

/** Every permanent Bloom multiplier, in the order it is applied. Does not include a Storm. */
export function bloomFactors(state: GameState): Factor[] {
  const factors: Factor[] = [];
  const biome = BIOMES[state.biome].bloom;
  if (biome !== undefined && biome !== 1) factors.push({ from: 'biome', id: state.biome, mult: biome });
  for (const id of state.upgrades) {
    const effect = UPGRADES[id].effect;
    if (effect.kind === 'bloomMult') factors.push({ from: 'upgrade', id, mult: effect.mult });
    else if (effect.kind === 'bloomPerGadget') {
      const count = state.gadgets[effect.gadget];
      factors.push({ from: 'upgrade', id, mult: 1 + effect.perLevel * count, detail: { what: 'gadgets', value: count } });
    } else if (effect.kind === 'evenLap') {
      const share = slowestShare(state);
      // 2 − share. With a bonus of at most 1 − share, speeding any flow up can never lower income.
      const mult = 1 + Math.max(0, Math.min(effect.max, 1 - share));
      factors.push({ from: 'upgrade', id, mult, detail: { what: 'slowestShare', value: share } });
    }
  }
  for (const { id, effect } of workbenchEffects(state, 'bloomMult')) {
    factors.push({ from: 'workbench', id, mult: effect.mult });
  }
  for (const { id, effect } of workbenchEffects(state, 'bloomPerStorm')) {
    const storms = state.stats.stormsThisJar;
    const mult = 1 + Math.min(effect.max, effect.perStorm * storms);
    factors.push({ from: 'workbench', id, mult, detail: { what: 'storms', value: storms } });
  }
  for (const { id, effect } of workbenchEffects(state, 'bloomPerKind')) {
    const kinds = plantKinds(state);
    factors.push({ from: 'workbench', id, mult: 1 + effect.perKind * kinds, detail: { what: 'kinds', value: kinds } });
  }
  const jars = state.shelf.length;
  if (jars > 0) factors.push({ from: 'shelf', mult: 1 + shelfBonus(state), jars });
  const stickers = state.stickers.length;
  if (stickers > 0) factors.push({ from: 'stickers', mult: 1 + STICKER_BLOOM * stickers, count: stickers });
  return factors;
}

export function bloomMult(state: GameState): number {
  return product(bloomFactors(state));
}

// ---- The Shelf ----

/** Which lid a jar worth this many Corks gets: an index into BALANCE.shelf.grades, or -1 for none. */
export function lidGrade(corks: number): number {
  let grade = -1;
  BALANCE.shelf.grades.forEach((entry, i) => {
    if (corks >= entry.minCorks) grade = i;
  });
  return grade;
}

/** Bloom bonus one jar on the Shelf gives, before anything that multiplies the whole Shelf. */
export function jarBonus(jar: ShelfJar): number {
  return BALANCE.shelf.grades[lidGrade(jar.corks)]?.bonus ?? 0;
}

/** What multiplies the Shelf's whole bonus. */
export function shelfMult(state: GameState): number {
  let mult = 1;
  for (const { effect } of workbenchEffects(state, 'shelfMult')) mult *= effect.mult;
  return mult;
}

/** Everything the Shelf adds to Bloom, as a fraction: 0.5 is +50%. */
export function shelfBonus(state: GameState): number {
  let bonus = 0;
  for (const jar of state.shelf) bonus += jarBonus(jar);
  return bonus * shelfMult(state);
}

// ---- Tiles ----

/** The largest share of the rain this kind of tile can use before it floods. Infinity for no limit. */
export function comfortShare(state: GameState, tile: TileId): number {
  let share = tileComfortShare(TILES[tile]);
  if (share === Infinity) return share;
  for (const { effect } of workbenchEffects(state, 'comfortShare')) {
    if (effect.tile === tile) share += effect.add;
  }
  return Math.min(1, share);
}

/**
 * The largest share of the rain the tile in this slot can use: its own limit at its level, what the
 * Workbench adds for its kind, and what the tiles beside it add. Infinity when it has no limit.
 */
export function slotComfortShare(state: GameState, index: number): number {
  const slot = state.slots[index];
  if (!slot) return Infinity;
  let share = tileComfortShare(slotRules(slot));
  if (share === Infinity) return share;
  for (const { effect } of workbenchEffects(state, 'comfortShare')) {
    if (effect.tile === slot.tile) share += effect.add;
  }
  for (const j of [index - 1, index + 1]) {
    const other = state.slots[j];
    if (other?.unlocked) share += slotRules(other).neighborComfortAdd ?? 0;
  }
  return Math.min(1, share);
}

/** What multiplies everything a tile earns from its neighbours. */
export function neighborMult(state: GameState): number {
  let mult = 1;
  for (const { effect } of workbenchEffects(state, 'neighborMult')) mult *= effect.mult;
  return mult;
}

/** Extra Bloom a planted tile earns for each planted neighbour of a different kind. */
export function mixedNeighborBonus(state: GameState): number {
  let bonus = 0;
  for (const id of state.upgrades) {
    const effect = UPGRADES[id].effect;
    if (effect.kind === 'mixedNeighbors') bonus += effect.perNeighbor;
  }
  return bonus;
}

export interface SlotIncome {
  /** Share of all rain aimed at this slot. */
  weight: number;
  /** Rain landing on it, ml/s. */
  rain: number;
  /** Rain it actually earns from, after comfort limits and spill-over, ml/s. */
  counted: number;
  flooded: boolean;
  /** Fraction added by neighbours, for example 0.25. */
  neighborBonus: number;
  /** Counted rain that is beyond the tile's surplus line and earns extra, ml/s. Zero for most tiles. */
  surplus: number;
  /**
   * Rain it takes in from closed ground beside it, ml/s: part of `counted`. On closed ground itself, how
   * much of its rain the tiles beside it took in.
   */
  runoff: number;
  /** What a Storm multiplies this tile's rain by on top of the Storm itself. 1 outside a Storm. */
  stormBonus: number;
  /** What the fog multiplies this tile's Bloom by. 1 with no fog, and for tiles fog does nothing for. */
  fog: number;
  /** What a dry pool multiplies this tile's Bloom by. 1 for tiles that do not read the pool. */
  pool: number;
  /** What melting snow multiplies this tile's rain by. 1 unless a Thaw is on and it has snow. */
  thaw: number;
  /** Bloom per second before global multipliers. */
  base: number;
}

export interface Income {
  slots: SlotIncome[];
  /** Permanent multipliers × Storm multiplier. */
  mult: number;
  /** Bloom per second. */
  total: number;
  /** The part of `total` that melting snow added, Bloom per second. */
  thaw: number;
}

/**
 * Turns a rain rate (ml/s) and a spread across slots into Bloom per second.
 * A `stormMult` above 1 means a Storm is on, which is also when a dry Dune blooms.
 * `fog` is the fog level on the tiles, and `pool` the share of the jar's water lying in the pool: what is
 * there right now unless the caller says otherwise. With `thaw`, melting snow pays: the running game says
 * so while the ground is warm, and the settled picture never does, because a snowpack that is melting is
 * soon gone.
 */
export function computeIncome(
  state: GameState,
  rainRate: number,
  weights: readonly number[],
  stormMult = 1,
  fog: number = fogLevel(state),
  pool: number = poolShare(state),
  thaw = false,
): Income {
  const n = state.slots.length;
  const rain = state.slots.map((_, i) => rainRate * (weights[i] ?? 0));
  const spill = new Array<number>(n).fill(0);
  const lip = hasFlag(state, 'overflowLip');
  const mixed = mixedNeighborBonus(state);
  const roots = neighborMult(state);

  if (lip) {
    state.slots.forEach((slot, i) => {
      if (!slot.unlocked) return;
      const excess = (rain[i] ?? 0) - slotComfortShare(state, i) * rainRate;
      if (excess <= 0) return;
      const neighbors = [i - 1, i + 1].filter((j) => state.slots[j]?.unlocked);
      for (const j of neighbors) spill[j] = (spill[j] ?? 0) + excess / neighbors.length;
    });
  }

  // Rain on closed ground runs off. A tile beside it that takes run-off in earns from its share of that
  // rain, and two such tiles either side of the same ground split what they take.
  const runoff = new Array<number>(n).fill(0);
  const taken = new Array<number>(n).fill(0);
  state.slots.forEach((slot, j) => {
    if (slot.unlocked) return;
    const takers = [j - 1, j + 1].filter((i) => {
      const other = state.slots[i];
      return other !== undefined && other.unlocked && slotRules(other).runoff !== undefined;
    });
    for (const i of takers) {
      const other = state.slots[i];
      const amount = ((rain[j] ?? 0) * ((other ? slotRules(other).runoff : 0) ?? 0)) / takers.length;
      runoff[i] = (runoff[i] ?? 0) + amount;
      taken[j] = (taken[j] ?? 0) + amount;
    }
  });

  const slots: SlotIncome[] = [];
  let base = 0;
  let thawBase = 0;
  state.slots.forEach((slot, i) => {
    if (!slot.unlocked) {
      // Rain on closed ground runs straight off. It still completes its lap, it just earns nothing here.
      slots.push({
        weight: weights[i] ?? 0,
        rain: rain[i] ?? 0,
        counted: 0,
        flooded: false,
        neighborBonus: 0,
        surplus: 0,
        runoff: taken[i] ?? 0,
        stormBonus: 1,
        fog: 1,
        pool: 1,
        thaw: 1,
        base: 0,
      });
      return;
    }
    const def = slotRules(slot);
    // Comfort is a share of the rain, so it scales with the jar and only aim and pattern can flood a tile.
    const comfort = slotComfortShare(state, i) * rainRate;
    const own = rain[i] ?? 0;
    const counted = Math.min(own + (spill[i] ?? 0) + (runoff[i] ?? 0), comfort);
    let neighborBonus = 0;
    let pollenFrom: TileId | null = null;
    for (let j = 0; j < n; j++) {
      const other = state.slots[j];
      const distance = Math.abs(j - i);
      if (distance === 0 || !other?.unlocked) continue;
      const otherDef = slotRules(other);
      // A dry Fern Grove shelters nobody: the bonus needs the tile to get its share of rain.
      if (distance <= (otherDef.neighborReach ?? 1)) {
        neighborBonus += tileNeighborBonus(otherDef, other.level) * tileWatered(otherDef, weights[j] ?? 0);
      }
      // Pollen counts once per kind of plant next door, so two different neighbours beat two of the same.
      // Bare dirt is not a plant: it neither gives nor gets pollen.
      if (
        distance === 1 &&
        mixed > 0 &&
        slot.tile !== 'dirt' &&
        other.tile !== 'dirt' &&
        other.tile !== slot.tile &&
        other.tile !== pollenFrom
      ) {
        neighborBonus += mixed;
        pollenFrom = other.tile;
      }
    }
    neighborBonus *= roots;
    // Rain past the surplus line is worth more. The line is a share of the rain, like every other tile limit.
    const surplus = def.surplus ? Math.max(0, counted - def.surplus.share * rainRate) : 0;
    const worth = counted + surplus * ((def.surplus?.mult ?? 1) - 1);
    const stormBonus = stormMult > 1 ? tileStormMult(def, slot.dry) : 1;
    const fogMult = tileFogMult(def, fog);
    const poolMult = tilePoolMult(def, pool);
    const thawMult = thaw ? tileThawMult(def, slot.dry) : 1;
    const slotBase = worth * tileValue(def, slot.level) * (1 + neighborBonus) * stormBonus * fogMult * poolMult * thawMult;
    base += slotBase;
    thawBase += slotBase * (1 - 1 / thawMult);
    slots.push({
      weight: weights[i] ?? 0,
      rain: own,
      counted,
      flooded: !lip && own > comfort * 1.0001,
      neighborBonus,
      surplus,
      runoff: runoff[i] ?? 0,
      stormBonus,
      fog: fogMult,
      pool: poolMult,
      thaw: thawMult,
      base: slotBase,
    });
  });

  const mult = bloomMult(state) * stormMult;
  return { slots, mult, total: base * mult, thaw: thawBase * mult };
}

// ---- The settled picture ----

export interface Snapshot {
  rates: Rates;
  weights: number[];
  fernShare: number;
  steady: SteadyState;
  lap: LapProfile;
  income: Income;
}

/**
 * What the jar does once it has settled with nobody touching it. Used for the
 * numbers panel, purchase previews, bolt values and offline progress.
 * `includeHeld` counts thunderhead water as if it were circulating.
 * Fog is taken as `settled` (holding what the player asked for, fully settled), as it is `now`, or as
 * holding what the player asked for at a fog level the caller gives.
 */
export function steadySnapshot(
  state: GameState,
  includeHeld = false,
  fog: 'settled' | 'now' | number = 'settled',
): Snapshot {
  const weights = slotWeights(state, false);
  const share = fernShare(state, weights);
  // Water on loan from a Kettle is gone once the jar is left alone.
  const total = ownWater(state);
  const settledShare = fogTargetShare(state);
  const fogWater = fog === 'now' ? state.water.fog : settledShare * total;
  const level = fog === 'settled' ? settledShare : fog === 'now' ? fogLevel(state) : fog;
  const rates = getRates(state, true, level);
  // A thunderhead that is emptying in a Storm is on its way back into the cycle, so it is not held.
  const held = includeHeld || state.storm ? 0 : state.water.thunder;
  const water = Math.max(0, total - held - fogWater);
  const steady = steadyState(water, rates, share);
  return {
    rates,
    weights,
    fernShare: share,
    steady,
    lap: steady.lap,
    // Where the water settles is known, so the pool is read from there and not from the jar as it stands.
    income: computeIncome(state, steady.flow, weights, 1, level, total > 0 ? steady.water.pool / total : 0),
  };
}

// ---- Capacities and sizes ----

/** How many times its usual size the jar is. New jars start with this many times the water, too. */
export function capacityMult(state: GameState): number {
  let mult = 1;
  for (const { effect } of workbenchEffects(state, 'capacityMult')) mult *= effect.mult;
  return mult;
}

/** How many times the usual size this kind of jar is. A new jar starts with this many times the water, too. */
export function biomeCapacity(state: GameState): number {
  return BIOMES[state.biome].capacity ?? 1;
}

/** Fraction of extra capacity the tiles in the jar add: 0.3 is 30% more. */
export function tileCapacityBonus(state: GameState): number {
  let bonus = 0;
  for (const slot of state.slots) if (slot.unlocked) bonus += tileCapacity(slotRules(slot), slot.level);
  return bonus;
}

/** Fraction of extra capacity one more of this gadget adds, from the upgrades owned. Zero for most. */
export function gadgetCapacityStep(state: GameState, gadget: GadgetId): number {
  let step = 0;
  for (const id of state.upgrades) {
    const effect = UPGRADES[id].effect;
    if (effect.kind === 'capacityPerGadget' && effect.gadget === gadget) step += effect.perLevel;
  }
  return step;
}

/** Fraction of extra capacity the gadgets owned add: 0.3 is 30% more. */
export function gadgetCapacityBonus(state: GameState): number {
  let bonus = 0;
  for (const id of state.upgrades) {
    const effect = UPGRADES[id].effect;
    if (effect.kind === 'capacityPerGadget') bonus += effect.perLevel * state.gadgets[effect.gadget];
  }
  return bonus;
}

/** The jar's size without any steam: the base, the kind of jar, the Workbench, the tiles, then the gadgets. */
function ownCapacity(state: GameState): number {
  return (
    BALANCE.jarCapacity *
    biomeCapacity(state) *
    capacityMult(state) *
    (1 + tileCapacityBonus(state)) *
    (1 + gadgetCapacityBonus(state))
  );
}

/** Millilitres one more of this gadget would add to what the jar can hold. */
export function jarGrowth(state: GameState, gadget: GadgetId): number {
  const step = gadgetCapacityStep(state, gadget);
  return step > 0 ? (ownCapacity(state) / (1 + gadgetCapacityBonus(state))) * step : 0;
}

/** What the jar can hold. Steam on loan from a Kettle rides on top, so it never takes up room that Droppers could fill. */
export function jarCapacity(state: GameState): number {
  return ownCapacity(state) + state.steam;
}

/** Water one Dropper purchase adds, before the capacity limit. */
export function dropperSize(state: GameState): number {
  const effect = GADGETS.dropper.effect;
  let ml = effect.kind === 'water' ? effect.ml : 0;
  for (const id of state.upgrades) {
    const up = UPGRADES[id].effect;
    if (up.kind === 'dropperMult') ml *= up.mult;
  }
  for (const { effect } of workbenchEffects(state, 'dropperMult')) ml *= effect.mult;
  // A smaller kind of jar takes smaller drops, so it fills at the pace any jar does.
  ml *= biomeCapacity(state);
  const room = Math.max(0, jarCapacity(state) - totalWater(state.water));
  for (const id of state.upgrades) {
    const up = UPGRADES[id].effect;
    if (up.kind === 'dropperRoom') ml += up.share * room;
  }
  // A Dropper that makes the jar bigger brings the water to fill what it adds, so no purchase leaves the jar emptier.
  return ml + jarGrowth(state, 'dropper');
}

/** Fraction of a bolt's value a Lightning Rod collects. Zero with no rod. */
export function rodEfficiency(state: GameState): number {
  const rods = state.gadgets.lightningRod;
  if (rods <= 0) return 0;
  const s = BALANCE.storm;
  let share = s.rodBase + s.rodPerLevel * (rods - 1);
  for (const { effect } of workbenchEffects(state, 'rodBonus')) share += effect.bonus;
  return Math.min(1, share);
}

export function offlineCap(state: GameState): number {
  let cap: number = BALANCE.offline.capSeconds;
  for (const { effect } of workbenchEffects(state, 'offlineCap')) cap = Math.max(cap, effect.seconds);
  return cap;
}
