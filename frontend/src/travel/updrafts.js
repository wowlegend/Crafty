// updrafts.js: where the air rises. A relit shrine warms the air over it, so every shrine the player relights becomes a
// place to take off from: open the kite in its light and it lifts past the shrine's own crown. A pure function of the
// place and the relit list, both the same on every friend's screen.
import { landmarkAt } from '../world/shrines.js';
import { landmarkTop } from '../world/landmarkShapes.js';

export const UPDRAFT = Object.freeze({ radius: 13, climb: 11, over: 16 }); // metres, m/s, metres past the crown

const smooth = (t) => { const x = t < 0 ? 0 : t > 1 ? 1 : t; return x * x * (3 - 2 * x); };

/** The rising air of one relit shrine at height `y`, `d` metres from its middle, m/s: soft at its edge and its top. */
export function updraftOf(site, d, y) {
  if (d >= UPDRAFT.radius) return 0;
  const ceiling = landmarkTop(site.surfaceY) + UPDRAFT.over;
  return UPDRAFT.climb * smooth((UPDRAFT.radius - d) / 4) * smooth((ceiling - y) / 12);
}

/** The air's own climb at a point, m/s, over the relit shrines (`${cx}_${cz}` keys). */
export function updraftAt(x, y, z, litShrines) {
  if (!litShrines || litShrines.length === 0) return 0;
  let best = 0;
  // The column is narrower than a chunk and a shrine stands at its chunk's middle: only the chunks about the point matter.
  const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
  for (const key of litShrines) {
    const at = key.indexOf('_', 1);
    const kx = Number(key.slice(0, at)), kz = Number(key.slice(at + 1));
    if (Math.abs(kx - cx) > 1 || Math.abs(kz - cz) > 1) continue;
    const site = landmarkAt(kx, kz);
    if (site) best = Math.max(best, updraftOf(site, Math.hypot(site.worldX - x, site.worldZ - z), y));
  }
  return best;
}
