// eliteLook.js — elites you can see on every tier (encounters-siege plan Move E).
//
// THE BLOOD MOON'S RANKS wear crystal, not ember: shards of blood red, each a box whose `shard` MobModel draws as a
// stretched octahedron. Its monsters grow three ragged ones from the head; a lord wears a ring of them as a crown, with
// more breaking through its shoulders and back, and stands a third taller (rankStature). Their red edge, their eyes and
// their darker coat are render/feedbackGrammar.js's and render/mobTones.js's.
//
// An ember-touched elite wears a three-box ember crest above its head; the siege captain adds a two-box banner (a pole
// and a flag) on its back. The boxes are game/mobFeatures.js's vocabulary ({ pos, box, tone }) in the body-local frame,
// so MobModel draws them with the mob's own toon material and ink hull; each is marked `elite`, so it casts no shadow:
// they are small, and each would otherwise add a shadow-map draw. The crest's tone is 'ember' (featureColor), with a
// warm emissive under the bloom threshold, so it reads at night without competing with the eyes, a mob's only glow.
// The crest is sized to the head and seated clear of what the head already wears (SEAT); a type whose own head boxes
// are a crest (the ember husk's charred crown, marked `crest` in mobFeatures) wears that crest in ember instead, so the
// two never stack. tests/gates/elite-clearance-gates.test.js holds every hostile type to this, and the nametag over it.
import { MOB_TYPES } from '../game/mobTypes.js';
import { mobFeatures } from '../game/mobFeatures.js';
import { isBloodRank } from '../game/eliteRank.js';

const CREST_HEAD_W = 0.7; // the crest is authored on a zombie's 0.7 m head and scales with the head's width
// Where the crest sits on a head that already wears something, in fractions of the head: `back` toward the head's back
// (behind a duskhound's ears and a skitterling's antennae, which rise from its front half), `spread` its side boxes'
// offset (0.3 by default; between the ears), `lift` its base over the head's top (onto the moss brute's crown).
const SEAT = {
  duskhound: { back: 0.3, spread: 0.17 },
  skitterling: { back: 0.3 },
  moss_brute: { lift: 0.2 },
};

/** The glow of an elite's crest, by its tone: under the bloom's threshold, so it reads at night without competing with the
 *  eyes. */
export const crestGlow = (tone) => (tone === 'ember' ? '#FF7A2A' : tone === 'blood' ? '#FF1428' : '#000000');

/** How tall a rank stands. */
export const LORD_SCALE = 1.35;
const FEET_M = 0.5; // a mob's origin over the ground (systems/spawnMob.js): scaled about it, a lord's feet would sink
const STATURE = Object.freeze({ scale: 1, position: Object.freeze([0, 0, 0]) });
const LORD_STATURE = Object.freeze({ scale: LORD_SCALE, position: Object.freeze([0, FEET_M * (LORD_SCALE - 1), 0]) });
/** The scale and the lift MobModel draws a body of `rank` at, its feet on the ground. */
export const rankStature = (rank) => (rank === 'bloodlord' ? LORD_STATURE : STATURE);

const shard = (on, pos, box, rot) => ({ on, pos, box, rot, tone: 'blood', elite: true, shard: true });
const ember = (pos, box) => ({ on: 'head', pos, box, tone: 'ember', elite: true });
// The crown's shards round the head, from the front: each one's height, the tallest over the brow.
const CROWN = [0.66, 0.38, 0.52, 0.34, 0.34, 0.52, 0.38];
const CROWN_LEAN = 0.3; // radians outward

/**
 * What `rank` (game/eliteRank.js) puts on a body of dims `d`: a crest on the head; a captain's banner; a lord's crown, and
 * the shards through its shoulders. Each box says what it hangs `on`, 'head' or 'chest', so an authored body carries it on
 * that bone (render/RankWear.jsx). `d` may give the chest's own measures (`chestTop`, `chestW`, `chestBack`); a box body's
 * are its body's. `seat` moves the crest clear of what a box head wears.
 */
export function rankFeatures(rank, d, seat = {}) {
  const k = d.headW / CREST_HEAD_W;
  const top = d.bodyH + d.headH * (1 + (seat.lift ?? 0));
  const z = d.bodyD / 3 - (seat.back ?? 0) * d.headD; // the head's centre (MobModel), moved back
  const { chestTop = d.bodyH, chestW = d.bodyW, chestBack = -d.bodyD / 2 } = d;
  if (rank === 'blood') {
    const x = (seat.spread ?? 0.3) * d.headW;
    return [
      shard('head', [0, top + 0.15 * k, z], [0.18 * k, 0.54 * k, 0.18 * k], [-0.12, 0, 0.06]),
      shard('head', [-x, top + 0.08 * k, z], [0.15 * k, 0.4 * k, 0.15 * k], [0, 0, 0.42]),
      shard('head', [x, top + 0.06 * k, z], [0.15 * k, 0.33 * k, 0.15 * k], [0, 0, -0.5]),
    ];
  }
  if (rank === 'bloodlord') {
    const out = [];
    const rx = (seat.spread ?? 0.4) * d.headW, rz = 0.38 * d.headD;
    CROWN.forEach((h, i) => {
      const a = (i / CROWN.length) * Math.PI * 2, sin = Math.sin(a), cos = Math.cos(a);
      out.push(shard('head', [sin * rx, top + h * k * 0.2, z + cos * rz], [0.17 * k, h * k, 0.17 * k], [cos * CROWN_LEAN, 0, -sin * CROWN_LEAN]));
    });
    for (const side of [-1, 1]) {
      out.push(
        shard('chest', [side * chestW * 0.42, chestTop, chestBack * 0.2], [0.2 * k, 0.6 * k, 0.2 * k], [-0.2, 0, -side * 0.6]),
        shard('chest', [side * chestW * 0.2, chestTop - 0.2 * k, chestBack * 0.9], [0.18 * k, 0.52 * k, 0.18 * k], [-0.85, 0, -side * 0.3]),
      );
    }
    return out;
  }
  if (rank !== 'ember' && rank !== 'captain') return [];
  const base = top + 0.02; // a hair above the head's top face, or the crown's
  const x = (seat.spread ?? 0.3) * d.headW;
  const out = [
    ember([0, base + 0.18 * k, z], [0.12 * k, 0.36 * k, 0.12 * k]),
    ember([-x, base + 0.11 * k, z], [0.1 * k, 0.22 * k, 0.1 * k]),
    ember([x, base + 0.11 * k, z], [0.1 * k, 0.22 * k, 0.1 * k]),
  ];
  if (rank === 'captain') {
    const bx = chestW * 0.3, back = chestBack - 0.06;
    out.push(
      { on: 'chest', pos: [bx, chestTop + 0.4, back], box: [0.06, 1.3, 0.06], tone: 'dark', elite: true },
      { on: 'chest', pos: [bx + 0.25, chestTop + 0.8, back], box: [0.44, 0.32, 0.03], tone: 'ember', elite: true },
    );
  }
  return out;
}

/** The feature boxes MobModel draws on a BOX mob of `type` with dims `d`: the type's own (mobFeatures) and what its rank
 *  puts on it. A type's own head crest is worn in the rank's stuff in place of a second one; a lord's gives way to the
 *  crown. */
export function drawnFeatures(type, rank, d) {
  const own = mobFeatures(type, d);
  if (!rank) return own;
  const worn = rankFeatures(rank, d, SEAT[type]);
  if (rank === 'bloodlord') return [...own.filter((f) => !f.crest), ...worn];
  if (!own.some((f) => f.crest)) return [...own, ...worn];
  const stuff = isBloodRank(rank) ? { tone: 'blood', shard: true } : { tone: 'ember' };
  return [...own.map((f) => (f.crest ? { ...f, ...stuff, elite: true } : f)), ...worn.filter((f) => f.on !== 'head')];
}

/** A nametag's anchor over a mob's origin (render/Nametags.jsx), in metres. A taller silhouette raises it. */
export const NAMETAG_Y = 2.4;
const TAG_OVER_TOP = 0.26; // the anchor over the silhouette's top: the 0.12 m bar's bottom 0.2 m clear of it

/** Where `entity`'s nametag sits over its origin: NAMETAG_Y, or higher so its bar clears the head, every feature box,
 *  and an elite's crest and banner. A box's top is taken unrotated: a tilted box's exact top is up to 0.15 m higher (a
 *  moss brute's shoulder slab), and none reaches a tag today; the clearance gate measures every type's exact tops. */
export function nametagY(entity) {
  const t = MOB_TYPES[entity.type] || MOB_TYPES.pig;
  const [bodyW, bodyH, bodyD] = entity.bodySize || t.bodySize;
  const [headW, headH, headD] = entity.headSize || t.headSize;
  let top = bodyH + headH;
  for (const f of drawnFeatures(entity.type, entity.elite, { bodyW, bodyH, bodyD, headW, headH, headD })) top = Math.max(top, f.pos[1] + f.box[1] / 2);
  const { scale, position } = rankStature(entity.elite);
  return Math.max(NAMETAG_Y, top * scale + position[1] + TAG_OVER_TOP);
}
