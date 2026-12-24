// felling.ts: a tree on its way down. It tips about its cut the way it was driven, slow and then all at once, strikes the ground
// where the ground is, rocks once and lies; then its crown goes to leaves and its trunk to logs, which come to whoever felled it.
// What it looks like is the forest's own tree (treePainter.ts `one`), over the stump the forest already draws. The wood is
// paid as the last blow lands (world/chop.ts): nothing here can lose it.
import * as THREE from 'three';
import { CUT } from '../../world/treeCut.ts';
import { TREE_KINDS } from '../../world/treeKinds.ts';
import { LOG_LENGTH } from './cutTree.ts';
import { makeTree, type Tree } from './forest.ts';
import type { Grown } from './treeGeometry.ts';
import type { FelledTree } from '../../world/landMessages.ts';
import type { Point } from '../../types/place.ts';

/** What a fall asks of the game around it. Any of it may be missing. */
export interface Around {
  ground(x: number, z: number): number | null;
  /** The trunk gives, at the last blow. */
  crack(at: Point, big: number): void;
  /** It strikes along the line from `a` to `b`. */
  land(a: Point, b: Point, big: number, colour: string, mine: boolean): void;
  /** Its crown is leaves in the air, at `at`, over `wide` metres. */
  shed(at: Point, wide: number, colour: string): void;
  /** Where the logs go, or null for nobody. */
  taker(): Point | null;
  taken(at: Point): void;
}

/** How hard it goes: a rod of its height would take four seconds, which is a wait. */
const PULL = 2.6, START = 0.05, SPEED = 0.12;
/** Seconds it lies whole; that its crown takes to go to leaves; that its logs lie apart; and that each is on its way. */
const LIES = 0.55, GOES = 0.7, LOGS_LIE = 1, FLIES = 0.5;
const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _back = new THREE.Matrix4();

/** A mesh whose tree can be drawn in part (treePainter.ts `one`). */
type Fading = THREE.Mesh & { share?(share: number): void };
interface Log { mesh: THREE.Mesh; from: THREE.Vector3; turn: THREE.Quaternion; at: number }
interface Fall {
  tree: Tree; colour: string; dir: [number, number]; mine: boolean; big: number;
  /** The hinge at the cut, and where the butt comes to rest. */
  hinge: THREE.Vector3; rests: THREE.Vector3;
  end: number; angle: number; speed: number; still: number;
  mesh: Fading | null; logs: Log[] | null; waited: number; struck: number; done: number; shed: number;
}

/** What a grown tree sheds: the middle colour of its leaves, or of its bark when it has none. */
function leafColour({ look }: Grown) {
  const c = [0, 0, 0];
  let n = 0;
  for (const leaf of [true, false]) {
    for (let i = 0; i < look.length && !(n && !leaf); i += 16 * 7) if (look[i + 13] > 127 === leaf) { n += 1; for (let k = 0; k < 3; k++) c[k] += (look[i + 4 + k] / 255) ** 2; }
  }
  return `#${new THREE.Color(c[0] / n, c[1] / n, c[2] / n).multiplyScalar(1.25).getHexString()}`;
}

export function createFelling({ grownOf, one, add, remove, around }: {
  /** A piece of a felled tree, or null while it grows. */
  grownOf(shape: string): Grown | null | undefined;
  one(grown: Grown, tree: Pick<Tree, 'data'>): THREE.Mesh | null;
  add(mesh: THREE.Mesh): void; remove(mesh: THREE.Mesh): void;
  around: Around;
}) {
  const falls: Fall[] = [];
  const partOf = (tree: Tree, part: string) => tree.shape.replace(/^(\w+-\d+).*$/, `$1-${part}`);

  /** The pieces a tree of this shape falls into, grown before they are wanted. */
  const ready = (tree: Tree) => { for (const part of ['stump', 'top', 'log']) grownOf(partOf(tree, part)); };

  /** Its materials are the whole forest's and stay, so the card lets go of it and of its shadow only when they themselves say so. */
  function letGo(mesh: THREE.Mesh) { remove(mesh); mesh.geometry.dispose(); mesh.traverse((o) => { if (o.isMesh) (o as THREE.Mesh).dispose(); }); }

  function drop(f: Fall) {
    for (const mesh of [f.mesh, ...(f.logs ?? []).map((l) => l.mesh)]) if (mesh) letGo(mesh);
    f.mesh = null; f.logs = null;
    falls.splice(falls.indexOf(f), 1);
  }

  /** The angle at which the trunk, butt at `from`, first meets the ground along its way: past level where the land falls away. */
  function restingAngle(from: THREE.Vector3, [dx, dz]: [number, number], tall: number, girth: number) {
    let least = 1.95;
    for (let s = 1.4; s < tall * 0.8; s += 0.8) {
      const g = around.ground(from.x + dx * s, from.z + dz * s);
      if (g === null) continue;
      const thick = girth * (1 - s / tall) + (s > tall * 0.45 ? 0.5 : 0); // the crown's own limbs hold it off
      least = Math.min(least, Math.acos(THREE.MathUtils.clamp((g + thick - from.y) / s, -0.9, 0.95)));
    }
    return least;
  }

  function toLogs(f: Fall) {
    const { tree, dir, rests, end } = f, grown = grownOf(partOf(tree, 'log'));
    const kind = tree.kind, length = LOG_LENGTH(CUT[kind][1]) * tree.scale, along = new THREE.Vector3(dir[0] * Math.sin(end), Math.cos(end), dir[1] * Math.sin(end));
    f.logs = [];
    if (!grown) return;
    const n = Math.min(kind === 'great' ? 6 : 4, Math.max(1, Math.floor((tree.tall * 0.5) / (length + 0.25))));
    for (let i = 0; i < n; i++) {
      // Each length of the trunk is a little thinner than the one before it.
      const scale = tree.scale * (1 - i * 0.12), data = [...tree.data];
      data[0] = data[1] = data[2] = data[6] = data[7] = 0; data[3] = scale;
      const mesh = one(grown, { data });
      if (!mesh) return;
      const from = new THREE.Vector3().copy(rests).addScaledVector(along, 0.1 + i * (length + 0.22));
      mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.name = 'felled-log';
      add(mesh);
      f.logs.push({ mesh, from, turn: new THREE.Quaternion().setFromUnitVectors(UP, along), at: i * 0.07 });
    }
  }

  return {
    get count() { return falls.length; },
    ready,
    /** A tree that stood is down, driven along (dx, dz). */
    fell({ x, y, z, kind, seed, source }: Pick<FelledTree, 'x' | 'y' | 'z' | 'kind' | 'seed' | 'source'>, dx: number, dz: number) {
      const tree = makeTree(x, y, z, kind, seed);
      if (!tree) return;
      const l = Math.hypot(dx, dz) || 1, dir: [number, number] = [dx / l, dz / l], [height, radius] = CUT[TREE_KINDS[kind]], girth = radius * tree.scale;
      const hinge = new THREE.Vector3(x + dir[0] * girth * 0.7, y + height * tree.scale, z + dir[1] * girth * 0.7);
      // The butt kicks off the stump and comes down before it.
      const rests = new THREE.Vector3(hinge.x + dir[0] * (girth + 0.25), 0, hinge.z + dir[1] * (girth + 0.25));
      rests.y = Math.min(hinge.y, (around.ground(rests.x, rests.z) ?? y) + girth * 0.9);
      const big = Math.min(2.5, tree.tall / 10);
      falls.push({ tree, colour: '#5f8a3a', dir, mine: source === 'player', big, hinge, rests, end: restingAngle(rests, dir, tree.tall, girth), angle: START, speed: SPEED, still: 0, mesh: null, logs: null, waited: 0, struck: 0, done: 0, shed: 0 });
      around.crack({ x, y: hinge.y, z }, big);
      ready(tree); // a friend's fell, or one of a dug-out tree, had no blow before it
      if (falls.length > 6) drop(falls[0]);
    },
    /** One frame of `dt` seconds. True while something moves that throws a shadow. */
    step(dt: number) {
      const step = Math.min(dt, 0.05);
      let moved = false;
      for (let i = falls.length - 1; i >= 0 && dt > 0; i--) {
        const f = falls[i];
        if (!f.mesh && !f.logs) {
          const grown = grownOf(partOf(f.tree, 'top')), mesh = grown ? one(grown, f.tree) : null;
          if (!mesh) { if ((f.waited += dt) > 3) drop(f); continue; } // its shape never came: its stump says it all
          mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.name = 'felled-tree';
          add(f.mesh = mesh);
          f.colour = leafColour(grown!);
        }
        if (f.mesh) {
          const was = f.angle;
          if (f.still === 0) {
            moved = true;
            f.speed += Math.sin(Math.max(f.angle, START)) * (PULL * 14.7 / f.tree.tall) * step;
            f.angle += f.speed * step;
            if (f.angle >= f.end && f.speed > 0) {
              f.angle = f.end;
              if (was < f.end && f.struck === 0) {
                const top = _p.set(f.dir[0] * Math.sin(f.end), Math.cos(f.end), f.dir[1] * Math.sin(f.end)).multiplyScalar(f.tree.tall * 0.75).add(f.rests);
                around.land(f.rests, { x: top.x, y: top.y, z: top.z }, f.big, f.colour, f.mine);
              }
              f.struck += 1;
              f.speed *= -0.16;
              if (f.struck > 3 || Math.abs(f.speed) < 0.05) f.still = 1e-6;
            }
          } else f.still += dt;
          // It leaves its hinge for the ground over the second half of its way.
          const k = THREE.MathUtils.smoothstep(f.angle, f.end * 0.55, f.end), at = _p.copy(f.hinge).lerp(f.rests, k);
          _q.setFromAxisAngle(_s.set(f.dir[1], 0, -f.dir[0]), f.angle);
          f.mesh.matrix.makeRotationFromQuaternion(_q).setPosition(at).multiply(_back.makeTranslation(-f.hinge.x, -f.hinge.y, -f.hinge.z));
          f.mesh.matrixWorldNeedsUpdate = true;
          if (f.still <= LIES) continue;
          // The crown goes to leaves from the tip down, and the trunk to logs under it.
          if (!f.logs) toLogs(f);
          moved = true;
          const gone = (f.still - LIES) / GOES;
          while (f.shed <= gone * 4 && f.shed < 4) {
            const s = f.tree.tall * (0.86 - f.shed * 0.14);
            around.shed({ x: f.rests.x + f.dir[0] * Math.sin(f.end) * s, y: f.rests.y + Math.cos(f.end) * s, z: f.rests.z + f.dir[1] * Math.sin(f.end) * s }, f.tree.wide, f.colour);
            f.shed += 1;
          }
          f.mesh.share?.(1 - gone);
          if (gone >= 1 || !f.mesh.share) { letGo(f.mesh); f.mesh = null; }
        }
        f.done += dt;
        const to = f.mine ? around.taker() : null;
        let left = 0;
        for (const log of f.logs ?? []) {
          const t = (f.done - LOGS_LIE - log.at) / FLIES;
          if (t >= 1) { if (log.mesh.visible) { log.mesh.visible = false; moved = true; if (to) around.taken(to); } continue; }
          left += 1;
          moved ||= t > 0 || f.done < 0.35;
          const k = Math.max(0, t), e = k * k * (3 - 2 * k), hop = Math.max(0, Math.sin(Math.min(1, f.done / 0.3) * Math.PI)) * 0.12;
          _p.copy(log.from); _p.y += hop;
          if (to) { _p.lerp(_s.set(to.x, to.y, to.z), e); _p.y += Math.sin(k * Math.PI) * 1.1; }
          log.mesh.matrix.compose(_p, _q.setFromAxisAngle(UP, to ? k * 5 : 0).multiply(log.turn), _s.setScalar(to ? 1 - 0.8 * e : 1 - e));
          log.mesh.matrixWorldNeedsUpdate = true;
        }
        if (left === 0) drop(f);
      }
      return moved;
    },
    dispose() { for (const f of [...falls]) drop(f); },
  };
}
