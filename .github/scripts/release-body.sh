#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Copyright (c) 2026 Lanka Software Foundation

# Prints the body of a release's GitHub Release, which release.yml passes to
# GoReleaser with --release-notes:
#   1. the version's CHANGELOG.md section (NOTES);
#   2. the published images, each with its digest: DIGESTS holds one
#      <image>.txt file per image, containing that image's digest;
#   3. how to install the Helm chart, published at the same version;
#   4. how to install the ondx CLI. The latest release shows the commands that
#      install the newest version. Any other release, such as a pre-release,
#      shows commands pinned to its own version, since the newest version is a
#      different one;
#   5. GitHub's list of the pull requests merged since the previous release
#      (PULL_REQUESTS), when given and not empty.
#
# Environment:
#   TAG         the release tag, vX.Y.Z
#   REPOSITORY  the repository on GitHub, owner/name (GITHUB_REPOSITORY in Actions)
#   IS_LATEST   true when this is the highest release (release-place.sh)
#   REGISTRY    the image registry; ghcr.io by default
#
# Usage: release-body.sh NOTES DIGESTS [PULL_REQUESTS]
set -euo pipefail

usage="usage: release-body.sh NOTES DIGESTS [PULL_REQUESTS]"
notes="${1:?$usage}"
digests="${2:?$usage}"
pull_requests="${3:-}"
tag="${TAG:?TAG is not set}"
repository="${REPOSITORY:?REPOSITORY is not set}"
is_latest="${IS_LATEST:?IS_LATEST is not set}"
registry="${REGISTRY:-ghcr.io}"

root=$(cd "$(dirname "$0")/../.." && pwd)
version="${tag#v}"
owner=$(printf '%s' "${repository%%/*}" | tr '[:upper:]' '[:lower:]')
scripts="https://raw.githubusercontent.com/${repository}/main/scripts"
module=$(awk '$1 == "module" { print $2; exit }' "$root/go.mod")

images=()
for file in "$digests"/*.txt; do
  [ -e "$file" ] || continue
  images+=("$(basename "$file" .txt)")
done
if [ "${#images[@]}" -eq 0 ]; then
  echo "release-body.sh: no image digests in ${digests}" >&2
  exit 1
fi

cat "$notes"
echo
echo "_From [CHANGELOG.md](https://github.com/${repository}/blob/${tag}/CHANGELOG.md)._"
echo
echo "---"
echo
echo "### Docker images"
echo
echo "| Image | Digest |"
echo "| --- | --- |"
for image in "${images[@]}"; do
  digest=$(tr -d '[:space:]' < "$digests/${image}.txt")
  echo "| \`${registry}/${owner}/${image}:${version}\` | \`${digest}\` |"
done
echo
echo '```bash'
for image in "${images[@]}"; do
  echo "docker pull ${registry}/${owner}/${image}:${version}"
done
echo '```'
echo
echo "Each image is a manifest list for \`linux/amd64\` and \`linux/arm64\`, with an SBOM and build provenance attached, and the digests above are the lists' digests. It was scanned for fixable CRITICAL CVEs before it was tagged."
echo
echo "The Admin and Member Portals are paused, unsupported prototypes, so the release has no images for them. Manage OpenNDX with the \`ondx\` CLI or the Portal Backend API."
echo
echo "### Helm chart"
echo
echo "Chart ${version} deploys the images above by default. [Its README](https://github.com/${repository}/blob/${tag}/deploy/helm/openndx/README.md) lists the values it needs."
echo
echo '```bash'
echo "helm upgrade --install openndx oci://${registry}/${owner}/charts/openndx --version ${version} \\"
echo "  --namespace openndx --create-namespace \\"
echo "  -f my-values.yaml \\"
echo "  --set-file 'orchestrationEngine.configFiles.schema\\.graphql=schema.graphql'"
echo '```'
echo
echo "### ondx CLI"
echo
if [ "$is_latest" = true ]; then
  echo '```bash'
  echo '# macOS / Linux'
  echo "brew install ${owner}/tap/ondx"
  echo '# or'
  echo "curl -fsSL ${scripts}/install.sh | sh"
  echo '```'
  echo
  echo '```powershell'
  echo '# Windows'
  echo "irm ${scripts}/install.ps1 | iex"
  echo '```'
else
  echo "These commands install this release, ${tag}:"
  echo
  echo '```bash'
  echo '# macOS / Linux'
  echo "curl -fsSL ${scripts}/install.sh | ONDX_VERSION=${tag} sh"
  echo '# or, with Go'
  echo "go install ${module}/cmd/ondx@${tag}"
  echo '```'
  echo
  echo '```powershell'
  echo '# Windows'
  echo "\$env:ONDX_VERSION = '${tag}'; irm ${scripts}/install.ps1 | iex"
  echo '```'
fi
echo
echo "Verify a download: \`gh attestation verify <file> --repo ${repository}\`"

if [ -n "$pull_requests" ] && [ -s "$pull_requests" ]; then
  echo
  echo "---"
  echo
  cat "$pull_requests"
fi
