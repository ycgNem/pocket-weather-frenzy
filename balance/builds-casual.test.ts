import { it } from 'vitest';
import { CASUAL } from './bot';
import { accountAfter, buildStudy } from './builds';

it('builds, casual', () => {
  console.log(buildStudy(accountAfter(1.5), 'after an hour and a half', CASUAL));
}, 1_800_000);
