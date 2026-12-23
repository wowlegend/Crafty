import { m, useReducedMotion } from 'framer-motion';
import { useGameStore } from '../store/useGameStore';
import { lowHealthIntensity } from '../game/lowHealth';

/** The edge of the screen while health is critical (game/lowHealth.js): red, beating faster the nearer the end. */
export default function LowHealthVignette() {
  const still = useReducedMotion();
  const health = useGameStore((s) => s.playerHealth);
  const maxHealth = useGameStore((s) => s.maxHealth);
  const intensity = lowHealthIntensity(health, maxHealth);
  if (intensity <= 0) return null;
  const peak = 0.2 + 0.5 * intensity;
  return (
    <m.div data-testid="low-health" className="hud-edge"
      style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 37, background: 'radial-gradient(76% 76% at 50% 50%, transparent 58%, rgb(168 26 20 / 0.5) 86%, rgb(120 12 12 / 0.92))' }}
      animate={{ opacity: still ? peak * 0.8 : [peak * 0.55, peak, peak * 0.55] }}
      transition={still ? { duration: 0 } : { duration: 1.4 - 0.7 * intensity, repeat: Infinity, ease: 'easeInOut' }}
    />
  );
}
