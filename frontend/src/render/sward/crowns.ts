// The trees near the eye whose leaves are drawn as leaves: render/TreeField.jsx tells their twigs and, each frame, which stand near; sward.ts draws them.
import type { Tree } from '../trees/forest.ts';
import { TREES, TREE_WORDS, TWIGS, TWIG_WORDS } from './leafShaders.ts';

/** Shapes whose twigs the card holds. */
const ROOM = 40 * TWIGS;
export const TWIG_ROOM = ROOM;
const shapes = new Map<string, { start: number; count: number }>();
const slots = new Map<Tree, number[]>(); // a great tree has more twigs than one place holds
const free = Array.from({ length: TREES }, (_, i) => TREES - 1 - i);
const data = new Float32Array(TREES * TREE_WORDS), whole = new Uint32Array(data.buffer);

/** `?grass=thick`: the meadow's own grass near the eye and leaves on the trees there (render/sward), until they are better than what they replace everywhere. */
export const thickGrass = () => new URLSearchParams(globalThis.location?.search ?? '').get('grass') === 'thick' || (globalThis as { __thickGrass?: boolean }).__thickGrass === true;

export const crowns = {
  /** Someone draws them (SwardView.tsx). */
  on: false,
  twigs: new Uint32Array(ROOM * TWIG_WORDS), told: 0, version: 0,
  data, count: 0,
  /** The twigs of a shape, once it has grown. */
  shape(name: string, twigs: Uint32Array | undefined) {
    if (!twigs || shapes.has(name)) return;
    const count = twigs.length / TWIG_WORDS;
    if (count === 0 || this.told + count > ROOM) return;
    this.twigs.set(twigs, this.told * TWIG_WORDS);
    shapes.set(name, { start: this.told, count });
    this.told += count; this.version += 1;
  },
  has: (shape: string) => shapes.has(shape),
  begin() { this.count = 0; },
  /** This frame `share` of this tree is drawn from near. False when there is no room for it. */
  add(tree: Tree, share: number) {
    const s = shapes.get(tree.shape);
    const parts = s ? Math.ceil(s.count / TWIGS) : 0;
    if (!s || this.count + parts > TREES) return false;
    let at = slots.get(tree);
    if (!at) {
      if (free.length < parts) return false;
      slots.set(tree, at = free.splice(-parts));
    }
    for (let part = 0; part < parts; part++) {
      const o = this.count++ * TREE_WORDS;
      for (let k = 0; k < 11; k++) data[o + k] = tree.data[k];
      data[o + 11] = share; whole[o + 12] = s.start + part * TWIGS; whole[o + 13] = Math.min(TWIGS, s.count - part * TWIGS); whole[o + 14] = at[part];
    }
    seen.add(tree);
    return true;
  },
  /** Gives back the places of trees that were not near this frame. */
  end() {
    for (const [tree, at] of slots) if (!seen.has(tree)) { slots.delete(tree); free.push(...at); }
    seen.clear();
  },
};
const seen = new Set<Tree>();
