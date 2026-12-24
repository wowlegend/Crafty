#!/usr/bin/env node
/**
 * move-there.mjs: a player with worlds at the game's old address comes to the new one, at the real addresses, in real browsers. Their browser is
 * given every save the game ever wrote (tests/saves), one with a field nobody knows, one with a great house, and plays on in the newest at the
 * old address. Then the old address is opened, and what the new one holds is compared with what was there, field for field of each save. It goes a
 * second time, and looks at the old address again: nothing twice, nothing gone.
 *   node scripts/visual/move-there.mjs [--from https://crafty-game.vercel.app] [--only chrome,firefox,webkit,mac,iphone] [--open] [--out dir]
 * Without --open it asks for the move with `?move`, as before the new address takes players; with it, it opens the plain address.
 * Exit 0 all came over, 1 not, 3 this machine could not try.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { BROWSERS, CannotTry, delay, reason } from './safari.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const OLD = arg('from', 'https://crafty-game.vercel.app'), HOME = 'https://crafty.neondrop.gg', OUT = resolve(arg('out', 'move-there')), ONLY = arg('only', 'chrome,firefox,mac,iphone').split(',');
const GOES = process.argv.includes('--open') ? `${OLD}/` : `${OLD}/?move`, QUIET = '/apple-touch-icon.jpg'; // a page of the address that is not the game
const SAVES = new URL('../../tests/saves/', import.meta.url);
mkdirSync(OUT, { recursive: true });

const worlds = readdirSync(SAVES).filter((f) => f.endsWith('.json')).sort().map((f, i) => ({ ...JSON.parse(readFileSync(new URL(f, SAVES), 'utf8')), id: `local_${1700000000000 + i}`, name: f.slice(11, -5), is_owner: true }));
worlds[0] = { ...worlds[0], name: '\u9b54\u6cd5\u9547', saved_at: worlds[0].saved_at ?? worlds[0].created_at, landKept: { by: 'a later version' } };
const house = structuredClone(worlds[1]);
house.world_data = { ...house.world_data, blocks: Array.from({ length: 40_000 }, (_, i) => [`${(i % 200) - 100}_${30 + Math.floor(i / 8000)}_${Math.floor(i / 200) % 40}`, 1 + ((i * 7) % 20)]) };
worlds.push({ ...house, id: 'local_1700000000099', name: 'a great house' });

/** What a browser keeps that is the player's, as text. */
const KEPT = `return Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^crafty_world_save|^crafty_settings$|^crafty\\.hero$|^crafty-view$/.test(k)))`;
const byAge = (kept) => Object.fromEntries(Object.entries(kept).filter(([k]) => k.startsWith('crafty_world_save_')).sort());

/** One browser: `to` an address, `js` asked of its page. */
async function open(name, say) {
  if (['chrome', 'firefox', 'webkit'].includes(name)) { // webkit: Safari's own engine, as an iPhone shows it, on a machine that is no Mac
    const by = await import('@playwright/test'), { softCard, takeSoftCard } = await import('../../tests/_support/softCard.js');
    const soft = process.platform === 'linux' && name === 'chrome' ? softCard() : null, engine = { chrome: by.chromium, firefox: by.firefox, webkit: by.webkit }[name];
    const browser = await engine.launch(soft ?? { headless: process.platform === 'linux' }), context = await browser.newContext(name === 'webkit' ? by.devices['iPhone 15 Pro Max'] : { viewport: { width: 1200, height: 760 } });
    if (soft) await context.addInitScript(takeSoftCard);
    let page = await context.newPage();
    page.on('pageerror', (e) => say(`the page threw: ${reason(e)}`));
    return {
      /** Away from a game that is played: a machine with no card takes minutes over the frames it has begun. */
      again: async () => { const was = page; page = await context.newPage(); await was.close(); },
      /** Another player of the same kind, with a storage of their own. */
      other: async (before = () => {}) => {
        const theirs = await browser.newContext(name === 'webkit' ? by.devices['iPhone 15 Pro Max'] : { viewport: { width: 1200, height: 760 } });
        if (soft) await theirs.addInitScript(takeSoftCard);
        await before(theirs);
        return { context: theirs, page: await theirs.newPage() };
      },
      system: `${name} ${browser.version()}`, to: (url) => page.goto(url, { waitUntil: 'commit' }).catch((e) => { if (!/interrupted|aborted/i.test(e.message)) throw e; }),
      js: (script, args = []) => page.evaluate(([s, a]) => new Function(...a.map((_, i) => `a${i}`), s.replaceAll(/arguments\[(\d)\]/g, 'a$1'))(...a), [script, args]),
      picture: (file) => page.screenshot({ path: file, timeout: 60_000 }), press: (selector) => (soft ? page.evaluate((s) => document.querySelector(s).click(), selector) : page.click(selector, { timeout: 60_000 })), close: () => browser.close(),
    };
  }
  const b = await BROWSERS[name](say);
  if (!b.driver) { await b.close(); throw new CannotTry(`no driver: ${b.noDriver}`); }
  await b.driver.ask('POST', '/timeouts', { script: 50_000, pageLoad: 120_000 });
  return {
    system: b.system, phone: name === 'iphone', to: (url) => b.driver.ask('POST', '/url', { url }, 60_000), js: (script, args = []) => b.driver.ask('POST', '/execute/sync', { script, args }, 60_000),
    picture: b.picture, press: (selector) => b.driver.ask('POST', '/execute/sync', { script: `document.querySelector('${selector}').click()`, args: [] }, 30_000), close: b.close,
  };
}

/** Those for whom the way is another one: who opens the game by a home screen icon, who has worlds at both addresses, and who comes while the
 *  new address does not answer. */
async function others(b, say, name) {
  const [first, second] = worlds, at = (page, origin, what) => page.waitForFunction((o) => location.origin === o && document.querySelector('[data-testid="title-screen"]'), origin, { timeout: 120_000 }).catch(() => { throw new Error(`${what}: no title at ${origin}, but ${page.url().slice(0, 100)}`); });
  const give = async (page, origin, list) => {
    await page.goto(origin + QUIET);
    await page.evaluate((all) => { localStorage.setItem('crafty_world_saves', JSON.stringify(all.map((w) => ({ id: w.id, name: w.name, created_at: w.created_at, saved_at: w.saved_at, is_owner: true })))); for (const w of all) localStorage.setItem(`crafty_world_save_${w.id}`, JSON.stringify(w)); }, list);
  };
  const levels = async (page, origin) => { await page.goto(origin + QUIET); return page.evaluate(() => JSON.parse(localStorage.getItem('crafty_world_saves') ?? '[]').map((w) => JSON.parse(localStorage.getItem(`crafty_world_save_${w.id}`)).progression?.level).sort((x, y) => x - y)); };
  const is = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)} and not ${JSON.stringify(want)}`); };
  const world = (w, level) => ({ ...w, saved_at: w.saved_at ?? w.created_at, progression: { ...w.progression, level } }), way = (page) => page.waitForFunction(() => document.querySelector('[data-testid="title-move"]')?.textContent, null, { timeout: 30_000 }).then((h) => h.jsonValue());

  const icon = await b.other((c) => c.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true })));
  await give(icon.page, OLD, [world(first, 3), world(second, 9)]);
  await icon.page.goto(GOES.replace('?move', ''));
  await at(icon.page, OLD, 'by the icon');
  const said = GOES.includes('?move') ? null : await way(icon.page);
  await icon.page.screenshot({ path: join(OUT, `${name}-icon.png`), timeout: 60_000 }).catch(() => {});
  if (said) {
    await icon.page.evaluate(() => document.querySelector('[data-testid="title-move"]').click());
    await at(icon.page, HOME, 'by the icon, after its line was pressed');
    is([await levels(icon.page, HOME), await levels(icon.page, OLD)], [[3, 9], [3, 9]], 'by the icon');
  }
  say(`by the icon the game plays where it was, and its title says: "${said}"${said ? '; pressed, it brings the worlds' : ''}`);
  await icon.context.close();

  const both = await b.other();
  await give(both.page, OLD, [world(first, 3), world(second, 9)]);
  await give(both.page, HOME, [{ ...world(second, 12), saved_at: '2026-12-24T20:00:00.000Z' }, { ...world(first, 5), id: 'local_1800000000000' }]);
  await both.page.goto(GOES, { waitUntil: 'commit' }).catch(() => {});
  await at(both.page, HOME, 'with worlds at both');
  is([await levels(both.page, HOME), await levels(both.page, OLD)], [[3, 5, 9, 12], [3, 9]], 'with worlds at both');
  say('worlds at both addresses: all four are there, none was written over');
  await both.context.close();

  // Moved once, and then the old address was played on: that state goes on at the new one, or stands beside what was played there.
  const back = await b.other(), later = (w, level, day) => ({ ...world(w, level), saved_at: `2026-12-${day}T20:00:00.000Z` }), go = async () => { await back.page.goto(GOES, { waitUntil: 'commit' }).catch(() => {}); await at(back.page, HOME, 'moved again'); };
  await give(back.page, OLD, [world(first, 3), world(second, 9)]);
  await go();
  await give(back.page, OLD, [later(second, 14, 25), world(first, 3)]);
  await go();
  is([await levels(back.page, HOME), await levels(back.page, OLD)], [[3, 14], [3, 14]], 'moved again, played at the old one since');
  await give(back.page, HOME, [later(second, 20, 26), world(first, 3)]);
  await give(back.page, OLD, [later(second, 15, 27), world(first, 3)]);
  await go();
  is([await levels(back.page, HOME), await levels(back.page, OLD)], [[3, 15, 20], [3, 15]], 'moved again, played at both since');
  say('moved once, then played on at the old address: that comes along the next time, and what was played at the new one stands beside it');
  await back.context.close();

  const cut = await b.other((c) => c.route(`${HOME}/**`, (r) => r.abort()));
  await give(cut.page, OLD, [world(first, 3), world(second, 9)]);
  await cut.page.goto(`${OLD}/`);
  await at(cut.page, OLD, 'with the new address gone');
  await cut.page.waitForSelector('[data-testid="title-continue"]', { state: 'attached', timeout: 30_000 });
  is(await levels(cut.page, OLD), [3, 9], 'with the new address gone');
  // Gone halfway: it said that it takes players, and then its page did not come. The next opening is played where it was.
  await cut.context.unroute(`${HOME}/**`);
  let halfway = true;
  await cut.context.route(`${HOME}/**`, (r) => (halfway && r.request().url().endsWith('/home.json') ? r.fulfill({ json: { open: true }, headers: { 'access-control-allow-origin': '*' } }) : r.abort()));
  await cut.page.goto(`${OLD}/`, { waitUntil: 'commit' }).catch(() => {});
  await cut.page.waitForTimeout(8000);
  halfway = false;
  await cut.page.goto(`${OLD}/`);
  await at(cut.page, OLD, 'after the new address went halfway');
  is(await levels(cut.page, OLD), [3, 9], 'after the new address went halfway');
  say('while the new address does not answer, and after it went halfway, the old one plays on with all its worlds');
  await cut.context.close();
}

async function move(name) {
  const t0 = Date.now(), say = (text) => console.log(`${name} [${Math.round((Date.now() - t0) / 1000)}s] ${text}`), b = await open(name, say);
  const until = async (script, what, seconds) => {
    let last = '';
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await delay(1000)) { try { if (await b.js(`return ${script}`)) return; last = ''; } catch (e) { last = reason(e); } }
    throw new Error(`no ${what} after ${seconds} s ${last}; at ${await b.js('return location.href.slice(0, 200) + " | " + document.body?.innerText.slice(0, 300)').catch(reason)}`);
  };
  const title = (at) => until(`location.origin === '${at}' && !!document.querySelector('[data-testid="title-screen"]')`, `title at ${at}`, 150);
  const kept = async (at) => { await b.to(at + QUIET); await until(`location.origin === '${at}' && location.pathname === '${QUIET}' && document.readyState === 'complete'`, `quiet page at ${at}`, 60); return b.js(KEPT); };
  const shoot = (what) => b.picture(join(OUT, `${name}-${what}.png`)).catch((e) => say(`no picture: ${reason(e)}`));
  let draws = !b.phone;
  try {
    say(b.system);
    await kept(OLD);
    if (draws) { // the Macs that GitHub lends give Safari none
      await b.js(`window.isCard = undefined; Promise.resolve(navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })).then((a) => { window.isCard = !!a; }, () => { window.isCard = false; });`);
      await until('window.isCard !== undefined', 'word of its card', 20);
      if (!await b.js('return window.isCard')) { draws = false; say('no graphics card for this browser here: its worlds are looked at, not its play'); }
    }
    await b.js(`const all = arguments[0]; localStorage.setItem('crafty_world_saves', JSON.stringify(all.map(({ id, name, created_at, saved_at }) => ({ id, name, created_at, saved_at, is_owner: true })).sort((x, y) => ((x.saved_at ?? x.created_at) < (y.saved_at ?? y.created_at) ? 1 : -1))));
      for (const w of all) localStorage.setItem('crafty_world_save_' + w.id, JSON.stringify(w)); localStorage.setItem('crafty.hero', 'spellblade'); localStorage.setItem('crafty_onboarded', '1');`, [worlds]);
    await b.to(`${OLD}/?stay`);
    await title(OLD);
    say(`the old address, build ${await b.js('return document.querySelector("meta[name=build]")?.content')}, with ${await b.js('return JSON.parse(localStorage.getItem("crafty_world_saves")).length')} worlds`);
    if (draws) { // played on there, so that one of them is a save this version wrote
      const first = await b.js('const w = JSON.parse(localStorage.getItem("crafty_world_saves"))[0]; return [w.id, w.saved_at]');
      await b.press('[data-testid="title-continue"]');
      await until(`JSON.parse(localStorage.getItem('crafty_world_saves')).some((w) => w.id === '${first[0]}' && w.saved_at !== '${first[1]}')`, 'save of the world played there', 150).then(() => say('played there, and saved'), (e) => say(`not played there: ${reason(e)}`));
      await b.again?.();
    }
    const before = await kept(OLD), count = Object.keys(byAge(before)).length;
    writeFileSync(join(OUT, `${name}-before.json`), JSON.stringify(before));
    const left = Date.now();
    await b.to(GOES);
    await title(HOME);
    say(`at the new address after ${((Date.now() - left) / 1000).toFixed(1)} s, build ${await b.js('return document.querySelector("meta[name=build]")?.content')}: "${await b.js('return document.querySelector("[data-testid=title-notice]")?.innerText ?? ""')}", address ${await b.js('return location.href.slice(0, 120)')}`);
    await delay(4000);
    await shoot('1-came');
    if (draws) {
      await b.press('[data-testid="title-continue"]');
      await until(`!!document.querySelector('.hud, [data-touch-layer], [data-testid="resume-button"]')`, 'world to go on in', 200);
      await delay(6000);
      if (!b.again || process.platform !== 'linux') await shoot('2-plays');
      say('the world goes on there');
      await b.again?.();
    }
    /** The keys of `a` whose value `z` does not hold whole. */
    const same = (a, z) => Object.keys(a).filter((k) => { try { const was = JSON.parse(a[k]); return Array.isArray(was) || typeof was !== 'object' ? a[k] !== z[k] : !isDeepStrictEqual(was, Object.fromEntries(Object.keys(was).map((f) => [f, JSON.parse(z[k])[f]]))); } catch { return a[k] !== z[k]; } });
    const there = await kept(HOME), newest = !draws ? null : JSON.parse(before.crafty_world_saves)[0].id;
    // Saved again since, as it was played there: that one is looked at by what it says of the player.
    const differ = same(byAge(before), there).filter((k) => k !== `crafty_world_save_${newest}`);
    if (differ.length || Object.keys(byAge(there)).length !== count) throw new Error(`not the same: ${differ.join(', ')}; ${Object.keys(byAge(there)).length} of ${count} worlds`);
    if (there['crafty.hero'] !== 'spellblade') throw new Error(`the hero is ${there['crafty.hero']}`);
    say(`${count} worlds came over as they were, and the hero`);
    await b.to(GOES);
    await title(HOME);
    const again = Object.keys(byAge(await kept(HOME))).length, stayed = same(before, await kept(OLD));
    if (again !== count) throw new Error(`opened again, ${again} worlds of ${count}`);
    if (stayed.length) throw new Error(`the old address changed: ${stayed.join(', ')}`);
    say('opened again: nothing twice; and the old address keeps all it had');
    if (b.other) await others(b, say, name);
    return null;
  } catch (e) { await shoot('stopped'); say(`${e instanceof CannotTry ? 'COULD NOT TRY' : 'WRONG'} ${reason(e)}`); return e; } finally { await b.close().catch(() => {}); }
}

let code = 0;
for (const name of ONLY) {
  const e = await move(name).catch((err) => { console.log(`${name} COULD NOT TRY ${reason(err)}`); return err instanceof CannotTry ? err : new CannotTry(reason(err)); });
  if (e) code = Math.max(code, e instanceof CannotTry ? 3 : 1);
}
process.exit(code);
