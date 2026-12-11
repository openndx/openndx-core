/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// The sidebar of the current docs (main), built from the documentation index.
// scripts/generate-versions.mts builds each released version's sidebar the
// same way, from that release's index.

import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';
import {buildSidebar} from './src/lib/sidebar.mts';
import {githubUrl, pagePathOf} from './src/lib/site.mts';
import {docsVersions, readCurrentIndex} from './src/lib/versions.mts';

const current = docsVersions().get('current')!;

const sidebars: SidebarsConfig = {
  docs: buildSidebar(readCurrentIndex(), {
    pages: current.pages,
    pagePath: (repoPath) => pagePathOf(current.base, repoPath),
    githubUrl: (repoPath) => githubUrl(current.ref, repoPath),
  }),
};

export default sidebars;
