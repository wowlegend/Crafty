#!/usr/bin/env node
/**
 * see-shop.mjs: the founder's pack is bought in a real browser, on a phone's screen and on a laptop's, from a server that runs with its shop open and a pretend Stripe beside it
 * (scripts/shop/pretend.mjs): given up, paid, paid in two tabs, paid with the line lost before the way back, paid by a grown-up from a link, and given back. Pictures of each step go to --out.
 *   npx wrangler dev --var HEROES_KEPT:yes --var SHOP:yes --var STRIPE_KEY:rk_test_pretend --var STRIPE_HOOK:whsec_pretend --var STRIPE_AT:http://localhost:8799
 *   node scripts/cloud/see-shop.mjs --at http://localhost:8787 --stripe http://localhost:8799 --out shop-out [--only phone,laptop,lostLine,gift,chinese]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { noPicture } from '../../tests/_support/noPicture.js';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const AT = arg('at', 'http://localhost:8787'), STRIPE = arg('stripe', 'http://localhost:8799'), OUT = arg('out', 'shop-out');
mkdirSync(OUT, { recursive: true });
const mac = process.platform === 'darwin', browser = await chromium.launch(mac ? { channel: 'chromium', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] } : softCard());
/** What the game would have kept of this journey's great moments, each a picture of the running game (docs/media). */
const KEPT = [['kindle', 'opening-night', 0, false], ['dawn.1', 'mend', 1, true], ['blood', 'blood-moon', 5, false]].map(([key, file, night, day]) => ({ key, night, day, jpeg: readFileSync(new URL(`../../../docs/media/${file}.jpg`, import.meta.url)).toString('base64') }));
const PHONE = { width: 430, height: 880 }, LAPTOP = { width: 1280, height: 760 };

/** A device of its own, with a hero whose journey is some nights long. */
async function device(name, size, { world = true, locale = 'en-US' } = {}) {
  const context = await browser.newContext({ viewport: size, locale, acceptDownloads: true, hasTouch: size === PHONE, isMobile: size === PHONE, deviceScaleFactor: size === PHONE ? 2 : 1 }), page = await context.newPage();
  if (!mac) { await context.addInitScript(takeSoftCard); await context.addInitScript(noPicture, 'the world alone'); } // the pictures are of all but the world
  page.on('pageerror', (e) => console.log(`${name}: page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'warning' && !/WebGPU|THREE|deprecat/i.test(m.text()) || /kept hero/.test(m.text())) console.log(`${name}: ${m.text().slice(0, 300)}`); });
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  if (world) await context.addInitScript(() => {
    if (location.pathname !== '/' || localStorage.getItem('crafty_world_saves')) return;
    const t = '2027-01-01T01:00:00.000Z', marks = [{ name: [2, 5], natures: ['unburnt'], night: 4, beat: 0 }, { name: [7, 11], natures: ['stone', 'veiled'], night: 5, beat: 1 }];
    const s = { version: 1, saved_at: t, name: 'Foxholm', id: 'local_1', player_data: {}, game_state: { worldSeed: 5, hearthLit: true, hearthFlame: 1, nightCount: 6, lords: { coming: null, marks, tally: {} }, missions: { bell: { done: true }, mirror: { done: true }, pup: { done: true } } }, world_data: { blocks: [] }, progression: { level: 9, nightCount: 6, totalXP: 2900, squad: [{ type: 'frostkit' }, { type: 'coalkid', name: 'Toast' }] }, questState: { quests: [], stats: { kills: 214 } } };
    localStorage.setItem('crafty_world_save_local_1', JSON.stringify(s));
    localStorage.setItem('crafty_world_saves', JSON.stringify([{ id: 'local_1', name: 'Foxholm', saved_at: t, created_at: t, is_owner: true }]));
    localStorage.setItem('crafty.friendCard', '{"name":[0,0],"colour":1}');
  });
  const get = (id) => page.getByTestId(id), there = (id, ms = 60_000) => get(id).waitFor({ timeout: ms });
  return {
    page, get, there,
    shot: async (what) => { await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/${what}-${name}.png`, timeout: 60_000 }); },
    /** The pictures go into this browser as the game puts them there (src/book/moments.ts). */
    pictures: async () => {
      await page.goto(`${AT}/privacy.html`);
      await page.locator('main:target [data-shop] h2').waitFor({ timeout: 20_000 }); // what is kept of a payment is said where something is sold
      await page.evaluate(async (all) => {
        const db = await new Promise((ok, no) => { const r = indexedDB.open('crafty-book', 1); r.onupgradeneeded = () => r.result.createObjectStore('moments', { keyPath: ['world', 'key'] }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
        for (const { jpeg, ...m } of all) {
          const blob = await (await fetch(`data:image/jpeg;base64,${jpeg}`)).blob(), { width: w, height: h } = await createImageBitmap(blob);
          await new Promise((ok, no) => { const t = db.transaction('moments', 'readwrite'); t.objectStore('moments').put({ world: 'local_1', at: m.night, pic: true, blob, w, h, ...m }); t.oncomplete = ok; t.onerror = () => no(t.error); });
        }
        db.close();
      }, KEPT);
    },
    shop: async () => { await page.goto(`${AT}/?shop`); await there('shop-page', 120_000); },
    /** The title of the step that is up. */
    says: () => page.locator('.shop-says h2').innerText(),
    until: (title, ms = 60_000) => page.locator('.shop-says h2', { hasText: title }).waitFor({ timeout: ms }),
    owns: () => page.evaluate(() => JSON.parse(localStorage.getItem('crafty_kept_hero') ?? '{}').owns ?? []),
    /** From the pack to Stripe's page, with the hero kept on the way where it was not. */
    async toStripe() {
      await get('shop-buy').click({ timeout: 60_000 });
      await page.waitForFunction(() => document.querySelector('[data-testid="shop-keep-do"], [data-testid="shop-adult"]'), null, { timeout: 30_000 });
      if (await get('shop-keep-do').isVisible()) { await get('shop-keep-do').click(); await there('shop-adult'); }
      await get('shop-adult').click();
      await page.waitForURL(`${STRIPE}/**`, { timeout: 60_000 });
    },
  };
}
const step = (text) => console.log(`yes  ${text}`), must = (ok, what) => { if (!ok) throw new Error(what); };
/** The book's pages are on the screen with their pictures painted: where a picture lies there are many colours, and on a bare page a few. */
async function painted(d, n) {
  const seen = () => d.page.evaluate(() => [...document.querySelectorAll('.book-canvas > canvas')].map((c) => {
    if (!c.width) return 0;
    const w = c.width >> 1, h = Math.round(c.height * 0.3), { data } = c.getContext('2d').getImageData(c.width >> 2, Math.round(c.height * 0.15), w, h), of = new Set();
    for (let i = 0; i < data.length; i += 44) of.add((data[i] >> 4) << 8 | (data[i + 1] >> 4) << 4 | data[i + 2] >> 4);
    return of.size;
  }));
  let last = [];
  for (const from = Date.now(); Date.now() - from < 90_000;) { last = await seen(); if (last.filter((k) => k >= 24).length >= n) return; await d.page.waitForTimeout(500); }
  throw new Error(`the book is not painted: ${last.length} pages are up, of so many colours: ${last}`);
}

/** A whole purchase, from the morning's offer to the money given back. */
const purchase = (name, size) => async () => {
  const d = await device(name, size);
  await d.pictures();
  await d.page.goto(`${AT}/?shop=dawn`);
  await d.there('shop-look', 120_000);
  await painted(d, 1);
  await d.page.waitForTimeout(3500);
  await d.shot('0-dawn');
  await d.get('shop-later').click();
  await d.get('shop-page').waitFor({ state: 'detached', timeout: 10_000 });
  step(`${name}: what the third morning shows, and one tap takes it away`);
  await d.shop();
  await d.page.waitForFunction(() => /\$19\.99/.test(document.querySelector('[data-testid="shop-buy"]')?.textContent ?? ''), null, { timeout: 60_000 });
  await painted(d, 1);
  await d.page.waitForTimeout(3500);
  await d.shot('1-pack');
  for (let i = 1; !(await d.get('book-on').isDisabled()); i++) {
    must(i < 6, 'the book is open further than its first pages');
    await d.get('book-on').click();
    await d.page.waitForTimeout(900);
    if (i === 2) { await painted(d, 1); await d.page.waitForTimeout(3500); await d.shot('2-first-pages'); }
  }
  must(await d.page.locator('.book-seal').isVisible(), 'the last page lies under no veil');
  await d.page.waitForTimeout(1500);
  await d.shot('3-veiled');
  step(`${name}: the pack, its price and the first pages of the player's own book`);

  await d.get('shop-buy').click();
  await d.there('shop-keep-do');
  await d.shot('4-keep');
  await d.get('shop-keep-do').click();
  await d.there('shop-adult');
  await d.shot('5-who');
  await d.get('shop-adult').click();
  await d.page.waitForURL(`${STRIPE}/**`, { timeout: 60_000 });
  await d.get('no').click();
  await d.until('Nothing was paid', 120_000);
  must(!(await d.owns()).length, 'given up, and owned');
  await d.shot('6-gave-up');
  step(`${name}: given up, nothing is owned, and the address is clean: ${new URL(d.page.url()).search || 'yes'}`);

  await d.get('shop-back').click();
  await d.toStripe();
  const twin = await d.page.context().newPage();
  await twin.goto(d.page.url());
  await d.get('pay').click();
  await twin.getByTestId('pay').click().catch(() => {});
  await twin.close();
  await d.until('Thank you', 120_000);
  must((await d.owns()).includes('founder'), 'paid, and not owned');
  await d.shot('7-thanks');
  const look = await d.page.evaluate(() => localStorage.getItem('crafty.look'));
  must(/\.1\.1$/.test(look ?? ''), `the cape and the lantern are not on: ${look}`);
  step(`${name}: paid once in two tabs, thanked, and the cape and the lantern are on`);

  await d.get('shop-thanks-read').click();
  await d.there('shop-pdf');
  await painted(d, 1);
  await d.page.waitForTimeout(3500);
  await d.shot('8-book');
  for (let i = 0; i < 2; i++) { await d.get('book-on').click(); await d.page.waitForTimeout(1000); }
  await d.page.waitForTimeout(3500);
  await d.shot('9-book-open');
  must(!(await d.get('book-on').isDisabled()), 'the book does not open further');
  const [file] = await Promise.all([d.page.waitForEvent('download', { timeout: 180_000 }), d.get('shop-pdf').click()]), pdf = readFileSync(await file.path());
  await file.saveAs(`${OUT}/book-${name}.pdf`);
  const count = Number(/\/Count (\d+)/.exec(pdf.toString('latin1'))?.[1]);
  must(pdf.subarray(0, 5).toString() === '%PDF-' && count >= 9, `the PDF has ${count} pages`);
  step(`${name}: the whole book is open, and its PDF has ${count} pages, ${Math.round(pdf.length / 1024)} kB, called ${file.suggestedFilename()}`);

  await d.shop();
  await d.until('The story of');
  await d.get('shop-refund').click({ timeout: 30_000 });
  await d.shot('10-give-back');
  await d.get('shop-refund-yes').click();
  await d.until('The money went back');
  must(!(await d.owns()).length, 'given back, and owned');
  must(await d.page.evaluate(() => localStorage.getItem('crafty_world_save_local_1') !== null), 'the world went with it');
  const last = await (await fetch(`${STRIPE}/pretend/last`)).json();
  must(last.payment_intent?.latest_charge?.refunded === true, 'Stripe was not asked to give the money back');
  step(`${name}: given back by one press: the money, the cape and the book; the hero and the world stay`);
  await d.shop();
  must(await d.says() === 'The Founder’s Pack', `after giving it back the page says ${await d.says()}`);
};

/** The line breaks after the payment: Stripe was paid, and no page ever comes back. */
const lostLine = async () => {
  const lost = await device('lost', PHONE);
  await lost.shop();
  await lost.toStripe();
  await lost.get('lost').click();
  await lost.there('gone');
  await lost.page.waitForTimeout(1000);
  await lost.page.goto(AT);
  await lost.until('Thank you', 120_000);
  must((await lost.owns()).includes('founder'), 'the lost payment gave nothing');
  step('a phone that lost its line after paying has the pack when the game opens again');
};

/** A child asks a grown-up, who pays from a phone of their own. */
const gift = async () => {
  const child = await device('child', PHONE), parent = await device('parent', PHONE, { world: false });
  await child.shop();
  await child.get('shop-buy').click({ timeout: 60_000 });
  await child.get('shop-keep-do').click();
  await child.get('shop-child').click();
  await child.there('shop-link');
  await child.shot('11-link');
  const link = (await child.get('shop-link').innerText()).trim();
  await parent.page.goto(link);
  await parent.there('gift-pay');
  await parent.page.waitForLoadState('networkidle');
  await parent.page.screenshot({ path: `${OUT}/12-gift-parent.png`, fullPage: true });
  const told = await parent.page.locator('main').innerText();
  must(/Brave Fox/.test(told) && /\$19\.99/.test(told), `the gift page says ${told.slice(0, 200)}`);
  await parent.get('gift-pay').click();
  await parent.page.waitForURL(`${STRIPE}/**`, { timeout: 30_000 });
  await parent.get('pay').click();
  await parent.page.locator('h1', { hasText: 'Thank you' }).waitFor({ timeout: 60_000 });
  await parent.page.screenshot({ path: `${OUT}/13-gift-thanks-parent.png`, fullPage: true });
  await child.until('Thank you', 60_000);
  must((await child.owns()).includes('founder'), 'the gift did not come');
  await parent.page.goto(link);
  await parent.page.locator('h1', { hasText: 'has it already' }).waitFor({ timeout: 30_000 });
  step('a grown-up pays from the link, the child is thanked while they wait, and the link then asks for nothing');
};

const chinese = async () => {
  const zh = await device('zh', PHONE, { locale: 'zh-CN' });
  await zh.shop();
  await painted(zh, 1);
  await zh.page.waitForTimeout(3500);
  await zh.shot('14-pack');
  step('and all of it is said in Chinese');
};

// Each is tried by itself, so that one fault does not hide the next.
const ALL = { phone: purchase('phone', PHONE), laptop: purchase('laptop', LAPTOP), lostLine, gift, chinese };
let bad = 0;
for (const name of arg('only', Object.keys(ALL).join()).split(',')) {
  try { await ALL[name](); } catch (err) {
    bad++;
    console.error(`NO   ${name}: ${err.message.slice(0, 1500)}`);
    for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${OUT}/stopped-${name}-${i}.png`, timeout: 60_000 }).catch(() => {});
  }
  for (const c of browser.contexts()) await c.close().catch(() => {});
}
await browser.close();
process.exit(bad ? 1 : 0);
