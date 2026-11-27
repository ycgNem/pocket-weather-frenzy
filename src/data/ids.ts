/**
 * Every content id in one place, so data tables and the sim can refer to each other
 * without circular imports. Adding content starts here.
 */

export const STAGES = ['evaporate', 'condense', 'rain', 'collect'] as const;
export type StageId = (typeof STAGES)[number];

/** A stage, or the Fern Grove shortcut from canopy straight back to vapor. */
export type FlowId = StageId | 'transpire';
export const FLOWS: readonly FlowId[] = [...STAGES, 'transpire'];

export const RESERVOIRS = ['pool', 'vapor', 'cloud', 'thunder', 'fog', 'soil', 'canopy'] as const;
export type ReservoirId = (typeof RESERVOIRS)[number];

export const GADGET_IDS = [
  'sunLens',
  'dewCoil',
  'rainChime',
  'dripChannel',
  'dropper',
  'deskFan',
  'lightningRod',
  'heatPump',
] as const;
export type GadgetId = (typeof GADGET_IDS)[number];

export const TILE_IDS = ['dirt', 'meadow', 'fern', 'village', 'dune', 'pond', 'mesa', 'cactus', 'mangrove', 'reef', 'lighthouse', 'tidepool', 'peak', 'hotSpring'] as const;
export type TileId = (typeof TILE_IDS)[number];

/** The kinds of jar, in the order the picker shows them. The first is the one every account starts in. */
export const BIOME_IDS = ['meadow', 'desert', 'island', 'coast', 'alpine'] as const;
export type BiomeId = (typeof BIOME_IDS)[number];

/** The bands of a jar that has temperature, from the bottom up. */
export const BAND_IDS = ['ground', 'lowSky', 'highSky'] as const;
export type BandId = (typeof BAND_IDS)[number];

export const UPGRADE_IDS = [
  'lensPolish',
  'lensTwin',
  'lensBurning',
  'lensStones',
  'lensQuartz',
  'lensExchange',
  'lensArray',
  'lensNoon',
  'lensCorona',
  'lensSecondSun',
  'coilFrost',
  'coilDouble',
  'coilCryo',
  'coilDewPoint',
  'coilCopper',
  'coilSinging',
  'coilHelix',
  'coilFernFrost',
  'coilAbsolute',
  'coilGlacier',
  'chimeGlass',
  'chimeChoir',
  'chimeGong',
  'chimeStorm',
  'chimeSilver',
  'chimeGutter',
  'chimeCarillon',
  'chimeSongbook',
  'chimeGreatBell',
  'chimeMonsoon',
  'channelMoss',
  'channelBamboo',
  'channelAqueduct',
  'channelWornSmooth',
  'channelSlate',
  'channelSunTrap',
  'channelCanal',
  'channelReeds',
  'channelDelta',
  'channelWatershed',
  'dropperWide',
  'dropperPipette',
  'dropperMeniscus',
  'dropperSpring',
  'dropperBrim',
  'dropperWell',
  'richSoil',
  'pollinators',
  'goldenHour',
  'prism',
  'rootMat',
  'stormGlass',
  'overflowLip',
  'stormBell',
  'coldSaucer',
] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];

/** Where Bloom comes from, for the statistics page. Every payment names one. */
export const BLOOM_SOURCES = ['rain', 'storm', 'bolts', 'rods', 'desk', 'away', 'thaw'] as const;
export type BloomSource = (typeof BLOOM_SOURCES)[number];

export const FLAG_IDS = ['thunderheads', 'stormBell', 'overflowLip', 'prism', 'fog'] as const;
export type FlagId = (typeof FLAG_IDS)[number];

/** The Workbench: a short trunk everyone buys, then three branches bought in whatever order suits the player. */
export const WORKBENCH_BRANCHES = ['bench', 'flow', 'storm', 'land'] as const;
export type WorkbenchBranch = (typeof WORKBENCH_BRANCHES)[number];

/** In branch order: each node after the first in its branch needs the one before it. */
export const WORKBENCH_IDS = [
  // Bench
  'polishedGlass',
  'starterKit',
  'nightLight',
  // Flow
  'windUpFan',
  'bulkOrder',
  'biggerJar1',
  'weatherCock',
  'deepDropper',
  'standingOrder',
  'tradeWinds',
  'biggerJar2',
  // Storm
  'bottledLightning',
  'quickCharge',
  'copperRod',
  'longStorm',
  'forkLightning',
  'chainCombo',
  'staticCharge',
  // Land
  'cuttings',
  'seedPacket',
  'heirloomSeeds',
  'wideEaves',
  'deepRoots',
  'greenhouseGlass',
  'lidPolish',
] as const;
export type WorkbenchId = (typeof WORKBENCH_IDS)[number];

/** In the order they join the game. The first two are there from the first jar. */
export const DESK_EVENT_IDS = ['sunbeam', 'draft', 'moth', 'kettle', 'lamp', 'cat'] as const;
export type DeskEventId = (typeof DESK_EVENT_IDS)[number];

/** A condition for showing or unlocking a piece of content. Every listed part must hold. */
export interface Requirement {
  gadgets?: readonly { id: GadgetId; count: number }[];
  bloomThisJar?: number;
  upgrade?: UpgradeId;
  tile?: TileId;
  storms?: number;
  /** The jar has temperature. */
  heat?: boolean;
}

/** Stickers, in the order the sheet shows them. */
export const STICKER_IDS = [
  'firstDrops',
  'greenThumb',
  'millionPetals',
  'billionBloom',
  'overgrown',
  'jungle',
  'fullJar',
  'jarOfPlenty',
  'trickle',
  'downpour',
  'monsoon',
  'tinkerer',
  'workshop',
  'factoryFloor',
  'clutteredDesk',
  'noRoom',
  'roundAndRound',
  'whirl',
  'blur',
  'toppedUp',
  'brimming',
  'handsOff',
  'fullBed',
  'firstPerk',
  'oldGrowth',
  'fiveTens',
  'mixedBorder',
  'oneOfEach',
  'monoculture',
  'restlessGardener',
  'thunderhead',
  'stormChaser',
  'weatherFront',
  'roughWeather',
  'caughtOne',
  'lightningHands',
  'conductor',
  'chainLightning',
  'unbroken',
  'sunshower',
  'rainbowSeason',
  'flicker',
  'morningMist',
  'peaSoup',
  'lostTheFerns',
  'patience',
  'whatWasThat',
  'quickHands',
  'nothingGetsPast',
  'seenItAll',
  'doubleBooked',
  'busyDesk',
  'letItPass',
  'sealed',
  'rowOfJars',
  'collector',
  'quickTurn',
  'corked',
  'corkBoard',
  'corkForest',
  'fullShelf',
  'silverLid',
  'goldLid',
  'polishedShelf',
  'apprentice',
  'journeyman',
  'benchMaster',
  'anHour',
  'regular',
  'ranWithoutMe',
] as const;
export type StickerId = (typeof STICKER_IDS)[number];
