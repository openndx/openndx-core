/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {isExternal, pagesOf, parseDocsIndex, urlOf} from './docsIndex.ts';
import type {IndexUrls} from './docsIndex.ts';

// An index in the shape of docs/README.md: a lead paragraph, then sections
// with lists and a table.
const INDEX = `# OpenNDX documentation

If you're new, start with the [walkthrough](../dev/WALKTHROUGH.md).

## Get started

- [Local end-to-end walkthrough](../dev/WALKTHROUGH.md): run the platform on one machine.
- [Manage members with the \`ondx\` CLI](../cmd/ondx/README.md)
- [How the Orchestration Engine answers a query](../cmd/oe/README.md#how-it-works)

## Reference

| Component            | Overview                      | Configuration                                      | HTTP API                               |
| -------------------- | ----------------------------- | -------------------------------------------------- | -------------------------------------- |
| Orchestration Engine | [README](../cmd/oe/README.md) | [CONFIGURATION.md](../cmd/oe/CONFIGURATION.md)     | [openapi.yaml](../cmd/oe/openapi.yaml) |
| \`ondx\` CLI         | [README](../cmd/ondx/README.md) | [Configuration](../cmd/ondx/README.md#configuration) | n/a                                  |

- [Architecture](ARCHITECTURE.md)
- [Discussions](https://github.com/openndx/openndx-core/discussions)
`;

describe('parseDocsIndex', () => {
  const {sections} = parseDocsIndex(INDEX);

  it('reads the ## sections in order, and skips what comes before the first', () => {
    assert.deepEqual(
      sections.map((section) => section.title),
      ['Get started', 'Reference'],
    );
  });

  it("resolves each link from docs/, and keeps its label as plain text and its fragment", () => {
    assert.deepEqual(sections[0].entries, [
      {kind: 'link', link: {label: 'Local end-to-end walkthrough', target: 'dev/WALKTHROUGH.md', hash: ''}},
      {kind: 'link', link: {label: 'Manage members with the ondx CLI', target: 'cmd/ondx/README.md', hash: ''}},
      {kind: 'link', link: {label: 'How the Orchestration Engine answers a query', target: 'cmd/oe/README.md', hash: 'how-it-works'}},
    ]);
  });

  it("reads a table row's first cell and a link from each other cell, labelled with its column", () => {
    const [engine, cli] = sections[1].entries;
    assert.deepEqual(engine, {
      kind: 'row',
      label: 'Orchestration Engine',
      cells: [
        {column: 'Overview', link: {label: 'README', target: 'cmd/oe/README.md', hash: ''}},
        {column: 'Configuration', link: {label: 'CONFIGURATION.md', target: 'cmd/oe/CONFIGURATION.md', hash: ''}},
        {column: 'HTTP API', link: {label: 'openapi.yaml', target: 'cmd/oe/openapi.yaml', hash: ''}},
      ],
    });
    assert.equal(cli.kind === 'row' && cli.label, 'ondx CLI');
    assert.equal(cli.kind === 'row' && cli.cells.length, 2, 'a cell without a link (n/a) is skipped');
  });

  it('resolves a reference-style link from its definition', () => {
    const [section] = parseDocsIndex(`## Get started

- [Walkthrough][walk]: run the platform on one machine.
- [Sample providers]
- [Nowhere][missing]

[walk]: ../dev/WALKTHROUGH.md
[sample providers]: ../dev/README.md#sample-people
`).sections;
    assert.deepEqual(section.entries, [
      {kind: 'link', link: {label: 'Walkthrough', target: 'dev/WALKTHROUGH.md', hash: ''}},
      {kind: 'link', link: {label: 'Sample providers', target: 'dev/README.md', hash: 'sample-people'}},
    ]);
  });

  it('keeps an absolute URL as it is', () => {
    const last = sections[1].entries.at(-1);
    assert.deepEqual(last, {kind: 'link', link: {label: 'Discussions', target: 'https://github.com/openndx/openndx-core/discussions', hash: ''}});
  });
});

describe('pagesOf', () => {
  it('is the overview, the index and every Markdown file the index links', () => {
    assert.deepEqual([...pagesOf(parseDocsIndex(INDEX))].sort(), [
      'README.md',
      'cmd/oe/CONFIGURATION.md',
      'cmd/oe/README.md',
      'cmd/ondx/README.md',
      'dev/WALKTHROUGH.md',
      'docs/ARCHITECTURE.md',
      'docs/README.md',
    ]);
  });

  it('takes every link, not only the first of an item, a cell or a section', () => {
    const index = parseDocsIndex(`## Run OpenNDX

- [Deploy with Helm](../deploy/helm/openndx/README.md) and [the identity provider](../thunderid/README.md)
- Providers
  - [Add a data provider](../cmd/oe/PROVIDER_CONFIGURATION.md)
  - [Sample providers](../dev/README.md)

See also the [policy model](../cmd/pdp/POLICY_MODEL.md).

| Component | Overview |
| --- | --- |
| [Consent Engine](../cmd/ce/README.md) | [Lifecycle](../cmd/ce/CONSENT_LIFECYCLE.md) |
`);
    assert.deepEqual([...pagesOf(index)].sort(), [
      'README.md',
      'cmd/ce/CONSENT_LIFECYCLE.md',
      'cmd/ce/README.md',
      'cmd/oe/PROVIDER_CONFIGURATION.md',
      'cmd/pdp/POLICY_MODEL.md',
      'deploy/helm/openndx/README.md',
      'dev/README.md',
      'docs/README.md',
      'thunderid/README.md',
    ]);
    // The sidebar keeps one link per list item and per table cell.
    assert.deepEqual(
      index.sections[0].entries.map((entry) => (entry.kind === 'link' ? entry.link.target : entry.label)),
      ['deploy/helm/openndx/README.md', 'cmd/oe/PROVIDER_CONFIGURATION.md', 'Consent Engine'],
    );
  });
});

describe('urlOf', () => {
  const urls: IndexUrls = {
    pages: new Set(['cmd/oe/README.md']),
    pagePath: (repoPath) => `/next/${repoPath.replace('/README.md', '')}/`,
    githubUrl: (repoPath) => `https://github.com/openndx/openndx-core/blob/main/${repoPath}`,
  };

  it("gives a page its URL in the version, keeping the fragment", () => {
    assert.equal(urlOf({label: 'OE', target: 'cmd/oe/README.md', hash: 'how-it-works'}, urls), '/next/cmd/oe/#how-it-works');
  });

  it('sends a file that is not a page to GitHub, and keeps an absolute URL', () => {
    assert.equal(urlOf({label: 'Spec', target: 'cmd/oe/openapi.yaml', hash: ''}, urls), 'https://github.com/openndx/openndx-core/blob/main/cmd/oe/openapi.yaml');
    assert.equal(urlOf({label: 'Site', target: 'https://example.com/', hash: ''}, urls), 'https://example.com/');
  });
});

describe('isExternal', () => {
  it('tells absolute URLs from repository paths', () => {
    assert.equal(isExternal('https://example.com/'), true);
    assert.equal(isExternal('mailto:security@opensource.lk'), true);
    assert.equal(isExternal('../cmd/oe/README.md'), false);
    assert.equal(isExternal('cmd/oe/openapi.yaml'), false);
  });
});
