import { it } from 'vitest';
import { ENGAGED } from './bot';
import { campaign } from './campaign';

it('engaged player favouring Storm', () => campaign(ENGAGED, 30, 'storm'), 3_600_000);
