/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// Reads the documentation index, docs/README.md. The Markdown files it links
// are the site's pages, and its sections are the sidebar: listing a doc in the
// index is what puts it on the site.

import path from 'node:path';
import type {Link, Nodes, Root} from 'mdast';
import {toString} from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import {unified} from 'unified';
import {HOME_PATH, INDEX_PATH} from './site.ts';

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
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root;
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

/** A sidebar item, as a versioned sidebar's JSON holds it. */
export type SidebarItem =
  | {type: 'doc'; id: string; label: string; key: string}
  | {type: 'link'; href: string; label: string; key: string}
  | {type: 'category'; label: string; key: string; collapsed: boolean; items: SidebarItem[]};

/** What a sidebar needs to know about the version it belongs to. */
export interface SidebarVersion {
  pages: Set<string>;
  /** The URL path of a page in this version, such as `/next/cmd/oe/`. */
  pagePath(repoPath: string): string;
  /** The GitHub URL of a file at this version's ref. */
  githubUrl(repoPath: string): string;
}

/**
 * The sidebar: the home page, then a category per section of the index, and a
 * sub-category per table row. A link to a page is a doc item. A link to a part
 * of a page is a link item, and so is a link to a file that isn't a page, such
 * as an `openapi.yaml`, which opens on GitHub.
 */
export function buildSidebar(sections: IndexSection[], version: SidebarVersion): SidebarItem[] {
  const keys = new Set<string>();
  // A key is unique in the sidebar, even where a label repeats, as the
  // table's column names do.
  const keyOf = (...labels: string[]): string => {
    const base = labels.map((label) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).join('/');
    let key = base;
    for (let n = 2; keys.has(key); n++) {
      key = `${base}-${n}`;
    }
    keys.add(key);
    return key;
  };
  const item = (link: IndexLink, label: string, key: string): SidebarItem => {
    if (isExternal(link.target)) {
      return {type: 'link', href: link.target, label, key};
    }
    if (version.pages.has(link.target) && !link.hash) {
      return {type: 'doc', id: docIdOf(link.target), label, key};
    }
    const href = version.pages.has(link.target) ? version.pagePath(link.target) : version.githubUrl(link.target);
    return {type: 'link', href: link.hash ? `${href}#${link.hash}` : href, label, key};
  };

  const items: SidebarItem[] = [{type: 'doc', id: docIdOf(HOME_PATH), label: 'Overview', key: keyOf('overview')}];
  for (const section of sections) {
    const sectionItems = section.entries.map((entry): SidebarItem => {
      if (entry.kind === 'link') {
        return item(entry.link, entry.link.label, keyOf(section.title, entry.link.label));
      }
      return {
        type: 'category',
        label: entry.label,
        key: keyOf(section.title, entry.label),
        collapsed: true,
        items: entry.cells.map((cell) => item(cell.link, cell.column, keyOf(section.title, entry.label, cell.column))),
      };
    });
    items.push({type: 'category', label: section.title, key: keyOf(section.title), collapsed: false, items: sectionItems});
  }
  return items;
}

/** The Docusaurus doc id of a page: its repository path without the extension. */
export function docIdOf(repoPath: string): string {
  return repoPath.replace(/\.mdx?$/i, '');
}

function linksOf(sections: IndexSection[]): IndexLink[] {
  return sections.flatMap((section) =>
    section.entries.flatMap((entry) => (entry.kind === 'link' ? [entry.link] : entry.cells.map((cell) => cell.link))),
  );
}

function firstLink(node: Nodes): Link | undefined {
  if (node.type === 'link') {
    return node;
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
}

function indexLink(link: Link): IndexLink {
  const label = toString(link);
  const [target, hash = ''] = link.url.split('#', 2);
  if (isExternal(target)) {
    return {label, target: link.url, hash: ''};
  }
  // The index's links are relative to its own folder, docs/.
  return {label, target: path.posix.join(path.posix.dirname(INDEX_PATH), decodeURI(target)), hash};
}

function isExternal(url: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(url);
}
