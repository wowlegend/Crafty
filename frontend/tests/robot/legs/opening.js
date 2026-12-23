// The first minutes: the title, the first fight (night/firstFight.js), Old Pike's first errand, the Forge and the first night.
import { byId } from '../page/hands.js';
import { WATCHTOWER } from '../../../src/world/hubLayout.js';

const HEARTH = { x: 2.4, z: 2.4 };
const CRATE = 'Weapon Crate'; // game/crates.ts

export const title = {
  name: 'title', does: 'the title shows, and its first line starts the game', limit: 60,
  async play(p, { S, body }) {
    await p.show('title-screen');
    await p.tap(byId('title-continue') ? 'title-continue' : 'title-start');
    await p.play();
    await p.until(() => S().gameStarted && body(), 5, 'the game to begin');
    await p.show('stat-health');
    await p.show('hud-compass');
    if (byId('title-screen')) await p.until(() => !byId('title-screen'), 4, 'the title to leave');
  },
};

export const firstFight = {
  name: 'first fight', does: 'one husk, the Hearth lights, the pack, the brute, and the crate it drops', limit: 150,
  async play(p, { S, eyes }) {
    if (S().hearthLit !== false) p.fail('a new player should find the Hearth cold');
    await p.until(() => p && eyes().mobs.entities.some((e) => e.isAggro), 15, 'the first husk to come');
    await p.fight({ m: 30, limit: 60, done: () => S().hearthLit === true });
    await p.until(() => S().hearthLit === true, 10, 'the Hearth to light when the husk falls');
    // The pack, then the brute, then the crate it leaves.
    for (let i = 0; i < 12 && S().crates.opened === 0; i++) {
      await p.fight({ m: 40, limit: 40, home: HEARTH, leash: 40, done: () => !!byId('crate-open') || [...eyes().loot.entities].some((e) => e.item === CRATE) });
      if (byId('crate-open')) {
        await p.tap('crate-open');
        await p.show('crate-won', 15);
        await p.seconds(1);
        await closePanels(p, S);
        break;
      }
      const box = [...eyes().loot.entities].find((e) => e.item === CRATE);
      if (box) await p.walk(() => ([...eyes().loot.entities].includes(box) ? box.position : S().playerPosition), { within: 0.5, limit: 40, what: 'the crate' });
      await p.seconds(1);
    }
    if (S().crates.opened < 1) p.fail('the first fight ended with no crate opened');
    await p.play();
  },
};

/** Close whatever is open the way a player does, and take the controls back. */
export async function closePanels(p, S) {
  const open = () => Object.keys(S()).some((k) => /^show[A-Z]/.test(k) && S()[k] === true);
  for (let i = 0; i < 4 && open(); i++) {
    if (p.hands.kind === 'keys') p.hands.key('Escape');
    else {
      const x = [...document.querySelectorAll('[role="dialog"] button, [data-testid$="-close"]')].find((b) => /close|关闭/i.test(b.getAttribute('aria-label') ?? '') || /-close$/.test(b.dataset.testid ?? ''));
      if (!x) p.fail('an open panel has no close button');
      p.hands.tap(x, 'the close button');
    }
    await p.seconds(0.6);
  }
  if (open()) p.fail('a panel would not close');
  await p.play();
}

export const firstErrand = {
  name: 'first errand', does: 'Old Pike asks for one kill, it is made, and he pays', limit: 120,
  async play(p, { S, foes, eyes, body, far }) {
    const coins = S().coins;
    await p.talkTo('guide', () => S().questSpine?.accepted || S().questSpine?.index > 0, 'being given the first errand');
    for (let i = 0; i < 8 && !(S().questSpine.done || S().questSpine.index > 0); i++) {
      const near = foes(200, 40)[0];
      if (!near) { await p.seconds(5); continue; }
      if (near.d > 12) await p.walk(() => near.at, { within: 8, limit: 120, what: `a ${near.e.type}`, reach: 12 });
      await p.fight({ m: 20 });
    }
    if (!S().questSpine.done && S().questSpine.index === 0) p.fail('nothing to slay for the first errand');
    await p.talkTo('guide', () => S().questSpine.index > 0, 'handing the first errand in');
    if (!(S().coins > coins)) p.fail('the first errand paid nothing');
    return { level: S().level, coins: S().coins, at: far(body(), HEARTH).toFixed(0), left: eyes().mobs.size };
  },
};

export const mineAndForge = {
  name: 'mine and forge', does: 'stone is dug, a block is placed and taken back, and Mara makes something of it', limit: 150,
  async play(p, { S, body, count }) {
    await p.talkTo('smith', () => S().questSpine?.accepted || S().questSpine?.index > 1 || S().showForge, 'the second errand');
    await closePanels(p, S);
    // Off the Hearth's own stone, on the open slope: down through the grass to the stone under it.
    await p.walk({ x: 26, z: -4 }, { limit: 60, what: 'the slope by the forge' });
    const spot = body();
    let dug = 0;
    for (let i = 0; i < 60 && count('stone') < 12; i++) {
      const b = body();
      const a = (i % 6) * (Math.PI / 3);
      if (await p.dig({ x: b.x + Math.cos(a) * 1.1, y: b.feet - 0.3, z: b.z + Math.sin(a) * 1.1 })) dug += 1;
      if (i % 6 === 5) await p.dig({ x: b.x + 0.05, y: b.feet - 0.5, z: b.z + 0.05 });
    }
    if (count('stone') < 8) p.fail(`dug ${dug} blocks and found ${count('stone')} stone`);
    // Out of the hole, as anyone climbs: jump at its side.
    await p.walk({ x: spot.x - 6, z: spot.z }, { limit: 40, what: 'the way out of my own hole' });
    // A block placed in front, and mined again.
    const slot = [...document.querySelectorAll('[data-hotbar-block]')].find((b) => /stone/i.test(b.dataset.hotbarBlock ?? '') && !/cobble/i.test(b.dataset.hotbarBlock ?? ''));
    S().selectedBlock !== 'stone' && slot && (p.hands.kind === 'touch' ? p.hands.tap(slot, 'the stone in the hotbar') : await wheelTo(p, S, 'stone'));
    const b = body(), had = count(S().selectedBlock), blocks = S().worldBlocks.size;
    const at = { x: b.x - 2.2, y: b.feet, z: b.z };
    if (!(await p.put(at))) p.fail(`placing ${S().selectedBlock} on open ground did nothing`);
    if (count(S().selectedBlock) !== had - 1) p.fail('a placed block was not spent');
    if (S().worldBlocks.size <= blocks) p.fail('the placed block is not in the world');
    await p.talkTo('smith', () => S().showForge, 'opening the Forge');
    const buy = await p.until(() => [...document.querySelectorAll('[data-testid^="forge-buy-"]')].find((x) => {
      const id = x.dataset.testid.slice('forge-buy-'.length);
      return !x.disabled && ![...document.querySelectorAll(`[data-testid^="forge-price-${CSS.escape(id)}-"]`)].some((q) => q.dataset.short === 'true');
    }), 5, 'something at the Forge the player can pay for');
    p.hands.tap(buy, buy.dataset.testid);
    await p.seconds(0.6);
    if (!/success/.test(byId('forge-message')?.outerHTML ?? '') && !S().questSpine.done && S().questSpine.index < 2) p.fail(`the Forge took the press for ${buy.dataset.testid} and gave nothing: ${byId('forge-message')?.textContent}`);
    await closePanels(p, S);
    if (S().questSpine.index < 2) await p.talkTo('smith', () => S().questSpine.index > 1, 'handing the second errand in');
    await closePanels(p, S);
    return { stone: count('stone'), bought: buy.dataset.testid.slice(10), weapon: S().equipment.weapon };
  },
};

async function wheelTo(p, S, block) {
  for (let i = 0; i < 40 && S().selectedBlock !== block; i++) { window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true })); await p.step(8); }
}

export const nightAtHearth = (name, want) => ({
  name, does: want === 'dawn' ? 'the first night is held at the Hearth until dawn' : 'the night\'s captain falls', limit: 420,
  async play(p, { S }) {
    await p.talkTo(want === 'dawn' ? 'healer' : 'merchant', () => S().questSpine.accepted, `the ${want} errand`);
    await closePanels(p, S);
    const nights = S().nightCount;
    // What is left of the day, by the fire.
    await p.fight({ home: HEARTH, limit: 700, done: () => !S().isDay });
    if (S().isDay) p.fail('no night came in 700 s');
    let low = 1;
    await p.fight({ home: HEARTH, m: 24, limit: 700, done: () => { low = Math.min(low, S().hearthFlame ?? 1); return S().isDay; } });
    if (!S().isDay) p.fail('no dawn came in 700 s');
    await p.seconds(2);
    if (!S().questSpine.done) p.fail(`dawn came and the ${want} errand is not met`);
    await p.talkTo(want === 'dawn' ? 'healer' : 'merchant', () => !S().questSpine.accepted, 'handing it in');
    await closePanels(p, S);
    return { night: nights + 1, level: S().level, flameLow: +low.toFixed(2), lit: S().hearthLit };
  },
});

export const glide = {
  name: 'watchtower', does: 'the ladder is climbed, the kite opens off the board, and lands', limit: 90,
  async play(p, { S, body }) {
    const T = WATCHTOWER;
    await p.walk({ x: T.ladder.x, z: T.ladder.z - 1.6 }, { within: 0.7, limit: 60, what: 'the ladder\'s foot' });
    await p.walk({ x: T.x, z: T.z }, { within: 1.2, y: T.y + T.floor, limit: 25, what: 'the watchtower\'s floor', fight: false });
    await p.walk(T.tip, { within: 0.5, limit: 15, what: 'the end of the board', fight: false });
    const start = body();
    p.hands.move({ f: 1 }); p.hands.jump(true); await p.step(4); p.hands.jump(false); await p.step(6);
    p.hands.jump(true); await p.step(3); p.hands.jump(false);
    let air = 0, far = 0;
    for (let i = 0; i < 900; i++) {
      await p.step();
      const b = body(); far = Math.hypot(b.x - start.x, b.z - start.z);
      if (b.y < start.y - 1 || i < 30) air = i;
      if (i > 60 && Math.abs(b.y - (glide.y ?? b.y)) < 0.005) break;
      glide.y = b.y;
    }
    p.still();
    if (far < 18) p.fail(`the kite carried the player ${far.toFixed(0)} m from the board`);
    return { metres: Math.round(far), steps: air, health: Math.round(S().playerHealth) };
  },
};
