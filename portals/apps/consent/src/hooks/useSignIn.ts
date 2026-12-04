/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import { useCallback } from 'react';
import { useAuth } from 'react-oidc-context';
import { useLocation } from 'react-router-dom';

// Carried through the sign-in request in the OAuth2 `state` parameter. oidc-client-ts stores it
// under the request's random state value and hands it back as `user.state` on the callback, so only
// the sign-in that created it can use it: the next user of a shared device doesn't inherit it.
export interface SignInState {
  returnTo?: string;
}

// Where the sign-in callback goes: the page the sign-in started from, if it is a path in this app,
// else "/". A value such as "//host" or "/\host" would leave the app, so it's refused.
export const returnToFrom = (state: unknown): string => {
  const returnTo = (state as SignInState | undefined)?.returnTo;
  if (typeof returnTo !== 'string' || !returnTo.startsWith('/') || returnTo.startsWith('//') || returnTo.startsWith('/\\')) {
    return '/';
  }
  return returnTo;
};

// Starts sign-in, returning afterwards to the current page with its query string (such as
// ?consentId=), or to `returnTo` when given.
export const useSignIn = () => {
  const auth = useAuth();
  const location = useLocation();

  return useCallback(
    (returnTo?: string) => {
      const state: SignInState = { returnTo: returnTo ?? location.pathname + location.search };
      return auth.signinRedirect({ state });
    },
    [auth, location.pathname, location.search],
  );
};
