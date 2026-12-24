import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';
// Reads the store and the DOM, never a pixel: the page draws nothing (_fixtures.js lean).
test.use({ lean: 'blind' });

// BUILDING, THROUGH THE VERBS THE MOUSE ROUTER CALLS, against a booted world and its terrain worker. A unit test of
// buildFootprint proves the maths; only this proves Terrain consults it: the Build panel once sat inert, advertised on four
// surfaces, and nothing noticed. One boot, each step in its own column of sky.
//   a build mode places its whole shape; every cell of it is paid for, and what cannot be paid for is not placed;
//   the Delete Tool takes back only the player's own blocks, each paid back as itself, and leaves the ground;
//   C held turns a right click that would open a chest into a placement on its face, by a real key and a real click.
test('a build mode places its whole shape and pays for every block; the Delete Tool gives them back; held C builds on a chest', async ({ page }) => {
  test.setTimeout(300000);
  // Headless Chromium holds no pointer lock, so the page stands one in before the app loads (as input-live.spec.js does).
  await page.addInitScript(() => {
    let locked = null;
    Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => locked });
    Document.prototype.exitPointerLock = function exitPointerLock() {
      if (!locked) return;
      locked = null;
      document.dispatchEvent(new Event('pointerlockchange'));
    };
    window.__lockStandIn = { lock: () => { locked = document.body; document.dispatchEvent(new Event('pointerlockchange')); } };
  });
  await bootDev(page);
  await startPlayActive(page);
  await page.waitForFunction(() => window.GameMethods?.castBuildRay && window.GameMethods?.terrainVerbs?.place && window.GameMethods.terrainVerbs.mine && window.__threeCamera, null, { timeout: 60000 })
    .catch((e) => { throw new Error(`SETUP: the build ray, the build verbs and the camera never came up — ${e.message}`); });

  await test.step('a build mode places its whole shape', async () => {
    const result = await page.evaluate(async () => {
      const store = window.useGameStore.getState();
      // Give the player material and pick a placeable block, so the per-cell debit is not the thing
      // under test here — running out of material is a separate, deliberate behaviour.
      store.setSelectedBlock('stone');
      store.addToInventory('stone', 200);

      // A synthetic hit, not a raycast: `place(h)` reads only h.hitPoint and h.normal, and what is judged is whether it
      // consults the build mode, not whether a ray finds a face. The cells are in the sky, where every cell is air: a
      // placement fills only a cell the worker holds empty, and `place` resolves once the worker has answered.
      const cam = window.__threeCamera;
      if (!cam) return { ok: false, why: 'no window.__threeCamera — cannot build a Vector3' };
      const V = cam.position.constructor;
      const SKY_Y = 200;
      const mkHit = (dx) => ({
        hitPoint: new V(Math.floor(cam.position.x) + 0.5 + dx, SKY_Y + 0.5, Math.floor(cam.position.z) + 0.5),
        normal: { x: 0, y: 1, z: 0 },
      });
      const hit = mkHit(0);

      const before = window.useGameStore.getState().worldBlocks.size;

      // SINGLE first: the control. If this does not place exactly one, the multi-block number below
      // means nothing.
      window.useGameStore.setState({ buildingMode: 'single', buildSize: 1 });
      await window.GameMethods.terrainVerbs.place(hit);
      const afterSingle = window.useGameStore.getState().worldBlocks.size;

      const hit2 = mkHit(8); // a fresh, well-separated cell so the two footprints cannot overlap
      window.useGameStore.setState({ buildingMode: 'cube', buildSize: 3 });
      await window.GameMethods.terrainVerbs.place(hit2);
      const afterCube = window.useGameStore.getState().worldBlocks.size;

      return { ok: true, singleDelta: afterSingle - before, cubeDelta: afterCube - afterSingle };
    });

    expect(result.ok, result.why || '').toBe(true);
    expect(result.singleDelta, 'single mode did not place exactly one block — the control failed').toBe(1);
    expect(
      result.cubeDelta,
      'cube mode placed the same as single — Terrain is not reading buildingMode, i.e. the panel is still inert'
    ).toBeGreaterThan(1);
  });

  await test.step('every block placed is paid for, and what cannot be paid for is not placed', async () => {
    const result = await page.evaluate(async () => {
      const cam = window.__threeCamera;
      if (!cam) return { ok: false, why: 'no window.__threeCamera — cannot build a Vector3' };
      const V = cam.position.constructor;
      // Well-separated cells: `placed` is measured as a worldBlocks size delta, so overlapping
      // footprints would silently under-count. In the sky, where every cell is air.
      const mkHit = (dx) => ({
        hitPoint: new V(Math.floor(cam.position.x) + 0.5 + dx, 200 + 0.5, Math.floor(cam.position.z) + 0.5),
        normal: { x: 0, y: 1, z: 0 },
      });
      const S = () => window.useGameStore.getState();
      const inv = () => (S().inventory?.blocks?.stone) || 0;
      const setStone = (n) => window.useGameStore.setState((s) => ({ inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, stone: n } } }));

      S().setSelectedBlock('stone');
      window.useGameStore.setState({ buildingMode: 'cube', buildSize: 3 });

      const run = async (dx) => {
        const invBefore = inv();
        const blocksBefore = S().worldBlocks.size;
        const answered = await window.GameMethods.terrainVerbs.place(mkHit(dx));
        return { spent: invBefore - inv(), placed: S().worldBlocks.size - blocksBefore, answered, left: inv() };
      };

      setStone(200);
      const full = await run(40);

      // The interesting case: material runs out PART-WAY through the footprint. The action must place
      // what it can afford, debit exactly that, and floor at zero — not refuse, and not go free.
      setStone(5);
      const partial = await run(80);

      return { ok: true, full, partial };
    });

    expect(result.ok, result.why || '').toBe(true);

    expect(result.full.placed, 'placed nothing despite full material — the harness, not the economy, failed').toBe(27);
    expect(result.full.answered, 'the place verb\'s answer is not the cells the store recorded').toBe(27);
    expect(result.full.spent, 'placed more blocks than it paid for — the free-placement exploit is back').toBe(27);

    expect(result.partial.placed, 'ran out of material and placed nothing — it should place what it can afford').toBe(5);
    expect(result.partial.spent, 'a partly-affordable footprint did not debit exactly what it placed').toBe(5);
    expect(result.partial.left, 'inventory did not floor at zero').toBe(0);
  });

  await test.step('the Delete Tool takes back the player\'s own blocks, each paid as itself, and leaves the ground', async () => {
    const result = await page.evaluate(async () => {
      const cam = window.__threeCamera;
      if (!cam) return { ok: false, why: 'no window.__threeCamera — cannot build a Vector3' };
      const V = cam.position.constructor;
      const S = () => window.useGameStore.getState();
      const verbs = window.GameMethods.terrainVerbs;
      const SKY_Y = 200;
      const x = Math.floor(cam.position.x) + 20, z = Math.floor(cam.position.z);
      const cube = [];
      for (let dx = -1; dx <= 1; dx++) for (let y = SKY_Y; y <= SKY_Y + 2; y++) for (let dz = -1; dz <= 1; dz++) cube.push(`${x + dx}_${y}_${z + dz}`);
      const placeHit = { hitPoint: new V(x + 0.5, SKY_Y, z + 0.5), normal: { x: 0, y: 1, z: 0 } };
      const mineHit = (y) => ({ hitPoint: new V(x + 0.5, y + 1, z + 0.5), normal: { x: 0, y: 1, z: 0 }, direction: new V(0, -1, 0),
        targetedX: x, targetedY: y, targetedZ: z, targetCoords: `${x}_${y}_${z}` });

      S().setSelectedBlock('stone');
      window.useGameStore.setState((s) => ({ buildingMode: 'cube', buildSize: 3, inventory: { ...s.inventory, blocks: { ...s.inventory.blocks, stone: 27 } } }));
      const placed = await verbs.place(placeHit);
      // The Delete Tool at size 3 on the cube's top face: its removal grows down through the 27.
      window.useGameStore.setState({ buildingMode: 'delete', buildSize: 3 });
      const taken = await verbs.mine(mineHit(SKY_Y + 2));
      const recordedAir = cube.filter((k) => S().worldBlocks.get(k) !== 0);
      const stoneBack = S().inventory.blocks.stone;
      // Generated ground deep under the same column: the tool leaves it.
      const ground = await verbs.mine(mineHit(10));
      const groundRecorded = S().worldBlocks.has(`${x}_10_${z}`);
      // The worker holds air where the cube was: the same cube places again, all of it.
      window.useGameStore.setState({ buildingMode: 'cube', buildSize: 3 });
      const again = await verbs.place(placeHit);
      return { ok: true, placed, taken, recordedAir, stoneBack, ground, groundRecorded, again };
    });

    expect(result.ok, result.why || '').toBe(true);
    expect(result.placed, 'SETUP: the cube was not placed through the place verb').toBe(27);
    expect(result.taken, 'the Delete Tool\'s left click did not take the 27 blocks the player placed').toBe(27);
    expect(result.recordedAir, 'a taken block is not recorded as air').toEqual([]);
    expect(result.stoneBack, 'the taken blocks were not paid back as themselves').toBe(27);
    expect({ ground: result.ground, recorded: result.groundRecorded }, 'the Delete Tool took generated ground').toEqual({ ground: 0, recorded: false });
    expect(result.again, 'the worker still holds a block where the Delete Tool took the cube').toBe(27);
  });

  // Through the controller's window listener and the game's mouse pair (input/compatMouse.js). A capture listener turns the
  // camera down at the ground and marks the cell the build ray meets as a chest (a chest's identity is the `chests` map,
  // world/buildRay.js); a bubble listener after the game's own records what the press became. The control first: the same
  // aimed click without C opens the chest.
  await test.step('C held with a right click builds on a chest the click would open', async () => {
    await page.evaluate(() => {
      window.__lockStandIn.lock();
      const s = window.useGameStore.getState();
      window.useGameStore.setState({ buildingMode: 'single', buildSize: 1 });
      s.setSelectedBlock('stone');
      s.addToInventory('stone', 20);
    });
    await expect.poll(() => page.evaluate(() => window.__craftyTest.call('readIntents').active), { timeout: 10000 }).toBe(true)
      .catch(() => { throw new Error('SETUP: the stand-in lock did not hold the input gate'); });

    /** In the page: arm the next mousedown. The capture listener aims at the ground, marks the hit cell a chest and
     *  records the cell a placement on that face fills; the bubble listener records the press's verb. */
    const arm = () => page.evaluate(() => {
      const call = (n) => window.__craftyTest.call(n);
      const cam = window.__threeCamera;
      const rec = {};
      window.__e2eClick = rec;
      let before = null;
      window.addEventListener('mousedown', () => {
        before = call('readCompatMouse') ?? null;
        // Down at the pad about 3 m ahead: a cell on the ground there is clear of the player's capsule.
        cam.rotation.order = 'YXZ'; cam.rotation.x = -0.5; cam.updateMatrixWorld();
        const hit = window.GameMethods.castBuildRay();
        if (!hit || !hit.normal) return;
        const s = window.useGameStore.getState();
        const chests = new Map(s.chests);
        chests.set(hit.targetCoords, { inventory: { stone: 1 }, name: 'Wooden Chest' });
        window.useGameStore.setState({ chests });
        rec.chest = hit.targetCoords;
        rec.cell = `${hit.targetedX + Math.round(hit.normal.x)}_${hit.targetedY + Math.round(hit.normal.y)}_${hit.targetedZ + Math.round(hit.normal.z)}`;
        rec.cellBefore = s.worldBlocks.get(rec.cell) ?? null;
        rec.chestTargeted = !!window.GameMethods.castBuildRay()?.chestTargeted;
      }, { capture: true, once: true });
      window.addEventListener('mousedown', () => {
        const after = call('readCompatMouse');
        rec.pressed = !!(before && after && after.presses.mouse > before.presses.mouse);
        rec.verb = after?.verbs?.mouse ?? null;
      }, { once: true });
    });
    const read = () => page.evaluate(() => {
      const rec = window.__e2eClick, s = window.useGameStore.getState();
      return { ...rec, cellAfter: rec.cell ? (s.worldBlocks.get(rec.cell) ?? null) : null, chestOpen: !!s.showChestInterface,
        active: window.__craftyTest.call('readIntents').active };
    });
    const closeChest = () => page.evaluate(() => {
      const s = window.useGameStore.getState();
      s.setShowChestInterface(false);
      s.setActiveChestCoords(null);
    });

    // PRESENCE: without C the aimed right click on the chest is the chest's.
    await arm();
    await page.mouse.click(640, 400, { button: 'right' });
    const control = await read();
    console.log(`[force-place] control: ${JSON.stringify(control)}`);
    expect(control.chestTargeted, `SETUP: the aimed build ray did not land on the staged chest (${JSON.stringify(control)})`).toBe(true);
    expect({ pressed: control.pressed, verb: control.verb },
      `SETUP: the control right click on a chest was not an interact, so the instrument cannot see the router (${JSON.stringify(control)})`)
      .toEqual({ pressed: true, verb: 'interact' });
    expect(control.chestOpen, `SETUP: the control's interact did not open the chest (${JSON.stringify(control)})`).toBe(true);
    await closeChest();
    await page.evaluate(() => window.__lockStandIn.lock());
    await expect.poll(() => page.evaluate(() => window.__craftyTest.call('readIntents').active), { timeout: 10000 }).toBe(true)
      .catch(() => { throw new Error('SETUP: the input gate did not come back after the control click'); });

    // The subject: C held across the same aimed right click.
    await arm();
    await page.keyboard.down('KeyC');
    await page.mouse.click(640, 400, { button: 'right' });
    await page.keyboard.up('KeyC');
    let forced = await read();
    await expect.poll(async () => { forced = await read(); return forced.cellAfter; }, { timeout: 10000 }).not.toBeNull()
      .catch(() => {});
    console.log(`[force-place] with C held: ${JSON.stringify(forced)}`);
    expect(forced.chestTargeted, `SETUP: the aimed build ray did not land on the staged chest (${JSON.stringify(forced)})`).toBe(true);
    expect({ pressed: forced.pressed, verb: forced.verb }, `held C did not turn the right click on a chest into a placement (${JSON.stringify(forced)})`)
      .toEqual({ pressed: true, verb: 'place' });
    expect(forced.chestOpen, `the click held on C opened the chest as well (${JSON.stringify(forced)})`).toBe(false);
    expect(forced.cellBefore ?? 0, `SETUP: the cell on the chest's face was not air (${JSON.stringify(forced)})`).toBe(0);
    expect(forced.cellAfter ?? 0, `the placement did not fill the cell on the chest's face (${JSON.stringify(forced)})`).not.toBe(0);
  });

  // The first real phone found this one: a chop took a cell out of the trunk, the tree went back to old blocks and its top hung
  // in the air. Real clicks on a real tree, met by the real ray.
  await test.step('clicks on a tree bring all of it down: a stump and its wood are left, and nothing hangs', async () => {
    const tree = await page.evaluate(() => {
      window.__lockStandIn.lock();
      window.useGameStore.setState({ buildingMode: 'single' });
      const body = window.useGameStore.getState().playerRigidBodyRef.current, me = body.translation();
      const trees = window.__craftyTest.call('readTrees').filter((t) => t[3] < 100);
      const [x, y, z] = trees.sort((a, b) => Math.hypot(a[0] - me.x, a[2] - me.z) - Math.hypot(b[0] - me.x, b[2] - me.z))[0] ?? [];
      if (x === undefined) return null;
      // Beside it, on the side the player is on.
      const far = Math.hypot(me.x - x, me.z - z) || 1;
      body.setTranslation({ x: x + (me.x - x) / far * 2.4, y: y + 3, z: z + (me.z - z) / far * 2.4 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      return { x, y, z };
    });
    expect(tree, 'SETUP: no tree stands in the loaded land').not.toBeNull();
    await page.waitForTimeout(2500);
    const look = () => page.evaluate(({ x, y, z }) => {
      const s = window.useGameStore.getState(), cam = window.__threeCamera;
      const aim = (up) => { cam.lookAt(x, y + up, z); cam.updateMatrixWorld(); const h = window.GameMethods.castBuildRay(); return h && { toi: +h.toi.toFixed(2), grown: h.onGrown, at: h.targetCoords }; };
      const it = window.__craftyTest.call('readTrees').find((t) => t[0] === x && t[2] === z);
      return { high: aim(3), trunk: aim(1.2), kind: it?.[3], wood: s.inventory.blocks.wood ?? 0, cut: [...s.worldBlocks].filter(([k, v]) => v === 0 && Math.abs(k.split('_')[0] - x) < 5 && Math.abs(k.split('_')[2] - z) < 5).map(([k]) => k) };
    }, tree);
    const before = await look();
    console.log(`[chop] before: ${JSON.stringify({ tree, ...before })}`);
    expect(before.trunk?.grown, `SETUP: the ray does not meet the trunk (${JSON.stringify(before)})`).toBe(true);
    let after = before;
    for (let blow = 0; blow < 30 && after.kind < 100; blow++) {
      await page.evaluate(({ x, y, z }) => window.addEventListener('mousedown', () => { const cam = window.__threeCamera; cam.lookAt(x, y + 1.2, z); cam.updateMatrixWorld(); }, { capture: true, once: true }), tree);
      await page.mouse.click(640, 400);
      await page.waitForTimeout(500);
      after = await look();
    }
    console.log(`[chop] after: ${JSON.stringify(after)}`);
    expect(after.kind, 'thirty clicks did not fell it').toBeGreaterThanOrEqual(100);
    await expect.poll(async () => { after = await look(); return after.high; }, { timeout: 15000 }).toEqual(before.high?.toi < 4 ? null : before.high)
      .catch(() => {});
    console.log(`[chop] later: ${JSON.stringify(after)}`);
    expect(after.high === null || after.high.toi > (before.high?.toi ?? 0) + 0.5, `something of it still hangs over the stump (${JSON.stringify({ before, after })})`).toBe(true);
    expect(after.wood - before.wood, 'it paid no wood').toBeGreaterThan(2);
    expect(after.cut.length - before.cut.length, 'one cut is one edit in the save').toBe(1);
  });

  await test.step('clicks on a boulder break it: it pays its stone and is gone, and the ground it lay on is whole', async () => {
    const rock = await page.evaluate(() => {
      const body = window.useGameStore.getState().playerRigidBodyRef.current, me = body.translation();
      const [x, y, z, scale] = window.__craftyTest.call('readBoulders').sort((a, b) => Math.hypot(a[0] - me.x, a[2] - me.z) - Math.hypot(b[0] - me.x, b[2] - me.z))[0] ?? [];
      if (x === undefined) return null;
      const far = Math.hypot(me.x - x, me.z - z) || 1;
      body.setTranslation({ x: x + (me.x - x) / far * 2.6, y: y + 3, z: z + (me.z - z) / far * 2.6 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      return { x, y, z, scale };
    });
    expect(rock, 'SETUP: no boulder in the loaded land').not.toBeNull();
    await page.waitForTimeout(2500);
    const look = () => page.evaluate(({ x, y, z, scale }) => {
      const cam = window.__threeCamera; cam.lookAt(x, y + 0.4 * scale, z); cam.updateMatrixWorld();
      return { grown: !!window.GameMethods.castBuildRay()?.onGrown, there: window.__craftyTest.call('readBoulders').some((b) => b[0] === x && b[2] === z), stone: window.useGameStore.getState().inventory.blocks.stone ?? 0 };
    }, rock);
    const before = await look();
    expect(before.grown, `SETUP: the ray does not meet it (${JSON.stringify({ rock, before })})`).toBe(true);
    let after = before;
    for (let blow = 0; blow < 8 && after.there; blow++) {
      await page.evaluate(({ x, y, z, scale }) => window.addEventListener('mousedown', () => { const cam = window.__threeCamera; cam.lookAt(x, y + 0.4 * scale, z); cam.updateMatrixWorld(); }, { capture: true, once: true }), rock);
      await page.mouse.click(640, 400);
      await page.waitForTimeout(500);
      after = await look();
    }
    console.log(`[boulder] ${JSON.stringify({ rock, before, after })}`);
    expect(after.there, 'eight clicks did not break it').toBe(false);
    expect(after.stone - before.stone, 'it paid no stone').toBeGreaterThan(2);
    await expect.poll(async () => (await look()).grown, { message: 'nothing is drawn there, and the ray still meets it', timeout: 10000 }).toBe(false);
  });
});
