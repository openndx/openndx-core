/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import React from 'react';

// A thin bar fixed across the bottom of every page, mounted once in App.tsx.
// Each page reserves its height with pb-12 on its outermost element, so the
// bar never covers the page's last controls.
const Footer: React.FC = () => {
  // Set when the image is built (BUILD_VERSION in the Dockerfile). A build
  // without it, such as `pnpm dev`, shows no version.
  const version = import.meta.env.VITE_APP_VERSION;

  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 flex h-8 items-center justify-between gap-4 border-t border-gray-200 bg-white/80 px-4 text-xs text-gray-500 backdrop-blur-sm">
      <span className="shrink-0">
        Powered by{' '}
        <a
          href="https://github.com/openndx/openndx-core"
          target="_blank"
          rel="noreferrer"
          className="hover:text-gray-700 hover:underline"
        >
          OpenNDX
        </a>
      </span>
      {version && (
        <span title={version} className="min-w-0 truncate">
          Version {version}
        </span>
      )}
    </footer>
  );
};

export default Footer;
