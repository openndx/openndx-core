/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

// The docs plugin, reading its content from the repository root. It is
// @docusaurus/plugin-content-docs with one change: the dev server doesn't
// watch the plugin's `**` globs, such as `**/_category_.json`, which would
// make it walk the whole repository, node_modules and .git included. It
// still watches every page, the sidebars and the versions.

import pluginContentDocs, {validateOptions} from '@docusaurus/plugin-content-docs';
import type {LoadedContent, PluginOptions} from '@docusaurus/plugin-content-docs';
import type {LoadContext, Plugin} from '@docusaurus/types';

export default async function repoDocs(context: LoadContext, options: PluginOptions): Promise<Plugin<LoadedContent>> {
  const plugin = await pluginContentDocs(context, options);
  return {
    ...plugin,
    getPathsToWatch() {
      return (plugin.getPathsToWatch?.() ?? []).filter((watched) => !watched.includes('**'));
    },
  };
}

export {validateOptions};
