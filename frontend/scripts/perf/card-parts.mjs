#!/usr/bin/env node
// card-parts.mjs: what one thing costs the graphics card, in the real game: how long a frame keeps the card busy with it and
// without it, in turn, a few times over. The card alone, as card.mjs has it: frames are written with nothing sent, sent at once,
// and the clock runs until the card is done, so a machine that is busy with something else hardly shows.
//   node scripts/perf/card-parts.mjs [--build build] [--tiers high,med] [--screens laptop,phone] [--places field,village,walk,fight,night] [--software]
//   --land 1112396542009   in another land than the first, or in it under a law (src/world/law.ts)
//   --founder   by who has the founder's pack: the cape, the crowned lantern and the name in the wall by the fire (places wall, wall-night, walk, night)
//   --by-pass   instead: every pass of the frame left out in turn, by its size and kind, the world's also with its corners and without its points, and what is
//               left when none is drawn
//   --shots <dir> [--cases 'all points']   no timing: the same moments drawn each way, in motion, as pictures
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { delay, launch, openPlay, serveBuild, settle } from './_page.mjs';
import { SCENES as TIMED, openBook, ownBook } from './_scenes.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; }, list = (k, d) => arg(k, d).split(',');
const software = process.argv.includes('--software');
/** Screens people play on: CSS size and pixel ratio. */
const SCREENS = { laptop: [1728, 1117, 2], phone: [956, 440, 3], tablet: [1376, 1032, 2], wide: [2560, 1600, 1] };
/** Places by the eye: a glade under trees, open grass with trees far off, a wood of the jungle, a lane into the village, a wood of firs in the snow, the deep jungle, willows by a lake, dunes with cacti. */
const POSES = {
  field: { position: [52, 50.02, 88], lookAt: [70, 49, 60] }, open: { position: [0, 53.2, -22], lookAt: [0, 51.6, -60] },
  jungle: { position: [60, 55.4, 0], lookAt: [80, 56, 10] }, lane: { position: [14, 52.1, 30], lookAt: [0, 52.5, 0] }, hills: { position: [0, 62, 75], lookAt: [0, 50, 0] },
  rift: { position: [0, 53.6, -22], lookAt: [14, 76, -60] }, snow: { position: [20, 52, 300], lookAt: [60, 46, 350] }, rainforest: { position: [88, 48.4, -250], lookAt: [76, 49, -275] }, swamp: { position: [590, 56, -250], lookAt: [604, 57, -268] }, desert: { position: [-453, 54, -452], lookAt: [-430, 53, -470] },
  // From a glider's height, west over the water and east over the woods.
  'above-west': { position: [0, 95, 40], lookAt: [-200, 40, 200] }, 'above-east': { position: [0, 95, 40], lookAt: [250, 60, -150] },
  // Inside the missions, in a site's own frame: [x, z, height over its floor].
  bell: { site: 'bell', at: [7, -24, 11.7], look: [-6, -17, 8] }, 'bell-floor': { site: 'bell', at: [-6, -14, 1.7], look: [5, -28, 7] }, mirror: { site: 'mirror', at: [0.5, 12.5, 1.7], look: [0.5, 2, 3] }, court: { site: 'mirror', at: [1.5, -12, 2], look: [0, -26, 4] }, shrine: { site: 'mirror', at: [-14, 27, 3], look: [1, 8, 6] },
  // Where the Shadow Dragon waits, in that landmark's own frame, with it there.
  lair: { lair: true, at: [-12, 16, 2.4], look: [2, -30, 16], dragon: 'rest' }, 'lair-floor': { lair: true, at: [9, 15, 8], look: [-3, -8, 0.5], dragon: 'roar' }, 'lair-gate': { lair: true, at: [0, 48, 2.2], look: [0, -20, 17] },
  // In the nearest cave: before its mouth, on the way into its gallery, and in its hall, its giant asleep and awake.
  'cave-mouth': { cave: true, position: [55.7, 47.5, 63.8], lookAt: [64.2, 47.2, 58.3] }, gallery: { cave: true, position: [70.5, 44.1, 51.4], lookAt: [68.9, 42.3, 40.5] }, hall: { cave: true, position: [73, 36.4, 27], lookAt: [80.8, 36.3, 22.6] }, 'hall-awake': { cave: true, awake: true, position: [73, 36.4, 27], lookAt: [80.8, 36.3, 22.6] },
  // Open grass over which a player has built fifty towers, all past the land that stands near.
  towers: { towers: true, position: [0, 62, 75], lookAt: [0, 50, 0] },
  // A hill that hangs in the air, from its foot and from the turf on it.
  loft: { by: 'loft', position: [536.5, 72, -678], lookAt: [536, 84, -616] }, 'loft-top': { by: 'loft', position: [544, 104, -604], lookAt: [536, 102, -616] },
  // A sky whale's bones, and its ghost on its way round them by night.
  whale: { by: 'whale', hour: 0.7, position: [-39, 90, 2196], lookAt: [8, 70, 2376] },
  // A swamp of the carved land: its pools, and the mushrooms that stand in them.
  marsh: { position: [1110, 31, -1350], lookAt: [1160, 31, -1400] },
  // Young ice on a snow country's lake.
  ice: { position: [262, 30.2, 436], lookAt: [290, 24, 470] },
  // Among the corals of a warm shore, over them, and before a forest of kelp.
  reef: { position: [-352, 26.6, -199], lookAt: [-348, 26, -188] }, 'reef-above': { position: [-345, 33, -165], lookAt: [-340, 24, -200] }, kelp: { position: [936, 13.3, -660], lookAt: [948, 16, -690] },
  // Where water comes down a cliff in the woods (world/torrents.ts).
  // Where dolphins leap, from the beach, and the land under a storm.
  pods: { position: [-296, 30.4, 40], lookAt: [-276, 28, 100] }, 'storm-field': { weather: 'storm', position: [0, 53.2, -22], lookAt: [0, 51.6, -60] }, 'marsh-night': { hour: 0.78, position: [1110, 38, -1350], lookAt: [1160, 34, -1400] }, 'fog-field': { weather: 'fog', hour: 0.03, position: [60, 62, -40], lookAt: [-60, 60, -140] }, 'storm-desert': { weather: 'storm', position: [-166, 51.2, -336], lookAt: [-106, 54, -416] }, 'storm-jungle': { weather: 'storm', position: [60, 55.4, 0], lookAt: [80, 56, 10] }, 'flowers-night': { hour: 0.78, position: [-12, 49.4, -84], lookAt: [3, 52.7, -64] }, 'skull-rock': { position: [260, 33, -706], lookAt: [239, 43, -744] }, 'mist-sea': { hour: 0.03, position: [22, 45.4, 100], lookAt: [-8, 48, 152] },
  // Under the great end of a feast's fireworks (`--search '&grass=thick&feast'`).
  feast: { hour: 0.725, position: [-9, 53, -10], lookAt: [-14, 100, -90] },
  // Beside the nearest ship that went down, and in at the hole in her side to the chest in her hold.
  bay: { position: [-543.8, 30.7, 426.3], lookAt: [-549.5, 27, 412.5] },
  grotto: { position: [-218.5, 42, 83.5], lookAt: [-248.5, 32, 143.5] }, 'grotto-inside': { position: [-247, 30, 138.5], lookAt: [-249.1, 29.6, 151.5] },
  wreck: { position: [-99.4, 12.3, -635.7], lookAt: [-113, 11, -637] }, 'wreck-hold': { position: [-109.5, 9, -634.6], lookAt: [-115.2, 7.9, -637.5] },
  // Before the pools of the nearest warm spring.
  spring: { by: 'hotspring', position: [1096.6, 70.4, 484.5], lookAt: [1112, 67, 488] },
  // Before the low wall by the village's fire that has its keeper's name in it (render/KeepersStone.tsx).
  wall: { position: [-2.2, 53.6, -0.8], lookAt: [-4.5, 52.4, -6] }, 'wall-night': { hour: 0.76, position: [-2.2, 53.6, -0.8], lookAt: [-4.5, 52.4, -6] },
  // Before a cliff over a river, dressed (world/cliffSide.ts).
  cliff: { position: [-712, 31, 292], lookAt: [-740, 35, 272] },
  torrent: { position: [122, 39, 1205], lookAt: [133, 62, 1306] },
  // By the great ruins: a stone tree in flower, temples that a tree broke open, a bridge and a tower.
  cherry: { by: 'eldertree', position: [-882, 71, 1635], lookAt: [-808, 94, 1640] }, temple: { by: 'temple', position: [232.5, 95, 1418], lookAt: [232, 113, 1480] },
  bridge: { by: 'bridge', position: [1334.4, 80.1, 727.9], lookAt: [1320, 90.1, 680] }, tower: { by: 'beacon', position: [1396.3, 83.1, 891.2], lookAt: [1400, 93.1, 936] },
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
/** Stands fifty towers of a dozen boxes each in the view, as world/FarBuildsView.tsx would draw them. */
async function withTowers(p, { position, lookAt }) {
  await p.page.evaluate((at) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose(at); }, { position, lookAt });
  await delay(9000);
  await p.page.evaluate(([[x, y, z], [lx, , lz]]) => {
    const m = window.__craftyLookbook.three().scene.getObjectByName('far-builds'), l = Math.hypot(lx - x, lz - z), [ux, uz] = [(lx - x) / l, (lz - z) / l], put = (name, i, v) => m.geometry.getAttribute(name).array.set(v, i * v.length);
    let n = 0;
    for (let i = 0; i < 50; i++) {
      const away = 70 + i * 7, side = ((i * 37) % 60) - 30, bx = Math.round(x + ux * away - uz * side), bz = Math.round(z + uz * away + ux * side);
      for (let k = 0; k < 12; k++, n++) { put('corner', n, [bx + (k % 2) * 8, y - 16 + Math.floor(k / 4) * 8, bz + (Math.floor(k / 2) % 2) * 8]); put('size', n, [k % 2 ? 1 : 9, 8, k % 2 ? 9 : 1]); put('paint', n, [0.3, 0.28, 0.25, k === 11 ? 1 : 0]); }
    }
    for (const name of ['corner', 'size', 'paint']) { m.geometry.getAttribute(name).clearUpdateRanges(); m.geometry.getAttribute(name).needsUpdate = true; }
    m.geometry.instanceCount = n; m.visible = true;
  }, [position, lookAt]);
  return { position, lookAt };
}
/** Goes to a great ruin until it and the land round it stand there. */
async function toRuin(p, { by, hour, position, lookAt }) {
  await p.page.evaluate((at) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose(at); }, { position, lookAt });
  await p.page.waitForFunction(([by, x, z, at]) => { let near = false; window.__craftyLookbook.three().scene.traverse((o) => { near ||= new RegExp(`^landmark-(${by})$`).test(o.name) && Math.hypot(o.position.x - x, o.position.z - z) < 5 && o.geometry.index.count > 9000; }); return near && window.__craftyLookbook.groundAt({ x: at[0], z: at[2] }) !== null; }, [by, lookAt[0], lookAt[2], position], { timeout: 60000, polling: 250 });
  await delay(9000);
  return { position, lookAt, hour };
}
/** Goes into the nearest cave, once what stands in it does. */
async function intoCave(p, { position, lookAt, awake }) {
  await p.page.evaluate((at) => { window.__craftyLookbook.setCycle(0.2); window.__craftyLookbook.pose(at); }, { position, lookAt });
  await p.page.waitForFunction(() => window.__craftyLookbook.three().scene.getObjectByName('cave-home0'), null, { timeout: 60000, polling: 250 });
  await delay(9000);
  // The giant of stone that sleeps by its ore, woken by a scratch.
  if (awake) await p.page.waitForFunction(() => { const e = window.__craftyEyes.mobs.entities.find((m) => m.missionOre && m.health > 0); if (e) e.health = Math.min(e.health, e.maxHealth - 1); return e && !e.missionSleeps; }, null, { timeout: 20000, polling: 250 });
  return { position, lookAt };
}
/** What is set against the game as it is, or against another (`from`): `share` of the points shaded (without it, as the game has it), whose grass, and a part of it done over (`times`). */
const thick = { grass: 'thick' }, more = (part) => ({ ...thick, times: { [part]: 2 }, from: thick });
const SEEN_THROUGH = '^\\(see-through';
const CASES = {
  'all points': { share: 1 }, 'half the points': { share: 0.5 }, 'no grass': { grass: 'none' }, 'painted grass': { grass: 'plain' },
  // what lights a point, and what paints it
  'no shadow on it': { less: ['shadow'] }, 'no fog': { less: ['fog'] }, 'no light': { less: ['light'] }, 'no paint': { less: ['paint'] }, 'no ambient': { less: ['ambient'] }, 'no glow': { less: ['glow'] }, 'no sky in the shine': { less: ['shine'] }, 'textures as they come': { less: ['finer'] }, 'flat': { less: ['shadow', 'fog', 'light', 'paint', 'ambient'] },
  'no lamps': { less: ['lamps'] }, 'the sky behind all': { less: ['sky last'] },
  // what stands in the view, by name
  ...Object.fromEntries(Object.entries({ trees: '^trees', wreck: '^sunken-ship$', grotto: '^blue-grotto$', bay: '^frozen-bay$', wyrm: '^pale-wyrm$', fireworks: '^(fireworks|paper-lanterns)$', cover: '^cover$', water: '^(water|depths)', 'what drifts': '^in-the-air$', 'far land': '^far-', land: '^land$', sky: '^sky$', 'far builds': '^far-builds$', ghost: '^ghost-whale', 'the crowd': '^crowd', 'what is seen through': SEEN_THROUGH, shadows: '-shadows$', cape: '^founder cape$', lantern: '^lantern( glass| flame)?$', 'the name in the wall': '^keepers (stone|flame)$', everything: '.' }).map(([name, hide]) => [`without ${name}`, { hide }])),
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
async function cardFrame({ share, grass = 'thick', times = {}, less = [], hide = null, leave = [], pinch = [], frames = 3, rounds = 6 }) {
  const { scene, gl } = window.__craftyLookbook.three(), { advance } = scene.__r3f.root.getState(), { queue } = gl.backend.device, { submit } = queue;
  window.__craftyShare = share;
  (window.__craftyPasses ??= new Set())[grass === 'thick' ? 'delete' : 'add']('sward');
  const sward = scene.getObjectByName('sward')?.userData.sward, usual = { ...sward?.times };
  Object.assign(sward?.times ?? {}, times);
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
  if (less.includes('ambient')) { window.__craftyPasses.add('ambient'); back.push(() => window.__craftyPasses.delete('ambient')); }
  if (less.length) scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    if (less.includes('shadow') && without(o, 'receiveShadow', false)) touched.add(o.material);
    for (const m of [o.material].flat()) if (!m.isShaderMaterial && !m.transparent) for (const [what, key, value] of [['fog', 'fog', false], ['light', 'lights', false], ['paint', 'colorNode', null]]) if (less.includes(what) && without(m, key, value)) touched.add(m);
  });
  if (less.includes('lamps')) scene.traverse((o) => { if (o.isPointLight && o.visible) { o.visible = false; back.push(() => { o.visible = true; }); } });
  if (less.includes('sky last')) scene.traverse((o) => { if (o.name === 'sky') { const { renderOrder } = o; o.renderOrder = -1; back.push(() => { o.renderOrder = renderOrder; }); } });
  if (less.includes('shine')) scene.traverse((o) => {
    for (const m of [o.material ?? []].flat()) if (o.isMesh && o.visible && m.setupLightingModel && m.lights && !m.transparent && !touched.has(m)) {
      without(m, 'setupLightingModel', function own(b) { const model = Object.getPrototypeOf(m).setupLightingModel.call(m, b); if (model) model.indirectRadiance = () => {}; return model; });
      without(m, 'customProgramCacheKey', () => `${Object.getPrototypeOf(m).customProgramCacheKey.call(m)}|no shine`);
      touched.add(m);
    }
  });
  const again = () => { for (const m of touched) for (const q of [m].flat()) if (anew) q.dispose(); else q.needsUpdate = true; };
  again();
  let best = Infinity, clock = Math.max(window.__clock ?? 0, performance.now());
  const step = () => { gl._nodes.nodeFrame.update(); advance(clock += 1000 / 60); }, none = [];
  window.__pp.hold();
  try {
    for (let i = 0; i < (anew ? 150 : touched.size ? 40 : 14); i++) {
      step();
      if (touched.size) await new Promise((done) => { setTimeout(done, 40); }); // its shader is on the way
      const gone = hide ? new RegExp(hide) : grass === 'none' ? /^(grass-|sward$)/ : null;
      if (gone) scene.traverse((o) => { if ((o.isMesh || o.isPoints) && (gone.test(o.name || '-') || gone.test(o.material?.name || '-') || (o.material?.transparent && gone.test('(see-through)'))) && o.layers.mask) { const { mask } = o.layers; none.push(() => { o.layers.mask = mask; }); o.layers.mask = 0; } });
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
  } finally { window.__clock = clock; window.__leave.clear(); window.__pinch.clear(); Object.assign(sward?.times ?? {}, usual); for (const f of back) f(); again(); for (const f of none) f(); window.__pp.go(); }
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
/** IN THE PAGE, before the game: this browser's hero has the founder's pack (net/keptHero.ts), and wears it. */
function founder() {
  const none = {};
  localStorage.setItem('crafty_kept_hero', JSON.stringify({ hero: '0'.repeat(16), rev: 1, worlds: none, away: none, left: none, sent: none, line: none, owns: ['founder'] }));
  localStorage.setItem('crafty.look', '0.0.0.0.0.0.0.0.0.0.1.1');
  localStorage.setItem('crafty_shop', JSON.stringify({ welcome: 1 })); // thanked already: no page over the picture
}
/** And the crowd of the night by day, with powers thrown into it. */
const SCENES = { ...TIMED, fight: {
  async enter(p) { const made = await TIMED.night.enter(p); await openBook(p); await p.page.evaluate(() => { window.__craftyLookbook.setCycle(0.2); }); await delay(1500); return made; },
  async act(p) { for (const key of ['Digit3', 'Digit1', 'Digit2']) { await p.page.keyboard.press(key, { delay: 60 }); await delay(250); } },
  async leave(p) { await ownBook(p); await TIMED.night.leave(p); },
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
const middle = (a) => a.toSorted((x, y) => x - y)[a.length >> 1];

const shots = arg('--shots', ''), only = arg('--cases', ''), cases = Object.entries(CASES).filter(([name]) => !only || only.split(',').includes(name));
if (shots) mkdirSync(shots, { recursive: true });
const server = await serveBuild(resolve(arg('--build', join(import.meta.dirname, '../../build'))));
let browser;
try {
  browser = await launch({ custom: software ? (await import('../visual/local-eyes.mjs')).localChromium() : null });
  for (const screen of list('--screens', 'laptop,phone')) for (const tier of list('--tiers', 'high,med')) {
    const [width, height, dpr] = SCREENS[screen], p = await openPlay(browser, server.url, { viewport: { width, height }, dpr, tier, before: [...(process.argv.includes('--founder') ? [founder] : []), ...(arg('--land') ? [leavePasses, `localStorage.setItem('crafty_world_save_local_card', JSON.stringify({ game_state: { worldSeed: ${Number(arg('--land'))} } })); sessionStorage.setItem('crafty.boot', JSON.stringify({ fresh: true, world: 'local_card' }));`] : [leavePasses])], search: arg('--search', '&grass=thick') });
    for (const place of list('--places', 'field,night')) try {
      if (POSES[place]) { await p.page.evaluate((at) => { window.__craftyLookbook.weather(at.weather ?? null); window.__craftyLookbook.setCycle(at.hour ?? 0.2); window.__craftyLookbook.pose(at); }, POSES[place].lair ? await intoLair(p, POSES[place]) : POSES[place].by ? await toRuin(p, POSES[place]) : POSES[place].towers ? await withTowers(p, POSES[place]) : POSES[place].cave ? await intoCave(p, POSES[place]) : POSES[place].site ? await p.page.evaluate(within, POSES[place]) : POSES[place]); await delay(4000); await settle(p, 30000); if (!POSES[place].lair && !POSES[place].by && !POSES[place].cave) await here(p, POSES[place].site); } else { await p.page.evaluate(() => window.__craftyLookbook.clear()); try { await SCENES[place].enter(p); } catch { await delay(3000); await SCENES[place].enter(p); } } // a slow machine may miss the first press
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
