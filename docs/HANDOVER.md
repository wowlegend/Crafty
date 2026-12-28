# Handover: where Crafty stands

For a session that knows nothing but this repository. Written 24 December 2026, 15:45 UTC, and written again after each big landing; what
changes by the hour is `cd frontend && npm run orient`, and where the two differ, orient is right.

## The game

An action RPG that opens from a link. You wake in a village whose fire, the Hearth, keeps the night away. By day you wander, dig, build,
sail, glide, fish and win creatures; at night monsters come for the fire. Five missions (the Sunken Bell, the Mirror Shrine, the Lost Pup, the
Upside-Down Tower, the Pirate's Three Maps) lead to a giant crab that is an island, and to the ending; after it there are rematches, the
Ember Rift's waves, New World and free play. Three heroes (the Warden first), sixteen weapons, four elements and thirty-five runes, a dragon,
28 creatures to bind, blood moons, up to four friends in one world by a link. Phones, tablets, computers, controllers; English and Chinese.

## The first ten minutes

1. `cd frontend && npm install && npm run orient`: what main is, what is live, what is red and whose it is, the open PRs.
2. `CLAUDE.md`, then the rule file for whatever you touch. Landing is `node scripts/dev/land.mjs go --wait` from an open PR.
3. Look and play before you judge: `npm run draw -- scene.tsx --finish` for a picture, `node tests/robot/run.mjs` for a whole journey.
4. Asked "why is it so?": the top of the source file, then `docs/superpowers/decisions.d` (some twenty short files).

An account that is new to this needs: the repository attached with write access to GitHub, Node 24, and, from its owner, their word that
Crafty pull requests may be merged without asking (that rule lives in the account, not here).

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
- Main refuses a forced push by a rule of theirs. The commits before 24 December carry other names; putting that right waits for them to
  lift the rule themselves. Never go round it.

## The lines of work

Each works on a branch of its own and lands in small PRs. "Next" is in order.

| Line | Where it is | Next |
|---|---|---|
| **The world's picture** | Live: grass, firs, jungle, rivers of flowers, halls of the missions, the dragon's lair, blue nights, overgrown ruins, caves that have grown and are cut in split rock; mountains cut by rain and swamps that hold water (a new land version, `CARVED` in `world/worldSeed.ts`: an old save keeps its land), each kind of land with its own air; far builds seen from afar; the broken mountain, the Isleback, the hill in the sky, the sky whale, falling stars, mushrooms as tall as houses, a rainbow to ride, waterfalls to walk up to, a storm that walks with a still eye, footprints, young ice on cold water | a crowded night by the Hearth at the lowest tier (16.2 ms of a phone's 16.7 on a rented Mac, `scripts/perf/card-parts.mjs`); more places that look odd from afar and pay off when you get there |
| **Characters** | Heroes, villagers, monsters in recorded motion are live. #443 (less memory for bodies far off) is agreed to; it lands when `look frames` and `two players · real GPU` pass on it merged with main | #443; the rod and the sea serpent; four new hybrids; real skin for the 28 creatures |
| **Speed** | A first visit shows the world 5 to 6 s after Start on a rented Mac, its film after about 11 s; a returning player 2 s | why the film waits; the page's own work a frame (18 to 33 ms on that Mac); the up to 2 s stop as a first visit begins, which is Chrome's own there and unknown on an iPhone |
| **Open worlds** | Built and shut. #606 mends what fresh readers found before anybody may come in | #606, then fresh readers once more, then a proof that a day's bill ends, then the owner's yes |
| **The address** | crafty.neondrop.gg serves the game, from the branch `live`, which follows main once an hour (`scripts/ci/live.mjs`). The old address sends players on with their worlds | nothing owed. Cloudflare builds `live` by itself since 25 December, 18:32 UTC, when its GitHub app was let see this repository. Not built a quarter of an hour after `live` moved (`npm run orient` says so)? Look first whether the app still may |
| **Landing** | The train, the guard and the full suite run by themselves | keep them quick |
| **Tests and robots** | Nine robots play the whole game after every landing | every behaviour of the game, one by one |
| **Reading** | Every landing is read by somebody who did not write it (`memory/reads/`) | the next batch, then the whole source |
| **How fun it is** | Begun 24 December | play for hours, find where a player would stop, build the boldest few answers |
| **From the registry** | Landed 25 December: boss music without its silent gaps (#737), up and down turned round for a mouse, a controller or a thumb (#738), every key changeable on the Controls page (`input/bindings.ts`), a picture of the moment without the HUD, by I or from the pause page (`render/snapshot.ts`). 26 December: a wall stops fire and ice that lie on the ground (`world/onTheGround.ts`). 28 December: a wall also stops the four beasts' powers (`arms/beastPower.ts`), pillars and whirlwinds (`powers/fields.ts`); holes, orbs, the mantle, cataclysms, bursts and the Hearts' and titan's powers still go through one, by the code, and are left for later | any row owned by `anyone`; short clips, once it is seen that pictures get shared |
| **The launch video** | A one-minute trailer and three upright cuts, made 26 December from the running game. Its shots are `scripts/visual/_trailer.mjs`, each also `-tall`; push a commit that says `[film t-rise --scale 2]` and `film.yml` films them | its owner posts it; then more of whichever short people watch |
| **Clearing out** | The old documents are gone (390 files to some 40). Under way: code nothing reaches, tests and tools that catch nothing | see the `cloud/clear-out-*` PRs |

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
