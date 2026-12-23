import { test, expect } from './_fixtures.js';
import { bootDev, startPlay } from './_boot.js';
import { DEFAULT_PROFILE, profileSeed, seedStorage } from '../../scripts/visual/_profile.mjs';

// TWO PLAYERS, ONE WORLD, from the invite to the goodbye, over a real WebRTC link between two browser contexts that share
// no storage. .github/workflows/coop.yml runs it twice: on a real GPU, where COOP_SHOTS keeps pictures of the two
// together, and with the link made slow and lossy. The guest's page is the fixture's; the host's is made here.
const SHOTS = process.env.COOP_SHOTS || '';
test.use({ e2eDprCap: SHOTS ? null : 0.5, lean: SHOTS ? false : 'blind' });

const store = (page, fn, arg) => page.evaluate(`(${fn})(window.useGameStore, ${JSON.stringify(arg ?? null)})`);
const hook = (page, name, ...args) => page.evaluate(([n, a]) => window.__craftyTest.call(n, ...a), [name, args]);
const friends = (page) => hook(page, 'readFriends');
/** Put the player's body somewhere, looking along `yaw`. */
const stand = (page, at, yaw) => page.evaluate(([p, y]) => {
  const s = window.useGameStore.getState();
  s.playerRigidBodyRef.current.setTranslation(p, true);
  s.gameCamera.rotation.set(0, y, 0);
}, [at, yaw]);
const body = (page) => page.evaluate(() => { const t = window.useGameStore.getState().playerRigidBodyRef.current.translation(); return { x: t.x, y: t.y, z: t.z }; });
const enter = async (page) => { await startPlay(page); await store(page, (s) => { s.getState().markGameStarted(); }); };
/** Where the time goes between two games: the wire, bytes waiting to leave, and how late a busy page comes to what is due. */
const tellLink = async (host, guest) => {
  for (const [who, p, id] of [['host', host, 1], ['guest', guest, 0]]) {
    const late = await p.evaluate(async () => {
      const lates = [];
      for (let i = 0; i < 30; i++) lates.push(await new Promise((done) => { const t = performance.now(); setTimeout(() => done(Math.round(performance.now() - t - 40)), 40); }));
      return lates.sort((a, b) => a - b);
    });
    console.log(`[coop] ${who}: there and back`, Math.round((await friends(p))[0].rtt), 'ms, on the wire', JSON.stringify(await hook(p, 'readWire', id)), 'the page is late by', late[15], 'ms, at worst', late[29]);
  }
};
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

test('a friend knocks, is let in, and the two play in one world', async ({ page: guest, browser }) => {
  test.setTimeout(420000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const host = await context.newPage();
  await host.addInitScript(seedStorage, profileSeed(DEFAULT_PROFILE));
  if (!SHOTS) await host.addInitScript(() => { window.__craftyE2eDprCap = 0.5; window.__e2eLean = 'blind'; });
  for (const [who, p] of [['host', host], ['guest', guest]]) {
    p.on('console', (m) => { if (m.type() === 'error' || /coop/.test(m.text())) console.log(`[${who}] ${m.text().slice(0, 400)}`); });
    p.on('pageerror', (e) => console.log(`[${who}] pageerror ${e.message} ${(e.stack || '').split('\n').slice(1, 4).join(' ')}`));
  }

  try {
    // The host opens their world from the title and starts to play. Their world has something built in it.
    await bootDev(host);
    await host.getByTestId('title-friends').click();
    await shot(host, '1-friends-panel');
    await host.getByTestId('coop-open').click();
    const code = await host.getByTestId('coop-code').textContent({ timeout: 20000 });
    await shot(host, '2-invite-code');
    await host.getByTestId('coop-panel').getByRole('button', { name: 'Close', exact: true }).click();
    await store(host, (s) => { s.getState().setWorldBlocks(new Map([['2_90_2', 3]])); });
    await enter(host);

    // The friend opens the invite and knocks.
    await guest.goto(`/?join=${code}`);
    await expect(guest.getByTestId('join-screen')).toBeVisible();
    await shot(guest, '3-friend-opens-invite');
    await guest.getByTestId('join-knock').click();
    await expect(guest.getByTestId('join-status')).toBeVisible();
    await expect(host.getByTestId('coop-knock')).toBeVisible({ timeout: 40000 });
    await shot(host, '4-friend-at-the-door');
    await host.keyboard.press('KeyO');

    // The host's world loads for the friend, with the host's blocks, and they step in beside the host.
    await guest.waitForFunction(() => !!window.__craftyTest?.ready?.(), null, { timeout: 60000 });
    expect(await store(guest, (s) => [s.getState().worldSeed, s.getState().worldBlocks.get('2_90_2')])).toEqual([await store(host, (s) => s.getState().worldSeed), 3]);
    await enter(guest);
    await expect.poll(async () => (await friends(host))[0]?.seen, { timeout: 60000 }).toBe(true);
    await expect.poll(async () => (await friends(guest))[0]?.seen, { timeout: 30000 }).toBe(true);
    await expect(host.getByTestId('coop-party')).toContainText(/\w/);
    // They stand still for a minute or two, the last of it before the dragon: whoever cannot fall is still there to be paid.
    for (const p of [host, guest]) await store(p, (s) => { s.setState({ maxHealth: 1e5, playerHealth: 1e5 }); });

    // Where one stands, the other sees them.
    const at = await body(host);
    await stand(host, at, 0);
    await stand(guest, { x: at.x, y: at.y + 0.5, z: at.z - 4 }, Math.PI);
    await expect.poll(async () => {
      const [seen, is] = [(await friends(host))[0], await body(guest)];
      return Math.hypot(seen.x - is.x, seen.z - is.z);
    }, { timeout: 20000 }).toBeLessThan(0.5);
    await tellLink(host, guest);

    // Each builds and digs in the other's sight, the real verb through the real ground.
    const build = (p, dx, type) => p.evaluate(async ([d, t]) => {
      const s = window.useGameStore.getState();
      s.addToInventory(t, 5);
      s.setSelectedBlock(t);
      const V = window.__threeCamera.position.constructor;
      const c = s.playerRigidBodyRef.current.translation();
      const cell = [Math.floor(c.x) + d, Math.floor(c.y) + 6, Math.floor(c.z)];
      await window.GameMethods.terrainVerbs.place({ hitPoint: new V(cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5), normal: { x: 0, y: 1, z: 0 } });
      return [...window.useGameStore.getState().worldBlocks.keys()].at(-1);
    }, [dx, type]);
    for (const [from, to, dx] of [[guest, host, 3], [host, guest, -3]]) {
      const key = await build(from, dx, 'stone');
      await expect.poll(() => store(to, (s, k) => s.getState().worldBlocks.get(k), key), { timeout: 15000 }).toBeGreaterThan(0);
    }

    // The clock is the host's.
    await expect.poll(async () => Math.abs(await store(host, (s) => s.getState().gameTime) - await store(guest, (s) => s.getState().gameTime)), { timeout: 15000 }).toBeLessThan(3);

    // A monster by the two of them is one monster: the friend sees the host's where it is, and what they do to it counts.
    await expect.poll(async () => (await hook(guest, 'readMobs')).filter((m) => m.remote).length, { timeout: 60000 }).toBeGreaterThan(0);
    const shared = (await hook(guest, 'readMobs')).find((m) => m.remote);
    const before = (await hook(host, 'readMobs')).find((m) => m.id === shared.id);
    expect(before, 'the mob the friend sees is one the host runs').toBeTruthy();
    expect(before.remote).toBe(false);
    await guest.evaluate((id) => window.GameMethods.damageMob(id, 5, 'physical', 'player'), shared.id);
    await expect.poll(async () => (await hook(host, 'readMobs')).find((m) => m.id === shared.id)?.health ?? 0, { timeout: 15000 }).toBeLessThan(before.health);

    // They greet each other, for the pictures too.
    await guest.keyboard.press('KeyY');
    await expect(guest.getByTestId('coop-emotes')).toBeVisible();
    await guest.keyboard.press('Digit1');
    await expect.poll(async () => (await friends(host))[0].emote, { timeout: 10000 }).toBe('wave');
    if (SHOTS) {
      await host.waitForTimeout(400);
      await shot(host, '5-host-sees-friend');
      await stand(guest, await body(guest), Math.PI);
      await host.keyboard.press('KeyY');
      await host.keyboard.press('Digit2');
      await guest.waitForTimeout(500);
      await shot(guest, '6-friend-sees-host');
    }

    await tellLink(host, guest);
    // A friendly battle: one asks, the other agrees, the ring rises, and a blow takes battle hearts and no real ones.
    await stand(guest, { x: at.x, y: at.y + 0.5, z: at.z - 4 }, Math.PI);
    await stand(host, at, 0);
    await expect.poll(async () => Math.abs((await friends(host))[0].z - (at.z - 4)), { timeout: 15000 }).toBeLessThan(1);
    await guest.keyboard.press('KeyY');
    await expect(guest.getByTestId('coop-emotes')).toBeVisible();
    await shot(guest, '7-ways-to-greet');
    await guest.keyboard.press('Digit9');
    await expect(host.getByTestId('duel-ask')).toBeVisible({ timeout: 15000 });
    await shot(host, '8-battle-asked');
    await host.keyboard.press('KeyO');
    await expect.poll(() => store(guest, (s) => s.getState().duel?.phase), { timeout: 30000 }).toBe('fight');
    const real = await store(guest, (s) => s.getState().playerHealth);
    await host.evaluate(async ([role, players]) => {
      const { net } = await import(role);
      const { me } = await import(players);
      const p = me();
      net.swing({ x: p.x, y: p.y - 0.6, z: p.z }, { x: 0, y: 0, z: -1 }, 4.5, 1.6, 'heavy');
    }, ['/src/net/role.ts', '/src/net/players.ts']);
    await expect.poll(() => store(guest, (s) => Math.min(...Object.values(s.getState().duel?.hearts ?? { none: 100 }))), { timeout: 15000 }).toBeLessThan(80);
    await shot(host, '9-battle');
    expect(await store(guest, (s) => s.getState().playerHealth)).toBeGreaterThanOrEqual(real);
    await guest.keyboard.press('KeyY');
    await guest.keyboard.press('Digit9');
    await expect.poll(() => store(host, (s) => s.getState().duel?.phase), { timeout: 15000 }).toBe('over');
    await shot(host, '10-battle-won');
    await expect.poll(() => store(host, (s) => s.getState().duel), { timeout: 30000 }).toBe(null);

    // The dragon is one dragon: it comes for whoever is near, the friend sees it where it is, and their blows count.
    const den = await body(host);
    await hook(host, 'spawnDragonAt', [den.x, den.y + 6, den.z - 14], { phase: 1 });
    await expect.poll(async () => !!(await hook(guest, 'readDragon'))?.active, { timeout: 60000 }).toBe(true);
    await expect.poll(async () => {
      const [a, b] = [await hook(host, 'readDragon'), await hook(guest, 'readDragon')];
      return Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z);
    }, { timeout: 20000 }).toBeLessThan(4);
    const whole = await store(host, (s) => s.getState().bossHealth);
    await guest.evaluate(() => window.useGameStore.getState().damageBoss(40, 'player'));
    await expect.poll(() => store(host, (s) => s.getState().bossHealth), { timeout: 15000 }).toBeLessThan(whole);
    await expect.poll(async () => (await store(guest, (s) => s.getState().bossHealth)) - (await store(host, (s) => s.getState().bossHealth)), { timeout: 15000 }).toBe(0);
    if (SHOTS) {
      await stand(guest, { x: den.x + 3, y: den.y + 1, z: den.z - 4 }, 0.3);
      await stand(host, { x: den.x - 1, y: den.y + 1, z: den.z + 5 }, 0);
      await host.waitForTimeout(700);
      await shot(host, '11-dragon-with-friend');
    }
    const paid = await store(guest, (s) => s.getState().totalXP);
    // Blow after blow until it falls: the host takes no blow of more than 5000 from a friend, and a dragon outlives one.
    await expect.poll(() => store(guest, (s) => { s.getState().damageBoss(5000, 'player'); return s.getState().bossActive; }), { timeout: 20000 }).toBe(false);
    await expect.poll(() => store(guest, (s) => s.getState().totalXP), { timeout: 20000 }).toBeGreaterThan(paid);
    expect(await store(guest, (s) => [s.getState().bossActive, s.getState().bossTier])).toEqual([false, await store(host, (s) => s.getState().bossTier)]);

    // The host closes the world: the friend is told, their character is saved at home, and home is where the button goes.
    await store(guest, (s) => { s.getState().addCoins(77); });
    await context.close();
    await expect(guest.getByTestId('coop-ended')).toBeVisible({ timeout: 30000 });
    await shot(guest, '12-visit-over');
    const coins = await store(guest, (s) => s.getState().coins);
    await guest.getByTestId('coop-home').click();
    await guest.waitForFunction(() => location.search === '' && !!window.__craftyTest?.ready?.(), null, { timeout: 60000 });
    const own = await store(guest, (s) => [s.getState().coins, s.getState().worldBlocks.get('2_90_2') ?? null]);
    expect(own).toEqual([coins, null]);
  } catch (e) {
    // The two games' own words on it: a run far away leaves nothing else to go by.
    const tell = (s) => { const g = s.getState(); return JSON.stringify({ health: g.playerHealth, alive: g.isAlive, active: g.inputActive, time: g.gameTime, night: g.nightCount, siege: g.siege, boss: g.bossActive, duel: g.duel, tab: document.visibilityState, says: document.body.innerText.replace(/\s+/g, ' ').slice(-600) }); };
    await tellLink(host, guest).catch(() => {});
    for (const [who, p] of [['host', host], ['guest', guest]]) console.log(`[${who}]`, await store(p, tell).catch(String), JSON.stringify(await friends(p).catch(String)));
    throw e;
  } finally {
    await context.close().catch(() => {});
  }
});
