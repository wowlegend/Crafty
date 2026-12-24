# Decisions

A short file, `YYYY-MM-DD-what.md`, for what the code cannot say: why it is so, what was tried and dropped, a number and how it was
measured. Say how a thing works at the top of its source file instead. Write it in the PR that makes the change; when it stops being
true, change it or delete it. Cite a file by name.

On 24 December 2026 some 390 documents were read against the code and what was still true and needed went here, into `docs/HANDOVER.md` and
into the rule files. The rest, among it `DECISIONS.md`, whose items a few old comments still name, is in git: `git log --diff-filter=D --name-only -- docs memory`.
