// @vitest-environment jsdom
// A laptop with a touch screen is what the hands on it make it; a tablet is a tablet whatever is plugged into it.
import { afterEach, expect, it, vi } from 'vitest';

/** The page opened on a device with a touch screen and a mouse, whose browser lends a pointer lock or not. */
async function open(lends: boolean) {
  Object.defineProperty(navigator, 'maxTouchPoints', { value: 10, configurable: true });
  window.matchMedia = ((q: string) => ({ matches: q !== '(pointer: coarse)' })) as unknown as typeof window.matchMedia;
  document.documentElement.requestPointerLock = (lends ? vi.fn() : undefined) as unknown as typeof document.documentElement.requestPointerLock;
  vi.resetModules();
  const { isTouchDevice } = await import('./touchDevice.ts'), { onHands } = await import('./hands.ts'), told = vi.fn(() => isTouchDevice());
  onHands(told);
  return { isTouchDevice, told };
}
const press = (type: string, pointerType: string) => window.dispatchEvent(Object.assign(new Event(type), { pointerType }));
const soon = () => new Promise((done) => { setTimeout(done, 5); });
afterEach(() => { delete (navigator as { maxTouchPoints?: number }).maxTouchPoints; });

it('a laptop with a touch screen has the thumb buttons while a finger plays, and the key names again with the first key', async () => {
  const { isTouchDevice, told } = await open(true);
  expect(isTouchDevice(), 'before anything is pressed').toBe(false);
  press('pointerdown', 'touch'); await soon();
  expect([isTouchDevice(), told.mock.calls.length], 'the press knows its hand; the screen changes once it is over').toEqual([true, 0]);
  press('pointerup', 'touch'); await soon();
  expect(told.mock.results.map((r) => r.value)).toEqual([true]);
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' })); await soon();
  expect(told.mock.results.map((r) => r.value)).toEqual([true, false]);
});

it('a tablet with a trackpad keeps its thumb buttons', async () => {
  const { isTouchDevice, told } = await open(false);
  press('pointerdown', 'mouse'); press('pointerup', 'mouse'); await soon();
  expect([isTouchDevice(), told.mock.calls.length]).toEqual([true, 0]);
});
