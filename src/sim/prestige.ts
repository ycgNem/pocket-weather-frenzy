import { BALANCE } from '../data/balance';
import { BIOMES, slotOpensIn, tileGrowsIn } from '../data/biomes';
import { GADGETS } from '../data/gadgets';
import { BIOME_IDS, GADGET_IDS, RESERVOIRS, WORKBENCH_IDS, type BiomeId, type WorkbenchBranch, type WorkbenchId } from '../data/ids';
import { WORKBENCH, workbenchRequires } from '../data/workbench';
import { bloomForCorks, corksFor } from './corks';
import { totalWater } from './cycle';
import { biomeCapacity, capacityMult, hasWorkbench, hasWorkbenchEffect, workbenchEffects } from './derive';
import { createGame } from './state';
import type { GameState, ShelfJar } from './types';

/** Seal the Jar, Corks, the Workbench and the Shelf. */

export { bloomForCorks, corksFor };

export function corksOnSeal(state: GameState): number {
  return corksFor(state.bloomThisJar);
}

export function canSeal(state: GameState): boolean {
  return corksOnSeal(state) >= 1;
}

/** Bloom this jar needs in total to be worth one more Cork than it is now. */
export function bloomForNextCork(state: GameState): number {
  return bloomForCorks(corksOnSeal(state) + 1);
}

// ---- Biomes ----

/**
 * Whether a jar of this kind can be started. A biome opens after a number of jars have been sealed, and
 * `sealing` counts the jar being sealed right now, which is when the choice is made.
 */
export function biomeOpen(state: GameState, biome: BiomeId, sealing = false): boolean {
  return state.stats.jarsSealed + (sealing ? 1 : 0) >= BIOMES[biome].jarsSealed;
}

/** The kinds of jar on offer, in the picker's order. */
export function openBiomes(state: GameState, sealing = false): BiomeId[] {
  return BIOME_IDS.filter((id) => biomeOpen(state, id, sealing));
}

/** The next kind of jar that is still closed, or null when all are open. */
export function nextBiome(state: GameState, sealing = false): BiomeId | null {
  return BIOME_IDS.find((id) => !biomeOpen(state, id, sealing)) ?? null;
}

// ---- The Shelf ----

/** Which jar a full Shelf would give up first: fewest Corks, then least Bloom, then the oldest. */
function worstJar(shelf: readonly ShelfJar[]): number {
  let worst = 0;
  shelf.forEach((jar, i) => {
    const current = shelf[worst];
    if (!current) return;
    if (jar.corks < current.corks || (jar.corks === current.corks && jar.bloom < current.bloom)) worst = i;
  });
  return worst;
}

/** The Shelf after dropping its worst jars until it fits. Order is kept. */
export function keepBestJars(shelf: readonly ShelfJar[]): ShelfJar[] {
  const kept = [...shelf];
  while (kept.length > BALANCE.shelf.size) kept.splice(worstJar(kept), 1);
  return kept;
}

/** Whether a jar worth this much would stay on the Shelf if it were sealed now. */
export function wouldShelve(state: GameState, jar: ShelfJar): boolean {
  return keepBestJars([...state.shelf, jar]).includes(jar);
}

// ---- The Workbench ----

/**
 * Gives a jar everything the Workbench promises at the start. Safe to call any
 * number of times: it only ever raises things to their promised minimum.
 */
export function applyWorkbenchStart(state: GameState): void {
  for (const { effect } of workbenchEffects(state, 'startGadgets')) {
    for (const id of GADGET_IDS) {
      const wanted = effect.which === 'stage' ? GADGETS[id].effect.kind === 'stage' : effect.which === id;
      if (!wanted) continue;
      const most = GADGETS[id].max ?? Infinity;
      state.gadgets[id] = Math.max(state.gadgets[id], Math.min(most, effect.count));
    }
  }
  const promised = totalWater(BALANCE.startingWater) * capacityMult(state) * biomeCapacity(state);
  const short = promised - totalWater(state.water);
  if (short > 0) state.water.pool += short;
  for (const { effect } of workbenchEffects(state, 'startUpgrade')) {
    if (!state.upgrades.includes(effect.upgrade)) state.upgrades.push(effect.upgrade);
  }
  if (hasWorkbenchEffect(state, 'startSlots')) {
    // Every slot this kind of jar can open. Ground that is closed for good stays closed.
    state.slots.forEach((slot, i) => {
      if (slotOpensIn(i, state.biome)) slot.unlocked = true;
    });
  }
}

/**
 * Seals the current jar: banks its Corks, puts it on the Shelf and starts a
 * fresh jar in place. Returns the Corks earned, or 0 if the jar cannot be sealed.
 * `next` is the kind of jar to start: the same kind again unless told, and whenever `next` is not open yet.
 */
export function sealJar(state: GameState, next: BiomeId = state.biome): number {
  const corks = corksOnSeal(state);
  if (corks < 1) return 0;

  const fresh = createGame(state.rng);
  fresh.biome = biomeOpen(state, next, true) ? next : state.biome;
  // A smaller jar starts with less water in proportion, a bigger one with more.
  for (const id of RESERVOIRS) fresh.water[id] *= biomeCapacity(fresh);
  // Ground this kind of jar keeps closed for good is closed from the start.
  fresh.slots.forEach((slot, i) => {
    if (!slotOpensIn(i, fresh.biome)) slot.unlocked = false;
  });
  fresh.corks = state.corks + corks;
  fresh.corksAllTime = state.corksAllTime + corks;
  fresh.bloomAllTime = state.bloomAllTime;
  fresh.workbench = [...state.workbench];
  fresh.shelf = keepBestJars([
    ...state.shelf,
    { bloom: state.bloomThisJar, corks, seconds: state.jarTime, biome: state.biome },
  ]);
  const fastest = state.stats.fastestSeal > 0 ? Math.min(state.stats.fastestSeal, state.jarTime) : state.jarTime;
  fresh.stats = { ...state.stats, jarsSealed: state.stats.jarsSealed + 1, stormsThisJar: 0, fastestSeal: fastest };
  fresh.earnedAllTime = { ...state.earnedAllTime };
  fresh.caught = { ...state.caught };
  fresh.stickers = [...state.stickers];
  fresh.stormShare = state.stormShare;
  fresh.fogShare = state.fogShare;
  fresh.autoBuy = state.autoBuy;
  fresh.nextBoltId = state.nextBoltId;
  // Desk events keep their rhythm across jars instead of restarting the tutorial delay.
  fresh.nextDeskEventIn = Math.min(state.nextDeskEventIn, BALANCE.deskEvents.minGap);
  fresh.lastDeskEvent = state.lastDeskEvent;
  applyWorkbenchStart(fresh);
  if (hasWorkbenchEffect(fresh, 'keepLayout')) {
    // Slots are opened first, so a kept layout fills as much ground as the new jar starts with.
    fresh.slots.forEach((slot, i) => {
      const old = state.slots[i];
      // A tile that does not grow in the new kind of jar is left behind.
      if (slot.unlocked && old?.unlocked && tileGrowsIn(old.tile, fresh.biome)) slot.tile = old.tile;
    });
    fresh.pattern = [...state.pattern];
  }

  Object.assign(state, fresh);
  return corks;
}

export function workbenchVisible(state: GameState): boolean {
  return state.corksAllTime > 0;
}

/** Why a node cannot be bought right now, or null if it can. */
export function workbenchBlocked(state: GameState, id: WorkbenchId): 'owned' | 'locked' | 'cost' | null {
  if (hasWorkbench(state, id)) return 'owned';
  const needs = workbenchRequires(id);
  if (needs !== null && !hasWorkbench(state, needs)) return 'locked';
  if (state.corks < WORKBENCH[id].cost) return 'cost';
  return null;
}

export function buyWorkbench(state: GameState, id: WorkbenchId): boolean {
  if (workbenchBlocked(state, id) !== null) return false;
  state.corks -= WORKBENCH[id].cost;
  state.workbench.push(id);
  applyWorkbenchStart(state);
  return true;
}

/** A branch's nodes in the order they are bought. */
export function branchNodes(branch: WorkbenchBranch): WorkbenchId[] {
  return WORKBENCH_IDS.filter((id) => WORKBENCH[id].branch === branch);
}
