import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import { GADGETS } from '../src/data/gadgets';
import { GADGET_IDS, RESERVOIRS, WORKBENCH_BRANCHES, WORKBENCH_IDS, type TileId, type WorkbenchId } from '../src/data/ids';
import { TILES } from '../src/data/tiles';
import { PLAIN_WORKBENCH_KINDS, WORKBENCH, workbenchRequires, type WorkbenchEffect } from '../src/data/workbench';
import { totalWater } from '../src/sim/cycle';
import {
  bloomFactors,
  bloomMult,
  comfortShare,
  computeIncome,
  dropperSize,
  getRates,
  gustBonus,
  jarCapacity,
  lidGrade,
  offlineCap,
  rodEfficiency,
  shelfBonus,
  slotWeights,
  steadySnapshot,
} from '../src/sim/derive';
import {
  buyGadget,
  buyGadgets,
  buyUpgrade,
  gadgetBulk,
  gadgetCost,
  placeTile,
  runAutoBuy,
  setAutoBuy,
} from '../src/sim/economy';
import { applyOffline } from '../src/sim/offline';
import {
  bloomForCorks,
  branchNodes,
  buyWorkbench,
  keepBestJars,
  sealJar,
  workbenchBlocked,
  wouldShelve,
} from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import { boltInterval, catchBolt, chargeSeconds, releaseStorm, stormDuration, thunderEnabled } from '../src/sim/storm';
import { advance, setFocus, step } from '../src/sim/tick';
import type { GameState, ShelfJar } from '../src/sim/types';
import { pinStickers } from './pin';

function effectOf<K extends WorkbenchEffect['kind']>(id: WorkbenchId, kind: K): Extract<WorkbenchEffect, { kind: K }> {
  const effect = WORKBENCH[id].effect;
  if (effect.kind !== kind) throw new Error(`${id} is a ${effect.kind} node, not ${kind}`);
  return effect as Extract<WorkbenchEffect, { kind: K }>;
}

function rich(...nodes: WorkbenchId[]): GameState {
  const state = pinStickers(createGame(7));
  state.bloom = 1e12;
  state.workbench.push(...nodes);
  return state;
}

/** A jar with every slot open and the given tiles. */
function planted(tiles: readonly TileId[], ...nodes: WorkbenchId[]): GameState {
  const state = rich(...nodes);
  state.bloomThisJar = 1e7;
  state.slots.forEach((slot, i) => {
    slot.unlocked = true;
    slot.tile = tiles[i] ?? 'dirt';
    slot.level = 1;
  });
  return state;
}

/** A jar whose thunderhead is ready to be released. */
function ripe(...nodes: WorkbenchId[]): GameState {
  const state = rich(...nodes);
  state.bloomThisJar = BALANCE.seal.bloomPerCork;
  for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) {
    for (let i = 0; i < 10; i++) buyGadget(state, id);
  }
  buyUpgrade(state, 'stormGlass');
  const total = totalWater(state.water);
  const held = BALANCE.thunder.ripeFraction * total * 1.2;
  const keep = (total - held) / total;
  for (const id of RESERVOIRS) state.water[id] *= keep;
  state.water.thunder += held;
  state.thunderCharge = 1;
  state.nextDeskEventIn = 1e9;
  return state;
}

const jar = (corks: number): ShelfJar => ({ bloom: bloomForCorks(corks), corks, seconds: 600, biome: 'meadow' });

describe('the Workbench tree', () => {
  it('has a trunk and three branches, each bought in order', () => {
    expect(WORKBENCH_IDS.length).toBe(25);
    for (const branch of WORKBENCH_BRANCHES) {
      const nodes = branchNodes(branch);
      expect(nodes.length).toBeGreaterThanOrEqual(3);
      nodes.forEach((id, i) => {
        const needs = workbenchRequires(id);
        if (branch === 'bench' || i === 0) expect(needs).toBeNull();
        else expect(needs).toBe(nodes[i - 1]);
        const before = nodes[i - 1];
        if (before) expect(WORKBENCH[id].cost).toBeGreaterThanOrEqual(WORKBENCH[before].cost);
      });
    }
  });

  it('gives a first choice between branches: each opens for the same small price', () => {
    const openers = (['flow', 'storm', 'land'] as const).map((branch) => WORKBENCH[branchNodes(branch)[0] ?? 'windUpFan'].cost);
    expect(new Set(openers).size).toBe(1);
    expect(openers[0]).toBeLessThanOrEqual(3);
  });

  it('no more than half of the nodes are plain multipliers', () => {
    const plain = WORKBENCH_IDS.filter((id) => PLAIN_WORKBENCH_KINDS.includes(WORKBENCH[id].effect.kind));
    expect(plain.length * 2).toBeLessThanOrEqual(WORKBENCH_IDS.length);
  });

  it('a node needs the one before it, enough Corks, and can be bought once', () => {
    const state = createGame();
    state.corks = 3;
    expect(workbenchBlocked(state, 'bulkOrder')).toBe('locked');
    expect(buyWorkbench(state, 'bulkOrder')).toBe(false);
    expect(buyWorkbench(state, 'windUpFan')).toBe(true);
    expect(state.corks).toBe(3 - WORKBENCH.windUpFan.cost);
    expect(workbenchBlocked(state, 'windUpFan')).toBe('owned');
    expect(buyWorkbench(state, 'windUpFan')).toBe(false);
    expect(workbenchBlocked(state, 'bulkOrder')).toBe('cost');
    state.corks = WORKBENCH.bulkOrder.cost;
    expect(workbenchBlocked(state, 'bulkOrder')).toBeNull();
    expect(buyWorkbench(state, 'bulkOrder')).toBe(true);
    expect(state.corks).toBe(0);
  });

  it('every node can be bought, and the whole tree leaves a jar that runs', () => {
    const state = createGame();
    state.corks = WORKBENCH_IDS.reduce((sum, id) => sum + WORKBENCH[id].cost, 0);
    for (const id of WORKBENCH_IDS) expect(buyWorkbench(state, id)).toBe(true);
    expect(state.corks).toBe(0);
    const water = totalWater(state.water);
    advance(state, 600);
    expect(totalWater(state.water)).toBeCloseTo(water, 6);
    expect(state.bloomThisJar).toBeGreaterThan(0);
    expect(Number.isFinite(state.bloom)).toBe(true);
  });

  it('the breakdown multiplies out with every node owned', () => {
    const state = planted(['village', 'meadow', 'fern', 'meadow', 'village'], ...WORKBENCH_IDS);
    state.shelf.push(jar(1), jar(9), jar(20));
    state.stats.stormsThisJar = 7;
    const product = bloomFactors(state).reduce((mult, factor) => mult * factor.mult, 1);
    expect(steadySnapshot(state).income.mult).toBeCloseTo(product, 10);
    expect(product).toBeGreaterThan(1);
  });
});

describe('Workbench head starts', () => {
  it('apply at once and again at the start of every later jar', () => {
    const state = createGame();
    state.corks = 100;
    state.corksAllTime = 100;
    const kit = effectOf('starterKit', 'startGadgets').count;
    const bigger = effectOf('biggerJar1', 'capacityMult').mult;
    const startWater = totalWater(state.water);
    const bought: WorkbenchId[] = ['starterKit', 'windUpFan', 'bulkOrder', 'biggerJar1', 'cuttings', 'seedPacket'];
    for (const id of bought) expect(buyWorkbench(state, id)).toBe(true);
    expect(state.gadgets.sunLens).toBe(kit);
    expect(state.gadgets.deskFan).toBe(1);
    expect(jarCapacity(state)).toBe(BALANCE.jarCapacity * bigger);
    expect(totalWater(state.water)).toBeCloseTo(startWater * bigger, 8);
    expect(state.slots.every((slot) => slot.unlocked)).toBe(true);

    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    sealJar(state);
    expect(state.gadgets.dewCoil).toBe(kit);
    expect(state.gadgets.lightningRod).toBe(0);
    expect(state.gadgets.deskFan).toBe(1);
    expect(state.slots.every((slot) => slot.unlocked)).toBe(true);
    expect(totalWater(state.water)).toBeCloseTo(startWater * bigger, 8);
    const spent = bought.reduce((sum, id) => sum + WORKBENCH[id].cost, 0);
    expect(state.corks).toBe(100 - spent + 1);
  });

  it('the two jar sizes stack, for capacity and for starting water', () => {
    const first = effectOf('biggerJar1', 'capacityMult').mult;
    const second = effectOf('biggerJar2', 'capacityMult').mult;
    const state = rich('biggerJar1', 'biggerJar2');
    expect(jarCapacity(state)).toBe(BALANCE.jarCapacity * first * second);
    const startWater = totalWater(createGame().water);
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    sealJar(state);
    expect(totalWater(state.water)).toBeCloseTo(startWater * first * second, 8);
  });

  it('Bottled Lightning starts every jar with thunderheads', () => {
    const state = rich('bottledLightning');
    expect(thunderEnabled(state)).toBe(false);
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    sealJar(state);
    expect(state.upgrades).toEqual(['stormGlass']);
    expect(thunderEnabled(state)).toBe(true);
    advance(state, 30);
    expect(state.water.thunder).toBeGreaterThan(0);
  });

  it('Heirloom Seeds replant the open slots and keep the wind pattern', () => {
    const tiles: TileId[] = ['fern', 'village', 'meadow', 'fern', 'village'];
    const state = planted(tiles, 'heirloomSeeds');
    state.slots.forEach((slot) => (slot.level = 4));
    state.pattern = [1, 2, 3, 2, 1];
    sealJar(state);
    // Without a Seed Packet a new jar opens three slots, so those three are replanted.
    expect(state.slots.map((slot) => (slot.unlocked ? slot.tile : null))).toEqual([null, 'village', 'meadow', 'fern', null]);
    expect(state.slots.every((slot) => slot.level === 1)).toBe(true);
    expect(state.pattern).toEqual([1, 2, 3, 2, 1]);

    const both = planted(tiles, 'heirloomSeeds', 'seedPacket');
    sealJar(both);
    expect(both.slots.map((slot) => slot.tile)).toEqual(tiles);

    const neither = planted(tiles);
    sealJar(neither);
    expect(neither.slots.map((slot) => slot.tile)).toEqual(createGame().slots.map((slot) => slot.tile));
  });
});

describe('Flow branch', () => {
  it('Bulk Order buys many at once, and without it one click is one gadget', () => {
    const plain = rich();
    expect(buyGadgets(plain, 'sunLens', 10)).toBe(1);
    const state = rich('bulkOrder');
    const quote = gadgetBulk(state, 'sunLens', 10);
    expect(state.gadgets.sunLens).toBe(0);
    expect(quote.count).toBe(10);
    const before = state.bloom;
    expect(buyGadgets(state, 'sunLens', 10)).toBe(10);
    expect(before - state.bloom).toBeCloseTo(quote.cost, 6);
  });

  it('buying as many as possible stops at the wallet, a maximum and a full jar', () => {
    const state = rich('bulkOrder');
    state.bloom = 100;
    let affordable = 0;
    let left = 100;
    const def = GADGETS.sunLens;
    while (left >= Math.ceil(def.baseCost * Math.pow(def.growth, affordable))) {
      left -= Math.ceil(def.baseCost * Math.pow(def.growth, affordable));
      affordable += 1;
    }
    expect(gadgetBulk(state, 'sunLens', Infinity).count).toBe(affordable);
    expect(buyGadgets(state, 'sunLens', Infinity)).toBe(affordable);
    expect(state.bloom).toBeCloseTo(left, 6);

    state.bloom = 1e300;
    state.bloomThisJar = 1e12;
    expect(buyGadgets(state, 'deskFan', Infinity)).toBe(GADGETS.deskFan.max);
    buyGadgets(state, 'dropper', Infinity);
    expect(totalWater(state.water)).toBeCloseTo(jarCapacity(state), 6);
    expect(buyGadgets(state, 'dropper', Infinity)).toBe(0);
  });

  it('Standing Order buys the cheapest stage gadget only while it is a small share of the Bloom in hand', () => {
    const { share } = effectOf('standingOrder', 'autoBuy');
    const state = createGame();
    state.workbench.push('standingOrder');
    const cheapest = Math.min(...GADGET_IDS.filter((id) => GADGETS[id].effect.kind === 'stage').map((id) => gadgetCost(state, id)));
    state.bloom = cheapest / share - 1;
    expect(runAutoBuy(state)).toBe(0);
    state.bloom = cheapest / share;
    expect(runAutoBuy(state)).toBe(1);
    expect(state.bloom).toBeCloseTo(cheapest / share - cheapest, 6);
    expect(state.stats.autoBought).toBe(1);
    // It never touches anything but stage gadgets, however rich the jar.
    state.bloom = 1e12;
    state.bloomThisJar = 1e12;
    runAutoBuy(state, 500);
    for (const id of GADGET_IDS) {
      if (GADGETS[id].effect.kind !== 'stage') expect(state.gadgets[id]).toBe(0);
      else expect(state.gadgets[id]).toBeGreaterThan(10);
    }
  });

  it('Standing Order runs by itself, can be switched off, and does nothing unowned', () => {
    const state = rich('standingOrder');
    advance(state, 3);
    expect(state.gadgets.sunLens).toBeGreaterThan(0);

    const off = rich('standingOrder');
    setAutoBuy(off, false);
    advance(off, 3);
    expect(GADGET_IDS.every((id) => off.gadgets[id] === 0)).toBe(true);

    const unowned = rich();
    advance(unowned, 3);
    expect(GADGET_IDS.every((id) => unowned.gadgets[id] === 0)).toBe(true);
  });

  it('Standing Order shops once after time away, and the report says how much', () => {
    const state = createGame();
    state.workbench.push('standingOrder');
    for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 5;
    const report = applyOffline(state, 3600);
    expect(report.bloom).toBeGreaterThan(0);
    expect(report.autoBought).toBeGreaterThan(0);
    expect(state.stats.autoBought).toBe(report.autoBought);
    expect(applyOffline(createGame(), 3600).autoBought).toBe(0);
  });

  it('Weather Cock sends more of the rain where the wind is aimed', () => {
    const { share } = effectOf('weatherCock', 'focusShare');
    expect(share).toBeGreaterThan(BALANCE.gust.focusShare);
    const state = rich('weatherCock');
    const even = slotWeights(state, false);
    setFocus(state, 2);
    const aimed = slotWeights(state);
    expect(aimed[2]).toBeCloseTo((even[2] ?? 0) * (1 - share) + share, 10);
    expect(aimed.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 10);
  });

  it('Trade Winds let Gust speed up Evaporate and Collect, and do nothing in still air', () => {
    const { share } = effectOf('tradeWinds', 'gustSpread');
    const plain = rich();
    const state = rich('tradeWinds');
    expect(getRates(state)).toEqual(getRates(plain));
    plain.gust = 1;
    state.gust = 1;
    const before = getRates(plain);
    const after = getRates(state);
    expect(after.evaporate).toBeCloseTo(before.evaporate * (1 + share * BALANCE.gust.condenseBonus), 10);
    expect(after.collect).toBeCloseTo(before.collect * (1 + share * BALANCE.gust.condenseBonus), 10);
    expect(after.condense).toBe(before.condense);
    expect(after.rain).toBe(before.rain);
    // It follows whatever Condense gets, so an upgrade to that carries over.
    state.upgrades.push('coilDouble');
    expect(gustBonus(state, 'evaporate')).toBeCloseTo(share * gustBonus(state, 'condense'), 10);
  });

  it('Deep Dropper and Night Light do what they say', () => {
    const plain = rich();
    const state = rich('deepDropper', 'nightLight');
    expect(dropperSize(state)).toBeCloseTo(dropperSize(plain) * effectOf('deepDropper', 'dropperMult').mult, 10);
    expect(offlineCap(plain)).toBe(BALANCE.offline.capSeconds);
    expect(offlineCap(state)).toBe(effectOf('nightLight', 'offlineCap').seconds);
  });
});

describe('Storm branch', () => {
  it('Quick Charge, Long Storm and Fork Lightning change the Storm clock', () => {
    const plain = ripe();
    const state = ripe('quickCharge', 'longStorm', 'forkLightning');
    expect(chargeSeconds(state)).toBeCloseTo(chargeSeconds(plain) * effectOf('quickCharge', 'chargeMult').mult, 10);
    expect(stormDuration(state)).toBe(stormDuration(plain) + effectOf('longStorm', 'stormSeconds').add);
    expect(boltInterval(state)).toBeCloseTo(boltInterval(plain) / effectOf('forkLightning', 'boltRate').mult, 10);

    expect(releaseStorm(plain)).toBe(true);
    expect(releaseStorm(state)).toBe(true);
    expect(state.storm?.remaining).toBe(stormDuration(state));
    const boltsBefore = [plain.nextBoltId, state.nextBoltId];
    advance(plain, stormDuration(plain) - 1);
    expect(plain.storm).not.toBeNull();
    advance(plain, 2);
    expect(plain.storm).toBeNull();
    advance(state, stormDuration(state) - 1);
    expect(state.storm).not.toBeNull();
    advance(state, 2);
    expect(state.storm).toBeNull();
    const plainBolts = plain.nextBoltId - (boltsBefore[0] ?? 0);
    const forkBolts = state.nextBoltId - (boltsBefore[1] ?? 0);
    expect(forkBolts).toBeGreaterThan(plainBolts * 1.5);
  });

  it('a thunderhead charges faster with Quick Charge', () => {
    const state = rich('quickCharge');
    state.upgrades.push('stormGlass');
    advance(state, 9);
    expect(state.thunderCharge).toBeCloseTo(9 / chargeSeconds(state), 6);
  });

  it('Copper Rod raises what a Lightning Rod collects', () => {
    const plain = rich();
    const state = rich('copperRod');
    expect(rodEfficiency(state)).toBe(0);
    plain.gadgets.lightningRod = 1;
    state.gadgets.lightningRod = 1;
    expect(rodEfficiency(state)).toBeCloseTo(rodEfficiency(plain) + effectOf('copperRod', 'rodBonus').bonus, 10);
  });

  /** Catches the first bolt, lets the next one go, and returns the combo afterwards. */
  function comboAfterMiss(state: GameState): number {
    releaseStorm(state);
    let caught = false;
    for (let i = 0; i < 200 && state.storm; i++) {
      step(state);
      const bolt = state.storm?.bolts[0];
      if (!caught && bolt) {
        catchBolt(state, bolt.id);
        caught = true;
      }
      if (caught && state.stats.boltsMissed > 0) break;
    }
    expect(state.stats.boltsMissed).toBe(1);
    return state.storm?.combo ?? -1;
  }

  it('Chain Combo keeps the combo when a rod takes the bolt, and only then', () => {
    const withRod = ripe('chainCombo');
    withRod.gadgets.lightningRod = 1;
    expect(comboAfterMiss(withRod)).toBe(1);

    const noRod = ripe('chainCombo');
    expect(comboAfterMiss(noRod)).toBe(0);

    const noNode = ripe();
    noNode.gadgets.lightningRod = 1;
    expect(comboAfterMiss(noNode)).toBe(0);
  });

  it('Static Charge pays for each Storm in this jar, up to a limit, and starts over in the next', () => {
    const { perStorm, max } = effectOf('staticCharge', 'bloomPerStorm');
    const state = rich('staticCharge');
    const base = bloomMult(state);
    state.stats.stormsThisJar = 4;
    expect(bloomMult(state)).toBeCloseTo(base * (1 + 4 * perStorm), 10);
    state.stats.stormsThisJar = 100_000;
    expect(bloomMult(state)).toBeCloseTo(base * (1 + max), 10);
    state.bloomThisJar = BALANCE.seal.bloomPerCork;
    sealJar(state);
    expect(bloomFactors(state).find((factor) => factor.from === 'workbench')?.mult).toBe(1);
  });
});

describe('Land branch', () => {
  it('Cuttings keep a slot level through a replant, within what the new tile allows', () => {
    const plain = planted(['meadow', 'meadow', 'meadow', 'meadow', 'meadow']);
    const state = planted(['meadow', 'meadow', 'meadow', 'meadow', 'meadow'], 'cuttings');
    for (const s of [plain, state]) {
      const slot = s.slots[0];
      if (slot) slot.level = 6;
    }
    expect(placeTile(plain, 0, 'village')).toBe(true);
    expect(plain.slots[0]?.level).toBe(1);
    expect(placeTile(state, 0, 'village')).toBe(true);
    expect(state.slots[0]?.level).toBe(6);
    expect(placeTile(state, 0, 'dirt')).toBe(true);
    expect(state.slots[0]?.level).toBe(TILES.dirt.maxLevel);
  });

  it('Wide Eaves let a Village use more of the rain', () => {
    const { add } = effectOf('wideEaves', 'comfortShare');
    const plain = planted(['village', 'meadow', 'meadow', 'meadow', 'meadow']);
    const state = planted(['village', 'meadow', 'meadow', 'meadow', 'meadow'], 'wideEaves');
    expect(comfortShare(state, 'village')).toBeCloseTo(comfortShare(plain, 'village') + add, 10);
    expect(comfortShare(state, 'meadow')).toBe(Infinity);
    const weights = [0.5, 0.125, 0.125, 0.125, 0.125];
    expect(computeIncome(plain, 100, weights).slots[0]?.counted).toBeCloseTo(100 * comfortShare(plain, 'village'), 10);
    expect(computeIncome(state, 100, weights).slots[0]?.counted).toBeCloseTo(100 * comfortShare(state, 'village'), 10);
  });

  it('Deep Roots multiply what neighbours give, shelter and pollen alike', () => {
    const { mult } = effectOf('deepRoots', 'neighborMult');
    const tiles: TileId[] = ['meadow', 'fern', 'village', 'meadow', 'fern'];
    const plain = planted(tiles);
    const state = planted(tiles, 'deepRoots');
    plain.upgrades.push('pollinators');
    state.upgrades.push('pollinators');
    const weights = slotWeights(plain, false);
    const before = computeIncome(plain, 100, weights).slots;
    const after = computeIncome(state, 100, weights).slots;
    before.forEach((slot, i) => {
      expect(slot.neighborBonus).toBeGreaterThan(0);
      expect(after[i]?.neighborBonus).toBeCloseTo(slot.neighborBonus * mult, 10);
    });
  });

  it('Greenhouse Glass counts the kinds of plant, not the tiles', () => {
    const { perKind } = effectOf('greenhouseGlass', 'bloomPerKind');
    const one = planted(['meadow', 'meadow', 'meadow', 'meadow', 'dirt'], 'greenhouseGlass');
    const three = planted(['meadow', 'fern', 'village', 'meadow', 'dirt'], 'greenhouseGlass');
    one.stickers = [];
    three.stickers = [];
    expect(bloomMult(one)).toBeCloseTo(1 + perKind, 10);
    expect(bloomMult(three)).toBeCloseTo(1 + 3 * perKind, 10);
    // A locked slot grows nothing.
    const locked = three.slots[2];
    if (locked) locked.unlocked = false;
    expect(bloomMult(three)).toBeCloseTo(1 + 2 * perKind, 10);
  });
});

describe('the Shelf', () => {
  const grades = BALANCE.shelf.grades;

  it('gives each jar a lid by the Corks it was sealed for', () => {
    expect(lidGrade(0)).toBe(-1);
    grades.forEach((grade, i) => {
      expect(lidGrade(grade.minCorks)).toBe(i);
      if (i > 0) expect(lidGrade(grade.minCorks - 1)).toBe(i - 1);
      if (i > 0) expect(grade.bonus).toBeGreaterThan(grades[i - 1]?.bonus ?? 0);
    });
  });

  it('adds up one bonus per jar, and Lid Polish multiplies the lot', () => {
    const state = rich();
    state.stickers = [];
    state.shelf.push(...grades.map((grade) => jar(grade.minCorks)));
    const sum = grades.reduce((total, grade) => total + grade.bonus, 0);
    expect(shelfBonus(state)).toBeCloseTo(sum, 10);
    expect(bloomMult(state)).toBeCloseTo(1 + sum, 10);
    state.workbench.push('lidPolish');
    expect(bloomMult(state)).toBeCloseTo(1 + sum * effectOf('lidPolish', 'shelfMult').mult, 10);
  });

  it('keeps only the best jars once it is full', () => {
    const size = BALANCE.shelf.size;
    const state = rich();
    for (let i = 0; i < size; i++) state.shelf.push(jar(5));
    // A worse jar still pays its Corks but does not take a place.
    state.bloomThisJar = bloomForCorks(2);
    expect(wouldShelve(state, { bloom: state.bloomThisJar, corks: 2, seconds: 1, biome: 'meadow' })).toBe(false);
    expect(sealJar(state)).toBe(2);
    expect(state.corks).toBe(2);
    expect(state.shelf.length).toBe(size);
    expect(state.shelf.every((kept) => kept.corks === 5)).toBe(true);
    // A better one pushes the oldest of the worst off.
    state.bloomThisJar = bloomForCorks(9);
    state.jarTime = 77;
    expect(wouldShelve(state, { bloom: state.bloomThisJar, corks: 9, seconds: 77, biome: 'meadow' })).toBe(true);
    sealJar(state);
    expect(state.shelf.length).toBe(size);
    expect(state.shelf[size - 1]).toEqual({ bloom: bloomForCorks(9), corks: 9, seconds: 77, biome: 'meadow' });
  });

  it('drops the worst first: fewest Corks, then least Bloom, then the oldest', () => {
    const size = BALANCE.shelf.size;
    const shelf: ShelfJar[] = [];
    for (let i = 0; i < size + 2; i++) shelf.push({ bloom: 1e6 + (i === 3 ? -1 : 0), corks: i === 0 ? 1 : 2, seconds: i, biome: 'meadow' });
    const kept = keepBestJars(shelf);
    expect(kept.length).toBe(size);
    expect(kept.map((entry) => entry.seconds)).not.toContain(0);
    expect(kept.map((entry) => entry.seconds)).not.toContain(3);
    expect(kept.map((entry) => entry.seconds)).toEqual([...kept.map((entry) => entry.seconds)].sort((a, b) => a - b));
  });
});

describe('offline progress with the Workbench', () => {
  it('pays the same as leaving the jar running, with every node but Standing Order', () => {
    const build = (): GameState => {
      const state = planted(['meadow', 'fern', 'village', 'meadow', 'fern'], ...WORKBENCH_IDS.filter((id) => id !== 'standingOrder'));
      for (const id of ['sunLens', 'dewCoil', 'rainChime', 'dripChannel'] as const) state.gadgets[id] = 12;
      state.gadgets.deskFan = 2;
      state.shelf.push(jar(3), jar(10));
      state.bloom = 0;
      state.bloomThisJar = 0;
      state.nextDeskEventIn = 1e9;
      const snap = steadySnapshot(state);
      state.water = { ...snap.steady.water, thunder: state.water.thunder };
      return state;
    };
    const played = build();
    const away = build();
    advance(played, 1800);
    applyOffline(away, 1800);
    expect(played.bloom).toBeGreaterThan(0);
    expect(Math.abs(away.bloom - played.bloom) / played.bloom).toBeLessThan(0.02);
  });
});
