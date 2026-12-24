// _lordScene.js: a lord of the dark (src/night/lords), fought to its end or the player's: `playtest.mjs lord --query '&lords=1' --natures stone,twice
// --body geodolith --n 5 --level 6 --skill new,steady`. Night `n` falls with that lord already chosen and its hour already late, so it comes at once.
import { makeBot, mobsQuery, S, HEARTH_BRAZIER } from './_bot.js';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { on, EVENTS } from '../../src/game/eventBus.ts';
import { HALF_CYCLE_UNITS } from '../../src/game/dayNight.js';
import { setSimSeed } from '../../src/game/simRandom.js';
import { loadNight } from '../../src/night/nightLoader.js';
import { placesAt } from '../../src/game/soulbind.ts';
import { lordOf } from '../../src/night/lords/rules.ts';
import { said } from '../../src/night/lords/fight.ts';

const clock = window.__clock, now = () => performance.now(), r1 = (x) => +x.toFixed(1), r2 = (x) => +x.toFixed(2);
const step = async (ms, stepMs) => { for (let t = 0; t < ms; t += stepMs) await clock.step(stepMs); };

/** What somebody who read its line does about it, as changes to the robot's numbers (_bot.js SKILLS): a new player, half as well. */
const READS = { stone: { heavy: 1.6 }, mirrored: { heavy: 1.4, cast: 0.03 }, thieving: { heavy: 1.1 }, thirsting: { heavy: 0.6 }, unburnt: { el: 'frost' } };
const reads = (natures, skill) => { const all = Object.assign({}, ...natures.map((n) => READS[n])); return skill === 'new' ? { ...(all.heavy ? { heavy: all.heavy / 2 } : null) } : all; };

async function lord({ skill, seed, stepMs, tune, n = 1, level = 1, weapon = null, natures = null, form = null, relic = null, seconds = 260 }) {
  setSimSeed(seed);
  clock.seed(seed);
  await loadNight();
  const chosen = lordOf({ seed, night: n }), coming = { ...chosen, ...(natures ? { natures } : null), ...(form ? { type: form } : null) };
  useGameStore.setState({ hearthLit: true, hearthFlame: 1, nightCount: n - 1, lords: { coming, marks: [], tally: {} } });
  for (let i = 0; i < 200 && S().level < level; i++) S().grantXP?.(50, 'test');
  if (weapon) useGameStore.setState((s) => ({ equipment: { ...s.equipment, weapon } }));
  if (relic) useGameStore.setState((s) => ({ equipment: { ...s.equipment, relic } }));
  if (level >= 8) useGameStore.setState((s) => ({ equipment: { ...s.equipment, head: 'Iron Helmet', chest: 'Iron Chestplate', boots: 'Iron Boots' } }));
  useGameStore.setState({ binds: placesAt(level) });
  await step(4 * stepMs, stepMs);
  for (let i = 0; i < 60 && S().runeBook.owed.length; i++) { S().offerRunes(); const o = S().runeBook.offer; if (!o?.length) break; S().takeRune(o[0]); }
  S().setGameTime(HALF_CYCLE_UNITS - 1);
  S().setGameTime((t) => t + 2);
  await step(200, stepMs);
  S().setGameTime((t) => t + HALF_CYCLE_UNITS * 0.7);
  useGameStore.setState((s) => ({ playerHealth: s.maxHealth, mana: s.maxMana ?? s.mana, _spawnTime: 0 }));
  const lords = () => mobsQuery.entities.filter((e) => e.missionLord && e.health > 0 && !e.dyingUntil);
  const bot = makeBot({ skill, seed, tune: { ...reads(coming.natures, skill), ...tune }, home: { x: HEARTH_BRAZIER.x, z: HEARTH_BRAZIER.z }, leash: 26 });
  let t0 = null, lowest = 1, full = 0, hurt = 0, damage = 0, won = false, hp = 1, bodies = 0, flame = 1, last = -Infinity;
  const deeds = {}, off = on(EVENTS.siegeBroken, () => { won = true; }), begun = now();
  while (now() - begun < seconds * 1000) {
    const up = lords();
    if (up.length && t0 === null) { t0 = now(); full = up[0].maxHealth; damage = up[0].damage; }
    if (t0 !== null && (!up.length || !S().isAlive)) break;
    bot.tick(now(), stepMs / 1000);
    await clock.step(stepMs);
    const h = S().playerHealth / S().maxHealth;
    if (h < hp - 0.001) hurt += 1;
    hp = h; lowest = Math.min(lowest, h); bodies = Math.max(bodies, up.length); flame = Math.min(flame, S().hearthFlame ?? 1);
    if (said.at !== last) { last = said.at; deeds[said.deed] = (deeds[said.deed] ?? 0) + 1; }
  }
  bot.release();
  off();
  const fell = !S().isAlive, left = lords().reduce((k, e) => k + e.health, 0);
  await step(1500, stepMs);
  const { coming: next, marks } = S().lords;
  return { won, sec: t0 === null ? null : r1((now() - 1500 - t0) / 1000), lowest: r2(Math.max(0, lowest)), hurt, fell, left: Math.round((100 * left) / Math.max(1, full)), body: coming.type, natures: coming.natures.join('+'), full, damage, max: S().maxHealth, bodies, flame, deeds, next: next && `${next.natures.join('+')} beat ${next.beat}`, stones: marks.length, relic: S().equipment.relic };
}
export const SCENES = { lord };
