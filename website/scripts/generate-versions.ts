/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// Writes the site's released docs versions, before each build and dev server
// start. A version is a release line: its docs are the pages of its newest
// release, and the images they show, taken from that release's tag. A release
// whose tag has no documentation index (docs/README.md) has no docs version,
// so v0.7.x and earlier stay on GitHub.
//
// DOCS_VERSIONS_SOURCE says where the releases come from:
//   tags      the clone's stable tags (vX.Y.Z). The default.
//   releases  the repository's published GitHub Releases, listed with gh, so a
//             tag whose release run failed has no docs. The workflows set it.
//
// Everything it writes is generated and Git ignores it: versioned_docs/,
// versioned_sidebars/, versions.json and .versions/.

import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {pagesOf, parseDocsIndex} from '../src/lib/docsIndex.ts';
import {localImagesOf} from '../src/lib/pageImages.ts';
import {buildSidebar} from '../src/lib/sidebar.ts';
import {INDEX_PATH, REPO_ROOT, REPOSITORY, VERSIONED_DOCS_DIR, VERSIONED_SIDEBARS_DIR, VERSIONS_FILE, VERSIONS_META_DIR} from '../src/lib/site.ts';
import {treeFileOf, urlsOf, versionDirOf} from '../src/lib/versions.ts';
import type {ReleasedVersion, VersionsMeta} from '../src/lib/versions.ts';

interface Release {
  tag: string;
  major: number;
  minor: number;
  patch: number;
}

function git(...args: string[]): string {
  return execFileSync('git', args, {cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 << 20});
}

function gitSucceeds(...args: string[]): boolean {
  try {
    execFileSync('git', args, {cwd: REPO_ROOT, stdio: 'ignore'});
    return true;
  } catch {
    return false;
  }
}

function releaseTags(source: string): string[] {
  switch (source) {
    case 'tags':
      return git('tag', '--list', 'v*').split('\n');
    case 'releases':
      return execFileSync(
        'gh',
        ['release', 'list', '--repo', REPOSITORY, '--exclude-drafts', '--exclude-pre-releases', '--limit', '1000', '--json', 'tagName', '--jq', '.[].tagName'],
        {encoding: 'utf8'},
      ).split('\n');
    default:
      throw new Error(`DOCS_VERSIONS_SOURCE is "${source}"; it must be "tags" or "releases".`);
  }
}

/** The stable releases, newest first. */
function releases(source: string): Release[] {
  return releaseTags(source)
    .flatMap((tag) => {
      const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag.trim());
      return match ? [{tag: match[0], major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3])}] : [];
    })
    .sort((a, b) => b.major - a.major || b.minor - a.minor || b.patch - a.patch);
}

/** Writes a file of a tag into a released version's folder, keeping its repository path. */
function exportFile(tag: string, name: string, repoPath: string, why: string): void {
  if (!gitSucceeds('cat-file', '-e', `${tag}:${repoPath}`)) {
    throw new Error(`${why} at ${tag} is ${repoPath}, which isn't in that tag.`);
  }
  const target = path.join(versionDirOf(name), repoPath);
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.writeFileSync(target, execFileSync('git', ['show', `${tag}:${repoPath}`], {cwd: REPO_ROOT, maxBuffer: 64 << 20}));
}

function main(): void {
  for (const generated of [VERSIONED_DOCS_DIR, VERSIONED_SIDEBARS_DIR, VERSIONS_META_DIR, VERSIONS_FILE]) {
    fs.rmSync(generated, {recursive: true, force: true});
  }

  const all = releases(process.env.DOCS_VERSIONS_SOURCE || 'tags');
  const newestOfLine = new Map<string, Release>();
  for (const release of all) {
    const line = `${release.major}.${release.minor}`;
    if (!newestOfLine.has(line)) {
      newestOfLine.set(line, release);
    }
  }

  const versions: ReleasedVersion[] = [];
  for (const [name, {tag}] of newestOfLine) {
    if (!gitSucceeds('rev-parse', '--verify', '--quiet', `refs/tags/${tag}`)) {
      throw new Error(`The release ${tag} has no tag in this clone. Fetch the tags (git fetch --tags).`);
    }
    if (!gitSucceeds('cat-file', '-e', `${tag}:${INDEX_PATH}`)) {
      continue;
    }
    const pages = [...pagesOf(parseDocsIndex(git('show', `${tag}:${INDEX_PATH}`)))].sort();
    for (const page of pages) {
      exportFile(tag, name, page, `A page ${INDEX_PATH} links`);
      for (const image of localImagesOf(git('show', `${tag}:${page}`), page)) {
        exportFile(tag, name, image, `An image ${page} shows`);
      }
    }
    fs.mkdirSync(VERSIONS_META_DIR, {recursive: true});
    fs.writeFileSync(treeFileOf(name), git('ls-tree', '-r', '-z', '--name-only', tag));
    versions.push({name, tag, pages});
  }

  // A version's sidebar links its pages' sections by URL, and the URL depends
  // on whether the version is the newest, which is served at the root.
  fs.mkdirSync(VERSIONED_SIDEBARS_DIR, {recursive: true});
  for (const [i, version] of versions.entries()) {
    const urls = urlsOf({pages: new Set(version.pages), base: i === 0 ? '' : `/${version.name}`, ref: version.tag});
    const sidebar = buildSidebar(parseDocsIndex(git('show', `${version.tag}:${INDEX_PATH}`)).sections, urls);
    fs.writeFileSync(path.join(VERSIONED_SIDEBARS_DIR, `version-${version.name}-sidebars.json`), `${JSON.stringify({docs: sidebar}, null, 2)}\n`);
  }

  const meta: VersionsMeta = {latestRelease: all[0]?.tag, versions};
  fs.mkdirSync(VERSIONS_META_DIR, {recursive: true});
  fs.writeFileSync(path.join(VERSIONS_META_DIR, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  // Last, so that a run that failed leaves no versions.json naming missing versions.
  fs.writeFileSync(VERSIONS_FILE, `${JSON.stringify(versions.map((version) => version.name))}\n`);

  console.log(
    versions.length > 0
      ? `Docs versions: ${versions.map((version) => `${version.name} (${version.tag})`).join(', ')}, and main.`
      : `Docs versions: main only. No release has ${INDEX_PATH} yet; the latest release is ${meta.latestRelease ?? 'none'}.`,
  );
}

main();
