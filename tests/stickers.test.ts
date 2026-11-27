import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { DESK_EVENT_IDS, GADGET_IDS, STICKER_IDS, TILE_IDS, WORKBENCH_IDS, type DeskEventId, type TileId } from '../src/data/ids';
import { STICKERS, STICKER_BLOOM, STICKER_SETS, type StickerTest } from '../src/data/stickers';
import { TILES } from '../src/data/tiles';
import { deserialize, hydrate, serialize } from '../src/save/save';
import { totalWater } from '../src/sim/cycle';
import { catchDeskEvent } from '../src/sim/deskEvents';
import { bloomFactors, bloomMult } from '../src/sim/derive';
import { placeTile } from '../src/sim/economy';
import { applyOffline } from '../src/sim/offline';
import { sealJar } from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import { checkStickers, hasSticker, stickerMet, stickerProgress, type StickerReading } from '../src/sim/stickers';
import { releaseStorm, ripeAmount } from '../src/sim/storm';
import { advance } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';

const QUIET: StickerReading = { income: 0, lapTime: 60 };

function met(state: GameState, test: StickerTest, reading: StickerReading = QUIET): boolean {
  return stickerMet(state, test, reading);
}

function plant(state: GameState, tiles: readonly TileId[], level = 1): void {
  state.slots.forEach((slot, i) => {
    slot.unlocked = true;
    slot.tile = tiles[i] ?? 'dirt';
    slot.level = level;
  });
}

function give(state: GameState, id: DeskEventId): void {
  state.deskEvent = { id, expiresIn: 5 };
  catchDeskEvent(state);
}

function ripen(state: GameState): void {
  if (!state.upgrades.includes('stormGlass')) state.upgrades.push('stormGlass');
  state.water.pool += 400;
  const need = ripeAmount(state) * 1.2 - state.water.thunder;
  state.water.pool -= need;
  state.water.thunder += need;
  state.thunderCharge = 1;
}

describe('the sticker sheet', () => {
  it('has a row for every id, in sheet order, with nothing repeated', () => {
    expect(Object.keys(STICKERS)).toEqual([...STICKER_IDS]);
    expect(STICKER_IDS.length).toBeGreaterThanOrEqual(60);
    const names = STICKER_IDS.map((id) => STICKERS[id].name);
    expect(new Set(names).size).toBe(names.length);
    const tests = STICKER_IDS.map((id) => JSON.stringify(STICKERS[id].test));
    expect(new Set(tests).size).toBe(tests.length);
    for (const id of STICKER_IDS) {
      expect(STICKERS[id].how.endsWith('.'), id).toBe(true);
      expect(STICKER_SETS[STICKERS[id].set], id).toBeDefined();
    }
    // Each set is one run on the sheet, so it reads as pages.
    const order = STICKER_IDS.map((id) => STICKERS[id].set).filter((set, i, all) => set !== all[i - 1]);
    expect(new Set(order).size).toBe(order.length);
    // Some are hidden, but most of the sheet says what it wants.
    const hidden = STICKER_IDS.filter((id) => STICKERS[id].hidden).length;
    expect(hidden).toBeGreaterThanOrEqual(5);
    expect(hidden).toBeLessThanOrEqual(STICKER_IDS.length / 4);
  });

  it('asks for nothing the game cannot give', () => {
    const plants = TILE_IDS.filter((id) => id !== 'dirt');
    const slots = BALANCE.slots.count;
    for (const id of STICKER_IDS) {
      const test = STICKERS[id].test;
      switch (test.kind) {
        case 'planted':
        case 'sameTile':
          expect(test.atLeast, id).toBeLessThanOrEqual(slots);
          break;
        case 'tileLevel':
          expect(test.slots, id).toBeLessThanOrEqual(slots);
          expect(test.level, id).toBeLessThanOrEqual(Math.min(...plants.map((tile) => TILES[tile].maxLevel)));
          break;
        case 'tileKinds':
          expect(test.atLeast, id).toBeLessThanOrEqual(Math.min(slots, plants.length));
          break;
        case 'eventKinds':
          expect(test.atLeast, id).toBeLessThanOrEqual(DESK_EVENT_IDS.length);
          break;
        case 'workbench':
          expect(test.atLeast, id).toBeLessThanOrEqual(WORKBENCH_IDS.length);
          break;
        case 'shelfJars':
          expect(test.atLeast, id).toBeLessThanOrEqual(BALANCE.shelf.size);
          break;
        case 'lids':
          expect(test.atLeast, id).toBeLessThanOrEqual(BALANCE.shelf.size);
          expect(BALANCE.shelf.grades[test.grade], id).toBeDefined();
          break;
        case 'fogLevel':
          expect(test.atLeast, id).toBeLessThan(BALANCE.fog.maxShare);
          break;
        default:
          break;
      }
      const [now, needed] = stickerProgress(createGame(), test, QUIET);
      expect(Number.isFinite(now), id).toBe(true);
      expect(needed, id).toBeGreaterThan(0);
    }
  });

  it('starts empty, and a new jar has done none of it', () => {
    const state = createGame();
    expect(state.stickers).toEqual([]);
    expect(checkStickers(state, QUIET)).toEqual([]);
    expect(bloomFactors(state).some((factor) => factor.from === 'stickers')).toBe(false);
  });

  it('is looked over as the game runs: the first Bloom earns the first sticker', () => {
    const state = createGame();
    advance(state, 400);
    expect(state.bloomAllTime).toBeGreaterThan(100);
    expect(hasSticker(state, 'firstDrops')).toBe(true);
    expect(hasSticker(state, 'greenThumb')).toBe(false);
  });

  it('adds 1% Bloom a sticker, and says so in the breakdown', () => {
    const state = createGame();
    const before = bloomMult(state);
    state.stickers = STICKER_IDS.slice(0, 30);
    expect(STICKER_BLOOM).toBe(0.01);
    expect(bloomMult(state)).toBeCloseTo(before * 1.3, 10);
    const factor = bloomFactors(state).find((entry) => entry.from === 'stickers');
    expect(factor).toEqual({ from: 'stickers', mult: 1.3, count: 30 });
  });

  it('sticks each one once and keeps it', () => {
    const state = createGame();
    state.bloomAllTime = 2e5;
    const first = checkStickers(state, QUIET);
    expect(first).toEqual(['firstDrops', 'greenThumb']);
    expect(checkStickers(state, QUIET)).toEqual([]);
    // Nothing takes one back, even if what earned it is gone.
    state.bloomAllTime = 0;
    expect(checkStickers(state, QUIET)).toEqual([]);
    expect(state.stickers).toEqual(['firstDrops', 'greenThumb']);
  });
});

describe('what a sticker can ask for', () => {
  it('totals and counts on the account', () => {
    const state = createGame();
    expect(met(state, { kind: 'stat', stat: 'boltsCaught', atLeast: 1 })).toBe(false);
    state.stats.boltsCaught = 1;
    expect(met(state, { kind: 'stat', stat: 'boltsCaught', atLeast: 1 })).toBe(true);
    state.bloomThisJar = 5;
    state.corksAllTime = 9;
    expect(met(state, { kind: 'bloomThisJar', atLeast: 5 })).toBe(true);
    expect(met(state, { kind: 'corksAllTime', atLeast: 10 })).toBe(false);
    state.workbench = WORKBENCH_IDS.slice(0, 5);
    expect(met(state, { kind: 'workbench', atLeast: 5 })).toBe(true);
    expect(met(state, { kind: 'workbench', atLeast: 6 })).toBe(false);
  });

  it('gadgets, by the most of one kind and by all of them together', () => {
    const state = createGame();
    for (const id of GADGET_IDS) state.gadgets[id] = 0;
    state.gadgets.sunLens = 10;
    state.gadgets.dewCoil = 4;
    expect(met(state, { kind: 'gadgetCount', atLeast: 10 })).toBe(true);
    expect(met(state, { kind: 'gadgetCount', atLeast: 11 })).toBe(false);
    expect(met(state, { kind: 'gadgetTotal', atLeast: 14 })).toBe(true);
    expect(met(state, { kind: 'gadgetTotal', atLeast: 15 })).toBe(false);
  });

  it('what the step just measured: income and the lap', () => {
    const state = createGame();
    expect(met(state, { kind: 'income', atLeast: 1000 }, { income: 999, lapTime: 5 })).toBe(false);
    expect(met(state, { kind: 'income', atLeast: 1000 }, { income: 1000, lapTime: 5 })).toBe(true);
    expect(met(state, { kind: 'lapUnder', seconds: 2 }, { income: 0, lapTime: 2.5 })).toBe(false);
    expect(met(state, { kind: 'lapUnder', seconds: 2 }, { income: 0, lapTime: 1.9 })).toBe(true);
    // A lap nobody has measured is not a fast one.
    expect(met(state, { kind: 'lapUnder', seconds: 2 }, { income: 0, lapTime: 0 })).toBe(false);
  });

  it('the jar as it stands: its own water, its tiles, its fog, what is running', () => {
    const state = createGame();
    const own = totalWater(state.water);
    expect(met(state, { kind: 'water', atLeast: own + 1 })).toBe(false);
    // Steam on loan is not the jar's water.
    state.water.vapor += 500;
    state.steam = 500;
    expect(met(state, { kind: 'water', atLeast: own + 1 })).toBe(false);
    state.steam = 0;
    expect(met(state, { kind: 'water', atLeast: own + 1 })).toBe(true);

    plant(state, ['meadow', 'meadow', 'fern', 'village', 'dirt'], 5);
    expect(met(state, { kind: 'planted', atLeast: 4 })).toBe(true);
    expect(met(state, { kind: 'planted', atLeast: 5 })).toBe(false);
    expect(met(state, { kind: 'tileKinds', atLeast: 3 })).toBe(true);
    expect(met(state, { kind: 'tileKinds', atLeast: 4 })).toBe(false);
    expect(met(state, { kind: 'sameTile', atLeast: 2 })).toBe(true);
    expect(met(state, { kind: 'sameTile', atLeast: 3 })).toBe(false);
    expect(met(state, { kind: 'tileLevel', level: 5, slots: 4 })).toBe(true);
    expect(met(state, { kind: 'tileLevel', level: 5, slots: 5 })).toBe(false);
    expect(met(state, { kind: 'tileLevel', level: 6, slots: 1 })).toBe(false);
    // Bare dirt is not a tile, however many slots of it there are.
    plant(state, ['dirt', 'dirt', 'dirt', 'dirt', 'dirt'], 10);
    expect(met(state, { kind: 'sameTile', atLeast: 5 })).toBe(false);
    expect(met(state, { kind: 'tileLevel', level: 10, slots: 1 })).toBe(false);

    state.upgrades.push('coldSaucer');
    state.water.fog = totalWater(state.water) * 0.25;
    state.water.pool -= state.water.fog;
    state.fogSettle = 0.5;
    expect(met(state, { kind: 'fogLevel', atLeast: 0.1 })).toBe(true);
    expect(met(state, { kind: 'fogLevel', atLeast: 0.2 })).toBe(false);

    state.effects = [
      { id: 'sunbeam', remaining: 5 },
      { id: 'draft', remaining: 5 },
    ];
    expect(met(state, { kind: 'effects', atLeast: 2 })).toBe(true);
    expect(met(state, { kind: 'effects', atLeast: 3 })).toBe(false);
  });

  it('the Shelf: how many jars, and how many with a lid this good', () => {
    const state = createGame();
    const [bronze, silver, gold] = BALANCE.shelf.grades.map((grade) => grade.minCorks);
    state.shelf = [bronze ?? 0, silver ?? 0, silver ?? 0, gold ?? 0].map((corks) => ({
      bloom: 1,
      corks,
      seconds: 600,
      biome: 'meadow' as const,
    }));
    expect(met(state, { kind: 'shelfJars', atLeast: 4 })).toBe(true);
    expect(met(state, { kind: 'shelfJars', atLeast: 5 })).toBe(false);
    expect(met(state, { kind: 'lids', grade: 1, atLeast: 3 })).toBe(true);
    expect(met(state, { kind: 'lids', grade: 1, atLeast: 4 })).toBe(false);
    expect(met(state, { kind: 'lids', grade: 2, atLeast: 1 })).toBe(true);
    expect(met(state, { kind: 'lids', grade: 2, atLeast: 2 })).toBe(false);
  });
});

describe('what the game counts for the sheet', () => {
  it('each kind of desk event caught', () => {
    const state = createGame();
    state.upgrades.push('stormGlass');
    expect(met(state, { kind: 'eventKinds', atLeast: 1 })).toBe(false);
    give(state, 'sunbeam');
    give(state, 'sunbeam');
    give(state, 'moth');
    expect(state.caught.sunbeam).toBe(2);
    expect(state.caught.moth).toBe(1);
    expect(met(state, { kind: 'eventKinds', atLeast: 2 })).toBe(true);
    expect(met(state, { kind: 'eventKinds', atLeast: 3 })).toBe(false);
    for (const id of DESK_EVENT_IDS) give(state, id);
    expect(met(state, { kind: 'eventKinds', atLeast: DESK_EVENT_IDS.length })).toBe(true);
  });

  it('tiles planted, time away, and the quickest seal', () => {
    const state = createGame();
    state.bloom = 1e9;
    state.bloomThisJar = 1e9;
    const slot = state.slots.findIndex((entry) => entry.unlocked);
    expect(placeTile(state, slot, 'fern')).toBe(true);
    expect(placeTile(state, slot, 'fern')).toBe(false);
    expect(placeTile(state, slot, 'village')).toBe(true);
    expect(state.stats.tilesPlanted).toBe(2);

    applyOffline(state, 9 * 3600);
    expect(state.stats.timeAway).toBe(9 * 3600);
    // Nothing is stuck while away. The sheet is looked over in the first second back.
    expect(hasSticker(state, 'ranWithoutMe')).toBe(false);
    advance(state, 1.5);
    expect(hasSticker(state, 'ranWithoutMe')).toBe(true);

    expect(met(state, { kind: 'fastSeal', seconds: 300 })).toBe(false);
    state.jarTime = 900;
    expect(sealJar(state)).toBeGreaterThan(0);
    expect(state.stats.fastestSeal).toBe(900);
    expect(met(state, { kind: 'fastSeal', seconds: 300 })).toBe(false);
    state.bloomThisJar = 1e9;
    state.jarTime = 200;
    expect(sealJar(state)).toBeGreaterThan(0);
    expect(state.stats.fastestSeal).toBe(200);
    expect(met(state, { kind: 'fastSeal', seconds: 300 })).toBe(true);
    // A slower jar afterwards does not undo it.
    state.bloomThisJar = 1e9;
    state.jarTime = 5000;
    sealJar(state);
    expect(state.stats.fastestSeal).toBe(200);
  });

  it('Storms charged by the lamp and Storms over settled fog', () => {
    const plain = createGame();
    ripen(plain);
    expect(releaseStorm(plain)).toBe(true);
    expect(plain.stats.chargedStorms).toBe(0);
    expect(plain.stats.fogStorms).toBe(0);

    const charged = createGame();
    ripen(charged);
    give(charged, 'lamp');
    expect(releaseStorm(charged)).toBe(true);
    expect(charged.stats.chargedStorms).toBe(1);

    for (const settle of [0.9, 1]) {
      const misty = createGame();
      ripen(misty);
      misty.upgrades.push('coldSaucer');
      misty.water.fog = 100;
      misty.water.pool -= 100;
      misty.fogSettle = settle;
      expect(releaseStorm(misty)).toBe(true);
      expect(misty.stats.fogStorms, `settle ${settle}`).toBe(settle >= 1 ? 1 : 0);
    }
  });
});

describe('stickers and the rest of the account', () => {
  it('a seal keeps the stickers and everything they were counted from', () => {
    const state = createGame();
    state.stickers = ['firstDrops', 'sunshower'];
    give(state, 'draft');
    state.stats.tilesPlanted = 7;
    state.bloomThisJar = 1e9;
    expect(sealJar(state)).toBeGreaterThan(0);
    expect(state.stickers).toEqual(['firstDrops', 'sunshower']);
    expect(state.caught.draft).toBe(1);
    expect(state.stats.tilesPlanted).toBe(7);
    expect(bloomFactors(state).find((factor) => factor.from === 'stickers')?.mult).toBeCloseTo(1.02, 10);
  });

  it('loads a version 5 save with an empty sheet, then sticks what the account had already done', () => {
    const v5 = {
      v: 5,
      savedAt: 5,
      state: {
        bloomAllTime: 5e9,
        corksAllTime: 12,
        stats: { playTime: 4000, jarsSealed: 3, stormsReleased: 30, sunshowers: 1, boltsCaught: 120, deskEventsCaught: 9 },
      },
    };
    const state = deserialize(JSON.stringify(v5))?.state;
    if (!state) throw new Error('did not load');
    expect(state.stickers).toEqual([]);
    expect(state.caught).toEqual({ sunbeam: 0, draft: 0, moth: 0, kettle: 0, lamp: 0, cat: 0 });
    expect(state.stats.jarsSealed).toBe(3);
    expect(state.stats.timeAway).toBe(0);
    expect(state.stats.fastestSeal).toBe(0);
    advance(state, 1.5);
    for (const id of ['billionBloom', 'sealed', 'corked', 'stormChaser', 'sunshower', 'lightningHands', 'whatWasThat', 'anHour'] as const) {
      expect(hasSticker(state, id), id).toBe(true);
    }
    expect(hasSticker(state, 'quickHands')).toBe(false);
  });

  it('saves the sheet and the counts, and drops anything it does not know', () => {
    const state = createGame();
    state.stickers = ['sealed', 'firstDrops'];
    give(state, 'sunbeam');
    state.stats.fogStorms = 2;
    state.stats.fastestSeal = 321;
    const back = deserialize(serialize(state, 1))?.state;
    expect(back).toEqual(state);

    const odd = hydrate({ stickers: ['sealed', 'nonsense', 'sealed', 4], caught: { moth: 2.7, bogus: 9 }, stats: { tilesPlanted: 3 } });
    expect(odd.stickers).toEqual(['sealed']);
    expect(odd.caught.moth).toBe(2);
    expect(odd.caught.sunbeam).toBe(0);
    expect(Object.keys(odd.caught)).toEqual([...DESK_EVENT_IDS]);
    expect(odd.stats.tilesPlanted).toBe(3);
  });
});
