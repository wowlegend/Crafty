## 2026-12-18 (World W2: rivers to the sea, and landmarks seen from afar) — [LOOP]

D+1. **Rivers run from the wild ranges to the sea, and each is the sea's own water.** `world/heightAt.js riverAt` puts
a river where a low-frequency, meandering noise crosses zero, in the wild lands only (`wildness` > 0, so the home valley
and the lair's arena have none). A river cuts its own valley, banks 1.7 m out for each metre of height, to a bed 3 m
under sea level, so the voxels fill it, the ocean plane draws it, the player swims it, and it meets the coast without a
seam. It is born about 8 m wide where the land rises and widens to about 28 m toward the sea. The far field draws a
river its coarse rings would step over (each ring passes half its spacing as reach), and the ocean plane stays up
wherever a river is in reach, not only the sea. Measured on seed 12345: about 3.5% of the wild land is river, four
fifths of river water is one body with the sea, crossings run 22 m (p10), 44 m (median) and 79 m (p90), and a column
costs 0.75 us more. `tests/world/rivers.test.js` holds all of it; four mutants go red. Closes REVIEW:world-w1:rivers.

D+2. **Every landmark in sight is drawn from the one list of boxes it is made of, and only a few carry to the
horizon.** A landmark existed only while its chunk was loaded, about 70 m out, so the horizon had nothing built on it
and a tower appeared from nothing close by. `world/LandmarkField.jsx` now draws every landmark in sight, near or far,
in two meshes from `world/landmarkShapes.js`: the same boxes at 2 km as at its foot, so nothing is swapped on approach.
Landmarks stand about 150 m apart, and all of them in sight would be a field of towers, so the great landmark of each
768 m square (the one on the highest ground), every relit shrine and the Blight Heart's monolith carry 2.4 km, as
BotW's towers do, and the rest 200 m; each fades over the end of its reach (alphaHash, smoothed by TAA). Seed 12345:
27 to 35 landmarks beyond 200 m in a full turn, a median of 4 in a 60-degree view. Landmarks drop the ink outline:
they are built ground, drawn like the land and the trees, and the outline stays on characters and props. The landing
count and spacing of landmarks, and so every quest, compass and shrine-hold rule, are unchanged. Closes
REVIEW:world-w1:landmarks-afar.

D+3. **Smooth ground shades its own hollows, and its light no longer has a seam at chunk borders.** Every smooth
vertex sat at full light, so a pit, a valley floor or the foot of a bank read flat. A vertex is now shaded by how much
more ground lies within 1.5 cells of it than a plane with its own normal would put there, on the cube mesher's 0..3
scale the terrain materials already read. Weighing the field against the vertex's own plane, sampled the same way, is
what keeps a slope clean at any tilt: raw ground counts shift with where the samples fall in a cell and would draw the
voxel grid back onto the hills. On seed 12345, 98% of natural ground stays at full light; a pit's floor along a wall
reads about level 2 and its corners below 1, as cube corners do. Checking it found a lighting seam: a border vertex
summed only its own chunk's quads, so two chunks lit it up to 18 degrees apart. Each chunk now also sums the quads one
sample outside it, the apron grows to two cells, and the edge loops start under each column's lowest air so the wider
apron costs no mesh time. The real-GPU frame of a hollow is REVIEW:world-w2:smooth-ao-frame. Closes
REVIEW:world-w2:smooth-ao.

D+4. **Reflection.** Rivers exposed a leak in a test, not in the game: `water-one-predicate-gates` re-seeded the
terrain worker between its two seeds, and the worker kept the first seed's probe edits, so a column the first run read
came back as the air its probe left. The first fix cleared the edits in that one test; the real fault was that a
re-seed kept another world's edits at all. Process fix: `terrain.worker.js seedWorld` now drops the edit table, so a
seed is a world in every caller, and the test's workaround is gone; the mutant that keeps the edits turns that gate
red. Landmarks taught the other lesson: two of the old landmark gates asked the renderer's source for component names,
and passed or failed on names, not on what is drawn; they now ask the pure modules what stands in sight and where. A
fresh reviewer of the range caught what the smooth-shading change missed: the worker redrew a neighbour only for an
edit on the border column, the one-cell apron's rule, so with a two-cell apron a dig one column further in left the
neighbour's border shaded from the old ground. The apron is now the one constant both the mesher and the redraw read
(`seamNeighbours` takes every column within APRON), and a gate digs at the second column. CI then caught three
script ratchets (history comments, capture guards, the gate-shape ledger) that this lane never ran: on a Node older
than the floor some of `tests/scripts` fail for the environment, and the lane read the whole folder as noise. Most of
it runs on any Node. Process fix for the next lane: run `tests/scripts` on the lane and on main in the same checkout
and read only the files that fail on the lane alone; the landmark field now decides capture in one place, and the
total of capture guards fell by one.
