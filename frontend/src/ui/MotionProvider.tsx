import { useLayoutEffect, type ReactNode } from 'react';
import { LazyMotion, MotionConfig, domAnimation } from 'framer-motion';
import { useGameStore } from '../store/useGameStore';

// The one place that chooses what framer-motion brings. The game draws `m`, never `motion`, which carries dragging and layout too; `strict` throws where
// one slips in, and scripts/ci/bundle-budget.mjs reads the build for it. Not loaded later: until it came, everything would stand at its first frame.
// Reduced Motion, the device's own until the player says otherwise (App.tsx), stills all that moves here, and `data-calm` what the styles move.
export function MotionProvider({ children }: { children: ReactNode }) {
  const calm = useGameStore((s) => s.reducedMotion);
  useLayoutEffect(() => { document.documentElement.toggleAttribute('data-calm', calm); }, [calm]);
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion={calm ? 'always' : 'never'}>{children}</MotionConfig>
    </LazyMotion>
  );
}
