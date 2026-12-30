// compassLayout.js — where each compass marker and its label sit on the strip (the HUD lane's task script, decision 4).
//
// The strip shows the half of the horizon ahead: a bearing `fov / 2` either side of the heading maps to the strip's
// edges. Labels are wider than their pips, so two markers a few degrees apart (HOME and an NPC at the Hearth) would print
// one label over the other. Each label is placed in priority order, and a later one whose box would come within GAP_PX
// of a placed label yields: its label is hidden, its pip stays, so the direction is still shown. The place followed, and a
// pinned kind (the siege's bearing, the cold Hearth), is never dropped: out of view it sits at the nearer edge, its side in
// `pinned`, so what is behind the player still says which way to turn. A pinned kind's label does not yield either: it slides
// to the nearest clear place, since words elsewhere tell the player to look for it ("follow the scroll").

/** Marker kinds, most important first: a later kind's label yields to an earlier one's. */
export const COMPASS_PRIORITY = ['siege', 'foe', 'hearth', 'boss', 'home', 'mission', 'tale', 'mate', 'star', 'shrine', 'legend', 'cave', 'blight', 'npc', 'chest', 'cardinal'] as const;
export type MarkerKind = (typeof COMPASS_PRIORITY)[number];
/** Kinds kept on the strip when out of view, pinned to the nearer edge. */
export const PINNED_KINDS: ReadonlySet<MarkerKind> = new Set(['siege', 'foe', 'hearth', 'mission', 'tale', 'mate']);
/** How far in from the edge a pinned pip's centre sits, px: the pip is 6 px wide, so it stays whole on the strip. */
export const PIN_INSET_PX = 4;
/** The least clear space between two shown labels, px. */
export const GAP_PX = 4;

/** An angle in radians wrapped to [-PI, PI). */
export function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
}

/** The compass bearing (radians; 0 north, -Z; clockwise) from (px, pz) to (x, z), the convention the heading uses. */
export const bearingTo = (x: number, z: number, px: number, pz: number): number => Math.atan2(x - px, -(z - pz));

export interface Marker { id: string; kind: MarkerKind; bearing: number; labelWidth?: number; followed?: boolean }
/** Where one sits on the strip, px. */
export interface Laid { id: string; kind: MarkerKind; x: number; labelX: number; labelVisible: boolean; pinned: 'left' | 'right' | null }
interface InView extends Omit<Laid, 'labelVisible'> { w: number; rank: number; order: number }

/**
 * Lay out `markers` ([{ id, kind, bearing, labelWidth, followed }]) on a strip `stripPx` wide facing `heading` with a field of
 * view `fov` (radians). Returns the markers in view, and the pinned ones out of it, in priority order (the followed first), as
 * [{ id, kind, x, labelX, labelVisible, pinned }]: `x` is the pip's position, `labelX` the label's centre, clamped so the
 * label stays on the strip, `pinned` 'left' or 'right' for a marker held at an edge, else null.
 */
export function layoutCompass(markers: readonly Marker[], { heading, fov, stripPx, gap = GAP_PX }: { heading: number; fov: number; stripPx: number; gap?: number }): Laid[] {
  const half = fov / 2;
  const rank = (k: MarkerKind) => {
    const i = COMPASS_PRIORITY.indexOf(k);
    return i < 0 ? COMPASS_PRIORITY.length : i;
  };
  const inView: InView[] = [];
  for (const m of markers) {
    const diff = wrapAngle(m.bearing - heading);
    const ahead = Math.abs(diff) < half;
    if (!ahead && !m.followed && !PINNED_KINDS.has(m.kind)) continue;
    const pinned = ahead ? null : diff < 0 ? 'left' : 'right';
    const x = ahead ? (diff / half) * (stripPx / 2) + stripPx / 2 : pinned === 'left' ? PIN_INSET_PX : stripPx - PIN_INSET_PX;
    const w = Math.max(0, m.labelWidth || 0);
    const labelX = Math.min(Math.max(x, w / 2), stripPx - w / 2);
    inView.push({ id: m.id, kind: m.kind, x, labelX, w, pinned, rank: m.followed ? -1 : rank(m.kind), order: inView.length });
  }
  inView.sort((a, b) => a.rank - b.rank || a.order - b.order);
  const placed: InView[] = [];
  const free = (m: InView, x: number) => placed.every((p) => Math.abs(p.labelX - x) >= (p.w + m.w) / 2 + gap - 0.01);
  /** The clear place nearest a label's own, beside one already placed. */
  const beside = (m: InView) => placed.flatMap((p) => [-1, 1].map((side) => p.labelX + side * ((p.w + m.w) / 2 + gap)))
    .filter((x) => x >= m.w / 2 && x <= stripPx - m.w / 2 && free(m, x))
    .sort((a, b) => Math.abs(a - m.x) - Math.abs(b - m.x))[0];
  return inView.map((m) => {
    if (!free(m, m.labelX) && PINNED_KINDS.has(m.kind)) m.labelX = beside(m) ?? m.labelX;
    const clear = free(m, m.labelX);
    if (clear) placed.push(m);
    return { id: m.id, kind: m.kind, x: m.x, labelX: m.labelX, labelVisible: clear, pinned: m.pinned };
  });
}
