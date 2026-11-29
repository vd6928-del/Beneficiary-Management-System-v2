/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { getOrCreateUser, isAppOwnerUser } from '../db/users';
import {
  getRoleMetadata,
  type RoleMetadata,
  type RolePermissions,
} from '../lib/roles';
import type { UserProfile } from '../types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  roleMeta: RoleMetadata | null;
  permissions: RolePermissions | null;
  isAppOwner: boolean;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAppOwner, setIsAppOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const userRef = useRef<FirebaseUser | null>(null);

  const loadProfile = useCallback(async (user: FirebaseUser) => {
    setAuthError(null);
    try {
      if (!user.email) {
        setProfile(null);
        setIsAppOwner(false);
        setAuthError('A verified email address is required to access this portal.');
        return;
      }

      const dbUser = await getOrCreateUser({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoUrl: user.photoURL,
      });

      if (!dbUser.isActive) {
        setProfile(null);
        setIsAppOwner(false);
        setAuthError(
          'Your account has been suspended by an Administrator. Please contact your Admin for access.'
        );
        return;
      }

      setProfile(dbUser);
      setIsAppOwner(isAppOwnerUser(dbUser));
    } catch (err: any) {
      console.error('Failed to load user profile from Firestore:', err);
      setProfile(null);
      setIsAppOwner(false);
      setAuthError(
        err?.message?.includes('permission') || err?.message?.includes('PERMISSION_DENIED')
          ? 'Unable to verify your Firestore security profile. Please ensure your email is verified and try again.'
          : 'Could not connect to Firebase Cloud Firestore. Please check your connection and try again.'
      );
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      userRef.current = user;
      setFirebaseUser(user);
      if (user) {
        setLoading(true);
        await loadProfile(user);
        setLoading(false);
      } else {
        setProfile(null);
        setIsAppOwner(false);
        setAuthError(null);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [loadProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user') {
        return;
      }
      console.error('Google Sign-In failed:', err);
      setAuthError(err?.message || 'Sign-in failed. Please try again.');
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
    setProfile(null);
    setIsAppOwner(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    const current = userRef.current || auth.currentUser;
    if (current) {
      await loadProfile(current);
    }
  }, [loadProfile]);

  const roleMeta = profile ? getRoleMetadata(profile.role) : null;
  const permissions = roleMeta ? roleMeta.permissions : null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        roleMeta,
        permissions,
        isAppOwner,
        loading,
        authError,
        signInWithGoogle,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
