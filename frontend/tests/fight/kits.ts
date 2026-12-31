// kits.ts: every weapon's moves as they ship, sampled from the packs on the hero's own skeleton, and a husk's.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Group, Object3D } from 'three';
import { HERO_SHAPES, armShapes } from '../../src/fight/moves/shapes.ts';
import { movesOf } from '../../src/fight/recorded.ts';
import type { Move, Reaction } from '../../src/fight/types.ts';
import type { Style } from '../../src/game/weapons.ts';
import { joinMotion, readMotion } from '../../src/motion/pack.ts';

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
const hero = body('hero-warden'), shared = pack('hero');
const kit = (style: Style) => movesOf(style, { ...HERO_SHAPES, ...armShapes(style) }, hero.stand, hero.root, joinMotion(shared, pack(`hero-${style}`)), { bone: 'grip_R', shaft: hero.shaft });
export const STYLES: Style[] = ['sword', 'knives', 'spear', 'axe', 'great', 'hammer'];
export const KITS = Object.fromEntries(STYLES.map((s) => [s, kit(s)])) as Record<Style, Record<string, Move>>;
export const SWORD = KITS.sword;
const old = body('mob-husk');
const CLAW = [-0.1, 0.2] as const, least: Reaction = 'stagger';
const HUSK_SHAPES = {
  swipeR: { turn: 2.6, edge: CLAW, blow: { damage: 1, force: 3, poise: 30, kind: 'claw', push: 0.8, least } },
  slam: { turn: 1.8, edge: CLAW, next: 1500, out: 1800, blow: { damage: 2.2, force: 4, poise: 80, kind: 'blunt', push: 1.6, guard: 'heavy', least } },
  flinchF: {}, flinchB: {}, flinchL: {}, flinchR: {}, staggerF: {}, staggerB: {}, staggerL: {}, staggerR: {}, knockF: { clip: 'knockdown' }, rise: {}, daze: { clip: 'kneel', hold: 900 },
} as const;
export const HUSK = movesOf('husk', HUSK_SHAPES, old.stand, old.root, pack('mob-husk'), { bone: 'hand_R', shaft: [0, -1, 0] }) as Record<string, Move>;
