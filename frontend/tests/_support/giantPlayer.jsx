// giantPlayer.jsx: the stepped player on a sand flat with the giant's own body, for the play tests of the climb and the
// fight. The real Player loop, controller and Rapier; keys and gaze only. The test file mocks R3F and
// @react-three/rapier round `h`, as tests/_support/missionPlayer.jsx's do.
import React from 'react';
import { vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

const { Player } = await import('../../src/player/Player.tsx');
const { useGameStore } = await import('../../src/store/useGameStore.jsx');
const { setActive, setIntent, resetInput } = await import('../../src/input/inputState');
const { tickWorldClock, worldDelta, worldNow } = await import('../../src/game/worldClock.js');
const { PANEL_FLAGS } = await import('../../src/ui/panelState.js');
const { GameMethods } = await import('../../src/GameMethods.js');
const { stepCarriers, toBody, fromBody } = await import('../../src/game/movingGround.ts');
const { VINES, shellAt, shellPoint, shellTop } = await import('../../src/missions/giant/plan.ts');
const { makeGiant } = await import('../../src/missions/giant/run.ts');
const { act: request } = await import('../../src/net/role.ts');
const { markChunkLoaded } = await import('../../src/world/loadedChunks.ts');
// The flat is all there: whoever is thrown is held up over land that is still on its way (travel/travel.ts).
for (let x = -8; x < 8; x++) for (let z = -8; z < 8; z++) markChunkLoaded(`${x}_${z}`);

export const GROUND = 30;
const KEYS = ['moveF', 'moveB', 'moveL', 'moveR'];

export function makeGiantPlayer(h) {
  let nowSpy, dt = 1 / 60, owed = 0;
  const hurts = [];
  const said = [];
  const p = {
    hurts, said,
    S: () => useGameStore.getState(),
    store: useGameStore, methods: GameMethods, worldNow, act,
    /** Frames a second of the screen; the world still steps at 60. */
    rate(hz) { dt = 1 / hz; },
    feet() { const t = h.body.translation(); return { x: t.x, y: t.y - 0.9, z: t.z }; },
    /** The feet in the giant's frame. */
    on(giant) { return toBody(giant, p.feet()); },
    keys(on = {}) { for (const k of KEYS) setIntent(k, !!on[k]); },
    look(v) { h.camera.lookAt(v.x, v.y, v.z); h.camera.updateMatrixWorld(); },
    step() {
      h.wall += dt;
      tickWorldClock(h.wall * 1000);
      const t = h.body.translation();
      useGameStore.setState({ playerPosition: { x: t.x, y: t.y + 0.67, z: t.z } });
      h.each?.(dt);
      h.frame({ camera: h.camera, clock: { getElapsedTime: () => h.wall, elapsedTime: h.wall } }, dt);
      h.after?.(dt);
      for (owed += dt; owed >= 1 / 60 - 1e-9; owed -= 1 / 60) h.world.step();
    },
    frames: (n) => act(() => { for (let i = 0; i < n; i++) p.step(); }),
    seconds: (s) => p.frames(Math.round(s / dt)),
    jump: () => setIntent('jump', true),
    /** Head for `to(giant)`, a point that may move, as a person does: face it, hold forward, jump when held up. */
    go(to, { within = 0.8, limit = 12, jump = true, until = null, on = null } = {}) {
      let ok = false, still = 0, last = null;
      act(() => {
        for (let i = 0; i < limit / dt && !ok; i++) {
          const f = p.feet(), w = to();
          ok = until ? until(f) : Math.hypot(f.x - w.x, f.z - w.z) < within;
          p.look({ x: w.x, y: h.camera.position.y, z: w.z });
          p.keys({ moveF: !ok });
          const at = on ? toBody(on, f) : f; // held up on a deck is held up against the deck
          still = last && Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) < 0.02 ? still + dt : 0;
          last = at;
          if (jump && still > 0.12) { p.jump(); still = 0; }
          p.step();
        }
        p.keys();
      });
      return ok;
    },
    place(v) { h.body.setTranslation({ x: v.x, y: v.y + 0.95, z: v.z }, true); h.world.propagateModifiedBodyPositionsToColliders(); },
    async begin(from) {
      await RAPIER.init();
      h.world = new RAPIER.World({ x: 0, y: -30, z: 0 });
      h.world.createCollider(RAPIER.ColliderDesc.cuboid(300, 2, 300).setTranslation(0, GROUND - 2, 0));
      h.body = h.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(from.x, from.y + 0.95, from.z));
      h.world.createCollider(RAPIER.ColliderDesc.capsule(0.5, 0.4), h.body);
      h.world.step();
      h.camera = new THREE.PerspectiveCamera(75, 1, 0.1, 500);
      nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => h.wall * 1000);
      GameMethods.checkMobsInMeleeCone = () => [];
      GameMethods.placedCells = { answered: () => true, unindexed: () => [] };
      useGameStore.setState({
        ...Object.fromEntries(PANEL_FLAGS.map((f) => [f, false])), gameStarted: true, isAlive: true, endingPending: false,
        resumeSpawn: { x: from.x, y: from.y + 0.95, z: from.z }, gameCamera: h.camera, worldBlocks: new Map(), missions: {}, missionHere: null,
        playerRigidBodyRef: { current: h.body }, getMobGroundLevel: () => GROUND, getMobFloor: () => GROUND, _spawnTime: 0,
        damagePlayer: (n, source, _from, key) => hurts.push([n, key ?? source]), addNotification: (k) => said.push(k),
        playSpatialSound: () => {}, triggerCameraShake: () => {},
      });
      render(<Player isWorldBuilt />);
      setActive(true);
      p.seconds(0.5);
    },
    /** The giant's own run on this flat, its bodies in this world, as the scene mounts it, the dragon slain as the story has it. */
    giant({ missions = {}, ...state } = {}) {
      p.rest();
      useGameStore.setState({ giantFight: null, missionHere: 'giant', missions, missionCard: null, playerHealth: 100, maxHealth: 100, nightCount: 3, bossTier: 1, ...state });
      const run = p.run ??= makeGiant({ // once a file: it takes its actions' names for good (net/role.ts onAct)
        getState: useGameStore.getState, setState: useGameStore.setState, now: worldNow,
        sites: () => ({ giant: { x: 0, z: 0, y: GROUND, floor: GROUND, turn: 0 } }), mobs: () => [], remove: () => {},
      });
      p.stops.push(useGameStore.subscribe((s, was) => { if (s.missions !== was.missions) run.changed(); }));
      run.reset();
      p.stops.push(run.attach(h.world, RAPIER));
      let tick = 0;
      // The scene moves it where the player's loop returned early (missions/giant/scene.tsx).
      h.after = (d) => stepCarriers(h.wall, worldDelta(d));
      h.each = (d) => { if ((tick += d) > 0.25) { tick = 0; run.tick(); } };
      return run;
    },
    stops: [],
    /** Put the giant away. */
    rest() { for (const stop of p.stops.splice(0)) stop(); h.each = h.after = null; useGameStore.setState({ giantFight: null, missionHere: null, missions: {} }); },
    /** Where the player is on the giant: the shell's own radius and angle, and how high over it. */
    where() {
      const q = toBody(p.shell(), p.feet()), { r, a } = shellAt(q.x, q.z);
      return { r: +r.toFixed(2), a: Math.round((a * 180) / Math.PI), y: +q.y.toFixed(2), top: +shellTop(q.x, q.z).toFixed(2) };
    },
    shell: () => p.run.colliders().shell,
    /** Woken by someone at the chest, wherever this player then is. */
    wake() { p.frames(2); act(() => { request('giant.wake', {}); }); },
    dead(yes) { useGameStore.setState({ isAlive: !yes, playerHealth: yes ? 0 : 100 }); setActive(!yes); },
    /** Go up it as a person does: to the vine nearest by, up it, and on to the next cliff's, round what stands in the way. */
    climb(done, limit = 40) {
      const way = p.way();
      let ok = false;
      act(() => {
        for (let t = 0; t < limit && !ok; t += dt) { ok = !!done(); if (!ok) { way(); p.step(); } }
        p.keys();
      });
      return ok;
    },
    /** One frame of the way up at a time: sets the keys and the gaze. */
    way() {
      let side = 1, stuck = 0, last = null, turnTo = null, tick = 0;
      return () => {
        const w = p.where(), body = p.shell();
        const tier = w.y < 1.2 && w.r > 26.6 ? 0 : w.y < 7.2 && w.r > 20.4 ? 1 : w.y < 13.2 && w.r > 12.7 ? 2 : 3;
        const row = [VINES.slice(0, 5), VINES.slice(5, 11), VINES.slice(11)][tier];
        let to = shellPoint(0, 0, 0);
        if (row) {
          const a = (w.a * Math.PI) / 180, gap = (v) => Math.abs(Math.atan2(Math.sin(v.a - a), Math.cos(v.a - a)));
          turnTo = turnTo && row.includes(turnTo) ? turnTo : row.reduce((b, v) => (gap(v) < gap(b) ? v : b));
          const near = gap(turnTo) * w.r < 1.6;
          // Round the ring to under the vine first, then at the wall.
          const ring = [Math.max(31, Math.min(w.r, 36)), 23.4, 15.4][tier], off = Math.atan2(Math.sin(turnTo.a - a), Math.cos(turnTo.a - a));
          to = near ? shellPoint(turnTo.to[0] - 0.8, 0, turnTo.a) : shellPoint(ring, 0, a + Math.sign(off) * Math.min(Math.abs(off), 0.35));
        }
        const g = p.fromBody(body, to), f = p.feet(), aim = Math.atan2(g.x - f.x, g.z - f.z) + (stuck > 0.35 ? side * 1.1 : 0);
        p.look({ x: f.x + Math.sin(aim) * 5, y: h.camera.position.y, z: f.z + Math.cos(aim) * 5 });
        p.keys({ moveF: true });
        const q = toBody(body, f);
        if (last && Math.hypot(q.x - last.x, q.y - last.y, q.z - last.z) < 0.025) stuck += dt; else stuck = Math.max(0, stuck - dt * 0.5);
        if (stuck > 0.12 && (tick++ * 0.618) % 1 < 0.2) p.jump();
        if (stuck > 1.6) { stuck = 0; side = -side; turnTo = null; }
        last = q;
      };
    },
    /**
     * Fight as a person who has seen it once does: out of a mark on the sand, over the wave, up its back, off its feet when it
     * bucks, out from under the claw, and at the crystal with everything between. Answers what became of it: the seconds, the acts, the
     * share of health lost, and how often the player was thrown.
     */
    fight({ limit = 400, until = () => false, skill = 1 } = {}) {
      const { run } = p, log = { t: 0, acts: {}, lost: 0, crystals: [], boarded: [], ok: false };
      let way = p.way(), swingAt = 0, was = '', aboard = false, air = 0;
      const start = hurts.length;
      act(() => {
        for (; log.t < limit; log.t += dt) {
          const f = p.S().giantFight;
          if (!f || f.act === 'settle' || until()) { log.ok = !!f && f.crystal > 3; break; }
          const s = run.into(), w = p.where(), me = p.feet(), on = w.r < 27.6 && w.y > w.top - 1.3, key = `${f.n}`;
          if (key !== was) { was = key; log.acts[f.act] = (log.acts[f.act] || 0) + 1; if (log.crystals.length < f.crystal) log.crystals.push(Math.round(log.t)); }
          if (on && !aboard) { log.boarded.push(Math.round(log.t)); way = p.way(); }
          aboard = on;
          air = Math.max(0, air - dt);
          const mark = run.marks().find((m) => m.at > s && m.at - s < m.lead && Math.hypot(m.x - me.x, m.z - me.z) < m.r + 1.2);
          if (skill && !on && mark && me.y < GROUND + 3) {
            const a = Math.atan2(me.x - mark.x, me.z - mark.z);
            p.look({ x: me.x + Math.sin(a) * 5, y: h.camera.position.y, z: me.z + Math.cos(a) * 5 });
            p.keys({ moveF: true });
          } else if (on && w.r < 7.5 && f.crystal < 4) {
            const c = run.target(), g = p.fromBody(p.shell(), c), d = Math.hypot(g.x - me.x, g.z - me.z), b = p.fromBody(p.shell(), { x: c.x * 1.25, y: c.y, z: c.z * 1.25 });
            const dodge = f.act === 'swat' && s > 0.5 && s < 1.7 && skill;
            p.look({ x: g.x, y: g.y + 1.2, z: g.z });
            p.keys(dodge ? { moveB: true } : { moveF: d > 2.6 });
            void b;
            if (!dodge && d < 3.8 && log.t > swingAt) { swingAt = log.t + 0.45; p.swing(false); }
          } else way();
          if (skill && on && f.act === 'buck' && s > 1.0 && s < 1.15 && !air) { p.jump(); air = 1; }
          const wave = run.wave();
          if (skill && wave !== null && !on && Math.abs(Math.hypot(me.x - run.pose.x, me.z - run.pose.z) - wave) < 4 && !air) { p.jump(); air = 0.6; }
          p.step();
        }
        p.keys();
      });
      log.t = Math.round(log.t);
      log.by = {};
      for (const [n, key] of hurts.slice(start)) { log.lost += n; log.by[key] = (log.by[key] || 0) + n; }
      return log;
    },
    /** A swing where the player looks, as arms/strike.ts lands it on a mission. */
    swing(heavy = false) {
      const t = h.body.translation(), d = h.camera.getWorldDirection(new THREE.Vector3());
      return p.run.swing({ x: t.x, y: t.y + 0.4, z: t.z }, d, heavy);
    },
    end() { p.rest(); cleanup(); resetInput(); nowSpy.mockRestore(); delete GameMethods.placedCells; },
    fromBody,
  };
  return p;
}
