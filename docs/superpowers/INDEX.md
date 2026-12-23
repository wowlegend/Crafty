# docs/superpowers: the map

Everything here but two things is history: background for a decision, never a description of the game today.

- **`decisions.d/`** is live: one short dated file per change a later session would wonder about. `DECISIONS.md` is the
  record up to 2026-12-23, cited in code comments by item number.
- **`command-record.html`** is live: Kevin's page, written by `frontend/scripts/ci/command-record.mjs` from
  `command-record.json` and the registry.
- `specs/` and `plans/` say why a part of the game was built the way it was; code comments cite them.
- `HISTORY.md` is one page on how the project got here. The audits, `research/`, `sota-2026-09/`, `masterpiece-2026-10/` and the
  other files are the evidence of their day.

Live state is `cd frontend && npm run orient`; open work is `memory/registry.jsonl`. The old cursor and status file
(`memory/ACTIVE_PLAN.md`, `memory/STATUS.md`) and the closed registry rows are in git at `9ef7d69f`; records that left before that
are at the tag `records/2026-10-29`.
