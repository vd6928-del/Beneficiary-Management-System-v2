/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  emailToDocId,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
  toIsoString,
} from './index';
import {
  addFirestoreDocument,
  deleteFirestoreDocument,
  fetchFirestoreDocuments,
} from '../services/firestoreService';
import {
  getEffectiveAssignedOrgIds,
  hasOverlappingOrgScope,
  isValidAccessMode,
  isValidSecurityRole,
  sanitizeWorkAssignmentRows,
  type AccessMode,
  type SecurityRole,
  type TeamWorkAssignmentRow,
} from '../lib/roles';
import { type AuditLogEntry, type RoleInvitation, type UserProfile } from '../types';

export const APP_OWNER_EMAIL = (
  import.meta.env.VITE_APP_OWNER_EMAIL || 'vd6928@gmail.com'
)
  .trim()
  .toLowerCase();

const INITIAL_ADMIN_EMAIL = APP_OWNER_EMAIL;

export type DbUser = UserProfile;

export function resolveTenantAdminUid(
  user:
    | { uid?: string | null; ownerAdminUid?: string | null }
    | null
    | undefined
): string {
  if (!user) return '';
  if (typeof user.ownerAdminUid === 'string' && user.ownerAdminUid.trim()) {
    return sanitizeDocId(user.ownerAdminUid.trim());
  }
  if (typeof user.uid === 'string' && user.uid.trim()) {
    return sanitizeDocId(user.uid.trim());
  }
  return '';
}

export function isAppOwnerUser(
  user:
    | { email?: string | null; role?: SecurityRole | string | null; isActive?: boolean }
    | null
    | undefined
): boolean {
  if (!user || !user.email) return false;
  if (user.isActive === false) return false;
  return (
    user.role === 'admin' && user.email.trim().toLowerCase() === APP_OWNER_EMAIL
  );
}

export function sanitizeVillages(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().slice(0, 120);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 50) break;
  }
  return out;
}

export function sanitizeProjectIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().slice(0, 128);
    if (!clean || !/^[a-zA-Z0-9_-]+$/.test(clean)) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 30) break;
  }
  return out;
}

export function sanitizeOrganizationIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().slice(0, 128);
    if (!clean || !/^[a-zA-Z0-9_-]+$/.test(clean)) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 30) break;
  }
  return out;
}

export function sanitizeAccessMode(input: unknown): AccessMode {
  return isValidAccessMode(input) ? input : 'edit';
}

export function sanitizeFormsList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().slice(0, 80);
    if (!clean || !/^[a-zA-Z0-9_:-]+$/.test(clean)) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 40) break;
  }
  return out;
}

export function sanitizeThemesList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().slice(0, 120);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 40) break;
  }
  return out;
}

function serializeUser(id: string, data: Record<string, any>): DbUser {
  const safeRole: SecurityRole = isValidSecurityRole(data.role)
    ? data.role
    : 'admin';
  const rawMode = data.activeAccountMode;
  const legacyOrgId =
    typeof data.organizationId === 'string' && data.organizationId.trim()
      ? data.organizationId.trim()
      : null;
  const assignedOrganizationIds =
    safeRole === 'admin'
      ? []
      : sanitizeOrganizationIds([
          ...(Array.isArray(data.assignedOrganizationIds) ? data.assignedOrganizationIds : []),
          ...(legacyOrgId ? [legacyOrgId] : []),
        ]);
  const primaryOrgId =
    safeRole === 'admin' ? null : legacyOrgId || assignedOrganizationIds[0] || null;
  const activeAccountMode: 'own_admin' | 'assigned_role' =
    rawMode === 'own_admin' || rawMode === 'assigned_role'
      ? rawMode
      : safeRole === 'admin' && !primaryOrgId
        ? 'own_admin'
        : 'assigned_role';
  const hasOwnAdminAccount =
    typeof data.hasOwnAdminAccount === 'boolean'
      ? data.hasOwnAdminAccount
      : safeRole === 'admin' && activeAccountMode === 'own_admin';
  return {
    id,
    uid: String(data.uid || id),
    email: String(data.email || ''),
    displayName: String(data.displayName || ''),
    mobileNo: typeof data.mobileNo === 'string' ? data.mobileNo : '',
    photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : null,
    role: safeRole,
    accessMode: safeRole === 'admin' ? 'edit' : sanitizeAccessMode(data.accessMode),
    assignedForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.assignedForms)
          ? sanitizeFormsList(data.assignedForms)
          : [],
    assignedThemes:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.assignedThemes)
          ? sanitizeThemesList(data.assignedThemes)
          : [],
    viewForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.viewForms)
          ? sanitizeFormsList(data.viewForms)
          : [],
    editForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.editForms)
          ? sanitizeFormsList(data.editForms)
          : [],
    hiddenForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.hiddenForms)
          ? sanitizeFormsList(data.hiddenForms)
          : [],
    canCreateTempForms:
      safeRole === 'team_member' ? Boolean(data.canCreateTempForms) : false,
    canCreateFieldWorkers:
      safeRole === 'team_member' ? Boolean(data.canCreateFieldWorkers) : false,
    canAssignVillagesToFieldWorkers:
      safeRole === 'team_member'
        ? Boolean(data.canAssignVillagesToFieldWorkers)
        : false,
    workAssignmentRows:
      safeRole === 'team_member' && Array.isArray(data.workAssignmentRows)
        ? sanitizeWorkAssignmentRows(data.workAssignmentRows)
        : [],
    organizationId: primaryOrgId,
    organizationName:
      primaryOrgId && typeof data.organizationName === 'string' && data.organizationName.trim()
        ? data.organizationName.trim()
        : null,
    assignedOrganizationIds,
    assignedProjectIds: Array.isArray(data.assignedProjectIds)
      ? sanitizeProjectIds(data.assignedProjectIds)
      : [],
    stateName: typeof data.stateName === 'string' ? data.stateName : '',
    districtName: typeof data.districtName === 'string' ? data.districtName : '',
    assignedVillages: Array.isArray(data.assignedVillages)
      ? sanitizeVillages(data.assignedVillages)
      : [],
    hasOwnAdminAccount,
    activeAccountMode,
    ownerAdminUid:
      typeof data.ownerAdminUid === 'string' && data.ownerAdminUid.trim()
        ? data.ownerAdminUid.trim()
        : safeRole === 'admin' && activeAccountMode === 'own_admin'
          ? String(data.uid || id)
          : undefined,
    isActive: data.isActive !== false,
    lastLoginAt: toIsoString(data.lastLoginAt),
    createdAt: toIsoString(data.createdAt),
  };
}

function serializeInvitation(id: string, data: Record<string, any>): RoleInvitation {
  const safeRole: SecurityRole = isValidSecurityRole(data.role)
    ? data.role
    : 'field_worker';
  return {
    id,
    email: String(data.email || ''),
    displayName: String(data.displayName || ''),
    role: safeRole,
    accessMode: safeRole === 'admin' ? 'edit' : sanitizeAccessMode(data.accessMode),
    assignedForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.assignedForms)
          ? sanitizeFormsList(data.assignedForms)
          : [],
    assignedThemes:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.assignedThemes)
          ? sanitizeThemesList(data.assignedThemes)
          : [],
    viewForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.viewForms)
          ? sanitizeFormsList(data.viewForms)
          : [],
    editForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.editForms)
          ? sanitizeFormsList(data.editForms)
          : [],
    hiddenForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(data.hiddenForms)
          ? sanitizeFormsList(data.hiddenForms)
          : [],
    canCreateTempForms:
      safeRole === 'team_member' ? Boolean(data.canCreateTempForms) : false,
    canCreateFieldWorkers:
      safeRole === 'team_member' ? Boolean(data.canCreateFieldWorkers) : false,
    canAssignVillagesToFieldWorkers:
      safeRole === 'team_member'
        ? Boolean(data.canAssignVillagesToFieldWorkers)
        : false,
    workAssignmentRows:
      safeRole === 'team_member' && Array.isArray(data.workAssignmentRows)
        ? sanitizeWorkAssignmentRows(data.workAssignmentRows)
        : [],
    organizationId:
      safeRole === 'admin'
        ? null
        : typeof data.organizationId === 'string' && data.organizationId.trim()
          ? data.organizationId.trim()
          : Array.isArray(data.assignedOrganizationIds) && data.assignedOrganizationIds[0]
            ? String(data.assignedOrganizationIds[0]).trim()
            : null,
    organizationName:
      safeRole === 'admin'
        ? null
        : typeof data.organizationName === 'string' && data.organizationName.trim()
          ? data.organizationName.trim()
          : null,
    assignedOrganizationIds:
      safeRole === 'admin'
        ? []
        : sanitizeOrganizationIds([
            ...(Array.isArray(data.assignedOrganizationIds) ? data.assignedOrganizationIds : []),
            ...(typeof data.organizationId === 'string' && data.organizationId.trim()
              ? [data.organizationId.trim()]
              : []),
          ]),
    assignedProjectIds: Array.isArray(data.assignedProjectIds)
      ? sanitizeProjectIds(data.assignedProjectIds)
      : [],
    stateName: String(data.stateName || 'Madhya Pradesh'),
    districtName: String(data.districtName || 'Mandla'),
    assignedVillages: Array.isArray(data.assignedVillages)
      ? sanitizeVillages(data.assignedVillages)
      : [],
    invitedByUid: String(data.invitedByUid || ''),
    ownerAdminUid:
      typeof data.ownerAdminUid === 'string' && data.ownerAdminUid.trim()
        ? data.ownerAdminUid.trim()
        : String(data.invitedByUid || ''),
    createdAt: toIsoString(data.createdAt),
  };
}

export async function getUserProfileByUid(uidInput: string): Promise<DbUser | null> {
  const uid = sanitizeDocId(uidInput);
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;
    return serializeUser(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }
}

export async function getRoleInvitationForEmail(
  email: string
): Promise<RoleInvitation | null> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return null;
  const emailKey = emailToDocId(normalizedEmail);
  const invRef = doc(db, 'role_invitations', emailKey);
  try {
    const invSnap = await getDoc(invRef);
    if (!invSnap.exists()) return null;
    const invData = invSnap.data();
    if (String(invData.email || '').trim().toLowerCase() !== normalizedEmail) {
      return null;
    }
    return serializeInvitation(invSnap.id, invData);
  } catch {
    return null;
  }
}

export async function touchUserLogin(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
}): Promise<DbUser | null> {
  const uid = sanitizeDocId(params.uid);
  const normalizedEmail = params.email.trim().toLowerCase();
  const fallbackName = (params.displayName || normalizedEmail.split('@')[0] || 'User')
    .trim()
    .slice(0, 160);
  const photoUrl = params.photoUrl ? String(params.photoUrl).slice(0, 500) : null;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;
    const existingData = snap.data();
    if (existingData.isActive === false) {
      return serializeUser(snap.id, existingData);
    }
    const loginUpdate: Record<string, unknown> = {
      email: normalizedEmail,
      displayName: existingData.displayName || fallbackName,
      photoUrl: photoUrl ?? existingData.photoUrl ?? null,
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (!existingData.ownerAdminUid) {
      if (existingData.role === 'admin' && existingData.activeAccountMode !== 'assigned_role') {
        loginUpdate.ownerAdminUid = uid;
      } else {
        const inv = await getRoleInvitationForEmail(normalizedEmail);
        if (inv) {
          const derivedOwner = inv.ownerAdminUid || inv.invitedByUid;
          if (derivedOwner) {
            loginUpdate.ownerAdminUid = sanitizeDocId(derivedOwner);
          }
        }
      }
    }

    await updateDoc(userRef, loginUpdate);
    const refreshed = await getDoc(userRef);
    return serializeUser(refreshed.id, refreshed.data() || existingData);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createOrActivateOwnAdminAccount(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  mobileNo?: string | null;
  stateName?: string | null;
  photoUrl?: string | null;
}): Promise<DbUser> {
  const uid = sanitizeDocId(params.uid);
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanName = (params.displayName || normalizedEmail.split('@')[0] || 'Admin')
    .trim()
    .slice(0, 160);
  const cleanMobile = (params.mobileNo || '').trim().slice(0, 30);
  const cleanState = (params.stateName || '').trim().slice(0, 120);
  const photoUrl = params.photoUrl ? String(params.photoUrl).slice(0, 500) : null;
  const userRef = doc(db, 'users', uid);

  try {
    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (existingData.isActive === false) {
        return serializeUser(existingSnap.id, existingData);
      }

      const nextDisplayName =
        params.displayName && params.displayName.trim()
          ? cleanName
          : String(existingData.displayName || cleanName).slice(0, 160);
      const nextMobile =
        params.mobileNo && params.mobileNo.trim()
          ? cleanMobile
          : String(existingData.mobileNo || '').slice(0, 30);
      const nextState =
        params.stateName && params.stateName.trim()
          ? cleanState
          : String(existingData.stateName || '').slice(0, 120);

      await updateDoc(userRef, {
        displayName: nextDisplayName,
        mobileNo: nextMobile,
        stateName: nextState,
        districtName: String(existingData.districtName || '').slice(0, 120),
        role: 'admin',
        accessMode: 'edit',
        assignedForms: [],
        assignedThemes: [],
        viewForms: [],
        editForms: [],
        hiddenForms: [],
        canCreateTempForms: false,
        canCreateFieldWorkers: false,
        canAssignVillagesToFieldWorkers: false,
        workAssignmentRows: [],
        organizationId: null,
        organizationName: null,
        assignedOrganizationIds: [],
        assignedProjectIds: [],
        assignedVillages: [],
        hasOwnAdminAccount: true,
        activeAccountMode: 'own_admin',
        ownerAdminUid: uid,
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const refreshed = await getDoc(userRef);
      return serializeUser(refreshed.id, refreshed.data() || existingData);
    }

    await setDoc(userRef, {
      uid,
      email: normalizedEmail,
      displayName: cleanName,
      mobileNo: cleanMobile,
      photoUrl,
      role: 'admin',
      accessMode: 'edit',
      assignedForms: [],
      assignedThemes: [],
      viewForms: [],
      editForms: [],
      hiddenForms: [],
      canCreateTempForms: false,
      canCreateFieldWorkers: false,
      canAssignVillagesToFieldWorkers: false,
      workAssignmentRows: [],
      organizationId: null,
      organizationName: null,
      assignedOrganizationIds: [],
      assignedProjectIds: [],
      stateName: cleanState,
      districtName: '',
      assignedVillages: [],
      hasOwnAdminAccount: true,
      activeAccountMode: 'own_admin',
      ownerAdminUid: uid,
      isActive: true,
      lastLoginAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const createdSnap = await getDoc(userRef);
    return serializeUser(createdSnap.id, createdSnap.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function createOrActivateAssignedRoleAccount(params: {
  uid: string;
  email: string;
  invitation: RoleInvitation;
  displayName?: string | null;
  mobileNo?: string | null;
  stateName?: string | null;
  photoUrl?: string | null;
  preserveOwnAdminFlag?: boolean;
}): Promise<DbUser> {
  const uid = sanitizeDocId(params.uid);
  const normalizedEmail = params.email.trim().toLowerCase();
  const inv = params.invitation;
  const role: SecurityRole = isValidSecurityRole(inv.role) ? inv.role : 'field_worker';
  const accessMode: AccessMode =
    role === 'admin' ? 'edit' : sanitizeAccessMode(inv.accessMode);
  const assignedForms = role === 'admin' ? [] : sanitizeFormsList(inv.assignedForms ?? []);
  const assignedThemes = role === 'admin' ? [] : sanitizeThemesList(inv.assignedThemes ?? []);
  const viewForms = role === 'admin' ? [] : sanitizeFormsList(inv.viewForms ?? []);
  const editForms = role === 'admin' ? [] : sanitizeFormsList(inv.editForms ?? []);
  const hiddenForms = role === 'admin' ? [] : sanitizeFormsList(inv.hiddenForms ?? []);
  const canCreateTempForms = role === 'team_member' ? Boolean(inv.canCreateTempForms) : false;
  const canCreateFieldWorkers =
    role === 'team_member' ? Boolean(inv.canCreateFieldWorkers) : false;
  const canAssignVillagesToFieldWorkers =
    role === 'team_member' ? Boolean(inv.canAssignVillagesToFieldWorkers) : false;
  const workAssignmentRows =
    role === 'team_member' ? sanitizeWorkAssignmentRows(inv.workAssignmentRows ?? []) : [];
  const assignedOrganizationIds =
    role === 'admin'
      ? []
      : sanitizeOrganizationIds([
          ...(inv.assignedOrganizationIds ?? []),
          ...(typeof inv.organizationId === 'string' && inv.organizationId.trim()
            ? [inv.organizationId.trim()]
            : []),
        ]);
  const organizationId =
    role === 'admin'
      ? null
      : typeof inv.organizationId === 'string' && inv.organizationId.trim()
        ? inv.organizationId.trim().slice(0, 128)
        : assignedOrganizationIds[0] ?? null;
  const organizationName =
    organizationId && typeof inv.organizationName === 'string' && inv.organizationName.trim()
      ? inv.organizationName.trim().slice(0, 200)
      : null;
  const assignedProjectIds = sanitizeProjectIds(inv.assignedProjectIds ?? []);
  const assignedVillages = sanitizeVillages(inv.assignedVillages ?? []);
  const resolvedDisplayName = (
    params.displayName?.trim() ||
    inv.displayName?.trim() ||
    normalizedEmail.split('@')[0] ||
    'User'
  ).slice(0, 160);
  const cleanMobile = (params.mobileNo || '').trim().slice(0, 30);
  const resolvedState = (params.stateName?.trim() || inv.stateName || '').slice(0, 120);
  const resolvedDistrict = (inv.districtName || '').slice(0, 120);
  const photoUrl = params.photoUrl ? String(params.photoUrl).slice(0, 500) : null;
  const userRef = doc(db, 'users', uid);

  try {
    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (existingData.isActive === false) {
        return serializeUser(existingSnap.id, existingData);
      }

      const existingHasOwn =
        typeof existingData.hasOwnAdminAccount === 'boolean'
          ? existingData.hasOwnAdminAccount
          : existingData.role === 'admin' && existingData.activeAccountMode !== 'assigned_role';

      const resolvedOwnerAdminUid = sanitizeDocId(
        inv.ownerAdminUid || inv.invitedByUid || uid
      );
      const updatePayload: Record<string, unknown> = {
        displayName: existingData.displayName || resolvedDisplayName,
        mobileNo:
          cleanMobile ||
          (typeof existingData.mobileNo === 'string' ? existingData.mobileNo.slice(0, 30) : ''),
        stateName: resolvedState || String(existingData.stateName || '').slice(0, 120),
        districtName: resolvedDistrict || String(existingData.districtName || '').slice(0, 120),
        role,
        accessMode,
        assignedForms,
        assignedThemes,
        viewForms,
        editForms,
        hiddenForms,
        canCreateTempForms,
        canCreateFieldWorkers,
        canAssignVillagesToFieldWorkers,
        workAssignmentRows,
        organizationId,
        organizationName,
        assignedOrganizationIds,
        assignedProjectIds,
        assignedVillages,
        activeAccountMode: 'assigned_role',
        ownerAdminUid: resolvedOwnerAdminUid,
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (typeof existingData.hasOwnAdminAccount === 'boolean') {
        updatePayload.hasOwnAdminAccount = existingData.hasOwnAdminAccount;
      } else {
        updatePayload.hasOwnAdminAccount = existingHasOwn;
      }

      await updateDoc(userRef, updatePayload);
      const refreshed = await getDoc(userRef);
      return serializeUser(refreshed.id, refreshed.data() || existingData);
    }

    const resolvedOwnerAdminUid = sanitizeDocId(
      inv.ownerAdminUid || inv.invitedByUid || uid
    );
    await setDoc(userRef, {
      uid,
      email: normalizedEmail,
      displayName: resolvedDisplayName,
      mobileNo: cleanMobile,
      photoUrl,
      role,
      accessMode,
      assignedForms,
      assignedThemes,
      viewForms,
      editForms,
      hiddenForms,
      canCreateTempForms,
      canCreateFieldWorkers,
      canAssignVillagesToFieldWorkers,
      workAssignmentRows,
      organizationId,
      organizationName,
      assignedOrganizationIds,
      assignedProjectIds,
      stateName: resolvedState,
      districtName: resolvedDistrict,
      assignedVillages,
      hasOwnAdminAccount: Boolean(params.preserveOwnAdminFlag),
      activeAccountMode: 'assigned_role',
      ownerAdminUid: resolvedOwnerAdminUid,
      isActive: true,
      lastLoginAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const createdSnap = await getDoc(userRef);
    return serializeUser(createdSnap.id, createdSnap.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
}): Promise<DbUser> {
  const existing = await touchUserLogin(params);
  if (existing) {
    return existing;
  }

  const invitation = await getRoleInvitationForEmail(params.email);
  if (invitation && params.email.trim().toLowerCase() !== INITIAL_ADMIN_EMAIL) {
    return createOrActivateAssignedRoleAccount({
      uid: params.uid,
      email: params.email,
      invitation,
      displayName: params.displayName,
      photoUrl: params.photoUrl,
      preserveOwnAdminFlag: false,
    });
  }

  return createOrActivateOwnAdminAccount({
    uid: params.uid,
    email: params.email,
    displayName: params.displayName,
    photoUrl: params.photoUrl,
  });
}

export async function listUsersForTenant(ownerAdminUid: string): Promise<DbUser[]> {
  const tenantUid = sanitizeDocId(ownerAdminUid);
  const docs = await fetchFirestoreDocuments('users', {
    filters: [{ field: 'ownerAdminUid', op: '==', value: tenantUid }],
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  return docs.map((d) => serializeUser(d.id, d.data));
}

export async function listUsersForActor(actor: DbUser): Promise<DbUser[]> {
  const tenantUid = resolveTenantAdminUid(actor);
  const actorOrgIds = getEffectiveAssignedOrgIds(actor);
  const actorProjectIds = actor.assignedProjectIds || [];

  if (
    actor.role === 'team_member' &&
    (actor.canCreateFieldWorkers || actor.canAssignVillagesToFieldWorkers)
  ) {
    const docs = await fetchFirestoreDocuments('users', {
      filters: [
        { field: 'ownerAdminUid', op: '==', value: tenantUid },
        { field: 'role', op: '==', value: 'field_worker' },
      ],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    });
    return docs
      .map((d) => serializeUser(d.id, d.data))
      .filter((u) => {
        if (u.role !== 'field_worker') return false;
        if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(u))) return false;
        if (actorProjectIds.length > 0 && u.assignedProjectIds && u.assignedProjectIds.length > 0) {
          return u.assignedProjectIds.some((pid) => actorProjectIds.includes(pid));
        }
        return true;
      });
  }

  if (
    actor.role !== 'admin' &&
    actor.role !== 'state_incharge' &&
    actor.role !== 'project_manager'
  ) {
    return [actor];
  }

  const all = await listUsersForTenant(tenantUid);
  const hasSelf = all.some((u) => u.uid === actor.uid);
  const tenantUsers = hasSelf ? all : [actor, ...all];

  if (actor.role === 'admin') return tenantUsers;

  if (actor.role === 'state_incharge') {
    if (actorOrgIds.length === 0) return tenantUsers;
    return tenantUsers.filter((u) =>
      hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(u))
    );
  }

  return tenantUsers.filter((u) => {
    if (u.role !== 'team_member' && u.role !== 'field_worker') return false;
    if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(u))) return false;
    if (actorProjectIds.length > 0 && u.assignedProjectIds && u.assignedProjectIds.length > 0) {
      return u.assignedProjectIds.some((pid) => actorProjectIds.includes(pid));
    }
    return true;
  });
}

export async function listRoleInvitations(ownerAdminUid: string): Promise<RoleInvitation[]> {
  const tenantUid = sanitizeDocId(ownerAdminUid);
  const docs = await fetchFirestoreDocuments('role_invitations', {
    filters: [{ field: 'ownerAdminUid', op: '==', value: tenantUid }],
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  return docs.map((d) => serializeInvitation(d.id, d.data));
}

export async function listInvitationsForActor(actor: DbUser): Promise<RoleInvitation[]> {
  const tenantUid = resolveTenantAdminUid(actor);
  if (actor.role === 'admin') {
    return listRoleInvitations(tenantUid);
  }
  const actorOrgIds = getEffectiveAssignedOrgIds(actor);
  const actorProjectIds = actor.assignedProjectIds || [];

  if (actor.role === 'state_incharge') {
    const all = await listRoleInvitations(tenantUid);
    return all.filter(
      (inv) =>
        inv.role !== 'admin' &&
        hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(inv))
    );
  }

  if (actor.role === 'project_manager') {
    const docs = await fetchFirestoreDocuments('role_invitations', {
      filters: [
        { field: 'ownerAdminUid', op: '==', value: tenantUid },
        { field: 'role', op: 'in', value: ['team_member', 'field_worker'] },
      ],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    });
    const list = docs.map((d) => serializeInvitation(d.id, d.data));
    return list.filter((inv) => {
      if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(inv))) return false;
      if (
        actorProjectIds.length > 0 &&
        inv.assignedProjectIds &&
        inv.assignedProjectIds.length > 0
      ) {
        return inv.assignedProjectIds.some((pid) => actorProjectIds.includes(pid));
      }
      return true;
    });
  }

  if (
    actor.role === 'team_member' &&
    (actor.canCreateFieldWorkers || actor.canAssignVillagesToFieldWorkers)
  ) {
    const docs = await fetchFirestoreDocuments('role_invitations', {
      filters: [
        { field: 'ownerAdminUid', op: '==', value: tenantUid },
        { field: 'role', op: '==', value: 'field_worker' },
      ],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    });
    const list = docs.map((d) => serializeInvitation(d.id, d.data));
    return list.filter((inv) => {
      if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(inv))) return false;
      if (
        actorProjectIds.length > 0 &&
        inv.assignedProjectIds &&
        inv.assignedProjectIds.length > 0
      ) {
        return inv.assignedProjectIds.some((pid) => actorProjectIds.includes(pid));
      }
      return true;
    });
  }

  return [];
}

async function findTenantUserByEmail(
  ownerAdminUid: string,
  normalizedEmail: string
): Promise<DbUser | null> {
  const tenantUid = sanitizeDocId(ownerAdminUid);
  try {
    const q = query(
      collection(db, 'users'),
      where('ownerAdminUid', '==', tenantUid),
      where('email', '==', normalizedEmail),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return serializeUser(d.id, d.data());
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      const fwQuery = query(
        collection(db, 'users'),
        where('ownerAdminUid', '==', tenantUid),
        where('role', '==', 'field_worker'),
        where('email', '==', normalizedEmail),
        limit(1)
      );
      const snap = await getDocs(fwQuery);
      if (snap.empty) return null;
      const d = snap.docs[0];
      return serializeUser(d.id, d.data());
    }
    throw err;
  }
}

export async function inviteOrUpdateUserRole(params: {
  email: string;
  displayName: string;
  role: SecurityRole;
  accessMode?: AccessMode;
  assignedForms?: string[];
  assignedThemes?: string[];
  viewForms?: string[];
  editForms?: string[];
  hiddenForms?: string[];
  canCreateTempForms?: boolean;
  canCreateFieldWorkers?: boolean;
  canAssignVillagesToFieldWorkers?: boolean;
  workAssignmentRows?: TeamWorkAssignmentRow[];
  organizationId?: string | null;
  organizationName?: string | null;
  assignedOrganizationIds?: string[];
  assignedProjectIds?: string[];
  stateName: string;
  districtName: string;
  assignedVillages: string[];
  invitedByUid: string;
  ownerAdminUid?: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const tenantUid = sanitizeDocId(params.ownerAdminUid || params.invitedByUid);
  const cleanVillages =
    params.role === 'field_worker' || params.role === 'team_member'
      ? sanitizeVillages(params.assignedVillages)
      : [];
  const cleanOrgIds =
    params.role === 'admin'
      ? []
      : sanitizeOrganizationIds([
          ...(params.assignedOrganizationIds ?? []),
          ...(params.organizationId && params.organizationId.trim()
            ? [params.organizationId.trim()]
            : []),
        ]);
  const cleanOrgId =
    params.role === 'admin'
      ? null
      : cleanOrgIds[0] ?? null;
  const cleanOrgName =
    cleanOrgId && params.organizationName && params.organizationName.trim()
      ? params.organizationName.trim().slice(0, 200)
      : null;
  const cleanProjectIds =
    params.role === 'admin'
      ? []
      : sanitizeProjectIds(params.assignedProjectIds ?? []);
  const cleanAccessMode: AccessMode =
    params.role === 'admin' ? 'edit' : sanitizeAccessMode(params.accessMode);
  const cleanForms =
    params.role === 'admin' ? [] : sanitizeFormsList(params.assignedForms ?? []);
  const cleanThemes =
    params.role === 'admin' ? [] : sanitizeThemesList(params.assignedThemes ?? []);
  const cleanViewForms =
    params.role === 'admin' ? [] : sanitizeFormsList(params.viewForms ?? []);
  const cleanEditForms =
    params.role === 'admin' ? [] : sanitizeFormsList(params.editForms ?? []);
  const cleanHiddenForms =
    params.role === 'admin' ? [] : sanitizeFormsList(params.hiddenForms ?? []);
  const cleanCanCreateTempForms =
    params.role === 'team_member' ? Boolean(params.canCreateTempForms) : false;
  const cleanCanCreateFieldWorkers =
    params.role === 'team_member' ? Boolean(params.canCreateFieldWorkers) : false;
  const cleanCanAssignVillagesToFieldWorkers =
    params.role === 'team_member'
      ? Boolean(params.canAssignVillagesToFieldWorkers)
      : false;
  const cleanWorkAssignmentRows =
    params.role === 'team_member'
      ? sanitizeWorkAssignmentRows(params.workAssignmentRows ?? [])
      : [];

  try {
    const existingUser = await findTenantUserByEmail(tenantUid, normalizedEmail);

    const emailKey = emailToDocId(normalizedEmail);
    const invRef = doc(db, 'role_invitations', emailKey);
    let invExists = false;
    try {
      const invSnap = await getDoc(invRef);
      invExists = invSnap.exists();
    } catch (invErr: any) {
      if (invErr?.code === 'permission-denied') {
        throw new Error(
          'This email address already has an active role assignment under another Administrator workspace.'
        );
      }
      throw invErr;
    }

    const invCommon = {
      displayName: params.displayName.trim().slice(0, 160),
      role: params.role,
      accessMode: cleanAccessMode,
      assignedForms: cleanForms,
      assignedThemes: cleanThemes,
      viewForms: cleanViewForms,
      editForms: cleanEditForms,
      hiddenForms: cleanHiddenForms,
      canCreateTempForms: cleanCanCreateTempForms,
      canCreateFieldWorkers: cleanCanCreateFieldWorkers,
      canAssignVillagesToFieldWorkers: cleanCanAssignVillagesToFieldWorkers,
      workAssignmentRows: cleanWorkAssignmentRows,
      organizationId: cleanOrgId,
      organizationName: cleanOrgName,
      assignedOrganizationIds: cleanOrgIds,
      assignedProjectIds: cleanProjectIds,
      stateName: (params.stateName.trim() || '').slice(0, 120),
      districtName: (params.districtName.trim() || '').slice(0, 120),
      assignedVillages: cleanVillages,
      invitedByUid: sanitizeDocId(params.invitedByUid),
      ownerAdminUid: tenantUid,
      updatedAt: serverTimestamp(),
    };

    if (invExists) {
      await updateDoc(invRef, invCommon);
    } else {
      await setDoc(invRef, {
        email: normalizedEmail,
        ...invCommon,
        createdAt: serverTimestamp(),
      });
    }

    if (existingUser) {
      const current = existingUser;

      if (current.role === 'admin' && current.hasOwnAdminAccount && params.role !== 'admin') {
        const saved = await getDoc(invRef);
        return {
          kind: 'invitation_saved' as const,
          invitation: serializeInvitation(saved.id, saved.data() || {}),
        };
      }

      if (current.role === 'admin' && current.isActive && params.role !== 'admin') {
        const all = await listUsersForTenant(tenantUid);
        const otherActiveAdmins = all.filter(
          (u) => u.id !== current.id && u.role === 'admin' && u.isActive
        );
        if (otherActiveAdmins.length === 0) {
          throw new Error('LAST_ADMIN_GUARD');
        }
      }

      const targetRef = doc(db, 'users', current.id);
      const updatePayload: Record<string, unknown> = {
        displayName: (params.displayName.trim() || current.displayName).slice(0, 160),
        accessMode: cleanAccessMode,
        assignedForms: cleanForms,
        assignedThemes: cleanThemes,
        viewForms: cleanViewForms,
        editForms: cleanEditForms,
        hiddenForms: cleanHiddenForms,
        canCreateTempForms: cleanCanCreateTempForms,
        canCreateFieldWorkers: cleanCanCreateFieldWorkers,
        canAssignVillagesToFieldWorkers: cleanCanAssignVillagesToFieldWorkers,
        workAssignmentRows: cleanWorkAssignmentRows,
        organizationId: cleanOrgId,
        organizationName: cleanOrgName,
        assignedOrganizationIds: cleanOrgIds,
        assignedProjectIds: cleanProjectIds,
        stateName: (params.stateName.trim() || current.stateName || '').slice(0, 120),
        districtName: (params.districtName.trim() || current.districtName || '').slice(0, 120),
        assignedVillages: cleanVillages,
        activeAccountMode: 'assigned_role',
        ownerAdminUid: tenantUid,
        isActive: true,
        updatedAt: serverTimestamp(),
      };
      if (params.role !== current.role) {
        updatePayload.role = params.role;
      }

      await updateDoc(targetRef, updatePayload);

      const refreshed = await getDoc(targetRef);
      return {
        kind: 'user_updated' as const,
        user: serializeUser(refreshed.id, refreshed.data() || {}),
      };
    }

    const saved = await getDoc(invRef);
    return {
      kind: 'invitation_saved' as const,
      invitation: serializeInvitation(saved.id, saved.data() || {}),
    };
  } catch (error: any) {
    if (
      error?.message === 'LAST_ADMIN_GUARD' ||
      String(error?.message || '').includes('another Administrator workspace')
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'role_invitations');
  }
}

export async function deleteRoleInvitationById(id: string): Promise<boolean> {
  return deleteFirestoreDocument('role_invitations', id);
}

export async function updateUserSecurityProfile(
  targetUserId: string,
  updates: {
    role?: SecurityRole;
    accessMode?: AccessMode;
    assignedForms?: string[];
    assignedThemes?: string[];
    viewForms?: string[];
    editForms?: string[];
    hiddenForms?: string[];
    canCreateTempForms?: boolean;
    canCreateFieldWorkers?: boolean;
    canAssignVillagesToFieldWorkers?: boolean;
    workAssignmentRows?: TeamWorkAssignmentRow[];
    organizationId?: string | null;
    organizationName?: string | null;
    assignedOrganizationIds?: string[];
    assignedProjectIds?: string[];
    stateName?: string;
    districtName?: string;
    assignedVillages?: string[];
    isActive?: boolean;
    displayName?: string;
    onlyVillagesUpdate?: boolean;
  }
): Promise<DbUser | null> {
  const userRef = doc(db, 'users', targetUserId);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;

    if (updates.onlyVillagesUpdate) {
      const cleanVillages = sanitizeVillages(updates.assignedVillages ?? []);
      await updateDoc(userRef, {
        assignedVillages: cleanVillages,
        updatedAt: serverTimestamp(),
      });
      const refreshed = await getDoc(userRef);
      return serializeUser(refreshed.id, refreshed.data() || {});
    }

    const current = serializeUser(snap.id, snap.data());
    const nextRole = updates.role ?? current.role;
    const nextActive = updates.isActive ?? current.isActive;
    const tenantUid = resolveTenantAdminUid(current);

    if (
      current.role === 'admin' &&
      current.isActive &&
      (nextRole !== 'admin' || !nextActive)
    ) {
      const allUsers = await listUsersForTenant(tenantUid);
      const otherActiveAdmins = allUsers.filter(
        (u) => u.id !== targetUserId && u.role === 'admin' && u.isActive
      );
      if (otherActiveAdmins.length === 0) {
        throw new Error('LAST_ADMIN_GUARD');
      }
    }

    const nextVillages =
      updates.assignedVillages !== undefined
        ? nextRole === 'field_worker' || nextRole === 'team_member'
          ? sanitizeVillages(updates.assignedVillages)
          : []
        : nextRole === 'field_worker' || nextRole === 'team_member'
          ? current.assignedVillages
          : [];

    const nextOrgIds =
      nextRole === 'admin'
        ? []
        : updates.assignedOrganizationIds !== undefined
          ? sanitizeOrganizationIds(updates.assignedOrganizationIds)
          : updates.organizationId !== undefined
            ? updates.organizationId && updates.organizationId.trim()
              ? sanitizeOrganizationIds([updates.organizationId.trim()])
              : []
            : getEffectiveAssignedOrgIds(current);

    const nextOrgId =
      nextRole === 'admin'
        ? null
        : nextOrgIds[0] ?? null;

    const nextOrgName =
      nextOrgId
        ? updates.organizationName !== undefined
          ? updates.organizationName && updates.organizationName.trim()
            ? updates.organizationName.trim().slice(0, 200)
            : null
          : current.organizationName ?? null
        : null;

    const nextProjectIds =
      nextRole === 'admin'
        ? []
        : updates.assignedProjectIds !== undefined
          ? sanitizeProjectIds(updates.assignedProjectIds)
          : current.assignedProjectIds ?? [];

    const nextAccessMode: AccessMode =
      nextRole === 'admin'
        ? 'edit'
        : updates.accessMode !== undefined
          ? sanitizeAccessMode(updates.accessMode)
          : sanitizeAccessMode(current.accessMode);

    const nextForms =
      nextRole === 'admin'
        ? []
        : updates.assignedForms !== undefined
          ? sanitizeFormsList(updates.assignedForms)
          : current.assignedForms ?? [];

    const nextThemes =
      nextRole === 'admin'
        ? []
        : updates.assignedThemes !== undefined
          ? sanitizeThemesList(updates.assignedThemes)
          : current.assignedThemes ?? [];

    const nextViewForms =
      nextRole === 'admin'
        ? []
        : updates.viewForms !== undefined
          ? sanitizeFormsList(updates.viewForms)
          : current.viewForms ?? [];

    const nextEditForms =
      nextRole === 'admin'
        ? []
        : updates.editForms !== undefined
          ? sanitizeFormsList(updates.editForms)
          : current.editForms ?? [];

    const nextHiddenForms =
      nextRole === 'admin'
        ? []
        : updates.hiddenForms !== undefined
          ? sanitizeFormsList(updates.hiddenForms)
          : current.hiddenForms ?? [];

    const nextCanCreateTempForms =
      nextRole === 'team_member'
        ? updates.canCreateTempForms !== undefined
          ? Boolean(updates.canCreateTempForms)
          : Boolean(current.canCreateTempForms)
        : false;

    const nextCanCreateFieldWorkers =
      nextRole === 'team_member'
        ? updates.canCreateFieldWorkers !== undefined
          ? Boolean(updates.canCreateFieldWorkers)
          : Boolean(current.canCreateFieldWorkers)
        : false;

    const nextCanAssignVillagesToFieldWorkers =
      nextRole === 'team_member'
        ? updates.canAssignVillagesToFieldWorkers !== undefined
          ? Boolean(updates.canAssignVillagesToFieldWorkers)
          : Boolean(current.canAssignVillagesToFieldWorkers)
        : false;

    const nextWorkAssignmentRows =
      nextRole === 'team_member'
        ? updates.workAssignmentRows !== undefined
          ? sanitizeWorkAssignmentRows(updates.workAssignmentRows)
          : current.workAssignmentRows ?? []
        : [];

    const updatePayload: Record<string, unknown> = {
      accessMode: nextAccessMode,
      assignedForms: nextForms,
      assignedThemes: nextThemes,
      viewForms: nextViewForms,
      editForms: nextEditForms,
      hiddenForms: nextHiddenForms,
      canCreateTempForms: nextCanCreateTempForms,
      canCreateFieldWorkers: nextCanCreateFieldWorkers,
      canAssignVillagesToFieldWorkers: nextCanAssignVillagesToFieldWorkers,
      workAssignmentRows: nextWorkAssignmentRows,
      organizationId: nextOrgId,
      organizationName: nextOrgName,
      assignedOrganizationIds: nextOrgIds,
      assignedProjectIds: nextProjectIds,
      stateName:
        updates.stateName !== undefined
          ? updates.stateName.trim().slice(0, 120)
          : current.stateName,
      districtName:
        updates.districtName !== undefined
          ? updates.districtName.trim().slice(0, 120)
          : current.districtName,
      assignedVillages: nextVillages,
      ownerAdminUid: tenantUid,
      isActive: nextActive,
      displayName:
        updates.displayName !== undefined
          ? updates.displayName.trim().slice(0, 160)
          : current.displayName,
      updatedAt: serverTimestamp(),
    };
    if (nextRole !== current.role) {
      updatePayload.role = nextRole;
    }

    await updateDoc(userRef, updatePayload);

    const refreshed = await getDoc(userRef);
    return serializeUser(refreshed.id, refreshed.data() || {});
  } catch (error: any) {
    if (error?.message === 'LAST_ADMIN_GUARD') {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUserId}`);
  }
}

/**
 * Merges a project assignment (and optional multi-village, accessMode, forms, themes,
 * and Level 2.1 work assignment permissions) onto an existing user account or
 * pre-authorized role invitation without erasing their other assigned projects.
 */
export async function syncProjectAssignmentToUser(params: {
  email: string;
  displayName: string;
  role: SecurityRole;
  accessMode?: AccessMode;
  assignedForms?: string[];
  assignedThemes?: string[];
  viewForms?: string[];
  editForms?: string[];
  hiddenForms?: string[];
  canCreateTempForms?: boolean;
  canCreateFieldWorkers?: boolean;
  canAssignVillagesToFieldWorkers?: boolean;
  workAssignmentRows?: TeamWorkAssignmentRow[];
  organizationId?: string | null;
  organizationName?: string | null;
  projectId: string;
  assignedVillages?: string[];
  stateName?: string;
  districtName?: string;
  assignedByUid: string;
  ownerAdminUid?: string;
  replaceVillages?: boolean;
  onlyVillagesUpdate?: boolean;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanProjectId = params.projectId.trim();
  const incomingVillages = sanitizeVillages(params.assignedVillages ?? []);
  const tenantUid = sanitizeDocId(params.ownerAdminUid || params.assignedByUid);

  const existingUser = await findTenantUserByEmail(tenantUid, normalizedEmail);

  if (existingUser) {
    const current = existingUser;

    if (params.onlyVillagesUpdate && current.role === 'field_worker') {
      const mergedVillages = params.replaceVillages
        ? incomingVillages
        : sanitizeVillages([...(current.assignedVillages || []), ...incomingVillages]);
      const updated = await updateUserSecurityProfile(current.id, {
        assignedVillages: mergedVillages,
        onlyVillagesUpdate: true,
      });
      return { kind: 'user_updated' as const, user: updated };
    }

    if (!(current.role === 'admin' && current.hasOwnAdminAccount && params.role !== 'admin')) {
      const effectiveRole: SecurityRole =
        current.role === 'admin' || current.role === 'state_incharge'
          ? current.role
          : params.role;

      const mergedProjectIds =
        effectiveRole === 'admin'
          ? []
          : sanitizeProjectIds([...(current.assignedProjectIds || []), cleanProjectId]);

      const mergedVillages =
        effectiveRole === 'field_worker' || effectiveRole === 'team_member'
          ? params.replaceVillages
            ? incomingVillages
            : sanitizeVillages([...(current.assignedVillages || []), ...incomingVillages])
          : [];

      const mergedOrgIds =
        effectiveRole === 'admin'
          ? []
          : sanitizeOrganizationIds([
              ...getEffectiveAssignedOrgIds(current),
              ...(params.organizationId && params.organizationId.trim()
                ? [params.organizationId.trim()]
                : []),
            ]);

      const updated = await updateUserSecurityProfile(current.id, {
        role: effectiveRole,
        accessMode: params.accessMode !== undefined ? params.accessMode : current.accessMode,
        assignedForms:
          params.assignedForms !== undefined ? params.assignedForms : current.assignedForms,
        assignedThemes:
          params.assignedThemes !== undefined ? params.assignedThemes : current.assignedThemes,
        viewForms: params.viewForms !== undefined ? params.viewForms : current.viewForms,
        editForms: params.editForms !== undefined ? params.editForms : current.editForms,
        hiddenForms: params.hiddenForms !== undefined ? params.hiddenForms : current.hiddenForms,
        canCreateTempForms:
          params.canCreateTempForms !== undefined
            ? params.canCreateTempForms
            : current.canCreateTempForms,
        canCreateFieldWorkers:
          params.canCreateFieldWorkers !== undefined
            ? params.canCreateFieldWorkers
            : current.canCreateFieldWorkers,
        canAssignVillagesToFieldWorkers:
          params.canAssignVillagesToFieldWorkers !== undefined
            ? params.canAssignVillagesToFieldWorkers
            : current.canAssignVillagesToFieldWorkers,
        workAssignmentRows:
          params.workAssignmentRows !== undefined
            ? params.workAssignmentRows
            : current.workAssignmentRows,
        displayName: current.displayName || params.displayName,
        organizationId: mergedOrgIds[0] ?? null,
        organizationName:
          mergedOrgIds.length > 1
            ? `${mergedOrgIds.length} Organizations`
            : params.organizationName ?? current.organizationName ?? null,
        assignedOrganizationIds: mergedOrgIds,
        assignedProjectIds: mergedProjectIds,
        assignedVillages: mergedVillages,
        stateName: params.stateName || current.stateName || '',
        districtName: params.districtName || current.districtName || '',
      });
      return { kind: 'user_updated' as const, user: updated };
    }
  }

  const emailKey = emailToDocId(normalizedEmail);
  const invRef = doc(db, 'role_invitations', emailKey);
  let existingInv: RoleInvitation | null = null;
  try {
    const invSnap = await getDoc(invRef);
    if (invSnap.exists()) {
      existingInv = serializeInvitation(invSnap.id, invSnap.data());
    }
  } catch {
    // Invitation may not exist or belong to another tenant
  }

  if (params.onlyVillagesUpdate && existingInv && existingInv.role === 'field_worker') {
    const mergedVillages = params.replaceVillages
      ? incomingVillages
      : sanitizeVillages([...(existingInv.assignedVillages || []), ...incomingVillages]);
    await updateDoc(invRef, {
      assignedVillages: mergedVillages,
      updatedAt: serverTimestamp(),
    });
    const refreshedInv = await getDoc(invRef);
    return {
      kind: 'invitation_saved' as const,
      invitation: serializeInvitation(refreshedInv.id, refreshedInv.data() || {}),
    };
  }

  const mergedProjectIds = sanitizeProjectIds([
    ...(existingInv?.assignedProjectIds || []),
    cleanProjectId,
  ]);
  const mergedVillages =
    params.role === 'field_worker' || params.role === 'team_member'
      ? params.replaceVillages
        ? incomingVillages
        : sanitizeVillages([...(existingInv?.assignedVillages || []), ...incomingVillages])
      : [];

  const mergedOrgIds =
    params.role === 'admin'
      ? []
      : sanitizeOrganizationIds([
          ...getEffectiveAssignedOrgIds(existingInv),
          ...(params.organizationId && params.organizationId.trim()
            ? [params.organizationId.trim()]
            : []),
        ]);

  return inviteOrUpdateUserRole({
    email: normalizedEmail,
    displayName: params.displayName || existingInv?.displayName || normalizedEmail.split('@')[0],
    role: params.role,
    accessMode: params.accessMode ?? existingInv?.accessMode ?? 'edit',
    assignedForms: params.assignedForms ?? existingInv?.assignedForms ?? [],
    assignedThemes: params.assignedThemes ?? existingInv?.assignedThemes ?? [],
    viewForms: params.viewForms ?? existingInv?.viewForms ?? [],
    editForms: params.editForms ?? existingInv?.editForms ?? [],
    hiddenForms: params.hiddenForms ?? existingInv?.hiddenForms ?? [],
    canCreateTempForms: params.canCreateTempForms ?? existingInv?.canCreateTempForms ?? false,
    canCreateFieldWorkers:
      params.canCreateFieldWorkers ?? existingInv?.canCreateFieldWorkers ?? false,
    canAssignVillagesToFieldWorkers:
      params.canAssignVillagesToFieldWorkers ??
      existingInv?.canAssignVillagesToFieldWorkers ??
      false,
    workAssignmentRows: params.workAssignmentRows ?? existingInv?.workAssignmentRows ?? [],
    organizationId: mergedOrgIds[0] ?? null,
    organizationName:
      mergedOrgIds.length > 1
        ? `${mergedOrgIds.length} Organizations`
        : params.organizationName ?? existingInv?.organizationName ?? null,
    assignedOrganizationIds: mergedOrgIds,
    assignedProjectIds: mergedProjectIds,
    stateName: params.stateName || existingInv?.stateName || 'Madhya Pradesh',
    districtName: params.districtName || existingInv?.districtName || 'Mandla',
    assignedVillages: mergedVillages,
    invitedByUid: params.assignedByUid,
    ownerAdminUid: tenantUid,
  });
}

/**
 * Removes a projectId from an existing user's and/or invitation's assignedProjectIds
 * when that member is removed from a project's Team tab in Project Management.
 */
export async function removeProjectFromUserAssignment(params: {
  email: string;
  projectId: string;
  ownerAdminUid: string;
  allowEmptyProjectIds?: boolean;
}): Promise<boolean> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanProjectId = params.projectId.trim();
  const tenantUid = sanitizeDocId(params.ownerAdminUid);
  if (!normalizedEmail || !cleanProjectId) return false;

  let changed = false;
  try {
    const existingUser = await findTenantUserByEmail(tenantUid, normalizedEmail);
    if (
      existingUser &&
      existingUser.role !== 'admin' &&
      Array.isArray(existingUser.assignedProjectIds) &&
      existingUser.assignedProjectIds.includes(cleanProjectId)
    ) {
      const remaining = existingUser.assignedProjectIds.filter(
        (pid) => pid !== cleanProjectId
      );
      if (remaining.length > 0 || params.allowEmptyProjectIds) {
        await updateUserSecurityProfile(existingUser.id, {
          assignedProjectIds: remaining,
        });
        changed = true;
      }
    }
  } catch (err) {
    console.warn('Could not unlink project from user profile:', err);
  }

  try {
    const emailKey = emailToDocId(normalizedEmail);
    const invRef = doc(db, 'role_invitations', emailKey);
    const invSnap = await getDoc(invRef);
    if (invSnap.exists()) {
      const inv = serializeInvitation(invSnap.id, invSnap.data());
      if (
        inv.role !== 'admin' &&
        Array.isArray(inv.assignedProjectIds) &&
        inv.assignedProjectIds.includes(cleanProjectId)
      ) {
        const remaining = inv.assignedProjectIds.filter((pid) => pid !== cleanProjectId);
        if (remaining.length > 0 || params.allowEmptyProjectIds) {
          await updateDoc(invRef, {
            assignedProjectIds: remaining,
            updatedAt: serverTimestamp(),
          });
          changed = true;
        }
      }
    }
  } catch (err) {
    console.warn('Could not unlink project from role invitation:', err);
  }

  return changed;
}

export async function recordAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  actorRole: SecurityRole;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  village?: string | null;
  summary: string;
  ownerAdminUid?: string;
}) {
  try {
    const tenantUid = sanitizeDocId(params.ownerAdminUid || params.actorUid);
    await addFirestoreDocument(
      'audit_logs',
      {
        actorUid: sanitizeDocId(params.actorUid),
        actorEmail: params.actorEmail.trim().toLowerCase().slice(0, 200),
        actorRole: params.actorRole,
        action: params.action.trim().slice(0, 80),
        resourceType: params.resourceType.trim().slice(0, 80),
        resourceId: params.resourceId ? String(params.resourceId).slice(0, 200) : null,
        village: params.village ? String(params.village).slice(0, 120) : null,
        summary: params.summary.trim().slice(0, 500),
        ownerAdminUid: tenantUid,
      },
      { includeUpdatedAt: false }
    );
  } catch (error) {
    // Audit log failure should never crash the primary user workflow
    console.error('Failed to write audit log:', error);
  }
}

export async function listAuditLogs(
  ownerAdminUid: string,
  limitCount = 100
): Promise<AuditLogEntry[]> {
  const tenantUid = sanitizeDocId(ownerAdminUid);
  const docs = await fetchFirestoreDocuments('audit_logs', {
    filters: [{ field: 'ownerAdminUid', op: '==', value: tenantUid }],
    orderByField: 'createdAt',
    orderDirection: 'desc',
    maxResults: limitCount,
  });
  return docs.map(({ id, data: row }) => ({
    id,
    actorUid: String(row.actorUid || ''),
    actorEmail: String(row.actorEmail || ''),
    actorRole: (isValidSecurityRole(row.actorRole)
      ? row.actorRole
      : 'field_worker') as SecurityRole,
    action: String(row.action || ''),
    resourceType: String(row.resourceType || ''),
    resourceId: typeof row.resourceId === 'string' ? row.resourceId : null,
    village: typeof row.village === 'string' ? row.village : null,
    summary: String(row.summary || ''),
    ownerAdminUid: typeof row.ownerAdminUid === 'string' ? row.ownerAdminUid : undefined,
    createdAt: toIsoString(row.createdAt),
  }));
}
