import { type ReactNode } from 'react';
import { LazyMotion, MotionConfig, domAnimation } from 'framer-motion';
import { useGameStore } from '../store/useGameStore';

// The one place that chooses what framer-motion brings. The game draws `m`, never `motion`, which carries dragging and layout too; `strict` throws where
// one slips in. It is the bars' (InPlay.tsx) and comes with them: the title moves by its styles alone (theme/firelight.css), and nothing outside the bars
// may draw `m`, which without this stands at its first frame. Reduced Motion stills all that moves here, and `data-calm` what the styles move (App.tsx).
export function MotionProvider({ children }: { children: ReactNode }) {
  const calm = useGameStore((s) => s.reducedMotion);
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion={calm ? 'always' : 'never'}>{children}</MotionConfig>
    </LazyMotion>
  );
}
