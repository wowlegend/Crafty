// compassLayout.js — where each compass marker and its label sit on the strip (the HUD lane's task script, decision 4).
//
// The strip shows the half of the horizon ahead: a bearing `fov / 2` either side of the heading maps to the strip's
// edges. Labels are wider than their pips, so two markers a few degrees apart (HOME and an NPC at the Hearth) would print
// one label over the other. Each label is placed in priority order, and a later one whose box would come within GAP_PX
// of a placed label yields: its label is hidden, its pip stays, so the direction is still shown. A pinned kind (the
// siege's bearing, the cold Hearth, the mission to go to) is never dropped: out of view it sits at the nearer edge, its
// side in `pinned`, so what is behind the player still says which way to turn.

/** Marker kinds, most important first: a later kind's label yields to an earlier one's. */
export const COMPASS_PRIORITY = Object.freeze(['siege', 'hearth', 'boss', 'home', 'mission', 'shrine', 'blight', 'npc', 'chest', 'cardinal']);
/** Kinds kept on the strip when out of view, pinned to the nearer edge. */
export const PINNED_KINDS = Object.freeze(new Set(['siege', 'hearth', 'mission']));
/** How far in from the edge a pinned pip's centre sits, px: the pip is 6 px wide, so it stays whole on the strip. */
export const PIN_INSET_PX = 4;
/** The least clear space between two shown labels, px. */
export const GAP_PX = 4;

/** An angle in radians wrapped to [-PI, PI). */
export function wrapAngle(a) {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
}

/** The compass bearing (radians; 0 north, -Z; clockwise) from (px, pz) to (x, z), the convention the heading uses. */
export const bearingTo = (x, z, px, pz) => Math.atan2(x - px, -(z - pz));

/** How a hub NPC is named on the strip: the part of its name before " the " ("Mara the Smith" reads "Mara"). */
export const npcShortName = (name) => String(name ?? '').split(' the ')[0];

// The rank of each kind, so the frame loop looks a number up rather than searching the list.
const RANK = Object.fromEntries(COMPASS_PRIORITY.map((kind, i) => [kind, i]));

/**
 * Lay out `markers` ([{ id, kind, bearing, labelWidth }]) on a strip `stripPx` wide facing `heading` with a field of
 * view `fov` (radians). Fills `out` with the markers in view, and the pinned kinds out of it, in priority order, each
 * given its place: `x` the pip's position, `labelX` the label's centre, clamped so the label stays on the strip,
 * `labelVisible`, and `pinned`, 'left' or 'right' for a marker held at an edge, else null. It runs every HUD frame, so it
 * writes on the markers themselves and allocates nothing.
 */
export function layoutCompass(markers, { heading, fov, stripPx, gap = GAP_PX }, out = []) {
  const half = fov / 2;
  let n = 0;
  for (let i = 0; i < markers.length; i++) {
    const m = markers[i];
    const diff = wrapAngle(m.bearing - heading);
    const ahead = Math.abs(diff) < half;
    if (!ahead && !PINNED_KINDS.has(m.kind)) continue;
    m.pinned = ahead ? null : diff < 0 ? 'left' : 'right';
    m.x = ahead ? (diff / half) * (stripPx / 2) + stripPx / 2 : m.pinned === 'left' ? PIN_INSET_PX : stripPx - PIN_INSET_PX;
    const w = m.labelWidth || 0;
    m.labelX = Math.min(Math.max(m.x, w / 2), stripPx - w / 2);
    // Kept in priority order as they arrive, equals in the order they came.
    const rank = RANK[m.kind] ?? COMPASS_PRIORITY.length;
    let at = n;
    while (at > 0 && (RANK[out[at - 1].kind] ?? COMPASS_PRIORITY.length) > rank) { out[at] = out[at - 1]; at -= 1; }
    out[at] = m;
    n += 1;
  }
  if (out.length !== n) out.length = n;
  for (let i = 0; i < n; i++) {
    const m = out[i];
    let clear = true;
    for (let j = 0; j < i && clear; j++) {
      const p = out[j];
      clear = !p.labelVisible || Math.abs(p.labelX - m.labelX) >= ((p.labelWidth || 0) + (m.labelWidth || 0)) / 2 + gap;
    }
    m.labelVisible = clear;
  }
  return out;
}
