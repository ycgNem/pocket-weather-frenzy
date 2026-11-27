import { describe, expect, it } from 'vitest';
import { BIOMES, FIRST_BIOME, tileGrowsIn } from '../src/data/biomes';
import { GADGETS } from '../src/data/gadgets';
import { BANDS, HEAT, HEAT_MAX, HEAT_MIN, PUMP_PAIRS, bandMult, stepName } from '../src/data/heat';
import { BAND_IDS, BIOME_IDS, BLOOM_SOURCES, TILE_IDS, type BandId, type TileId } from '../src/data/ids';
import { TILES, tileHasMeter, tileRules, tileThawMult } from '../src/data/tiles';
import { SAVE_VERSION, deserialize, hydrate, serialize } from '../src/save/save';
import {
  bandStep,
  flowFactors,
  getRates,
  groundWarmth,
  heatOn,
  packTrend,
  pumpsInUse,
  rawHeat,
  slotWeights,
  snowing,
  steadySnapshot,
  thawing,
} from '../src/sim/derive';
import { buyGadget, canPump, gadgetVisible, placeTile, pumpHeat, tileVisible } from '../src/sim/economy';
import { tickDryness } from '../src/sim/land';
import { applyOffline } from '../src/sim/offline';
import { bloomForCorks, sealJar } from '../src/sim/prestige';
import { advance } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { STAGE_GADGETS, jarOf, plant } from './jars';

const ALPINE = BIOMES.alpine;
const CLIMATE = ALPINE.heat ?? { ground: 0, lowSky: 0, highSky: 0 };
const GROUND_PAIR = PUMP_PAIRS.findIndex(([lower]) => lower === 'ground');
const SKY_PAIR = PUMP_PAIRS.findIndex(([, upper]) => upper === 'highSky');

/** An Alpine jar with this many Heat Pumps, planted as given. */
function alpine(pumps = 0, tiles: readonly TileId[] = [], levels: readonly number[] = []): GameState {
  const state = plant(jarOf('alpine'), tiles, levels);
  state.gadgets.heatPump = pumps;
  return state;
}

const steps = (state: GameState): Record<BandId, number> => ({
  ground: bandStep(state, 'ground'),
  lowSky: bandStep(state, 'lowSky'),
  highSky: bandStep(state, 'highSky'),
});

const sum = (heat: Record<BandId, number> | null): number => (heat ? heat.ground + heat.lowSky + heat.highSky : 0);

describe('temperature: the table', () => {
  it('every band drives one flow, Mild changes nothing, and each band leans one way all along the scale', () => {
    const flows = new Set(BAND_IDS.map((band) => BANDS[band].flow));
    expect(flows.size).toBe(BAND_IDS.length);
    for (const band of BAND_IDS) {
      expect(BANDS[band].mult).toHaveLength(HEAT_MAX - HEAT_MIN + 1);
      expect(bandMult(band, 0)).toBe(1);
      const up = bandMult(band, HEAT_MAX) > bandMult(band, HEAT_MIN);
      for (let step = HEAT_MIN; step < HEAT_MAX; step++) {
        const a = bandMult(band, step);
        const b = bandMult(band, step + 1);
        expect(a).toBeGreaterThan(0);
        expect(up ? b > a : b < a, `${band} ${step}`).toBe(true);
      }
    }
    // The ground and the high sky both want warmth, and the low sky wants to be rid of it.
    expect(bandMult('ground', HEAT_MAX)).toBeGreaterThan(1);
    expect(bandMult('highSky', HEAT_MAX)).toBeGreaterThan(1);
    expect(bandMult('lowSky', HEAT_MIN)).toBeGreaterThan(1);
    expect(stepName(HEAT_MIN)).toBe('Frozen');
    expect(stepName(0)).toBe('Mild');
    expect(stepName(HEAT_MAX)).toBe('Hot');
    expect(stepName(99)).toBe('Hot');
  });

  it('snow settles on colder ground than melts it, with no step between where it could do both or neither', () => {
    expect(HEAT.thawAt).toBe(HEAT.packAt + 1);
    expect(HEAT.snowAt).toBeGreaterThanOrEqual(HEAT_MIN);
  });

  it('only a kind of jar with a climate has temperature, and its climate is on the scale', () => {
    for (const id of BIOME_IDS) {
      const state = jarOf(id);
      const climate = BIOMES[id].heat;
      expect(heatOn(state), id).toBe(climate !== undefined);
      if (!climate) {
        expect(rawHeat(state), id).toBeNull();
        for (const band of BAND_IDS) expect(bandStep(state, band), id).toBe(0);
        continue;
      }
      for (const band of BAND_IDS) {
        expect(climate[band], id).toBeGreaterThanOrEqual(HEAT_MIN);
        expect(climate[band], id).toBeLessThanOrEqual(HEAT_MAX);
      }
    }
    expect(heatOn(jarOf('alpine'))).toBe(true);
  });
});

describe('temperature in a jar', () => {
  it('a jar without it runs as it always did: no factor, no pump on offer, nothing to move', () => {
    const state = jarOf(FIRST_BIOME);
    state.bloom = 1e30;
    state.bloomThisJar = 1e12;
    for (const flow of ['evaporate', 'condense', 'rain', 'collect'] as const) {
      expect(flowFactors(state, flow).some((factor) => factor.from === 'heat')).toBe(false);
    }
    expect(gadgetVisible(state, 'heatPump')).toBe(false);
    expect(buyGadget(state, 'heatPump')).toBe(false);
    state.gadgets.heatPump = 4;
    PUMP_PAIRS.forEach((_, pair) => {
      expect(canPump(state, pair, true)).toBe(false);
      expect(canPump(state, pair, false)).toBe(false);
    });
    expect(snowing(state)).toBe(false);
    expect(thawing(state)).toBe(false);
  });

  it('an Alpine jar starts at its climate, and each band multiplies its own flow and no other', () => {
    const plain = jarOf(FIRST_BIOME);
    const here = alpine();
    expect(steps(here)).toEqual(CLIMATE);
    const before = getRates(plain, true);
    const after = getRates(here, true);
    for (const band of BAND_IDS) {
      const flow = BANDS[band].flow;
      const mult = bandMult(band, CLIMATE[band]);
      expect(after[flow]).toBeCloseTo(before[flow] * mult, 12);
      const factor = flowFactors(here, flow).find((entry) => entry.from === 'heat');
      if (mult === 1) expect(factor).toBeUndefined();
      else expect(factor).toEqual({ from: 'heat', band, step: CLIMATE[band], mult });
    }
    expect(after.collect).toBeCloseTo(before.collect, 12);
    // It is a cold jar: slower than a Meadow jar until the heat is moved.
    expect(after.evaporate).toBeLessThan(before.evaporate);
    expect(snowing(here)).toBe(true);
    expect(thawing(here)).toBe(false);
  });

  it('the Heat Pump is sold only where there is heat to move, and no more of them than the scale has use for', () => {
    const here = alpine();
    here.bloom = 1e30;
    expect(gadgetVisible(here, 'heatPump')).toBe(true);
    const most = GADGETS.heatPump.max ?? 0;
    expect(most).toBeGreaterThan(0);
    for (let i = 0; i < most; i++) expect(buyGadget(here, 'heatPump')).toBe(true);
    expect(buyGadget(here, 'heatPump')).toBe(false);
    expect(here.gadgets.heatPump).toBe(most);
    // Buying one moves nothing by itself.
    expect(steps(here)).toEqual(CLIMATE);
  });

  it('a pump moves one step between two bands that touch, and the heat in the jar never changes', () => {
    // Two Hot Springs give the ground something to send.
    const state = alpine(2, ['hotSpring', 'hotSpring', 'meadow', 'meadow', 'meadow']);
    const rest = steps(state);
    const total = sum(rawHeat(state));
    expect(pumpsInUse(state)).toBe(0);
    // Up from the ground to the low sky.
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    expect(steps(state)).toEqual({ ...rest, ground: rest.ground - 1, lowSky: rest.lowSky + 1 });
    expect(sum(rawHeat(state))).toBe(total);
    expect(pumpsInUse(state)).toBe(1);
    // And on up to the high sky.
    expect(pumpHeat(state, SKY_PAIR, false)).toBe(true);
    expect(steps(state)).toEqual({ ground: rest.ground - 1, lowSky: rest.lowSky, highSky: rest.highSky + 1 });
    expect(sum(rawHeat(state))).toBe(total);
    expect(pumpsInUse(state)).toBe(2);
    // Both pumps are at work, so nothing else can be moved.
    expect(canPump(state, GROUND_PAIR, false)).toBe(false);
    expect(canPump(state, SKY_PAIR, false)).toBe(false);
    // Sending a step back frees a pump, which can then work somewhere else.
    expect(pumpHeat(state, SKY_PAIR, true)).toBe(true);
    expect(pumpsInUse(state)).toBe(1);
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    expect(steps(state)).toEqual({ ...rest, ground: rest.ground - 2, lowSky: rest.lowSky + 2 });
    expect(sum(rawHeat(state))).toBe(total);
    expect(pumpsInUse(state)).toBe(2);
  });

  it('with no pump nothing moves, and no band can be pushed past the ends of the scale', () => {
    const none = alpine(0);
    PUMP_PAIRS.forEach((_, pair) => {
      expect(pumpHeat(none, pair, true)).toBe(false);
      expect(pumpHeat(none, pair, false)).toBe(false);
    });
    const state = alpine(4);
    // The high sky is Frozen already: it has nothing left to give.
    expect(CLIMATE.highSky).toBe(HEAT_MIN);
    expect(canPump(state, SKY_PAIR, true)).toBe(false);
    // The low sky can be emptied down to Frozen and no further, and so can the ground.
    let moved = 0;
    while (pumpHeat(state, GROUND_PAIR, true)) moved += 1;
    expect(moved).toBe(Math.min(4, CLIMATE.lowSky - HEAT_MIN, HEAT_MAX - CLIMATE.ground));
    const up = alpine(4);
    moved = 0;
    while (pumpHeat(up, GROUND_PAIR, false)) moved += 1;
    expect(moved).toBe(Math.min(4, CLIMATE.ground - HEAT_MIN, HEAT_MAX - CLIMATE.lowSky));
    expect(bandStep(up, 'ground')).toBeGreaterThanOrEqual(HEAT_MIN);
    for (const band of BAND_IDS) {
      expect(bandStep(state, band)).toBeGreaterThanOrEqual(HEAT_MIN);
      expect(bandStep(state, band)).toBeLessThanOrEqual(HEAT_MAX);
    }
  });

  it('the pumps carry heat to where the jar is slowest: up to the high sky for Rain, and the ground pays', () => {
    const rest = alpine(2, ['hotSpring', 'hotSpring', 'meadow', 'meadow', 'meadow']);
    const sent = structuredClone(rest);
    expect(pumpHeat(sent, GROUND_PAIR, false)).toBe(true);
    expect(pumpHeat(sent, SKY_PAIR, false)).toBe(true);
    expect(getRates(sent, true).rain).toBeGreaterThan(getRates(rest, true).rain);
    expect(getRates(sent, true).evaporate).toBeLessThan(getRates(rest, true).evaporate);
    expect(getRates(sent, true).condense).toBeCloseTo(getRates(rest, true).condense, 12);
    // Heat left lying in the low sky is the worst of both: it only slows Condense.
    const parked = structuredClone(rest);
    pumpHeat(parked, GROUND_PAIR, false);
    expect(getRates(parked, true).condense).toBeLessThan(getRates(rest, true).condense);
    expect(steadySnapshot(parked).income.total).toBeLessThan(steadySnapshot(rest).income.total);
  });

  it('sealing puts the pumps away, and the next jar starts at its own climate', () => {
    const state = alpine(2);
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    state.bloomThisJar = bloomForCorks(1);
    expect(sealJar(state, 'alpine')).toBe(1);
    expect(state.gadgets.heatPump).toBe(0);
    expect(pumpsInUse(state)).toBe(0);
    expect(steps(state)).toEqual(CLIMATE);
  });
});

describe('the Hot Spring', () => {
  it('makes heat: the ground stands a step warmer for each one, and the Geyser makes two', () => {
    const none = alpine(0, ['meadow', 'meadow', 'meadow', 'meadow', 'meadow']);
    const one = alpine(0, ['hotSpring', 'meadow', 'meadow', 'meadow', 'meadow']);
    const two = alpine(0, ['hotSpring', 'meadow', 'hotSpring', 'meadow', 'meadow']);
    expect(groundWarmth(none)).toBe(0);
    expect(groundWarmth(one)).toBe(1);
    expect(steps(one)).toEqual({ ...CLIMATE, ground: CLIMATE.ground + 1 });
    expect(steps(two).ground).toBe(CLIMATE.ground + 2);
    expect(sum(rawHeat(two))).toBe(sum(rawHeat(none)) + 2);
    const geyser = alpine(0, ['hotSpring', 'meadow', 'meadow', 'meadow', 'meadow'], [10]);
    expect(tileRules(TILES.hotSpring, 10).warmth).toBe(2);
    expect(steps(geyser).ground).toBe(CLIMATE.ground + 2);
    // A closed slot warms nothing.
    const closed = one.slots[0];
    if (closed) closed.unlocked = false;
    expect(groundWarmth(one)).toBe(0);
  });

  it('the scale still has ends: heat past Hot is wasted, and can be pumped away', () => {
    const state = alpine(2, ['hotSpring', 'hotSpring', 'hotSpring', 'hotSpring', 'meadow'], [10, 10, 1, 1, 1]);
    expect(rawHeat(state)?.ground).toBeGreaterThan(HEAT_MAX);
    expect(bandStep(state, 'ground')).toBe(HEAT_MAX);
    // Nothing more can be brought down to it, but what it has can be sent up.
    expect(canPump(state, GROUND_PAIR, true)).toBe(false);
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    expect(bandStep(state, 'lowSky')).toBe(CLIMATE.lowSky + 1);
  });

  it('pulling one up takes back the heat a pump was sending away from it: heat is never made', () => {
    const state = alpine(2, ['hotSpring', 'meadow', 'meadow', 'meadow', 'meadow']);
    state.bloom = 1e12;
    state.bloomThisJar = 1e9;
    // Ground Mild with the spring. Both pumps send its heat up, and the ground is Frozen.
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    expect(steps(state)).toEqual({ ...CLIMATE, ground: HEAT_MIN, lowSky: CLIMATE.lowSky + 2 });
    const before = sum(rawHeat(state));
    expect(placeTile(state, 0, 'meadow')).toBe(true);
    // The ground is Cold without the spring and has one step to give, which it had already given.
    expect(rawHeat(state)?.ground).toBeGreaterThanOrEqual(HEAT_MIN);
    expect(sum(rawHeat(state))).toBe(before - 1);
    expect(steps(state)).toEqual({ ...CLIMATE, ground: CLIMATE.ground - 1, lowSky: CLIMATE.lowSky + 1 });
    const two = alpine(2, ['hotSpring', 'hotSpring', 'meadow', 'meadow', 'meadow']);
    two.bloom = 1e12;
    two.bloomThisJar = 1e9;
    pumpHeat(two, GROUND_PAIR, false);
    pumpHeat(two, GROUND_PAIR, false);
    expect(steps(two).ground).toBe(CLIMATE.ground);
    placeTile(two, 0, 'meadow');
    placeTile(two, 1, 'meadow');
    expect(pumpsInUse(two)).toBe(1);
    expect(steps(two)).toEqual({ ...CLIMATE, ground: HEAT_MIN, lowSky: CLIMATE.lowSky + 1 });
  });

  it('Steam Vents speed up Evaporate', () => {
    const plain = alpine(0, ['hotSpring', 'meadow', 'meadow', 'meadow', 'meadow'], [4]);
    const vents = alpine(0, ['hotSpring', 'meadow', 'meadow', 'meadow', 'meadow'], [5]);
    expect(getRates(vents, true).evaporate).toBeGreaterThan(getRates(plain, true).evaporate);
  });
});

describe('the Peak', () => {
  const peaks = (pumps = 2, level = 1): GameState => alpine(pumps, ['peak', 'meadow', 'peak', 'meadow', 'meadow'], [level, 1, level, 1, 1]);
  const pack = (state: GameState): number => state.slots[0]?.dry ?? -1;
  /** Hot Springs in place of this many of the Meadows: each one warms the ground a step. */
  const springs = (state: GameState, count: number): GameState => {
    for (const index of [1, 3, 4].slice(0, count)) {
      const slot = state.slots[index];
      if (slot) slot.tile = 'hotSpring';
    }
    return state;
  };

  it('a tile keeps one kind of meter at most, and a tile that holds snow has every number it needs', () => {
    for (const id of TILE_IDS) {
      for (const level of [1, 5, 10]) {
        const def = tileRules(TILES[id], level);
        const kinds = [def.dryShare !== undefined, def.storeShare !== undefined, def.strikeFill === true, def.thawBonus !== undefined];
        expect(kinds.filter(Boolean).length, id).toBeLessThanOrEqual(1);
        expect(tileHasMeter(def), id).toBe(kinds.some(Boolean));
        if (def.thawBonus === undefined) continue;
        expect(def.thawBonus, id).toBeGreaterThan(0);
        expect(def.packSeconds, id).toBeGreaterThan(0);
        expect(def.meltSeconds, id).toBeGreaterThan(0);
      }
    }
  });

  it('snow builds in a straight line while it snows on cold ground, and one long step equals many short', () => {
    const state = peaks();
    const seconds = TILES.peak.packSeconds ?? 0;
    expect(packTrend(state, TILES.peak)).toBe(1);
    const weights = slotWeights(state, false);
    tickDryness(state, weights, seconds / 4);
    expect(pack(state)).toBeCloseTo(0.25, 9);
    const stepped = peaks();
    for (let i = 0; i < 300; i++) tickDryness(stepped, weights, seconds / 4 / 300);
    expect(pack(stepped)).toBeCloseTo(0.25, 9);
    tickDryness(state, weights, seconds * 5);
    expect(pack(state)).toBe(1);
    // A Meadow next to it keeps no snow.
    expect(state.slots[1]?.dry).toBe(0);
  });

  it('one Hot Spring is enough to melt it, and Snow Line halves the wait for the next', () => {
    const state = peaks();
    const weights = slotWeights(state, false);
    tickDryness(state, weights, 30);
    const before = pack(state);
    expect(before).toBeCloseTo(30 / (TILES.peak.packSeconds ?? 1), 9);
    springs(state, 1);
    expect(bandStep(state, 'ground')).toBe(HEAT.thawAt);
    expect(packTrend(state, tileRules(TILES.peak, 1))).toBe(-1);
    tickDryness(state, weights, 1);
    expect(pack(state)).toBeLessThan(before);
    // A pump sends the spring's step up, and the snow builds again.
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    expect(packTrend(state, tileRules(TILES.peak, 1))).toBe(1);
    expect(tileRules(TILES.peak, 5).packSeconds).toBe((TILES.peak.packSeconds ?? 0) / 2);
    const high = peaks(2, 5);
    tickDryness(high, weights, 30);
    expect(pack(high)).toBeCloseTo(before * 2, 9);
  });

  it('no snow falls once the high sky is warmed, however cold the ground', () => {
    const state = peaks();
    // The ground's one step goes up through the low sky.
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    expect(pumpHeat(state, SKY_PAIR, false)).toBe(true);
    expect(bandStep(state, 'ground')).toBe(HEAT_MIN);
    expect(snowing(state)).toBe(false);
    tickDryness(state, slotWeights(state, false), 500);
    expect(pack(state)).toBe(0);
    // And what had already settled lies as it is: nothing builds it and nothing melts it.
    const slot = state.slots[0];
    if (slot) slot.dry = 0.4;
    expect(packTrend(state, TILES.peak)).toBe(0);
    tickDryness(state, slotWeights(state, false), 500);
    expect(pack(state)).toBe(0.4);
  });

  it('warm ground melts it in a straight line, and the melt is what pays', () => {
    const state = peaks();
    for (const slot of state.slots) if (slot.tile === 'peak') slot.dry = 1;
    const cold = advance(structuredClone(state), 0.1).income;
    expect(cold.thaw).toBe(0);
    expect(cold.slots[0]?.thaw).toBe(1);
    springs(state, 2);
    expect(thawing(state)).toBe(true);
    expect(packTrend(state, TILES.peak)).toBe(-1);
    // The settled picture never counts a melt: the snow is soon gone.
    expect(steadySnapshot(state).income.thaw).toBe(0);
    expect(steadySnapshot(state).income.slots[0]?.thaw).toBe(1);
    const first = advance(state, 0.1).income;
    const bonus = TILES.peak.thawBonus ?? 0;
    expect(first.slots[0]?.thaw).toBeCloseTo(1 + bonus, 6);
    expect(first.slots[1]?.thaw).toBe(1);
    expect(first.thaw).toBeGreaterThan(0);
    expect(first.thaw).toBeLessThan(first.total);
    expect(tileThawMult(TILES.peak, 0.5)).toBeCloseTo(1 + bonus / 2, 12);
    const melt = TILES.peak.meltSeconds ?? 0;
    advance(state, melt / 2 - 0.1);
    expect(pack(state)).toBeCloseTo(0.5, 6);
    advance(state, melt / 2 + 1);
    expect(pack(state)).toBe(0);
    expect(advance(state, 0.1).income.thaw).toBe(0);
  });

  it('what the melt paid is counted as its own, and the parts still add up', () => {
    const state = peaks();
    for (const slot of state.slots) if (slot.tile === 'peak') slot.dry = 1;
    const before = state.bloomThisJar;
    springs(state, 2);
    advance(state, 40);
    expect(state.earned.thaw).toBeGreaterThan(0);
    let parts = 0;
    for (const source of BLOOM_SOURCES) parts += state.earned[source];
    expect(parts).toBeCloseTo(state.bloomThisJar - before, 4);
  });

  it('Long Winter makes the melt last twice as long', () => {
    expect(tileRules(TILES.peak, 10).meltSeconds).toBe((TILES.peak.meltSeconds ?? 0) * 2);
    const state = peaks(2, 10);
    for (const slot of state.slots) if (slot.tile === 'peak') slot.dry = 1;
    springs(state, 2);
    advance(state, TILES.peak.meltSeconds ?? 0);
    expect(pack(state)).toBeCloseTo(0.5, 6);
  });

  it('grows in an Alpine Jar and nowhere else, like the Hot Spring', () => {
    for (const tile of ['peak', 'hotSpring'] as const) {
      for (const id of BIOME_IDS) expect(tileGrowsIn(tile, id), `${tile} in ${id}`).toBe(id === 'alpine');
      const here = jarOf('alpine');
      const plain = jarOf(FIRST_BIOME);
      for (const state of [here, plain]) state.bloomThisJar = 1e9;
      expect(tileVisible(here, tile)).toBe(true);
      expect(tileVisible(plain, tile)).toBe(false);
    }
    expect(ALPINE.tiles).toEqual(['peak', 'hotSpring']);
  });
});

describe('the Alpine Jar: time away and saves', () => {
  const build = (): GameState => {
    const state = alpine(2, ['peak', 'hotSpring', 'peak', 'fern', 'hotSpring'], [3, 4, 2, 1, 2]);
    for (const id of STAGE_GADGETS) state.gadgets[id] = 10;
    state.gadgets.deskFan = 2;
    state.water.pool += 600;
    state.bloomThisJar = 1.5e12;
    return state;
  };
  const settle = (state: GameState, seconds: number): GameState => {
    advance(state, seconds);
    state.bloom = 0;
    state.bloomAllTime = 0;
    return state;
  };
  /** Sends the Hot Springs' two steps up and away, so the ground is Cold again and the snow can build. */
  const chill = (state: GameState): GameState => {
    expect(thawing(state)).toBe(true);
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    expect(packTrend(state, TILES.peak)).toBe(1);
    return state;
  };

  it('left in the cold it is paid what it would have earned running, and its snow lies deep', () => {
    const played = settle(chill(build()), 600);
    const away = settle(chill(build()), 600);
    advance(played, 3600);
    const report = applyOffline(away, 3600);
    expect(report.bloom).toBeGreaterThan(0);
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.01);
    expect(away.slots[0]?.dry).toBe(1);
    expect(played.slots[0]?.dry).toBe(1);
  });

  it('left in the middle of a Thaw it is paid for the melt that was still to come, and no more', () => {
    const start = (): GameState => {
      const state = settle(chill(build()), 600);
      // Both pumps are stood down and the springs' heat comes back to the ground: Cold to Warm.
      expect(pumpHeat(state, GROUND_PAIR, true)).toBe(true);
      expect(pumpHeat(state, GROUND_PAIR, true)).toBe(true);
      expect(thawing(state)).toBe(true);
      return settle(state, 5);
    };
    const played = start();
    const away = start();
    expect(away.slots[0]?.dry).toBeGreaterThan(0.5);
    advance(played, 900);
    applyOffline(away, 900);
    expect(played.earned.thaw).toBeGreaterThan(0);
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.03);
    expect(away.bloom).toBeLessThanOrEqual(played.bloom * 1.03);
    expect(away.slots[0]?.dry).toBe(0);
    // A night later there is nothing more to melt, and the pay is the settled pay.
    const later = structuredClone(away);
    later.bloom = 0;
    const settled = steadySnapshot(later).income.total;
    applyOffline(later, 3600);
    expect(later.bloom).toBeCloseTo(settled * 3600, -2);
  });

  it('comes back from a save as it was, pumps and snow included', () => {
    const state = settle(chill(build()), 45);
    const loaded = deserialize(serialize(state, 1))?.state;
    expect(loaded).toEqual(state);
    expect(loaded?.pumped).toEqual(state.pumped);
    expect(loaded?.slots[0]?.dry).toBeGreaterThan(0);
  });

  it('a save cannot have more heat moved than it has pumps for, or any in a jar without temperature', () => {
    const state = alpine(2);
    expect(pumpHeat(state, GROUND_PAIR, false)).toBe(true);
    const raw = JSON.parse(serialize(state, 1)).state;
    expect(hydrate(raw).pumped).toEqual(state.pumped);
    expect(pumpsInUse(hydrate({ ...raw, pumped: [2, -2] }))).toBe(0);
    expect(pumpsInUse(hydrate({ ...raw, pumped: ['x', 1e9] }))).toBe(0);
    expect(pumpsInUse(hydrate({ ...raw, pumped: undefined }))).toBe(0);
    expect(pumpsInUse(hydrate({ ...raw, biome: FIRST_BIOME }))).toBe(0);
  });

  it('a save from before temperature loads with every pump at rest', () => {
    const state = jarOf('desert');
    const old = JSON.parse(serialize(state, 1));
    delete old.state.pumped;
    delete old.state.earned.thaw;
    delete old.state.earnedAllTime.thaw;
    const loaded = deserialize(JSON.stringify({ ...old, v: 8 }))?.state;
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(9);
    expect(loaded?.pumped).toEqual(PUMP_PAIRS.map(() => 0));
    expect(loaded?.earned.thaw).toBe(0);
    expect(loaded?.biome).toBe('desert');
  });
});
