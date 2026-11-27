import { BALANCE } from '../data/balance';
import { BIOMES } from '../data/biomes';
import { packTrend, slotRules } from './derive';
import type { GameState } from './types';

/** Things the ground does over time. Tiles themselves are bought and levelled in economy.ts. */

/**
 * Moves each tile's meter over `dt` seconds, by the share of the rain it is getting: a drying tile
 * toward dry or soaked, a storing tile toward full, or toward empty while a Storm is on. A tide that a
 * bolt brought in ebbs while the Storm lasts, and a snowpack builds or melts with the temperature. Every
 * change is a straight line with a stop at each end,
 * so one call with a long `dt` gives the same answer as many short ones: offline progress uses that.
 */
export function tickDryness(state: GameState, weights: readonly number[], dt: number): void {
  const drying = BIOMES[state.biome].drying ?? 1;
  state.slots.forEach((slot, i) => {
    const def = slotRules(slot);
    if (def.thawBonus !== undefined && slot.unlocked) {
      // Snow builds while it snows on cold ground, melts on warm ground, and otherwise lies as it is.
      const trend = packTrend(state, def);
      if (trend > 0) slot.dry = Math.min(1, slot.dry + dt / (def.packSeconds ?? 1));
      else if (trend < 0) slot.dry = Math.max(0, slot.dry - dt / (def.meltSeconds ?? 1));
      return;
    }
    if (def.strikeFill && slot.unlocked) {
      // The tide a bolt brings in ebbs away while the Storm lasts, and is gone when the Storm is.
      slot.dry = state.storm ? Math.max(def.strikeFloor ?? 0, slot.dry - dt / (def.ebbSeconds ?? 1)) : 0;
      return;
    }
    if (def.storeShare !== undefined && slot.unlocked) {
      // A store is spent by a Storm. In calm weather it fills while the tile is watered and otherwise keeps what it has.
      if (state.storm) slot.dry = Math.max(0, slot.dry - dt / (def.burstSeconds ?? 1));
      else if ((weights[i] ?? 0) >= def.storeShare) slot.dry = Math.min(1, slot.dry + dt / (def.storeSeconds ?? 1));
      return;
    }
    if (!slot.unlocked || def.dryShare === undefined) {
      slot.dry = 0;
      return;
    }
    if ((weights[i] ?? 0) <= def.dryShare) {
      slot.dry = Math.min(1, slot.dry + (dt * drying) / (def.drySeconds ?? 1));
    } else {
      slot.dry = Math.max(0, slot.dry - dt / (def.soakSeconds ?? 1));
    }
  });
}

/**
 * Fog settles while the air is calm and a Storm stirs it up. A straight line with a stop at the top,
 * so one long step equals many short ones.
 */
export function tickFog(state: GameState, dt: number): void {
  if (state.storm) state.fogSettle = 0;
  else state.fogSettle = Math.min(1, state.fogSettle + dt / BALANCE.fog.settleSeconds);
}
