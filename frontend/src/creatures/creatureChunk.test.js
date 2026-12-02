import { describe, it, expect } from 'vitest';
import { installCreatures } from './creatureChunk.js';
import { MOB_TYPES } from '../game/mobTypes.js';
import { STRINGS } from '../i18n/strings.js';
import { CREATURE_DEFS } from '../game/creatureRoster.js';
import { CREATURE_TYPES } from '../game/creatureIds.js';
import { CREATURE_IDS, creatureForSpawn } from '../game/creatures.js';
import { CREATURE_STRINGS } from '../i18n/creatureStrings.js';
import { creatureBody } from '../render/creatureBodySlot.js';
import { CreatureBody } from '../render/CreatureBody.jsx';
import { legendCrest } from '../render/legendCrests.js';
import { CreatureParade } from '../render/CreatureParade.jsx';

describe('the creature chunk', () => {
  it('the boot\'s id list is the roster\'s, in its order', () => {
    expect(CREATURE_TYPES).toEqual(CREATURE_DEFS.map((d) => d.id));
    expect(CREATURE_TYPES).toEqual(CREATURE_IDS);
  });

  it('adds the roster\'s types, its lines in both locales and the spawner\'s pick, once', () => {
    expect(CREATURE_IDS.filter((id) => id in MOB_TYPES), 'a creature is a mob type before the chunk').toEqual([]);
    expect(Object.keys(CREATURE_STRINGS.en).filter((k) => k in STRINGS.en), 'a creature line ships in the boot table').toEqual([]);
    expect(STRINGS.en['panel.tab.creatures'], 'the Journal tab has no label before the chunk').toBe('Creatures');

    const state = {};
    const store = { getState: () => state, setState: (p) => Object.assign(state, p), subscribe: () => () => {} };
    expect(creatureBody(), 'MobModel has a creature body before the chunk').toBeNull();
    expect(installCreatures(store)).toEqual({ chunk: 'crafty:creature-chunk' });
    expect(creatureBody(), 'the chunk did not hand MobModel the creature body').toBe(CreatureBody);
    expect(CREATURE_IDS.filter((id) => !MOB_TYPES[id]?.creature), 'a creature is not a mob type after the chunk').toEqual([]);
    expect([STRINGS.en['mob.scorchnewt.one'], STRINGS.en['mob.scorchnewt.other'], STRINGS['zh-CN']['mob.scorchnewt.one']])
      .toEqual(['Scorchnewt', 'Scorchnewts', '灼岩蝾']);
    expect(Object.keys(CREATURE_STRINGS.en).filter((k) => !(k in STRINGS.en && k in STRINGS['zh-CN'])), 'a creature line was not merged').toEqual([]);
    expect(state, 'the chunk did not hand the store the spawner\'s pick, the squad\'s skills and the crests')
      .toEqual({ creatureSpawn: creatureForSpawn, creatureSkillStep: expect.any(Function), legendCrest, creatureParade: CreatureParade, creaturesReady: true });

    delete state.creaturesReady;
    expect(installCreatures(store), 'a second install did not return the marker').toEqual({ chunk: 'crafty:creature-chunk' });
    expect(state.creaturesReady, 'a second install ran again').toBeUndefined();
  });
});
