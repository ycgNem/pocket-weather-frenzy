import { describe, expect, it } from 'vitest';
import { afterEach, beforeEach } from 'vitest';
import { deserialize, exportSave, hydrate, importSave, loadFromStorage, serialize, SAVE_VERSION } from '../src/save/save';
import { buyGadget, buyUpgrade, placeTile } from '../src/sim/economy';
import { BALANCE } from '../src/data/balance';
import { GADGETS } from '../src/data/gadgets';
import { TILES } from '../src/data/tiles';
import { WORKBENCH } from '../src/data/workbench';
import { totalWater } from '../src/sim/cycle';
import { jarCapacity } from '../src/sim/derive';
import { createGame } from '../src/sim/state';
import { advance } from '../src/sim/tick';

function played() {
  const state = createGame(42);
  state.bloom = 1e9;
  state.bloomThisJar = BALANCE.seal.bloomPerCork;
  for (let i = 0; i < 12; i++) buyGadget(state, 'sunLens');
  buyGadget(state, 'deskFan');
  buyUpgrade(state, 'lensPolish');
  placeTile(state, 1, 'fern');
  state.pattern[2] = 3;
  state.corks = 3;
  state.workbench = ['polishedGlass'];
  state.shelf = [{ bloom: 2e6, corks: 1, seconds: 900, biome: 'meadow' }];
  advance(state, 20);
  return state;
}

describe('saves', () => {
  it('round-trips a played game exactly', () => {
    const state = played();
    const loaded = deserialize(serialize(state, 1234));
    expect(loaded?.savedAt).toBe(1234);
    expect(loaded?.state).toEqual(state);
  });

  it('round-trips through export text', () => {
    const state = played();
    const text = exportSave(state, 99);
    expect(text).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(importSave(`  ${text}\n`)?.state).toEqual(state);
  });

  it('a reloaded game plays on identically', () => {
    const a = played();
    const b = deserialize(serialize(a, 0))?.state;
    if (!b) throw new Error('did not load');
    advance(a, 400);
    advance(b, 400);
    expect(b).toEqual(a);
  });

  it('rejects text that is not a save', () => {
    expect(deserialize('not json')).toBeNull();
    expect(deserialize('[]')).toBeNull();
    expect(deserialize('{"v":1}')).toBeNull();
    expect(importSave('%%%')).toBeNull();
  });

  it('fills in anything missing with new-game values', () => {
    const loaded = deserialize(JSON.stringify({ v: SAVE_VERSION, savedAt: 5, state: { bloom: 50 } }));
    const fresh = createGame();
    expect(loaded?.state.bloom).toBe(50);
    expect(loaded?.state.water).toEqual(fresh.water);
    expect(loaded?.state.slots).toEqual(fresh.slots);
    expect(loaded?.state.gadgets).toEqual(fresh.gadgets);
  });

  it('drops unknown content and repairs bad values', () => {
    const state = hydrate({
      bloom: -5,
      corks: 'lots',
      water: { pool: Number.NaN, vapor: 12 },
      gadgets: { sunLens: 3.7, flyingCar: 9 },
      upgrades: ['lensPolish', 'madeUp', 'lensPolish'],
      workbench: ['polishedGlass', 42],
      slots: [{ unlocked: true, tile: 'lava', level: -3 }, null],
      pattern: [9, -1, 'x'],
      effects: [{ id: 'sunbeam', remaining: 10 }, { id: 'meteor', remaining: 10 }],
      stormShare: 4,
      stats: { boltsCaught: 12, unknownStat: 1 },
    });
    const fresh = createGame();
    expect(state.bloom).toBe(0);
    expect(state.corks).toBe(0);
    expect(state.water.pool).toBe(fresh.water.pool);
    expect(state.water.vapor).toBe(12);
    expect(state.gadgets.sunLens).toBe(3);
    expect(Object.keys(state.gadgets)).toEqual(Object.keys(fresh.gadgets));
    expect(state.upgrades).toEqual(['lensPolish']);
    expect(state.workbench).toEqual(['polishedGlass']);
    expect(state.slots[0]).toEqual({ unlocked: true, tile: 'dirt', level: 1, dry: 0 });
    expect(state.pattern.slice(0, 3)).toEqual([3, 1, 1]);
    expect(state.effects).toEqual([{ id: 'sunbeam', remaining: 10 }]);
    expect(state.stormShare).toBe(1);
    expect(state.stats.boltsCaught).toBe(12);
    expect(Object.keys(state.stats)).toEqual(Object.keys(fresh.stats));
  });

  it('loads a version 1 save: refunds Workbench nodes that got cheaper and cuts the Shelf to size', () => {
    const shelf = [];
    for (let i = 0; i < BALANCE.shelf.size + 3; i++) shelf.push({ bloom: 1e6 * (i + 1), corks: i < 3 ? 1 : 4, seconds: 600 });
    const v1 = {
      v: 1,
      savedAt: 77,
      state: {
        bloom: 500,
        corks: 2,
        corksAllTime: 40,
        workbench: ['polishedGlass', 'copperRod', 'seedPacket'],
        shelf,
        stats: { jarsSealed: 15 },
      },
    };
    const loaded = deserialize(JSON.stringify(v1));
    if (!loaded) throw new Error('did not load');
    const state = loaded.state;
    // Copper Rod cost 12 and Seed Packet 16 in version 1.
    const refund = 12 - WORKBENCH.copperRod.cost + (16 - WORKBENCH.seedPacket.cost);
    expect(refund).toBeGreaterThan(0);
    expect(state.corks).toBe(2 + refund);
    expect(state.workbench).toEqual(['polishedGlass', 'copperRod', 'seedPacket']);
    expect(state.autoBuy).toBe(true);
    expect(state.stats.autoBought).toBe(0);
    expect(state.shelf.length).toBe(BALANCE.shelf.size);
    expect(state.shelf.every((jar) => jar.corks === 4)).toBe(true);
    // Saving it again writes the current version, and that loads back unchanged.
    const again = deserialize(serialize(state, 78));
    expect(again?.state).toEqual(state);
    expect(JSON.parse(serialize(state, 78)).v).toBe(SAVE_VERSION);
  });

  it('loads a version 2 save: every slot gets a dryness, and only drying ground keeps one', () => {
    const v2 = {
      v: 2,
      savedAt: 5,
      state: {
        upgrades: ['stormGlass'],
        slots: [
          { unlocked: true, tile: 'meadow', level: 3 },
          { unlocked: true, tile: 'fern', level: 2 },
          { unlocked: true, tile: 'village', level: 1 },
          { unlocked: false, tile: 'dirt', level: 1 },
          { unlocked: false, tile: 'dirt', level: 1 },
        ],
      },
    };
    const state = deserialize(JSON.stringify(v2))?.state;
    if (!state) throw new Error('did not load');
    expect(state.slots.map((slot) => slot.dry)).toEqual([0, 0, 0, 0, 0]);
    expect(state.slots[0]).toEqual({ unlocked: true, tile: 'meadow', level: 3, dry: 0 });
    // A current save keeps a Dune's dryness, within 0 to 1, and drops one from ground that cannot dry.
    const now = hydrate({
      upgrades: ['stormGlass'],
      slots: [
        { unlocked: true, tile: 'dune', level: 1, dry: 0.4 },
        { unlocked: true, tile: 'dune', level: 1, dry: 99 },
        { unlocked: true, tile: 'meadow', level: 1, dry: 0.7 },
      ],
    });
    expect(now.slots.slice(0, 3).map((slot) => slot.dry)).toEqual([0.4, 1, 0]);
    expect(deserialize(serialize(now, 1))?.state).toEqual(now);
  });

  it('loads a version 3 save: the jar gets a place for fog and starts with none', () => {
    const v3 = {
      v: 3,
      savedAt: 5,
      state: {
        water: { pool: 300, vapor: 100, cloud: 50, thunder: 0, soil: 40, canopy: 10 },
        upgrades: ['stormGlass'],
        bloomThisJar: 5e6,
      },
    };
    const state = deserialize(JSON.stringify(v3))?.state;
    if (!state) throw new Error('did not load');
    expect(state.water.fog).toBe(0);
    expect(totalWater(state.water)).toBeCloseTo(500, 9);
    expect(state.fogShare).toBe(BALANCE.fog.defaultShare);
    expect(state.fogSettle).toBe(0);
    // A current save keeps its fog, within limits, if the jar has the Cold Saucer.
    const water = { pool: 200, vapor: 100, cloud: 50, thunder: 0, fog: 100, soil: 40, canopy: 10 };
    const kept = hydrate({ water, upgrades: ['coldSaucer'], fogShare: 9, fogSettle: 0.4 });
    expect(kept.water.fog).toBe(100);
    expect(kept.fogShare).toBe(BALANCE.fog.maxShare);
    expect(kept.fogSettle).toBe(0.4);
    expect(deserialize(serialize(kept, 1))?.state).toEqual(kept);
    // Without it, fog water in the file goes back to the clouds instead of being stranded.
    const stranded = hydrate({ water });
    expect(stranded.water.fog).toBe(0);
    expect(stranded.water.cloud).toBe(150);
  });

  it('remembers that Standing Order was switched off', () => {
    const state = createGame();
    state.autoBuy = false;
    expect(deserialize(serialize(state, 1))?.state.autoBuy).toBe(false);
    expect(hydrate({}).autoBuy).toBe(true);
  });

  it('refuses a save from a newer version instead of throwing parts of it away', () => {
    const text = JSON.stringify({ v: SAVE_VERSION + 1, savedAt: 5, state: { bloom: 50 } });
    expect(deserialize(text)).toBeNull();
  });

  it('cannot be made to freeze or flood the game', () => {
    const state = hydrate({
      bloom: 1e308,
      bloomThisJar: Number.MAX_VALUE,
      water: { pool: 0, vapor: 0, cloud: 0, soil: 0, canopy: 0, thunder: 0 },
      gadgets: { deskFan: 500, lightningRod: 500 },
      slots: [null, { unlocked: true, tile: 'meadow', level: 9999 }],
      // No Storm Glass, so there can be no Storm.
      storm: { remaining: 1e9, mult: 1.7e308, sunshower: false, combo: 0, nextBoltIn: 0, boltValue: 1e300 },
    });
    const fresh = createGame();
    expect(state.storm).toBeNull();
    expect(state.water).toEqual(fresh.water);
    expect(state.gadgets.deskFan).toBe(GADGETS.deskFan.max);
    expect(state.slots[1]?.level).toBe(TILES.meadow.maxLevel);
    advance(state, 60);
    expect(Number.isFinite(state.bloom)).toBe(true);
    expect(Number.isFinite(state.bloomThisJar)).toBe(true);
  });

  it('keeps a saved Storm within the rules', () => {
    const state = hydrate({
      upgrades: ['stormGlass'],
      water: { pool: 1e9, vapor: 1e9, cloud: 1e9, soil: 1e9, canopy: 0, thunder: 1e9 },
      storm: { remaining: 1e9, mult: 1.7e308, sunshower: true, combo: 3, nextBoltIn: 99, boltValue: 1e300 },
    });
    expect(totalWater(state.water)).toBeCloseTo(jarCapacity(state), 6);
    expect(state.storm?.mult).toBe(BALANCE.storm.sunshowerMult);
    expect(state.storm?.remaining).toBe(BALANCE.storm.duration);
    expect(state.storm?.boltValue).toBeLessThan(1e12);
    advance(state, BALANCE.storm.duration + 5);
    expect(state.storm).toBeNull();
    expect(Number.isFinite(state.bloom)).toBe(true);
  });
});

describe('the save slot', () => {
  const SLOT = 'pocket-weather-frenzy:save';
  const ASIDE = 'pocket-weather-frenzy:save-unreadable';
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    (globalThis as { localStorage?: unknown }).localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    };
  });

  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it('loads a good save and sets nothing aside', () => {
    store.set(SLOT, serialize(played(), 5));
    expect(loadFromStorage()?.state.gadgets.sunLens).toBe(12);
    expect(store.has(ASIDE)).toBe(false);
  });

  it('is empty-handed, and sets nothing aside, when there is no save', () => {
    expect(loadFromStorage()).toBeNull();
    expect(store.has(ASIDE)).toBe(false);
  });

  it('sets aside a save it cannot read, so the next autosave does not destroy it', () => {
    for (const text of ['not a save', JSON.stringify({ v: SAVE_VERSION + 1, savedAt: 1, state: {} })]) {
      store.clear();
      store.set(SLOT, text);
      expect(loadFromStorage()).toBeNull();
      expect(store.get(ASIDE)).toBe(text);
    }
  });

  it('sets aside a save that makes the reader fall over', () => {
    const text = serialize(played(), 5);
    store.set(SLOT, text);
    const broken = (): never => {
      throw new Error('reader fell over');
    };
    expect(loadFromStorage(broken)).toBeNull();
    expect(store.get(ASIDE)).toBe(text);
  });
});
