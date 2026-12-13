#!/bin/bash
# install-chromium.sh — Playwright's Chromium and its system libraries, on a GitHub-hosted Ubuntu runner.
#
#   bash ../ci/install-chromium.sh        (from frontend/, where Playwright is installed)
#
# Why not the bare `npx playwright install --with-deps chromium`: --with-deps runs `apt-get update`, which reads every
# source the runner image ships, and one of them is a third-party repository Chromium needs nothing from
# (packages.microsoft.com, for dotnet and the Azure CLI). On 2026-12-13 it answered 403 for a few minutes, apt-get
# exited 100, and one e2e shard of PR #119's run failed before a test ran (job 151064649872). So: drop the image's
# Microsoft source, which nothing in this repo installs from, and try three times, since the Ubuntu mirrors can blink too.
set -u
if [ -n "${GITHUB_ACTIONS:-}" ]; then
  sudo rm -f /etc/apt/sources.list.d/microsoft-prod.list /etc/apt/sources.list.d/microsoft-prod.sources
fi
for try in 1 2 3; do
  if npx playwright install --with-deps chromium; then exit 0; fi
  echo "install-chromium: try $try of 3 failed" >&2
  [ "$try" -lt 3 ] && sleep $((try * 15))
done
exit 1
