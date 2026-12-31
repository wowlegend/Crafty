// saves.js: a page closed in every odd moment and opened again: what comes back, what does not, and what the player is told when it could not be kept.
import { S, body, count, eyes, far, mission, mobs } from '../page/see.js';
import { WATCHTOWER, FIRST_CHEST } from '../../../src/world/hubLayout.ts';
import { climateNoise, seedClimate } from '../../../src/world/climate.ts';
import { landBeforeMissions } from '../../../src/world/heightAt.ts';
import { missionSites, toWorld } from '../../../src/missions/sites.ts';
import { riftSite } from '../../../src/missions/rift/site.ts';
import { ROOMS, toCopy } from '../../../src/missions/tower/plan.ts';
import { BLOCK_ID } from '../../../src/world/blockIds.ts';
import { STUMP } from '../../../src/world/treeCut.ts';
import { TREE_STRIDE } from '../../../src/world/treeKinds.ts';
import { landAt } from './places.js';
import { SEED, SLOT, saveOf } from './tools.js';

/** A point of a mission's own ground in the world: `h` metres over its floor. */
function inside(id, x, h, z, yaw = 0) {
  seedClimate(SEED);
  const noise = climateNoise(), land = landBeforeMissions(noise), site = id === 'rift' ? riftSite(noise, land) : missionSites(noise, land)[id];
  return { ...toWorld(site, x, z), y: site.floor + h, yaw };
}
/** What such a place is made of comes in seconds after the land: a save says that somebody stood there, and they are held till then. */
const stood = (data) => { data.player_data.position.stood = true; };
const back = (t, at, within = 1.5) => at && t.ok(far(body(), at) < within && Math.abs(body().feet - at.feet) < within, `the page was closed at ${[at.x, at.feet, at.z].map(Math.round)}, and the hero is at ${[body().x, body().feet, body().z].map(Math.round)}`);
/** Two steps from where they are: nobody comes back into a wall. */
async function walks(t, why = 'the hero cannot walk from where they came back') {
  let most = 0;
  for (const yaw of [0, 1.6, 3.1, 4.7]) { const a = body(); t.look(yaw, 0); await t.run({ f: 1 }, 0.5); most = Math.max(most, far(a, body())); if (most > 1) return true; }
  return t.ok(false, `${why}: ${most.toFixed(1)} m in half a second is the most, four ways round`);
}
const standing = (x, z) => [...eyes().trees.values()].some((c) => { for (let i = 0; i < c.length; i += TREE_STRIDE) if (c[i + 3] < STUMP && Math.hypot(c[i] - x, c[i + 2] - z) < 0.6) return true; return false; });
const index = () => JSON.parse(localStorage.getItem('crafty_world_saves') ?? '[]');
/** Another world of the player's, laid in storage beside the one in play. */
function another(id, name, from) {
  const { data } = saveOf(from), at = new Date(Date.now() - 86_400_000).toISOString(), entry = { id, name, created_at: at, saved_at: at, is_owner: true };
  localStorage.setItem(`crafty_world_save_${id}`, JSON.stringify({ ...entry, ...data }));
  localStorage.setItem('crafty_world_saves', JSON.stringify([...index().filter((w) => w.id !== id), entry]));
}
/** `n` cells that somebody built, all of them two kilometres from here, and no pattern in them to squeeze out. */
const HUGE = (n) => (data) => { for (let i = 0; i < n; i++) { const a = Math.imul(i + 1, 2654435761) >>> 0, b = Math.imul(a ^ (a >>> 15), 2246822519) >>> 0; data.world_data.blocks.push([`${2000 + (a % 400)}_${40 + ((a >>> 12) % 60)}_${2000 + (b % 400)}`, 1 + ((b >>> 12) % 5)]); } };
const FOUGHT = { heard: true, seen: true, low: true, power: true, tolled: true, tide: 0 };
const RICH = {
  level: 22, coins: 640, night: 6, weapon: 'Emberbrand', head: 'Iron Helmet', temper: { Emberbrand: 2 }, bag: { diamond: 3 }, block: 'dirt', runes: { 'steel-blow': 2 }, pup: { stage: 3 }, squad: ['zombie'],
  gear: { glider: true, flown: true }, boss: { tier: 1, defeated: true }, missions: { bell: { heard: true, seen: true, tide: 1 } },
};

export const saves = [
  // ---- where they stood
  {
    id: 'saves-tower-deck', proves: ['saves-odd-roof'], from: { at: 'home' }, reload: true,
    does: 'a page closed on the watchtower\'s deck opens with the hero up there, not on the ground under it',
    async play(_p, _s, t) {
      const deck = { x: WATCHTOWER.x + 0.6, z: WATCHTOWER.z, y: WATCHTOWER.y + WATCHTOWER.floor + 0.1 };
      for (let i = 0; i < 8 && Math.abs(body().feet - deck.y) > 0.6; i++) { await t.put(deck); await t.seconds(1.2); } // the tower itself comes in after the land
      t.between(body().feet - WATCHTOWER.y, WATCHTOWER.floor - 0.4, WATCHTOWER.floor + 0.6, 'metres over the tower\'s foot, before');
      return { at: body() };
    },
    async after(_p, _s, t, was) { await t.seconds(2); back(t, was.at, 0.8); t.is(t.hero().grounded, true, 'on their feet'); },
  },
  {
    id: 'saves-bell-hall', proves: ['saves-odd-bell', 'saves-odd-position-lag'], reload: true, limit: 120,
    from: () => ({ at: inside('bell', 0.5, 10, -13.5), missions: { bell: { heard: true, seen: true, tide: 1 } } }),
    does: 'a page closed in the Sunken Bell\'s hall, twelve metres on from the last thing that was saved, opens right there, with the water where it was',
    async play(player, _s, t) {
      if (!t.ok(await t.soon(() => mission('bell')?.record?.().seen, 30), 'the bell never came')) return;
      await t.seconds(7); // the last change is saved, and in here the day waits: nothing else asks for a save
      const hour = S().gameTime; await t.seconds(2.5);
      t.is(S().gameTime, hour, 'the day waits in a mission: the hour');
      const from = body(), p = inside('bell', 7.5, 10, -17);
      await player.walk(p, { within: 0.7, limit: 15, fight: false, what: 'the east of the gallery' });
      await t.seconds(0.4);
      t.ok(far(from, body()) > 5, `they walked ${far(from, body()).toFixed(1)} m`);
      return { at: body(), water: mission('bell').face() };
    },
    async after(_p, _s, t, was) {
      if (!t.ok(await t.soon(() => mission('bell')?.record?.().seen, 30), 'the bell never came')) return;
      await t.seconds(1);
      back(t, was.at);
      t.is(mission('bell').record().tide, 1, 'the tide');
      t.between(mission('bell').face(), was.water - 0.3, was.water + 0.3, 'the water\'s face over the floor');
      await walks(t);
    },
  },
  {
    id: 'saves-tower-turned', proves: ['saves-odd-tower'], reload: true, limit: 120,
    from: () => { const p = toCopy('down', { x: 3.4, n: ROOMS.library.n[0], z: 1.5 }); return { at: inside('tower', p.x, p.h, p.z), missions: { tower: { heard: true, seen: true, turned: true, library: true, turns: 1, from: 'up' } }, save: stood }; },
    does: 'a page closed in the Upside-Down Tower once it stands the other way up opens in the same room of the same tower',
    async play(_p, _s, t) {
      if (!t.ok(await t.soon(() => mission('tower')?.record?.().turned, 30), 'the tower never came')) return;
      await walks(t, 'the hero never stood in the library'); await t.seconds(0.6);
      const l = mission('tower').local(body().x, body().feet, body().z);
      t.ok(l.h < -4, `they stand ${l.h.toFixed(1)} m over the tower's floor, not in the one that is turned`);
      return { at: body(), turns: mission('tower').record().turns };
    },
    async after(_p, _s, t, was) {
      if (!t.ok(await t.soon(() => mission('tower')?.record?.().turned, 30), 'the tower never came, or stands as it was found')) return;
      await t.seconds(2);
      back(t, was.at);
      t.is(mission('tower').record().turns, was.turns, 'how often it was turned');
      t.between(S().gameCamera.rotation.z, -0.05, 0.05, 'the view\'s lean');
      await walks(t);
    },
  },
  {
    id: 'saves-rift-island', proves: ['saves-odd-rift'], reload: true, limit: 120,
    from: () => ({ at: inside('rift', 0.5, 0, 9), missions: { rift: { heard: true, seen: true } } }),
    does: 'a page closed on the Ember Rift\'s island opens up there, and the hero can walk about on it',
    async play(_p, _s, t) { await t.seconds(1); t.ok(body().feet > 96, `they stand at a height of ${body().feet.toFixed(0)}`); return { at: body() }; },
    async after(_p, _s, t, was) { await t.seconds(2); back(t, was.at); await walks(t); t.ok(body().feet > 96, `and then they are at a height of ${body().feet.toFixed(0)}`); },
  },
  {
    id: 'saves-warden-again', proves: ['saves-odd-keeper-fight'], reload: true, limit: 150,
    from: () => ({ at: inside('bell', 4.5, 0, -24.5), level: 20, missions: { bell: FOUGHT } }),
    does: 'a page closed in the middle of the Warden\'s fight opens on one Warden, whole, and a hero who can move',
    async play(_p, _s, t) {
      const e = await t.soon(() => mobs().find((m) => m.warden), 40);
      if (!t.ok(e, 'no Warden came to a hall whose bell has rung')) return;
      e.health = e.maxHealth / 2; await t.seconds(0.5);
      return { at: body() };
    },
    async after(_p, _s, t) {
      const e = await t.soon(() => mobs().find((m) => m.warden), 40);
      if (!t.ok(e, 'no Warden after it')) return;
      await t.seconds(1.5);
      const all = mobs().filter((m) => m.warden && m.health > 0);
      t.is(all.length, 1, 'Wardens in the hall');
      t.ok(all[0]?.health === all[0]?.maxHealth, `it has ${Math.round(all[0]?.health)} of ${all[0]?.maxHealth}`);
      t.is(S().isAlive, true, 'the hero alive');
      await walks(t);
    },
  },
  {
    id: 'saves-film-cut', proves: ['saves-not-film'], reload: true, limit: 150,
    from: () => { const { x, z } = inside('tower', 0, 0, 16.5); return { at: { x, z }, missions: { tower: { heard: true } } }; },
    does: 'a page closed in the middle of a mission\'s film opens on the game: no film, no bars, and the hero can walk',
    async play(player, _s, t) {
      await t.soon(() => mission('tower')?.record?.(), 30);
      player.byHand(); // the robot watches a film to its end by itself, else
      await t.put(inside('tower', 0, 0, 3.4));
      if (!t.ok(await t.soon(() => S().missionShot, 20), 'no film began as the tower was seen from inside')) return;
      await t.seconds(0.8);
      t.ok(S().missionShot, 'the film was over in a second');
      return { at: body() };
    },
    async after(_p, _s, t, was) {
      await t.soon(() => mission('tower')?.record?.(), 30);
      await t.seconds(1);
      t.is(S().missionShot ?? null, null, 'a film on the screen');
      back(t, was.at, 2.5);
      await walks(t);
    },
  },
  {
    id: 'saves-dead-in-hall', proves: ['saves-odd-dead-in-mission'], reload: true, limit: 120,
    from: () => ({ at: inside('bell', 0.5, 10, -13.5), missions: { bell: { heard: true, seen: true, tide: 1 } } }),
    does: 'who falls in a mission\'s hall and closes the page on the death screen wakes at its door, where Rise stands them, alive and whole',
    async play(_p, _s, t) {
      await t.soon(() => mission('bell')?.record?.().seen, 30);
      await t.fell(); await t.seconds(1);
      t.is(S().isAlive, false, 'alive under a blow of a million');
      return { deaths: S().questState?.stats?.deaths ?? 0 };
    },
    async after(_p, _s, t) {
      const door = inside('bell', 0.5, 21, 5.5);
      t.is(S().isAlive, true, 'alive');
      t.ok(far(body(), door) < 8, `they woke ${far(body(), door).toFixed(0)} m from the mission's door`);
      t.ok(S().playerHealth > S().maxHealth * 0.9, `with ${Math.round(S().playerHealth)} of ${S().maxHealth} health`);
      await walks(t);
    },
  },
  {
    id: 'saves-dead-by-lantern', proves: ['saves-mix-lantern-dead'], reload: true,
    from: { save: (data, at) => { const x = Math.floor(at.x) + 2, z = Math.floor(at.z) + 2; data.world_data.blocks.push([`${x}_${Math.round(at.y)}_${z}`, BLOCK_ID.lantern]); } },
    does: 'who falls beside a lantern far from home and closes the page on the death screen wakes by the lantern, not at home',
    async play(_p, _s, t) {
      if (!t.ok(S().lanterns?.length === 1, `${S().lanterns?.length} lanterns stand in the world`)) return;
      const l = S().lanterns[0];
      await t.fell(); await t.seconds(1);
      t.is(S().isAlive, false, 'alive under a blow of a million');
      return { x: l.x + 0.5, z: l.z + 0.5 };
    },
    async after(_p, _s, t, was) {
      t.is(S().isAlive, true, 'alive');
      t.ok(far(body(), was) < 5, `they woke ${far(body(), was).toFixed(0)} m from the lantern`);
      await walks(t);
    },
  },
  {
    id: 'saves-falling', proves: ['saves-odd-midair'], from: {}, reload: true,
    does: 'a page closed in a fall from forty metres opens with the hero over the same place, and they come down alive',
    async play(_p, _s, t) { await t.lift(40); await t.seconds(0.6); return { at: body(), health: S().playerHealth }; },
    async after(_p, _s, t, was) {
      t.ok(await t.soon(() => t.hero()?.grounded, 15), 'they never came down');
      await t.seconds(0.4);
      t.ok(far(body(), was.at) < 3, `they are ${far(body(), was.at).toFixed(1)} m aside`);
      t.is(S().isAlive, true, 'alive');
      t.ok(S().playerHealth >= was.health - 1, `it cost ${Math.round(was.health - S().playerHealth)} health`);
    },
  },
  {
    id: 'saves-swimming', proves: ['saves-odd-diving'], from: { at: 'shore' }, reload: true,
    does: 'a page closed out in the sea opens with the hero swimming in the same place, and nobody drowns',
    async play(_p, _s, t) {
      t.hands.move({ f: 1 }); const out = await t.soon(() => t.hero()?.doing === 'swim', 12); await t.seconds(2); t.hands.move();
      t.ok(out, 'twelve seconds into the sea and they do not swim');
      return { at: body(), health: S().playerHealth };
    },
    async after(_p, _s, t, was) {
      t.ok(await t.soon(() => t.hero()?.doing === 'swim', 4), `they are at "${t.hero()?.doing}" and not swimming`);
      t.ok(far(body(), was.at) < 4, `they are ${far(body(), was.at).toFixed(1)} m from there`);
      await t.seconds(6);
      t.ok(S().isAlive && S().playerHealth >= was.health - 1, `six seconds later they have ${Math.round(S().playerHealth)} of ${Math.round(was.health)} health`);
    },
  },
  {
    id: 'saves-bull-wades', proves: ['saves-mix-form-water'], from: { at: 'shore', ember: 100, heart: 'beast' }, reload: true,
    does: 'a page closed as a beast that stands in the shallows opens on a person who stands or swims there, and lives',
    async play(_p, _s, t) {
      await t.wake();
      t.ok(await t.soon(() => S().beastFormActive, 4), 'no beast came of a full fire');
      await t.run({ f: 1 }, 1.6);
      return { at: body() };
    },
    async after(_p, _s, t, was) {
      t.is(S().beastFormActive, false, 'a beast still');
      t.ok(await t.soon(() => t.hero()?.grounded || t.hero()?.doing === 'swim', 6), 'they neither stand nor swim');
      t.ok(far(body(), was.at) < 3, `they are ${far(body(), was.at).toFixed(1)} m from there`);
      await t.seconds(6);
      t.ok(S().isAlive && S().playerHealth > S().maxHealth * 0.9, `six seconds later they have ${Math.round(S().playerHealth)} of ${S().maxHealth} health`);
      await walks(t);
    },
  },
  {
    id: 'saves-three-kilometres', proves: ['saves-odd-far-away'], reload: true, limit: 120,
    from: () => { seedClimate(SEED); for (let x = 3000; ; x += 7) { const p = landAt(x, 1200); if (!p.wet && !p.river && p.y > 36 && [3, -3].every((d) => Math.abs(landAt(x + d, 1200).y - p.y) < 2)) return { at: { x: x + 0.5, y: p.y, z: 1200.5 } }; } },
    does: 'a world left three kilometres from home opens there, on its ground',
    async play(_p, _s, t) { await t.seconds(1); return { at: body() }; },
    async after(_p, _s, t, was) { t.ok(await t.soon(() => t.hero()?.grounded, 6), 'they stand on nothing'); back(t, was.at); await walks(t); },
  },

  // ---- what they had
  {
    id: 'saves-loot-left-lying', proves: ['saves-not-ground-loot'], from: { at: 'floor', half: 24, weapon: 'Iron Sword' }, reload: true, limit: 120,
    does: 'what a monster dropped far off is the player\'s though the page closes before they pick it up',
    async play(_p, _s, t) {
      const lies = () => [...eyes().loot.entities].filter((e) => !e.crate && e.item && far(e.position, body()) > 8);
      for (let i = 0; i < 12 && !lies().length; i++) {
        const e = t.foe('zombie', { d: 17, side: (i % 5) * 1.5 - 3, still: true, hp: 1 });
        for (let k = 0; k < 4 && t.up(e); k++) { t.lookAt(t.chest(e)); await t.step(2); await t.cast('fire'); await t.seconds(0.9); }
      }
      const item = lies()[0]?.item;
      if (!t.ok(item, 'twelve monsters fell and nothing lies there')) return;
      return { item, had: count(item), lies: lies().filter((e) => e.item === item).length };
    },
    async after(_p, _s, t, was) { t.ok(count(was.item) >= was.had + was.lies, `${was.had} of ${was.item} in the bag and ${was.lies} on the ground became ${count(was.item)} in the bag`); },
  },
  {
    id: 'saves-flask-and-health', proves: ['saves-mix-tower-flask'], from: { health: 40, flasks: 0, bag: { 'Health Potion': 1 } }, reload: true,
    does: 'the last potion drunk and the page closed at once: the health is kept and the flask is gone',
    async play(_p, _s, t) {
      await t.seconds(0.4);
      const had = S().playerHealth;
      await t.drink();
      t.ok(S().playerHealth > had + 20, `the potion took health from ${Math.round(had)} to ${Math.round(S().playerHealth)}`);
      t.is(count('Health Potion'), 0, 'potions left');
      return { health: S().playerHealth };
    },
    async after(_p, _s, t, was) { t.is(count('Health Potion'), 0, 'potions after it'); t.between(S().playerHealth, was.health - 1, was.health + 40, 'health after it'); },
  },
  {
    id: 'saves-flame-at-half', proves: ['saves-not-hearth-flame'], reload: true, limit: 120,
    from: { at: 'home', time: 'night', night: 3, level: 14, save: (data) => { data.game_state.siege = { night: 3, wave: 2, felled: [] }; } },
    does: 'the Hearth a siege has brought to half its flame is no better for closing the page, and the siege goes on',
    async play(_p, _s, t) { await t.seconds(1); t.set({ hearthFlame: 0.5 }); await t.seconds(0.5); return { wave: S().siege?.wave ?? 0 }; },
    async after(_p, _s, t, was) {
      t.between(S().hearthFlame, 0.01, 0.55, 'the flame after it');
      t.is(S().isDay, false, 'day');
      t.ok((S().siege?.wave ?? 0) >= was.wave && was.wave >= 2, `the siege stood at wave ${was.wave} and is at ${S().siege?.wave}`);
    },
  },
  {
    id: 'saves-seven-once-a-day', proves: ['saves-not-stand-rescue'], reload: true, limit: 120,
    from: { night: 2, missions: { stands: { gate: true, owl: true, king: true, guardian: true, head: true, spirit: true, skull: true } } },
    does: 'the seven stands take the blow that would kill once a day, and closing the page is no new day',
    async play(_p, _s, t) {
      await t.soon(() => mission('bell'), 30); await t.seconds(0.5);
      await t.fell(); await t.seconds(0.5);
      t.is(S().isAlive, true, 'alive after the first deadly blow of the day, with all seven up');
    },
    async after(_p, _s, t) {
      await t.soon(() => mission('bell'), 30); await t.seconds(0.5);
      await t.fell(); await t.seconds(0.5);
      t.is(S().isAlive, false, 'alive after the second of the same day');
    },
  },
  {
    id: 'saves-blood-moon', proves: ['saves-mix-blood-reload'], reload: true, limit: 120,
    from: { time: 'night', night: 4, level: 16, save: (data) => { data.progression.bloodTally = { night: 4, felled: 7, coins: 31, crates: 1 }; } },
    does: 'a page closed under a blood moon opens under the same one, with what was won in it still counted',
    async play(_p, _s, t) { await t.seconds(1); t.is(S().bloodTally.felled >= 7, true, 'the count, before'); return { tally: S().bloodTally, at: S().gameTime }; },
    async after(_p, _s, t, was) {
      t.is([S().isDay, S().nightCount], [false, 4], 'the hour: day, and which night');
      t.ok(['felled', 'coins', 'crates'].every((k) => S().bloodTally[k] >= was.tally[k]) && S().bloodTally.night === 4, `${JSON.stringify(was.tally)} became ${JSON.stringify(S().bloodTally)}`);
      t.between(S().gameTime - was.at, -1, 60, 'the clock went on by');
    },
  },
  {
    id: 'saves-felled-stays-down', proves: ['saves-mix-tree-house'], from: { block: 'dirt', bag: { dirt: 6 } }, reload: true, limit: 120,
    does: 'where a tree was felled and something built, there is no tree after the page was closed and opened',
    async play(_p, _s, t) {
      const near = t.trees().map(([x, y, z]) => ({ x, y, z })).filter((p) => standing(p.x, p.z)).sort((a, b) => far(a, body()) - far(b, body()))[0];
      if (!t.ok(near, 'no tree in the land that is loaded')) return;
      await t.put({ x: near.x, z: near.z + 1.9 });
      for (let i = 0; i < 12 && standing(near.x, near.z); i++) { t.lookAt({ x: near.x, y: body().feet + 1.1, z: near.z }); await t.strike(); await t.seconds(0.7); }
      if (!t.ok(!standing(near.x, near.z), 'twelve blows did not fell it')) return;
      const had = new Set(S().worldBlocks.keys());
      t.look(t.yaw() + 0.9, -0.8); await t.seconds(0.3); await t.lay(); await t.seconds(0.5);
      const built = [...S().worldBlocks].filter(([k]) => !had.has(k));
      t.ok(built.length > 0, 'nothing was built beside it');
      return { x: near.x, z: near.z, built };
    },
    async after(_p, _s, t, was) {
      await t.seconds(2);
      t.ok([...eyes().trees.keys()].length > 0, 'no land with trees is loaded');
      t.ok(!standing(was.x, was.z), 'the tree stands there again');
      for (const [k, v] of was.built ?? []) t.is(S().worldBlocks.get(k), v, `what was built at ${k}`);
    },
  },
  {
    id: 'saves-first-chest-once', proves: ['sound-chest-open'], reload: true, limit: 120, page: true,
    from: { at: { x: FIRST_CHEST.x, z: FIRST_CHEST.z + 2.4, yaw: 0 }, save: (data) => { data.game_state.firstChestOpened = false; } },
    does: 'the first chest by the road is heard as it opens, pays, and is not there again after the page was closed',
    async play(player, _s, t) {
      const chest = () => (S().treasureChestsList ?? []).find((c) => Math.hypot(c.position[0] - FIRST_CHEST.x, c.position[2] - FIRST_CHEST.z) < 1.5);
      if (!t.ok(await t.soon(chest, 6), 'no chest lies by the road in a world that never opened one')) return;
      await t.seconds(2);
      const round = new Set(await t.sounds(async () => {}, 4)), xp = S().totalXP, purse = S().coins; // the village about its day
      const heard = await t.sounds(() => player.talk(), 0.6);
      t.ok(!chest(), 'a press beside it did not open it');
      t.ok(heard.some((take) => !round.has(take)), 'it opened without a sound');
      await t.seconds(1.5);
      t.ok(S().totalXP > xp || eyes().loot.entities.length > 0, 'nothing came out of it');
      t.ok(await t.soon(() => S().coins > purse, 4), 'it held no coins');
      t.ok(S().chestsOpened.length === 1, 'the open chest is gone from where it stood');
    },
    async after(_p, _s, t) {
      await t.seconds(4);
      t.ok(!(S().treasureChestsList ?? []).some((c) => Math.hypot(c.position[0] - FIRST_CHEST.x, c.position[2] - FIRST_CHEST.z) < 1.5), 'the chest lies there again, full');
    },
  },

  // ---- when it is written
  {
    id: 'saves-worn-behind-a-page', proves: ['saves-auto-paused'], from: { bag: { 'Iron Helmet': 1 } }, limit: 90,
    does: 'a helmet put on in the bag is saved while the bag is still open and the world stands',
    async play(player, _s, t) {
      await t.page('bag');
      await t.tap('[data-item="Iron Helmet"]', 'the helmet'); await t.seconds(0.2);
      if (t.hands.kind === 'touch') await t.tap('[data-testid="item-act"]', 'the button on its card');
      t.is(S().equipment.head, 'Iron Helmet', 'on the head');
      const clock = t.now();
      await t.seconds(6.5);
      t.ok(t.now() - clock < 100, 'the world went on behind the bag');
      t.is(t.onDisk()?.progression?.equipment?.head ?? null, 'Iron Helmet', 'on the head in the save');
      await player.close();
    },
  },
  {
    id: 'saves-never-six-seconds-old', proves: ['saves-auto-crash'], from: {}, limit: 90,
    does: 'a page that dies without a word loses six seconds at the most: the save has where the hero was a moment ago',
    async play(_p, _s, t) {
      const trail = []; let worst = 0;
      t.hands.move({ f: 1 });
      for (let i = 0; i < 40; i++) { // twenty seconds, turning now and then so that no hill ends it
        if (i % 6 === 5) t.look(t.yaw() + 1.3, 0);
        await t.seconds(0.5);
        trail.push(body());
        if (i < 14) continue;
        const p = t.onDisk()?.player_data?.position, at = p ? trail.findLastIndex((q) => Math.hypot(q.x - p.x, q.z - p.z) < 3.3) : -1;
        if (!t.ok(at >= 0, p ? `the save has the hero at ${[p.x, p.z].map(Math.round)}, where they never were` : 'nothing is saved')) break;
        worst = Math.max(worst, (trail.length - 1 - at) * 0.5);
      }
      t.hands.move();
      t.ok(worst <= 6.5, `at its oldest the save was ${worst} s behind`);
      return { worst };
    },
  },
  {
    id: 'saves-big-world-no-hitch', proves: ['saves-save-hitch'], from: { save: HUGE(50_000) }, limit: 120,
    does: 'saving a world with fifty thousand cells built holds the picture for less than an eighth of a second',
    async play(_p, _s, t) {
      const took = [];
      for (let i = 0; i < 7; i++) { await t.seconds(0.3); const a = window.__clock.realNow(); t.ok(S().saveActiveWorld({ x: body().x, y: body().y, z: body().z }), 'it was not saved'); took.push(window.__clock.realNow() - a); }
      const mid = took.sort((a, b) => a - b)[3];
      t.ok(t.onDisk().world_data.blocks.length >= 49_000, 'the save has not the whole of it');
      t.ok(mid < 125, `it takes ${Math.round(mid)} ms`);
      return { ms: Math.round(mid) };
    },
  },
  {
    id: 'saves-too-big-for-a-link', proves: ['saves-take-too-long'], from: { save: HUGE(200_000) }, limit: 150,
    does: 'a world too big for a link is offered as a file, and no half of one is copied',
    async play(player, _s, t) {
      await t.page('worlds');
      await t.tap(`[data-testid="world-take-${SLOT}"]`, 'Take along');
      const ready = await t.soon(() => { const b = t.byId('world-keep-file'); return b && !b.disabled; }, 60);
      if (!t.ok(ready, 'the file was never ready')) return;
      t.ok(!t.byId('world-copy-link'), 'a link is offered for a world that no browser would open from one');
      await player.close();
    },
  },

  // ---- no room, another tab
  {
    id: 'saves-no-room-is-said', proves: ['screens-note-save-failed-hidden', 'screens-note-behind-page', 'saves-mix-forge-full', 'saves-blocked-says'], from: { coins: 900, save: (data) => { data.progression.crates = { opened: 0, gift: false }; } }, reload: true, limit: 120,
    does: 'with no room left to save, a crate bought behind a page is followed by the warning once the game is in sight again; and after the page was closed neither the coins nor the weapon changed alone',
    async play(player, _s, t) {
      await t.seconds(6); // what the world is now is written
      const coins = S().coins, bag = JSON.stringify(S().inventory.blocks);
      t.full();
      await t.page('crates');
      await t.tap('[data-testid="crate-open"]', 'Buy'); await t.seconds(0.5);
      t.ok(S().coins < coins && S().crates.opened === 1, `the crate cost ${coins - S().coins} coins and ${S().crates.opened} were opened`);
      await t.seconds(8);
      const heard = await t.heard(() => player.close(), 3);
      t.ok(heard.some((n) => n.startsWith('save.failed')), `nothing said that the game cannot be saved: ${heard.join(' | ') || 'not a word'}`);
      return { coins, bag };
    },
    async after(_p, _s, t, was) {
      t.is(S().crates.opened, 0, 'crates opened');
      t.is(S().coins, was.coins, 'coins');
      t.is(JSON.stringify(S().inventory.blocks), was.bag, 'the bag');
    },
  },
  {
    id: 'saves-another-tab-went-on', proves: ['saves-two-tabs-pad'], from: { coins: 12 }, reload: 'leaves', limit: 120,
    does: 'a second tab played this world on: this one says so, writes nothing over it, and its button opens the newer save',
    async play(_p, _s, t) {
      await t.seconds(6.5);
      const id = S()._sessionWorldId, saved_at = new Date(Date.parse(S()._slotSavedAt ?? new Date().toISOString()) + 60_000).toISOString(), mine = t.onDisk();
      if (!t.ok(mine, 'nothing was saved in six seconds')) return;
      const theirs = { ...mine, saved_at, progression: { ...mine.progression, coins: 777 } };
      await t.otherTab([[`crafty_world_save_${id}`, JSON.stringify(theirs)], ['crafty_world_saves', JSON.stringify(index().map((w) => (w.id === id ? { ...w, saved_at } : w)))]]);
      if (!t.ok(await t.soon(() => t.byId('slot-conflict-reload'), 5), 'this tab was never told')) return;
      S().addCoins(5);
      await t.seconds(7);
      t.is(t.onDisk().progression.coins, 777, 'the other tab\'s coins, seven seconds on');
      t.hands.rest();
      await t.leaves({}, () => t.tap('[data-testid="slot-conflict-reload"]', 'Reload'));
    },
    async after(_p, _s, t) { t.is(S().coins, 777, 'coins after the button'); t.is(S().slotConflict, null, 'told again'); await walks(t); },
  },
  {
    id: 'saves-settings-of-two-tabs', proves: ['screens-set-many-tabs'], from: {}, limit: 90,
    does: 'a game muted in a second tab stays muted though the look speed is changed in this older one',
    async play(player, _s, t) {
      const had = JSON.parse(localStorage.getItem('crafty_settings') ?? '{}');
      try {
        await t.otherTab([['crafty_settings', JSON.stringify({ ...had, masterMuted: true, musicVolume: 0.35 })]]);
        await t.page('settings');
        const was = S().reducedMotion;
        await t.tap('[role="switch"][aria-label="Reduced Motion"]', 'Reduced Motion'); await t.seconds(0.4);
        t.is(S().reducedMotion, !was, 'the switch');
        const now = JSON.parse(localStorage.getItem('crafty_settings') ?? '{}');
        t.is([now.masterMuted, now.musicVolume, now.reducedMotion], [true, 0.35, !was], 'muted, the music and the motion in storage');
        await t.tap('[role="switch"][aria-label="Reduced Motion"]', 'Reduced Motion');
        await player.close();
      } finally { localStorage.setItem('crafty_settings', JSON.stringify(had)); }
    },
  },
  {
    id: 'saves-settings-kept', proves: ['saves-settings-view', 'screens-sound-mute-kept'], from: {}, reload: true, limit: 120,
    does: 'muted, in Chinese, with calm motion and through the hero\'s own eyes: all of it is so when the page is opened again',
    async play(player, _s, t) {
      t.ok(await t.view('eyes'), 'the view would not change');
      await t.page('settings');
      await t.tap('[role="switch"][aria-label="Mute All"]', 'Mute All');
      if (!S().reducedMotion) await t.tap('[role="switch"][aria-label="Reduced Motion"]', 'Reduced Motion');
      await t.tap('[data-testid="locale-zh-CN"]', 'Chinese');
      t.ok(await t.soon(() => S().locale === 'zh-CN', 20), 'the Chinese words never came');
      await player.close();
    },
    async after(player, _s, t) {
      try {
        t.ok(await t.soon(() => S().locale === 'zh-CN', 20), `the language is ${S().locale}`);
        t.is([S().masterMuted, S().reducedMotion], [true, true], 'muted, and calm motion');
        t.is(t.hero()?.behind, false, 'seen from behind the hero');
        await t.seconds(3);
        t.is(t.music(), [], 'the music that plays in a muted game');
        await t.page('bag');
        t.ok(/[\u4e00-\u9fff]{2}/.test(document.querySelector('[role="dialog"]').textContent), 'the bag is not in Chinese');
        await player.close();
      } finally { S().setLocale('en'); S().setMasterMuted(false); S().setReducedMotion(false); await t.soon(() => S().locale === 'en', 10); await t.view('behind'); }
    },
  },

  // ---- one world and another
  {
    id: 'saves-new-world-is-new', proves: ['saves-wm-name-pad', 'saves-new-nothing-old', 'saves-settings-not-in-world'], from: RICH, reload: 'leaves', limit: 150,
    does: 'a new world, made under Worlds with whatever is in the hands: nothing of the old one is in it, the old one is kept as it was left, and the settings stay',
    async play(_p, _s, t) {
      S().setMusicVolume(0.3); S().addCoins(7);
      await t.page('worlds');
      await t.tap('[data-testid="world-create-new"]', 'New world'); await t.seconds(0.4);
      const name = t.byId('world-name-field')?.value;
      t.ok(name, 'the new world has no name to begin with, and these hands may have no letters');
      await t.leaves({ name }, () => t.tap('[data-testid="world-name-done"]', 'Create'));
    },
    async after(_p, _s, t, was) {
      const s = S(), fresh = window.useGameStore.getInitialState(), old = t.onDisk(SLOT);
      for (const k of ['level', 'coins', 'equipment', 'weaponTemper', 'relicTiers', 'squad', 'pup', 'binds', 'bossTier', 'bossDefeated', 'gameWon', 'litShrines', 'crates']) t.is(s[k], fresh[k], `${k} of the new world`);
      t.is([!!s.travelGear?.glider, !!s.travelGear?.flown], [false, false], 'the kite');
      t.is(Object.keys(s.runeBook.owned), [], 'runes');
      t.is(count('diamond'), fresh.inventory.blocks.diamond ?? 0, 'diamonds');
      t.is(!!s.missions?.bell?.seen, false, 'the bell was seen');
      t.ok(s.nightCount <= 1, `it is night ${s.nightCount}`);
      t.ok(Math.hypot(body().x, body().z) < 25, `they begin ${Math.hypot(body().x, body().z).toFixed(0)} m from the Hearth`);
      t.ok(s._sessionWorldId !== SLOT, 'it is the old world\'s place in storage');
      t.is([old?.progression?.level, old?.progression?.coins], [22, 647], 'the level and the coins the old world was left with');
      t.is(index().find((w) => w.id === s._sessionWorldId)?.name, was.name, 'the new world\'s name');
      t.is(s.musicVolume, 0.3, 'how loud the music was set'); S().setMusicVolume(1);
    },
  },
  {
    id: 'saves-go-to-another', proves: ['saves-wm-list', 'screens-worlds-many', 'saves-wm-twenty'], from: RICH, reload: 'leaves', limit: 180,
    does: 'of sixteen worlds the one in play comes first, the last can be reached and opened, and the one that was left is saved as it was',
    async play(_p, _s, t) {
      for (let i = 0; i < 15; i++) another(`local_corner_${i}`, `World ${i}`, { level: 2 + i, coins: 100 + i, at: 'home' });
      S().addCoins(9);
      await t.page('worlds'); await t.seconds(0.4);
      const rows = [...document.querySelectorAll('[data-testid^="world-load-"]')], last = rows.at(-1);
      t.is(rows.length, 16, 'worlds in the list');
      t.is(rows[0]?.dataset.testid, `world-load-${SLOT}`, 'the first of them');
      t.ok(rows[0]?.closest('.world')?.textContent.includes('22'), 'the first says nothing of its level');
      if (!last) return;
      const id = last.dataset.testid.replace('world-load-', '');
      await t.leaves({ id }, () => t.tap(`[data-testid="world-load-${id}"]`, 'Play on the last one'));
    },
    async after(_p, _s, t, was) {
      const n = Number(was.id.split('_').at(-1));
      t.is([S()._sessionWorldId, S().level, S().coins], [was.id, 2 + n, 100 + n], 'the world, its level and its coins');
      t.is([S().pup, S().squad.length], [null, 0], 'a pup or a squad out of the other world');
      t.is(t.onDisk(SLOT)?.progression?.coins, 649, 'coins of the world that was left');
      const rest = index().filter((w) => w.id !== was.id && w.id !== SLOT);
      for (const w of rest) localStorage.removeItem(`crafty_world_save_${w.id}`);
      localStorage.setItem('crafty_world_saves', JSON.stringify(index().filter((w) => !rest.some((r) => r.id === w.id))));
    },
  },
  {
    id: 'saves-last-one-deleted', proves: ['saves-wm-delete-last'], from: { level: 9, coins: 50 }, reload: 'leaves title', limit: 150,
    does: 'the only world deleted leads to a title that offers a first adventure, which begins, and nothing of the old one is written back',
    async play(_p, _s, t) {
      await t.page('worlds');
      const id = S()._sessionWorldId;
      await t.tap(`[data-testid="world-delete-${id}"]`, 'Delete'); await t.seconds(0.7);
      await t.leaves({ id }, () => t.tap(`[data-testid="world-delete-yes-${id}"]`, 'Delete, yes'));
    },
    async after(player, _s, t, was) {
      t.ok(t.byId('title-screen'), 'there is no title');
      t.ok(!t.byId('title-continue'), 'Continue is offered, with no world to go on with');
      t.is(localStorage.getItem(`crafty_world_save_${was.id}`), null, 'the deleted world in storage');
      await t.tap('[data-testid="title-start"]', 'Start');
      t.ok(await t.soon(() => S().gameStarted && body(), 10), 'Start began nothing');
      await player.play();
      t.is([S().level, S().coins], [1, 0], 'the level and the coins of a first adventure');
    },
  },
  {
    id: 'saves-win-again-no-room', proves: ['saves-mix-ending-new'], from: { level: 25, coins: 300, story: 3 }, limit: 120,
    does: 'the game won and no room left: Live it again says that nothing could be saved, nothing is thrown away, and the player goes on where they are',
    async play(player, _s, t) {
      await t.seconds(6);
      t.set({ endingPending: true, gameWon: true });
      if (!t.ok(await t.soon(() => document.querySelector('[data-testid="ending-choices"][data-awake]'), 30), 'the ending never offered its ways on')) return;
      const worlds = index().length;
      t.full();
      await t.tap('[data-testid="ending-again"]', 'Again'); await t.seconds(0.7);
      const asks = t.byId('ending-ask')?.textContent;
      await t.tap('[data-testid="ending-yes"]', 'Yes'); await t.seconds(2);
      t.ok(t.byId('ending-yes') && t.byId('ending-ask').textContent !== asks, 'nothing says why it did not begin');
      t.is(index().length, worlds, 'worlds in storage');
      t.ok(t.onDisk(), 'the won world is gone from storage');
      t.fits();
      await t.tap('[data-testid="ending-no"]', 'Not yet'); await t.seconds(0.6);
      await t.soon(() => document.querySelector('[data-testid="ending-choices"][data-awake]'), 5);
      await t.tap('[data-testid="ending-stay"]', 'Stay');
      t.ok(await t.soon(() => !S().endingPending, 5), 'the ending would not close');
      await player.play();
      t.is([S().level, S().coins], [25, 300], 'the level and the coins they stay with');
    },
  },
];
