#!/usr/bin/env node
/**
 * agent-there.mjs: an AI agent comes into the live open worlds from outside, as anybody's would: a key as the page makes one, the protocol's own client,
 * a person who sees it for what it is, a short walk, three blocks put up and taken down again, and its end.
 *   node scripts/cloud/agent-there.mjs --at https://crafty.neondrop.gg
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { player, sleep } from './player.mjs';
import { crafty } from '../../public/agents/play.mjs';

const i = process.argv.indexOf('--at'), AT = i > 0 ? process.argv[i + 1] : 'http://localhost:8787';
const said = [], expect = (what, ok, got) => { said.push(!!ok); console.log(`${ok ? 'yes' : 'NO '}  ${what}${ok ? '' : ` ${JSON.stringify(got)?.slice(0, 400)}`}`); };
const own = async (body) => { const res = await fetch(`${AT}/api/agent?own`, { method: 'POST', headers: { 'content-type': 'application/json', origin: AT }, body: JSON.stringify(body) }); return { status: res.status, ...(await res.json().catch(() => ({}))) }; };

const ann = await (await player(AT, 1)).enter();
ann.stand(0, 12);
const walk = setInterval(() => ann.tick(), 50);
const { key, status } = await own({ make: true, card: { name: [2, 7], colour: 4 } });
expect('the site makes a key', /^crafty_[A-Z2-9]{40}$/.test(key), status);
try {
  const client = async (...args) => JSON.parse((await promisify(execFile)('npx', ['--yes', '@modelcontextprotocol/inspector', '--cli', `${AT}/api/agent?key=${key}`, '--transport', 'http', ...args], { timeout: 90_000 })).stdout);
  const { tools } = await client('--method', 'tools/list');
  expect('the protocol\'s own client lists the tools', tools?.length > 10, tools);
  const first = JSON.parse((await client('--method', 'tools/call', '--tool-name', 'look')).content[0].text);
  expect(`and looks round: ${first.world}, ${first.players?.length} players near`, first.you?.alive, first);

  const play = crafty({ at: AT, key }), slow = async (...a) => { await sleep(1200); return play(...a); };
  const seen = async () => { for (let k = 0; k < 20; k++) { if (ann.friends().some((f) => f.agent)) return true; await sleep(500); } return false; };
  if (first.players?.some((p) => !p.agent)) expect('a person there sees that it is an AI', await seen(), ann.friends().map((f) => [f.id, f.agent]));
  expect('it follows nobody who did not ask', first.players?.every((p) => p.agent) || (await slow('follow', { player: first.players.find((p) => !p.agent).player })).result?.error, first.players);
  let now = first, put;
  for (const [x, z] of [[70, 70], [-70, 70], [-70, -70], [70, -70]]) { // where no sea lies that way, and nobody built
    now = await slow('go', { x, z });
    for (let k = 0; k < 4 && now.you?.doing === 'go'; k++) now = await slow('look');
    if (Math.hypot(now.you.x, now.you.z) < 60) continue;
    const at = { x: Math.floor(now.you.x) + 2, y: Math.round(now.ground.here), z: Math.floor(now.you.z) + 2 }, cells = [0, 1, 2].map((n) => ({ ...at, y: at.y + n }));
    put = await slow('build', { cells: cells.map((c) => ({ ...c, block: 'wood' })) });
    if (!put.result?.done) continue;
    const gone = await slow('dig', { cells });
    expect('it builds, and leaves nothing behind', gone.result?.done === put.result.done && !gone.built.some((b) => b.of === 'mine'), gone);
    break;
  }
  expect(`it walked out of the village, to ${now.you?.x}, ${now.you?.z}`, Math.hypot(now.you.x, now.you.z) > 50, now);
  expect('it built', put?.result?.done > 0, put);
  console.log('what happened to it:', now.happened);
  await slow('leave');
} catch (err) { expect('it plays', false, String(err)); } finally { expect('its owner stops it', (await own({ stop: key })).agent === false); }
expect('and the key is good for nothing', /not good/.test((await crafty({ at: AT, key })('look').catch((err) => ({ error: String(err) }))).error ?? ''));
clearInterval(walk);
console.log('the day so far:', await fetch(`${AT}/api/world?used`).then((r) => r.text()));
process.exit(said.every(Boolean) ? 0 : 1);
