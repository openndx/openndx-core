/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// Reads the documentation index, docs/README.md. The Markdown files it links
// are the site's pages, and its sections are the sidebar (sidebar.mts):
// listing a doc in the index is what puts it on the site.

import path from 'node:path';
import type {Nodes} from 'mdast';
import {toString} from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import {unified} from 'unified';
import {visit} from 'unist-util-visit';
import {HOME_PATH, INDEX_PATH} from './site.mts';

/** A link in the index. */
export interface IndexLink {
  label: string;
  /** The target's repository path, or an absolute URL. */
  target: string;
  /** The fragment without `#`, or ''. */
  hash: string;
}

/** A row of a table in the index: its first cell, and a link from each other cell. */
export interface IndexRow {
  label: string;
  cells: {column: string; link: IndexLink}[];
}

export interface IndexSection {
  title: string;
  entries: ({kind: 'link'; link: IndexLink} | ({kind: 'row'} & IndexRow))[];
}

/** The index's `##` sections, with the links of their lists and tables, in order. */
export function parseDocsIndex(markdown: string): IndexSection[] {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown);
  // A reference-style link, [text][id], takes its URL from the definition
  // [id]: url, wherever that is in the index.
  const definitions = new Map<string, string>();
  visit(tree, 'definition', (definition) => {
    definitions.set(definition.identifier, definition.url);
  });
  const firstLink = (node: Nodes): {url: string; label: string} | undefined => {
    if (node.type === 'link') {
      return {url: node.url, label: toString(node)};
    }
    if (node.type === 'linkReference') {
      const url = definitions.get(node.identifier);
      return url === undefined ? undefined : {url, label: toString(node)};
    }
    if ('children' in node) {
      for (const child of node.children) {
        const link = firstLink(child);
        if (link) {
          return link;
        }
      }
    }
    return undefined;
  };

  const sections: IndexSection[] = [];
  let section: IndexSection | undefined;
  for (const node of tree.children) {
    if (node.type === 'heading' && node.depth === 2) {
      section = {title: toString(node), entries: []};
      sections.push(section);
    } else if (section && node.type === 'list') {
      for (const item of node.children) {
        const link = firstLink(item);
        if (link) {
          section.entries.push({kind: 'link', link: indexLink(link)});
        }
      }
    } else if (section && node.type === 'table') {
      const [header, ...rows] = node.children;
      const columns = header.children.map((cell) => toString(cell));
      for (const row of rows) {
        const cells = row.children.slice(1).flatMap((cell, i) => {
          const link = firstLink(cell);
          return link ? [{column: columns[i + 1], link: indexLink(link)}] : [];
        });
        section.entries.push({kind: 'row', label: toString(row.children[0]), cells});
      }
    }
  }
  return sections;
}

/** The site's pages: the home page, the index, and every Markdown file the index links. */
export function pagesOf(sections: IndexSection[]): Set<string> {
  const pages = new Set([HOME_PATH, INDEX_PATH]);
  for (const link of linksOf(sections)) {
    if (!isExternal(link.target) && /\.mdx?$/i.test(link.target)) {
      pages.add(link.target);
    }
  }
  return pages;
}

/** Whether a link target is an absolute URL, such as `https://…` or `mailto:…`. */
export function isExternal(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(url);
}

function linksOf(sections: IndexSection[]): IndexLink[] {
  return sections.flatMap((section) =>
    section.entries.flatMap((entry) => (entry.kind === 'link' ? [entry.link] : entry.cells.map((cell) => cell.link))),
  );
}

function indexLink({url, label}: {url: string; label: string}): IndexLink {
  const [target, hash = ''] = url.split('#', 2);
  if (isExternal(target)) {
    return {label, target: url, hash: ''};
  }
  // The index's links are relative to its own folder, docs/.
  return {label, target: path.posix.join(path.posix.dirname(INDEX_PATH), decodeURI(target)), hash};
}
