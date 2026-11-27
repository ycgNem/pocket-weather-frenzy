import { STICKER_IDS } from '../src/data/ids';
import type { GameState } from '../src/sim/types';

/**
 * Gives a test jar every sticker, so none can be earned part-way through a test and move the Bloom
 * multiplier under a comparison that is about something else. Tests about stickers do not use it.
 */
export function pinStickers(state: GameState): GameState {
  state.stickers = [...STICKER_IDS];
  return state;
}
