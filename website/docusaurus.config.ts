/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// The OpenNDX documentation site. Its pages are the repository's Markdown
// files, read where they are: the documentation index, docs/README.md, lists
// them, and its sections are the sidebar and the home page's cards. Each
// release line's docs come from its newest release tag
// (scripts/generate-versions.ts), and main's are served beside them.

import type * as Preset from '@docusaurus/preset-classic';
import type {Config} from '@docusaurus/types';
import {themes as prismThemes} from 'prism-react-renderer';
import {homeSections} from './src/lib/home.ts';
import {OVERVIEW_PATH, pagePathOf, REPOSITORY_URL, slugOf} from './src/lib/site.ts';
import {includedFiles, locateDoc, readIndex, readVersionsMeta, rootVersion, urlsOf} from './src/lib/versions.ts';
import repoLinks from './src/remark/repoLinks.ts';

const {latestRelease, versions: released} = readVersionsMeta();
const latest = released[0];

// The home page shows the docs of the version served at the root.
const root = rootVersion();
const home = homeSections(readIndex(root).sections, urlsOf(root));

const config: Config = {
  title: 'OpenNDX',
  tagline:
    "One query to the data that organizations hold, with the consumer's access checked and the data owner's consent obtained where required.",
  favicon: 'img/favicon.svg',
  url: 'https://openndx.github.io',
  baseUrl: '/openndx-core/',
  // GitHub Pages redirects a folder's URL without the slash to the one with it.
  trailingSlash: true,
  organizationName: 'openndx',
  projectName: 'openndx-core',

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  onDuplicateRoutes: 'throw',

  future: {
    v4: true,
    // The bundler's persistent cache keys a compiled page by its own file, but
    // a page's links also depend on docs/README.md, which decides the other
    // pages: with the cache, a change to the index leaves stale links.
    faster: {rspackPersistentCache: false},
  },

  i18n: {defaultLocale: 'en', locales: ['en']},

  markdown: {
    // .md files are CommonMark with GitHub's extensions, as GitHub renders
    // them, not MDX.
    format: 'detect',
    mermaid: true,
    hooks: {onBrokenMarkdownLinks: 'throw'},
    // The docs have no front matter of their own: a page's URL comes from its
    // repository path, and every page shows the sidebar.
    parseFrontMatter: async (params) => {
      const result = await params.defaultParseFrontMatter(params);
      const doc = locateDoc(params.filePath);
      if (doc) {
        result.frontMatter.slug ??= slugOf(doc.repoPath);
        result.frontMatter.displayed_sidebar ??= 'docs';
        // The docs plugin reads every version's pages from each version's
        // folder; a page of another version only is left out of this one.
        if (!doc.version.pages.has(doc.repoPath)) {
          result.frontMatter.draft = true;
        }
      }
      return result;
    },
  },

  presets: [
    [
      'classic',
      {
        docs: false,
        blog: false,
        // The home page only. Markdown under the repository root is the docs
        // plugin's.
        pages: {include: ['**/*.tsx']},
        theme: {customCss: './src/css/custom.css'},
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    [
      './src/plugins/repoDocs.ts',
      {
        path: '..',
        routeBasePath: '/',
        include: includedFiles(),
        sidebarPath: './sidebars.ts',
        tags: false,
        numberPrefixParser: false,
        beforeDefaultRemarkPlugins: [repoLinks],
        editUrl: ({version, docPath}: {version: string; docPath: string}) =>
          version === 'current' ? `${REPOSITORY_URL}/edit/main/${docPath}` : undefined,
        lastVersion: latest?.name ?? 'current',
        versions: latest
          ? {
              current: {label: 'main (unreleased)', path: 'next', banner: 'unreleased'},
              ...Object.fromEntries(
                released.map((version) => [
                  version.name,
                  {label: version.tag, banner: version === latest ? 'none' : 'unmaintained'},
                ]),
              ),
            }
          : {current: {label: 'main'}},
      },
    ],
  ],

  themes: [
    '@docusaurus/theme-mermaid',
    [
      '@easyops-cn/docusaurus-search-local',
      {
        docsRouteBasePath: '/',
        indexBlog: false,
        indexPages: false,
        explicitSearchResultPath: true,
      },
    ],
  ],

  customFields: {
    home: {
      sections: home,
      start: home[0]?.links[0],
      overview: pagePathOf(root.base, OVERVIEW_PATH),
    },
  },

  themeConfig: {
    colorMode: {respectPrefersColorScheme: true},
    docs: {sidebar: {hideable: true}},
    // Until a release has docs on the site, the site has main's only.
    announcementBar:
      !latest && latestRelease
        ? {
            id: `main-only-${latestRelease}`,
            content: `These docs describe <code>main</code>. The docs of the latest release, ${latestRelease}, are <a href="${REPOSITORY_URL}/tree/${latestRelease}">on GitHub</a>.`,
            isCloseable: true,
          }
        : undefined,
    navbar: {
      title: 'OpenNDX',
      items: [
        {type: 'docSidebar', sidebarId: 'docs', position: 'left', label: 'Docs'},
        ...(latest ? [{type: 'docsVersionDropdown', position: 'right'} as const] : []),
        {href: REPOSITORY_URL, label: 'GitHub', position: 'right'},
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Community',
          items: [
            {label: 'GitHub', href: REPOSITORY_URL},
            {label: 'Discussions', href: `${REPOSITORY_URL}/discussions`},
            {label: 'Issues', href: `${REPOSITORY_URL}/issues`},
          ],
        },
        {
          title: 'Project',
          items: [
            {label: 'Code of Conduct', to: '/code-of-conduct/'},
            {label: 'Security', to: '/security/'},
            {label: 'Privacy', to: '/privacy/'},
            {label: 'License (Apache-2.0)', href: `${REPOSITORY_URL}/blob/main/LICENSE`},
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Lanka Software Foundation`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
      additionalLanguages: ['bash', 'powershell', 'nginx'],
    },
    mermaid: {theme: {light: 'neutral', dark: 'dark'}},
  } satisfies Preset.ThemeConfig,
};

export default config;
