/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import { Shield } from 'lucide-react';
import React, { useEffect } from 'react';
import { useAuth } from "react-oidc-context";
import { useLocation, useNavigate } from "react-router-dom";
import { useSignIn } from '../hooks/useSignIn';

const LoginPage: React.FC = () => {

  const navigate = useNavigate();
  const location = useLocation();
  const signIn = useSignIn();

  const auth = useAuth();
  const isSignedIn = auth.isAuthenticated;
  const isLoading = auth.isLoading;

  // Signed in, or once sign-in returns here: "/" opens the consent in ?consentId=, or the owner's
  // list without one
  useEffect(() => {
    if (!isLoading && isSignedIn) {
      navigate({ pathname: '/', search: location.search }, { replace: true });
    }
  }, [isSignedIn, isLoading, navigate, location.search]);

  const handleSignIn = async () => {
    try {
      await signIn('/' + location.search);
    } catch (error) {
      console.error('Sign in error:', error);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen pb-12 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-12 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4 relative">
      <div className="max-w-md w-full bg-white rounded-lg shadow-lg p-6 text-center">
        <Shield className="h-12 w-12 text-blue-500 mx-auto mb-4" />
        <h1 className="text-2xl font-bold text-gray-800 mb-4">Consent Portal</h1>
        <p className="text-gray-600 mb-4">
          You need to sign in to process your consent request.
        </p>
        <button
          onClick={handleSignIn}
          className="bg-blue-500 hover:bg-blue-600 text-white px-6 py-3 rounded-lg font-medium transition-colors"
        >
          Sign In to Continue
        </button>
      </div>
    </div>
  );
};

export default LoginPage;
