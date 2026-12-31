#!/usr/bin/env node
/**
 * see-open.mjs: a page in a real browser goes into an open world where players with no screen already are: it steps in, sees them, walks,
 * and they see it. Then it comes back to a mountain far off, and stands on the ground that the server has there. Pictures of what it saw go to --out.
 *   node scripts/cloud/see-open.mjs --at http://localhost:8787 --out open-out
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { noPicture } from '../../tests/_support/noPicture.js';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';
import { player, sleep } from './player.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const AT = arg('at', 'http://localhost:8787'), OUT = arg('out', 'open-out'), N = 5;
mkdirSync(OUT, { recursive: true });

const crowd = [];
for (let n = 1; n <= N; n++) crowd.push(await (await player(AT, n)).enter());
const began = performance.now();
const walk = setInterval(() => {
  const t = (performance.now() - began) / 1000;
  for (const [k, p] of crowd.entries()) { const a = (k / N) * Math.PI * 2 + t * 0.15; p.stand(Math.cos(a) * 9, Math.sin(a) * 9); if (Math.random() < 0.02) p.swing(); p.tick(); }
}, 50);
const known = new Set(crowd.map((p) => p.id));
/** The page, as any of them sees it: whom it hid does not. */
const page_ = () => crowd.flatMap((p) => p.friends()).find((f) => !known.has(f.id) && f.seen);

/** Far from the fire, where the mountains are, the highest place that is level enough to stand still on. */
function heights({ land }) {
  let best = null;
  for (let r = 700; r < 1400; r += 20) for (let k = 0; k < 90; k++) {
    const x = Math.round(Math.cos(k * Math.PI / 45) * r) + 0.5, z = Math.round(Math.sin(k * Math.PI / 45) * r) + 0.5, y = land.top(x, z);
    if ((!best || y > best.y) && [-2, -1, 1, 2].every((d) => Math.abs(land.top(x + d, z) - y) < 1 && Math.abs(land.top(x, z + d) - y) < 1)) best = { x, y, z };
  }
  return best;
}
/** What the page last told the worker that cuts its ground, as the page sent it. */
const listen = () => { const { postMessage } = Worker.prototype; Worker.prototype.postMessage = function (m, ...rest) { if (m?.type === 'friend_edits') for (const [x, y, z, v] of m.payload.cells) (window.toldCells ??= {})[`${x}_${y}_${z}`] = v; if (m?.type === 'load_modifications') window.toldLand = { worldSeed: m.payload.seed, ringAt: m.payload.ring, cavesShut: m.payload.shut }; return postMessage.call(this, m, ...rest); }; };

const mac = process.platform === 'darwin';
const browser = await chromium.launch(mac ? { channel: 'chromium', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] } : softCard());
let bad = null;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  if (!mac) { await page.addInitScript(takeSoftCard); await page.addInitScript(noPicture, 'the world alone'); } // the pictures are of all but the world
  await page.addInitScript(listen);
  page.on('console', (m) => { if (m.type() === 'error' || /coop/.test(m.text())) console.log(`page: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
  const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png`, timeout: 60_000 });
  await page.goto(AT);
  // The title has their door, on a phone held either way too.
  const door = page.getByTestId('title-everyone');
  await door.waitFor({ timeout: 90_000 });
  for (const [name, width, height] of [['title-upright', 390, 844], ['title-sideways', 844, 390], ['title', 1280, 720]]) {
    await page.setViewportSize({ width, height });
    await sleep(700);
    await shot(name);
    const box = await door.boundingBox();
    if (!box || box.y < 0 || box.y + box.height > height) throw new Error(`the door is not on the screen of ${width} by ${height}`);
  }
  // The same page inside another app's browser, where a link under a video opens: the way out of it.
  const app = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' });
  if (!mac) { await app.addInitScript(takeSoftCard); await app.addInitScript(noPicture, 'the world alone'); }
  await app.goto(AT);
  const way = app.getByTestId('inside-app-go');
  await way.waitFor({ timeout: 90_000 });
  for (const [name, width, height] of [['inside-app-upright', 390, 844], ['inside-app-sideways', 844, 390]]) {
    await app.setViewportSize({ width, height });
    await sleep(700);
    await app.screenshot({ path: `${OUT}/${name}.png`, timeout: 60_000 });
    for (const it of [way, app.locator('.title-play')]) { const box = await it.boundingBox(); if (!box || box.y < 0 || box.y + box.height > height) throw new Error(`something of the title is off the screen inside an app, ${width} by ${height}`); }
  }
  await app.close();
  // A browser that has no graphics card for it: the game as it looks, and the one step that helps there.
  for (const [name, width, height, userAgent] of [['no-card-upright', 390, 844, 'Mozilla/5.0 (Android 16; Mobile; rv:147.0) Gecko/147.0 Firefox/147.0'], ['no-card-sideways', 844, 390, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1'], ['no-card', 1280, 720]]) {
    const bare = await browser.newPage({ viewport: { width, height }, userAgent });
    await bare.addInitScript(() => { Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }); });
    await bare.goto(AT);
    const step = bare.locator('.no-card-do .btn').first();
    await step.waitFor({ timeout: 90_000 });
    await sleep(4000);
    await bare.screenshot({ path: `${OUT}/${name}.png`, timeout: 60_000 });
    const box = await step.boundingBox(), film = await bare.locator('.no-card-film').evaluate((v) => v.currentTime);
    if (!box || box.y < 0 || box.y + box.height > height) throw new Error(`what helps a browser with no card is off the screen of ${width} by ${height}`);
    console.log(`no card at ${width} by ${height}: the film is at ${film.toFixed(1)} s`);
    await bare.close();
  }
  await page.getByTestId('title-friends').click({ timeout: 90_000 });
  await page.getByTestId('coop-world').waitFor({ timeout: 30_000 });
  await shot('0-way');
  await page.getByTestId('coop-world').click();
  /** Through the door and into the world, until the others see it. */
  const goIn = async () => {
    await page.getByTestId('join-knock').waitFor({ timeout: 60_000 });
    await shot('1-door');
    await page.getByTestId('join-knock').click();
    await page.locator('[data-testid="title-start"], [data-testid="title-continue"]').first().click({ timeout: 120_000 });
    // A slow machine builds the world for longer than a press counts for: the game then waits for another, as it does for a player.
    for (let i = 0; i < 40 && !page_(); i++) { await page.mouse.click(640, 300); await sleep(4000); }
    if (!page_()) throw new Error('the others never saw the page');
    const { said } = crowd[0], told = await page.evaluate(() => window.toldLand), land = JSON.stringify({ worldSeed: said.worldSeed, ringAt: said.ringAt, cavesShut: said.cavesShut });
    if (JSON.stringify(told) !== land) throw new Error(`the page cuts its ground from ${JSON.stringify(told)}, the server has ${land}`);
    return page_();
  };
  const came = await goIn(), party = page.getByTestId('coop-party');
  for (let i = 0; i < 40 && !(await party.isVisible() && (await party.innerText()).trim()); i++) await sleep(1000);
  if (!await party.isVisible()) throw new Error('nobody to be seen beside the page');
  const from = { x: came.x, z: came.z };
  await shot('2-in');
  console.log(`beside: ${(await page.getByTestId('coop-party').innerText()).replaceAll('\n', ' ')}`);
  await page.keyboard.down('KeyW');
  for (let i = 0; i < 60 && Math.hypot(page_()?.x - from.x, page_()?.z - from.z) < 3; i++) await sleep(1000);
  await page.keyboard.up('KeyW');
  const to = page_();
  if (!to) throw new Error('the page was lost while it walked');
  console.log(`it walked ${Math.hypot(to.x - from.x, to.z - from.z).toFixed(1)} m in the others' eyes`);
  if (Math.hypot(to.x - from.x, to.z - from.z) < 2) throw new Error('nobody saw it walk');
  await shot('3-walked');
  await sleep(8000);
  await shot('4-later');
  // Somebody is not to be seen any more, and is reported.
  await page.keyboard.press('Tab');
  await page.getByTestId('panel-tab-settings').click({ timeout: 60_000 });
  await page.getByTestId('settings-friends').click({ timeout: 60_000 });
  const seats = page.getByTestId('coop-friend');
  await seats.nth(0).getByTestId('coop-hide').click({ timeout: 60_000 });
  await seats.nth(1).getByTestId('coop-report').click();
  await shot('5-who');
  await page.getByTestId('coop-report-yes').click();
  await sleep(2000);
  await shot('6-told');
  await page.getByTestId('coop-panel').getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByTestId('coop-party').waitFor({ timeout: 60_000 });
  // Those near by have a line each, and one line says how many more there are.
  const left = (await page.getByTestId('coop-party').innerText()).trim().split('\n').reduce((n, line) => n + (Number(/^\d+/.exec(line)?.[0]) || 1), 0);
  if (left !== N - 2) throw new Error(`${left} are still shown beside the page`);
  console.log('who was hidden and who was reported are gone from its screen');
  if (await page.getByTestId('coop-ended').isVisible()) throw new Error('it was put out');
  // Somebody comes back to where they left, on a mountain: what holds them up there is their own page's ground.
  const { who } = JSON.parse(await page.evaluate(() => localStorage.getItem('crafty.openSelf'))), top = heights(crowd[0]);
  await page.goto('about:blank');
  for (let i = 0; i < 60 && page_(); i++) await sleep(500);
  const body = await player(AT, 9, who), climber = await body.enter();
  climber.at.y = top.y;
  climber.stand(top.x, top.z);
  for (let i = 0; i < 60; i++) { climber.tick(); await sleep(50); }
  body.ws.close();
  for (let i = 0; i < 60 && page_(); i++) await sleep(500);
  await page.goto(`${AT}/?open`);
  await goIn();
  await sleep(5000);
  const there = page_();
  await shot('7-mountain');
  if (!there || Math.hypot(there.x - top.x, there.z - top.z) > 12) throw new Error(`it did not come back to the mountain at ${JSON.stringify(top)}: ${there?.x}, ${there?.z}`);
  console.log(`on a mountain ${Math.round(Math.hypot(top.x, top.z))} m from the fire ${Math.round(top.y)} m up, its feet are ${crowd[0].over(there).toFixed(2)} m over the server's ground`);
  if (!(Math.abs(crowd[0].over(there)) < 1.5)) throw new Error('the page stands on another ground than the server has');
  // Somebody writes a word in blocks beside it and leaves. One press, and it is not on this page any more.
  const mason = await (await player(AT, 8)).enter(), word = Array.from({ length: 5 }, (_, i) => `${Math.floor(there.x) - 2 + i}_${Math.floor(there.y) + 2}_${Math.floor(there.z) + 5}`);
  mason.at.y = there.y;
  mason.stand(there.x, there.z + 7);
  const works = setInterval(() => mason.tick(), 50), reads = (v) => page.evaluate(([cells, want]) => cells.every((k) => window.toldCells?.[k] === want), [word, v]);
  const until = async (v, what) => { for (let i = 0; i < 60; i++) { if (await reads(v)) return; await sleep(500); } throw new Error(`${what}: ${JSON.stringify(await page.evaluate(() => window.toldCells))}`); };
  try {
    await sleep(1500);
    for (const k of word) mason.set(k, 4);
    await until(4, 'what was built beside the page never came to it');
    await shot('8-word');
    await page.keyboard.press('Tab');
    await page.getByTestId('panel-tab-settings').click({ timeout: 60_000 });
    await page.getByTestId('settings-friends').click({ timeout: 60_000 });
    for (const [name, width, height] of [['9-builds-upright', 390, 844], ['9-builds-sideways', 844, 390], ['9-builds', 1280, 720]]) {
      await page.setViewportSize({ width, height });
      await sleep(1000);
      await page.getByTestId('coop-builds').scrollIntoViewIfNeeded();
      await shot(name);
      const out = await page.getByTestId('coop-panel').evaluate((panel) => { const body = panel.querySelector('.counter-body').getBoundingClientRect(); return [...panel.querySelectorAll('.counter-body button')].filter((b) => { const r = b.getBoundingClientRect(); return r.left < body.left - 1 || r.right > body.right + 1; }).map((b) => { const r = b.getBoundingClientRect(); return `${b.textContent} ${Math.round(r.left)}-${Math.round(r.right)} of ${Math.round(body.left)}-${Math.round(body.right)} in ${innerWidth}`; }); });
      if (out.length) throw new Error(`cut off at the side of the page of who is here, ${width} by ${height}: ${out.join(', ')}`);
    }
    await page.getByTestId('coop-builds').click();
    await until(null, 'it is still on the page');
    await shot('10-gone');
    console.log('a word in blocks beside the page is gone from it at one press');
  } finally { for (const k of word) mason.set(k, 0); await sleep(1500); clearInterval(works); }
} catch (err) {
  bad = err;
  const page = browser.contexts()[0]?.pages()[0];
  await page?.screenshot({ path: `${OUT}/stopped.png`, timeout: 60_000 }).catch(() => {});
  console.error(err.message, (await page?.locator('body').innerText().catch(() => ''))?.slice(0, 600));
} finally {
  clearInterval(walk);
  await browser.close();
}
process.exit(bad ? 1 : 0);
