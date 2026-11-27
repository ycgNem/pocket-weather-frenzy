import { it } from 'vitest';
import { ENGAGED } from './bot';
import { campaign } from './campaign';

it('engaged player, whole Workbench', () => campaign(ENGAGED, 30), 3_600_000);
