// _lookbook.mjs — the PURE half of the lookbook probe (scripts/visual/lookbook.mjs): the shot set, the targets, the
// Chromium launch candidates, the real-GPU test, the per-shot validity verdict and the contact sheet. No browser and no
// server here. Leading underscore: a helper, not a probe; it binds no port.

import { LOOK_TIMES } from '../../src/render/colourScript.ts';
import { blightHeartSite } from '../../src/world/blightHeart.ts';
import { DRAGON_POSES } from '../../src/render/lookbookSeam.ts';

/** The programme's four times of day, as DAWN-origin cycle fractions (game/dayPhase.cycleFraction: 0 dawn, 0.25 noon,
 *  0.5 dusk, 0.75 midnight) — roadmap move 4's afternoon, golden hour, blue hour and midnight, read from the light
 *  script that is judged at them (render/colourScript.js LOOK_TIMES). */
export const LOOKBOOK_CYCLES = Object.freeze(Object.values(LOOK_TIMES));

/** The index chunk an index.html loads (`index-<hash>.js`), or null. Its content hash is the build's identity. */
export function indexChunkOf(html) {
  return (String(html ?? '').match(/assets\/(index-[\w-]+\.js)/) || [])[1] || null;
}

/**
 * Is the server on the port serving THIS build? Every lookbook in every worktree shares one port, and vite's
 * --strictPort fails silently when another run holds it, so a ready port can be someone else's build. Returns null when
 * the served page loads the expected chunk, else the reason to stop.
 */
export function servedBuildProblem(servedHtml, expectedChunk) {
  const served = indexChunkOf(servedHtml);
  if (!expectedChunk) return 'the build to serve has no index chunk in its index.html';
  if (served === expectedChunk) return null;
  return `the port serves ${served ?? 'a page with no index chunk'}, not this build's ${expectedChunk}: another run holds the port`;
}

/**
 * `--cycles 0.02,0.25,0.5` as the times to shoot: dawn-origin cycle fractions in [0, 1), each named at most once, since
 * the file names carry two decimals. Absent (null or empty) is LOOKBOOK_CYCLES. Anything else throws, naming it: a
 * mistyped time must stop the run, never shoot a different set.
 */
export function parseCycles(arg) {
  if (arg === null || arg === undefined || arg === '') return LOOKBOOK_CYCLES;
  const parts = String(arg).split(',').map((s) => s.trim());
  const out = parts.map((s) => {
    const c = /^\d*\.?\d+$/.test(s) ? Number(s) : NaN;
    if (!(c >= 0 && c < 1)) throw new Error(`--cycles: "${s}" is not a cycle fraction in [0, 1)`);
    return c;
  });
  const names = out.map((c) => c.toFixed(2));
  const dup = names.find((n, i) => names.indexOf(n) !== i);
  if (dup) throw new Error(`--cycles: ${dup} is named twice (file names carry two decimals)`);
  return Object.freeze(out);
}

/**
 * The four places. Seed 12345 is fixed (world/terrain.worker.js), so these are the same ground on every build.
 *   hearth, coast, snow-terrace — the poses of the retired capture oracle's hearth / ocean-coast / biome-snow
 *     states, so a lookbook frame and an old baseline of one place (git history) can be set side by side;
 *   forest-edge — located from the generator itself (climate.surfaceBlockAt over a grid): forest at z <= 58 for
 *     x 12..64, plains to the south; the camera stands ~12 m above the plains looking north at the tree line.
 */
export const LOOKBOOK_PLACES = Object.freeze([
  { id: 'hearth', position: [13, 81, 13], lookAt: [0, 51, 0] },
  { id: 'forest-edge', position: [36, 56, 92], lookAt: [36, 47, 50] },
  { id: 'coast', position: [-60, 78, 40], lookAt: [-110, 22, -6] },
  { id: 'snow-terrace', position: [190, 82, 200], lookAt: [210, 54, 232] },
]);

/** Every set lookbook.mjs knows (--sets); a name outside it stops the run before a browser opens. */
export const LOOKBOOK_SETS = Object.freeze(['hero', 'eye', 'wild', 'dragon']);

/**
 * THE WILD SET (--sets wild): three places past the home valley, on seed 12345, each chosen from the generator for the
 * one thing it shows; a world change that moves the thing away shows in the frame, and the place is then picked again:
 *   wild-river   above a river 2.4 km east, looking down it toward the coast: the water, its banks and the cut valley;
 *   wild-vista   on a snow peak 2.3 km out, looking 1.65 km across the wild lands at a great landmark: the regions, the
 *                far field and a landmark seen from afar;
 *   wild-hollow  at the mouth of a dry jungle gully 1.3 km west, looking up it at its 58 m head wall: the smooth
 *                ground's occlusion in a hollow.
 * The camera is pinned, as in the hero set, and the chunks round it stream in before the first shot (WILD_STREAM).
 */
export const WILD_PLACES = Object.freeze([
  { id: 'wild-river', position: [2328, 62, 806], lookAt: [2365, 28, 1043] },
  { id: 'wild-vista', position: [355, 199, 2080], lookAt: [-568, 164, 712] },
  { id: 'wild-hollow', position: [-1261, 86, 374], lookAt: [-1208, 92, 283] },
]);
/** How long the wild set waits, at most, for the ground under a place's look point to load, and how long after. */
export const WILD_STREAM = Object.freeze({ maxMs: 45000, pollMs: 1000, afterMs: 4000 });

/**
 * THE DRAGON ARENA (--sets dragon; DECISIONS 2026-10-30 item 122): the Shadow Dragon woken over the Blight Heart lair
 * through the seam's dragon() and held in each pose it knows (src/render/lookbookSeam.js DRAGON_POSES), at each time.
 * The camera first hangs over the lair so its chunks stream in (PositionTracker publishes the posed camera as the
 * player), since dragon() refuses until the lair's ground is loaded; the seam wakes the dragon beside the lair, on the
 * side a player walks in from (world/bossSystem.js lookbookDragonSpot). Then the camera stands DRAGON_VIEW.back metres
 * from the dragon ACROSS that bearing (side-on, so the sky and not the lair's black monolith stands behind it),
 * DRAGON_VIEW.up metres off its centre, looking at it.
 */
export const DRAGON_ARENA = Object.freeze({ id: 'dragon-arena', lair: Object.freeze(blightHeartSite()), streamY: 110 });
export const DRAGON_VIEW = Object.freeze({ back: 16, up: -3, eye: 2.5, bearings: 12, samples: 16 });
/** The tells read on the ground (the bite's arc, the roar's and the summons' rings, the lava's ring) and the stagger are
 *  shot with the dragon down on its ground, where it fights them, from a camera above it so the decal reads; the rest
 *  and the fireball with it in the air, from below against the sky. */
export const DRAGON_GROUND_POSES = Object.freeze(['bite', 'roar', 'lava', 'summon', 'staggered']);
export const DRAGON_VIEW_GROUND = Object.freeze({ ...DRAGON_VIEW, back: 16, up: 7 });
const LANDED_Y = 0.8; // render/BossEntity.jsx: a grounded dragon's centre over its ground

/** Where the dragon stands for `pose`, given where the seam woke it (`woke`, in the air) and the `ground` under it, and
 *  the view to shoot it from. */
export function dragonPoseShot(pose, woke, ground) {
  if (DRAGON_GROUND_POSES.includes(pose) && Number.isFinite(ground)) {
    return { at: [woke[0], ground + LANDED_Y, woke[2]], view: DRAGON_VIEW_GROUND };
  }
  return { at: [woke[0], woke[1], woke[2]], view: DRAGON_VIEW };
}

/** The camera over the lair while its chunks stream: high, looking down and a little north so the view is not straight
 *  down its up vector. */
export function dragonStreamPose(arena = DRAGON_ARENA) {
  const { x, z } = arena.lair;
  return { position: [x, arena.streamY, z + 12], lookAt: [x, arena.streamY - 60, z] };
}

/** The camera for a frame of the dragon at `at` ([x, y, z]) from bearing `turn` (radians, clockwise from side-on):
 *  DRAGON_VIEW.back metres from it, side-on to its bearing from the spawn (the world origin) at turn 0, DRAGON_VIEW.up
 *  off its centre, looking at its centre, and never less than DRAGON_VIEW.eye over `ground`, the ground under the camera
 *  when known (a camera inside a hill sees black). */
export function dragonCameraPose(at, ground = null, view = DRAGON_VIEW, turn = 0) {
  const len = Math.hypot(at[0], at[2]) || 1;
  const sx0 = at[2] / len, sz0 = -at[0] / len;
  const c = Math.cos(turn), s = Math.sin(turn);
  const sx = sx0 * c - sz0 * s, sz = sx0 * s + sz0 * c;
  const y = Number.isFinite(ground) ? Math.max(at[1] + view.up, ground + view.eye) : at[1] + view.up;
  return { position: [at[0] + sx * view.back, y, at[2] + sz * view.back], lookAt: [at[0], at[1], at[2]] };
}

/** The ground points a sight check of every candidate bearing reads: each camera's foot and DRAGON_VIEW.samples points
 *  along the line from it to the dragon, as [x, z] pairs (the probe reads them all through the seam's groundAt). */
export function dragonSightPoints(at, view = DRAGON_VIEW) {
  const out = [];
  for (let b = 0; b < view.bearings; b++) {
    const p = dragonCameraPose(at, null, view, (b * 2 * Math.PI) / view.bearings).position;
    out.push([p[0], p[2]]);
    for (let i = 1; i < view.samples; i++) {
      const f = i / view.samples;
      out.push([p[0] + (at[0] - p[0]) * f, p[2] + (at[2] - p[2]) * f]);
    }
  }
  return out;
}

/**
 * The first bearing (side-on first, then clockwise in DRAGON_VIEW.bearings steps) whose camera sees the dragon over the
 * ground: at every sampled point of the sight line the line runs above the column top there (the mobs' ground probe:
 * trees and roofs count). `groundAt(x, z)` answers from the probe's read of dragonSightPoints; null (not loaded) is not
 * an obstacle. Returns the pose, its turn, and whether any bearing was clear (if none is, the side-on pose, flagged).
 */
export function pickDragonView(at, groundAt, view = DRAGON_VIEW) {
  for (let b = 0; b < view.bearings; b++) {
    const turn = (b * 2 * Math.PI) / view.bearings;
    const foot = dragonCameraPose(at, null, view, turn).position;
    const pose = dragonCameraPose(at, groundAt(foot[0], foot[2]), view, turn);
    const p = pose.position;
    let clear = true;
    for (let i = 1; i < view.samples && clear; i++) {
      const f = i / view.samples;
      const g = groundAt(p[0] + (at[0] - p[0]) * f, p[2] + (at[2] - p[2]) * f);
      if (Number.isFinite(g) && g >= p[1] + (at[1] - p[1]) * f) clear = false;
    }
    if (clear) return { pose, turn, clear: true };
  }
  const foot = dragonCameraPose(at, null, view, 0).position;
  return { pose: dragonCameraPose(at, groundAt(foot[0], foot[2]), view, 0), turn: 0, clear: false };
}

/** Every dragon frame, pose-major: [{ pose, cycle, file }]. */
export function dragonShotPlan(poses = DRAGON_POSES, cycles = LOOKBOOK_CYCLES) {
  const out = [];
  for (const pose of poses) for (const c of cycles) out.push({ pose, cycle: c, file: `dragon-${pose}-${c.toFixed(2)}.png` });
  return out;
}

/** A dragon frame is valid when the shot is (shotVerdict), the dragon is up, held in the pose the frame names, its group
 *  is in the live scene with something visible to draw (`scene`, read by the probe from the scene graph), and the camera
 *  picked sees it over the ground (`sightClear`, pickDragonView). */
export function dragonShotVerdict({ pose, cycle, before, after, scene, sightClear = true }) {
  const v = shotVerdict({ cycle, before, after });
  if (sightClear === false) v.why.push('no camera bearing sees the dragon over the ground');
  const d = after?.dragon;
  if (!d?.active) v.why.push('the dragon is not up');
  else if (d.hold !== pose) v.why.push(`the dragon is held in ${JSON.stringify(d.hold)}, not ${JSON.stringify(pose)}`);
  if (!scene?.inScene) v.why.push('the dragon\'s group is not in the scene (its chunk mounted nothing)');
  else if (!(scene.meshes > 0)) v.why.push('the dragon\'s group draws nothing');
  return { valid: v.why.length === 0, why: v.why };
}

/** Chromium desktop at Kevin's laptop's shape, and WebKit (the engine iOS Safari runs) at both iPad Air viewports. */
export const TARGETS = Object.freeze([
  { id: 'chromium-1280x800', engine: 'chromium', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, touch: false },
  { id: 'webkit-1180x820', engine: 'webkit', viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, touch: true },
  { id: 'webkit-820x1180', engine: 'webkit', viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, touch: true },
]);

/**
 * Chromium launches to try, in order, until one gives the GAME a hardware renderer. Playwright runs the
 * `chromium-headless-shell` binary for plain `headless: true`, and the full Chromium in "new headless" mode for
 * `channel: 'chromium'` (playwright-core 1.64.1 `getExecutableName`; Playwright docs, "Chromium: new headless mode").
 * Which of them reaches ANGLE-on-Metal on a given Mac is MEASURED per run, never assumed: the probe records every
 * candidate's renderer string. The headless shell stays last as the control the others are compared with.
 */
export const CHROMIUM_CANDIDATES = Object.freeze([
  { id: 'new-headless', launch: { channel: 'chromium', headless: true } },
  { id: 'new-headless+metal', launch: { channel: 'chromium', headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] } },
  { id: 'headless-shell', launch: { headless: true } },
]);

/** How far the live clock may drift from the asked-for time (cycle fraction; 0.01 is 4.8 s of the 480 s day). */
export const CYCLE_TOLERANCE = 0.01;

/** Every shot, place-major: [{ place, cycle, file }]. */
export function shotPlan(places = LOOKBOOK_PLACES, cycles = LOOKBOOK_CYCLES) {
  const out = [];
  for (const p of places) for (const c of cycles) out.push({ place: p.id, cycle: c, file: `${p.id}-${c.toFixed(2)}.png` });
  return out;
}

/**
 * THE EYE-LEVEL SET: what a player sees, standing at the Hearth (the spawn, read from the live body once the world
 * settles, because the spawn settle decides it), with the hands and the HUD on. Three compass bearings a third of
 * the horizon apart (HUD compass convention: 0 north, clockwise), so at the game's 75 degree vertical fov, about 100
 * degrees across at 16:10, the three frames see nearly all the way round. A level gaze.
 */
export const EYE_HEADINGS = Object.freeze([0, 120, 240]);
export const EYE_PITCH = 0;
/** How far the camera may face from the asked-for bearing, in degrees. */
const HEADING_TOLERANCE = 1;
/** How far, horizontally, the body may be from where stand() put it. A body that was never stood, or walked off, is
 *  metres away; one that settled onto the ground is not, so the height is not compared. */
const STAND_TOLERANCE_M = 0.5;
/** A hostile closer than this to the eye fills much of the frame: the shot is a fight, not the view. */
export const OBSTRUCTION_M = 3;

/** Every eye-level shot, time-major (one clock jump per time): [{ heading, cycle, file }]. */
export function eyeShotPlan(headings = EYE_HEADINGS, cycles = LOOKBOOK_CYCLES) {
  const out = [];
  for (const c of cycles) {
    for (const h of headings) out.push({ heading: h, cycle: c, file: `eye-${String(h).padStart(3, '0')}-${c.toFixed(2)}.png` });
  }
  return out;
}

/**
 * The compass bearing (HUD convention: 0 north = -Z, 90 east = +X) and pitch (degrees, up positive) that point an
 * eye at `eye` toward `target`.
 */
export function aimAt(eye, target) {
  const dx = target[0] - eye[0], dz = target[2] - eye[2];
  const heading = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const pitch = (Math.atan2(target[1] - eye[1], Math.hypot(dx, dz)) * 180) / Math.PI;
  return { heading, pitch };
}

const circularDeg = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};

/** Why the body is not where stand() put it, or null. */
function offStand(body, stand, when) {
  const d = Array.isArray(body) && Array.isArray(stand) ? Math.hypot(body[0] - stand[0], body[2] - stand[2]) : NaN;
  return d <= STAND_TOLERANCE_M ? null : `the body ${Number.isFinite(d) ? d.toFixed(2) : '?'} m from the stand ${when}`;
}

/** The hands' node count from a seam info() reading: the viewmodel's `handNodes` where the build reports it, else the
 *  camera's subtree, where a build from before the viewmodel hung the hands. */
export function handCount(info) {
  return info?.handNodes ?? info?.cameraNodes;
}

/** Why a heading reading is not the asked-for bearing, or null. */
function offHeading(reading, heading, when) {
  const at = Number(reading);
  if (reading != null && Number.isFinite(at) && circularDeg(at, heading) <= HEADING_TOLERANCE) return null;
  return `facing ${reading != null && Number.isFinite(at) ? at.toFixed(1) : '?'}${when}, asked ${heading}`;
}

/**
 * Whether an eye-level shot shows what a player sees: everything shotVerdict asks, plus no hero pose pinned, no
 * hostile in the player's face, the hands mounted (more hand nodes than the same page measured with them hidden:
 * `handsBaseline`), the HUD on screen, the body where it was stood (`stand`, the resting body read once per target),
 * and the camera facing the asked-for bearing. A frame that passes still wants looking at: the hands count says they
 * are mounted, not that they are inside the frame.
 */
export function eyeShotVerdict({ cycle, heading, stand, before, after, handsBaseline, hud }) {
  const why = [...shotVerdict({ cycle, before, after }).why];
  if (after?.pose) why.push('camera pinned by a hero pose, not at the player\'s eye');
  const near = after?.hostiles?.nearestM;
  if (!after?.hostiles) why.push('hostiles not checked');
  else if (near != null && near < OBSTRUCTION_M) why.push(`a hostile ${near.toFixed(1)} m from the eye: a fight, not the view`);
  const hands = handCount(after);
  if (!Number.isFinite(handsBaseline)) why.push('hands not checked: no baseline with them hidden');
  else if (!(hands > handsBaseline)) why.push(`hands not mounted (${hands} nodes; ${handsBaseline} with them hidden)`);
  if (hud !== true) why.push('HUD not on screen');
  const stood = offStand(after?.body, stand, 'at the shot');
  if (stood) why.push(stood);
  const facing = offHeading(after?.heading, heading, '');
  if (facing) why.push(facing);
  return { valid: why.length === 0, why };
}

/**
 * PURE. Which checkout a run measured: `rev` from `git rev-parse --short HEAD`, `porcelain` from `git status
 * --porcelain`. A dirty tree means the probe or the build can differ from the commit named, so the paths are kept.
 */
export function checkoutState(rev, porcelain) {
  const commitAtRun = typeof rev === 'string' && rev.trim() ? rev.trim() : null;
  if (typeof porcelain !== 'string') return { commitAtRun, dirty: null, dirtyPaths: [] };
  const paths = porcelain.split('\n').filter((l) => l.trim()).map((l) => l.slice(3));
  return { commitAtRun, dirty: paths.length > 0, dirtyPaths: paths.slice(0, 20), dirtyCount: paths.length };
}

const SOFTWARE_RE = /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i;
const NAMES_NO_DEVICE_RE = /^(webkit webgl|unknown|no webgl2?)$/i;

/**
 * 'software' | 'hardware' | 'unknown' for a GL renderer string. WebKit masks the renderer as "Apple GPU" — a hardware
 * renderer (WebKit's WebGL on macOS and iPadOS is ANGLE-on-Metal), so it classifies as such. A string that names no
 * device at all is 'unknown', never 'hardware': an instrument that cannot tell must not say yes.
 */
export function classifyRenderer(s) {
  if (typeof s !== 'string') return 'unknown';
  const v = s.trim();
  if (!v || NAMES_NO_DEVICE_RE.test(v)) return 'unknown';
  if (SOFTWARE_RE.test(v)) return 'software';
  return 'hardware';
}

/**
 * Flags the WebGPU arm launches with. Chromium keeps WebGPU off on a GPU its blocklist does not know, which a VM's
 * paravirtual device can be; these lift that for this arm only (runner-gpu-probe.mjs measures with and without them).
 */
export const WEBGPU_LAUNCH_ARGS = Object.freeze(['--enable-unsafe-webgpu', '--ignore-gpu-blocklist']);

/**
 * PURE. Reads runner-gpu-probe.mjs's report: the first candidate whose WebGPU adapter, asked with WEBGPU_LAUNCH_ARGS, is
 * a real device (not the fallback adapter, not SwiftShader), or null. look.yml shoots the WebGPU arm only when this is
 * not null, so a runner image without WebGPU skips the arm instead of shooting WebGL 2 fallback frames under its name.
 */
export function webgpuHardwareCandidate(probe) {
  for (const c of probe?.candidates || []) {
    const a = c?.webgpuLookbookFlags;
    if (!a || typeof a !== 'object') continue;
    if (a.fallback === true) continue;
    if (/swiftshader/i.test(`${a.vendor ?? ''} ${a.architecture ?? ''} ${a.description ?? ''}`)) continue;
    return c.id;
  }
  return null;
}

/**
 * True when the game's renderer string (render/glDiagnostics.js trackedRenderer) says three's WebGPURenderer drew on a
 * WebGPU device: "WebGPU", or "WebGPU (" and the adapter's names. Its WebGL 2 fallback backend reads "WebGPU renderer
 * (WebGL 2 backend)" and is not WebGPU; nor is any WebGL string.
 */
export function drewOnWebGPU(s) {
  return typeof s === 'string' && /^WebGPU(?:$| \()/.test(s.trim());
}

/** The first launch result whose renderer is hardware, or null. `results`: [{ id, renderer?, error? }]. */
export function pickCandidate(results) {
  return results.find((r) => classifyRenderer(r.renderer) === 'hardware') || null;
}

const circular = (a, b) => {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
};

/**
 * Whether a shot shows the game it claims to show. `before` / `after`: the seam's info() read just before and just
 * after the screenshot. Each failure is named, because "invalid" alone sends the reader back to the frame to guess.
 */
export function shotVerdict({ cycle, before, after }) {
  const why = [];
  if (!before?.active || !after?.active) why.push('input not live (an overlay may cover the world)');
  if (!after?.isAlive) why.push('player dead (death screen)');
  if (!after?.worldBuilt) why.push('world not built');
  const at = Number(after?.cycle);
  if (!Number.isFinite(at) || circular(at, cycle) > CYCLE_TOLERANCE) why.push(`clock at ${Number.isFinite(at) ? at.toFixed(4) : '?'}, asked ${cycle}`);
  if ((after?.contextLosses ?? 0) !== (before?.contextLosses ?? 0)) why.push('context lost during the shot');
  return { valid: why.length === 0, why };
}

/**
 * PURE. The lines the run prints for one target: each set's valid count against its plan with every invalid frame named.
 * `planned`: { hero, eye, dragon }, the shots each set was asked for; a set that was asked for and shot nothing still
 * prints its 0 of N.
 */
export function targetSummaryLines(r, planned = {}) {
  const lines = [];
  const set = (label, list, plan, tail = '') => {
    lines.push(`  ${label.padEnd(13)} ${list.filter((s) => s.valid).length}/${list.length} valid (planned ${plan})${tail}`);
    for (const s of list.filter((x) => !x.valid)) lines.push(`    INVALID ${s.file}: ${(s.why || []).join('; ')}`);
  };
  set('shots', r.shots || [], planned.hero ?? 0, r.respawns ? `, ${r.respawns} respawn(s)` : '');
  if (r.eye) set('eye level', r.eye, planned.eye ?? 0, `; stand ${JSON.stringify(r.stand)}; hands ${JSON.stringify(r.hands)}`);
  if (r.dragon?.length || planned.dragon) set('dragon', r.dragon || [], planned.dragon ?? 0);
  return lines;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/**
 * The contact sheet: one section per target (its renderer, classified, and any COULD NOT MEASURE notes), one figure
 * per shot linking its PNG, with the facts recorded for it. Self-contained HTML; image paths are relative to the
 * output directory (`<target id>/<file>`).
 */
export function contactSheetHtml(report) {
  const sections = (report.targets || []).map((t) => {
    const gpuNote = t.gpu === 'software'
      ? '<p class="warn">SOFTWARE renderer: these frames are NOT real-GPU frames and cannot judge looks.</p>'
      : t.gpu === 'unknown' ? '<p class="warn">Renderer UNKNOWN: whether these are real-GPU frames is not established.</p>' : '';
    const notes = (t.notes || []).map((n) => `<p class="warn">${esc(n)}</p>`).join('');
    const figure = (s, title, alt) => {
      const src = `${esc(t.id)}/${esc(s.file)}`;
      const facts = [`cycle ${esc(s.cycle)} (at ${esc(Number(s.cycleAtShot).toFixed(3))})`, `tier ${esc(s.tier)}`, `dpr ${esc(s.dpr)}`, `console errors ${esc(s.consoleErrors)}`].join(' · ');
      const bad = s.valid ? '' : `<p class="bad">INVALID: ${esc((s.why || []).join('; '))}</p>`;
      return `<figure class="${s.valid ? 'ok' : 'invalid'}"><a href="${src}"><img src="${src}" alt="${esc(alt)}" loading="lazy"></a>` +
        `<figcaption><b>${esc(title)}</b> · ${facts}${bad}</figcaption></figure>`;
    };
    const figs = (t.shots || []).map((s) => figure(s, s.place, `${s.place} at ${s.cycle}`)).join('\n');
    const eye = (t.eye || []).map((s) => figure(s, `eye, facing ${s.heading}`, `eye level facing ${s.heading} at ${s.cycle}`)).join('\n');
    const dragon = (t.dragon || []).map((s) => figure(s, `dragon, ${s.pose}`, `the dragon held ${s.pose} at ${s.cycle}`)).join('\n');
    const sub = (title, body) => (body ? `<h3>${title}</h3><div class="grid">${body}</div>` : '');
    return `<section><h2>${esc(t.id)}</h2><p class="gl">${esc(t.engine)} · GL renderer: <code>${esc(t.renderer)}</code> (${esc(t.gpu)})` +
      `${t.launch ? ` · launch ${esc(t.launch)}` : ''}${t.entry ? ` · entered play by ${esc(t.entry)}` : ''}</p>${gpuNote}${notes}` +
      `${sub('Hero shots', figs)}${sub('Eye level, hands and HUD on', eye)}${sub('The dragon arena', dragon)}</section>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Crafty lookbook</title>
<style>
:root { --bg: #101216; --fg: #e9e9ee; --muted: #9aa0ab; --warn: #f2b84b; --bad: #ff6b6b; --card: #1a1d23; }
body { margin: 0; padding: 16px; background: var(--bg); color: var(--fg); font: 14px/1.45 system-ui, sans-serif; }
h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 16px; margin: 24px 0 4px; } h3 { font-size: 14px; margin: 16px 0 6px; }
.meta, .gl { color: var(--muted); } code { color: var(--fg); }
.warn { color: var(--warn); } .bad { color: var(--bad); margin: 4px 0 0; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 12px; }
figure { margin: 0; background: var(--card); border-radius: 6px; overflow: hidden; }
figure.invalid { outline: 2px solid var(--bad); }
img { display: block; width: 100%; height: auto; }
figcaption { padding: 6px 8px; color: var(--muted); font-size: 12px; } figcaption b { color: var(--fg); }
</style></head><body>
<h1>Crafty lookbook</h1>
<p class="meta">Production build, motion on (weather, mobs, particles live). Generated ${esc(report.generatedAt)}. An instrument, not a gate: judge the frames by eye.</p>
${sections}
</body></html>
`;
}
