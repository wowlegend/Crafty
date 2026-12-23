// askDevice.ts — sets the quality tier this device plays at (deviceTier.ts), once a visit. The first visit asks the card
// while the world's code is still on its way, so the scene is built once, at the tier it will be played at.
import { useGameStore } from '../store/useGameStore';
import { isCaptureMode } from '../devtest/captureMode';
import { openingTier, measureDevice, type Tier } from './deviceTier.ts';
import { WEBGPU, rendererChosen } from './rendererBackend.js';

/** How long the scene waits for the card's answer before it goes on with the guess, ms. */
const WAIT_MS = 600;

const store = useGameStore as unknown as { getState(): { titleCovering: boolean, isSpawnChunkLoaded: boolean }; setState(s: object): void };

/** On a touch screen the view distance is pinned to the tier play starts at: a step in play must not stream the world again
 *  there (tierGovernor.js renderDistanceFor). */
function open(tier: Tier, measured: boolean) {
  const touch = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  store.setState({ qualityTier: tier, qualityCeiling: measured ? tier : 'high', renderDistancePin: touch ? tier : null });
}

let asked: Promise<void> | null = null;

/** Opens on what is known now, and resolves once the card has answered or the wait is over. Safe to call again. */
export function askDevice(): Promise<void> {
  if (asked) return asked;
  const { tier, measured } = openingTier();
  open(tier, measured);
  if (isCaptureMode()) return (asked = Promise.resolve());
  const answer = rendererChosen.then(async () => {
    if (!WEBGPU) return;
    const { gpuSpeed } = await import('./deviceTest.ts');
    const held = await measureDevice(gpuSpeed, navigator.gpu);
    if (!held) return;
    const { titleCovering, isSpawnChunkLoaded } = store.getState();
    if (titleCovering || !isSpawnChunkLoaded) open(held, true);
    else store.setState({ qualityCeiling: held }); // already playing: the governor climbs to it, and the next visit opens on it
  });
  return (asked = Promise.race([answer, new Promise<void>((done) => { setTimeout(done, WAIT_MS); })]));
}
