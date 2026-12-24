# The harness reviewed: 2026-12-23, at 9ef7d69f

The next review (`.claude/skills/harness-review/SKILL.md`) starts from that commit.

Found: cloud sessions load the root `CLAUDE.md` and nothing else by themselves, and ten claims in the rule files had become false in one
morning of deleting tests. So a rule that a selector can see is lint, and what is left as prose is opened and checked, not trusted.

Tried and not taken:
- `eslint-plugin-react-hooks` 7: no broken hook order in the game, and 85 findings of its compiler that fight how R3F works.
- A ban on React state inside `useFrame`: 26 hits, all harmless, since R3F always calls the newest callback.
- A ban on swallowed waits in specs: 29 hits that would have to be sorted first.
