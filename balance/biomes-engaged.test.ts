import { it } from 'vitest';
import { ENGAGED } from './bot';
import { BIOME_HOURS, accountsBeforeSeal, biomeStudy } from './biomes';

it('biomes, engaged', () => {
  accountsBeforeSeal(ENGAGED, BIOME_HOURS).forEach((account, i) => {
    console.log(biomeStudy(account, `about ${BIOME_HOURS[i]} hours in`, ENGAGED));
  });
}, 1_800_000);
