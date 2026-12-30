// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

// What stands in the sky, mounted on real THREE objects and stepped: Atmosphere resolves the sky frame, Sun reads it.
vi.mock('@react-three/fiber', () => import('@react-three/fiber/dist/react-three-fiber.esm.js'));
const { mountR3F } = await import('./_r3f.jsx');
const { Sun } = await import('../../src/render/Sun.jsx');
const { Atmosphere } = await import('../../src/render/Atmosphere.jsx');
const { sampleMood, skyFrameRef, moodRef, NOON_SUNS } = await import('../../src/render/mood.js');
const { sunArcDirection } = await import('../../src/render/sunArc.js');
const { moonArcDirection } = await import('../../src/render/keyLight.js');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { CYCLE_UNITS, GAME_UNITS_PER_SECOND } = await import('../../src/game/dayNight.js');
const { cycleFraction } = await import('../../src/game/dayPhase.js');

const angleDeg = (a, b) => (Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b))) * 180) / Math.PI;
const shadowConfig = { mapSize: [1024, 1024], extent: 40, camera: { left: -40, right: 40, top: 40, bottom: -40, near: 0.1, far: 400 } };
const found = (scene, is) => { let it = null; scene.traverse((o) => { if (is(o)) it ??= o; }); return it; };

let r = null;
const at = async (gameTime, isDay) => {
  moodRef.current = 0;
  useGameStore.setState({ gameTime, isDay, weatherMoodBoost: 0, dangerLevel: 0, playerPosition: { x: 0, y: 60, z: 0 } });
  r = await mountR3F(<Atmosphere shadowConfig={shadowConfig} />);
  return r.three().scene;
};
afterEach(async () => { await r?.unmount(); r = null; sampleMood(0, 0.25, skyFrameRef.current); });

describe('the sun in the sky', () => {
  it('stands where the sun is and not the moon, whose light it is by then, and is gone once well under the land', async () => {
    let mesh = null;
    r = await mountR3F(<Sun onReady={(m) => { mesh = m; }} />);
    const seen = [];
    for (const f of [0.512, 0.52, 0.3]) {
      sampleMood(0, f, skyFrameRef.current);
      await r.step(1);
      seen.push(mesh.visible);
      if (f !== 0.512) continue;
      expect(skyFrameRef.current.keyIsMoon, 'SETUP: the moon is not up yet').toBe(true);
      expect(angleDeg(mesh.position.clone().sub(r.three().camera.position).toArray(), sunArcDirection(NOON_SUNS[0], f))).toBeLessThan(1e-4);
      expect(mesh.material.color.getHex()).toBe(skyFrameRef.current.sunColor.getHex());
    }
    expect(seen).toEqual([true, false, true]);
  });
});

describe('Atmosphere', () => {
  it('gives the scene its fog and the dome its moon, where the moon is', async () => {
    const f = 0.62, scene = await at(f * CYCLE_UNITS, false);
    await r.step(2);
    expect([scene.fog?.isFogExp2, scene.fogNode?.isNode]).toEqual([true, true]);
    const { uMoonDir } = found(scene, (o) => o.material?.uniforms?.uMoonDir).material.uniforms;
    expect(angleDeg(uMoonDir.value.toArray(), moonArcDirection(f))).toBeLessThan(1e-4);
  });

  it('brings the light up at dawn in real time, whatever the frames, and not a step at each tick of the clock', async () => {
    const light = found(await at(0, true), (o) => o.isDirectionalLight), frames = [1 / 30, 1 / 144, 1 / 45, 1 / 90, 1 / 36, 1 / 120, 1 / 40, 1 / 72];
    await r.step(1, 1 / 60);
    const dark = light.intensity;
    useGameStore.getState().setGameTime((t) => t + GAME_UNITS_PER_SECOND);
    for (let i = 0, t = 0; t < 1.05; i++) {
      const dt = frames[i % frames.length];
      await r.step(1, dt);
      t += dt;
      expect(light.intensity, `${t.toFixed(3)} s after the tick`).toBeCloseTo(sampleMood(0, cycleFraction(GAME_UNITS_PER_SECOND * Math.min(1, t))).keyIntensity, 9);
    }
    expect(light.intensity - dark, 'SETUP: the light does not move over this tick').toBeGreaterThan(0.05);
  });
});
