# 2026-12-23: the train runs in cars, three side by side

With seventeen sessions landing, a ready PR waited about eight minutes from the label to main, and only four of those were
its own check: the rest was the round before it, and the rounds main spent waiting for a PR that edits a workflow. A PR
that conflicts was told only when its round began.

A car is main plus every car ahead plus its own PRs, and each is checked on that exact commit while the ones ahead still
are. main moves to the furthest green car, since that commit holds all the others and passed whole. A red car takes the
cars behind it off the line, and their PRs board again at once. Rehearsed on a copy with a stubbed GitHub: a mixed stream
with a red PR, two conflicts, a flaky job and a killed train; two PRs that break each other; a steady stream.
