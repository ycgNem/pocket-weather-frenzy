import { expect } from 'vitest';
import { BIOMES, slotOpensIn } from '../src/data/biomes';
import { BIOME_IDS, type BiomeId, type TileId } from '../src/data/ids';
import { bloomForCorks, sealJar } from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import type { GameState } from '../src/sim/types';
import { pinStickers } from './pin';

/** Jars of every kind for tests about biomes. */

/** A new jar of this kind on an account that has sealed enough jars to have it. */
export function jarOf(biome: BiomeId, workbench: GameState['workbench'] = []): GameState {
  const state = pinStickers(createGame(7));
  state.stats.jarsSealed = Math.max(...BIOME_IDS.map((id) => BIOMES[id].jarsSealed));
  state.workbench = [...workbench];
  state.bloomThisJar = bloomForCorks(1);
  expect(sealJar(state, biome)).toBe(1);
  state.nextDeskEventIn = 1e9;
  return state;
}

/** Every slot open and planted as given, with Bloom to spend. Opens ground the kind of jar keeps closed, too. */
export function plant(state: GameState, tiles: readonly TileId[], levels: readonly number[] = []): GameState {
  state.bloom = 1e30;
  state.slots.forEach((slot, i) => {
    slot.unlocked = true;
    slot.tile = tiles[i] ?? 'dirt';
    slot.level = levels[i] ?? 1;
    slot.dry = 0;
  });
  return state;
}

/**
 * Every slot this kind of jar can open, open and planted as given, with Bloom to spend. `tiles` is
 * read slot by slot across the whole jar, so the entries for closed ground are skipped.
 */
export function land(state: GameState, tiles: readonly TileId[], levels: readonly number[] = []): GameState {
  state.bloom = 1e30;
  state.slots.forEach((slot, i) => {
    slot.unlocked = slotOpensIn(i, state.biome);
    slot.tile = slot.unlocked ? (tiles[i] ?? 'dirt') : 'dirt';
    slot.level = slot.unlocked ? (levels[i] ?? 1) : 1;
    slot.dry = 0;
  });
  return state;
}

export const STAGE_GADGETS = ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const;
