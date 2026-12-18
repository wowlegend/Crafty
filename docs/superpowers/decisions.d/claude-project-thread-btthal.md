## 2026-12-18 (REVIEW:first-night:j1-engaged-spread: a night-1 pair from opposite bearings) — [LOOP]

D+1. **A siege pair stands as far apart as the land allows** (`night/siegeDirector.js` `chooseBearings`). J1 on
   00f7da38 passed seed 2 whole, but seed 1 held its flame at 1.0: its marchers came 90 degrees apart, so a defender
   at the brazier met both in turn 6.5 m out. Among sets with as many land bearings and reaching marchers, the pair
   furthest apart now wins, counted only where both bearings hold land two probes out, so a shoreline bearing earns no
   width and the land sum still decides there (the 90-degree `rich` case keeps its pick). Unit test and mutations
   OB1 and OB2 red; the next J1 run on CI judges the flame. **Reflection:** the engaged-time target held while the
   flame never dipped, so a played night needs both numbers read together before a tune is called done.

## 2026-12-18 (REVIEW:w3b:roar-ring-hidden-by-terrain: the dragon's decals lie on the ground) — [LOOP]

D+2. **The dragon's windup decals drape over the ground they mark** (`render/dragonTelegraphs.js` `placeDecal`). Each
   decal was one flat shape at its centre's ground height, depth-tested, so on smooth ground (the default since item
   751) a hill or a step inside a bite's sector or a roar's ring passed over it and hid the red where the move lands.
   Each vertex now sits on the ground probe under it plus the lift, found by a walk from the centre out along its
   bearing in eight samples, each held to the last one accepted: a slope of any length is followed, and a jump past the
   spacing plus 2.2 m (a canopy, a cliff top) keeps the last ground walked. A first cut held each point within 4 m of
   the centre's height and shared probes per quarter metre; an independent review measured the roar's rim sunk 5 m on a
   30-degree hill and inner points 0.12 m off, so both went. The filled shapes are RingGeometry from the centre in eight
   bands, so their interior drapes too; the fireball's mark drapes once per fireball. A unit case lays every shape over
   a step, a canopy and a 31-degree hillside (DR1 to DR4 red).
   **Reflection:** the decal gate proved 'exactly' on level ground only, and smooth ground made level ground the rare
   case; a gate that fixes the ground at y 0 now states that it does. The row stays open for its frames: look.yml
   shoots eye, hero and wild, never the dragon set.

## 2026-12-18 (AUDIT:critic:camera-in-solid-class: the third-person cameras stop clear of rock) — [LOOP]

D+3. **The roar's reveal and the held view sweep a ball for rock** (`Components.jsx` `sweepCamera`,
   `game/transformCam.js` `revealPullIn`). The reveal lifted the camera 4.5 m back and 2.2 m up with no terrain test,
   so in a tunnel or under a cliff it sat inside rock and saw through the ground. Each frame a 0.25 m ball now sweeps
   from the eye out to the reveal's place and the camera stops where it touches; the held view, whose ray plus a fixed
   gap let a glancing wall come nearer than the gap, sweeps the same ball along its boom. A node census over tunnel,
   overhang and cliff cells (over 900 poses, over 100 of them in rock before) finds none inside rock padded by the
   clearance (TC1, TC2 red). The index chunk grows 544 B. `beastRevealCamera.js` drives only the dev bridge, so it is
   not swept. **Reflection:** a camera clamp proven with a ray holds only head-on; the near plane needs room every
   way, so a camera clamp sweeps a volume, and its census checks a padded block, not the point.
