# The pirate sea: one big water in every world

**Decided:** every world has a sea of open water 460 m in radius (its shore wanders up to 124 m further out), 900 to
1,100 m from the Hearth, with nine islands and a cove on its home shore. It is a pure function of the world's noise, like the
mission sites: the worker, the far field and the main thread ask the same functions (`src/sea/seaColumn.js` a column at a
time, `src/sea/pirateSea.js` for the places by name).

**Where.** The search prefers bearings that are sea already (45% of the disc in the middle world), a dry straight walk from
the Hearth to the cove (a neck of land carries it over an inlet; no water on it in 300 worlds), a warm shore, and few drowned
shrines. It keeps off the home valley (285 m), the dragon's arena and the other missions' ground.

**How the land meets it.** The sea hooks into `computeHeight` twice: open water and islands answer at once (no river, no
range, no region is worked out, so a chunk of sea costs under half of a chunk of land); on the shore the world's own land is only
ever brought down, never raised, so a natural sea or a river that touches it joins it. The islands are shaped by one fixed
noise, not the world's: they are the same in every world, so what was looked at once is what every player lands on.

**Seen from a ship.** Loaded ground ends some 70 to 110 m out, and the far field's rings drew an island as a tent of a few
triangles. The rings now leave the islands out and each has a mesh of its own (`src/sea/farIsles.js`, two metres to a stride,
its trees where they stand), in the far field's material. Two older faults of the far field showed on so much coast and are
mended for every shore: white slits of sky where the horizon ring began, and the sea's blue drawn up beaches and cliffs.

**Not done here:** the near ocean plane still ends 110 m out in a visible edge, and the square of loaded seabed still shows
through it. Both are the ocean's (`render/Ocean.jsx`), and were there before.
