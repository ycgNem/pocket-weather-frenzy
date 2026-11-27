import { BALANCE } from '../src/data/balance';
import { WORKBENCH_BRANCHES } from '../src/data/ids';
import { lidGrade, shelfBonus } from '../src/sim/derive';
import { playCampaign, type Leaning, type Profile } from './bot';

/**
 * Plays jar after jar until the whole Workbench is owned and prints how it went: when each
 * branch was finished, how long the tree took, and what ended up on the Shelf. Each
 * tree-*.test.ts file runs one player through it, so `npm run balance` runs them side by side.
 * It asserts nothing.
 */

const verbose = Boolean((globalThis as { process?: { env?: Record<string, string> } }).process?.env?.VERBOSE);

/** Jars are many by the end of the tree, so only the first few and every fifth after are listed unless VERBOSE is set. */
export function campaign(profile: Profile, maxHours: number, leaning: Leaning = 'none'): void {
  const result = playCampaign(profile, maxHours, leaning);
  const lines = [`\n=== ${profile.name}: jar after jar${leaning === 'none' ? '' : `, favouring ${leaning}`} ===`];
  result.jars.forEach((jar, i) => {
    if (!verbose && i >= 6 && (i + 1) % 5 !== 0 && i !== result.jars.length - 1) return;
    const available = jar.sealAvailableAt === null ? 'never' : `${jar.sealAvailableAt.toFixed(1)} min`;
    lines.push(
      `  jar ${String(i + 1).padStart(3)} at ${jar.hoursSoFar.toFixed(2).padStart(5)} h: seal available ${available.padStart(9)}, sealed at ` +
        `${jar.minutes.toFixed(1).padStart(5)} min for ${String(jar.corks).padStart(2)} Corks -> ${jar.bought.join(', ') || 'nothing'}`,
    );
  });
  for (const branch of WORKBENCH_BRANCHES) {
    const at = result.branchDone[branch];
    lines.push(`  ${branch.padEnd(6)} branch complete: ${at === undefined ? 'never' : `${at.toFixed(2)} h`}`);
  }
  const lids = BALANCE.shelf.grades.map(
    (grade, g) => `${result.state.shelf.filter((jar) => lidGrade(jar.corks) === g).length} ${grade.name}`,
  );
  lines.push(`  Shelf at the end: ${lids.join(', ')} (+${Math.round(shelfBonus(result.state) * 100)}% Bloom)`);
  lines.push(
    result.done
      ? `  every Workbench node owned after ${result.hours.toFixed(2)} hours and ${result.jars.length} jars`
      : `  stopped at ${result.hours.toFixed(2)} hours with ${result.state.workbench.length} Workbench nodes`,
  );
  console.log(lines.join('\n'));
}
