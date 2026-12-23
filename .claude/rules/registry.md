---
paths:
  - "memory/registry.jsonl"
---
# The registry: open work, one JSON object a line

Write a row only for something a player would notice that you are not fixing now. Search first
(`npm run orient -- --registry <word>`). Copy a row for its shape: `id` (unique), `title` (plain words), `kind` (bug,
feature, debt), `area`, `severity` (HIGH, MED, LOW), `playerVisible`, `owner`, `lane`, `opened`, `updated`, `acceptance`
(how we know it is done) and `evidence`. **Fixed means delete the row** in the PR that fixes it; git keeps it. The train
merges the file row by row, so two PRs never conflict in it.
