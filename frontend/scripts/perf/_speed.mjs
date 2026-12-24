// _speed.mjs: the speed run's judgement (speed.mjs), apart from the browser so a test can drive it. Pure.

/** Where a change can cost a frame time: all of the game but its words, its tables and its tests. A landing that touches none of it is
 *  neither timed nor blamed. It was a list of folders once, and the player's own frame, the store and the HUD moved out from under it.
 *  (speed.yml has a shorter list, for a branch that asks with `[speed]`.) */
export const DRAWN = Object.freeze([':(top)frontend/src', ...['src/i18n/**', 'src/data/**', 'src/types/**', 'src/**/*.test.*'].map((f) => `:(top,exclude,glob)frontend/${f}`), ':/frontend/public', ':/frontend/vite.config.js', ':/frontend/package-lock.json']);

/** A scene is slower when its middle frame costs this much more than the last good build's. Two builds timed in two browsers,
 *  minutes apart on one Mac runner, differ by 24 % (one standard deviation, 18 pairs of the same build in perf.yml's logs of 23
 *  December): a neighbour takes the machine for a minute. So both stand in one browser and take turns of a few seconds, each
 *  turn is set against the one beside it, and the middle of those ratios is what counts. That leaves what a page is born with (what
 *  the engine made of the code, which monsters came), up to a third on a busy machine, so a scene that fails is timed twice more in
 *  fresh pages, the other build first and then this one. It is slower when all three say so. */
export const SLOWER = 1.15;
/** The village and a crowded night are where the game is slowest and where a player is most: a tenth is too much there. The noise
 *  allows it because three timings must agree. */
const CLOSER = { village: 1.1, night: 1.1 };
export const marginOf = (scene) => CLOSER[scene] ?? SLOWER;
/** Up to this much is no change: the build becomes the last good one. Between the two, in every pair of turns, it passes and
 *  the old one stays, so that several small steps are seen as the one they add up to. */
export const SAME = 1.07;
/** How many runs in a row the old one stays for that: against one too old, what was won since would hide what is lost now. */
const HELD = 3;
/** Less than this no player notices, whatever share of a short frame it is. */
const LEAST_MS = 0.5;
/** What is judged: the page's own work in a frame, and the frame, which is the card's too. */
export const JUDGED = Object.freeze({ main: 'on the page', frame: 'a frame' });

export const middle = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null; };
const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);

/** Whose turn it is: pairs of one each, the first of a pair changing sides, so what drifts one way falls on both alike. */
export const turns = (pairs, first = 'was') => Array.from({ length: pairs * 2 }, (_, i) => ((i + 1) & 2 ? first === 'was' : first !== 'was') ? 'now' : 'was');

/** Turns of one scene, [{ side: 'was' | 'now', main, frame }] in the order they were taken, two by two. */
export function compare(slices, key, by = SLOWER) {
  const ratios = [];
  for (let i = 0; i + 1 < slices.length; i += 2) {
    const pair = [slices[i], slices[i + 1]], was = pair.find((s) => s.side === 'was'), now = pair.find((s) => s.side === 'now');
    if (was?.[key] > 0 && now?.[key] > 0) ratios.push(now[key] / was[key]);
  }
  const of = (side) => middle(slices.filter((s) => s.side === side).map((s) => s[key]));
  const was = of('was'), now = of('now'), ratio = middle(ratios);
  const slower = (over, share) => ratio !== null && ratio >= over && now - was >= LEAST_MS && ratios.filter((r) => r > 1 + (over - 1) / 3).length >= Math.ceil(ratios.length * share);
  return { was: r1(was), now: r1(now), ratio: ratio && Math.round(ratio * 1000) / 1000, pairs: ratios.map((r) => Math.round(r * 100) / 100), slower: slower(by, 0.75), crept: slower(SAME, 1) };
}

/** What a scene fails by, or null: the page's work before the whole frame, which has that work in it. Every timing given, each
 *  from pages of its own, must agree by the scene's margin; the mildest is told. */
export function fails(timings, by = SLOWER) {
  for (const metric of Object.keys(JUDGED)) {
    const all = timings.map((t) => compare(t, metric, by));
    if (!all.every((c) => c.slower)) continue;
    const { was, now, ratio } = all.reduce((a, b) => (b.ratio < a.ratio ? b : a));
    return { metric, was, now, ratio };
  }
  return null;
}

/** The findings of a run against those already told: one that is no worse than when it was told keeps the names it was given. */
export function sortFindings(found, known = []) {
  const old = [], fresh = [];
  for (const f of found) {
    const k = known.find((x) => x.tier === f.tier && x.scene === f.scene);
    if (k && f.ratio < k.ratio * SLOWER) old.push({ ...f, ratio: Math.max(f.ratio, k.ratio), by: k.by, since: k.since });
    else fresh.push({ ...f, grew: !!k });
  }
  return { old, fresh };
}

/** By halves, the landings of `units` (oldest first) that the slowdown can lie in, for as long as there is time to ask. */
export async function narrow(units, slowAt, hasTime) {
  let lo = 0, hi = units.length - 1;
  while (lo < hi && hasTime()) {
    const mid = (lo + hi) >> 1;
    if (await slowAt(units[mid].after)) hi = mid; else lo = mid + 1;
  }
  return units.slice(lo, hi + 1);
}

export const nameOf = (unit) => (unit.pr ? `#${unit.pr}` : unit.after.slice(0, 10));
export const words = (f) => `${f.scene} on ${f.tier} ${f.was} to ${f.now} ms ${JUDGED[f.metric]} (+${Math.round((f.ratio - 1) * 100)}%)`;

/** The status line, at most 138 characters: the worst scene, how many more, and whose they are. */
export function tell(slow, limit = 138) {
  const [worst, ...rest] = [...slow].sort((a, b) => b.ratio - a.ratio);
  const by = [...new Set(slow.flatMap((f) => f.by))];
  const head = `slower: ${words(worst)}${rest.length ? ` and ${rest.length} more` : ''}`;
  for (let n = by.length; n > 0; n--) {
    const left = by.length - n, s = `${head}: ${by.slice(0, n).join(' or ')}${left ? ` or ${left} more` : ''}`;
    if (s.length <= limit) return s;
  }
  return head.slice(0, limit);
}

/** What a run says: the status, and whether its build is the last good one from now on. `held`: the runs just before it that
 *  left the old one standing because something had crept; `threw`: what the new build's page threw and the old one's did not. */
export function verdict({ slow, crept = [], missing = [], threw = [], held = 0 }) {
  if (threw.length) return { state: 'error', good: false, text: `the page threw: ${threw[0]}${slow.length ? `; ${tell(slow)}` : ''}`.slice(0, 138) };
  if (slow.length) return { state: 'failure', good: false, text: tell(slow) };
  if (missing.length) return { state: 'error', good: false, text: `could not time ${missing.join(', ')}; nothing else is slower`.slice(0, 138) };
  if (crept.length) return { state: 'success', good: held + 1 >= HELD, text: `a little slower, not enough to be sure: ${words([...crept].sort((a, b) => b.ratio - a.ratio)[0])}`.slice(0, 138) };
  return { state: 'success', good: true, text: 'no scene is slower' };
}

/** A session's samples, [{ cycle, ...numbers }]: each number's mean over the early rounds and over the late ones, the first
 *  round left out since everything in it is seen for the first time, and whether it rose by more than `rise` allows. */
export function drift(samples, rise) {
  const last = Math.max(...samples.map((s) => s.cycle)), third = Math.max(1, Math.round(last / 3));
  const early = samples.filter((s) => s.cycle >= 1 && s.cycle <= third), late = samples.filter((s) => s.cycle > last - third);
  const mean = (rows, k) => { const v = rows.map((r) => r[k]).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return Object.entries(rise).map(([key, { by, least }]) => {
    const from = mean(early, key), to = mean(late, key);
    return { key, from: r1(from), to: r1(to), rose: from !== null && to !== null && last >= 2 && to - from > least && to > from * by };
  });
}
