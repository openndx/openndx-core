/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// Points the docs' links to repository files that aren't pages of the site,
// such as a config.example.yaml, a Go package or a folder, at GitHub, at the
// ref of the page's version. A link to a page of the same version is left for
// Docusaurus to resolve, and a link to a file that doesn't exist is left as it
// is, so the build fails on it.
//
// It runs before Docusaurus's own link handling, which would otherwise copy
// a linked file into the site as an asset.

import path from 'node:path';
import type {Definition, Root} from 'mdast';
import {visit} from 'unist-util-visit';
import {githubUrl} from '../lib/site.ts';
import {locateDoc} from '../lib/versions.ts';
import type {DocsVersion} from '../lib/versions.ts';

type LinkVersion = Pick<DocsVersion, 'ref' | 'pages' | 'tree'>;

export default function repoLinks() {
  return (tree: Root, file: {path?: string}): void => {
    const doc = file.path ? locateDoc(file.path) : undefined;
    if (doc) {
      rewriteLinks(tree, doc.repoPath, doc.version);
    }
  };
}

/**
 * Rewrites the links of the Markdown file at `fromPath`, and their
 * definitions. Images are left for Docusaurus to bundle with the page. It
 * bundles only images written inline, ![alt](file), so a reference-style image,
 * ![alt][id], is first turned into one.
 */
export function rewriteLinks(tree: Root, fromPath: string, version: LinkVersion): void {
  const definitions = new Map<string, Definition>();
  visit(tree, 'definition', (definition) => {
    definitions.set(definition.identifier, definition);
  });
  visit(tree, 'imageReference', (image, index, parent) => {
    const definition = definitions.get(image.identifier);
    if (definition && parent && index !== undefined) {
      parent.children[index] = {
        type: 'image',
        url: definition.url,
        title: definition.title,
        alt: image.alt,
        position: image.position,
      };
    }
  });
  visit(tree, (node) => {
    if (node.type === 'link' || node.type === 'definition') {
      node.url = rewriteLink(node.url, fromPath, version);
    }
  });
}

/** The URL a link in the Markdown file at `fromPath` should have on the site. */
export function rewriteLink(url: string, fromPath: string, version: LinkVersion): string {
  if (url === '' || url.startsWith('#') || url.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(url)) {
    return url;
  }
  const [, rawPath, suffix] = /^([^?#]*)(.*)$/s.exec(url)!;
  if (rawPath === '') {
    return url;
  }
  if (rawPath.startsWith('/')) {
    // Docusaurus would resolve it against main's files, whatever the version.
    throw new Error(`${fromPath}: the link "${url}" starts at the repository root; make it relative to the file, as GitHub resolves it.`);
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return url;
  }
  const target = path.posix.normalize(path.posix.join(path.posix.dirname(fromPath), decoded)).replace(/\/$/, '');
  if (target.startsWith('..') || version.pages.has(target)) {
    return url;
  }
  const {files, dirs} = version.tree();
  if (files.has(target)) {
    return githubUrl(version.ref, target) + suffix;
  }
  if (target === '.' || dirs.has(target)) {
    return githubUrl(version.ref, target === '.' ? '' : target, 'tree') + suffix;
  }
  return url;
}
