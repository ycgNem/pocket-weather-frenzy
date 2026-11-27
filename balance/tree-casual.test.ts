import { it } from 'vitest';
import { CASUAL } from './bot';
import { campaign } from './campaign';

it('casual player, whole Workbench', () => campaign(CASUAL, 45), 3_600_000);
