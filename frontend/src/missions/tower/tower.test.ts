import { describe, expect, it } from 'vitest';
import { FRESH, objective, sanitize, step, stoneHome } from './rules.ts';
import { COPIES, RAIL, ROOMS, copyAt, otherCopy, roomAt, stoneAt, stoneIn, toCopy, toOwn } from './plan.ts';
import { ROLL_MS, rollLeft } from './turn.ts';
import { RISE_Z, makeTower } from './run.ts';
import { outsideClay } from './outside.ts';
import { rematches } from '../live.ts';
import { packMob, unpackMob } from '../../net/mobSync.ts';
import { setFriends } from '../../net/players.ts';
import { mobEntity } from '../../game/mobTypes.js';
import { useGameStore } from '../../store/useGameStore';
import { PerspectiveCamera, Vector3 } from 'three';
import { worldNow } from '../../game/worldClock.js';
import { applyMobUpdate, buildMobPayload } from '../../game/mobStateSync.ts';
import { setActive } from '../../input/inputState.js';
import { shotEnd } from '../../render/shotView.ts';
import type { Mob } from '../../ecs/entity.ts';

const push = (s: typeof FRESH, copy: 'up' | 'down', by: number) => step(s, 'push', { copy, by });

describe('the tower\'s record', () => {
  it('rolls the stone along one rail in each copy, and home only by both', () => {
    let s = FRESH;
    expect(push(s, 'up', 1), 'the ceiling\'s rail starts where the floor\'s ends').toBe(s);
    for (let i = 0; i < RAIL.steps; i++) s = push(s, 'down', 1);
    expect(push(s, 'down', 1), 'the rail ends').toBe(s);
    for (let i = 0; i < RAIL.steps; i++) s = push(s, 'up', 1);
    expect(stoneHome(s)).toBe(true);
    expect(push(s, 'down', -1), 'and it stays home').toBe(s);
  });

  it('a hatch once free stays free, whatever is turned', () => {
    const s = step(step(step(FRESH, 'library'), 'turn', 'up'), 'turn', 'down');
    expect([s.library, s.turns, s.from]).toEqual([true, 2, 'down']);
    expect(step(s, 'treasure'), 'the chest waits for its keeper').toBe(s);
  });

  it('takes any save, and says a next step from every one of them until it is done', () => {
    for (const raw of [null, [], 'x', { stone: { ix: 9, iz: 2 }, turns: -4 }, { keeper: true }, { works: 1 }, { done: true }]) {
      const s = sanitize(raw as never);
      expect(s.stone.iz === 0 || s.stone.ix === RAIL.steps).toBe(true);
      for (const room of [null, 'attic', 'library', 'works', 'hall']) for (const copy of COPIES) expect(!!objective(s, room, copy)).toBe(!s.done);
    }
    expect(sanitize({ keeper: true }).works).toBe(true);
  });
});

describe('the tower\'s two copies', () => {
  it('are one place turned over: a point carried over and back has not moved, and no height is in both', () => {
    for (const copy of COPIES) {
      for (const [name, r] of Object.entries(ROOMS)) {
        const p = { x: 1.5, n: r.n[0] + 1.2, z: -2.5 }, to = toCopy(copy, p);
        expect(toOwn(copy, to)).toEqual({ x: p.x, n: expect.closeTo(p.n), z: p.z });
        expect(copyAt(to.h)).toBe(copy);
        expect(roomAt(p)).toBe(name);
        expect(stoneIn(copy, p) , `${name} is open in ${copy}`).toBe(stoneIn(otherCopy(copy), p));
      }
    }
    expect(stoneAt(FRESH.stone, 'up').n - stoneAt(FRESH.stone, 'down').n, 'the stone falls the works\' height').toBe(8);
  });

  it('the view rolls back from upside down to upright, one way', () => {
    let last = Math.PI + 1e-6;
    for (let ms = 0; ms < ROLL_MS; ms += 30) { const a = rollLeft(ms, 1)!; expect(a).toBeLessThanOrEqual(last); last = a; }
    expect(rollLeft(0, -1)).toBeCloseTo(-Math.PI);
    expect(rollLeft(ROLL_MS, 1)).toBe(null);
  });
});

describe('the tower with friends in it', () => {
  // One tower a page, on the game's own store.
  const mobs: ReturnType<typeof mobEntity>[] = [];
  let clock = 5000;
  const run = makeTower({
    getState: useGameStore.getState, setState: useGameStore.setState, now: () => clock, mobs: () => mobs, remove: (e: object) => mobs.splice(mobs.indexOf(e as never), 1),
    sites: () => ({ tower: { x: 500, z: 0, y: 60, floor: 58, turn: 0 } }),
  } as never);
  const spawnMob = (x: number, z: number, type: string, y: number, how: { tag: object }) => { mobs.push(Object.assign(mobEntity(type, mobs.length + 1, new Vector3(x, y + 0.5, z)), how.tag)); return mobs.length; };
  /** A player on the hall's floor, with this much of the story behind them. */
  const inHall = (tower: object) => {
    mobs.length = 0;
    run.reset();
    useGameStore.setState({ spawnMob, missions: { tower }, playerPosition: { x: 500, y: 58 + 1.6 - 52, z: 3 } } as never);
    run.tick();
  };

  it('a friend is told of the tortoise well enough to draw and to fight it', () => {
    inHall({ works: true });
    expect(run.keeper()).toBe(mobs[0]);
    const { x, y, z } = mobs[0].position;
    mobs[0] = unpackMob(JSON.parse(JSON.stringify(packMob(mobs[0] as never))), x, y, z) as never;
    expect(run.body()).toBe(mobs[0]);
  });

  it('friends who are off about something else make the tortoise no longer to beat, and one beside them does', () => {
    const met = (friends: object[]) => { setFriends(friends as never); try { inHall({ works: true }); return run.keeper()!.maxHealth; } finally { setFriends([]); } };
    const friend = (id: number, x: number) => ({ id, name: 'Juno', alive: true, x, y: 58 + 1.6 - 52, z: 3, level: 1 });
    const alone = met([]);
    expect(met([friend(1, 1500), friend(2, 1600)])).toBe(alone);
    expect(met([friend(1, 501)])).toBeGreaterThan(alone);
  });

  it('a save that says someone is in the hall with its hatch still barred opens it: nobody is shut in', () => {
    inHall({ library: true });
    expect(run.record().works).toBe(true);
    expect(run.keeper()).toBeTruthy();
  });

  it('what a newer game wrote in the record is still in it when this one has moved it on', () => {
    inHall({ library: true, lamps: 3 });
    expect(useGameStore.getState().missions?.tower).toMatchObject({ works: true, lamps: 3 });
  });

  it('called back after the win, the Slabback stands up stronger each time, and its fall is counted and not told as the story', () => {
    inHall({ works: true, keeper: true, done: true });
    expect(run.keeper()).toBe(null);
    const stone = run.rematch.at()!, floor = run.rematch.at()!.y;
    expect(Math.hypot(stone.x - 500, stone.z)).toBeLessThan(ROOMS.hall.a);
    run.rematch.start(1);
    const first = run.keeper()!;
    expect([first.missionAsleep, run.rematch.live()]).toEqual([undefined, true]);
    expect(Math.abs(first.position.y - 0.5 - floor)).toBeLessThan(0.3);
    expect(run.goal(), 'how it is beaten, and not the way out').toBe('mission.tower.go.keeper');
    const before = first.maxHealth;
    mobs.length = 0;
    run.rematch.start(3);
    expect(run.keeper()!.maxHealth).toBeGreaterThan(before);
    let fell = '';
    rematches.beaten = (id) => { fell = id; };
    run.killed(run.keeper()!);
    expect(fell).toBe('tower');
  });

  it('the tortoise falls to the same spot of the hall, though the mind\'s word on where it stood comes after the turn', () => {
    inHall({ works: true });
    const e = mobs[0] as never as Mob, own = () => { const l = run.local(e.position.x, e.position.y, e.position.z); return toOwn(copyAt(l.h), l); };
    Object.assign(e.position, run.world({ x: 4, h: 0.5 - 52, z: 1 }));
    const word = { ...buildMobPayload(e), x: e.position.x - 0.1, z: e.position.z }; // it has taken a step
    run.ask('turn', 'down');
    run.changed();
    applyMobUpdate(e, word as never, 5000);
    expect(own()).toMatchObject({ x: expect.closeTo(4, 2), z: expect.closeTo(1, 2) });
    applyMobUpdate(e, { ...word, x: e.position.x + 0.1 } as never, 5067);
    expect(own().x, 'and walks on').toBeCloseTo(3.9, 2);
  });

  it('the tortoise that steps into the hatch, open for a friend still in the works, is back in the hall for whoever fights it there', () => {
    inHall({ works: true, hall: true });
    const e = mobs[0] as never as Mob, into = (at: { x: number; n: number; z: number }) => run.world(toCopy('up', at)), room = () => roomAt(run.mine().at);
    useGameStore.setState({ playerPosition: into({ x: 3, n: 10 - 1.6, z: 3 }) } as never);
    setFriends([{ id: 1, self: false, alive: true, ...into({ x: 3, n: 22 - 1.6, z: 3 }) }]);
    e.missionAsleep = false;
    expect([room(), run.shut('works')]).toEqual(['hall', false]);
    Object.assign(e.position, into({ x: -3.5, n: 22 - 0.5, z: 2.5 }));
    run.tick();
    setFriends([]);
    const l = run.local(e.position.x, e.position.y, e.position.z);
    expect([copyAt(l.h), roomAt(toOwn('up', l))]).toEqual(['up', 'hall']);
  });

  it('a film that runs as a friend turns the tower ends, and its player looks on at what they looked at', () => {
    const at = (h: number, z: number) => run.world({ x: 0, h, z }), body = { translation: () => at(1, 3), setTranslation() {} };
    const world = { propagateModifiedBodyPositionsToColliders() {} };
    const seen = [false, true].map((filmed) => {
      inHall({ seen: true });
      const camera = new PerspectiveCamera(), eye = at(1 + 0.67, 3);
      useGameStore.setState({ playerPosition: eye, missionShot: filmed ? { at: worldNow(), cuts: [{ from: at(6, 0), look: at(0, 4), ms: 3000 }] } : null } as never);
      camera.position.copy(eye); camera.rotation.set(0.1, 0.7, 0, 'YXZ');
      run.before({ camera, world, body } as never);
      setActive(true);
      shotEnd(camera);
      run.ask('turn', 'up');
      run.changed();
      run.before({ camera, world, body } as never);
      setActive(false);
      expect(useGameStore.getState().missionShot, 'the film is over').toBe(null);
      return [...camera.position.toArray(), ...camera.getWorldDirection(new Vector3()).toArray()].map((v) => +v.toFixed(4) + 0);
    });
    expect(seen[1]).toEqual(seen[0]);
  });

  it('a turn rolls the works\' stone nowhere: it hangs where it stood and falls, and is heard to land as it does', () => {
    const heard: [string, number][] = [], stone = { ix: 2, iz: 0 }, [from, to] = [stoneAt(stone, 'down').n, stoneAt(stone, 'up').n], seen: number[] = [];
    const eye = (h: number) => ({ x: 500, y: 58 + h, z: 3 });
    clock = 20000;
    useGameStore.setState({ missions: { tower: { library: true, turns: 2, stone } }, missionHere: 'tower', playerPosition: eye(13.62 - 52), playSpatialSound: (n: string) => heard.push([n, clock - 20000]), triggerCameraShake() {} } as never);
    run.reset();
    run.ask('turn', 'down');
    run.changed();
    useGameStore.setState({ playerPosition: eye(43 - 20.4) } as never); // carried over in the next frame
    for (; clock <= 21200; clock += 60) { run.frame(); seen.push(run.stone().n); }
    clock = 5000;
    expect(seen[0]).toBeCloseTo(from, 1);
    expect(seen.at(-1)).toBeCloseTo(to, 1);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    const lands = seen.indexOf(seen.at(-1)!) * 60;
    expect(heard.filter(([n]) => n.startsWith('stone'))).toEqual([['stoneLand', lands]]);
    useGameStore.setState({ missionHere: null, playSpatialSound: () => {} } as never);
  });

  it('the wave of its landing meets whoever stands in its way, however few frames are drawn', () => {
    for (let far = 3; far <= 7; far += 0.5) {
      inHall({ works: true, hall: true });
      const e = mobs[0] as never as Mob, eye = run.world({ x: 0, h: 1.62 - 52, z: far - 4 });
      let hits = 0;
      useGameStore.setState({ playerPosition: eye, isAlive: true, playerRigidBodyRef: { current: null }, damagePlayer: () => { hits++; } } as never);
      Object.assign(e.position, run.world({ x: 0, h: 0.5 - 52, z: -4 }));
      Object.assign(e, { crusted: true, waveX: e.position.x, waveZ: e.position.z });
      for (let ms = 50; ms < 2000; ms += 200) { e.waveAt = 5000; clock = 5000 + ms; run.frame(); }
      clock = 5000;
      expect(hits, `${far} m from it`).toBe(1);
    }
  });

  it('whoever falls in the tower rises before its door, with none of it over their head', () => {
    for (let x = -2; x <= 2; x++) for (let z = RISE_Z - 2; z <= RISE_Z + 2; z++) for (let h = 0; h < 44; h++) expect(stoneIn('up', toOwn('up', { x: x + 0.5, h: h + 0.5, z: z + 0.5 })), `${x} ${h} ${z}`).toBe(false);
  });
});

it('the lanterns beside the way in are whole: what is turned on the wheel looks outward, or it is drawn from its inside', () => {
  const at = outsideClay().gold.attributes.position[0];
  // The volume, six times over, that the gold between these heights over or under a lantern's middle holds: below zero it is inside out.
  const holds = (x: number, n: number, lo: number, hi: number) => {
    let sum = 0;
    for (let i = 0; i < at.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((k) => new Vector3(at[i + k] - x, at[i + k + 1] - n - lo, at[i + k + 2] - 10.1));
      if ([a, b, c].every((v) => Math.hypot(v.x, v.z) < 0.36 && v.y > 0 && v.y < hi - lo)) sum += a.dot(b.cross(c));
    }
    return sum;
  };
  for (const [x, n] of [[-3.95, 39.75], [3.95, 40.05]]) for (const [lo, hi] of [[0.205, 0.405], [-0.805, -0.275]]) expect(holds(x, n, lo, hi)).toBeGreaterThan(0.05);
});
