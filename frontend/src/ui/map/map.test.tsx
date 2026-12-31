// @vitest-environment jsdom
// The map of the land as a player works it: when the light of it carries them, and what stands where on the page.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GameMethods } from '../../GameMethods.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { surfaceBlockAt } from '../../world/climate.ts';
import { LandMapPage } from './LandMapPage.tsx';
import { LandKeeper } from './LandKeeper.tsx';
import { heldBack } from './places.ts';

const go = vi.fn((_to: string) => true);
let sheets: HTMLCanvasElement[];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('DOMMatrix', class {});
  sheets = [];
  const make = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation(((name: string, how?: ElementCreationOptions) => { const el = make(name, how); if (el instanceof HTMLCanvasElement) sheets.push(el); return el; }) as never);
  const pen = { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), createPattern: () => ({ setTransform() {} }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy(pen, { get: (o, k) => (k in o ? o[k as keyof typeof pen] : () => {}), set: () => true })) as never);
  // A phone's board, 430 by 866 points.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(430);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(866);
});
/** The map as it opens on somebody at (x, z). */
function openAt(x: number, z: number) {
  GameMethods.mission = { mend: { places: () => [] }, caves: { near: () => [] }, ring: { go } } as never;
  useGameStore.setState({ playerPosition: { x, y: 40, z }, isAlive: true, coach: null } as never);
  const page = render(<LandMapPage onClose={() => {}} />);
  act(() => { vi.advanceTimersByTime(50); });
  return page;
}
/** Where the middle of the land, which is home, lies on the board. */
const homeAt = () => ['--x', '--z'].map((k) => Math.round(parseFloat(screen.getByTestId('land-board').style.getPropertyValue(k))));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); go.mockClear(); delete GameMethods.mission; useGameStore.setState(useGameStore.getInitialState(), true); });

it('carries home by day whoever was away when the fire went out, by night only whoever the ending is owed to', () => {
  GameMethods.mission = {} as never;
  const held = (more: object) => { useGameStore.setState({ hearthLit: true, hearthFlame: 0, isAlive: true, coach: null, ...more } as never); return heldBack(useGameStore.getState(), 'home'); };
  expect([held({ isDay: true }), held({ isDay: false }), held({ missions: { giant: { done: true, owed: true } } })]).toEqual([null, 'map.no.out', null]);
});

it('from the far end of the land home is two presses away', () => {
  openAt(-1113, 480);
  expect(homeAt()[0], 'SETUP: it lies off the page').toBeGreaterThan(430);
  fireEvent.click(screen.getByTestId('land-home'));
  act(() => { vi.advanceTimersByTime(600); });
  expect(homeAt()).toEqual([215, 433]);
  fireEvent.click(screen.getByTestId('land-go'));
  expect(go).toHaveBeenCalledWith('home');
});

it('the second of two quick taps on a place does not press the button that came up under it', () => {
  openAt(20, 30);
  const tap = (id: string) => fireEvent.click(screen.getByTestId(id), { clientX: 200, clientY: 800 });
  tap('land-home'); act(() => { vi.advanceTimersByTime(120); }); tap('land-go');
  expect(go).not.toHaveBeenCalled();
  act(() => { vi.advanceTimersByTime(700); }); tap('land-go');
  expect(go).toHaveBeenCalledTimes(1);
});

it('lets go of every picture it drew when it is shut', () => {
  const page = openAt(20, 30);
  expect(sheets.filter((c) => c.width > 0).length, 'SETUP: it draws on canvases').toBeGreaterThan(3);
  page.unmount();
  expect(sheets.map((c) => c.width).filter(Boolean)).toEqual([]);
});

it('a mark on the deep sea goes when they swim or sail over it', () => {
  let deep = { x: 0, z: 0 };
  for (let x = -1500; x <= 1500; x += 50) for (let z = -1500; z <= 1500; z += 50) if (surfaceBlockAt(x, z).groundY < 12) deep = { x, z };
  render(<LandKeeper />);
  for (const [y, left] of [[60, deep], [32, null]] as const) { // over it by the kite, and on a deck
    useGameStore.setState({ gameStarted: true, atTitle: false, isAlive: true, resumeSpawn: null, missionShot: null, landMark: deep, playerPosition: { x: deep.x + 1, y, z: deep.z } } as never);
    act(() => { vi.advanceTimersByTime(1000); });
    expect([surfaceBlockAt(deep.x, deep.z).isWater, useGameStore.getState().landMark]).toEqual([true, left]);
  }
});
