#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 Lanka Software Foundation

# Places a release among the others, for the release.yml jobs that act on it.
# Prints two lines, ready for GITHUB_OUTPUT:
#   is_latest=true|false  true when TAG is the highest stable release on origin.
#                         Only the highest release moves the `latest` and major
#                         image tags, becomes GitHub's latest release and
#                         updates the Homebrew cask. A pre-release never does.
#   previous_tag=vX.Y.Z   the highest earlier release in HEAD's history, where
#                         GitHub's list of merged pull requests starts. A
#                         pre-release counts as an earlier release only for a
#                         pre-release.
#
# It reads origin's tags rather than taking them from an earlier job, so a
# failed job that is re-run after a newer release has shipped sees that
# release. HEAD must be the released commit; previous_tag needs the full
# history (actions/checkout with fetch-depth: 0).
#
# Usage: release-place.sh vX.Y.Z
set -euo pipefail

tag="${1:?usage: release-place.sh vX.Y.Z}"
here=$(dirname "$0")
stable() { grep -v -- '-' || true; }

if [[ "$tag" == *-* ]]; then
  is_latest=false
  earlier=$(git tag --merged HEAD --list 'v*')
else
  highest=$({ git ls-remote --tags --refs origin 'v*' | sed 's|.*refs/tags/||'; echo "$tag"; } \
    | stable | bash "$here/highest-version.sh")
  if [ "$highest" = "$tag" ]; then is_latest=true; else is_latest=false; fi
  earlier=$(git tag --merged HEAD --list 'v*' | stable)
fi
previous=$(printf '%s\n' "$earlier" | { grep -vx -- "$tag" || true; } | bash "$here/highest-version.sh")

echo "is_latest=${is_latest}"
echo "previous_tag=${previous}"
