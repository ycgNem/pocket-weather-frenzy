import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { BIOMES, FIRST_BIOME, slotOpensIn } from '../src/data/biomes';
import { BIOME_IDS, TILE_IDS, type TileId } from '../src/data/ids';
import { TILES, tilePoolMult, tileValue } from '../src/data/tiles';
import { deserialize, hydrate, serialize } from '../src/save/save';
import { totalWater } from '../src/sim/cycle';
import { computeIncome, flowFactors, getRates, gustBonus, slotRules, slotWeights, steadySnapshot } from '../src/sim/derive';
import { placeTile, slotUnlockCost, tileVisible, unlockSlot } from '../src/sim/economy';
import { applyOffline } from '../src/sim/offline';
import { bloomForCorks, sealJar } from '../src/sim/prestige';
import { advance } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { STAGE_GADGETS, jarOf, land, plant } from './jars';

const ISLAND = BIOMES.island;
const SEA = [0, 1, 2, 3, 4].filter((i) => !slotOpensIn(i, 'island'));

describe('the Island Jar: land and sea', () => {
  it('opens only its own slots, and nothing can buy the rest', () => {
    expect(SEA.length).toBeGreaterThan(0);
    const island = jarOf('island');
    island.slots.forEach((slot, i) => {
      if (!slotOpensIn(i, 'island')) expect(slot.unlocked, `slot ${i}`).toBe(false);
    });
    expect(island.slots.filter((slot) => slot.unlocked).length).toBe(ISLAND.slots?.length);
    expect(slotUnlockCost(island)).toBeNull();
    island.bloom = 1e30;
    for (const i of SEA) expect(unlockSlot(island, i), `slot ${i}`).toBe(false);
    // A Meadow Jar still sells its slots.
    const plain = jarOf(FIRST_BIOME);
    plain.bloom = 1e30;
    expect(slotUnlockCost(plain)).toBe(BALANCE.slots.unlockCosts[0]);
    expect(unlockSlot(plain, 0)).toBe(true);
  });

  it('every other kind of jar can open every slot', () => {
    for (const id of BIOME_IDS) {
      if (BIOMES[id].slots !== undefined) {
        expect(BIOMES[id].closedGround, id).toBeDefined();
        continue;
      }
      for (let i = 0; i < BALANCE.slots.count; i++) expect(slotOpensIn(i, id), `${id} ${i}`).toBe(true);
    }
  });

  it('the Workbench opens what can be opened and leaves the sea alone, and a kept layout stays on land', () => {
    const island = jarOf('island', ['seedPacket']);
    island.slots.forEach((slot, i) => expect(slot.unlocked, `slot ${i}`).toBe(slotOpensIn(i, 'island')));
    const meadow = plant(jarOf(FIRST_BIOME, ['seedPacket', 'heirloomSeeds']), ['fern', 'meadow', 'village', 'meadow', 'fern']);
    meadow.bloomThisJar = bloomForCorks(1);
    sealJar(meadow, 'island');
    expect(meadow.biome).toBe('island');
    meadow.slots.forEach((slot, i) => {
      expect(slot.unlocked, `slot ${i}`).toBe(slotOpensIn(i, 'island'));
      if (!slot.unlocked) expect(slot.tile, `slot ${i}`).toBe('dirt');
    });
    expect(meadow.slots[2]?.tile).toBe('village');
    // And back again: the next Meadow Jar has all five.
    meadow.bloomThisJar = bloomForCorks(1);
    sealJar(meadow, FIRST_BIOME);
    expect(meadow.slots.every((slot) => slot.unlocked)).toBe(true);
  });

  it('a save cannot open the sea', () => {
    const slots = [0, 1, 2, 3, 4].map(() => ({ unlocked: true, tile: 'meadow', level: 3, dry: 0 }));
    const loaded = hydrate({ biome: 'island', slots });
    loaded.slots.forEach((slot, i) => expect(slot.unlocked, `slot ${i}`).toBe(slotOpensIn(i, 'island')));
    expect(hydrate({ slots }).slots.every((slot) => slot.unlocked)).toBe(true);
  });

  it('rain on the sea earns nothing', () => {
    const state = land(jarOf('island'), ['meadow', 'meadow', 'meadow', 'meadow', 'meadow']);
    const income = computeIncome(state, 10, slotWeights(state, false));
    let weight = 0;
    for (const i of SEA) {
      expect(income.slots[i]?.base).toBe(0);
      expect(income.slots[i]?.rain).toBeGreaterThan(0);
      weight += income.slots[i]?.weight ?? 0;
    }
    expect(weight).toBeCloseTo(SEA.length / BALANCE.slots.count, 9);
  });
});

describe('the Island Jar: sea and wind', () => {
  it('Evaporate is slow, and the breakdown says why', () => {
    const plain = jarOf(FIRST_BIOME);
    const island = jarOf('island');
    const slow = ISLAND.flows?.evaporate ?? 1;
    expect(slow).toBeLessThan(1);
    expect(flowFactors(island, 'evaporate')).toContainEqual({ from: 'biome', id: 'island', mult: slow });
    const before = getRates(plain, true);
    const after = getRates(island, true);
    expect(after.evaporate).toBeCloseTo(before.evaporate * slow, 12);
    for (const flow of ['condense', 'rain', 'collect', 'transpire'] as const) expect(after[flow]).toBeCloseTo(before[flow], 12);
  });

  it('a Gust does twice as much, and drives Evaporate as it drives Condense', () => {
    const plain = jarOf(FIRST_BIOME);
    const island = jarOf('island');
    const times = ISLAND.gust ?? 1;
    expect(times).toBeGreaterThan(1);
    for (const flow of ['condense', 'rain'] as const) {
      expect(gustBonus(island, flow)).toBeCloseTo(gustBonus(plain, flow) * times, 12);
    }
    expect(gustBonus(plain, 'evaporate')).toBe(0);
    expect(gustBonus(island, 'evaporate')).toBeCloseTo(gustBonus(island, 'condense'), 12);
    expect(gustBonus(island, 'collect')).toBe(0);
    // In the wind the sea gives its water up: a full Gust more than makes up for the slow Evaporate.
    island.gust = 1;
    plain.gust = 1;
    expect(getRates(island).evaporate).toBeCloseTo(
      BALANCE.baseRates.evaporate * (ISLAND.flows?.evaporate ?? 1) * (1 + gustBonus(island, 'evaporate')),
      12,
    );
    expect(getRates(island).evaporate).toBeGreaterThan(getRates(plain).evaporate);
    expect(flowFactors(island, 'evaporate').some((factor) => factor.from === 'gust')).toBe(true);
  });

  it('what the Workbench and upgrades do for a Gust is doubled with the rest', () => {
    const plain = jarOf(FIRST_BIOME, ['tradeWinds']);
    const island = jarOf('island', ['tradeWinds']);
    expect(gustBonus(plain, 'collect')).toBeGreaterThan(0);
    expect(gustBonus(island, 'collect')).toBeCloseTo(gustBonus(plain, 'collect') * (ISLAND.gust ?? 1), 12);
    // Evaporate takes the better of the two, not both.
    expect(gustBonus(island, 'evaporate')).toBeCloseTo(gustBonus(island, 'condense'), 12);
  });

  it('Desk Fans hold the wind for it: each one never earns less, and five beat a Meadow sea', () => {
    for (const tiles of [
      ['dirt', 'meadow', 'meadow', 'meadow'],
      ['dirt', 'reef', 'reef', 'reef'],
      ['dirt', 'mangrove', 'reef', 'fern'],
    ] as TileId[][]) {
      const state = land(jarOf('island'), tiles, [1, 3, 10, 5]);
      for (const id of STAGE_GADGETS) state.gadgets[id] = 8;
      let last = steadySnapshot(state).income.total;
      for (let fans = 1; fans <= (5 as number); fans++) {
        state.gadgets.deskFan = fans;
        const now = steadySnapshot(state).income.total;
        expect(now, `${tiles.join(',')} fan ${fans}`).toBeGreaterThanOrEqual(last);
        last = now;
      }
    }
    const island = jarOf('island');
    const plain = jarOf(FIRST_BIOME);
    island.gadgets.deskFan = 5;
    plain.gadgets.deskFan = 5;
    expect(steadySnapshot(island).rates.evaporate).toBeGreaterThan(steadySnapshot(plain).rates.evaporate);
  });
});

describe('the Reef', () => {
  const rule = TILES.reef.fullPool ?? { bonus: 0, share: 1 };

  it('no tile earns less for a faster flow: the bonus for a full pool is never steeper than the pool', () => {
    for (const id of TILE_IDS) {
      const def = TILES[id];
      for (const rules of [def, ...(def.perks ?? []).map((perk) => perk.rules)]) {
        if (!rules.fullPool) continue;
        expect(rules.fullPool.share, id).toBeGreaterThan(0);
        expect(rules.fullPool.share, id).toBeLessThanOrEqual(1);
        expect(rules.fullPool.bonus, id).toBeLessThanOrEqual(rules.fullPool.share);
      }
      // A tile reads the pool one way or the other.
      expect(def.fullPool !== undefined && def.dryPool !== undefined, id).toBe(false);
    }
  });

  it('earns ×1 over a dry pool, more as it fills, and the slot says how much', () => {
    expect(tilePoolMult(TILES.reef, 0)).toBe(1);
    expect(tilePoolMult(TILES.reef, rule.share)).toBeCloseTo(1 + rule.bonus, 12);
    expect(tilePoolMult(TILES.reef, rule.share / 2)).toBeCloseTo(1 + rule.bonus / 2, 12);
    expect(tilePoolMult(TILES.reef, 2)).toBeCloseTo(1 + rule.bonus, 12);
    expect(tilePoolMult(TILES.meadow, 0.7)).toBe(1);
    const state = land(jarOf('island'), ['dirt', 'reef', 'meadow', 'dirt']);
    const weights = slotWeights(state, false);
    for (const pool of [0, 0.25, 0.6, 1]) {
      const income = computeIncome(state, 10, weights, 1, 0, pool);
      expect(income.slots[1]?.pool).toBeCloseTo(1 + rule.bonus * Math.min(1, pool / rule.share), 9);
      expect(income.slots[2]?.pool).toBe(1);
    }
  });

  it('the settled income reads the pool where the water settles, and the running jar gets there', () => {
    const state = land(jarOf('island'), ['dirt', 'reef', 'reef', 'meadow']);
    for (const id of STAGE_GADGETS) state.gadgets[id] = 6;
    state.water.pool += 200;
    const snap = steadySnapshot(state);
    const settled = snap.steady.water.pool / totalWater(state.water);
    expect(snap.income.slots[1]?.pool).toBeCloseTo(1 + rule.bonus * Math.min(1, settled / rule.share), 9);
    advance(state, 1800);
    expect(state.water.pool / totalWater(state.water)).toBeCloseTo(settled, 3);
  });

  it('is fed by the deep sea: the same jar keeps a fuller pool on an Island than in a Meadow', () => {
    const build = (biome: 'island' | 'meadow'): number => {
      const state = plant(jarOf(biome), ['reef']);
      for (const id of STAGE_GADGETS) state.gadgets[id] = 6;
      return steadySnapshot(state).income.slots[0]?.pool ?? 0;
    };
    expect(build('island')).toBeGreaterThan(build('meadow'));
  });

  it('speeding a flow up never earns less, nor does more wind, nor more water', () => {
    for (const biome of BIOME_IDS) {
      for (const owned of [[0, 0, 0, 0], [12, 1, 1, 1], [1, 12, 12, 12], [3, 9, 2, 14], [20, 20, 20, 0], [40, 2, 2, 2]]) {
        for (const fans of [0, 2, 5]) {
          const state = plant(jarOf(biome), ['reef', 'reef', 'reef', 'reef', 'reef'], [1, 5, 10, 1, 1]);
          STAGE_GADGETS.forEach((id, i) => (state.gadgets[id] = owned[i] ?? 0));
          state.gadgets.deskFan = fans;
          const label = `${biome} ${owned.join(',')} fans ${fans}`;
          const before = steadySnapshot(state).income.total;
          for (const id of STAGE_GADGETS) {
            state.gadgets[id] += 1;
            expect(steadySnapshot(state).income.total, `${label} +${id}`).toBeGreaterThanOrEqual(before);
            state.gadgets[id] -= 1;
          }
          if (fans < 5) {
            state.gadgets.deskFan += 1;
            expect(steadySnapshot(state).income.total, `${label} +fan`).toBeGreaterThanOrEqual(before);
            state.gadgets.deskFan -= 1;
          }
          state.water.pool += 50;
          expect(steadySnapshot(state).income.total, `${label} +water`).toBeGreaterThan(before);
        }
      }
    }
  });
});

describe('the Mangrove', () => {
  const share = TILES.mangrove.runoff ?? 0;

  it('takes in its share of the rain on the sea beside it and earns from it as its own', () => {
    const state = land(jarOf('island'), ['dirt', 'mangrove', 'meadow', 'mangrove', 'dirt']);
    const weights = slotWeights(state, false);
    const income = computeIncome(state, 10, weights);
    const sea = 10 * (weights[0] ?? 0);
    expect(share).toBeGreaterThan(0);
    expect(income.slots[1]?.runoff).toBeCloseTo(sea * share, 9);
    expect(income.slots[1]?.counted).toBeCloseTo((income.slots[1]?.rain ?? 0) + sea * share, 9);
    expect(income.slots[1]?.base).toBeCloseTo((income.slots[1]?.counted ?? 0) * tileValue(TILES.mangrove, 1), 9);
    // The sea says how much of its rain was taken, and the Meadow in the middle gets none of it.
    expect(income.slots[0]?.runoff).toBeCloseTo(sea * share, 9);
    expect(income.slots[0]?.base).toBe(0);
    expect(income.slots[2]?.runoff).toBe(0);
    expect(income.slots[2]?.counted).toBeCloseTo(income.slots[2]?.rain ?? 0, 9);
    // Inland it has nothing to take.
    const inland = land(jarOf('island'), ['dirt', 'meadow', 'mangrove', 'meadow', 'dirt']);
    expect(computeIncome(inland, 10, weights).slots[2]?.runoff).toBe(0);
  });

  it('Prop Roots takes all of it', () => {
    const state = land(jarOf('island'), ['dirt', 'mangrove', 'meadow', 'mangrove', 'dirt'], [1, 5, 1, 1, 1]);
    const weights = slotWeights(state, false);
    const income = computeIncome(state, 10, weights);
    const sea = 10 * (weights[0] ?? 0);
    expect(slotRules(state.slots[1] ?? state.slots[0]!).runoff).toBe(1);
    expect(income.slots[1]?.runoff).toBeCloseTo(sea, 9);
    expect(income.slots[3]?.runoff).toBeCloseTo(sea * share, 9);
  });

  it('two of them either side of the same closed ground split what they take, and never take it twice', () => {
    const state = plant(jarOf(FIRST_BIOME), ['mangrove', 'dirt', 'mangrove', 'meadow', 'meadow'], [5, 1, 5, 1, 1]);
    const middle = state.slots[1];
    if (middle) middle.unlocked = false;
    const weights = slotWeights(state, false);
    const income = computeIncome(state, 10, weights);
    const rain = income.slots[1]?.rain ?? 0;
    expect(income.slots[0]?.runoff).toBeCloseTo(rain / 2, 9);
    expect(income.slots[2]?.runoff).toBeCloseTo(rain / 2, 9);
    expect(income.slots[1]?.runoff).toBeCloseTo(rain, 9);
  });

  it('with every slot open there is no run-off', () => {
    const state = plant(jarOf(FIRST_BIOME), ['mangrove', 'mangrove', 'meadow', 'mangrove', 'mangrove']);
    const income = computeIncome(state, 10, slotWeights(state, false));
    for (const slot of income.slots) expect(slot.runoff).toBe(0);
  });

  it('speeds up Collect, and Sea Breeze adds Evaporate', () => {
    const young = land(jarOf('island'), ['dirt', 'mangrove', 'meadow', 'meadow', 'dirt']);
    const old = land(jarOf('island'), ['dirt', 'mangrove', 'meadow', 'meadow', 'dirt'], [1, 10, 1, 1, 1]);
    const from = (state: GameState, flow: 'collect' | 'evaporate'): boolean =>
      flowFactors(state, flow).some((factor) => factor.from === 'tiles' && factor.tile === 'mangrove' && factor.mult > 1);
    expect(from(young, 'collect')).toBe(true);
    expect(from(young, 'evaporate')).toBe(false);
    expect(from(old, 'collect')).toBe(true);
    expect(from(old, 'evaporate')).toBe(true);
  });

  it('grows on an Island and nowhere else, like the Reef', () => {
    const plain = jarOf(FIRST_BIOME);
    const island = jarOf('island');
    for (const state of [plain, island]) {
      state.bloom = 1e30;
      state.bloomThisJar = 1e9;
    }
    for (const tile of ISLAND.tiles) {
      expect(tileVisible(plain, tile), tile).toBe(false);
      expect(placeTile(plain, 2, tile), tile).toBe(false);
      expect(tileVisible(island, tile), tile).toBe(true);
    }
    expect(placeTile(island, 1, 'mangrove')).toBe(true);
    expect(placeTile(island, 2, 'reef')).toBe(true);
    for (const i of SEA) expect(placeTile(island, i, 'reef'), `slot ${i}`).toBe(false);
  });
});

describe('the Island Jar: time away and saves', () => {
  const build = (): GameState => {
    const state = land(jarOf('island'), ['dirt', 'mangrove', 'reef', 'mangrove', 'dirt'], [1, 6, 3, 2, 1]);
    for (const id of STAGE_GADGETS) state.gadgets[id] = 12;
    state.gadgets.deskFan = 2;
    state.water.pool += 900;
    state.bloom = 0;
    state.bloomThisJar = 1.5e12;
    advance(state, 900);
    state.bloom = 0;
    return state;
  };

  it('left alone it is paid what it would have earned running', () => {
    const played = build();
    const away = build();
    advance(played, 3600);
    applyOffline(away, 3600);
    expect(played.bloom).toBeGreaterThan(0);
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.01);
  });

  it('comes back from a save as it was', () => {
    const state = build();
    const loaded = deserialize(serialize(state, 1))?.state;
    expect(loaded).toEqual(state);
    expect(loaded?.biome).toBe('island');
  });
});
