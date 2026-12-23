// beastMotion.ts: a beast its player has become that moves by recordings (motion/packs/form-*). It is told what the player does
// (BeastDeed) and gives the body to the clip for it, once for each deed; between deeds it stands and goes by its speed.
import type { Object3D } from 'three';
import { BEAST_FORMS } from '../game/beasts.ts';
import { BodyMotion } from '../motion/body.ts';
import type { Clip, Motion } from '../motion/pack.ts';
import type { BeastPose, BeastDeed, Element } from './beastForms.ts';

/** Its blows, one after the other. */
const BLOWS: Partial<Record<Element, readonly string[]>> = { ice: ['gore', 'hook'], arcane: ['swipeR', 'swipeL'] };
/** How much faster than recorded it winds up, to be in time for the blow (game/beasts.ts landMs). */
const HASTE = 1.9;
/** Past this speed it strikes without breaking its stride, m/s. */
const GOING_MPS = 1.5;
/** How long a blow follows through before its legs are the player's again, ms. */
const THROUGH_MS = 60, WORN_THROUGH_MS = 220;
/** The clip a beast's power ends in, and when after the press its weight comes down, ms (arms/beastPower.ts POWERS). */
const POWER: Partial<Record<Element, { clip: string; at: number }>> = { ice: { clip: 'stamp', at: 640 }, arcane: { clip: 'slam', at: 520 } };
const FRESH_MS = 200;

export class BeastMotion {
  readonly body: BodyMotion;
  private readonly blows: readonly Clip[];
  private readonly end: Clip;
  private readonly endAt: number;
  private readonly landMs: number;
  private readonly seen = { born: 0, strike: 0, hurt: 0, power: 0 };
  private blow = 0;
  /** When to begin the clip its power ends in, on the world's clock, ms; 0 for never. */
  private due = 0;
  /** How much longer its head and arms are the blow's, ms. */
  private worn = 0;

  constructor(root: Object3D, motion: Motion, element: Element) {
    this.body = new BodyMotion(root, motion);
    this.blows = BLOWS[element]!.map((n) => motion.clips.get(n)!);
    const { clip, at } = POWER[element]!;
    this.end = motion.clips.get(clip)!;
    this.endAt = at;
    this.landMs = BEAST_FORMS[element].landMs;
  }

  /** `now` is performance.now(), `wnow` the world's clock, `dt` world seconds. */
  step(d: BeastDeed, pose: BeastPose, dt: number, now: number, wnow: number): void {
    const { body, seen, end } = this, going = d.speed > GOING_MPS;
    if (pose.held === 'roar' && d.bornAt !== seen.born) { seen.born = d.bornAt; body.play('roar', { blend: 120 }); }
    if (d.hurtAt !== seen.hurt) { seen.hurt = d.hurtAt; if (now - d.hurtAt < FRESH_MS) { body.flinch('flinchF'); body.jolt(0, -1, 2); } }
    if (d.powerAt !== seen.power) {
      seen.power = d.powerAt;
      this.due = d.powerAt > 0 && wnow - d.powerAt < this.endAt ? d.powerAt + Math.max(0, this.endAt - end.live![0]) : 0;
    }
    if (this.due && wnow >= this.due) {
      this.due = 0;
      body.wear(null);
      body.play(end.name, { at: Math.max(0, end.live![0] - (seen.power + this.endAt - wnow)), blend: 110 });
    } else if (d.strikeAt !== seen.strike) {
      seen.strike = d.strikeAt;
      if (now - d.strikeAt < FRESH_MS) this.strike(going || !d.grounded);
    }
    if (this.worn > 0 && (this.worn -= dt * 1000) <= 0) body.wear(null);

    const { clip } = body, landed = clip?.live ? clip.live[1] + THROUGH_MS : 500;
    if (clip?.live && body.ms >= clip.live[0]) body.rate = 1;
    if (clip?.live && body.ms < landed) { /* nothing breaks a blow */ }
    else if (!d.grounded) { if (clip?.name !== 'leap') body.play('leap', { blend: 110 }); }
    else if (clip?.name === 'leap') body.play(body.has('land') && !going ? 'land' : null, { blend: 90 });
    else if (clip && (body.done || (going && body.ms > landed))) body.play(null, { blend: 200 });
    body.step(dt, d.ahead < -0.3 ? -d.speed : d.speed);
  }

  private strike(going: boolean): void {
    const { body, landMs } = this, blow = this.blows[this.blow++ % this.blows.length], live = blow.live!;
    if (!going) { body.play(blow.name, { at: Math.max(0, live[0] - landMs * HASTE), rate: HASTE, blend: 80 }); return; }
    if (body.clip?.live) body.play(null, { blend: 80 });
    body.wear(blow.name, true, Math.max(0, live[0] - landMs));
    this.worn = landMs + (live[1] - live[0]) + WORN_THROUGH_MS;
  }
}
