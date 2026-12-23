// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';

vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { LightningDriver } = await import('../../src/render/LightningDriver.jsx');
const { lightningFlashRef } = await import('../../src/render/mood.js');
const { skyWeather, strikeNow } = await import('../../src/render/skyWeather.js');
const { callTestHook } = await import('../../src/devtest/testBridge.js');
const { tickWorldClock, worldNow } = await import('../../src/game/worldClock.js');
const { setActive } = await import('../../src/input/inputState.js');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');

const pause = (on) => setActive(!on);

afterEach(() => { vi.restoreAllMocks(); skyWeather.lightning = 0; pause(true); });

describe('a pause in a thunderstorm', () => {
  it('lets the flash go out, and holds the next strike', async () => {
    let clock = 10000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const r = await mountR3F(<LightningDriver />);
    const frames = async (n) => { for (let i = 0; i < n; i++) { clock += 1000 / 60; tickWorldClock(clock); await r.step(1, 1 / 60); } };
    useGameStore.setState({ gameStarted: true });
    pause(false);
    skyWeather.lightning = 1;
    await frames(2);
    callTestHook('holdNextStrike', 0); // the storm's own next strike, now
    const id = strikeNow.id;
    await frames(4);
    expect(strikeNow.id, 'SETUP: no strike').toBe(id + 1);
    expect(lightningFlashRef.current, 'SETUP: no flash').toBeGreaterThan(0.5);

    pause(true);
    await frames(1);
    const { nextIn } = callTestHook('readLightning'), stood = worldNow();
    await frames(60);
    expect(worldNow(), 'SETUP: the world ran on through the pause').toBe(stood);
    expect(lightningFlashRef.current, 'the land stays white behind the pause').toBe(0);
    expect(strikeNow.sheet.flash, 'the cloud stays lit').toBe(0);
    expect(callTestHook('readLightning').nextIn).toBe(nextIn);
    await r.unmount();
  });
});
