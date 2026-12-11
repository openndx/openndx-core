/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// Reads the documentation index, docs/README.md. Every Markdown file it links
// is a page of the site, and its sections are the sidebar (sidebar.ts) and the
// home page's cards (home.ts): listing a doc in the index is what puts it on
// the site.

import path from 'node:path';
import type {Nodes} from 'mdast';
import {toString} from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import {unified} from 'unified';
import {visit} from 'unist-util-visit';
import {INDEX_PATH, OVERVIEW_PATH} from './site.ts';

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
  /** The first link of each list item, and the rows of each table, in order. */
  entries: ({kind: 'link'; link: IndexLink} | ({kind: 'row'} & IndexRow))[];
}

export interface DocsIndex {
  /** The `##` sections. */
  sections: IndexSection[];
  /** Every link in the index, in order, wherever it is. */
  links: IndexLink[];
}

/** How a version turns the index's links into URLs. */
export interface IndexUrls {
  pages: Set<string>;
  /** The URL path of a page in the version, such as `/next/cmd/oe/`. */
  pagePath(repoPath: string): string;
  /** The GitHub URL of a file at the version's ref. */
  githubUrl(repoPath: string): string;
}

export function parseDocsIndex(markdown: string): DocsIndex {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown);
  // A reference-style link, [text][id], takes its URL from the definition
  // [id]: url, wherever that is in the index.
  const definitions = new Map<string, string>();
  visit(tree, 'definition', (definition) => {
    definitions.set(definition.identifier, definition.url);
  });
  const linkOf = (node: Nodes): IndexLink | undefined => {
    if (node.type === 'link') {
      return indexLink(node.url, toString(node));
    }
    if (node.type === 'linkReference') {
      const url = definitions.get(node.identifier);
      return url === undefined ? undefined : indexLink(url, toString(node));
    }
    return undefined;
  };
  const firstLink = (node: Nodes): IndexLink | undefined => {
    const link = linkOf(node);
    if (link || !('children' in node)) {
      return link;
    }
    for (const child of node.children) {
      const found = firstLink(child);
      if (found) {
        return found;
      }
    }
    return undefined;
  };

  const links: IndexLink[] = [];
  visit(tree, (node) => {
    const link = linkOf(node);
    if (link) {
      links.push(link);
    }
  });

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
          section.entries.push({kind: 'link', link});
        }
      }
    } else if (section && node.type === 'table') {
      const [header, ...rows] = node.children;
      const columns = header.children.map((cell) => toString(cell));
      for (const row of rows) {
        const cells = row.children.slice(1).flatMap((cell, i) => {
          const link = firstLink(cell);
          return link ? [{column: columns[i + 1], link}] : [];
        });
        section.entries.push({kind: 'row', label: toString(row.children[0]), cells});
      }
    }
  }
  return {sections, links};
}

/** The site's pages: the overview, the index, and every Markdown file the index links. */
export function pagesOf(index: DocsIndex): Set<string> {
  const pages = new Set([OVERVIEW_PATH, INDEX_PATH]);
  for (const link of index.links) {
    if (!isExternal(link.target) && /\.mdx?$/i.test(link.target)) {
      pages.add(link.target);
    }
  }
  return pages;
}

/** The URL of a link in a version: a page's URL there, an absolute URL, or the file on GitHub. */
export function urlOf(link: IndexLink, urls: IndexUrls): string {
  if (isExternal(link.target)) {
    return link.target;
  }
  const url = urls.pages.has(link.target) ? urls.pagePath(link.target) : urls.githubUrl(link.target);
  return link.hash ? `${url}#${link.hash}` : url;
}

/** Whether a link target is an absolute URL, such as `https://…` or `mailto:…`. */
export function isExternal(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(url);
}

function indexLink(url: string, label: string): IndexLink {
  const [target, hash = ''] = url.split('#', 2);
  if (isExternal(target)) {
    return {label, target: url, hash: ''};
  }
  // The index's links are relative to its own folder, docs/.
  return {label, target: path.posix.join(path.posix.dirname(INDEX_PATH), decodeURI(target)), hash};
}
