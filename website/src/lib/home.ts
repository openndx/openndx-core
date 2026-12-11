/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// The home page's cards: one per section of the documentation index of the
// version served at the site's root, linking what the section lists. The
// config passes them to src/pages/index.tsx, so the home page follows the
// index as the sidebar does.

import {urlOf} from './docsIndex.ts';
import type {IndexSection, IndexUrls} from './docsIndex.ts';

export interface HomeLink {
  label: string;
  href: string;
}

export interface HomeSection {
  title: string;
  links: HomeLink[];
}

/** A card per section, with a link per list item and per table row (to the row's first link). */
export function homeSections(sections: IndexSection[], urls: IndexUrls): HomeSection[] {
  return sections.map((section) => ({
    title: section.title,
    links: section.entries.flatMap((entry) => {
      if (entry.kind === 'link') {
        return [{label: entry.link.label, href: urlOf(entry.link, urls)}];
      }
      const [first] = entry.cells;
      return first ? [{label: entry.label, href: urlOf(first.link, urls)}] : [];
    }),
  }));
}
