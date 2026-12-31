// mounts.ts: what each thing that can be ridden is like (ride.ts): its gallop, m/s, how high it seats the eye over the walking eye, m, its spring, and how far behind
// the eye its own middle stands, so that the neck and head run on ahead of the rider;
// and how low its feet fall, as a share of the hero's own pitch, 0 for one that has none.
export interface Mount { readonly top: number; readonly eye: number; readonly jump: number; readonly back: number; readonly falls: number }

/** The last shape of every creature, and the great ones, by where on its back there is room: `seat` over the ground and `at` ahead of its middle, metres. Seated,
 *  an eye is that much lower than on foot. The Orrery turns in all its rings at once: nobody sits on that. */
const SITS = 0.93;
const back = (top: number, seat: number, at: number, jump: number, falls: number): Mount => Object.freeze({ top, eye: Math.round((seat - SITS) * 100) / 100, jump, back: at, falls });
const CREATURES = {
  calderox: back(14, 1.2, 0.0, 1.3, 0.8), pyrehorn: back(16, 1.72, -0.12, 1.5, 0.95), geodolith: back(11, 1.14, 0.42, 1.1, 0.6), glacimane: back(19, 1.36, -0.16, 1.6, 0.9),
  dynamollusk: back(11, 1.02, -0.02, 1.1, 0), tempestine: back(15, 2.42, 0.14, 1.7, 0), astralope: back(20, 1.28, -0.16, 1.7, 1.05), vaultmaw: back(14, 1.38, 0.2, 1.4, 1.1),
  ashwhale: back(16, 2.36, -0.05, 1.5, 0), aurorel: back(20, 1.72, -0.1, 1.6, 0.95), thunderstilt: back(18, 2.12, -0.05, 1.7, 1.1),
} as const;

export const MOUNTS = Object.freeze({ mother: { top: 25, eye: 2.35, jump: 1.5, back: 0.3, falls: 0.72 }, pup: { top: 21, eye: 1.35, jump: 1.4, back: 0.2, falls: 0.9 }, ...CREATURES } satisfies Record<string, Mount>);
export type MountKind = keyof typeof MOUNTS;
/** Whether a creature of this type carries its player. */
export const carries = (type: string): type is keyof typeof CREATURES => Object.prototype.hasOwnProperty.call(CREATURES, type);
/** Every mount by the number friends are told: a new one goes at the end. */
export const RIDDEN: readonly MountKind[] = ['mother', 'pup', 'calderox', 'pyrehorn', 'geodolith', 'glacimane', 'dynamollusk', 'tempestine', 'astralope', 'vaultmaw', 'ashwhale', 'aurorel', 'thunderstilt'];
