#!/usr/bin/env node
/**
 * see-village.mjs: a page in a real browser starts a village (cloud/hall.ts own), a friend comes by its link, and whoever started it asks them to leave, and ends it.
 * Pictures of what it says go to --out.
 *   node scripts/cloud/see-village.mjs --at http://localhost:8787 --out open-out
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { noPicture } from '../../tests/_support/noPicture.js';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';
import { player, sleep } from './player.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const AT = arg('at', 'http://localhost:8787'), OUT = arg('out', 'open-out');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(softCard());
let bad = null, beat = null;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript(takeSoftCard);
  await page.addInitScript(noPicture, 'the world alone');
  page.on('pageerror', (e) => console.log(`page error: ${e.message}`));
  const shot = (name) => page.screenshot({ path: `${OUT}/village-${name}.png`, timeout: 60_000 }), named = () => new URL(page.url()).searchParams.get('open');
  await page.goto(AT);
  await page.getByTestId('title-friends').click({ timeout: 90_000 });
  await page.getByTestId('coop-village-new').waitFor({ timeout: 30_000 });
  await shot('1-way');
  await page.getByTestId('coop-village-new').click();
  await page.getByTestId('join-knock').click({ timeout: 60_000 });
  await page.locator('[data-testid="title-start"], [data-testid="title-continue"]').first().click({ timeout: 120_000 });
  const link = named(), friend = await (await player(AT, 77, undefined, link)).enter();
  beat = setInterval(() => friend.tick(), 50);
  for (let i = 0; i < 40 && !friend.friends().some((f) => f.seen); i++) { await page.mouse.click(640, 300); await sleep(4000); }
  await page.keyboard.press('Tab');
  await page.getByTestId('panel-tab-settings').click({ timeout: 60_000 });
  await page.getByTestId('settings-friends').click({ timeout: 60_000 });
  for (const [name, width, height] of [['2-upright', 390, 844], ['2-sideways', 844, 390], ['2', 1280, 720]]) {
    await page.setViewportSize({ width, height });
    await sleep(1000);
    await page.getByTestId('coop-village-yours').scrollIntoViewIfNeeded();
    await shot(name);
  }
  await page.getByTestId('coop-friend').getByTestId('coop-report').click();
  await shot('3-ask');
  await page.getByTestId('coop-report-yes').click();
  for (let i = 0; i < 40 && named() === link; i++) await sleep(500);
  if (named() === link) throw new Error('the page still has the old link');
  if (friend.linked()) throw new Error('who was put out was told the new link');
  await page.getByTestId('coop-friend').waitFor({ state: 'detached', timeout: 20_000 });
  await shot('4-new-link');
  console.log('a friend was asked to leave a village, and its link is another');
  await sleep(3000);
  await page.getByTestId('coop-village-end').click();
  await shot('5-end');
  await page.getByTestId('coop-village-end-yes').click();
  await page.getByText('You ended your village').waitFor({ timeout: 30_000 });
  await shot('6-gone');
  console.log('and whoever started it ended it');
} catch (err) {
  bad = err;
  const page = browser.contexts()[0]?.pages()[0];
  await page?.screenshot({ path: `${OUT}/village-stopped.png`, timeout: 60_000 }).catch(() => {});
  console.error(err.message, (await page?.locator('body').innerText().catch(() => ''))?.slice(0, 600));
} finally {
  clearInterval(beat);
  await browser.close();
}
process.exit(bad ? 1 : 0);
