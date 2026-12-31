#!/usr/bin/env node
// tour.mjs: a walk through the running game on a real graphics card, place by place and hour by hour, a picture at each stop: for finding what
// looks weakest. Run by vista.yml for a commit that says [tour]; the pictures go to refs/vista/tour-<sha>.
//   node scripts/visual/tour.mjs <dir> [--build build] [--only dawn,lane] [--tier high] [--screen laptop]
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild } from '../perf/_page.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const half = arg('--half', null), out = process.argv[2], only = arg('--only', '').split(',').filter(Boolean), phone = arg('--screen', 'laptop') === 'phone';
mkdirSync(out, { recursive: true });

/** `at` the hour: 0 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight. `stand` [x, z, compass heading, pitch] is the player's own eye; `eye` and `look` a camera, `over` metres over the ground there. */
const STOPS = [
  // The first look, round the clock.
  { name: 'first-dawn', at: 0.01, stand: [8, 34, 340, 2] }, { name: 'first-morning', at: 0.08, stand: [8, 34, 340, 2] }, { name: 'first-noon', at: 0.25, stand: [8, 34, 340, 2] }, { name: 'first-beast', at: 0.231, stand: [8, 34, 340, 4] }, { name: 'first-late', at: 0.42, stand: [8, 34, 340, 2] },
  { name: 'first-dusk', at: 0.5, stand: [8, 34, 340, 2] }, { name: 'first-blue', at: 0.56, stand: [8, 34, 340, 2] }, { name: 'first-midnight', at: 0.75, stand: [8, 34, 340, 2] },
  // The village.
  { name: 'lane', at: 0.12, eye: [14, 52.1, 30], look: [0, 52.5, 0] }, { name: 'lane-night', at: 0.62, eye: [14, 52.1, 30], look: [0, 52.5, 0] }, { name: 'square', at: 0.2, stand: [0, 10, 0, 0] }, { name: 'square-back', at: 0.45, stand: [0, -10, 180, 0] },
  { name: 'village-west', at: 0.3, stand: [-22, 4, 80, 2] },
  // Round home.
  { name: 'glade', at: 0.2, eye: [52, 50.02, 88], look: [70, 49, 60] }, { name: 'glade-late', at: 0.46, eye: [52, 50.02, 88], look: [70, 49, 60] }, { name: 'open', at: 0.1, eye: [0, 53.2, -22], look: [0, 51.6, -60] }, { name: 'hills', at: 0.45, eye: [0, 62, 75], look: [0, 50, 0] },
  { name: 'coast', at: 0.2, over: true, eye: [-84, 2.2, 10], look: [-140, 0, -20] }, { name: 'coast-dusk', at: 0.495, over: true, eye: [-84, 2.2, 10], look: [-140, 0, -20] }, { name: 'rainforest', at: 0.3, eye: [88, 48.4, -250], look: [76, 49, -275] },
  { name: 'snow', at: 0.12, eye: [20, 52, 300], look: [60, 46, 350] }, { name: 'snow-night', at: 0.7, eye: [20, 52, 300], look: [60, 46, 350] }, { name: 'northern-lights', at: 0.7, eye: [20, 60, 330], look: [-60, 85, 200] },
  // The herd by the village (world/herds.ts), and one of the savanna as the day ends.
  { name: 'herd', at: 0.12, over: true, eye: [52, 2, -122], look: [40, 1.2, -134] }, { name: 'herd-dusk', at: 0.47, over: true, eye: [-545, 3.2, -588], look: [-558, 1, -602] },
  { name: 'summit', at: 0.3, eye: [355, 190, 2080], look: [-568, 140, 712] }, { name: 'summit-dusk', at: 0.48, eye: [355, 190, 2080], look: [-568, 140, 712] }, { name: 'summit-night', at: 0.7, eye: [355, 190, 2080], look: [-568, 160, 712] }, { name: 'swamp', at: 0.03, eye: [590, 56, -250], look: [604, 57, -268] }, { name: 'desert', at: 0.44, eye: [-453, 54, -452], look: [-430, 53, -470] },
  // The sea of cloud that lies in the low land some mornings (render/seaOfMist.ts).
  { name: 'dawn-hills', at: 0.012, eye: [0, 62, 75], look: [0, 50, 0] }, { name: 'dawn-lake', at: 0.012, eye: [530, 55, -880], look: [600, 48, -1078], wait: 12000 }, { name: 'dawn-desert', at: 0.02, eye: [-453, 60, -452], look: [-380, 50, -470], wait: 9000 }, { name: 'dawn-under', at: 0.02, eye: [560, 33, -905], look: [620, 40, -1000], wait: 9000 },
  // Weather.
  { name: 'rain', at: 0.2, sky: 'rain', stand: [8, 34, 340, 2] }, { name: 'storm', at: 0.4, sky: 'storm', eye: [0, 62, 75], look: [0, 50, 0] }, { name: 'fog', at: 0.04, sky: 'fog', eye: [52, 50.02, 88], look: [70, 49, 60] },
  // The moon before the sun, the night the stars fall (`asks` is laid on the page's address), and the way home by night, dry and in the rain.
  { name: 'eclipse', at: 0.25, asks: 'eclipse', eye: [12, 54.3, 34], look: [-24, 78, -14] }, { name: 'eclipse-bite', at: 0.228, asks: 'eclipse', eye: [12, 54.3, 34], look: [-24, 78, -14] }, { name: 'feast', at: 0.733, asks: 'feast', eye: [3, 53.6, 24], look: [-5, 66, -20] }, { name: 'feast-river', at: 0.8, asks: 'feast', eye: [15, 56, 52], look: [-20, 80, -40] }, { name: 'stars-fall', at: 0.7, asks: 'starfall', eye: [12, 54.3, 34], look: [-24, 80, -14] },
  { name: 'way-home', at: 0.66, eye: [4.6, 54.4, 27], look: [0, 54, 0] }, { name: 'gate-night', at: 0.66, eye: [2.2, 54.2, 14], look: [0, 53.4, 0] }, { name: 'gate-day', at: 0.12, eye: [2.6, 54, 18.4], look: [0, 53.6, 0] }, { name: 'square-rain-night', at: 0.64, sky: 'rain', eye: [-6, 55.4, 7], look: [10, 53, -8] }, { name: 'way-home-rain', at: 0.64, sky: 'rain', eye: [4.6, 54.4, 27], look: [0, 54, 0] },
  { name: 'bow', at: 0.396, after: 'storm', eye: [20, 58, -75], look: [8, 60, 0] }, { name: 'bow-dawn', at: 0.0375, after: 'storm', eye: [0, 62, 75], look: [30, 58, 0] },
  // The great mountain's peaks burning over the village, before sunrise and after sunset (render/afterglow.ts).
  { name: 'peaks-dawn', at: 0.991, eye: [8, 52.8, 34], look: [-9, 54, -13] }, { name: 'peaks-dusk', at: 0.508, eye: [0, 62, 75], look: [0, 50, 0] },
  // Great rocks in the bay by the first beach (world/seaStacks.ts).
  { name: 'bay', at: 0.17, eye: [-88, 43.4, 14], look: [-190, 54, 24], wait: 9000 }, { name: 'bay-dusk', at: 0.49, eye: [-88, 43.4, 14], look: [-190, 54, 24], wait: 9000 }, { name: 'bay-night', at: 0.69, eye: [-88, 43.4, 14], look: [-190, 54, 24], wait: 9000 }, { name: 'bay-boat', at: 0.12, eye: [-150, 31.5, 10], look: [-205, 50, -50], wait: 9000 },
  // Flowers that shine under the northern lights, the great broken ring in its court, and a reef.
  { name: 'flowers-night', at: 0.704, eye: [30.2, 53.2, 27.6], look: [22, 53.4, 18] }, { name: 'ring-court', at: 0.12, eye: [1.5, 54.4, -4.8], look: [0, 52.6, -17] }, { name: 'reef', at: 0.2, eye: [-150, 22.5, -10], look: [-200, 16, 10], wait: 9000 },
  // Water that falls, water that stands, and painted hills.
  { name: 'cliff', at: 0.36, eye: [150, 42, 1250], look: [175, 52, 1290], wait: 12000 }, { name: 'canyon-floor', at: 0.12, eye: [2440, 60, 930], look: [2425, 50, 880], wait: 12000 },
  { name: 'falls-jungle', at: 0.13, eye: [-955, 42.5, 511], look: [-1018, 74, 561], wait: 12000 }, { name: 'falls-woods', at: 0.375, eye: [122.6, 42, 1205], look: [133, 82, 1306], wait: 12000 }, { name: 'falls-lake', at: 0.12, eye: [-136, 34, 840], look: [-221, 56, 826], wait: 12000 },
  { name: 'marsh', at: 0.12, eye: [616, 30.4, -324], look: [632, 30, -308], wait: 9000 }, { name: 'marsh-night', at: 0.7, eye: [616, 30.4, -324], look: [632, 30, -308], wait: 9000 }, { name: 'painted', at: 0.455, eye: [-575, 80, -1000], look: [-520, 55.7, -1140], wait: 12000 }, { name: 'painted-dawn', at: 0.03, over: true, eye: [-545, 2, -1069], look: [-530, 3, -1106], wait: 9000 },
  { name: 'veils', at: 0.38, eye: [0, 75, -60], look: [-28.4, 89, -156], wait: 9000 }, { name: 'isle', at: 0.2, eye: [30, 34, -1010], look: [24, 44, -1175], wait: 9000 }, { name: 'far-fall', at: 0.03, over: true, eye: [-117, 2, 741], look: [-102, 3, 778], wait: 12000 },
  // The missions, each in its site's own frame (missions/sites.ts): [x, z, height over its floor].
  { name: 'shrine', at: 0.09, site: 'mirror', eye: [6, 27, 2.2], look: [-1, 8, 6.5], wait: 14000 }, { name: 'shrine-dusk', at: 0.47, site: 'mirror', eye: [-34, 20, 12], look: [2, -10, 6], wait: 14000 }, { name: 'spire', at: 0.2, site: 'tower', eye: [5.5, 6.5, -50], look: [-3, -4, -47], wait: 14000 },
  { name: 'spire-books', at: 0.2, site: 'tower', eye: [4, -4.5, -26], look: [-4, 3, -23.5], wait: 14000 }, { name: 'spire-dusk', at: 0.475, site: 'tower', eye: [60, 70, 2], look: [0, 0, 25], wait: 14000 }, { name: 'bell-mouth', at: 0.2, site: 'bell', eye: [5, 14, 27], look: [0, -8, 21], wait: 14000 },
  // Far out.
  { name: 'blooms', at: 0.1, over: true, eye: [4, 2.2, -18], look: [-6, 5, -60] }, { name: 'bluebells', at: 0.12, over: true, eye: [176, 2, -60], look: [190, 1, -100] }, { name: 'crimson', at: 0.3, over: true, eye: [-392, 3, -40], look: [-420, 1, -90] },
  { name: 'glide', at: 0.35, eye: [0, 95, 40], look: [250, 60, -150] }, { name: 'ranges', at: 0.12, eye: [355, 190, 2080], look: [-568, 140, 712], wait: 12000 }, { name: 'lake', at: 0.46, over: true, eye: [530, 14, -880], look: [600, -25, -1078], wait: 12000 },
  { name: 'canyon', at: 0.1, over: true, eye: [2440, 16, 930], look: [2400, -70, 600], wait: 12000 }, { name: 'firs', at: 0.08, over: true, eye: [660, 16, -720], look: [680, -60, -930], wait: 12000 }, { name: 'range-night', at: 0.66, over: true, eye: [-500, 16, -720], look: [-758, -60, -958], wait: 12000 },
];

const server = await serveBuild(resolve(arg('--build', 'build')));
let browser;
try {
  browser = await launch({});
  const p = await openPlay(browser, server.url, { viewport: phone ? { width: 956, height: 440 } : { width: 1440, height: 810 }, dpr: phone ? 2 : 1, tier: arg('--tier', phone ? 'med' : 'high'), search: phone ? '&grass=small' : '' });
  for (const [i, s] of STOPS.entries()) {
    if (half !== null && (i * 2 >= STOPS.length ? 1 : 0) !== +half) continue;
    if (only.length && !only.includes(s.name)) continue;
    try {
      if (s.over) { // the ground there first, or there is nothing to stand over
        await p.page.evaluate(({ eye: [x, , z] }) => window.__craftyLookbook.pose({ position: [x, 160, z], lookAt: [x + 1, 60, z + 1] }), s);
        await p.page.waitForFunction(({ eye: [x, , z] }) => window.__craftyLookbook.groundAt({ x, z }) !== null, s, { timeout: 40000, polling: 200 });
      }
      if (s.after) { await p.page.evaluate((kind) => window.__craftyLookbook.weather(kind), s.after); await delay(2500); } // what a storm leaves behind it
      await p.page.evaluate((asks) => { const own = window.__asked ??= location.search; history.replaceState(null, '', location.pathname + (asks ? `${own || '?'}${own ? '&' : ''}${asks}` : own)); }, s.asks ?? '');
      await p.page.evaluate(({ stand, eye, look, over, sky, site }) => {
        const b = window.__craftyLookbook, up = ([x, y, z]) => [x, over ? Math.max(28.4, b.groundAt({ x, z }) ?? 40) + y : y, z];
        b.weather(sky ?? 'fair');
        if (site) { const q = window.__craftyEyes.missions()[site].site(), to = ([x, z, h]) => { const [c, d] = [[x, z], [z, -x], [-x, -z], [-z, x]][q.turn ?? 0]; return [q.x + c, q.floor + h, q.z + d]; }; b.pose({ position: to(eye), lookAt: to(look) }); return; }
        if (stand) { b.clear(); b.stand({ position: [stand[0], (b.groundAt({ x: stand[0], z: stand[1] }) ?? 52) + 2.2, stand[1]] }); b.look({ heading: stand[2], pitch: stand[3] }); } else b.pose({ position: up(eye), lookAt: up(look) });
      }, s);
      // The hour stands still, or it has gone on by the time the clouds are whole, and setting it back would begin them again.
      await p.page.evaluate((at) => { clearInterval(window.__hour); window.__craftyLookbook.setCycle(at); window.__hour = setInterval(() => window.__craftyLookbook.setCycle(at), 400); }, s.at);
      await delay(s.wait ?? 4000);
      await p.page.waitForFunction(() => window.__craftyLookbook.skyWhole(), null, { timeout: 60000, polling: 200 }).catch(() => console.log(s.name, 'before its clouds'));
      await p.page.evaluate(({ at, stand }) => { const b = window.__craftyLookbook; clearInterval(window.__hour); b.setCycle(at); b.clearHostiles({ radius: 30 }); if (stand) b.look({ heading: stand[2], pitch: stand[3] }); }, s);
      await delay(1200);
      await p.page.screenshot({ path: join(out, `${s.name}.jpg`), type: 'jpeg', quality: 88, timeout: 60000 });
      console.log(s.name);
    } catch (e) { console.log(s.name, 'failed:', String(e.message).slice(0, 200)); }
  }
  if (p.errors.length) console.log('errors', JSON.stringify(p.errors));
} finally { await browser?.close(); server.close(); }
process.exit(0);
