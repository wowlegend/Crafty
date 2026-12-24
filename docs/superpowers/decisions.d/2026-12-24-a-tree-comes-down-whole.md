# A tree comes down whole

The first real phone found it: a chop took one cell out of a tree, the tree stopped being a model and was drawn as the cubes
under it, and with its middle gone its trunk and its top hung in the air. The rule "a tree somebody cut is drawn as its cells"
was made when trees were cubes.

Now a tree is whole, a stump, or gone, and which one follows from the edits alone (`frontend/src/world/treeCut.ts`):

- **A click on any of it is a blow on the tree** (`chop.ts`). It shivers, throws chips and gives a little; a sapling takes one, an
  oak four, a great tree twelve. The last one fells it.
- **It cracks, tips the way it was driven, slow and then all at once, and lies where the ground is** (`render/trees/felling.ts`), up a
  slope or over an edge. The crown goes to leaves, the trunk to logs, and the logs fly to whoever felled it. What a trunk lands
  on is hurt.
- **The wood is paid at the last blow**, not by the picture: about as much as chopping every cell of it once gave, at most 48.
- **A stump stays**, cut wood on top. It comes out in a few blows more, or to a build.
- **One edit in the save**, not one for each of its cells. A cell taken from a trunk by anything else (a friend, a monster, a power,
  an old save) fells the tree by the same rule, so old saves with half trees in the air come back as stumps.

The pieces are cut from the grown model itself in the tree worker (`render/trees/cutTree.ts`), so every kind and every quality has
its own, with nothing to load. They are grown only when an axe is first on a tree.
