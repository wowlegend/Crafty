// follow.ts: the view keeps whom the player fights in it. A thumb that attacks cannot look round as well, and foes circle: once the player
// has let the view be for a moment it turns after the foe, no faster than eyes would, and stops as soon as they are well within the picture.
// Under a mouse, where the look is always in the hand, it does little and waits longer.
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/** How long the look must have been let be, seconds; how far off the middle a foe may stand, radians; and how fast it turns at most, radians a second. */
const THUMB = { waits: 0.22, slack: 0.24, most: 3 }, MOUSE = { waits: 0.7, slack: 0.5, most: 0.9 };

export class Follow {
  private yaw = NaN;
  private pitch = NaN;
  private still = 0;
  private speed = 0;

  /**
   * One frame. `view` is the look, as the camera has it (yaw 0 to -z, left +); `foe` where they stand from the hero, or null; `thumb`: the
   * player looks with a thumb. It answers how far the look turns now.
   */
  step(view: { x: number; y: number }, foe: { x: number; z: number } | null, thumb: boolean, dt: number): number {
    const k = thumb ? THUMB : MOUSE;
    // Whatever turned it since the last frame but this was the player.
    const theirs = Math.abs(wrap(view.y - this.yaw)) > 1e-4 || Math.abs(view.x - this.pitch) > 1e-4;
    this.still = theirs || Number.isNaN(this.yaw) ? 0 : this.still + dt;
    let want = 0;
    if (foe && this.still >= k.waits) {
      const far = Math.hypot(foe.x, foe.z), off = wrap(Math.atan2(-foe.x, -foe.z) - view.y), over = Math.abs(off) - k.slack;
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
