import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// THE QUEST SPINE, IN THE BOOTED GAME (W3-A quest spine).
//
// src/night/questSpine.test.js holds the rules and tests/gates/quest-spine-gates.test.jsx drives the runner against the
// real store. This drives the running game with real G presses: beside Old Pike the first G shows the gate beat's offer
// card and the second takes it, and the tracker leads with its objective; with the story at the Forge beat, a G beside
// Bram opens his trading and shows no beat, and a G beside Mara shows her offer instead of opening the Forge.
//
// The body is pinned 1.5 m south of the villager's LIVE position every 50 ms (villagers walk a small circle by day), so
// the talk reads the villager it means whatever a CI frame lasts.
//
// Mutation-Proof (e2e, owed to CI's run of this spec):
//   Q-e1 src/input/talk.js     spineTalk never called                   -> "the first G showed no offer card"
//   Q-e2 src/night/night.js    spineTalk not published                  -> "the night chunk never published the spine"
//   Q-e3 src/night/questSpine.js giver check dropped                    -> "Bram's G showed a beat"
//   Q-e0 a comment edit (identity)                                      -> must SURVIVE

/** In the page: pin the body beside the living villager of `role`, clear hostiles; true when found. */
function pinBeside(role) {
  const store = window.useGameStore;
  const call = (n, ...a) => window.__craftyTest.call(n, ...a);
  const who = () => call('readMobs').find((e) => e.role === role && e.health > 0);
  if (!who()) return false;
  for (const m of call('readMobs')) if (m.health > 0 && !m.passive && m.type !== 'villager' && !m.role) window.GameMethods.damageMob(m.id, 99999, 'physical', 'ally');
  window.__pinStop?.();
  const rb = store.getState().playerRigidBodyRef.current;
  const tick = () => {
    const v = who();
    if (!v) return;
    const ground = store.getState().getMobGroundLevel?.(v.x, v.z + 1.5);
    rb.setTranslation({ x: v.x, y: (Number.isFinite(ground) ? ground : v.y) + 1.2, z: v.z + 1.5 }, true);
    rb.setLinvel?.({ x: 0, y: 0, z: 0 }, true);
    store.setState({ isAlive: true, playerHealth: store.getState().maxHealth });
  };
  const id = setInterval(tick, 50);
  window.__pinStop = () => clearInterval(id);
  tick();
  return true;
}

const read = (page) => page.evaluate(() => {
  const s = window.useGameStore.getState();
  return { spine: s.questSpine, card: s.spineCard, forge: !!s.showForge, trade: !!s.showTradingInterface,
    cardOn: !!document.querySelector('[data-testid="spine-card"]'),
    objective: !!document.querySelector('[data-testid="spine-objective"]') };
});

/** Pin beside `role`, let the camera follow, and press a real G; resolves once `done(state)` holds or 10 s pass. */
async function talkTo(page, role, done) {
  const found = await page.evaluate(pinBeside, role);
  expect(found, `SETUP: no living villager with role ${role}`).toBe(true);
  await page.waitForTimeout(1500);
  await page.keyboard.press('g');
  let r = await read(page);
  for (let i = 0; i < 40 && !done(r); i++) { await page.waitForTimeout(250); r = await read(page); }
  return r;
}

test.describe('quest spine', () => {
  test.setTimeout(180000);

  test.beforeEach(async ({ page }) => {
    await bootDev(page);
    await startPlayActive(page);
    await page.waitForFunction(() => {
      const s = window.useGameStore?.getState();
      return s?.playerRigidBodyRef?.current && window.GameMethods?.damageMob && window.__craftyTest
        && window.__craftyTest.call('readMobs').some((e) => e.role === 'guide' && e.health > 0);
    }, null, { timeout: 90000 }).catch((e) => { throw new Error(`SETUP: the player body or Old Pike never came up — ${e.message}`); });
    await page.evaluate(() => window.useGameStore.getState().setTimeOfDay?.(0.5));
    await page.waitForFunction(() => typeof window.useGameStore.getState().spineTalk === 'function', null, { timeout: 90000 })
      .catch((e) => { throw new Error(`the night chunk never published the spine — ${e.message}`); });
  });
  test.afterEach(async ({ page }) => { await page.evaluate(() => window.__pinStop?.()).catch(() => {}); });

  test('beside Old Pike, a real G offers the gate beat and a second G takes it', async ({ page }) => {
    await page.evaluate(() => window.useGameStore.setState({ questSpine: { index: 0, accepted: false, done: false }, spineCard: null }));
    const first = await talkTo(page, 'guide', (r) => r.card);
    expect(first.card?.mode, 'the first G showed no offer card').toBe('offer');
    expect(first.card?.index).toBe(0);
    expect(first.cardOn, 'the offer card is not on screen').toBe(true);
    expect(first.spine.accepted, 'one G took the beat unseen').toBe(false);
    await page.keyboard.press('g');
    let r = await read(page);
    for (let i = 0; i < 40 && !r.spine?.accepted; i++) { await page.waitForTimeout(250); r = await read(page); }
    expect(r.spine?.accepted, 'the second G did not take the gate beat').toBe(true);
    expect(r.card?.mode).toBe('taken');
    expect(r.objective, 'the tracker does not lead with the beat\'s objective').toBe(true);
  });

  test('at the Forge beat, Bram trades and shows no beat, and Mara offers it', async ({ page }) => {
    await page.evaluate(() => window.useGameStore.setState({ questSpine: { index: 1, accepted: false, done: false }, spineCard: null }));
    const bram = await talkTo(page, 'merchant', (r) => r.trade);
    expect(bram.trade, 'G beside Bram opened no trading').toBe(true);
    expect(bram.card, "Bram's G showed a beat").toBe(null);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.useGameStore.getState().setShowTradingInterface?.(false));
    const mara = await talkTo(page, 'smith', (r) => r.card);
    expect(mara.card?.mode, "Mara's G showed no offer").toBe('offer');
    expect(mara.card?.index).toBe(1);
    expect(mara.forge, 'the offer opened the Forge too').toBe(false);
  });
});
