// The hero's own steps on what moves under them (src/fight/underfoot.ts): their legs go by these, and by nothing that carries them.
import type { RigidBody } from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { Underfoot } from '../../src/fight/underfoot.ts';
import { GameMethods } from '../../src/GameMethods.ts';

const UP = new Vector3(0, 1, 0), DT = 1 / 60;
/** A deck that sails at `mps` along -Z and turns `spin` a second, as the ship or as a giant's shell. */
function deck(mps: number, spin: number) {
  const at = new Vector3(400, 3, -900), turn = new Quaternion();
  let yaw = 0;
  return {
    sail() { yaw += spin * DT; turn.setFromAxisAngle(UP, yaw); at.add(new Vector3(0, 0, -mps * DT).applyQuaternion(turn)); },
    place: (x: number, z: number) => new Vector3(x, 1, z).applyQuaternion(turn).add(at),
    shell: { isValid: () => true, translation: () => at, rotation: () => turn } as unknown as RigidBody,
    ship: { aboard: () => true, turn, hull: () => at } as unknown as typeof GameMethods.ship,
  };
}
const ship = GameMethods.ship;
afterEach(() => { GameMethods.ship = ship; });

describe.each(['ship', 'shell'] as const)('on a moving %s', (what) => {
  /** Metres a second the legs go for, with the hero walking `mps` ahead on deck, and how far the body has turned by itself. */
  function legs(mps: number) {
    const d = deck(20, 0.5), under = new Underfoot();
    if (what === 'ship') GameMethods.ship = d.ship;
    let far = 0, turned = 0, z = 4;
    for (let i = 0; i < 120; i++) {
      d.sail(); z -= mps * DT;
      if (under.step(d.place(2, z), what === 'shell' ? d.shell : null) && i) far += Math.hypot(under.x, under.z);
      turned += under.turned;
    }
    return { pace: far / (119 * DT), turned };
  }
  it('one who stands still takes no step, and turns with it', () => {
    const { pace, turned } = legs(0);
    expect(pace).toBeLessThan(1e-6);
    expect(turned).toBeCloseTo(0.5 * 119 * DT);
  });
  it('one who walks goes at their own pace', () => { expect(legs(3).pace).toBeCloseTo(3); });
});

it('stepping aboard is no step, and on the ground every one is', () => {
  const d = deck(20, 0), under = new Underfoot();
  under.step(new Vector3(0, 1, 0), null);
  expect([under.step(new Vector3(0, 1, 0.1), null), under.z]).toEqual([true, 0.1]);
  expect([under.step(d.place(0, 0), d.shell), under.x, under.z]).toEqual([false, 0, 0]);
});

it('a shell that was taken out of the world under them is asked for nothing', () => {
  const d = deck(20, 0), under = new Underfoot(), gone = () => { throw new Error('gone'); };
  under.step(d.place(0, 0), d.shell);
  expect([under.step(new Vector3(0, 1, 0), { isValid: () => false, translation: gone, rotation: gone } as unknown as RigidBody), under.x, under.carried]).toEqual([false, 0, false]);
});
