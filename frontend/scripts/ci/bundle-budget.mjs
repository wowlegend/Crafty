#!/usr/bin/env node
// What the built game weighs, read from the files that ship (`npm run build`, then this). It holds a landing (exit 1) whose title waits for the 3D
// engine, whose offline copy would not start, or that has the test bridge in it; of a weight over its budget it only warns.
import { readdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
// BUNDLE_BUDGET_DIR names another build's folder.
const OUT_DIR = join(process.env.BUNDLE_BUDGET_DIR ? resolve(process.env.BUNDLE_BUDGET_DIR) : resolve(HERE, '../../build'), 'assets');

// The sizes when each was set, and some 8% over.
const BUDGETS = [
  // Rapier's script alone; its WebAssembly is a file beside it (vite.config.js streamRapier), checked below.
  { name: 'rapier', max: 154_000, actualAtWrite: 142_451 },
  // React Three Fiber, drei and @react-three/rapier.
  { name: 'r3f', max: 227_000, actualAtWrite: 210_390 },
  // The app code a page loads unasked: every app chunk of the title set and the scene set (both below).
  { name: 'index', max: 1_160_000, actualAtWrite: 1_093_900 },
  // The bars and who keeps count, over what is above.
  { name: 'in play', max: 256_000, actualAtWrite: 237_466 },
  // three's core alone (vite.config.js threeCore), without its WebGLRenderer.
  { name: 'three', max: 440_000, actualAtWrite: 406_939 },
];

if (!existsSync(OUT_DIR)) {
  console.error(`✘ bundle-budget: no build output at ${OUT_DIR}\n  Run \`npm run build\` first.`);
  process.exit(1);
}

const chunks = readdirSync(OUT_DIR)
  .filter((f) => f.endsWith('.js'))
  .map((f) => ({ file: f, bytes: statSync(join(OUT_DIR, f)).size }));

if (chunks.length === 0) {
  console.error(`✘ bundle-budget: ZERO chunks found in ${OUT_DIR}. Refusing to pass vacuously.`);
  process.exit(1);
}

/** vite emits `<name>-<hash>.js`; match on the name prefix. */
const findChunk = (name) => chunks.find((c) => c.file.startsWith(`${name}-`));

const chunkText = new Map();
const textOf = (c) => {
  if (!chunkText.has(c.file)) chunkText.set(c.file, readFileSync(join(OUT_DIR, c.file), 'utf8'));
  return chunkText.get(c.file);
};

// WHAT A PAGE LOADS UNASKED, in two sets. THE TITLE SET is the entry chunk and every chunk it imports statically, followed
// transitively: nothing draws before it has arrived and run. THE SCENE SET is the same walk from the scene's chunk
// (src/ui/lazyScene.js), which index.html asks for beside it at low priority: a player waits for both before playing. A
// dynamic `import(` is not followed (a paren comes between the keyword and the path). WHAT PLAY WAITS FOR BESIDE THEM is a third, the same walk from
// src/ui/InPlay.tsx, the bars and who keeps count: told apart (`in play`), so that nothing leaves the first two sets for it unseen.
const VENDOR_CHUNKS = ['three', 'three.webgpu', 'rapier', 'r3f'];
// terrain.worker.js and the AI worker, each bundled to `<name>.worker-<hash>.js`.
const MIN_WORKER_CHUNKS = 2;
const staticSet = (from) => {
  const seen = new Set();
  for (const queue = from ? [from] : []; queue.length;) {
    const c = queue.pop();
    if (seen.has(c)) continue;
    seen.add(c);
    for (const m of textOf(c).matchAll(/\b(?:from|import)\s*["'`]\.\/([\w.-]+\.js)["'`]/g)) {
      const dep = chunks.find((d) => d.file === m[1]);
      if (dep) queue.push(dep);
    }
  }
  return seen;
};
const isVendor = (c) => VENDOR_CHUNKS.some((v) => c.file.startsWith(`${v}-`));
// The page says which chunk it starts: any module called index that is loaded on demand makes another index-*.
const html = join(OUT_DIR, '..', 'index.html');
const entry = /<script\b[^>]*\ssrc="[^"]*\/([\w.-]+\.js)"/.exec(existsSync(html) ? readFileSync(html, 'utf8') : '')?.[1];
const titleSet = staticSet(chunks.find((c) => c.file === entry));
const bootSet = new Set([...titleSet, ...staticSet(findChunk('GameScene'))]);
const bootApp = [...bootSet].filter((c) => !isVendor(c) && !c.file.startsWith('react-'));
const inPlay = [...staticSet(findChunk('InPlay'))].filter((c) => !bootSet.has(c) && !isVendor(c));
const inTitle = (holders) => holders.filter((c) => titleSet.has(c));

let failed = false;
let holds = false; // what a player would meet holds a landing: a title behind the 3D engine, a test's door, a copy that does not start offline
// The scene imports the three vendor chunks statically, so a walk that did not reach all three has stopped matching the
// import syntax the bundler writes, and every boot-set figure below would read too little.
const unreached = VENDOR_CHUNKS.filter((v) => ![...bootSet].some((c) => c.file.startsWith(`${v}-`)));
if (unreached.length) {
  console.error(`✘ boot set: the walk from the entry and the scene did not reach ${unreached.join(', ')}; its import matcher no longer fits the build's output`);
  holds = true; // it cannot say that the title does not wait for them
}
// THE TITLE WAITS FOR ITS OWN CODE ALONE. One static import of three, Rapier or React Three Fiber from anything the entry
// reaches puts their four megabytes back in front of the first word.
const titleVendors = [...titleSet].filter(isVendor);
if (!titleSet.size) {
  console.error('✘ title: build/index.html starts no chunk of build/assets, so nothing says what the title waits for');
  holds = true;
} else if (titleVendors.length) {
  console.error(`✘ title: it waits for ${titleVendors.map((c) => c.file).join(', ')}; a module the entry imports statically reaches the scene's libraries`);
  console.error('  Import it as a type and let the scene lend the thing itself when it is up (input/gamepad.ts padPlay), or fetch it late (src/utils/late.ts).');
  holds = true;
} else {
  console.log(`✓ title: ${(([...titleSet].reduce((n, c) => n + c.bytes, 0)) / 1024).toFixed(1)}KB in ${titleSet.size} chunks, none of ${VENDOR_CHUNKS.join(', ')}`);
}
const kb = (n) => `${(n / 1024).toFixed(1)}KB`;

console.log(`bundle-budget: ${chunks.length} chunks in build/assets\n`);

for (const { name, max, actualAtWrite } of BUDGETS) {
  const chunk = findChunk(name === 'in play' ? 'InPlay' : name);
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
  const set = { index: bootApp, 'in play': inPlay }[name];
  const bytes = set ? set.reduce((n, c) => n + c.bytes, 0) : chunk.bytes;
  const label = name === 'index' ? `index (app code at boot, ${set.length} chunks)` : set ? `${name} (what the bars bring beside it, ${set.length} chunks)` : name;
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

const holdersOf = (marker) => chunks.filter((c) => textOf(c).includes(marker));
// THE RENDERER'S CODE (three.webgpu.js and the TSL module it imports) comes with the scene and not with the title. Each marker is a
// string only that code carries, which survives minification. PRESENT in some chunk proves the import is built (the check
// is not reading an app without it); ABSENT from the title's set proves that the first word does not
// wait for it; PRESENT in the built service
// worker's precache proves the game starts offline.
const RENDERER_MARKERS = [
  { renderer: 'webgpu', markers: ['WGSLNodeBuilder:', 'TSL: Invalid layout type.'] },
];
{
  const swFile = join(OUT_DIR, '..', 'sw.js');
  const precache = existsSync(swFile) ? JSON.parse(readFileSync(swFile, 'utf8').split('\n')[0].replace(/^self\.__CRAFTY_SW__ = /, '').replace(/;$/, '')).precache : null;
  if (!precache) {
    console.error('✘ renderers: build/sw.js is missing or has no precache line, so the offline copy cannot be checked');
    holds = true;
  } else for (const { renderer, markers } of RENDERER_MARKERS) {
    let bad = 0;
    const seen = new Set();
    for (const marker of markers) {
      const holders = holdersOf(marker);
      holders.forEach((c) => seen.add(c.file));
      if (holders.length === 0) {
        console.error(`✘ ${renderer}: "${marker}" is in no chunk; its code is not built, so nothing here reads it`);
        bad += 1;
        holds = true;
      } else if (inTitle(holders).length) {
        console.error(`✘ ${renderer}: "${marker}" is in the TITLE's set (${inTitle(holders).map((c) => c.file).join(', ')}); nothing would show before it is in`);
        bad += 1;
      } else if (holders.some((c) => !precache.includes(`/assets/${c.file}`))) {
        console.error(`✘ ${renderer}: the offline copy lacks "${marker}" (${holders.map((c) => c.file).join(', ')}), so the game would not start offline`);
        bad += 1;
        holds = true;
      }
    }
    if (bad) failed = true;
    else console.log(`✓ ${renderer}: its own code only in ${[...seen].join(', ')}, not in the title's set, and kept offline`);
  }

  // RAPIER'S WEBASSEMBLY streams from one file the page asks for beside the scene; no script carries it as base64.
  const RAPIER_WASM_MAX = 1_700_000;
  const wasm = readdirSync(OUT_DIR).filter((f) => f.endsWith('.wasm'));
  const inlined = chunks.filter((c) => textOf(c).includes('AGFzbQEAAAAB'));
  const page = readFileSync(join(OUT_DIR, '..', 'index.html'), 'utf8');
  const size = wasm.length === 1 ? statSync(join(OUT_DIR, wasm[0])).size : 0;
  if (wasm.length !== 1 || inlined.length || size > RAPIER_WASM_MAX || !page.includes(`/assets/${wasm[0]}`) || !precache?.includes(`/assets/${wasm[0]}`)) {
    console.error(`✘ rapier wasm: want one .wasm of at most ${kb(RAPIER_WASM_MAX)}, asked for by index.html, kept offline, and in no script; got ${wasm.map((f) => f).join(', ') || 'none'} (${kb(size)}), inlined in ${inlined.map((c) => c.file).join(', ') || 'none'}`);
    failed = true;
    if (!wasm.length || !wasm.every((f) => precache?.includes(`/assets/${f}`))) holds = true;
  } else console.log(`✓ rapier wasm: ${wasm[0]} ${kb(size)}, asked for by the page and kept offline, in no script`);
}

// NO TEST HOOK SHIPS. The census is every name src registers through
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
  if (!/\.[jt]sx?$/.test(rel) || /\.(test\.[jt]sx?|d\.ts)$/.test(rel)) continue;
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
  holds = true;
} else if (hookNames.size < MIN_HOOK_NAMES) {
  console.error(`✘ test hooks: the census found ${hookNames.size} hook names in src (expected at least ${MIN_HOOK_NAMES})`);
  holds = true;
} else if (!hookControl) {
  console.error(`✘ test hooks: the control \`addEventListener("keydown",\` is not in the boot chunk, so the matcher cannot see a registration`);
  holds = true;
} else if (shippedHooks.length || bridgeHolders.length) {
  console.error(`✘ test hooks: the production build registers ${shippedHooks.join(', ') || 'no hook name'}` +
    `${bridgeHolders.length ? ` and sets window.__craftyTest in ${bridgeHolders.map((c) => c.file).join(', ')}` : ''}`);
  holds = true;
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

if (holds) {
  console.error('\n✘ bundle-budget: the ✘ about the title, the offline copy or the test hooks holds this landing');
  process.exit(1);
}
if (failed) {
  console.log('::warning title=bundle size::over its budget (this holds no landing). Find what grew; if it is meant, raise the budget in its own commit and say what grew.');
  process.exit(0);
}

console.log('\n✓ bundle-budget PASSED');
