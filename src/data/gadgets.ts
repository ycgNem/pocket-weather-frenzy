import type { GadgetId, Requirement, StageId } from './ids';

export type GadgetEffect =
  /** Adds `perLevel` × the stage's base rate for each one owned. */
  | { kind: 'stage'; stage: StageId; perLevel: number }
  /** Adds water to the pool, up to jar capacity. */
  | { kind: 'water'; ml: number }
  /** Raises the Gust floor and unlocks the wind pattern. */
  | { kind: 'fan' }
  /** Catches missed lightning at reduced value. */
  | { kind: 'rod' }
  /** Each one lets one step of heat be moved between two bands that touch. */
  | { kind: 'heatPump' };

export interface GadgetDef {
  name: string;
  blurb: string;
  /** What it does in two or three words, shown on its shop row beside the price. */
  does: string;
  baseCost: number;
  /** Cost multiplier per one already owned. */
  growth: number;
  max?: number;
  effect: GadgetEffect;
  /** Hidden from the shop until this holds. */
  requires?: Requirement;
  /** Key in art/manifest.json. */
  sprite: string;
}

export const GADGETS: Record<GadgetId, GadgetDef> = {
  sunLens: {
    name: 'Sun Lens',
    blurb: 'Focuses light on the pool. Speeds up Evaporate.',
    does: 'faster Evaporate',
    baseCost: 10,
    growth: 1.5,
    effect: { kind: 'stage', stage: 'evaporate', perLevel: 1 },
    sprite: 'gadget.sunLens',
  },
  dewCoil: {
    name: 'Dew Coil',
    blurb: 'A cold copper coil. Speeds up Condense.',
    does: 'faster Condense',
    baseCost: 20,
    growth: 1.5,
    effect: { kind: 'stage', stage: 'condense', perLevel: 1 },
    sprite: 'gadget.dewCoil',
  },
  rainChime: {
    name: 'Rain Chime',
    blurb: 'Rattles the clouds. Speeds up Rain.',
    does: 'faster Rain',
    baseCost: 50,
    growth: 1.5,
    effect: { kind: 'stage', stage: 'rain', perLevel: 1 },
    sprite: 'gadget.rainChime',
  },
  dripChannel: {
    name: 'Drip Channel',
    blurb: 'Guides run-off home. Speeds up Collect.',
    does: 'faster Collect',
    baseCost: 80,
    growth: 1.5,
    effect: { kind: 'stage', stage: 'collect', perLevel: 1 },
    sprite: 'gadget.dripChannel',
  },
  dropper: {
    name: 'Dropper',
    blurb: 'Adds new water to the jar. More water, more rain per lap.',
    does: 'more water',
    baseCost: 30,
    growth: 1.3,
    effect: { kind: 'water', ml: 25 },
    sprite: 'gadget.dropper',
  },
  deskFan: {
    name: 'Desk Fan',
    blurb: 'Keeps a breeze going while you are away, and lets you set a wind pattern.',
    does: 'a steady breeze',
    baseCost: 1_000,
    growth: 4,
    max: 5,
    effect: { kind: 'fan' },
    requires: { bloomThisJar: 300 },
    sprite: 'gadget.deskFan',
  },
  lightningRod: {
    name: 'Lightning Rod',
    blurb: 'Catches the bolts you miss, at reduced value.',
    does: 'catches bolts',
    baseCost: 10_000,
    growth: 4,
    max: 5,
    effect: { kind: 'rod' },
    requires: { upgrade: 'stormGlass' },
    sprite: 'gadget.lightningRod',
  },
  heatPump: {
    name: 'Heat Pump',
    blurb:
      'Carries one step of heat between two bands that touch, and can be sent back at any time. It makes none: ' +
      'send a Hot Spring\'s warmth up while snow builds, and let it back to thaw.',
    does: 'moves heat',
    baseCost: 2_000,
    growth: 5,
    max: 4,
    effect: { kind: 'heatPump' },
    requires: { heat: true },
    sprite: 'gadget.heatPump',
  },
};
