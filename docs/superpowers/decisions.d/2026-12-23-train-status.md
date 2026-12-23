# 2026-12-23: main refused the train's first two green runs

Branch protection wants `ci ok` on the exact commit. It counts the check of a run started by a pull request or a push, but
not of one started with `workflow_dispatch`, which is the only way a workflow can start another. The train and the guard
start theirs so, and main refused both green trains. The `ci ok` job of a dispatched run now also posts a commit status of
the same name, after the same condition. Nothing is let through that did not pass.

Three things the first runs showed, fixed with it: a PR already red on its own no longer boards with sound ones; a job
that timed out on a slow machine is run once more instead of counting as the change's red; a merge commit's hook tests
only what the merge resolved, where it had run every test of what main brought.
