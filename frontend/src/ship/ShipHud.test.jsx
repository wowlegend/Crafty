// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { useGameStore } from '../store/useGameStore';
import { mergeStrings } from '../night/nightStrings.js';
import { setPadHeld } from '../input/pad.ts';
import { WORDS } from './words.ts';
import { ShipHud } from './ShipHud.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.PointerEvent ??= class extends Event {};
Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, configurable: true }); // a computer with no touch screen

it('the wheel is taught in the keys, or in the buttons of the controller in hand', async () => {
  mergeStrings(WORDS);
  useGameStore.setState({ shipState: 'wheel' });
  const at = document.createElement('div'), root = createRoot(at);
  await act(async () => { root.render(<ShipHud />); });
  expect(at.textContent).toMatch(/^W sails.*Shift catches a gust, Space leaps/);
  await act(async () => { setPadHeld('xbox'); });
  expect(at.textContent).toMatch(/left stick.*B catches a gust, A leaps, RB fires/);
  await act(async () => { root.unmount(); });
});
