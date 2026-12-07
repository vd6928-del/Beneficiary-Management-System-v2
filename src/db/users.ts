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
  getHighestRoleFromAssignments,
  hasOverlappingOrgScope,
  hasRoleInProfileOrScopes,
  isValidAccessMode,
  isValidSecurityRole,
  sanitizeScopedRoleAssignments,
  sanitizeWorkAssignmentRows,
  type AccessMode,
  type ScopedRoleAssignment,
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
  const scopedRoleAssignments = Array.isArray(data.scopedRoleAssignments)
    ? sanitizeScopedRoleAssignments(data.scopedRoleAssignments)
    : [];
  const hasTeamMemberRole = hasRoleInProfileOrScopes(
    safeRole,
    'team_member',
    scopedRoleAssignments
  );
  const assignedOrganizationIds =
    safeRole === 'admin'
      ? []
      : sanitizeOrganizationIds([
          ...(Array.isArray(data.assignedOrganizationIds) ? data.assignedOrganizationIds : []),
          ...(legacyOrgId ? [legacyOrgId] : []),
          ...scopedRoleAssignments.map((a) => a.organizationId).filter(Boolean),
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
    canCreateTempForms: hasTeamMemberRole ? Boolean(data.canCreateTempForms) : false,
    canCreateFieldWorkers: hasTeamMemberRole ? Boolean(data.canCreateFieldWorkers) : false,
    canAssignVillagesToFieldWorkers: hasTeamMemberRole
      ? Boolean(data.canAssignVillagesToFieldWorkers)
      : false,
    workAssignmentRows:
      hasTeamMemberRole && Array.isArray(data.workAssignmentRows)
        ? sanitizeWorkAssignmentRows(data.workAssignmentRows)
        : [],
    scopedRoleAssignments,
    organizationId: primaryOrgId,
    organizationName:
      primaryOrgId && typeof data.organizationName === 'string' && data.organizationName.trim()
        ? data.organizationName.trim()
        : null,
    assignedOrganizationIds,
    assignedProjectIds: Array.isArray(data.assignedProjectIds)
      ? sanitizeProjectIds([
          ...data.assignedProjectIds,
          ...scopedRoleAssignments.map((a) => a.projectId).filter(Boolean),
        ])
      : sanitizeProjectIds(scopedRoleAssignments.map((a) => a.projectId).filter(Boolean)),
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
  const scopedRoleAssignments = Array.isArray(data.scopedRoleAssignments)
    ? sanitizeScopedRoleAssignments(data.scopedRoleAssignments)
    : [];
  const hasTeamMemberRole = hasRoleInProfileOrScopes(
    safeRole,
    'team_member',
    scopedRoleAssignments
  );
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
    canCreateTempForms: hasTeamMemberRole ? Boolean(data.canCreateTempForms) : false,
    canCreateFieldWorkers: hasTeamMemberRole ? Boolean(data.canCreateFieldWorkers) : false,
    canAssignVillagesToFieldWorkers: hasTeamMemberRole
      ? Boolean(data.canAssignVillagesToFieldWorkers)
      : false,
    workAssignmentRows:
      hasTeamMemberRole && Array.isArray(data.workAssignmentRows)
        ? sanitizeWorkAssignmentRows(data.workAssignmentRows)
        : [],
    scopedRoleAssignments,
    organizationId:
      safeRole === 'admin'
        ? null
        : typeof data.organizationId === 'string' && data.organizationId.trim()
          ? data.organizationId.trim()
          : Array.isArray(data.assignedOrganizationIds) && data.assignedOrganizationIds[0]
            ? String(data.assignedOrganizationIds[0]).trim()
            : scopedRoleAssignments.find((a) => a.organizationId)?.organizationId || null,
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
            ...scopedRoleAssignments.map((a) => a.organizationId).filter(Boolean),
          ]),
    assignedProjectIds: Array.isArray(data.assignedProjectIds)
      ? sanitizeProjectIds([
          ...data.assignedProjectIds,
          ...scopedRoleAssignments.map((a) => a.projectId).filter(Boolean),
        ])
      : sanitizeProjectIds(scopedRoleAssignments.map((a) => a.projectId).filter(Boolean)),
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

export function tenantInvitationDocId(
  ownerAdminUid: string,
  email: string
): string {
  return `${sanitizeDocId(ownerAdminUid)}__${emailToDocId(email)}`;
}

async function resolveTenantInvitationRef(
  tenantUid: string,
  normalizedEmail: string
): Promise<{
  invRef: ReturnType<typeof doc>;
  invExists: boolean;
  existingInv: RoleInvitation | null;
}> {
  const emailKey = emailToDocId(normalizedEmail);
  const scopedRef = doc(db, 'role_invitations', tenantInvitationDocId(tenantUid, normalizedEmail));
  const legacyRef = doc(db, 'role_invitations', emailKey);

  try {
    const scopedSnap = await getDoc(scopedRef);
    if (scopedSnap.exists()) {
      return {
        invRef: scopedRef,
        invExists: true,
        existingInv: serializeInvitation(scopedSnap.id, scopedSnap.data()),
      };
    }
  } catch (err: any) {
    if (err?.code !== 'permission-denied') {
      throw err;
    }
  }

  try {
    const legacySnap = await getDoc(legacyRef);
    if (legacySnap.exists()) {
      return {
        invRef: legacyRef,
        invExists: true,
        existingInv: serializeInvitation(legacySnap.id, legacySnap.data()),
      };
    }
    return { invRef: legacyRef, invExists: false, existingInv: null };
  } catch (invErr: any) {
    if (invErr?.code === 'permission-denied') {
      // Legacy doc belongs to another Administrator workspace (or another restricted scope).
      // Store this workspace's assignment under its isolated tenant-scoped invitation doc ID.
      return { invRef: scopedRef, invExists: false, existingInv: null };
    }
    throw invErr;
  }
}

export async function getRoleInvitationForEmail(
  email: string,
  preferredOwnerAdminUid?: string | null
): Promise<RoleInvitation | null> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return null;
  const emailKey = emailToDocId(normalizedEmail);

  try {
    const q = query(
      collection(db, 'role_invitations'),
      where('email', '==', normalizedEmail),
      limit(10)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const items = snap.docs
        .map((d) => serializeInvitation(d.id, d.data()))
        .filter((inv) => inv.email.trim().toLowerCase() === normalizedEmail);
      if (preferredOwnerAdminUid) {
        const cleanPref = sanitizeDocId(preferredOwnerAdminUid);
        const preferred = items.find(
          (inv) => (inv.ownerAdminUid || inv.invitedByUid) === cleanPref
        );
        if (preferred) return preferred;
      }
      if (items.length > 0) {
        items.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        return items[0];
      }
    }
  } catch {
    // Fall back to direct document lookup
  }

  if (preferredOwnerAdminUid) {
    try {
      const scopedSnap = await getDoc(
        doc(db, 'role_invitations', tenantInvitationDocId(preferredOwnerAdminUid, normalizedEmail))
      );
      if (scopedSnap.exists()) {
        const invData = scopedSnap.data();
        if (String(invData.email || '').trim().toLowerCase() === normalizedEmail) {
          return serializeInvitation(scopedSnap.id, invData);
        }
      }
    } catch {
      // Ignore and try legacy doc
    }
  }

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
        const inv = await getRoleInvitationForEmail(
          normalizedEmail,
          existingData.ownerAdminUid || null
        );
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
        scopedRoleAssignments: [],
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
      scopedRoleAssignments: [],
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
  const scopedRoleAssignments = sanitizeScopedRoleAssignments(inv.scopedRoleAssignments ?? []);
  const hasTeamMemberRole = hasRoleInProfileOrScopes(role, 'team_member', scopedRoleAssignments);
  const canCreateTempForms = hasTeamMemberRole ? Boolean(inv.canCreateTempForms) : false;
  const canCreateFieldWorkers = hasTeamMemberRole ? Boolean(inv.canCreateFieldWorkers) : false;
  const canAssignVillagesToFieldWorkers = hasTeamMemberRole
    ? Boolean(inv.canAssignVillagesToFieldWorkers)
    : false;
  const workAssignmentRows = hasTeamMemberRole
    ? sanitizeWorkAssignmentRows(inv.workAssignmentRows ?? [])
    : [];
  const assignedOrganizationIds =
    role === 'admin'
      ? []
      : sanitizeOrganizationIds([
          ...(inv.assignedOrganizationIds ?? []),
          ...(typeof inv.organizationId === 'string' && inv.organizationId.trim()
            ? [inv.organizationId.trim()]
            : []),
          ...scopedRoleAssignments.map((a) => a.organizationId).filter(Boolean),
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
  const assignedProjectIds = sanitizeProjectIds([
    ...(inv.assignedProjectIds ?? []),
    ...scopedRoleAssignments.map((a) => a.projectId).filter(Boolean),
  ]);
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
        scopedRoleAssignments,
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
      scopedRoleAssignments,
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
  const actorProjectIds = Array.from(
    new Set((actor.assignedProjectIds || []).map((pid) => pid.trim()).filter(Boolean))
  );

  if (actor.role === 'team_member') {
    const canManageFw = Boolean(
      actor.canCreateFieldWorkers || actor.canAssignVillagesToFieldWorkers
    );
    const mergedMap = new Map<string, DbUser>();
    mergedMap.set(actor.id, actor);

    if (actorProjectIds.length > 0) {
      const chunks: string[][] = [];
      for (let i = 0; i < actorProjectIds.length; i += 10) {
        chunks.push(actorProjectIds.slice(i, i + 10));
      }
      const chunkResults = await Promise.all(
        chunks.map((chunk) =>
          fetchFirestoreDocuments('users', {
            filters: [
              { field: 'ownerAdminUid', op: '==', value: tenantUid },
              { field: 'assignedProjectIds', op: 'array-contains-any', value: chunk },
            ],
            orderByField: 'createdAt',
            orderDirection: 'desc',
          })
        )
      );
      for (const docs of chunkResults) {
        for (const d of docs) {
          const u = serializeUser(d.id, d.data);
          if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(u))) continue;
          mergedMap.set(u.id, u);
        }
      }
    }

    if (canManageFw) {
      const fwDocs = await fetchFirestoreDocuments('users', {
        filters: [
          { field: 'ownerAdminUid', op: '==', value: tenantUid },
          { field: 'role', op: '==', value: 'field_worker' },
        ],
        orderByField: 'createdAt',
        orderDirection: 'desc',
      });
      for (const d of fwDocs) {
        const u = serializeUser(d.id, d.data);
        if (u.role !== 'field_worker') continue;
        if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(u))) continue;
        if (actorProjectIds.length > 0 && u.assignedProjectIds && u.assignedProjectIds.length > 0) {
          if (!u.assignedProjectIds.some((pid) => actorProjectIds.includes(pid))) continue;
        }
        mergedMap.set(u.id, u);
      }
    }

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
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

  if (actor.role === 'team_member') {
    const canManageFw = Boolean(
      actor.canCreateFieldWorkers || actor.canAssignVillagesToFieldWorkers
    );
    const cleanProjectIds = Array.from(
      new Set(actorProjectIds.map((pid) => pid.trim()).filter(Boolean))
    );
    const mergedMap = new Map<string, RoleInvitation>();

    if (cleanProjectIds.length > 0) {
      const chunks: string[][] = [];
      for (let i = 0; i < cleanProjectIds.length; i += 10) {
        chunks.push(cleanProjectIds.slice(i, i + 10));
      }
      const chunkResults = await Promise.all(
        chunks.map((chunk) =>
          fetchFirestoreDocuments('role_invitations', {
            filters: [
              { field: 'ownerAdminUid', op: '==', value: tenantUid },
              { field: 'assignedProjectIds', op: 'array-contains-any', value: chunk },
            ],
            orderByField: 'createdAt',
            orderDirection: 'desc',
          })
        )
      );
      for (const docs of chunkResults) {
        for (const d of docs) {
          const inv = serializeInvitation(d.id, d.data);
          if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(inv))) continue;
          mergedMap.set(inv.id, inv);
        }
      }
    }

    if (canManageFw) {
      const docs = await fetchFirestoreDocuments('role_invitations', {
        filters: [
          { field: 'ownerAdminUid', op: '==', value: tenantUid },
          { field: 'role', op: '==', value: 'field_worker' },
        ],
        orderByField: 'createdAt',
        orderDirection: 'desc',
      });
      for (const d of docs) {
        const inv = serializeInvitation(d.id, d.data);
        if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(inv))) continue;
        if (
          cleanProjectIds.length > 0 &&
          inv.assignedProjectIds &&
          inv.assignedProjectIds.length > 0
        ) {
          if (!inv.assignedProjectIds.some((pid) => cleanProjectIds.includes(pid))) continue;
        }
        mergedMap.set(inv.id, inv);
      }
    }

    return Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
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
  scopedRoleAssignments?: ScopedRoleAssignment[];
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
  const cleanScopedRoleAssignments = sanitizeScopedRoleAssignments(
    params.scopedRoleAssignments ?? []
  );
  const hasTeamMemberRole = hasRoleInProfileOrScopes(
    params.role,
    'team_member',
    cleanScopedRoleAssignments
  );
  const hasVillageScopedRole =
    hasTeamMemberRole ||
    hasRoleInProfileOrScopes(params.role, 'field_worker', cleanScopedRoleAssignments);
  const cleanVillages = hasVillageScopedRole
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
          ...cleanScopedRoleAssignments.map((a) => a.organizationId).filter(Boolean),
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
      : sanitizeProjectIds([
          ...(params.assignedProjectIds ?? []),
          ...cleanScopedRoleAssignments.map((a) => a.projectId).filter(Boolean),
        ]);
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
  const cleanCanCreateTempForms = hasTeamMemberRole
    ? Boolean(params.canCreateTempForms)
    : false;
  const cleanCanCreateFieldWorkers = hasTeamMemberRole
    ? Boolean(params.canCreateFieldWorkers)
    : false;
  const cleanCanAssignVillagesToFieldWorkers = hasTeamMemberRole
    ? Boolean(params.canAssignVillagesToFieldWorkers)
    : false;
  const cleanWorkAssignmentRows = hasTeamMemberRole
    ? sanitizeWorkAssignmentRows(params.workAssignmentRows ?? [])
    : [];

  try {
    const existingUser = await findTenantUserByEmail(tenantUid, normalizedEmail);

    const { invRef, invExists } = await resolveTenantInvitationRef(
      tenantUid,
      normalizedEmail
    );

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
      scopedRoleAssignments: cleanScopedRoleAssignments,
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
        scopedRoleAssignments: cleanScopedRoleAssignments,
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
    scopedRoleAssignments?: ScopedRoleAssignment[];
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

    const nextScopedRoleAssignments =
      updates.scopedRoleAssignments !== undefined
        ? sanitizeScopedRoleAssignments(updates.scopedRoleAssignments)
        : current.scopedRoleAssignments ?? [];
    const hasTeamMemberRole = hasRoleInProfileOrScopes(
      nextRole,
      'team_member',
      nextScopedRoleAssignments
    );
    const hasVillageScopedRole =
      hasTeamMemberRole ||
      hasRoleInProfileOrScopes(nextRole, 'field_worker', nextScopedRoleAssignments);

    const nextVillages =
      updates.assignedVillages !== undefined
        ? hasVillageScopedRole
          ? sanitizeVillages(updates.assignedVillages)
          : []
        : hasVillageScopedRole
          ? current.assignedVillages
          : [];

    const nextOrgIds =
      nextRole === 'admin'
        ? []
        : sanitizeOrganizationIds([
            ...(updates.assignedOrganizationIds !== undefined
              ? updates.assignedOrganizationIds
              : updates.organizationId !== undefined
                ? updates.organizationId && updates.organizationId.trim()
                  ? [updates.organizationId.trim()]
                  : []
                : getEffectiveAssignedOrgIds(current)),
            ...nextScopedRoleAssignments.map((a) => a.organizationId).filter(Boolean),
          ]);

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
        : sanitizeProjectIds([
            ...(updates.assignedProjectIds !== undefined
              ? updates.assignedProjectIds
              : current.assignedProjectIds ?? []),
            ...nextScopedRoleAssignments.map((a) => a.projectId).filter(Boolean),
          ]);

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

    const nextCanCreateTempForms = hasTeamMemberRole
      ? updates.canCreateTempForms !== undefined
        ? Boolean(updates.canCreateTempForms)
        : Boolean(current.canCreateTempForms)
      : false;

    const nextCanCreateFieldWorkers = hasTeamMemberRole
      ? updates.canCreateFieldWorkers !== undefined
        ? Boolean(updates.canCreateFieldWorkers)
        : Boolean(current.canCreateFieldWorkers)
      : false;

    const nextCanAssignVillagesToFieldWorkers = hasTeamMemberRole
      ? updates.canAssignVillagesToFieldWorkers !== undefined
        ? Boolean(updates.canAssignVillagesToFieldWorkers)
        : Boolean(current.canAssignVillagesToFieldWorkers)
      : false;

    const nextWorkAssignmentRows = hasTeamMemberRole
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
      scopedRoleAssignments: nextScopedRoleAssignments,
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
      const existingScoped = sanitizeScopedRoleAssignments(current.scopedRoleAssignments ?? []);
      const cleanOrgForProject =
        params.organizationId && params.organizationId.trim()
          ? params.organizationId.trim().slice(0, 128)
          : '';
      const hasOtherProjects = (current.assignedProjectIds || []).some(
        (pid) => pid !== cleanProjectId
      );
      const shouldStoreScoped =
        existingScoped.length > 0 ||
        (hasOtherProjects && current.role !== params.role);

      let mergedScopedRoles = existingScoped;
      if (shouldStoreScoped && cleanProjectId) {
        const upserted: ScopedRoleAssignment = {
          id: `scope_proj_${cleanProjectId}`,
          organizationId: cleanOrgForProject,
          organizationName: (params.organizationName || '').trim().slice(0, 200),
          projectId: cleanProjectId,
          projectName: '',
          role: params.role,
          accessMode: params.accessMode ?? current.accessMode ?? 'edit',
        };
        mergedScopedRoles = sanitizeScopedRoleAssignments([
          ...existingScoped.filter((a) => a.projectId !== cleanProjectId),
          upserted,
        ]);
      }

      const effectiveRole: SecurityRole =
        current.role === 'admin' || current.role === 'state_incharge'
          ? current.role
          : getHighestRoleFromAssignments(params.role, [
              ...mergedScopedRoles,
              ...(hasOtherProjects
                ? [
                    {
                      id: 'existing_base',
                      organizationId: current.organizationId || '',
                      projectId: '',
                      role: current.role,
                      accessMode: current.accessMode || 'edit',
                    },
                  ]
                : []),
            ]);

      const mergedProjectIds =
        effectiveRole === 'admin'
          ? []
          : sanitizeProjectIds([...(current.assignedProjectIds || []), cleanProjectId]);

      const hasVillageScopedRole =
        hasRoleInProfileOrScopes(effectiveRole, 'field_worker', mergedScopedRoles) ||
        hasRoleInProfileOrScopes(effectiveRole, 'team_member', mergedScopedRoles);

      const mergedVillages = hasVillageScopedRole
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
        scopedRoleAssignments: mergedScopedRoles,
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

  let invRef = doc(db, 'role_invitations', emailToDocId(normalizedEmail));
  let existingInv: RoleInvitation | null = null;
  try {
    const resolved = await resolveTenantInvitationRef(tenantUid, normalizedEmail);
    invRef = resolved.invRef;
    existingInv = resolved.existingInv;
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

  const existingInvScoped = sanitizeScopedRoleAssignments(
    existingInv?.scopedRoleAssignments ?? []
  );
  const invHasOtherProjects = Boolean(
    existingInv?.assignedProjectIds?.some((pid) => pid !== cleanProjectId)
  );
  const cleanOrgForInvProject =
    params.organizationId && params.organizationId.trim()
      ? params.organizationId.trim().slice(0, 128)
      : '';
  let mergedInvScoped = existingInvScoped;
  if (
    (existingInvScoped.length > 0 ||
      (invHasOtherProjects && existingInv && existingInv.role !== params.role)) &&
    cleanProjectId
  ) {
    mergedInvScoped = sanitizeScopedRoleAssignments([
      ...existingInvScoped.filter((a) => a.projectId !== cleanProjectId),
      {
        id: `scope_proj_${cleanProjectId}`,
        organizationId: cleanOrgForInvProject,
        organizationName: (params.organizationName || '').trim().slice(0, 200),
        projectId: cleanProjectId,
        projectName: '',
        role: params.role,
        accessMode: params.accessMode ?? existingInv?.accessMode ?? 'edit',
      },
    ]);
  }
  const effectiveInvRole: SecurityRole = existingInv
    ? getHighestRoleFromAssignments(params.role, [
        ...mergedInvScoped,
        ...(invHasOtherProjects
          ? [
              {
                id: 'existing_inv_base',
                organizationId: existingInv.organizationId || '',
                projectId: '',
                role: existingInv.role,
                accessMode: existingInv.accessMode || 'edit',
              },
            ]
          : []),
      ])
    : params.role;

  const mergedProjectIds = sanitizeProjectIds([
    ...(existingInv?.assignedProjectIds || []),
    cleanProjectId,
  ]);
  const hasInvVillageRole =
    hasRoleInProfileOrScopes(effectiveInvRole, 'field_worker', mergedInvScoped) ||
    hasRoleInProfileOrScopes(effectiveInvRole, 'team_member', mergedInvScoped);
  const mergedVillages = hasInvVillageRole
    ? params.replaceVillages
      ? incomingVillages
      : sanitizeVillages([...(existingInv?.assignedVillages || []), ...incomingVillages])
    : [];

  const mergedOrgIds =
    effectiveInvRole === 'admin'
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
    role: effectiveInvRole,
    scopedRoleAssignments: mergedInvScoped,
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
      const remainingScoped = (existingUser.scopedRoleAssignments || []).filter(
        (a) => a.projectId !== cleanProjectId
      );
      if (remaining.length > 0 || params.allowEmptyProjectIds) {
        await updateUserSecurityProfile(existingUser.id, {
          assignedProjectIds: remaining,
          scopedRoleAssignments: remainingScoped,
        });
        changed = true;
      }
    }
  } catch (err) {
    console.warn('Could not unlink project from user profile:', err);
  }

  try {
    const { invRef, invExists, existingInv } = await resolveTenantInvitationRef(
      tenantUid,
      normalizedEmail
    );
    if (invExists && existingInv) {
      if (
        existingInv.role !== 'admin' &&
        Array.isArray(existingInv.assignedProjectIds) &&
        existingInv.assignedProjectIds.includes(cleanProjectId)
      ) {
        const remaining = existingInv.assignedProjectIds.filter(
          (pid) => pid !== cleanProjectId
        );
        const remainingScoped = (existingInv.scopedRoleAssignments || []).filter(
          (a) => a.projectId !== cleanProjectId
        );
        if (remaining.length > 0 || params.allowEmptyProjectIds) {
          await updateDoc(invRef, {
            assignedProjectIds: remaining,
            scopedRoleAssignments: remainingScoped,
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
  projectId?: string | null;
  village?: string | null;
  summary: string;
  ownerAdminUid?: string;
}) {
  try {
    const tenantUid = sanitizeDocId(params.ownerAdminUid || params.actorUid);
    const cleanProjectId =
      params.projectId && String(params.projectId).trim() && params.projectId !== 'ALL'
        ? String(params.projectId).trim().slice(0, 128)
        : null;
    await addFirestoreDocument(
      'audit_logs',
      {
        actorUid: sanitizeDocId(params.actorUid),
        actorEmail: params.actorEmail.trim().toLowerCase().slice(0, 200),
        actorRole: params.actorRole,
        action: params.action.trim().slice(0, 80),
        resourceType: params.resourceType.trim().slice(0, 80),
        resourceId: params.resourceId ? String(params.resourceId).slice(0, 200) : null,
        projectId: cleanProjectId,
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

function serializeAuditLog(id: string, row: Record<string, any>): AuditLogEntry {
  return {
    id,
    actorUid: String(row.actorUid || ''),
    actorEmail: String(row.actorEmail || ''),
    actorRole: (isValidSecurityRole(row.actorRole)
      ? row.actorRole
      : 'field_worker') as SecurityRole,
    action: String(row.action || ''),
    resourceType: String(row.resourceType || ''),
    resourceId: typeof row.resourceId === 'string' ? row.resourceId : null,
    projectId: typeof row.projectId === 'string' ? row.projectId : null,
    village: typeof row.village === 'string' ? row.village : null,
    summary: String(row.summary || ''),
    ownerAdminUid: typeof row.ownerAdminUid === 'string' ? row.ownerAdminUid : undefined,
    createdAt: toIsoString(row.createdAt),
  };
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
  return docs.map(({ id, data: row }) => serializeAuditLog(id, row));
}

export async function listAuditLogsForActor(
  actor: DbUser,
  ownerAdminUid: string,
  limitCount = 100
): Promise<AuditLogEntry[]> {
  const tenantUid = sanitizeDocId(ownerAdminUid);
  if (actor.role === 'admin' || actor.role === 'state_incharge') {
    return listAuditLogs(tenantUid, limitCount);
  }

  const actorProjectIds = Array.from(
    new Set((actor.assignedProjectIds || []).map((pid) => pid.trim()).filter(Boolean))
  );

  if (actor.role === 'project_manager' && actorProjectIds.length === 0) {
    return listAuditLogs(tenantUid, limitCount);
  }

  if (actor.role !== 'project_manager' && actor.role !== 'team_member') {
    return [];
  }

  const queryPromises: Array<Promise<Array<{ id: string; data: Record<string, any> }>>> = [];

  for (let i = 0; i < actorProjectIds.length; i += 10) {
    const chunk = actorProjectIds.slice(i, i + 10);
    queryPromises.push(
      fetchFirestoreDocuments('audit_logs', {
        filters: [
          { field: 'ownerAdminUid', op: '==', value: tenantUid },
          { field: 'projectId', op: 'in', value: chunk },
        ],
        orderByField: 'createdAt',
        orderDirection: 'desc',
        maxResults: limitCount,
      })
    );
  }

  queryPromises.push(
    fetchFirestoreDocuments('audit_logs', {
      filters: [
        { field: 'ownerAdminUid', op: '==', value: tenantUid },
        { field: 'actorUid', op: '==', value: actor.uid },
      ],
      orderByField: 'createdAt',
      orderDirection: 'desc',
      maxResults: limitCount,
    })
  );

  const batches = await Promise.all(queryPromises);
  const mergedMap = new Map<string, AuditLogEntry>();
  for (const docs of batches) {
    for (const { id, data } of docs) {
      mergedMap.set(id, serializeAuditLog(id, data));
    }
  }

  return Array.from(mergedMap.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limitCount);
}
