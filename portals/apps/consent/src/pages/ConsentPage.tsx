/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) 2026 Lanka Software Foundation
 */

import { LogIn, Shield } from 'lucide-react';
import React from 'react';
import { useAuth } from 'react-oidc-context';
import { Link, Navigate, useLocation } from 'react-router-dom';
import UserHeader from '../components/UserHeader';
import { PortalAction } from '../constants/portalAction';
import { useConsent } from '../contexts/ConsentContext';
import { useSignIn } from '../hooks/useSignIn';
import { formatDate, formatFieldName } from '../utils/format';

const ConsentPage: React.FC = () => {
  const { consentRecord, isSubmitting, handleConsentDecision, isFetchingConsent, consentId } = useConsent();
  const { isAuthenticated, isLoading: isAuthLoading, user, signoutRedirect, error: authError } = useAuth();
  const signIn = useSignIn();
  const location = useLocation();
  const userName = user?.profile?.given_name || user?.profile?.name || user?.profile?.email || user?.profile?.preferred_username || user?.profile?.sub || null;

  // The sign-in callback lands on "/" and navigates to the page the sign-in started from. React Router
  // applies that location in a transition, so this page can render once more with the callback URL
  // (code and state, no consentId) after sign-in has finished. Wait for the new location rather than
  // redirect to the list. A failed sign-in leaves the parameters in place, so it doesn't wait then.
  const params = new URLSearchParams(location.search);
  const isReturningFromSignIn = (params.has('code') || params.has('error')) && params.has('state') && !authError;

  // 1. Loading State
  if (isAuthLoading || isFetchingConsent || isReturningFromSignIn) {
    return (
      <div className="min-h-screen pb-12 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center relative">
        {isAuthenticated && <UserHeader userName={userName} onSignOut={() => signoutRedirect()} />}
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading consent details...</p>
        </div>
      </div>
    );
  }

  // Without a specific request to review, show the owner all of their requests instead. This is
  // only safe once auth has settled: navigating earlier would drop the OIDC callback's query params.
  if (!consentId) {
    return <Navigate to="/consents" replace />;
  }

  // 2. Not Authenticated State
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen pb-12 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-lg shadow-lg overflow-hidden">
          <div className="bg-indigo-600 text-white p-6 text-center">
            <Shield className="h-12 w-12 mx-auto mb-2" />
            <h1 className="text-2xl font-bold">Authentication Required</h1>
          </div>
          <div className="p-8 text-center">
            <p className="text-gray-600 mb-6">
              You need to sign in to review this consent request.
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
  }

  // 3. No Record Loaded (but authenticated and done loading)
  // This likely means the fetches failed or ID is missing, usually handled by Context navigating to Error, 
  // but as a fallback/landing state if ID is purely missing from URL and Storage:
  if (!consentRecord) {
    return (
      <div className="min-h-screen pb-12 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        {isAuthenticated && <UserHeader userName={userName} onSignOut={() => signoutRedirect()} />}
        <div className="bg-white p-8 rounded-lg shadow text-center text-gray-600">
          {consentId ? 'Unable to load consent record.' : 'No consent request ID found.'}
        </div>
      </div>
    );
  }

  // 4. Main Consent UI
  return (
    <div className="min-h-screen pb-12 bg-gradient-to-br from-blue-50 to-indigo-100 p-4 relative">
      <UserHeader userName={userName} onSignOut={() => signoutRedirect()} />
      <div className="max-w-2xl mx-auto py-8">
        <div className="bg-white rounded-lg shadow-lg overflow-hidden">
          <div className="bg-indigo-600 text-white p-6">
            <div className="flex items-center">
              <Shield className="h-8 w-8 mr-3" />
              <div>
                <h1 className="text-2xl font-bold">Consent Request</h1>
                <p className="text-indigo-100">Review and approve data sharing</p>
              </div>
            </div>
          </div>

          <div className="p-6">
            <div className="mb-6 p-4 bg-blue-50 rounded-lg">
              <h3 className="text-lg font-semibold text-gray-800 mb-2">Application Request</h3>
              <p className="text-gray-600">
                <span className="font-medium">{consentRecord.appName}</span> is requesting access to the following data fields:
              </p>
            </div>

            <div className="mb-6">
              <h3 className="text-lg font-semibold text-gray-800 mb-3">Data Fields</h3>
              <div className="space-y-2">
                {consentRecord.fields.map((field, index) => (
                  <div key={index} className="flex items-center p-3 bg-gray-50 border border-gray-200 rounded">
                    <div className="h-2 w-2 bg-indigo-400 rounded-full mr-3"></div>
                    <span className="text-gray-700 font-medium">{field.displayName || formatFieldName(field.fieldName)}</span>
                    <span className="ml-2 text-gray-600">{field.description}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mb-6 p-4 bg-gray-50 rounded-lg">
              <h3 className="text-lg font-semibold text-gray-800 mb-3">Consent Details</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="font-medium text-gray-600">Owner Name:</span>
                  <span className="ml-2 text-gray-800">{consentRecord.ownerId}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-600">Owner Email:</span>
                  <span className="ml-2 text-gray-800">{consentRecord.ownerEmail}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-600">Created:</span>
                  <span className="ml-2 text-gray-800">{formatDate(consentRecord.createdAt)}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-600">Last Updated:</span>
                  <span className="ml-2 text-gray-800">{formatDate(consentRecord.updatedAt)}</span>
                </div>
              </div>
            </div>

            {consentRecord.status === 'pending' ? (
              <div className="flex space-x-4">
                <button
                  onClick={() => handleConsentDecision(PortalAction.reject)}
                  disabled={isSubmitting}
                  className="flex-1 px-6 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:bg-red-400 transition-colors font-medium"
                >
                  {isSubmitting ? 'Processing...' : 'Deny'}
                </button>
                <button
                  onClick={() => handleConsentDecision(PortalAction.approve)}
                  disabled={isSubmitting}
                  className="flex-1 px-6 py-3 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-green-400 transition-colors font-medium"
                >
                  {isSubmitting ? 'Processing...' : 'Approve'}
                </button>
              </div>
            ) : (
              <div className="text-center p-4 bg-gray-50 rounded-lg">
                <p className="text-gray-600 mb-2">
                  This consent request has already been <strong>{consentRecord.status}</strong>.
                </p>
              </div>
            )}

            <div className="mt-6 text-center">
              <Link to="/consents" className="text-sm text-indigo-600 hover:text-indigo-800">
                View all my consent requests
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ConsentPage;
