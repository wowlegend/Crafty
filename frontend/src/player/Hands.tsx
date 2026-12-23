// Hands.tsx: the hero's own hands, for whoever looks out of their eyes and holds what the new fight does not draw. A swing, a spell and a
// step along the hotbar redraw this and not the player.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FishingSlot } from '../fishing/FishingSlot.tsx';
import { ViewmodelLayer } from '../render/ViewmodelLayer.tsx';
import { lookbookHidesHands, subscribeLookbook } from '../render/lookbookState.ts';
import { StableMagicHands } from '../render/playerRender.tsx';
import { useGameStore } from '../store/useGameStore.tsx';
import { TravelSlot } from '../travel/TravelSlot.tsx';
import type { Attack, Self } from './self.ts';

export function Hands({ p: { hands } }: { p: Self }) {
  const selectedBlock = useGameStore((s) => s.selectedBlock);
  const [attack, setAttack] = useState<Attack>(null);
  // One timer for the pose: a new swing's replaces the last (the pose holds to the latest sweep's end).
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    hands.show = (next, ms) => {
      setAttack(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setAttack(null), ms);
    };
    return () => { hands.show = null; clearTimeout(timer.current); };
  }, [hands]);
  useLayoutEffect(() => { hands.attack = attack; }, [hands, attack]);

  // Away in a capture's picture and a lookbook's hero pose; an eye pose keeps them.
  const inCapture = useGameStore((s) => s.isCaptureMode);
  const posed = useSyncExternalStore(subscribeLookbook, lookbookHidesHands);
  // A worn form hides them rather than unmounting them: a remount compiles their programs again at the form's
  // end, a hitch of a second on a software GPU, just as the view comes back to the eye.
  const inForm = useGameStore((s) => s.beastFormActive);
  return (
    <ViewmodelLayer>
      {!inCapture && !posed && (
        <>
          <group ref={hands.group} visible={!inForm}>
            <StableMagicHands selectedBlock={selectedBlock} attackType={attack} attackStartTime={hands.start} />
          </group>
          <TravelSlot part="view" />
          <FishingSlot part="View" />
        </>
      )}
    </ViewmodelLayer>
  );
}

/** The swing's clock starts on the frame that first finds it. */
export function clockHands({ hands }: Self, now: number) {
  if (hands.attack === hands.seen) return;
  hands.seen = hands.attack;
  if (hands.attack !== null) hands.start.current = now;
}
