import { fogEnabled } from '../src/sim/derive';
import { createGame } from '../src/sim/state';
import type { GameState } from '../src/sim/types';
import { formatNumber } from '../src/util/format';
import { ENGAGED, describeJar, playJar, sealAndSpend, type Build, type Profile } from './bot';

/**
 * `npm run balance` also compares what a player does with the sky. It takes one account (an engaged
 * player's, after the given hours of sealing and spending) and plays the next jar four ways with the
 * same attention: every drop left to rain, thunderheads and Storms, fog, and the two together. Each
 * row shows the Bloom the jar had earned at set minutes, as a multiple of the rain-only jar, and the
 * Corks it was worth at the end. It asserts nothing.
 */

const BUILDS: readonly Build[] = ['rain', 'storm', 'fog', 'both'];
const MINUTES = [10, 20, 30, 40];

/** An engaged player's account after about this many hours, standing at the start of a fresh jar. */
export function accountAfter(hours: number): GameState {
  let state = createGame(12345);
  let total = 0;
  while (total < hours * 3600) {
    const run = playJar({ profile: ENGAGED, maxSeconds: 3 * 3600, sealWhenNextCorkTakes: 240, state });
    total += run.seconds;
    state = run.state;
    sealAndSpend(state);
  }
  return state;
}

export function buildStudy(account: GameState, label: string, profile: Profile): string {
  const lines = [`\n=== Builds, ${profile.name} player, ${label} (Bloom so far against rain only) ===`];
  let rain: number[] = [];
  for (const build of BUILDS) {
    const run = playJar({
      profile: { ...profile, build },
      maxSeconds: Math.max(...MINUTES) * 60,
      state: structuredClone(account),
    });
    const bloom = MINUTES.map((minute) => run.curve.find((point) => point.minute === minute)?.bloomThisJar ?? 0);
    if (build === 'rain') rain = bloom;
    const cells = MINUTES.map((minute, i) => {
      const against = rain[i] ?? 0;
      return `${minute} min ${formatNumber(bloom[i] ?? 0).padStart(6)}${against > 0 ? ` ×${((bloom[i] ?? 0) / against).toFixed(2)}` : ''}`;
    });
    const fog = run.marks.find((mark) => mark.label === 'fog');
    lines.push(
      `  ${build.padEnd(6)}${cells.join(' | ')} | ${run.corks} Corks` +
        (fogEnabled(run.state) && fog ? ` | fog from ${(fog.seconds / 60).toFixed(1)} min` : ''),
    );
    lines.push(`         ${describeJar(run.state)}`);
  }
  return lines.join('\n');
}
