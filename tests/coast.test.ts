import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { BIOMES, FIRST_BIOME } from '../src/data/biomes';
import { TILE_IDS, type TileId } from '../src/data/ids';
import { TILES, tileHasMeter, tileRules, tileStormMult } from '../src/data/tiles';
import { deserialize, hydrate, serialize } from '../src/save/save';
import { totalWater } from '../src/sim/cycle';
import { computeIncome, getRates, slotRules, slotWeights, steadySnapshot } from '../src/sim/derive';
import { buyGadget, placeTile, tileVisible } from '../src/sim/economy';
import { tickDryness } from '../src/sim/land';
import { applyOffline } from '../src/sim/offline';
import {
  boltChances,
  boltWorth,
  chargeSeconds,
  releaseStorm,
  stormDuration,
  struckSlot,
  tickStorm,
} from '../src/sim/storm';
import { advance } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { STAGE_GADGETS, jarOf, plant } from './jars';

const COAST = BIOMES.coast;
const EVEN = [0.2, 0.2, 0.2, 0.2, 0.2];

/** A Storm Coast jar with thunderheads, planted as given. */
function coast(tiles: readonly TileId[], levels: readonly number[] = []): GameState {
  const state = plant(jarOf('coast'), tiles, levels);
  state.upgrades.push('stormGlass');
  return state;
}

/** Fills the thunderhead and lets the Storm go. */
function storm(state: GameState): void {
  const total = totalWater(state.water);
  state.water.thunder = total * 0.6;
  state.water.pool = Math.max(0, state.water.pool - total * 0.6);
  state.thunderCharge = 1;
  expect(releaseStorm(state)).toBe(true);
}

/**
 * Runs the Storm on, bolts only, until one lands on `slot`. Every meter is emptied before each step, so
 * what is full afterwards was filled by that bolt. Returns false if the Storm ran out first.
 */
function strikeOn(state: GameState, slot: number): boolean {
  for (let i = 0; i < 2000; i++) {
    const current = state.storm;
    if (!current) return false;
    current.remaining = 10;
    const seen = new Set(current.bolts.map((bolt) => bolt.id));
    for (const each of state.slots) each.dry = 0;
    tickStorm(state, 0.1);
    const fresh = state.storm?.bolts.find((bolt) => !seen.has(bolt.id));
    if (fresh && fresh.slot === slot) return true;
  }
  return false;
}

describe('the Storm Coast Jar', () => {
  it('a Storm lasts twice as long, with the Workbench on top', () => {
    const times = COAST.stormLength ?? 1;
    expect(times).toBeGreaterThan(1);
    const plain = jarOf(FIRST_BIOME);
    const here = jarOf('coast');
    expect(stormDuration(plain)).toBe(BALANCE.storm.duration);
    expect(stormDuration(here)).toBeCloseTo(BALANCE.storm.duration * times, 12);
    const long = jarOf('coast', ['longStorm']);
    const longPlain = jarOf(FIRST_BIOME, ['longStorm']);
    expect(stormDuration(longPlain)).toBeGreaterThan(stormDuration(plain));
    expect(stormDuration(long)).toBeCloseTo(stormDuration(longPlain) * times, 12);
    // And the Storm really runs that long, with bolts to the end.
    const state = coast(['meadow', 'meadow', 'meadow', 'meadow', 'meadow']);
    storm(state);
    expect(state.storm?.remaining).toBe(stormDuration(state));
    const before = state.stats.boltsMissed + state.stats.boltsCaught;
    advance(state, stormDuration(state) - 1);
    expect(state.storm).not.toBeNull();
    advance(state, 2);
    expect(state.storm).toBeNull();
    const bolts = state.stats.boltsMissed + state.stats.boltsCaught - before;
    expect(bolts).toBeGreaterThan((BALANCE.storm.duration * times) / BALANCE.storm.boltInterval - 3);
  });

  it('its thunderheads are slow to charge, with the Workbench on top, running or away', () => {
    const speed = COAST.charge ?? 1;
    expect(speed).toBeLessThan(1);
    const plain = jarOf(FIRST_BIOME);
    const here = jarOf('coast');
    expect(chargeSeconds(plain)).toBe(BALANCE.thunder.chargeSeconds);
    expect(chargeSeconds(here)).toBeCloseTo(BALANCE.thunder.chargeSeconds / speed, 12);
    const quick = jarOf('coast', ['bottledLightning', 'quickCharge']);
    const quickPlain = jarOf(FIRST_BIOME, ['bottledLightning', 'quickCharge']);
    expect(chargeSeconds(quick)).toBeCloseTo(chargeSeconds(quickPlain) / speed, 12);
    expect(chargeSeconds(quick)).toBeLessThan(chargeSeconds(here));
    // And the charge really moves at that pace.
    here.upgrades.push('stormGlass');
    here.stormShare = 0.5;
    advance(here, 9);
    expect(here.thunderCharge).toBeCloseTo(9 / chargeSeconds(here), 6);
    const away = jarOf('coast');
    away.upgrades.push('stormGlass');
    away.stormShare = 0.5;
    const seconds = BALANCE.offline.minSeconds + 1;
    applyOffline(away, seconds);
    expect(away.thunderCharge).toBeCloseTo(seconds / chargeSeconds(away), 6);
  });

  it('its calm weather is the weather of any jar: every flow at its usual speed', () => {
    const before = getRates(jarOf(FIRST_BIOME), true);
    const after = getRates(jarOf('coast'), true);
    for (const flow of ['evaporate', 'condense', 'rain', 'collect', 'transpire'] as const) {
      expect(after[flow]).toBeCloseTo(before[flow], 12);
    }
  });

  it('grows Lighthouses and Tidepools once there are thunderheads, and nowhere else', () => {
    const plain = jarOf(FIRST_BIOME);
    const here = jarOf('coast');
    for (const state of [plain, here]) {
      state.bloom = 1e30;
      state.bloomThisJar = 1e9;
    }
    for (const tile of COAST.tiles) expect(tileVisible(here, tile), tile).toBe(false);
    plain.upgrades.push('stormGlass');
    here.upgrades.push('stormGlass');
    for (const tile of COAST.tiles) {
      expect(tileVisible(plain, tile), tile).toBe(false);
      expect(placeTile(plain, 2, tile), tile).toBe(false);
      expect(tileVisible(here, tile), tile).toBe(true);
    }
    expect(placeTile(here, 1, 'lighthouse')).toBe(true);
    expect(placeTile(here, 2, 'tidepool')).toBe(true);
  });
});

describe('where lightning strikes', () => {
  it('every open slot is as likely as the next until something draws it, and closed ground is never struck', () => {
    const state = jarOf(FIRST_BIOME);
    const chances = boltChances(state);
    const open = state.slots.filter((slot) => slot.unlocked).length;
    state.slots.forEach((slot, i) => expect(chances[i]).toBeCloseTo(slot.unlocked ? 1 / open : 0, 12));
    // One random number picks the slot exactly as an even pick always did.
    const indices = state.slots.map((slot, i) => (slot.unlocked ? i : -1)).filter((i) => i >= 0);
    for (let k = 0; k < 500; k++) {
      const roll = (k + 0.37) / 500;
      expect(struckSlot(state, roll), `roll ${roll}`).toBe(indices[Math.floor(roll * indices.length)]);
    }
    expect(struckSlot(state, 0.9999999999999999)).toBe(indices[indices.length - 1]);
  });

  it('a Lighthouse is struck as many times as often as its draw says, and the chances still add up', () => {
    const draw = TILES.lighthouse.boltDraw ?? 1;
    expect(draw).toBeGreaterThan(1);
    const state = coast(['meadow', 'lighthouse', 'meadow', 'meadow', 'meadow']);
    const chances = boltChances(state);
    expect(chances.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(chances[1]).toBeCloseTo(draw / (draw + 4), 12);
    expect(chances[0]).toBeCloseTo(1 / (draw + 4), 12);
    // Two of them share the lightning between them.
    const two = coast(['lighthouse', 'lighthouse', 'meadow', 'meadow', 'meadow']);
    expect(boltChances(two)[0]).toBeCloseTo(draw / (2 * draw + 3), 12);
    // Bolts in a real Storm land that way.
    storm(state);
    let onTower = 0;
    let all = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 20000; i++) {
      const current = state.storm;
      if (!current) break;
      current.remaining = 10;
      tickStorm(state, 0.1);
      for (const bolt of state.storm?.bolts ?? []) {
        if (seen.has(bolt.id)) continue;
        seen.add(bolt.id);
        all += 1;
        if (bolt.slot === 1) onTower += 1;
      }
    }
    expect(all).toBeGreaterThan(1000);
    expect(onTower / all).toBeGreaterThan((chances[1] ?? 0) - 0.04);
    expect(onTower / all).toBeLessThan((chances[1] ?? 0) + 0.04);
  });

  it('the Fresnel Lens makes a bolt on the Lighthouse pay double', () => {
    const young = coast(['lighthouse', 'meadow']);
    const old = coast(['lighthouse', 'meadow'], [5, 1]);
    storm(young);
    storm(old);
    const worth = (state: GameState, slot: number): number => boltWorth(state, slot) / (state.storm?.boltValue ?? 1);
    expect(worth(young, 0)).toBe(1);
    expect(worth(old, 0)).toBe(tileRules(TILES.lighthouse, 5).boltMult);
    expect(worth(old, 1)).toBe(1);
  });
});

describe('the Tidepool', () => {
  const pool = TILES.tidepool;
  const ebb = pool.ebbSeconds ?? 0;

  it('a tile has one kind of meter at most, and a tile that fills on a strike has every number it needs', () => {
    for (const id of TILE_IDS) {
      const def = TILES[id];
      const kinds = [def.dryShare !== undefined, def.storeShare !== undefined, def.strikeFill === true, def.thawBonus !== undefined].filter(Boolean).length;
      expect(kinds, id).toBeLessThanOrEqual(1);
      expect(tileHasMeter(def), id).toBe(kinds === 1);
      if (!def.strikeFill) continue;
      expect(def.ebbSeconds, id).toBeGreaterThan(0);
      expect(def.stormBonus, id).toBeGreaterThan(0);
    }
  });

  it('is empty in calm weather, whatever it held', () => {
    const state = coast(['tidepool', 'meadow']);
    const slot = state.slots[0];
    if (!slot) throw new Error('no slot');
    slot.dry = 0.8;
    tickDryness(state, EVEN, 0.1);
    expect(slot.dry).toBe(0);
    advance(state, 5);
    expect(slot.dry).toBe(0);
  });

  it('a bolt that strikes it fills it, and one that strikes elsewhere does not', () => {
    const state = coast(['tidepool', 'meadow', 'tidepool']);
    storm(state);
    expect(strikeOn(state, 0)).toBe(true);
    expect(state.slots[0]?.dry).toBe(1);
    expect(state.slots[2]?.dry).toBe(0);
    expect(strikeOn(state, 1)).toBe(true);
    expect(state.slots[0]?.dry).toBe(0);
    expect(state.slots[1]?.dry).toBe(0);
  });

  it('the tide ebbs in a straight line while the Storm lasts, and one long step equals many short', () => {
    const long = coast(['tidepool']);
    const short = coast(['tidepool']);
    for (const state of [long, short]) {
      storm(state);
      const slot = state.slots[0];
      if (slot) slot.dry = 1;
    }
    tickDryness(long, EVEN, ebb / 4);
    expect(long.slots[0]?.dry).toBeCloseTo(0.75, 9);
    for (let i = 0; i < 25; i++) tickDryness(short, EVEN, ebb / 100);
    expect(short.slots[0]?.dry).toBeCloseTo(0.75, 9);
    tickDryness(long, EVEN, ebb * 2);
    expect(long.slots[0]?.dry).toBe(0);
  });

  it('a Storm pays for the tide that is in, and the settled income never sees it', () => {
    const state = coast(['tidepool', 'meadow']);
    const slot = state.slots[0];
    if (!slot) throw new Error('no slot');
    const weights = slotWeights(state, false);
    const settled = steadySnapshot(state).income.total;
    slot.dry = 1;
    expect(computeIncome(state, 10, weights).slots[0]?.stormBonus).toBe(1);
    expect(steadySnapshot(state).income.total).toBe(settled);
    const full = computeIncome(state, 10, weights, BALANCE.storm.bloomMult);
    expect(full.slots[0]?.stormBonus).toBeCloseTo(1 + (pool.stormBonus ?? 0), 9);
    expect(full.slots[1]?.stormBonus).toBe(1);
    slot.dry = 0.5;
    expect(computeIncome(state, 10, weights, BALANCE.storm.bloomMult).slots[0]?.stormBonus).toBeCloseTo(tileStormMult(pool, 0.5), 9);
  });

  it('Rock Pool starts every Storm part full and never ebbs below that, and Spring Tide ebbs slower', () => {
    const floor = tileRules(pool, 5).strikeFloor ?? 0;
    expect(floor).toBeGreaterThan(0);
    const state = coast(['tidepool', 'tidepool'], [5, 1]);
    storm(state);
    expect(state.slots[0]?.dry).toBe(floor);
    expect(state.slots[1]?.dry).toBe(0);
    tickDryness(state, EVEN, ebb * 3);
    expect(state.slots[0]?.dry).toBe(floor);
    const first = state.slots[0];
    if (first) first.dry = 1;
    tickDryness(state, EVEN, ebb * 3);
    expect(state.slots[0]?.dry).toBe(floor);
    expect(tileRules(pool, 10).ebbSeconds).toBeGreaterThan(ebb);
    expect(tileRules(pool, 10).strikeFloor).toBe(floor);
  });

  it('a saved tide comes back', () => {
    const state = coast(['tidepool', 'meadow']);
    storm(state);
    const [first, second] = state.slots;
    if (first) first.dry = 0.6;
    if (second) second.dry = 0.6;
    const loaded = hydrate(JSON.parse(JSON.stringify(state)));
    expect(loaded.slots[0]?.dry).toBe(0.6);
    expect(loaded.slots[1]?.dry).toBe(0);
  });
});

describe('the Lighthouse', () => {
  it('a bolt on it fills the Tidepools beside it, and Long Beam reaches one further', () => {
    const reach = TILES.lighthouse.strikeReach ?? 0;
    expect(reach).toBe(1);
    const state = coast(['tidepool', 'tidepool', 'lighthouse', 'tidepool', 'tidepool']);
    storm(state);
    expect(strikeOn(state, 2)).toBe(true);
    expect(state.slots.map((slot) => slot.dry)).toEqual([0, 1, 0, 1, 0]);
    const far = tileRules(TILES.lighthouse, 10).strikeReach ?? 0;
    expect(far).toBeGreaterThan(reach);
    const old = coast(['tidepool', 'tidepool', 'lighthouse', 'tidepool', 'meadow'], [1, 1, 10, 1, 1]);
    storm(old);
    expect(strikeOn(old, 2)).toBe(true);
    expect(old.slots.map((slot) => slot.dry)).toEqual([1, 1, 0, 1, 0]);
  });

  it('earns from rain like any tile, and has no meter of its own', () => {
    const state = coast(['lighthouse', 'meadow']);
    expect(tileHasMeter(TILES.lighthouse)).toBe(false);
    expect(computeIncome(state, 10, slotWeights(state, false)).slots[0]?.base).toBeGreaterThan(0);
    expect(slotRules(state.slots[0] ?? state.slots[1]!).boltMult).toBeUndefined();
  });
});

describe('the Storm Coast Jar: time away and saves', () => {
  const build = (): GameState => {
    const state = coast(['tidepool', 'lighthouse', 'tidepool', 'meadow', 'fern'], [5, 3, 2, 4, 1]);
    for (const id of STAGE_GADGETS) state.gadgets[id] = 12;
    state.gadgets.deskFan = 2;
    state.upgrades.push('stormBell');
    buyGadget(state, 'lightningRod');
    state.stormShare = 0.5;
    state.water.pool += 900;
    state.bloomThisJar = 1.5e12;
    advance(state, 600);
    state.bloom = 0;
    state.bloomAllTime = 0;
    return state;
  };

  it('left alone with a Storm Bell it is paid about what it would have earned running', () => {
    const played = build();
    const away = build();
    const seconds = 4 * 3600;
    advance(played, seconds);
    const report = applyOffline(away, seconds);
    expect(report.storms).toBeGreaterThan(80);
    expect(played.bloom).toBeGreaterThan(0);
    // Where the bolts land is luck, so the measured Storms are a sample of it and not the whole night.
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.1);
  });

  it('comes back from a save as it was, Storm and tide included', () => {
    const state = build();
    for (let i = 0; i < 3000 && !state.storm; i++) advance(state, 0.1);
    expect(state.storm).not.toBeNull();
    advance(state, 2);
    const loaded = deserialize(serialize(state, 1))?.state;
    // A bolt in the air is not kept. Everything else is, and the bolts still to come are worth what they
    // were: they are valued again on loading, with the stickers and the Shelf counted.
    const expected = structuredClone(state);
    if (expected.storm) expected.storm.bolts = [];
    expect(loaded?.storm?.boltValue).toBeCloseTo(state.storm?.boltValue ?? 0, 6);
    if (expected.storm && loaded?.storm) expected.storm.boltValue = loaded.storm.boltValue;
    expect(loaded).toEqual(expected);
    expect(loaded?.biome).toBe('coast');
  });
});
