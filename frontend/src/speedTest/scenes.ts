// scenes.ts: the speed test plays by itself. The places and the crowds are those of scripts/perf/_scenes.mjs, so that a
// phone's numbers and the Mac runner's are of the same scenes. Every press goes in where a key's or a thumb's does.
import { ecs, mobsQuery } from '../ecs/world.ts';
import { deedEvent } from '../input/bindings.ts';
import { setIntent } from '../input/inputState.ts';
import { newBook } from '../powers/book.ts';
import { CAST } from '../powers/elements.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { SceneId } from './result.ts';

/** The square at the village's middle, a little over the ground. */
const SQUARE = { x: 0, y: 56, z: 6 };
const NIGHT_MOBS = 20;
/** Enough to fill the view, few enough that the spells and not the crowd are what is timed. */
const FIGHT_MOBS = 10;
const CROWD = ['zombie', 'skeleton', 'spider', 'zombie', 'skitterling'];
/** From midnight, as the store has it: a morning, and midnight. */
const DAY = 0.45, NIGHT = 0;

const store = useGameStore.getState;
const body = () => store().playerRigidBodyRef!.current!;
const wait = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });

/** Turns the player's head: `heading` on the compass, 0 north and 90 east, `pitch` up. Degrees. */
export function look(heading: number, pitch = 0) {
  const cam = store().gameCamera;
  if (!cam) return;
  cam.rotation.order = 'YXZ';
  cam.rotation.set((pitch * Math.PI) / 180, (-heading * Math.PI) / 180, 0);
  cam.updateMatrixWorld();
}
const hostiles = () => [...mobsQuery].filter((e) => (e.health ?? 0) > 0 && !e.passive && !e.isNPC && e.position);
const clear = () => { for (const e of hostiles()) ecs.remove(e); };

/** By day on the square, facing north, nobody about. */
export function home() {
  store().setTimeOfDay(DAY);
  clear();
  body().setTranslation(SQUARE, true);
  body().setLinvel?.({ x: 0, y: 0, z: 0 }, true);
  look(0);
}

/** Hostiles round the player on a spiral, so every run stands them in the same places. `tough`: no blow of the scene fells one. */
function surround(want: number, tough = false) {
  const s = store(), b = body().translation(), was = new Set(hostiles());
  let made = 0;
  for (let i = 0; i < want * 4 && made < want; i++) {
    const a = i * 2.399963, r = 7 + (i % 12), x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r, y = s.getMobFloor?.(x, z, b.y - 1);
    if (typeof y === 'number' && Number.isFinite(y) && s.spawnMob?.(x, z, CROWD[made % CROWD.length], y)) made += 1;
  }
  if (tough) for (const e of hostiles()) if (!was.has(e)) e.health = e.maxHealth = 1e6;
  return made;
}

/** The view on whoever is nearest. */
function aim() {
  const b = body().translation();
  const near = hostiles().toSorted((p, q) => Math.hypot(p.position.x - b.x, p.position.z - b.z) - Math.hypot(q.position.x - b.x, q.position.z - b.z))[0];
  if (!near) return;
  const dx = near.position.x - b.x, dz = near.position.z - b.z;
  look((Math.atan2(dx, -dz) * 180) / Math.PI, -Math.min(40, (Math.atan2(0.7, Math.hypot(dx, dz)) * 180) / Math.PI));
}
const key = (code: string, type: 'keydown' | 'keyup') => window.dispatchEvent(deedEvent(type, code, code.slice(-1).toLowerCase()));
async function press(code: string, ms = 60) { key(code, 'keydown'); await wait(ms); key(code, 'keyup'); }

/** Runs `turn` over and over until told to stop. */
function going(turn: () => Promise<void>) {
  let on = true;
  const round = async () => { while (on) await turn(); };
  round().catch(() => {});
  return () => { on = false; };
}

/** Brings the player there and starts what they do; gives back what ends it. */
export const PLAY: Record<SceneId, () => Promise<() => void>> = {
  /** North out of the village, and round whatever is in the way. */
  async walk() {
    home();
    await wait(800); // onto their feet
    setIntent('moveF', true);
    let heading = 0, { x, z } = body().translation();
    const stop = going(async () => {
      await wait(1000);
      const now = body().translation();
      if (Math.hypot(now.x - x, now.z - z) < 1.5) { look(heading = (heading + 70) % 360); setIntent('jump', true); await wait(80); setIntent('jump', false); }
      ({ x, z } = now);
    });
    return () => { stop(); setIntent('moveF', false); setIntent('jump', false); };
  },
  /** Ten that do not fall, the sword, and the storm as fast as it can be thrown: the quick one, and the great one held. */
  async fight() {
    home();
    await wait(1500);
    surround(FIGHT_MOBS, true);
    const stop = going(async () => {
      aim();
      await press('Digit3');
      await press('KeyT', 40);
      await wait(260);
      aim();
      await press('KeyT', 40);
      await press('KeyF', 420);
      await wait(260);
    });
    return () => { stop(); key('KeyF', 'keyup'); clear(); };
  },
  /** Twenty at midnight. */
  async night() {
    home();
    await wait(1500);
    store().setTimeOfDay(NIGHT);
    look(0, -5);
    surround(NIGHT_MOBS);
    await wait(2000);
    return () => { clear(); store().setTimeOfDay(DAY); };
  },
  again: () => PLAY.walk(),
};

/** The player stays whole, never runs out of mana, and has every element in hand. */
export function keepUp() {
  useGameStore.setState({ runeBook: { ...newBook(), open: [...CAST] } });
  const beat = setInterval(() => { const s = store(); useGameStore.setState({ playerHealth: s.maxHealth, mana: s.maxMana ?? s.mana }); }, 100);
  return () => clearInterval(beat);
}

/** Waits until the land round the player has stopped arriving: `calm` ms with no new piece, `most` at the longest. */
export async function settled(calm = 2500, most = 45000) {
  let count = -1, since = performance.now();
  for (const until = since + most; performance.now() < until && performance.now() - since < calm;) {
    const n = store().getGeneratedChunks?.().size ?? 0;
    if (n !== count) { count = n; since = performance.now(); }
    await wait(150);
  }
}
