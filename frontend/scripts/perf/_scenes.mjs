// _scenes.mjs: the places and moments the game is timed in (speed.mjs, session.mjs, play-perf.mjs). Each is { enter, leave,
// act, warm }: `enter(p)` brings the player there and answers with what it made, `leave(p)` puts the world back as it was, and
// `act(p)` is one round of the presses a player goes on making there, for a scene that has any; `warm` is how many seconds it
// plays before it is timed (1 when it does not say). All go through the doors the shipped game has: the lookbook seam
// (render/lookbookSeam.js), the store, the robot player's eyes (robotEyes.ts) and keys.
import { CouldNotMeasure, delay, settle } from './_page.mjs';

/** The square at the village's middle, a little over the ground. */
const SQUARE = [0, 56, 6];
const NIGHT_MOBS = 20;
/** Enough to fill the view, few enough that the spells and not the crowd are what is timed. */
const STORM_MOBS = 10;
/** The wave whose crowd is the most of the first nine that stand at once, with the ground splitting under the player. */
const RIFT_WAVE = 6;
const STORM_KEY = 'Digit3';
const DAY = 0.2, NIGHT = 0.75;

const stand = (p, position, { cycle = DAY, heading = 0, pitch = 0 } = {}) => p.page.evaluate((o) => {
  const l = window.__craftyLookbook;
  l.setCycle(o.cycle); l.clearHostiles({ radius: 300 }); l.stand({ position: o.position }); l.look({ heading: o.heading, pitch: o.pitch });
}, { position, cycle, heading, pitch });

/** The player held over a place until its land is there: after the walk it had been let go, and on a slow machine a second and a half did not bring it
 *  back, so that nobody could be stood on it (the storm on high, one time in two). */
async function untilLand(p, position) {
  await p.page.evaluate((o) => { window.__ppHang = setInterval(() => window.__craftyLookbook.stand({ position: o }), 50); }, position);
  try {
    await p.page.waitForFunction(([x, y, z]) => {
      const floor = window.useGameStore.getState().getMobFloor;
      return [0, 1, 2, 3, 4, 5, 6, 7].every((i) => typeof floor?.(x + Math.cos(i * Math.PI / 4) * 18, z + Math.sin(i * Math.PI / 4) * 18, y - 1) === 'number'); // null: no land there yet
    }, position, { timeout: 30000, polling: 100 });
  } catch { throw new CouldNotMeasure('the land round the village never came back'); } finally { await p.page.evaluate(() => clearInterval(window.__ppHang)); }
}

/** Hostiles round the player on a spiral, so every run stands them in the same places. `tough`: no blow of the scene fells one. */
const surround = (p, want, tough = false) => p.page.evaluate(({ n, hard }) => {
  const s = window.useGameStore.getState(), b = s.playerRigidBodyRef.current.translation();
  const types = ['zombie', 'skeleton', 'spider', 'zombie', 'skitterling'];
  let made = 0;
  for (let i = 0; i < n * 4 && made < n; i++) {
    const a = i * 2.399963, r = 7 + (i % 12), x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r, y = s.getMobFloor?.(x, z, b.y - 1);
    if (Number.isFinite(y) && s.spawnMob(x, z, types[made % types.length], y)) made += 1;
  }
  if (hard) for (const e of window.__craftyEyes?.mobs.entities ?? []) if (e.health > 0 && !e.passive && !e.isNPC) e.health = e.maxHealth = 1e6;
  return made;
}, { n: want, hard: tough });

/** The player stays whole and never runs out of mana. */
const keepUp = (p) => p.page.evaluate(() => { window.__ppKeep ??= setInterval(() => { const s = window.useGameStore.getState(); window.useGameStore.setState({ playerHealth: s.maxHealth, mana: s.maxMana ?? s.mana }); }, 100); });
const letGo = (p) => p.page.evaluate(() => { clearInterval(window.__ppKeep); window.__ppKeep = undefined; window.__craftyLookbook.clearHostiles({ radius: 300 }); window.__craftyLookbook.setCycle(0.2); });

/** Every element open, since a new player has fire alone and a press of another's key is refused; and the player's own book back. */
export const openBook = (p) => p.page.evaluate(() => { const { runeBook } = window.useGameStore.getState(); window.__ppBook = runeBook; if (runeBook) window.useGameStore.setState({ runeBook: { ...runeBook, open: ['fire', 'frost', 'storm', 'void'] } }); });
export const ownBook = (p) => p.page.evaluate(() => { if (window.__ppBook) window.useGameStore.setState({ runeBook: window.__ppBook }); });

/** Where the player looks when a spell is for whoever is nearest. */
const aim = (p) => p.page.evaluate(() => {
  const l = window.__craftyLookbook, b = window.useGameStore.getState().playerRigidBodyRef.current.translation();
  let near = null, best = Infinity;
  for (const m of l.mobs() ?? []) { const d = m.hostile ? Math.hypot(m.position[0] - b.x, m.position[2] - b.z) : Infinity; if (d < best) { best = d; near = m; } }
  if (near) l.look({ heading: ((Math.atan2(near.position[0] - b.x, -(near.position[2] - b.z)) * 180) / Math.PI + 360) % 360, pitch: -Math.min(40, (Math.atan2(0.7, best) * 180) / Math.PI) });
  return best;
});

export const SCENES = {
  /** The village square, turning once round in six seconds: the houses, the people at their work, the fire, the ring. */
  village: {
    warm: 6.5, // once round, so that every house has been drawn
    async enter(p) {
      await stand(p, SQUARE);
      await settle(p);
      await p.page.evaluate(() => {
        const l = window.__craftyLookbook;
        let last = null, heading = 0;
        window.__ppTurn = true;
        const turn = (t) => { if (!window.__ppTurn) return; heading = (heading + 60 * Math.min(0.1, last === null ? 0 : (t - last) / 1000)) % 360; last = t; l.look({ heading, pitch: 0 }); requestAnimationFrame(turn); };
        requestAnimationFrame(turn);
      });
      return { people: await p.page.evaluate(() => (window.__craftyLookbook.mobs() ?? []).filter((m) => m.npc).length) };
    },
    leave: (p) => p.page.evaluate(() => { window.__ppTurn = false; }),
  },

  /** North out of the village under a held W. */
  walk: {
    async enter(p) {
      await stand(p, SQUARE);
      await delay(800); // onto their feet
      await p.page.keyboard.down('KeyW');
      return {};
    },
    leave: (p) => p.page.keyboard.up('KeyW'),
  },

  /** A crowd at midnight. */
  night: {
    async enter(p) {
      await untilLand(p, SQUARE);
      await delay(1500);
      await p.page.evaluate((c) => { window.__craftyLookbook.setCycle(c); window.__craftyLookbook.look({ heading: 0, pitch: -5 }); }, NIGHT);
      const spawned = await surround(p, NIGHT_MOBS);
      await keepUp(p);
      await delay(3000);
      if (!spawned) throw new CouldNotMeasure('no hostile could be stood round the player');
      return { spawned };
    },
    leave: letGo,
  },

  /** Storm, thrown as fast as a player can: the quick spell, and the great one (its key held, then let go). */
  storm: {
    async enter(p) {
      await stand(p, SQUARE, { pitch: -5 });
      await untilLand(p, SQUARE);
      await delay(1500);
      const spawned = await surround(p, STORM_MOBS, true);
      if (!spawned) throw new CouldNotMeasure('no hostile could be stood round the player');
      await openBook(p);
      await keepUp(p);
      await this.act(p);
      // Mana is spent by a cast alone, and keepUp gives it back ten times a second: read it across one press.
      let spent = false;
      for (let i = 0; i < 5 && !spent; i++) {
        await p.page.evaluate(() => { clearInterval(window.__ppKeep); window.__ppKeep = undefined; });
        const from = await p.page.evaluate(() => window.useGameStore.getState().mana);
        await p.page.keyboard.press(STORM_KEY, { delay: 60 });
        await delay(120);
        spent = (await p.page.evaluate(() => window.useGameStore.getState().mana)) < from;
        await keepUp(p);
        await delay(400);
      }
      if (!spent) throw new CouldNotMeasure('no storm was cast: a press of its key spent no mana');
      return { spawned };
    },
    async act(p) {
      await aim(p);
      await p.page.keyboard.press(STORM_KEY, { delay: 60 });
      await delay(340);
      await aim(p);
      await p.page.keyboard.press(STORM_KEY, { delay: 420 });
      await delay(340);
    },
    async leave(p) {
      await ownBook(p);
      await letGo(p);
    },
  },

  /** The Ember Rift in its sixth wave: the island in the sky, its crowd, the powers offered, the ground splitting. */
  rift: {
    async enter(p) {
      const find = () => p.page.evaluate(() => { const s = window.__craftyEyes?.missions?.().rift?.site?.(); return s ? { x: s.x, y: s.floor + 1.4, z: s.z + 9 } : null; });
      let at = await find();
      for (const until = Date.now() + 20000; !at && Date.now() < until; at = await find()) await delay(300); // its code comes after the world
      if (!at) throw new CouldNotMeasure('this build has no Ember Rift');
      await p.page.evaluate((o) => {
        window.__craftyLookbook.setCycle(0.2);
        window.__craftyLookbook.clearHostiles({ radius: 300 });
        // Held up there until its rock has come.
        window.__ppHang = setInterval(() => window.__craftyLookbook.stand({ position: [o.x, o.y, o.z] }), 50);
      }, at);
      try {
        await p.page.waitForFunction((o) => { const y = window.useGameStore.getState().getMobFloor?.(o.x, o.z, o.y); return Number.isFinite(y) && Math.abs(y - (o.y - 1.4)) < 1.2; }, at, { timeout: 40000, polling: 100 });
        await settle(p);
      } catch { throw new CouldNotMeasure('the Rift\'s rock never came'); } finally { await p.page.evaluate(() => clearInterval(window.__ppHang)); }
      await keepUp(p);
      await p.page.evaluate(() => window.__craftyLookbook.look({ heading: 0, pitch: -8 })); // over its middle
      await p.page.evaluate((wave) => { const { missions } = window.useGameStore.getState(); window.useGameStore.setState({ missions: { ...missions, rift: { ...missions?.rift, heard: true, seen: true, best: 0, run: { id: 1, wave, phase: 'fight' } } } }); }, RIFT_WAVE);
      const crowd = () => p.page.evaluate(() => (window.__craftyEyes.mobs.entities ?? []).filter((e) => e.mission === 'rift' && e.health > 0).length);
      for (const until = Date.now() + 25000; Date.now() < until && (await crowd()) < 8;) await delay(250);
      const spawned = await crowd();
      if (!spawned) throw new CouldNotMeasure('nothing came up in the Rift');
      return { spawned };
    },
    async leave(p) {
      await p.page.evaluate(() => { const { missions } = window.useGameStore.getState(); window.useGameStore.setState({ missions: { ...missions, rift: { ...missions?.rift, run: null } } }); });
      await letGo(p);
      await p.page.evaluate((position) => window.__craftyLookbook.stand({ position }), SQUARE);
    },
  },

  /** The first island of the Lantern Road, on a day of many small ones: five islands over the whole land, a meadow's grass, thirty and more monsters. */
  road: {
    async enter(p) {
      const find = () => p.page.evaluate(() => { const at = window.__craftyEyes?.missions?.().lanterns?.post?.(); return at ? { x: at.x, y: at.y + 1.4, z: at.z + 2.5 } : null; });
      let at = await find();
      for (const until = Date.now() + 20000; !at && Date.now() < until; at = await find()) await delay(300);
      if (!at) throw new CouldNotMeasure('this build has no Lantern Road');
      await p.page.evaluate((o) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.clearHostiles({ radius: 300 }); window.__craftyLookbook.stand({ position: [o.x, o.y, o.z] }); }, at);
      await settle(p);
      await keepUp(p);
      await p.page.evaluate(() => { const { missions } = window.useGameStore.getState(); window.useGameStore.setState({ missions: { ...missions, lanterns: { heard: true, best: 0, run: { id: 1, day: 20816, at: 0, side: 0, phase: 'trial' } } } }); });
      const crowd = () => p.page.evaluate(() => (window.__craftyEyes.mobs.entities ?? []).filter((e) => e.mission === 'lanterns' && e.health > 0).length);
      for (const until = Date.now() + 40000; Date.now() < until && (await crowd()) < 12;) await delay(250);
      const spawned = await crowd();
      if (!spawned) throw new CouldNotMeasure('nobody waited on the first island');
      return { spawned };
    },
    async leave(p) {
      await p.page.evaluate(() => { const { missions } = window.useGameStore.getState(); window.useGameStore.setState({ missions: { ...missions, lanterns: { ...missions?.lanterns, run: null } } }); });
      await letGo(p);
      await p.page.evaluate((position) => window.__craftyLookbook.stand({ position }), SQUARE);
    },
  },
};
