// creatureParade.js — where the bound creatures stroll on the title screen (render/CreatureParade.jsx): along the arc of
// the plinth behind the hero, so they never cross the lower frame the menu sits over. Pure.

/** How many walk at once: the lower frame and the draw calls stay the menu's. */
export const PARADE_MAX = 6;
/** The arc's radius on the plinth (render/TitleDiorama.jsx draws it at 4.2), its centre straight behind the hero. */
export const PARADE_R = 3.3;
// Each creature's own stretch of the arc, either side of its place, and how fast it walks it (radians, rad/s).
const SWAY = 0.32;
const RATE = 0.22;
const SPREAD = 1.15;

/** The creatures that walk: `bound` (roster ids) legendaries first, then the rest in roster order, at most PARADE_MAX. */
export function paradeOf(bound, isLegend) {
  const list = Array.isArray(bound) ? bound : [];
  return [...list.filter((id) => isLegend(id)), ...list.filter((id) => !isLegend(id))].slice(0, PARADE_MAX);
}

/**
 * Where the `i`-th of `n` stands at `t` seconds: { x, z } on the plinth and `yaw`, the way it walks (0 faces +z, the
 * camera's side). Each paces its own stretch of the back arc, out of step with its neighbours.
 */
export function paradePose(i, n, t) {
  const place = n > 1 ? (i / (n - 1) - 0.5) * 2 * SPREAD : 0;
  const phase = i * 1.9;
  const theta = Math.PI + place + SWAY * Math.sin(RATE * t + phase);
  const turn = SWAY * RATE * Math.cos(RATE * t + phase); // d(theta)/dt
  const x = Math.sin(theta) * PARADE_R, z = Math.cos(theta) * PARADE_R;
  const yaw = Math.atan2(Math.cos(theta) * turn, -Math.sin(theta) * turn);
  return { x, z, yaw };
}
