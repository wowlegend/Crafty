#!/usr/bin/env node
// card-parts.mjs: what one thing costs the graphics card, in the real game: how long a frame keeps the card busy with it and
// without it, in turn, a few times over. The card alone, as card.mjs has it: frames are written with nothing sent, sent at once,
// and the clock runs until the card is done, so a machine that is busy with something else hardly shows.
//   node scripts/perf/card-parts.mjs [--build build] [--tiers high,med] [--screens laptop,phone] [--places field,village,walk,fight,night] [--software]
//   --by-pass   instead: every pass of the frame left out in turn, by its size and kind, the world's also with its corners and without its points, and what is
//               left when none is drawn
//   --against <build>   instead: this build against that one, both open at once and one held still while the other is timed, a moment of each in turn. A machine
//               that slows down for a while slows them both, so the difference holds where two readings minutes apart are half as much again from each other.
//   --shots <dir> [--cases 'all points']   no timing: the same moments drawn each way, in motion, as pictures
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild, settle } from './_page.mjs';
import { SCENES as TIMED } from './_scenes.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }, list = (k, d) => arg(k, d).split(',');
const software = process.argv.includes('--software');
/** Screens people play on: CSS size and pixel ratio. */
const SCREENS = { laptop: [1728, 1117, 2], phone: [956, 440, 3], tablet: [1376, 1032, 2], wide: [2560, 1600, 1] };
/** Places by the eye: a glade under trees, open grass with trees far off, a wood of the jungle, a lane into the village, a wood of firs in the snow, the deep jungle, willows by a lake, dunes with cacti. */
const POSES = {
  field: { position: [52, 50.02, 88], lookAt: [70, 49, 60] }, open: { position: [0, 53.2, -22], lookAt: [0, 51.6, -60] },
  cliff: { far: true, position: [150, 42, 1250], lookAt: [175, 52, 1290] }, mesa: { far: true, position: [-575, 62, -1000], lookAt: [-520, 55.7, -1060] },
  dunes: { far: true, position: [-534, 42.5, -426], lookAt: [-500, 50, -475] },
  jungle: { position: [60, 55.4, 0], lookAt: [80, 56, 10] }, lane: { position: [14, 52.1, 30], lookAt: [0, 52.5, 0] }, hills: { position: [0, 62, 75], lookAt: [0, 50, 0] }, dawn: { cycle: 0.012, position: [0, 62, 75], lookAt: [0, 50, 0] }, 'dawn-lake': { cycle: 0.012, position: [530, 55, -880], lookAt: [600, 48, -1078] },
  rift: { position: [0, 53.6, -22], lookAt: [14, 76, -60] }, snow: { position: [20, 52, 300], lookAt: [60, 46, 350] }, 'northern-lights': { cycle: 0.7, position: [20, 60, 330], lookAt: [-60, 85, 200] }, rainforest: { position: [88, 48.4, -250], lookAt: [76, 49, -275] }, swamp: { position: [616, 30.4, -324], lookAt: [632, 30, -308] }, isle: { position: [30, 34, -1010], lookAt: [24, 44, -1175] }, falls: { position: [-955, 42.5, 511], lookAt: [-1018, 76, 561] }, painted: { position: [-575, 80, -1000], lookAt: [-520, 55.7, -1140] }, desert: { position: [-453, 54, -452], lookAt: [-430, 53, -470] },
  // What a new player sees first: the village on its hill, and the great mountain behind it.
  herd: { position: [52, 50.5, -122], lookAt: [40, 48.5, -134] },
  first: { position: [8, 52.8, 34], lookAt: [-3, 59, 0] },
  // The same in a thunderstorm, toward where it ends.
  storm: { weather: 'storm', position: [8, 52.8, 34], lookAt: [-14, 57, 10] },
  // The same as the storm has gone: the land is wet, and a bow stands over it (render/rainbow.ts).
  // The moon before the sun, and the night the stars fall: `asks` is laid on the page's address, which gives any day either (render/eclipse.ts, starfall.ts).
  eclipse: { asks: 'eclipse', cycle: 0.25, position: [12, 54.3, 34], lookAt: [-24, 78, -14] }, starfall: { asks: 'starfall', cycle: 0.7, position: [12, 54.3, 34], lookAt: [-24, 80, -14] },
  // The stag of light, a few steps off (render/LightStag.tsx).
  // A deep wood by night with its fireflies (render/FireflyWood.tsx), and whatever else shines there.
  fireflies: { far: true, cycle: 0.673, position: [548, 52.9, -40], lookAt: [584, 53.7, -24] },
  // The Wanderer over a meadow (render/Wanderer.tsx), as near as it fills the picture, by day and by night.
  wanderer: { far: true, cycle: 0.25, position: [151, 53, -145], lookAt: [136, 90, -215] }, 'wanderer-night': { far: true, cycle: 0.7, position: [170, 50, 108], lookAt: [206, 84, 134] },
  // Fresh snow that a crowd has trodden (render/trodden.ts), by a winter wood in the late sun.
  tracks: { far: true, trodden: true, cycle: 0.44, position: [20, 49.6, 322], lookAt: [20, 46.5, 336] },
  // The boulder by the first step of the first world, three steps off: moss and stone fill the picture.
  boulder: { position: [10.4, 52.6, 33.6], lookAt: [8.2, 51.7, 32.5] },
  // Before the frozen waterfall of the first world's south bay (world/icefalls.ts), with the sun through it.
  icefall: { far: true, cycle: 0.4, position: [404, 30.3, 495], lookAt: [432, 36, 491] },
  // Up to the warm springs over their shallow pools (world/hotspring.ts), before the knight that kneels near home, and the lanterns of the village gate from close by.
  springs: { far: true, cycle: 0.2, position: [1099, 65.6, 473.5], lookAt: [1111, 66.2, 486.6] }, knight: { far: true, cycle: 0.25, position: [-613, 69, -75.5], lookAt: [-648, 83, -56] }, gate: { position: [2.75, 52.4, 12.9], lookAt: [0.5, 52.2, 0] }, doves: { position: [3.4, 52.6, 7.4], lookAt: [0.7, 51.5, 2.5] },
  // On the trail in the bamboo wood (world/bambooWoods.ts), canes and leaves over all of the view.
  bamboo: { far: true, cycle: 0.375, position: [6.5, 46.4, -148], lookAt: [5, 50.5, -175] },
  // Among the firs east of the village.
  firs: { far: true, cycle: 0.375, position: [231, 56.7, 83], lookAt: [218, 61, 88.5] },
  // On the beach below the village, under its cherry trees in flower (world/blossomWoods.ts), before the frozen wave.
  blossom: { far: true, cycle: 0.1875, position: [-102, 31.7, 62], lookAt: [-92, 35, 10] },
  // From the top of the terraced fields (world/terraces.ts) as the day ends, all their water and walls before one.
  terraces: { far: true, cycle: 0.4875, position: [604, 74.4, 14], lookAt: [490, 54, 0] },
  // Before the wave that never fell (world/standingWave.ts), all of it in view over its lake; and in the hall under its lip, ice on every side.
  wave: { far: true, cycle: 0.2, position: [-133, 30.2, 0], lookAt: [-225, 59.5, -84] }, 'wave-hall': { far: true, cycle: 0.2, position: [-157, 31, -113], lookAt: [-196, 48, -68] },
  // In the pool of the island with the falls (world/fallsIsle.ts), all sixteen before one: the dearest look at it.
  horseshoe: { far: true, cycle: 0.35, position: [-14, 32.5, 862], lookAt: [-10, 52, 955] },
  // On the bank of a waterfall's brook (world/torrents.ts, brookBeds.ts), the first world's own fall in the west, with the fall behind it.
  brook: { far: true, cycle: 0.4375, position: [-195.3, 46.3, 804.2], lookAt: [-215, 47, 811.6] },
  stag: { asks: 'stag', cycle: 0.72, position: [190, 54, -50], lookAt: [214, 54, -21] },
  // New Year's night at its height: every shell of the great end, and the river of lanterns behind them (render/Feast.tsx).
  feast: { asks: 'feast', cycle: 0.733, position: [3, 53.6, 24], lookAt: [-5, 66, -20] },
  'lane-night': { cycle: 0.66, position: [2.6, 54, 25], lookAt: [0, 53, 0] }, 'rain-night': { weather: 'rain', cycle: 0.64, position: [-6, 55.4, 7], lookAt: [10, 53, -8] },
  bow: { after: 'storm', cycle: 0.396, position: [20, 58, -75], lookAt: [8, 60, 0] },
  // The village and the great mountain just after the sun has gone (render/afterglow.ts).
  peaks: { cycle: 0.508, position: [0, 62, 75], lookAt: [0, 50, 0] },
  // The great broken ring by the fire in its court, and a reef under the sea.
  'bay-night': { far: true, cycle: 0.69, position: [-88, 43.4, 14], lookAt: [-190, 54, 24] }, bay: { far: true, position: [-88, 43.4, 14], lookAt: [-190, 54, 24] }, ring: { position: [1.5, 54.4, -4.8], lookAt: [0, 52.6, -17] }, reef: { position: [-150, 22.5, -10], lookAt: [-200, 16, 10] },
  // The wood of great mushrooms by night, a wood of kelp in the cold sea, and the glade by moonlight with nobody in it.
  'deep-wood': { far: true, position: [548, 52.9, -40], lookAt: [584, 53.7, -24] }, 'cold-sea': { far: true, position: [334, 30.4, 465], lookAt: [311, 30.4, 432] }, 'great-rock': { far: true, position: [-292, 30.4, -167], lookAt: [-258, 34, -189] }, 'dark-lake': { far: true, cycle: 0.51, position: [-270, 30, -450], lookAt: [-289, 33, -507] },
  caps: { far: true, cycle: 0.66, position: [588, 31.5, -322], lookAt: [604, 36.3, -312] }, kelp: { far: true, position: [204, 20, 564], lookAt: [230, 21.5, 590] }, moon: { cycle: 0.69, position: [52, 50.02, 88], lookAt: [70, 49, 60] },
  // The river of flowers north of the village, and one that covers a slope.
  blooms: { position: [4, 53.7, -18], lookAt: [-6, 55.8, -60] }, slope: { position: [184, 55.2, -74], lookAt: [187, 54.3, -80] },
  // Close under the Isleback as it comes from the mountain, at the hour these pictures are taken.
  beast: { position: [-150, 110, -400], lookAt: [-176, 153, -547] },
  // From a glider's height, west over the water and east over the woods.
  'above-west': { position: [0, 95, 40], lookAt: [-200, 40, 200] }, 'above-east': { position: [0, 95, 40], lookAt: [250, 60, -150] },
  // Inside the missions, in a site's own frame: [x, z, height over its floor].
  bell: { site: 'bell', at: [7, -24, 11.7], look: [-6, -17, 8] }, 'bell-floor': { site: 'bell', at: [-6, -14, 1.7], look: [5, -28, 7] }, mirror: { site: 'mirror', at: [0.5, 12.5, 1.7], look: [0.5, 2, 3] }, court: { site: 'mirror', at: [1.5, -12, 2], look: [0, -26, 4] }, shrine: { site: 'mirror', at: [-14, 27, 3], look: [1, 8, 6] },
  'bell-mouth': { site: 'bell', at: [3, 18, 26.4], look: [0, -4, 26.4] },
  // The Upside-Down Tower the right way up, which stands under the ground: its hall, and its library with books, gallery and seven windows.
  spire: { site: 'tower', at: [5.5, 6.5, -50], look: [-3, -4, -47] }, 'spire-books': { site: 'tower', at: [4, -4.5, -26], look: [-4, 3, -23.5] },
  // Where the Shadow Dragon waits, in that landmark's own frame, with it there.
  lair: { lair: true, at: [-12, 16, 2.4], look: [2, -30, 16], dragon: 'rest' }, 'lair-floor': { lair: true, at: [9, 15, 8], look: [-3, -8, 0.5], dragon: 'roar' }, 'lair-gate': { lair: true, at: [0, 48, 2.2], look: [0, -20, 17] },
  // In the nearest cave: before its mouth, on the way into its gallery, and in its hall.
  'cave-mouth': { cave: true, position: [55.7, 47.5, 63.8], lookAt: [64.2, 47.2, 58.3] }, gallery: { cave: true, position: [70.5, 44.1, 51.4], lookAt: [68.9, 42.3, 40.5] }, hall: { cave: true, position: [73, 36.4, 27], lookAt: [80.8, 36.3, 22.6] },
  // The wild lands' mountains: a canyon in dry country, and over a lake among the ranges.
  canyon: { far: true, position: [2440, 46.1, 930], lookAt: [2400, 102.9, 600] }, ranges: { far: true, position: [355, 190, 2080], lookAt: [-568, 140, 712] },
  // By the great ruins: a stone tree in flower, temples that a tree broke open, a bridge and a tower.
  cherry: { by: 'eldertree', stood: 77.1, position: [2158.2, 83.6, -3069.4], lookAt: [2232, 111.6, -3064] }, temple: { by: 'temple', stood: 67.5, position: [1560.5, 80, -1590], lookAt: [1560, 92, -1528] }, crimson: { by: 'temple', stood: 169.3, position: [-559.1, 189.8, -1645.6], lookAt: [-552, 195.8, -1576] },
  bridge: { by: 'bridge', stood: 86.1, position: [-761.6, 92.6, -1544.1], lookAt: [-776, 102.6, -1592] }, tower: { by: 'beacon', stood: 68.6, position: [1396.3, 83.1, 891.2], lookAt: [1400, 93.1, 936] },
};
/** IN THE PAGE: where a place inside a mission is in this world. */
const within = ({ site, at, look }) => {
  const s = window.__craftyEyes.missions()[site].site(), to = ([x, z, h]) => { const [a, b] = [[x, z], [z, -x], [-x, -z], [-z, x]][s.turn ?? 0]; return [s.x + a, s.floor + h, s.z + b]; };
  return { position: to(at), lookAt: to(look) };
};
/** Goes over the lair until it stands there, whichever build this is, and says where a place in it is in this world. */
async function intoLair(p, { at, look, dragon }) {
  const [x, z] = [725, 725];
  await p.page.evaluate(([x, z]) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose({ position: [x, 110, z + 12], lookAt: [x, 50, z] }); }, [x, z]);
  await p.page.waitForFunction(() => { const s = window.__craftyLookbook.three().scene; return (s.getObjectByName('lair-glass') || s.getObjectByName('landmark-lair')?.geometry?.index?.count > 9000) && window.__craftyLookbook.groundAt({ x: 725, z: 725 }) !== null; }, null, { timeout: 60000, polling: 250 });
  await delay(6000);
  const pose = await p.page.evaluate(({ at, look }) => {
    const { scene } = window.__craftyLookbook.three(), l = scene.getObjectByName('lair') ?? scene.getObjectByName('landmark-lair'), to = ([x, z, h]) => l.localToWorld(l.position.clone().set(x, h, z)).toArray();
    return { position: to(at), lookAt: to(look), middle: to([0, -4, 1]) };
  }, { at, look });
  if (dragon) await p.page.evaluate(([pose, position]) => window.__craftyLookbook.dragon({ pose, position }), [dragon, pose.middle]);
  return pose;
}
/** Goes to a great ruin until it and the land round it stand there. The heights are for the land that `stood` so high under it. */
async function toRuin(p, { by, stood, position, lookAt }) {
  await p.page.evaluate((at) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose(at); }, { position, lookAt });
  await p.page.waitForFunction(([by, x, z]) => { let near = false; window.__craftyLookbook.three().scene.traverse((o) => { near ||= o.name === `landmark-${by}` && Math.hypot(o.position.x - x, o.position.z - z) < 5 && o.geometry.index.count > 9000; }); return near && window.__craftyLookbook.groundAt({ x, z }) !== null; }, [by, lookAt[0], lookAt[2]], { timeout: 60000, polling: 250 });
  await delay(6000);
  const ground = await p.page.evaluate(([x, z]) => window.__craftyLookbook.groundAt({ x, z }), [lookAt[0], lookAt[2]]), up = ground === null ? 0 : ground - stood, raised = ([x, y, z]) => [x, y + up, z], at = { position: raised(position), lookAt: raised(lookAt) };
  await p.page.evaluate((to) => window.__craftyLookbook.pose(to), at);
  await delay(5000);
  return at;
}
/** Goes far out, once the ground under the eye is there. */
async function toFar(p, { position, lookAt }) {
  await p.page.evaluate((at) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose(at); }, { position, lookAt });
  await p.page.waitForFunction(([x, z]) => window.__craftyLookbook.groundAt({ x, z }) !== null, [position[0], position[2]], { timeout: 60000, polling: 250 });
  await delay(12000);
  return { position, lookAt };
}
/** Goes into the nearest cave, once what stands in it does. */
async function intoCave(p, { position, lookAt }) {
  await p.page.evaluate((at) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose(at); }, { position, lookAt });
  await p.page.waitForFunction(() => window.__craftyLookbook.three().scene.getObjectByName('cave-home0'), null, { timeout: 60000, polling: 250 });
  await delay(9000);
  return { position, lookAt };
}
/** What is set against the game as it is, or against another (`from`): `share` of the points shaded (without it, as the game has it), whose grass, and a part of it done over (`times`). */
const thick = { grass: 'thick' }, more = (part) => ({ ...thick, times: { [part]: 2 }, from: thick });
const CASES = {
  'all points': { share: 1 }, 'half the points': { share: 0.5 }, 'no grass': { grass: 'none' }, 'painted grass': { grass: 'plain' },
  'coarser blades': { set: { least: 2.6 } }, 'a shorter meadow': { set: { reach: 8, end: 21 } }, 'both of those': { set: { least: 2.6, reach: 8, end: 21 } },
  // what lights a point, and what paints it
  'no shadow on it': { less: ['shadow'] }, 'no fog': { less: ['fog'] }, 'no light': { less: ['light'] }, 'no paint': { less: ['paint'] }, 'no ambient': { less: ['ambient'] }, 'no light on the air': { less: ['air'] }, 'no glow': { less: ['glow'] }, 'textures as they come': { less: ['finer'] }, 'flat': { less: ['shadow', 'fog', 'light', 'paint', 'ambient'] },
  // what stands in the view, by name
  ...Object.fromEntries(Object.entries({ trees: '^tree(s|-bodies)$', cover: '^cover$', water: '^(water|depths)', 'far land': '^far-', 'the range': '^far-range$', 'the crown': '^far-crown$', 'the far plain': '^far-plain$', 'the beast': '^isleback$', 'the waterfalls': '^torrent', 'their sheets': '^torrent$', 'their spray': '^torrent-spray$', 'their stones': '^torrent-stones$', 'the wave': '^(standing-wave|caught-ship)$', 'the clumps': '^cover-', 'the birds': '^(sky-)?birds$', 'the crowd': '^crowd', 'the village': '^(village|place)', 'the fire': '^(hearth|embers|smoke)', 'the rift': '^rift|mission-rift', 'what is seen through': 'CLEAR', 'the great veils': '^far-falls$', land: '^land$', sky: '^sky$', shadows: '-shadows$', everything: '.' }).map(([name, hide]) => [`without ${name}`, { hide }])),
  'its choosing': more('choose'), 'its marking': more('mark'), 'its drawing': more('draw'), 'its leaves': more('leaves'),
};

/** IN THE PAGE, before the game: a pass whose name is in `window.__leave` is written down and not drawn, one in `window.__pinch` draws all it has into one point:
 *  what is left of its price is its corners'. */
function leavePasses() {
  if (typeof GPUDevice === 'undefined') return;
  const of = new WeakMap(), nothing = new Proxy({}, { get: () => () => {}, set: () => true });
  window.__leave = new Set(); window.__pinch = new Set(); window.__named = new Map();
  const wrap = (proto, name, make) => { const own = proto[name]; proto[name] = make(own); };
  wrap(GPUTexture.prototype, 'createView', (own) => function createView(d) { const v = own.call(this, d); of.set(v, [Math.max(1, this.width >> (d?.baseMipLevel ?? 0)), Math.max(1, this.height >> (d?.baseMipLevel ?? 0)), this.format]); return v; });
  const go = (name) => { window.__named.set(name, (window.__named.get(name) ?? 0) + 1); return window.__leave.has(name) || window.__leave.has('*'); };
  wrap(GPUCommandEncoder.prototype, 'beginRenderPass', (own) => function beginRenderPass(d) {
    const to = [...(d.colorAttachments ?? [])].filter(Boolean), [w, h, format] = of.get(to[0]?.view ?? d.depthStencilAttachment?.view) ?? ['?', '?', '?'];
    const name = `${w}x${h} ${to.length > 1 ? `${to.length} x ` : ''}${format}${to.length && d.depthStencilAttachment ? ' and depth' : ''}`;
    if (go(name)) return nothing;
    const pass = own.call(this, d);
    if (window.__pinch.has(name)) { pass.setScissorRect(0, 0, 1, 1); pass.setScissorRect = () => {}; }
    return pass;
  });
  wrap(GPUCommandEncoder.prototype, 'beginComputePass', (own) => function beginComputePass(d) { return go('compute') ? nothing : own.call(this, d); });
}

/** IN THE PAGE: sets the case, lets the picture settle, and answers with the quickest of `rounds`, ms a frame. */
async function cardFrame({ share, grass = 'thick', times = {}, set = {}, less = [], hide = null, leave = [], pinch = [], frames = 3, rounds = 6, warm = 14, stay = false }) {
  const { scene, gl } = window.__craftyLookbook.three(), { advance } = scene.__r3f.root.getState(), { queue } = gl.backend.device, { submit } = queue;
  window.__craftyShare = share;
  // All of the points the tier asks for: a slow card opens at half of them (render/deviceTier.ts openingShare), and a time taken so says nothing of a phone that does not.
  const store = window.useGameStore, eased = store.getState().pointsEased;
  window.__eased = Math.min(window.__eased ?? 1, eased);
  if (eased !== 1) store.setState({ pointsEased: 1 });
  (window.__craftyPasses ??= new Set())[grass === 'thick' ? 'delete' : 'add']('sward');
  const sward = scene.getObjectByName('sward')?.userData.sward, usual = { ...sward?.times }, usualSet = { ...sward?.set };
  Object.assign(sward?.times ?? {}, times); Object.assign(sward?.set ?? {}, set);
  // Taken off every surface: the shader is made again without it, and put back after.
  const back = [], without = (o, key, value) => { const was = o[key]; if (was === undefined || was === value) return false; o[key] = value; back.push(() => { o[key] = was; }); return true; }, touched = new Set();
  const anew = less.includes('finer');
  if (anew) {
    const { backend } = gl, make = backend.createNodeBuilder;
    without(backend, 'createNodeBuilder', (o, r) => {
      const b = make.call(backend, o, r);
      delete b.generateTexture; delete b.generateTextureGrad;
      return b;
    });
    scene.traverse((o) => { for (const m of [o.material ?? []].flat()) touched.add(m); });
  }
  for (const pass of ['ambient', 'air']) if (less.includes(pass)) { window.__craftyPasses.add(pass); back.push(() => window.__craftyPasses.delete(pass)); }
  if (less.length) scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (less.includes('shadow') && without(o, 'receiveShadow', false)) touched.add(o.material);
    for (const m of [o.material].flat()) if (!m.isShaderMaterial && !m.transparent) for (const [what, key, value] of [['fog', 'fog', false], ['light', 'lights', false], ['paint', 'colorNode', null]]) if (less.includes(what) && without(m, key, value)) touched.add(m);
  });
  const again = () => { for (const m of touched) for (const q of [m].flat()) if (anew) q.dispose(); else q.needsUpdate = true; };
  again();
  let best = Infinity, clock = Math.max(window.__clock ?? 0, performance.now());
  const step = () => { gl._nodes.nodeFrame.update(); advance(clock += 1000 / 60); }, none = [];
  window.__pp.hold();
  try {
    for (let i = 0; i < (anew ? 150 : touched.size ? 40 : warm); i++) {
      step();
      if (touched.size) await new Promise((done) => { setTimeout(done, 40); }); // its shader is on the way
      const gone = hide === 'CLEAR' ? { test: (name, o) => [o.material].flat()[0]?.transparent } : hide ? new RegExp(hide) : grass === 'none' ? /^(grass-|sward$)/ : null;
      if (gone) scene.traverse((o) => { if ((o.isMesh || o.isPoints) && gone.test(o.name || '-', o) && o.layers.mask) { const { mask } = o.layers; none.push(() => { o.layers.mask = mask; }); o.layers.mask = 0; } });
      await queue.onSubmittedWorkDone();
    }
    for (const name of leave) window.__leave.add(name);
    for (const name of pinch) window.__pinch.add(name);
    for (let k = 0; k < rounds; k++) {
      const held = [];
      queue.submit = (l) => { held.push(...l); };
      try { for (let i = 0; i < frames; i++) step(); } finally { queue.submit = submit; }
      const from = performance.now();
      submit.call(queue, held);
      await queue.onSubmittedWorkDone();
      if (held.length < frames * 2) throw new Error('no frame was written');
      best = Math.min(best, (performance.now() - from) / frames);
      await new Promise((done) => { setTimeout(done, 20); });
    }
    return best;
  } finally { window.__clock = clock; window.__leave.clear(); window.__pinch.clear(); Object.assign(sward?.times ?? {}, usual); Object.assign(sward?.set ?? {}, usualSet); for (const f of back) f(); again(); for (const f of none) f(); if (!stay) window.__pp.go(); }
}
/** IN THE PAGE: the game goes on by hand for `frames`, drawn this way, and stays there. */
async function on({ share, grass = 'thick', frames = 30 }) {
  const { scene, gl } = window.__craftyLookbook.three(), { advance } = scene.__r3f.root.getState(), { queue } = gl.backend.device;
  window.__craftyShare = share;
  (window.__craftyPasses ??= new Set())[grass === 'thick' ? 'delete' : 'add']('sward');
  let clock = Math.max(window.__clock ?? 0, performance.now());
  window.__pp.hold();
  for (let i = 0; i < frames; i++) { gl._nodes.nodeFrame.update(); advance(clock += 1000 / 60); await queue.onSubmittedWorkDone(); }
  window.__clock = clock;
}
/** And the crowd of the night by day, with powers thrown into it. */
const SCENES = { ...TIMED, fight: {
  async enter(p) { const made = await TIMED.night.enter(p); await p.page.evaluate(() => { window.__craftyLookbook.setCycle(0.2); }); await delay(1500); return made; },
  async act(p) { for (const key of ['Digit3', 'Digit1', 'Digit2']) { await p.page.keyboard.press(key, { delay: 60 }); await delay(250); } },
  leave: (p) => TIMED.night.leave(p),
} };
/** The missions' far scenes come a while after the world is seen, and among them the Rift over the start: until then a frame is short of them. */
async function here(p, id = 'rift') {
  const at = await p.page.waitForFunction((id) => {
    let n = 0;
    window.__craftyLookbook.three().scene.getObjectByName(`mission-${id}`)?.traverse((o) => { n += o.isMesh ? 1 : 0; });
    return n > 3 && Math.round(performance.now());
  }, id, { timeout: 60000, polling: 250 }).then((h) => h.jsonValue()).catch(() => null);
  console.log(at ? `the ${id} is here, ${at / 1000} s after the page` : `the ${id} never came`);
  await delay(3000);
}
/** Brings the player to `place` and waits until all of it is there. */
async function goTo(p, place) {
  const at = POSES[place], L = (f, v) => p.page.evaluate(f, v);
  if (!at) {
    await L(() => window.__craftyLookbook.clear());
    try { await SCENES[place].enter(p); } catch { await delay(3000); await SCENES[place].enter(p); } // a slow machine may miss the first press
    return;
  }
  if (at.after) { await L((kind) => window.__craftyLookbook.weather(kind), at.after); await delay(2500); }
  await L((asks) => { const own = window.__asked ??= location.search; history.replaceState(null, '', location.pathname + (asks ? `${own || '?'}${own ? '&' : ''}${asks}` : own)); }, at.asks ?? '');
  await L((kind) => window.__craftyLookbook.weather(kind), at.weather ?? 'fair');
  const to = at.lair ? await intoLair(p, at) : at.by ? await toRuin(p, at) : at.cave ? await intoCave(p, at) : at.far ? await toFar(p, at) : at.site ? await L(within, at) : at;
  await L((to) => { window.__craftyLookbook.setCycle(to.cycle); window.__craftyLookbook.pose(to); }, { ...to, cycle: at.cycle ?? 0.2 });
  await delay(4000);
  await settle(p, 30000);
  if (at.trodden) { await L(([x, , z]) => window.__craftyLookbook.tread?.(x, z), at.lookAt); await delay(1500); }
  if (!at.lair && !at.by && !at.cave && !at.far) await here(p, at.site);
}
const middle = (a) => a.toSorted((x, y) => x - y)[a.length >> 1];

const shots = arg('--shots', ''), only = arg('--cases', ''), cases = Object.entries(CASES).filter(([name]) => !only || only.split(',').includes(name));
if (shots) mkdirSync(shots, { recursive: true });
const server = await serveBuild(resolve(arg('--build', join(import.meta.dirname, '../../build'))));
const search = arg('--search', list('--screens', 'laptop,phone').every((s) => s === 'phone' || s === 'tablet') ? '&grass=small' : '&grass=thick'), against = arg('--against', ''); // a phone is `SMALL` (render/small.ts), and has less to draw for it
/** Two builds side by side: what the card takes for a frame of each, and how much more this one's is (`from` and `to`: the middle half of the turns). */
async function sideBySide() {
  const other = await serveBuild(resolve(against)), hold = (p) => p.page.evaluate(() => window.__pp.hold()), go = async (p) => { await p.page.bringToFront(); await p.page.evaluate(() => window.__pp.go()); };
  try {
    for (const screen of list('--screens', 'phone,laptop')) for (const tier of list('--tiers', 'high')) {
      const [width, height, dpr] = SCREENS[screen], open = (url) => openPlay(browser, url, { viewport: { width, height }, dpr, tier, before: leavePasses, search });
      const now = await open(server.url);
      await hold(now);
      const was = await open(other.url), both = [now, was];
      for (const place of list('--places', 'first,night')) try {
        for (const p of both) { await hold(p === now ? was : now); await go(p); await goTo(p, place); await hold(p); }
        const a = [], b = [];
        for (let k = 0; k < Number(arg('--rounds', '16')); k++) for (const p of k % 2 ? both : both.toReversed()) (p === now ? b : a).push(await p.page.evaluate(cardFrame, { rounds: 2, warm: 4, stay: true }));
        const more = b.map((v, i) => v - a[i]).toSorted((x, y) => x - y), n = (v) => +v.toFixed(2);
        console.log('PAIR', JSON.stringify({ screen, tier, place, was: n(middle(a)), now: n(middle(b)), more: n(middle(more)), from: n(more[more.length >> 2]), to: n(more[(more.length * 3) >> 2]) }));
        if (!POSES[place]) for (const p of both) { await go(p); await SCENES[place].leave?.(p); await hold(p); }
      } catch (e) { console.log(`${screen} ${tier} ${place}:`, e.message); }
      for (const p of both) { if (p.errors.length) console.log('errors', p === now ? 'now' : 'was', JSON.stringify(p.errors)); await p.context.close(); }
    }
  } finally { other.close(); }
}
/** Every place in turn, there and back again: the quickest frame that each visit saw, for the rented machine is now slower and now quicker by half. Dearest first. */
async function tour(p, screen, tier) {
  let told = false;
  const places = list('--places', 'first,night'), seen = new Map(places.map((place) => [place, []]));
  for (let visit = 0; visit < Number(arg('--visits', '2')); visit++) for (const place of visit % 2 ? places.toReversed() : places) try {
    await goTo(p, place);
    const quickest = [];
    for (let k = 0; k < 3; k++) quickest.push(await p.page.evaluate(cardFrame, { rounds: 6 }));
    seen.get(place).push(+Math.min(...quickest).toFixed(2));
    console.log('VISIT', screen, tier, place, quickest.map((v) => v.toFixed(1)).join(' '));
    if (!told) { told = true; console.log('FOUND', JSON.stringify(await p.page.evaluate(() => ({ eased: window.__eased, thick: !!window.__craftyLookbook.three().scene.getObjectByName('sward'), card: Object.entries(localStorage).filter(([k]) => /device|eased|weak/.test(k)) })))); }
    if (!POSES[place]) await SCENES[place].leave?.(p);
  } catch (e) { console.log(`${screen} ${tier} ${place}:`, e.message); }
  const canvas = await p.page.evaluate(() => { const { gl } = window.__craftyLookbook.three(); return `${gl.domElement.width}x${gl.domElement.height}`; });
  console.log('TOUR', JSON.stringify({ screen, canvas, tier, ms: Object.fromEntries([...seen].filter(([, v]) => v.length).toSorted(([, a], [, b]) => Math.min(...b) - Math.min(...a))) }));
}
let browser;
try {
  browser = await launch({ custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  if (against) await sideBySide();
  else for (const screen of list('--screens', 'laptop,phone')) for (const tier of list('--tiers', 'high,med')) {
    const [width, height, dpr] = SCREENS[screen], p = await openPlay(browser, server.url, { viewport: { width, height }, dpr, tier, before: leavePasses, search });
    if (process.argv.includes('--tour')) { await tour(p, screen, tier); await p.context.close(); continue; }
    for (const place of list('--places', 'field,night')) try {
      await goTo(p, place);
      if (shots) {
        for (const [name, how] of [['as it is', {}], ...cases]) {
          for (let i = 0; i < Number(arg('--frames', '1')); i++) {
          await SCENES[place]?.act?.(p);
          await p.page.evaluate(on, how);
          try { await p.page.screenshot({ path: join(shots, `${arg('--label', '')}${screen}-${tier}-${place}-${name.replace(/[ ,]+/g, '-')}${i || ''}.png`), timeout: 90000 }); } finally { await p.page.evaluate(() => { window.__pp.go(); }); }
          }
        }
        if (!POSES[place]) await SCENES[place].leave?.(p);
        continue;
      }
      const got = {}, whole = [];
      let set = cases;
      if (process.argv.includes('--by-pass')) {
        await p.page.evaluate(() => window.__named.clear());
        await p.page.evaluate(cardFrame, {});
        const named = await p.page.evaluate(() => [...window.__named]), most = Math.max(...named.map(([, n]) => n));
        set = [...named.filter(([, n]) => n > most / 40).flatMap(([name]) => [[name, { leave: [name] }], ...(/ x /.test(name) ? [[`${name}: its points alone`, { pinch: [name] }]] : [])]), ['all of it', { leave: ['*'] }]];
      }
      for (let round = 0; round < Number(arg('--rounds', '3')); round++) for (const [name, how] of set) {
        const was = await p.page.evaluate(cardFrame, how.from ?? {}), now = await p.page.evaluate(cardFrame, how);
        if (!how.from) whole.push(was);
        (got[name] ??= []).push(now - was);
      }
      const canvas = await p.page.evaluate(() => { const { gl } = window.__craftyLookbook.three(); return `${gl.domElement.width}x${gl.domElement.height}`; });
      console.log('PARTS', JSON.stringify({ screen, canvas, tier, place, frame: +middle(whole).toFixed(2), ...Object.fromEntries(Object.entries(got).map(([k, v]) => [k, +middle(v).toFixed(2)])) }));
      if (!POSES[place]) await SCENES[place].leave?.(p);
    } catch (e) { console.log(`${screen} ${tier} ${place}:`, e.message); }
    if (p.errors.length) console.log('errors', JSON.stringify(p.errors));
    await p.context.close();
  }
} finally { await browser?.close(); server.close(); }
process.exit(0);
