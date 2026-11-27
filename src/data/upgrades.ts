import type { FlagId, FlowId, GadgetId, Requirement, TileId, UpgradeId } from './ids';

export type UpgradeEffect =
  // ---- Plain multipliers. The GDD allows these to be at most half the list. ----
  | { kind: 'flowMult'; flow: FlowId; mult: number }
  | { kind: 'bloomMult'; mult: number }
  | { kind: 'dropperMult'; mult: number }
  // ---- Relationships: the size of the effect depends on another part of the jar. ----
  /** The flow is faster the fuller the jar: ×(1 + atFull) when the water is at capacity. */
  | { kind: 'flowPerFill'; flow: FlowId; atFull: number }
  /** The flow is faster by `perTile` for each open slot planted with `tile`. */
  | { kind: 'flowPerTile'; flow: FlowId; tile: TileId; perTile: number }
  /** The flow is faster by `perLevel` for each one of `gadget` owned. */
  | { kind: 'flowPerGadget'; flow: FlowId; gadget: GadgetId; perLevel: number }
  /** At full Gust this flow is multiplied by 1 + bonus, replacing the usual figure in BALANCE.gust. */
  | { kind: 'gustBonus'; flow: 'condense' | 'rain'; bonus: number }
  /** Every planted tile earns `perNeighbor` more for each kind of plant, other than its own, growing next to it. */
  | { kind: 'mixedNeighbors'; perNeighbor: number }
  /** All Bloom ×(2 − the slowest flow's share of the lap), and never more than ×(1 + max). */
  | { kind: 'evenLap'; max: number }
  /** The flow is faster by `perKind` for each kind of plant growing in the jar. */
  | { kind: 'flowPerKinds'; flow: FlowId; perKind: number }
  /** The flow is faster by `perLevel` for each level of every planted tile. */
  | { kind: 'flowPerLevels'; flow: FlowId; perLevel: number }
  /** The flow is faster by `perStorm` for each Storm released in this jar, and never by more than `max`. */
  | { kind: 'flowPerStorms'; flow: FlowId; perStorm: number; max: number }
  /** The flow is faster by `perCork` for each Cork this jar would be worth if it were sealed now. */
  | { kind: 'flowPerCork'; flow: FlowId; perCork: number }
  /** The flow is ×(1 + atFull × the fog level). */
  | { kind: 'flowPerFog'; flow: FlowId; atFull: number }
  /** All Bloom is higher by `perLevel` for each one of `gadget` owned. */
  | { kind: 'bloomPerGadget'; gadget: GadgetId; perLevel: number }
  /** The jar holds `perLevel` more for each one of `gadget` owned. New room arrives full: see `buyUpgrade` and `dropperSize`. */
  | { kind: 'capacityPerGadget'; gadget: GadgetId; perLevel: number }
  /** Each Dropper also adds this share of the jar's empty room. */
  | { kind: 'dropperRoom'; share: number }
  /** Turns on a rule change. What the flag does lives in the sim. */
  | { kind: 'flag'; flag: FlagId };

/** Effects whose size never depends on anything else in the jar. */
export const PLAIN_KINDS: readonly UpgradeEffect['kind'][] = ['flowMult', 'bloomMult', 'dropperMult'];

export interface UpgradeDef {
  name: string;
  blurb: string;
  cost: number;
  effect: UpgradeEffect;
  /** Shown in the shop once this holds. */
  requires: Requirement;
}

const percent = (fraction: number): string => `${Number((fraction * 100).toFixed(1))}%`;
const times = (mult: number): string => `×${Number(mult.toFixed(2))}`;

// The numbers the relationship upgrades run on, so each blurb is written from the value it describes.
const POOL_MIRROR_AT_FULL = 1.5;
const WIND_FINS_BONUS = 5;
const VILLAGE_BELLS_PER_TILE = 0.35;
const MEADOW_RUNNELS_PER_TILE = 0.25;
const ROOT_MAT_PER_LENS = 0.5;
const POLLINATORS_PER_NEIGHBOR = 0.25;
const GOLDEN_HOUR_MAX = 0.75;
const PIPETTE_ROOM_SHARE = 0.04;
// The later tiers (50 owned and up).
const WARM_STONES_PER_TILE = 0.4;
const DEW_POINT_AT_FULL = 3;
const STORM_CHIMES_PER_STORM = 0.03;
const STORM_CHIMES_MAX = 1.5;
const WORN_SMOOTH_PER_CORK = 0.06;
/** The tier at 80 owned ties each stage line to the next one round the cycle. */
const RING_PER_GADGET = 0.02;
const NOON_MARKS_PER_LEVEL = 0.04;
const FERN_FROST_PER_TILE = 0.4;
const SONGBOOK_PER_KIND = 0.25;
const REED_BEDS_PER_TILE = 0.4;
/** The tier at 200 owned turns every further gadget of the line into Bloom. */
const CAPSTONE_PER_GADGET = 0.01;
const MENISCUS_PER_DROPPER = 0.005;
const SPRING_LINE_PER_DROPPER = 0.01;
const BRIMFUL_PER_DROPPER = 0.005;
const WELLSPRING_PER_DROPPER = 0.01;

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  // Sun Lens line
  lensPolish: {
    name: 'Lens Polish',
    blurb: 'Evaporate ×2.',
    cost: 8_000,
    effect: { kind: 'flowMult', flow: 'evaporate', mult: 2 },
    requires: { gadgets: [{ id: 'sunLens', count: 10 }] },
  },
  lensTwin: {
    name: 'Pool Mirror',
    blurb: `The pool throws light back up. Evaporate is faster the fuller the jar, up to ${times(1 + POOL_MIRROR_AT_FULL)} when it is full.`,
    cost: 800_000,
    effect: { kind: 'flowPerFill', flow: 'evaporate', atFull: POOL_MIRROR_AT_FULL },
    requires: { gadgets: [{ id: 'sunLens', count: 25 }] },
  },
  lensBurning: {
    name: 'Burning Glass',
    blurb: 'Evaporate ×2.',
    cost: 120_000_000,
    effect: { kind: 'flowMult', flow: 'evaporate', mult: 2 },
    requires: { gadgets: [{ id: 'sunLens', count: 40 }] },
  },
  lensStones: {
    name: 'Warm Stones',
    blurb: `Sand soaks up the light. Evaporate is ${percent(WARM_STONES_PER_TILE)} faster for each Dune in the jar.`,
    cost: 13_000_000_000,
    effect: { kind: 'flowPerTile', flow: 'evaporate', tile: 'dune', perTile: WARM_STONES_PER_TILE },
    requires: { gadgets: [{ id: 'sunLens', count: 50 }] },
  },
  lensQuartz: {
    name: 'Quartz Lens',
    blurb: 'Evaporate ×2.',
    cost: 740_000_000_000,
    effect: { kind: 'flowMult', flow: 'evaporate', mult: 2 },
    requires: { gadgets: [{ id: 'sunLens', count: 60 }] },
  },
  lensExchange: {
    name: 'Heat Exchange',
    blurb: `Warm air off the coils rises into the light. Evaporate is ${percent(RING_PER_GADGET)} faster for each Dew Coil.`,
    cost: 2.4e15,
    effect: { kind: 'flowPerGadget', flow: 'evaporate', gadget: 'dewCoil', perLevel: RING_PER_GADGET },
    requires: { gadgets: [{ id: 'sunLens', count: 80 }] },
  },
  lensArray: {
    name: 'Lens Array',
    blurb: 'Evaporate ×3.',
    cost: 8.1e18,
    effect: { kind: 'flowMult', flow: 'evaporate', mult: 3 },
    requires: { gadgets: [{ id: 'sunLens', count: 100 }] },
  },
  lensNoon: {
    name: 'Noon Marks',
    blurb: `A taller garden catches more sun. Evaporate is ${percent(NOON_MARKS_PER_LEVEL)} faster for each level of every planted tile.`,
    cost: 2.1e23,
    effect: { kind: 'flowPerLevels', flow: 'evaporate', perLevel: NOON_MARKS_PER_LEVEL },
    requires: { gadgets: [{ id: 'sunLens', count: 125 }] },
  },
  lensCorona: {
    name: 'Corona Glass',
    blurb: 'Evaporate ×4.',
    cost: 5.2e27,
    effect: { kind: 'flowMult', flow: 'evaporate', mult: 4 },
    requires: { gadgets: [{ id: 'sunLens', count: 150 }] },
  },
  lensSecondSun: {
    name: 'Second Sun',
    blurb: `All Bloom +${percent(CAPSTONE_PER_GADGET)} for each Sun Lens, and for every one bought after this.`,
    cost: 3.3e36,
    effect: { kind: 'bloomPerGadget', gadget: 'sunLens', perLevel: CAPSTONE_PER_GADGET },
    requires: { gadgets: [{ id: 'sunLens', count: 200 }] },
  },
  // Dew Coil line
  coilFrost: {
    name: 'Frosted Coil',
    blurb: 'Condense ×2.',
    cost: 25_000,
    effect: { kind: 'flowMult', flow: 'condense', mult: 2 },
    requires: { gadgets: [{ id: 'dewCoil', count: 10 }] },
  },
  coilDouble: {
    name: 'Wind Fins',
    blurb: `Fins on the coils catch the breeze. A full Gust now speeds Condense up ${times(1 + WIND_FINS_BONUS)}. Desk Fans count.`,
    cost: 2_000_000,
    effect: { kind: 'gustBonus', flow: 'condense', bonus: WIND_FINS_BONUS },
    requires: { gadgets: [{ id: 'dewCoil', count: 25 }] },
  },
  coilCryo: {
    name: 'Cryo Coil',
    blurb: 'Condense ×2.',
    cost: 300_000_000,
    effect: { kind: 'flowMult', flow: 'condense', mult: 2 },
    requires: { gadgets: [{ id: 'dewCoil', count: 40 }] },
  },
  coilDewPoint: {
    name: 'Dew Point',
    blurb: `Fog chills the coils. Condense is faster the more fog lies on the tiles: ${times(1 + DEW_POINT_AT_FULL * 0.4)} with 40% of the jar kept as settled fog.`,
    cost: 26_000_000_000,
    effect: { kind: 'flowPerFog', flow: 'condense', atFull: DEW_POINT_AT_FULL },
    requires: { gadgets: [{ id: 'dewCoil', count: 50 }] },
  },
  coilCopper: {
    name: 'Copper Windings',
    blurb: 'Condense ×2.',
    cost: 1.5e12,
    effect: { kind: 'flowMult', flow: 'condense', mult: 2 },
    requires: { gadgets: [{ id: 'dewCoil', count: 60 }] },
  },
  coilSinging: {
    name: 'Singing Coils',
    blurb: `The chimes shake the dew loose. Condense is ${percent(RING_PER_GADGET)} faster for each Rain Chime.`,
    cost: 4.9e15,
    effect: { kind: 'flowPerGadget', flow: 'condense', gadget: 'rainChime', perLevel: RING_PER_GADGET },
    requires: { gadgets: [{ id: 'dewCoil', count: 80 }] },
  },
  coilHelix: {
    name: 'Double Helix',
    blurb: 'Condense ×3.',
    cost: 1.6e19,
    effect: { kind: 'flowMult', flow: 'condense', mult: 3 },
    requires: { gadgets: [{ id: 'dewCoil', count: 100 }] },
  },
  coilFernFrost: {
    name: 'Fern Frost',
    blurb: `Fronds make cold corners. Condense is ${percent(FERN_FROST_PER_TILE)} faster for each Fern Grove in the jar.`,
    cost: 4.1e23,
    effect: { kind: 'flowPerTile', flow: 'condense', tile: 'fern', perTile: FERN_FROST_PER_TILE },
    requires: { gadgets: [{ id: 'dewCoil', count: 125 }] },
  },
  coilAbsolute: {
    name: 'Absolute Coil',
    blurb: 'Condense ×4.',
    cost: 1e28,
    effect: { kind: 'flowMult', flow: 'condense', mult: 4 },
    requires: { gadgets: [{ id: 'dewCoil', count: 150 }] },
  },
  coilGlacier: {
    name: 'Pocket Glacier',
    blurb: `All Bloom +${percent(CAPSTONE_PER_GADGET)} for each Dew Coil, and for every one bought after this.`,
    cost: 6.6e36,
    effect: { kind: 'bloomPerGadget', gadget: 'dewCoil', perLevel: CAPSTONE_PER_GADGET },
    requires: { gadgets: [{ id: 'dewCoil', count: 200 }] },
  },
  // Rain Chime line
  chimeGlass: {
    name: 'Glass Rods',
    blurb: 'Rain ×2.',
    cost: 80_000,
    effect: { kind: 'flowMult', flow: 'rain', mult: 2 },
    requires: { gadgets: [{ id: 'rainChime', count: 10 }] },
  },
  chimeChoir: {
    name: 'Village Bells',
    blurb: `The villagers ring along. Rain is ${percent(VILLAGE_BELLS_PER_TILE)} faster for each Mushroom Village in the jar.`,
    cost: 6_000_000,
    effect: { kind: 'flowPerTile', flow: 'rain', tile: 'village', perTile: VILLAGE_BELLS_PER_TILE },
    requires: { gadgets: [{ id: 'rainChime', count: 25 }] },
  },
  chimeGong: {
    name: 'Tiny Gong',
    blurb: 'Rain ×2.',
    cost: 800_000_000,
    effect: { kind: 'flowMult', flow: 'rain', mult: 2 },
    requires: { gadgets: [{ id: 'rainChime', count: 40 }] },
  },
  chimeStorm: {
    name: 'Storm Chimes',
    blurb: `The chimes remember thunder. Rain is ${percent(STORM_CHIMES_PER_STORM)} faster for each Storm released in this jar, up to ${times(1 + STORM_CHIMES_MAX)}.`,
    cost: 64_000_000_000,
    effect: { kind: 'flowPerStorms', flow: 'rain', perStorm: STORM_CHIMES_PER_STORM, max: STORM_CHIMES_MAX },
    requires: { gadgets: [{ id: 'rainChime', count: 50 }] },
  },
  chimeSilver: {
    name: 'Silver Rods',
    blurb: 'Rain ×2.',
    cost: 3.7e12,
    effect: { kind: 'flowMult', flow: 'rain', mult: 2 },
    requires: { gadgets: [{ id: 'rainChime', count: 60 }] },
  },
  chimeGutter: {
    name: 'Gutter Song',
    blurb: `The channels hum along. Rain is ${percent(RING_PER_GADGET)} faster for each Drip Channel.`,
    cost: 1.2e16,
    effect: { kind: 'flowPerGadget', flow: 'rain', gadget: 'dripChannel', perLevel: RING_PER_GADGET },
    requires: { gadgets: [{ id: 'rainChime', count: 80 }] },
  },
  chimeCarillon: {
    name: 'Carillon',
    blurb: 'Rain ×3.',
    cost: 4.1e19,
    effect: { kind: 'flowMult', flow: 'rain', mult: 3 },
    requires: { gadgets: [{ id: 'rainChime', count: 100 }] },
  },
  chimeSongbook: {
    name: 'Songbook',
    blurb: `A tune for every plant. Rain is ${percent(SONGBOOK_PER_KIND)} faster for each kind of plant growing in the jar.`,
    cost: 1e24,
    effect: { kind: 'flowPerKinds', flow: 'rain', perKind: SONGBOOK_PER_KIND },
    requires: { gadgets: [{ id: 'rainChime', count: 125 }] },
  },
  chimeGreatBell: {
    name: 'Great Bell',
    blurb: 'Rain ×4.',
    cost: 2.6e28,
    effect: { kind: 'flowMult', flow: 'rain', mult: 4 },
    requires: { gadgets: [{ id: 'rainChime', count: 150 }] },
  },
  chimeMonsoon: {
    name: 'Monsoon Choir',
    blurb: `All Bloom +${percent(CAPSTONE_PER_GADGET)} for each Rain Chime, and for every one bought after this.`,
    cost: 1.7e37,
    effect: { kind: 'bloomPerGadget', gadget: 'rainChime', perLevel: CAPSTONE_PER_GADGET },
    requires: { gadgets: [{ id: 'rainChime', count: 200 }] },
  },
  // Drip Channel line
  channelMoss: {
    name: 'Moss Lining',
    blurb: 'Collect ×2.',
    cost: 250_000,
    effect: { kind: 'flowMult', flow: 'collect', mult: 2 },
    requires: { gadgets: [{ id: 'dripChannel', count: 10 }] },
  },
  channelBamboo: {
    name: 'Meadow Runnels',
    blurb: `Grass roots guide the run-off. Collect is ${percent(MEADOW_RUNNELS_PER_TILE)} faster for each Meadow in the jar.`,
    cost: 16_000_000,
    effect: { kind: 'flowPerTile', flow: 'collect', tile: 'meadow', perTile: MEADOW_RUNNELS_PER_TILE },
    requires: { gadgets: [{ id: 'dripChannel', count: 25 }] },
  },
  channelAqueduct: {
    name: 'Aqueduct',
    blurb: 'Collect ×2.',
    cost: 2_000_000_000,
    effect: { kind: 'flowMult', flow: 'collect', mult: 2 },
    requires: { gadgets: [{ id: 'dripChannel', count: 40 }] },
  },
  channelWornSmooth: {
    name: 'Worn Smooth',
    blurb: `Water that has run the same way long enough cuts its own bed. Collect is ${percent(WORN_SMOOTH_PER_CORK)} faster for each Cork this jar is worth.`,
    cost: 100_000_000_000,
    effect: { kind: 'flowPerCork', flow: 'collect', perCork: WORN_SMOOTH_PER_CORK },
    requires: { gadgets: [{ id: 'dripChannel', count: 50 }] },
  },
  channelSlate: {
    name: 'Slate Gutters',
    blurb: 'Collect ×2.',
    cost: 5.9e12,
    effect: { kind: 'flowMult', flow: 'collect', mult: 2 },
    requires: { gadgets: [{ id: 'dripChannel', count: 60 }] },
  },
  channelSunTrap: {
    name: 'Sun-warmed Stone',
    blurb: `Warm channels run quicker. Collect is ${percent(RING_PER_GADGET)} faster for each Sun Lens.`,
    cost: 2e16,
    effect: { kind: 'flowPerGadget', flow: 'collect', gadget: 'sunLens', perLevel: RING_PER_GADGET },
    requires: { gadgets: [{ id: 'dripChannel', count: 80 }] },
  },
  channelCanal: {
    name: 'Canal Locks',
    blurb: 'Collect ×3.',
    cost: 6.5e19,
    effect: { kind: 'flowMult', flow: 'collect', mult: 3 },
    requires: { gadgets: [{ id: 'dripChannel', count: 100 }] },
  },
  channelReeds: {
    name: 'Reed Beds',
    blurb: `Reeds draw the run-off in. Collect is ${percent(REED_BEDS_PER_TILE)} faster for each Pond in the jar.`,
    cost: 1.6e24,
    effect: { kind: 'flowPerTile', flow: 'collect', tile: 'pond', perTile: REED_BEDS_PER_TILE },
    requires: { gadgets: [{ id: 'dripChannel', count: 125 }] },
  },
  channelDelta: {
    name: 'River Delta',
    blurb: 'Collect ×4.',
    cost: 4.1e28,
    effect: { kind: 'flowMult', flow: 'collect', mult: 4 },
    requires: { gadgets: [{ id: 'dripChannel', count: 150 }] },
  },
  channelWatershed: {
    name: 'Watershed',
    blurb: `All Bloom +${percent(CAPSTONE_PER_GADGET)} for each Drip Channel, and for every one bought after this.`,
    cost: 2.6e37,
    effect: { kind: 'bloomPerGadget', gadget: 'dripChannel', perLevel: CAPSTONE_PER_GADGET },
    requires: { gadgets: [{ id: 'dripChannel', count: 200 }] },
  },
  // Dropper line
  dropperWide: {
    name: 'Wide Bulb',
    blurb: 'Each Dropper adds twice as much water.',
    cost: 10_000,
    effect: { kind: 'dropperMult', mult: 2 },
    requires: { gadgets: [{ id: 'dropper', count: 15 }] },
  },
  dropperPipette: {
    name: 'Pipette Rack',
    blurb: `Each Dropper also adds ${percent(PIPETTE_ROOM_SHARE)} of the jar's empty room. A bigger jar fills faster.`,
    cost: 300_000,
    effect: { kind: 'dropperRoom', share: PIPETTE_ROOM_SHARE },
    requires: { gadgets: [{ id: 'dropper', count: 30 }] },
  },
  dropperMeniscus: {
    name: 'Meniscus',
    blurb: `Water bulges above the rim. The jar holds ${percent(MENISCUS_PER_DROPPER)} more for each Dropper, and the new room arrives full.`,
    cost: 34_000_000,
    effect: { kind: 'capacityPerGadget', gadget: 'dropper', perLevel: MENISCUS_PER_DROPPER },
    requires: { gadgets: [{ id: 'dropper', count: 50 }] },
  },
  dropperSpring: {
    name: 'Spring Line',
    blurb: `Every drop finds the pool. Collect is ${percent(SPRING_LINE_PER_DROPPER)} faster for each Dropper.`,
    cost: 1.7e13,
    effect: { kind: 'flowPerGadget', flow: 'collect', gadget: 'dropper', perLevel: SPRING_LINE_PER_DROPPER },
    requires: { gadgets: [{ id: 'dropper', count: 100 }] },
  },
  dropperBrim: {
    name: 'Brimful',
    blurb: `All Bloom +${percent(BRIMFUL_PER_DROPPER)} for each Dropper.`,
    cost: 8.5e18,
    effect: { kind: 'bloomPerGadget', gadget: 'dropper', perLevel: BRIMFUL_PER_DROPPER },
    requires: { gadgets: [{ id: 'dropper', count: 150 }] },
  },
  dropperWell: {
    name: 'Wellspring',
    blurb: `The jar holds another ${percent(WELLSPRING_PER_DROPPER)} more for each Dropper, and the new room arrives full.`,
    cost: 4.3e24,
    effect: { kind: 'capacityPerGadget', gadget: 'dropper', perLevel: WELLSPRING_PER_DROPPER },
    requires: { gadgets: [{ id: 'dropper', count: 200 }] },
  },
  // Bloom
  richSoil: {
    name: 'Rich Soil',
    blurb: 'All Bloom ×1.5.',
    cost: 600,
    effect: { kind: 'bloomMult', mult: 1.5 },
    requires: { bloomThisJar: 400 },
  },
  pollinators: {
    name: 'Pollinators',
    blurb: `Bees carry pollen between different plants. Each tile earns ${percent(POLLINATORS_PER_NEIGHBOR)} more for each other kind of plant growing next to it.`,
    cost: 100_000,
    effect: { kind: 'mixedNeighbors', perNeighbor: POLLINATORS_PER_NEIGHBOR },
    requires: { bloomThisJar: 40_000 },
  },
  goldenHour: {
    name: 'Golden Hour',
    blurb: `A jar in balance glows. All Bloom up to ${times(1 + GOLDEN_HOUR_MAX)}: the smaller the slowest stage's share of the lap, the more.`,
    cost: 3_000_000,
    effect: { kind: 'evenLap', max: GOLDEN_HOUR_MAX },
    requires: { bloomThisJar: 1_000_000 },
  },
  // Rule changers
  prism: {
    name: 'Prism',
    blurb: 'Sun Lenses also help Condense, at a tenth of their strength.',
    cost: 4_000,
    effect: { kind: 'flag', flag: 'prism' },
    requires: {
      gadgets: [
        { id: 'sunLens', count: 10 },
        { id: 'dewCoil', count: 10 },
      ],
    },
  },
  rootMat: {
    name: 'Root Mat',
    blurb: `Ferns breathe faster in the light. Fern Groves return their rain ${percent(ROOT_MAT_PER_LENS)} faster for each Sun Lens.`,
    cost: 6_000,
    effect: { kind: 'flowPerGadget', flow: 'transpire', gadget: 'sunLens', perLevel: ROOT_MAT_PER_LENS },
    requires: { tile: 'fern' },
  },
  stormGlass: {
    name: 'Storm Glass',
    blurb: 'Unlocks thunderheads. Hold water back, then release it as a Storm.',
    cost: 6_000,
    effect: { kind: 'flag', flag: 'thunderheads' },
    requires: { bloomThisJar: 5_000 },
  },
  overflowLip: {
    name: 'Overflow Lip',
    blurb: 'Rain above a Village’s share spills onto its neighbours instead of being wasted.',
    cost: 30_000,
    effect: { kind: 'flag', flag: 'overflowLip' },
    requires: { tile: 'village' },
  },
  stormBell: {
    name: 'Storm Bell',
    blurb: 'A ripe thunderhead releases itself.',
    cost: 120_000,
    effect: { kind: 'flag', flag: 'stormBell' },
    requires: { storms: 3, upgrade: 'stormGlass' },
  },
  coldSaucer: {
    name: 'Cold Saucer',
    blurb:
      'A saucer of ice on the lid, and the air under it turns to mist. Unlocks Fog: water kept as fog does not rain, but Fern Groves and Villages earn more under it.',
    cost: 5_000_000,
    effect: { kind: 'flag', flag: 'fog' },
    requires: { bloomThisJar: 4_000_000 },
  },
};
