/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {githubUrl, pagePathOf, slugOf} from './site.ts';

describe('slugOf', () => {
  it('lowercases the path, turns underscores into hyphens and drops the extension', () => {
    assert.equal(slugOf('cmd/ce/CONSENT_LIFECYCLE.md'), '/cmd/ce/consent-lifecycle');
    assert.equal(slugOf('docs/ARCHITECTURE.md'), '/docs/architecture');
  });

  it("gives a README its folder's slug, and the project's README /overview", () => {
    assert.equal(slugOf('cmd/ce/README.md'), '/cmd/ce');
    assert.equal(slugOf('docs/README.md'), '/docs');
    assert.equal(slugOf('README.md'), '/overview');
  });
});

describe('pagePathOf', () => {
  it("puts the page under its version's base path, with the trailing slash", () => {
    assert.equal(pagePathOf('', 'cmd/oe/README.md'), '/cmd/oe/');
    assert.equal(pagePathOf('/next', 'cmd/oe/CONFIGURATION.md'), '/next/cmd/oe/configuration/');
    assert.equal(pagePathOf('/0.8', 'PRIVACY.md'), '/0.8/privacy/');
  });

  it("serves the overview under its version's base path", () => {
    assert.equal(pagePathOf('', 'README.md'), '/overview/');
    assert.equal(pagePathOf('/next', 'README.md'), '/next/overview/');
  });
});

describe('githubUrl', () => {
  it('links a file with blob and a folder with tree, at the ref', () => {
    assert.equal(githubUrl('main', 'cmd/oe/config.example.yaml'), 'https://github.com/openndx/openndx-core/blob/main/cmd/oe/config.example.yaml');
    assert.equal(githubUrl('v0.8.0', 'internal/oe', 'tree'), 'https://github.com/openndx/openndx-core/tree/v0.8.0/internal/oe');
  });
});
