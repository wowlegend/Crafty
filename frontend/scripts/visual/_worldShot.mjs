// Is the world on the screen? By three's own picture and nothing else: a panel, the map or a bar over a black world has light and dark enough of its own.
import { PNG } from 'pngjs';

const ALONE = 'body * { visibility: hidden !important; } canvas[data-engine] { visibility: visible !important; }'; // three marks its canvas so
/** What is under this is one colour. Eight full suites of 24 Dec 2026 had a drawn world's lightest and darkest 219 to 226 apart. */
export const BLANK = 20;

/** How far the lightest and the darkest of the picture lie apart, 0 to 255. */
export async function worldSpread(page, { timeout } = {}) {
  const alone = await page.addStyleTag({ content: ALONE });
  try {
    const { data } = PNG.sync.read(await page.locator('canvas[data-engine]').first().screenshot({ timeout }));
    let least = 255, most = 0;
    for (let i = 0; i < data.length; i += 4) {
      const light = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (light < least) least = light;
      if (light > most) most = light;
    }
    return Math.round(most - least);
  } finally { await alone.evaluate((el) => el.remove()); }
}
