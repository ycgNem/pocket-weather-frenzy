import { describe, expect, it } from 'vitest';
import { FLOWS } from '../src/data/ids';
import { SIM_DT, lapProfile, steadyState, stepWater, totalWater } from '../src/sim/cycle';
import type { Rates, Water } from '../src/sim/types';

const rates: Rates = { evaporate: 0.02, condense: 0.04, rain: 0.1, collect: 0.05, transpire: 0.1 };
const still = { dt: SIM_DT, fernShare: 0, thunderShare: 0, thunderCap: 0, stormRate: 0 };

function jar(): Water {
  return { pool: 60, vapor: 20, cloud: 10, thunder: 0, fog: 0, soil: 10, canopy: 0 };
}

describe('water cycle', () => {
  it('conserves water over many steps', () => {
    const water = jar();
    const before = totalWater(water);
    for (let i = 0; i < 10_000; i++) stepWater(water, rates, { ...still, fernShare: 0.3 });
    expect(totalWater(water)).toBeCloseTo(before, 8);
  });

  it('never lets a reservoir go negative, even at absurd rates', () => {
    const water = jar();
    const fast: Rates = { evaporate: 500, condense: 500, rain: 500, collect: 500, transpire: 500 };
    for (let i = 0; i < 1_000; i++) stepWater(water, fast, { ...still, fernShare: 0.5 });
    for (const amount of Object.values(water)) expect(amount).toBeGreaterThanOrEqual(0);
    expect(totalWater(water)).toBeCloseTo(100, 8);
  });

  it('settles to the steady state the formula predicts', () => {
    const water = jar();
    let flows = stepWater(water, rates, still);
    for (let i = 0; i < 60_000; i++) flows = stepWater(water, rates, still);
    const steady = steadyState(100, rates, 0);
    expect(flows.rain).toBeCloseTo(steady.flow, 6);
    expect(water.pool).toBeCloseTo(steady.water.pool, 4);
    expect(water.cloud).toBeCloseTo(steady.water.cloud, 4);
  });

  it('settles to the predicted steady state with ferns in play', () => {
    const water = jar();
    const opts = { ...still, fernShare: 0.4 };
    let flows = stepWater(water, rates, opts);
    for (let i = 0; i < 60_000; i++) flows = stepWater(water, rates, opts);
    const steady = steadyState(100, rates, 0.4);
    expect(flows.rain).toBeCloseTo(steady.flow, 6);
    expect(water.canopy).toBeCloseTo(steady.water.canopy, 4);
  });

  it('matches the formula at very high rates too', () => {
    const water = jar();
    const fast: Rates = { evaporate: 30, condense: 8, rain: 50, collect: 12, transpire: 5 };
    let flows = stepWater(water, fast, still);
    for (let i = 0; i < 5_000; i++) flows = stepWater(water, fast, still);
    expect(flows.rain).toBeCloseTo(steadyState(100, fast, 0).flow, 6);
  });

  it('names the stage holding the most water as the bottleneck', () => {
    const lap = lapProfile(rates, 0);
    expect(lap.bottleneck).toBe('evaporate');
    const steady = steadyState(100, rates, 0);
    const biggest = Math.max(steady.water.pool, steady.water.vapor, steady.water.cloud, steady.water.soil);
    expect(steady.water.pool).toBe(biggest);
  });

  it('lap waits add up to the lap time', () => {
    const lap = lapProfile(rates, 0.25);
    const sum = FLOWS.reduce((total, flow) => total + lap.wait[flow], 0);
    expect(sum).toBeCloseTo(lap.lapTime, 10);
  });

  it('ferns shorten the lap when transpiring beats the pool route', () => {
    expect(lapProfile(rates, 0.5).lapTime).toBeLessThan(lapProfile(rates, 0).lapTime);
  });

  it('fills the thunderhead only up to its cap and holds it there', () => {
    const water = jar();
    for (let i = 0; i < 20_000; i++) stepWater(water, rates, { ...still, thunderShare: 1, thunderCap: 25 });
    expect(water.thunder).toBeCloseTo(25, 6);
    expect(totalWater(water)).toBeCloseTo(100, 8);
  });

  it('empties the thunderhead during a storm', () => {
    const water: Water = { pool: 40, vapor: 20, cloud: 10, thunder: 20, fog: 0, soil: 10, canopy: 0 };
    for (let i = 0; i < 150; i++) stepWater(water, rates, { ...still, stormRate: 0.8 });
    expect(water.thunder).toBeLessThan(0.001);
    expect(totalWater(water)).toBeCloseTo(100, 8);
  });
});
