# Release Guide

A release is a pull request. It sets `version.txt` to the new version and adds that version's section to `CHANGELOG.md`. Merging it releases that version: [`auto-tag.yml`](../.github/workflows/auto-tag.yml) tags the merge commit and starts [`release.yml`](../.github/workflows/release.yml), which publishes the images and the `ondx` CLI and creates the GitHub Release. Nobody tags by hand.

`version.txt` holds the version as its tag name (`v0.8.0`), and `CHANGELOG.md` headings hold the number alone (`## [0.8.0]`). Versions follow [Semantic Versioning](https://semver.org/). Before 1.0, a breaking change or a new feature raises the minor version (0.7.0 to 0.8.0), and fixes alone raise the patch version (0.8.0 to 0.8.1).

## Cutting a Release

1. **Open a release pull request** from `main`, on a branch named `chore/release-vX.Y.Z`, with the title `chore(release): vX.Y.Z`. It changes two files and nothing else:
   - `version.txt`: the new version, such as `v0.8.0`.
   - `CHANGELOG.md`: a `## [X.Y.Z] - YYYY-MM-DD` section under `## [Unreleased]`, written for the people who deploy and run OpenNDX: upgrade notes first, then what was added, changed and fixed. Write it from the pull requests merged since the last release and their Deployment Notes; in Claude Code, the [`draft-changelog` skill](../.agents/skills/draft-changelog/SKILL.md) drafts it. Use absolute links, since the section is copied into the GitHub Release. Date it the day the pull request will merge, in UTC (`date -u +%F`).

   The **Release version** check confirms that the version is valid, higher than the base branch's and not yet released, and that the pull request writes the version's `CHANGELOG.md` section, changes no other file, and links only merged pull requests and existing issues and commits.

2. **Update the branch just before merging.** A pull request merged after the release pull request was last updated ships in the release too, so add it to the section first.
3. **Merge it.** That is the release: the merge commit is tagged `vX.Y.Z` and released. Merge it only when you mean to ship, and if the pull request has waited, update the heading's date first. The release run warns when the date isn't the merge day.

A tag pushed by hand also starts `release.yml`, but it releases only if `version.txt` and `CHANGELOG.md` at that commit agree with the tag. Never use `git push --tags`.

## What a Release Publishes

`release.yml` runs on the release tag only, and in this order:

1. **Release Notes** checks that `version.txt` names the tag, and takes the version's section out of `CHANGELOG.md`. It fails unless the tagged commit is the one that wrote the section, so the release can't carry anything merged after the notes were written. Nothing is built before it passes.
2. **Build and Scan** builds the images of the five maintained components for `linux/amd64` and `linux/arm64`, with an SBOM and build provenance attached, and pushes each to `ghcr.io/openndx/<image>` under its `sha-<commit>` tag only. Trivy then scans that digest on both platforms, and a fixable CRITICAL CVE fails the run (see [Image CVEs](#image-cves)):

   | Category     | Service               | Image Name              |
   | :----------- | :-------------------- | :---------------------- |
   | **Backend**  | Portal Backend        | `portal-backend`        |
   |              | Policy Decision Point | `policy-decision-point` |
   |              | Consent Engine        | `consent-engine`        |
   |              | Orchestration Engine  | `orchestration-engine`  |
   | **Frontend** | Consent Portal        | `consent-portal`        |

3. **Tag Images** runs once every image has passed its scan, so a failed scan leaves no image carrying a version that didn't ship. It tags each scanned digest with the version (`0.8.0`) and its minor line (`0.8`). Only the highest release also gets `latest`, and from 1.0 the major version (`1`). A pre-release, such as `0.8.0-rc.1`, gets only its version. A version tag never moves: once `0.8.0` points at an image, a later run that built a different one fails here rather than re-point it.
4. **Publish Helm Chart** packages the [chart](../deploy/helm/openndx/README.md) at the release's version, with `appVersion` set to it, and pushes it to `oci://ghcr.io/openndx/charts/openndx`. Chart 0.8.0 therefore deploys the 0.8.0 images by default. `Chart.yaml` holds placeholder versions, so don't bump them by hand; a change to the chart alone ships in the next release.
5. **Publish the CLI and the GitHub Release** runs GoReleaser, which:
   - builds the `ondx` archives and publishes them on the GitHub Release, with build provenance attestations that `gh attestation verify <archive> --repo openndx/openndx-core` checks;
   - creates the GitHub Release, titled `OpenNDX vX.Y.Z`. Its notes open with the version's `CHANGELOG.md` section, then list the images with their digests, the commands that install the chart and the CLI, and GitHub's list of the pull requests merged since the previous release, grouped by their [release-notes labels](../CONTRIBUTING.md#release-notes-labels);
   - updates the Homebrew tap, `openndx/homebrew-tap`, when the release is the highest and the `TAP_TOKEN` secret is set.
6. **Redeploy the Docs Site** starts the [documentation site](../CONTRIBUTING.md#documentation-site)'s deploy on `main`, which rebuilds the release line's docs from the new tag. A pre-release has no docs version, so it skips this.

Only the highest release becomes GitHub's latest release. The install commands in a pre-release's notes install that pre-release's own version.

When a change to a service reaches `main`, that service's publish workflow builds its image and pushes it to `ghcr.io/openndx/<service>`, tagged `main` and `sha-<commit>`. Only a release adds the version tags and `latest`. The checks that run on pull requests are described in [CONTRIBUTING.md](../CONTRIBUTING.md#checks).

## When a Release Fails

- **At Release Notes**, nothing was built or pushed. `auto-tag.yml` runs the same checks before it tags, so this happens only to a tag pushed by hand. Release through a pull request instead.
- **At Gate on image CVEs**, that image has a fixable CRITICAL CVE. No image has the version's tags yet, and no chart or GitHub Release was published. Fix the image as [Image CVEs](#image-cves) says, then re-run the failed jobs.
- **At a later job**, open the run and choose **Re-run failed jobs**. The jobs that passed keep their results. Don't choose **Re-run all jobs** once the images are tagged: it builds them again, and **Tag Images** then fails rather than move the version tags.
- **If `auto-tag.yml` pushed the tag but couldn't start `release.yml`**, start it on the tag yourself. Re-running `auto-tag.yml` finds the tag and stops.

  ```bash
  gh workflow run release.yml --repo openndx/openndx-core --ref vX.Y.Z
  ```

## Image CVEs

Trivy checks the images in three places, all through [`.github/scripts/trivy-image.sh`](../.github/scripts/trivy-image.sh):

- **Pull requests:** each validate workflow scans the image it builds.
- **Releases:** `release.yml` scans each image's digest on every platform before any release tag is added.
- **Weekly:** [`image-scan.yml`](../.github/workflows/image-scan.yml) scans the published `latest` images, so a CVE published after a release still shows up. It blocks nothing; the run fails.

Only findings with a fix available count. A fixable CRITICAL fails the check, and so does a platform Trivy can't scan. Fixable HIGH findings are reported in the job summary without failing anything. Releases and the weekly scan also upload their findings to the repository's code scanning alerts.

To fix a failure, update the image. The final stage of each image is built without its layer cache and runs `apk upgrade`, so a new build picks up the Alpine fixes published since its base image was built; a newer base image or Go version fixes the rest. For a CVE that can't be fixed that way, list it in [`.trivyignore`](../.trivyignore) in a pull request, with the reason on the line above and an expiry date (`CVE-2026-12345 exp:2026-12-31`). It counts again from that date.

## Fixes to a Released Version

Until 1.0.0 there are no patch releases from maintenance branches and no backported fixes: a fix merges to `main` and ships in the next release.

## Paused Portals

Releases don't build or publish the Admin and Member Portals. Their source stays in the repository as unsupported prototypes, with no maintenance and no promise of backend compatibility. Their images and tags in the registry, `latest` included, don't mean they are supported.

Use the `ondx` CLI or the Portal Backend API for management. The Consent Portal and Portal Backend are maintained and released. Each release's notes repeat this notice.

## Verification

```bash
docker pull ghcr.io/openndx/portal-backend:0.8.0
docker buildx imagetools inspect ghcr.io/openndx/portal-backend:0.8.0   # its platforms
helm show chart oci://ghcr.io/openndx/charts/openndx --version 0.8.0
gh attestation verify ondx_linux_amd64.tar.gz --repo openndx/openndx-core
```
