// lift.ts: a friend who fell lies where they fell until they choose to rise at the fire, and whoever stands over them helps them up on
// the spot, with the talk verb (input/talk.ts). The leader says who is up; each browser stands its own player up (ui/hud/Over.tsx).
import { EVENTS, emit, on } from '../game/eventBus.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { nameText } from './names.ts';
import { LIFT_M, mates, me } from './players.ts';
import { isNumber, onAct } from './role.ts';
import type { PlayerId } from './messages.ts';

/** Both are seen where they were a moment ago. */
const LATE_M = 1.5;
/** From farther off than this nobody comes in time, so it is not said. */
const TOLD_M = 150;

/** A visit's part of it: `tick` tells this player of a friend who fell, once a fall. */
export function createLift() {
  const lying = new Set<PlayerId>();
  const offs = [
    onAct('coop.lift', (a, by) => {
      const id = a?.id;
      if (!isNumber(id) || id === by.id) return;
      // The leader's own player may be the one who lies there, and is no friend of its own (mates).
      const own = me(), down = own.id === id ? own : mates().find((f) => f.id === id), up = by.id === own.id ? own : mates().find((f) => f.id === by.id);
      if (!down || down.alive || !up?.alive || Math.hypot(down.x - by.x, down.y - by.y, down.z - by.z) > LIFT_M + LATE_M) return;
      emit(EVENTS.lifted, id, by.id);
    }),
    on(EVENTS.lifted, (id) => {
      const own = me(), p = own.id === id ? own : mates().find((f) => f.id === id), s = useGameStore.getState();
      if (!p) return;
      s.playSpatialSound?.('rune', [p.x, p.y - 1, p.z], 1.15, 40);
      s.triggerGPUSparks?.({ x: p.x, y: p.y - 0.9, z: p.z }, '#FFD98A', 26, 'arcane');
    }),
  ];
  return {
    tick() {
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
