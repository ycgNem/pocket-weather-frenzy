import { BALANCE } from '../data/balance';
import { BIOMES, slotOpensIn } from '../data/biomes';
import { DESK_EVENTS } from '../data/deskEvents';
import {
  BLOOM_SOURCES,
  DESK_EVENT_IDS,
  FLOWS,
  GADGET_IDS,
  STICKER_IDS,
  UPGRADE_IDS,
  WORKBENCH_IDS,
  type BloomSource,
} from '../data/ids';
import { TILES } from '../data/tiles';
import type { Game } from '../game';
import {
  biomeCapacity,
  bloomFactors,
  capacityMult,
  flowFactors,
  fogEnabled,
  fogTargetShare,
  gadgetCapacityBonus,
  hasFlag,
  hasWorkbenchEffect,
  jarCapacity,
  lidGrade,
  ownWater,
  steadySnapshot,
  tileCapacityBonus,
} from '../sim/derive';
import { deskEventAvailable } from '../sim/deskEvents';
import { openBiomes } from '../sim/prestige';
import { corksOnSeal } from '../sim/prestige';
import type { GameState } from '../sim/types';
import { formatNumber, formatPercent, formatTime } from '../util/format';
import { h } from './dom';
import { FLOW_NAMES, factorLine } from './text';

/**
 * The two read-only pages behind the Numbers button: what the account has done so far, and where the
 * jar's Bloom comes from, step by step. Both are built from state when they are opened and change nothing.
 */

const whole = (value: number): string => formatNumber(Math.floor(value));
const outOf = (part: number, all: number): string => `${whole(part)} of ${whole(all)}`;
const corksText = (corks: number): string => `${whole(corks)} ${corks === 1 ? 'Cork' : 'Corks'}`;

function title(text: string): HTMLElement {
  return h('div', 'page-title', text);
}

function pair(label: string, value: string): HTMLElement {
  const row = h('div', 'page-row');
  row.append(h('span', 'page-label', label), h('span', 'page-value', value));
  return row;
}

function sub(text: string): HTMLElement {
  return h('div', 'page-sub', text);
}

function note(text: string): HTMLElement {
  return h('div', 'page-note', text);
}

// ---- Statistics ----

interface StatRow {
  label: string;
  value(state: GameState): string;
  /** Left out until this holds, so the page never lists a system the player has not met. */
  when?(state: GameState): boolean;
}

interface StatSection {
  title: string;
  rows: StatRow[];
}

const stormsMet = (state: GameState): boolean => state.stats.stormsReleased > 0 || hasFlag(state, 'thunderheads');
const sealedOnce = (state: GameState): boolean => state.stats.jarsSealed > 0;

/** "5 jars: 3 Silver, 2 Gold". */
function shelfText(state: GameState): string {
  const lids = BALANCE.shelf.grades
    .map((grade, i) => ({ name: grade.name, jars: state.shelf.filter((jar) => lidGrade(jar.corks) === i).length }))
    .filter((entry) => entry.jars > 0)
    .map((entry) => `${entry.jars} ${entry.name}`);
  return `${outOf(state.shelf.length, BALANCE.shelf.size)} jars${lids.length > 0 ? `: ${lids.join(', ')}` : ''}`;
}

const SOURCE_NAMES: Record<BloomSource, string> = {
  rain: 'Rain',
  storm: 'The land under a Storm',
  bolts: 'Bolts caught by hand',
  rods: 'Lightning Rods',
  desk: 'Desk events',
  away: 'Time away',
  thaw: 'Melting snow',
};

/** One row per source that has paid anything: how much, and what share of the whole. */
function sourceRows(parts: (state: GameState) => Record<BloomSource, number>): StatRow[] {
  return BLOOM_SOURCES.map(
    (source): StatRow => ({
      label: SOURCE_NAMES[source],
      value: (s) => {
        const all = BLOOM_SOURCES.reduce((sum, id) => sum + parts(s)[id], 0);
        return `${formatNumber(parts(s)[source])} (${formatPercent(all > 0 ? parts(s)[source] / all : 0)})`;
      },
      when: (s) => parts(s)[source] > 0,
    }),
  );
}

/** Every figure on the statistics page. A new one is a row here. */
const STAT_SECTIONS: readonly StatSection[] = [
  {
    title: 'This jar',
    rows: [
      { label: 'Open for', value: (s) => formatTime(s.jarTime) },
      { label: 'Bloom earned', value: (s) => formatNumber(s.bloomThisJar) },
      { label: 'Worth if sealed now', value: (s) => corksText(corksOnSeal(s)) },
      { label: 'Storms', value: (s) => whole(s.stats.stormsThisJar), when: stormsMet },
      { label: 'Gadgets', value: (s) => whole(GADGET_IDS.reduce((sum, id) => sum + s.gadgets[id], 0)) },
      { label: 'Upgrades', value: (s) => outOf(s.upgrades.length, UPGRADE_IDS.length) },
    ],
  },
  { title: 'Where this jar’s Bloom came from', rows: sourceRows((s) => s.earned) },
  {
    title: 'All jars',
    rows: [
      { label: 'Time played', value: (s) => formatTime(s.stats.playTime) },
      { label: 'Time away', value: (s) => formatTime(s.stats.timeAway), when: (s) => s.stats.timeAway > 0 },
      { label: 'Bloom earned', value: (s) => formatNumber(s.bloomAllTime) },
      { label: 'Jars sealed', value: (s) => whole(s.stats.jarsSealed), when: sealedOnce },
      { label: 'On the desk', value: (s) => BIOMES[s.biome].name, when: (s) => openBiomes(s).length > 1 },
      { label: 'Quickest seal', value: (s) => formatTime(s.stats.fastestSeal), when: (s) => s.stats.fastestSeal > 0 },
      { label: 'Corks earned', value: (s) => whole(s.corksAllTime), when: sealedOnce },
      { label: 'Corks in hand', value: (s) => whole(s.corks), when: sealedOnce },
      {
        label: 'Best jar',
        value: (s) => corksText(s.shelf.reduce((best, jar) => Math.max(best, jar.corks), 0)),
        when: (s) => s.shelf.length > 0,
      },
      { label: 'Shelf', value: shelfText, when: sealedOnce },
      { label: 'Workbench', value: (s) => `${outOf(s.workbench.length, WORKBENCH_IDS.length)} built`, when: sealedOnce },
      { label: 'Stickers', value: (s) => outOf(s.stickers.length, STICKER_IDS.length) },
      { label: 'Tiles planted', value: (s) => whole(s.stats.tilesPlanted) },
      {
        label: 'Bought by Standing Order',
        value: (s) => whole(s.stats.autoBought),
        when: (s) => s.stats.autoBought > 0 || hasWorkbenchEffect(s, 'autoBuy'),
      },
    ],
  },
  { title: 'Where all of it came from', rows: sourceRows((s) => s.earnedAllTime) },
  {
    title: 'Storms',
    rows: [
      { label: 'Storms released', value: (s) => whole(s.stats.stormsReleased), when: stormsMet },
      { label: 'Over settled fog', value: (s) => whole(s.stats.fogStorms), when: (s) => stormsMet(s) && fogEnabled(s) },
      {
        label: 'Charged by a desk event',
        value: (s) => whole(s.stats.chargedStorms),
        when: (s) => s.stats.chargedStorms > 0,
      },
      { label: 'Sunshowers', value: (s) => whole(s.stats.sunshowers), when: stormsMet },
      {
        label: 'Bolts caught',
        value: (s) => {
          const all = s.stats.boltsCaught + s.stats.boltsMissed;
          return all > 0 ? `${outOf(s.stats.boltsCaught, all)} (${formatPercent(s.stats.boltsCaught / all)})` : '0';
        },
        when: stormsMet,
      },
      { label: 'Best combo', value: (s) => whole(s.stats.bestCombo), when: stormsMet },
    ],
  },
  {
    title: 'The desk',
    rows: [
      {
        label: 'Desk events caught',
        value: (s) => outOf(s.stats.deskEventsCaught, s.stats.deskEventsCaught + s.stats.deskEventsMissed),
      },
      ...DESK_EVENT_IDS.map(
        (id): StatRow => ({
          label: DESK_EVENTS[id].name,
          value: (s) => whole(s.caught[id]),
          when: (s) => s.caught[id] > 0 || deskEventAvailable(s, id),
        }),
      ),
    ],
  },
];

export function statisticsPage(game: Game): HTMLElement {
  const { state } = game;
  const page = h('div', 'page');
  for (const section of STAT_SECTIONS) {
    const rows = section.rows.filter((row) => row.when?.(state) ?? true);
    if (rows.length === 0) continue;
    page.append(title(section.title), ...rows.map((row) => pair(row.label, row.value(state))));
  }
  return page;
}

// ---- Breakdown ----

/** The whole sum behind the settled Bloom per second: water, the lap, rain, each slot, every multiplier. */
export function breakdownPage(game: Game): HTMLElement {
  const { state } = game;
  const snap = steadySnapshot(state);
  const page = h('div', 'page');
  const ml = (value: number): string => `${formatNumber(value)} ml`;

  // Water.
  const own = ownWater(state);
  const held = state.storm ? 0 : state.water.thunder;
  const fog = fogTargetShare(state) * own;
  const going = Math.max(0, own - held - fog);
  const sizes = [`${formatNumber(BALANCE.jarCapacity)} ml`];
  if (biomeCapacity(state) !== 1) sizes.push(`${BIOMES[state.biome].name} ×${formatNumber(biomeCapacity(state))}`);
  if (capacityMult(state) !== 1) sizes.push(`Workbench ×${formatNumber(capacityMult(state))}`);
  if (tileCapacityBonus(state) > 0) sizes.push(`tiles ×${formatNumber(1 + tileCapacityBonus(state))}`);
  if (gadgetCapacityBonus(state) > 0) sizes.push(`gadgets ×${formatNumber(1 + gadgetCapacityBonus(state))}`);
  page.append(title('Water'), pair('In the jar', `${formatNumber(own)} of ${ml(jarCapacity(state) - state.steam)}`));
  if (sizes.length > 1) page.append(sub(`The jar's size: ${sizes.join(' × ')}`));
  if (held > 0) page.append(pair('Held in the thunderhead', ml(held)));
  if (fog > 0) page.append(pair('Kept as fog', ml(fog)));
  page.append(pair('Going round', ml(going)));

  // The lap.
  page.append(title('The lap'));
  for (const flow of FLOWS) {
    if (flow === 'transpire' && snap.fernShare <= 0) continue;
    const wait = snap.lap.wait[flow];
    const share = snap.lap.lapTime > 0 ? wait / snap.lap.lapTime : 0;
    page.append(pair(FLOW_NAMES[flow], `${formatTime(wait)} (${formatPercent(share)})`));
    for (const factor of flowFactors(state, flow, true)) page.append(sub(factorLine(factor)));
  }
  page.append(
    pair('One lap', formatTime(snap.lap.lapTime)),
    pair('Rain', `${formatNumber(snap.steady.flow)} ml/s`),
    note('Rain is the water going round, divided by the lap.'),
  );

  // The land.
  page.append(title('The land'));
  let land = 0;
  state.slots.forEach((slot, i) => {
    const income = snap.income.slots[i];
    if (!income) return;
    if (!slot.unlocked) {
      const ground = slotOpensIn(i, state.biome) ? 'locked' : (BIOMES[state.biome].closedGround?.name ?? 'closed');
      page.append(
        pair(`Slot ${i + 1}: ${ground}`, '0/s'),
        sub(
          income.runoff > 0
            ? `${formatPercent(income.weight)} of the rain lands here. The tile beside it takes in ${formatNumber(income.runoff)} ml/s of it.`
            : `${formatPercent(income.weight)} of the rain lands here and earns nothing.`,
        ),
      );
      return;
    }
    land += income.base;
    const name = slot.tile === 'dirt' ? 'bare dirt' : `${TILES[slot.tile].name} L${slot.level}`;
    page.append(
      pair(`Slot ${i + 1}: ${name}`, `${formatNumber(income.base)}/s`),
      sub(`Rain ${formatNumber(income.rain)} ml/s, ${formatPercent(income.weight)} of it`),
    );
    if (income.flooded) page.append(sub(`Flooded: only ${formatNumber(income.counted)} ml/s of that earns`));
    else if (income.counted > income.rain * (1 + 1e-9)) {
      const from = income.runoff > 0 ? 'it takes in from closed ground' : 'spills over from next door';
      page.append(sub(`With what ${from}: ${formatNumber(income.counted)} ml/s`));
    }
    if (income.neighborBonus > 0) page.append(sub(`Neighbours +${formatPercent(income.neighborBonus)}`));
    if (income.fog !== 1) page.append(sub(`Fog ×${formatNumber(income.fog)}`));
    if (income.pool !== 1) page.append(sub(`The pool ×${formatNumber(income.pool)}`));
    if (income.counted > 0) page.append(sub(`Comes to ${formatNumber(income.base / income.counted)} Bloom for each ml`));
  });

  // All Bloom.
  const factors = bloomFactors(state);
  if (factors.length > 0) {
    page.append(title('All Bloom'), ...factors.map((factor) => sub(factorLine(factor))));
  }

  // The total.
  page.append(
    title('Bloom per second'),
    pair('The land, added up', `${formatNumber(land)}/s`),
    pair('Times all Bloom', `×${formatNumber(snap.income.mult)}`),
    pair('Settled', `${formatNumber(snap.income.total)}/s`),
    pair('Right now', `${formatNumber(game.report.income.total)}/s`),
    note(
      'Settled is the jar with nobody touching it: no Gust above what the fans hold, no desk events, no Storm. Purchases are compared by it and time away is paid at it.',
    ),
  );
  return page;
}
