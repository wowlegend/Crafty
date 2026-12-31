// compassLayout.ts: where each mark of the compass and its label stand on the strip, whose edges are half the view either side of where the player
// looks. Labels are wider than what they name, so of two that would touch the less important is hidden, and its point stays. The place followed and
// the pinned kinds are never dropped: behind the player they wait at the nearer edge, and a pinned one's label slides to the nearest clear place.

/** Marker kinds, most important first: a later kind's label yields to an earlier one's. */
export const COMPASS_PRIORITY = ['siege', 'foe', 'hearth', 'boss', 'home', 'mission', 'mark', 'tale', 'road', 'mate', 'star', 'shrine', 'legend', 'cave', 'blight', 'npc', 'chest', 'cardinal'] as const;
export type MarkerKind = (typeof COMPASS_PRIORITY)[number];
/** Kinds kept on the strip when out of view, pinned to the nearer edge. */
export const PINNED_KINDS: ReadonlySet<MarkerKind> = new Set(['siege', 'foe', 'hearth', 'mission', 'mark', 'tale', 'road', 'mate']);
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

/** The marks that show, the one followed first and then by importance. `x` is a mark's point and `labelX` the middle of its label; `fov` radians. */
export function layoutCompass(markers: readonly Marker[], { heading, fov, stripPx }: { heading: number; fov: number; stripPx: number }): Laid[] {
  const half = fov / 2;
  const inView: InView[] = [];
  for (const m of markers) {
    const diff = wrapAngle(m.bearing - heading);
    const ahead = Math.abs(diff) < half;
    if (!ahead && !m.followed && !PINNED_KINDS.has(m.kind)) continue;
    const pinned = ahead ? null : diff < 0 ? 'left' : 'right';
    const x = ahead ? (diff / half) * (stripPx / 2) + stripPx / 2 : pinned === 'left' ? PIN_INSET_PX : stripPx - PIN_INSET_PX;
    const w = Math.max(0, m.labelWidth || 0);
    const labelX = Math.min(Math.max(x, w / 2), stripPx - w / 2);
    inView.push({ id: m.id, kind: m.kind, x, labelX, w, pinned, rank: m.followed ? -1 : COMPASS_PRIORITY.indexOf(m.kind), order: inView.length });
  }
  inView.sort((a, b) => a.rank - b.rank || a.order - b.order);
  const placed: InView[] = [];
  const free = (m: InView, x: number) => placed.every((p) => Math.abs(p.labelX - x) >= (p.w + m.w) / 2 + GAP_PX - 0.01);
  /** The clear place nearest a label's own, beside one already placed. */
  const beside = (m: InView) => placed.flatMap((p) => [-1, 1].map((side) => p.labelX + side * ((p.w + m.w) / 2 + GAP_PX)))
    .filter((x) => x >= m.w / 2 && x <= stripPx - m.w / 2 && free(m, x))
    .sort((a, b) => Math.abs(a - m.x) - Math.abs(b - m.x))[0];
  return inView.map((m) => {
    if (!free(m, m.labelX) && PINNED_KINDS.has(m.kind)) m.labelX = beside(m) ?? m.labelX;
    const clear = free(m, m.labelX);
    if (clear) placed.push(m);
    return { id: m.id, kind: m.kind, x: m.x, labelX: m.labelX, labelVisible: clear, pinned: m.pinned };
  });
}
