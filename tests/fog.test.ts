import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { RESERVOIRS, type TileId } from '../src/data/ids';
import { FOG_BONUS } from '../src/data/tiles';
import { UPGRADES } from '../src/data/upgrades';
import { totalWater } from '../src/sim/cycle';
import { fogLevel, fogTarget, fogTargetShare, steadySnapshot } from '../src/sim/derive';
import { buyUpgrade, setFogShare, upgradeVisible } from '../src/sim/economy';
import { tickFog } from '../src/sim/land';
import { applyOffline } from '../src/sim/offline';
import { sealJar } from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import { releaseStorm } from '../src/sim/storm';
import { advance, step } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { pinStickers } from './pin';

const fog = BALANCE.fog;

/** A jar with some gadgets, every slot open, the given tiles, and the Cold Saucer unless told otherwise. */
function foggy(tiles: readonly TileId[], share = 0.3, saucer = true): GameState {
  const state = pinStickers(createGame(11));
  state.bloomThisJar = 1e7;
  for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 8;
  state.water.pool += 900;
  if (saucer) state.upgrades.push('coldSaucer');
  state.nextDeskEventIn = 1e9;
  state.stormShare = 0;
  state.slots.forEach((slot, i) => {
    slot.unlocked = true;
    slot.tile = tiles[i] ?? 'dirt';
  });
  setFogShare(state, share);
  return state;
}

const MIXED: readonly TileId[] = ['village', 'meadow', 'fern', 'meadow', 'village'];
const TALL: readonly TileId[] = ['village', 'fern', 'village', 'fern', 'village'];
const PLAIN: readonly TileId[] = ['meadow', 'meadow', 'meadow', 'meadow', 'meadow'];

/** Settled income with this share of the water kept as fog. */
function settledAt(tiles: readonly TileId[], share: number): number {
  return steadySnapshot(foggy(tiles, share)).income.total;
}

describe('fog', () => {
  it('comes with the Cold Saucer, which a jar is offered after its first Cork', () => {
    const state = createGame();
    state.bloom = 1e9;
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    expect(upgradeVisible(state, 'coldSaucer')).toBe(false);
    state.bloomThisJar = UPGRADES.coldSaucer.requires.bloomThisJar ?? 0;
    expect(state.bloomThisJar).toBeGreaterThan(BALANCE.seal.bloomPerCork);
    expect(upgradeVisible(state, 'coldSaucer')).toBe(true);
    expect(fogTargetShare(state)).toBe(0);
    expect(buyUpgrade(state, 'coldSaucer')).toBe(true);
    expect(fogTargetShare(state)).toBe(fog.defaultShare);
  });

  it('does nothing in a jar without the Cold Saucer, whatever the slider says', () => {
    const state = foggy(MIXED, 0.4, false);
    const before = steadySnapshot(state).income.total;
    advance(state, 120);
    expect(state.water.fog).toBe(0);
    expect(fogLevel(state)).toBe(0);
    expect(steadySnapshot(state).income.total).toBeCloseTo(before, 8);
  });

  it('fills to the share the player asked for and stays there, losing no water', () => {
    const state = foggy(MIXED, 0.3);
    const total = totalWater(state.water);
    advance(state, 300);
    expect(totalWater(state.water)).toBeCloseTo(total, 6);
    expect(state.water.fog / total).toBeCloseTo(0.3, 3);
    for (const id of RESERVOIRS) expect(state.water[id]).toBeGreaterThanOrEqual(0);
    // Asking for less lets the rest lift back into the cycle.
    setFogShare(state, 0.1);
    advance(state, 120);
    expect(totalWater(state.water)).toBeCloseTo(total, 6);
    expect(state.water.fog / total).toBeCloseTo(0.1, 3);
    setFogShare(state, 0);
    advance(state, 120);
    expect(state.water.fog / total).toBeLessThan(1e-6);
  });

  it('cannot be asked to hold more than its limit', () => {
    const state = foggy(MIXED);
    setFogShare(state, 5);
    expect(state.fogShare).toBe(fog.maxShare);
    setFogShare(state, -1);
    expect(state.fogShare).toBe(0);
  });

  it('holds its water out of the rain, and pays Fern Groves and Villages for it', () => {
    const clear = foggy(MIXED, 0);
    const misty = foggy(MIXED, 0.25);
    advance(clear, 600);
    const dry = step(clear);
    advance(misty, 600);
    const wet = step(misty);
    expect(wet.flows.rain).toBeLessThan(dry.flows.rain * 0.8);
    expect(fogLevel(misty)).toBeCloseTo(0.25, 3);
    const mult = 1 + FOG_BONUS * 0.25;
    // Village, Meadow, Fern Grove.
    expect(wet.income.slots[0]?.fog).toBeCloseTo(mult, 2);
    expect(wet.income.slots[1]?.fog).toBe(1);
    expect(wet.income.slots[2]?.fog).toBeCloseTo(mult, 2);
    expect(dry.income.slots[0]?.fog).toBe(1);
  });

  it('settles on the income the snapshot promises', () => {
    const state = foggy(MIXED, 0.3);
    const promised = steadySnapshot(state).income.total;
    advance(state, 900);
    const live = step(state).income.total;
    expect(Math.abs(live - promised) / promised).toBeLessThan(0.01);
  });

  it('is a cost to a jar of Meadows, a gain to Villages and Ferns, and best somewhere in between', () => {
    expect(settledAt(PLAIN, 0.3)).toBeLessThan(settledAt(PLAIN, 0) * 0.75);
    const shares = [0, 0.1, 0.2, 0.3, 0.4, 0.5];
    for (const tiles of [TALL, MIXED]) {
      const incomes = shares.map((share) => settledAt(tiles, share));
      const best = incomes.indexOf(Math.max(...incomes));
      expect(best, tiles.join(' ')).toBeGreaterThan(0);
      expect(best, tiles.join(' ')).toBeLessThan(shares.length - 1);
    }
    // The more of the jar that likes fog, the more fog it wants.
    const bestShare = (tiles: readonly TileId[]): number => {
      let best = 0;
      for (let share = 0; share <= fog.maxShare + 1e-9; share += 0.01) {
        if (settledAt(tiles, share) > settledAt(tiles, best)) best = share;
      }
      return best;
    };
    expect(bestShare(TALL)).toBeGreaterThan(bestShare(MIXED));
  });

  it('thickens over three calm minutes, the same in one long step as in many short ones', () => {
    const a = foggy(MIXED);
    const b = foggy(MIXED);
    tickFog(a, 100);
    for (let i = 0; i < 1000; i++) tickFog(b, 0.1);
    expect(a.fogSettle).toBeCloseTo(100 / fog.settleSeconds, 10);
    expect(b.fogSettle).toBeCloseTo(a.fogSettle, 9);
    tickFog(a, 1e6);
    expect(a.fogSettle).toBe(1);
  });

  it('is torn down by a Storm, joins its rain, and has to settle again afterwards', () => {
    const state = foggy(MIXED, 0.3);
    state.upgrades.push('stormGlass');
    state.stormShare = 0.5;
    advance(state, 400);
    const total = totalWater(state.water);
    expect(fogLevel(state)).toBeGreaterThan(0.25);
    const held = state.water.thunder + state.water.fog;
    state.thunderCharge = 1;
    expect(releaseStorm(state)).toBe(true);
    expect(state.water.fog).toBe(0);
    expect(state.fogSettle).toBe(0);
    expect(state.water.thunder).toBeCloseTo(held, 9);
    expect(fogTarget(state)).toBe(0);
    advance(state, 5);
    expect(state.water.fog).toBe(0);
    expect(totalWater(state.water)).toBeCloseTo(total, 6);
    // Once the Storm is over the fog comes back, thin at first.
    while (state.storm) step(state);
    state.stormShare = 0;
    advance(state, 60);
    expect(state.water.fog / total).toBeGreaterThan(0.2);
    expect(state.fogSettle).toBeCloseTo(60 / fog.settleSeconds, 1);
    expect(fogLevel(state)).toBeLessThan(0.15);
  });

  it('makes a Storm released over settled fog throw richer bolts', () => {
    const build = (share: number): GameState => {
      const state = foggy(TALL, share);
      state.upgrades.push('stormGlass');
      state.stormShare = 0.5;
      advance(state, 400);
      state.thunderCharge = 1;
      return state;
    };
    const clear = build(0);
    const misty = build(0.3);
    releaseStorm(clear);
    releaseStorm(misty);
    expect(misty.storm?.boltValue ?? 0).toBeGreaterThan((clear.storm?.boltValue ?? 0) * 1.2);
  });

  it('pays time away what watching would have, settling included', () => {
    for (const settle of [0, 1]) {
      const build = (): GameState => {
        const state = foggy(MIXED, 0.3);
        state.fogSettle = settle;
        const snap = steadySnapshot(state);
        state.water = { ...snap.steady.water, fog: fogTarget(state) };
        state.bloom = 0;
        state.bloomThisJar = 0;
        return state;
      };
      const played = build();
      const away = build();
      advance(played, 600);
      applyOffline(away, 600);
      expect(Math.abs(away.bloom - played.bloom) / played.bloom, `settle ${settle}`).toBeLessThan(0.01);
      expect(away.fogSettle).toBe(1);
      expect(away.water.fog).toBeCloseTo(played.water.fog, 3);
      expect(totalWater(away.water)).toBeCloseTo(totalWater(played.water), 6);
    }
  });

  it('keeps the slider across a seal, but the new jar starts clear', () => {
    const state = foggy(MIXED, 0.35);
    advance(state, 200);
    expect(state.water.fog).toBeGreaterThan(0);
    expect(sealJar(state)).toBeGreaterThan(0);
    expect(state.fogShare).toBe(0.35);
    expect(state.water.fog).toBe(0);
    expect(state.fogSettle).toBe(0);
    expect(fogTargetShare(state)).toBe(0);
  });
});
