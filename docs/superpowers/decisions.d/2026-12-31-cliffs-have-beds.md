# Cliffs are cut from beds

The land's surface has a corner each metre. A steep hill close by was good stone on a smooth potato: no ledge, no crack, nothing that threw a shadow. Models set
on the slope (boulders, ledges) looked like potatoes and roof tiles stuck on it.

Now the steep part of a chunk's surface is cut again as stone lies (`world/relief.ts`, in the land's worker): hard beds stand out, soft ones between them are worn
back to dark slots and give out here and there, joints part the hard ones into blocks, and on a slope each bed ends in a ledge that holds what lies on it.

- **Nothing moved that anyone touches.** All of it is cut INTO the surface, never out of it, and begins past 45 degrees, where feet no longer hold. The collider,
  the ground's height, the hook and the water that falls down a cliff are where they were.
- **Exact edges.** A triangle is parted along the beds, so a ledge is a straight, sharp edge at any angle. That is why a metre's grid is enough: twice as fine cost
  2.3 times the corners and could not be told apart from ten metres off, and looked busier close by.
- **What is dug keeps its own face.** Digging marks the ground beside a hole as cut (`smoothSurface.ts` SMOOTH_CUT), and no triangle with such a corner, nor one
  that a cave has a corner of, is cut into beds: a hole's inside, the bare earth in it, its rim, a cave's mouth and the ore on its walls are drawn exactly as before.
  From the rim the beds begin over one metre. A hole dug into a bed is carved anew with its chunk, so no slot is left hanging over it. What the pick strikes is the
  same ground as ever: the ray meets the collider and the blocks, neither of which knows of beds, up to 1.25 m in front of the deepest slot.
- **It goes back.** Each corner carries the way back to the surface it was cut from, in its uv. From 0.62 of the way to the last chunk it goes back to it, and there the
  plain triangles and the far land take over with no step. The sun sees it cut everywhere, or stone on its way back would stand in its own old shadow.
- **The same beds run on into the far land.** `world/bedsNode.ts` paints them on its cliffs out to some 400 m from the same numbers (`relief.ts` COURSE and on), so
  a bed crosses the line where the chunks end. Change them in one file and change them in the other. Each course of 1.9 m holds one soft bed: a slot in half
  of them and a mere crack in the others. With a slot in every one the mountain looked like a pile of pancakes, with none it lost its ledges.
- **The far land at the chunks' edge has every cell of its map**, at every setting. A phone and a tablet drew it from every second one, four metres apart: the gullies
  of a cliff stood metres behind the chunk that ended in them, and a dark gap showed. A vertex between two of the coarser patches' stands on their line, so no crack opens.
- Of 80 chunks in the lakes' mountains 57 have cliffs: 2,300 corners and 2,500 triangles a chunk on average, 14,000 corners at most, 2.4 ms of the worker's time.
- Grass no longer grows on a wall steeper than 57 degrees: its tufts hung there like darts.
- **Not all the way up (January 1, 2027).** With a slot in every course a mountain was a stack of pancakes. In half of each five courses there is none but the one at the foot (`relief.ts` PACK, MASSIVE):
  that stone is one great bed with wide joints, a wall ten metres high between packs of thin ones. It has fewer corners, too. Every other bed keeps its shape: it is drawn by its name, and that is counted as before.
