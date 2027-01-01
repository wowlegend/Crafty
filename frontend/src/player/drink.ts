// drink.ts: the player drinks (game/flasks.ts): a moment's slow walk, and then the health. Nothing they do themselves stops it: when a blow or a roll did,
// two players of three pressed the key in the middle of a fight, got nothing and were told nothing (24 Dec 2026). Knocked off their feet they drink when they are
// up again: a flask that was put away unsaid read as an empty one (1 Jan 2027).
import { lightsNow, stepsFrom } from './fires.ts';
import { drinkNow, FLASK, POTION } from '../game/flasks.ts';
import { worldNow } from '../game/worldClock.ts';
import { isCalm } from '../game/vitality.ts';
import { getStance } from '../game/combatStance.ts';
import { playerFight } from '../fight/playerFight.ts';
import { keyName } from '../input/pad.ts';
import { me } from '../net/players.ts';
import { show } from '../powers/stage.ts';
import { notifyDenied } from '../store/denyToast.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Self } from './self.ts';

/** How long after they are on their feet again the flask is at their lips, ms. */
const RISEN_MS = 250;
let until = 0, struckAt: number | null = null;
let nextLook = 0, filledAt = -Infinity, knows = false;

/** The key, the button or the pad. */
export function drink() {
  const s = useGameStore.getState(), now = worldNow();
  if (!s.isAlive || until > now) return;
  if (s.beastFormActive) { notifyDenied('beast-drink'); return; }
  const d = drinkNow(s);
  if (!d.from) { notifyDenied(d.why === 'full' ? 'not-hurt' : d.why === 'dry' ? 'dry-flask' : 'no-flask'); return; }
  until = now + FLASK.ms;
  knows = true;
  struckAt = s.lastHurtAt;
  const p = me();
  s.playSpatialSound?.('splash', [p.x, p.y, p.z], 2.1, 12);
  useGameStore.setState({ drinkingUntil: until });
}
const stop = () => { until = 0; useGameStore.setState({ drinkingUntil: 0 }); };
/** How much of their pace they keep: all of it but in a drink. */
export const drinkWalk = () => (until > 0 ? FLASK.walk : 1);

/** One frame. */
export function stepDrink(p: Self) {
  const now = worldNow();
  if (until > 0) {
    const s = useGameStore.getState(), { me: hero } = playerFight;
    if (!s.isAlive || s.beastFormActive) { stop(); return; }
    if (s.lastHurtAt !== struckAt && hero.reaction && hero.reaction.kind !== 'flinch') { until = Math.max(until, now + RISEN_MS); if (s.drinkingUntil !== until) useGameStore.setState({ drinkingUntil: until }); }
    if (now >= until) {
      const d = drinkNow(s);
      stop();
      if (!d.from) return;
      if (d.from === 'flask') useGameStore.setState({ flasks: s.flasks - 1 }); else s.removeFromInventory(POTION);
      s.healPlayer(d.heals);
      const at = me();
      show('ring', 'fire', { x: at.x, y: at.y - 0.85, z: at.z }, 520, 1.7);
      show('motes', 'fire', { x: at.x, y: at.y - 0.2, z: at.z }, 700, 1.2);
      s.playSpatialSound?.('ignite', [at.x, at.y, at.z], 1.5, 14);
    }
  }
  if (!p.spawn.placed.current || useGameStore.getState().resumeSpawn) return; // held over the village till the land is there: no load fills them at its fire
  if (now < nextLook && nextLook - now < 2000) return;
  nextLook = now + 600;
  const s = useGameStore.getState();
  // Said once, to somebody badly hurt who has not drunk since the page opened.
  if (!knows && s.isAlive && s.flasks > 0 && s.playerHealth < s.maxHealth * 0.35 && !s.beastFormActive) { knows = true; s.addNotification?.('flask.low', 'warning', { vars: { how: keyName('Z') } }); }
  if (!s.isAlive || s.flasks >= FLASK.most || !isCalm(getStance(), s.lastHurtAt, now)) return;
  const siege = !!s.siege && !s.isDay;
  if (siege && now - filledAt < FLASK.siegeMs) return;
  const at = me();
  if (stepsFrom(at, lightsNow(s)) > FLASK.fireM) return;
  filledAt = now;
  useGameStore.setState({ flasks: siege ? s.flasks + 1 : FLASK.most });
  s.playSpatialSound?.('splash', [at.x, at.y, at.z], 1.5, 14);
  show('motes', 'fire', { x: at.x, y: at.y - 0.4, z: at.z }, 900, 1.4);
  s.addNotification?.('flask.filled', 'success');
}
