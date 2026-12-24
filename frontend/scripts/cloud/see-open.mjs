#!/usr/bin/env node
/**
 * see-open.mjs: a page in a real browser goes into an open world where players with no screen already are: it steps in, sees them, walks,
 * and they see it. Pictures of what it saw go to --out.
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
const page_ = () => crowd[0].friends().find((f) => !known.has(f.id) && f.seen);

const mac = process.platform === 'darwin';
const browser = await chromium.launch(mac ? { channel: 'chromium', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] } : softCard());
let bad = null;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  if (!mac) { await page.addInitScript(takeSoftCard); await page.addInitScript(noPicture, 'the world alone'); } // the pictures are of all but the world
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
  await page.getByTestId('title-friends').click({ timeout: 90_000 });
  await page.getByTestId('coop-world').waitFor({ timeout: 30_000 });
  await shot('0-way');
  await page.getByTestId('coop-world').click();
  await page.getByTestId('join-knock').waitFor({ timeout: 60_000 });
  await shot('1-door');
  await page.getByTestId('join-knock').click();
  await page.locator('[data-testid="title-start"], [data-testid="title-continue"]').first().click({ timeout: 120_000 });
  // A slow machine builds the world for longer than a press counts for: the game then waits for another, as it does for a player.
  const party = page.getByTestId('coop-party');
  for (let i = 0; i < 40 && !(await party.isVisible() && (await party.innerText()).trim()); i++) { await page.mouse.click(640, 300); await sleep(4000); }
  if (!await party.isVisible()) throw new Error('nobody to be seen beside the page');
  for (let i = 0; i < 120 && !page_(); i++) await sleep(1000);
  const came = page_();
  if (!came) throw new Error('the others never saw the page');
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
