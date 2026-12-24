import { describe, expect, it } from 'vitest';
import manifest from './sfxManifest.json';
import { MOB_TYPES } from '../game/mobTypes.js';
import { pickVoice, roomFor, hitVoice, noticeVoice, painVoice, breakVoice, placeVoice, VOICED_BLOCKS } from './voicePick.js';

describe('pickVoice', () => {
  it('never plays the same recorded take twice running, and plays them all', () => {
    const bank = { 'hit:bone': { takes: ['a', 'b', 'c'] } };
    const heard = Array.from({ length: 200 }, () => pickVoice(bank, 'hit:bone').buffer);
    expect(heard.every((take, i) => i === 0 || take !== heard[i - 1])).toBe(true);
    expect(new Set(heard)).toEqual(new Set(['a', 'b', 'c']));
  });

  it('plays the synth voice, at the material\'s rate, until the recorded one has loaded', () => {
    const bank = { footstep: 'synth step', hit: 'synth hit' };
    expect(pickVoice(bank, 'footstep:stone')).toEqual({ buffer: 'synth step', rate: 0.8 });
    expect(pickVoice(bank, 'land:stone')).toEqual({ buffer: 'synth step', rate: 0.7 });
    expect(pickVoice(bank, 'hit:scale')).toEqual({ buffer: 'synth hit', rate: 1 });
    bank['footstep:stone'] = { takes: ['stone'] };
    expect(pickVoice(bank, 'footstep:stone')).toEqual({ buffer: 'stone', rate: 1 });
    expect(pickVoice(bank, 'nobody:here')).toBeNull();
    expect(pickVoice(undefined, 'hit')).toBeNull();
  });
});

it('one blow through twelve husks is three blows to the ear, and the next blow is heard', () => {
  const mix = {};
  const struck = (name, now) => Array.from({ length: 12 }, () => roomFor(mix, name, now)).filter(Boolean).length;
  expect(struck('hit:flesh', 1000)).toBe(3);
  expect(struck('death:zombie', 1010), 'another sound at the same moment has its own room').toBe(3);
  expect(struck('hit:flesh', 1040)).toBe(0);
  expect(struck('hit:flesh', 1100)).toBe(3);
});

describe('the recorded bank answers for what the game asks', () => {
  const has = (name) => expect(manifest.voices[name], name).toBeTruthy();
  it('every ground underfoot, every mob struck, every block broken and placed', () => {
    for (const ground of ['grass', 'dirt', 'stone', 'sand', 'snow', 'wood']) { has(`footstep:${ground}`); has(`land:${ground}`); }
    for (const type of Object.keys(MOB_TYPES)) has(hitVoice(type));
    for (const block of VOICED_BLOCKS) { has(breakVoice(block)); has(placeVoice(block)); }
    for (const name of ['hit:scale', 'swing', 'swing:heavy']) has(name);
  });
  it('every mob in its own voice: seeing you, hurt, falling', () => {
    for (const [type, { passive }] of Object.entries(MOB_TYPES)) {
      if (!passive) has(noticeVoice(type));
      has(`hurt:${type}`);
    }
    const bank = Object.fromEntries(Object.keys(manifest.voices).map((name) => [name, { takes: [name] }]));
    const last = (type) => pickVoice(bank, painVoice({ type, health: 0 }, 0));
    for (const type of Object.keys(MOB_TYPES)) expect(last(type), `${type} falls without a sound`).toBeTruthy();
    expect(last('zombie')).toEqual({ buffer: 'death:zombie', rate: 1 });
    expect(last('villager'), 'a settler has no last breath of its own').toEqual({ buffer: 'hurt:villager', rate: 0.8 });
    expect(last('mothling'), 'a creature with no voice is silent').toBeNull();
    const mob = { type: 'zombie', health: 50 };
    expect([painVoice(mob, 0), painVoice(mob, 300), painVoice(mob, 600)]).toEqual(['hurt:zombie', null, 'hurt:zombie']);
    expect(painVoice({ ...mob, health: 0 }, 610)).toBe('death:zombie');
  });
  it('tells bone from stone from flesh, by name or engine id', () => {
    expect(['skeleton', 'spider', 'moss_brute', 'oreheart', 'sworn', 'zombie', 'emberhusk'].map(hitVoice)).toEqual(['hit:bone', 'hit:bone', 'hit:stone', 'hit:stone', 'hit:stone', 'hit:flesh', 'hit:flesh']);
    expect([breakVoice(6), breakVoice('wood'), breakVoice('iron'), breakVoice(undefined)]).toEqual(['blockBreak:wood', 'blockBreak:wood', 'blockBreak:stone', 'blockBreak:stone']);
  });
});
