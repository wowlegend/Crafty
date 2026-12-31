import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from './_fixtures.js';
import { bootDev, holdOffMonsters, startPlayActive } from './_boot.js';

// (nothing is drawn here: the pictures are what the film writes over them)
// THE END OF A LORD IS FILMED (src/night/film/): what the browser packs is a film that plays, upright, with pictures in it and as long as it should be. Only a browser packs and plays one, so nothing under this could say it.
test.use({ lean: 'blind' });
const seconds = (page, s) => page.evaluate((ms) => new Promise((done) => { setTimeout(done, ms); }), s * 1000);

test('the last seconds of a lord are a film that plays, upright, and it is there beside the night to send', async ({ page }) => {
  test.setTimeout(300000);
  page.on('console', (m) => { if (m.text().startsWith('[film]')) console.log(m.text()); });
  await page.addInitScript(() => { OffscreenCanvasRenderingContext2D.prototype.getImageData = (_x, _y, w, h) => new ImageData(new Uint8ClampedArray(w * h * 4).fill(90), w, h); }); // it would let no black film go
  await holdOffMonsters(page);
  await bootDev(page, { path: '/?film&night=1.39u.1.7.3.14.4.4.0.1.9.0.Iron_Sword.VEkqAgY' });
  await startPlayActive(page);
  await page.waitForFunction(() => window.useGameStore.getState().lordViews, null, { timeout: 60000 });
  await page.evaluate(() => { window.useGameStore.getState().setGameTime(13 * 600 + 1); });
  await seconds(page, 1);
  await page.evaluate(() => { window.useGameStore.getState().setGameTime((t) => t + 600 * 0.72); });
  const lord = () => page.evaluate(() => window.__craftyTest.call('nightFilm'));
  await expect.poll(async () => (await lord()).left, { timeout: 90000 }).toBeGreaterThan(0);
  await seconds(page, 4); // the look at it is over
  // One blow takes a twelfth of a lord at most, so it is struck till it is near its end.
  await expect.poll(() => page.evaluate(() => { const hit = window.__craftyTest.call, { left, full } = hit('nightFilm'); return hit('nightFilm', left / full > 0.32 ? 1 : 0); }), { timeout: 45000, intervals: [400] }).toMatchObject({ films: true });
  const rate = () => page.evaluate(() => new Promise((done) => { let n = 0; const from = performance.now(), on = () => { n += 1; if (performance.now() - from > 4000) done(n / 4); else requestAnimationFrame(on); }; requestAnimationFrame(on); }));
  const filmed = await rate();
  await expect.poll(async () => { await page.evaluate(() => { window.__craftyTest.call('nightFilm', 1); }); return (await lord()).end; }, { timeout: 45000, intervals: [400] }).toBe('won');
  await expect.poll(() => page.evaluate(() => window.__craftyTest.call('nightFilm').film), { timeout: 60000 }).not.toBeNull();
  const seen = await page.evaluate(async () => {
    const url = window.__craftyTest.call('nightFilm').film, film = Object.assign(document.createElement('video'), { src: url, muted: true });
    await new Promise((done, no) => { film.onloadeddata = done; film.onerror = () => no(new Error(`it does not play: ${film.error?.message}`)); });
    const c = Object.assign(document.createElement('canvas'), { width: 360, height: 640 }).getContext('2d'), at = async (s) => {
      film.currentTime = s;
      await new Promise((done) => { film.onseeked = done; });
      c.drawImage(film, 0, 0, 360, 640);
      const { data } = c.getImageData(0, 30, 360, 60);
      return { light: data.reduce((a, b, i) => a + (i % 4 === 3 ? 0 : b), 0) / (data.length * 0.75), picture: c.canvas.toDataURL('image/jpeg', 0.8) };
    };
    const { duration, videoWidth, videoHeight } = film, bytes = await (await fetch(url)).blob();
    return { duration, size: [videoWidth, videoHeight], bytes: bytes.size, pictures: [await at(1), await at(duration - 3.5), await at(duration - 0.5)] };
  });
  console.log(`[night-film] ${seen.duration.toFixed(1)} s, ${seen.size}, ${Math.round(seen.bytes / 1024)} KB, light ${seen.pictures.map((p) => p.light.toFixed(0))}; drawn ${filmed} a second while it was filmed; ${JSON.stringify(await lord())}`);
  if (process.env.SCREENS) { mkdirSync(process.env.SCREENS, { recursive: true }); for (const [i, p] of seen.pictures.entries()) writeFileSync(`${process.env.SCREENS}/night-film-${i}.jpg`, Buffer.from(p.picture.split(',')[1], 'base64')); }
  expect(seen.size).toEqual([720, 1280]);
  expect(seen.duration).toBeGreaterThan(6);
  expect(seen.duration).toBeLessThan(16);
  expect(seen.pictures[0].light, 'the lord\'s name is on it').toBeGreaterThan(4);
  await page.evaluate(() => { window.useGameStore.getState().setGameTime(14 * 600 + 1); });
  await page.evaluate(() => { window.useGameStore.getState().setShowFriends(true); });
  await expect(page.getByTestId('save-film')).toBeVisible({ timeout: 20000 });
  if (process.env.SCREENS) await page.screenshot({ path: `${process.env.SCREENS}/night-film-friends.jpg`, type: 'jpeg', quality: 70 });
});
