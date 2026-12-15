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
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  auth,
  formatApiUserMessage,
  googleAuthProvider,
} from '../lib/firebase';
import {
  APP_OWNER_EMAIL,
  createOrActivateAssignedRoleAccount,
  createOrActivateOwnAdminAccount,
  getAuthSessionFromApi,
  getRoleInvitationForEmail,
  isAppOwnerUser,
  touchUserLogin,
} from '../db/users';
import { backfillLegacyTenantOwnership } from '../db/tenantMigration';
import {
  getEffectivePermissions,
  getRoleMetadata,
  type RoleMetadata,
  type RolePermissions,
} from '../lib/roles';
import { syncBackendAuth } from '../services/beneficiaryApi';
import {
  recordAuthenticatedLoginEvent,
  recordFailedLoginAttempt,
} from '../services/ownerApi';
import type { AccountMode, RoleInvitation, UserProfile } from '../types';

export interface RegistrationInput {
  fullName: string;
  mobileNo: string;
  email: string;
  stateName: string;
  password: string;
}

export interface OwnAdminAccountDetails {
  fullName?: string;
  mobileNo?: string;
  stateName?: string;
}

export interface PendingRoleChoice {
  email: string;
  invitation: RoleInvitation;
  existingProfile: UserProfile | null;
  registrationDraft?: {
    fullName: string;
    mobileNo: string;
    stateName: string;
  };
  source: 'register' | 'signin';
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  roleMeta: RoleMetadata | null;
  permissions: RolePermissions | null;
  isAppOwner: boolean;
  assignedInvitation: RoleInvitation | null;
  pendingRoleChoice: PendingRoleChoice | null;
  switchingAccountMode: boolean;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmailPassword: (email: string, password: string) => Promise<void>;
  registerWithEmailPassword: (input: RegistrationInput) => Promise<void>;
  chooseAssignedRole: () => Promise<void>;
  chooseOwnAdminAccount: (details?: OwnAdminAccountDetails) => Promise<void>;
  switchAccountMode: (
    mode: AccountMode,
    details?: OwnAdminAccountDetails
  ) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function formatFirebaseAuthError(err: any, context: 'signin' | 'register' | 'google'): string {
  const code = String(err?.code || '');
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/Password authentication is not enabled yet in Firebase Console. Please enable Authentication → Sign-in method → Email/Password in your Firebase project, or use Google Sign-In.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please switch to the Sign In tab (with your password or Google) to sign in with your assigned role or open your Admin account.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please verify your details or register a new user account.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password is too weak. Please create a password with at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many login attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to Firebase Authentication. Check your connection and try again.';
    default:
      if (context === 'register') {
        return err?.message || 'Registration failed. Please check your details and try again.';
      }
      return err?.message || 'Sign-in failed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAppOwner, setIsAppOwner] = useState(false);
  const [assignedInvitation, setAssignedInvitation] = useState<RoleInvitation | null>(null);
  const [pendingRoleChoice, setPendingRoleChoice] = useState<PendingRoleChoice | null>(null);
  const [switchingAccountMode, setSwitchingAccountMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const userRef = useRef<FirebaseUser | null>(null);
  const pendingRegDraftRef = useRef<{
    fullName: string;
    mobileNo: string;
    stateName: string;
  } | null>(null);
  const freshAuthActionRef = useRef<'register' | 'signin' | null>(null);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const loadProfile = useCallback(async (user: FirebaseUser) => {
    setAuthError(null);
    const actionSource = freshAuthActionRef.current;
    const regDraft = pendingRegDraftRef.current;

    try {
      if (!user.email) {
        setProfile(null);
        setIsAppOwner(false);
        setAssignedInvitation(null);
        setPendingRoleChoice(null);
        setAuthError('A valid email address is required to access this portal.');
        return;
      }

      const normalizedEmail = user.email.trim().toLowerCase();
      const { existingProfile, invitation } = await getAuthSessionFromApi();

      setAssignedInvitation(invitation);

      if (existingProfile && !existingProfile.isActive) {
        pendingRegDraftRef.current = null;
        freshAuthActionRef.current = null;
        recordAuthenticatedLoginEvent(
          'Failed',
          'session',
          'Account deactivated / suspended by Administrator'
        );
        setProfile(null);
        setIsAppOwner(false);
        setPendingRoleChoice(null);
        setAuthError(
          'Your account has been suspended by an Administrator. Please contact your Admin for access.'
        );
        return;
      }

      // If this email already has an assigned role, ask the user whether to
      // login with the assigned role or create/use their own Admin account
      // whenever they register, sign in freshly, or haven't initialized a profile yet.
      const shouldPromptRoleChoice =
        Boolean(invitation) &&
        normalizedEmail !== APP_OWNER_EMAIL &&
        (!existingProfile || actionSource === 'register' || actionSource === 'signin');

      if (shouldPromptRoleChoice && invitation) {
        freshAuthActionRef.current = null;
        setProfile(null);
        setIsAppOwner(false);
        setPendingRoleChoice({
          email: normalizedEmail,
          invitation,
          existingProfile,
          registrationDraft: regDraft || undefined,
          source: actionSource === 'register' ? 'register' : 'signin',
        });
        return;
      }

      // If user already has a profile, update lastLoginAt and proceed
      if (existingProfile) {
        freshAuthActionRef.current = null;
        pendingRegDraftRef.current = null;
        const touched = await touchUserLogin({
          uid: user.uid,
          email: normalizedEmail,
          displayName: user.displayName,
          photoUrl: user.photoURL,
        }).catch(() => null);
        const finalProfile = touched || existingProfile;
        if (finalProfile.role === 'admin') {
          void backfillLegacyTenantOwnership(finalProfile);
        }
        setPendingRoleChoice(null);
        setProfile(finalProfile);
        setIsAppOwner(isAppOwnerUser(finalProfile));
        void syncBackendAuth().catch(() => undefined);
        return;
      }

      // Brand-new user with no pre-assigned role -> Always gets Full Access with Admin role
      freshAuthActionRef.current = null;
      pendingRegDraftRef.current = null;
      const createdAdmin = await createOrActivateOwnAdminAccount({
        uid: user.uid,
        email: normalizedEmail,
        displayName: regDraft?.fullName || user.displayName,
        mobileNo: regDraft?.mobileNo || '',
        stateName: regDraft?.stateName || '',
        photoUrl: user.photoURL,
      });

      void backfillLegacyTenantOwnership(createdAdmin);
      setPendingRoleChoice(null);
      setProfile(createdAdmin);
      setIsAppOwner(isAppOwnerUser(createdAdmin));
      void syncBackendAuth().catch(() => undefined);
    } catch (err: unknown) {
      freshAuthActionRef.current = null;
      console.error('Failed to load user profile from Cloud SQL API:', err);
      setProfile(null);
      setIsAppOwner(false);
      setPendingRoleChoice(null);
      setAuthError(
        formatApiUserMessage(
          err,
          'Could not connect to the Cloud SQL backend. Please check your connection and try again.'
        )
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
        setAssignedInvitation(null);
        setPendingRoleChoice(null);
        pendingRegDraftRef.current = null;
        freshAuthActionRef.current = null;
        setAuthError(null);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, [loadProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    freshAuthActionRef.current = 'signin';
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      freshAuthActionRef.current = null;
      if (err?.code === 'auth/popup-closed-by-user') {
        return;
      }
      console.error('Google Sign-In failed:', err);
      setAuthError(formatFirebaseAuthError(err, 'google'));
    }
  }, []);

  const signInWithEmailPassword = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setAuthError('Please enter both Email ID and Password.');
      return;
    }
    freshAuthActionRef.current = 'signin';
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err: any) {
      freshAuthActionRef.current = null;
      console.error('Email/Password Sign-In failed:', err);
      recordFailedLoginAttempt(
        cleanEmail,
        'password',
        String(err?.code || 'Invalid credentials')
      );
      setAuthError(formatFirebaseAuthError(err, 'signin'));
    }
  }, []);

  const registerWithEmailPassword = useCallback(async (input: RegistrationInput) => {
    setAuthError(null);
    const fullName = input.fullName.trim();
    const mobileNo = input.mobileNo.trim();
    const email = input.email.trim();
    const stateName = input.stateName.trim();
    const password = input.password;

    if (!fullName || !mobileNo || !email || !stateName) {
      setAuthError('Please fill in Full Name, Mobile No., Email ID, and State.');
      return;
    }
    if (password.length < 6) {
      setAuthError('Password must be at least 6 characters long.');
      return;
    }

    pendingRegDraftRef.current = { fullName, mobileNo, stateName };
    freshAuthActionRef.current = 'register';

    try {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      try {
        await updateProfile(credential.user, { displayName: fullName });
      } catch {
        // Display name is also persisted in Cloud SQL users table
      }
    } catch (err: any) {
      pendingRegDraftRef.current = null;
      freshAuthActionRef.current = null;
      console.error('New user registration failed:', err);
      setAuthError(formatFirebaseAuthError(err, 'register'));
    }
  }, []);

  const chooseAssignedRole = useCallback(async () => {
    const currentUser = userRef.current || auth.currentUser;
    if (!currentUser || !currentUser.email || !pendingRoleChoice) return;

    setAuthError(null);
    setSwitchingAccountMode(true);
    try {
      const draft = pendingRoleChoice.registrationDraft;
      const updated = await createOrActivateAssignedRoleAccount({
        uid: currentUser.uid,
        email: currentUser.email,
        invitation: pendingRoleChoice.invitation,
        displayName: draft?.fullName || currentUser.displayName,
        mobileNo: draft?.mobileNo,
        stateName: draft?.stateName,
        photoUrl: currentUser.photoURL,
        preserveOwnAdminFlag: Boolean(
          pendingRoleChoice.existingProfile?.hasOwnAdminAccount || draft
        ),
      });

      pendingRegDraftRef.current = null;
      setPendingRoleChoice(null);
      setProfile(updated);
      setIsAppOwner(isAppOwnerUser(updated));
      void syncBackendAuth().catch(() => undefined);
    } catch (err: unknown) {
      console.error('Failed to activate assigned role:', err);
      setAuthError(
        formatApiUserMessage(
          err,
          'Could not sign in with your assigned role. Please try again.'
        )
      );
    } finally {
      setSwitchingAccountMode(false);
    }
  }, [pendingRoleChoice]);

  const chooseOwnAdminAccount = useCallback(
    async (details?: OwnAdminAccountDetails) => {
      const currentUser = userRef.current || auth.currentUser;
      if (!currentUser || !currentUser.email) return;

      setAuthError(null);
      setSwitchingAccountMode(true);
      try {
        const draft = pendingRoleChoice?.registrationDraft;
        const fullName =
          details?.fullName?.trim() ||
          draft?.fullName ||
          pendingRoleChoice?.existingProfile?.displayName ||
          currentUser.displayName ||
          currentUser.email.split('@')[0];
        const mobileNo =
          details?.mobileNo?.trim() ||
          draft?.mobileNo ||
          pendingRoleChoice?.existingProfile?.mobileNo ||
          '';
        const stateName =
          details?.stateName?.trim() ||
          draft?.stateName ||
          pendingRoleChoice?.existingProfile?.stateName ||
          '';

        const updated = await createOrActivateOwnAdminAccount({
          uid: currentUser.uid,
          email: currentUser.email,
          displayName: fullName,
          mobileNo,
          stateName,
          photoUrl: currentUser.photoURL,
        });

        pendingRegDraftRef.current = null;
        setPendingRoleChoice(null);
        setProfile(updated);
        setIsAppOwner(isAppOwnerUser(updated));
        void backfillLegacyTenantOwnership(updated);
        void syncBackendAuth().catch(() => undefined);
      } catch (err: unknown) {
        console.error('Failed to create/activate own Admin account:', err);
        setAuthError(
          formatApiUserMessage(
            err,
            'Could not create your Admin account. Please try again.'
          )
        );
      } finally {
        setSwitchingAccountMode(false);
      }
    },
    [pendingRoleChoice]
  );

  const switchAccountMode = useCallback(
    async (mode: AccountMode, details?: OwnAdminAccountDetails) => {
      const currentUser = userRef.current || auth.currentUser;
      if (!currentUser || !currentUser.email) return;

      setAuthError(null);
      setSwitchingAccountMode(true);
      try {
        if (mode === 'own_admin') {
          const updated = await createOrActivateOwnAdminAccount({
            uid: currentUser.uid,
            email: currentUser.email,
            displayName: details?.fullName || profile?.displayName || currentUser.displayName,
            mobileNo: details?.mobileNo ?? profile?.mobileNo ?? '',
            stateName: details?.stateName ?? profile?.stateName ?? '',
            photoUrl: currentUser.photoURL,
          });
          setProfile(updated);
          setIsAppOwner(isAppOwnerUser(updated));
          void backfillLegacyTenantOwnership(updated);
          void syncBackendAuth().catch(() => undefined);
          return;
        }

        const freshInv =
          (await getRoleInvitationForEmail(currentUser.email)) || assignedInvitation;
        if (!freshInv) {
          throw new Error('No assigned role was found for your email address.');
        }
        setAssignedInvitation(freshInv);

        const updated = await createOrActivateAssignedRoleAccount({
          uid: currentUser.uid,
          email: currentUser.email,
          invitation: freshInv,
          displayName: profile?.displayName || currentUser.displayName,
          mobileNo: profile?.mobileNo,
          stateName: profile?.stateName,
          photoUrl: currentUser.photoURL,
          preserveOwnAdminFlag: Boolean(profile?.hasOwnAdminAccount),
        });
        setProfile(updated);
        setIsAppOwner(isAppOwnerUser(updated));
        void syncBackendAuth().catch(() => undefined);
      } catch (err: unknown) {
        console.error('Failed to switch account mode:', err);
        setAuthError(
          formatApiUserMessage(err, 'Unable to switch account mode right now.')
        );
        throw err;
      } finally {
        setSwitchingAccountMode(false);
      }
    },
    [assignedInvitation, profile]
  );

  const logout = useCallback(async () => {
    setAuthError(null);
    pendingRegDraftRef.current = null;
    freshAuthActionRef.current = null;
    setPendingRoleChoice(null);
    await signOut(auth);
    setProfile(null);
    setIsAppOwner(false);
    setAssignedInvitation(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const current = userRef.current || auth.currentUser;
    if (current) {
      await loadProfile(current);
    }
  }, [loadProfile]);

  const roleMeta = profile ? getRoleMetadata(profile.role) : null;
  const permissions = profile ? getEffectivePermissions(profile) : null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        roleMeta,
        permissions,
        isAppOwner,
        assignedInvitation,
        pendingRoleChoice,
        switchingAccountMode,
        loading,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInWithEmailPassword,
        registerWithEmailPassword,
        chooseAssignedRole,
        chooseOwnAdminAccount,
        switchAccountMode,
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
