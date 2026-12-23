# The first picture is built before it is seen

On the rented M1, a first visit that pressed Start after ten seconds on the title waited 12.7 s for the world, 9 s of them in
one stop. three builds a program inside the first draw that needs it, and the browser then compiles it on the thread that also
takes the page's textures: some thirty-five of them in the first frame of play, one after the other, while the page stood in
`writeTexture`.

- Until the picture is ready a frame is a *warm* one (`render/stagedDraws.ts`): it goes through every pass as a real one does,
  builds what it meets for ten milliseconds, has the browser compile it off the page, and draws nothing. It goes on between
  frames until nothing waits. So each program is built for the very target it will draw into, the shadow maps' and the post
  chain's too, which the `compileAsync` walk it replaces (`warmWorld.ts`) could not reach.
- `worldDrawn` in the store says the picture the world had when its land stood is built. A player who pressed Start before that
  keeps the title's painting until then, twenty seconds at most.
- Behind the title one real frame in half a second sends the card what has changed; the others cost it nothing.
- A step of the tier behind the title starts over: another post chain has targets of its own, another tier other lights.

Measured in turn with main on that Mac: from Start to the world 12.7 s to 0.26 s, the longest stop in the next twenty
seconds 8.9 s to 1.2 s. Pressed after two seconds: 1.3 s and 1.5 s, the longest stop 0.74 s to 0.70 s.

`scripts/perf/stops.mjs` (`[measure stops]` in a commit) names every stop of the main thread in the first seconds of play and
what the page handed the card. Three smaller ones it named are gone too: the far trees searched the land again for the
missions' places, the far landmarks were all looked for in one frame, and the far trees' pictures were compiled once a shape.
