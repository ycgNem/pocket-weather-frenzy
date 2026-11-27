import { it } from 'vitest';
import { ENGAGED } from './bot';
import { campaign } from './campaign';

it('engaged player favouring Land', () => campaign(ENGAGED, 30, 'land'), 3_600_000);
