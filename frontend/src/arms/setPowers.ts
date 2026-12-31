// setPowers.ts: what the suits off the lords of the dark (game/sets.ts) do while enough of one is worn: who strikes a Cinderhorn burns, and what dies burning bursts; a dodge in
// the last moment calls a wolf to the Duskpelt; who is parried by the Palebone freezes, and winter breaks out of them when they are near their end. relicPowers.ts starts them.
import type { Mob } from '../ecs/entity.ts';
import type { Point, Place } from '../types/place.ts';
import { alliesQuery, ecs } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { awakeIn, type SetId } from '../game/sets.ts';
import { worldNow } from '../game/worldClock.ts';
import { me } from '../net/players.ts';
import { eye } from '../powers/eye.ts';
import { heightOf } from '../powers/bodies.ts';
import { inOpen, lightUp, nearest, world } from '../powers/deeds.ts';
import { later, middle, show } from '../powers/stage.ts';
import { burning } from '../powers/states.ts';
import { sound } from '../powers/weight.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { raiseFallen } from '../world/squadPersistence.ts';

/** Whoever struck stands this near where the blow came from. */
const STRUCK_M = 1.6;
/** What bursts off one that dies burning: how far, and what share of a blow. */
const BURST = Object.freeze({ m: 3.6, share: 0.9, ms: 130 });
/** The wolf stays so long, no more of them at once, and none so soon after the last. */
const WOLF = Object.freeze({ ms: 14000, most: 2, apart: 5000 });
/** Winter comes under this share of health, this far, and again only after so long. */
const WINTER = Object.freeze({ under: 0.35, m: 8, again: 40000 });
let wolfAt = -Infinity, winterAt = -Infinity;

const awake = (id: SetId) => awakeIn(useGameStore.getState().equipment, id);
const place = (p: Place | null): Point | null => (!p ? null : 'x' in p ? { x: p.x, y: 'y' in p ? (p as Point).y : me().y, z: p.z } : { x: p[0], y: p[1], z: p[2] });
const striker = (from: Point | null) => (from ? nearest(from, STRUCK_M)[0] ?? null : null);

function burstsAsItDies(e: Mob) {
  const at = middle(e, heightOf(e)), from = { ...at };
  later(BURST.ms, () => {
    show('ring', 'fire', { x: from.x, y: from.y - 0.7, z: from.z }, 520, BURST.m); show('burst', 'fire', from, 560, BURST.m);
    sound('ignite', from, 0.8, 34);
    for (const o of inOpen(from, BURST.m)) { world.hurt(o, world.blow('player') * BURST.share, { el: 'fire', by: 'player', force: 2, from }); lightUp(o, 'fire'); }
  });
}
function callsAWolf() {
  const now = worldNow(), p = me();
  if (now - wolfAt < WOLF.apart || alliesQuery.entities.filter((a) => a.riseFor && a.type === 'duskhound').length >= WOLF.most) return;
  const side = Math.random() < 0.5 ? 1 : -1, x = p.x - eye.dir.x * 1.6 + eye.dir.z * 1.5 * side, z = p.z - eye.dir.z * 1.6 - eye.dir.x * 1.5 * side;
  const body = raiseFallen('duskhound', { x, y: p.y, z }, now + WOLF.ms);
  if (!body) return;
  wolfAt = now;
  show('burst', 'void', { x, y: p.y, z }, 420, 1.8); show('ring', 'void', { x, y: p.y - 0.8, z }, 520, 2.2);
  sound('aggroGrowl:duskhound', body.position, 0.9, 40);
  later(WOLF.ms + 300, () => { if (alliesQuery.has(body)) { show('burst', 'void', body.position, 420, 1.4); ecs.remove(body); } });
}
function winterBreaksOut() {
  const p = me(), low = { x: p.x, y: p.y - 0.8, z: p.z };
  winterAt = worldNow();
  show('ring', 'frost', low, 760, WINTER.m); show('shards', 'frost', { x: p.x, y: p.y, z: p.z }, 900, WINTER.m * 0.7); show('burst', 'frost', p, 480, 3);
  sound('freeze', p, 0.7, 50); sound('freezeShatter', p, 0.7, 50);
  useGameStore.getState().triggerCameraShake?.(0.5);
  for (const e of inOpen(p, WINTER.m)) lightUp(e, 'frost', 'player', 3);
}

/** After the lords' gifts are up (lordGifts.ts), whose answers these are laid over. Returns how to end it. */
export function startSetPowers() {
  const was = GameMethods.gifts;
  wolfAt = winterAt = -Infinity;
  if (was) {
    GameMethods.gifts = {
      ...was,
      bears(wound, source, from) {
        const left = was.bears(wound, source, from);
        if (left > 0) {
          if (awake('cinder')) { const e = striker(place(from)); if (e && !burning(e, worldNow())) lightUp(e, 'fire'); }
          const s = useGameStore.getState(), health = s.playerHealth - left;
          if (awake('pale') > 1 && health > 0 && health < s.maxHealth * WINTER.under && worldNow() - winterAt > WINTER.again) winterBreaksOut();
        }
        return left;
      },
      parried(from) {
        was.parried(from);
        if (awake('pale')) { const e = striker(from && { x: from.x, y: me().y, z: from.z }); if (e) lightUp(e, 'frost', 'player', 2); }
      },
    };
  }
  const offs = [
    on(EVENTS.verbUsed, (verb) => { if (verb === 'perfectDodge' && awake('dusk') > 1) callsAWolf(); }),
    on(EVENTS.mobKill, (_type, _at, source, e) => { if (e && source === 'player' && !e.passive && awake('cinder') > 1 && burning(e, worldNow())) burstsAsItDies(e); }),
  ];
  return () => { for (const off of offs) off(); };
}
