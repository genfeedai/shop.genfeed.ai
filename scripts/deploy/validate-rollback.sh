#!/usr/bin/env bash
# Fail before a rollback runs unless it targets an approved, already-released version.
# Rollback only ever redeploys a release this repository published: the tag must exist
# and sit on master history, so a typo or an unreviewed branch cannot reach production.
set -euo pipefail
test "$GITHUB_REF" = refs/heads/master
test "$APPROVAL" = rollback-production
[[ "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
git show-ref --verify --quiet "refs/tags/$VERSION" || { echo "::error::Release tag $VERSION does not exist"; exit 1; }
source_sha=$(git rev-list -n 1 "$VERSION")
[[ "$source_sha" =~ ^[0-9a-f]{40}$ ]]
git merge-base --is-ancestor "$source_sha" origin/master
printf 'source_sha=%s\nversion=%s\n' "$source_sha" "$VERSION" >> "$GITHUB_OUTPUT"
