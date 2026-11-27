import { describe, expect, it } from 'vitest';
import { GADGETS } from '../src/data/gadgets';
import { UPGRADE_IDS, type FlowId, type GadgetId, type TileId, type UpgradeId } from '../src/data/ids';
import { PLAIN_KINDS, UPGRADES, type UpgradeEffect } from '../src/data/upgrades';
import { bloomForCorks } from '../src/sim/corks';
import { totalWater } from '../src/sim/cycle';
import {
  bloomMult,
  flowFactors,
  fogLevel,
  fogTarget,
  getRates,
  jarCapacity,
  jarFill,
  jarGrowth,
  steadySnapshot,
} from '../src/sim/derive';
import { buyGadget, buyUpgrade, gadgetBlocked, setFogShare } from '../src/sim/economy';
import { applyOffline } from '../src/sim/offline';
import { createGame } from '../src/sim/state';
import { releaseStorm } from '../src/sim/storm';
import { advance } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { pinStickers } from './pin';

const STAGE_LINES: readonly { gadget: GadgetId; flow: FlowId; next: GadgetId }[] = [
  { gadget: 'sunLens', flow: 'evaporate', next: 'dewCoil' },
  { gadget: 'dewCoil', flow: 'condense', next: 'rainChime' },
  { gadget: 'rainChime', flow: 'rain', next: 'dripChannel' },
  { gadget: 'dripChannel', flow: 'collect', next: 'sunLens' },
];
const STAGE_STEPS = [10, 25, 40, 50, 60, 80, 100, 125, 150, 200];
const DROPPER_STEPS = [15, 30, 50, 100, 150, 200];

/** The upgrades one gadget shows on its own, in the order they appear. */
function line(gadget: GadgetId): { id: UpgradeId; count: number }[] {
  const tiers: { id: UpgradeId; count: number }[] = [];
  for (const id of UPGRADE_IDS) {
    const needs = UPGRADES[id].requires.gadgets;
    const only = needs?.length === 1 ? needs[0] : undefined;
    if (only?.id === gadget && Object.keys(UPGRADES[id].requires).length === 1) tiers.push({ id, count: only.count });
  }
  return tiers.sort((a, b) => a.count - b.count);
}

function tierAt(gadget: GadgetId, count: number): UpgradeId {
  const found = line(gadget).find((tier) => tier.count === count);
  if (!found) throw new Error(`no tier for ${gadget} at ${count}`);
  return found.id;
}

function effectOf<K extends UpgradeEffect['kind']>(id: UpgradeId, kind: K): Extract<UpgradeEffect, { kind: K }> {
  const effect = UPGRADES[id].effect;
  if (effect.kind !== kind) throw new Error(`${id} is ${effect.kind}, not ${kind}`);
  return effect as Extract<UpgradeEffect, { kind: K }>;
}

const MIXED: readonly TileId[] = ['village', 'meadow', 'fern', 'meadow', 'village'];

/** A quiet jar with every slot open and planted, some gadgets and some water. */
function jar(tiles: readonly TileId[] = MIXED, gadgets = 30): GameState {
  const state = pinStickers(createGame(5));
  for (const { gadget } of STAGE_LINES) state.gadgets[gadget] = gadgets;
  state.water.pool += 900;
  state.nextDeskEventIn = 1e9;
  state.stormShare = 0;
  state.slots.forEach((slot, i) => {
    slot.unlocked = true;
    slot.tile = tiles[i] ?? 'dirt';
  });
  return state;
}

describe('upgrade tiers', () => {
  it('every stage line has a tier at each step out to 200 owned, each dearer than the last', () => {
    for (const { gadget } of STAGE_LINES) {
      const tiers = line(gadget);
      expect(tiers.map((tier) => tier.count), gadget).toEqual(STAGE_STEPS);
      for (let i = 1; i < tiers.length; i++) {
        expect(UPGRADES[tiers[i]!.id].cost, tiers[i]!.id).toBeGreaterThan(UPGRADES[tiers[i - 1]!.id].cost);
      }
    }
    expect(line('dropper').map((tier) => tier.count)).toEqual(DROPPER_STEPS);
  });

  it('a later tier costs about three of the gadget that shows it', () => {
    for (const gadget of [...STAGE_LINES.map((row) => row.gadget), 'dropper' as const]) {
      for (const { id, count } of line(gadget)) {
        if (count < 50) continue;
        const def = GADGETS[gadget];
        const ratio = UPGRADES[id].cost / (def.baseCost * Math.pow(def.growth, count - 1));
        expect(ratio, id).toBeGreaterThan(2.5);
        expect(ratio, id).toBeLessThan(3.5);
      }
    }
  });

  it('a stage line takes turns: a plain multiplier, then a tier that reads the jar', () => {
    for (const { gadget, flow } of STAGE_LINES) {
      line(gadget).forEach(({ id }, i) => {
        const effect = UPGRADES[id].effect;
        expect(PLAIN_KINDS.includes(effect.kind), id).toBe(i % 2 === 0);
        if (effect.kind === 'flowMult') expect(effect.flow, id).toBe(flow);
      });
    }
    for (const { id, count } of line('dropper')) {
      if (count >= 50) expect(PLAIN_KINDS.includes(UPGRADES[id].effect.kind), id).toBe(false);
    }
  });

  it('the tier at 80 ties each stage to the gadgets of the next one round the cycle', () => {
    for (const { gadget, flow, next } of STAGE_LINES) {
      const id = tierAt(gadget, 80);
      const effect = effectOf(id, 'flowPerGadget');
      expect(effect.flow).toBe(flow);
      expect(effect.gadget).toBe(next);
      const state = jar();
      state.gadgets[next] = 44;
      const before = getRates(state, true);
      state.upgrades.push(id);
      const after = getRates(state, true);
      expect(after[flow]).toBeCloseTo(before[flow] * (1 + effect.perLevel * 44), 10);
      for (const other of STAGE_LINES) if (other.flow !== flow) expect(after[other.flow]).toBe(before[other.flow]);
    }
  });

  it('Warm Stones, Fern Frost and Reed Beds count the tiles they name', () => {
    const cases = [
      { id: tierAt('sunLens', 50), tile: 'dune', flow: 'evaporate' },
      { id: tierAt('dewCoil', 125), tile: 'fern', flow: 'condense' },
      { id: tierAt('dripChannel', 125), tile: 'pond', flow: 'collect' },
    ] as const;
    for (const { id, tile, flow } of cases) {
      const effect = effectOf(id, 'flowPerTile');
      expect(effect.tile).toBe(tile);
      expect(effect.flow).toBe(flow);
      const none = jar(['meadow', 'meadow', 'meadow', 'meadow', 'meadow']);
      const two = jar([tile, 'meadow', tile, 'meadow', 'meadow']);
      none.upgrades.push(id);
      const plain = getRates(two, true)[flow];
      two.upgrades.push(id);
      expect(getRates(none, true)[flow], id).toBeCloseTo(getRates(jar(['meadow', 'meadow', 'meadow', 'meadow', 'meadow']), true)[flow], 10);
      expect(getRates(two, true)[flow], id).toBeCloseTo(plain * (1 + effect.perTile * 2), 10);
    }
  });

  it('Noon Marks counts the levels of every planted tile', () => {
    const id = tierAt('sunLens', 125);
    const effect = effectOf(id, 'flowPerLevels');
    const state = jar(['meadow', 'fern', 'dirt', 'meadow', 'village']);
    const levels = [3, 10, 7, 1, 5];
    state.slots.forEach((slot, i) => (slot.level = levels[i] ?? 1));
    const before = getRates(state, true).evaporate;
    state.upgrades.push(id);
    // Bare dirt has no level to count.
    expect(getRates(state, true).evaporate).toBeCloseTo(before * (1 + effect.perLevel * 19), 10);
    const factor = flowFactors(state, 'evaporate', true).find((f) => f.from === 'upgrade' && f.id === id);
    expect(factor && 'detail' in factor ? factor.detail : undefined).toEqual({ what: 'levels', value: 19 });
  });

  it('Songbook counts the kinds of plant growing', () => {
    const id = tierAt('rainChime', 125);
    const effect = effectOf(id, 'flowPerKinds');
    const one = jar(['meadow', 'meadow', 'meadow', 'meadow', 'meadow']);
    const three = jar(MIXED);
    const base = getRates(one, true).rain;
    one.upgrades.push(id);
    three.upgrades.push(id);
    expect(getRates(one, true).rain).toBeCloseTo(base * (1 + effect.perKind), 10);
    expect(getRates(three, true).rain / getRates(one, true).rain).toBeCloseTo((1 + effect.perKind * 3) / (1 + effect.perKind), 6);
  });

  it('Storm Chimes builds with every Storm this jar has had, up to its limit', () => {
    const id = tierAt('rainChime', 50);
    const effect = effectOf(id, 'flowPerStorms');
    const state = jar();
    const base = getRates(state, true).rain;
    state.upgrades.push(id);
    expect(getRates(state, true).rain).toBe(base);
    state.stats.stormsThisJar = 10;
    expect(getRates(state, true).rain).toBeCloseTo(base * (1 + effect.perStorm * 10), 10);
    state.stats.stormsThisJar = 10_000;
    expect(getRates(state, true).rain).toBeCloseTo(base * (1 + effect.max), 10);
  });

  it('Worn Smooth steps up each time the jar is worth another Cork', () => {
    const id = tierAt('dripChannel', 50);
    const effect = effectOf(id, 'flowPerCork');
    const state = jar();
    const base = getRates(state, true).collect;
    state.upgrades.push(id);
    state.bloomThisJar = bloomForCorks(1) - 1;
    expect(getRates(state, true).collect).toBe(base);
    state.bloomThisJar = bloomForCorks(1);
    expect(getRates(state, true).collect).toBeCloseTo(base * (1 + effect.perCork), 10);
    state.bloomThisJar = bloomForCorks(12) * 1.5;
    expect(getRates(state, true).collect).toBeCloseTo(base * (1 + effect.perCork * 12), 10);
  });

  it('a jar with Worn Smooth that grows a Cork while away is paid at the rate it had when it was left', () => {
    const build = (): GameState => {
      const state = jar();
      state.upgrades.push(tierAt('dripChannel', 50));
      state.bloom = 0;
      // A few seconds short of the next Cork.
      state.bloomThisJar = bloomForCorks(3) * 0.999;
      const snap = steadySnapshot(state);
      state.water = { ...snap.steady.water };
      return state;
    };
    const played = build();
    const away = build();
    advance(played, 3600);
    applyOffline(away, 3600);
    expect(played.bloomThisJar).toBeGreaterThan(bloomForCorks(3));
    expect(away.bloom).toBeLessThanOrEqual(played.bloom);
    expect(away.bloom).toBeGreaterThan(played.bloom * 0.95);
  });

  it('Dew Point reads the fog on the tiles, and the fog the slider asks for once the jar has settled', () => {
    const id = tierAt('dewCoil', 50);
    const effect = effectOf(id, 'flowPerFog');
    const state = jar();
    state.upgrades.push('coldSaucer');
    setFogShare(state, 0.4);
    const base = getRates(state, true).condense;
    state.upgrades.push(id);
    // Settled: the slider. Right now: no fog has formed yet.
    expect(getRates(state, true).condense).toBeCloseTo(base * (1 + effect.atFull * 0.4), 10);
    expect(getRates(state).condense).toBeCloseTo(base, 10);
    advance(state, 600);
    expect(fogLevel(state)).toBeCloseTo(0.4, 2);
    expect(getRates(state).condense).toBeCloseTo(base * (1 + effect.atFull * fogLevel(state)), 8);
    // A Storm tears the fog down, and the coils lose it with everything else.
    state.upgrades.push('stormGlass');
    state.stormShare = 0.5;
    state.water.thunder = 500;
    state.water.pool -= 500;
    state.thunderCharge = 1;
    releaseStorm(state);
    expect(state.storm).not.toBeNull();
    expect(getRates(state).condense).toBeCloseTo(base, 10);
    // A bolt is valued with the fog as it is now, flows and tiles alike.
    expect(steadySnapshot(state, true, 'now').rates.condense).toBeCloseTo(base, 10);
  });

  it('pays time away what watching would have with Dew Point, while the fog is still settling', () => {
    for (const settle of [0, 1]) {
      const build = (): GameState => {
        const state = jar(['village', 'fern', 'village', 'fern', 'village']);
        state.upgrades.push('coldSaucer', tierAt('dewCoil', 50));
        setFogShare(state, 0.3);
        state.fogSettle = settle;
        const snap = steadySnapshot(state, false, 0.3 * settle);
        state.water = { ...snap.steady.water, fog: fogTarget(state) };
        state.bloom = 0;
        state.bloomThisJar = 0;
        return state;
      };
      const played = build();
      const away = build();
      advance(played, 600);
      applyOffline(away, 600);
      expect(Math.abs(away.bloom - played.bloom) / played.bloom, `settle ${settle}`).toBeLessThan(0.02);
    }
  });

  it('the last tier of a stage line turns every one of its gadgets into Bloom', () => {
    for (const { gadget } of STAGE_LINES) {
      const id = tierAt(gadget, 200);
      const effect = effectOf(id, 'bloomPerGadget');
      expect(effect.gadget).toBe(gadget);
      const state = jar();
      state.gadgets[gadget] = 200;
      const before = bloomMult(state);
      state.upgrades.push(id);
      expect(bloomMult(state)).toBeCloseTo(before * (1 + effect.perLevel * 200), 8);
      state.gadgets[gadget] = 201;
      expect(bloomMult(state)).toBeCloseTo(before * (1 + effect.perLevel * 201), 8);
    }
  });

  it('Meniscus makes the jar bigger with every Dropper, so a full jar can always take one more', () => {
    const id = tierAt('dropper', 50);
    const effect = effectOf(id, 'capacityPerGadget');
    const state = jar();
    state.bloom = 1e30;
    state.gadgets.dropper = 50;
    state.water.pool += jarCapacity(state) - totalWater(state.water);
    expect(gadgetBlocked(state, 'dropper')).toBe('full');
    expect(jarGrowth(state, 'dropper')).toBe(0);
    const plain = jarCapacity(state);
    state.upgrades.push(id);
    expect(jarCapacity(state)).toBeCloseTo(plain * (1 + effect.perLevel * 50), 8);
    // Fill it again: it is full, and still not blocked.
    state.water.pool += jarCapacity(state) - totalWater(state.water);
    expect(gadgetBlocked(state, 'dropper')).toBeNull();
    expect(jarGrowth(state, 'dropper')).toBeCloseTo(plain * effect.perLevel, 8);
    expect(buyGadget(state, 'dropper')).toBe(true);
    expect(jarCapacity(state)).toBeCloseTo(plain * (1 + effect.perLevel * 51), 8);
    // The Dropper brought the water for the room it made: the jar is still full, and not over.
    expect(totalWater(state.water)).toBeCloseTo(jarCapacity(state), 8);
    // Wellspring adds its share on top of Meniscus.
    const well = effectOf(tierAt('dropper', 200), 'capacityPerGadget');
    state.upgrades.push(tierAt('dropper', 200));
    expect(jarCapacity(state)).toBeCloseTo(plain * (1 + (effect.perLevel + well.perLevel) * 51), 8);
  });

  it('a bigger jar arrives as full as the old one was, bought as an upgrade or a Dropper at a time', () => {
    for (const fill of [0.35, 1]) {
      const state = jar();
      state.bloom = 1e40;
      state.gadgets.dropper = 60;
      // Pool Mirror reads how full the jar is, so an emptier jar would earn less.
      state.upgrades.push('lensTwin', 'dropperWide', 'dropperPipette');
      state.water.pool += jarCapacity(state) * fill - totalWater(state.water);
      const before = steadySnapshot(state).income.total;
      expect(buyUpgrade(state, tierAt('dropper', 50))).toBe(true);
      expect(jarFill(state), `fill ${fill}`).toBeCloseTo(fill, 10);
      expect(steadySnapshot(state).income.total).toBeGreaterThan(before * 1.2);
      for (let n = 0; n < 20; n++) {
        const was = jarFill(state);
        const earned = steadySnapshot(state).income.total;
        expect(buyGadget(state, 'dropper')).toBe(true);
        expect(jarFill(state)).toBeGreaterThanOrEqual(was - 1e-12);
        expect(steadySnapshot(state).income.total).toBeGreaterThan(earned);
        expect(totalWater(state.water)).toBeLessThanOrEqual(jarCapacity(state) + 1e-9);
      }
    }
  });

  it('no later tier ever lowers what the jar earns', () => {
    const later = new Set<UpgradeId>();
    for (const gadget of [...STAGE_LINES.map((row) => row.gadget), 'dropper' as const]) {
      for (const { id, count } of line(gadget)) if (count >= 50) later.add(id);
    }
    const build = (): GameState => {
      const state = jar(['village', 'dune', 'fern', 'pond', 'meadow'], 200);
      state.gadgets.dropper = 200;
      state.bloom = 1e60;
      // Everything a jar owns before the later tiers, Pool Mirror and Golden Hour among them.
      for (const id of UPGRADE_IDS) if (!later.has(id)) state.upgrades.push(id);
      state.water.pool += jarCapacity(state) * 0.8 - totalWater(state.water);
      setFogShare(state, 0.3);
      state.stats.stormsThisJar = 7;
      state.bloomThisJar = bloomForCorks(9);
      return state;
    };
    for (const id of later) {
      const state = build();
      const before = steadySnapshot(state).income.total;
      expect(buyUpgrade(state, id), id).toBe(true);
      expect(steadySnapshot(state).income.total, id).toBeGreaterThanOrEqual(before * (1 - 1e-12));
    }
  });

  it('every later tier says a number that comes from its own row', () => {
    for (const gadget of [...STAGE_LINES.map((row) => row.gadget), 'dropper' as const]) {
      for (const { id, count } of line(gadget)) {
        if (count < 50) continue;
        const def = UPGRADES[id];
        const effect = def.effect;
        const size =
          effect.kind === 'flowMult'
            ? `×${effect.mult}`
            : effect.kind === 'flowPerTile'
              ? `${Number((effect.perTile * 100).toFixed(1))}%`
              : effect.kind === 'flowPerGadget' || effect.kind === 'flowPerLevels' || effect.kind === 'bloomPerGadget' || effect.kind === 'capacityPerGadget'
                ? `${Number((effect.perLevel * 100).toFixed(1))}%`
                : effect.kind === 'flowPerKinds'
                  ? `${Number((effect.perKind * 100).toFixed(1))}%`
                  : effect.kind === 'flowPerStorms'
                    ? `${Number((effect.perStorm * 100).toFixed(1))}%`
                    : effect.kind === 'flowPerCork'
                      ? `${Number((effect.perCork * 100).toFixed(1))}%`
                      : effect.kind === 'flowPerFog'
                        ? `×${Number((1 + effect.atFull * 0.4).toFixed(2))}`
                        : null;
        expect(size, id).not.toBeNull();
        expect(def.blurb, id).toContain(size ?? '');
      }
    }
  });
});
