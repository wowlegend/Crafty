#!/usr/bin/env node
// A try, not to be landed: when does a Mac's Safari give a page no graphics card after another page of the game?
import { BROWSERS, delay, reason } from './safari.mjs';
const OLD = 'https://crafty-game.vercel.app', HOME = 'https://crafty.neondrop.gg', t0 = Date.now();
const say = (t) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s] ${t}`);
let b;
const fresh = async () => { if (b) await b.close(); b = await BROWSERS.mac(say); await b.driver.ask('POST', '/timeouts', { script: 50_000, pageLoad: 120_000 }); };
const to = (url) => b.driver.ask('POST', '/url', { url }, 60_000);
const js = (script) => b.driver.ask('POST', '/execute/sync', { script, args: [] }, 40_000);
const slow = (script) => b.driver.ask('POST', '/execute/async', { script, args: [] }, 50_000);
const until = async (script, seconds) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await delay(700)) { try { const got = await js(`return ${script}`); if (got) return got; } catch { /* asked again */ } } return null; };
const card = () => slow(`const done = arguments[arguments.length - 1], t = performance.now(); if (!navigator.gpu) done('no gpu'); else Promise.race([navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), new Promise((ok) => setTimeout(ok, 15000, 'late'))]).then((a) => done((a === 'late' ? 'late' : a ? 'card' : 'null') + ' in ' + Math.round(performance.now() - t) + ' ms'), (e) => done(String(e)));`).catch(reason);
const TITLE = '[data-testid="title-start"], [data-testid="title-continue"]';
/** Start, and whether a world comes. */
async function play(what, at) {
  if (!await until(`location.origin === '${at}' && !!document.querySelector('${TITLE}')`, 90)) { say(`${what}: no title at ${at}`); return false; }
  say(`${what}: title at ${new URL(at).host}; its card: ${await card()}`);
  await js(`document.querySelector('${TITLE}').click()`);
  const how = await until(`document.querySelector('[data-testid="no-card"]') ? 'NO CARD' : document.querySelector('.hud, [data-touch-layer], [data-testid="resume-button"]') ? 'plays' : ''`, 60);
  await delay(5000);
  const after = await js(`return document.querySelector('[data-testid="no-card"]') ? 'NO CARD' : 'plays'`).catch(reason);
  say(`${what}: ${how}, five seconds on ${after}`);
  return after === 'plays';
}
async function heal(what, at) {
  for (let i = 0; i < 4; i++) { say(`${what}: asked again ${i * 4} s on: ${await card()}`); await delay(4000); }
  await b.driver.ask('POST', '/refresh', {}, 60_000).catch(() => js('location.reload()'));
  await delay(2000);
  say(`${what}: after a reload ${await play(`${what}, reloaded`, at) ? 'it plays' : 'still nothing'}`);
}
const sum = {};
const way = (first, then, at) => async (w) => { if (first) { await to(first); await play(`${w}, first`, new URL(first).origin); } await to(then); const ok = await play(w, at); (sum[w] ??= []).push(ok ? 'plays' : 'NOTHING'); if (!ok) await heal(w, at); };
const tries = {
  'the old one alone': way(null, `${OLD}/?stay`, OLD), 'the new one alone': way(null, `${HOME}/`, HOME),
  'the old one played, then the old one again': way(`${OLD}/?stay`, `${OLD}/?stay&again`, OLD), 'the new one played, then the new one again': way(`${HOME}/`, `${HOME}/?again`, HOME),
  'the old one played, then the new one': way(`${OLD}/?stay`, `${HOME}/`, HOME), 'the old one played, then moved': way(`${OLD}/?stay`, `${OLD}/?move`, HOME),
  'moved, nothing played': way(null, `${OLD}/?move`, HOME),
};
for (let n = 1; n <= 3; n++) for (const [what, go] of Object.entries(tries)) { if (Date.now() - t0 > 33 * 60_000) break; try { await fresh(); say(`${n}: ${b.system}`); await go(what); } catch (e) { say(`${what}: STOPPED ${reason(e)}`); } }
await b?.close();
console.log(JSON.stringify(sum, null, 1));
process.exit(0);
