import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { CREATURE_TYPES } from '../../src/game/creatureIds.js';
import { CREATURE_DEFS } from '../../src/game/creatureRoster.js';
import { CREATURE_MODEL_URLS, characterModelUrl } from '../../src/render/characterModels.js';

const doc = (id) => { const b = readFileSync(`src/render/models/creature-${id}.glb`); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')); };

describe('the creatures\' own bodies', () => {
  it('every creature has a body, a portrait, and every move the game asks a creature for', () => {
    expect(Object.keys(CREATURE_MODEL_URLS).sort()).toEqual([...CREATURE_TYPES].sort());
    for (const id of CREATURE_TYPES) {
      expect(characterModelUrl({ type: id, isAlly: true }), id).toBe(CREATURE_MODEL_URLS[id]);
      expect(existsSync(`src/ui/creatures/${id}.webp`), `${id} has no portrait: scripts/art/portraits/make.py`).toBe(true);
      const { animations, skins, nodes, scenes } = doc(id);
      const names = animations.map((a) => a.name), pack = `src/motion/packs/creature-${id}.bin`;
      expect(names, id).toEqual(expect.arrayContaining(['death', 'hit', 'idle', 'joy', 'run', 'strike', 'walk', 'windup']));
      // What it does while it is left alone (game/wildLife.ts) is in its recorded moves where it has those (recorded.test.js).
      if (!existsSync(pack)) expect(names, `${id} never sleeps`).toEqual(expect.arrayContaining(['sleep', 'graze']));
      expect(skins[0].joints.length, `${id}: joints`).toBeLessThanOrEqual(41);
      expect(nodes.some((n) => n.name === 'head'), `${id} cannot look at you`).toBe(true);
      expect(scenes[0].extras.runMps, id).toBeGreaterThan(scenes[0].extras.walkMps);
      expect(CREATURE_DEFS.find((d) => d.id === id).size.every((m) => m > 0), id).toBe(true);
    }
  });
});
