import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { DESK_EVENTS } from '../src/data/deskEvents';
import { DESK_EVENT_IDS, FLOWS, RESERVOIRS, type DeskEventId } from '../src/data/ids';
import { deserialize, hydrate, serialize } from '../src/save/save';
import { totalWater } from '../src/sim/cycle';
import { catchDeskEvent, deskEventAvailable, deskEventPool } from '../src/sim/deskEvents';
import { fogLevel, getRates, hasEffect, jarCapacity, steadySnapshot } from '../src/sim/derive';
import { buyGadget } from '../src/sim/economy';
import { applyOffline } from '../src/sim/offline';
import { sealJar } from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import { boltInterval, releaseStorm, ripeAmount } from '../src/sim/storm';
import { advance, step } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';

/** A jar a few seals into an account, with some gadgets and no desk event due. */
function later(jarsSealed = 9): GameState {
  const state = createGame(21);
  state.stats.jarsSealed = jarsSealed;
  for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 6;
  state.water.pool += 400;
  state.nextDeskEventIn = 1e9;
  advance(state, 60);
  return state;
}

function ripen(state: GameState): void {
  if (!state.upgrades.includes('stormGlass')) state.upgrades.push('stormGlass');
  const total = totalWater(state.water);
  const held = BALANCE.thunder.ripeFraction * total * 1.2 - state.water.thunder;
  const rest = total - state.water.thunder;
  for (const id of RESERVOIRS) if (id !== 'thunder') state.water[id] *= (rest - held) / rest;
  state.water.thunder += held;
  state.thunderCharge = 1;
}

function give(state: GameState, id: DeskEventId): boolean {
  state.deskEvent = { id, expiresIn: 5 };
  return catchDeskEvent(state);
}

describe('the new desk events', () => {
  it('join the game one at a time as jars are sealed, and a first jar only ever sees two', () => {
    const state = createGame();
    expect(deskEventPool(state)).toEqual(['sunbeam', 'draft']);
    const joins: Partial<Record<DeskEventId, number>> = {};
    for (let jars = 0; jars <= 6; jars++) {
      state.stats.jarsSealed = jars;
      state.upgrades = ['stormGlass'];
      for (const id of DESK_EVENT_IDS) if (joins[id] === undefined && deskEventAvailable(state, id)) joins[id] = jars;
    }
    expect(joins).toEqual({ sunbeam: 0, draft: 0, moth: 1, kettle: 2, lamp: 3, cat: 4 });
    // The lamp only matters to a jar that can have Storms.
    state.upgrades = [];
    expect(deskEventAvailable(state, 'lamp')).toBe(false);
  });

  it('never bring the same event twice running once there are three kinds', () => {
    const state = later();
    const seen: DeskEventId[] = [];
    for (let i = 0; i < 40; i++) {
      state.nextDeskEventIn = 0;
      step(state);
      const id = state.deskEvent?.id;
      if (!id) throw new Error('no event');
      seen.push(id);
      catchDeskEvent(state);
      advance(state, 1);
    }
    for (let i = 1; i < seen.length; i++) expect(seen[i], `event ${i}`).not.toBe(seen[i - 1]);
    // Everything that can turn up does: the pool is every open kind but the one that came last.
    expect(new Set(seen).size).toBe(deskEventPool(state).length + 1);
    // With only two kinds, either may follow itself.
    const first = createGame();
    first.lastDeskEvent = 'sunbeam';
    expect(deskEventPool(first)).toContain('sunbeam');
  });

  it('a Moth pays five minutes of settled income at once and leaves nothing running', () => {
    const state = later();
    const settled = steadySnapshot(state).income.total;
    const before = state.bloom;
    expect(give(state, 'moth')).toBe(true);
    expect(state.bloom - before).toBeCloseTo(settled * 300, 6);
    expect(state.effects).toEqual([]);
    expect(state.stats.deskEventsCaught).toBe(1);
  });

  it('a Kettle lends the jar half again as much water as steam, and takes it back', () => {
    const state = later();
    const own = totalWater(state.water);
    const capacity = jarCapacity(state);
    const settled = steadySnapshot(state).income.total;
    give(state, 'kettle');
    expect(state.steam).toBeCloseTo(own * 0.5, 9);
    expect(totalWater(state.water)).toBeCloseTo(own * 1.5, 9);
    // The steam rides on top of the jar: there is exactly as much room for Droppers as before.
    expect(jarCapacity(state) - totalWater(state.water)).toBeCloseTo(capacity - own, 6);
    // What the jar would do left alone does not count water that is about to leave.
    expect(steadySnapshot(state).income.total).toBeCloseTo(settled, 6);
    advance(state, 30);
    expect(step(state).flows.rain).toBeGreaterThan(steadySnapshot(state).steady.flow * 1.2);
    // A second Kettle starts the clock again but adds no more steam.
    give(state, 'kettle');
    expect(state.steam).toBeCloseTo(own * 0.5, 6);
    expect(state.effects.filter((effect) => effect.id === 'kettle')).toHaveLength(1);
    advance(state, DESK_EVENTS.kettle.duration + 1);
    expect(state.steam).toBe(0);
    expect(hasEffect(state, 'kettle')).toBe(false);
    expect(totalWater(state.water)).toBeCloseTo(own, 6);
    for (const id of RESERVOIRS) expect(state.water[id]).toBeGreaterThanOrEqual(0);
  });

  it('a Kettle keeps the water bought while it steams', () => {
    const state = later();
    state.bloom = 1e9;
    const own = totalWater(state.water);
    give(state, 'kettle');
    buyGadget(state, 'dropper');
    const added = totalWater(state.water) - state.steam - own;
    expect(added).toBeGreaterThan(0);
    advance(state, DESK_EVENTS.kettle.duration + 1);
    expect(totalWater(state.water)).toBeCloseTo(own + added, 6);
  });

  it('a Kettle coming and going leaves a ripe thunderhead and settled fog as they were', () => {
    const state = later();
    state.upgrades.push('coldSaucer');
    state.fogShare = 0.25;
    ripen(state);
    state.stormShare = 0;
    advance(state, 240);
    const thunder = state.water.thunder;
    const fog = state.water.fog;
    const level = fogLevel(state);
    const ripe = ripeAmount(state);
    expect(thunder).toBeGreaterThanOrEqual(ripe);
    expect(level).toBeCloseTo(0.25, 2);
    give(state, 'kettle');
    // Shares of the jar are shares of its own water, so nothing moves when the steam arrives.
    expect(ripeAmount(state)).toBeCloseTo(ripe, 9);
    expect(fogLevel(state)).toBeCloseTo(level, 9);
    advance(state, 30);
    expect(state.water.fog).toBeCloseTo(fog, 6);
    advance(state, DESK_EVENTS.kettle.duration);
    expect(state.steam).toBe(0);
    expect(state.water.thunder).toBeCloseTo(thunder, 6);
    expect(state.water.fog).toBeCloseTo(fog, 6);
    expect(state.water.thunder).toBeGreaterThanOrEqual(ripeAmount(state));
  });

  it('a Cat speeds up every flow', () => {
    const state = later();
    const calm = getRates(state);
    give(state, 'cat');
    const fast = getRates(state);
    for (const flow of FLOWS) expect(fast[flow], flow).toBeCloseTo(calm[flow] * 3, 8);
    advance(state, DESK_EVENTS.cat.duration + 1);
    for (const flow of FLOWS) expect(getRates(state)[flow], flow).toBeCloseTo(calm[flow], 8);
  });

  it('different events run together and multiply; the same one only starts its clock again', () => {
    const state = later();
    const calm = getRates(state).evaporate;
    give(state, 'sunbeam');
    give(state, 'cat');
    expect(getRates(state).evaporate).toBeCloseTo(calm * 21, 6);
    advance(state, 10);
    give(state, 'sunbeam');
    expect(state.effects.filter((effect) => effect.id === 'sunbeam')).toHaveLength(1);
    expect(state.effects.find((effect) => effect.id === 'sunbeam')?.remaining).toBe(DESK_EVENTS.sunbeam.duration);
    expect(getRates(state).evaporate).toBeCloseTo(calm * 21, 6);
  });

  it('a Lamp flicker waits for the next Storm, doubles its lightning and is used up', () => {
    const count = (charged: boolean): number => {
      const state = later();
      ripen(state);
      if (charged) give(state, 'lamp');
      advance(state, 30);
      if (charged) expect(hasEffect(state, 'lamp')).toBe(true);
      expect(releaseStorm(state)).toBe(true);
      expect(state.storm?.boltMult).toBe(charged ? 2 : 1);
      expect(hasEffect(state, 'lamp')).toBe(false);
      while (state.storm) step(state);
      return state.stats.boltsMissed + state.stats.boltsCaught;
    };
    const plain = count(false);
    const charged = count(true);
    expect(plain).toBeGreaterThan(5);
    expect(charged).toBeGreaterThanOrEqual(plain * 2 - 2);
    expect(charged).toBeLessThanOrEqual(plain * 2 + 2);
    expect(boltInterval(later())).toBe(BALANCE.storm.boltInterval);
  });

  it('a Lamp flicker nobody uses fades', () => {
    const state = later();
    state.upgrades.push('stormGlass');
    give(state, 'lamp');
    advance(state, DESK_EVENTS.lamp.duration + 1);
    expect(hasEffect(state, 'lamp')).toBe(false);
  });

  it('steam does not survive leaving the game or sealing the jar', () => {
    const away = later();
    const own = totalWater(away.water);
    give(away, 'kettle');
    applyOffline(away, 600);
    expect(away.steam).toBe(0);
    expect(away.effects).toEqual([]);
    expect(totalWater(away.water)).toBeCloseTo(own, 6);

    const sealed = later();
    sealed.bloomThisJar = 1e7;
    give(sealed, 'kettle');
    expect(sealJar(sealed)).toBeGreaterThan(0);
    expect(sealed.steam).toBe(0);
    expect(totalWater(sealed.water)).toBeLessThanOrEqual(jarCapacity(sealed));
  });

  it('loads a version 4 save, and keeps steam only while a Kettle is there to take it back', () => {
    const v4 = {
      v: 4,
      savedAt: 5,
      state: {
        water: { pool: 300, vapor: 100, cloud: 50, thunder: 60, fog: 0, soil: 40, canopy: 10 },
        upgrades: ['stormGlass'],
        storm: { remaining: 5, sunshower: false, combo: 2, nextBoltIn: 0.5 },
      },
    };
    const old = deserialize(JSON.stringify(v4))?.state;
    if (!old) throw new Error('did not load');
    expect(old.steam).toBe(0);
    expect(old.lastDeskEvent).toBeNull();
    expect(old.storm?.boltMult).toBe(1);
    expect(old.storm?.combo).toBe(2);

    const state = later();
    give(state, 'kettle');
    state.lastDeskEvent = 'kettle';
    const back = deserialize(serialize(state, 1))?.state;
    expect(back).toEqual(state);

    const water = { pool: 300, vapor: 250, cloud: 50, thunder: 0, fog: 0, soil: 40, canopy: 10 };
    const stranded = hydrate({ water, steam: 150, lastDeskEvent: 'nonsense' });
    expect(stranded.steam).toBe(0);
    expect(totalWater(stranded.water)).toBeCloseTo(500, 9);
    expect(stranded.lastDeskEvent).toBeNull();
  });
});
