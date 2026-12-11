/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import type {IndexSection} from './docsIndex.mts';
import {buildSidebar, docIdOf} from './sidebar.mts';
import type {SidebarItem} from './sidebar.mts';
import {githubUrl, pagePathOf} from './site.mts';

const SECTIONS: IndexSection[] = [
  {
    title: 'Understand OpenNDX',
    entries: [
      {kind: 'link', link: {label: 'Architecture', target: 'docs/ARCHITECTURE.md', hash: ''}},
      {kind: 'link', link: {label: 'How a query is answered', target: 'cmd/oe/README.md', hash: 'how-it-works'}},
      {kind: 'link', link: {label: 'Agent guidance', target: 'AGENTS.md', hash: ''}},
    ],
  },
  {
    title: 'Reference',
    entries: [
      {
        kind: 'row',
        label: 'Orchestration Engine',
        cells: [
          {column: 'Overview', link: {label: 'README', target: 'cmd/oe/README.md', hash: ''}},
          {column: 'HTTP API', link: {label: 'openapi.yaml', target: 'cmd/oe/openapi.yaml', hash: ''}},
        ],
      },
      {
        kind: 'row',
        label: 'Policy Decision Point',
        cells: [
          {column: 'Overview', link: {label: 'README', target: 'cmd/pdp/README.md', hash: ''}},
          {column: 'Configuration', link: {label: 'Configuration', target: 'cmd/pdp/README.md', hash: 'configuration'}},
        ],
      },
      {kind: 'link', link: {label: 'Discussions', target: 'https://github.com/openndx/openndx-core/discussions', hash: ''}},
    ],
  },
];

// AGENTS.md is listed by the index but, in this version, isn't a page.
const PAGES = new Set(['README.md', 'docs/README.md', 'docs/ARCHITECTURE.md', 'cmd/oe/README.md', 'cmd/pdp/README.md']);

function sidebarAt(base: string, ref: string): SidebarItem[] {
  return buildSidebar(SECTIONS, {
    pages: PAGES,
    pagePath: (repoPath) => pagePathOf(base, repoPath),
    githubUrl: (repoPath) => githubUrl(ref, repoPath),
  });
}

function keysOf(items: SidebarItem[]): string[] {
  return items.flatMap((item) => [item.key, ...(item.type === 'category' ? keysOf(item.items) : [])]);
}

describe('buildSidebar', () => {
  const [overview, understand, reference] = sidebarAt('/next', 'main');

  it('starts with the home page, then has a category per section', () => {
    assert.deepEqual(overview, {type: 'doc', id: 'README', label: 'Overview', key: 'overview'});
    assert.equal(understand.type === 'category' && understand.label, 'Understand OpenNDX');
    assert.equal(reference.type === 'category' && reference.label, 'Reference');
  });

  it('makes a page a doc item, a part of a page a link in this version, and anything else a GitHub link', () => {
    assert.ok(understand.type === 'category');
    assert.deepEqual(
      understand.items.map((item) => (item.type === 'doc' ? `doc ${item.id}` : item.type === 'link' ? `link ${item.href}` : item.type)),
      ['doc docs/ARCHITECTURE', 'link /next/cmd/oe/#how-it-works', 'link https://github.com/openndx/openndx-core/blob/main/AGENTS.md'],
    );
  });

  it("turns a table row into a category labelled by its first cell, with an item per column", () => {
    assert.ok(reference.type === 'category');
    const [engine, pdp, discussions] = reference.items;
    assert.ok(engine.type === 'category' && pdp.type === 'category');
    assert.equal(engine.label, 'Orchestration Engine');
    assert.deepEqual(
      engine.items.map((item) => [item.label, item.type === 'doc' ? item.id : item.type === 'link' ? item.href : '']),
      [
        ['Overview', 'cmd/oe/README'],
        ['HTTP API', 'https://github.com/openndx/openndx-core/blob/main/cmd/oe/openapi.yaml'],
      ],
    );
    assert.deepEqual(pdp.items[1], {type: 'link', href: '/next/cmd/pdp/#configuration', label: 'Configuration', key: 'reference/policy-decision-point/configuration'});
    assert.deepEqual(discussions, {type: 'link', href: 'https://github.com/openndx/openndx-core/discussions', label: 'Discussions', key: 'reference/discussions'});
  });

  it('gives every item a unique key, though labels repeat', () => {
    const keys = keysOf(sidebarAt('/next', 'main'));
    assert.equal(new Set(keys).size, keys.length);
  });

  it("links pages and files in the sidebar's own version", () => {
    const [, released] = sidebarAt('/0.8', 'v0.8.0');
    assert.ok(released.type === 'category');
    assert.deepEqual(
      released.items.slice(1).map((item) => item.type === 'link' && item.href),
      ['/0.8/cmd/oe/#how-it-works', 'https://github.com/openndx/openndx-core/blob/v0.8.0/AGENTS.md'],
    );
  });
});

describe('docIdOf', () => {
  it('is the repository path without the extension', () => {
    assert.equal(docIdOf('cmd/ce/CONSENT_LIFECYCLE.md'), 'cmd/ce/CONSENT_LIFECYCLE');
    assert.equal(docIdOf('README.md'), 'README');
  });
});
