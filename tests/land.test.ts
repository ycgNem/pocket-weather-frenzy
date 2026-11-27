import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { RESERVOIRS, type TileId } from '../src/data/ids';
import { TILES, tileCapacity, tileFlowBonus, tileStormMult } from '../src/data/tiles';
import { totalWater } from '../src/sim/cycle';
import { computeIncome, flowFactors, getRates, jarCapacity, slotWeights, steadySnapshot } from '../src/sim/derive';
import { buyGadget, levelTile, placeTile, setPatternNotch, tileVisible } from '../src/sim/economy';
import { tickDryness } from '../src/sim/land';
import { applyOffline } from '../src/sim/offline';
import { sealJar } from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import { releaseStorm } from '../src/sim/storm';
import { advance, setFocus, step } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { pinStickers } from './pin';

/** A rich jar with a Desk Fan, thunderheads, every slot open and the given tiles. */
function planted(tiles: readonly TileId[]): GameState {
  const state = pinStickers(createGame(7));
  state.bloom = 1e12;
  state.bloomThisJar = 1e7;
  state.gadgets.deskFan = 1;
  state.upgrades.push('stormGlass');
  state.nextDeskEventIn = 1e9;
  state.slots.forEach((slot, i) => {
    slot.unlocked = true;
    slot.tile = tiles[i] ?? 'dirt';
    slot.level = 1;
  });
  return state;
}

/** Turns one slot's wind notch down and the rest up, so it gets as little rain as the pattern allows. */
function keepDry(state: GameState, index: number): void {
  state.slots.forEach((_, i) => setPatternNotch(state, i, i === index ? BALANCE.wind.minNotch : BALANCE.wind.maxNotch));
}

function ripen(state: GameState): void {
  const total = totalWater(state.water);
  const held = BALANCE.thunder.ripeFraction * total * 1.2 - state.water.thunder;
  const circulating = total - state.water.thunder;
  for (const id of RESERVOIRS) if (id !== 'thunder') state.water[id] *= (circulating - held) / circulating;
  state.water.thunder += held;
  state.thunderCharge = 1;
}

const dune = TILES.dune;
const pond = TILES.pond;

describe('the Dune', () => {
  it('is offered once the jar has thunderheads', () => {
    const state = createGame();
    state.bloomThisJar = 1e9;
    expect(tileVisible(state, 'dune')).toBe(false);
    state.upgrades.push('stormGlass');
    expect(tileVisible(state, 'dune')).toBe(true);
  });

  it('dries out on a small share of the rain and soaks on a large one', () => {
    const state = planted(['dune', 'meadow', 'meadow', 'meadow', 'meadow']);
    // An even spread gives every slot a fifth of the rain, which is too wet.
    expect(slotWeights(state)[0]).toBeGreaterThan(dune.dryShare ?? 0);
    advance(state, 30);
    expect(state.slots[0]?.dry).toBe(0);
    keepDry(state, 0);
    expect(slotWeights(state)[0]).toBeLessThanOrEqual(dune.dryShare ?? 0);
    advance(state, (dune.drySeconds ?? 0) / 2);
    expect(state.slots[0]?.dry).toBeCloseTo(0.5, 6);
    advance(state, dune.drySeconds ?? 0);
    expect(state.slots[0]?.dry).toBe(1);
    // Aiming the rain at it soaks it again, faster than it dried.
    setFocus(state, 0);
    advance(state, (dune.soakSeconds ?? 0) / 2);
    expect(state.slots[0]?.dry).toBeCloseTo(0.5, 6);
    // Only drying ground keeps a figure at all.
    expect(state.slots.slice(1).every((slot) => slot.dry === 0)).toBe(true);
  });

  it('one long stretch of drying equals many short ones', () => {
    const a = planted(['dune', 'meadow', 'meadow', 'meadow', 'meadow']);
    const b = structuredClone(a);
    const weights = [0.05, 0.3, 0.3, 0.2, 0.15];
    tickDryness(a, weights, 75);
    for (let i = 0; i < 750; i++) tickDryness(b, weights, 0.1);
    expect(a.slots[0]?.dry).toBeCloseTo(b.slots[0]?.dry ?? -1, 9);
    tickDryness(a, weights, 1e6);
    expect(a.slots[0]?.dry).toBe(1);
    tickDryness(a, [0.5, 0.2, 0.1, 0.1, 0.1], 1e6);
    expect(a.slots[0]?.dry).toBe(0);
  });

  it('pays for dryness only in a Storm, and never changes the settled income', () => {
    const state = planted(['dune', 'meadow', 'meadow', 'meadow', 'meadow']);
    const slot = state.slots[0];
    if (!slot) throw new Error('no slot');
    const weights = slotWeights(state, false);
    const settled = steadySnapshot(state).income.total;
    const calm = computeIncome(state, 100, weights).slots[0]?.base ?? 0;
    const wet = computeIncome(state, 100, weights, BALANCE.storm.bloomMult).slots[0]?.base ?? 0;
    expect(wet).toBeCloseTo(calm, 10);
    slot.dry = 1;
    expect(steadySnapshot(state).income.total).toBeCloseTo(settled, 10);
    expect(computeIncome(state, 100, weights).slots[0]?.base).toBeCloseTo(calm, 10);
    const storm = computeIncome(state, 100, weights, BALANCE.storm.bloomMult).slots[0];
    expect(storm?.stormBonus).toBe(tileStormMult(dune, 1));
    expect(storm?.base).toBeCloseTo(calm * (1 + (dune.stormBonus ?? 0)), 10);
    slot.dry = 0.5;
    expect(computeIncome(state, 100, weights, 3).slots[0]?.base).toBeCloseTo(calm * (1 + (dune.stormBonus ?? 0) / 2), 10);
    // A Meadow next to it earns the same in the Storm as it would anyway.
    expect(computeIncome(state, 100, weights, 3).slots[1]?.stormBonus).toBe(1);
  });

  it('a dry Dune with the Storm aimed at it out-earns the same jar with a Meadow there', () => {
    const run = (tile: TileId): number => {
      const state = planted([tile, 'meadow', 'meadow', 'meadow', 'meadow']);
      for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 10;
      keepDry(state, 0);
      const slot = state.slots[0];
      if (slot && TILES[tile].dryShare !== undefined) slot.dry = 1;
      ripen(state);
      expect(releaseStorm(state)).toBe(true);
      setFocus(state, 0);
      const before = state.bloomThisJar;
      while (state.storm) step(state);
      return state.bloomThisJar - before;
    };
    const withDune = run('dune');
    expect(withDune).toBeGreaterThan(run('meadow') * 1.5);
  });

  it('starts soaked when planted, replanted or carried into a new jar', () => {
    const state = planted(['dune', 'meadow', 'meadow', 'meadow', 'meadow']);
    state.workbench.push('heirloomSeeds', 'seedPacket');
    const slot = state.slots[0];
    if (!slot) throw new Error('no slot');
    slot.dry = 1;
    expect(placeTile(state, 0, 'meadow')).toBe(true);
    expect(slot.dry).toBe(0);
    expect(placeTile(state, 0, 'dune')).toBe(true);
    expect(slot.dry).toBe(0);
    slot.dry = 1;
    sealJar(state);
    expect(state.slots[0]?.tile).toBe('dune');
    expect(state.slots[0]?.dry).toBe(0);
  });

  it('keeps drying while the player is away, and time away pays what watching would', () => {
    const build = (): GameState => {
      const state = planted(['dune', 'meadow', 'fern', 'meadow', 'village']);
      for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 8;
      keepDry(state, 0);
      state.stormShare = 0;
      state.bloom = 0;
      state.bloomThisJar = 0;
      const snap = steadySnapshot(state);
      state.water = { ...snap.steady.water, thunder: state.water.thunder };
      return state;
    };
    const played = build();
    const away = build();
    advance(played, 1800);
    applyOffline(away, 1800);
    expect(away.slots[0]?.dry).toBe(1);
    expect(played.slots[0]?.dry).toBe(1);
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.01);
  });
});

describe('the Pond', () => {
  it('is offered to a jar that has been buying water', () => {
    const state = createGame();
    state.bloom = 1e9;
    state.bloomThisJar = 1e9;
    expect(tileVisible(state, 'pond')).toBe(false);
    for (let i = 0; i < 5; i++) buyGadget(state, 'dropper');
    expect(tileVisible(state, 'pond')).toBe(true);
  });

  it('makes the jar hold more, more with each level and each Pond, on top of the Workbench', () => {
    const plain = planted(['meadow', 'meadow', 'meadow', 'meadow', 'meadow']);
    const state = planted(['pond', 'meadow', 'meadow', 'meadow', 'pond']);
    const base = jarCapacity(plain);
    expect(jarCapacity(state)).toBeCloseTo(base * (1 + 2 * tileCapacity(pond, 1)), 8);
    expect(levelTile(state, 0)).toBe(true);
    expect(jarCapacity(state)).toBeCloseTo(base * (1 + tileCapacity(pond, 2) + tileCapacity(pond, 1)), 8);
    expect(tileCapacity(pond, 2)).toBeGreaterThan(tileCapacity(pond, 1));
    const before = jarCapacity(state);
    plain.workbench.push('biggerJar1');
    state.workbench.push('biggerJar1');
    expect(jarCapacity(state) / before).toBeCloseTo(jarCapacity(plain) / base, 8);
    // A locked slot holds nothing.
    const last = state.slots[4];
    if (last) last.unlocked = false;
    expect(jarCapacity(state)).toBeLessThan(before * (jarCapacity(plain) / base));
  });

  it('speeds up Evaporate, and the breakdown shows it', () => {
    const plain = planted(['meadow', 'meadow', 'meadow', 'meadow', 'meadow']);
    const state = planted(['pond', 'meadow', 'pond', 'meadow', 'meadow']);
    const bonus = 2 * tileFlowBonus(pond, 1);
    expect(getRates(state, true).evaporate).toBeCloseTo(getRates(plain, true).evaporate * (1 + bonus), 10);
    expect(getRates(state, true).condense).toBe(getRates(plain, true).condense);
    const factor = flowFactors(state, 'evaporate', true).find((entry) => entry.from === 'tiles');
    expect(factor).toEqual({ from: 'tiles', tile: 'pond', mult: 1 + bonus, count: 2 });
    const product = flowFactors(state, 'evaporate', true).reduce((mult, entry) => mult * entry.mult, 1);
    expect(BALANCE.baseRates.evaporate * product).toBeCloseTo(getRates(state, true).evaporate, 10);
  });

  it('replanting one spills the water that no longer fits, and nothing when there is room', () => {
    const state = planted(['pond', 'meadow', 'meadow', 'meadow', 'meadow']);
    const roomy = structuredClone(state);
    const startWater = totalWater(roomy.water);
    expect(placeTile(roomy, 0, 'meadow')).toBe(true);
    expect(totalWater(roomy.water)).toBeCloseTo(startWater, 8);

    state.water.pool += jarCapacity(state) - totalWater(state.water);
    const shares = RESERVOIRS.map((id) => state.water[id] / totalWater(state.water));
    expect(placeTile(state, 0, 'meadow')).toBe(true);
    expect(totalWater(state.water)).toBeCloseTo(jarCapacity(state), 6);
    expect(jarCapacity(state)).toBe(BALANCE.jarCapacity);
    // It pours away evenly, so the cycle keeps its shape.
    RESERVOIRS.forEach((id, i) => expect(state.water[id] / totalWater(state.water)).toBeCloseTo(shares[i] ?? 0, 10));
    const water = totalWater(state.water);
    advance(state, 120);
    expect(totalWater(state.water)).toBeCloseTo(water, 6);
  });
});
