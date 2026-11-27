import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { FLOWS, GADGET_IDS, STAGES, UPGRADE_IDS, type GadgetId, type UpgradeId } from '../src/data/ids';
import { GADGETS } from '../src/data/gadgets';
import { WORKBENCH } from '../src/data/workbench';
import { TILES, tileNeighborBonus, tileValue } from '../src/data/tiles';
import { PLAIN_KINDS, UPGRADES, type UpgradeEffect } from '../src/data/upgrades';
import { totalWater } from '../src/sim/cycle';
import { catchDeskEvent } from '../src/sim/deskEvents';
import {
  bloomFactors,
  bloomMult,
  computeIncome,
  dropperSize,
  flowFactors,
  getRates,
  hasEffect,
  jarCapacity,
  slotWeights,
  slowestShare,
  steadySnapshot,
} from '../src/sim/derive';
import {
  applyGadget,
  buyGadget,
  buyUpgrade,
  gadgetBlocked,
  gadgetCost,
  levelTile,
  placeTile,
  previewGadget,
  setPatternNotch,
  slotUnlockCost,
  unlockSlot,
  upgradeVisible,
} from '../src/sim/economy';
import { applyOffline } from '../src/sim/offline';
import { bloomForCorks, buyWorkbench, canSeal, corksFor, sealJar } from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import { catchBolt, isRipe, releaseStorm } from '../src/sim/storm';
import { advance, setFocus, step, sweep } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { pinStickers } from './pin';

function rich(bloom = 1e12): GameState {
  const state = pinStickers(createGame(7));
  state.bloom = bloom;
  return state;
}

function settle(state: GameState): void {
  const snap = steadySnapshot(state);
  state.water = { ...snap.steady.water, thunder: state.water.thunder };
}

describe('a new jar', () => {
  it('earns Bloom without any input', () => {
    const state = createGame();
    advance(state, 30);
    expect(state.bloom).toBeGreaterThan(0);
    expect(state.bloomThisJar).toBe(state.bloom);
  });

  it('keeps its water constant while running', () => {
    const state = createGame();
    const before = totalWater(state.water);
    advance(state, 600);
    expect(totalWater(state.water)).toBeCloseTo(before, 8);
  });

  it('can afford its first gadget within the first minute when swept', () => {
    const state = createGame();
    let t = 0;
    while (state.bloom < gadgetCost(state, 'sunLens') && t < 60) {
      sweep(state, 60);
      setFocus(state, 2);
      step(state);
      t += 0.1;
    }
    expect(t).toBeLessThan(60);
  });
});

describe('gadgets', () => {
  it('cost more each time', () => {
    const state = rich();
    const first = gadgetCost(state, 'sunLens');
    expect(buyGadget(state, 'sunLens')).toBe(true);
    expect(gadgetCost(state, 'sunLens')).toBeGreaterThan(first);
  });

  it('cannot be bought without enough Bloom', () => {
    const state = createGame();
    expect(buyGadget(state, 'sunLens')).toBe(false);
    expect(state.gadgets.sunLens).toBe(0);
  });

  it('the bottleneck gadget shortens the lap more than any other', () => {
    const state = rich();
    for (let i = 0; i < 6; i++) buyGadget(state, 'rainChime');
    const snap = steadySnapshot(state);
    const stageGadgets = GADGET_IDS.filter((id) => GADGETS[id].effect.kind === 'stage');
    let best: GadgetId = 'sunLens';
    let bestGain = 0;
    for (const id of stageGadgets) {
      const preview = previewGadget(state, id);
      const gain = preview.lapBefore - preview.lapAfter;
      if (gain > bestGain) {
        bestGain = gain;
        best = id;
      }
    }
    const effect = GADGETS[best].effect;
    expect(effect.kind === 'stage' && effect.stage).toBe(snap.lap.bottleneck);
  });

  it('a preview changes nothing', () => {
    const state = rich();
    const before = JSON.stringify(state);
    previewGadget(state, 'dropper');
    previewGadget(state, 'dewCoil');
    expect(JSON.stringify(state)).toBe(before);
  });

  it('the Dropper adds water but never past capacity', () => {
    const state = rich();
    const before = totalWater(state.water);
    buyGadget(state, 'dropper');
    expect(dropperSize(state)).toBeGreaterThan(0);
    expect(totalWater(state.water)).toBeCloseTo(before + dropperSize(state), 8);
    for (let i = 0; i < 200; i++) buyGadget(state, 'dropper');
    expect(totalWater(state.water)).toBeCloseTo(jarCapacity(state), 6);
    expect(gadgetBlocked(state, 'dropper')).toBe('full');
  });

  it('respects a maximum', () => {
    const state = rich();
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    for (let i = 0; i < 10; i++) buyGadget(state, 'deskFan');
    expect(state.gadgets.deskFan).toBe(GADGETS.deskFan.max);
  });

  it('more water means proportionally more income', () => {
    const state = rich();
    const before = steadySnapshot(state).income.total;
    state.water.pool += totalWater(state.water);
    expect(steadySnapshot(state).income.total).toBeCloseTo(before * 2, 8);
  });
});

describe('upgrades', () => {
  it('appear only when their requirement is met, and only once', () => {
    const state = rich();
    expect(upgradeVisible(state, 'lensPolish')).toBe(false);
    for (let i = 0; i < 10; i++) buyGadget(state, 'sunLens');
    expect(upgradeVisible(state, 'lensPolish')).toBe(true);
    const before = getRates(state, true).evaporate;
    expect(buyUpgrade(state, 'lensPolish')).toBe(true);
    expect(getRates(state, true).evaporate).toBeCloseTo(before * 2, 10);
    expect(buyUpgrade(state, 'lensPolish')).toBe(false);
  });

  it('every upgrade can be reached and bought', () => {
    const state = rich(1e60);
    state.bloomThisJar = 1e9;
    state.stats.stormsReleased = 10;
    placeTile(state, 1, 'fern');
    placeTile(state, 3, 'village');
    // Some upgrades need another upgrade first, and the last Droppers need the upgrade that makes a full jar
    // bigger, so go round until nothing new can be bought.
    let bought = true;
    while (bought) {
      bought = false;
      for (const id of GADGET_IDS) while (state.gadgets[id] < 200 && buyGadget(state, id)) bought = true;
      for (const id of UPGRADE_IDS) if (buyUpgrade(state, id)) bought = true;
    }
    expect([...state.upgrades].sort()).toEqual([...UPGRADE_IDS].sort());
  });
});

/** The effect of an upgrade, checked to be the kind the test is about. */
function effectOf<K extends UpgradeEffect['kind']>(id: UpgradeId, kind: K): Extract<UpgradeEffect, { kind: K }> {
  const effect = UPGRADES[id].effect;
  if (effect.kind !== kind) throw new Error(`${id} is a ${effect.kind} upgrade, not ${kind}`);
  return effect as Extract<UpgradeEffect, { kind: K }>;
}

/** A jar with every slot open and the given tiles, far enough along that every tile can be planted. */
function planted(tiles: readonly ('dirt' | 'meadow' | 'fern' | 'village')[]): GameState {
  const state = rich();
  state.bloomThisJar = 1e7;
  state.slots.forEach((slot, i) => {
    slot.unlocked = true;
    slot.tile = tiles[i] ?? 'dirt';
    slot.level = 1;
  });
  return state;
}

describe('upgrades that link systems', () => {
  it('no more than half of the upgrades are plain multipliers', () => {
    const plain = UPGRADE_IDS.filter((id) => PLAIN_KINDS.includes(UPGRADES[id].effect.kind));
    expect(plain.length * 2).toBeLessThanOrEqual(UPGRADE_IDS.length);
  });

  it('Pool Mirror speeds Evaporate up by how full the jar is', () => {
    const { atFull } = effectOf('lensTwin', 'flowPerFill');
    const state = createGame();
    const before = getRates(state, true);
    state.upgrades.push('lensTwin');
    const fill = totalWater(state.water) / jarCapacity(state);
    expect(getRates(state, true).evaporate).toBeCloseTo(before.evaporate * (1 + atFull * fill), 10);
    expect(getRates(state, true).condense).toBe(before.condense);
    state.water.pool += jarCapacity(state) - totalWater(state.water);
    expect(getRates(state, true).evaporate).toBeCloseTo(before.evaporate * (1 + atFull), 10);
    // Water held back in a thunderhead still counts as water in the jar.
    state.water.thunder = state.water.pool / 2;
    state.water.pool /= 2;
    expect(getRates(state, true).evaporate).toBeCloseTo(before.evaporate * (1 + atFull), 10);
  });

  it('Wind Fins make Gust do more for Condense, and nothing without wind', () => {
    const { bonus } = effectOf('coilDouble', 'gustBonus');
    const state = createGame();
    const calm = getRates(state);
    state.upgrades.push('coilDouble');
    expect(getRates(state).condense).toBe(calm.condense);
    state.gust = 1;
    const windy = getRates(state);
    expect(windy.condense).toBeCloseTo(calm.condense * (1 + bonus), 10);
    expect(windy.rain).toBeCloseTo(calm.rain * (1 + BALANCE.gust.rainBonus), 10);
    state.gust = 0.5;
    expect(getRates(state).condense).toBeCloseTo(calm.condense * (1 + bonus * 0.5), 10);
  });

  it('Village Bells and Meadow Runnels count the tiles in the jar', () => {
    const bells = effectOf('chimeChoir', 'flowPerTile');
    const runnels = effectOf('channelBamboo', 'flowPerTile');
    const state = planted(['village', 'meadow', 'village', 'meadow', 'meadow']);
    const before = getRates(state, true);
    state.upgrades.push('chimeChoir', 'channelBamboo');
    let after = getRates(state, true);
    expect(after.rain).toBeCloseTo(before.rain * (1 + bells.perTile * 2), 10);
    expect(after.collect).toBeCloseTo(before.collect * (1 + runnels.perTile * 3), 10);
    // Replanting changes the count straight away.
    expect(placeTile(state, 1, 'village')).toBe(true);
    after = getRates(state, true);
    expect(after.rain).toBeCloseTo(before.rain * (1 + bells.perTile * 3), 10);
    expect(after.collect).toBeCloseTo(before.collect * (1 + runnels.perTile * 2), 10);
    // A tile on a locked slot does not count.
    const last = state.slots[4];
    if (last) last.unlocked = false;
    expect(getRates(state, true).collect).toBeCloseTo(before.collect * (1 + runnels.perTile * 1), 10);
  });

  it('Root Mat makes Fern Groves breathe faster for each Sun Lens', () => {
    const { perLevel } = effectOf('rootMat', 'flowPerGadget');
    const state = rich();
    const base = getRates(state, true).transpire;
    state.upgrades.push('rootMat');
    expect(getRates(state, true).transpire).toBe(base);
    for (let i = 0; i < 6; i++) buyGadget(state, 'sunLens');
    expect(getRates(state, true).transpire).toBeCloseTo(base * (1 + perLevel * 6), 10);
  });

  it('Pollinators pay each tile once for each other kind of plant next to it', () => {
    const { perNeighbor } = effectOf('pollinators', 'mixedNeighbors');
    const weights = [0.2, 0.2, 0.2, 0.2, 0.2];
    const fern = tileNeighborBonus(TILES.fern, 1);
    const bonuses = (tiles: Parameters<typeof planted>[0], owned: boolean): number[] => {
      const state = planted(tiles);
      if (owned) state.upgrades.push('pollinators');
      return computeIncome(state, 10, weights).slots.map((slot) => slot.neighborBonus);
    };
    const expectBonuses = (got: number[], want: number[]): void =>
      want.forEach((value, i) => expect(got[i]).toBeCloseTo(value, 10));

    // One kind of plant: nothing to carry.
    expectBonuses(bonuses(['meadow', 'meadow', 'meadow', 'meadow', 'meadow'], true), [0, 0, 0, 0, 0]);
    // Two Villages either side of a Meadow are one kind of pollen, not two.
    expectBonuses(bonuses(['village', 'meadow', 'village', 'meadow', 'village'], true), [1, 1, 1, 1, 1].map((n) => n * perNeighbor));
    // A Meadow between a Village and a Fern gets both, on top of the Fern's own shelter.
    expectBonuses(bonuses(['village', 'meadow', 'fern', 'meadow', 'village'], true), [
      perNeighbor,
      2 * perNeighbor + fern,
      perNeighbor,
      2 * perNeighbor + fern,
      perNeighbor,
    ]);
    // Bare dirt neither gives nor gets pollen, and nothing happens without the upgrade.
    expectBonuses(bonuses(['dirt', 'meadow', 'dirt', 'village', 'meadow'], true), [0, 0, 0, perNeighbor, perNeighbor]);
    expectBonuses(bonuses(['village', 'meadow', 'village', 'meadow', 'village'], false), [0, 0, 0, 0, 0]);
  });

  it('Golden Hour pays more the more evenly the lap is shared', () => {
    const { max } = effectOf('goldenHour', 'evenLap');
    const state = rich();
    const without = bloomMult(state);
    state.upgrades.push('goldenHour');
    const share = slowestShare(state);
    expect(share).toBeGreaterThan(0.25);
    expect(bloomMult(state)).toBeCloseTo(without * (2 - share), 10);
    // Even out the lap: the base rates differ, so the slow stages need more gadgets.
    for (let i = 0; i < 40; i++) {
      const slowest = steadySnapshot(state).lap.bottleneck;
      const gadget = GADGET_IDS.find((id) => {
        const effect = GADGETS[id].effect;
        return effect.kind === 'stage' && effect.stage === slowest;
      });
      if (gadget) applyGadget(state, gadget);
    }
    expect(slowestShare(state)).toBeLessThan(share);
    expect(bloomMult(state)).toBeGreaterThan(without * (2 - share));
    expect(bloomMult(state)).toBeLessThanOrEqual(without * (1 + max) + 1e-9);
    // It reads what is built, not the Gust of the moment.
    const calm = bloomMult(state);
    state.gust = 1;
    expect(bloomMult(state)).toBe(calm);
  });

  it('with Golden Hour, one more of any gadget never lowers income', () => {
    let seed = 99;
    const roll = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const stageGadgets = GADGET_IDS.filter((id) => GADGETS[id].effect.kind === 'stage');
    for (let round = 0; round < 60; round++) {
      const state = planted(['meadow', round % 2 ? 'fern' : 'meadow', 'village', 'meadow', round % 3 ? 'meadow' : 'fern']);
      state.upgrades.push('goldenHour', 'lensTwin', 'coilDouble', 'chimeChoir', 'channelBamboo', 'rootMat', 'pollinators');
      for (const id of stageGadgets) state.gadgets[id] = roll(45);
      state.gadgets.deskFan = roll(6);
      state.water.pool += roll(1500);
      const before = steadySnapshot(state).income.total;
      for (const id of [...stageGadgets, 'dropper', 'deskFan'] as GadgetId[]) {
        const copy = structuredClone(state);
        applyGadget(copy, id);
        expect(steadySnapshot(copy).income.total).toBeGreaterThanOrEqual(before * (1 - 1e-12));
      }
    }
  });

  it('Pipette Rack adds a share of the empty room to each Dropper', () => {
    const { share } = effectOf('dropperPipette', 'dropperRoom');
    const state = rich();
    const plain = dropperSize(state);
    state.upgrades.push('dropperPipette');
    const room = jarCapacity(state) - totalWater(state.water);
    expect(dropperSize(state)).toBeCloseTo(plain + share * room, 10);
    // A bigger jar has more room, so each Dropper adds more.
    state.workbench.push('biggerJar1');
    expect(dropperSize(state)).toBeGreaterThan(plain + share * room);
    // A full jar has no room left to share.
    state.water.pool += jarCapacity(state) - totalWater(state.water);
    expect(dropperSize(state)).toBeCloseTo(plain, 10);
  });

  it('the breakdown multiplies out to the number it explains', () => {
    const state = planted(['village', 'meadow', 'fern', 'meadow', 'village']);
    for (const id of UPGRADE_IDS) state.upgrades.push(id);
    for (const id of GADGET_IDS) state.gadgets[id] = Math.min(12, GADGETS[id].max ?? 12);
    state.workbench.push('polishedGlass');
    state.shelf.push({ bloom: 1e6, corks: 1, seconds: 600, biome: 'meadow' });
    state.effects.push({ id: 'sunbeam', remaining: 10 });
    state.gust = 0.7;
    for (const steady of [true, false]) {
      const rates = getRates(state, steady);
      for (const flow of FLOWS) {
        const product = flowFactors(state, flow, steady).reduce((mult, factor) => mult * factor.mult, 1);
        expect(BALANCE.baseRates[flow] * product).toBeCloseTo(rates[flow], 10);
      }
    }
    // Every stage shows its gadgets, and every relationship upgrade says what it is reading.
    for (const stage of STAGES) expect(flowFactors(state, stage).some((factor) => factor.from === 'gadgets')).toBe(true);
    const product = bloomFactors(state).reduce((mult, factor) => mult * factor.mult, 1);
    expect(product).toBeCloseTo(bloomMult(state), 10);
    expect(steadySnapshot(state).income.mult).toBeCloseTo(product, 10);
    const golden = bloomFactors(state).find((factor) => factor.from === 'upgrade' && factor.id === 'goldenHour');
    expect(golden && 'detail' in golden ? golden.detail?.what : null).toBe('slowestShare');
  });
});

describe('tiles', () => {
  it('rain on a meadow is worth ten times rain on dirt', () => {
    const state = createGame();
    const weights = [0, 0, 0.5, 0.5, 0];
    const income = computeIncome(state, 2, weights);
    expect(income.slots[2]?.base).toBeCloseTo(1, 10);
    expect(income.slots[3]?.base).toBeCloseTo(0.1, 10);
  });

  it('rain falls on locked ground too, and earns nothing there', () => {
    const state = rich();
    const weights = slotWeights(state);
    expect(weights).toEqual([0.2, 0.2, 0.2, 0.2, 0.2]);
    const before = computeIncome(state, 10, weights);
    expect(before.slots[0]?.rain).toBeCloseTo(2, 10);
    expect(before.slots[0]?.base).toBe(0);
    unlockSlot(state, 0);
    const after = computeIncome(state, 10, slotWeights(state));
    expect(after.total).toBeGreaterThan(before.total);
  });

  it('a village earns only on its share of the rain, however hard it rains', () => {
    const state = rich();
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    expect(placeTile(state, 1, 'village')).toBe(true);
    const def = TILES.village;
    const share = def.comfortShare ?? 0;
    expect(share).toBeGreaterThan(0);
    const calm = computeIncome(state, 10, [1 - share / 2, share / 2, 0, 0, 0]);
    expect(calm.slots[1]?.flooded).toBe(false);
    expect(calm.slots[1]?.base).toBeCloseTo(10 * (share / 2) * tileValue(def, 1), 10);
    const flood = computeIncome(state, 10, [0, 1, 0, 0, 0]);
    expect(flood.slots[1]?.flooded).toBe(true);
    expect(flood.slots[1]?.base).toBeCloseTo(10 * share * tileValue(def, 1), 10);
    // The limit is a share, so ten times the rain pays ten times as much.
    expect(computeIncome(state, 100, [0, 1, 0, 0, 0]).slots[1]?.base).toBeCloseTo(100 * share * tileValue(def, 1), 10);
    expect(levelTile(state, 1)).toBe(true);
    expect(computeIncome(state, 100, [0, 1, 0, 0, 0]).slots[1]?.base).toBeCloseTo(100 * share * tileValue(def, 2), 10);
  });

  it('a Fern Grove shelters its neighbours only as far as it is watered', () => {
    const state = rich();
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    expect(placeTile(state, 2, 'fern')).toBe(true);
    const def = TILES.fern;
    const need = def.neighborNeedsShare ?? 0;
    expect(need).toBeGreaterThan(0);
    const bonus = tileNeighborBonus(def, 1);
    const watered = computeIncome(state, 10, [0, 1 - need, need, 0, 0]);
    expect(watered.slots[1]?.neighborBonus).toBeCloseTo(bonus, 10);
    const half = computeIncome(state, 10, [0, 1 - need / 2, need / 2, 0, 0]);
    expect(half.slots[1]?.neighborBonus).toBeCloseTo(bonus / 2, 10);
    const dry = computeIncome(state, 10, [0, 1, 0, 0, 0]);
    expect(dry.slots[1]?.neighborBonus).toBe(0);
  });

  it('Overflow Lip sends the excess to the neighbours', () => {
    const state = rich();
    state.stickers = [];
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    placeTile(state, 1, 'village');
    const weights = [0, 1, 0, 0, 0];
    const without = computeIncome(state, 10, weights).total;
    expect(buyUpgrade(state, 'overflowLip')).toBe(true);
    const withLip = computeIncome(state, 10, weights);
    // Everything above the Village's share spills to slot 2 (a meadow); slot 0 is locked.
    const spilled = 10 * (1 - (TILES.village.comfortShare ?? 0));
    expect(withLip.total).toBeCloseTo(without + spilled, 8);
    expect(withLip.slots[1]?.flooded).toBe(false);
  });

  it('a fern grove boosts its neighbours and shortens the lap', () => {
    const state = rich();
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    const before = steadySnapshot(state);
    placeTile(state, 1, 'fern');
    const after = steadySnapshot(state);
    expect(after.lap.lapTime).toBeLessThan(before.lap.lapTime);
    expect(after.income.slots[2]?.neighborBonus).toBeCloseTo(0.25, 10);
    // Rain is spread across all five slots, so one fern grove takes a fifth of it.
    expect(after.fernShare).toBeCloseTo(1 / 5, 10);
  });

  it('slots unlock in order of cost', () => {
    const state = rich();
    expect(slotUnlockCost(state)).toBe(BALANCE.slots.unlockCosts[0]);
    expect(unlockSlot(state, 0)).toBe(true);
    expect(slotUnlockCost(state)).toBe(BALANCE.slots.unlockCosts[1]);
    expect(unlockSlot(state, 4)).toBe(true);
    expect(slotUnlockCost(state)).toBeNull();
    expect(unlockSlot(state, 4)).toBe(false);
  });
});

describe('the wind', () => {
  it('sweeping fills Gust and Gust decays', () => {
    const state = createGame();
    sweep(state, 10_000);
    expect(state.gust).toBe(1);
    advance(state, 5);
    expect(state.gust).toBeCloseTo(0.5, 6);
    advance(state, 20);
    expect(state.gust).toBe(0);
  });

  it('Gust speeds up Condense and Rain only', () => {
    const state = createGame();
    const calm = getRates(state);
    state.gust = 1;
    const windy = getRates(state);
    expect(windy.condense).toBeCloseTo(calm.condense * 3, 10);
    expect(windy.rain).toBeCloseTo(calm.rain * 3, 10);
    expect(windy.evaporate).toBe(calm.evaporate);
  });

  it('aiming sends a fixed share of the rain to one slot', () => {
    const state = createGame();
    setFocus(state, 2);
    const weights = slotWeights(state);
    const share = BALANCE.gust.focusShare;
    expect(weights[2]).toBeCloseTo(share + (1 - share) / 5, 10);
    expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    setFocus(state, 0);
    expect(state.focusSlot).toBeNull();
  });

  it('a Desk Fan holds a Gust floor and unlocks the pattern', () => {
    const state = rich();
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    expect(setPatternNotch(state, 2, 3)).toBe(false);
    buyGadget(state, 'deskFan');
    advance(state, 30);
    expect(state.gust).toBeCloseTo(0.2, 10);
    expect(setPatternNotch(state, 2, 3)).toBe(true);
    // Notches are 1, 3 and 1 on the open slots, which share three fifths of the rain between them.
    // Each locked slot keeps its plain fifth whatever the pattern says.
    const weights = slotWeights(state);
    [1 / 5, 0.6 / 5, (0.6 * 3) / 5, 0.6 / 5, 1 / 5].forEach((expected, i) => expect(weights[i]).toBeCloseTo(expected, 10));
  });

  it('the wind pattern can never starve the jar', () => {
    const state = rich();
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    buyGadget(state, 'deskFan');
    for (let i = 1; i <= 3; i++) setPatternNotch(state, i, 0);
    expect(state.pattern.slice(1, 4)).toEqual([BALANCE.wind.minNotch, BALANCE.wind.minNotch, BALANCE.wind.minNotch]);
    // Even a pattern forced to zero behind the sim's back still waters every open slot.
    state.pattern = [0, 0, 0, 0, 0];
    const weights = slotWeights(state);
    expect(weights.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    for (let i = 1; i <= 3; i++) expect(weights[i]).toBeGreaterThan(0);
    expect(steadySnapshot(state).income.total).toBeGreaterThan(0);
  });

  it('the wind pattern cannot win back rain from locked ground', () => {
    const state = rich();
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    buyGadget(state, 'deskFan');
    for (let i = 1; i <= 3; i++) setPatternNotch(state, i, BALANCE.wind.maxNotch);
    const weights = slotWeights(state);
    expect((weights[0] ?? 0) + (weights[4] ?? 0)).toBeCloseTo(2 / 5, 10);
  });
});

function stormReady(): GameState {
  const state = rich();
  state.bloomThisJar = BALANCE.seal.bloomPerCork;
  for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) {
    for (let i = 0; i < 10; i++) buyGadget(state, id);
  }
  buyUpgrade(state, 'stormGlass');
  return state;
}

describe('storms', () => {
  it('a thunderhead needs both water and charge to ripen', () => {
    const state = stormReady();
    advance(state, 30);
    expect(state.water.thunder).toBeGreaterThan(0);
    expect(isRipe(state)).toBe(false);
    expect(releaseStorm(state)).toBe(false);
    advance(state, 70);
    expect(isRipe(state)).toBe(true);
  });

  it('holds water back while charging, which costs steady income', () => {
    const state = stormReady();
    const before = steadySnapshot(state).income.total;
    advance(state, 100);
    expect(steadySnapshot(state).income.total).toBeLessThan(before);
  });

  it('a Storm triples Bloom, spawns bolts, and ends with the water back in the cycle', () => {
    const state = stormReady();
    advance(state, 100);
    const water = totalWater(state.water);
    expect(releaseStorm(state)).toBe(true);
    expect(state.storm?.mult).toBe(BALANCE.storm.bloomMult);
    const report = step(state);
    expect(report.income.mult).toBeCloseTo(steadySnapshot(state).income.mult * 3, 10);
    advance(state, 2);
    expect(state.storm?.bolts.length).toBeGreaterThan(0);
    let steps = 0;
    while (state.storm && steps++ < 1000) step(state);
    expect(state.storm).toBeNull();
    // The step that ends the Storm empties the thunderhead; it refills from the next step on.
    expect(state.water.thunder).toBe(0);
    expect(totalWater(state.water)).toBeCloseTo(water, 6);
    expect(state.thunderCharge).toBeLessThan(0.1);
  });

  it('catching bolts pays and builds a combo; missing resets it', () => {
    const state = stormReady();
    advance(state, 100);
    releaseStorm(state);
    const storm = state.storm;
    if (!storm) throw new Error('no storm');
    const caught: number[] = [];
    for (let i = 0; i < 40 && caught.length < 2; i++) {
      step(state);
      const bolt = storm.bolts[0];
      if (bolt) caught.push(catchBolt(state, bolt.id));
    }
    expect(caught[0]).toBeCloseTo(storm.boltValue, 8);
    expect(caught[1]).toBeCloseTo(storm.boltValue * 1.1, 8);
    expect(storm.combo).toBe(2);
    expect(catchBolt(state, 999_999)).toBe(0);
    advance(state, 4);
    expect(state.storm?.combo ?? 0).toBe(0);
    expect(state.stats.boltsMissed).toBeGreaterThan(0);
  });

  it('a Lightning Rod pays for missed bolts', () => {
    const noRod = stormReady();
    const withRod = stormReady();
    buyGadget(withRod, 'lightningRod');
    withRod.bloom = noRod.bloom;
    for (const state of [noRod, withRod]) {
      advance(state, 100);
      state.bloom = 0;
      releaseStorm(state);
      advance(state, BALANCE.storm.duration + 1);
    }
    expect(withRod.bloom).toBeGreaterThan(noRod.bloom);
  });

  it('Storm Bell releases a ripe thunderhead by itself', () => {
    const state = stormReady();
    state.stats.stormsReleased = 3;
    expect(buyUpgrade(state, 'stormBell')).toBe(true);
    advance(state, 100);
    expect(state.stats.stormsReleased).toBeGreaterThan(3);
  });
});

describe('desk events', () => {
  it('the first one appears on schedule and can be caught', () => {
    const state = createGame();
    advance(state, BALANCE.deskEvents.firstAt + 1);
    expect(state.deskEvent).not.toBeNull();
    const id = state.deskEvent?.id;
    expect(catchDeskEvent(state)).toBe(true);
    expect(id && hasEffect(state, id)).toBe(true);
    expect(state.deskEvent).toBeNull();
    expect(state.nextDeskEventIn).toBeGreaterThanOrEqual(BALANCE.deskEvents.minGap);
  });

  it('goes away if ignored, and another comes later', () => {
    const state = createGame();
    advance(state, BALANCE.deskEvents.firstAt + BALANCE.deskEvents.catchWindow + 1);
    expect(state.deskEvent).toBeNull();
    expect(state.stats.deskEventsMissed).toBe(1);
    advance(state, BALANCE.deskEvents.maxGap + 1);
    expect(state.stats.deskEventsMissed + (state.deskEvent ? 1 : 0)).toBeGreaterThanOrEqual(2);
  });

  it('a Sunbeam speeds up Evaporate and turns a Storm into a Sunshower', () => {
    const state = stormReady();
    advance(state, 100);
    const calm = getRates(state).evaporate;
    state.deskEvent = { id: 'sunbeam', expiresIn: 5 };
    catchDeskEvent(state);
    expect(getRates(state).evaporate).toBeCloseTo(calm * 7, 8);
    expect(releaseStorm(state)).toBe(true);
    expect(state.storm?.sunshower).toBe(true);
    expect(state.storm?.mult).toBe(BALANCE.storm.sunshowerMult);
    expect(state.stats.sunshowers).toBe(1);
  });

  it('a Draft pins Gust at full', () => {
    const state = createGame();
    state.deskEvent = { id: 'draft', expiresIn: 5 };
    catchDeskEvent(state);
    advance(state, 10);
    expect(state.gust).toBe(1);
    advance(state, 60);
    expect(state.gust).toBeLessThan(1);
  });
});

describe('sealing', () => {
  it('pays one Cork at the first price and one more for each doubling', () => {
    const first = BALANCE.seal.bloomPerCork;
    expect(corksFor(first - 1)).toBe(0);
    expect(corksFor(first)).toBe(1);
    expect(corksFor(first * 2 - 1)).toBe(1);
    expect(corksFor(first * 2)).toBe(2);
    expect(corksFor(first * 4)).toBe(3);
    expect(corksFor(first * 1024)).toBe(11);
    for (let corks = 1; corks <= 40; corks++) {
      expect(corksFor(bloomForCorks(corks))).toBe(corks);
      expect(corksFor(bloomForCorks(corks) * 0.999999)).toBe(corks - 1);
    }
  });

  it('resets the jar and keeps what should be kept', () => {
    const state = rich();
    state.stickers = [];
    for (let i = 0; i < 5; i++) buyGadget(state, 'sunLens');
    state.bloomThisJar = BALANCE.seal.bloomPerCork * 4.5;
    state.bloomAllTime = 4_500_000;
    state.jarTime = 1800;
    expect(canSeal(state)).toBe(true);
    expect(sealJar(state)).toBe(3);
    expect(state.corks).toBe(3);
    expect(state.bloom).toBe(0);
    expect(state.bloomThisJar).toBe(0);
    expect(state.bloomAllTime).toBe(4_500_000);
    expect(state.gadgets.sunLens).toBe(0);
    expect(state.shelf).toEqual([{ bloom: BALANCE.seal.bloomPerCork * 4.5, corks: 3, seconds: 1800, biome: 'meadow' }]);
    expect(state.stats.jarsSealed).toBe(1);
    // Three Corks is a Bronze lid.
    expect(steadySnapshot(state).income.mult).toBeCloseTo(1 + (BALANCE.shelf.grades[0]?.bonus ?? 0), 10);
  });

  it('refuses to seal a jar that is not worth a Cork', () => {
    const state = createGame();
    state.bloomThisJar = BALANCE.seal.bloomPerCork / 2;
    expect(sealJar(state)).toBe(0);
    expect(state.bloomThisJar).toBe(BALANCE.seal.bloomPerCork / 2);
  });

});

describe('numbers that should never happen', () => {
  it('does not hang or pay Corks for a Bloom total that is not a number', () => {
    expect(corksFor(Number.POSITIVE_INFINITY)).toBe(0);
    expect(corksFor(Number.NaN)).toBe(0);
    expect(corksFor(-1)).toBe(0);
  });

  it('ends a Storm that exists without thunderheads', () => {
    const state = createGame();
    state.storm = { remaining: 5, mult: 3, sunshower: false, combo: 0, nextBoltIn: 1, bolts: [], boltValue: 1, boltMult: 1 };
    state.water.thunder = 10;
    const before = totalWater(state.water);
    advance(state, 1);
    expect(state.storm).toBeNull();
    expect(state.water.thunder).toBe(0);
    expect(totalWater(state.water)).toBeCloseTo(before, 8);
  });
});

describe('offline progress', () => {
  it('pays the same as leaving the jar running untouched', () => {
    const played = rich(0);
    const away = rich(0);
    for (const state of [played, away]) {
      state.bloom = 1e9;
      for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel', 'dropper'] as const) {
        for (let i = 0; i < 8; i++) buyGadget(state, id);
      }
      state.bloomThisJar = BALANCE.seal.bloomPerCork;
      buyGadget(state, 'deskFan');
      placeTile(state, 1, 'fern');
      state.bloom = 0;
      state.bloomThisJar = 0;
      // Keep desk events out of the comparison: nobody is there to catch them either way.
      state.nextDeskEventIn = 1e9;
      settle(state);
    }
    const seconds = 3600;
    advance(played, seconds);
    const report = applyOffline(away, seconds);
    expect(report.seconds).toBe(seconds);
    expect(report.bloom).toBeGreaterThan(0);
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.01);
  });

  it('pays the same with every upgrade that links systems owned', () => {
    const build = (): GameState => {
      const state = planted(['village', 'meadow', 'fern', 'meadow', 'village']);
      for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 26;
      state.gadgets.deskFan = 3;
      state.pattern = [1, 2, 3, 2, 1];
      state.water.pool += 900;
      for (const id of UPGRADE_IDS) {
        if (!PLAIN_KINDS.includes(UPGRADES[id].effect.kind) && id !== 'stormGlass' && id !== 'stormBell') state.upgrades.push(id);
      }
      state.bloom = 0;
      // A jar already worth a good many Corks, and too far from the next one to reach it in the hour:
      // time away is paid at the rate the jar had when it was left.
      state.bloomThisJar = 1.5e12;
      state.nextDeskEventIn = 1e9;
      settle(state);
      return state;
    };
    const played = build();
    const away = build();
    advance(played, 3600);
    applyOffline(away, 3600);
    expect(played.bloom).toBeGreaterThan(0);
    expect(played.bloom).toBeLessThan(1e11);
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.01);
  });

  it('matches the running jar when a Storm Bell keeps setting Storms off', () => {
    for (const share of [0.1, 0.5, 1]) {
      const played = stormReady();
      const away = stormReady();
      for (const state of [played, away]) {
        state.upgrades.push('stormBell');
        buyGadget(state, 'lightningRod');
        state.stormShare = share;
        state.nextDeskEventIn = 1e9;
        // Start both from the middle of ordinary play rather than from a fresh, uncharged thunderhead.
        advance(state, 300);
        state.bloom = 0;
        state.bloomThisJar = 0;
        state.bloomAllTime = 0;
      }
      const seconds = 2 * 3600;
      advance(played, seconds);
      const report = applyOffline(away, seconds);
      expect(report.storms).toBeGreaterThan(10);
      expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.03);
    }
  });

  it('a short absence does not hand out a full thunderhead', () => {
    const state = stormReady();
    const seconds = BALANCE.offline.minSeconds + 1;
    applyOffline(state, seconds);
    expect(state.thunderCharge).toBeCloseTo(seconds / BALANCE.thunder.chargeSeconds, 6);
    expect(state.thunderCharge).toBeLessThan(1);
    expect(isRipe(state)).toBe(false);
  });

  it('pays for any gap when the caller asks, and for none that is not a number', () => {
    const state = createGame();
    expect(applyOffline(state, 10, 0).bloom).toBeGreaterThan(0);
    expect(applyOffline(state, Number.NaN, 0).bloom).toBe(0);
    expect(applyOffline(state, Number.POSITIVE_INFINITY, 0).bloom).toBe(0);
  });

  it('is capped, and ignores very short absences', () => {
    const state = createGame();
    expect(applyOffline(state, 5).bloom).toBe(0);
    const report = applyOffline(state, 100 * 3600);
    expect(report.capped).toBe(true);
    expect(report.seconds).toBe(BALANCE.offline.capSeconds);
    state.corks = WORKBENCH.nightLight.cost;
    expect(buyWorkbench(state, 'nightLight')).toBe(true);
    const light = WORKBENCH.nightLight.effect;
    expect(applyOffline(state, 100 * 3600).seconds).toBe(light.kind === 'offlineCap' ? light.seconds : -1);
  });

  it('conserves water and clears anything that needed a player', () => {
    const state = stormReady();
    advance(state, 100);
    releaseStorm(state);
    state.deskEvent = { id: 'draft', expiresIn: 5 };
    const before = totalWater(state.water);
    applyOffline(state, 7200);
    expect(totalWater(state.water)).toBeCloseTo(before, 6);
    expect(state.storm).toBeNull();
    expect(state.deskEvent).toBeNull();
  });
});
