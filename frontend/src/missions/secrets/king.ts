// king.ts: the fallen king's head asks riddles, and is answered with magic: a spell cast at him is the word it is made of.
// Three right, and the stone he lost is back in his crown. A player who has not the power yet is told to come back.
import type { Cast } from '../../powers/elements.ts';
import { me } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldNow } from '../../game/worldClock.ts';
import { film } from '../shot.ts';
import type { Flat, Point } from '../../types/place.ts';
import type { Statue } from './statues.ts';
import { aimedAt, eyeAt, fromStatue, OPEN, type Kind, type Shared } from './kind.ts';

/** The answers, in the order he asks: the lines are `secret.king.1` to `.3`. */
export const ANSWERS: readonly Cast[] = ['fire', 'frost', 'storm'];
/** His face and the empty setting in his crown, in the statue's frame: metres right, up, front. */
export const FACE = Object.freeze({ x: 0.2, up: 5.2, z: -5 });
export const SETTING = Object.freeze({ x: -0.41, up: 9.04, z: -5 });
/** Where the answers hang once given, over his table; how long before they fly to the crown, and until they are there, ms. */
export const HANG = Object.freeze({ x: 0, up: 3.3, z: 0 });
export const FLY = Object.freeze({ from: 900, to: 2500 });

/** How near he speaks; how much further off he is answered, from behind his head too; how far off it a spell may be aimed; how often he says a riddle again. */
const HEAR_M = 15, FURTHER_M = 10, AIM_M = 4, AGAIN_MS = 24000;
/** His head is a rock ten metres high: whoever throws at any of it has answered him, and one who threw at his brow five times was told nothing at all. */
const HEAD_UP = [2.4, FACE.up, 8] as const;

/** Whether a cast from `from` along `dir` is said to him. */
const saidTo = (s: Statue, from: Point, dir: Point) => HEAD_UP.some((up) => aimedAt({ ...fromStatue(s, FACE), y: s.y + up }, from, dir, HEAR_M + 12 + FURTHER_M, AIM_M));

export function makeKing({ found, ask, last, away, sees, say, sound, once, later }: Shared) {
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
      if (n >= ANSWERS.length || d > HEAR_M || me().y < s.y - 6 || me().y > s.y + 24) return; // the Sunken Bell's halls lie under one of them, and the islands of the Lantern Road hang over
      const told = useGameStore.getState().missionCard;
      if (told && !told.id.startsWith('secret.king')) return; // the bell begins before him, and has its say first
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
      if (!sees(s)) return;
      useGameStore.setState({ missionCard: null }); // the picture is of his crown
      later(FLY.to + 900, () => useGameStore.setState({ missionCard: { id: 'secret.king.won', at: worldNow() } }));
      film([{ from: eyeAt(s, 2.6, 3.4, 5.4), to: eyeAt(s, 1, 5.6, 2.6), look: at(s, HANG), lookTo: at(s, { ...SETTING, up: SETTING.up - 1.4 }), ms: FLY.to + 900, title: 'secret.king.won' }]);
    },
    asked: (s, n, by, said) => {
      if (n >= ANSWERS.length || away(by, s) > HEAR_M + FURTHER_M + 5 || said !== ANSWERS[n]) return null;
      return n + 1 === ANSWERS.length ? last('king') : n + 1;
    },
    cast(s, el, from, dir) {
      const n = found(s.key);
      if (n >= ANSWERS.length || saying !== `${s.key} ${n}` || away(me(), s) > HEAR_M + FURTHER_M || !saidTo(s, from, dir)) return;
      if (el === ANSWERS[n]) { ask(s, el); return; }
      say('secret.king.no');
      sound('stoneVoice', at(s, FACE), 0.72, 40);
      spoke = worldNow();
    },
  };
  /** How long ago he last spoke to this player, ms. */
  return { ...run, quiet: () => worldNow() - spoke };
}
