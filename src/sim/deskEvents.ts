import { BALANCE } from '../data/balance';
import { DESK_EVENTS } from '../data/deskEvents';
import { DESK_EVENT_IDS, RESERVOIRS, type DeskEventId, type ReservoirId } from '../data/ids';
import { totalWater } from './cycle';
import { hasFlag, steadySnapshot } from './derive';
import { earn, random } from './state';
import type { GameState } from './types';

/** Desk events: something catchable appears outside the jar every few minutes. */

function scheduleNext(state: GameState): void {
  const { minGap, maxGap } = BALANCE.deskEvents;
  state.nextDeskEventIn = minGap + random(state) * (maxGap - minGap);
}

/** Whether this event can turn up in the jar as it stands. */
export function deskEventAvailable(state: GameState, id: DeskEventId): boolean {
  const needs = DESK_EVENTS[id].requires;
  if (!needs) return true;
  if (needs.jarsSealed !== undefined && state.stats.jarsSealed < needs.jarsSealed) return false;
  if (needs.flag !== undefined && !hasFlag(state, needs.flag)) return false;
  return true;
}

/** The events that can turn up next. With three or more kinds on offer, the last one sits a turn out. */
export function deskEventPool(state: GameState): DeskEventId[] {
  const open = DESK_EVENT_IDS.filter((id) => deskEventAvailable(state, id));
  return open.length >= 3 ? open.filter((id) => id !== state.lastDeskEvent) : open;
}

const HELD: readonly ReservoirId[] = ['thunder', 'fog'];
const GOING_ROUND: readonly ReservoirId[] = RESERVOIRS.filter((id) => !HELD.includes(id));

/**
 * Takes back the water a Kettle lent. It comes evenly out of the water going round, so a thunderhead
 * that was ripe stays ripe and settled fog stays where it lies. The held clouds are only touched if
 * the rest of the jar cannot cover it.
 */
export function removeSteam(state: GameState): void {
  let left = Math.min(state.steam, totalWater(state.water));
  for (const group of [GOING_ROUND, HELD]) {
    const have = group.reduce((sum, id) => sum + state.water[id], 0);
    if (left <= 0 || have <= 0) continue;
    const take = Math.min(left, have);
    for (const id of group) state.water[id] *= (have - take) / have;
    left -= take;
  }
  state.steam = 0;
}

/** Whatever an effect has to undo when it stops, for any reason. */
function endEffect(state: GameState, id: DeskEventId): void {
  if (DESK_EVENTS[id].effect.kind === 'steam') removeSteam(state);
}

/** Stops every running effect at once. Leaving the game does this. */
export function clearEffects(state: GameState): void {
  for (const effect of state.effects) endEffect(state, effect.id);
  state.effects = [];
}

export function tickDeskEvents(state: GameState, dt: number): void {
  if (state.effects.length > 0) {
    for (const effect of state.effects) effect.remaining -= dt;
    for (const effect of state.effects) if (effect.remaining <= 0) endEffect(state, effect.id);
    state.effects = state.effects.filter((effect) => effect.remaining > 0);
  }

  if (state.deskEvent) {
    state.deskEvent.expiresIn -= dt;
    if (state.deskEvent.expiresIn <= 0) {
      state.deskEvent = null;
      state.stats.deskEventsMissed += 1;
      scheduleNext(state);
    }
    return;
  }

  state.nextDeskEventIn -= dt;
  if (state.nextDeskEventIn <= 0) {
    const pool = deskEventPool(state);
    const id = pool[Math.floor(random(state) * pool.length)] ?? 'sunbeam';
    state.deskEvent = { id, expiresIn: BALANCE.deskEvents.catchWindow };
    state.lastDeskEvent = id;
  }
}

/** Catches the event on the desk, if there is one, and starts its effect. */
export function catchDeskEvent(state: GameState): boolean {
  const pending = state.deskEvent;
  if (!pending) return false;
  const def = DESK_EVENTS[pending.id];
  const effect = def.effect;
  if (effect.kind === 'instantBloom') {
    earn(state, effect.seconds * steadySnapshot(state).income.total, 'desk');
  } else {
    if (effect.kind === 'steam') {
      // Topped up to its share of the jar's own water, so a second Kettle cannot pile steam on steam.
      const own = totalWater(state.water) - state.steam;
      const add = Math.max(0, effect.share * own - state.steam);
      state.water.vapor += add;
      state.steam += add;
    }
    // One that is already running starts its clock again. It never runs twice over.
    const running = state.effects.find((active) => active.id === pending.id);
    if (running) running.remaining = Math.max(running.remaining, def.duration);
    else state.effects.push({ id: pending.id, remaining: def.duration });
  }
  state.deskEvent = null;
  state.caught[pending.id] += 1;
  state.stats.deskEventsCaught += 1;
  scheduleNext(state);
  return true;
}
