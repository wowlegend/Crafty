// card.ts: how long the graphics chip works on one frame, and on which part of it. No browser says it: Safari has no clock on
// the chip. So a few frames are written with nothing sent, then sent at once, and the time runs from there until the browser
// says that the chip is done; the same for twice as many, and what the second lot took more is what those frames cost, the
// trip there and back left out. scripts/perf/card.mjs times the Mac runner's card the same way.
//
// It is the chip at its fastest. In play it slows itself down when it has time over, so a frame takes it longer there.
import type { RootState } from '@react-three/fiber';
import type { Object3D } from 'three';
import type { Frames } from './frames.ts';

interface Gpu { _nodes: { nodeFrame: { update(): void } }; backend: { isWebGPUBackend?: boolean; device: GPUDevice } }

/** The parts of the picture, by the names their objects go by in the scene, or by the pass that draws them. */
export const PARTS = {
  shadows: null,
  light: ['ambient', 'shafts', 'glow'],
  clouds: ['clouds'],
  land: /^(land|far-(land|field|horizon).*)$/,
  grass: /^(grass-|meadow|sward|cover)/,
  trees: /^(forest|trees|far-trees)/,
  water: /^(water|depths)/,
  buildings: /^(village|surface-|landmark-|ship-)/,
  creatures: /^mob/,
} as const satisfies Record<string, null | readonly string[] | RegExp>;
export type Part = keyof typeof PARTS;

const middle = (list: readonly number[]) => list.toSorted((a, b) => a - b)[list.length >> 1];

/** What takes the parts whose passes go by a name off, where they are drawn (render/nodePostFx.tsx, render/skyDriver.ts). */
const passes = () => (window.__craftyPasses ??= new Set<string>()) as Set<string>;

/** Takes a part off the picture; gives back what puts it on again. A layer nobody draws, since the game writes `visible` itself. */
function without(scene: Object3D, part: Part | 'all'): () => void {
  const undo: (() => void)[] = [];
  const hide = (o: Object3D) => { if (o.isLight) return; const { mask } = o.layers; o.layers.mask = 0; undo.push(() => { o.layers.mask = mask; }); };
  const how = part === 'all' ? /./ : PARTS[part];
  if (how === null) {
    scene.traverse((o) => {
      const { shadow } = o as Object3D & { shadow?: object };
      if (!o.isLight || !shadow) return;
      const was = Object.getOwnPropertyDescriptor(shadow, 'needsUpdate')!;
      Object.defineProperty(shadow, 'needsUpdate', { configurable: true, get: () => false, set: () => {} });
      undo.push(() => { Object.defineProperty(shadow, 'needsUpdate', was); });
    });
  } else if (how instanceof RegExp) scene.traverse((o) => { if (part === 'all' ? o.isMesh || 'isPoints' in o || 'isSprite' in o : how.test(o.name)) o.traverse(hide); });
  else for (const pass of how) { passes().add(pass); undo.push(() => { passes().delete(pass); }); }
  return () => { for (const f of undo) f(); };
}

export type Card = NonNullable<ReturnType<typeof openCard>>;

/** The chip that draws `root`, or null where only WebGL draws: there is nothing to ask there. */
export function openCard(root: RootState, frames: Frames) {
  const gl = root.gl as unknown as Gpu;
  if (!gl.backend?.isWebGPUBackend) return null;
  const { queue } = gl.backend.device;
  /** `n` frames written, then sent and waited for. */
  const lot = async (n: number) => {
    const sent: GPUCommandBuffer[] = [], { submit } = queue; // render/uniformArena.ts has put its own there
    queue.submit = (list) => { sent.push(...list); };
    let script: number;
    try { script = frames.step(n, (at) => { gl._nodes.nodeFrame.update(); root.advance(at); }); } finally { queue.submit = submit; }
    if (sent.length < n) throw new Error('no frame was written');
    const from = frames.clock();
    submit.call(queue, sent);
    await queue.onSubmittedWorkDone();
    return { card: frames.clock() - from, script };
  };
  const submitNothing = () => { queue.submit([gl.backend.device.createCommandEncoder().finish()]); };
  const breathe = () => new Promise((done) => { setTimeout(done, 20); });
  /** The game held still while the chip is asked. */
  const alone = async <T>(ask: () => Promise<T>) => { frames.hold(); try { await queue.onSubmittedWorkDone(); return await ask(); } finally { frames.go(); } };

  return {
    /** One frame where the player stands and looks: what it keeps the chip and the script busy for, ms. */
    frame: (rounds = 4) => alone(async () => {
      const few: number[] = [], many: number[] = [], script: number[] = [];
      let n = 3;
      if ((await lot(n)).card < 20) n = 6; // a page's clock may count in whole milliseconds
      for (let i = 0; i < rounds; i++) {
        few.push((await lot(n)).card);
        const twice = await lot(n * 2);
        many.push(twice.card); script.push(twice.script);
        await breathe();
      }
      return { card: Math.max(0, (Math.min(...many) - Math.min(...few)) / n), script: Math.min(...script) };
    }),
    /** What a frame gains without each part, dearest first, and what is left of it with nothing in the world drawn. */
    parts: (rounds = 3) => alone(async () => {
      const trips: number[] = [];
      for (let i = 0; i < 5; i++) { const from = frames.clock(); submitNothing(); await queue.onSubmittedWorkDone(); trips.push(frames.clock() - from); }
      const n = 6, trip = middle(trips), costs: { part: Part | 'finish'; ms: number }[] = [];
      for (const part of [...Object.keys(PARTS) as Part[], 'all' as const]) {
        const gains: number[] = [], rest: number[] = [];
        for (let i = 0; i < rounds; i++) {
          const on = await lot(n), put = without(root.scene, part);
          let off;
          try { off = await lot(n); } finally { put(); }
          gains.push((on.card - off.card) / n); rest.push(Math.max(0, off.card - trip) / n);
          await breathe();
        }
        costs.push(part === 'all' ? { part: 'finish', ms: Math.min(...rest) } : { part, ms: middle(gains) });
      }
      return costs.toSorted((a, b) => b.ms - a.ms);
    }),
  };
}
