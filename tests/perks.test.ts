import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { RESERVOIRS, TILE_IDS, type TileId } from '../src/data/ids';
import {
  PERK_LEVELS,
  TILES,
  tileFlowBonus,
  tileNeighborBonus,
  tilePerkAt,
  tilePerks,
  tileRules,
  tileValue,
  tileWatered,
} from '../src/data/tiles';
import { totalWater } from '../src/sim/cycle';
import {
  comfortShare,
  computeIncome,
  flowFactors,
  getRates,
  slotComfortShare,
  slotRules,
  slotWeights,
  steadySnapshot,
} from '../src/sim/derive';
import { levelTile, placeTile, setPatternNotch } from '../src/sim/economy';
import { tickDryness } from '../src/sim/land';
import { applyOffline } from '../src/sim/offline';
import { createGame } from '../src/sim/state';
import { boltWorth, catchBolt, releaseStorm } from '../src/sim/storm';
import { advance, step } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { pinStickers } from './pin';

const [FIRST, SECOND] = PERK_LEVELS;

/** A rich jar with a Desk Fan and thunderheads, every slot open, planted as given. Levels default to 1. */
function planted(tiles: readonly TileId[], levels: readonly number[] = []): GameState {
  const state = pinStickers(createGame(11));
  state.bloom = 1e30;
  state.bloomThisJar = 1e7;
  state.gadgets.deskFan = 1;
  state.upgrades.push('stormGlass');
  state.nextDeskEventIn = 1e9;
  state.slots.forEach((slot, i) => {
    slot.unlocked = true;
    slot.tile = tiles[i] ?? 'dirt';
    slot.level = levels[i] ?? 1;
  });
  return state;
}

function ripen(state: GameState): void {
  const total = totalWater(state.water);
  const held = BALANCE.thunder.ripeFraction * total * 1.2 - state.water.thunder;
  const circulating = total - state.water.thunder;
  for (const id of RESERVOIRS) if (id !== 'thunder') state.water[id] *= (circulating - held) / circulating;
  state.water.thunder += held;
  state.thunderCharge = 1;
}

const EVEN = [0.2, 0.2, 0.2, 0.2, 0.2];

describe('tile perks', () => {
  it('every tile that can be planted has one at each perk level, and none below', () => {
    for (const id of TILE_IDS) {
      const def = TILES[id];
      if (id === 'dirt') {
        expect(def.perks).toBeUndefined();
        continue;
      }
      expect(def.perks, id).toHaveLength(PERK_LEVELS.length);
      expect(def.maxLevel, id).toBeGreaterThanOrEqual(SECOND);
      expect(tileRules(def, FIRST - 1), id).toBe(def);
      expect(tilePerks(def, FIRST - 1), id).toEqual([]);
      expect(tilePerks(def, FIRST).map((entry) => entry.perk.name), id).toEqual([def.perks?.[0].name]);
      expect(tilePerks(def, SECOND).map((entry) => entry.level), id).toEqual([...PERK_LEVELS]);
      expect(tilePerkAt(def, FIRST), id).toBe(def.perks?.[0]);
      expect(tilePerkAt(def, FIRST + 1), id).toBeNull();
      // A perk changes how the tile behaves. What it costs and what a level is worth stay as they were.
      const top = tileRules(def, SECOND);
      expect(top.name).toBe(def.name);
      expect(top.baseCost).toBe(def.baseCost);
      expect(tileValue(top, SECOND)).toBe(tileValue(def, SECOND));
      for (const perk of def.perks ?? []) expect(Object.keys(perk.rules).length, perk.name).toBeGreaterThan(0);
    }
  });

  it('arrive by levelling up, in the jar', () => {
    const state = planted(['village', 'meadow', 'meadow', 'meadow', 'meadow'], [FIRST - 1]);
    const slot = state.slots[0];
    if (!slot) throw new Error('no slot');
    const before = slotComfortShare(state, 0);
    expect(levelTile(state, 0)).toBe(true);
    expect(slot.level).toBe(FIRST);
    expect(slotComfortShare(state, 0)).toBeGreaterThan(before);
    // Replanting without Cuttings goes back to level 1 and loses them.
    expect(placeTile(state, 0, 'fern')).toBe(true);
    expect(slotRules(slot)).toBe(TILES.fern);
  });

  it('Cuttings carry a level across a replant, so the new tile has its own perks at once', () => {
    const state = planted(['village', 'meadow', 'meadow', 'meadow', 'meadow'], [SECOND]);
    state.workbench.push('cuttings');
    expect(placeTile(state, 0, 'fern')).toBe(true);
    expect(state.slots[0]?.level).toBe(SECOND);
    expect(slotRules(state.slots[0] as GameState['slots'][number]).neighborReach).toBe(2);
  });
});

describe('Meadow perks', () => {
  it('Tall Grass: rain beyond its line is worth more, and only that rain', () => {
    const surplus = tileRules(TILES.meadow, FIRST).surplus;
    if (!surplus) throw new Error('no surplus rule');
    const weights = [0.5, 0.2, 0.1, 0.1, 0.1];
    const low = planted(['meadow', 'dirt', 'dirt', 'dirt', 'dirt'], [FIRST - 1]);
    const high = planted(['meadow', 'dirt', 'dirt', 'dirt', 'dirt'], [FIRST]);
    const value = tileValue(TILES.meadow, FIRST);
    expect(computeIncome(low, 100, weights).slots[0]?.surplus).toBe(0);
    const slot = computeIncome(high, 100, weights).slots[0];
    expect(slot?.surplus).toBeCloseTo(100 * (0.5 - surplus.share), 10);
    expect(slot?.base).toBeCloseTo((50 + 100 * (0.5 - surplus.share) * (surplus.mult - 1)) * value, 10);
    // At or under the line nothing changes.
    expect(computeIncome(high, 100, EVEN).slots[0]?.base).toBeCloseTo(20 * value, 10);
    // It is a share, so ten times the rain pays exactly ten times as much.
    expect(computeIncome(high, 1000, weights).slots[0]?.base).toBeCloseTo((slot?.base ?? 0) * 10, 8);
  });

  it('Storm-fed: pays double in a Storm and nothing extra in the settled income', () => {
    const state = planted(['meadow', 'meadow', 'meadow', 'meadow', 'meadow'], [SECOND]);
    const value = tileRules(TILES.meadow, SECOND).stormValue ?? 1;
    expect(value).toBeGreaterThan(1);
    const calm = computeIncome(state, 100, EVEN).slots[0]?.base ?? 0;
    const storm = computeIncome(state, 100, EVEN, BALANCE.storm.bloomMult).slots[0];
    expect(storm?.stormBonus).toBe(value);
    expect(storm?.base).toBeCloseTo(calm * value, 10);
    expect(computeIncome(state, 100, EVEN, BALANCE.storm.bloomMult).slots[1]?.stormBonus).toBe(1);
    const settled = steadySnapshot(state).income;
    expect(settled.slots[0]?.stormBonus).toBe(1);
  });
});

describe('Fern Grove perks', () => {
  it('Understory: shelters fully on a smaller share of the rain', () => {
    const need = tileRules(TILES.fern, FIRST).neighborNeedsShare ?? 1;
    expect(need).toBeLessThan(TILES.fern.neighborNeedsShare ?? 0);
    const weights = [0.3, need, 0.3, 0.2, 0.2 - need];
    const low = planted(['meadow', 'fern', 'meadow', 'meadow', 'meadow'], [1, FIRST - 1]);
    const high = planted(['meadow', 'fern', 'meadow', 'meadow', 'meadow'], [1, FIRST]);
    expect(tileWatered(slotRules(high.slots[1] as GameState['slots'][number]), need)).toBe(1);
    expect(computeIncome(high, 100, weights).slots[0]?.neighborBonus).toBeCloseTo(tileNeighborBonus(TILES.fern, FIRST), 10);
    expect(computeIncome(low, 100, weights).slots[0]?.neighborBonus).toBeCloseTo(
      tileNeighborBonus(TILES.fern, FIRST - 1) * (need / (TILES.fern.neighborNeedsShare ?? 1)),
      10,
    );
  });

  it('Spores: the bonus reaches two tiles away and no further', () => {
    const near = planted(['fern', 'meadow', 'meadow', 'meadow', 'meadow'], [SECOND - 1]);
    const far = planted(['fern', 'meadow', 'meadow', 'meadow', 'meadow'], [SECOND]);
    const weights = [0.4, 0.15, 0.15, 0.15, 0.15];
    const bonus = tileNeighborBonus(TILES.fern, SECOND);
    const before = computeIncome(near, 100, weights).slots.map((slot) => slot.neighborBonus);
    const after = computeIncome(far, 100, weights).slots.map((slot) => slot.neighborBonus);
    expect(before[1]).toBeGreaterThan(0);
    expect(before[2]).toBe(0);
    expect(after[1]).toBeCloseTo(bonus, 10);
    expect(after[2]).toBeCloseTo(bonus, 10);
    expect(after[3]).toBe(0);
    expect(after[0]).toBe(0);
  });
});

describe('Mushroom Village perks', () => {
  it('Stilts: takes a bigger share before it floods, on top of what the Workbench gives', () => {
    const stilts = tileRules(TILES.village, FIRST).comfortShare ?? 0;
    expect(stilts).toBeGreaterThan(TILES.village.comfortShare ?? 1);
    const state = planted(['village', 'meadow', 'meadow', 'meadow', 'meadow'], [FIRST]);
    expect(slotComfortShare(state, 0)).toBeCloseTo(stilts, 10);
    expect(slotComfortShare(state, 1)).toBe(Infinity);
    const weights = [0.5, 0.2, 0.1, 0.1, 0.1];
    expect(computeIncome(state, 100, weights).slots[0]?.counted).toBeCloseTo(100 * stilts, 10);
    state.workbench.push('wideEaves');
    const eaves = comfortShare(state, 'village') - (TILES.village.comfortShare ?? 0);
    expect(eaves).toBeGreaterThan(0);
    expect(slotComfortShare(state, 0)).toBeCloseTo(stilts + eaves, 10);
  });

  it('Lanterns: a bolt that strikes it pays more, caught or taken by the rods', () => {
    const mult = tileRules(TILES.village, SECOND).boltMult ?? 1;
    expect(mult).toBeGreaterThan(1);
    const state = planted(['village', 'meadow', 'meadow', 'meadow', 'meadow'], [SECOND]);
    ripen(state);
    expect(releaseStorm(state)).toBe(true);
    const storm = state.storm;
    if (!storm) throw new Error('no storm');
    expect(boltWorth(state, 0)).toBeCloseTo(storm.boltValue * mult, 10);
    expect(boltWorth(state, 1)).toBe(storm.boltValue);
    storm.bolts = [
      { id: 900, slot: 0, ttl: 1 },
      { id: 901, slot: 1, ttl: 1 },
    ];
    expect(catchBolt(state, 900)).toBeCloseTo(storm.boltValue * mult, 10);
    // The second catch is one step up the combo, on a plain tile.
    expect(catchBolt(state, 901)).toBeCloseTo(storm.boltValue * (1 + BALANCE.storm.comboStep), 10);

    // A missed bolt with a Lightning Rod: the rod's cut of the same doubled value.
    state.gadgets.lightningRod = 1;
    storm.nextBoltIn = 1e9;
    storm.bolts = [{ id: 902, slot: 0, ttl: 0.05 }];
    const calm = structuredClone(state);
    if (calm.storm) calm.storm.bolts = [];
    step(state);
    step(calm);
    expect(state.bloomAllTime - calm.bloomAllTime).toBeCloseTo(storm.boltValue * mult * BALANCE.storm.rodBase, 6);
  });
});

describe('Dune perks', () => {
  it('Hardpan: soaks half as fast', () => {
    const low = planted(['dune', 'meadow', 'meadow', 'meadow', 'meadow'], [FIRST - 1]);
    const high = planted(['dune', 'meadow', 'meadow', 'meadow', 'meadow'], [FIRST]);
    for (const state of [low, high]) (state.slots[0] as GameState['slots'][number]).dry = 1;
    const wet = [0.5, 0.2, 0.1, 0.1, 0.1];
    tickDryness(low, wet, 15);
    tickDryness(high, wet, 15);
    expect(low.slots[0]?.dry).toBeCloseTo(1 - 15 / (TILES.dune.soakSeconds ?? 1), 10);
    expect(high.slots[0]?.dry).toBeCloseTo(1 - 15 / (2 * (TILES.dune.soakSeconds ?? 1)), 10);
  });

  it('Mirage: an even spread no longer soaks it', () => {
    const low = planted(['dune', 'meadow', 'meadow', 'meadow', 'meadow'], [SECOND - 1]);
    const high = planted(['dune', 'meadow', 'meadow', 'meadow', 'meadow'], [SECOND]);
    expect(slotWeights(high, false)[0]).toBeCloseTo(0.2, 10);
    advance(low, 30);
    advance(high, 30);
    expect(low.slots[0]?.dry).toBe(0);
    expect(high.slots[0]?.dry).toBeCloseTo(30 / (TILES.dune.drySeconds ?? 1), 6);
  });
});

describe('Pond perks', () => {
  it('Reeds: the tiles beside it can take more rain, and only those', () => {
    const add = tileRules(TILES.pond, FIRST).neighborComfortAdd ?? 0;
    expect(add).toBeGreaterThan(0);
    const low = planted(['village', 'pond', 'village', 'village', 'meadow'], [1, FIRST - 1]);
    const high = planted(['village', 'pond', 'village', 'village', 'meadow'], [1, FIRST]);
    const base = TILES.village.comfortShare ?? 0;
    expect(slotComfortShare(low, 0)).toBeCloseTo(base, 10);
    expect(slotComfortShare(high, 0)).toBeCloseTo(base + add, 10);
    expect(slotComfortShare(high, 2)).toBeCloseTo(base + add, 10);
    expect(slotComfortShare(high, 3)).toBeCloseTo(base, 10);
    // A Meadow has no limit to raise.
    expect(slotComfortShare(high, 4)).toBe(Infinity);
    const weights = [0.3, 0.1, 0.3, 0.2, 0.1];
    expect(computeIncome(high, 100, weights).slots[0]?.counted).toBeCloseTo(100 * (base + add), 10);
  });

  it('Mist: speeds up Condense as much as Evaporate, and the breakdown shows both', () => {
    const low = planted(['pond', 'meadow', 'meadow', 'meadow', 'meadow'], [SECOND - 1]);
    const high = planted(['pond', 'meadow', 'meadow', 'meadow', 'meadow'], [SECOND]);
    const plain = planted(['meadow', 'meadow', 'meadow', 'meadow', 'meadow']);
    const bonus = tileFlowBonus(TILES.pond, SECOND);
    expect(getRates(low, true).condense).toBe(getRates(plain, true).condense);
    expect(getRates(high, true).condense).toBeCloseTo(getRates(plain, true).condense * (1 + bonus), 10);
    expect(getRates(high, true).evaporate).toBeCloseTo(getRates(plain, true).evaporate * (1 + bonus), 10);
    expect(getRates(high, true).rain).toBe(getRates(plain, true).rain);
    for (const flow of ['evaporate', 'condense'] as const) {
      const factors = flowFactors(high, flow, true);
      expect(factors.find((entry) => entry.from === 'tiles')).toEqual({ from: 'tiles', tile: 'pond', mult: 1 + bonus, count: 1 });
      const product = factors.reduce((mult, entry) => mult * entry.mult, 1);
      expect(BALANCE.baseRates[flow] * product).toBeCloseTo(getRates(high, true)[flow], 10);
    }
  });
});

describe('a jar of top-level tiles', () => {
  it('pays the same for time away as for watching', () => {
    const build = (): GameState => {
      const state = planted(['village', 'pond', 'fern', 'meadow', 'dune'], [SECOND, SECOND, SECOND, SECOND, SECOND]);
      for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 8;
      [1, 1, 2, 3, 1].forEach((notch, i) => setPatternNotch(state, i, notch));
      state.stormShare = 0;
      state.bloom = 0;
      state.bloomThisJar = 0;
      const snap = steadySnapshot(state);
      state.water = { ...snap.steady.water, thunder: state.water.thunder };
      return state;
    };
    const played = build();
    const away = build();
    advance(played, 1800);
    applyOffline(away, 1800);
    expect(played.bloom).toBeGreaterThan(0);
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.01);
    expect(away.slots[4]?.dry).toBe(played.slots[4]?.dry);
  });
});
