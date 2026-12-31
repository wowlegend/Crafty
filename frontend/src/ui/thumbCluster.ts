// thumbCluster.ts: where the thumb's buttons stand: one rectangle each, for the glyph that is seen (TouchControlsSurface.tsx) and for the place a finger
// lands on (TouchControls.tsx).
import { FIGHT_PAD } from './touch/fightPad.ts';

const fromRight = (px: number) => `calc(env(safe-area-inset-right,0px) + ${px}px)`;

/** The right thumb's: the attack, the power, the hand (`use`), the dodge and the jump close round it, the rest outside those. */
export const THUMB_CLUSTER = Object.freeze({
  action: FIGHT_PAD.attack, cast: FIGHT_PAD.power, guard: FIGHT_PAD.guard, use: FIGHT_PAD.guard, dodge: FIGHT_PAD.dodge, jump: FIGHT_PAD.jump,
  awaken: FIGHT_PAD.awaken, drink: FIGHT_PAD.drink, hook: FIGHT_PAD.hook, bind: FIGHT_PAD.bind,
});

const TOP = 'max(env(safe-area-inset-top,0px), 12px)';
/** The buttons of the top right corner, out of the thumbs' way: the bag and the pause. */
export const TOP_CLUSTER = Object.freeze({
  pause: Object.freeze({ right: fromRight(12), top: TOP, width: 46, height: 46 }),
  bag: Object.freeze({ right: fromRight(68), top: TOP, width: 46, height: 46 }),
});
/** The fight's view: under the pause on a phone held sideways (beside the map where the screen is too low for that:
 *  theme/hud.css --view-*), and under the map wherever the map is under the pause (theme/hud.css .minimap). */
const VIEW = Object.freeze({
  short: Object.freeze({ right: `calc(env(safe-area-inset-right,0px) + var(--view-x, 12px))`, top: `calc(${TOP} + var(--view-y, 56px))`, width: 46, height: 46 }),
  phone: Object.freeze({ right: fromRight(26), top: 'calc(env(safe-area-inset-top,0px) + 154px)', width: 46, height: 46 }),
  tall: Object.freeze({ right: fromRight(60), top: 'calc(max(env(safe-area-inset-top,0px), 16px) + 206px)', width: 46, height: 46 }),
});
export const viewButtonAt = (mode: string) => VIEW[mode as keyof typeof VIEW] ?? VIEW.tall;
