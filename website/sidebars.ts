/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// The sidebar of the current docs (main), built from the documentation index.
// scripts/versions.ts builds each released version's sidebar the same way,
// from that release's index.

import fs from 'node:fs';
import path from 'node:path';
import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';
import {buildSidebar, parseDocsIndex} from './src/lib/docsIndex.ts';
import {githubUrl, INDEX_PATH, pagePathOf, REPO_ROOT} from './src/lib/site.ts';
import {docsVersions} from './src/lib/versions.ts';

const current = docsVersions().get('current')!;

const sidebars: SidebarsConfig = {
  docs: buildSidebar(parseDocsIndex(fs.readFileSync(path.join(REPO_ROOT, INDEX_PATH), 'utf8')), {
    pages: current.pages,
    pagePath: (repoPath) => pagePathOf(current.base, repoPath),
    githubUrl: (repoPath) => githubUrl(current.ref, repoPath),
  }),
};

export default sidebars;
