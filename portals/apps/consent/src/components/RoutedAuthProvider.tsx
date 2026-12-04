/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import React, { type ReactNode } from 'react';
import { AuthProvider, type AuthProviderProps } from 'react-oidc-context';
import { useNavigate } from 'react-router-dom';
import { returnToFrom } from '../hooks/useSignIn';

// Sits inside BrowserRouter, so the sign-in callback navigates through React Router, which then sees
// the new location. It replaces the callback URL (with its code and state) by the page the sign-in
// started from, which useSignIn passed in the sign-in request's state.
const RoutedAuthProvider: React.FC<{ settings: AuthProviderProps; children: ReactNode }> = ({ settings, children }) => {
  const navigate = useNavigate();
  return (
    <AuthProvider
      {...settings}
      onSigninCallback={(user) => {
        navigate(returnToFrom(user?.state), { replace: true });
      }}
    >
      {children}
    </AuthProvider>
  );
};

export default RoutedAuthProvider;
