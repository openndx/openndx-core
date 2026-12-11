/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// The docs versions: "current", which is main read from the working tree, and
// one per release line, which scripts/generate-versions.ts exports from the
// line's newest release tag into website/versioned_docs/version-X.Y/.

import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {pagesOf, parseDocsIndex} from './docsIndex.ts';
import type {DocsIndex, IndexUrls} from './docsIndex.ts';
import {githubUrl, INDEX_PATH, pagePathOf, REPO_ROOT, SITE_DIR, VERSIONED_DOCS_DIR, VERSIONS_META_DIR} from './site.ts';

/** What scripts/generate-versions.ts records about a released version. */
export interface ReleasedVersion {
  /** The version's name, its minor line: `0.8`. */
  name: string;
  /** The release tag its docs come from: `v0.8.1`. */
  tag: string;
  /** Its pages, as repository paths. */
  pages: string[];
}

export interface VersionsMeta {
  /** The newest release, whether or not it has docs on the site. */
  latestRelease?: string;
  /** The released versions with docs, newest first. */
  versions: ReleasedVersion[];
}

/** A docs version, as the link plugin, the front matter and the home page see it. */
export interface DocsVersion {
  /** `current`, or a released version's name. */
  name: string;
  /** The Git ref its links to repository files point at: `main`, or the tag. */
  ref: string;
  /** The URL path the version is served under: '' for the root, `/next` or `/0.8`. */
  base: string;
  /** The folder its files are read from: the repository root, or its versioned_docs folder. */
  dir: string;
  pages: Set<string>;
  /** The files and folders in the repository at the version's ref. */
  tree(): {files: Set<string>; dirs: Set<string>};
}

const META_FILE = path.join(VERSIONS_META_DIR, 'meta.json');

let meta: VersionsMeta | undefined;

export function readVersionsMeta(): VersionsMeta {
  meta ??= fs.existsSync(META_FILE) ? (JSON.parse(fs.readFileSync(META_FILE, 'utf8')) as VersionsMeta) : {versions: []};
  return meta;
}

/** The file that lists the repository's files at a released version's tag, NUL-separated. */
export function treeFileOf(name: string): string {
  return path.join(VERSIONS_META_DIR, `${name}.files`);
}

/** The folder a released version's files are exported to. */
export function versionDirOf(name: string): string {
  return path.join(VERSIONED_DOCS_DIR, `version-${name}`);
}

let currentIndex: DocsIndex | undefined;

/** main's documentation index, read from the working tree. */
export function readCurrentIndex(): DocsIndex {
  currentIndex ??= parseDocsIndex(fs.readFileSync(path.join(REPO_ROOT, INDEX_PATH), 'utf8'));
  return currentIndex;
}

/** A version's documentation index. */
export function readIndex(version: DocsVersion): DocsIndex {
  return version.name === 'current' ? readCurrentIndex() : parseDocsIndex(fs.readFileSync(path.join(version.dir, INDEX_PATH), 'utf8'));
}

/** How a version turns links into URLs: its pages under its base path, other files on GitHub at its ref. */
export function urlsOf(version: Pick<DocsVersion, 'pages' | 'base' | 'ref'>): IndexUrls {
  return {
    pages: version.pages,
    pagePath: (repoPath) => pagePathOf(version.base, repoPath),
    githubUrl: (repoPath) => githubUrl(version.ref, repoPath),
  };
}

let versions: Map<string, DocsVersion> | undefined;

/** Every docs version, current first. */
export function docsVersions(): Map<string, DocsVersion> {
  if (versions) {
    return versions;
  }
  const {versions: released} = readVersionsMeta();
  const latest = released[0]?.name;
  versions = new Map();
  versions.set('current', {
    name: 'current',
    ref: 'main',
    base: latest ? '/next' : '',
    dir: REPO_ROOT,
    pages: pagesOf(readCurrentIndex()),
    tree: once(() => treeOf(execFileSync('git', ['ls-files', '-z'], {cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 << 20}).split('\0'))),
  });
  for (const version of released) {
    versions.set(version.name, {
      name: version.name,
      ref: version.tag,
      base: version.name === latest ? '' : `/${version.name}`,
      dir: versionDirOf(version.name),
      pages: new Set(version.pages),
      tree: once(() => treeOf(fs.readFileSync(treeFileOf(version.name), 'utf8').split('\0'))),
    });
  }
  return versions;
}

/** The version served at the site's root: the newest release, or main before the first. */
export function rootVersion(): DocsVersion {
  return [...docsVersions().values()].find((version) => version.base === '')!;
}

/** The Markdown files the docs plugin reads: every version's pages. */
export function includedFiles(): string[] {
  return [...new Set([...docsVersions().values()].flatMap((version) => [...version.pages]))].sort();
}

/**
 * The version and repository path of a docs file, from its absolute path, or
 * undefined for any other file.
 */
export function locateDoc(filePath: string): {version: DocsVersion; repoPath: string} | undefined {
  const inVersioned = path.relative(VERSIONED_DOCS_DIR, filePath);
  if (!inVersioned.startsWith('..') && !path.isAbsolute(inVersioned)) {
    const [folder, ...rest] = inVersioned.split(path.sep);
    const version = docsVersions().get(folder.replace(/^version-/, ''));
    return version ? {version, repoPath: rest.join('/')} : undefined;
  }
  const inRepo = path.relative(REPO_ROOT, filePath);
  if (inRepo.startsWith('..') || path.isAbsolute(inRepo) || !path.relative(SITE_DIR, filePath).startsWith('..')) {
    return undefined;
  }
  return {version: docsVersions().get('current')!, repoPath: inRepo.split(path.sep).join('/')};
}

/** The files and folders of a repository tree, from the list of its files. */
export function treeOf(files: string[]): {files: Set<string>; dirs: Set<string>} {
  const tree = {files: new Set<string>(), dirs: new Set<string>()};
  for (const file of files.filter(Boolean)) {
    tree.files.add(file);
    for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir)) {
      tree.dirs.add(dir);
    }
  }
  return tree;
}

function once<T>(fn: () => T): () => T {
  let value: T | undefined;
  return () => (value ??= fn());
}
