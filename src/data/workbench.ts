import { BALANCE } from './balance';
import { WORKBENCH_IDS, type GadgetId, type TileId, type UpgradeId, type WorkbenchBranch, type WorkbenchId } from './ids';
import { TILES } from './tiles';

export type WorkbenchEffect =
  // ---- Plain: a number gets bigger. No more than half the tree may be these. ----
  | { kind: 'bloomMult'; mult: number }
  /** The jar holds `mult` times as much, and each new jar starts with `mult` times the water. */
  | { kind: 'capacityMult'; mult: number }
  | { kind: 'dropperMult'; mult: number }
  /** Lightning Rods collect this much more of each bolt, as a fraction of its value. */
  | { kind: 'rodBonus'; bonus: number }
  /** The Shelf's whole bonus is multiplied by this. */
  | { kind: 'shelfMult'; mult: number }
  /** A thunderhead takes `mult` times as long to charge. */
  | { kind: 'chargeMult'; mult: number }
  /** Storms last this many seconds longer. */
  | { kind: 'stormSeconds'; add: number }
  /** Bolts strike `mult` times as often. */
  | { kind: 'boltRate'; mult: number }
  // ---- A head start: something the next jar begins with. ----
  | { kind: 'startGadgets'; which: 'stage' | GadgetId; count: number }
  | { kind: 'startUpgrade'; upgrade: UpgradeId }
  /** Every slot starts unlocked. */
  | { kind: 'startSlots' }
  /** A new jar starts planted the way the sealed one was, with its wind pattern. */
  | { kind: 'keepLayout' }
  // ---- Rule changes. ----
  /** Replanting a slot keeps its level. */
  | { kind: 'keepLevels' }
  | { kind: 'offlineCap'; seconds: number }
  /** The Gadgets tab can buy ten at a time, or as many as the Bloom allows. */
  | { kind: 'buyMany' }
  /** Stage gadgets buy themselves whenever one costs no more than `share` of the Bloom in hand. */
  | { kind: 'autoBuy'; share: number }
  /** This share of all rain lands where the wind is aimed, replacing the usual figure. */
  | { kind: 'focusShare'; share: number }
  /** Evaporate and Collect get this fraction of the Gust bonus that Condense gets. */
  | { kind: 'gustSpread'; share: number }
  /** A bolt collected by a Lightning Rod no longer breaks the combo. */
  | { kind: 'rodKeepsCombo' }
  /** All Bloom +`perStorm` for each Storm released in this jar, up to +`max`. */
  | { kind: 'bloomPerStorm'; perStorm: number; max: number }
  /** This tile can use a larger share of the rain before it floods. */
  | { kind: 'comfortShare'; tile: TileId; add: number }
  /** Everything a tile earns from its neighbours is multiplied by this. */
  | { kind: 'neighborMult'; mult: number }
  /** All Bloom +`perKind` for each kind of plant growing in the jar. */
  | { kind: 'bloomPerKind'; perKind: number };

/** Effects whose size never depends on what the player does with the jar. */
export const PLAIN_WORKBENCH_KINDS: readonly WorkbenchEffect['kind'][] = [
  'bloomMult',
  'capacityMult',
  'dropperMult',
  'rodBonus',
  'shelfMult',
  'chargeMult',
  'stormSeconds',
  'boltRate',
];

export interface WorkbenchDef {
  name: string;
  blurb: string;
  branch: WorkbenchBranch;
  /** Cost in Corks. */
  cost: number;
  effect: WorkbenchEffect;
}

export const BRANCH_NAMES: Record<WorkbenchBranch, string> = {
  bench: 'Bench',
  flow: 'Flow',
  storm: 'Storm',
  land: 'Land',
};

const hours = (seconds: number): number => seconds / 3600;
const percent = (fraction: number): string => `${Math.round(fraction * 100)}%`;

// The numbers the nodes run on, so each blurb is written from the value it describes.
const POLISHED_GLASS_MULT = 3;
const STARTER_KIT_LEVELS = 5;
const NIGHT_LIGHT_SECONDS = 16 * 3600;
const BIGGER_JAR_MULT = 2.5;
const BIGGER_JAR_2_MULT = 2;
const WEATHER_COCK_SHARE = 0.5;
const DEEP_DROPPER_MULT = 2;
const STANDING_ORDER_SHARE = 0.1;
const TRADE_WINDS_SHARE = 0.5;
const QUICK_CHARGE_MULT = 0.7;
const COPPER_ROD_BONUS = 0.3;
const LONG_STORM_SECONDS = 5;
const FORK_LIGHTNING_MULT = 1.5;
const STATIC_CHARGE_PER_STORM = 0.03;
const STATIC_CHARGE_MAX = 1.5;
const WIDE_EAVES_ADD = 0.06;
const DEEP_ROOTS_MULT = 1.5;
const GREENHOUSE_PER_KIND = 0.2;
const LID_POLISH_MULT = 1.5;

const villageShare = TILES.village.comfortShare ?? 0;

/**
 * What each kind of effect does lives in the sim, read through `workbenchEffects` in
 * src/sim/derive.ts. Nothing in the sim names a node: a new node with an existing
 * kind of effect is only a row here and an id in ids.ts.
 */
export const WORKBENCH: Record<WorkbenchId, WorkbenchDef> = {
  // ---- Bench: the trunk. Cheap, and useful whatever comes next. ----
  polishedGlass: {
    name: 'Polished Glass',
    blurb: `All Bloom ×${POLISHED_GLASS_MULT}.`,
    branch: 'bench',
    cost: 1,
    effect: { kind: 'bloomMult', mult: POLISHED_GLASS_MULT },
  },
  starterKit: {
    name: 'Starter Kit',
    blurb: `Start each jar with ${STARTER_KIT_LEVELS} of each stage gadget.`,
    branch: 'bench',
    cost: 1,
    effect: { kind: 'startGadgets', which: 'stage', count: STARTER_KIT_LEVELS },
  },
  nightLight: {
    name: 'Night Light',
    blurb: `The jar keeps earning for ${hours(NIGHT_LIGHT_SECONDS)} hours while you are away, up from ${hours(BALANCE.offline.capSeconds)}.`,
    branch: 'bench',
    cost: 3,
    effect: { kind: 'offlineCap', seconds: NIGHT_LIGHT_SECONDS },
  },

  // ---- Flow: the wind, the shop and the size of the jar. ----
  windUpFan: {
    name: 'Wind-Up Fan',
    blurb: 'Start each jar with a Desk Fan.',
    branch: 'flow',
    cost: 2,
    effect: { kind: 'startGadgets', which: 'deskFan', count: 1 },
  },
  bulkOrder: {
    name: 'Bulk Order',
    blurb: 'Buy gadgets ten at a time, or as many as your Bloom allows.',
    branch: 'flow',
    cost: 4,
    effect: { kind: 'buyMany' },
  },
  biggerJar1: {
    name: 'Bigger Jar',
    blurb: `The jar holds ${BIGGER_JAR_MULT} times as much, and each new jar starts with ${BIGGER_JAR_MULT} times the water.`,
    branch: 'flow',
    cost: 8,
    effect: { kind: 'capacityMult', mult: BIGGER_JAR_MULT },
  },
  weatherCock: {
    name: 'Weather Cock',
    blurb: `${percent(WEATHER_COCK_SHARE)} of the rain lands where you aim, up from ${percent(BALANCE.gust.focusShare)}.`,
    branch: 'flow',
    cost: 15,
    effect: { kind: 'focusShare', share: WEATHER_COCK_SHARE },
  },
  deepDropper: {
    name: 'Deep Dropper',
    blurb: `Each Dropper adds ${DEEP_DROPPER_MULT} times as much water.`,
    branch: 'flow',
    cost: 30,
    effect: { kind: 'dropperMult', mult: DEEP_DROPPER_MULT },
  },
  standingOrder: {
    name: 'Standing Order',
    blurb: `Stage gadgets buy themselves when one costs ${percent(STANDING_ORDER_SHARE)} of your Bloom or less. Switch it off on the Gadgets tab.`,
    branch: 'flow',
    cost: 60,
    effect: { kind: 'autoBuy', share: STANDING_ORDER_SHARE },
  },
  tradeWinds: {
    name: 'Trade Winds',
    blurb: `Gust also speeds up Evaporate and Collect, by ${percent(TRADE_WINDS_SHARE)} of what it gives Condense.`,
    branch: 'flow',
    cost: 110,
    effect: { kind: 'gustSpread', share: TRADE_WINDS_SHARE },
  },
  biggerJar2: {
    name: 'Demijohn',
    blurb: `The jar holds ${BIGGER_JAR_2_MULT} times as much again, and new jars start with ${BIGGER_JAR_2_MULT} times the water again.`,
    branch: 'flow',
    cost: 200,
    effect: { kind: 'capacityMult', mult: BIGGER_JAR_2_MULT },
  },

  // ---- Storm: thunderheads, bolts and combos. ----
  bottledLightning: {
    name: 'Bottled Lightning',
    blurb: 'Start each jar with the Storm Glass, so thunderheads form from the first minute.',
    branch: 'storm',
    cost: 2,
    effect: { kind: 'startUpgrade', upgrade: 'stormGlass' },
  },
  quickCharge: {
    name: 'Quick Charge',
    blurb: `Thunderheads charge in ${percent(QUICK_CHARGE_MULT)} of the time.`,
    branch: 'storm',
    cost: 4,
    effect: { kind: 'chargeMult', mult: QUICK_CHARGE_MULT },
  },
  copperRod: {
    name: 'Copper Rod',
    blurb: `Lightning Rods collect ${percent(COPPER_ROD_BONUS)} more of each bolt they catch.`,
    branch: 'storm',
    cost: 8,
    effect: { kind: 'rodBonus', bonus: COPPER_ROD_BONUS },
  },
  longStorm: {
    name: 'Long Storm',
    blurb:
      `Storms last ${LONG_STORM_SECONDS * 3 === BALANCE.storm.duration ? 'a third' : `${Math.round((LONG_STORM_SECONDS / BALANCE.storm.duration) * 100)}%`} longer: ` +
      `${BALANCE.storm.duration + LONG_STORM_SECONDS} seconds, up from ${BALANCE.storm.duration}, in a jar with ordinary weather.`,
    branch: 'storm',
    cost: 15,
    effect: { kind: 'stormSeconds', add: LONG_STORM_SECONDS },
  },
  forkLightning: {
    name: 'Fork Lightning',
    blurb: `Bolts strike ${FORK_LIGHTNING_MULT} times as often.`,
    branch: 'storm',
    cost: 30,
    effect: { kind: 'boltRate', mult: FORK_LIGHTNING_MULT },
  },
  chainCombo: {
    name: 'Chain Combo',
    blurb: 'A bolt your Lightning Rods collect no longer breaks the combo.',
    branch: 'storm',
    cost: 60,
    effect: { kind: 'rodKeepsCombo' },
  },
  staticCharge: {
    name: 'Static Charge',
    blurb: `All Bloom +${percent(STATIC_CHARGE_PER_STORM)} for each Storm released in this jar, up to +${percent(STATIC_CHARGE_MAX)}.`,
    branch: 'storm',
    cost: 150,
    effect: { kind: 'bloomPerStorm', perStorm: STATIC_CHARGE_PER_STORM, max: STATIC_CHARGE_MAX },
  },

  // ---- Land: tiles, neighbours and the Shelf. ----
  cuttings: {
    name: 'Cuttings',
    blurb: 'Replanting a slot keeps its level.',
    branch: 'land',
    cost: 2,
    effect: { kind: 'keepLevels' },
  },
  seedPacket: {
    name: 'Seed Packet',
    blurb: 'Start each jar with all five slots unlocked.',
    branch: 'land',
    cost: 4,
    effect: { kind: 'startSlots' },
  },
  heirloomSeeds: {
    name: 'Heirloom Seeds',
    blurb: 'A new jar starts planted the way the sealed one was, at level 1, with the same wind pattern.',
    branch: 'land',
    cost: 8,
    effect: { kind: 'keepLayout' },
  },
  wideEaves: {
    name: 'Wide Eaves',
    blurb: `A Mushroom Village can use ${percent(villageShare + WIDE_EAVES_ADD)} of the rain, up from ${percent(villageShare)}.`,
    branch: 'land',
    cost: 15,
    effect: { kind: 'comfortShare', tile: 'village', add: WIDE_EAVES_ADD },
  },
  deepRoots: {
    name: 'Deep Roots',
    blurb: `Everything a tile earns from its neighbours ×${DEEP_ROOTS_MULT}.`,
    branch: 'land',
    cost: 30,
    effect: { kind: 'neighborMult', mult: DEEP_ROOTS_MULT },
  },
  greenhouseGlass: {
    name: 'Greenhouse Glass',
    blurb: `All Bloom +${percent(GREENHOUSE_PER_KIND)} for each kind of plant growing in the jar.`,
    branch: 'land',
    cost: 60,
    effect: { kind: 'bloomPerKind', perKind: GREENHOUSE_PER_KIND },
  },
  lidPolish: {
    name: 'Lid Polish',
    blurb: `The Shelf's bonus ×${LID_POLISH_MULT}.`,
    branch: 'land',
    cost: 150,
    effect: { kind: 'shelfMult', mult: LID_POLISH_MULT },
  },
};

/** The node that must be owned before this one can be bought: the one before it in its branch. Bench nodes need nothing. */
export function workbenchRequires(id: WorkbenchId): WorkbenchId | null {
  const branch = WORKBENCH[id].branch;
  if (branch === 'bench') return null;
  let previous: WorkbenchId | null = null;
  for (const other of WORKBENCH_IDS) {
    if (other === id) return previous;
    if (WORKBENCH[other].branch === branch) previous = other;
  }
  return null;
}
