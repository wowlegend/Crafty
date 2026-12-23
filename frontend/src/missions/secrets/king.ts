// king.ts: the fallen king's head asks riddles, and is answered with magic: a spell cast at him is the word it is made of.
// Three right, and the stone he lost is back in his crown. A player who has not the power yet is told to come back.
import type { Cast } from '../../powers/elements.ts';
import { me } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import { film } from '../shot.ts';
import type { Flat, Point } from '../../types/place.ts';
import type { Statue } from './statues.ts';
import { fromStatue, OPEN, type Kind, type Shared } from './kind.ts';

/** The answers, in the order he asks: the lines are `secret.king.1` to `.3`. */
export const ANSWERS: readonly Cast[] = ['fire', 'frost', 'storm'];
/** His face and the empty setting in his crown, in the statue's frame: metres right, up, front. */
export const FACE = Object.freeze({ x: 0.2, up: 5.2, z: -5 });
export const SETTING = Object.freeze({ x: -0.41, up: 9.04, z: -5 });
/** Where the answers hang once given, over his table; how long before they fly to the crown, and until they are there, ms. */
export const HANG = Object.freeze({ x: 0, up: 3.3, z: 0 });
export const FLY = Object.freeze({ from: 900, to: 2500 });

/** How near he speaks and is answered; how far off his face a spell may be aimed; how often he says a riddle again. */
const HEAR_M = 15, AIM_M = 4, AGAIN_MS = 24000;

/** Whether a cast from `from` along `dir` is said to his face. */
export function saidTo(s: Statue, from: Point, dir: Point): boolean {
  const f = fromStatue(s, FACE), dx = f.x - from.x, dy = s.y + FACE.up - from.y, dz = f.z - from.z;
  const along = dx * dir.x + dy * dir.y + dz * dir.z;
  return along > 0 && along < HEAR_M + 12 && Math.hypot(dx - dir.x * along, dy - dir.y * along, dz - dir.z * along) < AIM_M;
}

export function makeKing({ found, ask, last, away, say, sound, once, later }: Shared) {
  let spoke = -1e9, saying = ''; // when he last asked this player, and what
  const at = (s: Statue, p: Flat & { up: number }) => ({ ...fromStatue(s, p), y: s.y + p.up });
  const speak = (s: Statue, n: number) => {
    spoke = worldNow(); saying = `${s.key} ${n}`;
    useGameStore.setState({ missionCard: { id: `secret.king.${(n + 1) as 1 | 2 | 3}`, at: spoke } });
    sound('stoneVoice', at(s, FACE), 1 - 0.06 * n, 40);
    if (!useGameStore.getState().runeBook.open.includes(ANSWERS[n]) && once(`${s.key} later ${n}`)) say('secret.king.later');
  };
  const run: Kind = {
    kind: 'king',
    prizeIn: FLY.to + 900,
    prize: { rune: 'secret.king.rune', coins: 'secret.king.coins' },
    tick(s, d) {
      const n = found(s.key);
      if (n >= ANSWERS.length || d > HEAR_M) return;
      const again = saying === `${s.key} ${n}`;
      // The next one waits for the last answer to be seen.
      if (worldNow() - spoke > (again ? AGAIN_MS : saying.startsWith(s.key) ? 2600 : 0)) speak(s, n);
    },
    changed(s, n, here) {
      if (!here) return;
      spoke = worldNow();
      sound('rune', at(s, HANG), 0.8 + 0.15 * n, 40);
      if (n < OPEN) return;
      sound('stoneLaugh', at(s, FACE), 1, 60);
      useGameStore.setState({ missionCard: null }); // the picture is of his crown
      later(FLY.to + 900, () => useGameStore.setState({ missionCard: { id: 'secret.king.won', at: worldNow() } }));
      film([{ from: at(s, { x: 2.6, up: 3.4, z: 5.4 }), to: at(s, { x: 1, up: 5.6, z: 2.6 }), look: at(s, HANG), lookTo: at(s, { ...SETTING, up: SETTING.up - 1.4 }), ms: FLY.to + 900, title: 'secret.king.won' }]);
    },
    asked: (s, n, by, said) => {
      if (n >= ANSWERS.length || away(by, s) > HEAR_M + 5 || said !== ANSWERS[n]) return null;
      return n + 1 === ANSWERS.length ? last('king') : n + 1;
    },
    cast(s, el, from, dir) {
      const n = found(s.key);
      if (n >= ANSWERS.length || saying !== `${s.key} ${n}` || away(me(), s) > HEAR_M || !saidTo(s, from, dir)) return;
      if (el === ANSWERS[n]) { ask(s, el); return; }
      say('secret.king.no');
      sound('stoneVoice', at(s, FACE), 0.72, 40);
      spoke = worldNow();
    },
  };
  /** How long ago he last spoke to this player, ms. */
  return { ...run, quiet: () => worldNow() - spoke };
}
