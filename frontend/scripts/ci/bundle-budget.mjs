#!/usr/bin/env node
/**
 * REAL bundle-byte budget gate.
 *
 * WHY (STATUS §V4): the previous `bundle-split-gates.test.js` only regexed `vite.config.js` for
 * /manualChunks/ and asserted ZERO bytes against a ~4.5MB bundle. It could not have caught a regression:
 * you could ship a 40MB entry chunk and it would stay green. That is a VACUOUS gate — it asserts that a
 * line of config EXISTS, not that the shipped artifact is actually within budget.
 *
 * This gate reads the bytes that ACTUALLY ship (vite outDir = `build/`, NOT `dist/` — a gate hardcoded to
 * `dist/` would glob nothing and pass forever, which is how vacuous gates are born).
 *
 * It asserts two things:
 *   1. Each known chunk stays within its byte budget (catches a dependency blowing up the bundle). The `index` budget
 *      is the app code that loads at boot: the entry chunk and every app chunk it imports statically, followed
 *      transitively (Rolldown emits modules the entry shares with lazy chunks as chunks of their own).
 *   2. three / rapier / r3f stay in SEPARATE chunks (the cache-stability property the codeSplitting groups exist for).
 *
 * MUTATION-PROOF (a gate you have not seen fail is not a gate):
 *   Add `import * as THREE from 'three'` to an entry module, rebuild → the codeSplitting groups bucket the pulled
 *   three modules into the `three` chunk, which blows its budget → RED.
 *   Remove `codeSplitting` from vite.config.js, rebuild → the split assertion → RED.
 *   Point OUT_DIR at a non-existent dir → "no chunks found" → RED (it fails loud instead of passing empty).
 */
import { readdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
// vite.config.js -> build.outDir = 'build'; BUNDLE_BUDGET_DIR names another build dir (land.mjs prepare builds to a
// scratch one so the checkout's build stays as it was).
const OUT_DIR = join(process.env.BUNDLE_BUDGET_DIR ? resolve(process.env.BUNDLE_BUDGET_DIR) : resolve(HERE, '../../build'), 'assets');

// Budgets are the measured 2026-07-13 sizes + ~8% headroom. Tightening them is a deliberate act;
// RAISING one to make a red build go green is a reward-hack and is forbidden (CLAUDE.md, Invariants).
const BUDGETS = [
  { name: 'rapier', max: 2_420_000, actualAtWrite: 2_236_813 }, // WASM physics — the giant, and it is inert
  // The ceiling keeps about 72 KB of headroom over the chunk without N8AO (DECISIONS 2026-10-28 item 29).
  // drei's <Text> and troika left it with render/canvasText.jsx (2026-12-23), and the ceiling came down by what they weighed.
  { name: 'r3f', max: 687_000, actualAtWrite: 614_920 },
  // the app itself — the one that creeps. The ceiling is the measured size plus the 18,368 B the old ceiling still left
  // over the old measured size (the programme byte ledger's unspent lane allowances and slack), so the in-flight lanes
  // still fit and nothing else gets the freed bytes. LazyMotion (DECISIONS 2026-10-30 item 140) took 47,557 B off the
  // chunk and the ceiling came down with it: a module this chunk carries that renders the full `motion` component puts
  // the framer-motion features back, about 47.6 KB, which is past the ceiling by itself. A module the lazy panel chunk
  // carries moves that chunk, which has no ceiling (ForgePanel with `motion` read 636,434 B here, under it): the
  // full-motion markers further down hold every chunk. The lookbook probe's installer is not in this chunk either: it is
  // a lazy chunk fetched on `?lookbook=1` only (DECISIONS 2026-10-31 item 282), held by its marker check below. It holds
  // the build tools' batched edits, their edit order and the Delete Tool beside the pools with lifetimes: lane L6 met this
  // ceiling, did not raise it, and cut dead code to fit (DECISIONS 2026-10-31 item 279, which supersedes item 278's raise).
  // The figure is every app chunk the entry loads at boot, not `index-*.js` alone: Rolldown gives a module the entry
  // shares with a lazy chunk a chunk of its own, and that chunk still loads at boot (DECISIONS 2026-12-01 items 549, 556).
  // The `?renderer=webgpu` flag's boot residue, 443 B once its factory went lazy, is added to the ceiling, which keeps
  // the 158 B main had left (DECISIONS 2026-12-02 item 564).
  // The authored characters' boot wiring, 1,299 B (the model table and MobModel's choice; the bodies load lazily), is
  // added too, keeping the 203 B main had left (item 654).
  // The Ember Husk and Ox entries in that table, and the rounded gauntlets' geometry, 242 B, are added the same way.
  // The authored dragon's entry in the boss chunk's preload list, 66 B (the body and GLTFLoader load lazily), likewise.
  // The hub buildings' boot wiring and the mobs' box-until-built swap, 742 B (HubRender's lazy loader and fallback,
  // MobModel's ready state; the models, the loader and useShadersBuilt are lazy chunks), likewise.
  // The seeded game rolls (game/simRandom.js and the streams its callers take, so one `?seed=` replays a night), 459 B
  // after their seed read was cut to a regex, likewise, keeping the 38 B main had left (item 795).
  // Every game notice as a string key in both dictionaries, the Settings language row and its saved locale, and a chest's
  // owed drop, 1,980 B, likewise, keeping those 38 B (item 819).
  // The slam, zone and squad steps as pure functions that read the fighting dragon themselves, 541 B, likewise (item 823).
  // A spell bolt's hit on the dragon as bossCombat's spellOnDragon, 72 B, likewise (item 824).
  // The Hearth's eased ground (world/heightAt.js hearthGrade and the outpost's squares, which the main thread's climate
  // sampler reads as the worker does), 517 B, likewise, keeping the same 38 B (item 826).
  // The third-person cameras' ball sweep, so the roar's reveal and the held view stop clear of rock, 544 B (item 843).
  // The camera sweep started inside the capsule, swept against unindexed colliders, and laid level under a low roof,
  // 669 B, likewise (item 844).
  // render/canvasText.jsx draws the nametags under either renderer, so it boots: 1,700 B here for 73 KB off r3f.
  // The crosshair's verdict (#160) and the recorded voices (#163) each fitted and together went 1,100 B over: main was red
  // on this check for every PR after them. The ceiling now holds both, with 1 KB to spare.
  { name: 'index', max: 678_300, actualAtWrite: 677_300 },
  // three 0.187 makes this chunk 73,708 B larger than 0.172 did on the same app source (671,263 -> 744,971 B; DECISIONS
  // 2026-12-01 item 559). The ceiling is that measure plus the ~8% the others keep.
  { name: 'three', max: 805_000, actualAtWrite: 744_971 },
];

// These must never end up in the same chunk as each other, or every app edit busts the vendor cache.
const MUST_STAY_SPLIT = ['three', 'rapier', 'r3f'];

if (!existsSync(OUT_DIR)) {
  console.error(`✘ bundle-budget: no build output at ${OUT_DIR}\n  Run \`npm run build\` first.`);
  process.exit(1);
}

const chunks = readdirSync(OUT_DIR)
  .filter((f) => f.endsWith('.js'))
  .map((f) => ({ file: f, bytes: statSync(join(OUT_DIR, f)).size }));

// FAIL LOUD on an empty read. An empty glob silently passing is the exact vacuous-gate failure mode.
if (chunks.length === 0) {
  console.error(`✘ bundle-budget: ZERO chunks found in ${OUT_DIR}. Refusing to pass vacuously.`);
  process.exit(1);
}

/** vite emits `<name>-<hash>.js`; match on the name prefix. */
const findChunk = (name) => chunks.find((c) => c.file.startsWith(`${name}-`));

// Each chunk is read ONCE, lazily, and kept: the per-marker scans below would otherwise re-read every chunk (the 2.2 MB
// rapier one too) once per marker (review #8, R9.9).
const chunkText = new Map();
const textOf = (c) => {
  if (!chunkText.has(c.file)) chunkText.set(c.file, readFileSync(join(OUT_DIR, c.file), 'utf8'));
  return chunkText.get(c.file);
};

// THE BOOT SET: the entry chunk and every chunk it imports statically, followed transitively. A dynamic `import(` is not
// followed (a paren comes between the keyword and the path). Every "absent from the BOOT chunk" check below reads this
// whole set, because a module the entry shares with a lazy chunk loads at boot from a chunk of its own.
const VENDOR_CHUNKS = ['three', 'rapier', 'r3f'];
// terrain.worker.js and the AI worker, each bundled to `<name>.worker-<hash>.js`.
const MIN_WORKER_CHUNKS = 2;
const bootChunk = findChunk('index');
const bootSet = new Set();
for (const queue = bootChunk ? [bootChunk] : []; queue.length;) {
  const c = queue.pop();
  if (bootSet.has(c)) continue;
  bootSet.add(c);
  for (const m of textOf(c).matchAll(/\b(?:from|import)\s*["'`]\.\/([\w.-]+\.js)["'`]/g)) {
    const dep = chunks.find((d) => d.file === m[1]);
    if (dep) queue.push(dep);
  }
}
const bootApp = [...bootSet].filter((c) => !VENDOR_CHUNKS.some((v) => c.file.startsWith(`${v}-`)));
const inBoot = (holders) => holders.filter((c) => bootSet.has(c));

let failed = false;
// The entry imports the three vendor chunks statically, so a walk that did not reach all three has stopped matching the
// import syntax the bundler writes, and every boot-set figure below would read the entry chunk alone.
const unreached = VENDOR_CHUNKS.filter((v) => ![...bootSet].some((c) => c.file.startsWith(`${v}-`)));
if (unreached.length) {
  console.error(`✘ boot set: the walk from the entry did not reach ${unreached.join(', ')}; its import matcher no longer fits the build's output`);
  failed = true;
}
const kb = (n) => `${(n / 1024).toFixed(1)}KB`;

console.log(`bundle-budget: ${chunks.length} chunks in build/assets\n`);

for (const { name, max, actualAtWrite } of BUDGETS) {
  const chunk = findChunk(name);
  // A lazy module named like a budgeted chunk (a dynamically imported `index.js` names its chunk `index-<hash>.js`) would
  // let the prefix match read the wrong chunk's bytes, and every check below that reads the boot chunk with it.
  const named = chunks.filter((c) => c.file.startsWith(`${name}-`));
  if (named.length > 1) {
    console.error(`✘ ${name}: ${named.length} chunks are named ${name}-* (${named.map((c) => c.file).join(', ')}); the budget cannot tell which one it is`);
    failed = true;
    continue;
  }
  if (!chunk) {
    console.error(`✘ ${name}: MISSING. Expected a \`${name}-*.js\` chunk — did the codeSplitting groups change?`);
    failed = true;
    continue;
  }
  const bytes = name === 'index' ? bootApp.reduce((n, c) => n + c.bytes, 0) : chunk.bytes;
  const label = name === 'index' ? `index (app code at boot, ${bootApp.length} chunks)` : name;
  const drift = bytes - actualAtWrite;
  const sign = drift >= 0 ? '+' : '';
  if (bytes > max) {
    console.error(
      `✘ ${label}: ${kb(bytes)} EXCEEDS budget ${kb(max)} (${sign}${kb(drift)} since the budget was set)`,
    );
    failed = true;
  } else {
    console.log(`✓ ${label}: ${kb(bytes)} / ${kb(max)} (${sign}${kb(drift)})`);
  }
}

// Cache-stability: each vendor must be its OWN chunk.
const splitMissing = MUST_STAY_SPLIT.filter((n) => !findChunk(n));
if (splitMissing.length) {
  console.error(
    `\n✘ chunk-split broken: ${splitMissing.join(', ')} not emitted as separate chunk(s).` +
      `\n  three/rapier/r3f must stay split or every app edit invalidates the vendor cache.`,
  );
  failed = true;
} else {
  console.log(`\n✓ split: ${MUST_STAY_SPLIT.join(' / ')} are separate chunks`);
}

// LAZY PANELS (plan 2026-09-23-crafty-lazy-panels): the on-demand panels are ONE chunk loaded after boot. A marker
// only a panel's source carries (a data-testid) must be ABSENT from the boot `index` chunk and PRESENT in exactly one
// other chunk, the same one for every marker — the presence half proves the split happened rather than the panel
// having been deleted, and one chunk means one request. A second STATIC importer of any panel module would pull it
// back into the boot chunk; this is what sees that.
const LAZY_PANEL_MARKERS = ['relic-slot', 'progression-panel']; // GamePanels, SpellUpgradePanel
const holdersOf = (marker) => chunks.filter((c) => textOf(c).includes(marker));
// A marker is matched as a minified string literal, its quotes included, so a renamed testid that merely starts with it
// ("relic-sloth") is not mistaken for it. Any of the three JS quotes counts: the minifier writes most string literals
// as template literals, `relic-slot`.
const quotedHoldersOf = (marker) => chunks.filter((c) => ['"', "'", '`'].some((q) => textOf(c).includes(`${q}${marker}${q}`)));
const testidHoldersOf = (testid) => quotedHoldersOf(testid);
const panelChunks = new Set();
let lazyBad = 0;
for (const marker of LAZY_PANEL_MARKERS) {
  const holders = testidHoldersOf(marker);
  if (inBoot(holders).length) {
    console.error(`✘ lazy panels: "${marker}" is in the BOOT set (${inBoot(holders).map((c) => c.file).join(', ')}) — a panel is statically imported again`);
    failed = true; lazyBad++;
  } else if (holders.length !== 1) {
    console.error(`✘ lazy panels: "${marker}" found in ${holders.length} chunk(s) — expected exactly one lazy panel chunk`);
    failed = true; lazyBad++;
  } else {
    panelChunks.add(holders[0].file);
  }
}
if (panelChunks.size > 1) {
  console.error(`✘ lazy panels: the panels are split across ${panelChunks.size} chunks (${[...panelChunks].join(', ')}) — one import, one chunk`);
  failed = true;
} else if (panelChunks.size === 1 && lazyBad === 0) {
  console.log(`✓ lazy panels: ${LAZY_PANEL_MARKERS.length} panel markers only in ${[...panelChunks][0]}, none at boot`);
}

// THE LAZY DRAGON (DECISIONS 2026-10-30 item 121): the Shadow Dragon's code is its own chunk, downloaded when a fight
// is due. Its outer group's name is an inline, unexported literal in render/BossEntity.jsx: ABSENT from the boot chunk
// proves no static import pulled the dragon back in; PRESENT in exactly one other chunk proves the split happened
// rather than the dragon having been deleted. Unexported on purpose: render/dragonLoader.js hands the whole module
// namespace on, so Rollup keeps every export of the lazy module, and an exported constant would keep the string in the
// chunk after its one use was gone.
const DRAGON_MARKERS = ['crafty:dragon-chunk'];
for (const marker of DRAGON_MARKERS) {
  const holders = quotedHoldersOf(marker);
  if (inBoot(holders).length) {
    console.error(`✘ dragon: "${marker}" is in the BOOT set (${inBoot(holders).map((c) => c.file).join(', ')}) — render/BossEntity.jsx is statically imported again`);
    failed = true;
  } else if (holders.length !== 1) {
    console.error(`✘ dragon: "${marker}" found in ${holders.length} chunk(s) — expected exactly one lazy dragon chunk`);
    failed = true;
  } else {
    console.log(`✓ dragon: ${DRAGON_MARKERS.length} marker only in ${holders[0].file}, none at boot`);
  }
}

// THE LAZY LOOKBOOK SEAM (DECISIONS 2026-10-31 item 282): the probe's installer (render/lookbookSeam.js) is its own chunk,
// fetched by index.jsx on a `?lookbook=1` page only; the game's own readers import render/lookbookState.js. One error
// message only the installer carries, a plain string so the minifier keeps it quoted: ABSENT from the boot chunk proves
// no static import pulled the installer back in; PRESENT in exactly one other chunk proves the split happened rather than
// the seam having been deleted (the probe would then find no door).
const LOOKBOOK_SEAM_MARKERS = ['lookbook: stand() before the player body exists'];
for (const marker of LOOKBOOK_SEAM_MARKERS) {
  const holders = quotedHoldersOf(marker);
  if (inBoot(holders).length) {
    console.error(`✘ lookbook seam: "${marker}" is in the BOOT set (${inBoot(holders).map((c) => c.file).join(', ')}) — render/lookbookSeam.js is statically imported again`);
    failed = true;
  } else if (holders.length !== 1) {
    console.error(`✘ lookbook seam: "${marker}" found in ${holders.length} chunk(s) — expected exactly one lazy seam chunk`);
    failed = true;
  } else {
    console.log(`✓ lookbook seam: ${LOOKBOOK_SEAM_MARKERS.length} marker only in ${holders[0].file}, none at boot`);
  }
}

// THE NIGHT'S CHUNK (W3-A U1, DECISIONS 2026-11-01 (W3-A PR C) item 498): the First Night's code is its own chunk, rooted
// at src/night/night.js and fetched by night/nightLoader.js once the world is built. The chunk's name is an inline literal
// only its root carries (installNight's handle): ABSENT from the boot chunk proves no static import pulled the night into
// it; PRESENT in exactly one other chunk proves the split happened rather than the root having been deleted.
const NIGHT_MARKERS = ['crafty:night-chunk'];
for (const marker of NIGHT_MARKERS) {
  const holders = quotedHoldersOf(marker);
  if (inBoot(holders).length) {
    console.error(`✘ night: "${marker}" is in the BOOT set (${inBoot(holders).map((c) => c.file).join(', ')}); src/night/night.js is statically imported`);
    failed = true;
  } else if (holders.length !== 1) {
    console.error(`✘ night: "${marker}" found in ${holders.length} chunk(s); expected exactly one lazy night chunk`);
    failed = true;
  } else {
    console.log(`✓ night: ${NIGHT_MARKERS.length} marker only in ${holders[0].file}, none at boot`);
  }
}

// THE zh-CN TABLE (i18n/zhStrings.js, DECISIONS item 690): its ~16 KB of lines are a chunk fetched on the flip to zh-CN
// (i18n/strings.js loadZhStrings), never at boot. The marker is a line only the table carries: ABSENT from the boot set
// proves no static import pulled the table back into what every player downloads; PRESENT in exactly one other chunk
// proves the table is built rather than deleted.
const ZH_MARKERS = ['\u57fa\u4e8e React \u4e0e Three.js \u6784\u5efa\u3002'];
for (const marker of ZH_MARKERS) {
  const holders = quotedHoldersOf(marker);
  if (inBoot(holders).length) {
    console.error(`✘ zh-CN: its table's line is in the BOOT set (${inBoot(holders).map((c) => c.file).join(', ')}); src/i18n/zhStrings.js is statically imported`);
    failed = true;
  } else if (holders.length !== 1) {
    console.error(`✘ zh-CN: its table's line found in ${holders.length} chunk(s); expected exactly one lazy zh-CN chunk`);
    failed = true;
  } else {
    console.log(`✓ zh-CN: ${ZH_MARKERS.length} marker only in ${holders[0].file}, none at boot`);
  }
}

// THREE'S WEBGPU BUILD (render/webgpuRenderer.js, `?renderer=webgpu`; DECISIONS 2026-12-02 item 563): a dynamic import
// that only the flag reaches, of three.webgpu.js and the TSL module (three.tsl.js) it imports. Each marker is an error
// message only one of the two carries, which survives minification. PRESENT in some chunk proves the import is built
// (the check is not reading an app without it); ABSENT from the boot set proves no vendor group or static import pulled
// it into what every player downloads (the `three` group once took three.tsl.js: +201 KB at boot); ABSENT from the
// built service worker's precache proves the offline copy does not fetch it either.
const WEBGPU_MARKERS = ['WGSLNodeBuilder:', 'TSL: Invalid layout type.'];
{
  const swFile = join(OUT_DIR, '..', 'sw.js');
  const precache = existsSync(swFile) ? JSON.parse(readFileSync(swFile, 'utf8').split('\n')[0].replace(/^self\.__CRAFTY_SW__ = /, '').replace(/;$/, '')).precache : null;
  let bad = 0;
  const seen = new Set();
  for (const marker of WEBGPU_MARKERS) {
    const holders = holdersOf(marker);
    holders.forEach((c) => seen.add(c.file));
    if (holders.length === 0) {
      console.error(`✘ webgpu: "${marker}" is in no chunk; three's WebGPU build is not built, so nothing here reads it`);
      bad += 1;
    } else if (inBoot(holders).length) {
      console.error(`✘ webgpu: "${marker}" is in the BOOT set (${inBoot(holders).map((c) => c.file).join(', ')}); every player would download it`);
      bad += 1;
    } else if (!precache) {
      console.error('✘ webgpu: build/sw.js is missing or has no precache line, so the offline copy cannot be checked');
      bad += 1;
    } else if (holders.some((c) => precache.includes(`/assets/${c.file}`))) {
      console.error(`✘ webgpu: the offline copy precaches "${marker}" (${holders.map((c) => c.file).join(', ')})`);
      bad += 1;
    }
  }
  if (bad) failed = true;
  else console.log(`✓ webgpu: ${WEBGPU_MARKERS.length} markers of three's WebGPU build only in ${[...seen].join(', ')}, none at boot or in the precache`);
}

// ROOM IN THE BOOT CHUNK (W3-A C0, DECISIONS 2026-11-01 (W3-A PR C) item 480): code nothing needs before the world is
// built, moved out of the boot chunk so the First Night's index units fit under the ceiling, which is never raised. The
// boss bar (a fight only) and the Show Stats readout (F3 or Settings only) ride the lazy panel chunk
// (ui/panels/lazyPanels.js); each marker is an inline literal only its module carries, a testid, matched quoted. ABSENT
// from the boot chunk proves no static import pulled the module back; PRESENT in exactly one other chunk proves it still
// ships. The debug overlay is DEV-only (App.jsx imports it under import.meta.env.DEV), so its marker, a context name
// only its module-load probe asks for, must be in NO chunk; the on-demand markers' presence half is the control that the
// quoted matcher can see a literal at all. The achievements panel (the Journal's feats tab) and the controls panel (H)
// followed for PR C's next index units (DECISIONS 2026-11-01 (W3-A PR C) item 495); the controls card and hint stay.
const ON_DEMAND_MARKERS = [
  { module: 'ui/BossHealthBar.jsx', marker: 'boss-health-bar' },
  { module: 'render/FrameStats.jsx', marker: 'frame-stats' },
  { module: 'ui/AchievementsPanel.jsx', marker: 'achievements-panel' },
  { module: 'ui/ControlsPanel.jsx', marker: 'controls-panel' },
  // The spell effects, drawn only once a spell is cast, fetched when the magic system mounts (W3-A D2's room).
  { module: 'render/spellVfx.jsx', marker: 'crafty:spell-vfx' },
  // The far horizon draws nothing a player needs before the near chunks exist (world/FarFieldSlot.jsx); its marker is
  // the mesh name only its module carries.
  { module: 'world/FarField.jsx', marker: 'far-field' },
];
const DEV_ONLY_MARKERS = [{ module: 'ui/DebugOverlay.jsx', marker: 'experimental-webgl' }];
let onDemandSeen = 0;
for (const { module, marker } of ON_DEMAND_MARKERS) {
  const holders = quotedHoldersOf(marker);
  if (inBoot(holders).length) {
    console.error(`✘ room in index: "${marker}" (${module}) is in the BOOT set (${inBoot(holders).map((c) => c.file).join(', ')}); a static import pulled it back`);
    failed = true;
  } else if (holders.length !== 1) {
    console.error(`✘ room in index: "${marker}" (${module}) found in ${holders.length} chunk(s); expected exactly one lazy chunk`);
    failed = true;
  } else {
    onDemandSeen += 1;
  }
}
for (const { module, marker } of DEV_ONLY_MARKERS) {
  const holders = quotedHoldersOf(marker);
  if (holders.length) {
    console.error(`✘ room in index: "${marker}" (${module}) is in ${holders.map((c) => c.file).join(', ')}; the DEV-only module ships`);
    failed = true;
  } else if (onDemandSeen === ON_DEMAND_MARKERS.length) {
    console.log(`✓ room in index: ${ON_DEMAND_MARKERS.length} on-demand markers each in one lazy chunk, none at boot; ${DEV_ONLY_MARKERS.length} DEV-only marker in none of ${chunks.length} chunks`);
  }
}

// LAZY GAME ICONS: the baked game-icons.net path data (~75 KB) is fetched
// after boot by Icon.jsx. Path data from the first, a middle and the last baked icon must be ABSENT from the boot chunk
// and PRESENT in exactly one other chunk, the same one for all three: presence proves the icons still ship, absence
// proves no static import of gameIcons.js pulled them back into the boot chunk.
const GAME_ICON_MARKERS = ['M278.814 35.137c', 'M143.627 36.361c', 'M54.6 25.88L41.4']; // apple, star-formation, glowing-artifact
const iconChunks = new Set();
let iconBad = 0;
for (const marker of GAME_ICON_MARKERS) {
  const holders = holdersOf(marker);
  if (inBoot(holders).length) {
    console.error(`✘ lazy icons: game-icon path data "${marker}" is in the BOOT set (${inBoot(holders).map((c) => c.file).join(', ')}); gameIcons.js is statically imported again`);
    failed = true; iconBad++;
  } else if (holders.length !== 1) {
    console.error(`✘ lazy icons: game-icon path data "${marker}" found in ${holders.length} chunk(s); expected exactly one lazy icon chunk`);
    failed = true; iconBad++;
  } else {
    iconChunks.add(holders[0].file);
  }
}
if (iconChunks.size > 1) {
  console.error(`✘ lazy icons: the baked set is split across ${iconChunks.size} chunks (${[...iconChunks].join(', ')})`);
  failed = true;
} else if (iconChunks.size === 1 && iconBad === 0) {
  console.log(`✓ lazy icons: ${GAME_ICON_MARKERS.length} game-icon markers only in ${[...iconChunks][0]}, none at boot`);
}

// PRELOADED GAME ICONS: the title button's sword is a game icon, due 0.9 s into the menu's fade-in. Lazy alone, its
// chunk is requested only after the boot chunk has downloaded and run; vite.config.js's preloadGameIcons() adds a
// modulepreload to index.html so the fetch starts beside the boot chunk's. Read from the HTML that ships.
const INDEX_HTML = resolve(OUT_DIR, '../index.html');
if (iconChunks.size === 1) {
  const iconFile = [...iconChunks][0];
  const html = existsSync(INDEX_HTML) ? readFileSync(INDEX_HTML, 'utf8') : '';
  const preloads = (html.match(/<link\b[^>]*>/g) ?? []).filter((tag) => /\brel=["']?modulepreload\b/.test(tag));
  if (preloads.some((tag) => new RegExp(`\\bhref=["']?[^"' >]*/${iconFile.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["' >]`).test(tag))) {
    console.log(`✓ icon preload: index.html modulepreloads ${iconFile} (${preloads.length} modulepreload links)`);
  } else {
    console.error(`✘ icon preload: index.html has no modulepreload for ${iconFile} (${preloads.length} modulepreload links${html ? '' : '; build/index.html is missing'}); the title icon waits for the boot chunk to run`);
    failed = true;
  }
}

// NO N8AO (DECISIONS 2026-10-28 item 29): the ambient-occlusion pass was deleted on its measured GPU cost. Two
// strings only n8ao's own code carries, an internal transparency mode and a line of its shader, so any chunk that has
// either ships the pass again, whoever imports it (our code, or a vendor's wrapper pulled into the r3f chunk). The
// third is the architecture name inside the network weights n8ao 2.x parses at module scope (checked against 2.1.0):
// they ship without the pass unless vite.config.js marks the package free of side effects.
const N8AO_MARKERS = ['transparencyDWTrueDepth', 'uniform sampler2D bluenoise', 'attention-v3-pilot'];
const n8aoHolders = chunks.filter((c) => N8AO_MARKERS.some((m) => textOf(c).includes(m)));
if (n8aoHolders.length) {
  console.error(`✘ n8ao: its code is in ${n8aoHolders.map((c) => c.file).join(', ')}; the deleted ambient-occlusion pass ships again`);
  failed = true;
} else {
  console.log(`✓ n8ao: ${N8AO_MARKERS.length} markers absent from all ${chunks.length} chunks`);
}

// NO FULL MOTION (DECISIONS 2026-10-30 items 140 and 144). Every animated element renders `m` under one LazyMotion
// provider that loads `domAnimation`; `motion`, or `domMax`, ships framer-motion's drag, layout and projection code too
// (47,557 B in the boot chunk, the rest of the library's 137,650 B share staying either way). The index ceiling above sees
// only a module the boot chunk carries, so this reads every chunk for two strings that occur only in that code (checked
// against framer-motion 12.43 and motion-dom 12.43): `isProjectionDirty`, a field of motion-dom's projection node
// (projection/node/create-projection-node.mjs, nowhere else), and `dragElastic`, a drag prop read by framer-motion's
// gestures/drag (VisualElementDragControls.mjs and utils/constraints.mjs, nowhere else). Neither is in `domAnimation`'s
// code, in this game's source or in any chunk of the lazy build; each came back in the chunk that held the mutant
// (index for `motion` in ui/GameHud.jsx, the lazy panel chunk for `motion` in ui/panels/ForgePanel.jsx).
// The controls make the absence mean something: `animationState` (motion-dom's animation state, a field the animation
// feature reads) and `whileHover` (the hover gesture's prop) are in `domAnimation`'s own code, so both must be found in
// some chunk; a minifier that renames properties or changes how it quotes finds them nowhere, and fails here instead of
// passing every chunk. Not checked: full-motion code reached some other way than these two strings (a `motion` import that
// tree-shakes down to neither), which the strict unit gate and the index ceiling still see for the modules they cover.
const FULL_MOTION_MARKERS = ['isProjectionDirty', 'dragElastic'];
const FULL_MOTION_CONTROLS = ['animationState', 'whileHover'];
const motionControlsMissing = FULL_MOTION_CONTROLS.filter((m) => !chunks.some((c) => textOf(c).includes(m)));
const fullMotionHolders = chunks.flatMap((c) => FULL_MOTION_MARKERS.filter((m) => textOf(c).includes(m)).map((m) => `${m} (${c.file})`));
if (motionControlsMissing.length) {
  console.error(`✘ full motion: the control${motionControlsMissing.length > 1 ? 's' : ''} ${motionControlsMissing.join(', ')} that \`domAnimation\`'s own code carries ${motionControlsMissing.length > 1 ? 'are' : 'is'} in no chunk, so the matcher cannot see framer-motion code`);
  failed = true;
} else if (fullMotionHolders.length) {
  console.error(`✘ full motion: ${fullMotionHolders.join(', ')}; the drag, layout or projection code ships again (a \`motion.*\` component or \`domMax\` instead of \`m\` under MotionProvider)`);
  failed = true;
} else {
  console.log(`✓ full motion: ${FULL_MOTION_MARKERS.length} drag/projection markers absent from all ${chunks.length} chunks (controls ${FULL_MOTION_CONTROLS.join(', ')} matched)`);
}

// NO TAILWIND-MERGE: cn.js is a plain joiner and the primitives name each default a caller may replace, so the
// ~28 KB merge engine has no reader. These are class-group ids from tailwind-merge's own config, which no Tailwind
// class and nothing in src spells; any chunk carrying one ships the library again.
const TAILWIND_MERGE_MARKERS = ['fvn-normal', 'mask-image-linear-pos'];
const mergeHolders = chunks.filter((c) => TAILWIND_MERGE_MARKERS.some((m) => textOf(c).includes(m)));
if (mergeHolders.length) {
  console.error(`✘ tailwind-merge: its config markers are in ${mergeHolders.map((c) => c.file).join(', ')}; the dependency is back in the bundle`);
  failed = true;
} else {
  console.log(`✓ tailwind-merge: ${TAILWIND_MERGE_MARKERS.length} markers absent from all ${chunks.length} chunks`);
}

// NO TEST HOOK SHIPS (DECISIONS 2026-10-30 item 114). The census is every name src registers through
// registerTestHook; a name computed at the call is refused, so none can leave the census. A registration that survives
// minification is a call whose first argument is the quoted name, `f("readMobs",`; that shape, not the bare word, is
// matched, because two names are also ordinary strings in shipping code ("start" in react-dom, "viewmodel" as a scene
// name). The control finds `addEventListener("keydown",` in the app code at boot by the same matcher, so a minifier that
// quotes or calls differently fails here instead of passing every name. The bridge's window global is matched bare.
// Not checked: a test seam exposed some other way than registerTestHook or window.__craftyTest.
const SRC_DIR = resolve(HERE, '../../src');
const MIN_HOOK_NAMES = 30; // the DEV bridge alone registers 36; fewer means the census lost its source
const hookNames = new Set();
const computedHooks = [];
for (const rel of readdirSync(SRC_DIR, { recursive: true })) {
  if (!/\.jsx?$/.test(rel) || /\.test\.jsx?$/.test(rel)) continue;
  const text = readFileSync(join(SRC_DIR, rel), 'utf8');
  for (const m of text.matchAll(/(?<!function )\bregisterTestHook\(\s*([^,)]*)/g)) {
    const literal = /^(['"`])([\w$]+)\1$/.exec(m[1].trim());
    if (literal) hookNames.add(literal[2]); else computedHooks.push(`${rel}: registerTestHook(${m[1].trim()}`);
  }
}
const quotedFirstArg = (name) => new RegExp(`\\(\\s*(["'\`])${name.replace(/\$/g, '\\$')}\\1\\s*,`);
const hookControl = bootApp.some((c) => quotedFirstArg('keydown').test(textOf(c)));
const shippedHooks = chunks.flatMap((c) => [...hookNames].filter((n) => quotedFirstArg(n).test(textOf(c))).map((n) => `${n} (${c.file})`));
const bridgeHolders = chunks.filter((c) => textOf(c).includes('__craftyTest'));
if (computedHooks.length) {
  console.error(`✘ test hooks: ${computedHooks.length} registered under a computed name the census cannot read: ${computedHooks.join('; ')}`);
  failed = true;
} else if (hookNames.size < MIN_HOOK_NAMES) {
  console.error(`✘ test hooks: the census found ${hookNames.size} hook names in src (expected at least ${MIN_HOOK_NAMES})`);
  failed = true;
} else if (!hookControl) {
  console.error(`✘ test hooks: the control \`addEventListener("keydown",\` is not in the boot chunk, so the matcher cannot see a registration`);
  failed = true;
} else if (shippedHooks.length || bridgeHolders.length) {
  console.error(`✘ test hooks: the production build registers ${shippedHooks.join(', ') || 'no hook name'}` +
    `${bridgeHolders.length ? ` and sets window.__craftyTest in ${bridgeHolders.map((c) => c.file).join(', ')}` : ''}`);
  failed = true;
} else {
  console.log(`✓ test hooks: none of ${hookNames.size} registered names, nor window.__craftyTest, in ${chunks.length} chunks (control matched)`);
}

// NO CONSOLE CALL SHIPS FROM OUR CODE: vite.config.js drops console and debugger in the build's minifier, for the main
// bundle and the worker bundles alike, and only for a build. A call is `console.<name>(`; the app and worker chunks must
// hold none. The control is the r3f chunk's own `console.error` (React's reportError fallback, a reference, never a
// call): a scan that finds `console.` in no chunk reads nothing, and fails here instead of passing every chunk.
const appChunks = chunks.filter((c) => !VENDOR_CHUNKS.some((v) => c.file.startsWith(`${v}-`)));
const workerChunks = appChunks.filter((c) => /\.worker-[\w-]+\.js$/.test(c.file));
const CONSOLE_CALL = /\bconsole\.\w+\(/g;
const consoleCalls = appChunks
  .flatMap((c) => [...textOf(c).matchAll(CONSOLE_CALL)].map((m) => `${m[0]} (${c.file})`));
// The minifier drops the vendor chunks' calls too, so no built chunk holds a call to test the matcher on: a call in the
// shape the minifier writes stands in for one.
const callMatcherWorks = [...'a&&console.warn(`x`),b()'.matchAll(CONSOLE_CALL)].length === 1;
const consoleControl = chunks.some((c) => VENDOR_CHUNKS.some((v) => c.file.startsWith(`${v}-`)) && /\bconsole\./.test(textOf(c)));
if (!consoleControl) {
  console.error(`✘ console drop: no vendor chunk mentions \`console.\`, so the scan cannot see a console call`);
  failed = true;
} else if (!callMatcherWorks) {
  console.error('✘ console drop: the call matcher does not match `console.warn(`, so the scan cannot see a console call');
  failed = true;
} else if (workerChunks.length < MIN_WORKER_CHUNKS) {
  console.error(`✘ console drop: ${workerChunks.length} worker chunk(s) in build/assets, expected at least ${MIN_WORKER_CHUNKS} (terrain, ai), so the scan did not read the workers`);
  failed = true;
} else if (consoleCalls.length) {
  console.error(`✘ console drop: ${consoleCalls.length} console call(s) ship in app or worker chunks: ${consoleCalls.slice(0, 5).join(', ')}`);
  failed = true;
} else {
  console.log(`✓ console drop: no console call in the ${appChunks.length} app chunks, ${workerChunks.length} of them workers (control matched)`);
}

if (failed) {
  console.error(
    `\n✘ bundle-budget FAILED.` +
      `\n  Do NOT raise a budget to make this green — that is a reward-hack (CLAUDE.md, Invariants).` +
      `\n  Find what grew. If the growth is genuinely intended, raise the budget in a SEPARATE commit` +
      `\n  whose body says what grew and why.`,
  );
  process.exit(1);
}

console.log('\n✓ bundle-budget PASSED');
