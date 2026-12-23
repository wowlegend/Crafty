---
paths:
  - "memory/registry.jsonl"
---
# The registry: open work, one JSON object a line

Write a row for something a player would notice that you are not fixing now. Search first
(`npm run orient -- --registry area`). Fields: `id` (unique), `title` (plain words), `kind` (bug, feature, debt), `area`,
`severity` (HIGH, MED, LOW), `state` (open, in-flight, closed), `opened`, `updated`, `acceptance` (how we know it is done),
and `closedBy` when it is. Nothing checks the shape. Landings merge the file row by row, so two PRs never conflict in it.
