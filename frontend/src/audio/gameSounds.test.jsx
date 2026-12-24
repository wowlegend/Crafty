// @vitest-environment jsdom
// What the hero's own body sounds like once the fight's voices are in (SoundManager.tsx useGameSounds).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
const old = vi.hoisted(() => []);
vi.mock('./voicePick.ts', async (real) => ({ ...await real(), pickVoice: (_bank, name) => { old.push(name); return null; } }));
vi.mock('./masterBus.ts', async (real) => ({ ...await real(), createMasterBus: () => null }));
vi.mock('./audioRecovery.ts', async (real) => ({ ...await real(), canSound: () => true }));
import { SoundProvider, useGameSounds } from './SoundManager.tsx';
import { fightLine } from './fightLine.ts';
import { swingSound } from './fightSound.ts';
import { BEAST_FORMS } from '../game/beasts.ts';
import { useGameStore } from '../store/useGameStore.tsx';

let sounds;
const Probe = () => { sounds = useGameSounds(); return null; };
const hear = { swing: vi.fn(), hurt: vi.fn() };
const was = useGameStore.getState();
beforeEach(() => {
  vi.stubGlobal('AudioContext', function AudioContext() { return new Proxy({}, { get: (_t, k) => (k === 'state' ? 'running' : k === 'currentTime' ? 0 : k === 'sampleRate' ? 1000 : undefined) }); });
  render(<SoundProvider><Probe /></SoundProvider>);
  old.length = 0;
});
afterEach(() => { cleanup(); fightLine.hear = null; hear.swing.mockClear(); useGameStore.setState(was, true); vi.unstubAllGlobals(); });

it('a beast strikes with its own claws and weight, and no steel of the bag\'s rings', () => {
  fightLine.hear = hear;
  for (const weapon of ['Militia Sword', "Mason's Maul", null]) for (const [form, { landMs }] of Object.entries(BEAST_FORMS)) {
    useGameStore.setState({ equipment: { weapon }, beastFormActive: true, activeBeastForm: form });
    sounds.playSwing(false);
    const [arm, weight, at, landsIn] = hear.swing.mock.lastCall;
    expect(swingSound(arm, weight).layers.filter((l) => l.grain.startsWith('sing')), `the ${form} with ${weapon}`).toEqual([]);
    expect([at, landsIn]).toEqual([null, landMs || null]);
  }
  const heavier = (form) => { useGameStore.setState({ activeBeastForm: form }); sounds.playSwing(false); return hear.swing.mock.lastCall[0]; };
  expect(heavier('arcane')).not.toBe(heavier('fire'));
});

it('a wound is heard once: the old voice of a blow is only for as long as the fight has none', () => {
  sounds.playHit();
  expect(old).toEqual(['hit:flesh']);
  fightLine.hear = hear;
  sounds.playHit();
  expect(old).toEqual(['hit:flesh']);
});
