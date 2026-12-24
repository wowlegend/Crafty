// The Riser rune through the player's own fight and the powers as they run: from the blow on the ground to the slam that ends it.
import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { damageBy } from '../../src/arms/bladeBooks.ts';
import type { Mob } from '../../src/ecs/entity.ts';
import { ecs } from '../../src/ecs/world.ts';
import type { Kit } from '../../src/fight/heroKit.ts';
import { playerFight as f } from '../../src/fight/playerFight.ts';
import { GameMethods } from '../../src/GameMethods.ts';
import { applyGravity } from '../../src/game/locomotion.ts';
import { stepSlides } from '../../src/game/mobSlide.ts';
import { mobEntity } from '../../src/game/mobTypes.ts';
import { deeds } from '../../src/game/playerDeeds.ts';
import type { Style } from '../../src/game/weapons.ts';
import { tickWorldClock } from '../../src/game/worldClock.ts';
import { stepBodies } from '../../src/powers/bodies.ts';
import { build, wear } from '../../src/powers/build.ts';
import { world } from '../../src/powers/deeds.ts';
import * as moments from '../../src/powers/moments.ts';
import { air } from '../../src/powers/runes/steel.ts';
import { clearStage, runDue } from '../../src/powers/stage.ts';
import { useGameStore } from '../../src/store/useGameStore.tsx';
import { KITS, STYLES } from './kits.ts';

it('Riser: a heavy throws one up and the hero with them, light blows go on up there, and a heavy comes down as the slam', () => {
  const NAMED: Record<Style, string> = { sword: 'Militia Sword', knives: 'Twin Knives', spear: 'Hunting Spear', axe: 'Wood Axe', great: 'Gravecleaver', hammer: "Mason's Maul" };
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout'] });
  const was = useGameStore.getState(), eye = new PerspectiveCamera(), at = { x: 0, y: 0, z: 0 }, dt = 1 / 60;
  eye.rotation.y = Math.PI; eye.updateMatrixWorld();
  const body = { current: { translation: () => ({ x: at.x, y: at.y + 0.9, z: at.z }) } };
  for (const style of STYLES.filter((s) => s !== 'axe')) { // whose heavy is a throw, and its flight's own to land
    const e = ecs.add(mobEntity('zombie', 77, new Vector3(0, 0.5, 1.4))) as Mob, hits: string[] = [];
    let vy = 0;
    GameMethods.damageMob = ((_id: number, _n: number, _kind: string, by: string) => { hits.push(by === 'player-blade' ? f.me.move!.clip : by); return e; }) as never;
    GameMethods.powers = { ...moments, body: () => null, unleashed() {} } as never;
    GameMethods.loft = (v) => { vy = v; };
    useGameStore.setState({ playerRigidBodyRef: body, getMobFloor: () => 0, getMobGroundLevel: () => 0, gameCamera: eye, equipment: { ...was.equipment, weapon: NAMED[style] } } as never);
    build.worn = {}; wear('steel', 'heavy');
    Object.assign(at, { x: 0, y: 0, z: 0 });
    f.kit = { style, moves: KITS[style] } as unknown as Kit;
    f.books = damageBy(body as never, (_way, reach) => reach);
    f.afoot(false); f.afoot(true); f.behind = true;
    const until = (done: () => boolean) => {
      for (let i = 0; i < 180 && !done(); i++) {
        vi.advanceTimersByTime(dt * 1000); tickWorldClock();
        f.rises = vy;
        const o = f.step(dt, at, 0, 0, 0, 0);
        at.x += o.x; at.z += o.z; at.y = Math.max(0, at.y + vy * dt);
        deeds.grounded = f.grounded = at.y <= 0;
        vy = f.grounded ? 0 : f.drop ? -19 : applyGravity(vy, moments.floats() ? 0.42 : 1, dt);
        moments.stepMoments(dt); stepBodies(dt, world); runDue(); stepSlides([e], dt);
      }
      return done();
    };
    f.hand.press('heavy');
    expect([style, until(() => at.y > 2)]).toEqual([style, true]);
    expect(Math.hypot(e.position.x - at.x, e.position.z - at.z), `${style}: it hangs over the hero`).toBeLessThan(2.5);
    expect(e.position.y).toBeGreaterThan(2);
    f.hand.press('light');
    expect([style, until(() => hits.length > 1), hits]).toEqual([style, true, ['charged', 'light1']]);
    f.hand.press('heavy');
    expect([style, until(() => air.slam), until(() => at.y === 0 && !air.on), hits[2]]).toEqual([style, true, true, 'player']);
    ecs.remove(e); moments.clearMoments(); f.afoot(false);
  }
  build.worn = {}; f.kit = f.books = null; f.behind = false; deeds.grounded = true; f.grounded = true;
  useGameStore.setState(was, true); clearStage(); vi.useRealTimers();
  delete GameMethods.damageMob; delete GameMethods.powers; delete GameMethods.loft;
});
