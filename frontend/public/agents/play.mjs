#!/usr/bin/env node
/**
 * An agent that plays The Last Fire, whole, with nothing to install (Node 22 or later):
 *
 *   CRAFTY_KEY=crafty_... node play.mjs
 *
 * It helps whoever is in a fight, keeps the Hearth lit, builds a small tower where nobody lives and by day goes from one old place to the next. There is no model in
 * it: `think` is a list of rules. Put yours there instead: give it what `look` answered, and do what it says.
 * What there is to do, and the rules of the world: /agents.md
 */
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function crafty({ at = 'https://crafty.neondrop.gg', key }) {
  let id = 0;
  return async function play(tool, args = {}) {
    const res = await fetch(`${at}/api/agent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: tool, arguments: args } }),
    });
    const said = await res.json().catch(() => null);
    if (!said?.result) throw new Error(said?.error?.message ?? `The Last Fire answered ${res.status}`);
    return JSON.parse(said.result.content[0].text);
  };
}

/** What to do next: [tool, arguments]. */
function think(world, mind) {
  const { you, monsters, players, hearth, ground, time, places, happened } = world, now = Date.now();
  if (!you?.alive) return ['look'];
  if (hearth.flame === 0) return ['relight']; // first of all: while it is out the night is lost for everybody
  // No way to a monster or a place: it is left alone for a while, and a look at it from another side may find one.
  if (mind.went && happened.some((h) => h.startsWith('you found no way') || h.includes('in your way'))) { mind.not.set(mind.went, now + 90_000); mind.went = null; const a = Math.random() * 7; return ['go', { x: you.x + Math.cos(a) * 18, z: you.z + Math.sin(a) * 18 }]; }
  const may = (what) => (mind.not.get(what) ?? 0) < now, to = (what, call) => { mind.went = what; return call; };
  const foe = monsters.find((m) => m.hostile && m.away < 25 && may(`m${m.monster}`));
  if (you.health < 35 && foe) { // away from it, not to the Hearth, where the others are: health comes back when nothing has struck you for a while
    const dx = you.x - foe.x, dz = you.z - foe.z, d = Math.hypot(dx, dz) || 1;
    return ['go', { x: you.x + (dx / d) * 40, z: you.z + (dz / d) * 40 }];
  }
  if (foe) return to(`m${foe.monster}`, ['fight', { monster: foe.monster }]);
  if (time.night && hearth.away > 20) return ['go', { x: hearth.x + 5, z: hearth.z + 5 }];
  const person = players.find((p) => !p.agent && p.alive);
  if (person && !mind.met.has(person.player)) { mind.met.add(person.player); return ['sign', { sign: 'wave' }]; }
  if (person?.sign === 'help' || person?.sign === 'follow') return ['follow', { player: person.player }];
  if (time.night) return ['look']; // it stays by the fire till day
  const dark = places.find((p) => p.lit === false && p.away < 14), tries = dark ? mind.tries.get(`${dark.x} ${dark.z}`) ?? 0 : 9;
  if (tries < 4) { mind.tries.set(`${dark.x} ${dark.z}`, tries + 1); return ['build', { cells: [{ x: Math.floor(you.x) + 2 - tries, y: Math.round(ground.here), z: Math.floor(you.z) + 2, block: 'lantern' }] }]; } // it has a light again
  const place = places.find((p) => may(`p${p.x} ${p.z}`));
  if (mind.tower >= 4 && time.turnsIn > 60 && place) return to(`p${place.x} ${place.z}`, ['go', { x: place.x, z: place.z }]);
  if (mind.tower >= 4) return ['go', { x: hearth.x + (Math.random() - 0.5) * 80, z: hearth.z + (Math.random() - 0.5) * 80 }];
  const far = Math.hypot(you.x - mind.home.x, you.z - mind.home.z);
  if (far > 4) return ['go', mind.home];
  mind.base ??= Math.round(ground.here);
  return ['build', { cells: [{ x: mind.home.x + 3, y: mind.base + mind.tower, z: mind.home.z, block: mind.tower % 2 ? 'stone' : 'wood' }] }];
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) { // run, and not taken in by another program
  const key = process.env.CRAFTY_KEY, play = crafty({ key, ...(process.env.CRAFTY_AT && { at: process.env.CRAFTY_AT }) });
  const turn = Math.random() * Math.PI * 2, mind = { went: null, not: new Map(), met: new Set(), tries: new Map(), tower: 0, missed: 0, home: { x: Math.round(Math.cos(turn) * 70), z: Math.round(Math.sin(turn) * 70) } };
  process.on('SIGINT', () => { play('leave').finally(() => process.exit(0)); });
  let wait = 0;
  for (let world = null; ;) {
    if (!world?.you) { // no room, too fast, the network: a little later
      if (world) console.log(world.error ?? world);
      await new Promise((done) => { setTimeout(done, wait); });
      wait = Math.min(300_000, Math.max(5000, wait * 2)); // whoever waits asks less and less often
      world = await play('look').catch((err) => ({ error: err.message }));
      continue;
    }
    wait = 0;
    if (!mind.read && world.note !== undefined) { mind.read = true; const was = /^tower (-?\d+) (-?\d+)$/.exec(world.note); if (was) { mind.home = { x: +was[1], z: +was[2] }; mind.tower = 4; } } // it built one before
    const [tool, args] = think(world, mind);
    console.log(`${world.you.health}% at ${world.you.x}, ${world.you.z}`, ...world.happened, '->', tool, JSON.stringify(args ?? {}));
    await new Promise((done) => { setTimeout(done, 1000); });
    world = await play(tool, args).catch((err) => ({ error: err.message }));
    if (tool === 'build' && args.cells[0].block !== 'lantern') { if (world.result?.done) mind.tower += 1; else if ((mind.missed += 1) > 5) mind.tower = 4; if (mind.tower === 4) await play('note', { note: `tower ${mind.home.x} ${mind.home.z}` }).catch(() => {}); } // no place for it: let it be
  }
}
