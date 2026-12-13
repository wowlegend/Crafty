import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// A WINDUP IS HEARD AT ITS MOB (W3-A S1, docs/superpowers/plans/2026-11-01-w3a-first-night-tasks.md).
//
// src/night/voices.test.js proves the picker through the bus (the cap, nearest first, the cooldown) and the buffers. This
// drives the running game: the night chunk loaded and installed by night/nightLoader.js, a real zombie beside the player,
// the AI worker starting its windup on its own, the windupStart the main thread emits for it, and the voice the night
// plays through the store's spatial player. A frame on a loaded runner can be hundreds of ms, so neither side is read off
// a frame: the dev bridge stamps each windup as the bus delivers it (readWindups) and the spatial player is wrapped to
// stamp each voice as it is asked for, both on the page clock. The first windup must have its voice within 100 ms, at
// the mob. Whether the buffer is audible, and the mix, are not here: the buffers are unit-checked, the mix is Kevin's.
//
// Mutation-Proof: OWED to CI (no browser here). The batch, each expected red:
//   V1 src/night/night.js   installNightVoices removed                     -> "no voice within 100 ms of the windup"
//   V2 src/night/voices.js  the windupStart subscription removed           -> the same
//   V3 src/night/voices.js  the windup played at the listener, not the mob -> "the voice was not at the mob"
//   V0 src/night/voices.js  a comment edit (identity)                      -> must SURVIVE
test.describe('night voices', () => {
  test.setTimeout(240000);

  test('a zombie\'s natural windup plays the husk voice at the zombie within 100 ms', async ({ page }) => {
    await bootDev(page);
    await startPlayActive(page);
    await page.waitForFunction(() => window.__craftyTest?.call('readWindups') && window.__threeCamera && window.GameMethods?.damageMob
      && window.useGameStore.getState().spawnMob && window.useGameStore.getState().kindleHearth,
    null, { timeout: 90000 }).catch((e) => { throw new Error(`SETUP: the night chunk, the mob hooks or the spawner never came up — ${e.message}`); });

    const r = await page.evaluate(async () => {
      const call = (n, ...a) => window.__craftyTest.call(n, ...a);
      const frame = () => new Promise((res) => requestAnimationFrame(res));
      const store = window.useGameStore;
      const voiced = [];
      // Wrapped where the night reads it, at the call: the night asks the store for the player each time it plays.
      const real = store.getState().playSpatialSound;
      if (!real) return { why: 'SETUP: the spatial player was never registered (SpatialAudioController)' };
      store.setState({ playSpatialSound: (name, at, ...rest) => { voiced.push({ name, at: [...at], t: performance.now() }); return real(name, at, ...rest); } });
      // The spawn grace drops hits, not windups; waited out so the player is not struck down mid-read.
      while (Date.now() - (store.getState()._spawnTime || 0) < 5500) await frame();
      store.getState().setTimeOfDay?.(0.5);
      const cam = window.__threeCamera.position;
      for (const m of call('readMobs')) {
        if (!m.passive && m.health > 0 && Math.hypot(m.x - cam.x, m.z - cam.z) < 40) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
      }
      const before = new Set(call('readMobs').map((m) => m.id));
      const s = store.getState();
      const gx = cam.x + 1.6, gz = cam.z;
      s.spawnMob(gx, gz, 'zombie', s.getMobFloor ? s.getMobFloor(gx, gz, cam.y - 1.6) : null);
      for (let i = 0; i < 3; i++) await frame();
      const zombie = call('readMobs').find((m) => !before.has(m.id));
      if (!zombie) return { why: 'SETUP: spawnMob added no zombie' };
      const t0 = performance.now();
      let windup = null;
      while (!windup && performance.now() - t0 < 60000) {
        store.setState({ isAlive: true, playerHealth: store.getState().maxHealth });
        windup = call('readWindups').find((w) => w.id === zombie.id && w.at >= t0) || null;
        await frame();
      }
      if (!windup) return { why: `SETUP: the zombie never wound up in 60 s (${JSON.stringify(call('readMobs').find((m) => m.id === zombie.id) || 'gone')})` };
      await frame();
      await frame();
      const voice = voiced.find((v) => v.name === 'windupHusk' && v.t >= windup.at - 1) || null;
      store.setState({ playSpatialSound: real });
      return { windup, voice, others: voiced.filter((v) => v.t >= t0).map((v) => v.name).slice(0, 12) };
    });

    expect(r.why, r.why).toBeUndefined();
    expect(r.voice, `no husk voice after the windup (voices heard: ${JSON.stringify(r.others)})`).not.toBeNull();
    expect(r.voice.t - r.windup.at, `no voice within 100 ms of the windup: ${JSON.stringify(r)}`).toBeLessThanOrEqual(100);
    const off = Math.hypot(...r.voice.at.map((v, i) => v - r.windup.pos[i]));
    expect(off, `the voice was not at the mob: ${JSON.stringify(r)}`).toBeLessThan(0.01);
  });
});
