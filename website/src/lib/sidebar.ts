/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// Builds a docs version's sidebar from its documentation index: the overview,
// then a category per section of the index, and a sub-category per row of its
// tables. sidebars.ts builds main's; scripts/generate-versions.ts writes each
// released version's as JSON.

import {urlOf} from './docsIndex.ts';
import type {IndexLink, IndexSection, IndexUrls} from './docsIndex.ts';
import {OVERVIEW_PATH} from './site.ts';

/** A sidebar item, as a versioned sidebar's JSON holds it. */
export type SidebarItem =
  | {type: 'doc'; id: string; label: string; key: string}
  | {type: 'link'; href: string; label: string; key: string}
  | {type: 'category'; label: string; key: string; collapsed: boolean; items: SidebarItem[]};

/**
 * The sidebar. A link to a page is a doc item. A link to a part of a page is a
 * link item to the page's URL in this version, and so is a link to a file that
 * isn't a page, such as an `openapi.yaml`, which opens on GitHub.
 */
export function buildSidebar(sections: IndexSection[], urls: IndexUrls): SidebarItem[] {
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
  const item = (link: IndexLink, label: string, key: string): SidebarItem =>
    urls.pages.has(link.target) && !link.hash
      ? {type: 'doc', id: docIdOf(link.target), label, key}
      : {type: 'link', href: urlOf(link, urls), label, key};

  const items: SidebarItem[] = [{type: 'doc', id: docIdOf(OVERVIEW_PATH), label: 'Overview', key: keyOf('overview')}];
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
