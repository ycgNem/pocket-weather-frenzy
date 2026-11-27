import { describe, expect, it } from 'vitest';
import { DESK_EVENTS } from '../src/data/deskEvents';
import { GADGETS } from '../src/data/gadgets';
import { STICKERS } from '../src/data/stickers';
import { TILES } from '../src/data/tiles';
import { UPGRADES } from '../src/data/upgrades';
import { WORKBENCH } from '../src/data/workbench';

describe('names', () => {
  it('no two things a player can own or meet share a name', () => {
    const tables: Record<string, Record<string, { name: string }>> = {
      gadget: GADGETS,
      tile: TILES,
      upgrade: UPGRADES,
      'Workbench node': WORKBENCH,
      sticker: STICKERS,
      'desk event': DESK_EVENTS,
    };
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const [kind, table] of Object.entries(tables)) {
      for (const def of Object.values(table)) {
        const key = def.name.trim().toLowerCase();
        const earlier = seen.get(key);
        if (earlier) clashes.push(`${def.name}: a ${earlier} and a ${kind}`);
        else seen.set(key, kind);
      }
    }
    expect(clashes).toEqual([]);
  });
});
