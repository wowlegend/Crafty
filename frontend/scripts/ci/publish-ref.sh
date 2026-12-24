#!/bin/sh
# publish-ref.sh <dir> <ref> [message]: puts a folder on a ref outside refs/heads, as a commit of its own. A cloud session cannot download an
# artifact, but it can `git fetch origin <ref> && git archive FETCH_HEAD | tar x -C <dir>`.
set -e
dir=$1 ref=$2
[ -n "$(ls -A "$dir" 2>/dev/null)" ] || { echo "nothing to put on $ref"; exit 0; }
# GitHub lets the token of a fork's pull request, or of Dependabot's, only read, whatever the workflow asks for.
from=$(jq -r '.pull_request.head.repo.full_name // empty' "$GITHUB_EVENT_PATH")
if [ "${from:-$GITHUB_REPOSITORY}" != "$GITHUB_REPOSITORY" ] || [ "$GITHUB_ACTOR" = 'dependabot[bot]' ]; then echo "not put on $ref: this run may only read"; exit 0; fi
export GIT_DIR="$GITHUB_WORKSPACE/.git" GIT_INDEX_FILE="$RUNNER_TEMP/publish-$$"
git read-tree --empty
(cd "$dir" && git --work-tree=. add -A -f .)
commit=$(git -c user.name=wowlegend -c user.email=36414223+wowlegend@users.noreply.github.com commit-tree "$(git write-tree)" -m "${3:-$ref}")
for wait in 10 30 60 0; do # GitHub can be unreachable for a minute
  git push --quiet --force origin "$commit:$ref" && { echo "git fetch origin $ref"; exit 0; }
  sleep $wait
done
exit 1
