/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ShieldCheck,
  Sprout,
  Lock,
  LogIn,
  AlertTriangle,
  LogOut,
  UserPlus,
  Eye,
  EyeOff,
  Mail,
  Phone,
  MapPin,
  User,
  KeyRound,
  Building2,
  FolderKanban,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { getRoleMetadata, ROLE_HIERARCHY, SECURITY_ROLES } from '../lib/roles';
import type {
  OwnAdminAccountDetails,
  PendingRoleChoice,
  RegistrationInput,
} from '../contexts/AuthContext';

const INDIAN_STATES_AND_UTS = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

interface LoginScreenProps {
  onSignInGoogle: () => Promise<void>;
  onSignInEmailPassword: (email: string, password: string) => Promise<void>;
  onRegisterEmailPassword: (input: RegistrationInput) => Promise<void>;
  onChooseAssignedRole: () => Promise<void>;
  onChooseOwnAdminAccount: (details?: OwnAdminAccountDetails) => Promise<void>;
  onSignOut?: () => Promise<void>;
  onClearError?: () => void;
  error?: string | null;
  isSignedInButBlocked?: boolean;
  userEmail?: string | null;
  pendingRoleChoice?: PendingRoleChoice | null;
  switchingAccountMode?: boolean;
}

export default function LoginScreen({
  onSignInGoogle,
  onSignInEmailPassword,
  onRegisterEmailPassword,
  onChooseAssignedRole,
  onChooseOwnAdminAccount,
  onSignOut,
  onClearError,
  error,
  isSignedInButBlocked = false,
  userEmail,
  pendingRoleChoice = null,
  switchingAccountMode = false,
}: LoginScreenProps) {
  const [authTab, setAuthTab] = useState<'signin' | 'register'>('signin');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Sign-In Form State (starts blank)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // New User Registration Form State (starts completely blank)
  const [fullName, setFullName] = useState('');
  const [mobileNo, setMobileNo] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [stateName, setStateName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Inline details form when an already-assigned user chooses to create their own Admin account during Sign-In
  const [showOwnAccountSetup, setShowOwnAccountSetup] = useState(false);
  const [ownFullName, setOwnFullName] = useState('');
  const [ownMobileNo, setOwnMobileNo] = useState('');
  const [ownStateName, setOwnStateName] = useState('');

  const displayError = localError || error;

  const switchTab = (tab: 'signin' | 'register') => {
    setAuthTab(tab);
    setLocalError(null);
    onClearError?.();
  };

  const handleGoogleClick = async () => {
    setLocalError(null);
    onClearError?.();
    setSubmitting(true);
    try {
      await onSignInGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError?.();

    const cleanEmail = loginEmail.trim();
    if (!cleanEmail || !loginPassword) {
      setLocalError('Please enter your Email ID and Password.');
      return;
    }

    setSubmitting(true);
    try {
      await onSignInEmailPassword(cleanEmail, loginPassword);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearError?.();

    const cleanName = fullName.trim();
    const cleanMobile = mobileNo.trim();
    const cleanEmail = regEmail.trim();
    const cleanState = stateName.trim();

    if (!cleanName) {
      setLocalError('Please enter your Full Name.');
      return;
    }
    const mobileDigits = cleanMobile.replace(/\D/g, '');
    if (mobileDigits.length < 10 || mobileDigits.length > 15) {
      setLocalError('Please enter a valid Mobile No. (10 to 15 digits).');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Please enter a valid Email ID.');
      return;
    }
    if (!cleanState) {
      setLocalError('Please select or enter your State.');
      return;
    }
    if (regPassword.length < 6) {
      setLocalError('Password must be at least 6 characters long.');
      return;
    }
    if (regPassword !== confirmPassword) {
      setLocalError('Password and Confirm Password do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await onRegisterEmailPassword({
        fullName: cleanName,
        mobileNo: cleanMobile,
        email: cleanEmail,
        stateName: cleanState,
        password: regPassword,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnAccountAction = async () => {
    if (!pendingRoleChoice) return;
    setLocalError(null);
    onClearError?.();

    const hasDraft = Boolean(
      pendingRoleChoice.registrationDraft?.fullName &&
        pendingRoleChoice.registrationDraft?.mobileNo &&
        pendingRoleChoice.registrationDraft?.stateName
    );
    const alreadyHasOwn = Boolean(pendingRoleChoice.existingProfile?.hasOwnAdminAccount);

    if (hasDraft || alreadyHasOwn) {
      await onChooseOwnAdminAccount();
      return;
    }

    if (!showOwnAccountSetup) {
      setOwnFullName(
        pendingRoleChoice.existingProfile?.displayName ||
          pendingRoleChoice.invitation.displayName ||
          ''
      );
      setOwnMobileNo(pendingRoleChoice.existingProfile?.mobileNo || '');
      setOwnStateName(pendingRoleChoice.existingProfile?.stateName || '');
      setShowOwnAccountSetup(true);
      return;
    }

    const cleanName = ownFullName.trim();
    const cleanMobile = ownMobileNo.trim();
    const cleanState = ownStateName.trim();

    if (!cleanName) {
      setLocalError('Please enter your Full Name.');
      return;
    }
    const mobileDigits = cleanMobile.replace(/\D/g, '');
    if (mobileDigits.length < 10 || mobileDigits.length > 15) {
      setLocalError('Please enter a valid Mobile No. (10 to 15 digits).');
      return;
    }
    if (!cleanState) {
      setLocalError('Please select or enter your State.');
      return;
    }

    await onChooseOwnAdminAccount({
      fullName: cleanName,
      mobileNo: cleanMobile,
      stateName: cleanState,
    });
  };

  const assignedRoleMeta = pendingRoleChoice
    ? getRoleMetadata(pendingRoleChoice.invitation.role)
    : null;

  return (
    <div className="min-h-screen w-full bg-slate-950 flex items-center justify-center p-4 sm:p-6 font-sans text-slate-800">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden shadow-2xl border border-slate-800 bg-white">
        {/* Left Branding & Security Hierarchy */}
        <div className="lg:col-span-6 bg-slate-900 text-white p-8 lg:p-10 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-600/30">
                <Sprout className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-white">
                  Beneficiary Master Portal
                </h1>
                <p className="text-xs text-slate-400">
                  Climate Resilient Agriculture · Role-Based Access System
                </p>
              </div>
            </div>

            <div className="space-y-3 mt-8">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-400">
                <ShieldCheck className="w-4 h-4" />
                <span>4-Tier Security Levels</span>
              </div>

              <div className="space-y-2.5">
                {SECURITY_ROLES.map((roleKey) => {
                  const meta = ROLE_HIERARCHY[roleKey];
                  return (
                    <div
                      key={roleKey}
                      className="p-3 rounded-xl bg-slate-800/70 border border-slate-700/80 flex items-start justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{meta.label}</span>
                          <span className="text-[10px] font-mono text-slate-400">
                            Level {meta.level}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                          {meta.scopeSummary}
                        </p>
                      </div>
                      <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-1" />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-800 space-y-2 text-[11px] text-slate-400">
            <p className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-200">New User Registration:</strong> Every new
                self-registered account receives full access with the{' '}
                <strong className="text-white">Admin</strong> role.
              </span>
            </p>
            <p className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-400 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-200">Dual Workspace Support:</strong> If your email
                already has an assigned role, you can sign in with your assigned role or create
                your own Admin account — and switch between both anytime.
              </span>
            </p>
          </div>
        </div>

        {/* Right Auth / Registration / Role Choice Panel */}
        <div className="lg:col-span-6 p-7 sm:p-9 lg:p-10 flex flex-col justify-center bg-white">
          {pendingRoleChoice && assignedRoleMeta ? (
            /* STATE B: Already-Assigned Role Detected -> Ask User to Choose */
            <div className="space-y-5">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold uppercase tracking-wider">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Assigned Role Detected
                </span>
                <h2 className="text-2xl font-bold text-slate-900 mt-3">
                  Choose how to continue
                </h2>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                  The account <strong className="text-slate-900">{pendingRoleChoice.email}</strong>{' '}
                  already has an assigned role. You can work with your assigned role or{' '}
                  {pendingRoleChoice.existingProfile?.hasOwnAdminAccount
                    ? 'open your own Admin account'
                    : 'create your own new Admin account'}{' '}
                  (and switch between both anytime inside the portal).
                </p>
              </div>

              {displayError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{displayError}</span>
                </div>
              )}

              {/* Assigned Role Summary Card */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Assigned Role Details
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded border ${assignedRoleMeta.badgeColor}`}
                  >
                    {assignedRoleMeta.label}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                  {pendingRoleChoice.invitation.organizationName && (
                    <div className="flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">
                        Org: <strong>{pendingRoleChoice.invitation.organizationName}</strong>
                      </span>
                    </div>
                  )}
                  <div className="flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>
                      Access:{' '}
                      <strong>
                        {pendingRoleChoice.invitation.accessMode === 'view_only'
                          ? 'View Only'
                          : 'Edit Access'}
                      </strong>
                    </span>
                  </div>
                  {(pendingRoleChoice.invitation.assignedProjectIds?.length || 0) > 0 && (
                    <div className="flex items-center gap-1.5">
                      <FolderKanban className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        Projects:{' '}
                        <strong>{pendingRoleChoice.invitation.assignedProjectIds?.length}</strong>
                      </span>
                    </div>
                  )}
                  {(pendingRoleChoice.invitation.assignedVillages?.length || 0) > 0 && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">
                        Villages:{' '}
                        <strong>
                          {pendingRoleChoice.invitation.assignedVillages.join(', ')}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Option 1: Login with Assigned Role */}
              <button
                type="button"
                disabled={switchingAccountMode}
                onClick={() => void onChooseAssignedRole()}
                className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition flex items-center justify-between shadow-md shadow-blue-600/20"
              >
                <span className="flex items-center gap-2.5">
                  <LogIn className="w-4 h-4" />
                  <span>
                    {switchingAccountMode
                      ? 'Opening workspace...'
                      : `Login with Assigned Role (${assignedRoleMeta.label})`}
                  </span>
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {/* Option 2: Create / Continue Own Admin Account */}
              {showOwnAccountSetup && (
                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-3">
                  <div className="text-xs font-bold text-emerald-900">
                    Complete Your Own Admin Account Details
                  </div>
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        value={ownFullName}
                        onChange={(e) => setOwnFullName(e.target.value)}
                        placeholder="Enter your full name"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Mobile No. *
                      </label>
                      <input
                        type="tel"
                        value={ownMobileNo}
                        onChange={(e) => setOwnMobileNo(e.target.value)}
                        placeholder="Enter 10-digit mobile number"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        State *
                      </label>
                      <input
                        type="text"
                        list="indian-states-datalist"
                        value={ownStateName}
                        onChange={(e) => setOwnStateName(e.target.value)}
                        placeholder="Select or enter your state"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={switchingAccountMode}
                onClick={() => void handleOwnAccountAction()}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition flex items-center justify-between shadow-sm"
              >
                <span className="flex items-center gap-2.5">
                  <UserPlus className="w-4 h-4" />
                  <span>
                    {pendingRoleChoice.existingProfile?.hasOwnAdminAccount
                      ? 'Continue with Own Account (Admin · Full Access)'
                      : showOwnAccountSetup
                        ? 'Confirm & Create Own Admin Account (Full Access)'
                        : 'Create New Own Account (Admin · Full Access)'}
                  </span>
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {onSignOut && (
                <button
                  type="button"
                  disabled={switchingAccountMode}
                  onClick={() => {
                    setShowOwnAccountSetup(false);
                    void onSignOut();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition flex items-center justify-center gap-2"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out &amp; Use Another Email
                </button>
              )}
            </div>
          ) : isSignedInButBlocked && onSignOut ? (
            /* STATE A: Signed In But Blocked / Suspended */
            <div className="space-y-6">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-50 text-rose-700 text-[11px] font-bold uppercase tracking-wider">
                  <Lock className="w-3 h-3" />
                  Access Restricted
                </span>
                <h2 className="text-2xl font-bold text-slate-900 mt-3">Access Restricted</h2>
                <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                  Signed in as <strong>{userEmail || 'unknown account'}</strong>. Your account
                  cannot access the portal right now.
                </p>
              </div>

              {displayError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{displayError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => void onSignOut()}
                className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition flex items-center justify-center gap-2 shadow-sm"
              >
                <LogOut className="w-4 h-4" />
                Sign Out &amp; Switch Account
              </button>
            </div>
          ) : (
            /* STATE C: Sign In / New User Registration Tabs */
            <div>
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200 mb-6">
                <button
                  type="button"
                  onClick={() => switchTab('signin')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    authTab === 'signin'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('register')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    authTab === 'register'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  New User Registration
                </button>
              </div>

              {displayError && (
                <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{displayError}</span>
                </div>
              )}

              {authTab === 'signin' ? (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900">Sign in to continue</h2>
                    <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                      Sign in with your Email ID &amp; Password or Google account. If your email
                      already has an assigned role, you can choose between your assigned role and
                      your own Admin account.
                    </p>
                  </div>

                  <form onSubmit={handleEmailSignInSubmit} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Email ID
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          autoComplete="email"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          placeholder="Enter your email address"
                          required
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showLoginPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Enter your password"
                          required
                          className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword((prev) => !prev)}
                          aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          {showLoginPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition flex items-center justify-center gap-2 shadow-md shadow-blue-600/20"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
                    </button>
                  </form>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-slate-200" />
                    <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      or
                    </span>
                    <div className="flex-grow border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleClick}
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition flex items-center justify-center gap-2 shadow-sm"
                  >
                    <ShieldCheck className="w-4 h-4 text-blue-400" />
                    <span>{submitting ? 'Verifying account...' : 'Continue with Google'}</span>
                  </button>

                  <div className="pt-4 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
                    <span>New to the portal?</span>
                    <button
                      type="button"
                      onClick={() => switchTab('register')}
                      className="font-bold text-blue-600 hover:text-blue-700"
                    >
                      Create New Account →
                    </button>
                  </div>
                </div>
              ) : (
                /* New User Registration Form */
                <div className="space-y-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">New User Registration</h2>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      Register your own account for <strong>Full Access (Admin Role)</strong>. If
                      your email already has an assigned role, you will be asked to choose between
                      your assigned role or creating your own account.
                    </p>
                  </div>

                  <form onSubmit={handleRegisterSubmit} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Full Name *
                        </label>
                        <div className="relative">
                          <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            autoComplete="name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Enter full name"
                            required
                            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Mobile No. *
                        </label>
                        <div className="relative">
                          <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="tel"
                            autoComplete="tel"
                            value={mobileNo}
                            onChange={(e) => setMobileNo(e.target.value)}
                            placeholder="10-digit mobile number"
                            required
                            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Email ID *
                        </label>
                        <div className="relative">
                          <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="email"
                            autoComplete="email"
                            value={regEmail}
                            onChange={(e) => setRegEmail(e.target.value)}
                            placeholder="you@example.com"
                            required
                            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          State *
                        </label>
                        <div className="relative">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            list="indian-states-datalist"
                            value={stateName}
                            onChange={(e) => setStateName(e.target.value)}
                            placeholder="Select or type state"
                            required
                            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Create Password *
                        </label>
                        <div className="relative">
                          <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type={showRegPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={regPassword}
                            onChange={(e) => setRegPassword(e.target.value)}
                            placeholder="Min. 6 characters"
                            minLength={6}
                            required
                            className="w-full pl-8 pr-9 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegPassword((prev) => !prev)}
                            aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            {showRegPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Confirm Password *
                        </label>
                        <div className="relative">
                          <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type={showConfirmPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Re-enter password"
                            minLength={6}
                            required
                            className="w-full pl-8 pr-9 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPassword((prev) => !prev)}
                            aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          >
                            {showConfirmPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        New accounts are created with <strong>Admin (Full Access)</strong>{' '}
                        permissions.
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold transition flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>
                        {submitting ? 'Creating account...' : 'Register New User Account'}
                      </span>
                    </button>
                  </form>

                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
                    <span>Already have an account?</span>
                    <button
                      type="button"
                      onClick={() => switchTab('signin')}
                      className="font-bold text-blue-600 hover:text-blue-700"
                    >
                      ← Back to Sign In
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Shared datalist for State autocomplete without pre-filling any default */}
      <datalist id="indian-states-datalist">
        {INDIAN_STATES_AND_UTS.map((st) => (
          <option key={st} value={st} />
        ))}
      </datalist>
    </div>
  );
}
