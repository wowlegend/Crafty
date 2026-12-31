#!/usr/bin/env node
/**
 * village.mjs: a village that friends keep together (cloud/hall.ts own), tried from outside against a server that runs (npx wrangler dev
 * --var OPEN_WORLDS:yes --var VILLAGES:yes --var CROWD:yes), and what it cost by the server's own count.
 *   node scripts/cloud/village.mjs --at http://localhost:8787 [--minutes 10]
 * One makes it and builds, a friend comes by its link and builds on, both go, and it sleeps. A third finds all of it there.
 */
import { player, sleep } from './player.mjs';

const arg = (name, or) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : or; };
const AT = arg('--at', 'http://localhost:8787'), MINUTES = Number(arg('--minutes', 0));
const said = [];
const expect = (what, ok) => { said.push(ok); console.log(`${ok ? 'yes' : 'NO '}  ${what}`); };
const turn = async (who, n) => { for (let k = 0; k < n; k++) { for (const p of who) p.tick(); await sleep(50); } };
const used = async () => (await fetch(`${AT}/api/world?used`)).json();
const N = 1000 + Math.floor(Math.random() * 1e6), come = async (n, world) => { const p = await player(AT, N + n, undefined, world); return Object.assign(await p.enter(), { go: () => p.ws.close(), open: () => p.ws.readyState === 1 }); };

const before = await used();
const ann = await come(1, 'own'), village = ann.world;
expect('whoever starts one gets a name that nobody guesses', /^own-[A-Z2-9]{12}$/.test(village));
const X = 60, Z = 40, y = Math.round(ann.land.top(X + 0.5, Z + 0.5)), hut = [];
for (let dx = 0; dx < 5; dx++) for (let dy = 0; dy < 2; dy++) hut.push(`${X + dx}_${y + dy}_${Z}`);
ann.stand(X + 2, Z + 6);
await turn([ann], 10);
for (const k of hut) ann.set(k, 3);
await turn([ann], 20);
const bob = await come(2, village);
bob.stand(X + 2, Z + 9);
await turn([ann, bob], 20);
expect('a friend with its link is in the same one', bob.world === village && bob.friends().some((f) => f.seen) && bob.S().worldBlocks.get(hut[0]) === 3);
const stranger = await come(3);
expect('whoever steps into the open world is not sent there', /^open-\d+$/.test(stranger.world));
stranger.go();
ann.go();
await sleep(500);
const roof = `${X}_${y + 2}_${Z}`;
bob.set(roof, 3);
bob.set(hut[9], 0);
await turn([bob], 20);
expect('he builds on, and changes what she built, while she is away', bob.S().worldBlocks.get(roof) === 3 && bob.S().worldBlocks.get(hut[9]) === 0);
bob.go();
await sleep(15_000); // nobody is there: it is put away
const cat = await come(4, village), has = cat.S().worldBlocks;
await turn([cat], 10);
// What was taken down over the ground is as the land was made again: nothing is kept of it.
expect(`a third, after it slept, finds all of it (${[roof, ...hut].map((k) => has.get(k) ?? '-')})`, has.get(roof) === 3 && !has.get(hut[9]) && hut.slice(0, 9).every((k) => has.get(k) === 3));
// Whoever started it puts him out and has a new link; the old one is still good for her, and for nobody who was hardly there (tests/cloud/village.test.js has the friend who was).
const again = await come(1, village), dan = await come(6, village);
await turn([again, dan], 40);
const his = again.friends().find((f) => f.id === dan.id);
again.play.about(his.id, 'out');
await turn([again, dan], 60);
const [brief, byNew, him, other] = await Promise.all([come(2, village), come(1, village)].map((p) => p.then((q) => q.world, (e) => e.message)).concat([come(6, village), come(7, village)].map((p) => p.then(() => 'in', (e) => e.message))));
expect(`whoever started it comes in by the old link and is told the new one (${byNew === village ? 'the same' : 'another'})`, /^own-/.test(byNew) && byNew !== village);
expect(`who was put out does not (${him}), nor by the old link who was hardly there (${brief}), nor anybody new (${other})`, him.endsWith('removed') && brief.endsWith('gone') && other.endsWith('gone'));
expect('and is not told the new one as they go', again.linked() === byNew && dan.linked() === null);
// A copy is made after a minute; what is taken down after that comes back with it.
let ann2 = await come(1, village);
cat.go();
for (let k = 0; k < 90 && !ann2.copies()?.length; k++) {
  await turn([ann2], 20);
}
ann2.stand(X + 2, Z + 6);
await turn([ann2], 20);
ann2.set(hut[0], 0);
await turn([ann2], 40);
const wrecked = ann2.S().worldBlocks.get(hut[0]);
ann2.play.about(ann2.copies()?.[0]?.[0] ?? 0, 'back');
for (let k = 0; k < 10 && ann2.open(); k++) await turn([ann2], 20);
const back = await come(1, village);
expect(`it goes back to how it stood (${wrecked}, then ${back.S().worldBlocks.get(hut[0])}; ${back.copies()?.length} copies)`, wrecked === 0 && back.S().worldBlocks.get(hut[0]) === 3 && back.copies()?.length === 2);
if (!MINUTES) {
  back.play.about(0, 'end');
  await turn([back], 60);
  expect('and whoever started it ends it', !back.open() && await player(AT, N + 1, undefined, byNew).then(() => false, () => true));
} else back.go();
const none = 'own-CDFHJKMNPQRT', wrong = await player(AT, N + 5, undefined, none).then(() => 'in', () => 'out'), why = await fetch(`${AT}/api/world?why&world=${none}`);
expect('a name that nobody was given opens nothing, and says so', wrong === 'out' && why.status === 404);

if (MINUTES) { // four friends who play, by the server's own count
  await sleep(45_000);
  const start = await used(), four = [];
  for (let n = 10; n < 14; n++) four.push(await come(n, byNew));
  for (const [i, p] of four.entries()) p.stand(X + i * 3, Z + 12);
  for (let k = 0; k < MINUTES * 60 * 20; k++) {
    for (const [i, p] of four.entries()) {
      p.stand(p.at.x + Math.sin(k / 60 + i) * 0.2, p.at.z + Math.cos(k / 60 + i) * 0.2);
      if (k % 200 === i * 50) p.set(`${X + i * 3}_${y + 3 + (Math.floor(k / 200) % 20)}_${Z + 20}`, 3);
      p.tick();
    }
    await sleep(50);
  }
  for (const p of four) p.go();
  await sleep(45_000);
  const usd = (await used()).villages - start.villages;
  console.log(`four friends for ${MINUTES} minutes: $${usd.toFixed(6)}, an hour $${(usd / MINUTES * 60).toFixed(5)}; all of this run before that $${(start.villages - before.villages).toFixed(6)}`);
}
console.log(`${said.filter(Boolean).length} of ${said.length}`);
process.exit(said.every(Boolean) ? 0 : 1);
