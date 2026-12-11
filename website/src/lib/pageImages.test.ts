/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {localImagesOf} from './pageImages.ts';

describe('localImagesOf', () => {
  it("lists the page's images from the repository, inline or by reference, from the page's folder", () => {
    const markdown = `# Architecture

![Components](images/components.svg)

![Flow][flow] and the same ![components](./images/components.svg) again.

[flow]: ../assets/flow.png
[spec]: openapi.yaml
`;
    assert.deepEqual(localImagesOf(markdown, 'docs/ARCHITECTURE.md'), ['docs/images/components.svg', 'assets/flow.png']);
  });

  it('skips remote, data and root-relative images, and images outside the repository', () => {
    const markdown = `![Badge](https://img.shields.io/badge/x-y-blue)
![Dot](data:image/png;base64,AAAA)
![Root](/img/logo.svg)
![Outside](../../outside.png)
`;
    assert.deepEqual(localImagesOf(markdown, 'docs/README.md'), []);
  });
});
