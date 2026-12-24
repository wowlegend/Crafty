// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { LightningDriver } = await import('../../src/render/LightningDriver.ts');
const { lightningFlashRef } = await import('../../src/render/mood.js');
const { skyWeather, strikeNow } = await import('../../src/render/skyWeather.js');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { setActive } = await import('../../src/input/inputState.js');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');

const pause = (on) => setActive(!on);

afterEach(() => { vi.restoreAllMocks(); skyWeather.lightning = 0; pause(true); });

describe('a pause in a thunderstorm', () => {
  it('lets the flash go out, and holds the next strike', async () => {
    let clock = 10000;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const r = await mountR3F(<LightningDriver />);
    const frames = async (n) => { for (let i = 0; i < n; i++) { clock += 1000 / 60; tickWorldClock(clock); await r.step(1, 1 / 60); } };
    useGameStore.setState({ gameStarted: true });
    pause(false);
    skyWeather.lightning = 1;
    const id = strikeNow.id;
    for (let i = 0; i < 1200 && strikeNow.id === id; i++) await frames(1);
    await frames(3);
    expect(strikeNow.id, 'SETUP: no strike').toBe(id + 1);
    expect(lightningFlashRef.current, 'SETUP: no flash').toBeGreaterThan(0.5);

    pause(true);
    await frames(1);
    const stood = worldNow();
    await frames(1300);
    expect(worldNow(), 'SETUP: the world ran on through the pause').toBe(stood);
    expect(lightningFlashRef.current, 'the land stays white behind the pause').toBe(0);
    expect(strikeNow.sheet.flash, 'the cloud stays lit').toBe(0);
    expect(strikeNow.id, 'the next strike came down behind the pause').toBe(id + 1);
    await r.unmount();
  });
});

it('in a storm the sky and the far clouds together light up less than three times in any second', async () => {
  let clock = 1e6;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  const r = await mountR3F(<LightningDriver />), rises = [];
  useGameStore.setState({ gameStarted: true });
  pause(false);
  skyWeather.lightning = 1;
  const was = [0, 0], up = [false, false];
  for (let i = 0; i < 60 * 120; i++) {
    clock += 1000 / 60; tickWorldClock(clock); await r.step(1, 1 / 60);
    [lightningFlashRef.current, strikeNow.sheet.flash].forEach((v, k) => { const rising = v > was[k]; if (rising && !up[k]) rises.push(clock); if (v !== was[k]) up[k] = rising; was[k] = v; });
  }
  expect(rises.length).toBeGreaterThan(15);
  for (const t of rises) expect(rises.filter((o) => o >= t && o < t + 1000).length).toBeLessThan(3);
  await r.unmount();
});
