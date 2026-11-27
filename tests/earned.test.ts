import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { BLOOM_SOURCES, type BloomSource } from '../src/data/ids';
import { deserialize, serialize } from '../src/save/save';
import { totalWater } from '../src/sim/cycle';
import { catchDeskEvent } from '../src/sim/deskEvents';
import { applyOffline } from '../src/sim/offline';
import { sealJar } from '../src/sim/prestige';
import { createGame, noneEarned } from '../src/sim/state';
import { catchBolt, releaseStorm } from '../src/sim/storm';
import { advance } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';

const sum = (parts: Record<BloomSource, number>): number => BLOOM_SOURCES.reduce((total, id) => total + parts[id], 0);

/** A jar that earns everything it has, with enough built to raise a Storm. */
function working(): GameState {
  const state = createGame(8);
  state.stats.jarsSealed = 9;
  for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 8;
  state.gadgets.lightningRod = 1;
  state.water.pool += 600;
  state.nextDeskEventIn = 1e9;
  state.upgrades.push('stormGlass');
  state.stormShare = 0;
  return state;
}

/** Puts a ripe thunderhead in the jar and lets it go. */
function storm(state: GameState): void {
  const hold = totalWater(state.water) * 0.4;
  state.water.pool -= hold;
  state.water.thunder += hold;
  state.thunderCharge = 1;
  expect(releaseStorm(state)).toBe(true);
}

describe('Bloom by where it came from', () => {
  it('starts at nothing for every source', () => {
    const state = createGame();
    expect(state.earned).toEqual(noneEarned());
    expect(state.earnedAllTime).toEqual(noneEarned());
    expect(Object.keys(state.earned).sort()).toEqual([...BLOOM_SOURCES].sort());
  });

  it('puts every payment under one source, and the parts add up to the totals', () => {
    const state = working();
    advance(state, 60);
    expect(state.earned.rain).toBeGreaterThan(0);
    expect(state.earned.storm).toBe(0);

    storm(state);
    const rainBefore = state.earned.rain;
    // Catch what can be caught by hand; the rod takes its share of the rest as they fade.
    for (let t = 0; t < 400 && state.storm; t++) {
      advance(state, 0.1);
      const bolt = state.storm?.bolts[0];
      if (bolt && t % 2 === 0) catchBolt(state, bolt.id);
    }
    expect(state.storm).toBeNull();
    expect(state.earned.storm).toBeGreaterThan(0);
    expect(state.earned.bolts).toBeGreaterThan(0);
    // While the Storm was on, what the land earned went to the Storm and not to rain.
    expect(state.earned.rain).toBe(rainBefore);

    state.deskEvent = { id: 'moth', expiresIn: 5 };
    expect(catchDeskEvent(state)).toBe(true);
    expect(state.earned.desk).toBeGreaterThan(0);

    const report = applyOffline(state, 3600);
    expect(state.earned.away).toBeCloseTo(report.bloom, 6);

    expect(sum(state.earned)).toBeCloseTo(state.bloomThisJar, 4);
    expect(sum(state.earnedAllTime)).toBeCloseTo(state.bloomAllTime, 4);
  });

  it('counts what a Lightning Rod catches apart from what a hand does', () => {
    const state = working();
    advance(state, 30);
    storm(state);
    for (let t = 0; t < 400 && state.storm; t++) advance(state, 0.1);
    expect(state.earned.bolts).toBe(0);
    expect(state.earned.rods).toBeGreaterThan(0);
  });

  it('starts the jar count again at a seal and keeps the account count', () => {
    const state = working();
    advance(state, 60);
    const more = BALANCE.seal.bloomPerCork;
    state.bloomThisJar += more;
    state.bloomAllTime += more;
    state.earned.rain += more;
    state.earnedAllTime.rain += more;
    const before = { ...state.earnedAllTime };
    expect(sealJar(state)).toBeGreaterThan(0);
    expect(state.earned).toEqual(noneEarned());
    expect(state.earnedAllTime).toEqual(before);
    advance(state, 10);
    expect(state.earnedAllTime.rain).toBeCloseTo(before.rain + state.earned.rain, 6);
  });

  it('loads a version 6 save with what it had earned put down to rain', () => {
    const v6 = { v: 6, savedAt: 6, state: { bloom: 10, bloomThisJar: 4000, bloomAllTime: 9e6, stats: { playTime: 500 } } };
    const state = deserialize(JSON.stringify(v6))?.state;
    if (!state) throw new Error('did not load');
    expect(state.earned).toEqual({ ...noneEarned(), rain: 4000 });
    expect(state.earnedAllTime).toEqual({ ...noneEarned(), rain: 9e6 });
    expect(sum(state.earned)).toBe(state.bloomThisJar);
    expect(sum(state.earnedAllTime)).toBe(state.bloomAllTime);
  });

  it('saves both counts, and reads rubbish as nothing', () => {
    const state = working();
    advance(state, 30);
    storm(state);
    for (let t = 0; t < 400 && state.storm; t++) advance(state, 0.1);
    const back = deserialize(serialize(state, 1))?.state;
    expect(back?.earned).toEqual(state.earned);
    expect(back?.earnedAllTime).toEqual(state.earnedAllTime);
    const odd = JSON.parse(serialize(state, 1)) as { state: { earned: unknown; earnedAllTime: unknown } };
    odd.state.earned = { rain: 'lots', storm: -5, nonsense: 9 };
    odd.state.earnedAllTime = 'all of it';
    const loaded = deserialize(JSON.stringify(odd))?.state;
    expect(loaded?.earned).toEqual(noneEarned());
    expect(loaded?.earnedAllTime).toEqual(noneEarned());
  });
});
