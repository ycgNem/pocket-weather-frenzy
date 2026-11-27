import {
  BIOME_IDS,
  BLOOM_SOURCES,
  DESK_EVENT_IDS,
  GADGET_IDS,
  RESERVOIRS,
  STICKER_IDS,
  TILE_IDS,
  UPGRADE_IDS,
  WORKBENCH_IDS,
  type TileId,
  type WorkbenchId,
} from '../data/ids';
import { BALANCE } from '../data/balance';
import { FIRST_BIOME, slotOpensIn } from '../data/biomes';
import { GADGETS } from '../data/gadgets';
import { HEAT_MAX, HEAT_MIN, PUMP_PAIRS } from '../data/heat';
import { TILES, tileHasMeter } from '../data/tiles';
import { WORKBENCH } from '../data/workbench';
import { totalWater } from '../sim/cycle';
import { removeSteam } from '../sim/deskEvents';
import { fogEnabled, hasEffectKind, heatOn, jarCapacity, pumpsInUse, steadySnapshot } from '../sim/derive';
import { restHeat } from '../sim/economy';
import { keepBestJars } from '../sim/prestige';
import { createGame, emptyStats } from '../sim/state';
import { boltInterval, stormDuration, thunderEnabled } from '../sim/storm';
import type { GameState, ShelfJar, Stats } from '../sim/types';

/**
 * Saves are an envelope around the game state:
 *   { v: version, savedAt: epoch ms, state: GameState }
 *
 * Loading never trusts the file. Every field is checked and anything missing,
 * unknown or malformed falls back to the value a new game would have. Changing the
 * state shape means bumping SAVE_VERSION and adding a step to `migrate`.
 */

export const SAVE_VERSION = 9;
const STORAGE_KEY = 'pocket-weather-frenzy:save';
/** A save that could not be read is kept here instead of being overwritten. */
const UNREADABLE_KEY = 'pocket-weather-frenzy:save-unreadable';
/** Largest number a save may hold. Far above anything the game reaches, far below overflow. */
const MAX_NUMBER = 1e300;

export interface SaveFile {
  v: number;
  savedAt: number;
  state: GameState;
}

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown, fallback: number, min = 0, max = MAX_NUMBER): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function known<T extends string>(values: unknown, allowed: readonly T[]): T[] {
  if (!Array.isArray(values)) return [];
  const out: T[] = [];
  for (const value of values) {
    if (typeof value === 'string' && (allowed as readonly string[]).includes(value) && !out.includes(value as T)) {
      out.push(value as T);
    }
  }
  return out;
}

/** What the Workbench nodes of a version 1 save cost when they were bought, in Corks. */
const V1_WORKBENCH_COSTS: Partial<Record<WorkbenchId, number>> = {
  biggerJar1: 5,
  starterKit: 1,
  polishedGlass: 1,
  windUpFan: 2,
  nightLight: 3,
  deepDropper: 8,
  copperRod: 12,
  seedPacket: 16,
};

/** Brings an older save's raw data up to the current shape. One step per version. */
function migrate(raw: Json, fromVersion: number): Json {
  let data = raw;
  if (fromVersion < 2) {
    // Version 2: the Workbench became a tree with new prices, and Standing Order got a switch.
    // Nodes that are cheaper now pay back the difference. (The Shelf is cut to size on every load.)
    let refund = 0;
    for (const id of known(data.workbench, WORKBENCH_IDS)) {
      refund += Math.max(0, (V1_WORKBENCH_COSTS[id] ?? 0) - WORKBENCH[id].cost);
    }
    data = { ...data, autoBuy: true, corks: num(data.corks, 0) + refund };
  }
  if (fromVersion < 3) {
    // Version 3: every slot records how dry its ground is, for the Dune. Old jars start soaked.
    if (Array.isArray(data.slots)) {
      data = { ...data, slots: data.slots.map((slot: unknown) => (isRecord(slot) ? { ...slot, dry: 0 } : slot)) };
    }
  }
  if (fromVersion < 4) {
    // Version 4: fog. A reservoir for it, how much of the water the player keeps there, and how settled the air is.
    const water = isRecord(data.water) ? { ...data.water, fog: 0 } : data.water;
    data = { ...data, water, fogShare: BALANCE.fog.defaultShare, fogSettle: 0 };
  }
  if (fromVersion < 5) {
    // Version 5: four more desk events. The jar remembers which came last and what a Kettle lent it,
    // and a Storm remembers whether the lamp charged it.
    const storm = isRecord(data.storm) ? { ...data.storm, boltMult: 1 } : data.storm;
    data = { ...data, storm, steam: 0, lastDeskEvent: null };
  }
  if (fromVersion < 6) {
    // Version 6: Stickers. The account starts with none and is given what it has already done the
    // first time the sheet is looked over. Catches were only counted in one lump before, so nothing
    // is known about which events they were.
    const stats = isRecord(data.stats)
      ? { ...data.stats, timeAway: 0, fogStorms: 0, chargedStorms: 0, tilesPlanted: 0, fastestSeal: 0 }
      : data.stats;
    data = { ...data, stats, stickers: [], caught: {} };
  }
  if (fromVersion < 7) {
    // Version 7: Bloom is counted by where it came from. Nothing was kept about that before, so what an
    // older save has earned is all put down to rain, which keeps the parts adding up to the totals.
    const bloomThisJar = typeof data.bloomThisJar === 'number' ? data.bloomThisJar : 0;
    const bloomAllTime = typeof data.bloomAllTime === 'number' ? data.bloomAllTime : 0;
    data = { ...data, earned: { rain: bloomThisJar }, earnedAllTime: { rain: bloomAllTime } };
  }
  if (fromVersion < 8) {
    // Version 8: biomes. Every jar there has been, on the desk or on the Shelf, was the first kind.
    const shelf = Array.isArray(data.shelf)
      ? data.shelf.map((jar: unknown) => (isRecord(jar) ? { ...jar, biome: FIRST_BIOME } : jar))
      : data.shelf;
    data = { ...data, biome: FIRST_BIOME, shelf };
  }
  if (fromVersion < 9) {
    // Version 9: temperature. No jar before it had a climate, so no heat has been moved anywhere.
    data = { ...data, pumped: PUMP_PAIRS.map(() => 0) };
  }
  return data;
}

/** Builds a safe GameState out of whatever was in the file. */
export function hydrate(raw: unknown): GameState {
  const state = createGame();
  if (!isRecord(raw)) return state;

  // The kind of jar comes first: how much the jar can hold depends on it.
  state.biome = known([raw.biome], BIOME_IDS)[0] ?? FIRST_BIOME;
  const startingWater = { ...state.water };
  if (isRecord(raw.water)) {
    for (const id of RESERVOIRS) state.water[id] = num(raw.water[id], state.water[id]);
  }
  state.bloom = num(raw.bloom, 0);
  state.bloomThisJar = num(raw.bloomThisJar, 0);
  state.bloomAllTime = num(raw.bloomAllTime, state.bloomThisJar);
  state.corks = Math.floor(num(raw.corks, 0));
  state.corksAllTime = Math.floor(num(raw.corksAllTime, state.corks));

  if (isRecord(raw.gadgets)) {
    for (const id of GADGET_IDS) {
      state.gadgets[id] = Math.floor(num(raw.gadgets[id], 0, 0, GADGETS[id].max ?? MAX_NUMBER));
    }
  }
  state.upgrades = known(raw.upgrades, UPGRADE_IDS);
  state.workbench = known(raw.workbench, WORKBENCH_IDS);

  if (Array.isArray(raw.slots)) {
    state.slots.forEach((slot, i) => {
      const saved: unknown = (raw.slots as unknown[])[i];
      if (!isRecord(saved)) return;
      slot.unlocked = (saved.unlocked === true || slot.unlocked) && slotOpensIn(i, state.biome);
      if (typeof saved.tile === 'string' && (TILE_IDS as readonly string[]).includes(saved.tile)) {
        slot.tile = saved.tile as TileId;
      }
      slot.level = Math.floor(num(saved.level, 1, 1, TILES[slot.tile].maxLevel));
      slot.dry = tileHasMeter(TILES[slot.tile]) ? num(saved.dry, 0, 0, 1) : 0;
    });
  }
  if (Array.isArray(raw.pattern)) {
    const { minNotch, maxNotch } = BALANCE.wind;
    state.pattern = state.pattern.map((fallback, i) =>
      Math.round(num((raw.pattern as unknown[])[i], fallback, minNotch, maxNotch)),
    );
  }

  state.gust = num(raw.gust, 0, 0, 1);
  state.stormShare = num(raw.stormShare, state.stormShare, 0, 1);
  state.thunderCharge = num(raw.thunderCharge, 0, 0, 1);
  state.fogShare = num(raw.fogShare, state.fogShare, 0, BALANCE.fog.maxShare);
  state.fogSettle = num(raw.fogSettle, 0, 0, 1);
  if (Array.isArray(raw.pumped)) {
    const span = HEAT_MAX - HEAT_MIN;
    state.pumped = state.pumped.map((_, i) => Math.round(num((raw.pumped as unknown[])[i], 0, -span, span)));
  }
  // A jar without temperature has nothing to pump, and no jar has more steps moved than it has pumps.
  if (!heatOn(state) || pumpsInUse(state) > state.gadgets.heatPump) state.pumped = state.pumped.map(() => 0);
  restHeat(state);
  // Steam is water on loan, so it can never be more than the water that is there.
  state.steam = num(raw.steam, 0, 0, totalWater(state.water));
  state.lastDeskEvent = known([raw.lastDeskEvent], DESK_EVENT_IDS)[0] ?? null;

  // A jar must hold water and cannot hold more than fits. Workbench nodes are loaded by now.
  const water = totalWater(state.water);
  const capacity = jarCapacity(state);
  if (water <= 0) {
    state.water = startingWater;
  } else if (water > capacity) {
    for (const id of RESERVOIRS) state.water[id] *= capacity / water;
  }
  if (!thunderEnabled(state)) {
    state.water.cloud += state.water.thunder;
    state.water.thunder = 0;
  }
  if (!fogEnabled(state)) {
    state.water.cloud += state.water.fog;
    state.water.fog = 0;
  }

  if (Array.isArray(raw.effects)) {
    for (const saved of raw.effects as unknown[]) {
      if (!isRecord(saved)) continue;
      const [id] = known([saved.id], DESK_EVENT_IDS);
      const remaining = num(saved.remaining, 0);
      if (id && remaining > 0) state.effects.push({ id, remaining });
    }
  }
  state.nextDeskEventIn = num(raw.nextDeskEventIn, state.nextDeskEventIn);
  if (isRecord(raw.caught)) {
    for (const id of DESK_EVENT_IDS) state.caught[id] = Math.floor(num(raw.caught[id], 0));
  }
  if (isRecord(raw.earned)) {
    for (const source of BLOOM_SOURCES) state.earned[source] = num(raw.earned[source], 0);
  }
  if (isRecord(raw.earnedAllTime)) {
    for (const source of BLOOM_SOURCES) state.earnedAllTime[source] = num(raw.earnedAllTime[source], 0);
  }
  state.stickers = known(raw.stickers, STICKER_IDS);
  // Steam with no Kettle running to take it back would stay for good.
  if (state.steam > 0 && !hasEffectKind(state, 'steam')) removeSteam(state);

  if (Array.isArray(raw.shelf)) {
    const shelf: ShelfJar[] = [];
    for (const saved of raw.shelf as unknown[]) {
      if (!isRecord(saved)) continue;
      shelf.push({
        bloom: num(saved.bloom, 0),
        corks: Math.floor(num(saved.corks, 0)),
        seconds: num(saved.seconds, 0),
        biome: known([saved.biome], BIOME_IDS)[0] ?? FIRST_BIOME,
      });
    }
    // Only the best jars fit. A save from before the Shelf had a size may hold more.
    state.shelf = keepBestJars(shelf);
  }
  state.autoBuy = raw.autoBuy !== false;

  state.jarTime = num(raw.jarTime, 0);
  const stats: Stats = emptyStats();
  if (isRecord(raw.stats)) {
    for (const key of Object.keys(stats) as (keyof Stats)[]) stats[key] = num(raw.stats[key], 0);
  }
  state.stats = stats;

  // Last of what the sim reads, because a Storm's bolts are valued from the settled income, and that
  // counts the stickers, the Shelf and whatever is happening on the desk.
  if (isRecord(raw.storm) && thunderEnabled(state)) {
    const s = BALANCE.storm;
    const sunshower = raw.storm.sunshower === true;
    const mult = sunshower ? s.sunshowerMult : s.bloomMult;
    state.storm = {
      remaining: num(raw.storm.remaining, 0, 0, stormDuration(state)),
      mult,
      sunshower,
      combo: Math.floor(num(raw.storm.combo, 0, 0, 1000)),
      nextBoltIn: num(raw.storm.nextBoltIn, 0, 0, boltInterval(state)),
      bolts: [],
      // Worked out again rather than trusted, the same way releasing a Storm sets it.
      boltValue: s.boltSeconds * steadySnapshot(state, true, 'now').income.total * (mult / s.bloomMult),
      boltMult: num(raw.storm.boltMult, 1, 1, 10),
    };
  }

  state.rng = Math.floor(num(raw.rng, state.rng, 0, 0xffffffff)) >>> 0;
  state.nextBoltId = Math.floor(num(raw.nextBoltId, 1, 1));
  return state;
}

export function serialize(state: GameState, now: number): string {
  const file: SaveFile = { v: SAVE_VERSION, savedAt: now, state };
  return JSON.stringify(file);
}

export interface Loaded {
  state: GameState;
  /** When the save was written, epoch ms. Zero if the file did not say. */
  savedAt: number;
}

/** Parses save text. Returns null if it is not a save at all. */
export function deserialize(text: string): Loaded | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !isRecord(parsed.state)) return null;
  const version = num(parsed.v, 1, 1);
  // A save from a newer build may hold things this one would throw away. Refuse it instead.
  if (version > SAVE_VERSION) return null;
  const raw = migrate(parsed.state, version);
  return { state: hydrate(raw), savedAt: num(parsed.savedAt, 0) };
}

// ---- Export and import as text ----

export function exportSave(state: GameState, now: number): string {
  const bytes = new TextEncoder().encode(serialize(state, now));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function importSave(text: string): Loaded | null {
  try {
    const binary = atob(text.trim());
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return deserialize(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

// ---- Browser storage ----

export function saveToStorage(state: GameState, now: number): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, serialize(state, now));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the save slot. `read` is how the text is turned into a game, and is only ever passed in by a test.
 * The next autosave replaces the slot, so a save that cannot be read is set aside first, whether it was
 * turned down or made the reader fall over.
 */
export function loadFromStorage(read: (text: string) => Loaded | null = deserialize): Loaded | null {
  let text: string | null = null;
  try {
    text = localStorage.getItem(STORAGE_KEY);
    if (!text) return null;
    const loaded = read(text);
    if (loaded) return loaded;
  } catch {
    // Handled below with the save that was turned down.
  }
  try {
    if (text) localStorage.setItem(UNREADABLE_KEY, text);
  } catch {
    // Storage is full or unavailable. There is nowhere to keep it.
  }
  return null;
}

export function clearStorage(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
