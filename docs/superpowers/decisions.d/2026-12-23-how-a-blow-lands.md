# How a blow lands

A fight is built again in `frontend/src/fight/`, from the blade up. What it replaces decided a hit by a cone in front of the camera at the moment of the
press, showed it by an arm that swung on its own clock, and stopped the whole world for it.

- **A move is data** (`fight/moves/*.ts`): when its edge can hurt, when the next move may follow, how far it steps, and the path of the hand and the
  weapon in the body's own space. What it hits, what the hero's eyes see and how the body goes are all read from that one path, so they cannot disagree.
- **Contact is the edge's own sweep** (`contact.ts`), in steps of 3 ms, against capsules for head, body and legs. The two are stopped at that very
  millisecond, with the blade half way into the body: stopped at the skin it looks as if it had hit a wall.
- **Each fighter has its own clock** (`fighter.ts`). Only the two who meet are held, so a friend's screen never stalls and the rest of the fight goes on.
- **A struck body is bent at once** to the picture of the blow and swings the rest when it is let go (`body.ts`). Blending into a hit softens it.
- **Bodies are posed by one solver** (`rig.ts`) on the bones the whole cast shares; recorded clips can be laid under it.
- **Death is a jointed fall** (`rag.ts`) that starts from the pose and the speed the blow left, for any model with those bones.
- A guard raised no more than 190 ms before the blow turns it away. A dodge is safe from 30 to 250 ms.

Nothing in the game uses it yet: it is judged on film first (`npm run draw -- scene.tsx --film 10`), then takes over behind a flag.
