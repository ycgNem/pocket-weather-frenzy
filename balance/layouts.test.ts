import { it } from 'vitest';
import { BALANCE } from '../src/data/balance';
import type { TileId } from '../src/data/ids';
import { TILES } from '../src/data/tiles';
import type { GameState } from '../src/sim/types';
import { formatNumber } from '../src/util/format';
import { AWAY, ENGAGED, playJar, settle, tunePattern, type Profile } from './bot';

/**
 * `npm run balance` also prints which five-slot layouts earn the most at three points
 * in a jar, for a player who aims and for a jar left alone. Every layout gets the same
 * Bloom to spend on land, so dear tiles end up at lower levels than cheap ones.
 * M1 wants at least two different layouts to each be the best somewhere.
 * Storms are left out: they pour extra rain on everything, which favours tiles with
 * no comfort limit. It asserts nothing.
 */

const KINDS: TileId[] = ['meadow', 'fern', 'village'];
const LETTER: Record<string, string> = { meadow: 'M', fern: 'F', village: 'V', dirt: '.' };
/** Share of the Bloom earned so far in the jar that a player has put into land. */
const LAND_SPEND = 0.3;

/**
 * Plants the layout, then spends what is left of the budget one level at a time on
 * whichever tile adds the most income per Bloom. Returns null if the layout cannot
 * be planted at all with this budget.
 */
function withLayout(base: GameState, layout: TileId[], budget: number, profile: Profile): GameState | null {
  const s = structuredClone(base);
  let left = budget;
  const planted: Partial<Record<TileId, number>> = {};
  s.slots.forEach((slot, i) => {
    const tile = layout[i] ?? 'meadow';
    const def = TILES[tile];
    const copies = planted[tile] ?? 0;
    planted[tile] = copies + 1;
    left -= def.baseCost * Math.pow(def.growth, copies);
    slot.unlocked = true;
    slot.tile = tile;
    slot.level = 1;
  });
  if (left < 0) return null;
  s.pattern = s.pattern.map(() => 1);
  for (;;) {
    const now = settle(structuredClone(s), profile).income;
    let bestSlot = -1;
    let bestRate = 0;
    let bestCost = 0;
    s.slots.forEach((slot, i) => {
      const def = TILES[slot.tile];
      if (slot.level >= def.maxLevel) return;
      const cost = def.levelCost * Math.pow(def.levelGrowth, slot.level - 1);
      if (cost > left) return;
      slot.level += 1;
      const rate = (settle(structuredClone(s), profile).income - now) / cost;
      slot.level -= 1;
      if (rate > bestRate) {
        bestRate = rate;
        bestSlot = i;
        bestCost = cost;
      }
    });
    const slot = s.slots[bestSlot];
    if (!slot) break;
    slot.level += 1;
    left -= bestCost;
  }
  return s;
}

/** Best income over wind patterns. */
function bestPattern(s: GameState, profile: Profile): { income: number; pattern: number[] } {
  const income = tunePattern(s, profile);
  return { income, pattern: [...s.pattern] };
}

function allLayouts(): TileId[][] {
  const layouts: TileId[][] = [];
  const total = Math.pow(KINDS.length, BALANCE.slots.count);
  for (let n = 0; n < total; n++) {
    const layout: TileId[] = [];
    let rest = n;
    for (let i = 0; i < BALANCE.slots.count; i++) {
      layout.push(KINDS[rest % KINDS.length] ?? 'meadow');
      rest = Math.floor(rest / KINDS.length);
    }
    layouts.push(layout);
  }
  return layouts;
}

export function study(minutes: number): string {
  const run = playJar({ profile: ENGAGED, maxSeconds: minutes * 60 });
  const budget = run.state.bloomThisJar * LAND_SPEND;
  const lines = [
    `\n=== layouts at ${minutes} min (${formatNumber(budget)} Bloom spent on land, fans ${run.state.gadgets.deskFan}) ===`,
  ];
  for (const profile of [ENGAGED, AWAY]) {
    const scored = allLayouts().flatMap((layout) => {
      const state = withLayout(run.state, layout, budget, profile);
      if (!state) return [];
      const result = bestPattern(state, profile);
      const name = state.slots.map((slot) => `${LETTER[slot.tile]}${slot.level}`).join(' ');
      return [{ name, plain: layout.every((t) => t === 'meadow'), ...result }];
    });
    scored.sort((a, b) => b.income - a.income);
    const meadows = scored.find((entry) => entry.plain);
    lines.push(
      `  ${profile.name.padEnd(8)}` +
        scored
          .slice(0, 3)
          .map((entry) => `${entry.name} [${entry.pattern.join('')}] ${formatNumber(entry.income)}/s`)
          .join(' | ') +
        ` | all Meadow ${formatNumber(meadows?.income ?? 0)}/s`,
    );
  }
  return lines.join('\n');
}

it('best layouts early', () => console.log(study(13)), 120_000);
it('best layouts mid', () => console.log(study(18)), 120_000);
it('best layouts late', () => console.log(study(30)), 120_000);
