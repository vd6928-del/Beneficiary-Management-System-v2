/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_ENDPOINTS } from '../config/api';
import { apiRequestJson, notifyPortalTopic } from '../services/apiClient';
import { sanitizeDocId } from './index';
import {
  isValidAccessMode,
  type AccessMode,
  type ScopedRoleAssignment,
  type SecurityRole,
  type TeamWorkAssignmentRow,
} from '../lib/roles';
import type { AuditLogEntry, RoleInvitation, UserProfile } from '../types';

export const APP_OWNER_EMAIL = (
  import.meta.env.VITE_APP_OWNER_EMAIL || 'vd6928@gmail.com'
)
  .trim()
  .toLowerCase();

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
    | {
        email?: string | null;
        role?: SecurityRole | string | null;
        isActive?: boolean;
        isPlatformOwner?: boolean;
      }
    | null
    | undefined
): boolean {
  if (!user || !user.email) return false;
  if (user.isActive === false) return false;
  if (user.isPlatformOwner === false) return false;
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

export function tenantInvitationDocId(
  ownerAdminUid: string,
  email: string
): string {
  return `${sanitizeDocId(ownerAdminUid)}__${email.trim().toLowerCase()}`;
}

export async function getAuthSessionFromApi(
  preferredOwnerAdminUid?: string | null
): Promise<{ existingProfile: DbUser | null; invitation: RoleInvitation | null }> {
  const qs =
    preferredOwnerAdminUid && preferredOwnerAdminUid.trim()
      ? `?ownerAdminUid=${encodeURIComponent(preferredOwnerAdminUid.trim())}`
      : '';
  return apiRequestJson<{ existingProfile: DbUser | null; invitation: RoleInvitation | null }>(
    `${API_ENDPOINTS.authSession}${qs}`,
    { method: 'GET' },
    { errorFallback: 'Could not verify account session with Cloud SQL backend.' }
  );
}

export async function getUserProfileByUid(_uidInput: string): Promise<DbUser | null> {
  const session = await getAuthSessionFromApi();
  return session.existingProfile ?? null;
}

export async function getRoleInvitationForEmail(
  _email: string,
  preferredOwnerAdminUid?: string | null
): Promise<RoleInvitation | null> {
  const session = await getAuthSessionFromApi(preferredOwnerAdminUid);
  return session.invitation ?? null;
}

export async function touchUserLogin(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
}): Promise<DbUser | null> {
  const res = await apiRequestJson<{ profile: DbUser | null }>(
    API_ENDPOINTS.authTouchLogin,
    {
      method: 'POST',
      body: JSON.stringify({
        displayName: params.displayName ?? null,
        photoUrl: params.photoUrl ?? null,
      }),
    },
    { jsonBody: true, errorFallback: 'Failed to update login session.' }
  );
  return res.profile ?? null;
}

export async function createOrActivateOwnAdminAccount(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  mobileNo?: string | null;
  stateName?: string | null;
  photoUrl?: string | null;
}): Promise<DbUser> {
  const res = await apiRequestJson<{ profile: DbUser }>(
    API_ENDPOINTS.authActivateOwnAdmin,
    {
      method: 'POST',
      body: JSON.stringify({
        displayName: params.displayName ?? null,
        mobileNo: params.mobileNo ?? '',
        stateName: params.stateName ?? '',
        photoUrl: params.photoUrl ?? null,
      }),
    },
    { jsonBody: true, errorFallback: 'Could not create or activate Admin account.' }
  );
  return res.profile;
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
  const res = await apiRequestJson<{ profile: DbUser }>(
    API_ENDPOINTS.authActivateAssignedRole,
    {
      method: 'POST',
      body: JSON.stringify({
        ownerAdminUid: params.invitation.ownerAdminUid || params.invitation.invitedByUid || null,
        invitationId: params.invitation.id,
        displayName: params.displayName ?? null,
        mobileNo: params.mobileNo ?? '',
        stateName: params.stateName ?? '',
        photoUrl: params.photoUrl ?? null,
        preserveOwnAdminFlag: Boolean(params.preserveOwnAdminFlag),
      }),
    },
    { jsonBody: true, errorFallback: 'Could not activate assigned role account.' }
  );
  return res.profile;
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
  const session = await getAuthSessionFromApi();
  if (
    session.invitation &&
    params.email.trim().toLowerCase() !== APP_OWNER_EMAIL
  ) {
    return createOrActivateAssignedRoleAccount({
      uid: params.uid,
      email: params.email,
      invitation: session.invitation,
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

export async function listUsersForTenant(_ownerAdminUid: string): Promise<DbUser[]> {
  const res = await apiRequestJson<{ users: DbUser[] }>(
    API_ENDPOINTS.users,
    { method: 'GET' },
    { errorFallback: 'Failed to load workspace users.' }
  );
  return Array.isArray(res.users) ? res.users : [];
}

export async function listUsersForActor(_actor: DbUser): Promise<DbUser[]> {
  return listUsersForTenant('');
}

export async function listRoleInvitations(_ownerAdminUid: string): Promise<RoleInvitation[]> {
  const res = await apiRequestJson<{ invitations: RoleInvitation[] }>(
    API_ENDPOINTS.invitations,
    { method: 'GET' },
    { errorFallback: 'Failed to load role invitations.' }
  );
  return Array.isArray(res.invitations) ? res.invitations : [];
}

export async function listInvitationsForActor(_actor: DbUser): Promise<RoleInvitation[]> {
  return listRoleInvitations('');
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
  const res = await apiRequestJson<
    | { kind: 'user_updated'; user: DbUser }
    | { kind: 'invitation_saved'; invitation: RoleInvitation }
  >(
    API_ENDPOINTS.invitations,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to save user role invitation.' }
  );
  notifyPortalTopic('invitations');
  notifyPortalTopic('users');
  return res;
}

export async function deleteRoleInvitationById(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.invitationById(id),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete role invitation.' }
  );
  notifyPortalTopic('invitations');
  return Boolean(res.deleted);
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
  const res = await apiRequestJson<{ user: DbUser | null }>(
    API_ENDPOINTS.userById(targetUserId),
    {
      method: 'PATCH',
      body: JSON.stringify(updates),
    },
    { jsonBody: true, errorFallback: 'Failed to update user permissions.' }
  );
  notifyPortalTopic('users');
  return res.user ?? null;
}

export async function updateTeamMemberAccessControls(
  targetUserId: string,
  payload: {
    isActive?: boolean;
    accessMode?: AccessMode;
  }
): Promise<DbUser | null> {
  const res = await apiRequestJson<{ user: DbUser | null }>(
    API_ENDPOINTS.userAccessControls(targetUserId),
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    { jsonBody: true, errorFallback: 'Failed to update team member access controls.' }
  );
  notifyPortalTopic('users');
  notifyPortalTopic('audit_logs');
  return res.user ?? null;
}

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
  const res = await apiRequestJson<
    | { kind: 'user_updated'; user: DbUser | null }
    | { kind: 'invitation_saved'; invitation: RoleInvitation }
  >(
    API_ENDPOINTS.usersSyncProject,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to sync project assignment to user.' }
  );
  notifyPortalTopic('users');
  notifyPortalTopic('invitations');
  return res;
}

export async function removeProjectFromUserAssignment(params: {
  email: string;
  projectId: string;
  ownerAdminUid: string;
  allowEmptyProjectIds?: boolean;
}): Promise<boolean> {
  const res = await apiRequestJson<{ changed: boolean }>(
    API_ENDPOINTS.usersRemoveProject,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to remove project assignment from user.' }
  );
  notifyPortalTopic('users');
  notifyPortalTopic('invitations');
  return Boolean(res.changed);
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
    await apiRequestJson(
      API_ENDPOINTS.auditLogs,
      {
        method: 'POST',
        body: JSON.stringify({
          action: params.action,
          resourceType: params.resourceType,
          resourceId: params.resourceId ?? null,
          projectId: params.projectId ?? null,
          village: params.village ?? null,
          summary: params.summary,
        }),
      },
      { jsonBody: true, errorFallback: 'Failed to write audit log.' }
    );
    notifyPortalTopic('audit_logs');
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

export async function listAuditLogs(
  _ownerAdminUid: string,
  limitCount = 100
): Promise<AuditLogEntry[]> {
  const res = await apiRequestJson<{ logs: AuditLogEntry[] }>(
    `${API_ENDPOINTS.auditLogs}?limit=${encodeURIComponent(String(limitCount))}`,
    { method: 'GET' },
    { errorFallback: 'Failed to load audit logs.' }
  );
  return Array.isArray(res.logs) ? res.logs : [];
}

export async function listAuditLogsForActor(
  _actor: DbUser,
  ownerAdminUid: string,
  limitCount = 100
): Promise<AuditLogEntry[]> {
  return listAuditLogs(ownerAdminUid, limitCount);
}
