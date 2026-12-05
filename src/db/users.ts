/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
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
  isValidAccessMode,
  isValidSecurityRole,
  type AccessMode,
  type SecurityRole,
} from '../lib/roles';
import { type AuditLogEntry, type RoleInvitation, type UserProfile } from '../types';

export const APP_OWNER_EMAIL = (
  import.meta.env.VITE_APP_OWNER_EMAIL || 'vd6928@gmail.com'
)
  .trim()
  .toLowerCase();

const INITIAL_ADMIN_EMAIL = APP_OWNER_EMAIL;

export type DbUser = UserProfile;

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
    : 'field_worker';
  return {
    id,
    uid: String(data.uid || id),
    email: String(data.email || ''),
    displayName: String(data.displayName || ''),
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
    organizationId:
      typeof data.organizationId === 'string' && data.organizationId.trim()
        ? data.organizationId.trim()
        : null,
    organizationName:
      typeof data.organizationName === 'string' && data.organizationName.trim()
        ? data.organizationName.trim()
        : null,
    assignedProjectIds: Array.isArray(data.assignedProjectIds)
      ? sanitizeProjectIds(data.assignedProjectIds)
      : [],
    stateName: String(data.stateName || 'Madhya Pradesh'),
    districtName: String(data.districtName || 'Mandla'),
    assignedVillages: Array.isArray(data.assignedVillages)
      ? sanitizeVillages(data.assignedVillages)
      : [],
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
    organizationId:
      typeof data.organizationId === 'string' && data.organizationId.trim()
        ? data.organizationId.trim()
        : null,
    organizationName:
      typeof data.organizationName === 'string' && data.organizationName.trim()
        ? data.organizationName.trim()
        : null,
    assignedProjectIds: Array.isArray(data.assignedProjectIds)
      ? sanitizeProjectIds(data.assignedProjectIds)
      : [],
    stateName: String(data.stateName || 'Madhya Pradesh'),
    districtName: String(data.districtName || 'Mandla'),
    assignedVillages: Array.isArray(data.assignedVillages)
      ? sanitizeVillages(data.assignedVillages)
      : [],
    invitedByUid: String(data.invitedByUid || ''),
    createdAt: toIsoString(data.createdAt),
  };
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
}): Promise<DbUser> {
  const uid = sanitizeDocId(params.uid);
  const normalizedEmail = params.email.trim().toLowerCase();
  const displayName = (params.displayName || normalizedEmail.split('@')[0] || 'User')
    .trim()
    .slice(0, 160);
  const photoUrl = params.photoUrl ? String(params.photoUrl).slice(0, 500) : null;
  const userRef = doc(db, 'users', uid);

  try {
    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      if (existingData.isActive === false) {
        return serializeUser(existingSnap.id, existingData);
      }
      await updateDoc(userRef, {
        email: normalizedEmail,
        displayName: existingData.displayName || displayName,
        photoUrl: photoUrl ?? existingData.photoUrl ?? null,
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const refreshed = await getDoc(userRef);
      return serializeUser(refreshed.id, refreshed.data() || existingData);
    }

    // Check pre-authorized invitation keyed by normalized email
    const emailKey = emailToDocId(normalizedEmail);
    const invRef = doc(db, 'role_invitations', emailKey);
    let invData: Record<string, any> | null = null;
    try {
      const invSnap = await getDoc(invRef);
      if (invSnap.exists()) {
        invData = invSnap.data();
      }
    } catch {
      // No readable invitation found; proceed with default role
    }

    let initialRole: SecurityRole = 'field_worker';
    let accessMode: AccessMode = 'edit';
    let assignedForms: string[] = [];
    let assignedThemes: string[] = [];
    let organizationId: string | null = null;
    let organizationName: string | null = null;
    let assignedProjectIds: string[] = [];
    let stateName = 'Madhya Pradesh';
    let districtName = 'Mandla';
    let assignedVillages: string[] = [];
    let resolvedDisplayName = displayName;

    if (invData && String(invData.email || '').toLowerCase() === normalizedEmail) {
      initialRole = isValidSecurityRole(invData.role) ? invData.role : 'field_worker';
      accessMode = initialRole === 'admin' ? 'edit' : sanitizeAccessMode(invData.accessMode);
      assignedForms =
        initialRole === 'admin' ? [] : sanitizeFormsList(invData.assignedForms);
      assignedThemes =
        initialRole === 'admin' ? [] : sanitizeThemesList(invData.assignedThemes);
      organizationId =
        typeof invData.organizationId === 'string' && invData.organizationId.trim()
          ? invData.organizationId.trim().slice(0, 128)
          : null;
      organizationName =
        typeof invData.organizationName === 'string' && invData.organizationName.trim()
          ? invData.organizationName.trim().slice(0, 200)
          : null;
      assignedProjectIds = Array.isArray(invData.assignedProjectIds)
        ? sanitizeProjectIds(invData.assignedProjectIds)
        : [];
      stateName = String(invData.stateName || stateName).slice(0, 120);
      districtName = String(invData.districtName || districtName).slice(0, 120);
      assignedVillages = Array.isArray(invData.assignedVillages)
        ? sanitizeVillages(invData.assignedVillages)
        : [];
      if (invData.displayName) {
        resolvedDisplayName = String(invData.displayName).slice(0, 160);
      }
    } else if (normalizedEmail === INITIAL_ADMIN_EMAIL) {
      initialRole = 'admin';
    }

    await setDoc(userRef, {
      uid,
      email: normalizedEmail,
      displayName: resolvedDisplayName,
      photoUrl,
      role: initialRole,
      accessMode,
      assignedForms,
      assignedThemes,
      organizationId,
      organizationName,
      assignedProjectIds,
      stateName,
      districtName,
      assignedVillages,
      isActive: true,
      lastLoginAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (invData) {
      try {
        await deleteDoc(invRef);
      } catch {
        // Non-blocking cleanup
      }
    }

    const createdSnap = await getDoc(userRef);
    return serializeUser(createdSnap.id, createdSnap.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function listAllUsers(): Promise<DbUser[]> {
  const docs = await fetchFirestoreDocuments('users', {
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  return docs.map((d) => serializeUser(d.id, d.data));
}

export async function listUsersForActor(actor: DbUser): Promise<DbUser[]> {
  const all = await listAllUsers();
  if (actor.role === 'admin') return all;

  const actorOrgId = actor.organizationId?.trim() || null;
  const actorProjectIds = actor.assignedProjectIds || [];

  if (actor.role === 'state_incharge') {
    if (!actorOrgId) return all;
    return all.filter((u) => !u.organizationId || u.organizationId === actorOrgId);
  }

  if (actor.role === 'project_manager') {
    return all.filter((u) => {
      if (u.role !== 'field_worker') return false;
      if (actorOrgId && u.organizationId && u.organizationId !== actorOrgId) return false;
      if (actorProjectIds.length > 0 && u.assignedProjectIds && u.assignedProjectIds.length > 0) {
        return u.assignedProjectIds.some((pid) => actorProjectIds.includes(pid));
      }
      return true;
    });
  }

  return all.filter((u) => u.uid === actor.uid);
}

export async function listRoleInvitations(): Promise<RoleInvitation[]> {
  const docs = await fetchFirestoreDocuments('role_invitations', {
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  return docs.map((d) => serializeInvitation(d.id, d.data));
}

export async function listInvitationsForActor(actor: DbUser): Promise<RoleInvitation[]> {
  if (actor.role === 'admin') {
    return listRoleInvitations();
  }
  const actorOrgId = actor.organizationId?.trim() || null;
  const actorProjectIds = actor.assignedProjectIds || [];

  if (actor.role === 'state_incharge') {
    const all = await listRoleInvitations();
    return all.filter(
      (inv) =>
        inv.role !== 'admin' &&
        (!actorOrgId || !inv.organizationId || inv.organizationId === actorOrgId)
    );
  }

  if (actor.role === 'project_manager') {
    const docs = await fetchFirestoreDocuments('role_invitations', {
      filters: [{ field: 'role', op: '==', value: 'field_worker' }],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    });
    const list = docs.map((d) => serializeInvitation(d.id, d.data));
    return list.filter((inv) => {
      if (actorOrgId && inv.organizationId && inv.organizationId !== actorOrgId) return false;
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

export async function inviteOrUpdateUserRole(params: {
  email: string;
  displayName: string;
  role: SecurityRole;
  accessMode?: AccessMode;
  assignedForms?: string[];
  assignedThemes?: string[];
  organizationId?: string | null;
  organizationName?: string | null;
  assignedProjectIds?: string[];
  stateName: string;
  districtName: string;
  assignedVillages: string[];
  invitedByUid: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanVillages =
    params.role === 'field_worker'
      ? sanitizeVillages(params.assignedVillages)
      : [];
  const cleanOrgId =
    params.role === 'admin'
      ? null
      : params.organizationId && params.organizationId.trim()
        ? params.organizationId.trim().slice(0, 128)
        : null;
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

  try {
    const existingQ = query(
      collection(db, 'users'),
      where('email', '==', normalizedEmail),
      limit(1)
    );
    const existingSnap = await getDocs(existingQ);

    if (!existingSnap.empty) {
      const targetDoc = existingSnap.docs[0];
      const current = serializeUser(targetDoc.id, targetDoc.data());

      if (current.role === 'admin' && current.isActive && params.role !== 'admin') {
        const all = await listAllUsers();
        const otherActiveAdmins = all.filter(
          (u) => u.id !== current.id && u.role === 'admin' && u.isActive
        );
        if (otherActiveAdmins.length === 0) {
          throw new Error('LAST_ADMIN_GUARD');
        }
      }

      const targetRef = doc(db, 'users', targetDoc.id);
      const updatePayload: Record<string, unknown> = {
        displayName: (params.displayName.trim() || current.displayName).slice(0, 160),
        accessMode: cleanAccessMode,
        assignedForms: cleanForms,
        assignedThemes: cleanThemes,
        organizationId: cleanOrgId,
        organizationName: cleanOrgName,
        assignedProjectIds: cleanProjectIds,
        stateName: (params.stateName.trim() || 'Madhya Pradesh').slice(0, 120),
        districtName: (params.districtName.trim() || 'Mandla').slice(0, 120),
        assignedVillages: cleanVillages,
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

    const emailKey = emailToDocId(normalizedEmail);
    const invRef = doc(db, 'role_invitations', emailKey);
    const invSnap = await getDoc(invRef);

    if (invSnap.exists()) {
      await updateDoc(invRef, {
        displayName: params.displayName.trim().slice(0, 160),
        role: params.role,
        accessMode: cleanAccessMode,
        assignedForms: cleanForms,
        assignedThemes: cleanThemes,
        organizationId: cleanOrgId,
        organizationName: cleanOrgName,
        assignedProjectIds: cleanProjectIds,
        stateName: (params.stateName.trim() || 'Madhya Pradesh').slice(0, 120),
        districtName: (params.districtName.trim() || 'Mandla').slice(0, 120),
        assignedVillages: cleanVillages,
        invitedByUid: sanitizeDocId(params.invitedByUid),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(invRef, {
        email: normalizedEmail,
        displayName: params.displayName.trim().slice(0, 160),
        role: params.role,
        accessMode: cleanAccessMode,
        assignedForms: cleanForms,
        assignedThemes: cleanThemes,
        organizationId: cleanOrgId,
        organizationName: cleanOrgName,
        assignedProjectIds: cleanProjectIds,
        stateName: (params.stateName.trim() || 'Madhya Pradesh').slice(0, 120),
        districtName: (params.districtName.trim() || 'Mandla').slice(0, 120),
        assignedVillages: cleanVillages,
        invitedByUid: sanitizeDocId(params.invitedByUid),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const saved = await getDoc(invRef);
    return {
      kind: 'invitation_saved' as const,
      invitation: serializeInvitation(saved.id, saved.data() || {}),
    };
  } catch (error: any) {
    if (error?.message === 'LAST_ADMIN_GUARD') {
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
    organizationId?: string | null;
    organizationName?: string | null;
    assignedProjectIds?: string[];
    stateName?: string;
    districtName?: string;
    assignedVillages?: string[];
    isActive?: boolean;
    displayName?: string;
  }
): Promise<DbUser | null> {
  const userRef = doc(db, 'users', targetUserId);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return null;

    const current = serializeUser(snap.id, snap.data());
    const nextRole = updates.role ?? current.role;
    const nextActive = updates.isActive ?? current.isActive;

    if (
      current.role === 'admin' &&
      current.isActive &&
      (nextRole !== 'admin' || !nextActive)
    ) {
      const allUsers = await listAllUsers();
      const otherActiveAdmins = allUsers.filter(
        (u) => u.id !== targetUserId && u.role === 'admin' && u.isActive
      );
      if (otherActiveAdmins.length === 0) {
        throw new Error('LAST_ADMIN_GUARD');
      }
    }

    const nextVillages =
      updates.assignedVillages !== undefined
        ? nextRole === 'field_worker'
          ? sanitizeVillages(updates.assignedVillages)
          : []
        : nextRole === 'field_worker'
          ? current.assignedVillages
          : [];

    const nextOrgId =
      nextRole === 'admin'
        ? null
        : updates.organizationId !== undefined
          ? updates.organizationId && updates.organizationId.trim()
            ? updates.organizationId.trim().slice(0, 128)
            : null
          : current.organizationId ?? null;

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

    const updatePayload: Record<string, unknown> = {
      accessMode: nextAccessMode,
      assignedForms: nextForms,
      assignedThemes: nextThemes,
      organizationId: nextOrgId,
      organizationName: nextOrgName,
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
 * Merges a project assignment (and optional multi-village, accessMode, forms, and themes)
 * onto an existing user account or pre-authorized role invitation without erasing
 * their other assigned projects.
 */
export async function syncProjectAssignmentToUser(params: {
  email: string;
  displayName: string;
  role: SecurityRole;
  accessMode?: AccessMode;
  assignedForms?: string[];
  assignedThemes?: string[];
  organizationId?: string | null;
  organizationName?: string | null;
  projectId: string;
  assignedVillages?: string[];
  stateName?: string;
  districtName?: string;
  assignedByUid: string;
  replaceVillages?: boolean;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanProjectId = params.projectId.trim();
  const incomingVillages = sanitizeVillages(params.assignedVillages ?? []);

  const existingQ = query(
    collection(db, 'users'),
    where('email', '==', normalizedEmail),
    limit(1)
  );
  const existingSnap = await getDocs(existingQ);

  if (!existingSnap.empty) {
    const targetDoc = existingSnap.docs[0];
    const current = serializeUser(targetDoc.id, targetDoc.data());

    // Never downgrade an existing admin or state_incharge via project team assignment
    const effectiveRole: SecurityRole =
      current.role === 'admin' || current.role === 'state_incharge'
        ? current.role
        : params.role;

    const mergedProjectIds =
      effectiveRole === 'admin'
        ? []
        : sanitizeProjectIds([...(current.assignedProjectIds || []), cleanProjectId]);

    const mergedVillages =
      effectiveRole === 'field_worker'
        ? params.replaceVillages
          ? incomingVillages
          : sanitizeVillages([...(current.assignedVillages || []), ...incomingVillages])
        : [];

    const updated = await updateUserSecurityProfile(current.id, {
      role: effectiveRole,
      accessMode: params.accessMode !== undefined ? params.accessMode : current.accessMode,
      assignedForms:
        params.assignedForms !== undefined ? params.assignedForms : current.assignedForms,
      assignedThemes:
        params.assignedThemes !== undefined ? params.assignedThemes : current.assignedThemes,
      displayName: current.displayName || params.displayName,
      organizationId: params.organizationId ?? current.organizationId ?? null,
      organizationName: params.organizationName ?? current.organizationName ?? null,
      assignedProjectIds: mergedProjectIds,
      assignedVillages: mergedVillages,
      stateName: params.stateName || current.stateName || 'Madhya Pradesh',
      districtName: params.districtName || current.districtName || 'Mandla',
    });
    return { kind: 'user_updated' as const, user: updated };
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
    // Invitation may not exist or not readable
  }

  const mergedProjectIds = sanitizeProjectIds([
    ...(existingInv?.assignedProjectIds || []),
    cleanProjectId,
  ]);
  const mergedVillages =
    params.role === 'field_worker'
      ? params.replaceVillages
        ? incomingVillages
        : sanitizeVillages([...(existingInv?.assignedVillages || []), ...incomingVillages])
      : [];

  return inviteOrUpdateUserRole({
    email: normalizedEmail,
    displayName: params.displayName || existingInv?.displayName || normalizedEmail.split('@')[0],
    role: params.role,
    accessMode: params.accessMode ?? existingInv?.accessMode ?? 'edit',
    assignedForms: params.assignedForms ?? existingInv?.assignedForms ?? [],
    assignedThemes: params.assignedThemes ?? existingInv?.assignedThemes ?? [],
    organizationId: params.organizationId ?? existingInv?.organizationId ?? null,
    organizationName: params.organizationName ?? existingInv?.organizationName ?? null,
    assignedProjectIds: mergedProjectIds,
    stateName: params.stateName || existingInv?.stateName || 'Madhya Pradesh',
    districtName: params.districtName || existingInv?.districtName || 'Mandla',
    assignedVillages: mergedVillages,
    invitedByUid: params.assignedByUid,
  });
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
}) {
  try {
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
      },
      { includeUpdatedAt: false }
    );
  } catch (error) {
    // Audit log failure should never crash the primary user workflow
    console.error('Failed to write audit log:', error);
  }
}

export async function listAuditLogs(limitCount = 100): Promise<AuditLogEntry[]> {
  const docs = await fetchFirestoreDocuments('audit_logs', {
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
    createdAt: toIsoString(row.createdAt),
  }));
}
