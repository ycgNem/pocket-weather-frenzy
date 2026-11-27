import type { FlowId, Requirement, TileId } from './ids';

/** A tile gains one new rule at each of these levels. */
export const PERK_LEVELS = [5, 10] as const;

/** The rules a perk may change. Costs and plain Bloom per ml are not among them: levels already raise those. */
export type TileRules = Pick<
  TileDef,
  | 'comfortShare'
  | 'neighborNeedsShare'
  | 'neighborReach'
  | 'surplus'
  | 'stormValue'
  | 'boltMult'
  | 'dryShare'
  | 'drySeconds'
  | 'soakSeconds'
  | 'stormBonus'
  | 'neighborComfortAdd'
  | 'flowBonus'
  | 'fogBonus'
  | 'neighborBonus'
  | 'dryPool'
  | 'storeShare'
  | 'storeSeconds'
  | 'burstSeconds'
  | 'runoff'
  | 'fullPool'
  | 'boltDraw'
  | 'strikeFill'
  | 'ebbSeconds'
  | 'strikeFloor'
  | 'strikeReach'
  | 'thawBonus'
  | 'packSeconds'
  | 'meltSeconds'
  | 'warmth'
>;

export interface TilePerk {
  name: string;
  blurb: string;
  /** Replaces these rules on the tile from the perk's level up. */
  rules: Partial<TileRules>;
}

export interface TileDef {
  name: string;
  blurb: string;
  /** Bloom per ml of rain at level 1. */
  bloomPerMl: number;
  /** Extra value per level above 1, as a fraction of the level 1 value. */
  valuePerLevel: number;
  /**
   * The largest share of the jar's rain this tile can use, 0 to 1. Rain beyond
   * that floods it and earns nothing. Leave out for no limit.
   */
  comfortShare?: number;
  /** Rain on this tile returns straight to vapor instead of going through the pool. */
  recycles?: boolean;
  /** Adjacent tiles earn this fraction more Bloom, at level 1. */
  neighborBonus?: number;
  neighborBonusPerLevel?: number;
  /**
   * Share of all rain this tile must get to give its full neighbour bonus.
   * With less rain the bonus shrinks in proportion.
   */
  neighborNeedsShare?: number;
  /** How many slots away its neighbour bonus reaches. One if left out. */
  neighborReach?: number;
  /** Rain beyond this share of the jar's rain is worth `mult` times as much here. */
  surplus?: { share: number; mult: number };
  /** During a Storm its rain is worth this many times as much, dry or not. */
  stormValue?: number;
  /** A bolt that strikes this tile pays this many times as much. */
  boltMult?: number;
  /** Lightning strikes this tile this many times as often as a plain one. */
  boltDraw?: number;
  /**
   * A bolt that strikes it fills its meter (0 to 1, kept on the slot where a drying tile keeps how dry it
   * is). The meter ebbs away in a straight line over `ebbSeconds` of Storm and is empty in calm weather,
   * so it is never part of the settled income. Needs `ebbSeconds` and `stormBonus`.
   */
  strikeFill?: boolean;
  /** Seconds of Storm for a full meter to ebb away. */
  ebbSeconds?: number;
  /** While a Storm is on, its meter never falls below this: it starts every Storm this full. */
  strikeFloor?: number;
  /** A bolt that strikes it also fills the tiles up to this many slots away that fill on a strike. */
  strikeReach?: number;
  /** Tiles beside it that have a comfort share can use this much more of the rain. */
  neighborComfortAdd?: number;
  /**
   * Under fog it earns ×(1 + this × the fog level). The fog level is the share of the jar's water
   * lying as fog, times how settled it is: 4 here means ×2 with a quarter of the water as settled fog.
   */
  fogBonus?: number;
  /**
   * The tile dries out while it gets no more than this share of the rain, and soaks while it gets more.
   * How dry it is (0 to 1) is kept on the slot. Needs `drySeconds`, `soakSeconds` and `stormBonus`.
   */
  dryShare?: number;
  /** Seconds to go from soaked to fully dry, and from fully dry to soaked. */
  drySeconds?: number;
  soakSeconds?: number;
  /**
   * During a Storm its rain is worth ×(1 + this × the tile's meter): how dry a drying tile is, how full
   * a storing tile's store is, or how far in the tide is on a tile that fills on a strike.
   */
  stormBonus?: number;
  /**
   * The tile stores rain in calm weather while it gets at least this share of it, keeps what it has
   * stored when it gets less, and spends the store in a Storm. How full the store is (0 to 1) is kept on
   * the slot, where a drying tile keeps how dry it is, so a tile is one or the other. Needs
   * `storeSeconds`, `burstSeconds` and `stormBonus`.
   */
  storeShare?: number;
  /** Seconds of calm, watered weather to fill the store, and seconds of Storm to spend all of it. */
  storeSeconds?: number;
  burstSeconds?: number;
  /**
   * It earns more the less of the jar's water is lying in the pool: ×(1 + bonus) over a dry basin, falling
   * in a straight line to ×1 once the pool holds `share` of the water. `bonus` is never above 1, so that
   * speeding up a flow can never earn less (a test holds this).
   */
  dryPool?: { bonus: number; share: number };
  /**
   * It earns more the more of the jar's water is lying in the pool: ×1 over a dry basin, rising in a straight
   * line to ×(1 + bonus) once the pool holds `share` of the water. `bonus` is never above `share`, so that
   * speeding up a flow can never earn less (a test holds this).
   */
  fullPool?: { bonus: number; share: number };
  /**
   * It takes in this share of the rain that lands on closed ground beside it and earns from it as its
   * own. Two such tiles either side of the same closed ground split what they take.
   */
  runoff?: number;
  /**
   * It holds snow. The slot's meter is how deep the snowpack is (0 to 1): it builds over `packSeconds`
   * while it snows on ground cold enough (`HEAT.packAt`), stays as it is when the snow stops, and melts
   * over `meltSeconds` once the ground is warm enough to thaw (`HEAT.thawAt`). While it melts, the tile's rain is
   * worth ×(1 + this × the snowpack). Needs `packSeconds` and `meltSeconds`.
   */
  thawBonus?: number;
  packSeconds?: number;
  meltSeconds?: number;
  /** Steps of heat it adds to the ground, in a jar that has temperature. The one thing that makes heat. */
  warmth?: number;
  /** The jar holds this fraction more, at level 1. Tiles of the same kind add up. */
  capacity?: number;
  capacityPerLevel?: number;
  /** Speeds each of these flows up by this fraction at level 1. Tiles of the same kind add up. */
  flowBonus?: { flows: readonly FlowId[]; base: number; perLevel: number };
  /** The new rule at each of `PERK_LEVELS`, in order. */
  perks?: readonly [TilePerk, TilePerk];
  /** Cost to place the first one. Zero for bare dirt. */
  baseCost: number;
  /** Cost multiplier per copy already in the jar. */
  growth: number;
  /** Cost of going from level 1 to level 2. */
  levelCost: number;
  levelGrowth: number;
  maxLevel: number;
  requires?: Requirement;
  sprite: string;
}

const percent = (share: number): string => `${Math.round(share * 100)}%`;

const TALL_GRASS = { share: 0.3, mult: 1.5 };
const STORM_FED_VALUE = 2;
const UNDERSTORY_SHARE = 0.12;
const SPORES_REACH = 2;
const STILTS_SHARE = 0.18;
const LANTERNS_MULT = 2;
const DUNE_SOAK_SECONDS = 30;
const HARDPAN_SOAK_SECONDS = 60;
const MIRAGE_SHARE = 0.25;
const REEDS_COMFORT = 0.04;
const POND_FLOW = { base: 0.2, perLevel: 0.05 };
/** What Fern Groves and Villages make of fog. */
export const FOG_BONUS = 5;
const MESA_POOL = { bonus: 1, share: 0.4 };
const THERMALS = { base: 0.1, perLevel: 0.03 };
const SHADE_BONUS = 0.3;
const CACTUS = { share: 0.25, fill: 90, burst: 10, bonus: 8 };
const TAPROOT_SHARE = 0.15;
const LONG_FLOWER_SECONDS = 20;
const MANGROVE_RUNOFF = 0.5;
const PROP_ROOTS_RUNOFF = 1;
const MANGROVE_FLOW = { base: 0.2, perLevel: 0.05 };
const REEF_POOL = { bonus: 1, share: 1 };
const TIDE_LINE = { base: 0.1, perLevel: 0.03 };
const SHELTER_BONUS = 0.3;
const LIGHTHOUSE = { draw: 4, reach: 1 };
const FRESNEL_MULT = 2;
const LONG_BEAM_REACH = 2;
const TIDEPOOL = { bonus: 8, ebb: 6 };
const ROCK_POOL_FLOOR = 0.3;
const SPRING_TIDE_EBB = 12;
const PEAK = { bonus: 8, pack: 60, melt: 30 };
const SNOW_LINE_PACK = 30;
const LONG_WINTER_MELT = 60;
const STEAM_VENTS = { base: 0.1, perLevel: 0.03 };
const GEYSER_WARMTH = 2;

export const TILES: Record<TileId, TileDef> = {
  dirt: {
    name: 'Bare Dirt',
    blurb: 'Nothing grows here yet.',
    bloomPerMl: 0.1,
    valuePerLevel: 0,
    baseCost: 0,
    growth: 1,
    levelCost: 0,
    levelGrowth: 1,
    maxLevel: 1,
    sprite: 'tile.dirt',
  },
  meadow: {
    name: 'Meadow',
    blurb: 'Steady and simple. Turns any amount of rain into Bloom.',
    bloomPerMl: 1,
    valuePerLevel: 0.5,
    baseCost: 30,
    growth: 2.5,
    levelCost: 400,
    levelGrowth: 4,
    maxLevel: 10,
    perks: [
      {
        name: 'Tall Grass',
        blurb: `Rain beyond ${percent(TALL_GRASS.share)} of the jar's rain is worth ×${TALL_GRASS.mult} here.`,
        rules: { surplus: TALL_GRASS },
      },
      {
        name: 'Storm-fed',
        blurb: `In a Storm its rain is worth ×${STORM_FED_VALUE}.`,
        rules: { stormValue: STORM_FED_VALUE },
      },
    ],
    sprite: 'tile.meadow',
  },
  fern: {
    name: 'Fern Grove',
    blurb: 'Breathes its rain straight back into the air, skipping the pool. Neighbours earn more while it is watered.',
    bloomPerMl: 0.25,
    valuePerLevel: 0.5,
    recycles: true,
    neighborBonus: 0.25,
    neighborBonusPerLevel: 0.1,
    neighborNeedsShare: 0.2,
    fogBonus: FOG_BONUS,
    baseCost: 800,
    growth: 3,
    levelCost: 1_200,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Understory',
        blurb: `Shelters its neighbours fully on ${percent(UNDERSTORY_SHARE)} of the rain.`,
        rules: { neighborNeedsShare: UNDERSTORY_SHARE },
      },
      {
        name: 'Spores',
        blurb: `Its neighbour bonus reaches ${SPORES_REACH} tiles away.`,
        rules: { neighborReach: SPORES_REACH },
      },
    ],
    requires: { bloomThisJar: 300 },
    sprite: 'tile.fern',
  },
  village: {
    name: 'Mushroom Village',
    blurb: 'Pays three times what a Meadow does, but only on a small share of the rain. Send it more and it floods.',
    bloomPerMl: 3,
    valuePerLevel: 0.5,
    comfortShare: 0.12,
    fogBonus: FOG_BONUS,
    baseCost: 5_000,
    growth: 4,
    levelCost: 4_000,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Stilts',
        blurb: `Takes up to ${percent(STILTS_SHARE)} of the rain before it floods.`,
        rules: { comfortShare: STILTS_SHARE },
      },
      {
        name: 'Lanterns',
        blurb: `Lightning that strikes here pays ×${LANTERNS_MULT}.`,
        rules: { boltMult: LANTERNS_MULT },
      },
    ],
    requires: { bloomThisJar: 2_000 },
    sprite: 'tile.village',
  },
  dune: {
    name: 'Dune',
    blurb:
      'Earns little in ordinary rain. Kept on a small share of it, the sand dries out, and in a Storm a dry Dune ' +
      'blooms: aim the rain at it then.',
    bloomPerMl: 0.5,
    valuePerLevel: 0.5,
    dryShare: 0.15,
    drySeconds: 120,
    soakSeconds: DUNE_SOAK_SECONDS,
    stormBonus: 7,
    baseCost: 20_000,
    growth: 4,
    levelCost: 6_000,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Hardpan',
        blurb: `Takes ${HARDPAN_SOAK_SECONDS} seconds to soak instead of ${DUNE_SOAK_SECONDS}, so it holds its bloom through a Storm.`,
        rules: { soakSeconds: HARDPAN_SOAK_SECONDS },
      },
      {
        name: 'Mirage',
        blurb: `Dries out on up to ${percent(MIRAGE_SHARE)} of the rain, so an even spread no longer soaks it.`,
        rules: { dryShare: MIRAGE_SHARE },
      },
    ],
    requires: { upgrade: 'stormGlass' },
    sprite: 'tile.dune',
  },
  pond: {
    name: 'Pond',
    blurb: 'Earns little, but the jar holds more water and the open surface speeds up Evaporate.',
    bloomPerMl: 0.5,
    valuePerLevel: 0.5,
    capacity: 0.3,
    capacityPerLevel: 0.1,
    flowBonus: { flows: ['evaporate'], ...POND_FLOW },
    baseCost: 15_000,
    growth: 4,
    levelCost: 5_000,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Reeds',
        blurb: `Tiles beside it can take ${percent(REEDS_COMFORT)} more of the rain before they flood.`,
        rules: { neighborComfortAdd: REEDS_COMFORT },
      },
      {
        name: 'Mist',
        blurb: 'Speeds up Condense as much as Evaporate.',
        rules: { flowBonus: { flows: ['evaporate', 'condense'], ...POND_FLOW } },
      },
    ],
    requires: { gadgets: [{ id: 'dropper', count: 5 }] },
    sprite: 'tile.pond',
  },
  mesa: {
    name: 'Mesa',
    blurb:
      `Earns more the drier the pool: ×${1 + MESA_POOL.bonus} over an empty basin, falling to ×1 once the pool holds ` +
      `${percent(MESA_POOL.share)} of the jar's water. Whatever keeps water out of the pool feeds it: a fast Evaporate, ` +
      'a slow Collect, a thunderhead, fog.',
    bloomPerMl: 1.5,
    valuePerLevel: 0.5,
    dryPool: MESA_POOL,
    baseCost: 600,
    growth: 3,
    levelCost: 1_500,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Thermals',
        blurb: 'Warm rock lifts the air: it speeds up Evaporate.',
        rules: { flowBonus: { flows: ['evaporate'], ...THERMALS } },
      },
      {
        name: 'Shade',
        blurb: `Tiles beside it earn ${percent(SHADE_BONUS)} more.`,
        rules: { neighborBonus: SHADE_BONUS },
      },
    ],
    requires: { bloomThisJar: 500 },
    sprite: 'tile.mesa',
  },
  cactus: {
    name: 'Cactus',
    blurb:
      `Stores rain in calm weather while it gets ${percent(CACTUS.share)} of it or more, and bursts into flower when a Storm ` +
      `breaks: with a full store its rain is worth ×${1 + CACTUS.bonus} at the first drop, and the store is spent in ` +
      `${CACTUS.burst} seconds.`,
    bloomPerMl: 1.5,
    valuePerLevel: 0.5,
    storeShare: CACTUS.share,
    storeSeconds: CACTUS.fill,
    burstSeconds: CACTUS.burst,
    stormBonus: CACTUS.bonus,
    baseCost: 8_000,
    growth: 4,
    levelCost: 5_000,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Deep Taproot',
        blurb: `Fills its store on ${percent(TAPROOT_SHARE)} of the rain or more, so an even spread is enough.`,
        rules: { storeShare: TAPROOT_SHARE },
      },
      {
        name: 'Long Flowering',
        blurb: `Its store lasts ${LONG_FLOWER_SECONDS} seconds of Storm instead of ${CACTUS.burst}.`,
        rules: { burstSeconds: LONG_FLOWER_SECONDS },
      },
    ],
    requires: { bloomThisJar: 5_000 },
    sprite: 'tile.cactus',
  },
  mangrove: {
    name: 'Mangrove',
    blurb:
      `Roots in the shallows. It takes in ${percent(MANGROVE_RUNOFF)} of the rain that lands on closed ground beside it and ` +
      'earns from it as its own, and its roots speed up Collect.',
    bloomPerMl: 1.5,
    valuePerLevel: 0.5,
    runoff: MANGROVE_RUNOFF,
    flowBonus: { flows: ['collect'], ...MANGROVE_FLOW },
    baseCost: 600,
    growth: 3,
    levelCost: 1_500,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Prop Roots',
        blurb:
          PROP_ROOTS_RUNOFF === 1
            ? 'Takes in all of the rain on closed ground beside it.'
            : `Takes in ${percent(PROP_ROOTS_RUNOFF)} of the rain on closed ground beside it.`,
        rules: { runoff: PROP_ROOTS_RUNOFF },
      },
      {
        name: 'Sea Breeze',
        blurb: 'Speeds up Evaporate as much as Collect.',
        rules: { flowBonus: { flows: ['collect', 'evaporate'], ...MANGROVE_FLOW } },
      },
    ],
    requires: { bloomThisJar: 500 },
    sprite: 'tile.mangrove',
  },
  reef: {
    name: 'Reef',
    blurb:
      `Lives on still water. It earns more the fuller the pool: ×1 over a dry basin, rising to ×${1 + REEF_POOL.bonus} ` +
      `${REEF_POOL.share === 1 ? "with all of the jar's water" : `once ${percent(REEF_POOL.share)} of the jar's water is`} in the pool. ` +
      'Whatever fills the pool feeds it: a fast Collect, a slow Evaporate, a becalmed sea.',
    bloomPerMl: 1.5,
    valuePerLevel: 0.5,
    fullPool: REEF_POOL,
    baseCost: 2_000,
    growth: 3,
    levelCost: 2_500,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Tide Line',
        blurb: 'Speeds up Collect, which fills the pool it lives on.',
        rules: { flowBonus: { flows: ['collect'], ...TIDE_LINE } },
      },
      {
        name: 'Shelter',
        blurb: `Tiles beside it earn ${percent(SHELTER_BONUS)} more.`,
        rules: { neighborBonus: SHELTER_BONUS },
      },
    ],
    requires: { bloomThisJar: 2_000 },
    sprite: 'tile.reef',
  },
  lighthouse: {
    name: 'Lighthouse',
    blurb:
      `Draws the lightning: bolts strike it ${LIGHTHOUSE.draw} times as often as another tile, so you know where to look. ` +
      'A bolt that strikes it also fills the Tidepools beside it. Earns little from rain.',
    bloomPerMl: 0.5,
    valuePerLevel: 0.5,
    boltDraw: LIGHTHOUSE.draw,
    strikeReach: LIGHTHOUSE.reach,
    baseCost: 12_000,
    growth: 4,
    levelCost: 5_000,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Fresnel Lens',
        blurb: `Lightning that strikes it pays ×${FRESNEL_MULT}.`,
        rules: { boltMult: FRESNEL_MULT },
      },
      {
        name: 'Long Beam',
        blurb: `A bolt that strikes it fills Tidepools up to ${LONG_BEAM_REACH} tiles away.`,
        rules: { strikeReach: LONG_BEAM_REACH },
      },
    ],
    requires: { upgrade: 'stormGlass' },
    sprite: 'tile.lighthouse',
  },
  tidepool: {
    name: 'Tidepool',
    blurb:
      `Waits for the tide a Storm brings. A bolt that strikes it fills it, and a full Tidepool's rain is worth ×${1 + TIDEPOOL.bonus} ` +
      `in the Storm. The tide ebbs away over ${TIDEPOOL.ebb} seconds unless another bolt tops it up. Earns little in calm weather.`,
    bloomPerMl: 0.75,
    valuePerLevel: 0.5,
    strikeFill: true,
    ebbSeconds: TIDEPOOL.ebb,
    stormBonus: TIDEPOOL.bonus,
    baseCost: 15_000,
    growth: 4,
    levelCost: 6_000,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Rock Pool',
        blurb: `Never falls below ${percent(ROCK_POOL_FLOOR)} full while a Storm is on, so it is ready for the first drop.`,
        rules: { strikeFloor: ROCK_POOL_FLOOR },
      },
      {
        name: 'Spring Tide',
        blurb: `The tide takes ${SPRING_TIDE_EBB} seconds to ebb instead of ${TIDEPOOL.ebb}.`,
        rules: { ebbSeconds: SPRING_TIDE_EBB },
      },
    ],
    requires: { upgrade: 'stormGlass' },
    sprite: 'tile.tidepool',
  },
  peak: {
    name: 'Peak',
    blurb:
      `Holds snow. While the high sky is Frozen and the ground is Cold, its snowpack builds over ${PEAK.pack} seconds. ` +
      `Bring the ground up to Mild and it thaws: for the ${PEAK.melt} seconds the melt lasts, its rain is worth up to ×${1 + PEAK.bonus}.`,
    bloomPerMl: 1,
    valuePerLevel: 0.5,
    thawBonus: PEAK.bonus,
    packSeconds: PEAK.pack,
    meltSeconds: PEAK.melt,
    baseCost: 3_000,
    growth: 4,
    levelCost: 3_000,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Snow Line',
        blurb: `The snowpack builds in ${SNOW_LINE_PACK} seconds instead of ${PEAK.pack}.`,
        rules: { packSeconds: SNOW_LINE_PACK },
      },
      {
        name: 'Long Winter',
        blurb: `The melt lasts ${LONG_WINTER_MELT} seconds instead of ${PEAK.melt}.`,
        rules: { meltSeconds: LONG_WINTER_MELT },
      },
    ],
    requires: { bloomThisJar: 2_000 },
    sprite: 'tile.peak',
  },
  hotSpring: {
    name: 'Hot Spring',
    blurb: 'Warm water from below. It makes heat, the one thing that does: the ground stands a step warmer for each one.',
    bloomPerMl: 1,
    valuePerLevel: 0.5,
    warmth: 1,
    baseCost: 6_000,
    growth: 4,
    levelCost: 4_000,
    levelGrowth: 3,
    maxLevel: 10,
    perks: [
      {
        name: 'Steam Vents',
        blurb: 'Speeds up Evaporate.',
        rules: { flowBonus: { flows: ['evaporate'], ...STEAM_VENTS } },
      },
      {
        name: 'Geyser',
        blurb: `Warms the ground ${GEYSER_WARMTH} steps instead of one.`,
        rules: { warmth: GEYSER_WARMTH },
      },
    ],
    requires: { bloomThisJar: 5_000 },
    sprite: 'tile.hotSpring',
  },
};

const rulesByLevel = new Map<TileDef, TileDef[]>();

/**
 * The tile as it behaves at this level: its row with the rules of every perk it has reached laid
 * over it. Anything that reads a rule (rather than a name, a cost or a sprite) should read it from here.
 */
export function tileRules(def: TileDef, level: number): TileDef {
  if (!def.perks) return def;
  let steps = rulesByLevel.get(def);
  if (!steps) {
    steps = [def];
    let merged = def;
    for (const perk of def.perks) {
      merged = { ...merged, ...perk.rules };
      steps.push(merged);
    }
    rulesByLevel.set(def, steps);
  }
  return steps[tilePerkCount(level)] ?? def;
}

/** How many perk levels this level has reached. */
export function tilePerkCount(level: number): number {
  return PERK_LEVELS.filter((at) => level >= at).length;
}

/** The perks a tile has at this level, each with the level it arrived at. */
export function tilePerks(def: TileDef, level: number): { perk: TilePerk; level: number }[] {
  return (def.perks ?? []).slice(0, tilePerkCount(level)).map((perk, i) => ({ perk, level: PERK_LEVELS[i] ?? 0 }));
}

/** The perk a tile gets on reaching exactly this level, if any. */
export function tilePerkAt(def: TileDef, level: number): TilePerk | null {
  const index = (PERK_LEVELS as readonly number[]).indexOf(level);
  return index >= 0 ? (def.perks?.[index] ?? null) : null;
}

export function tileValue(def: TileDef, level: number): number {
  return def.bloomPerMl * (1 + def.valuePerLevel * (level - 1));
}

/** The largest share of the rain the tile can use, or Infinity when it has no limit. */
/** What a fog level (0 to BALANCE.fog.maxShare) multiplies this tile's Bloom by. */
export function tileFogMult(def: TileDef, fog: number): number {
  return 1 + (def.fogBonus ?? 0) * Math.max(0, fog);
}

export function tileComfortShare(def: TileDef): number {
  return def.comfortShare ?? Infinity;
}

export function tileNeighborBonus(def: TileDef, level: number): number {
  if (def.neighborBonus === undefined) return 0;
  return def.neighborBonus + (def.neighborBonusPerLevel ?? 0) * (level - 1);
}

/** Fraction of extra jar capacity one tile gives at this level. */
export function tileCapacity(def: TileDef, level: number): number {
  if (def.capacity === undefined) return 0;
  return def.capacity + (def.capacityPerLevel ?? 0) * (level - 1);
}

/** Fraction one tile adds to its flow at this level. */
export function tileFlowBonus(def: TileDef, level: number): number {
  if (def.flowBonus === undefined) return 0;
  return def.flowBonus.base + def.flowBonus.perLevel * (level - 1);
}

/** Whether the tile keeps a meter on its slot: how dry it is, how full its store is, how far in its tide is, or how deep its snow. */
export function tileHasMeter(def: TileDef): boolean {
  return (
    def.dryShare !== undefined || def.storeShare !== undefined || def.strikeFill === true || def.thawBonus !== undefined
  );
}

/** What a tile's rain is multiplied by while its snow is melting, given how deep the snowpack is (0 to 1). */
export function tileThawMult(def: TileDef, pack: number): number {
  return 1 + (def.thawBonus ?? 0) * Math.max(0, Math.min(1, pack));
}

/** What a tile's rain is multiplied by during a Storm, given its meter (0 to 1): how dry it is, or how much it has stored. */
export function tileStormMult(def: TileDef, dry: number): number {
  return (def.stormValue ?? 1) * (1 + (def.stormBonus ?? 0) * Math.max(0, Math.min(1, dry)));
}

/** What a tile's Bloom is multiplied by when the pool holds this share of the jar's water (0 to 1). */
export function tilePoolMult(def: TileDef, poolShare: number): number {
  const pool = Math.max(0, Math.min(1, poolShare));
  let mult = 1;
  if (def.dryPool !== undefined) mult *= 1 + def.dryPool.bonus * Math.max(0, 1 - pool / def.dryPool.share);
  if (def.fullPool !== undefined) mult *= 1 + def.fullPool.bonus * Math.min(1, pool / def.fullPool.share);
  return mult;
}

/** 0 to 1: how much of its neighbour bonus a tile gives when it gets `share` of the rain. */
export function tileWatered(def: TileDef, share: number): number {
  const need = def.neighborNeedsShare ?? 0;
  if (need <= 0) return 1;
  return Math.max(0, Math.min(1, share / need));
}
