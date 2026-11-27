import type { DeskEventId, FlagId, FlowId } from './ids';

export type DeskEventEffect =
  | { kind: 'flowMult'; flow: FlowId; mult: number }
  /** Every flow is multiplied for the duration. */
  | { kind: 'allFlowsMult'; mult: number }
  /** Gust is held at 100% for the duration. */
  | { kind: 'gustLock' }
  /**
   * Lends the jar this share of its water as vapor for the duration. The jar holds that much more
   * while it lasts, and the same amount leaves again, evenly from everywhere, when it ends.
   */
  | { kind: 'steam'; share: number }
  /** Pays this many seconds of settled income at once. Leaves nothing running. */
  | { kind: 'instantBloom'; seconds: number }
  /** Waits for the next Storm, whose bolts then come this many times as often. Used up by that Storm. */
  | { kind: 'stormCharge'; boltMult: number };

export interface DeskEventDef {
  name: string;
  /** What the player sees happen on the desk. */
  sight: string;
  blurb: string;
  /** Seconds the effect runs, or waits to be used. Zero for one that happens at once. */
  duration: number;
  effect: DeskEventEffect;
  /** The event only turns up once all of this holds. Left out, it can turn up from the first jar. */
  requires?: {
    /** Jars sealed so far, on the whole account. */
    jarsSealed?: number;
    /** A rule the current jar must have switched on. */
    flag?: FlagId;
  };
  sprite: string;
  /** Colour of the stand-in drawn while the sprite is missing. */
  tint: string;
}

const KETTLE_SHARE = 0.5;
const CAT_MULT = 3;
const MOTH_SECONDS = 300;
const LAMP_BOLTS = 2;

/**
 * In the order they join the game. Stacking rules, which the sim holds to:
 * one event is on the desk at a time; catching one that is already running starts its clock again
 * at full length instead of adding a second copy; different events run together and their effects
 * multiply; and once three or more kinds can turn up, the same one never comes twice running.
 */
export const DESK_EVENTS: Record<DeskEventId, DeskEventDef> = {
  sunbeam: {
    name: 'Sunbeam',
    sight: 'Light through the window crosses the jar.',
    blurb: 'Evaporate ×7 for 30 seconds. Release a Storm during it for a Sunshower.',
    duration: 30,
    effect: { kind: 'flowMult', flow: 'evaporate', mult: 7 },
    sprite: 'icon.sunbeam',
    tint: '#f4c13a',
  },
  draft: {
    name: 'Draft',
    sight: 'The window blows open.',
    blurb: 'Gust stays at 100% for 45 seconds.',
    duration: 45,
    effect: { kind: 'gustLock' },
    sprite: 'icon.draft',
    tint: '#bfe3ea',
  },
  moth: {
    name: 'Moth',
    sight: 'A moth lands on the lid.',
    blurb: `Bloom worth ${MOTH_SECONDS / 60} minutes of settled income, at once.`,
    duration: 0,
    effect: { kind: 'instantBloom', seconds: MOTH_SECONDS },
    requires: { jarsSealed: 1 },
    sprite: 'icon.moth',
    tint: '#d9c7a3',
  },
  kettle: {
    name: 'Kettle',
    sight: 'Steam drifts over from the kettle.',
    blurb: `Half again as much water, as steam, for 60 seconds. It leaves when the kettle cools.`,
    duration: 60,
    effect: { kind: 'steam', share: KETTLE_SHARE },
    requires: { jarsSealed: 2 },
    sprite: 'icon.kettle',
    tint: '#e3f6f5',
  },
  lamp: {
    name: 'Lamp flicker',
    sight: 'The desk lamp buzzes.',
    blurb: `The next Storm throws lightning ${LAMP_BOLTS === 2 ? 'twice' : `${LAMP_BOLTS} times`} as often. The charge keeps for 10 minutes.`,
    duration: 600,
    effect: { kind: 'stormCharge', boltMult: LAMP_BOLTS },
    requires: { jarsSealed: 3, flag: 'thunderheads' },
    sprite: 'icon.lamp',
    tint: '#ffe9a8',
  },
  cat: {
    name: 'Cat',
    sight: 'A paw nudges the jar.',
    blurb: `Every stage ×${CAT_MULT} for 20 seconds.`,
    duration: 20,
    effect: { kind: 'allFlowsMult', mult: CAT_MULT },
    requires: { jarsSealed: 4 },
    sprite: 'icon.cat',
    tint: '#e09a5b',
  },
};
