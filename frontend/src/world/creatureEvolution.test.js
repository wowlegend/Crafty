import { describe, it, expect, afterEach, vi } from 'vitest';
import { Vector3 } from 'three';
import { ecs, alliesQuery } from '../ecs/world';
import { emitMobKill } from '../game/mobKillBus.js';
import { mobEntity } from '../game/mobTypes.js';
import { CREATURES, registerCreatureTypes } from '../game/creatures.js';
import { installCreatureEvolution } from './creatureEvolution.js';

registerCreatureTypes();

const ally = (type, id, extra = {}) => {
  const e = mobEntity(type, id, new Vector3(3, 10, -2), 1.2);
  delete e.isMob;
  return ecs.add({ ...e, isAlly: true, baseType: type, ...extra });
};

let off = null;
afterEach(() => {
  off?.();
  off = null;
  for (const a of [...alliesQuery.entities]) ecs.remove(a);
});

function install() {
  const state = { squad: [], addNotification: vi.fn(), triggerGPUSparks: vi.fn(), noteCreatures: vi.fn() };
  const store = { getState: () => state, setState: (p) => Object.assign(state, p) };
  off = installCreatureEvolution(store);
  return state;
}

const wins = (n, source = 'player') => { for (let i = 0; i < n; i++) emitMobKill('zombie', [0, 0, 0], source); };

describe('a squad creature evolving', () => {
  it('evolves a first stage on its tenth victory, where it stood, whole, as the next of its line', () => {
    const s = install();
    ally('scorchnewt', 'ally_1');
    wins(9);
    expect(alliesQuery.entities.map((a) => a.type)).toEqual(['scorchnewt']);
    expect(s.squad).toEqual([{ type: 'scorchnewt', wins: 9 }]);
    wins(1, 'ally');
    const [e] = alliesQuery.entities;
    expect(e.type).toBe('slagrunner');
    expect([e.id, e.position.x, e.position.z, e.rotation]).toEqual(['ally_1', 3, -2, 1.2]);
    expect(e.health).toBe(CREATURES.slagrunner.health);
    expect([e.isAlly, e.isMob, e.baseType]).toEqual([true, undefined, 'slagrunner']);
    expect(s.squad).toEqual([{ type: 'slagrunner' }]);
    expect(s.addNotification).toHaveBeenCalledWith('notice.creatureEvolved', 'reward', expect.objectContaining({ vars: expect.any(Object) }));
    expect(s.triggerGPUSparks.mock.calls, 'the sparks do not fly as fire does').toEqual([[expect.anything(), '#FF6A2C', 60, 'fireball']]);
    expect(s.noteCreatures.mock.calls).toEqual([[[], ['scorchnewt']], [[], ['slagrunner']]]);
  });

  it('counts no victory a hazard makes, and nothing for a mob that is no creature', () => {
    const s = install();
    ally('scorchnewt', 'ally_1');
    ally('zombie', 'ally_2');
    wins(12, 'hazard');
    expect(alliesQuery.entities.map((a) => a.type)).toEqual(['scorchnewt', 'zombie']);
    wins(2);
    expect(s.squad).toEqual([{ type: 'scorchnewt', wins: 2 }, { type: 'zombie' }]);
  });

  it('takes a second stage on to its final stage at 25 more, and a final stage nowhere', () => {
    const s = install();
    ally('slagrunner', 'ally_1', { creatureWins: 24 });
    ally('calderox', 'ally_2');
    wins(1);
    expect(alliesQuery.entities.map((a) => a.type).sort()).toEqual(['calderox', 'calderox']);
    expect(s.addNotification).toHaveBeenCalledTimes(1);
  });
});
