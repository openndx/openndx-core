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
2. **Build and Publish** builds the images of the five maintained components and pushes them to `ghcr.io/openndx/<image>`:

   | Category     | Service               | Image Name              |
   | :----------- | :-------------------- | :---------------------- |
   | **Backend**  | Portal Backend        | `portal-backend`        |
   |              | Policy Decision Point | `policy-decision-point` |
   |              | Consent Engine        | `consent-engine`        |
   |              | Orchestration Engine  | `orchestration-engine`  |
   | **Frontend** | Consent Portal        | `consent-portal`        |

   Each image is tagged with the version (`0.8.0`), its minor line (`0.8`) and `sha-<commit>`. Only the highest release also gets `latest`, and from 1.0 the major version (`1`). A pre-release, such as `0.8.0-rc.1`, gets only its version and `sha-<commit>`. Trivy scans each image and uploads its findings to the repository's code scanning alerts. Its findings don't fail the release.

3. **Publish Helm Chart** packages the [chart](../deploy/helm/openndx/README.md) at the release's version, with `appVersion` set to it, and pushes it to `oci://ghcr.io/openndx/charts/openndx`. Chart 0.8.0 therefore deploys the 0.8.0 images by default. `Chart.yaml` holds placeholder versions, so don't bump them by hand; a change to the chart alone ships in the next release.
4. **Publish the CLI and the GitHub Release** runs GoReleaser, which:
   - builds the `ondx` archives and publishes them on the GitHub Release, with build provenance attestations that `gh attestation verify <archive> --repo openndx/openndx-core` checks;
   - creates the GitHub Release. Its notes open with the version's `CHANGELOG.md` section, then list the images with their digests, the commands that install the chart and the CLI, and GitHub's list of the pull requests merged since the previous release, grouped by their [release-notes labels](../CONTRIBUTING.md#release-notes-labels);
   - updates the Homebrew tap, `openndx/homebrew-tap`, when the release is the highest and the `TAP_TOKEN` secret is set.

Only the highest release becomes GitHub's latest release. The install commands in a pre-release's notes install that pre-release's own version.

When a change to a service reaches `main`, that service's publish workflow builds its image and pushes it to `ghcr.io/openndx/<service>`, tagged `main` and `sha-<commit>`. Only a release adds the version tags and `latest`. The checks that run on pull requests are described in [CONTRIBUTING.md](../CONTRIBUTING.md#checks).

## When a Release Fails

- **At Release Notes**, nothing was built or pushed. `auto-tag.yml` runs the same checks before it tags, so this happens only to a tag pushed by hand. Release through a pull request instead.
- **At a later job**, open the run and choose **Re-run failed jobs**. The jobs that passed keep their results.
- **If `auto-tag.yml` pushed the tag but couldn't start `release.yml`**, start it on the tag yourself. Re-running `auto-tag.yml` finds the tag and stops.

  ```bash
  gh workflow run release.yml --repo openndx/openndx-core --ref vX.Y.Z
  ```

## Fixes to a Released Version

Until 1.0.0 there are no patch releases from maintenance branches and no backported fixes: a fix merges to `main` and ships in the next release.

## Paused Portals

Releases don't build or publish the Admin and Member Portals. Their source stays in the repository as unsupported prototypes, with no maintenance and no promise of backend compatibility. Their images and tags in the registry, `latest` included, don't mean they are supported.

Use the `ondx` CLI or the Portal Backend API for management. The Consent Portal and Portal Backend are maintained and released. Each release's notes repeat this notice.

## Verification

```bash
docker pull ghcr.io/openndx/portal-backend:0.8.0
helm show chart oci://ghcr.io/openndx/charts/openndx --version 0.8.0
gh attestation verify ondx_linux_amd64.tar.gz --repo openndx/openndx-core
```
