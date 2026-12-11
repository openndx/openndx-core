/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import type {IndexUrls} from './docsIndex.ts';
import {homeSections} from './home.ts';
import {githubUrl, pagePathOf} from './site.ts';

const URLS: IndexUrls = {
  pages: new Set(['dev/WALKTHROUGH.md', 'cmd/oe/README.md', 'cmd/pdp/README.md']),
  pagePath: (repoPath) => pagePathOf('', repoPath),
  githubUrl: (repoPath) => githubUrl('v0.8.0', repoPath),
};

describe('homeSections', () => {
  const sections = homeSections(
    [
      {title: 'Get started', entries: [{kind: 'link', link: {label: 'Walkthrough', target: 'dev/WALKTHROUGH.md', hash: ''}}]},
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
          {kind: 'row', label: 'Unlinked', cells: []},
          {kind: 'link', link: {label: 'PDP configuration', target: 'cmd/pdp/README.md', hash: 'configuration'}},
        ],
      },
    ],
    URLS,
  );

  it('makes a card per section, linking its items in the version', () => {
    assert.deepEqual(sections, [
      {title: 'Get started', links: [{label: 'Walkthrough', href: '/dev/walkthrough/'}]},
      {
        title: 'Reference',
        links: [
          {label: 'Orchestration Engine', href: '/cmd/oe/'},
          {label: 'PDP configuration', href: '/cmd/pdp/#configuration'},
        ],
      },
    ]);
  });
});
