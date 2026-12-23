# The Ember Kite waits on the watchtower (2026-12-23)

The player asked for it there, near the start, not behind a mission.

- The kite is each player's own find: `travelGear` in the save's progression slice, so a guest takes it home, and a save
  made before it climbs up and takes it like anyone. `travel/powers.js hasPower` answers yes for a find or for a
  mission's prize, so an older way to earn it still counts.
- The tower was rebuilt to be climbed: a ladder facing the Hearth, a floor with headroom, a board over the drop to the
  west, hay under it. `world/hubLayout.js WATCHTOWER` holds the measures that `scripts/art/build-building.py` builds to;
  `travel/ladder.test.js` climbs the shipped model with the player's own controller, so the two cannot part unseen.
- Ladders have no key: walking at one climbs, walking away descends. A thumbstick then needs nothing new.
- The first leap opens the kite by itself. A wind off the sea lifts whoever flies out from the board, so the first flight
  climbs and shows the land instead of ending at the foot of the tower.
