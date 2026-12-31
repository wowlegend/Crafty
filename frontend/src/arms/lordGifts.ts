// lordGifts.ts: what the gifts of the lords of the dark (game/relics.ts LORD_GIFTS) do while one is worn: the Night Lamp and the Dry Gullet are
// counted where damage is (glassDealt), and the rest is here. arms/relicPowers.ts starts and steps them with the other relics.
import type { GameState } from '../store/gameState.ts';
import type { Flat, Place } from '../types/place.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { GameMethods } from '../GameMethods.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { GULLET_MOST, gullet, wornPower } from '../game/relics.ts';
import { hazards } from '../game/mobHazards.ts';
import { worldNow } from '../game/worldClock.ts';
import { isHostile } from '../combat/targeting.ts';
import { playerBlow } from '../combat/damage.js';
import { litLights } from '../game/lights.ts';
import { inHand } from '../powers/caster.ts';
import { me } from '../net/players.ts';
import { eye } from '../powers/eye.ts';
import { heightOf } from '../powers/bodies.ts';
import { flights, patches, show } from '../powers/stage.ts';
import { raiseFallen } from '../world/squadPersistence.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { reached, strikeLater } from './armsWorld.ts';

/** What hurts by burning (store damagePlayer's source). */
const FIRE = new Set(['fire', 'lob', 'rift', 'Burning Lava AOE', 'Shadow Dragon Fire']);
/** How near the Hearth, and any other light, warms the Unburnt Coal, metres. */
const HEARTH_WARMS_M = 7, LIGHT_WARMS_M = 3.5;
/** When each of the Borrowed Lamps burns again, world; the view reads it (night/lords/gear.tsx). */
export const lampsAt: number[] = [0, 0, 0];
let kills = 0, warmed = 0, checked = 0, warm = false;

const at = (p: Place): Flat => ('x' in p ? p : { x: p[0], z: p[2] });
/** Throws the element last cast, at `share` of the player's blow, from beside them at whoever is before them. */
function throwSpell(share: number, to?: Flat | null) {
  const p = me(), el = inHand(), from = { x: p.x, y: p.y - 0.25, z: p.z };
  let dx = eye.dir.x, dy = eye.dir.y, dz = eye.dir.z;
  const near = [...reached(p.x, p.y, p.z, 14, 5)].filter((e) => isHostile(e));
  const foe = to ? near.sort((a, b) => Math.hypot(a.position.x - to.x, a.position.z - to.z) - Math.hypot(b.position.x - to.x, b.position.z - to.z))[0]
    : near.filter((e) => (e.position.x - p.x) * dx + (e.position.z - p.z) * dz > 0).sort((a, b) => Math.hypot(a.position.x - p.x, a.position.z - p.z) - Math.hypot(b.position.x - p.x, b.position.z - p.z))[0];
  if (foe) { dx = foe.position.x - from.x; dy = foe.position.y + heightOf(foe) * 0.5 - from.y; dz = foe.position.z - from.z; }
  const d = Math.hypot(dx, dy, dz) || 1;
  flights.push({ kind: 'ball', el, ...from, vx: (dx / d) * 26, vy: (dy / d) * 26, vz: (dz / d) * 26, born: worldNow(), life: 1100, r: 0.7, hit: new Set(), worth: share, by: 'player', size: 1.1 });
}

function reflects(s: GameState, n: number, to?: Flat | null) { const p = me(); throwSpell(n / 100, to); s.playSpatialSound?.('mirrorSings', [p.x, p.y, p.z], 1, 24); }

/** One kill in `n` gets up again, on the player's side. */
function sows(e: Parameters<typeof raiseFallen>[1], type: string, n: number) {
  if (++kills % n || alliesQuery.entities.filter((a) => a.riseFor).length >= 2) return;
  const until = worldNow() + 16000, body = raiseFallen(type, e, until);
  if (!body) return;
  show('ring', 'void', body.position, 620, 2.6); show('burst', 'void', { x: body.position.x, y: body.position.y + 0.5, z: body.position.z }, 420, 1.6);
  setTimeout(() => { if (alliesQuery.has(body)) { show('burst', 'void', body.position, 420, 1.4); ecs.remove(body); } }, 16500);
}

/** A heal by fire is shown once in a while, not at every flicker. */
const heals = (s: GameState, share: number) => s.healPlayer?.(Math.max(1, Math.round(s.maxHealth * share)));

export function startLordGifts() {
  GameMethods.gifts = {
    // Two and more can be worn at once: what heals and what takes the whole blow come first, and what is left goes through the others one by one.
    bears(wound, source, from) {
      const s = useGameStore.getState(), relights = wornPower(s, 'lamps'), face = wornPower(s, 'face');
      let left = wound;
      if (wornPower(s, 'coal')) {
        if (FIRE.has(source)) { s.healPlayer?.(wound); return 0; }
        left *= 1.2;
      }
      if (relights) {
        const now = worldNow(), i = lampsAt.findIndex((t) => t <= now);
        if (i >= 0) {
          lampsAt[i] = now + relights * 1000;
          const p = me();
          show('burst', 'void', { x: p.x, y: p.y, z: p.z }, 300, 1.5);
          s.playSpatialSound?.('lampOut', [p.x, p.y, p.z], 1.3, 20);
          return 0;
        }
        left *= 1.5;
      }
      if (face) {
        const p = me(), f = from ? at(from) : null, ahead = !f || (f.x - p.x) * eye.dir.x + (f.z - p.z) * eye.dir.z > -0.1;
        left *= ahead ? 1 - face / 100 : 1.5;
      }
      gullet.kills = 0;
      return left === wound ? wound : Math.max(1, Math.round(left));
    },
    catches() {
      const s = useGameStore.getState(), share = wornPower(s, 'second');
      const day = s.isDay ? s.nightCount : s.nightCount - 1; // from one dawn to the next
      if (!share || s.skinHeld === day) return false;
      const p = me();
      useGameStore.setState({ skinHeld: day, playerHealth: Math.max(1, Math.round(s.maxHealth * share / 100)) });
      show('ring', 'steel', { x: p.x, y: p.y - 0.8, z: p.z }, 700, 5); show('burst', 'steel', p, 420, 2.4);
      s.playSpatialSound?.('rune', [p.x, p.y, p.z], 0.6, 30);
      s.addNotification?.('gift.second', 'reward');
      return true;
    },
    parried(from) { const s = useGameStore.getState(), n = wornPower(s, 'shard'); if (n) reflects(s, n, from); },
  };
  const offs = [
    on(EVENTS.verbUsed, (verb) => {
      const s = useGameStore.getState();
      if (verb === 'heavy') { const n = wornPower(s, 'fingers'); if (n) throwSpell(n / 100); }
      if (verb === 'perfectDodge') { const n = wornPower(s, 'shard'); if (n) reflects(s, n); }
      if (verb === 'dodge') { const n = wornPower(s, 'claw'); if (n) bursts(s, n / 100); }
    }),
    on(EVENTS.mobKill, (type, _at, source, e) => {
      if ((source !== 'player' && source !== 'ally') || !e || e.passive) return;
      const s = useGameStore.getState(), n = wornPower(s, 'seed');
      if (source === 'player' && wornPower(s, 'gullet')) gullet.kills = Math.min(GULLET_MOST, gullet.kills + 1);
      if (n && source === 'player' && !e.missionBoss && !e.missionLamp && !e.elite) sows(e.position, type, n);
    }),
  ];
  return () => { for (const off of offs) off(); delete GameMethods.gifts; gullet.kills = 0; };
}
/** The ground they leave goes up, a moment after them. */
function bursts(s: GameState, share: number) {
  const p = me(), spot = { x: p.x, y: p.y - 0.9, z: p.z }, hurt = Math.round(playerBlow(s) * share);
  show('ring', 'dust', spot, 420, 3.2);
  s.playSpatialSound?.('underground', [p.x, p.y, p.z], 1.8, 20);
  for (const e of reached(p.x, p.y, p.z, 3.2, 3)) if (isHostile(e)) strikeLater(e.id, hurt, 240, 'physical', 'player-dot');
}

/** One frame, `dt` world seconds: the Unburnt Coal is warmed by any fire near. */
export function stepLordGifts(s: GameState, dt: number) {
  const n = s.isAlive ? wornPower(s, 'coal') : 0;
  if (!n || dt <= 0) return;
  if ((checked += dt) > 0.4) {
    checked = 0;
    const p = me(), by = (o: Flat, r: number) => Math.hypot(o.x - p.x, o.z - p.z) < r;
    warm = patches.some((q) => q.el === 'fire' && by(q, (q.r ?? 1) + 2)) || hazards.some((h) => h.kind === 'fire' && by(h, h.r + 1)) || litLights(s).some((l) => l.kind !== 'haven' && by(l, l.kind === 'hearth' ? HEARTH_WARMS_M : LIGHT_WARMS_M));
  }
  if (!warm) { warmed = 0; return; }
  if ((warmed += dt) >= 1) { warmed -= 1; if (s.playerHealth < s.maxHealth) heals(s, n / 100); }
}
