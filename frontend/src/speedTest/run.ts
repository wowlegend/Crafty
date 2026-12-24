// run.ts: the test from the first step to the last.
import { _roots, type RootState } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore.tsx';
import { glInfo } from '../render/glDiagnostics.ts';
import { gpuSpeed } from '../render/deviceTest.ts';
import { pixelBudgetDpr } from '../render/pixelBudget.ts';
import { openCard, type Card, type Whole } from './card.ts';
import { deviceOf } from './device.ts';
import type { Frames } from './frames.ts';
import { openingOf, sceneOf, type SceneId, type SpeedResult } from './result.ts';
import { home, keepUp, PLAY, settled } from './scenes.ts';
import type { Tier } from '../render/tierGovernor.ts';

export type Step = SceneId | 'parts' | 'tiers';
export const STEPS: readonly Step[] = ['walk', 'fight', 'night', 'parts', 'again', 'tiers'];

const store = useGameStore.getState;
/** The picture settings, cheapest first. */
const TIER = { low: 0, med: 1, high: 2 };
/** Seconds: a scene plays this long before it is timed, and is timed this long. */
const LEAD = 2.5, TIMED = 12;
/** Right after Start a page gets ready what it draws for the first time. That is timed too, and told apart from steady play. */
const OPENING = 15;

export class Left extends Error {}

/** The game's own root: the one whose camera the player looks through. */
function stage() {
  const cam = store().gameCamera;
  for (const { store: root } of _roots.values()) if (root.getState().camera === cam) return root;
  throw new Error('the scene is not there');
}

/** How fast the script runs: rounds of a fixed task a millisecond, about a tenth of a second long. */
function scriptSpeed(clock: () => number) {
  const kept = new Float64Array(512);
  const rounds = (ms: number) => {
    const from = clock();
    let n = 0, x = 0.5;
    do { for (let i = 0; i < 20000; i++) { x = Math.sin(x * 1.7 + i) * 0.5 + 0.5; kept[i & 511] += x; } n += 1; } while (clock() - from < ms);
    return n / (clock() - from);
  };
  rounds(40); // compiled, and the chip awake
  return rounds(80);
}

/** The step a clock counts in: the smallest it was seen to take. */
function clockStep(clock: () => number) {
  let least = Infinity;
  for (let seen = 0, last = clock(), i = 0; seen < 12 && i < 3e6; i++) { const now = clock(); if (now > last) { least = Math.min(least, now - last); last = now; seen += 1; } }
  return Math.round(least * 1000) / 1000;
}

const today = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

export interface Asked { quick: boolean; left: AbortSignal; at(step: Step): void; keep(result: SpeedResult): void }

/** Plays and times the lot. The world is built and in play when this is called. */
export async function run(frames: Frames, { quick, left, at, keep }: Asked): Promise<SpeedResult> {
  const wait = (s: number) => new Promise<void>((done, stop) => {
    left.throwIfAborted();
    const timer = setTimeout(() => { left.removeEventListener('abort', off); done(); }, s * 1000);
    const off = () => { clearTimeout(timer); stop(left.reason); };
    left.addEventListener('abort', off, { once: true });
  });
  const root = stage(), three = (): RootState => root.getState();
  let card = openCard(three(), frames, left);
  const unfollow = frames.follow(three(), root), fed = keepUp();
  const tier = store().qualityTier as Tier;
  /** One picture setting from the first scene to the last, and the pace players have. */
  const pin = () => useGameStore.setState({ qualityTier: tier, frameCap: 60 });
  useGameStore.setState({ setQualityTier: () => {}, pictureHeld: true, pointsEased: 1 });
  pin();

  const chips = async () => {
    frames.hold();
    try { return { card: card && await gpuSpeed(navigator.gpu, frames.clock).catch(() => null), script: scriptSpeed(frames.clock) }; } finally { frames.go(); }
  };
  const began = frames.clock();
  const { innerWidth: w, innerHeight: h, devicePixelRatio: dpr } = window;
  const drawn = () => {
    const gl = glInfo(), budget = pixelBudgetDpr({ tier, devicePixelRatio: dpr, cssWidth: w, cssHeight: h });
    return { api: gl?.renderer ?? '?', canvas: (gl?.canvas ?? [0, 0]) as [number, number], shaded: card ? [Math.round(w * budget), Math.round(h * budget)] as const : null };
  };
  const result: SpeedResult = {
    at: today(), build: document.querySelector<HTMLMetaElement>('meta[name=build]')?.content.slice(0, 8) ?? 'none', device: deviceOf({ userAgent: navigator.userAgent, touchPoints: navigator.maxTouchPoints }),
    screen: [w, h, dpr], ...drawn(), tier, beat: null, cap: 60, clock: clockStep(frames.clock), opening: null, scenes: [], parts: [], whole: null, noCard: null, tiers: [], lost: [], chips: [], sends: null, minutes: 0,
  };
  const wrote = () => { result.minutes = (frames.clock() - began) / 60000; result.sends = card?.sends() ?? null; keep(result); };

  /** Asks the chip. One that can't be asked on this device ends no test: the rest is still worth having, and the text says why. */
  const asked = async (ask: (c: Card) => Promise<void>) => {
    if (!card) return;
    const before = result.lost.length;
    try { await ask(card); } catch (e) {
      left.throwIfAborted();
      await wait(0.3); // a loss is heard of a moment later, and is another matter
      if (result.lost.length > before) throw e;
      result.noCard = String(e instanceof Error ? e.message : e).slice(0, 120);
      card = null;
    }
  };

  const steps: Record<Step, () => Promise<void>> = {
    walk: () => scene('walk'), fight: () => scene('fight'), night: () => scene('night'), again: () => scene('again'),
    async parts() {
      home();
      await wait(1.5);
      await asked(async (c) => { Object.assign(result, await c.parts(quick ? 1 : 3)); });
    },
    async tiers() {
      result.chips[1] = await chips(); // before the settings that this device was not meant to draw
      wrote();
      home();
      for (const other of Object.keys(TIER) as Tier[]) {
        if (!card || result.tiers.some((t) => t.tier === other)) continue;
        now = other;
        useGameStore.setState({ qualityTier: other, renderDistancePin: null });
        await wait(1);
        await settled();
        left.throwIfAborted();
        await asked(async (c) => { const { card: ms } = await c.frame(3); if (ms !== null) result.tiers.push({ tier: other, card: ms }); });
        wrote();
      }
    },
  };
  const scene = async (id: SceneId) => {
    const end = await PLAY[id]();
    try {
      await wait(quick ? 0.5 : LEAD);
      frames.start();
      await wait(quick ? 2 : TIMED);
      for (let more = 0; frames.seen() < 8 && more < 40; more++) await wait(0.5); // a machine with no card draws one or two a second
      const seen = frames.stop(), put = (alone: Whole | null) => { const s = sceneOf(id, seen, alone); result.scenes = [...result.scenes.filter((x) => x.id !== id), ...(s ? [s] : [])]; wrote(); };
      put(null); // told before the chip is asked, in case the page does not live through that
      await asked(async (c) => put(await c.frame(quick ? 2 : 4)));
    } finally { frames.stop(); end(); }
  };

  /** What is going on, for a loss to be told by. */
  let now: Step | Tier = 'walk';
  const unwatch = useGameStore.subscribe((s, was) => { if (s.isWebGLContextLost && !was.isWebGLContextLost) result.lost.push(now); });
  /** The game gets lost graphics back by itself (game/contextRecovery.ts); page.tsx stops the test when it could not. */
  const back = async () => { for (let i = 0; store().isWebGLContextLost && i < 100; i++) await wait(0.2); };

  try {
    at('walk');
    frames.start();
    const stop = await PLAY.walk();
    await wait(quick ? 1 : OPENING);
    result.opening = openingOf(frames.stop());
    stop();
    await back();
    await settled(quick ? 500 : 2500);
    home();
    await wait(quick ? 0.5 : 1.5);
    result.beat = Math.round(1000 / (await frames.beat(700) ?? NaN)) || null;
    result.chips.push(await chips());
    for (const step of STEPS) {
      if (quick && step === 'tiers') continue;
      at(step);
      // Played again when the graphics went in the middle of it.
      for (let turn = 0; turn < 2; turn++) {
        const before = result.lost.length;
        now = step;
        try { await steps[step](); } catch (e) { left.throwIfAborted(); await wait(0.3); if (result.lost.length === before) throw e; }
        if (result.lost.length === before) break;
        if (step === 'tiers' && now in TIER) { result.tiers.push({ tier: now as Tier, card: null }); turn = 1; } // and nothing dearer
        pin();
        await back();
      }
      wrote();
    }
    if (quick) { result.chips.push(await chips()); wrote(); }
    return result;
  } finally { fed(); unfollow(); unwatch(); pin(); }
}
