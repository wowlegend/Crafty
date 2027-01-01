# Handover: where The Last Fire stands

(Crafty until 1 January 2027. The name is `BRAND.name` in `frontend/src/theme/brand.ts`, which says what else spells it out.)

Kestrel cloud, 29 December 2026, 15:30 UTC. For a session that knows nothing but this repository. First written on 24 December and written again
after each big landing; what changes by the hour is `cd frontend && npm run orient`, and where the two differ, orient is right.

## Whose work is whose

Two Claude accounts work here for one owner, and each marks what it makes, as in the owner's other project: **Kestrel** is account 1, **Marlin**
is account 2. Players never see either name.

- **Commit titles and pull request titles** begin with the name and where it ran: `[Kestrel cloud]`, `[Kestrel Mac]`, `[Marlin cloud]`, `[Marlin Mac]`.
  The pull request's title matters most, since the train writes it on main (`Land #n: <title>`).
- **Branches** keep their first word: `cloud/kestrel-<job>`, `cloud/marlin-<job>`, `mac/marlin-<job>`. One that began `kestrel/` or `marlin/`
  would land, but `[film ...]`, `[safari]`, `[speed]` and `[measure]` in a commit would start nothing there: those workflows listen to `cloud/`, `mac/`
  and `claude/` only. A session that was given its branch (`claude/project-thread-...`) keeps it.
- **Reports and documents** name the account in their first line.
- **Left as they are:** the author, always `wowlegend`, and the last line `Made-by: cloud session`, which the hook writes and which is the same for both
  accounts. No email and no AI footer. Commits from before this page are not renamed: #734 to #747 are Kestrel's.

**Marlin's lines** are the world's picture, characters, speed, open worlds, landing, tests and robots, how fun it is, and clearing out. Its scheduled
work begins again on Thursday 31 December 2026, 07:00 in Hong Kong (30 December, 23:00 UTC). Kestrel took rows of the registry owned by `anyone`,
the address and the launch video. On the owner's word of 29 December it also took **what confuses new players** in the first ten
minutes, with the wait for the first night from the line "how fun it is": six findings, all landed (#752 to #757 and #759, below), and that line is Marlin's again.
The three findings of the same play that were Marlin's are mended too: the stones that circle whoever wears the Debris rune go round at the knee and not
before the lens, a lord that throws a blow back says what breaks it, and until the next place is heard the road says to listen for it.

## The game

An action RPG that opens from a link. You wake in a village whose fire, the Hearth, keeps the night away. By day you wander, dig, build,
sail, glide, fish and win creatures; at night monsters come for the fire. Five missions (the Sunken Bell, the Mirror Shrine, the Lost Pup, the
Upside-Down Tower, the Pirate's Three Maps) lead to a giant crab that is an island, and to the ending; after it there are rematches, the
Ember Rift's waves, New World and free play. Three heroes (the Warden first), sixteen weapons, four elements and thirty-five runes, a dragon,
28 creatures to bind, blood moons, up to four friends in one world by a link, and "Hold the night": those friends round one fire, and one number. Phones, tablets, computers, controllers; English and Chinese.

## The first ten minutes

1. `cd frontend && npm install && npm run orient`: what main is, what is live, what is red and whose it is, the open PRs.
2. `CLAUDE.md`, then the rule file for whatever you touch. Landing is `node scripts/dev/land.mjs go --wait` from an open PR.
3. Look and play before you judge: `npm run draw -- scene.tsx --finish` for a picture, `node tests/robot/run.mjs` for a whole journey.
4. Asked "why is it so?": the top of the source file, then `docs/superpowers/decisions.d` (some twenty short files).

An account that is new to this needs: the repository attached with write access to GitHub, Node 24, and, from its owner, their word that
Crafty pull requests may be merged without asking (that rule lives in the account, not here).

## What Kestrel landed, 25 to 29 December

All of it is on main; which version is live, orient says.

| PR | What it did |
|---|---|
| #734 (was #732) | A fallen star is on the compass, a ship aground says so and how to get free, the storm leaves a shrine's ring alone |
| #735 (was #733) | Young ice on the snow lands' water; young trees without dark balls between their leaves |
| #736 (was #731) | Fewer lost frames in the first minutes: workers shape the ring, the stones and the corals and unpack the houses' photographs |
| #737 | The boss's music goes round without falling silent |
| #738 | Up and down can be turned round, each on its own for mouse, controller and thumb (Settings, Play) |
| #739 | Every key can be changed on the Controls page (`input/bindings.ts`) |
| #740 | A picture of the moment without the HUD, to save or share: `I`, or the pause page (`render/snapshot.ts`) |
| #741 | Nothing for players: two registry rows that were done are gone |
| #742 | Nothing for players: this page says that Cloudflare builds the live game by itself |
| #743 | Nothing for players: the robot presses a key where the player has laid it |
| #744 | The Upside-Down Tower's boss is shorter and gentler (`SLABBACK` in `missions/tower/run.ts`), and robots know the way back to it |
| #745 | Nothing for players: the launch video's shots, to film again |
| #746 | A wall stops fire and ice that lie on the ground (`world/onTheGround.ts`) |
| #747 | A wall stops the four beasts' powers (`arms/beastPower.ts`), pillars and whirlwinds (`powers/fields.ts`) |
| #750 | Old ruins, towers and arches stop the hero's weapons and the four beasts' powers at the dragon (`reachesDragon` in `arms/armsWorld.ts`) |
| #751 | A wall stops holes, orbs, the mantle, cataclysms, elemental bursts, shards of ice, a monster that is thrown, and the powers of the Hearts, the giant and the dragon (`inOpen` and `onOpenGround` in `powers/deeds.ts`, `ahead` in `powers/runes/kit.ts`) |
| #753 | The same stones stop the dragon's bite, tail, breath, roar, dives, charges and fireballs at the player, and any wall stops its lava (`behindStone` in `dragon/step.ts`) |
| #752 | Before the first night the road says to look around or start the night at the fire, and the fire's button says so (`world/roadLine.ts nightAwaits`) |
| #754 | One press no longer ends the dragon: it says how to turn back, and the next one does it (`player/roar.ts askRoar`) |
| #755 | The compass says "Behind you" of the place it leads to, and the first chest has a chest's picture on it (`ui/Compass.tsx`) |
| #756 | On a phone the flask's button is off the coins and nearer the thumb (`ui/touch/fightPad.ts DRINK_LOW`); `hud-at-rest.spec.js` asks for it now |
| #757 | After the first fight one thing is told at a time, and the first stones rise when all has been read, never behind the player (`ui/useNotices.ts`) |
| #759 | What each rune does is said in plain words, in English and Chinese (`i18n/powerStrings.ts`) |

## What Kestrel left open

Nothing is half built. These are the ends that are loose, and how much is known of each.

**Seen in the code only, never tried in play** (each has a row in the registry)
- Some runes (Undertow, Stillness, Passing, Split, Bite, Pounce, Ram, Blood Rush, Chorus, Decoy, Riser, Through), the curse Giant's Arm, the bonds, the
  relics, the lords' gifts and the rift's own powers still go through walls: they ask `nearest` (`powers/deeds.ts`) or `reached` (`arms/armsWorld.ts`)
  and not `inOpen` or `onOpenGround`. Copy the scenes `powers-wall-*` in `tests/robot/corners/powers.js` for a new one.

**Seen in play on 29 December, not mended** (each has a row in the registry)
- Weapons hit an ordinary monster through old ruins, towers and arches: `blowLands` (`combat/blowPath.ts`) asks only the ground, and those stones are
  not ground. `GameMethods.wallBetween` knows them, and `reachesDragon` (`arms/armsWorld.ts`) shows how to ask it.
- A heavy blow throws a monster through the stone of an old arch: a thrown body asks only the ground (`game/mobSlide.ts`).

**Not tried by anybody**
- Whether a real newcomer is less lost since #752 to #759: they were found and tried by an agent playing as one, on a computer's screen and a phone's.
- The dragon behind other stones than its lair's, and with friends in. A power beside a wall with friends in. How it feels to fight with powers in a tight room:
  they are weaker there now, on purpose.
- How the softer tower boss feels to a person, and with friends in. Of robots, all four that go there beat it after #744, after #746 and
  after #747, in 4 to 9 turns; two, three and two of them went on to the ending.
- On a real iPhone: the share sheet for a picture, and a finger held on it. By ear: the shutter, and the join in the boss's music.
- Turned looks and changed keys with a real controller, a real phone or a keyboard that is not English.

**Looked at again on 29 December**
- *The phone robot loses to the Mirror Shrine's boss:* it did up to #744 (`4d39c5b8a0`), and won after #746 and after #747, all 20 legs to the ending
  both times. The fight is still close: robots of every kind fall there one to four times, and some need the leg's second try. Whether it is too hard
  for a person nobody has looked at.
- *A friend is stuck on "Hold on a moment" when the host leaves:* not so. Tried with two browsers: the friend waits one minute with "Go back to my
  world" on the screen, then reads that the world is closed, and gets home (`decisions.d/2026-12-24-a-visit-survives-a-reload.md`). A minute is
  long, and the host who closes a tab for good costs them that.

**Waiting for the owner's ear:** the boss's music goes round in 26 seconds, without its quiet opening. That stays unless they say otherwise. The other cut,
32 seconds with the opening, is not in the repository; `scripts/audio/music/README.md` says how to cut it again and where the whole track is.

**Red on main for days, and what it was** (looked at on 30 December): `coop`, `pictures`, the `line` robot, the storm of `speed` and the iPhone's two checks were
wrong themselves and are mended. The iPhone's Safari had not played since 24 December: it was never lent its card. What it says once it plays is news.

**In a cloud container:** `npm run draw` wants `VK_ICD_FILENAMES=/opt/lavapipe/lvp_icd.json` in front, and Node 24 from `/opt/node24/bin`. Playwright's
`channel: 'chromium'` finds no browser there: use a throwaway config without `channel` and with `executablePath: '/opt/pw-browsers/chromium'`.

## Settled by its owner: build on it

- **The look:** bright and vivid, realistic, no black outlines; gold light only where there is magic, never on buttons or hit sparks.
- **The feel:** big. The heaviest of the hit sounds tried, blows with weight, in the manner of the great action games.
- **The camera:** behind the hero, or through their eyes, by one button, remembered. Everything works in both, by thumb as well.
- **Smooth and quiet:** a steady 60 on an iPhone 17 Pro Max, an iPad Pro and an M3 Max with its fans at rest, before 120 anywhere.
- **Browsers of today only:** Chrome and Edge 140, Safari 26.3, Firefox 147 and later, on WebGPU. No fallback.
- **Mining is for treasure:** few, glowing veins to be spotted in caves, a giant guarding the best, nothing scattered in the ground and no chore
  like "break 30 blocks". Digging and building stay.
- **For everybody,** children to adults: a young player is never a reason to make it shallower, softer or without real stakes. Easy to read is the
  virtue. A level gained fills health and mana on purpose.
- **Money:** nothing in the game is sold today. Crates cost coins that are earned by playing, their chances are shown, and a repeat becomes useful.
- **Friends** come by a private link and there is no open chat.
- **The main address** is crafty.neondrop.gg. The one before, crafty-game.vercel.app, stays up, hands its saved worlds over and sends players on
  as long as `frontend/public/home.json` says so.

## Only its owner

- Opening the worlds for strangers, "Save my hero" and players that are AI agents. All three are built and shut: `vars` in `wrangler.jsonc`.
- Anything that costs money, GitHub's settings and releases, what a real phone feels like, the sound mix by ear.
- Main refuses a forced push by a rule of theirs. Never go round it. Its history was written anew once, on 24 December (16:05 UTC), so that every
  commit carries the owner's name. Never merge a branch from before that: bring over only what main lacks, on a new branch.

## The lines of work

Each works on a branch of its own and lands in small PRs. "Next" is in order.

| Line | Where it is | Next |
|---|---|---|
| **The world's picture** | Live: grass, firs, jungle, rivers of flowers, halls of the missions, the dragon's lair, blue nights, overgrown ruins, caves that have grown and are cut in split rock; mountains cut by rain and swamps that hold water (a new land version, `CARVED` in `world/worldSeed.ts`: an old save keeps its land), each kind of land with its own air; far builds seen from afar; the broken mountain, the Isleback, the hill in the sky, the sky whale, falling stars, mushrooms as tall as houses, a rainbow to ride, waterfalls to walk up to, a storm that walks with a still eye, footprints, young ice on cold water; under the sea coral gardens, kelp forests and shoals of fish (`world/seaBed.ts`, `world/shoals.ts`), mantas, turtles, jellyfish, dolphins and killer whales (`world/pods.ts`), and sunken ships with a chest in the hold (`world/wrecks.ts`, `missions/secrets/deeps.ts`); warm springs in the snow that throw you (`missions/secrets/hotspring.ts`); fireworks and paper lanterns on feast nights (`world/feast.ts`; `?feast` in the address shows them on any night); cliffs in beds of stone, dressed with ivy and crooked pines (`world/cliffSide.ts`); a blue grotto (`world/grottos.ts`), a frozen bay whose ice bears you with something under it (`world/frozenBays.ts`), great rocks in the seas (`world/seaStacks.ts`, a new land version, `STACKED`); the dark round a fire that is held (`render/theDark.ts`); northern lights as curtains (`render/aurora.ts`), great herds on the open land (`world/herds.ts`), petals that fly up (`scatter/petals.ts`); twelve laws a land can stand under, part of its seed (`world/law.ts`), and `?law=winter`, `moon`, `bloom`, `ash`, `ember`, `flood`, `mirror`, `night`, `wind`, `caps`, `deep` or `above`, which opens your own valley under one (`night/openLaw.ts`); a pale lantern by the gate that flies the hero to them and home (`missions/lanterns/lawLantern.ts`) | the road under the ring uses the laws next (the fun line leads); no new wonders until that road and "Hold the night" stand; a view of the sea at medium, 16.4 to 16.9 ms of a phone's 16.7 on a rented Mac (`scripts/perf/card-parts.mjs --places pods,reef-above`), and a crowded night by the Hearth, 16.5 at the lowest tier; a hollow tree in the jungle, thought out and not begun |
| **Characters** | Everybody is sculpted and moves by recordings: heroes, villagers, monsters, pets, the 28 creatures' skin, the four hybrids, the sea serpent, the title's heroes, and since 30 December the old captain of the cove, the village's cat and hens (`pets/villageLife.ts`), and Tansy, the family's girl, who plays at being you (`pets/childLife.ts`), with her mother and father, a carpenter and a baker (`pets/familyLife.ts`). Worn armour is seen, on friends too: five suits on the heroes' shared joints (`render/armour.ts`), and what lies under a plate is left out of the hero (`scripts/art/armour-hides.mjs`, to be run after a suit or a hero is baked). Cattle and creatures feed, lie down and sleep while nobody is near, and most monsters of the wild sleep by day (`game/wildLife.ts`) (`scripts/art/sculpt/cast`, `scripts/art/motion/moves`). Bodies far off keep only small pictures (#443). The bag's page turns the hero to the player, where they stand in the world, in what they wear (`game/faceView.ts`, `player/faceLens.ts`), with colours for hair, skin and clothes, hats, a lantern and a fire of one's own (`game/looks.ts`). Each lord of the night leaves a piece of a suit with powers (`game/sets.ts`, `arms/setPowers.ts`). After the first fight three young ones come to the fire and one of them stays (`pets/littleOnes.ts`); a catch, a growing-up and a fusion are filmed (`pets/friendFilm.ts`), and every creature can have a name. Tansy is a fourth hero: a child whom nothing hurts and nobody hunts, drawn at her own height on the others' bones (`game/heroes.ts` CHILD, `cast/hero_tansy.py`). A second pair of hands at the same screen plays one of the player's creatures (`input/secondHands.ts`, `pets/playedCreature.ts`). Beasts move by our own gaits, worked out from how they are built (`scripts/art/motion`). Hair is grown in locks from the scalp (`scripts/art/sculpt/hair.py`), with six heads of it to choose from (`cast/style.py`), and fur lies in locks too (`fur.py` LOCKS). Something of one's own comes up in one's steps, a lord's once it is beaten (`scatter/steps.ts`). The Shadow Dragon stands seventeen metres long (`DRAGON_GROWN`). A hero dances, nine dances with a tune each (`game/dances.ts`, `dance/`). Four people walk the roads, and two of them have something for whoever they meet (`game/settlers.ts`). Whoever stands on sunlit ground is lit by it (`render/bodyLight.ts`). The Ember Husk burns (`render/Burning.tsx`: a line in BURNS sets anybody on fire), and so do the rare weapons, each in its own way, in the air behind a swing too (`render/BladeLife.tsx`). What the night sends carries the story: the Husk has a hollow where its fire was, the Bonepicker a stolen coal in its ribs, and when they fall their light flies home to the last fire (`drops/freed.ts`; `SHINE` in a cast file: how much the game lifts a glow painted hot and dim). A lord of the night carries carved things, made in the forge (`night/lords/carved.ts`) | beards; what a hero wears on a phone, and what it costs there |
| **Speed** | On a rented Mac a new player sees the recorded opening 1 to 3 s after Start, with the world standing behind it after about 5; on a cold visit without it the hero stands there after 4 to 5 s and the first villager after 4 to 7. What is worked out off the page, now and then, is done by two or three helpers that stay (`utils/helpers.ts`), never by a worker of its own: putting one away held the page for up to 3 s. What a visit made (far land, water, halls, packed pictures) is kept in the browser for the next (`utils/kept.ts`, `render/keptPictures.ts`): coming back, the villagers stand there after 4 to 7 s and not 6 to 14. A newcomer's phone fetches some 15 MB before its first fight (28 on 30 December): only what is met by then (`store/firstBlow.ts`, `game/spawnWeights.ts` FIRST_KINDS), in the small files of `render/smallModels.ts` and `scripts/art/halve-sheets.py`; a body or a sheet baked anew needs its small one baked too, and a test says so. After a change to a worker look at `pictures` in orient: `first-programs.mjs` runs the workers too, and once lost the houses and the trees from its list unseen | a phone's crowded night, the dearest view of all: its price by parts is `card-parts.mjs --places night` (tried in vain: one light for all the lamps, where a blue spell by an orange fire turned grey; the crowd drawn before the land behind it); the longest stop of a first visit, 0.6 to 0.8 s; the hundred programs of a first night, 38 s of a Mac's work (`decisions.d/2026-12-25-what-a-program-costs.md`) |
| **Open worlds** | Open since 31 December, at the owner's word, on crafty.neondrop.gg alone (`decisions.d/2026-12-31-the-worlds-are-open.md`, which says how to shut them at once). Saved heroes, AI players and a keeper are built and stay off, each until the owner says so | the first real crowd. The count of a day's cost has never met a real bill |
| **Playing together** | Live since 24 December: private worlds by a link (`src/net/`). Since 31 December "Hold the night", a line of the title, or `?hold`: one fire that eats what is brought, pushes the dark back by day and burns down by night (`src/game/vigil.ts`, `src/vigil/`); friends pick each other up and throw each other (`src/net/carry.ts`). Robots play it together: a commit that says `[together 3 --nights 5]` | five in one world instead of four; how hard the nights are for two to five people; how long a friend's page waits before it says that the host is gone |
| **The address** | crafty.neondrop.gg serves the game, from the branch `live`, which follows main once an hour (`scripts/ci/live.mjs`). The old address sends players on with their worlds | nothing owed. Cloudflare builds `live` by itself since 25 December, 18:32 UTC, when its GitHub app was let see this repository. Not built a quarter of an hour after `live` moved (`npm run orient` says so)? Look first whether the app still may |
| **Landing** | The train, the guard and the full suite run by themselves | keep them quick |
| **Tests and robots** | Nine robots play the whole game after every landing, three of them in a land nobody has seen. Every behaviour of the game was listed from the code and answered by 31 December (4,396), and some 300 are played by the corner scenes (`tests/robot/corners`, label `corners` on a PR) | what is new since #787; what was found large and left: the squad cannot be hurt |
| **Reading** | Every landing is read by somebody who did not write it (`memory/reads/`) | the next batch, then the whole source |
| **How fun it is** | Live: a foretold lord each night, runes that rise and combine, bosses that bite, gold carp at every waterfall, a ride on the sky whale (`src/world/isleback*.ts`, `src/missions/secrets/isle*.ts`), a home in the village for every creature caught (`src/pets/home*.ts`, `src/game/homeRoster.ts`), a moment for what joins, grows or becomes one (`src/ui/hud/Friend.tsx`), a giant weapon struck on Mara's anvil, and a map of the land that fills in where one has been and carries one along the old light (`src/ui/map/`, `src/world/landMap.ts`, `src/game/seenLand.ts`), and a last fire whose loss puts the village's lanterns out, with a light to be fetched for it from a shrine (`src/night/bringLight.ts`, `src/night/fireWatch.ts`, `src/game/fireOut.ts`). Monsters stand still past the first days, and the player picks at the fire how deep the night goes, twenty steps of one rule each (`src/game/dark.ts`, `decisions.d/2026-12-31-strength-one-can-feel.md`). Weapons carry wonders, each from a place of its own, and crates are broken open by blows (`src/game/wonders.ts`, `src/powers/wonders.ts`, `src/night/crateBreak.ts`, `decisions.d/2026-12-31-wonders-and-crates.md`); the spinning crate stays until it is plain which one players love more. A road of five islands hangs over the village, another one each day with laws of its own, and goes on past its lord for as long as one dares (`src/missions/lanterns/`, `?road=<day>` walks that day's, `decisions.d/2026-12-31-the-lantern-road.md`), with seven kinds of trial, each once on every road and harder with each road flown on (`TRIALS` in `trials.ts`; a new one is a file like `volley.ts`, its picture in `TrialViews.tsx`, its hands in `tests/robot/corners/lanterns.js`); it opens a second and a third place for a relic. A lord's health is in plates that each stand for a moment (`src/game/greatOnes.ts`), the title says who comes tonight, the Rift's waves wear traits (`wearsOf` in `src/missions/rift/rules.ts`), and one's own pets thin out where they would stand in the picture (`src/render/standAside.ts`). A crate left lying hops to its player (`src/night/crateHops.ts`), one's own creature comes to the hand and is patted (`src/pets/creaturePat.ts`), the dodge is told in the fight (`src/night/dodgeWord.ts`), Old Pike asked again tells of what nobody has found yet (`src/game/hearsay.ts`), and what is won comes on one card at a time (`src/store/words.ts`) | nights that are a match for whoever comes home from a long road: deeper steps open by strength (in hand); then a new rune that breaks an old pair without a word, two and three players for a whole evening |
| **From the registry** | Kestrel's, 25 to 29 December: see what it landed and what it left open, above | any row owned by `anyone`; the runes that still go through walls; short clips, once it is seen that pictures get shared |
| **The launch video** | A one-minute trailer and three upright cuts, made 26 December from the running game. Its shots are `scripts/visual/_trailer.mjs`, each also `-tall`; push a commit that says `[film t-rise --scale 2]` and `film.yml` films them | its owner has the files and posts them. No advertisement or paid promotion with the game's own sound: some of it may not be used commercially (`docs/licences/NONCOMMERCIAL.md`). Then more of whichever short people watch |
| **Clearing out** | Done: the old documents (390 files to some 40), code nothing reaches in every area (#616, #637, #712, #763), and tests that repeated the code they tested. On 31 December the 370 test files that had gone or shrunk were tried once more against planted bugs, beside today's: of 1,925 bugs they noticed, today's missed 53, and what a player would notice of those came back as short cases | code, tests and assets of what lands from now on, a little each week. A body that gets recorded moves (`src/motion/packs`) loses its own clips and its maker's moves in the same PR, as 26 did on 31 December (3.4 MB) |

Open work that no line has taken is `memory/registry.jsonl`.

## Tried, and not worth doing again

- **Another engine or language.** Unreal's web export is experimental. Rust and Rattle save a millisecond of a background job
  (`decisions.d/2026-12-24-rattle-test.md`). TypeScript, three.js and Rapier stay.
- **More than one worker for the land:** it owns the voxels, the biome map and the order of the edits. A pool would need the whole world in each and a
  protocol to keep them in step. Look again only if a real device shows that its queue is the wait.
- **A second way of drawing** for browsers without WebGPU (`_getFallback` in `render/webgpuRenderer.ts`): three's own WebGL drew a broken world.
- **Compressed textures by file** (KTX2): the pictures are packed on the card as they load (`render/packPictures.ts`).
- **What was tried to make a frame cheaper and gave nothing:** `decisions.d/2026-12-23-what-a-frame-sends.md`; grass: `2026-12-23-thick-grass.md`.
- **Asking the card earlier, or for more programs earlier,** to shorten the first stop: timed, no gain.
- **Ending a shader where a leaf has a hole,** and TAA's memory in 11 bits a colour: no gain, and rounding that shows.
- **Vercel's paid plan, GitHub Pages, a database for saved worlds:** not needed for what the game does now.
