# The Ember Kite: gliding

Kevin's account asked for a glider, a grappling hook and fishing (23 Dec). The kite is first; it sits behind `hasPower('glider')`
(`src/travel/powers.js`, `?travel=1` hands it out), and the missions give it: the Mirror Shrine's treasure.

- **It flies on the gaze.** Speed and height are one purse: look down to dive, up to spend the speed on height, level to
  sail about 8 m for each metre of height. No string of dives and climbs gains height (`glide.test.js` tries six). Not a
  constant slow fall steered by the stick: that is one button held; this is a thing to get good at.
- **No stamina meter.** Height is the only cost, and it is one the player can see.
- **A relit shrine's air rises.** Each shrine the player relights becomes a place to take off from, 65 m up. The reward for
  relighting is the map getting smaller.
- **Space opens and folds it.** No new key and no new touch button. Under 3.2 m of air the press waits for the landing, as before.
- **First person.** The view banks (none with reduced motion) and the wing hangs where the flight points it. The third-person body
  is the characters' lane; `travelPose` carries what it and a friend's screen need.
- **Land that has not streamed in holds the flyer up** (`unloadedFloor`), and the streamer is led by 0.8 s of flight.
- **The far ring lost its rim.** From the air a white band ran round the loaded square: the ring stood up to 5 m over it on its
  canopy height. It is now bare and 0.8 m under it near the square (`seamRadius`, by tier), and a chunk further while flying.
