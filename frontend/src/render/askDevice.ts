// askDevice.ts — sets the quality tier this device plays at (deviceTier.ts), once a visit. The first visit asks the card
// while the world's code is still on its way, so the scene is built once, at the tier it will be played at.
import { useGameStore } from '../store/useGameStore.tsx';
import { cardKnown, openingShare, openingTier, measureDevice } from './deviceTier.ts';
import { cardFound } from './rendererBackend.ts';
import { keepWeak } from './small.ts';
import type { Tier } from './tierGovernor.ts';

/** How long the scene waits for the card's answer before it goes on with the guess, ms. */
const WAIT_MS = 600;
/** A page too busy for a sure answer, or that lost the test on its way, is asked again, as long as the scene is not there to be built twice. */
const TRIES = 4, REST_MS = 250;

/** On a touch screen the view distance is pinned to the tier play starts at: a step in play must not stream the world again
 *  there (tierGovernor.ts renderDistanceFor). */
function open(tier: Tier, measured: boolean) {
  if (measured) keepWeak(tier === 'low');
  const touch = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  useGameStore.getState().setQualityTier(tier); // not setState: a held tier (lookbookSeam.ts pinTier) swaps the setter
  useGameStore.setState({ qualityCeiling: measured ? tier : 'high', renderDistancePin: touch ? tier : null, pointsEased: openingShare(tier) });
}

async function again(ask: () => Promise<boolean>, left: number): Promise<void> {
  await new Promise((done) => { setTimeout(done, REST_MS); });
  if (!left || useGameStore.getState().gameCamera) return;
  if (!await ask()) await again(ask, left - 1);
}

/** The guess anew, before the scene is there: the last page of this tab was ended for all that it held, which was not known yet (net/dropped.ts). */
export function openLighter() { const { tier, measured } = openingTier(); open(tier, measured); }

let asked: Promise<void> | null = null;

/** Opens on what is known now, and resolves once the card has answered or the wait is over. Safe to call again. */
export function askDevice(): Promise<void> {
  if (asked) return asked;
  const { tier, measured } = openingTier();
  open(tier, measured);
  const answer = cardFound.then(async (card) => {
    if (!card) return;
    const ask = async () => {
      if (cardKnown()) return true;
      // The whole world waits for this answer, and it can do without: the guess is played.
      const held = await import('./deviceTest.ts').then(({ gpuSpeed }) => measureDevice(gpuSpeed, navigator.gpu)).catch(() => null);
      if (!held) return cardKnown();
      const { atTitle, worldDrawn } = useGameStore.getState();
      if (atTitle || !worldDrawn) open(held, true);
      else useGameStore.setState({ qualityCeiling: held }); // already playing: the next visit opens on it
      return true;
    };
    if (!await ask()) void again(ask, TRIES - 1); // the scene goes on meanwhile
  });
  return (asked = Promise.race([answer, new Promise<void>((done) => { setTimeout(done, WAIT_MS); })]));
}
