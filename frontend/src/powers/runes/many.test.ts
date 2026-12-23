import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { alliesQuery, ecs } from '../../ecs/world.ts';
import { bound } from '../../game/allegiance.ts';
import { mobEntity } from '../../game/mobTypes.ts';
import { rosterOf } from '../../game/squadRoster.ts';
import { tickWorldClock } from '../../game/worldClock.ts';
import { clearStage, runDue } from '../stage.ts';
import { many } from './many.ts';

const pass = (seconds: number) => { for (let t = 0; t < seconds; t += 0.05) { vi.advanceTimersByTime(50); tickWorldClock(); runDue(); } };
const fallen = (type = 'zombie') => mobEntity(type, 'x', new Vector3(3, 20, 4));

beforeEach(() => { vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout'] }); tickWorldClock(); });
afterEach(() => { vi.useRealTimers(); clearStage(); for (const a of [...alliesQuery.entities]) ecs.remove(a); });

it('Rise: what falls gets up on the player\'s side, takes no place in the squad, and falls again when its time is up', () => {
  const e = fallen();
  many.kill.killed!(e, 1);
  pass(1);
  const [up] = alliesQuery.entities;
  expect(up).toMatchObject({ type: 'zombie', isAlly: true });
  expect(up.position.distanceTo(e.position)).toBeLessThan(0.1);
  expect(bound(alliesQuery.entities)).toEqual([]);
  expect(rosterOf(alliesQuery.entities)).toEqual([]);
  pass(10);
  expect(alliesQuery.entities).toHaveLength(1);
  pass(3);
  expect(alliesQuery.entities).toHaveLength(0);
});

it('Rise holds no more at once than its rank gives, and leaves a villager and a mission\'s own be', () => {
  for (let i = 0; i < 5; i++) many.kill.killed!(fallen(), 1);
  many.kill.killed!(fallen('villager'), 1);
  many.kill.killed!({ ...fallen(), mission: 'rift' } as never, 1);
  pass(1);
  expect(alliesQuery.entities).toHaveLength(2);
});
