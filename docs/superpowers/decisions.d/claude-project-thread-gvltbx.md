## 2026-12-18 (the required check's own fetch) — [KEVIN] "Maximal agentic autonomy and minimal manual burdens"

D+1. **`ci ok` reads its two files through the contents API with retries, not a git fetch** (`.github/workflows/ci.yml`).
     On #149's 1202d058 every job passed, and `ci ok` came back cancelled: actions/checkout's sparse fetch of ci.yml and
     ci-ok.mjs hung past the job's 5-minute limit, so the lane ran 50 minutes of e2e again to get a verdict. The step now
     fetches each file by curl at the run's sha, 30 s a try and up to five tries. ci-required-check still holds: no step
     of the job is skippable or softened by continue-on-error, which a second checkout behind `if:` would have needed.

     **Reflection.** The aggregate check was built to be impossible to pass by accident and was still easy to lose by
     accident; a required check's own plumbing needs the same retry thought as the jobs it judges.
