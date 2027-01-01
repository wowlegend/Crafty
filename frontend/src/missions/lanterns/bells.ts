// bells.ts: the storm bells. Four great bells of bronze stand about the island, and no hand is strong enough to ring them. The sky is: its lightning comes down
// wherever a player stood when the ring closed round them. So they wait by a bell till the storm has found them, leap away, and it rings the bell for them; and a bell that rings
// throws down whoever came to stop them. With every bell that has rung the storm comes faster, two and three to a stroke.
import { stagger } from '../../arms/strike.ts';
import { show } from '../../arms/armsWorld.ts';
import { RAIDERS } from './rules.ts';
import type { Going, IsleWorld, StormBell } from './trials.ts';

/** How many, how far out they stand and how near one the lightning must come down, metres; how often it comes, how soon after a stroke its next one; how far a bell that rings is felt. */
export const BELLS = Object.freeze({ many: 4, far: 10.4, near: 3.5, everyMs: 2700, nextMs: 460, felt: 8 });
export const bellAt = (i: number) => { const a = Math.PI / 4 + (i / BELLS.many) * Math.PI * 2; return { x: Math.sin(a) * BELLS.far, z: Math.cos(a) * BELLS.far }; };
/** How high each sings: a chord, once all four have. */
export const BELL_RATES = [1, 1.26, 1.5, 2] as const;
const all = Array.from({ length: BELLS.many }, (_, i) => i), rungBy = (mask: number) => all.filter((i) => mask & (1 << i)).length;
/** The bell a stroke at `p` rings, or -1. */
export const bellBy = (p: { x: number; z: number }) => { let best = -1, off: number = BELLS.near; for (const i of all) { const b = bellAt(i), d = Math.hypot(b.x - p.x, b.z - p.z); if (d < off) { off = d; best = i; } } return best; };

export function bells(w: IsleWorld): Going {
  let mask = 0, count = 0, last = 0, next = w.now() + 2600, more = 0, turn = 0, comes = w.now() + 1800, done = 0;
  const rang = all.map(() => -Infinity);
  function rings(i: number) {
    const at = w.spot(bellAt(i), 1.6), fresh = !(mask & (1 << i));
    mask |= 1 << i; last = i; count += 1; rang[i] = w.now();
    w.sound('greatBell', at, BELL_RATES[i]! * 1.6, 90);
    show('nova', 620, { ...w.spot(bellAt(i), 0.3), r: BELLS.felt });
    for (const e of w.up()) if (Math.hypot(e.position.x - at.x, e.position.z - at.z) < BELLS.felt && !e.missionBoss) stagger(e, 1500);
    if (fresh && rungBy(mask) === BELLS.many) done = w.now();
  }
  function strikes() {
    const here = w.players(), p = here[turn++ % here.length];
    if (!p) return;
    const at = { x: p.x, z: p.z };
    w.bolt(w.spot(at), () => { const i = bellBy(at); if (i >= 0 && !done) rings(i); });
  }
  return {
    tick() {
      const t = w.now();
      if (done) {
        if (t - done < 700) return false;
        for (const e of w.up()) { w.sky(e.position); w.remove(e); }
        return true;
      }
      if (t > comes && w.up().length < Math.ceil((2 + w.at + w.legs) * w.many)) { comes = t + 2400 - w.at * 150 - Math.min(3, w.legs) * 200; w.send(RAIDERS[w.isle.land], {}, 0.7); }
      return false;
    },
    frame() {
      const t = w.now();
      if (done || t < next || !w.players().length) return;
      strikes();
      const rung = rungBy(mask);
      more = more > 0 ? more - 1 : rung === 0 ? 0 : rung < 3 ? 1 : 2;
      next = t + (more > 0 ? BELLS.nextMs : (BELLS.everyMs - rung * 180) / Math.sqrt(w.players().length));
    },
    view: () => ({ line: 'lanterns.bells', n: BELLS.many - rungBy(mask), share: rungBy(mask) / BELLS.many }),
    bells: (): readonly StormBell[] => all.map((i) => ({ ...w.spot(bellAt(i)), i, rung: !!(mask & (1 << i)), at: rang[i]! })),
    more: () => [mask, last, count],
  };
}
/** The same on a friend's page, from what the leader says of it. */
export function bellsTold(w: Pick<IsleWorld, 'now' | 'spot' | 'sound'>, says: () => readonly number[] | null): Partial<Going> {
  let heard = says()?.[2] ?? 0;
  const rang = all.map(() => -Infinity);
  return {
    frame() { const s = says(); if (!s || s[2] === heard) return; heard = s[2]!; rang[s[1]!] = w.now(); w.sound('greatBell', w.spot(bellAt(s[1]!), 1.6), BELL_RATES[s[1]!]! * 1.6, 90); },
    bells: () => all.map((i) => ({ ...w.spot(bellAt(i)), i, rung: !!((says()?.[0] ?? 0) & (1 << i)), at: rang[i]! })),
  };
}
