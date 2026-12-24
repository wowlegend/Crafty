#!/usr/bin/env node
/**
 * see-keep.mjs: a player saves their hero in a real browser and finds it on another device: Chrome, with a passkey of its own making and no
 * finger to ask for, against a server that runs (npx wrangler dev --var HEROES_KEPT:yes). Pictures of each step go to --out.
 *   node scripts/cloud/see-keep.mjs --at http://localhost:8787 --out keep-out
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { noPicture } from '../../tests/_support/noPicture.js';
import { softCard, takeSoftCard } from '../../tests/_support/softCard.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const AT = arg('at', 'http://localhost:8787'), OUT = arg('out', 'keep-out');
mkdirSync(OUT, { recursive: true });
const mac = process.platform === 'darwin';
const browser = await chromium.launch(mac ? { channel: 'chromium', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] } : softCard());

/** A device of its own: nothing of another's is in it. */
async function device(name, { passkeys = true, size = { width: 1280, height: 720 } } = {}) {
  const context = await browser.newContext({ viewport: size }), page = await context.newPage();
  if (!mac) { await page.addInitScript(takeSoftCard); await page.addInitScript(noPicture, 'the world alone'); } // the pictures are of all but the world
  page.on('pageerror', (e) => console.log(`${name}: page error: ${e.message}`));
  page.on('console', (m) => { if (/kept hero/.test(m.text())) console.log(`${name}: ${m.text().slice(0, 300)}`); });
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  if (passkeys) await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const it = {
    page,
    get: (id) => page.getByTestId(id),
    shot: (what) => page.screenshot({ path: `${OUT}/${what}.png`, timeout: 60_000 }),
    async worlds() { await page.locator('[data-testid="title-worlds"]').first().click({ timeout: 90_000 }); await page.getByTestId('hero-kept').waitFor({ timeout: 30_000 }); },
    async open() { await page.goto(AT); await page.locator('[data-testid="title-start"], [data-testid="title-continue"]').first().waitFor({ timeout: 90_000 }); },
    names: () => page.evaluate(() => JSON.parse(localStorage.getItem('crafty_world_saves') ?? '[]').map((w) => w.name)),
    /** A world of this name in the browser, as a player would have it. */
    async world(name_, id, at) {
      await page.evaluate(([n, i, t]) => {
        const s = { version: 1, saved_at: t, name: n, id: i, player_data: {}, game_state: { worldSeed: 5, hearthLit: true }, world_data: { blocks: [] }, progression: { level: 7, nightCount: 3, totalXP: 900 } };
        localStorage.setItem(`crafty_world_save_${i}`, JSON.stringify(s));
        localStorage.setItem('crafty_world_saves', JSON.stringify([{ id: i, name: n, saved_at: t, created_at: t, is_owner: true }, ...JSON.parse(localStorage.getItem('crafty_world_saves') ?? '[]').filter((w) => w.id !== i)]));
      }, [name_, id, at]);
    },
  };
  return it;
}
let bad = null;
const step = (text) => console.log(`yes  ${text}`);
try {
  const phone = await device('phone', { size: { width: 440, height: 860 } });
  await phone.open();
  await phone.world('Foxholm', 'local_1', '2026-12-24T01:00:00.000Z');
  await phone.open();
  await phone.worlds();
  await phone.shot('1-asked');
  await phone.get('hero-save').click();
  await phone.get('hero-device').waitFor({ timeout: 30_000 });
  await phone.shot('2-kept');
  step('one press and a passkey keep a hero');
  await phone.get('hero-device').click();
  const code = (await phone.get('hero-shown').innerText()).replaceAll(' ', '');
  await phone.shot('3-code');

  const laptop = await device('laptop', { passkeys: false });
  await laptop.open();
  await laptop.worlds();
  await laptop.get('hero-haveCode').click();
  await laptop.get('hero-code-field').fill(code.toLowerCase());
  await laptop.get('hero-open').click();
  await laptop.page.waitForFunction(() => JSON.parse(localStorage.getItem('crafty_world_saves') ?? '[]').some((w) => w.name === 'Foxholm'), null, { timeout: 30_000 });
  await laptop.page.waitForTimeout(3000);
  await laptop.shot('4-laptop');
  step(`and a code opens it on a laptop: ${await laptop.names()}`);

  // Played on there, it is so on the phone when that opens next.
  await laptop.world('Foxholm the Great', 'local_1', '2026-12-24T02:00:00.000Z');
  await laptop.page.waitForTimeout(500);
  await laptop.open(); // what comes in as a page opens is followed by what goes out
  await laptop.page.waitForFunction(() => JSON.parse(localStorage.getItem('crafty_kept_hero')).worlds.local_1?.startsWith('2026-12-24T02'), null, { timeout: 120_000 });
  await phone.open();
  if ((await phone.names()).join() !== 'Foxholm the Great') throw new Error(`the phone has ${await phone.names()}`);
  step('what was played on the laptop is on the phone, and once');

  await phone.worlds();
  await phone.get('hero-more').click();
  await phone.get('hero-agent').click();
  await phone.page.waitForFunction(() => document.querySelector('[data-testid="hero-shown"]')?.textContent.startsWith('crafty_'), null, { timeout: 30_000 });
  step('it makes a key for an AI agent');
  await phone.get('hero-done').click();
  await phone.get('hero-more').click();
  await phone.shot('5-more');
  await phone.get('hero-forget').click();
  await phone.shot('6-forget');
  await phone.get('hero-forget').click();
  await phone.get('hero-save').waitFor({ timeout: 30_000 });
  step('and deletes all of it, while the worlds here stay');
  if (!(await phone.names()).length) throw new Error('the worlds are gone too');
  await laptop.open();
  await laptop.worlds();
  await laptop.get('hero-haveCode').waitFor({ timeout: 30_000 });
  step('the laptop is out');
} catch (err) {
  bad = err;
  for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${OUT}/stopped-${i}.png`, timeout: 60_000 }).catch(() => {});
  console.error('NO  ', err.message.slice(0, 1500));
} finally { await browser.close(); }
process.exit(bad ? 1 : 0);
