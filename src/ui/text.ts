import { BIOMES } from '../data/biomes';
import { DESK_EVENTS } from '../data/deskEvents';
import { TILE_IDS, type FlowId, type TileId } from '../data/ids';
import { TILES } from '../data/tiles';
import { UPGRADES } from '../data/upgrades';
import { WORKBENCH } from '../data/workbench';
import { BANDS, stepName } from '../data/heat';
import type { Factor } from '../sim/derive';
import { formatNumber, formatPercent } from '../util/format';

/** Wording shared by the panels and the pages: what a flow is called, and how one multiplier is written out. */

export const FLOW_NAMES: Record<FlowId, string> = {
  evaporate: 'Evaporate',
  condense: 'Condense',
  rain: 'Rain',
  collect: 'Collect',
  transpire: 'Fern breathing',
};

const SHORT_NAMES = new Map<TileId, string>();

/** The fewest letters of a tile's name that no other tile's name starts with: "F", "Mea", "Mes". For small buttons. */
export function tileShort(id: TileId): string {
  let short = SHORT_NAMES.get(id);
  if (short === undefined) {
    const name = TILES[id].name;
    const others = TILE_IDS.filter((other) => other !== id).map((other) => TILES[other].name);
    let length = 1;
    while (length < name.length && others.some((other) => other.startsWith(name.slice(0, length)))) length += 1;
    short = name.slice(0, length);
    SHORT_NAMES.set(id, short);
  }
  return short;
}

/** One line of a rate or Bloom breakdown: where the multiplier comes from and what it is reading. */
export function factorLine(factor: Factor): string {
  const mult = `×${formatNumber(factor.mult)}`;
  switch (factor.from) {
    case 'biome':
      return `${BIOMES[factor.id].name} ${mult}`;
    case 'heat':
      return `${stepName(factor.step)} ${BANDS[factor.band].name} ${mult}`;
    case 'gadgets':
      return `Gadgets ${mult}`;
    case 'tiles':
      return `${TILES[factor.tile].name}${factor.count > 1 ? `, ${factor.count} planted` : ''} ${mult}`;
    case 'upgrade': {
      const detail = factor.detail;
      const reading = !detail
        ? ''
        : detail.what === 'jarFill'
          ? ` (jar ${formatPercent(detail.value)} full)`
          : detail.what === 'tiles'
            ? ` (${detail.value} planted)`
            : detail.what === 'gadgets'
              ? ` (${detail.value} owned)`
              : detail.what === 'kinds'
                ? ` (${detail.value} ${detail.value === 1 ? 'kind' : 'kinds'} of plant)`
                : detail.what === 'levels'
                  ? ` (${detail.value} tile ${detail.value === 1 ? 'level' : 'levels'})`
                  : detail.what === 'storms'
                    ? ` (${detail.value} ${detail.value === 1 ? 'Storm' : 'Storms'} this jar)`
                    : detail.what === 'corks'
                      ? ` (jar worth ${detail.value} ${detail.value === 1 ? 'Cork' : 'Corks'})`
                      : detail.what === 'fog'
                        ? ` (fog at ${formatPercent(detail.value)})`
                        : ` (slowest stage is ${formatPercent(detail.value)} of the lap)`;
      return `${UPGRADES[factor.id].name} ${mult}${reading}`;
    }
    case 'deskEvent':
      return `${DESK_EVENTS[factor.id].name} ${mult}`;
    case 'gust':
      return `Gust ${formatPercent(factor.gust)} ${mult}`;
    case 'workbench': {
      const detail = factor.detail;
      const reading = !detail
        ? ''
        : detail.what === 'storms'
          ? ` (${detail.value} ${detail.value === 1 ? 'Storm' : 'Storms'} this jar)`
          : detail.what === 'kinds'
            ? ` (${detail.value} ${detail.value === 1 ? 'kind' : 'kinds'} of plant)`
            : '';
      return `${WORKBENCH[factor.id].name} ${mult}${reading}`;
    }
    case 'shelf':
      return `Shelf, ${factor.jars} ${factor.jars === 1 ? 'jar' : 'jars'} ${mult}`;
    case 'stickers':
      return `Stickers, ${factor.count} stuck ${mult}`;
  }
}
