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
  orderBy,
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
import { isValidSecurityRole, type SecurityRole } from '../lib/roles';
import { VILLAGES, type AuditLogEntry, type RoleInvitation, type UserProfile } from '../types';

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
  const validSet = new Set<string>(VILLAGES);
  return Array.from(
    new Set(
      input.filter((v): v is string => typeof v === 'string' && validSet.has(v))
    )
  ).slice(0, 20);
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
    stateName: String(data.stateName || 'Madhya Pradesh'),
    districtName: String(data.districtName || 'Mandla'),
    assignedVillages: Array.isArray(data.assignedVillages) ? data.assignedVillages : [],
    isActive: data.isActive !== false,
    lastLoginAt: toIsoString(data.lastLoginAt),
    createdAt: toIsoString(data.createdAt),
  };
}

function serializeInvitation(id: string, data: Record<string, any>): RoleInvitation {
  return {
    id,
    email: String(data.email || ''),
    displayName: String(data.displayName || ''),
    role: (isValidSecurityRole(data.role) ? data.role : 'field_worker') as SecurityRole,
    stateName: String(data.stateName || 'Madhya Pradesh'),
    districtName: String(data.districtName || 'Mandla'),
    assignedVillages: Array.isArray(data.assignedVillages) ? data.assignedVillages : [],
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
    let stateName = 'Madhya Pradesh';
    let districtName = 'Mandla';
    let assignedVillages: string[] = [];
    let resolvedDisplayName = displayName;

    if (invData && String(invData.email || '').toLowerCase() === normalizedEmail) {
      initialRole = isValidSecurityRole(invData.role) ? invData.role : 'field_worker';
      stateName = String(invData.stateName || stateName).slice(0, 120);
      districtName = String(invData.districtName || districtName).slice(0, 120);
      assignedVillages = Array.isArray(invData.assignedVillages)
        ? invData.assignedVillages.slice(0, 20)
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
  try {
    const snap = await getDocs(collection(db, 'users'));
    return snap.docs
      .map((d) => serializeUser(d.id, d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function listRoleInvitations(): Promise<RoleInvitation[]> {
  try {
    const snap = await getDocs(collection(db, 'role_invitations'));
    return snap.docs
      .map((d) => serializeInvitation(d.id, d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'role_invitations');
  }
}

export async function inviteOrUpdateUserRole(params: {
  email: string;
  displayName: string;
  role: SecurityRole;
  stateName: string;
  districtName: string;
  assignedVillages: string[];
  invitedByUid: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanVillages =
    params.role === 'admin' || params.role === 'state_incharge'
      ? []
      : sanitizeVillages(params.assignedVillages);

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
      await updateDoc(targetRef, {
        displayName: (params.displayName.trim() || current.displayName).slice(0, 160),
        role: params.role,
        stateName: (params.stateName.trim() || 'Madhya Pradesh').slice(0, 120),
        districtName: (params.districtName.trim() || 'Mandla').slice(0, 120),
        assignedVillages: cleanVillages,
        isActive: true,
        updatedAt: serverTimestamp(),
      });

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
  try {
    await deleteDoc(doc(db, 'role_invitations', id));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `role_invitations/${id}`);
  }
}

export async function updateUserSecurityProfile(
  targetUserId: string,
  updates: {
    role?: SecurityRole;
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
        ? nextRole === 'admin' || nextRole === 'state_incharge'
          ? []
          : sanitizeVillages(updates.assignedVillages)
        : nextRole === 'admin' || nextRole === 'state_incharge'
          ? []
          : current.assignedVillages;

    await updateDoc(userRef, {
      role: nextRole,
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
    });

    const refreshed = await getDoc(userRef);
    return serializeUser(refreshed.id, refreshed.data() || {});
  } catch (error: any) {
    if (error?.message === 'LAST_ADMIN_GUARD') {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUserId}`);
  }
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
    const logId = sanitizeDocId();
    await setDoc(doc(db, 'audit_logs', logId), {
      actorUid: sanitizeDocId(params.actorUid),
      actorEmail: params.actorEmail.trim().toLowerCase().slice(0, 200),
      actorRole: params.actorRole,
      action: params.action.trim().slice(0, 80),
      resourceType: params.resourceType.trim().slice(0, 80),
      resourceId: params.resourceId ? String(params.resourceId).slice(0, 200) : null,
      village: params.village ? String(params.village).slice(0, 120) : null,
      summary: params.summary.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    // Audit log failure should never crash the primary user workflow
    console.error('Failed to write audit log:', error);
  }
}

export async function listAuditLogs(limitCount = 100): Promise<AuditLogEntry[]> {
  try {
    const q = query(
      collection(db, 'audit_logs'),
      orderBy('createdAt', 'desc'),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const row = d.data();
      return {
        id: d.id,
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
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}
