#!/usr/bin/env node
/**
 * village-there.mjs: one step of a village's life against the site as it is live, each step on another machine: one starts it and builds and goes, a friend comes by the
 * link and builds on while nobody is there, and whoever started it comes back to all of it and ends it.
 *   node scripts/cloud/village-there.mjs --at https://crafty.neondrop.gg --step start|friend|back|end [--link own-… --who … --y …]
 * What the next step needs goes to $GITHUB_OUTPUT.
 */
import { appendFileSync } from 'node:fs';
import { player, sleep } from './player.mjs';

const arg = (name, or) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : or; };
const AT = arg('--at', 'https://crafty.neondrop.gg'), step = arg('--step'), X = 60, Z = 40;
let bad = false;
const expect = (what, ok) => { bad ||= !ok; console.log(`${ok ? 'yes' : 'NO '}  ${what}`); };
const turn = async (p, ms) => { for (let t = 0; t < ms; t += 50) { p.tick(); await sleep(50); } };
const used = async () => console.log('used today:', JSON.stringify(await (await fetch(`${AT}/api/world?used`)).json()));
const who = arg('--who', `there-${crypto.randomUUID().slice(0, 18)}`), door = await player(AT, step === 'friend' ? 5 : 3, who, arg('--link', 'own')), p = await door.enter();
const y = Number(arg('--y', Math.round(p.land.top(X + 0.5, Z + 0.5)))), hut = Array.from({ length: 10 }, (_, i) => `${X + (i % 5)}_${y + Math.floor(i / 5)}_${Z}`), roof = hut.slice(0, 5).map((k) => k.replace(`_${y}_`, `_${y + 2}_`));
const stands = (cells) => cells.filter((k) => p.S().worldBlocks.get(k) === 3).length;
console.log('by way of', (await (await fetch(`${AT}/cdn-cgi/trace`)).text()).match(/colo=\w+/)?.[0]);
await used();
p.stand(X + 2, Z + 5);
await turn(p, 2000);
if (step === 'start') {
  expect('it has a name that nobody guesses', /^own-[A-Z2-9]{12}$/.test(p.world));
  for (const k of hut) p.set(k, 3);
  await turn(p, 12_000); // it is kept every eight seconds
  expect(`a wall of ten blocks stands (${stands(hut)})`, stands(hut) === 10);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `link=${p.world}\nwho=${who}\ny=${y}\n`);
}
if (step === 'friend') {
  expect(`the friend finds the wall, with nobody there (${stands(hut)}, ${p.friends().filter((f) => f.seen).length} others)`, stands(hut) === 10 && !p.friends().some((f) => f.seen));
  expect('and is not who started it', p.copies() === null);
  for (const k of roof) p.set(k, 3);
  await turn(p, 12_000);
  expect(`and builds on (${stands(roof)})`, stands(roof) === 5);
}
if (step === 'back' || step === 'end') {
  if (step === 'back') {
    expect(`whoever started it finds both (${stands(hut)} and ${stands(roof)})`, stands(hut) === 10 && stands(roof) === 5);
    expect(`and has copies of it to go back to (${JSON.stringify(p.copies())})`, Array.isArray(p.copies()));
  }
  await sleep(2500);
  p.play.about(0, 'end');
  await turn(p, 5000);
  expect('ends it', door.ws.readyState !== 1);
  expect('and its link leads nowhere', (await fetch(`${AT}/api/world?why&world=${arg('--link')}`)).status === 404);
}
door.ws.close();
await used();
process.exit(bad ? 1 : 0);
