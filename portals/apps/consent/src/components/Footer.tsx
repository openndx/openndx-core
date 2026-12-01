/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import React from 'react';

// A thin bar fixed across the bottom of every page, mounted once in App.tsx.
// Each page reserves its height with pb-12 on its outermost element, so the
// bar never covers the page's last controls. Below the sm breakpoint the line
// and the version stack (h-12, the full reserve); from sm up they share one
// row (h-8).
const Footer: React.FC = () => {
  // Set when the image is built (BUILD_VERSION in the Dockerfile). A build
  // without it, such as `pnpm dev`, shows no version.
  const version = import.meta.env.VITE_APP_VERSION;

  return (
    <footer className="fixed inset-x-0 bottom-0 z-30 flex h-12 flex-col items-center justify-center gap-0.5 border-t border-gray-200 bg-white/80 px-4 text-xs text-gray-500 backdrop-blur-sm sm:h-8 sm:flex-row sm:justify-between sm:gap-4">
      <span className="max-w-full truncate sm:max-w-none sm:shrink-0">
        Powered by{' '}
        <a
          href="https://github.com/openndx"
          target="_blank"
          rel="noreferrer"
          className="hover:text-gray-700 hover:underline"
        >
          OpenNDX
        </a>{' '}
        from the{' '}
        <a
          href="https://opensource.lk/"
          target="_blank"
          rel="noreferrer"
          className="hover:text-gray-700 hover:underline"
        >
          Lanka Software Foundation
        </a>
      </span>
      {version && (
        <span title={version} className="max-w-full truncate sm:min-w-0">
          Version {version}
        </span>
      )}
    </footer>
  );
};

export default Footer;
