import type { BiomeId, BloomSource, DeskEventId, FlowId, GadgetId, ReservoirId, StickerId, TileId, UpgradeId, WorkbenchId } from '../data/ids';

export type Water = Record<ReservoirId, number>;
export type Rates = Record<FlowId, number>;

export interface SlotState {
  unlocked: boolean;
  tile: TileId;
  /** Starts at 1. */
  level: number;
  /**
   * The tile's meter, 0 to 1: how dry the ground is for a tile with a `dryShare`, how full the store is
   * for one with a `storeShare`, how far in the tide is for one with `strikeFill`, how deep the snowpack
   * is for one with a `thawBonus`. For the rest it stays 0.
   */
  dry: number;
}

export interface Bolt {
  id: number;
  /** Slot the bolt strikes, so the scene knows where to draw it. */
  slot: number;
  /** Seconds left to catch it. */
  ttl: number;
}

export interface StormState {
  remaining: number;
  /** Bloom multiplier for this Storm: 3 normally, 7 for a Sunshower. */
  mult: number;
  sunshower: boolean;
  combo: number;
  nextBoltIn: number;
  bolts: Bolt[];
  /** Bloom one bolt pays before combo, fixed when the Storm starts. */
  boltValue: number;
  /** Bolts come this many times as often. 1 unless a desk event charged this Storm. */
  boltMult: number;
}

export interface ActiveEffect {
  id: DeskEventId;
  remaining: number;
}

export interface PendingDeskEvent {
  id: DeskEventId;
  expiresIn: number;
}

export interface ShelfJar {
  /** Bloom earned in that jar. */
  bloom: number;
  corks: number;
  /** How long the jar took, in seconds of play. */
  seconds: number;
  /** The kind of jar it was. */
  biome: BiomeId;
}

export interface Stats {
  playTime: number;
  jarsSealed: number;
  stormsReleased: number;
  /** Storms released in the current jar. */
  stormsThisJar: number;
  sunshowers: number;
  boltsCaught: number;
  boltsMissed: number;
  bestCombo: number;
  deskEventsCaught: number;
  deskEventsMissed: number;
  /** Gadgets bought by Standing Order. */
  autoBought: number;
  /** Seconds spent away from the game, whether or not they were all paid for. */
  timeAway: number;
  /** Storms released over fog that had fully settled. */
  fogStorms: number;
  /** Storms that used up a desk event's charge. */
  chargedStorms: number;
  /** Tiles planted, replants included. */
  tilesPlanted: number;
  /** The shortest a sealed jar has been open, seconds. 0 until a jar is sealed. */
  fastestSeal: number;
}

export interface GameState {
  /** The kind of jar this is. Chosen when the jar is started and fixed until it is sealed. */
  biome: BiomeId;
  water: Water;

  bloom: number;
  bloomThisJar: number;
  bloomAllTime: number;
  corks: number;
  corksAllTime: number;

  gadgets: Record<GadgetId, number>;
  upgrades: UpgradeId[];
  slots: SlotState[];

  /** Wind pattern: a notch per slot (range in BALANCE.wind). Used once a Desk Fan is owned. */
  pattern: number[];
  /** Gust meter, 0 to 1. */
  gust: number;
  /** Slot the wind is aimed at, or null. */
  focusSlot: number | null;

  /** Share of new cloud that goes to the thunderhead, 0 to 1. */
  stormShare: number;
  /** 0 to 1. A thunderhead is ripe when this is 1 and it holds enough water. */
  thunderCharge: number;
  storm: StormState | null;
  /** Share of the jar's water the player wants kept as fog, 0 to BALANCE.fog.maxShare. */
  fogShare: number;
  /** How settled the air is, 0 to 1. Rises while there is no Storm; a Storm puts it back to 0. */
  fogSettle: number;
  /**
   * Heat the pumps have moved, one number for each of `PUMP_PAIRS`: steps brought down from the upper band
   * to the lower, or sent up if below zero. All zero in a jar without temperature.
   */
  pumped: number[];

  effects: ActiveEffect[];
  deskEvent: PendingDeskEvent | null;
  nextDeskEventIn: number;
  /** The event that turned up last, so it can sit the next turn out. */
  lastDeskEvent: DeskEventId | null;
  /** Water a Kettle has lent the jar, ml. It is in the reservoirs, and leaves when the Kettle's effect ends. */
  steam: number;

  /** Bloom this jar has earned, by where it came from. The parts add up to `bloomThisJar`. */
  earned: Record<BloomSource, number>;
  /** The same for every jar there has been. The parts add up to `bloomAllTime`. */
  earnedAllTime: Record<BloomSource, number>;

  /** How many of each desk event have been caught, on the whole account. */
  caught: Record<DeskEventId, number>;
  /** Stickers earned, in the order they were earned. Kept for good. */
  stickers: StickerId[];

  workbench: WorkbenchId[];
  /** The best jars sealed so far, oldest first. Never more than BALANCE.shelf.size. */
  shelf: ShelfJar[];
  /** Whether Standing Order may buy gadgets. Does nothing until that node is owned. */
  autoBuy: boolean;

  /** Seconds spent in the current jar. */
  jarTime: number;
  stats: Stats;

  /** Random number state. Kept in the save so the sim stays deterministic. */
  rng: number;
  nextBoltId: number;
}
