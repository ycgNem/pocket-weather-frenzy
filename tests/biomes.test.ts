import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { BIOMES, FIRST_BIOME, tileGrowsIn } from '../src/data/biomes';
import { BIOME_IDS, TILE_IDS, type BiomeId, type TileId } from '../src/data/ids';
import { TILES } from '../src/data/tiles';
import { deserialize, hydrate, serialize } from '../src/save/save';
import { totalWater } from '../src/sim/cycle';
import {
  bloomFactors,
  computeIncome,
  dropperSize,
  flowFactors,
  getRates,
  jarCapacity,
  jarFill,
  poolShare,
  slotRules,
  slotWeights,
  steadySnapshot,
} from '../src/sim/derive';
import { buyGadget, placeTile, tileVisible } from '../src/sim/economy';
import { tickDryness } from '../src/sim/land';
import { applyOffline } from '../src/sim/offline';
import { biomeOpen, bloomForCorks, nextBiome, openBiomes, sealJar } from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import { releaseStorm } from '../src/sim/storm';
import { advance } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { pinStickers } from './pin';

const DESERT = BIOMES.desert;

/** A new jar of this kind on an account that has sealed enough jars to have it. */
function jarOf(biome: BiomeId, workbench: GameState['workbench'] = []): GameState {
  const state = pinStickers(createGame(7));
  state.stats.jarsSealed = Math.max(...BIOME_IDS.map((id) => BIOMES[id].jarsSealed));
  state.workbench = [...workbench];
  state.bloomThisJar = bloomForCorks(1);
  expect(sealJar(state, biome)).toBe(1);
  state.nextDeskEventIn = 1e9;
  return state;
}

/** Every slot open and planted as given, with Bloom to spend. */
function plant(state: GameState, tiles: readonly TileId[], levels: readonly number[] = []): GameState {
  state.bloom = 1e30;
  state.slots.forEach((slot, i) => {
    slot.unlocked = true;
    slot.tile = tiles[i] ?? 'dirt';
    slot.level = levels[i] ?? 1;
    slot.dry = 0;
  });
  return state;
}

describe('biomes: the table', () => {
  it('the first kind of jar is the plain one, open from the start', () => {
    const first = BIOMES[FIRST_BIOME];
    expect(first.jarsSealed).toBe(0);
    expect(first.capacity).toBeUndefined();
    expect(first.bloom).toBeUndefined();
    expect(first.flows).toBeUndefined();
    expect(first.drying).toBeUndefined();
    expect(first.tiles).toEqual([]);
  });

  it('every other kind changes something, has tiles of its own and opens later than the one before', () => {
    let last = 0;
    for (const id of BIOME_IDS) {
      const def = BIOMES[id];
      for (const tile of def.tiles) {
        expect(TILE_IDS, `${id} ${tile}`).toContain(tile);
        expect(tileGrowsIn(tile, id), `${id} ${tile}`).toBe(true);
        expect(tileGrowsIn(tile, FIRST_BIOME), `${id} ${tile}`).toBe(id === FIRST_BIOME);
      }
      if (id === FIRST_BIOME) continue;
      expect(def.tiles.length, id).toBe(2);
      expect(def.jarsSealed, id).toBeGreaterThan(last);
      last = def.jarsSealed;
      const rules = [def.capacity, def.bloom, def.drying, def.gust, def.charge, def.stormLength, ...Object.values(def.flows ?? {})];
      if (def.heat !== undefined) rules.push(0);
      expect(rules.some((value) => value !== undefined && value !== 1), id).toBe(true);
    }
  });

  it('a tile with no home grows anywhere', () => {
    for (const id of BIOME_IDS) expect(tileGrowsIn('meadow', id)).toBe(true);
  });

  it('no tile earns less for a faster flow: the bonus for a dry pool never passes ×2', () => {
    for (const id of TILE_IDS) {
      const def = TILES[id];
      for (const rules of [def, ...(def.perks ?? []).map((perk) => perk.rules)]) {
        expect(rules.dryPool?.bonus ?? 0, id).toBeLessThanOrEqual(1);
        if (rules.dryPool) expect(rules.dryPool.share, id).toBeGreaterThan(0);
      }
    }
  });
});

describe('biomes: choosing a jar', () => {
  it('a new account has only the first kind, and is told which comes next', () => {
    const state = createGame();
    expect(state.biome).toBe(FIRST_BIOME);
    expect(openBiomes(state)).toEqual([FIRST_BIOME]);
    expect(nextBiome(state)).toBe('desert');
  });

  it('a kind opens once enough jars are sealed, and the jar being sealed counts', () => {
    const state = createGame();
    state.stats.jarsSealed = DESERT.jarsSealed - 1;
    expect(biomeOpen(state, 'desert')).toBe(false);
    expect(biomeOpen(state, 'desert', true)).toBe(true);
    expect(openBiomes(state, true)).toContain('desert');
    state.stats.jarsSealed = DESERT.jarsSealed;
    expect(biomeOpen(state, 'desert')).toBe(true);
  });

  it('sealing starts the kind asked for, or the same kind again when it is not open or none is named', () => {
    const early = createGame();
    early.bloomThisJar = bloomForCorks(1);
    expect(sealJar(early, 'desert')).toBe(1);
    expect(early.biome).toBe(FIRST_BIOME);

    const state = jarOf('desert');
    expect(state.biome).toBe('desert');
    // The jar that was sealed is remembered as what it was, not as what replaced it.
    expect(state.shelf.at(-1)?.biome).toBe(FIRST_BIOME);
    state.bloomThisJar = bloomForCorks(2);
    sealJar(state);
    expect(state.biome).toBe('desert');
    expect(state.shelf.at(-1)?.biome).toBe('desert');
    state.bloomThisJar = bloomForCorks(1);
    sealJar(state, FIRST_BIOME);
    expect(state.biome).toBe(FIRST_BIOME);
  });

  it('a jar that cannot be sealed does not change kind', () => {
    const state = jarOf('desert');
    expect(sealJar(state, FIRST_BIOME)).toBe(0);
    expect(state.biome).toBe('desert');
  });
});

describe('the Desert Jar', () => {
  it('is a quarter of the size and starts with a quarter of the water, Workbench included', () => {
    const start = totalWater(BALANCE.startingWater);
    const plain = jarOf(FIRST_BIOME);
    const desert = jarOf('desert');
    expect(jarCapacity(desert)).toBeCloseTo(jarCapacity(plain) * (DESERT.capacity ?? 1), 9);
    expect(totalWater(desert.water)).toBeCloseTo(start * (DESERT.capacity ?? 1), 9);
    const bigPlain = jarOf(FIRST_BIOME, ['biggerJar1']);
    const bigDesert = jarOf('desert', ['biggerJar1']);
    expect(jarCapacity(bigDesert)).toBeCloseTo(jarCapacity(bigPlain) * (DESERT.capacity ?? 1), 9);
    expect(totalWater(bigDesert.water)).toBeCloseTo(totalWater(bigPlain.water) * (DESERT.capacity ?? 1), 9);
    expect(totalWater(bigDesert.water)).toBeGreaterThan(totalWater(desert.water));
  });

  it('takes smaller drops, so it fills at the pace any jar does', () => {
    const plain = jarOf(FIRST_BIOME);
    const desert = jarOf('desert');
    expect(dropperSize(desert)).toBeCloseTo(dropperSize(plain) * (DESERT.capacity ?? 1), 9);
    for (const state of [plain, desert]) {
      state.bloom = 1e9;
      for (let i = 0; i < 10; i++) buyGadget(state, 'dropper');
    }
    expect(jarFill(desert)).toBeCloseTo(jarFill(plain), 9);
  });

  it('multiplies Bloom and slows Collect, and both are in the breakdowns', () => {
    const plain = jarOf(FIRST_BIOME);
    const desert = jarOf('desert');
    expect(bloomFactors(plain).some((factor) => factor.from === 'biome')).toBe(false);
    expect(bloomFactors(desert)).toContainEqual({ from: 'biome', id: 'desert', mult: DESERT.bloom });
    expect(flowFactors(desert, 'collect')).toContainEqual({ from: 'biome', id: 'desert', mult: DESERT.flows?.collect });
    const before = getRates(plain, true);
    const after = getRates(desert, true);
    expect(after.collect).toBeCloseTo(before.collect * (DESERT.flows?.collect ?? 1), 12);
    for (const flow of ['evaporate', 'condense', 'rain', 'transpire'] as const) expect(after[flow]).toBeCloseTo(before[flow], 12);
  });

  it('dries ground twice as fast and soaks it no faster, and one long step equals many short', () => {
    const dry = [0.05, 0.05, 0.8, 0.05, 0.05];
    const wet = [0.3, 0.3, 0.3, 0.05, 0.05];
    const plain = plant(jarOf(FIRST_BIOME), ['dune']);
    const desert = plant(jarOf('desert'), ['dune']);
    const seconds = (TILES.dune.drySeconds ?? 0) / 4;
    tickDryness(plain, dry, seconds);
    tickDryness(desert, dry, seconds);
    expect(plain.slots[0]?.dry).toBeCloseTo(0.25, 9);
    expect(desert.slots[0]?.dry).toBeCloseTo(0.25 * (DESERT.drying ?? 1), 9);
    const stepped = plant(jarOf('desert'), ['dune']);
    for (let i = 0; i < 100; i++) tickDryness(stepped, dry, seconds / 100);
    expect(stepped.slots[0]?.dry).toBeCloseTo(desert.slots[0]?.dry ?? 0, 9);
    // Soaking takes as long as anywhere.
    for (const state of [plain, desert]) {
      const slot = state.slots[0];
      if (slot) slot.dry = 1;
      tickDryness(state, wet, (TILES.dune.soakSeconds ?? 0) / 2);
    }
    expect(desert.slots[0]?.dry).toBeCloseTo(plain.slots[0]?.dry ?? 0, 9);
  });

  it('grows Mesas and Cacti, which no Meadow Jar can plant', () => {
    const plain = jarOf(FIRST_BIOME);
    const desert = jarOf('desert');
    for (const state of [plain, desert]) {
      state.bloom = 1e30;
      state.bloomThisJar = 1e9;
    }
    for (const tile of DESERT.tiles) {
      expect(tileVisible(plain, tile), tile).toBe(false);
      expect(placeTile(plain, 2, tile), tile).toBe(false);
      expect(tileVisible(desert, tile), tile).toBe(true);
    }
    expect(placeTile(desert, 1, 'mesa')).toBe(true);
    expect(placeTile(desert, 2, 'cactus')).toBe(true);
    // They need meeting first, like any tile.
    const fresh = jarOf('desert');
    expect(tileVisible(fresh, 'cactus')).toBe(false);
  });

  it('a kept layout leaves behind what the next kind of jar cannot grow', () => {
    const state = plant(jarOf('desert', ['heirloomSeeds']), ['mesa', 'meadow', 'cactus', 'fern', 'mesa']);
    state.bloomThisJar = bloomForCorks(1);
    sealJar(state, FIRST_BIOME);
    const kept = state.slots.filter((slot) => slot.unlocked).map((slot) => slot.tile);
    expect(kept).not.toContain('mesa');
    expect(kept).not.toContain('cactus');
    expect(kept).toContain('meadow');
    expect(kept).toContain('fern');
    // Sealed into the same kind, everything comes along.
    const again = plant(jarOf('desert', ['heirloomSeeds']), ['mesa', 'mesa', 'cactus']);
    again.bloomThisJar = bloomForCorks(1);
    sealJar(again);
    expect(again.slots.filter((slot) => slot.unlocked).map((slot) => slot.tile)).toContain('mesa');
  });

  it('a tile of another kind of jar that is already planted can still be seen in the list', () => {
    const state = plant(jarOf(FIRST_BIOME), ['mesa']);
    expect(tileVisible(state, 'mesa')).toBe(true);
  });
});

describe('the Mesa', () => {
  const rule = TILES.mesa.dryPool ?? { bonus: 0, share: 1 };

  it('earns ×2 over a dry pool, ×1 once the pool holds its share of the water, and the slot says which', () => {
    const state = plant(jarOf('desert'), ['mesa', 'meadow']);
    const weights = slotWeights(state, false);
    for (const pool of [0, rule.share / 2, rule.share, 0.9]) {
      const income = computeIncome(state, 10, weights, 1, 0, pool);
      expect(income.slots[0]?.pool).toBeCloseTo(1 + rule.bonus * Math.max(0, 1 - pool / rule.share), 9);
      expect(income.slots[1]?.pool).toBe(1);
    }
    // Left to itself it reads the pool as it stands.
    state.water = { pool: 30, vapor: 30, cloud: 20, thunder: 0, fog: 0, soil: 20, canopy: 0 };
    expect(poolShare(state)).toBeCloseTo(0.3, 9);
    expect(computeIncome(state, 10, weights).slots[0]?.pool).toBeCloseTo(1 + rule.bonus * (1 - 0.3 / rule.share), 9);
  });

  it('the settled income reads the pool where the water settles, and the running jar gets there', () => {
    const state = plant(jarOf('desert'), ['mesa', 'mesa', 'meadow']);
    for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 6;
    state.water.pool += 200;
    const snap = steadySnapshot(state);
    const settled = snap.steady.water.pool / totalWater(state.water);
    expect(snap.income.slots[0]?.pool).toBeCloseTo(1 + rule.bonus * Math.max(0, 1 - settled / rule.share), 9);
    advance(state, 900);
    expect(poolShare(state)).toBeCloseTo(settled, 3);
  });

  it('is fed by the thirsty sand: the same jar in a Desert keeps a drier pool than in a Meadow', () => {
    const build = (biome: BiomeId): number => {
      const state = plant(jarOf(biome), ['mesa']);
      for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 6;
      return steadySnapshot(state).income.slots[0]?.pool ?? 0;
    };
    expect(build('desert')).toBeGreaterThan(build(FIRST_BIOME));
  });

  it('speeding a flow up never earns less, and nor does more water', () => {
    const stages = ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const;
    for (const biome of BIOME_IDS) {
      for (const owned of [[0, 0, 0, 0], [12, 1, 1, 1], [1, 12, 12, 12], [3, 9, 2, 14], [20, 20, 20, 0]]) {
        const state = plant(jarOf(biome), ['mesa', 'mesa', 'mesa', 'mesa', 'mesa'], [1, 5, 10, 1, 1]);
        stages.forEach((id, i) => (state.gadgets[id] = owned[i] ?? 0));
        const before = steadySnapshot(state).income.total;
        for (const id of stages) {
          state.gadgets[id] += 1;
          expect(steadySnapshot(state).income.total, `${biome} ${owned.join(',')} +${id}`).toBeGreaterThanOrEqual(before);
          state.gadgets[id] -= 1;
        }
        state.water.pool += 50;
        expect(steadySnapshot(state).income.total, `${biome} ${owned.join(',')} +water`).toBeGreaterThan(before);
      }
    }
  });
});

describe('the Cactus', () => {
  const cactus = TILES.cactus;
  const fill = cactus.storeSeconds ?? 0;
  const burst = cactus.burstSeconds ?? 0;
  const WATERED = [0.5, 0.2, 0.1, 0.1, 0.1];
  const PARCHED = [0.1, 0.3, 0.2, 0.2, 0.2];

  it('a tile dries or stores, never both, and has every number its rule needs', () => {
    for (const id of TILE_IDS) {
      const def = TILES[id];
      expect(def.dryShare !== undefined && def.storeShare !== undefined, id).toBe(false);
      if (def.storeShare === undefined) continue;
      expect(def.storeSeconds, id).toBeGreaterThan(0);
      expect(def.burstSeconds, id).toBeGreaterThan(0);
      expect(def.stormBonus, id).toBeGreaterThan(0);
    }
  });

  it('fills its store in calm weather while it is watered, and keeps it when it is not', () => {
    const state = plant(jarOf('desert'), ['cactus', 'meadow']);
    tickDryness(state, WATERED, fill / 2);
    expect(state.slots[0]?.dry).toBeCloseTo(0.5, 9);
    tickDryness(state, PARCHED, fill * 10);
    expect(state.slots[0]?.dry).toBeCloseTo(0.5, 9);
    tickDryness(state, WATERED, fill * 10);
    expect(state.slots[0]?.dry).toBe(1);
    // The Meadow beside it has no meter.
    expect(state.slots[1]?.dry).toBe(0);
    // Dry ground dries faster in a Desert. A store does not fill faster.
    const plain = plant(jarOf(FIRST_BIOME), ['cactus']);
    tickDryness(plain, WATERED, fill / 2);
    expect(plain.slots[0]?.dry).toBeCloseTo(0.5, 9);
  });

  it('one long step equals many short ones', () => {
    const long = plant(jarOf('desert'), ['cactus']);
    const short = plant(jarOf('desert'), ['cactus']);
    tickDryness(long, WATERED, fill * 0.7);
    for (let i = 0; i < 70; i++) tickDryness(short, WATERED, fill / 100);
    expect(short.slots[0]?.dry).toBeCloseTo(long.slots[0]?.dry ?? 0, 9);
  });

  it('a Storm pays for the store and spends it, however the rain falls', () => {
    const state = plant(jarOf('desert'), ['cactus', 'meadow']);
    state.gadgets.deskFan = 1;
    state.upgrades.push('stormGlass');
    const slot = state.slots[0];
    if (!slot) throw new Error('no slot');
    slot.dry = 1;
    const weights = slotWeights(state, false);
    const calm = computeIncome(state, 10, weights);
    expect(calm.slots[0]?.stormBonus).toBe(1);
    const storm = computeIncome(state, 10, weights, BALANCE.storm.bloomMult);
    expect(storm.slots[0]?.stormBonus).toBeCloseTo(1 + (cactus.stormBonus ?? 0), 9);
    expect(storm.slots[1]?.stormBonus).toBe(1);
    slot.dry = 0.5;
    expect(computeIncome(state, 10, weights, BALANCE.storm.bloomMult).slots[0]?.stormBonus).toBeCloseTo(
      1 + (cactus.stormBonus ?? 0) / 2,
      9,
    );
    // A real Storm: the store runs down in a straight line and is gone when its seconds are up.
    slot.dry = 1;
    const total = totalWater(state.water);
    state.water.thunder = total * 0.6;
    state.water.pool = Math.max(0, state.water.pool - total * 0.6);
    state.thunderCharge = 1;
    expect(releaseStorm(state)).toBe(true);
    for (const parched of [PARCHED, WATERED]) {
      slot.dry = 1;
      tickDryness(state, parched, burst / 4);
      expect(slot.dry).toBeCloseTo(0.75, 9);
      tickDryness(state, parched, burst);
      expect(slot.dry).toBe(0);
    }
  });

  it('its store stays out of the settled income', () => {
    const state = plant(jarOf('desert'), ['cactus', 'meadow']);
    const empty = steadySnapshot(state).income.total;
    const slot = state.slots[0];
    if (slot) slot.dry = 1;
    expect(steadySnapshot(state).income.total).toBe(empty);
  });

  it('Deep Taproot fills the store on an even spread, and Long Flowering makes it last', () => {
    const even = [0.2, 0.2, 0.2, 0.2, 0.2];
    const young = plant(jarOf('desert'), ['cactus']);
    const old = plant(jarOf('desert'), ['cactus'], [5]);
    tickDryness(young, even, fill);
    tickDryness(old, even, fill);
    expect(young.slots[0]?.dry).toBe(0);
    expect(old.slots[0]?.dry).toBe(1);
    expect(slotRules(plant(jarOf('desert'), ['cactus'], [10]).slots[0] ?? old.slots[0]!).burstSeconds).toBeGreaterThan(burst);
  });

  it('a saved store comes back, and a tile with no meter cannot be given one', () => {
    const state = plant(jarOf('desert'), ['cactus', 'meadow']);
    const [first, second] = state.slots;
    if (first) first.dry = 0.6;
    if (second) second.dry = 0.6;
    const loaded = hydrate(JSON.parse(JSON.stringify(state)));
    expect(loaded.slots[0]?.dry).toBe(0.6);
    expect(loaded.slots[1]?.dry).toBe(0);
  });
});

describe('biomes: time away and saves', () => {
  it('a Desert Jar left alone is paid what it would have earned running', () => {
    const build = (): GameState => {
      const state = plant(jarOf('desert'), ['mesa', 'cactus', 'meadow', 'mesa', 'fern'], [3, 2, 1, 6, 1]);
      for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 12;
      state.gadgets.deskFan = 1;
      state.water.pool += 250;
      state.bloom = 0;
      state.bloomThisJar = 1.5e12;
      advance(state, 600);
      state.bloom = 0;
      return state;
    };
    const played = build();
    const away = build();
    advance(played, 3600);
    applyOffline(away, 3600);
    expect(played.bloom).toBeGreaterThan(0);
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.01);
  });

  it('loads a version 7 save: the jar on the desk and every jar on the Shelf were Meadow Jars', () => {
    const v7 = {
      v: 7,
      savedAt: 7,
      state: {
        bloomThisJar: 4e6,
        corks: 2,
        shelf: [
          { bloom: 2e6, corks: 1, seconds: 900 },
          { bloom: 9e6, corks: 3, seconds: 1200 },
        ],
        stats: { jarsSealed: 2 },
      },
    };
    const state = deserialize(JSON.stringify(v7))?.state;
    if (!state) throw new Error('did not load');
    expect(state.biome).toBe(FIRST_BIOME);
    expect(state.shelf).toEqual([
      { bloom: 2e6, corks: 1, seconds: 900, biome: FIRST_BIOME },
      { bloom: 9e6, corks: 3, seconds: 1200, biome: FIRST_BIOME },
    ]);
    expect(state.corks).toBe(2);
  });

  it('a Desert Jar comes back from a save as it was', () => {
    const state = plant(jarOf('desert'), ['mesa', 'cactus', 'meadow']);
    state.bloom = 5000;
    state.bloomThisJar = bloomForCorks(1);
    sealJar(state);
    plant(state, ['mesa', 'cactus', 'meadow']);
    state.bloom = 5000;
    advance(state, 30);
    const loaded = deserialize(serialize(state, 1))?.state;
    expect(loaded).toEqual(state);
    expect(loaded?.shelf.map((jar) => jar.biome)).toEqual([FIRST_BIOME, 'desert']);
  });

  it('a save cannot name a kind of jar that does not exist, or hold more than its kind of jar can', () => {
    expect(hydrate({ biome: 'moon' }).biome).toBe(FIRST_BIOME);
    expect(hydrate({ shelf: [{ bloom: 1, corks: 1, seconds: 1, biome: 'moon' }] }).shelf[0]?.biome).toBe(FIRST_BIOME);
    const water = { pool: 1500, vapor: 100, cloud: 100, thunder: 0, fog: 0, soil: 100, canopy: 0 };
    const desert = hydrate({ biome: 'desert', water });
    expect(desert.biome).toBe('desert');
    expect(totalWater(desert.water)).toBeCloseTo(BALANCE.jarCapacity * (DESERT.capacity ?? 1), 6);
    expect(totalWater(hydrate({ water }).water)).toBeCloseTo(1800, 6);
  });
});
