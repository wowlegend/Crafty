---
paths:
  - "memory/registry.jsonl"
---
# The registry: open work, one JSON object a line

Write a row only for something a player would notice that you are not fixing now. Search first
(`npm run orient -- --registry <word>`). Copy a row for its shape: `id` (unique), `title` (plain words, what the player meets), `kind` (bug,
feature, debt, doubt), `area`, `severity` (HIGH, MED, LOW), `owner` (a line of work, `anyone`, or `Kevin` for what only he can do), `opened`,
`acceptance` (how we know it is done) and `evidence`. **Fixed means delete the row** in the PR that fixes it; git keeps it. The train
merges the file row by row, so two PRs never conflict in it.
