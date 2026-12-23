# A pooled shape's index names its vertices outright

Since the forest became one draw (#299) near trees on GitHub's Macs were drawn with other trees' vertices: leaves pulled into
long straws. The software card here and the tests drew them right. Six builds that each changed one thing, on one Mac: only the
one without a `baseVertex` was whole. So `drawIndexed` is never given one: `PiecePool.add` writes the vertex's place in the
pool into the index, and a piece is four numbers. `firstInstance` is fine there and stays.

A look on a real card (`look` label) is the only thing that showed it. Anything that changes how things are drawn needs one.
