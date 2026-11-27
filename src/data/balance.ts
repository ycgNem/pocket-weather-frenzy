/**
 * Every tunable number that is not attached to one piece of content.
 * First-pass values. Tune here and with `npm run balance`, never inside sim logic.
 */
export const BALANCE = {
  /** Water in a brand new jar, by where it starts. */
  startingWater: { pool: 60, vapor: 20, cloud: 10, thunder: 0, fog: 0, soil: 10, canopy: 0 },
  jarCapacity: 2000,

  /** Fraction of the source reservoir moved per second, before any gadgets. */
  baseRates: { evaporate: 0.02, condense: 0.02, rain: 0.05, collect: 0.05, transpire: 0.1 },

  gust: {
    decayPerSec: 0.1,
    /** Gust gained per logical pixel of cursor travel through the sky. */
    perPixel: 0.002,
    /** Gust gained per second while the hold-to-gust key or button is down. */
    holdPerSec: 0.6,
    /** At full Gust, Condense and Rain are multiplied by 1 + bonus. */
    condenseBonus: 2,
    rainBonus: 2,
    /** Share of all rain that lands on the slot under the cursor. */
    focusShare: 0.35,
    fanFloorPerLevel: 0.2,
  },

  /** Wind pattern notches. The lowest is not zero, so no open slot can be starved of rain. */
  wind: { minNotch: 1, maxNotch: 3 },

  thunder: {
    /** Fractions of the jar's total water. */
    ripeFraction: 0.15,
    capFraction: 0.25,
    chargeSeconds: 90,
    defaultShare: 0.5,
  },

  storm: {
    duration: 15,
    bloomMult: 3,
    sunshowerMult: 7,
    /** The thunderhead empties at this multiple of the Rain rate. */
    releaseRateMult: 8,
    boltInterval: 1.5,
    boltLifetime: 1.4,
    /** A caught bolt pays this many seconds of steady income. */
    boltSeconds: 3,
    comboStep: 0.1,
    rodBase: 0.4,
    rodPerLevel: 0.05,
  },

  fog: {
    /** The most of the jar's water that may be kept as fog. */
    maxShare: 0.5,
    defaultShare: 0.25,
    /** Share of new cloud that goes to the fog while it is short of what the player asked for. */
    fillShare: 0.5,
    /** Fog beyond what the player asked for lifts back into vapor at this rate, per second. */
    liftRate: 0.2,
    /** Seconds of calm air before fog is fully settled. A Storm stirs it up and it starts again. */
    settleSeconds: 180,
  },

  deskEvents: { firstAt: 90, minGap: 180, maxGap: 360, catchWindow: 12 },

  slots: {
    count: 5,
    startUnlocked: [1, 2, 3],
    startTiles: { 1: 'meadow', 2: 'meadow' } as Record<number, 'meadow'>,
    /** Cost of the first and second extra slot. */
    unlockCosts: [2_000, 40_000],
  },

  /** The first Cork needs `bloomPerCork` Bloom in one jar. Each Cork after it needs `growth` times as much. */
  seal: { bloomPerCork: 2_000_000, growth: 2 },
  /**
   * The Shelf keeps the best `size` jars. A jar's lid is the best grade whose Corks it reached,
   * and each jar adds its lid's bonus to all Bloom.
   */
  shelf: {
    size: 12,
    grades: [
      { name: 'Bronze', minCorks: 1, bonus: 0.05 },
      { name: 'Silver', minCorks: 10, bonus: 0.1 },
      { name: 'Gold', minCorks: 17, bonus: 0.2 },
    ],
  },

  /** Standing Order checks the shop this often, in seconds of jar time. */
  autoBuySeconds: 1,

  offline: {
    capSeconds: 8 * 3600,
    minSeconds: 30,
    /** With a Storm Bell, income is measured over this many whole Storm cycles on a copy of the jar. */
    sampleCycles: 2,
    /** And over this many when what a Storm pays depends on where its bolts happen to land. */
    sampleCyclesStruck: 12,
    /** Give up measuring after this long without enough Storms, and treat the thunderhead as just sitting full. */
    sampleMaxSeconds: 1800,
  },
  /** Prism: Sun Lenses add this fraction of their Evaporate bonus to Condense. */
  prismShare: 0.1,
  /** The jar and Shelf panels appear at these fractions of the first Cork's Bloom. */
  reveal: { jarProgress: 0.02, shelfTab: 0.1 },
} as const;
