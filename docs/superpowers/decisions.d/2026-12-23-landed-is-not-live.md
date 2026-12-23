# Landed is not live: one deployment carries many landings

2026-12-23. Vercel's free plan makes 100 deployments in 24 hours. One per landing spent them by 11:20 UTC and nothing went live
for fourteen minutes; room then came back one at a time, about every fourteen (a hundredth of a day).

- `vercel.json` says `main: false`. Every car ends in two commits: one that says true, one that says false again. When a car has
  passed and twenty minutes are over, main is moved to the first, Vercel takes it, and then to the second. With no car on the
  line main gets the two as it stands. At first the train chose one car as it left: whatever that car carried unchecked could
  hold back what had landed (13:44 UTC, a save that did not load), and a quicker car behind it passed it.
- `refs/live/asked` is the last commit Vercel was asked for. A refusal on it is tried again after twenty minutes.
- An ignored build step was no way out: Vercel counts it as a deployment. A `live` branch needs the production branch changed
  in Vercel's own settings.
- A game that cannot be played is undone in a commit that goes live at once; the pace leaves about one an hour for that.
- The page carries its commit (`<meta name="build">`), and `land.mjs` reads it from the live address.
