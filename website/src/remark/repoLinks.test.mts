/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {treeOf} from '../lib/versions.mts';
import {rewriteLink} from './repoLinks.mts';

const BLOB = 'https://github.com/openndx/openndx-core/blob/v0.8.0';
const TREE = 'https://github.com/openndx/openndx-core/tree/v0.8.0';

const version = {
  ref: 'v0.8.0',
  pages: new Set(['README.md', 'docs/README.md', 'cmd/oe/README.md']),
  tree: () =>
    treeOf([
      'LICENSE',
      'Makefile',
      'cmd/oe/README.md',
      'cmd/oe/config.example.yaml',
      'internal/oe/federator/federator.go',
      'portals/apps/admin/README.md',
    ]),
};

describe('rewriteLink', () => {
  it('leaves a link to a page of the version for Docusaurus to resolve', () => {
    assert.equal(rewriteLink('../cmd/oe/README.md#how-it-works', 'docs/README.md', version), '../cmd/oe/README.md#how-it-works');
  });

  it('points a link to any other file in the repository at GitHub, at the version ref', () => {
    assert.equal(rewriteLink('config.example.yaml', 'cmd/oe/README.md', version), `${BLOB}/cmd/oe/config.example.yaml`);
    assert.equal(rewriteLink('../../LICENSE', 'cmd/oe/README.md', version), `${BLOB}/LICENSE`);
    assert.equal(rewriteLink('Makefile', 'README.md', version), `${BLOB}/Makefile`);
    assert.equal(rewriteLink('../portals/apps/admin/README.md', 'docs/README.md', version), `${BLOB}/portals/apps/admin/README.md`);
  });

  it('points a link to a folder at its GitHub tree', () => {
    assert.equal(rewriteLink('../../internal/oe/', 'cmd/oe/README.md', version), `${TREE}/internal/oe`);
    assert.equal(rewriteLink('./', 'README.md', version), `${TREE}/`);
  });

  it('keeps the query and fragment', () => {
    assert.equal(rewriteLink('config.example.yaml?plain=1#L5', 'cmd/oe/README.md', version), `${BLOB}/cmd/oe/config.example.yaml?plain=1#L5`);
  });

  it('leaves a link to a file that does not exist, so the build fails on it', () => {
    assert.equal(rewriteLink('missing.yaml', 'cmd/oe/README.md', version), 'missing.yaml');
    assert.equal(rewriteLink('../../../outside.md', 'cmd/oe/README.md', version), '../../../outside.md');
  });

  it('leaves fragments, absolute URLs and protocol-relative URLs alone', () => {
    for (const url of ['#how-it-works', 'https://example.com/a.md', 'mailto:security@opensource.lk', '//example.com/x']) {
      assert.equal(rewriteLink(url, 'cmd/oe/README.md', version), url);
    }
  });

  it('rejects a link from the repository root', () => {
    assert.throws(() => rewriteLink('/cmd/oe/README.md', 'docs/README.md', version), /starts at the repository root/);
  });
});
