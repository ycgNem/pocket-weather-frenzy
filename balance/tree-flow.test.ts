import { it } from 'vitest';
import { ENGAGED } from './bot';
import { campaign } from './campaign';

it('engaged player favouring Flow', () => campaign(ENGAGED, 30, 'flow'), 3_600_000);
