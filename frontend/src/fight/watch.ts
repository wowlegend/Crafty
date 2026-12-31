// watch.ts: eyes on the great one. A dragon goes over the hero's head and a lord comes round behind, and with a mouse in one hand and the keys in the
// other nobody finds them again in time ("I need a key that says: look at the big one", a player, 24 Dec 2026). One press and the view stays with
// whom they fight, up and down too; another lets go. Whoever looks round by hand meanwhile is let look. Under a thumb or a stick no press is asked for.
import { bossCombat } from '../game/bossCombat.ts';
import { me } from '../net/players.ts';
import type { Point } from '../types/place.ts';
import { greatNear } from './greatFoes.ts';

const DRAGON_M = 90, GREAT_M = 45;
/** How long after the player's own look it waits, seconds; how fast it comes round, and at most, radians a second; how far up and down it goes. */
const WAITS = 0.45, EASES = 6.5, MOST = 5, UP = 0.9, DOWN = -0.55;
/** One who has been out of the picture this long, seconds, further round than this, is asked after: once. */
const LOST_S = 2.2, OFF = 1;
/** One that dives under the ground or lies as if dead is back within this long, seconds: the eyes wait for it. */
const GONE_S = 5;
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

const rel: Point & { who: unknown } = { x: 0, y: 0, z: 0, who: null };
/** Where the great one they fight is from the player's eye, and which one, or null: the dragon before any other. */
export function greatFrom(eye: Readonly<Point>): typeof rel | null {
  const p = me(), b = bossCombat.position;
  if (bossCombat.active && Math.hypot(b.x - p.x, b.z - p.z) < DRAGON_M) { rel.x = b.x - eye.x; rel.y = b.y + 0.6 - eye.y; rel.z = b.z - eye.z; rel.who = bossCombat; return rel; }
  const e = greatNear(GREAT_M, true);
  if (!e || e.missionHidden) return null; // one the dark hides is to be looked for
  rel.x = e.position.x - eye.x; rel.y = e.position.y + 0.5 - eye.y; rel.z = e.position.z - eye.z; rel.who = e;
  return rel;
}

export class Watch {
  on = false;
  private yaw = NaN;
  private pitch = NaN;
  private still = WAITS;
  private lost = 0;
  private gone = 0;
  private asked = false;

  /** One press: on, where there is somebody to watch, or off. Says whether it did anything. */
  toggle(there: boolean): boolean {
    if (!this.on && !there) return false;
    this.on = !this.on;
    this.still = WAITS; this.gone = 0; this.yaw = this.pitch = NaN;
    this.asked = true;
    return true;
  }
  /** Turns `view` (yaw 0 to -z, left +; pitch up +) after `foe` for one frame. */
  step(view: { x: number; y: number }, foe: Readonly<Point> | null, dt: number) {
    if (!foe) { this.yaw = NaN; if ((this.gone += dt) > GONE_S) this.on = false; return; }
    this.gone = 0;
    const theirs = !Number.isNaN(this.yaw) && (Math.abs(wrap(view.y - this.yaw)) > 1e-4 || Math.abs(view.x - this.pitch) > 1e-4);
    this.still = theirs ? 0 : this.still + dt;
    if (this.still >= WAITS) {
      const flat = Math.hypot(foe.x, foe.z), k = 1 - Math.exp(-dt * EASES), most = MOST * dt, held = (v: number) => Math.max(-most, Math.min(most, v));
      // One right overhead is no way round at all.
      view.y += held(wrap(Math.atan2(-foe.x, -foe.z) - view.y) * k * Math.min(1, flat / 2.5));
      view.x += held((Math.max(DOWN, Math.min(UP, Math.atan2(foe.y, Math.max(flat, 1.5)))) - view.x) * k * 0.7);
    }
    this.yaw = view.y; this.pitch = view.x;
  }
  /** Whether the player should hear now that there is such a press: the great one has been behind them for a while. */
  asks(view: { y: number }, foe: Readonly<Point> | null, dt: number): boolean {
    if (this.asked) return false;
    this.lost = foe && Math.abs(wrap(Math.atan2(-foe.x, -foe.z) - view.y)) > OFF ? this.lost + dt : 0;
    return this.lost > LOST_S && (this.asked = true);
  }
}
/** This player's own. */
export const watch = new Watch();
