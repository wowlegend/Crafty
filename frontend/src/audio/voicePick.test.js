import { describe, expect, it } from 'vitest';
import first from './sfxManifest.json';
import later from './sfxManifestLater.json';
import { MOB_TYPES } from '../game/mobTypes.js';
import { pickVoice, roomFor, hitVoice, noticeVoice, painVoice, breakVoice, placeVoice } from './voicePick.ts';
import { BLOCK_ID } from '../world/blockIds.ts';
import { VOICES } from './synthVoices.ts';

describe('pickVoice', () => {
  it('never plays the same recorded take twice running, and plays them all', () => {
    const bank = { 'hit:bone': { takes: ['a', 'b', 'c'] } };
    const heard = Array.from({ length: 200 }, () => pickVoice(bank, 'hit:bone').buffer);
    expect(heard.every((take, i) => i === 0 || take !== heard[i - 1])).toBe(true);
    expect(new Set(heard)).toEqual(new Set(['a', 'b', 'c']));
  });

  it('plays the voice before the colon for a stuff the bank has not got', () => {
    const bank = { hit: 'synth hit', 'hit:bone': { takes: ['bone'] } };
    expect(pickVoice(bank, 'hit:wood')).toEqual({ buffer: 'synth hit', rate: 1 });
    expect(pickVoice(bank, 'hit:bone')).toEqual({ buffer: 'bone', rate: 1 });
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

it('what hands and feet do is heard before the recordings have come, and at the title, where they are not asked for', () => {
  for (const name of ['uiOpen', 'uiClose', 'footstep:grass', 'land:stone', 'jump', 'blockBreak:wood', 'blockPlace:stone', 'pickup', 'craft', 'swing', 'swing:heavy', 'hit:flesh', 'parry', 'magicCast', 'aggroGrowl:zombie']) {
    expect(pickVoice(VOICES, name), name).toBeTruthy();
  }
});

describe('the recorded bank answers for what the game asks', () => {
  const has = (name) => expect(first.voices[name] ?? later.voices[name], name).toBeTruthy();
  it('every ground underfoot, every mob struck, every block broken and placed', () => {
    for (const ground of ['grass', 'dirt', 'stone', 'sand', 'snow', 'wood']) { has(`footstep:${ground}`); has(`land:${ground}`); }
    for (const type of Object.keys(MOB_TYPES)) has(hitVoice(type));
    for (const block of Object.keys(BLOCK_ID)) if (block !== 'air' && block !== 'water') { has(breakVoice(block)); has(placeVoice(block)); }
    for (const name of ['hit:scale', 'swing', 'swing:heavy']) has(name);
  });
  it('every mob in its own voice: seeing you, hurt, falling', () => {
    for (const [type, { passive }] of Object.entries(MOB_TYPES)) {
      if (!passive) has(noticeVoice(type));
      has(`hurt:${type}`);
    }
    const bank = Object.fromEntries(Object.keys({ ...first.voices, ...later.voices }).map((name) => [name, { takes: [name] }]));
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
