// friendTread.ts: a friend's feet are heard near by and raise the dust, as one's own do (player/view.ts tread): by what is under them, in
// their stride, and heavier where they come down from a height. Somebody who runs up from behind is known before they are seen.
import { GameMethods } from '../../GameMethods.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import { kickUp } from '../../scatter/kickUp.ts';
import { groundUnderfoot } from '../../world/underfoot.ts';
import { BARE, gearSound } from '../../game/armour.ts';
import { maySound } from '../gentle.ts';

/** How far off a step is heard, and a landing, metres. */
const STEP_M = 11, LAND_M = 16;
/** And what comes up in one is seen, for whoever chose something. */
const SEEN_M = 40;
/** As one's own: slower than this it is no landing, and this is the hardest, metres a second. */
const JUMPS_MPS = 6, HARDEST_MPS = 30;

export class FriendTread {
  private steppedAt = 0;
  private fell = 0;
  private aired = false;
  private right = false;
  /** Where the last foot fell. */
  private x = 0;
  private z = 0;

  /** Their feet are not their own: in a saddle, under a kite. */
  rest(): void { this.aired = false; this.fell = 0; }

  /** One frame: their feet at (x, y, z), `speed` over the ground and `vy` up; `deck`: what carries them, by what it sounds like; `heavy`: a beast's; `step`: what comes up in theirs (game/looks.ts). `now` ms. */
  step(x: number, y: number, z: number, speed: number, vy: number, on: { ground: boolean; deck: 'wood' | 'stone' | null; heavy: boolean; dist: number; armour?: string; step?: number }, now: number): void {
    // A fall that water, a kite or a rope has broken is no fall any more.
    if (!on.ground) { this.aired = true; this.fell = vy < -1 ? Math.max(this.fell, -vy) : 0; return; }
    const fell = this.aired ? this.fell : 0;
    this.aired = false;
    this.fell = 0;
    const lands = fell > JUMPS_MPS && on.dist < LAND_M;
    if (!lands && (on.dist > (on.step ? SEEN_M : STEP_M) || speed < 1.2 || now - this.steppedAt < (on.heavy ? 400 : Math.max(280, 420 - speed * 10)))) return;
    this.steppedAt = now;
    this.right = !this.right;
    if (on.step && !on.deck && !on.heavy) GameMethods.scatter?.steps.tread(on.step, x, y, z, x - this.x, z - this.z, this.right);
    this.x = x; this.z = z;
    if (on.dist > LAND_M) return;
    const under = on.deck ?? groundUnderfoot(x, y, z), play = useGameStore.getState().playSpatialSound;
    const hard = Math.min(1, fell / HARDEST_MPS), low = on.heavy ? 0.66 : 1;
    if (play && maySound()) play(lands || on.heavy ? `land:${under}` : `footstep:${under}`, [x, y + 0.1, z], low * (1 - 0.3 * hard), lands ? LAND_M : STEP_M);
    const gear = on.heavy ? null : gearSound(on.armour ?? BARE);
    if (gear && play && maySound()) play(`gear:${gear}`, [x, y + 1, z], 1, STEP_M);
    if (lands || speed > 5) kickUp(x, y, z, under, lands ? fell : undefined);
  }
}
