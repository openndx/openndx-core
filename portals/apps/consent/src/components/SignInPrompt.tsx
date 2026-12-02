/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import { LogIn, Shield } from 'lucide-react';
import React from 'react';
import { useSignIn } from '../hooks/useSignIn';

// Sign-in card for the self-service pages (/consents and /consents/:consentId)
const SignInPrompt: React.FC = () => {
  // Returns to this page after sign-in: the list, or the consent the owner opened
  const signIn = useSignIn();

  return (
    <div className="min-h-screen pb-12 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-lg shadow-lg overflow-hidden">
        <div className="bg-indigo-600 text-white p-6 text-center">
          <Shield className="h-12 w-12 mx-auto mb-2" />
          <h1 className="text-2xl font-bold">Consent Portal</h1>
        </div>
        <div className="p-8 text-center">
          <p className="text-gray-600 mb-6">
            Sign in with your own account to review requests to access your data.
          </p>
          <button
            onClick={() => signIn()}
            className="flex w-full items-center justify-center px-4 py-3 border border-transparent text-base font-medium rounded-md text-white bg-indigo-600 hover:bg-indigo-700 md:py-4 md:text-lg transition-colors"
          >
            <LogIn className="mr-2 h-5 w-5" />
            Sign In
          </button>
        </div>
      </div>
    </div>
  );
};

export default SignInPrompt;
