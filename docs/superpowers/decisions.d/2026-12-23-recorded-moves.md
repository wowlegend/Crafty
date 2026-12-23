# Fighters move by recorded motion

Asked on 2026-12-23: every blow and every hit must feel authentic, like the best action games. Those games record people. So
the moves of a fighter are now cut from motion-capture recordings, not keyed by hand or posed by formula. The Husk is the
first body in the game to move this way, then the Moss Brute, the Bonepicker and the Ember Husk; the hero's sets for all six kinds
of weapon are made (`moves/hero.py` and one file a weapon) and are next.

- **Source:** 1,703 fighting and walking recordings of Adobe's Mixamo, on one skeleton. Better than the generated motion and the free
  packs tried beside them: whole weapon sets, real weight, clean feet. NOTICE says where they come from.
- **Beasts:** nobody shares recordings of a fighting dog that a public repo may hold, so ours are made by a controller that learned a real
  dog (`scripts/art/motion/dog.py`: AI4AnimationPy, non-commercial, listed in `scripts/lab/NONCOMMERCIAL.md`), driven to walk, trot, gallop,
  crouch, spring and rear. `beast.py` lays that on the Duskhound, the boar, the ox and the storm hounds. What a dog never did for it (a tusk
  thrown up, a howl's muzzle, a death) is keyed over its motion. The two that are ridden gallop level: a free neck fills the rider's view.
- **How a move is made:** `frontend/scripts/art/motion`. A move is a line in `moves/<body>.py`: which recording, and which of its
  frames falls at which millisecond. The recording's limbs are laid on our own skeleton by where the hands and soles go, so a short
  or a stooped body strikes the same place. `make.py` packs a body's whole set: about 2 KB a second, fetched with its model.
- **How it plays:** `src/motion/body.ts`. A clip takes the body at once and what is left of the old pose dies away on top, so
  a blow keeps its snap; a struck body also gives by a spring, the way the blow went. It runs on the body's own clock, so one
  fighter can be held alone. A step of it costs under 2 microseconds on a server's processor.
- **How a monster uses it:** `src/render/recorded.ts` reads the stamps the fight already writes. The wind-up is timed backwards
  from the moment the blow lands, so a change to a wind-up's length needs no new clip.
- A recorded leap can cover three metres. The world holds a mob's place while it swings, so its body goes at most 0.9 m ahead of
  that place, however far the recording went. A dying body falls where its feet take it.
- A blow that finds nobody there is swung all the same, and misses. It used to be dropped in mid-air.
- The whole-body tilt and squash of a struck mob are off for a recorded body: it bends by itself.
- A body with no pack, or whose pack does not come, plays the clips in its model as before.
- **The hero's day** (both cameras are in, so its body is on screen all the time): `src/motion/life.ts` lives it. The game tells it where it
  is, how fast it goes and where it should face; it picks among clips of one person walking, running, stopping and turning
  (`moves/life.py`), and does after them what no clip can know: feet that hold the ground they stand on, on a slope too, a lean into the
  speed, eyes that turn before the feet, knees that take a landing. The leap has no length of its own: its pose goes by how fast the
  body still rises. At 14 m/s, faster than anyone was ever recorded, the stride is drawn out by up to a third.
- The hands work alone: `act('fire')` plays with the whole body where the hero stands, and with its back and arms while its legs run.
- Friends' heroes were the first to live this way (`src/net/ui/friendLife.ts`). The puppet they were stays for the second before the moves have come.
- The light of a swing is drawn through where the blade was (`src/render/BladeTrail.ts`), not painted beside it, so any weapon and any swing has it.
- A finishing blow for each kind of weapon (`finish`) is nobody's recording: it was made with NVIDIA Kimodo from words and key poses for both hands, and
  its short takes stay in `scripts/art/motion/made/`, since they cannot be fetched again. The spear's thrust over
  the shoulder, its long lunge, its dash and its leap are made too, since every recording swings a spear as a sword; they stoop, which `upright` in `cut.py` takes out.
- What goes on six or eight legs (spider, skitterling) has no recording and plays no clip: `src/motion/crawl.ts` gives each foot a place on the ground that it
  keeps until the body has left it behind and its turn in the stride has come, so it scuttles, sidles, turns and climbs without a sliding foot. What it does
  with that body (rear, slam, crouch, spring, reel, die on its back) is `src/render/crawling.ts`. The clips in its model are no longer played.
- A limb is laid by its hinge, and the hinge's side at rest is said (`bends` in `sculpt/rig.py`), not guessed from where the knee or elbow points in that
  frame. Guessed, nearly every move had a frame where an arm or a leg spun half round about itself, and where a blow settled into the guard the blade
  whipped round at up to 100 m/s. `livingBody.test.js` reads every pack for it.
- The great sword, the hammer and the spear are carried in two hands all day (`moves/_two.py`); the axe is swung in one and stays so. The second fist slides
  along the shaft to where that arm reaches, so it never hovers beside it. Stops, turns and leaps are recorded with one hand: the two-handed rest is worn over them.
- A blend turns each arm for itself, so between two blows a second fist left the shaft. A clip now says from when to when both fists hold (`both`), and the body puts
  the left one back where the clip has it as the right one sees it (`clasp` in `life.ts`); out of that arm's reach both hands come in.
- **In the water** the body goes by the water's face, not by its soles: it treads with its shoulders at the face, lies in it to swim, along the slope of
  the wave, and dives the way it goes. The front crawl and the treading are written (`scripts/art/motion/strokes.py`): there was no recording of either, and
  a falling pose stood in. The breaststroke, a recording, is the diver's.
- A swimmer now rides the waves (`src/game/swim.ts`). The water's hold lagged a wave by half a metre, so a crest threw a swimmer into the air and a trough
  put them under; and once under, a gaze a little below level, as it is all the time from behind, kept them there. Only looking down to dive takes one under.
- What the hands hold goes to the back to swim, climb and glide (`src/net/ui/stow.ts`), and comes back for a blow.
- A block is set down with the free hand at arm's length. It was the press of a button with the sword hand, and from behind nothing showed.
- The Silt Warden and the Gloam have packs too, with moves for what their missions do to them (`src/render/recorded.ts`): `wake` while they are held still before the
  first blow, `crack` as what they wear breaks, and the Warden's `stamp`, whose feet land as its wave leaves them. `wear.py` leaves out joints a body lacks: stone has no neck.
- Over the edge of a paving a foot stays level with the other (`onTheEdge` in `life.ts`): the hips went down after it, and the hero stood at the gate with one knee up. A foot that a
  landing left wide comes back with a small step. The body turns to the way it goes only while the player steers it: after a swing on a hillside it slipped back a step and turned round.
- The bull and the stone giant a player turns into have packs (`form-*`) and go by `src/render/beastMotion.ts`: at a run a blow has the head and arms alone and the legs go on. Their blow now
  does its harm 130 ms after the press (`landMs` in `src/game/beasts.ts`), when the horns or the fist are there. The dog of the recordings rears by sitting up, so the bull's stamp is keyed.
  The comet and the hawk fly, which nobody recorded; they keep the clips in their models.
- Eleven of the wild creatures (rams, cats, deer, newts) go by the same dog (`moves/_wild.py`): each by the height of its hips and by its temper, which says what it fights with. The hare and
  the rune kit hop, and what floats, coils or walks on a chest's feet has no recording; they keep the clips in their models. A pack goes to the model of its own name (`src/motion/recordings.ts`).
