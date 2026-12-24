// @vitest-environment jsdom
import { createElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { installIosDocument } from '../../tests/_support/iosDocument.js';
import { whenLoaded } from '../../tests/_support/whenLoaded.js';
import { registerVoices, SoundProvider, useSounds } from '../audio/SoundManager.tsx';
import { makeVoicesNear } from './voicesNear.ts';

let ios: ReturnType<typeof installIosDocument> | null = null;
afterEach(() => { cleanup(); ios?.restore(); ios = null; vi.unstubAllGlobals(); });

it('a mission\'s voices are made as somebody comes to it and let go when they leave, but for one that is heard everywhere', async () => {
  const waiting = new Map<number, () => void>();
  let n = 0;
  vi.stubGlobal('requestIdleCallback', (fn: () => void) => { waiting.set(++n, fn); return n; });
  vi.stubGlobal('cancelIdleCallback', (id: number) => { waiting.delete(id); });
  const idle = () => { for (const [id, fn] of waiting) { waiting.delete(id); fn(); } };
  ios = installIosDocument({ device: 'iphone' });
  let bank: Record<string, unknown> = {};
  render(createElement(SoundProvider, null, createElement(() => { bank = useSounds().sounds; return null; })));
  expect(await whenLoaded(() => 'heartbeat' in bank), 'SETUP: the synth voices are not in').toBe(true);

  const voice = () => vi.fn(() => ({ length: 1 }) as unknown as AudioBuffer);
  const voices = { hallHum: voice(), stoneRoll: voice() }, held = () => !!Object.getOwnPropertyDescriptor(bank, 'hallHum')?.value;
  let off = 500;
  const step = makeVoicesNear([{ voices, off: () => off }]);
  registerVoices(voices);
  const at = (metres: number) => { off = metres; step(); idle(); return held(); };
  expect(at(500), 'made for a player who is nowhere near').toBe(false);
  expect(voices.stoneRoll).toHaveBeenCalledTimes(1);
  expect(at(30), 'not made for a player on the way there').toBe(true);
  expect(at(90), 'let go at its edge, where a player comes and goes').toBe(true);
  expect(at(101), 'held for the rest of the visit').toBe(false);
  expect(bank.hallHum, 'one that is asked for all the same is silent').toBeTruthy();
});
