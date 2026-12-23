# Landed is not live: one deployment carries many landings

2026-12-23. Vercel's free plan makes 100 deployments in 24 hours. One per landing spent them by 11:20 UTC and nothing went live
for fourteen minutes; room then came back one at a time, about every fourteen (a hundredth of a day).

- `vercel.json` says `main: false`. The train switches it on in one car at most every twenty minutes, in a commit of its own on
  top of the car's riders, so the commit that goes live is the one that was checked. The next car switches it off again.
- An ignored build step was no way out: Vercel counts it as a deployment. A `live` branch needs the production branch changed
  in Vercel's own settings.
- A game that cannot be played is undone in a commit that goes live at once; the pace leaves about one an hour for that.
- The page carries its commit (`<meta name="build">`), and `land.mjs` reads it from the live address.
