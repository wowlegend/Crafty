// form.ts: the body two Hearts give the player: the giant's, which is the hero grown as tall as the trees, and the dragon's. What draws the
// hero, stands the eye and moves the feet asks here (fight/FightHero.tsx, fight/fightView.ts, player/view.ts); titan.ts wakes them.
import { ownHero } from '../game/heroes.ts';
import type { Flat, Point } from '../types/place.ts';

/** How tall the giant stands where nothing is over them: the hero is 1.8 m. */
export const TALL = 5.6;
/** And how small the Thimble's bargain leaves them. */
export const THIMBLE = 0.58;
/** The dragon the player becomes is a young one. */
export const WINGS = 0.68;

export const form = {
  /** How many times a grown hero's height they stand, eased: their own (game/heroes.ts), with no giant. */
  tall: ownHero().tall as number,
  /** How much of the dragon has come, 0 to 1. */
  dragon: 0,
  /** The dragon's own flight, m/s, for its body and its wings. */
  vx: 0, vy: 0, vz: 0,
  /** When it last bit the air (a great ball of fire), and until when it breathes, on the world's clock. */
  threwAt: -Infinity, breathesUntil: 0,
  /** Where its mouth is, once it is drawn. */
  mouth: null as Point | null,
};
/** Whether the player is in either, however little of it is left. */
export const reshaped = () => form.tall > 1.02 || form.dragon > 0.02;

/** Whether the Thimble has them. */
const shrunk = () => form.tall < 0.8 * ownHero().tall;

/** What of the walk a giant changes, as a beast form does (game/beasts.ts). */
export interface Strides { moveMult: number; gravityMult: number; jumpMult: number }
const GIANTS: Strides = { moveMult: 1.45, gravityMult: 1.15, jumpMult: 1.9 };
/** Somebody as small as a thimble is quick, and light. */
const SMALLS: Strides = { moveMult: 1.35, gravityMult: 0.9, jumpMult: 1.25 };
/** Whether the steps are a giant's, which strike the ground and are heard by themselves (titan.ts). */
export const isGiant = () => form.tall > 1.5;
export const strides = (): Strides | null => (isGiant() ? GIANTS : shrunk() ? SMALLS : null);

/** The share of a blow either still feels. */
export const hide = () => (isGiant() ? 0.35 : form.dragon > 0.5 ? 0.45 : shrunk() ? 1.6 : 1);

export interface Wings { ahead: number; side: number; up: boolean }
const FLY = { mps: 17, climb: 10, hover: 3.2, top: 42, eases: 3.4, sinks: 9 };
/**
 * One frame of the dragon's flight: the way they look is the way they go, up and down with it; the jump key climbs; let alone it hangs a
 * little over the ground. `under` is how far down the ground is, or null where none is known. `tires`: its time is nearly up, and it sinks; `wet`: it is in the water, and beats its way out.
 */
export function flight(w: Wings, yaw: number, pitch: number, under: number | null, o: { tires: boolean; wet: boolean }, dt: number): Point & Flat {
  const c = Math.cos(pitch), s = Math.sin(pitch), n = Math.max(1, Math.hypot(w.ahead, w.side));
  const ahead = w.ahead / n, side = w.side / n;
  // A look a little down is a look at the monsters, not a dive.
  const steep = s < 0 ? Math.min(0, s + 0.3) : s;
  let vy = ahead * steep * FLY.mps + (w.up ? FLY.climb : 0);
  if (under !== null) {
    if (o.tires) vy = under > 1.2 ? -FLY.sinks : 0;
    else {
      if (under < FLY.hover) vy = Math.max(vy, (FLY.hover - under) * 3);
      if (under > FLY.top) vy = Math.min(vy, 0); // past a cliff's edge it keeps its height
    }
  }
  if (o.wet && !o.tires) vy = Math.max(vy, 7);
  const vx = (-Math.sin(yaw) * ahead * Math.max(0.35, c) + Math.cos(yaw) * side) * FLY.mps, vz = (-Math.cos(yaw) * ahead * Math.max(0.35, c) - Math.sin(yaw) * side) * FLY.mps;
  const k = 1 - Math.exp(-dt * FLY.eases);
  form.vx += (vx - form.vx) * k; form.vy += (vy - form.vy) * k; form.vz += (vz - form.vz) * k;
  return { x: form.vx, y: form.vy, z: form.vz };
}
