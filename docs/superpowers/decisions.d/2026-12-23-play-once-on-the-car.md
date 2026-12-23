# 2026-12-23: a change is played once, on the commit that lands it

At 06:20Z all forty of the account's machines were taken and fifteen jobs waited, a hundred seconds each, landings among
them. Every push of every PR ran the whole landing check (nine jobs), and the train then ran it again on the car. A PR's
push now runs lint, the build and the logic tests (three jobs, about two minutes); the play specs run on the car alone.
What is given up: a play spec a PR breaks is told when its car is red, not while it is still being written.

The same shortage on the five macOS machines: main is photographed once an hour, not at every landing; two-player runs
start for a change to the network code, not to every system; the First Night's "awaiting beats" run is deleted, since no
beat has awaited anything for weeks. The full suite takes the four machines this frees, dealt by how long each spec took
last time.

Later the same morning: the full suite still stood 5 to 15 minutes in line, because pictures, speed runs and two-player
runs took whatever Mac came free. They now take turns on two of the five (`mac-pictures`, `mac-other`, with
`queue: max` so no one's run is dropped), and the suite has three. A picture may wait longer; a break is seen sooner.
