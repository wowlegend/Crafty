import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
import { installWorldHold } from './_worldHold.js';
import { stageMeleeZombie } from './_meleeTarget.js';
import { HUB_NPC_ANCHORS } from '../../src/world/hubLayout.js';
import { TALK_RANGE } from '../../src/input/talk.js';
import { getWeaponBaseDamage } from '../../src/game/equipment.ts';
import { SWING_APEX_OVER_BODY_M } from '../../src/combat/swingOrigin.js';

// Reads the store, mobs, camera and DOM, never a pixel or a draw: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// MARA'S FORGE, IN THE BOOTED GAME (W2-F step 5; DECISIONS 2026-10-28 W1-H item 7, 2026-10-29 items 60-68; plan
// docs/superpowers/plans/2026-10-29-crafty-w2f-forge.md, step 4). A fresh profile at noon with a Stone Sword in hand and
// the coins for the Iron Sword: (1) G pressed 9 m or more from Mara opens nothing (the talk is range-gated, and the
// instrument below sees the card when it opens); (2) W held, the camera steered at her live position each drawn frame
// (she walks a 2 m circle round her post by day), walks the player into reach; (3) G opens the Forge card; (4) a real click on the weapon line's Buy puts the Iron Sword in hand, the hand's
// base damage rises from the Stone Sword's, and the price is spent; (5) a click on the next blade's Buy, with nothing
// left to pay, says what is short and changes nothing; (6) Esc closes the card, and C opens no panel; (7) a real T
// press still kills a staged 1-HP zombie; (8) the save the autosave's action writes holds the Iron Sword in hand.
//
// Every wait for the game to act on a key is counted in drawn frames, never wall time: a CI frame can last seconds. The
// card's first appearance after G waits on its lazy chunk and the purchase after a click on React, so those two use
// Playwright's own waits. The card's refusal is a line in the card itself (data-testid forge-message), not a short-lived
// toast. The world is held
// (_worldHold.js) twice: from the frame the walk reaches Mara until the card is up, and from the zombie's staging until
// the kill is read.
// (1b) The four hub NPCs are drawn as their authored bodies (storybook-voxel V2, render/CharacterBody.jsx), each its own
// model; Mara's has its body and its face paint skinned, and her head turns over drawn frames as the idle clip plays.
// (1c) A Bonepicker (mob type skeleton) spawned near the player is drawn as its authored body with its glowing eyes.
//
// WHAT THIS DOES NOT CHECK: the prompt a finger taps to talk (tests/gates/forge-panel-gates.test.jsx drives
// the talk behind it against the real store), the relic line and the goods in a browser (the same gate, and
// tests/store/forge.test.js), a real iPad, or the e2e's browser mutants (CI runs this spec; no local browser run).
//
// Mutation-Proof: see the commit trailer.

// Mara's post. By day she walks a small circle around it (game/npcRoutine.js), so every distance below is read from her
// live entity (the readMobs hook's `role`), and the post only places the start of the walk.
const MARA_POST = HUB_NPC_ANCHORS.find((a) => a.role === 'smith').pos;
// Straight south of her post, clear of the forge behind her and of the Hearth at the origin.
const START = { x: MARA_POST[0], z: MARA_POST[1] + 11 };

/** In the page: every living hostile within `r` m of the camera killed, so nothing fights the player between steps. */
function clearHostiles(r) {
  const cam = window.__threeCamera;
  let n = 0;
  for (const m of window.__craftyTest.call('readMobs')) {
    if (m.health > 0 && !m.passive && Math.hypot(m.x - cam.position.x, m.z - cam.position.z) < r) {
      window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
      n++;
    }
  }
  return n;
}

/** In the page: `n` drawn frames. */
async function frames(n) {
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  for (let i = 0; i < n; i++) await frame();
}

/** A key released, then frames drawn, so the frame loop sees the release before anything else happens. */
async function release(page, key) {
  await page.keyboard.up(key);
  await page.evaluate(frames, 3);
}

/** In the page: Mara's entity, the start of the walk staged, and every hostile near killed. */
async function stage({ start }) {
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const s = window.useGameStore.getState();
  s.setTimeOfDay?.(0.5);
  const mara = () => window.__craftyTest.call('readMobs').find((e) => e.role === 'smith' && e.health > 0);
  const t0 = performance.now();
  while (!mara()) {
    if (performance.now() - t0 > 60000) return { why: 'SETUP: Mara never spawned (the hub NPCs)' };
    await frame();
  }
  const cam = window.__threeCamera;
  for (const m of window.__craftyTest.call('readMobs')) {
    if (m.health > 0 && !m.passive && Math.hypot(m.x - start.x, m.z - start.z) < 80) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
  }
  const ground = s.getMobGroundLevel?.(start.x, start.z);
  if (!Number.isFinite(ground)) return { why: `SETUP: no ground under the start (${ground})` };
  const rb = s.playerRigidBodyRef?.current;
  if (!rb) return { why: 'SETUP: no player body' };
  rb.setTranslation({ x: start.x, y: ground + 1.2, z: start.z }, true);
  rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
  // A fresh profile with its Stone Sword in hand and exactly the coins the Iron Sword costs.
  window.useGameStore.setState({ coins: 30 });
  if (!s.equipItem) return { why: 'SETUP: no equipItem' };
  s.equipItem('weapon', 'Stone Sword');
  for (let i = 0; i < 20; i++) await frame();
  const g = window.useGameStore.getState();
  const m = mara();
  return {
    dist: Math.hypot(cam.position.x - m.x, cam.position.z - m.z),
    weapon: g.equipment.weapon, coins: g.coins, iron: g.inventory.blocks.iron, sword: g.inventory.blocks['Stone Sword'] || 0,
  };
}

/** In the page: turn the camera level and toward Mara where she stands now; returns the distance to her. */
/**
 * In the page: the hub NPCs drawn with an authored body (render/CharacterBody.jsx), each one's model (its body mesh's
 * name), Mara's skinned meshes, and how far her head bone turns over `n` drawn frames (her idle clip plays on the world
 * clock).
 */
async function readAuthoredBodies(n) {
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const bodies = [];
  window.__threeScene.traverse((o) => { if (o.name === 'character-body') bodies.push(o); });
  const models = [];
  let mara = null;
  for (const b of bodies) {
    const meshes = [];
    let head = null;
    b.traverse((o) => {
      // An ink-outline hull (drei's under WebGL, the node twin's under WebGPU) is a skinned mesh placed inside the
      // mesh it outlines; a model's own meshes have no mesh above them.
      if (o.isSkinnedMesh && !o.parent?.parent?.isMesh) meshes.push(o.name);
      if (!head && o.isBone && o.name === 'head') head = o;
    });
    const model = meshes.find((m) => !/-(face|glow)$/.test(m)) || '(none)';
    // A wild mob that wandered near is not one of the hub folk this reads.
    if (model.startsWith('mob-')) continue;
    models.push(model);
    if (meshes.includes('hub-smith')) mara = { meshes: meshes.sort(), head };
  }
  models.sort();
  if (!mara) return { bodies: bodies.length, models, why: 'no body is Mara\'s' };
  if (!mara.head) return { bodies: bodies.length, models, meshes: mara.meshes, why: 'her body has no head bone' };
  const q0 = mara.head.quaternion.clone();
  for (let i = 0; i < n; i++) await frame();
  return { bodies: bodies.length, models, meshes: mara.meshes, turned: +mara.head.quaternion.angleTo(q0).toFixed(4) };
}

function faceMara() {
  const cam = window.__threeCamera;
  const m = window.__craftyTest.call('readMobs').find((e) => e.role === 'smith' && e.health > 0);
  if (!m) return null;
  const dx = m.x - cam.position.x, dz = m.z - cam.position.z;
  cam.rotation.order = 'YXZ'; cam.rotation.x = 0; cam.rotation.y = Math.atan2(-dx, -dz); cam.updateMatrixWorld();
  return Math.hypot(dx, dz);
}

/** In the page, with W held: steer at Mara where she stands every drawn frame until the player will be within `stopAt`
 *  after the step already taken, then in that same frame let W go and hold the world (_worldHold.js), which stops the
 *  player's own motion from the next frame, Mara's circle with it, and every hostile, until the spec releases it once G
 *  has opened the card. The press is the real key. Its release is dispatched here (the game's own keyup handler takes
 *  it, as heavy-melee.spec.js's in-page T and R are taken) and the hold is here because a CI frame can be a 0.25 s step
 *  of a 14 m/s walk: a keyup sent back from Playwright, or one sent here with no hold, lands after the player has walked
 *  metres past her.
 *
 *  ONE STEP IS ALREADY TAKEN WHEN THE CAMERA IS READ. The Player's frame moves the body by setting its next kinematic
 *  translation, which the physics step applies after the camera has followed the body where it stood (Components.jsx,
 *  moveKinematic, then the camera's lerp to translation()), so the body is a frame's walk ahead of the camera, and the
 *  hold does not take that step back. On main's WebGPU run 48202035922 (shard 3/8) the walk came 11.8 m in 4 frames,
 *  read 0.1 m from Mara, and settled 4.05 m past her; on main's run 49102514940 (shard 3/8) the camera read 0.6 m after
 *  a 2.55 m step and the player settled 4.01 m past. So the distance is read from the body's next translation, where the
 *  hold leaves it, and W goes when that distance less the last frame's step is within `stopAt`. That step is a guess, since frames vary: on this branch's diagnostic run 48282452948 a 3.4 m step was
 *  followed by 0.9 m, and the player settled 4.9 m short. So `stopAt` is 1 m, near the middle of the 4 m reach on
 *  either side of Mara (walking past her is still in reach), and the canvas is drawn at a quarter size so a frame is a
 *  shorter step.
 *
 *  A STOP OUT OF REACH WALKS AGAIN. The body's next translation is not always where the hold leaves the player: on main
 *  eda6433f it read 0.7 m from Mara and the player stood 4.74 m off once held, and on 4950aac9 0.34 m and 4.10 m (the
 *  camera follows translation() unscaled by the hold, so three held frames put it on the body). A CI frame's step is
 *  about the talk range itself, so no single stop rule can promise reach. When the held stop is not within `reachM`,
 *  the hold is released and the walk starts again from where the player stands, facing Mara, up to `maxTries` times;
 *  each stop is reported in `tries`. */
async function walkTo({ stopAt, reachM, maxTries, maxFrames, capMs }) {
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const cam = window.__threeCamera;
  const face = () => {
    const m = window.__craftyTest.call('readMobs').find((e) => e.role === 'smith' && e.health > 0);
    if (!m) return Infinity;
    const dx = m.x - cam.position.x, dz = m.z - cam.position.z;
    cam.rotation.order = 'YXZ'; cam.rotation.x = 0; cam.rotation.y = Math.atan2(-dx, -dz); cam.updateMatrixWorld();
    return Math.hypot(dx, dz);
  };
  // The walk is judged where the body is going, not where the camera is: nextTranslation is the move the Player gave the
  // body this frame (Components.jsx reads it the same way), a frame ahead of the camera's lerp to translation().
  const body = () => {
    const m = window.__craftyTest.call('readMobs').find((e) => e.role === 'smith' && e.health > 0);
    const t = window.useGameStore.getState().playerRigidBodyRef.current.nextTranslation();
    return m ? Math.hypot(m.x - t.x, m.z - t.z) : Infinity;
  };
  face();
  const from = body();
  let d = from, step = 0, n = 0, reached = false, settled = Infinity;
  const tries = [];
  for (let attempt = 0; attempt < maxTries; attempt++) {
    // The first walk is on the spec's real W; a walk again after a stop out of reach presses W the way its release is
    // sent, through the game's own key handlers.
    if (attempt > 0) {
      await window.__e2eWorldHold.release();
      face();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }));
      d = body();
      step = 0;
    }
    while (d - step > stopAt && n < maxFrames) {
      await frame();
      face();
      const next = body();
      step = Math.max(0, d - next);
      d = next;
      n++;
    }
    reached = d - step <= stopAt;
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }));
    if (!window.__e2eHoldWorld) return { why: 'SETUP: the world hold was never installed (page.addInitScript(installWorldHold))' };
    window.__e2eHoldWorld({ capMs });
    for (let i = 0; i < 3; i++) await frame();
    settled = face();
    tries.push({ to: Math.round(d * 100) / 100, step: Math.round(step * 100) / 100, settled: Math.round(settled * 100) / 100 });
    if (!reached || settled < reachM) break;
  }
  return { from, to: d, step, reached, settled, frames: n, tries, active: window.__craftyTest.call('readIntents').active, alive: window.useGameStore.getState().isAlive };
}

const read = (page) => page.evaluate(() => {
  const s = window.useGameStore.getState();
  return { weapon: s.equipment.weapon, coins: s.coins, iron: s.inventory.blocks.iron ?? 0, diamond: s.inventory.blocks.diamond ?? 0,
    stoneSword: s.inventory.blocks['Stone Sword'] ?? 0, forge: s.showForge,
    panels: ['showInventory', 'showForge', 'showMagic', 'showBuildingTools', 'showSettings', 'showTradingInterface', 'showQuestLog'].filter((k) => s[k]) };
});

test.describe('the Forge', () => {
  test.setTimeout(240000);
  // A QUARTER-SIZE CANVAS: the spec reads no pixel (the card is DOM, the rest is the store and the mobs), and a shorter
  // frame is a shorter step of the walk into Mara's reach (walkTo).
  test.use({ e2eDprCap: 0.25 });

  test('walk to Mara, press G, buy the Iron Sword: the hand hits harder; a purchase short of coins says so; C opens nothing', async ({ page }) => {
    await page.addInitScript(installWorldHold);
    await bootDev(page);
    await startPlayActive(page);
    await page.waitForFunction(() => window.__craftyTest?.call('readMobs') && window.__threeCamera && window.GameMethods?.damageMob
      && window.useGameStore.getState().getMobGroundLevel && window.useGameStore.getState().spawnMob
      && window.useGameStore.getState().getMobFloor, null, { timeout: 60000 })
      .catch((e) => { throw new Error(`SETUP: the mob hooks and camera never came up — ${e.message}`); });

    const staged = await page.evaluate(stage, { start: START });
    expect(staged.why, staged.why).toBeUndefined();
    expect(staged, 'SETUP: the profile is not a Stone Sword in hand, 30 coins and 4 iron').toMatchObject({ weapon: 'Stone Sword', coins: 30, iron: 4 });
    expect(staged.dist, `SETUP: the walk does not start out of talk range (${staged.dist} m)`).toBeGreaterThan(TALK_RANGE + 3);

    // 1. OUT OF REACH, G OPENS NOTHING.
    const far = await page.evaluate(faceMara);
    await page.keyboard.press('g');
    await page.evaluate(frames, 10);
    expect((await read(page)).forge, `G opened the Forge from ${far} m away`).toBe(false);

    // 1b. THE HUB NPCS ARE DRAWN AS THEIR AUTHORED BODIES, and Mara's moves: the models load after the scene mounts,
    // so all four are waited for.
    await page.waitForFunction(() => { let n = 0; window.__threeScene.traverse((o) => { if (o.name === 'character-body') n++; }); return n >= 4; }, null, { timeout: 30000 })
      .catch(() => {});
    const body = await page.evaluate(readAuthoredBodies, 30);
    console.log(`[forge] authored body ${JSON.stringify(body)}`);
    expect(body.models, `the hub NPCs are not each drawn as their own authored body: ${JSON.stringify(body)}`)
      .toEqual(['hub-guide', 'hub-healer', 'hub-merchant', 'hub-smith']);
    expect(body.meshes, 'her body, her face paint and her glow are not all drawn').toEqual(['hub-smith', 'hub-smith-face', 'hub-smith-glow']);
    expect(body.turned, `her head held still over 30 drawn frames: the idle clip is not playing (${JSON.stringify(body)})`).toBeGreaterThan(0.001);

    // 1c. A BONEPICKER IS DRAWN AS ITS AUTHORED BODY, eyes lit: one is spawned on the ground a few metres away.
    const spawned = await page.evaluate(() => {
      const s = window.useGameStore.getState();
      const cam = window.__threeCamera.position;
      const before = new Set(window.__craftyTest.call('readMobs').map((m) => m.id));
      for (const [dx, dz] of [[6, 0], [-6, 0], [0, 6], [0, -6], [5, 5], [-5, -5]]) {
        s.spawnMob(cam.x + dx, cam.z + dz, 'skeleton');
        if (window.__craftyTest.call('readMobs').some((m) => !before.has(m.id) && m.type === 'skeleton')) return true;
      }
      return false;
    });
    expect(spawned, 'SETUP: no Bonepicker could be spawned on the ground near the player').toBe(true);
    const bonepicker = await page.waitForFunction(() => {
      let meshes = null;
      window.__threeScene.traverse((o) => {
        if (meshes || o.name !== 'character-body') return;
        const names = [];
        o.traverse((c) => { if (c.isSkinnedMesh && !c.parent?.parent?.isMesh) names.push(c.name); });
        if (names.includes('mob-bonepicker')) meshes = names.sort();
      });
      return meshes;
    }, null, { timeout: 30000 }).then((h) => h.jsonValue()).catch(() => null);
    console.log(`[forge] bonepicker ${JSON.stringify(bonepicker)}`);
    expect(bonepicker, 'a hostile Bonepicker is not drawn as its authored body with its body, face paint and glowing eyes')
      .toEqual(['mob-bonepicker', 'mob-bonepicker-face', 'mob-bonepicker-glow']);

    // 2. WALK INTO REACH on a held W, steering at Mara where she stands (she walks a small circle by day).
    await page.evaluate(clearHostiles, 80);
    await startPlayActive(page);
    // The distance before W goes down: the walk's own first read comes an evaluate's round trip after the press, and on
    // CI's software renderer the player had already walked most of the way by then (from 2.8 m, five frames).
    const start = await page.evaluate(faceMara);
    await page.keyboard.down('w');
    const walk = await page.evaluate(walkTo, { stopAt: TALK_RANGE - 3, reachM: TALK_RANGE - 0.5, maxTries: 4, maxFrames: 900, capMs: test.info().timeout || 240000 });
    await release(page, 'w');
    expect(walk.why, walk.why).toBeUndefined();
    console.log(`[forge] walk ${JSON.stringify(walk)}`);
    expect(walk.reached, `W held did not walk the player to Mara in ${walk.frames} drawn frames: ${JSON.stringify(walk)}`).toBe(true);
    expect(start - walk.settled, `the player did not move from ${start} m: ${JSON.stringify(walk)}`).toBeGreaterThan(3);
    expect(walk.settled, `the player did not stop in reach when W was let go: ${JSON.stringify(walk)}`).toBeLessThan(TALK_RANGE);

    // 3. G OPENS THE FORGE CARD.
    await page.evaluate(clearHostiles, 80);
    const reach = await page.evaluate(faceMara);
    expect(reach, `SETUP: Mara or the player moved out of reach after the walk (${reach} m)`).toBeLessThan(TALK_RANGE);
    await page.keyboard.press('g');
    await expect(page.getByTestId('forge-panel'), 'G beside Mara did not open the Forge').toBeVisible({ timeout: 20000 });
    // The walk's hold has done its job (the player stood in reach for G); the card's steps run with the world going.
    const walkHold = await page.evaluate(() => window.__e2eWorldHold.release());
    expect(walkHold.lapsed, `SETUP: the walk's world hold ran out before G (${JSON.stringify(walkHold)})`).toBe(false);
    await expect(page.getByTestId('forge-price-weapon:Iron Sword-coins')).toHaveText('coins30 / 30');

    // 4. A REAL CLICK ON BUY: the Iron Sword in hand, the hand's base damage up, the price spent.
    const before = await read(page);
    await page.getByTestId('forge-buy-weapon:Iron Sword').click();
    await expect.poll(async () => (await read(page)).weapon, { message: 'the click on Buy left the Stone Sword in hand', timeout: 15000 }).toBe('Iron Sword');
    const after = await read(page);
    expect(getWeaponBaseDamage(after.weapon), 'the new blade hits no harder').toBeGreaterThan(getWeaponBaseDamage(before.weapon));
    expect({ coins: after.coins, iron: after.iron, stoneSword: after.stoneSword }, 'the purchase did not spend exactly its price')
      .toEqual({ coins: before.coins - 30, iron: before.iron - 4, stoneSword: before.stoneSword });
    await expect(page.getByTestId('forge-message')).toHaveText('Forged: Iron Sword');

    // 5. A PURCHASE THE PLAYER CANNOT PAY FOR SAYS WHAT IS SHORT AND CHANGES NOTHING.
    // The look stays on the weapon line and shows its next blade; the Buy rests a moment after a purchase.
    await page.getByTestId('forge-buy-weapon:Diamond Sword').click();
    await expect(page.getByTestId('forge-message'), 'a purchase short of its price was not refused in words').toHaveText('Not enough: 4 Diamond Ore (have 0), 80 coins (have 0)');
    const refused = await read(page);
    expect({ weapon: refused.weapon, coins: refused.coins, diamond: refused.diamond }, 'a refused purchase changed the player').toEqual({ weapon: 'Iron Sword', coins: 0, diamond: after.diamond });

    // 6. ESC CLOSES THE CARD; C OPENS NO PANEL.
    // The card's flag drops on the key; its exit tween runs on drawn frames, and a CI frame can last seconds, so the
    // DOM's removal is waited for in frames, not seconds.
    await page.keyboard.press('Escape');
    const gone = await page.evaluate(async () => {
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const flag = () => window.useGameStore.getState().showForge;
      let n = 0;
      while (flag() && n < 120) { await frame(); n++; }
      const flagFrames = n;
      while (document.querySelector('[data-testid="forge-panel"]') && n < 600) { await frame(); n++; }
      return { closed: !flag(), flagFrames, gone: !document.querySelector('[data-testid="forge-panel"]'), frames: n };
    });
    expect(gone.closed, `Esc did not close the Forge in ${gone.flagFrames} drawn frames`).toBe(true);
    expect(gone.gone, `the Forge card stayed in the page ${gone.frames} drawn frames after Esc`).toBe(true);
    await page.evaluate(clearHostiles, 80);
    await startPlayActive(page);
    await page.keyboard.press('c');
    await page.evaluate(frames, 10);
    expect((await read(page)).panels, 'C opened a panel').toEqual([]);

    // 7. IT STILL FIGHTS: a real T press (the melee key) kills a staged 1-HP zombie, with the world held from the staging
    // so neither it nor anything else moves or strikes before the press (tests/e2e/talents.spec.js holds the world over
    // its kill too).
    // The zombie is staged by tests/e2e/_meleeTarget.js (on the player's floor, clear of Mara, inside the game's own
    // melee cone, checked before the press); its header says why.
    await page.evaluate((capMs) => window.__e2eHoldWorld({ capMs }), test.info().timeout || 240000);
    const z = await page.evaluate(stageMeleeZombie, { apex: SWING_APEX_OVER_BODY_M, avoidRole: 'smith' });
    expect(z.why, z.why).toBeUndefined();
    // The kill is read in drawn frames after the release, not on the clock: T's keydown swings at once (Components.jsx,
    // routeExpressVerb then triggerMeleeAttack), so 120 frames is far past the hit however long CI takes to draw them.
    await page.keyboard.press('t');
    const kill = await page.evaluate(async (id) => {
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      const dead = () => {
        const m = window.__craftyTest.call('readMobs').find((e) => e.id === id);
        return !m || m.health <= 0;
      };
      let n = 0;
      while (!dead() && n < 120) { await frame(); n++; }
      return { dead: dead(), frames: n };
    }, z.id);
    expect(kill.dead, `a T press with the Iron Sword did not kill a 1-HP zombie in the melee cone in ${kill.frames} drawn frames`).toBe(true);
    const hold = await page.evaluate(() => window.__e2eWorldHold.release());
    console.log(`[forge] world held ${hold.heldMs} ms over ${hold.frames} drawn frames for the kill (longest ${hold.longestFrameMs} ms, lapsed ${hold.lapsed})`);
    expect(hold.lapsed, 'SETUP: the world hold ran out before the kill was read').toBe(false);

    // 8. IT SAVES the Iron Sword in hand, through the autosave's action and localStorage.
    const saved = await page.evaluate(() => {
      window.useGameStore.getState().saveActiveWorld({ x: 0, y: 18, z: 0 });
      const id = localStorage.getItem('crafty_active_world');
      const blob = id ? JSON.parse(localStorage.getItem('crafty_world_save_' + id) || 'null') : null;
      return blob && { weapon: blob.progression.equipment.weapon, coins: blob.progression.coins, relicTiers: blob.progression.relicTiers,
        held: window.useGameStore.getState().coins };
    });
    expect(saved, 'SETUP: saveActiveWorld wrote no world blob').not.toBeNull();
    // A quest that finishes claims itself and pays its coins (the HUD lane), so the save holds what the player holds,
    // which need not be 0.
    expect(saved).toEqual({ weapon: 'Iron Sword', coins: saved.held, relicTiers: {}, held: saved.held });
  });
});
