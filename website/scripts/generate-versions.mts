/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// Writes the site's released docs versions, before each build and dev server
// start. A version is a release line: its docs are the pages of its newest
// release, taken from that release's tag. A release whose tag has no
// documentation index (docs/README.md) has no docs version, so v0.7.x and
// earlier stay on GitHub.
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
import {pagesOf, parseDocsIndex} from '../src/lib/docsIndex.mts';
import {buildSidebar} from '../src/lib/sidebar.mts';
import {
  githubUrl,
  INDEX_PATH,
  pagePathOf,
  REPO_ROOT,
  REPOSITORY,
  VERSIONED_DOCS_DIR,
  VERSIONED_SIDEBARS_DIR,
  VERSIONS_FILE,
  VERSIONS_META_DIR,
} from '../src/lib/site.mts';
import {treeFileOf} from '../src/lib/versions.mts';
import type {ReleasedVersion, VersionsMeta} from '../src/lib/versions.mts';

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
      if (!gitSucceeds('cat-file', '-e', `${tag}:${page}`)) {
        throw new Error(`${INDEX_PATH} at ${tag} links ${page}, which isn't in that tag.`);
      }
      const target = path.join(VERSIONED_DOCS_DIR, `version-${name}`, page);
      fs.mkdirSync(path.dirname(target), {recursive: true});
      fs.writeFileSync(target, execFileSync('git', ['show', `${tag}:${page}`], {cwd: REPO_ROOT, maxBuffer: 64 << 20}));
    }
    fs.mkdirSync(VERSIONS_META_DIR, {recursive: true});
    fs.writeFileSync(treeFileOf(name), git('ls-tree', '-r', '--name-only', tag));
    versions.push({name, tag, pages});
  }

  // A version's sidebar links its pages' sections by URL, and the URL depends
  // on whether the version is the newest, which is served at the root.
  fs.mkdirSync(VERSIONED_SIDEBARS_DIR, {recursive: true});
  for (const [i, version] of versions.entries()) {
    const base = i === 0 ? '' : `/${version.name}`;
    const sidebar = buildSidebar(parseDocsIndex(git('show', `${version.tag}:${INDEX_PATH}`)), {
      pages: new Set(version.pages),
      pagePath: (repoPath) => pagePathOf(base, repoPath),
      githubUrl: (repoPath) => githubUrl(version.tag, repoPath),
    });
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
