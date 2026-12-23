# 2026-12-23: the guard has a workflow of its own

The guard ran as a job of `full.yml`, which runs once at a time. Its search for the landing that broke a spec takes ten
minutes to an hour, and the next full suite waited for it, just when main most needs one. `full.yml` now calls
`guard.yml` with its run and commit. A guard that finds a later commit already marked good says so and stops.
