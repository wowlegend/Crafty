// tales.ts: four people in the village each have a story that ends at a statue. Talk to one and it begins; the compass shows
// the statue; what is found there is not what they thought; and back home it has an end. A story is the world's, like the
// secret it leads to: in the missions' records' `tales`, by who tells it.
import { act, leadsWorld, onAct } from '../../net/role.ts';
import { me } from '../../net/players.ts';
import type { GameState } from '../../store/gameState.ts';
import type { NeighbourRole } from '../../world/hubLayout.ts';
import type { LandmarkKind } from '../../world/landmarkDesigns.ts';
import type { Flat } from '../../types/place.ts';
import type { MissionDeps } from '../types.ts';
import { hasPower } from '../../travel/powers.ts';
import { darkBefore } from '../../game/fireOut.ts';
import { mended, PIECES } from '../../game/story.ts';
import { OPEN, type Shared } from './kind.ts';
import { statueAt, statuesNear, type Statue } from './statues.ts';

export type Teller = NeighbourRole;
type Game = Pick<GameState, 'questSpine' | 'level' | 'missions'>;
/** Who tells each, the statue it leads to, when they bring it up, and what it pays at the end. */
export const TALES: Readonly<Record<Teller, { statue: LandmarkKind; ready: (s: Game) => boolean; xp: number; coins: number }>> = {
  guide: { statue: 'owl', ready: (s) => mended(s.missions) > 0, xp: 120, coins: 20 },
  // Every one can be finished when it is told: the wind wants a kite, the riddles storm.
  healer: { statue: 'head', ready: () => hasPower('glider'), xp: 120, coins: 20 },
  merchant: { statue: 'king', ready: (s) => mended(s.missions) > 0 && (s.level ?? 1) >= 3, xp: 120, coins: 40 },
  // The knight is the hardest of them, and the one furthest off.
  smith: { statue: 'guardian', ready: (s) => mended(s.missions) > 0 && (s.level ?? 1) >= 4, xp: 160, coins: 40 },
};
const TELLERS = Object.keys(TALES) as Teller[];
/** A story's record: the statue it leads to, and how far it is: 1 told, 2 found, 3 ended. */
interface Tale { to: string; n: 1 | 2 | 3 }
const FAR_M = 1600, HOME_M = 60;
const taleOf = (raw: unknown): Tale | null => {
  const r = raw as Partial<Tale> | null | undefined;
  return r && typeof r === 'object' && typeof r.to === 'string' && (r.n === 1 || r.n === 2 || r.n === 3) ? { to: r.to, n: r.n } : null;
};

export function makeTales({ getState, setState, now }: Pick<MissionDeps<GameState>, 'getState' | 'setState' | 'now'>, { found, say, sound, once, later }: Shared) {
  let told: Partial<Record<Teller, number>> = {}; // how far this browser has shown each
  const record = () => (getState().missions?.tales ?? {}) as Readonly<Record<string, unknown>>;
  const tale = (who: Teller) => taleOf(record()[who]);
  const keep = (who: Teller, t: Tale) => setState({ missions: { ...getState().missions, tales: { ...record(), [who]: t } } });
  /** Every statue each could lead to, the nearest to the Hearth first. They never move, and to look the land over for them takes milliseconds: once a world. */
  let land: Partial<Record<Teller, readonly Statue[]>> = {};
  /** The nearest statue to the Hearth it can still lead to. */
  const statueFor = (who: Teller) => (land[who] ??= statuesNear({ x: 0, z: 0 }, FAR_M, [TALES[who].statue]).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))).find((s) => found(s.key) < OPEN) ?? null;
  const waiting = (who: Teller) => !tale(who) && TALES[who].ready(getState()) && !!statueFor(who);
  /** The ring stands whole and its story is over: once each, they speak of nothing else. */
  const speaksOfRing = (who: Teller) => {
    const { mend, giant, tales } = (getState().missions ?? {}) as Record<string, Record<string, unknown> | undefined>;
    return PIECES.every((id) => (mend?.ring as Record<string, unknown> | undefined)?.[id] === true) && giant?.owed !== true && !(tales?.whole as Record<string, unknown> | undefined)?.[who];
  };
  /** The morning after the fire went out and was brought back, the first time it does: once each. */
  const speaksOfDark = (who: Teller) => { const s = getState(); return darkBefore(s) && !(record().dark as Record<string, unknown> | undefined)?.[who]; };
  const card = (who: Teller, mode: 'offer' | 'wait' | 'done' | 'whole' | 'dark') => setState({ spineCard: { mode, index: -1, at: now(), tale: who } });

  onAct('missions.tales', (args, by) => {
    const who = TELLERS.find((x) => x === args?.who);
    if (!who || Math.hypot(by.x, by.z) > HOME_M * 2) return;
    if (args?.step === 'whole' || args?.step === 'dark') { setState({ missions: { ...getState().missions, tales: { ...record(), [args.step]: { ...record()[args.step] as object, [who]: true } } } }); return; }
    const t = tale(who), to = !t && args?.step === 'begin' ? statueFor(who) : null;
    if (to) keep(who, { to: to.key, n: 1 });
    else if (t?.n === 2 && args?.step === 'end') keep(who, { ...t, n: 3 });
  });

  return {
    tale,
    /** Talk to the villager of `role`: true when their story was the whole of it. `brief`: only where it begins or ends, for one who
     *  has already reminded the player of something else. */
    talk(role: NeighbourRole | undefined, brief = false): boolean {
      const who = TELLERS.find((x) => x === role);
      if (!who) return false;
      if (!brief && speaksOfRing(who) && !getState().siege) { card(who, 'whole'); act('missions.tales', { who, step: 'whole' }); return true; }
      if (!brief && speaksOfDark(who)) { card(who, 'dark'); act('missions.tales', { who, step: 'dark' }); return true; }
      const t = tale(who);
      if (t?.n === 3) return false;
      if (t?.n === 2) { card(who, 'done'); act('missions.tales', { who, step: 'end' }); return true; }
      if (t) { if (!brief) card(who, 'wait'); return !brief && who === 'guide'; }
      if (!waiting(who) || getState().siege) return false; // the night has them all busy
      card(who, 'offer');
      act('missions.tales', { who, step: 'begin' });
      return true;
    },
    /** Where the story under way leads now: a statue, or back to who told it. */
    leads(): (Flat & { of: Teller; to: Teller | null }) | null {
      for (const who of TELLERS) {
        const t = tale(who), s = t?.n === 1 ? statueAt(t.to) : null;
        if (s) return { x: s.x, z: s.z, of: who, to: null };
        if (t?.n === 2) return { x: 0, z: 0, of: who, to: who };
      }
      return null;
    },
    /** Who has a story and has not told it yet. */
    untold: () => (getState().siege ? null : TELLERS.find(waiting) ?? null),
    /** A statue gave up its secret. The leader moves the story that leads there; `after` ms on, everyone there finds what else there was. */
    opened(key: string, here: boolean, after: number) {
      for (const who of TELLERS) {
        const t = tale(who);
        if (t?.to !== key || t.n !== 1) continue;
        if (here) later(after, () => setState({ missionCard: { id: `tale.${who}.found`, at: now() } }));
        if (leadsWorld()) keep(who, { ...t, n: 2 });
      }
    },
    /** Four times a second: someone at home has something to say. */
    tick() {
      const p = me();
      if (Math.hypot(p.x, p.z) > HOME_M || getState().isDay === false) return;
      for (const who of TELLERS) if (waiting(who) && once(`tale ${who}`)) { say(`tale.${who}.heard`); return; }
    },
    changed() {
      for (const who of TELLERS) {
        const n = tale(who)?.n ?? 0, was = told[who] ?? 0;
        told[who] = n;
        if (n !== 3 || was === 3) continue;
        const p = me(), s = getState();
        if (Math.hypot(p.x, p.z) > HOME_M * 2 && !leadsWorld()) continue;
        s.grantXP(TALES[who].xp, 'Quest');
        s.addCoins(TALES[who].coins);
        if (who === 'guide') { // he blows it, and is answered
          sound('tinWhistle', p, 1, 40);
          later(2200, () => sound('owlCall', { x: p.x + 14, y: p.y + 10, z: p.z - 14 }, 0.92, 90));
        }
      }
    },
    reset() { land = {}; told = Object.fromEntries(TELLERS.map((who) => [who, tale(who)?.n ?? 0])); },
  };
}
