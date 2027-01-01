// The first minutes: the title, the first fight (night/firstFight.js), Old Pike's first errand, the Forge and the first night.
import { byId } from '../page/hands.js';
import { HEARTH_BRAZIER } from '../../../src/world/homeAnchor.js';
import { WATCHTOWER } from '../../../src/world/hubLayout.js';

export const HEARTH = { x: 2.4, z: 2.4 };
const CRATE = 'Weapon Crate'; // game/crates.ts

export const title = {
  name: 'title', does: 'the title shows, and its first line starts the game', limit: 100,
  async play(p, { S, body }) {
    const films = p.tally.films;
    await p.show('title-screen');
    await p.tap(byId('title-continue') ? 'title-continue' : 'title-start');
    await p.until(() => !byId('title-screen'), 6, 'the title to leave');
    if (byId('resume-button')) p.log('the game opened on the Paused screen');
    await p.play();
    await p.until(() => S().gameStarted && body(), 5, 'the game to begin');
    if (S().hearthLit === false) { // a new player is told where they are first (night/opening.ts)
      // At the robot's own pace, three seconds in one of ours, the game gave the film up in one visit of three: a recording runs ten seconds of ours.
      let rolled = false;
      await p.paced(2, () => p.until(() => { rolled ||= !!byId('recorded-opening')?.dataset.seen; return S().opened; }, 50, 'the opening film, or the game without it'));
      const missed = rolled ? 'their own part of the opening film never came after the recording' : 'a new player stood before a black screen and saw nothing of the opening film';
      if (p.tally.films === films) { if (rolled || window.__robotDrops) p.log(missed); else p.fail(missed); }
    }
    await p.show('stat-health');
    await p.show('hud-compass');
  },
};

export const firstFight = {
  name: 'first fight', does: 'one husk, the Hearth lights, the pack, the brute, and the crate it drops', limit: 150,
  async play(p, { S, eyes, body }) {
    if (S().hearthLit !== false) p.fail('a new player should find the Hearth cold');
    await p.until(() => p && eyes().mobs.entities.some((e) => e.isAggro), 15, 'the first husk to come');
    await p.fight({ m: 30, limit: 60, done: () => S().hearthLit === true });
    await p.until(() => S().hearthLit === true, 10, 'the Hearth to light when the husk falls');
    // The pack, then the brute, then the crate it leaves. With some of the pack lost over the ridge the brute comes half a minute later.
    const lies = () => [...eyes().loot.entities].find((e) => e.item === CRATE), whole = (box) => [...eyes().loot.entities].includes(box) && box.strike?.burstAt === undefined;
    // What is in it is rolled at the first blow, and counts as opened from then on: it is open once it is no longer whole.
    const begun = () => { const box = lies(); return !!box?.strike && whole(box); };
    for (let i = 0; i < 45 && (S().crates.opened === 0 || begun()); i++) {
      await p.fight({ m: 40, limit: 40, home: HEARTH, leash: 40, done: () => S().showCrates || !!lies() });
      if (S().showCrates) { // it went in the bag, so the game brings its page up, between two presses of a fight's buttons
        await p.tap('crate-open', 15);
        await p.show('crate-won', 15);
        await p.seconds(1);
        await p.close();
        break;
      }
      const box = lies();
      // On a cottage's roof, with the crate at the foot of its wall: down again, as anyone would.
      if (box && body().feet > box.position.y + 2) await p.walk(() => HEARTH, { within: 5, limit: 30, what: 'the way down from the roof' });
      if (box) await p.walk(() => (whole(box) ? box.position : body()), { within: 1.7, limit: 40, what: 'the crate' });
      // Broken open: it gives at the second blow, or it is a better one.
      for (let n = 0; box && whole(box) && n < 8; n++) { await p.hit({ x: box.position.x, y: box.position.y + 0.4, z: box.position.z }); await p.seconds(0.3); }
      if (S().crates.opened > 0 && !begun()) {
        const won = (await p.show('crate-card', 15)).dataset.weapon;
        if (S().equipment.weapon !== won) {
          if (p.hands.kind === 'touch') await p.tap('crate-take'); else { if (p.hands.kind === 'pad') p.hands.press('l2', 'up'); else p.hands.key('KeyU'); await p.step(4); }
          if (S().equipment.weapon !== won) p.fail(`"Equip it" left ${S().equipment.weapon} in hand, not ${won}`);
        }
      }
      await p.seconds(1);
    }
    if (S().crates.opened < 1) p.fail('the first fight ended with no crate opened');
    if (begun()) p.fail(`the crate stands after ${lies().strike.n} blows that it felt, of many`);
    const dug = S().worldBlocks.size;
    await p.play();
    if (S().worldBlocks.size > dug) p.fail('the press that went back to play dug the ground');
    return { weapon: S().equipment.weapon, dug };
  },
};

export const firstErrand = {
  name: 'first errand', does: 'Old Pike hands over the fire, Mara gives a shield, and what to do next is always said', limit: 120,
  async play(p, { S, eyes, body, far }) {
    const coins = S().coins;
    const says = (road) => p.until(() => byId('road-line')?.dataset.road === road, 6, `"${road}" under the compass`);
    await p.turn('on open ground');
    await p.away('on open ground', 1);
    await says('road.pike');
    await p.talkTo('guide', () => S().questSpine.index > 0, 'being made the keeper');
    await p.turn('while Old Pike talks');
    if (!(S().coins > coins)) p.fail('Old Pike gave nothing');
    await says('road.shield');
    await p.talkTo('smith', () => S().questSpine.index > 1, 'getting the shield');
    if (!S().equipment.offhand) p.fail('Mara\'s shield is not on the arm');
    await p.until(() => /^road\.night/.test(byId('road-line')?.dataset.road ?? ''), 6, 'the night under the compass');
    return { level: S().level, coins: S().coins, at: far(body(), HEARTH).toFixed(0), left: eyes().mobs.size };
  },
};

export const mineAndForge = {
  name: 'mine and forge', does: 'stone is dug, a block is placed and taken back, and Mara makes something of it', limit: 150,
  async play(p, { S, body, count }) {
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
    const had = count(S().selectedBlock), blocks = S().worldBlocks.size;
    // Where the land rises a block would stand in its builder, and is refused: they turn and put it down there.
    let put = false;
    for (let i = 0; i < 4 && !put; i++) { const b = body(), a = i * Math.PI / 2; put = await p.put({ x: b.x - Math.cos(a) * 2.2, y: b.feet, z: b.z - Math.sin(a) * 2.2 }); }
    if (!put) p.fail(`placing ${S().selectedBlock} on open ground, on any side, did nothing`);
    if (count(S().selectedBlock) !== had - 1) p.fail('a placed block was not spent');
    if (S().worldBlocks.size <= blocks) p.fail('the placed block is not in the world');
    if (p.hands.kind === 'touch') {
      await p.tap('touch-bag');
      await p.until(() => S().showInventory, 3, 'the bag to open');
      await p.seconds(0.6);
      await p.turn('with the bag open');
      await p.close();
    }
    await p.talkTo('smith', () => S().showForge, 'opening the Forge');
    // Each thing on the counter is looked at until one can be paid for.
    let buy = null;
    const things = await p.until(() => { const all = [...document.querySelectorAll('[data-testid^="forge-offer-"]')]; return all.length && all.map((x) => x.dataset.testid); }, 5, 'something on the Forge\'s counter');
    for (const id of things) {
      p.hands.tap(byId(id), id);
      await p.step(3);
      const b = byId(id.replace('forge-offer-', 'forge-buy-'));
      if (b && !b.disabled && ![...document.querySelectorAll(`[data-testid^="forge-price-${CSS.escape(id.slice('forge-offer-'.length))}-"]`)].some((q) => q.dataset.short === 'true')) { buy = b; break; }
    }
    if (!buy) p.fail(`nothing of ${things.length} things at the Forge can be paid for`);
    p.hands.tap(buy, buy.dataset.testid);
    await p.seconds(0.6);
    if (!/success/.test(byId('forge-message')?.closest('[role="status"]')?.className ?? '')) p.fail(`the Forge took the press for ${buy.dataset.testid} and gave nothing: ${byId('forge-message')?.textContent}`);
    await p.close();
    return { stone: count('stone'), bought: buy.dataset.testid.slice(10), weapon: S().equipment.weapon };
  },
};

async function wheelTo(p, S, block) {
  for (let i = 0; i < 40 && S().selectedBlock !== block; i++) { window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true })); await p.step(8); }
}

export const nightAtHearth = (name, first) => ({
  name, does: first ? 'the first night is called at the fire, held until dawn, and the ring is told of' : 'another night is held at the Hearth', limit: 420,
  async play(p, { S, eyes, body, far }) {
    const nights = S().nightCount;
    let low = 1, lost = 0, held = false, called = false;
    if (first && S().isDay) {
      await p.walk(HEARTH_BRAZIER, { within: 2.8, limit: 90, what: 'the fire' });
      await p.face({ ...HEARTH_BRAZIER, y: body().feet + 0.8 });
      await p.press(() => S().dawnRush || !S().isDay, 'calling the night');
      await p.until(() => !S().isDay, 20, 'the night that was called');
      called = true;
    }
    // Begun with the night half gone, it may be the next one's; and a night the fire went out in is tried again, as anyone would.
    for (let left = S().isDay || called ? 1 : 2; left > 0 && !held; left--) {
      low = 1;
      await p.fight({ home: HEARTH, limit: 700, done: () => !S().isDay }); // what is left of the day, by the fire
      if (S().isDay) p.fail('no night came in 700 s');
      await p.fight({ home: HEARTH, m: 24, limit: 700, done: () => { low = Math.min(low, S().hearthFlame ?? 1); return S().isDay; } });
      if (!S().isDay) p.fail('no dawn came in 700 s');
      await p.seconds(2);
      held = low > 0;
      if (!held && ++lost < 3) {
        p.log(`the fire went out in night ${S().nightCount}`); left += 1;
        // It stays out until somebody lights it, and no night is held without it.
        await p.walk(HEARTH_BRAZIER, { within: 2.6, limit: 90, what: 'the brazier' });
        await p.press(() => S().hearthFlame > 0, 'lighting the fire again');
      }
    }
    if (!held) p.fail(`the fire went out in ${lost} nights`);
    if (S().questSpine.index < 3) p.fail('dawn came and the story still waits for it');
    await p.close();
    return { night: nights + 1, level: S().level, flameLow: +low.toFixed(2), lit: S().hearthLit, lost };
  },
});

export const glide = {
  name: 'watchtower', does: 'the ladder is climbed, the kite opens off the board, and lands', limit: 90,
  async play(p, { S, body, eyes }) {
    const T = WATCHTOWER, foot = { x: T.ladder.x, z: T.ladder.z - 1.6 };
    // Up the ladder nobody jumps, since a jump lets go of it; whoever walked past it goes back to its foot. Then to the middle of the floor: from the
    // ladder's head the straight way to the board goes through the corner post. And on the board nobody hops: the wind there opens the kite at one press.
    for (let i = 0; ; i++) {
      await p.walk(foot, { within: 0.5, limit: 60, what: 'the ladder\'s foot' });
      p.still();
      await p.face({ x: T.x, y: T.y + 2, z: T.z }, { within: 0.1 });
      try { await p.walk({ x: T.x, z: T.z }, { within: 0.45, y: T.y + T.floor, limit: 12, what: 'the watchtower\'s floor', fight: false, jump: false }); break; } catch (e) { if (i > 1) throw e; p.log(e.message.slice(0, 120)); }
    }
    await p.walk(T.tip, { within: 0.5, limit: 15, what: 'the end of the board', fight: false, jump: false });
    // Jump, and press again in the air, as the game teaches it.
    const start = body(), t0 = p.now(), down = () => { const h = eyes().hero(); return h.grounded || h.doing === 'swim'; };
    p.hands.move({ f: 1 }); p.hands.jump(true); await p.step(4); p.hands.jump(false); await p.step(6);
    p.hands.jump(true); await p.step(3); p.hands.jump(false);
    let far = 0;
    for (let i = 0; i < 1500 && !(i > 10 && down()); i++) { await p.step(); far = Math.hypot(body().x - start.x, body().z - start.z); }
    p.still();
    const air = (p.now() - t0) / 1000;
    if (!down()) p.fail('fifty seconds under the kite, and no ground');
    // A fall from there is over in a second and a half, twenty metres out.
    if (far < 40 || air < 3) p.fail(`the kite carried the player ${far.toFixed(0)} m from the board in ${air.toFixed(1)} s`);
    return { metres: Math.round(far), seconds: +air.toFixed(1), health: Math.round(S().playerHealth) };
  },
};
