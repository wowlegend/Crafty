// _bot.js: a player, in the page. Served by the dev server, so its imports are the game's own live modules: it reads the
// monsters, the dragon and the flame straight from them and acts through the inputs a person has (the camera's turn, the
// key intents, the attack and cast presses). What makes it a person and not an aimbot is in SKILLS: how late it notices,
// how fast it turns, how often it clicks and whether it dodges.
import { mobsQuery } from '../../src/ecs/world.ts';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { getInput, setIntent, setActive } from '../../src/input/inputState.ts';
import { worldNow } from '../../src/game/worldClock.js';
import { isHostile } from '../../src/combat/targeting.js';
import { hazards } from '../../src/game/mobHazards.ts';
import { bossCombat } from '../../src/game/bossCombat.js';
import { HEARTH_BRAZIER } from '../../src/world/homeAnchor.js';
import { GameMethods } from '../../src/GameMethods.ts';
import { playerFight } from '../../src/fight/playerFight.ts';
import { drink } from '../../src/player/drink.ts';
import { CAST } from '../../src/powers/elements.ts';

/** `reactMs` from a monster's windup to the dodge; `aimDeg` how far off the aim settles; `turn` degrees a second;
 *  `clickMs` between presses; `dodge` the share of windups it answers; `heavy` the share of openings it charges for;
 *  `stand` how close it fights, metres: a new player runs right up, a skilled one swings from outside a husk's 2.5 m.
 *  `guard` the share of windups it meets with the guard, and `lead` how long before the blow it means to raise it, `offMs`
 *  how far it misses that by: a new player has not found the guard yet. `great` the share of casts held for the great spell. `drinkAt` the
 *  share of health under which it reaches for a flask: a new player remembers late. */
export const SKILLS = {
  new: { reactMs: 420, aimDeg: 14, turn: 220, clickMs: 420, dodge: 0.1, heavy: 0, cast: 0.15, stand: 1.9, roam: 0.35, guard: 0, lead: 0, offMs: 0, great: 0.05, drinkAt: 0.25 },
  steady: { reactMs: 290, aimDeg: 7, turn: 420, clickMs: 300, dodge: 0.3, heavy: 0.15, cast: 0.3, stand: 2.5, roam: 0.6, guard: 0.35, lead: 260, offMs: 200, great: 0.2, drinkAt: 0.4 },
  skilled: { reactMs: 210, aimDeg: 3, turn: 700, clickMs: 220, dodge: 0.32, heavy: 0.35, cast: 0.4, stand: 3.2, roam: 0.9, guard: 0.6, lead: 130, offMs: 90, great: 0.35, drinkAt: 0.4 },
};

const S = () => useGameStore.getState();
const body = () => S().playerRigidBodyRef?.current?.translation?.() ?? { x: 0, y: 0, z: 0 };
const DEG = Math.PI / 180;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function rngFrom(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export function makeBot({ skill = 'steady', seed = 1, home = null, leash = 18, tune = null } = {}) {
  const k = { ...SKILLS[skill], ...tune };
  const rng = rngFrom(seed);
  // `sight`: how far off it picks a fight, metres. `eager`: it takes the beast form for a single foe, as a player just
  // told of it does; otherwise it keeps it for two or more. `stay`: with nothing to fight it does not go back to its post.
  const mind = { sight: 40, eager: false, stay: false };
  let nextClick = 0, aimErr = 0, nextErr = 0, seen = new Map(), dodgeAt = 0, dodgeSide = 1, strafe = 1, nextStrafe = 0, holdUntil = 0, held = false, roarUntil = 0, nextCast = 0, nextPower = 0, guardAt = 0, guardTo = 0, casting = -1, castTo = 0, turnOf = 0, ran = null, nextDrink = 0;
  const m = { swings: 0, casts: 0, dodges: 0, heavies: 0, roars: 0, jumps: 0, powers: 0, guards: 0, parries: 0, greats: 0, finishes: 0, drinks: 0 };

  let from = null, fromAt = 0, pushed = false, sideUntil = 0, sideWay = 'moveL', stuck = 0;
  // Walking and getting nowhere: jump, then go round, further each time it fails. What anyone does at a ledge or a wall.
  const unstick = (nowMs, p) => {
    setIntent('jump', false);
    const pushing = !!getInput().moveF;
    if (pushing && !pushed) { from = { x: p.x, z: p.z }; fromAt = nowMs; }
    pushed = pushing;
    if (nowMs < sideUntil) { setIntent(sideWay, true); setIntent('jump', true); }
    if (!pushing || nowMs - fromAt < 450) return;
    if (Math.hypot(p.x - from.x, p.z - from.z) >= 2.5) stuck = 0;
    else if (nowMs >= sideUntil && Math.hypot(p.x - from.x, p.z - from.z) < 0.5) {
      stuck += 1; m.jumps += 1;
      setIntent('jump', true);
      if (stuck > 1) { sideUntil = nowMs + 350 * stuck; if (stuck % 3 === 2) sideWay = rng() < 0.5 ? 'moveL' : 'moveR'; }
    }
    from = { x: p.x, z: p.z }; fromAt = nowMs;
  };
  /** The element whose turn it is, by its key: a tap, or held for the great one. */
  const cast = (nowMs, great) => {
    const open = CAST.map((el, i) => (S().runeBook.open.includes(el) ? i : -1)).filter((i) => i >= 0);
    const only = k.el ? CAST.indexOf(k.el) : -1; // `el` in its tune: a player of one element
    casting = open.includes(only) ? only : open[turnOf++ % open.length];
    castTo = nowMs + (great ? 620 : 70);
    GameMethods.powers?.press(casting);
    m.casts += 1; if (great) m.greats += 1;
    return castTo;
  };
  const lower = () => { if (guardTo) { playerFight.guard(false); guardTo = 0; } };
  const release = () => { lower(); GameMethods.powers?.releaseAll(); casting = -1; for (const i of ['moveF', 'moveB', 'moveL', 'moveR', 'dodge', 'roar', 'jump']) setIntent(i, false); };
  const targets = () => {
    const p = body();
    const out = [];
    for (const e of mobsQuery.entities) {
      if (!isHostile(e) || e.isAlly) continue;
      const d = Math.hypot(e.position.x - p.x, e.position.z - p.z);
      if (d < mind.sight && Math.abs(e.position.y - p.y) < 4) out.push({ e, d, pos: e.position });
    }
    if (bossCombat.active && bossCombat.health > 0) {
      // Its nearest part, head to hips: what a player walks up to and strikes at.
      const b = [bossCombat.position, ...bossCombat.hitPoints].sort((a, c) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(c.x - p.x, c.z - p.z))[0];
      out.push({ e: bossCombat, d: Math.hypot(b.x - p.x, b.z - p.z), pos: b, boss: true, up: b.y - p.y });
    }
    return out;
  };
  const lookAt = (x, z, y, dt) => {
    const cam = S().gameCamera;
    const p = body();
    const want = Math.atan2(-(x - p.x), -(z - p.z)) + aimErr * DEG;
    cam.rotation.order = 'YXZ';
    const gap = wrap(want - cam.rotation.y);
    const step = k.turn * DEG * dt;
    cam.rotation.y += Math.max(-step, Math.min(step, gap));
    const d = Math.hypot(x - p.x, z - p.z);
    const pitch = Math.atan2(y - (p.y + 0.67), Math.max(0.5, d));
    cam.rotation.x += Math.max(-step, Math.min(step, pitch - cam.rotation.x));
    return Math.abs(gap);
  };

  /** Walk to within `stop` metres of (x, z); true once there. For the steps between fights, after a tick that found none. */
  function walk(x, z, dt, stop = 2) {
    const p = body();
    if (Math.hypot(x - p.x, z - p.z) <= stop) return true;
    if (lookAt(x, z, p.y + 0.6, dt) < 0.5) setIntent('moveF', true);
    unstick(performance.now(), p);
    return false;
  }

  function tick(nowMs, dt) {
    const doing = act(nowMs, dt);
    if (doing !== 'dead' && doing !== 'idle') unstick(nowMs, body());
    return doing;
  }

  function act(nowMs, dt) {
    const s = S();
    if (!getInput().active) setActive(true);
    if (!s.isAlive) { release(); return 'dead'; }
    const p = body();
    if (nowMs > nextErr) { aimErr = (rng() * 2 - 1) * k.aimDeg; nextErr = nowMs + 500; }
    setIntent('dodge', false);
    const list = targets().filter((t) => !home || Math.hypot(t.pos.x - home.x, t.pos.z - home.z) < leash);
    // A windup seen: answer it after the reaction time, if this is one it answers.
    const wnow = worldNow();
    for (const t of list) {
      const w = t.e.windupUntil || 0;
      if (w > wnow && t.d < 7 && seen.get(t.e.id) !== w) {
        seen.set(t.e.id, w);
        const roll = rng();
        // On the ground a blow can be met; what comes down from the sky is left alone.
        if (roll >= k.dodge && roll < k.dodge + k.guard && !s.beastFormActive) guardAt = nowMs + Math.max(k.reactMs * 0.8, w - wnow - k.lead + (rng() * 2 - 1) * k.offMs);
        if (roll < k.dodge) { dodgeAt = nowMs + k.reactMs * (0.8 + rng() * 0.4); dodgeSide = rng() < 0.5 ? 'moveL' : 'moveR'; }
      }
    }
    for (const i of ['moveF', 'moveB', 'moveL', 'moveR']) setIntent(i, false);
    if (dodgeAt && nowMs >= dodgeAt) {
      dodgeAt = 0;
      if (held) { s.releasePrimary?.('mouse'); held = false; }
      setIntent(dodgeSide, true); setIntent('dodge', true); m.dodges += 1;
      return 'dodge';
    }
    if (guardAt && nowMs >= guardAt) {
      guardAt = 0; guardTo = nowMs + 480; m.guards += 1;
      if (held) { s.releasePrimary?.('mouse'); held = false; }
      playerFight.guard(true);
    }
    if (guardTo && nowMs >= guardTo) lower();
    if (casting >= 0 && nowMs >= castTo) { GameMethods.powers?.release(casting); casting = -1; }
    const clip = playerFight.me.move?.clip ?? null;
    if (clip !== ran) { if (clip === 'finish') m.finishes += 1; if (clip === 'parry') { m.parries += 1; nextClick = Math.min(nextClick, nowMs + 200); } ran = clip; }
    // A level's gift of a rune is taken in the first quiet moment, without weighing it.
    if (s.runeBook.owed.length && !list.some((t) => t.d < 9)) { s.offerRunes(); const o = S().runeBook.offer; if (o?.length) s.takeRune(o[Math.floor(rng() * o.length)]); }
    // A ring under its feet, or fire: once it has seen it, it goes the short way out, by a dodge when it is quick.
    for (const h of hazards) {
      if (h.kind === 'line') continue;
      const out = h.r + 0.5 - Math.hypot(p.x - h.x, p.z - h.z);
      if (out <= 0) continue;
      const key = `h${h.id}`;
      if (!seen.has(key)) seen.set(key, nowMs + k.reactMs * (1.2 + rng() * 0.6) + (rng() < k.dodge + 0.35 || h.kind === 'fire' ? 0 : 1e6));
      if (nowMs < seen.get(key)) continue;
      const yaw = s.gameCamera.rotation.y, x = p.x - h.x || 0.01, z = p.z - h.z;
      const ahead = -x * Math.sin(yaw) - z * Math.cos(yaw), right = x * Math.cos(yaw) - z * Math.sin(yaw);
      const way = Math.abs(ahead) > Math.abs(right) ? (ahead > 0 ? 'moveF' : 'moveB') : right > 0 ? 'moveR' : 'moveL';
      setIntent(way, true);
      if (h.kind !== 'fire' && out > 0.8) { setIntent('dodge', true); m.dodges += 1; }
      return 'dodge';
    }
    const near = list.filter((t) => t.d < 9).length;
    if (s.ember >= 100 && !s.beastFormActive && (near >= (mind.eager ? 1 : 2) || list.some((t) => t.boss && t.d < 14)) && nowMs > roarUntil) {
      roarUntil = nowMs + 4000;
      if (GameMethods.powers?.awaken()) m.roars += 1;
    }
    if (!list.length) {
      if (home && !mind.stay) {
        const d = Math.hypot(home.x - p.x, home.z - p.z);
        if (d > 3.5) { const gap = lookAt(home.x, home.z, p.y + 0.6, dt); if (gap < 0.5) setIntent('moveF', true); return 'home'; }
      }
      return 'idle';
    }
    // The nearest, with one already winding up beside us taken first.
    list.sort((a, b) => (a.d - (a.e.windupUntil > wnow ? 1.5 : 0)) - (b.d - (b.e.windupUntil > wnow ? 1.5 : 0)));
    const t = list[0];
    const gap = lookAt(t.pos.x, t.pos.z, t.pos.y + 0.6, dt);
    const stand = t.boss ? (t.up > 5 ? 8 : 2.6) : k.stand;
    if (nowMs > nextStrafe) { strafe = rng() < 0.5 ? 'moveL' : 'moveR'; nextStrafe = nowMs + 700 + rng() * 900; if (rng() > k.roam) strafe = null; }
    if (t.d > stand) { if (gap < 0.6) setIntent('moveF', true); } else if (t.d < 1.3) setIntent('moveB', true);
    if (t.d < 6 && strafe) setIntent(strafe, true);
    // A beast form's own power: held a moment and let go, whenever something is near enough to be worth it.
    if (s.beastFormActive && k.power !== 0 && !held && t.d < 9 && gap < 0.6 && nowMs > nextPower) { nextPower = nowMs + 2900; s.pressPrimary?.(0, 'mouse'); held = true; holdUntil = nowMs + 760; m.powers += 1; }
    if (held && s.beastFormActive) {
      if (nowMs >= holdUntil) { s.releasePrimary?.('mouse'); held = false; nextClick = nowMs + 200; }
      return 'charge';
    }
    if (held) {
      if (nowMs >= holdUntil && t.d < 4.3 && gap < 0.6) { s.releasePrimary?.('mouse'); held = false; m.heavies += 1; nextClick = nowMs + 260; }
      return 'charge';
    }
    // Hurt, it steps back and drinks; the drink takes a moment, and it does not swing in it.
    if (s.drinkingUntil > wnow) { for (const i of ['moveF', 'moveL', 'moveR']) setIntent(i, false); setIntent('moveB', true); return 'drink'; }
    if (s.flasks > 0 && s.playerHealth < s.maxHealth * k.drinkAt && !s.beastFormActive && casting < 0 && !guardTo && nowMs > nextDrink) { nextDrink = nowMs + 1500; m.drinks += 1; drink(); return 'drink'; }
    // Behind the guard, or with a great spell gathering, the blade waits.
    if (guardTo || casting >= 0) return 'guard';
    if (nowMs >= nextClick && gap < 0.7) {
      if (t.d < 4.4 && nowMs > nextCast + 1500 && s.mana > 40 && rng() < k.cast * 0.5) { nextCast = cast(nowMs, rng() < k.great) + 700; nextClick = castTo + 280; } // close by too, now and then
      else if (t.d < 4.4 && !(t.up > 4)) {
        s.pressPrimary?.(0, 'mouse'); m.swings += 1;
        nextClick = nowMs + k.clickMs * (0.85 + rng() * 0.3);
        if (rng() < k.heavy * 0.3 && !s.beastFormActive) { held = true; holdUntil = nowMs + 760; } else s.releasePrimary?.('mouse');
      } else if (t.d < 20 && nowMs > nextCast && rng() < k.cast) {
        nextCast = cast(nowMs, rng() < k.great) + 700; nextClick = castTo + 280;
      } else nextClick = nowMs + 120;
    }
    return 'fight';
  }
  return { tick, walk, mind, m, release, targets };
}

export { mobsQuery, S, body, bossCombat, HEARTH_BRAZIER, isHostile };
