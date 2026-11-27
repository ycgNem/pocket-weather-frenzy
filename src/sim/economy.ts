import { BALANCE } from '../data/balance';
import { slotOpensIn, tileGrowsIn } from '../data/biomes';
import { GADGETS } from '../data/gadgets';
import { HEAT_MAX, HEAT_MIN, PUMP_PAIRS } from '../data/heat';
import { GADGET_IDS, RESERVOIRS, type GadgetId, type TileId, type UpgradeId } from '../data/ids';
import { TILES } from '../data/tiles';
import { UPGRADES } from '../data/upgrades';
import { totalWater } from './cycle';
import {
  dropperSize,
  hasWorkbenchEffect,
  jarCapacity,
  jarGrowth,
  ownWater,
  meets,
  patternUnlocked,
  pumpsInUse,
  rawHeat,
  steadySnapshot,
  tileCount,
  workbenchEffects,
} from './derive';
import { spend } from './state';
import type { GameState } from './types';

/** Everything the player can buy with Bloom. Each buy function returns whether it happened. */

// ---- Gadgets ----

export function gadgetCost(state: GameState, id: GadgetId): number {
  const def = GADGETS[id];
  return Math.ceil(def.baseCost * Math.pow(def.growth, state.gadgets[id]));
}

export function gadgetVisible(state: GameState, id: GadgetId): boolean {
  return state.gadgets[id] > 0 || meets(state, GADGETS[id].requires);
}

/** Why a gadget cannot be bought right now, or null if it can. */
export function gadgetBlocked(state: GameState, id: GadgetId): 'max' | 'full' | 'cost' | null {
  const def = GADGETS[id];
  if (def.max !== undefined && state.gadgets[id] >= def.max) return 'max';
  // A gadget that makes the jar bigger always has room for the water it brings.
  if (def.effect.kind === 'water' && jarGrowth(state, id) <= 0 && totalWater(state.water) >= jarCapacity(state) - 1e-9) {
    return 'full';
  }
  if (state.bloom < gadgetCost(state, id)) return 'cost';
  return null;
}

export function buyGadget(state: GameState, id: GadgetId): boolean {
  if (!gadgetVisible(state, id) || gadgetBlocked(state, id) !== null) return false;
  if (!spend(state, gadgetCost(state, id))) return false;
  applyGadget(state, id);
  return true;
}

/** The most gadgets one click may buy. Far more than Bloom ever stretches to. */
const BULK_LIMIT = 1000;

/** Whether the Workbench lets the player buy more than one gadget per click. */
export function canBuyMany(state: GameState): boolean {
  return hasWorkbenchEffect(state, 'buyMany');
}

/**
 * Buys up to `amount` of a gadget, stopping at its limit, a full jar or an empty wallet.
 * Returns how many it bought. More than one at a time needs the Workbench.
 */
export function buyGadgets(state: GameState, id: GadgetId, amount: number): number {
  const most = canBuyMany(state) ? Math.min(BULK_LIMIT, Math.floor(amount)) : 1;
  let count = 0;
  while (count < most && buyGadget(state, id)) count += 1;
  return count;
}

/** How many of a gadget `amount` would buy right now, and what they would cost together. */
export function gadgetBulk(state: GameState, id: GadgetId, amount: number): { count: number; cost: number } {
  const copy = structuredClone(state);
  const count = buyGadgets(copy, id, amount);
  return { count, cost: state.bloom - copy.bloom };
}

/**
 * Standing Order: buys stage gadgets, cheapest first, for as long as the cheapest costs no more
 * than a set share of the Bloom in hand. Returns how many it bought.
 */
export function runAutoBuy(state: GameState, limit = 20): number {
  if (!state.autoBuy) return 0;
  const order = workbenchEffects(state, 'autoBuy')[0];
  if (!order) return 0;
  let bought = 0;
  while (bought < limit) {
    let cheapest: GadgetId | null = null;
    let cost = Infinity;
    for (const id of GADGET_IDS) {
      if (GADGETS[id].effect.kind !== 'stage' || !gadgetVisible(state, id)) continue;
      const price = gadgetCost(state, id);
      if (price < cost) {
        cost = price;
        cheapest = id;
      }
    }
    if (cheapest === null || cost > order.effect.share * state.bloom) break;
    if (!buyGadget(state, cheapest)) break;
    bought += 1;
  }
  state.stats.autoBought += bought;
  return bought;
}

export function setAutoBuy(state: GameState, on: boolean): void {
  state.autoBuy = on;
}

/** Gives one of a gadget without charging for it. */
export function applyGadget(state: GameState, id: GadgetId): void {
  state.gadgets[id] += 1;
  if (GADGETS[id].effect.kind === 'water') {
    const room = Math.max(0, jarCapacity(state) - totalWater(state.water));
    state.water.pool += Math.min(dropperSize(state), room);
  }
}

export interface Preview {
  lapBefore: number;
  lapAfter: number;
  incomeBefore: number;
  incomeAfter: number;
}

/**
 * What any change would do to the settled lap time and income. `apply` runs on a
 * copy that can afford anything, so the real state is never touched.
 */
export function previewChange(state: GameState, apply: (copy: GameState) => void): Preview {
  const before = steadySnapshot(state);
  const copy = structuredClone(state);
  copy.bloom = Infinity;
  apply(copy);
  const after = steadySnapshot(copy);
  return {
    lapBefore: before.lap.lapTime,
    lapAfter: after.lap.lapTime,
    incomeBefore: before.income.total,
    incomeAfter: after.income.total,
  };
}

/** What buying one more of a gadget would do. */
export function previewGadget(state: GameState, id: GadgetId): Preview {
  return previewChange(state, (copy) => applyGadget(copy, id));
}

// ---- Upgrades ----

export function upgradeVisible(state: GameState, id: UpgradeId): boolean {
  return !state.upgrades.includes(id) && meets(state, UPGRADES[id].requires);
}

export function buyUpgrade(state: GameState, id: UpgradeId): boolean {
  if (!upgradeVisible(state, id)) return false;
  if (!spend(state, UPGRADES[id].cost)) return false;
  const held = jarCapacity(state) - state.steam;
  state.upgrades.push(id);
  // An upgrade that makes the jar bigger brings the water to match, so the jar is exactly as full as it was.
  // A bigger jar that was only emptier would slow down whatever reads how full it is.
  const holds = jarCapacity(state) - state.steam;
  if (holds > held && held > 0) state.water.pool += ownWater(state) * (holds / held - 1);
  return true;
}

// ---- Tiles and slots ----

export { tileCount };

export function tileCost(state: GameState, tile: TileId): number {
  const def = TILES[tile];
  return Math.ceil(def.baseCost * Math.pow(def.growth, tileCount(state, tile)));
}

/** A tile already in the jar is always on offer. Otherwise it must grow in this kind of jar and have been met. */
export function tileVisible(state: GameState, tile: TileId): boolean {
  return tileCount(state, tile) > 0 || (tileGrowsIn(tile, state.biome) && meets(state, TILES[tile].requires));
}

/**
 * Pours away whatever no longer fits, evenly from everywhere in the cycle. Only replanting a tile
 * that was adding capacity can leave the jar over-full. Returns the water lost.
 */
export function spillOver(state: GameState): number {
  const water = totalWater(state.water);
  const capacity = jarCapacity(state);
  if (water <= capacity) return 0;
  for (const id of RESERVOIRS) state.water[id] *= capacity / water;
  return water - capacity;
}

/** Replaces whatever is in a slot. The old tile's levels are lost unless the Workbench keeps them. */
export function placeTile(state: GameState, slotIndex: number, tile: TileId): boolean {
  const slot = state.slots[slotIndex];
  if (!slot || !slot.unlocked || slot.tile === tile || !tileVisible(state, tile)) return false;
  if (!spend(state, tileCost(state, tile))) return false;
  slot.tile = tile;
  slot.level = hasWorkbenchEffect(state, 'keepLevels') ? Math.min(slot.level, TILES[tile].maxLevel) : 1;
  slot.dry = 0;
  state.stats.tilesPlanted += 1;
  spillOver(state);
  restHeat(state);
  return true;
}

/** Cost of the slot's next level, or null at max level. */
export function levelCost(state: GameState, slotIndex: number): number | null {
  const slot = state.slots[slotIndex];
  if (!slot || !slot.unlocked) return null;
  const def = TILES[slot.tile];
  if (slot.level >= def.maxLevel) return null;
  return Math.ceil(def.levelCost * Math.pow(def.levelGrowth, slot.level - 1));
}

export function levelTile(state: GameState, slotIndex: number): boolean {
  const cost = levelCost(state, slotIndex);
  const slot = state.slots[slotIndex];
  if (cost === null || !slot) return false;
  if (!spend(state, cost)) return false;
  slot.level += 1;
  return true;
}

/** Cost of unlocking the next slot, or null when every slot this kind of jar can open is open. */
export function slotUnlockCost(state: GameState): number | null {
  const extra = state.slots.filter((slot) => slot.unlocked).length - BALANCE.slots.startUnlocked.length;
  const locked = state.slots.some((slot, i) => !slot.unlocked && slotOpensIn(i, state.biome));
  if (!locked) return null;
  const costs = BALANCE.slots.unlockCosts;
  return costs[Math.min(Math.max(extra, 0), costs.length - 1)] ?? null;
}

export function unlockSlot(state: GameState, slotIndex: number): boolean {
  const slot = state.slots[slotIndex];
  const cost = slotUnlockCost(state);
  if (!slot || slot.unlocked || cost === null || !slotOpensIn(slotIndex, state.biome)) return false;
  if (!spend(state, cost)) return false;
  slot.unlocked = true;
  return true;
}

// ---- Wind pattern and cloud split ----

export function setPatternNotch(state: GameState, slotIndex: number, notch: number): boolean {
  if (!patternUnlocked(state) || !state.slots[slotIndex]?.unlocked) return false;
  state.pattern[slotIndex] = Math.max(BALANCE.wind.minNotch, Math.min(BALANCE.wind.maxNotch, Math.round(notch)));
  return true;
}

// ---- Temperature ----

/**
 * Whether a step of heat can be moved across one of `PUMP_PAIRS`: `down` brings it from the upper band
 * to the lower. A move that undoes an earlier one frees its pump, so it only needs room on the scale.
 */
export function canPump(state: GameState, pair: number, down: boolean): boolean {
  const bands = PUMP_PAIRS[pair];
  const raw = rawHeat(state);
  if (!bands || !raw) return false;
  const [lower, upper] = bands;
  const moved = state.pumped[pair] ?? 0;
  const after = moved + (down ? 1 : -1);
  if (pumpsInUse(state) - Math.abs(moved) + Math.abs(after) > state.gadgets.heatPump) return false;
  const giver = down ? upper : lower;
  const taker = down ? lower : upper;
  return raw[giver] - 1 >= HEAT_MIN && raw[taker] + 1 <= HEAT_MAX;
}

/** Moves one step of heat. Returns whether it did. */
export function pumpHeat(state: GameState, pair: number, down: boolean): boolean {
  if (!canPump(state, pair, down)) return false;
  state.pumped[pair] = (state.pumped[pair] ?? 0) + (down ? 1 : -1);
  return true;
}

/**
 * Takes back any step of heat a band no longer has to give. Pulling up a Hot Spring cools the ground, and
 * a pump that was sending the ground's heat up has to stop, or what it moved would have come from nowhere.
 */
export function restHeat(state: GameState): void {
  for (let guard = 0; guard < 16; guard++) {
    const raw = rawHeat(state);
    if (!raw) return;
    const pair = PUMP_PAIRS.findIndex(([lower, upper], i) => {
      const moved = state.pumped[i] ?? 0;
      return (moved < 0 && raw[lower] < HEAT_MIN) || (moved > 0 && raw[upper] < HEAT_MIN);
    });
    if (pair < 0) return;
    const moved = state.pumped[pair] ?? 0;
    state.pumped[pair] = moved - Math.sign(moved);
  }
}

export function setStormShare(state: GameState, share: number): void {
  state.stormShare = Math.max(0, Math.min(1, share));
}

export function setFogShare(state: GameState, share: number): void {
  state.fogShare = Math.max(0, Math.min(BALANCE.fog.maxShare, share));
}
