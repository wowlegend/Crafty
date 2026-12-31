#!/usr/bin/env node
/**
 * rude.mjs: an open world and those who do not behave, against a server that runs (npx wrangler dev --var OPEN_WORLDS:yes --var CROWD:yes).
 *   node scripts/cloud/rude.mjs --at http://localhost:8788
 * Somebody comes in as the last one leaves; a hello has no card; a socket says nothing; a word has no end; a state is not one. Those
 * who play go on, and what they built is there for whoever comes next.
 */
import { player, sleep, socket } from './player.mjs';

const i = process.argv.indexOf('--at'), AT = i > 0 ? process.argv[i + 1] : 'http://localhost:8788';
const said = [];
const expect = (what, ok) => { said.push(ok); console.log(`${ok ? 'yes' : 'NO '}  ${what}`); };

const first = await player(AT, 1);
await first.enter();
const next = await player(AT, 2);
first.ws.close();
await sleep(300);
const ann = await next.enter();
// Where no run before this one built, and the ground is near level: up a cliff nobody stands beside what they build.
const level = (x) => { const tops = [[2, 41], [1, 44], [3, 48], [3, 50], [20, 60], [22, 60], [21, 63]].map(([dx, z]) => ann.land.top(x + dx + 0.5, z + 0.5)); return Math.max(...tops) - Math.min(...tops) < 3; };
let X = 0;
for (let tries = 0; tries < 200 && !(X && level(X)); tries++) X = 120 + Math.floor(Math.random() * 400);
ann.stand(X, 40);
const turn = async (who, n) => { for (let k = 0; k < n; k++) { for (const p of who) p.tick(); await sleep(50); } };
await turn([ann], 10);
const cell = `${X + 2}_${Math.round(ann.land.top(X + 2.5, 41.5))}_41`;
ann.set(cell, 3);
await turn([ann], 10);
const bob = await (await player(AT, 3)).enter();
bob.stand(X + 1, 44);
await turn([ann, bob], 20);
expect('who came in as the last one left is in the world that others come to', bob.friends().some((f) => f.seen) && bob.S().worldBlocks.get(cell) === 3);

const noCard = await socket(AT), silent = await socket(AT), long = await socket(AT), garbage = await socket(AT), fast = await socket(AT);
noCard.send(`.${JSON.stringify({ t: 'hello', v: 5, g: 'x', who: 'x'.repeat(20) })}`);
garbage.send('.{"t":"hello","v":5,"g":{},"who":[],"card":{"name":null}}');
for (let k = 0; k < 10; k++) long.send(`+${'x'.repeat(12_000)}`);
fast.send(new ArrayBuffer(4000));
await turn([ann, bob], 240);
expect('a hello with no card is refused', noCard.shut > 0 && noCard.shut < 3000);
expect('so is one that makes no sense', garbage.shut > 0 && garbage.shut < 3000);
expect('a word with no end is cut off', long.shut > 0 && long.shut < 3000);
expect('a state that is too long, too', fast.shut > 0 && fast.shut < 3000);
expect('who says nothing does not stay', silent.shut > 9000 && silent.shut < 12_500);
bob.set(cell, 0);
await turn([ann, bob], 10);
expect('what somebody built stands, whoever strikes it', ann.S().worldBlocks.get(cell) === 3 && bob.S().worldBlocks.get(cell) === 3);
expect('and those who play go on', bob.friends().some((f) => f.seen) && ann.friends().some((f) => f.seen));

/* One whom somebody does not want to see. */
const M = 2000 + Math.floor(Math.random() * 1e6), dan = await player(AT, M), dans = await dan.enter();
dans.stand(X + 5, 52);
await turn([ann, dans], 20);
ann.play.about(dans.id, 'hide');
dan.ws.close();
await turn([ann], 20);
const back = await (await player(AT, M)).enter();
back.stand(X + 5, 52);
await turn([ann, bob, back], 20);
expect('who is hidden stays hidden when they go and come back, for the one who hid them', back.id !== dans.id && ann.hides(back.id) && !bob.hides(back.id));
back.play.about(ann.id, 'hide');
await turn([ann, back], 5);
expect('and hiding is told to nobody', !ann.hides(ann.id));

/* One who spoils it for others: three say so. */
const N = 1000 + Math.floor(Math.random() * 1e6), eve = await player(AT, N), eves = await eve.enter(), cat = await (await player(AT, N + 1)).enter();
eves.stand(X + 3, 48);
cat.stand(X + 3, 50);
await turn([ann, bob, cat, eves], 20);
ann.play.about(eves.id, 'report');
ann.play.about(eves.id, 'report');
bob.play.about(eves.id, 'report');
await turn([ann, bob, cat, eves], 40);
expect('one who is reported by two, however often, plays on', eve.ws.readyState === 1);
cat.play.about(eves.id, 'report');
await turn([ann, bob, cat], 60);
expect('by three, is out', eve.ws.readyState > 1 && !ann.friends().some((f) => f.id === eves.id));
expect('and does not come in again', await player(AT, N).then((p) => p.enter()).then(() => false, () => true));

/* What somebody wrote in blocks, who has left. */
const poet = await player(AT, N + 2), poets = await poet.enter(), Y = Math.ceil(Math.max(...[20.5, 21.5, 22.5].flatMap((x) => [ann.land.top(X + x, 60.5), ann.land.top(X + x, 63)]))) + 1, // over all of the ground there, which may be a slope
  word = [0, 1, 2].map((k) => `${X + 20 + k}_${Y}_60`), reads = (p) => word.filter((k) => p.S().worldBlocks.get(k) === 4).length;
for (const p of [poets, ann, cat]) p.stand(X + 21, 63);
await turn([ann, cat, poets], 30);
for (const k of word) poets.set(k, 4);
await turn([ann, cat, poets], 30);
const both = [reads(ann), reads(cat)];
poet.ws.close();
await turn([ann, cat], 10);
ann.play.about(0, 'builds');
await turn([ann, cat], 30);
expect(`a word in blocks goes from the page of one who asks, and stands on another's (${both}, then ${reads(ann)},${reads(cat)})`, `${both}` === '3,3' && reads(ann) === 0 && reads(cat) === 3);
const used = await (await fetch(`${AT}/api/world?used`)).json();
expect(`the hall says what the day has cost: ${JSON.stringify(used)}`, used.worlds > 0 && used.worlds < 0.05 && used.stop === 4.5);
process.exit(said.every(Boolean) ? 0 : 1);
