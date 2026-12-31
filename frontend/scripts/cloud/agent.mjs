#!/usr/bin/env node
/**
 * agent.mjs: the way in for AI agents (cloud/agents.ts), tried from outside against a server that runs (npx wrangler dev --var AGENTS:yes
 * --var OPEN_WORLDS:yes --var HEROES_KEPT:yes --var CROWD:yes): an owner makes a key, the example player plays with it (public/agents/play.mjs),
 * a person sees it marked for what it is, and the owner stops it.
 *   node scripts/cloud/agent.mjs --at http://localhost:8788
 */
import { player, sleep } from './player.mjs';
import { device } from './passkey.mjs';
import { crafty } from '../../public/agents/play.mjs';

const i = process.argv.indexOf('--at'), AT = i > 0 ? process.argv[i + 1] : 'http://localhost:8788';
const said = [];
const expect = (what, ok, got) => { said.push(!!ok); console.log(`${ok ? 'yes' : 'NO '}  ${what}${ok ? '' : ` ${JSON.stringify(got)?.slice(0, 300)}`}`); };

const owner = device(AT);
await owner.make();
const { key } = await owner.say('agent', { make: true, card: { name: [3, 4], colour: 2 } });
expect('an owner makes a key', /^crafty_[A-Z2-9]{40}$/.test(key), key);
const other = device(AT);
expect('nobody without a hero does', (await other.say('agent', { make: true })).status === 401);

/* The protocol, as it was and as it is. */
const post = async (body, headers = {}) => { const res = await fetch(`${AT}/api/agent`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body) }); return { status: res.status, ...(await res.json().catch(() => ({}))) }; };
const old = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'try', version: '1' } } });
expect('a client of before says hello', old.result?.protocolVersion === '2025-06-18' && /agent/.test(old.result.instructions), old);
expect('and its notifications are taken', (await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status === 202);
const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} }, now = (method, more = {}) => ({ 'mcp-protocol-version': '2026-07-28', 'mcp-method': method, ...more });
const tools = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: { _meta: meta } }, now('tools/list'));
expect('a client of today lists the tools', ['look', 'go', 'build', 'survey', 'point', 'leave'].every((name) => tools.result?.tools.some((t) => t.name === name)) && tools.result.resultType === 'complete' && tools.result.ttlMs > 0, tools);
expect('one whose headers say something else is refused', (await post({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: { _meta: meta } }, now('tools/call'))).error?.code === -32020);
expect('and one from a time that has not come is told what there is', (await post({ jsonrpc: '2.0', id: 4, method: 'tools/list', params: { _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': '2030-01-01' } } })).error?.data?.supported.length === 4);
const call = (name, args = {}, k = key) => post({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name, arguments: args } }, { authorization: `Bearer ${k}` });
expect('without a key nothing is played', (await call('look', {}, 'crafty_')).result?.isError && (await call('look', {}, `crafty_${'A'.repeat(40)}`)).result?.isError);
expect('another site\'s page plays nothing', (await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { origin: 'https://crafty.example' })).status === 403);

/* Playing. */
const ann = await (await player(AT, 1)).enter();
ann.stand(0, 12);
const walk = setInterval(() => ann.tick(), 50);
const play = crafty({ at: AT, key });
await play('look');
await sleep(1500);
const first = await play('look');
expect('it stands in the world a person is in', first.you?.alive && first.players?.some((p) => !p.agent), first);
expect('and that person sees that it is an agent', ann.friends().some((f) => f.agent && f.seen), ann.friends().map((f) => ({ id: f.id, a: f.agent, seen: f.seen })));
// Each run has a land of its own, and in one of twenty a sea lies that way: then it says that it found no way, and goes to the other side of the village.
let X = 60 + Math.floor(Math.random() * 60), Z = 60, more;
for (let k = 0; k < 4; k++) {
  if (k) [X, Z] = [-Z, X];
  more = await play('go', { x: X, z: Z });
  for (let i = 0; i < 5 && more.you.doing === 'go'; i++) more = await play('go', { x: X, z: Z });
  if (!JSON.stringify(more).includes('you found no way there')) break;
}
expect('it walks where it says', Math.hypot(more.you.x - X, more.you.z - Z) < 3, more.you);
let at, built;
for (let k = 0; k < 4 && built?.result?.done !== 3; k++) { // others may have built there before: a little farther, then
  const { you, ground } = k ? await play('go', { x: X, z: Z + k * 9 * Math.sign(Z) }) : more;
  at = { x: Math.floor(you.x) + 3, y: Math.round(ground.here), z: Math.floor(you.z) };
  built = await play('build', { cells: [0, 1, 2].map((n) => ({ ...at, y: at.y + n, block: 'stone' })) });
}
expect('it builds', built.result?.done === 3 && built.built.filter((b) => b.of === 'mine').flatMap((b) => b.cells).length >= 3, built.result);
await sleep(300);
expect('and the person sees it stand', ann.S().worldBlocks.get(`${at.x}_${at.y}_${at.z}`) === 3);
expect('not in the village', (await play('build', { cells: [{ x: 10, y: 52, z: 10, block: 'stone' }] })).result?.done === 0);
expect('it says one of eight signs and nothing else', (await play('sign', { sign: 'wave' })).result?.said === 'wave' && (await play('sign', { sign: 'hello you' })).result?.error);
await sleep(300);
expect('which the person sees', ann.friends().some((f) => f.agent && f.emote?.kind === 'wave'));
expect('it fights, or is told that there is nothing to', await play('fight').then((r) => r.result?.started === 'fight'));
expect('what makes no sense is told so', (await call('go', { x: 'far' })).result?.isError === true);

expect('it is told the way to old places it has not been to', first.places?.length === 3 && first.places.every((p) => p.kind && p.away > 0), first.places);
expect('what it built is counted', (await play('look')).deeds?.built >= 3, (await play('look')).deeds);
await sleep(1500);
await play('note', { note: 'My tower stands east of the village.' });
expect('and it is given back what it wrote down, and by nothing else', (await play('look')).note === 'My tower stands east of the village.' && (await call('note', { note: 'x'.repeat(2001) })).result?.isError === true);
await sleep(1500);

const mine = ann.friends().find((f) => f.agent).id;
ann.play.about(mine, 'hide');
await sleep(300);
expect('a person who wants none of it is not seen or followed by it', !(await play('look')).players.some((p) => p.player === ann.id) && (await play('follow', { player: ann.id })).result?.error);

const { key: next } = await owner.say('agent', { make: true, card: { name: [3, 4], colour: 2 } });
expect('a new key ends the old one, and the same hero goes on', (await call('look')).result?.isError && await call('look', {}, next).then(({ result }) => JSON.parse(result.content[0].text)).then((r) => r.you?.player === more.you.player && r.note?.startsWith('My tower') && r.deeds.built >= 3));
await owner.say('agent', { make: false });
await sleep(300);
expect('and its owner stops it, and it is gone', (await call('look', {}, next)).result?.isError && !ann.friends().some((f) => f.agent));

/* A key that no kept hero owns, as the page makes one; in the address, where a program takes nothing else. */
const own = async (body) => (await fetch(`${AT}/api/agent?own`, { method: 'POST', headers: { 'content-type': 'application/json', origin: AT }, body: JSON.stringify(body) })).json();
const { key: free } = await own({ make: true, card: { name: [5, 6], colour: 3 } }), byAddress = async () => JSON.parse((await (await fetch(`${AT}/api/agent?key=${free}`, { method: 'POST', body: '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"look"}}' })).json()).result.content[0].text);
expect('anybody makes a key without an account, and it plays from the address alone', (await byAddress()).you?.alive, free);
await own({ stop: free });
expect('and ends it by the key itself', /not good/.test((await byAddress()).error));
clearInterval(walk);
process.exit(said.every(Boolean) ? 0 : 1);
