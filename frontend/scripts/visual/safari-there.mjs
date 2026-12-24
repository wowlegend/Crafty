#!/usr/bin/env node
/**
 * safari-there.mjs: a stranger opens the game at the address it stands at (--site), in the Mac's Safari and in an iPhone's: the title comes,
 * Start puts them in the world, the music and the friends' door answer, and a reload finds them again. safari.mjs plays the build of this
 * checkout; this one sees what the address itself does: its files, its headers, a check that wants to know whether they are a person.
 *   node scripts/visual/safari-there.mjs --site https://crafty.neondrop.gg [--only mac,iphone] [--out dir]
 * Exit 0 both played it, 1 one did not, 3 this machine could not try.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { standInPointerLock } from './_probe.mjs';
import { BROWSERS, CannotTry, URL_, delay, reason } from './safari.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const OUT = resolve(arg('out', 'safari-there')), ONLY = arg('only', 'mac,iphone').split(',');
const START = '[data-testid="title-start"], [data-testid="title-continue"]', PLAY = '.hud, [data-touch-layer]';
mkdirSync(OUT, { recursive: true });

/** Play it in one browser; what was wrong, or null. */
async function visit(name) {
  const t0 = Date.now(), say = (text) => console.log(`${name} [${Math.round((Date.now() - t0) / 1000)}s] ${text}`);
  const b = await BROWSERS[name](say);
  const js = (script, ms = 30_000) => b.driver.ask('POST', '/execute/sync', { script, args: [] }, ms);
  const slow = (script, ms = 60_000) => b.driver.ask('POST', '/execute/async', { script, args: [] }, ms);
  const shoot = async (what, drawn = true) => {
    await b.picture(join(OUT, `${name}-${what}.png`)).catch((e) => say(`no picture: ${reason(e)}`));
    if (!drawn) return;
    // GitHub's Mac shows an empty page in both of its pictures, so the page is asked for what it drew.
    const drew = await slow(`const done = arguments[arguments.length - 1], c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      let n = 0, best = ''; const look = () => { requestAnimationFrame(look); if (!c) return done(''); const d = c.toDataURL('image/jpeg', 0.7); if (d.length > best.length) best = d; if (++n === 20) done(best); }; look();`).catch(reason);
    if (String(drew).startsWith('data:image/')) writeFileSync(join(OUT, `${name}-${what}-drawn.jpg`), Buffer.from(drew.split(',')[1], 'base64')); else say(`nothing drawn to show: ${String(drew).slice(0, 200)}`);
  };
  /** A mouse's press on what `selector` finds, one the browser believes: only such a press may ask for the pointer. */
  const press = async (selector) => {
    const at = await js(`const r = document.querySelector('${selector}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`);
    await b.driver.press({ kind: 'mouse', x: at[0], y: at[1] });
  };
  const until = async (script, what, seconds) => {
    let last = '';
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await delay(1500)) {
      try { if (await js(`return ${script}`)) return; last = ''; } catch (e) { last = reason(e); if (!b.driver.alive) break; }
    }
    throw new Error(`no ${what} after ${seconds} s ${last}; the page says: ${String(await js('return document.title + " | " + document.body.innerText.slice(0, 300)').catch(reason)).replaceAll('\n', ' ')}`);
  };
  const start = async (again) => {
    await until(`!!document.querySelector('${START}')`, again ? 'title after the reload' : 'title', 120);
    await delay(3000);
    if (again && await js('return !!navigator.gpu')) await until(`!!document.querySelector('[data-testid="title-continue"]')`, 'way back into the world', 20);
    await shoot(again ? '3-back' : '1-title', false);
    if (!await js('return !!navigator.gpu')) { await until(`!!document.querySelector('[data-testid="no-card"]')`, 'word that it has no card to draw with', 30); say('no card in a simulator, and the page says so'); return; }
    const button = again ? '[data-testid="title-continue"]' : START;
    if (b.hands === 'mouse') {
      await press(button);
      // A Mac with nobody at it does not always give the pointer up to a page: the game then waits for one more press.
      const waits = '!!document.querySelector(\'[data-testid="resume-button"]\')';
      const up = await until(`${waits} || !!document.querySelector('${PLAY}')`, 'land', 150).then(() => js(`return ${waits}`));
      if (up) { await delay(1000); await press('[data-testid="resume-button"]'); await delay(2000); }
      const lock = await js('return !!document.pointerLockElement');
      say(`the pointer is ${lock ? "the game's" : 'not given to it here, so stood in for'}`);
      if (!lock) await js(`(${standInPointerLock})(); setInterval(() => document.dispatchEvent(new Event('pointerlockchange')), 300);`);
    } else await js(`document.querySelector('${button}').click()`);
    await until(`!!document.querySelector('${PLAY}') && [...document.querySelectorAll('canvas')].some((c) => c.clientWidth > 300)`, 'world', 150);
    await delay(12_000);
    await shoot(again ? '4-again' : '2-play');
  };
  try {
    say(b.system);
    if (!b.driver) { // no hand to play it with, but its first screen can still be looked at
      await b.go();
      await delay(60_000);
      await shoot('1-title');
      throw new CannotTry(`no driver: ${b.noDriver}`);
    }
    await b.driver.ask('POST', '/timeouts', { script: 50_000, pageLoad: 120_000 });
    await b.go();
    await start(false);
    const asked = await slow(`const done = arguments[arguments.length - 1];
      Promise.all([fetch('/music/day.mp3', { headers: { range: 'bytes=100-199' } }).then((r) => r.status), fetch('/api/coop').then((r) => r.status),
        new Promise((ok) => { const a = new Audio('/music/day.mp3'); a.oncanplay = () => ok('plays'); a.onerror = () => ok('no'); a.load(); setTimeout(() => ok('waits'), 15000); })]).then((v) => done(v.join()), (e) => done(String(e)));`);
    say(`the music in parts, the friends' door, the music as Safari takes it: ${asked}`);
    if (!asked.startsWith('206,200,') || asked.endsWith('no')) throw new Error(`the server answered ${asked}`);
    say(`build ${await js('return document.querySelector("meta[name=build]")?.content')}, card ${await js('return !!navigator.gpu')}`);
    await b.driver.ask('POST', '/refresh', {}, 60_000).catch(() => js('location.reload()'));
    await delay(3000);
    await start(true);
    say('played, and came back');
    return null;
  } catch (e) {
    await shoot('stopped', false);
    say(`the page says: ${String(await js('return document.title + " | " + location.href + " | " + document.body.innerText.slice(0, 600)').catch(reason)).replaceAll('\n', ' ')}`);
    say(`${e instanceof CannotTry ? 'COULD NOT TRY' : 'WRONG'} ${reason(e)}`);
    return e;
  } finally { await b.close(); }
}

console.log(URL_);
let code = 0;
for (const name of ONLY) {
  const e = await visit(name).catch((err) => { console.log(`${name} COULD NOT TRY ${reason(err)}`); return err; });
  if (e) code = Math.max(code, e instanceof CannotTry ? 3 : 1);
}
process.exit(code);
