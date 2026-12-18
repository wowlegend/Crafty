// _firstNight.mjs — the First Night probe's decisions (first-night.mjs; the W3-A brief's acceptance 2; DECISIONS
// 2026-11-01 (W3-A PR C) items 484 and 489): what each beat must show and by when, the beats one tick of readings adds
// to the log, the pressure band a lived night must sit in, the verdict over a run's beat log and pressure numbers, the
// exit code a run ends with, and the pointer step that turns the eye toward a point. No browser, no server and no file
// writes, so a gate drives every decision (tests/gates/first-night-verdict-gates.test.js). It also holds the page
// function that logs the notices shown, which the probe and tests/e2e/first-night.spec.js both install. Leading
// underscore: a helper, not a probe; it binds no port.
import { LOOK_BASE_SENSITIVITY } from '../../src/input/touchMath.js';
import { GAME_UNITS_PER_SECOND } from '../../src/game/dayNight.js';
import { ARRIVED_M } from '../../src/night/siegeDirector.js';

/** A run that could not reach a verdict for a reason outside the game's play: no build, no seam, no renderer. */
export class CouldNotCheck extends Error {}

/** How a run ends: every beat and number held, a miss, the probe itself failed (no verdict), or COULD NOT CHECK. */
export const EXIT = Object.freeze({ pass: 0, miss: 1, crashed: 2, couldNotCheck: 3 });

/** The exit code for an error a run ended on: a crash is not a verdict on the game, so it is never the miss code. */
export const exitCodeFor = (e) => (e instanceof CouldNotCheck ? EXIT.couldNotCheck : EXIT.crashed);

/** The siege horn's notices (game/dayNight.js siegeWarning: notice.siege.first and the tiers after it). */
export const isHornKey = (key) => /^notice\.siege\./.test(String(key));

/**
 * IN THE PAGE, before its scripts (`page.addInitScript(installNoticeLog)`): log every notification the page shows into
 * `window.__fnNotices`, `{ key, id, at }` in order, once per notice. The stack and the boss bar's line carry the
 * channel's id (QuestSystem.jsx NotificationStack, ui/BossHealthBar.jsx as `data-notification-id`), so a toast mounted
 * again (a single line handing back to it, a layout change, the bar taking the line) is not counted twice; an element
 * from a build without the id counts each time it is added. Plain-string notices carry no key and are not logged.
 * Self-contained, because Playwright serialises it into the page.
 */
export function installNoticeLog() {
  const log = [];
  const seen = new Set();
  window.__fnNotices = log;
  const take = (el) => {
    const key = el.getAttribute?.('data-notification-key');
    if (!key) return;
    const id = el.getAttribute('data-notification-id');
    if (id !== null) {
      if (seen.has(id)) return;
      seen.add(id);
    }
    log.push({ key, id, at: performance.now() });
  };
  new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes) {
        if (!(n instanceof Element)) continue;
        take(n);
        for (const el of n.querySelectorAll('[data-notification-key]')) take(el);
      }
    }
  }).observe(document, { childList: true, subtree: true });
}

/**
 * PURE. The beats one tick adds to the run's log, from the reading before (`prev`, null on the first) and this one
 * (`cur`): each `{ t, n, horns }`, `t` real seconds since the game clock started, `n` the seam's night(), `horns` how
 * many siege notices the page has shown so far. Transitions only: the kindle needs a cold reading before a lit one, the
 * horn is the notice and never the clock's flip (which logs as `dusk`), and nothing is read off the first tick.
 */
export function tickBeats(prev, cur) {
  if (!prev || !cur) return [];
  const out = [];
  const { t, n } = cur;
  if (prev.n.hearthLit === false && n.hearthLit === true) out.push({ beat: 'kindle', t });
  for (let k = prev.horns; k < cur.horns; k++) out.push({ beat: 'horn', t, night: n.nightCount, clock: n.gameTime });
  if (prev.n.isDay === true && n.isDay === false) out.push({ beat: 'dusk', t, night: n.nightCount, clock: n.gameTime });
  if (prev.n.isDay === false && n.isDay === true) out.push({ beat: 'dawn', t, night: n.nightCount, clock: n.gameTime });
  const wave = n.siege?.wave ?? 0;
  if (wave > (prev.n.siege?.wave ?? 0)) out.push({ beat: 'wave', t, wave });
  return out;
}

/** The beats, timed in real seconds from the game clock's start: the world built and play live (dayNight.js
 *  shouldAdvanceClock), not the Start click, since the clock waits for both (brief, acceptance 2: fresh, real time). */
export const FIRST_NIGHT_BEATS = Object.freeze([
  Object.freeze({ id: 'kindle', by: 60, says: 'the Hearth lit by 1:00' }),
  Object.freeze({ id: 'horn', at: 240, within: 3, says: 'one dusk horn, at 4:00 plus or minus 3 s' }),
  Object.freeze({ id: 'beast', heldSec: 13.5, says: 'the beast held in third person for 13.5 s or more' }),
  Object.freeze({ id: 'dawn', by: 485, says: 'dawn by 8:05' }),
]);

/** The pressure a lived night must put on the player (brief, acceptance 2). Health is a share of the maximum. */
export const PRESSURE_BAND = Object.freeze({ lowestHealth: Object.freeze([0.3, 0.85]), engagedSec: 60, marcherHoldSec: 30 });

const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

/** Each beat a run's log ([{ beat, t, ... }], t in seconds from the clock's start) showed or missed: [{ id, ok, why }]. */
export function beatVerdicts(log, beats = FIRST_NIGHT_BEATS) {
  const of = (id) => (log || []).filter((e) => e && e.beat === id);
  return beats.map((b) => {
    const seen = of(b.id);
    if (b.id === 'beast') {
      const held = Math.max(0, ...seen.map((e) => Number(e.heldSec) || 0));
      return { id: b.id, ok: held >= b.heldSec, why: seen.length ? `held ${held.toFixed(1)} s (${b.says})` : `never entered (${b.says})` };
    }
    if (!seen.length) return { id: b.id, ok: false, why: `never seen (${b.says})` };
    const t = seen[0].t;
    if (b.at !== undefined) {
      // A timed beat is read on the game's clock where the log carries it: the clock stands still while the player is
      // dead, so real seconds run late by every respawn (J1 on 7210811e: nine deaths, the horn at clock 600 and 4:10).
      const played = (e) => (Number.isFinite(e.clock) ? e.clock / GAME_UNITS_PER_SECOND : e.t);
      const ok = seen.length === 1 && Math.abs(played(seen[0]) - b.at) <= b.within;
      return { id: b.id, ok, why: `${seen.length} at ${seen.map((e) => fmt(played(e))).join(', ')} of play (${b.says})` };
    }
    return { id: b.id, ok: t <= b.by, why: `at ${fmt(t)} (${b.says})` };
  });
}

/**
 * The flame's place in the verdict. Switched off by the run's declaration (`flameOff`: H1's FLAME_DRAIN 0 night, or the
 * flame cut, each recorded in DECISIONS), it must not have dipped, and the night is judged on health and engagement; a
 * dip under the declaration is a miss, since the declaration is then false. Otherwise it must dip (below 1) and hold
 * (above 0 at dawn), and a build without one is a miss, said so, never a pass.
 */
function flameVerdict(p) {
  const flame = p?.flameLow;
  const dipped = Number.isFinite(flame) && flame < 1;
  if (p?.flameOff === true) {
    return {
      id: 'flame',
      ok: !dipped,
      why: dipped ? `declared off (--flame-off), but the flame dipped to ${flame.toFixed(2)}: the declaration is false`
        : 'declared off (--flame-off): no dip to read, so the night is judged on health and engagement',
    };
  }
  return {
    id: 'flame',
    ok: dipped && Number(p?.flameAtDawn) > 0,
    why: Number.isFinite(flame) ? `the flame's low ${flame.toFixed(2)}, ${Number(p?.flameAtDawn) > 0 ? 'held' : 'out'} at dawn (it must dip and hold)` : 'no Hearth flame in this build to dip and hold',
  };
}

/**
 * A marcher that stood within 3 m of one point short of the brazier for `maxSec` or more was wedged, not marching
 * (REVIEW:first-night:marchers-stall-se): the flame then reads a quiet night that the siege never delivered. A run that
 * never read a hold is a miss, said so, so a probe that stopped watching cannot pass.
 */
function holdVerdict(p, maxSec) {
  const h = p?.marcherHold;
  if (!h || !Number.isFinite(h.sec)) return { id: 'marcherHold', ok: false, why: 'no marcher hold read' };
  const where = h.at ? ` at (${h.at.join(', ')})` : '';
  return { id: 'marcherHold', ok: h.sec < maxSec, why: `longest marcher hold ${h.sec.toFixed(0)} s${where} (under ${maxSec} s)` };
}

/**
 * The pressure numbers in or out of the band: [{ id, ok, why }]. `p`: { lowestHealth (a share, 0-1), engagedSec,
 * flameLow (the Hearth flame's lowest, 0-1, or null where the build has no flame), flameAtDawn, flameOff (the run's
 * declaration that the flame is switched off) }.
 */
export function pressureVerdict(p, band = PRESSURE_BAND) {
  const [lo, hi] = band.lowestHealth;
  const h = p?.lowestHealth;
  return [
    { id: 'lowestHealth', ok: Number.isFinite(h) && h >= lo && h <= hi, why: `lowest health ${Number.isFinite(h) ? `${Math.round(h * 100)} %` : 'unread'} (band ${lo * 100}-${hi * 100} %)` },
    { id: 'engaged', ok: Number(p?.engagedSec) >= band.engagedSec, why: `${Number(p?.engagedSec || 0).toFixed(0)} s engaged (at least ${band.engagedSec} s)` },
    flameVerdict(p),
    holdVerdict(p, band.marcherHoldSec),
  ];
}

/** The run's verdict: ok only when every beat and every pressure number holds. `lines` says each, misses first. */
export function firstNightVerdict({ log, pressure }) {
  const beats = beatVerdicts(log);
  const press = pressureVerdict(pressure);
  const all = [...beats.map((v) => ({ ...v, kind: 'beat' })), ...press.map((v) => ({ ...v, kind: 'pressure' }))];
  const lines = [...all.filter((v) => !v.ok), ...all.filter((v) => v.ok)].map((v) => `${v.ok ? 'ok  ' : 'MISS'} ${v.kind} ${v.id}: ${v.why}`);
  return { ok: all.every((v) => v.ok), beats, pressure: press, lines };
}

/**
 * The first hour's economy (W3-A E1), each field a measurement the run must make: the ember bar at the first horn and at
 * wave 3, real seconds to levels 2 and 5, coins at the first dawn and at level 5, and the first Forge offer the player
 * could pay for. A field a run never reached is `null` (said so in its line); a field it read as nothing (a seam without
 * the value) stays undefined, and that is a miss: the runner is then measuring nothing.
 */
export const ECONOMY_FIELDS = Object.freeze(['emberAtHorn', 'emberAtWave3', 'secToLevel2', 'secToLevel5', 'coinsAtDawn', 'coinsAtLevel5', 'firstForgeOffer']);

/**
 * PURE but stateful: the economy's first readings over a run. `tick({ t, n }, beats)` takes the seam's night() at `t`
 * real seconds and the beats tickBeats found on that tick; `close()` marks each field never reached as null and returns
 * the fields. Each field keeps its first reading.
 */
export function makeEconomy() {
  const f = {};
  const first = (k, v) => { if (!(k in f)) f[k] = v; };
  return {
    tick({ t, n }, beats = []) {
      const at = +Number(t).toFixed(1);
      for (const b of beats) {
        if (b.beat === 'horn') first('emberAtHorn', n.ember);
        if (b.beat === 'wave' && b.wave === 3) first('emberAtWave3', n.ember);
        if (b.beat === 'dawn') first('coinsAtDawn', n.coins);
      }
      if (n.level >= 2) first('secToLevel2', at);
      if (n.level >= 5) { first('secToLevel5', at); first('coinsAtLevel5', n.coins); }
      if (n.forgeAffordable?.length) first('firstForgeOffer', { id: n.forgeAffordable[0], t: at });
    },
    close() {
      for (const k of ECONOMY_FIELDS) first(k, null);
      return { ...f };
    },
  };
}

/** The economy's report: `ok` only when every field was measured (a value, or null for never reached). */
export function economyReport(fields) {
  const missing = ECONOMY_FIELDS.filter((k) => fields?.[k] === undefined);
  const show = (v) => (v === null ? 'not reached' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const lines = ECONOMY_FIELDS.map((k) => `${fields?.[k] === undefined ? 'MISS' : 'ok  '} economy ${k}: ${fields?.[k] === undefined ? 'never measured' : show(fields[k])}`);
  return { ok: missing.length === 0, missing, lines };
}

const DEG = Math.PI / 180;
const wrapDeg = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

/**
 * The mouse move, in pixels, that turns a camera at `from` ({ heading, pitch }, compass degrees: 0 north, clockwise;
 * pitch up positive) toward `to`, under the game's own mouse look (input/pointerLook.js through input/touchMath.js
 * applyLook: yaw -= dx * k, pitch -= dy * k, k = LOOK_BASE_SENSITIVITY * sensitivity), at most `maxPx` a step on each
 * axis, so a run turns as a hand does rather than in one jump.
 */
export function aimStep(from, to, { sensitivity = 1, maxPx = 160 } = {}) {
  const k = LOOK_BASE_SENSITIVITY * sensitivity;
  const clamp = (v) => Math.max(-maxPx, Math.min(maxPx, v));
  return {
    dx: clamp((wrapDeg(to.heading - from.heading) * DEG) / k),
    dy: clamp((-(to.pitch - from.pitch) * DEG) / k),
  };
}

/**
 * THE TRACE'S READINGS. The seam lists a position as [x, y, z] (render/lookbookSeam.js mobs(), info()). A played night
 * needs a GPU, so these are plain functions a node gate reads first (tests/gates/first-night-trace-gates.test.js).
 */
export const distXZ = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** A reading for the trace: a point to 0.1 m, anything else as read. */
export const traceRound = (v) => (Array.isArray(v) ? v.map((x) => +Number(x).toFixed(1)) : v);

/** Each live siege member night() lists, as mobs() places it: where it stands, how far from the brazier and the body. */
export function marchersAt(n, mobs, body, brazier) {
  const ids = new Set((n?.siege?.members || []).map((m) => m.id));
  return mobs.filter((m) => ids.has(m.id)).map((m) => ({
    id: m.id, x: +m.position[0].toFixed(1), z: +m.position[2].toFixed(1),
    brazierM: +distXZ(m.position, brazier).toFixed(1), bodyM: body ? +distXZ(m.position, body).toFixed(1) : null,
  }));
}

/** The hostiles within `within` metres of `body` on the ground plane, as `type@x,y,z` to the metre. */
export const hostilesNear = (mobs, body, within) => mobs
  .filter((m) => m.hostile && distXZ(m.position, body) < within)
  .map((m) => `${m.type}@${m.position.map((v) => v.toFixed(0)).join(',')}`);

/** A marcher this near the brazier has arrived, and standing there is the siege working: the march's own ARRIVED_M,
 *  and a metre more for the brazier's collider holding it off. */
export const HOLD = Object.freeze({ radiusM: 3, arrivedM: ARRIVED_M + 1 });

/**
 * PURE but stateful: the longest any marcher stood within `radiusM` of one point short of the brazier. `tick(sec,
 * marchers)` takes the play clock in seconds and marchersAt's rows; a marcher leaving the circle starts a new hold where
 * it stands, and one that arrives or dies ends its hold. `longest()` is { sec, id, at } ({ sec: 0 } when none held).
 */
export function makeHoldWatch({ radiusM = HOLD.radiusM, arrivedM = HOLD.arrivedM } = {}) {
  const runs = new Map();
  let best = { sec: 0, id: null, at: null };
  return {
    tick(sec, marchers) {
      const live = new Set();
      for (const m of marchers || []) {
        live.add(m.id);
        const r = runs.get(m.id);
        if (m.brazierM <= arrivedM) { runs.delete(m.id); continue; }
        if (!r || Math.hypot(m.x - r.x, m.z - r.z) > radiusM) { runs.set(m.id, { x: m.x, z: m.z, since: sec }); continue; }
        const held = sec - r.since;
        if (held > best.sec) best = { sec: +held.toFixed(1), id: m.id, at: [r.x, r.z] };
      }
      for (const id of [...runs.keys()]) if (!live.has(id)) runs.delete(id);
    },
    longest: () => ({ ...best }),
  };
}
