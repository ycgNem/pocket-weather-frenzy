import { it } from 'vitest';
import { CASUAL, type Profile } from './bot';
import { accountAfter, buildStudy } from './builds';

/** Someone who leaves the jar running and looks in about once a minute: no Gust, no bolts, no desk events. */
const IDLE: Profile = { ...CASUAL, name: 'idle', gust: 0, deskEvents: 0, bolts: 0, stormDelay: 60 };

it('builds, idle', () => {
  console.log(buildStudy(accountAfter(1.5), 'after an hour and a half', IDLE));
}, 1_800_000);
