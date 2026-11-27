import { it } from 'vitest';
import { CASUAL } from './bot';
import { BIOME_HOURS, accountsBeforeSeal, biomeStudy } from './biomes';

it('biomes, casual', () => {
  accountsBeforeSeal(CASUAL, BIOME_HOURS).forEach((account, i) => {
    console.log(biomeStudy(account, `about ${BIOME_HOURS[i]} hours in`, CASUAL));
  });
}, 1_800_000);
