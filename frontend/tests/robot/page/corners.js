// corners.js: the robot in the page for the corners of the game (tests/robot/corners/run.mjs bundles this and adds it before the game's own scripts).
import { playing } from './index.js';
import * as see from './see.js';
import { AREAS } from '../corners/index.js';
import { kept, makeTools } from '../corners/tools.js';

const all = Object.entries(AREAS).flatMap(([area, scenes]) => scenes.map((s) => ({ ...s, area })));
const scene = (id) => all.find((s) => s.id === id);
const fromOf = (id) => { const { from = {} } = scene(id); return typeof from === 'function' ? from() : from; };
const twice = all.map((s) => s.id).find((id, i, list) => list.indexOf(id) !== i);
if (twice) throw new Error(`two scenes are called ${twice}`);

/** Real seconds a start may take, and a scene that does not say: four play on one machine. */
const START_S = 90, SCENE_S = 90;
const begins = (s) => playing().limit((s.limit ?? SCENE_S) * 1000);

/** One part of a scene, `act(t)`, with what was wrong with it; `closes`: the page is closed after it. */
async function part(s, act, closes = false) {
  const player = playing(), t = makeTools(player, see), g0 = performance.now(), r0 = window.__clock.realNow();
  player.limit(START_S * 1000);
  let out = null, stopped = null;
  try { out = await act(t, player); } catch (e) { stopped = `${e.message}${e.name === 'Error' && e.constructor.name !== 'Stuck' && e.stack ? `\n${e.stack.split('\n').slice(1, 6).join('\n')}` : ''}`; }
  const missed = player.hands.missed?.splice(0) ?? [], bad = [...t.faults, ...missed.map((m) => `a controller could not get to "${m}"`), ...(stopped ? [stopped] : [])];
  t.over(closes && !bad.length);
  return { bad, notes: [...t.notes, ...player.said.splice(0)], out, game: (performance.now() - g0) / 1000, real: (window.__clock.realNow() - r0) / 1000 };
}

window.__corners = {
  /** The scenes of an area that these hands can play. */
  list: (area, hands) => all.filter((s) => (area === 'all' || s.area === area) && (!s.hands || s.hands.includes(hands))).map(({ id, does, proves, limit = SCENE_S, reload = false, known = null, page = false }) => ({ id, does, proves, limit: limit + START_S, reload, page, known: known && typeof known === 'object' ? known[hands] ?? null : known })),
  /** What storage holds for a page opened on the start of this scene. */
  kept: (id) => kept(fromOf(id)),
  play: (id, opened = false) => part(scene(id), async (t, player) => { await t.start(fromOf(id), { opened }); begins(scene(id)); return scene(id).play(player, see, t); }, !!scene(id).reload),
  after: (id, was) => part(scene(id), async (t, player) => { if (!/title/.test(scene(id).reload)) { await player.play(); await t.down(); } begins(scene(id)); return scene(id).after(player, see, t, was); }),
  last: (id, was) => part(scene(id), async (t, player) => { begins(scene(id)); return scene(id).last(player, see, t, was); }),
};
