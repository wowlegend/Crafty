// pace.js: what a step of play costs, the same in every build: a look round the village, a run round it with the land coming
// in, and a fight with a dozen monsters. The page's own time a step is the middle of many, so a pause for rubbish or a busy
// machine does not count; what is drawn is counted, and is the same at every run.
import { S, body } from './see.js';

const DEG = Math.PI / 180;
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

export async function pace(player, clock, drawn) {
  const { hands, step } = player;
  const stay = { isAlive: true, isPlayerInvincible: () => true };
  const part = async (n, each) => {
    const ms = [], calls = [], triangles = [];
    for (let i = 0; i < n; i++) {
      each(i);
      Object.assign(drawn, { calls: 0, triangles: 0 });
      await step();
      ms.push(clock.spent()); calls.push(drawn.calls); triangles.push(drawn.triangles);
    }
    hands.rest();
    return { ms: middle(ms), calls: middle(calls), triangles: Math.round(middle(triangles)) };
  };
  S().setGameTime?.(100); // by day
  window.useGameStore.setState(stay);
  await step(150); // what comes in after the title has come in
  const stand = await part(180, () => hands.turn(2 * DEG, 0));
  const run = await part(450, (i) => { hands.move({ f: 1 }); hands.jump(i % 20 < 2); hands.turn(0.8 * DEG, 0); });
  const at = body();
  for (let i = 0; i < 12; i++) S().spawnMob?.(at.x + 7 * Math.cos(i * 30 * DEG), at.z + 7 * Math.sin(i * 30 * DEG), ['zombie', 'skeleton', 'spider'][i % 3]);
  await step(20);
  const fight = await part(240, (i) => { hands.turn(3 * DEG, 0); if (i % 9 === 0) hands.primary(true); if (i % 9 === 2) hands.primary(false); });
  return { stand, run, fight };
}
