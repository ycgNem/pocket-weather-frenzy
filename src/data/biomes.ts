import { BIOME_IDS, type BandId, type BiomeId, type FlowId, type TileId } from './ids';

/**
 * A biome is the kind of jar: chosen when a jar is started, and fixed until it is sealed. Each row is
 * a short list of rules the sim reads by field, never by the biome's name, and the tiles that grow
 * only there. A new biome is an id in `BIOME_IDS` and a row here.
 */
export interface BiomeDef {
  name: string;
  /** What is different about it, for the picker. */
  blurb: string;
  /** Jars that must have been sealed, on the whole account, before it can be chosen. */
  jarsSealed: number;
  /** The jar's size is multiplied by this, and so is the water a new jar starts with. */
  capacity?: number;
  /** All Bloom is multiplied by this. */
  bloom?: number;
  /** Each flow listed runs this many times as fast. */
  flows?: Partial<Record<FlowId, number>>;
  /** Ground that dries out does it this many times as fast. Soaking is unchanged. */
  drying?: number;
  /**
   * The slots that can be opened. The rest is closed for good: rain lands there as on any closed slot
   * and earns nothing, and nothing can be planted. Every slot, if left out.
   */
  slots?: readonly number[];
  /** What the ground that is closed for good is called, and its colour in the scene. */
  closedGround?: { name: string; color: string };
  /** Everything a Gust adds to a flow is multiplied by this. */
  gust?: number;
  /** Flows a Gust speeds up here on top of its usual ones, each as much as it speeds Condense. */
  gustFlows?: readonly FlowId[];
  /** Thunderheads charge this many times as fast. Below 1, they are slower. */
  charge?: number;
  /** A Storm lasts this many times as long. */
  stormLength?: number;
  /**
   * The jar has temperature, and this is its climate: the step each band stands at with no pump running
   * (0 is Mild, see `src/data/heat.ts`). Left out, the jar has no temperature at all.
   */
  heat?: Record<BandId, number>;
  /** Tiles that grow only in this biome. */
  tiles: readonly TileId[];
  /** Colours the scene gives the sky and the ground until the backdrop is drawn. Calm sky, top then bottom. */
  look: { skyTop: string; skyLow: string; soil: string };
}

const DESERT_CAPACITY = 0.25;
const DESERT_BLOOM = 4;
const DESERT_COLLECT = 1 / 3;
const DESERT_DRYING = 2;
const ISLAND_SLOTS = [1, 2, 3];
const ISLAND_CAPACITY: number = 1.5;
const ISLAND_EVAPORATE = 1 / 4;
const ISLAND_GUST = 2;
const COAST_CHARGE: number = 3 / 4;
const COAST_STORM = 2;
const ALPINE_HEAT: Record<BandId, number> = { ground: -1, lowSky: -2, highSky: -2 };

export const BIOMES: Record<BiomeId, BiomeDef> = {
  meadow: {
    name: 'Meadow Jar',
    blurb: 'The jar you know. Nothing is changed.',
    jarsSealed: 0,
    tiles: [],
    look: { skyTop: '#4f9bc4', skyLow: '#9fd8e6', soil: '#7a4a32' },
  },
  desert: {
    name: 'Desert Jar',
    blurb:
      `A small, rich jar. It holds ${DESERT_CAPACITY * 100}% of the water and every drop is worth ×${DESERT_BLOOM}. ` +
      `The sand is thirsty, so Collect runs at a third of its speed, and dry ground dries ${DESERT_DRYING === 2 ? 'twice' : `${DESERT_DRYING} times`} as fast. ` +
      'Mesas and Cacti grow here.',
    jarsSealed: 3,
    capacity: DESERT_CAPACITY,
    bloom: DESERT_BLOOM,
    flows: { collect: DESERT_COLLECT },
    drying: DESERT_DRYING,
    tiles: ['mesa', 'cactus'],
    look: { skyTop: '#4f9bc4', skyLow: '#f2d59b', soil: '#b0764a' },
  },
  island: {
    name: 'Island Jar',
    blurb:
      `${ISLAND_SLOTS.length} slots of land with sea either side, where rain earns nothing. The sea is deep: the jar holds ` +
      `${ISLAND_CAPACITY === 2 ? 'twice the water' : ISLAND_CAPACITY === 1.5 ? 'half as much water again' : `${ISLAND_CAPACITY} times the water`}, and Evaporate runs at ` +
      `${ISLAND_EVAPORATE === 0.25 ? 'a quarter' : `${Math.round(ISLAND_EVAPORATE * 100)}%`} of its speed. But the wind is strong: a Gust does ` +
      `${ISLAND_GUST === 2 ? 'twice' : `${ISLAND_GUST} times`} as much here, and it drives Evaporate as well. Mangroves and Reefs grow here.`,
    jarsSealed: 6,
    capacity: ISLAND_CAPACITY,
    flows: { evaporate: ISLAND_EVAPORATE },
    slots: ISLAND_SLOTS,
    closedGround: { name: 'Sea', color: '#3a7ca8' },
    gust: ISLAND_GUST,
    gustFlows: ['evaporate'],
    tiles: ['mangrove', 'reef'],
    look: { skyTop: '#4f9bc4', skyLow: '#c9eef0', soil: '#d9c08a' },
  },
  coast: {
    name: 'Storm Coast Jar',
    blurb:
      'Weather comes in off the water in long fronts. A thunderhead takes ' +
      `${COAST_CHARGE === 0.75 ? 'a third' : `${Math.round((1 / COAST_CHARGE - 1) * 100)}%`} longer to charge, and its Storm lasts ` +
      `${COAST_STORM === 2 ? 'twice' : `${COAST_STORM} times`} as long. Lighthouses and Tidepools grow here.`,
    jarsSealed: 10,
    charge: COAST_CHARGE,
    stormLength: COAST_STORM,
    tiles: ['lighthouse', 'tidepool'],
    look: { skyTop: '#3d6f96', skyLow: '#a9c4cf', soil: '#5b5a6e' },
  },
  alpine: {
    name: 'Alpine Jar',
    blurb:
      'A jar with a climate: cold ground under two frozen skies. The cold slows Evaporate and Rain and speeds ' +
      'Condense. Hot Springs are the only heat there is, and Heat Pumps carry it to where it is wanted. The ' +
      'frozen sky snows on Peaks, and ground brought up to Mild thaws them. Peaks and Hot Springs grow here.',
    jarsSealed: 15,
    heat: ALPINE_HEAT,
    tiles: ['peak', 'hotSpring'],
    look: { skyTop: '#5b8fc0', skyLow: '#e8f1f7', soil: '#8c8fa3' },
  },
};

/** The biome a new account's first jar is. */
export const FIRST_BIOME: BiomeId = BIOME_IDS[0];

/** Every tile that belongs to some biome, with the biomes it grows in. A tile not listed grows anywhere. */
const HOMES = new Map<TileId, BiomeId[]>();
for (const [id, def] of Object.entries(BIOMES) as [BiomeId, BiomeDef][]) {
  for (const tile of def.tiles) HOMES.set(tile, [...(HOMES.get(tile) ?? []), id]);
}

/** Whether this slot can ever be opened in a jar of this biome. */
export function slotOpensIn(index: number, biome: BiomeId): boolean {
  return BIOMES[biome].slots?.includes(index) ?? true;
}

/** Whether this tile can be planted in a jar of this biome. */
export function tileGrowsIn(tile: TileId, biome: BiomeId): boolean {
  const homes = HOMES.get(tile);
  return homes === undefined || homes.includes(biome);
}
