# The view from behind the hero

Most of the game is seen from four metres behind the hero, and there the picture was at its weakest, right in its middle:

- **Bare branches.** The leaves between the lens and the hero draw in so that one sees whom one plays; the limbs they hung on stayed, as black rods across the picture. The
  limbs go with their leaves now, and the trunk opens round the hero as before (`render/trees/treeNodeMaterial.ts`).
- **Green balls.** A bush drew in its leaves too and left its heart: three smooth balls in the air. Each ball now shrinks about its own middle, and a rose bush takes its roses
  along (`render/coverPropNodeMaterial.ts` `drawn`; what is seen among leaves says so with `IN_LEAVES`).
- **A lawn round the feet.** The wake a runner leaves in the grass is three more bodies that follow them. Standing still all three caught up, and four pairs of feet pressed the grass
  flat for a metre round; running they pressed all of it between the hero and the lens. They press less now, and nothing once they have caught up (`render/GroundCover.tsx`).
- **Bare ground before the lens.** No tall blade stands within two metres of the lens; the short turf under them does now, and a foot only leans it (`render/sward/swardShaders.ts`).

To look at it without a browser: `look-lab/third.tsx` on the live-picture branch, a post for the hero and the lens behind it.
