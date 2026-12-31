// follow.ts: the view keeps whom the player fights in it. A thumb that attacks cannot look round as well, and foes circle: once the player
// has let the view be for a moment it turns after the foe, no faster than eyes would, and stops as soon as they are well within the picture.
// Under a mouse, where the look is always in the hand, it does little and waits longer.
//
// The hero walks where the view looks, so whoever turns their back and runs is let run: turned round by itself, the view ran them back into
// the arms of the one they fled, with no way off on a phone. A great one a street away is kept only as long as the player's own look left it
// in the picture: put out of it by hand, it is somebody else they aim at, or it is the way home.
import { wrap } from './fighter.ts';

/** How long the look must have been let be, seconds; how far off the middle a foe may stand, radians; and how fast it turns at most, radians a second. */
const THUMB = { waits: 0.22, slack: 0.24, most: 3 }, MOUSE = { waits: 0.7, slack: 0.5, most: 0.9 };
/** Off the middle of the picture, radians: one further round than this is out of it; and one behind whoever walks on is being left. */
const OUT = 0.6, BEHIND = 1.2;
/** Whoever has walked on for so long with the great one out of the picture has left it, seconds: one that leaps over them is found again by standing still. */
const LEFT_S = 1;

export class Follow {
  private yaw = NaN;
  private pitch = NaN;
  private still = 0;
  private speed = 0;
  /** The player means to have the great one in the picture, and which one that is; and how long they have walked on without. */
  private keeps = false;
  private whom: unknown = null;
  private left = 0;

  /**
   * One frame. `view` is the look, as the camera has it (yaw 0 to -z, left +); `foe` where they stand from the hero, or null; `thumb`: the
   * player looks with a thumb; `ahead`: they walk the way they look; `afar`: the great one that `foe` is, where it is only about and
   * not one they trade blows with. It answers how far the look turns now.
   */
  step(view: { x: number; y: number }, foe: { x: number; z: number } | null, thumb: boolean, dt: number, ahead = false, afar: unknown = null): number {
    const k = thumb ? THUMB : MOUSE;
    // Whatever turned it since the last frame but this was the player.
    const theirs = Math.abs(wrap(view.y - this.yaw)) > 1e-4 || Math.abs(view.x - this.pitch) > 1e-4;
    this.still = theirs || Number.isNaN(this.yaw) ? 0 : this.still + dt;
    let want = 0;
    const off = foe ? wrap(Math.atan2(-foe.x, -foe.z) - view.y) : 0, out = !foe || Math.abs(off) > OUT;
    this.left = foe && out && ahead ? this.left + dt : 0;
    if (afar && afar !== this.whom) { this.whom = afar; this.keeps = false; } // seeing one great one, or a husk, is no wish to see another
    if (afar && !out) this.keeps = true; else if (theirs || this.left > LEFT_S) this.keeps = false;
    const lets = afar ? ahead || !this.keeps : ahead && Math.abs(off) > BEHIND;
    if (foe && !lets && this.still >= k.waits) {
      // The great one may walk about in the picture as it likes; once out of it, it is brought back to the middle.
      const far = Math.hypot(foe.x, foe.z), over = Math.abs(off) - (afar && !this.speed ? OUT : k.slack);
      // Who stands against the hero's chest is ahead whichever way they stand.
      if (over > 0) want = Math.sign(off) * Math.min(k.most, over * 5) * Math.min(1, far / 1.2);
    }
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * (want ? 10 : 18)));
    if (Math.abs(this.speed) < 0.004) this.speed = 0;
    const turn = theirs ? 0 : this.speed * dt;
    if (theirs) this.speed = 0;
    this.yaw = view.y + turn; this.pitch = view.x;
    return turn;
  }
}
