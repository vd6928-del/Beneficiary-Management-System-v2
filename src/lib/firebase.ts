/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const resolvedFirebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || firebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    firebaseConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
};

export const app = getApps().length ? getApp() : initializeApp(resolvedFirebaseConfig);

// Firebase is used solely for Authentication; all application data lives on Cloud SQL PostgreSQL.
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export function formatApiUserMessage(
  error: unknown,
  fallback = 'Unable to complete the server request. Please try again.'
): string {
  const rawMessage =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (!rawMessage) return fallback;

  const trimmed = rawMessage.trim();
  const lower = trimmed.toLowerCase();

  if (lower === 'last_admin_guard') {
    return 'At least one active Admin account must remain in the system.';
  }
  if (
    lower.includes('unauthorized') ||
    lower.includes('missing bearer token') ||
    lower.includes('invalid or expired token')
  ) {
    return 'Your login session has expired. Please sign in again.';
  }
  if (
    lower.includes('unable to reach the backend api') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror')
  ) {
    return 'Unable to reach the Cloud SQL backend API. Check your internet connection and try again.';
  }
  return trimmed || fallback;
}
