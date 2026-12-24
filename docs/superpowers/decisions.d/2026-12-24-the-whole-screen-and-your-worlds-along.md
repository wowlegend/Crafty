# The whole screen, and your worlds come along

The first real phone was held sideways in Safari, where the browser's bars take a third of the height.

- **A finger on play takes the whole screen** wherever the browser gives it, asked of the browser and never of its name: the same
  Chrome can on Android and cannot on an iPhone. A computer has a button on the title, in the menu and beside a pause. Leaving is a no that
  is remembered until the button is pressed again; a file picker or another app is not a no. (`frontend/src/input/fullScreen.ts`)
- **An iPhone gives it to nothing but a video**, so there the way is the home screen icon. A player who comes back is told once, on the
  title, with steps and a picture; never again, and never from the icon.
- **iOS gives the icon a storage of its own**, so the worlds would stay behind. While the steps are open the page's own address carries
  them, packed after a `#`, which goes to no server; the icon is made of that address and opens with them. Safari is given no
  manifest at all (`index.html`): an icon made with one opens the manifest's address, also when the page took it off first. (`ui/HomeScreenPage.tsx`)
- **The same link carries a world anywhere**: between browsers, and from an older address of the game to this one. A world has "Take it with you"
  on the Worlds page; the title of an older address offers all of them. Bringing one never touches one that is already there: it comes
  in beside it, and the original stays where it was. (`game/worldCode.ts`, `game/worldArrival.ts`)
- **Every page is measured by what the browser shows** (`postcss.config.cjs` turns each `vh` into `dvh`), and in play the coins, the
  news and the buttons have their own room at 320 px of height (`theme/hud.css`, `tests/e2e/hud-at-rest.spec.js`). What an adventure
  announces waits for what a villager is saying.
- **A hole has walls of earth.** The ground's material gave every steep the cliff's grey, so a pit in a meadow had torn grey edges. The mesher now marks
  what was dug (`world/smoothSurface.ts` SMOOTH_CUT).

What only Safari can say is asked of it by `scripts/visual/home-screen.mjs`, a finger in the iPhone simulator: `[icon]` in a commit
of a branch that `safari.yml` names. Safari 26.5 said on 2026-12-24: an icon keeps an address of 600,000 characters whole; its
storage is its own, but for the cookies; its picture is fetched only once the sheet is up, and one that is late is a letter for
good, so the picture rides in the page; and a `black-translucent` status bar leaves 62 px bare at the foot, so ours is black.

- **What lies on the land breaks.** A boulder, a fallen log or an old stump took a pick with no answer. A few blows now bring it apart, and it pays its
  stone or wood (`world/breakThings.ts`). One edit in the save says so: air recorded where air is, over the ground it stood on.
