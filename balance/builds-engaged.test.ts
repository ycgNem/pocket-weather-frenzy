import { it } from 'vitest';
import { ENGAGED } from './bot';
import { accountAfter, buildStudy } from './builds';

it('builds, engaged', () => {
  console.log(buildStudy(accountAfter(0), 'first jar', ENGAGED));
  console.log(buildStudy(accountAfter(1.5), 'after an hour and a half', ENGAGED));
  // Storms lean on the Workbench's Storm branch and Fog on nothing, so the same question is asked again later on.
  console.log(buildStudy(accountAfter(4), 'after four hours', ENGAGED));
}, 1_800_000);
