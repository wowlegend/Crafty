// The fight on the moves that ship: every weapon's recorded blows, sampled from the packs on the hero's own skeleton, against a husk's.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Group, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { joinMotion, readMotion } from '../../src/motion/pack.ts';
import type { Style } from '../../src/game/weapons.ts';
import { begin, fighterDelta, keepApart, makeFighter, person, stepFighter, type Fighter } from '../../src/fight/fighter.ts';
import { HERO_SHAPES, HUSK_SHAPES, armShapes, lightsOf } from '../../src/fight/moves/shapes.ts';
import { movesOf } from '../../src/fight/recorded.ts';
import { strike, type Landed, type Rules } from '../../src/fight/strike.ts';
import type { Move } from '../../src/fight/types.ts';

const read = (at: string) => { const b = readFileSync(new URL(`../../src/${at}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const pack = (name: string) => { const b = gunzipSync(new Uint8Array(read(`motion/packs/${name}.bin`))); return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
interface Doc { nodes: { name?: string; translation?: [number, number, number]; children?: number[] }[]; scenes: { extras?: { fists?: { R: { shaft: number[] } } } }[] }
/** The bones of a model as three would build them, standing on the ground, and which way what it holds points in its hand. */
function body(name: string) {
  const glb = read(`render/models/${name}.glb`), doc = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, new DataView(glb).getUint32(12, true)))) as Doc;
  const nodes = doc.nodes.map((n) => { const o = new Object3D(); o.name = n.name ?? ''; o.position.set(...(n.translation ?? [0, 0, 0])); return o; });
  doc.nodes.forEach((n, i) => n.children?.forEach((c) => nodes[i].add(nodes[c])));
  const root = new Object3D(), stand = new Group();
  for (const n of nodes) if (!n.parent) root.add(n);
  stand.add(root);
  root.position.y = -(root.getObjectByName('root')?.position.y ?? 0);
  return { root, stand, shaft: doc.scenes[0].extras?.fists?.R.shaft ?? [0, -1, 0] };
}
const hero = body('hero-a'), shared = pack('hero');
const kit = (style: Style) => movesOf(style, { ...HERO_SHAPES, ...armShapes(style) }, hero.stand, hero.root, joinMotion(shared, pack(`hero-${style}`)), { bone: 'grip_R', shaft: hero.shaft });
const STYLES: Style[] = ['sword', 'knives', 'spear', 'axe', 'great', 'hammer'];
const KITS = Object.fromEntries(STYLES.map((s) => [s, kit(s)])) as Record<Style, Record<string, Move>>, SWORD = KITS.sword;
const old = body('mob-husk'), HUSK = movesOf('husk', HUSK_SHAPES, old.stand, old.root, pack('mob-husk'), { bone: 'hand_R', shaft: [0, -1, 0] }) as Record<string, Move>;

const rules = (hp = 1e9): Rules => { let left = hp; return { poise: () => 60, hurt: (b) => { left -= b.damage; return left <= 0 ? 'killed' : null; } }; };
const pair = (gap: number) => ({
  me: makeFighter('me', 0, { shape: person(1.65, 0.5), answers: SWORD }),
  husk: makeFighter('husk', 1, { z: gap, yaw: Math.PI, shape: person(1.98, 0.66), mass: 1.15, answers: HUSK }),
});
/** Plays `seconds` of `by`'s move against `to`, at `fps`, and answers what landed and when. */
function play(by: Fighter, to: Fighter, seconds: number, { fps = 60, law = rules(), on = (_ms: number) => {} } = {}) {
  const landed: (Landed & { ms: number; off: number; then: string | undefined })[] = [], all = [by, to];
  for (let t = 0; t < seconds; t += 1 / fps) {
    on(t * 1000);
    for (const f of all) stepFighter(f, 1 / fps, all, (a, b, hit) => { const { ms } = hit, l = strike(a, b, a.move as Move, hit, law, {}, SWORD.parry); landed.push({ ...l, ms, off: Math.hypot(hit.at.x - b.x, hit.at.z - b.z), then: b.move?.id }); });
    keepApart(all, 1 / fps);
  }
  return landed;
}

describe('a blow', () => {
  it.each(STYLES)('of the %s lands on whoever stands in front, near or a lunge away, while its edge is live', (style) => {
    const names = [...Array.from({ length: lightsOf(style) }, (_, i) => `light${i + 1}`), 'heavy', 'charged', 'riposte', 'counter'];
    const missed: string[] = [];
    for (const id of names) for (const gap of [1.1, 1.7, 2.4]) {
      const { me, husk } = pair(gap), move = KITS[style][id];
      begin(me, move, husk);
      const [hit] = play(me, husk, 2);
      if (!hit || hit.ms < move.live[0][0] || hit.ms > move.live[move.live.length - 1][1] + 17 /* a graze is told as the edge goes dead */ || hit.off > 0.5) missed.push(`${id} at ${gap} m`);
    }
    expect(missed).toEqual([]);
  });

  it('lands at any frame rate', () => {
    for (const fps of [20, 60, 144]) {
      const { me, husk } = pair(1.7);
      begin(me, SWORD.light1, husk);
      expect(play(me, husk, 1.4, { fps }), `${fps} frames a second`).toHaveLength(1);
    }
  });

  it('meets nobody out of its reach, and each body once', () => {
    const far = pair(5);
    begin(far.me, SWORD.light1, null);
    expect(play(far.me, far.husk, 1)).toHaveLength(0);
    const { me, husk } = pair(1.5);
    begin(me, SWORD.light1, husk);
    expect(play(me, husk, 1)).toHaveLength(1);
  });

  it('holds only the two who meet', () => {
    const { me, husk } = pair(1.6), other = makeFighter('friend', 0, { x: 4 });
    begin(me, SWORD.light3, husk);
    for (let i = 0; i < 90 && !(husk.held > 0); i++) play(me, husk, 1 / 60);
    expect(me.held > 0 && husk.held > 0).toBe(true);
    expect(fighterDelta(me, 1 / 60)).toBeLessThan(0.002);
    expect(fighterDelta(other, 1 / 60)).toBeCloseTo(1 / 60);
  });

  it('drives the struck one away, the heavy further than the light', () => {
    const after = (id: string) => { const { me, husk } = pair(1.6); begin(me, SWORD[id], husk); play(me, husk, 1.6); return Math.hypot(husk.x, husk.z - 1.6); };
    expect(after('light1')).toBeGreaterThan(0.2);
    expect(after('heavy')).toBeGreaterThan(after('light1') + 0.4);
  });
});

describe('a defence', () => {
  const swung = (move: Move, prepare: (me: Fighter, ms: number) => void) => {
    const { me, husk } = pair(1.6);
    begin(husk, move, me);
    return { me, husk, landed: play(husk, me, 1.3, { on: (ms) => prepare(me, ms) }) };
  };
  const raise = (when: number) => (me: Fighter, ms: number) => { if (ms >= when && !me.guard.up && me.guard.since > 1e8) me.guard = { up: true, since: 0 }; };

  it('raised in time turns the blow away and throws the attacker open', () => {
    const { husk, landed } = swung(HUSK.swipeR, raise(520));
    expect(landed[0].answer).toBe('parried');
    expect(husk.reaction?.kind).toBe('reel');
    expect(landed[0].then).toBe('sword.parry');
  });
  it('raised early only stops it', () => { expect(swung(HUSK.swipeR, raise(100)).landed[0].answer).toBe('guarded'); });
  it('does not hold against a heavy blow', () => { expect(swung(HUSK.slam, raise(100)).landed[0].answer).toBe('guardBroke'); });
  it('a dodge as it falls leaves it nothing to hit', () => {
    const { landed } = swung(HUSK.slam, (me, ms) => { if (ms >= 850 && ms < 867) begin(me, SWORD.dodgeL); });
    expect(landed.every((l) => l.answer === 'dodged')).toBe(true);
  });
});

it('a killing blow says so', () => {
  const { me, husk } = pair(1.6);
  begin(me, SWORD.light1, husk);
  expect(play(me, husk, 0.5, { law: rules(0.5) })[0].answer).toBe('killed');
  expect(husk.dead).toBe(true);
});
