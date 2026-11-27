import { BIOMES } from '../src/data/biomes';
import { BIOME_IDS } from '../src/data/ids';
import { corksFor } from '../src/sim/prestige';
import { createGame } from '../src/sim/state';
import type { GameState } from '../src/sim/types';
import { formatNumber } from '../src/util/format';
import { describeJar, playJar, sealAndSpend, type Profile } from './bot';

/**
 * `npm run balance` also compares the kinds of jar. It takes one account (this player's, after the
 * given hours of sealing Meadow Jars and spending the Corks) and plays its next jar once in every
 * biome, open on that account yet or not, for the same twelve minutes. Each row shows the Corks the jar was worth at set
 * minutes, and the best Corks an hour it could have been sealed for if starting the next jar costs a
 * minute. That best is looked for every quarter of a minute: late in an account a jar is sealed right
 * after its first Storm, and whole minutes cannot tell a Storm that ends at 1:45 from one that ends at
 * 1:15. It asserts nothing.
 *
 * What to read from it: no kind of jar should be ahead at every minute at every stage of an account,
 * and the tiles each run ends with should differ from kind to kind.
 */

const MINUTES = [1, 2, 3, 4, 6, 8, 10, 12];
/** Minutes a player loses between sealing one jar and having the next one going. */
const SETUP_MINUTES = 1;

/** How far into an account the question is asked. */
export const BIOME_HOURS = [1.5, 3, 5, 7];

/**
 * One account played jar after jar, copied each time it reaches one of these hours: every copy stands at
 * the end of a jar, ready to be sealed. Playing the account once for all the marks keeps the study short.
 */
export function accountsBeforeSeal(profile: Profile, hours: readonly number[]): GameState[] {
  const accounts: GameState[] = [];
  let state = createGame(12345);
  let total = 0;
  for (const mark of [...hours].sort((a, b) => a - b)) {
    for (;;) {
      const run = playJar({ profile, maxSeconds: 3 * 3600, sealWhenNextCorkTakes: 240, state });
      total += run.seconds;
      state = run.state;
      if (total >= mark * 3600) break;
      sealAndSpend(state);
    }
    accounts.push(structuredClone(state));
    sealAndSpend(state);
  }
  return accounts;
}

export function biomeStudy(account: GameState, label: string, profile: Profile): string {
  const lines = [`\n=== Biomes, ${profile.name} player, ${label} (${account.stats.jarsSealed + 1} jars sealed): Corks the jar is worth ===`];
  // Every kind is played, open on this account yet or not: the question is what each is worth to it.
  for (const biome of BIOME_IDS) {
    const start = structuredClone(account);
    start.stats.jarsSealed = Math.max(start.stats.jarsSealed, BIOMES[biome].jarsSealed);
    sealAndSpend(start, 'none', biome);
    const run = playJar({ profile, maxSeconds: Math.max(...MINUTES) * 60, state: start });
    const cells = MINUTES.map((minute) => {
      const point = run.curve.find((entry) => entry.minute === minute);
      const corks = point ? corksFor(point.bloomThisJar) : 0;
      return `${minute}m ${String(corks).padStart(2)}`;
    });
    let best = { rate: 0, seconds: 0, corks: 0 };
    for (const point of run.fine) {
      const corks = corksFor(point.bloomThisJar);
      const rate = (corks * 3600) / (point.seconds + SETUP_MINUTES * 60);
      if (rate > best.rate) best = { rate, seconds: point.seconds, corks };
    }
    const at = `${Math.floor(best.seconds / 60)}:${String(best.seconds % 60).padStart(2, '0')}`;
    lines.push(
      `  ${BIOMES[biome].name.padEnd(16)}${cells.join(' | ')} | best ${best.rate.toFixed(0)} an hour, sealing at ${at} for ${best.corks}` +
        ` | ${formatNumber(run.state.bloomThisJar)} Bloom`,
    );
    lines.push(`         ${describeJar(run.state)}`);
  }
  return lines.join('\n');
}
