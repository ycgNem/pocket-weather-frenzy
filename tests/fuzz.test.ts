import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { DESK_EVENT_IDS, GADGET_IDS, TILE_IDS, UPGRADE_IDS, WORKBENCH_IDS } from '../src/data/ids';
import { totalWater } from '../src/sim/cycle';
import { jarCapacity, steadySnapshot } from '../src/sim/derive';
import { catchDeskEvent } from '../src/sim/deskEvents';
import {
  buyGadget,
  buyGadgets,
  buyUpgrade,
  levelTile,
  placeTile,
  setAutoBuy,
  setFogShare,
  setPatternNotch,
  setStormShare,
  unlockSlot,
} from '../src/sim/economy';
import { applyOffline } from '../src/sim/offline';
import { buyWorkbench, sealJar, workbenchBlocked } from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import { releaseStorm } from '../src/sim/storm';
import { advance, setFocus } from '../src/sim/tick';

/** A small seeded generator, so a failure can be replayed from its seed. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('a player pressing things at random', () => {
  it('never reaches a jar that earns nothing, loses water or breaks its numbers', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const roll = dice(seed);
      const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)] as T;
      const state = createGame(seed);
      // Enough Bloom that most buttons work, so the walk reaches odd corners quickly.
      state.bloom = 1e7;
      state.bloomThisJar = 1e7;
      // And enough Corks that the walk gets all the way down the Workbench.
      state.corks = 1000;
      state.corksAllTime = 1000;
      for (let move = 0; move < 400; move++) {
        const slot = Math.floor(roll() * BALANCE.slots.count);
        switch (Math.floor(roll() * 16)) {
          case 0:
            buyGadget(state, pick(GADGET_IDS));
            break;
          case 1:
            buyUpgrade(state, pick(UPGRADE_IDS));
            break;
          case 2:
            placeTile(state, slot, pick(TILE_IDS));
            break;
          case 3:
            levelTile(state, slot);
            break;
          case 4:
            unlockSlot(state, slot);
            break;
          case 5:
            setPatternNotch(state, slot, Math.floor(roll() * 6) - 1);
            break;
          case 6:
            setStormShare(state, roll() * 1.4 - 0.2);
            break;
          case 7:
            setFocus(state, roll() < 0.3 ? null : slot);
            break;
          case 8:
            releaseStorm(state);
            break;
          case 9:
            applyOffline(state, roll() * 4000, 0);
            break;
          case 10: {
            const open = WORKBENCH_IDS.filter((id) => workbenchBlocked(state, id) === null);
            if (open.length > 0) buyWorkbench(state, pick(open));
            break;
          }
          case 11:
            buyGadgets(state, pick(GADGET_IDS), roll() < 0.5 ? 10 : Infinity);
            break;
          case 12:
            setAutoBuy(state, roll() < 0.5);
            break;
          case 13:
            setFogShare(state, roll() * 0.8 - 0.1);
            break;
          case 14:
            // Any desk event at all, whether or not this jar would be offered it yet.
            state.deskEvent = { id: pick(DESK_EVENT_IDS), expiresIn: 5 };
            catchDeskEvent(state);
            break;
          default:
            if (roll() < 0.1 && sealJar(state) > 0) {
              state.bloom = 1e7;
              state.bloomThisJar = 1e7;
            }
        }
        // The jar's own water: what a Kettle lent comes and goes, and is counted apart.
        const water = totalWater(state.water) - state.steam;
        advance(state, 1 + roll() * 20);
        const where = `seed ${seed}, move ${move}`;
        expect(totalWater(state.water) - state.steam, where).toBeCloseTo(water, 6);
        expect(water, where).toBeLessThanOrEqual(jarCapacity(state) - state.steam + 1e-6);
        expect(state.steam, where).toBeGreaterThanOrEqual(0);
        if (state.steam > 0) expect(state.effects.some((effect) => effect.id === 'kettle'), where).toBe(true);
        for (const amount of Object.values(state.water)) expect(amount, where).toBeGreaterThanOrEqual(-1e-9);
        expect(Number.isFinite(state.bloom), where).toBe(true);
        // Left alone from here, the jar still earns.
        expect(steadySnapshot(state).income.total, where).toBeGreaterThan(0);
      }
    }
  }, 30_000);
});
