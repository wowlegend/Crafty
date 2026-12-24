# The main address moves from Vercel to Cloudflare

Vercel keeps every version for 30 days, and its free plan holds 10 GB of them. A version is 88 MB, so at one in twenty minutes that was full
on 24 Dec 2026. It still took the next one. Kevin chose crafty.neondrop.gg as the main address the same day ("Yes, move it").

- Until the move Vercel gets one version in three hours, so that there is room for the one that hands players' saved worlds over. That one
  goes with `land.mjs go --now`, as does a repair of a live game that cannot be played.
- The branch `live`, which Cloudflare builds, follows main once an hour and no longer waits for Vercel.
- `HOME` in `frontend/scripts/ci/live.mjs` says which address "live" means. Set to `cloudflare`, Vercel gets nothing but what a PR asks for, and
  `land.mjs status` tells of crafty.neondrop.gg. The train reads that page and writes what it serves to `refs/live/served`, because a cloud
  session may not open it. A version that is not there after fifteen minutes is said to be missing.
