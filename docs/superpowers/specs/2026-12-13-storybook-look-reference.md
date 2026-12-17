# The storybook-voxel reference board

The art direction is DECISIONS item 599 (storybook voxel: blocks stay the build grammar; surfaces, characters, foliage
and light become painted and authored, in the class of Hytale and Dragon Quest Builders). This page is the board each
V1-V6 move is read against, in words, because a public repo cannot carry other studios' screenshots. Its machine half
is `frontend/scripts/visual/look-reference.json` (the CLIP anchors and the OKLab targets the look judge scores); a change
to either names, in a DECISIONS item, the frames that justified it.

## How a frame is read

1. **The north star first, never the last frame.** A frame is compared with the board below; the previous frame only
   says what changed (item 600's reflection: six months of pixel art came from reading each round against the last).
2. **Eye level beats hero.** The eye set (`lookbook.mjs --sets eye`) is what a player sees; hero shots are context.
3. **All four times.** Afternoon, golden hour, blue hour and midnight (`LOOK_TIMES`): a look that only works at noon
   does not work.

## The board

| Element | Reads as storybook | Reads as wrong |
|---|---|---|
| Block surfaces (V1) | Painted, continuous colour, soft value shapes a few texels wide; the block edge is the only hard line | Per-texel static, NEAREST shimmer at distance, flat single tones |
| Characters (V2) | Rounded authored silhouettes with readable faces and a few painted colour regions | Box meshes, untextured primitives |
| Foliage (V3) | Rounded painted canopies with light and shadow sides, clumped grass | Cube leaves, uniform green walls |
| Light (V4) | Warm key against cool shadow; soft contact shadow under every object; colour in the shadows | Grey ambient wash, black shadow pools, a flat frame with no key |
| Sky and water (V5) | A painted gradient with authored clouds; water that tints and reflects the sky | A flat colour fill, opaque blue blocks |
| HUD (V6) | Small, quiet, at the edges, the world fills the frame | Panels over the play area, many colours competing with the world |

**Palette.** Saturated but not neon (OKLab chroma about 0.04 to 0.16 in day frames); highlights warm, shadows cool and
never black (under 8% of a day frame below L 0.12); midnight is blue and readable, not a black screen.

**Public references for a human reader** (look at them; do not copy them into the repo): Hytale's official media
(hytale.com), Dragon Quest Builders 2's official site, The Legend of Zelda: Breath of the Wild for light and palette,
and the three.js-built browser RPGs named in item 599.

## What the judge does with it

`frontend/scripts/visual/look-judge.mjs` scores every eye and hero frame a real-GPU run shot: CLIP's zero-shot share of
probability on the storybook anchors against the "reads as wrong" anchors, and the OKLab statistics against the
palette above. A PR regresses when the storybook median falls more than 0.05 against main's frames, or a frame gains a
defect (crushed, blown, noisy) its main twin did not have. A single frame that falls more than 0.12 is named for the
session to read, not failed, because CLIP's score moves run to run with the live world (mobs, weather, particles).
CLIP is coarse: it ranks the whole frame and cannot see a seam or a wrong shadow. The session landing a visual PR
still reads the frames itself (`git fetch origin refs/look/<head sha>`, see `.claude/rules/game-code.md`) against
this board, and says what it saw in the PR's DECISIONS item.
