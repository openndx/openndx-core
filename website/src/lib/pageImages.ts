/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// The local images a Markdown page shows. scripts/generate-versions.ts exports
// them with a released version's pages, since Docusaurus bundles a page's
// images from beside it.

import path from 'node:path';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import {unified} from 'unified';
import {visit} from 'unist-util-visit';
import {isExternal} from './docsIndex.ts';

/**
 * The repository paths of the images a page at `pagePath` shows from the
 * repository, whether written inline, ![alt](diagram.svg), or by reference,
 * ![alt][id] with [id]: diagram.svg.
 */
export function localImagesOf(markdown: string, pagePath: string): string[] {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown);
  const definitions = new Map<string, string>();
  visit(tree, 'definition', (definition) => {
    definitions.set(definition.identifier, definition.url);
  });
  const urls: string[] = [];
  visit(tree, (node) => {
    if (node.type === 'image') {
      urls.push(node.url);
    } else if (node.type === 'imageReference' && definitions.has(node.identifier)) {
      urls.push(definitions.get(node.identifier)!);
    }
  });
  const images = urls.flatMap((url) => {
    const [file] = url.split(/[?#]/, 1);
    if (!file || file.startsWith('/') || isExternal(file)) {
      return [];
    }
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(pagePath), safeDecode(file)));
    return target.startsWith('..') ? [] : [target];
  });
  return [...new Set(images)];
}

function safeDecode(file: string): string {
  try {
    return decodeURIComponent(file);
  } catch {
    return file;
  }
}
