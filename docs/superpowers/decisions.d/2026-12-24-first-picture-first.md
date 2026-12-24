# The world shows once the land, the sky and the hands are there (2026-12-24)

A cold first visit (`tests/phone/first-visit.mjs`: nothing built on the card, a phone's line, Start pressed at once) waited 8 to
16 seconds on the rented Mac, for thirty programs of the graphics card, three at a time and three seconds each, and the line
stood idle meanwhile.

- Until the world shows, only what `FIRST` in `render/nodePostFx.tsx` names is built, and only that is waited for. The grass,
  the lanterns, the people and the rest join in the frames after.
- Models are not unpacked before then. Their files are fetched at once: `render/fetchAhead.ts`.
- The page waits ten seconds for WebGPU's answer, not one and a half: half the cold visits had given up on a card that
  answered a moment later, and played the visit on WebGL.
- What can wait (the missions' shapes) takes one turn every 120 ms, not one a frame.
- A neighbour whose body is not here yet is not drawn as a grey shape. A foe still is: it can hurt you.
