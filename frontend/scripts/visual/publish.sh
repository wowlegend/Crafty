#!/bin/sh
# publish.sh <dir> <job>: puts a folder on refs/lab/<day>-<sha8>-<job>, where a cloud session can fetch it.
set -e
dir=$1; ref="refs/lab/$(( $(date +%s) / 86400 ))-$(git rev-parse --short=8 HEAD)-$2"
export GIT_DIR="$GITHUB_WORKSPACE/.git" GIT_INDEX_FILE="$RUNNER_TEMP/lab-index"
git read-tree --empty
(cd "$dir" && git --work-tree=. add -A -f .)
commit=$(git -c user.name=wowlegend -c user.email=36414223+wowlegend@users.noreply.github.com commit-tree "$(git write-tree)" -m "$2 for $GITHUB_SHA")
git push -f origin "$commit:$ref"
echo "\`git fetch origin $ref && git archive FETCH_HEAD | tar x -C <dir>\`" >> "$GITHUB_STEP_SUMMARY"
