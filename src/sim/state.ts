import { PUMP_PAIRS } from '../data/heat';
import { BALANCE } from '../data/balance';
import { FIRST_BIOME } from '../data/biomes';
import { BLOOM_SOURCES, DESK_EVENT_IDS, GADGET_IDS, type BloomSource, type DeskEventId, type GadgetId } from '../data/ids';
import type { GameState, SlotState, Stats } from './types';

export function emptyStats(): Stats {
  return {
    playTime: 0,
    jarsSealed: 0,
    stormsReleased: 0,
    stormsThisJar: 0,
    sunshowers: 0,
    boltsCaught: 0,
    boltsMissed: 0,
    bestCombo: 0,
    deskEventsCaught: 0,
    deskEventsMissed: 0,
    autoBought: 0,
    timeAway: 0,
    fogStorms: 0,
    chargedStorms: 0,
    tilesPlanted: 0,
    fastestSeal: 0,
  };
}

export function noneEarned(): Record<BloomSource, number> {
  const earned = {} as Record<BloomSource, number>;
  for (const source of BLOOM_SOURCES) earned[source] = 0;
  return earned;
}

export function noneCaught(): Record<DeskEventId, number> {
  const caught = {} as Record<DeskEventId, number>;
  for (const id of DESK_EVENT_IDS) caught[id] = 0;
  return caught;
}

function startingSlots(): SlotState[] {
  const slots: SlotState[] = [];
  for (let i = 0; i < BALANCE.slots.count; i++) {
    slots.push({
      unlocked: (BALANCE.slots.startUnlocked as readonly number[]).includes(i),
      tile: BALANCE.slots.startTiles[i] ?? 'dirt',
      level: 1,
      dry: 0,
    });
  }
  return slots;
}

function noGadgets(): Record<GadgetId, number> {
  const gadgets = {} as Record<GadgetId, number>;
  for (const id of GADGET_IDS) gadgets[id] = 0;
  return gadgets;
}

/** A brand new game: first jar, nothing owned. */
export function createGame(seed = 1): GameState {
  return {
    biome: FIRST_BIOME,
    water: { ...BALANCE.startingWater },
    bloom: 0,
    bloomThisJar: 0,
    bloomAllTime: 0,
    corks: 0,
    corksAllTime: 0,
    gadgets: noGadgets(),
    upgrades: [],
    slots: startingSlots(),
    pattern: new Array<number>(BALANCE.slots.count).fill(1),
    gust: 0,
    focusSlot: null,
    stormShare: BALANCE.thunder.defaultShare,
    thunderCharge: 0,
    storm: null,
    fogShare: BALANCE.fog.defaultShare,
    fogSettle: 0,
    pumped: PUMP_PAIRS.map(() => 0),
    effects: [],
    deskEvent: null,
    nextDeskEventIn: BALANCE.deskEvents.firstAt,
    lastDeskEvent: null,
    steam: 0,
    earned: noneEarned(),
    earnedAllTime: noneEarned(),
    caught: noneCaught(),
    stickers: [],
    workbench: [],
    shelf: [],
    autoBuy: true,
    jarTime: 0,
    stats: emptyStats(),
    rng: seed >>> 0,
    nextBoltId: 1,
  };
}

/** Adds Bloom to the wallet and to the running totals. */
export function earn(state: GameState, amount: number, from: BloomSource): void {
  if (!(amount > 0)) return;
  state.bloom += amount;
  state.bloomThisJar += amount;
  state.bloomAllTime += amount;
  state.earned[from] += amount;
  state.earnedAllTime[from] += amount;
}

/** Takes Bloom from the wallet if there is enough. Returns whether it did. */
export function spend(state: GameState, amount: number): boolean {
  if (state.bloom < amount) return false;
  state.bloom -= amount;
  return true;
}

/** Deterministic random number in [0, 1). Advances the state's generator. */
export function random(state: GameState): number {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
