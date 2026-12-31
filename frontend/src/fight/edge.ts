// edge.ts: the hero's own edge, from the moment it comes live until it is through: whom it will meet, what it grazes of the world, what runs on past
// the blade when a spear is at its longest or a hammer in the ground, and the end of whoever a last blow was begun on.
import { GameMethods } from '../GameMethods.ts';
import { fightLine } from '../audio/fightLine.ts';
import { bladeDue, bladeThrough } from '../game/mobSlide.ts';
import { worldNow } from '../game/worldClock.ts';
import type { Style } from '../game/weapons.ts';
import { furthest } from './contact.ts';
import { FLIGHT, SENDS } from './cutInAir.ts';
import { hold, inView, stepFighter, type Fighter } from './fighter.ts';
import type { Foes } from './foes.ts';
import type { Hero, Runs } from './hero.ts';
import type { OurBlows } from './ourBlows.ts';
import { scrape, type Feel, type Stuff } from './scrape.ts';
import type { Move } from './types.ts';

/** How fast it goes, metres a second: whoever stands further off is struck later. */
const RUNS_ON = { line: 34, ring: 17 } as const;
/** What was held for sends a cut on ahead of the blade, which strikes whom it reaches (cutInAir.ts draws it). */
const sent = (held: 2 | 3, style: Style): Runs | null => {
  const big = SENDS[style], share = held === 3 ? 0.5 : 0.35;
  return big ? { ring: false, far: FLIGHT[held].far, wide: FLIGHT[held].wide * big * 2.2, share, toss: 0.4, pace: 14, blade: true } : null;
};
interface Front extends Runs { m: Move; x: number; y: number; z: number; way: { x: number; z: number }; gone: number; met: Set<Fighter['id']>; /** The blade's own reach, metres, while it is still coming round. */ reach: number }

export class Edge {
  private readonly hero: Hero;
  private readonly foes: Foes;
  private readonly ours: OurBlows;
  /** What the blade meets of the world is asked here, and what it met is told: once a swing. */
  feel: Feel | null = null;
  grazed: ((s: Stuff, m: Move) => void) | null = null;
  /** This swing's edge has come live, and has grazed something. */
  private swung = false;
  private scraped = false;
  /** How high the hero stood as the blow was begun: a leap's falls from there. */
  private from = 0;
  /** The blow whose edge is live. */
  private cut: Move | null = null;
  /** When this move's blow runs on past its blade, ms; nothing where it does not. And what does. */
  private runsAt = Infinity;
  private front: Front | null = null;
  constructor(hero: Hero, foes: Foes, ours: OurBlows) { this.hero = hero; this.foes = foes; this.ours = ours; }

  /** Something runs on past the blade, or is about to: that goes further than anyone is fought. */
  get reaches() { return !!this.front || this.runsAt < Infinity; }
  /** A new blow has begun. */
  fresh() { this.swung = this.scraped = false; this.from = this.hero.me.y; }
  /** Let go of in the middle of it. */
  stops() {
    this.front = null; this.runsAt = Infinity;
    if (!this.cut) return;
    this.cut = null; bladeThrough(worldNow()); this.hero.books?.over();
  }

  /** Before the body goes on by `dt` at `slow` of its pace: what reaches past the blade goes first, as the edge comes live, so a hammer's quake has struck whom
   *  the hammer then meets. */
  comes(m: Move, dt: number, slow: number) {
    const { hero, foes } = this, { me, books } = hero;
    if (this.swung || !m.live.length || me.held >= dt * 1000 || me.ms + dt * 1400 * slow < m.live[0][0]) return;
    this.swung = true;
    GameMethods.strikeChest?.(me.x, me.z, me.yaw);
    GameMethods.strikeCrates?.(me.x, me.z, me.yaw);
    if (m.held) hero.shake.unleash(m.held);
    this.foresee(m);
    if (m.clip === 'fall' && hero.grounded) this.ours.quake(m, this.from - me.y);
    books?.over();
    this.cut = m;
    this.runsAt = Infinity;
    if (books?.swung(m)) {
      for (const f of foes.near) me.met.add(f.id);
      bladeThrough(worldNow());
      if (m.held) GameMethods.powers?.unleashed(m.held, me, { x: Math.sin(me.yaw), z: Math.cos(me.yaw) });
    }
    else if (m.held) this.runsAt = furthest(m, hero.style === 'hammer');
  }
  /** After it: `m` is the move it was at, `wasMs` how far into it. */
  goes(m: Move | null, wasMs: number, dt: number) {
    const { me, books } = this.hero;
    if (m && m === me.move) this.scrapes(m, wasMs);
    // Rolled out of, it runs on no further: what the hero is about now is not that blow.
    if (me.move !== this.cut) this.runsAt = Infinity; else if (m && me.ms >= this.runsAt) this.runOn(m);
    if (this.front) this.runFront(this.front, dt);
    this.finishes();
    if (!this.cut || me.move === this.cut && me.ms <= this.cut.live[this.cut.live.length - 1][1]) return;
    bladeThrough(worldNow());
    if (!this.front) { this.cut = null; books?.over(); }
  }

  /** What it meets of the world on its way, once a swing, and before anybody. */
  private scrapes(m: Move, wasMs: number) {
    const { me, shake } = this.hero;
    if (!this.feel || this.scraped || me.back || me.met.size || me.ms <= wasMs || m.clip === 'finish') return;
    const met = scrape(m, wasMs, me.ms, me, this.feel);
    if (!met) return;
    this.scraped = true;
    // It catches there a moment, unless there is someone to strike beyond.
    if (!me.target) hold(me, met.of === 'earth' ? 30 : 55, 0.12);
    shake.land(inView(me.yaw, { x: -met.out.x, y: 0.1, z: -met.out.z }), Math.min(3, m.blow.force) * 0.55);
    this.grazed?.(met, m);
  }

  /** Whoever a last blow was begun on is ended by it, wherever they sank to meanwhile. */
  private finishes() {
    const { me } = this.hero, { move: f, target: w } = me;
    if (f?.clip !== 'finish' || !w || w.dead || me.met.has(w.id) || me.ms < f.live[f.live.length - 1][1]) return;
    me.met.add(w.id);
    const far = Math.hypot(w.x - me.x, w.z - me.z) || 1;
    this.ours.landed(me, w, { ms: me.ms, at: { x: w.x, y: w.y + w.shape[0].b[1], z: w.z }, dir: { x: ((w.x - me.x) / far) * 0.8, y: -0.6, z: ((w.z - me.z) / far) * 0.8 }, part: 'body' });
  }

  /** Whom the blade is about to meet, as everyone stands now: what else this blow throws them by, its quake, a gust or a crescent, waits for that. */
  private foresee(m: Move) {
    const { foes } = this, { me } = this.hero, last = m.live[m.live.length - 1][1], within = foes.near.filter((f) => Math.hypot(f.x - me.x, f.z - me.z) < 5);
    const f: Fighter = { ...me, met: new Set(), slide: { x: 0, z: 0 }, guard: { ...me.guard }, reaction: null, held: 0 };
    while (within.length && f.move === m && f.ms < last) stepFighter(f, 1 / 60, within, (_, who) => { const k = foes.all.get(who.id as number); if (k) bladeDue(k.e); });
  }

  /** The blade is as far out as it goes, or in the ground: what is left of the blow runs on without it. */
  private runOn(m: Move) {
    const { me, books, shake, style } = this.hero, to = me.yaw + (m.leads ?? 0), way = { x: Math.sin(to), z: Math.cos(to) };
    const [, , y, z, , , dz] = m.path.reduce((a, k) => (Math.abs(k[0] - this.runsAt) < Math.abs(a[0] - this.runsAt) ? k : a));
    this.runsAt = Infinity;
    if (m.held) GameMethods.powers?.unleashed(m.held, me, way);
    const out = Math.max(0.6, z + dz * m.edge[1]), at = { x: me.x + way.x * out, y: me.y, z: me.z + way.z * out };
    const runs = books?.runs?.(m, { ...at, y: me.y + y }, way, me.y) ?? (m.held && m.held > 1 ? sent(m.held as 2 | 3, style) : null);
    if (!runs) return;
    if (runs.ring) { fightLine.hear?.fall(5, [at.x, at.y, at.z]); shake.quake(1.5); }
    this.front = { ...runs, m, ...at, way, gone: 0, met: new Set(me.met), reach: runs.blade ? Math.max(...m.path.map((k) => Math.hypot(k[1], k[3]) + m.edge[1])) : 0 };
  }

  private runFront(r: Front, dt: number) {
    const { me } = this.hero, { held } = me, own = me.move === r.m, reach = own && me.ms <= r.m.live[r.m.live.length - 1][1] ? r.reach : 0;
    if (own) for (const id of me.met) r.met.add(id);
    r.gone += (r.pace ?? RUNS_ON[r.ring ? 'ring' : 'line']) * dt;
    for (const f of this.foes.near) {
      if (f.dead || f.side === me.side || r.met.has(f.id) || me.met.has(f.id) || Math.abs(f.y - r.y) > 1.7 || Math.hypot(f.x - me.x, f.z - me.z) - f.shape[0].r < reach) continue;
      const dx = f.x - r.x, dz = f.z - r.z, on = r.ring ? Math.hypot(dx, dz) : dx * r.way.x + dz * r.way.z, off = r.ring ? 0 : Math.abs(dx * r.way.z - dz * r.way.x), wide = f.shape[0].r;
      if (on - wide > Math.min(r.gone, r.far) || on < -0.6 || off - wide > r.wide / 2) continue;
      r.met.add(f.id);
      if (own) me.met.add(f.id); // the blade that is still coming round does not strike them again
      const d = Math.hypot(dx, dz) || 1, w = r.ring ? { x: dx / d, z: dz / d } : r.way, up = r.ring ? 0.45 : 0.12, h = f.y + f.shape[0].b[1];
      const hit = { ms: me.ms, at: { x: f.x - w.x * wide, y: h, z: f.z - w.z * wide }, dir: { x: w.x * (1 - up * up), y: up, z: w.z * (1 - up * up) }, part: 'body' as const };
      this.ours.landed(me, f, hit, { ...r.m, blow: { ...r.m.blow, damage: r.m.blow.damage * r.share, force: 4, kind: r.ring ? 'blunt' : r.m.blow.kind } }, r.toss);
    }
    me.held = held; // the blade is not in these: the hand goes on
    if (r.gone >= r.far) this.front = null;
  }
}
