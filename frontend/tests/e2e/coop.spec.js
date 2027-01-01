import { test, expect, equip } from './_fixtures.js';
import { bootDev, startPlay } from './_boot.js';
import { DEFAULT_PROFILE, profileSeed, seedStorage } from '../../scripts/visual/_profile.mjs';

// TWO PLAYERS, ONE WORLD, from the invite to the goodbye, over a real WebRTC link between two browser contexts that share
// no storage. .github/workflows/coop.yml runs it twice: on a real GPU, where COOP_SHOTS keeps pictures of the two
// together, and with the link made slow and lossy. The guest's page is the fixture's, the size of a phone in the hand; the
// host's is made here.
const SHOTS = process.env.COOP_SHOTS || '';
test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
test.use({ e2eDprCap: SHOTS ? null : 0.5, lean: SHOTS ? false : 'blind' });

const store = (page, fn, arg) => page.evaluate(`(${fn})(window.useGameStore, ${JSON.stringify(arg ?? null)})`);
const hook = (page, name, ...args) => page.evaluate(([n, a]) => window.__craftyTest.call(n, ...a), [name, args]);
const friends = (page) => hook(page, 'readFriends');
/** Put the player's body somewhere, looking along `yaw`, and wait until two frames were drawn so: what is cast goes the way the
 *  hero looked in the last frame (powers/eye.ts), and a machine that draws two games is slow to the next. */
const stand = (page, at, yaw) => page.evaluate(([p, y]) => {
  const s = window.useGameStore.getState();
  s.playerRigidBodyRef.current.setTranslation(p, true);
  s.gameCamera.rotation.set(0, y, 0);
  return new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); });
}, [at, yaw]);
const body = (page) => page.evaluate(() => { const t = window.useGameStore.getState().playerRigidBodyRef.current.translation(); return { x: t.x, y: t.y, z: t.z }; });
const enter = async (page) => { await startPlay(page); if (SHOTS) await page.evaluate(() => window.__craftyTest.call('setQualityTier', 'high')); await store(page, (s) => { s.getState().markGameStarted(); }); };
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
/** What of a friend's powers this page has shown since it was first asked, kind by kind, and what it shows now. */
const watchStage = (page) => page.evaluate(() => {
  const most = window.__stage = {};
  setInterval(() => { for (const [k, v] of Object.entries(window.__craftyTest.call('readStage'))) most[k] = Math.max(most[k] ?? 0, v.length); }, 25);
});
const shown = (page) => page.evaluate(() => window.__stage);
/** Cast element `n`: its quick spell, or with `ms` its great one, held so long. */
const cast = async (page, n, ms = 0) => {
  await page.evaluate((k) => { window.useGameStore.setState({ mana: 100 }); window.GameMethods.powers.press(k); }, n);
  if (ms) await page.waitForTimeout(ms);
  await page.evaluate((k) => window.GameMethods.powers.release(k), n);
};
/** Another tab comes in front of this one, as far as the game can tell: it is not drawn, and it is told so. Or this one is back. */
const away = (page, on) => page.evaluate((hide) => {
  if (hide) {
    const due = window.__due = [];
    window.__raf = window.requestAnimationFrame;
    window.requestAnimationFrame = (fn) => due.push(fn);
    for (const [k, v] of [['visibilityState', 'hidden'], ['hidden', true]]) Object.defineProperty(document, k, { configurable: true, get: () => v });
  } else {
    window.requestAnimationFrame = window.__raf;
    delete document.visibilityState; delete document.hidden;
    for (const fn of window.__due) requestAnimationFrame(fn);
  }
  document.dispatchEvent(new Event('visibilitychange'));
}, on);
/** The two go to a place of the land, and are held there until its ground has been built under both. */
const go = async (places) => {
  for (let i = 0, still = 0; i < 120 && still < 6; i++) {
    let fell = false;
    for (const [p, at, yaw] of places) { const b = await body(p); if (Math.hypot(b.x - at.x, b.z - at.z) > 2 || Math.abs(b.y - at.y) > 1.6) { fell = true; await stand(p, { ...at, y: at.y + 1 }, yaw); } }
    still = fell ? 0 : still + 1;
    await places[0][0].waitForTimeout(250);
  }
};
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

test('a friend knocks, is let in, and the two play in one world', async ({ page: guest, browser }) => {
  test.setTimeout(900000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  const host = await context.newPage();
  await equip(host);
  await host.addInitScript(seedStorage, profileSeed(DEFAULT_PROFILE));
  if (!SHOTS) await host.addInitScript(() => { window.__craftyE2eDprCap = 0.5; window.__e2eLean = 'blind'; });
  for (const [who, p] of [['host', host], ['guest', guest]]) {
    p.on('console', (m) => { if (m.type() === 'error' || /coop/.test(m.text())) console.log(`[${who}] ${m.text().slice(0, 400)}`); });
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
    // The way in is on the screen of a phone on its side, with the browser's own bars open too.
    for (const height of [330, 390]) {
      await guest.setViewportSize({ width: 844, height });
      await expect(guest.getByTestId('join-knock')).toBeInViewport({ ratio: 1 });
    }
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
    const canBeHurt = async () => (await hook(guest, 'readMobs')).find((m) => m.remote && m.type !== 'villager'); // nobody can hurt a settler
    await expect.poll(async () => !!await canBeHurt(), { timeout: 60000 }).toBe(true);
    const shared = await canBeHurt();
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

    // What the host casts, the friend sees as the host does: a quick spell in flight, fire that lies on the ground, the ice wall
    // where it stands, the sky that comes down, and the giant they become.
    await store(host, (s) => { const g = s.getState(); s.setState({ level: 12, maxMana: 100, mana: 100, runeBook: { ...g.runeBook, open: ['fire', 'frost', 'storm', 'void'], won: ['dragon', 'giant'], heart: 'giant' } }); });
    // They cast away from the Hearth, whose stones stop a spell before anybody has seen it fly.
    await stand(host, at, Math.PI);
    await stand(guest, { x: at.x + 5, y: at.y + 0.5, z: at.z - 1 }, 2.3);
    await watchStage(guest);
    const mid = async (name, ms) => { if (SHOTS) { await guest.waitForTimeout(ms); await shot(guest, name); } };
    await cast(host, 0);
    await expect.poll(async () => (await shown(guest)).flights, { timeout: 15000 }).toBeGreaterThan(0);
    await cast(host, 1, 1100);
    // It rises spike by spike, and the friend has each a moment later.
    await expect.poll(async () => {
      const mine = (await hook(host, 'readStage', true)).spikes, theirs = (await hook(guest, 'readStage')).spikes;
      return mine.length > 3 ? Math.max(...mine.map((a) => Math.min(9, ...theirs.map((b) => Math.hypot(a.x - b.x, a.z - b.z))))) : 9;
    }, { timeout: 8000, intervals: [100], message: 'metres off the friend sees an ice spike' }).toBeLessThan(0.3);
    await mid('p1-friend-sees-ice-wall', 500);
    for (const [n, name] of [[0, 'p2-friend-sees-great-fire'], [2, 'p3-friend-sees-great-storm'], [3, 'p4-friend-sees-great-void']]) {
      await host.waitForTimeout(900);
      const seen = guest.evaluate(() => new Promise((done) => { const t = setInterval(() => { const w = window.__craftyTest.call('readStage').worn[0]; if (w?.[0]) { clearInterval(t); done(w[0]); } }, 20); setTimeout(() => { clearInterval(t); done(null); }, 12000); }));
      await cast(host, n, 1300);
      expect(await seen, 'what the friend sees in the host\'s hand').toBe(['fire', 'frost', 'storm', 'void'][n]);
      await mid(name, 250);
    }
    await store(host, (s) => { s.setState({ ember: 100 }); });
    expect(await host.evaluate(() => window.GameMethods.powers.awaken()), 'the Heart did not wake').toBe(true);
    await expect.poll(async () => (await friends(guest))[0].body, { timeout: 15000 }).toBe('giant');
    await mid('p5-friend-sees-giant-heart', 1500);
    console.log('[coop] what the friend was shown of the host\'s powers:', JSON.stringify(await shown(guest)), JSON.stringify(await hook(guest, 'readWire', 0)));
    await host.evaluate(() => window.GameMethods.powers.rest());
    await expect.poll(async () => (await friends(guest))[0].body, { timeout: 15000 }).toBe(null);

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
    const swing = (kind) => host.evaluate(async ([role, players, k]) => {
      const { net } = await import(role);
      const { me } = await import(players);
      const p = me();
      net.swing({ x: p.x, y: p.y - 0.6, z: p.z }, { x: 0, y: 0, z: -1 }, 4.5, 1.6, k);
    }, ['/src/net/role.ts', '/src/net/players.ts', kind]);
    await swing('heavy');
    const hearts = () => store(guest, (s) => { const d = s.getState().duel; return d?.hearts ? Math.min(...Object.values(d.hearts)) : 100; });
    await expect.poll(hearts, { timeout: 15000 }).toBeLessThan(80);
    await shot(host, '9-battle');
    // The friend raises their guard: the next blow of a string leaves a quarter of itself.
    // The heavy blow threw them back, out of reach: on their feet again, they come up to the host.
    await guest.waitForTimeout(400);
    await expect.poll(async () => (await hook(guest, 'readFight')).reaction, { timeout: 15000 }).toBe('');
    await guest.waitForTimeout(600);
    await stand(guest, { x: at.x, y: at.y + 0.5, z: at.z - 3 }, Math.PI);
    await expect.poll(async () => Math.abs((await friends(host))[0].z - (at.z - 3)), { timeout: 15000 }).toBeLessThan(0.6);
    await guest.keyboard.down('KeyE');
    await expect.poll(async () => (await friends(host))[0].guard, { timeout: 15000 }).toBe(1);
    const held = await hearts();
    await swing('light');
    await expect.poll(hearts, { timeout: 15000 }).toBeLessThan(held);
    expect(held - await hearts(), 'what a light blow took through the guard').toBeLessThan(3);
    await shot(host, '9b-battle-guard');
    await guest.keyboard.up('KeyE');
    expect(await store(guest, (s) => s.getState().playerHealth)).toBeGreaterThanOrEqual(real);
    await guest.keyboard.press('KeyY');
    await guest.keyboard.press('Digit9');
    await expect.poll(() => store(host, (s) => s.getState().duel?.phase), { timeout: 15000 }).toBe('over');
    await shot(host, '10-battle-won');
    await expect.poll(() => store(host, (s) => s.getState().duel), { timeout: 30000 }).toBe(null);

    // Whoever falls in earnest is helped up where they lie, by the key the prompt names.
    await stand(guest, { x: at.x, y: at.y + 0.5, z: at.z - 2 }, Math.PI);
    await expect.poll(async () => Math.abs((await friends(host))[0].z - (at.z - 2)), { timeout: 15000 }).toBeLessThan(0.6);
    await store(guest, (s) => { s.setState({ isPlayerInvincible: () => false, _spawnTime: 0 }); s.getState().damagePlayer(1e9, 'a wolf'); });
    await expect(guest.getByTestId('death-lie')).toBeVisible({ timeout: 10000 });
    await expect(host.getByTestId('act-prompt')).toHaveAttribute('data-act', 'lift', { timeout: 15000 });
    await host.waitForTimeout(SHOTS ? 3000 : 0);
    await shot(host, '10b-friend-fell');
    await shot(guest, '10c-lying-there');
    await guest.getByTestId('death-lie').tap(); // the guest is a phone, whatever keys were pressed on it above
    const lay = await body(guest);
    await host.keyboard.press('KeyG');
    await expect(guest.getByTestId('death-screen')).toHaveCount(0, { timeout: 15000 });
    const up = await body(guest), life = await store(guest, (s) => s.getState().playerHealth / s.getState().maxHealth);
    expect([Math.hypot(up.x - lay.x, up.z - lay.z) < 1, life > 0.35 && life < 1], 'they stand where they lay, hurt').toEqual([true, true]);
    expect(await guest.evaluate(() => !!document.querySelector('[data-testid="resume-overlay"]')), 'the one who is up has to press something first').toBe(false);
    await expect.poll(async () => (await friends(host))[0].alive, { timeout: 15000 }).toBe(true);
    await shot(host, '10d-up-again');

    // On the other's shoulders: the friend goes where the one below goes, and comes down where they are thrown.
    await stand(host, at, 0);
    await stand(guest, { x: at.x, y: at.y + 0.5, z: at.z - 1.6 }, 0);
    await expect.poll(async () => Math.abs((await friends(host))[0].z - (at.z - 1.6)), { timeout: 15000 }).toBeLessThan(0.5);
    await expect.poll(() => host.evaluate(() => window.GameMethods.shoulders.full() || (window.GameMethods.shoulders.use(), false)), { timeout: 15000, intervals: [1000] }).toBe(true);
    const over = async () => { const [a, b] = [await body(host), await body(guest)]; return [Math.hypot(a.x - b.x, a.z - b.z) < 0.4, b.y - a.y > 0.6]; };
    await expect.poll(over, { timeout: 15000 }).toEqual([true, true]);
    if (SHOTS) { await host.waitForTimeout(600); await shot(host, '10e-on-the-shoulders'); await shot(guest, '10f-from-up-there'); }
    await host.keyboard.down('KeyS');
    await expect.poll(async () => (await body(host)).z - at.z, { timeout: 20000 }).toBeGreaterThan(1);
    await host.keyboard.up('KeyS');
    await expect.poll(over, { timeout: 15000 }).toEqual([true, true]);
    const from = await body(guest);
    await host.evaluate(() => window.GameMethods.shoulders.throws());
    await expect.poll(async () => { const b = await body(guest); return Math.hypot(b.x - from.x, b.z - from.z); }, { timeout: 15000 }).toBeGreaterThan(4);
    await expect.poll(() => store(host, (s) => s.getState().carries), { timeout: 15000 }).toBe(null);
    await expect.poll(async () => (await friends(host))[0].grounded, { timeout: 15000 }).toBe(true);

    // The dragon is one dragon: it comes for whoever is near, the friend sees it where it is, and their blows count.
    // (What came before counted their lives anew; on a slow line the dragon has the time to end a young hero's, and who has fallen sees none.)
    for (const p of [host, guest]) await store(p, (s) => { s.setState({ maxHealth: 1e5, playerHealth: 1e5 }); });
    const den = await body(host);
    await hook(host, 'spawnDragonAt', [den.x, den.y + 6, den.z - 14], { phase: 1 });
    await expect.poll(async () => !!(await hook(guest, 'readDragon'))?.active, { timeout: 60000 }).toBe(true);
    await expect.poll(async () => {
      const [a, b] = [await hook(host, 'readDragon'), await hook(guest, 'readDragon')];
      return Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z);
    }, { timeout: 20000 }).toBeLessThan(4);
    // It flies on while the host, whose browser flies it, looks at another tab.
    await away(host, true);
    await expect.poll(async () => (await friends(guest))[0].away, { timeout: 15000 }).toBe(true);
    let flown = 0, was = (await hook(guest, 'readDragon')).position;
    let looks = 0;
    for (; looks < 80 && flown < 6; looks++) {
      await guest.waitForTimeout(250);
      const is = (await hook(guest, 'readDragon')).position;
      flown += Math.hypot(is.x - was.x, is.y - was.y, is.z - was.z);
      was = is;
    }
    await away(host, false);
    console.log('[coop] with the host at another tab, the dragon flew', flown.toFixed(1), 'm in', looks / 4, 's');
    expect(flown, 'metres the dragon flew with the host away').toBeGreaterThan(4);
    await expect.poll(async () => (await friends(guest))[0].away, { timeout: 15000 }).toBe(false);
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

    // Night falls for both, and what it brings is there for both.
    await hook(host, 'setTimeOfDay', 0.8);
    await expect.poll(() => store(guest, (s) => s.getState().isDay), { timeout: 20000 }).toBe(false);
    await expect.poll(async () => {
      const [a, b] = [await hook(host, 'readMobs'), await hook(guest, 'readMobs')];
      return a.filter((m) => !m.passive && b.some((n) => n.id === m.id && n.remote !== m.remote)).length;
    }, { timeout: 90000 }).toBeGreaterThan(0);
    await shot(guest, '13-night-together');
    await hook(host, 'setTimeOfDay', 0.5);

    // A mission: the pup's hounds come once, to both, and fall to the friend; the story moves for both.
    const mission = (p, fn, id, arg) => p.evaluate(`(${fn})(window.__craftyTest.call('missions')[${JSON.stringify(id)}], ${JSON.stringify(arg ?? null)})`);
    await store(host, (s) => { s.setState({ missions: { ...s.getState().missions, pup: { heard: true, seen: true, way: 99, found: true } } }); });
    const lair = await mission(host, (m) => { const q = m.site().points.at(-1); return { x: q.x, y: m.site().ground(q.x, q.z), z: q.z }; }, 'pup');
    await go([[guest, { ...lair, y: lair.y + 0.9 }, 0], [host, { x: lair.x + 3, y: lair.y + 0.9, z: lair.z + 3 }, 0.7]]);
    const hounds = async (p) => (await hook(p, 'readMobs')).filter((m) => m.mission === 'pup');
    await expect.poll(async () => (await hounds(guest)).length, { timeout: 60000 }).toBe(3);
    expect((await hounds(host)).length).toBe(3);
    await shot(host, '14-mission-together');
    await expect.poll(async () => { for (const h of await hounds(guest)) await guest.evaluate((id) => window.GameMethods.damageMob(id, 60, 'physical', 'player'), h.id); return store(host, (s) => !!s.getState().missions.pup.pack); }, { timeout: 60000 }).toBe(true);
    await expect.poll(() => store(guest, (s) => !!s.getState().missions.pup.pack), { timeout: 15000 }).toBe(true);

    // The giant, last in the story, the dragon being slain: the friend wakes it, it rises for both, and both break its crystal.
    await store(host, (s) => { s.setState({ missions: { ...s.getState().missions, ...Object.fromEntries(['bell', 'mirror', 'pup', 'tower'].map((id) => [id, { done: true }])), maps: { m1: true, m2: true, m3: true, done: true }, giant: { heard: true, seen: true } } }); });
    const chest = await mission(guest, (m) => { const q = m.bodyWorld(m.chestAt()); return { x: q.x, y: q.y, z: q.z }; }, 'giant');
    await go([[guest, { ...chest, y: chest.y + 0.9 }, 0]]);
    await expect.poll(async () => { await guest.evaluate(() => window.GameMethods.mission.use()); return store(host, (s) => s.getState().giantFight?.act ?? null); }, { timeout: 60000 }).not.toBe(null);
    await expect.poll(() => store(guest, (s) => !!s.getState().giantFight), { timeout: 15000 }).toBe(true);
    const strike = (p) => mission(p, (m) => {
      const c = m.target?.();
      if (!c) return false;
      const at = m.bodyWorld({ x: c.x * 0.4, y: c.y + 0.9, z: c.z * 0.4 }), to = m.bodyWorld({ ...c, y: c.y + 1.4 }), eye = { x: at.x, y: at.y + 1, z: at.z }, d = Math.hypot(to.x - eye.x, to.y - eye.y, to.z - eye.z);
      window.useGameStore.getState().playerRigidBodyRef.current.setTranslation(at, true);
      return m.swing(eye, { x: (to.x - eye.x) / d, y: (to.y - eye.y) / d, z: (to.z - eye.z) / d }, true);
    }, 'giant');
    await expect.poll(async () => { await strike(guest); await strike(host); return store(host, (s) => s.getState().missions.giant.broken ?? 0); }, { timeout: 90000 }).toBeGreaterThan(0);
    await expect.poll(() => store(guest, (s) => s.getState().missions.giant.broken ?? 0), { timeout: 15000 }).toBeGreaterThan(0);
    const acts = await Promise.all([host, guest].map((p) => store(p, (s) => s.getState().giantFight)));
    console.log('[coop] the giant, on the two pages:', acts.map((f) => f && `${f.act} ${f.n} crystal ${f.crystal}`));
    if (SHOTS) {
      const far = await mission(host, (m) => m.middle(), 'giant');
      for (let i = 0; i < 6; i++) { await stand(guest, { x: far.x + 4, y: chest.y + 1.5, z: far.z + 34 }, 0); await guest.waitForTimeout(120); }
      await shot(guest, '15-giant-together');
    }

    // The host's page goes, closed or only loading again: the friend waits at the door with the way home on the screen, and brings home what they had.
    const coins = await store(guest, (s) => { s.getState().addCoins(77); return s.getState().coins; });
    await context.close();
    // A page that is killed says nothing. Whether it is only busy the friend's page cannot tell, and it waits as long as src/net/link.ts BUSY_MS lets it.
    await expect(guest.getByTestId('join-status')).toContainText('went away for a moment', { timeout: 65000 });
    await shot(guest, '12-visit-over');
    await guest.getByRole('button', { name: 'Go back to my world' }).click();
    await guest.waitForFunction(() => location.search === '' && !!window.__craftyTest?.ready?.(), null, { timeout: 60000 });
    const own = await store(guest, (s) => [s.getState().coins, s.getState().worldBlocks.get('2_90_2') ?? null]);
    expect(own[0], 'coins at home, of those they had when the host went').toBeGreaterThanOrEqual(coins);
    expect(own[1], "the host's block in the friend's own world").toBe(null);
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
