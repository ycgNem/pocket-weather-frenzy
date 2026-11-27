import { it } from 'vitest';
import type { TileId } from '../src/data/ids';
import { TILES } from '../src/data/tiles';
import { buyGadget, spillOver } from '../src/sim/economy';
import type { GameState } from '../src/sim/types';
import { formatNumber } from '../src/util/format';
import { CASUAL, ENGAGED, describeJar, playJar, settle, tuneOutlook, type Profile } from './bot';

/**
 * `npm run balance` also prints what a Dune and a Pond are worth with Storms counted in, which
 * the layout study leaves out. It takes an engaged player's jar at two points and plays it for
 * ten minutes with no shopping: once as an engaged player, once as a casual one, and once left
 * alone with a Storm Bell. Then it does the same with the tile swapped: if the jar has a Dune
 * (or a Pond) it becomes a Meadow at the same level, and if it has none the tile that earns
 * least becomes one. A Pond's extra room only pays once Droppers fill it, so the last column
 * gives both jars the next five Droppers first. Swaps and Droppers are free here, so this shows
 * what the tile does, not whether it is worth its price. It asserts nothing.
 */

const PLAY_SECONDS = 600;
/** The casual player's attention, with a Storm Bell ringing for them. */
const BELL: Profile = { ...CASUAL, name: 'bell', gust: 0, deskEvents: 0, bolts: 0, stormDelay: Infinity };

function weakestSlot(state: GameState, profile: Profile): number {
  let worst = -1;
  let least = Infinity;
  state.slots.forEach((slot, i) => {
    if (!slot.unlocked) return;
    const trial = structuredClone(state);
    const copy = trial.slots[i];
    if (copy) copy.tile = 'dirt';
    const loss = settle(structuredClone(state), profile).income - settle(trial, profile).income;
    if (loss < least) {
      least = loss;
      worst = i;
    }
  });
  return worst;
}

const DROPPERS = 5;

/** Bloom per second over the measured stretch, after `change` and, if asked, the next few Droppers. */
function measure(base: GameState, profile: Profile, change: (state: GameState) => void, droppers: boolean): number {
  const state = structuredClone(base);
  if (profile === BELL && !state.upgrades.includes('stormBell')) state.upgrades.push('stormBell');
  change(state);
  if (droppers) {
    const bloom = state.bloom;
    state.bloom = Infinity;
    for (let n = 0; n < DROPPERS; n++) buyGadget(state, 'dropper');
    state.bloom = bloom;
  }
  tuneOutlook(state, profile, 0.3, 1);
  // Two minutes to settle and dry out before the measured stretch.
  playJar({ profile, maxSeconds: 120, noShopping: true, state });
  const before = state.bloomThisJar;
  playJar({ profile, maxSeconds: PLAY_SECONDS, noShopping: true, state });
  return (state.bloomThisJar - before) / PLAY_SECONDS;
}

const percent = (value: number, base: number): string => `${value >= base ? '+' : ''}${Math.round((value / base - 1) * 100)}%`;

/** 'its Dune is worth +17%' for a jar that has one, 'a Dune would add +17%' for a jar that has none. */
function worth(base: GameState, profile: Profile, tile: TileId, droppers: boolean): string {
  const name = TILES[tile].name;
  const has = base.slots.some((slot) => slot.unlocked && slot.tile === tile);
  const asItIs = measure(base, profile, () => undefined, droppers);
  const swapped = measure(
    base,
    profile,
    (state) => {
      const index = has ? state.slots.findIndex((slot) => slot.unlocked && slot.tile === tile) : weakestSlot(state, profile);
      const slot = state.slots[index];
      if (!slot) return;
      slot.tile = has ? 'meadow' : tile;
      slot.dry = 0;
      spillOver(state);
    },
    droppers,
  );
  const tail = droppers ? ` with ${DROPPERS} more Droppers` : '';
  return has ? `its ${name} is worth ${percent(asItIs, swapped)}${tail}` : `a ${name} would add ${percent(swapped, asItIs)}${tail}`;
}

export function study(minutes: number): string {
  const run = playJar({ profile: ENGAGED, maxSeconds: minutes * 60 });
  const lines = [`\n=== Storm tiles at ${minutes} min (jar: ${describeJar(run.state)}) ===`];
  for (const profile of [ENGAGED, CASUAL, BELL]) {
    lines.push(
      `  ${profile.name.padEnd(8)}${formatNumber(measure(run.state, profile, () => undefined, false))}/s with Storms | ` +
        [worth(run.state, profile, 'dune', false), worth(run.state, profile, 'pond', false), worth(run.state, profile, 'pond', true)].join(' | '),
    );
  }
  return lines.join('\n');
}

it('Storm tiles mid', () => console.log(study(25)), 120_000);
it('Storm tiles late', () => console.log(study(40)), 120_000);
