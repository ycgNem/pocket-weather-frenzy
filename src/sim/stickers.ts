import { DESK_EVENT_IDS, GADGET_IDS, STICKER_IDS, TILE_IDS, type StickerId } from '../data/ids';
import { STICKERS, type StickerTest } from '../data/stickers';
import { fogLevel, lidGrade, ownWater, tileCount } from './derive';
import type { GameState } from './types';

/**
 * Stickers: things the account has done. Each one earned adds a little Bloom for good (the factor is in
 * `bloomFactors`). They are kept across seals and can never be lost.
 */

/** What a test may ask about that is not in the state itself: taken from the step that just ran. */
export interface StickerReading {
  /** Bloom per second right now. */
  income: number;
  /** Seconds one lap takes right now. */
  lapTime: number;
}

/** How far along a test is, as [now, needed]. For tests that count down, both are turned round. */
export function stickerProgress(state: GameState, test: StickerTest, reading: StickerReading): [number, number] {
  switch (test.kind) {
    case 'stat':
      return [state.stats[test.stat], test.atLeast];
    case 'bloomAllTime':
      return [state.bloomAllTime, test.atLeast];
    case 'bloomThisJar':
      return [state.bloomThisJar, test.atLeast];
    case 'income':
      return [reading.income, test.atLeast];
    case 'corksAllTime':
      return [state.corksAllTime, test.atLeast];
    case 'gadgetCount':
      return [Math.max(...GADGET_IDS.map((id) => state.gadgets[id])), test.atLeast];
    case 'gadgetTotal':
      return [GADGET_IDS.reduce((sum, id) => sum + state.gadgets[id], 0), test.atLeast];
    case 'lapUnder':
      // A lap that takes no time at all has not been measured yet.
      return reading.lapTime > 0 ? [1 / reading.lapTime, 1 / test.seconds] : [0, 1];
    case 'water':
      return [ownWater(state), test.atLeast];
    case 'planted':
      return [state.slots.filter((slot) => slot.unlocked && slot.tile !== 'dirt').length, test.atLeast];
    case 'tileLevel':
      return [state.slots.filter((slot) => slot.unlocked && slot.tile !== 'dirt' && slot.level >= test.level).length, test.slots];
    case 'tileKinds':
      return [TILE_IDS.filter((id) => id !== 'dirt' && tileCount(state, id) > 0).length, test.atLeast];
    case 'sameTile':
      return [Math.max(...TILE_IDS.filter((id) => id !== 'dirt').map((id) => tileCount(state, id))), test.atLeast];
    case 'fogLevel':
      return [fogLevel(state), test.atLeast];
    case 'effects':
      return [state.effects.length, test.atLeast];
    case 'eventKinds':
      return [DESK_EVENT_IDS.filter((id) => state.caught[id] > 0).length, test.atLeast];
    case 'shelfJars':
      return [state.shelf.length, test.atLeast];
    case 'lids':
      return [state.shelf.filter((jar) => lidGrade(jar.corks) >= test.grade).length, test.atLeast];
    case 'workbench':
      return [state.workbench.length, test.atLeast];
    case 'fastSeal': {
      const best = state.stats.fastestSeal;
      return best > 0 ? [1 / best, 1 / test.seconds] : [0, 1];
    }
  }
}

export function stickerMet(state: GameState, test: StickerTest, reading: StickerReading): boolean {
  const [now, needed] = stickerProgress(state, test, reading);
  return now >= needed;
}

export function hasSticker(state: GameState, id: StickerId): boolean {
  return state.stickers.includes(id);
}

/** Sticks every sticker whose test is now met and returns the new ones, in sheet order. */
export function checkStickers(state: GameState, reading: StickerReading): StickerId[] {
  if (state.stickers.length >= STICKER_IDS.length) return [];
  const earned: StickerId[] = [];
  for (const id of STICKER_IDS) {
    if (!hasSticker(state, id) && stickerMet(state, STICKERS[id].test, reading)) earned.push(id);
  }
  state.stickers.push(...earned);
  return earned;
}
