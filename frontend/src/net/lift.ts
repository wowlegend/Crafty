// lift.ts: a friend who fell lies where they fell until they choose to rise at the fire, and whoever stands over them helps them up on
// the spot, with the talk verb (input/talk.ts). The leader says who is up; each browser stands its own player up (ui/hud/Over.tsx).
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { nameText } from './names.ts';
import { ownChild } from '../game/heroes.ts';
import { fallenBy, LIFT_M, mates, me } from './players.ts';
import { maySound } from './gentle.ts';
import { act, isNumber, onAct, worldHears } from './role.ts';
import type { PlayerId } from './messages.ts';

/** Both are seen where they were a moment ago. */
const LATE_M = 1.5;
/** From farther off than this nobody comes in time, so it is not said. */
const TOLD_M = 150;
/** One who was helped up is seen lying there a moment longer, and a second hand is no second help. */
const HELPED_MS = 1500;

/** A visit's part of it: `tick` tells this player of a friend who fell, once a fall. */
export function createLift() {
  let askedAt = -Infinity;
  const lying = new Set<PlayerId>(), helped = new Map<PlayerId, number>();
  const offs = [
    onAct('coop.lift', (a, by) => {
      const id = a?.id;
      if (!isNumber(id) || id === by.id) return;
      // The leader's own player may be the one who lies there, and is no friend of its own (mates).
      const own = me(), down = own.id === id ? own : mates().find((f) => f.id === id), up = by.id === own.id ? own : mates().find((f) => f.id === by.id);
      if (!down || down.alive || !up?.alive || Math.hypot(down.x - by.x, down.y - by.y, down.z - by.z) > LIFT_M + LATE_M) return;
      const t = performance.now();
      if (t - (helped.get(id) ?? -Infinity) < HELPED_MS) return;
      helped.set(id, t);
      emit(EVENTS.lifted, id, by.id);
    }),
    on(EVENTS.lifted, (id) => {
      const own = me(), p = own.id === id ? own : mates().find((f) => f.id === id), s = useGameStore.getState();
      if (!p || !maySound()) return;
      s.playSpatialSound?.('rune', [p.x, p.y - 1, p.z], 1.15, 40);
      s.triggerGPUSparks?.({ x: p.x, y: p.y - 0.9, z: p.z }, '#FFD98A', 26, 'arcane');
    }),
  ];
  return {
    tick() {
      if (!worldHears('coop.lift')) return;
      // A child lifts whoever she comes to, with no press.
      const self = me(), near = self.alive && ownChild() ? fallenBy(self) : null, t = performance.now();
      if (near && t - askedAt > HELPED_MS) { askedAt = t; act('coop.lift', { id: near.id }); }
      for (const f of mates()) {
        if (f.alive) { lying.delete(f.id); continue; }
        if (lying.has(f.id)) continue;
        lying.add(f.id);
        const own = me(), s = useGameStore.getState();
        if (own.alive && Math.hypot(f.x - own.x, f.z - own.z) < TOLD_M) s.addNotification?.('coop.down', 'warning', { vars: { name: nameText(f.name, s.locale) }, each: true });
      }
    },
    stop() { for (const off of offs) off(); lying.clear(); },
  };
}
