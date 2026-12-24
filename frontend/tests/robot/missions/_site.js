// _site.js: a mission's own ground for the robot: the same verbs as tests/_support/missionPlayer.jsx, in the mission's own
// coordinates (x, and z, and height over its floor), so a walk proved there reads the same here.

/** The walk from wherever the player is to the mission, then `play` in its coordinates. */
export function missionLeg(id, { does, limit = 420, foot, play }) {
  return {
    name: id, does, limit,
    async play(p, see) {
      const { S, body, mission } = see;
      const run = () => mission(id);
      await p.until(() => run()?.site?.() ?? run()?.middle?.(), 20, `the ${id} mission to load`);
      if (run().record().done) p.fail('this mission is already done in this save');
      const at = (x, h, z) => run().world({ x, h, z });
      const here = () => { const b = body(); return run().local(b.x, b.feet, b.z); };
      const site = {
        run, at, here,
        record: () => run().record(),
        goal: () => run().goal(),
        mobs: () => see.mobs().filter((e) => e.mission === id && e.health > 0 && !e.dyingUntil),
        /** Walk to a point of the mission; `h` asks for that floor as well. */
        go: (x, z, { h = null, within = 0.7, limit: s = 20, fight = false } = {}) => {
          const w = at(x, h ?? 0, z);
          return p.walk(w, { within, limit: s, y: h === null ? null : w.y, fight, reach: 7, what: `(${x}, ${h ?? '-'}, ${z}) of the ${id}` });
        },
        /** The same, without a complaint when it is not reached: for a push against a wall or down a step. */
        push: async (x, z, s = 2) => { try { await p.walk(at(x, 0, z), { within: 0.7, limit: s, fight: false }); return true; } catch { p.still(); return false; } },
        // A film on the screen takes the first press for its own end, so a player presses again.
        use: async (want, what) => { for (let i = 0; i < 2 && !want(); i++) { await p.talk(); await p.seconds(1.5); } await p.until(want, 3, what); },
      };
      const mark = run().mark?.();
      const start = body();
      if (mark || foot) {
        const to = foot ? at(foot.x, foot.h ?? 0, foot.z) : mark;
        await p.walk(to, { within: foot?.within ?? 6, limit: 900, reach: 8, what: `the ${id} mission's place` });
      }
      const walked = Math.round(Math.hypot(start.x - body().x, start.z - body().z));
      p.log(`walked ${walked} m to the ${id}`);
      // A blow goes to whoever stands near before it goes to a mirror or a bell: a stray from outside is met first, as anyone would, and then it
      // is back to where the blow was meant from.
      const strays = () => see.foes(7).some((f) => !f.boss && f.e.mission !== id);
      const first = (verb) => async (...a) => {
        const h = here();
        for (let i = 0; i < 3 && strays(); i++) { await p.fight({ m: 9, limit: 20, done: () => !strays() }); await site.go(h.x, h.z); }
        return verb(...a);
      };
      const out = await play({ ...p, hit: first(p.hit), shoot: first(p.shoot) }, site, see);
      if (!site.record().done) p.fail(`the ${id} mission was played through and is not done: ${JSON.stringify(site.record())}`);
      return { walked, level: S().level, ...out };
    },
  };
}
