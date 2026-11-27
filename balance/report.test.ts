import { it } from 'vitest';
import { formatNumber } from '../src/util/format';
import { AWAY, CASUAL, ENGAGED, PLAIN, describeJar, formatMarks, playJar, type Profile } from './bot';

/**
 * `npm run balance` prints when each pacing target lands in a first jar for four kinds of player.
 * The jar-after-jar runs through the Workbench are in the tree-*.test.ts files beside this one.
 * It asserts nothing: it is a measuring tool. Compare its output with the pacing
 * table in docs/MILESTONES.md. Set VERBOSE=1 to list every purchase.
 */

const verbose = Boolean((globalThis as { process?: { env?: Record<string, string> } }).process?.env?.VERBOSE);

function firstJar(profile: Profile, maxMinutes: number): void {
  const run = playJar({ profile, maxSeconds: maxMinutes * 60, stopAtSeal: true });
  const lines = [`\n=== ${profile.name}: first jar ===`, formatMarks(run.marks)];
  lines.push('  income: ' + run.curve.map((p) => `${p.minute}m ${formatNumber(p.income)}/s`).join(' | '));
  lines.push('  jar at the end: ' + describeJar(run.state));
  if (verbose) lines.push('  purchases: ' + run.purchases.join(', '));
  console.log(lines.join('\n'));
}

it('engaged player, first jar', () => firstJar(ENGAGED, 180), 120_000);
it('casual player, first jar', () => firstJar(CASUAL, 240), 120_000);
it('away player, first jar', () => firstJar(AWAY, 480), 120_000);
it('casual player who never touches layouts, first jar', () => firstJar(PLAIN, 480), 120_000);
