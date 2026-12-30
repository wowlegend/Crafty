// friendFight.ts: a friend's fight, as this browser shows it. Their own browser says which move they are in and how far (net/codec.ts), twenty
// times a second; here it is played on their body, its blade leaves its light, and what it meets sparks and sounds. Nothing here hurts anyone:
// that is theirs to say (net/mobSync.ts).
import type { Style } from '../game/weapons.ts';
import { fightLine } from '../audio/fightLine.ts';
import { mayFlash, maySound } from '../net/gentle.ts';
import { sweep, type Stand } from './contact.ts';
import { airOf, begin, makeFighter, type Fighter } from './fighter.ts';
import type { Kit } from './heroKit.ts';
import { ARM_STYLES, HERO_SHAPES, armShapes } from './moves/shapes.ts';
import { playerFight } from './playerFight.ts';
import type { Landed } from './strike.ts';
import type { Move, Vec3 } from './types.ts';
import { fishPose } from '../fishing/fishPose.ts';

/** What of a fight crosses to a friend: a move by its place in `movesFor`, one more than that, 0 for none; which one since they came; and how far into
 *  it they are, ms. Whether their guard is up is `guard`, 0 for down. */
export interface Acting { act: number; acts: number; actMs: number }

const lists = new Map<Style, readonly string[]>();
/** Everything a hero with this weapon can be in the middle of, in an order that every browser with the same game agrees on. */
export function movesFor(style: Style): readonly string[] {
  let l = lists.get(style);
  if (!l) lists.set(style, l = Object.keys({ ...HERO_SHAPES, ...armShapes(style) }).sort());
  return l;
}
/** All of those, as one text: two pages where it differs would show each other's moves as other ones. */
export const movesTold = () => ARM_STYLES.map((s) => movesFor(s).join()).join(';');

/** How the player is fishing, for the others: 0 not, 1 a line is out, 2 a fish is on it. */
export const rodNow = () => (!fishPose.cast ? 0 : fishPose.cast.phase === 'fight' ? 2 : 1);

const own: Acting & { of: Move | null } = { act: 0, acts: 0, actMs: 0, of: null };
/** This player's own, now. */
export function ownActing(): Acting {
  const { me, kit } = playerFight, m = playerFight.ready && kit ? me.move : null;
  if (m !== own.of || (m && me.ms < own.actMs - 1 && !me.back)) { own.of = m; own.acts = (own.acts + 1) & 255; own.act = m && kit ? movesFor(kit.style).indexOf(m.id.slice(m.id.indexOf('.') + 1)) + 1 : 0; }
  own.actMs = m ? me.ms : 0;
  return own;
}

/** `lit`: whether there is room for its light. */
type Hear = (l: Landed, lit: boolean) => void;
const told = new Set<Hear>();
/** What a friend's blade meets, for whoever draws and sounds it. */
export const onFriendBlow = (f: Hear) => { told.add(f); return () => { told.delete(f); }; };

/** Friends whose blows are seen and heard here as their blade lands, and until when. */
const seen = new Map<number, { f: Fighter; till: number }>();
/** Whether what friend `id` struck at `at` is within their blade's reach and shown so: then the hit itself shows nothing of its own. */
export function showsBlow(id: number | undefined, at: Vec3) {
  const s = id === undefined ? undefined : seen.get(id);
  return !!s && s.till > performance.now() && Math.hypot(s.f.x - at.x, s.f.z - at.z) < 4.5;
}
/** As far into a move as a packet can say (net/codec.ts): one still going after it goes on by itself. */
const TOLD_MS = 255 * 16;
/** Whoever struck them from too far to say who. */
const STRANGER = makeFighter('stranger', 1);

/** What their body is to show of it (net/ui/friendLife.ts): `n` is another for each new one, `ms` Infinity for on from where it is. */
export interface Shown { clip: string; ms: number; n: number; strikes: boolean }

/** What each answer of theirs was to. */
const ANSWERS = [['guardHit', 'guarded'], ['guardBreak', 'guardBroke'], ['parry', 'parried'], ['flinch', 'hit'], ['reel', 'hit'], ['knock', 'broke']] as const;

/** Seen and heard, and lit where its light of `r` metres has room. */
const lands = (l: Landed, r: number) => { const lit = !!mayFlash(l.blow.at, r); for (const h of told) h(l, lit); };

/** As deep as a blade goes before it is held (fight/fighter.ts). */
const BITE = 0.5;
export class FriendFight {
  readonly f;
  kit: Kit | null = null;
  private now: Move | null = null;
  private stepped = false;
  /** The air of the swing they are in has been heard. */
  private aired = true;
  private readonly shows;
  private n = -1;
  /** When the last few moves began. */
  private begun = [-Infinity, -Infinity, -Infinity, -Infinity];
  private readonly was: Stand = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly shown: Shown = { clip: '', ms: 0, n: 0, strikes: false };
  private readonly id: number;
  constructor(id: number) { this.id = id; this.f = makeFighter(`friend ${id}`, 0); this.shows = { f: this.f, till: 0 }; }

  /** At the end of a frame: whoever was not stepped in it, fallen, a beast, at the wheel or out of sight, leaves no light. */
  rest() {
    if (!this.stepped) { this.f.move = this.now = null; this.f.held = 0; }
    this.stepped = false;
  }

  /** One frame: they stand at `at` on their soles and face `yaw` (a body's own). `near`: close enough for what their blade meets to be seen; `size`: times their own. */
  step(r: Acting & { guard?: number }, at: Vec3, yaw: number, near: boolean, size = 1): Shown | null {
    const { f, kit, was, shown } = this, name = kit && r.act ? movesFor(kit.style)[r.act - 1] : undefined, m = name && kit ? kit.moves[name] ?? null : null;
    Object.assign(was, { x: f.x, y: f.y, z: f.z, yaw: f.yaw });
    f.x = at.x; f.y = at.y; f.z = at.z; f.yaw = yaw;
    f.guard.up = !!r.guard;
    this.stepped = true;
    // Grown as tall as a tree, their blade is not where a hero's is.
    const own = size < 1.1;
    near &&= own;
    if (near) { this.shows.till = performance.now() + 250; seen.set(this.id, this.shows); }
    if (!m) { f.move = this.now = null; f.held = 0; this.n = r.acts; return null; }
    // One met in the middle of a cut has cut already.
    // Nobody begins more than four in a second, second after second: a page that says so waits, for its blade's light would flicker.
    const now = performance.now(), fresh = r.acts !== this.n || this.now !== m;
    if (fresh && now - this.begun[0] < 1000) { f.move = this.now = null; f.held = 0; return null; }
    if (fresh) this.begun = [...this.begun.slice(1), now];
    const from = fresh ? Math.max(0, r.actMs - 100) : f.ms;
    if (fresh) {
      this.n = r.acts; this.now = m; this.aired = !m.live.length; begin(f, m, null); Object.assign(was, { x: at.x, y: at.y, z: at.z, yaw });
      const answer = r.actMs < 400 && near && ANSWERS.find(([k]) => name!.startsWith(k))?.[1];
      if (answer) this.struck(answer, at);
    }
    // Their clock runs back where the blade springs off what it met: further than a late packet ever takes it.
    const back = !fresh && from - r.actMs > 45;
    f.ms = Math.min(m.end, back ? r.actMs : Math.max(from, r.actMs));
    f.back = back ? 1 : 0;
    f.held = f.ms - from < 0.5 && !back ? 1 : 0; // held in what it cut: it sheds nothing
    if (near && !this.aired) {
      const { weight, from: begins } = airOf(m);
      if (f.ms >= begins) { this.aired = true; if (f.ms < m.live[0][1] && maySound()) fightLine.hear?.swing(kit!.style, weight, [at.x, at.y + 1, at.z]); }
    }
    if (near && !back) for (const [a, b] of m.live) {
      if (f.ms < a || from >= b) continue;
      for (const o of playerFight.foes.bodiesNear(at, 4.5)) {
        if (f.met.has(o.id)) continue;
        const hit = sweep(m.path, m.edge, Math.max(a, from), Math.min(b, f.ms), was, f, o.shape, o, 0.1, BITE);
        if (!hit) continue;
        f.met.add(o.id);
        if (!playerFight.foes.clearTo(o, at, hit.at)) continue; // a wall stands between
        const l: Landed = { blow: { ...m.blow, by: f.id, to: o.id, at: hit.at, dir: hit.dir, move: m.id }, answer: 'hit', by: f, to: o, hold: 0, reaction: null };
        lands(l, 0.25);
      }
    }
    if (!own) f.move = null;
    shown.clip = m.clip; shown.ms = r.actMs < TOLD_MS ? f.ms : Infinity; shown.n = r.acts; shown.strikes = m.live.length > 0;
    return shown;
  }
  /** What they do says that they were struck: by whoever is nearest, or from ahead. */
  private struck(answer: Landed['answer'], at: Vec3) {
    const { f } = this;
    let by: Fighter | null = null, least = 3.5;
    for (const o of playerFight.foes.bodiesNear(at, 3.5)) { const d = Math.hypot(o.x - at.x, o.z - at.z); if (d < least) { least = d; by = o; } }
    const x = by ? (at.x - by.x) / (least || 1) : -Math.sin(f.yaw), z = by ? (at.z - by.z) / (least || 1) : -Math.cos(f.yaw), side = f.met.size + this.n & 1 ? 0.7 : -0.7;
    const dir = { x: (x + z * side) * 0.8, y: -0.15, z: (z - x * side) * 0.8 }, where = { x: at.x - x * 0.34, y: at.y + 1.2, z: at.z - z * 0.34 };
    const l: Landed = { blow: { damage: 0, force: answer === 'broke' || answer === 'guardBroke' ? 4 : 3, poise: 0, kind: 'claw', by: by?.id ?? 'stranger', to: f.id, at: where, dir, move: 'claw' }, answer, by: by ?? STRANGER, to: f, hold: 0, reaction: null };
    lands(l, 1);
  }
}
