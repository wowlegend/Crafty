# People are sculpted on a real body, in clothes that fell on them

The first cast was modelled from balls and cones, and however well it was painted it read as toys. The picked look (natural
proportions, natural stuff) needs a neck, a collarbone, lips and hands, and cloth that hangs.

- **The body** is MakeHuman's base mesh with its shapes for age, build and face (CC0), read by `scripts/art/sculpt/human.py`. A
  person is a dozen numbers. The data (65 MB) is not in the repository; `CRAFTY_HUMAN` names the folder.
- **The skeleton** is the same for everyone built on it: three joints of spine, collarbones, hands with two groups of fingers and a
  thumb, toes, a jaw. Recorded motion fits any of them without rework. No joint has a rest turn.
- **Clothes** are cut from the body's own surface and dropped by Blender's cloth (`drape.py`), so the folds are real ones. The result
  is kept under a name made from all it depends on. The solver is not the same twice, so a finished piece's cache is worth keeping.
- **Belts** are pulled tight as a convex hull round what they cross (`cast/_wear.py` Straps): cloth folds, leather bridges.
- **Hair** is locks walked along a flow (`hair.py`), cut out by the strand picture that fur already used: one mesh, one material.
- Stone, wood, leather and cloth get their grain from ambientCG photographs under our own paint (`photo.py`).

The Husk is the first in the game: a farmhand the fields kept, dried like maize. His arms are a real man's now, so his blows reach a
hand's breadth less (`game/mobMoves.ts`), as his recorded moves do.
