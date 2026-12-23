# Friends aboard the ship (2026-12-23)

- **Whoever has the wheel sails her, on their own browser,** and tells the rest where she is through the leader. Steered by way of
  the leader, a turn would be felt 80 to 150 ms late, and she is a thing of small corrections; seen from the deck, that tenth of a second
  is nothing. The leader still says who has the wheel (`helm`, one at a time, first come), and takes her back the moment that player
  lets go, falls, looks away, leaves or is silent for four seconds (`src/ship/crew.ts`). A friend has the wheel in hand at once
  and gives it up if the leader says another had it first.
- **A place in the water is told; how she sits in it is not.** Each screen draws its own waves on its own clock, so her height, pitch and
  roll are worked out again on the sea that is seen, by the code that floats her (`sail.ts` `stepTold`). Told, she would stand in or
  over the water. A leap is told as a count, and leapt here.
- **Played back 120 ms behind** (`src/net/poseTrack.ts`): between packets a line, past the newest a run on of at most 180 ms, a late packet's
  correction let in over a tenth of a second. Whole numbers step, so a count is never carried past what was told. A ship put
  elsewhere is there at once. `shareVessel` shares any ship this way.
- **Who is aboard is sent in her space** beside their place in the world (`codec.ts` `deck`), and drawn from it once she has moved, on
  every screen: nobody slides on deck at full sail, and their stride is measured on her planks.
- **While the leader's page is out of sight** it draws no frame, so `crew.ts` `tend` keeps her place and flies the shots from the
  session's timer; a friend who lets go of her under way brings her to rest first, and only then gives her back.
- **A friend's shot is one shot.** The leader flies the true ball, which hurts and is heard by `onBlast`; everyone else draws one.
  The friend's own hurts only the mobs their page runs that are too far from the leader for its ball to find.
- **Nobody is marooned.** Where she is over 60 m off with nobody aboard, the bell on the dock's end brings her to her berth, and at any
  water's edge of the pirate sea the talk key calls her to the nearest water she swims in (`src/ship/anchorage.ts`). A friend who
  comes into the world while she is at sea comes aboard.
