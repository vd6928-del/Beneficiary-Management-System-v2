/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { NextFunction, Request, Response } from 'express';
import { desc, eq } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  isSqlConfigured,
  isTransientSqlError,
  sqlDb,
} from '../db/sqlPool.ts';
import { roleInvitations, users, type SqlUserRow } from '../db/schema.ts';
import {
  hasRoleInProfileOrScopes,
  sanitizeScopedRoleAssignments,
  sanitizeWorkAssignmentRows,
  type ScopedRoleAssignment,
  type TeamWorkAssignmentRow,
} from '../lib/roles.ts';

export type BackendSecurityRole =
  | 'admin'
  | 'state_incharge'
  | 'project_manager'
  | 'team_member'
  | 'field_worker';

export interface BackendActor {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  mobileNo: string;
  photoUrl: string | null;
  role: BackendSecurityRole;
  accessMode: 'edit' | 'view_only';
  ownerUid: string;
  ownerAdminUid: string;
  organizationId: string | null;
  organizationName: string | null;
  assignedOrganizationIds: string[];
  assignedProjectIds: string[];
  assignedVillages: string[];
  assignedForms: string[];
  assignedThemes: string[];
  viewForms: string[];
  editForms: string[];
  hiddenForms: string[];
  canCreateTempForms: boolean;
  canCreateFieldWorkers: boolean;
  canAssignVillagesToFieldWorkers: boolean;
  workAssignmentRows: TeamWorkAssignmentRow[];
  scopedRoleAssignments: ScopedRoleAssignment[];
  hasOwnAdminAccount: boolean;
  activeAccountMode: 'own_admin' | 'assigned_role';
  stateName: string;
  districtName: string;
  isActive: boolean;
  isPlatformOwner: boolean;
  lastLoginAt: string;
  createdAt: string;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  actor?: BackendActor;
}

const VALID_ROLES = new Set<BackendSecurityRole>([
  'admin',
  'state_incharge',
  'project_manager',
  'team_member',
  'field_worker',
]);

export function getAppOwnerEmail(): string {
  return (process.env.VITE_APP_OWNER_EMAIL || 'vd6928@gmail.com').trim().toLowerCase();
}

export function normalizeRole(
  raw: unknown,
  fallback: BackendSecurityRole = 'field_worker'
): BackendSecurityRole {
  return typeof raw === 'string' && VALID_ROLES.has(raw as BackendSecurityRole)
    ? (raw as BackendSecurityRole)
    : fallback;
}

export function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function serializeUserRow(row: SqlUserRow): BackendActor {
  const safeRole = normalizeRole(row.role, 'field_worker');
  const scopedRoleAssignments = sanitizeScopedRoleAssignments(row.scopedRoleAssignments);
  const hasTeamMember = hasRoleInProfileOrScopes(
    safeRole,
    'team_member',
    scopedRoleAssignments
  );
  const activeAccountMode: 'own_admin' | 'assigned_role' =
    row.activeAccountMode === 'own_admin' || row.activeAccountMode === 'assigned_role'
      ? row.activeAccountMode
      : safeRole === 'admin' && !row.organizationId
        ? 'own_admin'
        : 'assigned_role';
  const hasOwnAdminAccount =
    typeof row.hasOwnAdminAccount === 'boolean'
      ? row.hasOwnAdminAccount
      : safeRole === 'admin' && activeAccountMode === 'own_admin';
  const ownerAdminUid = row.ownerUid?.trim() || row.uid;

  const assignedOrgIds =
    safeRole === 'admin'
      ? []
      : normalizeStringArray([
          ...normalizeStringArray(row.assignedOrganizationIds),
          ...(row.organizationId ? [row.organizationId] : []),
          ...scopedRoleAssignments.map((a) => a.organizationId).filter(Boolean),
        ]);
  const primaryOrgId = safeRole === 'admin' ? null : row.organizationId || assignedOrgIds[0] || null;
  const assignedProjectIds =
    safeRole === 'admin'
      ? []
      : normalizeStringArray([
          ...normalizeStringArray(row.assignedProjectIds),
          ...scopedRoleAssignments.map((a) => a.projectId).filter(Boolean),
        ]);

  return {
    id: row.uid,
    uid: row.uid,
    email: row.email,
    displayName: row.displayName || '',
    mobileNo: row.mobileNo || '',
    photoUrl: row.photoUrl ?? null,
    role: safeRole,
    accessMode: safeRole === 'admin' ? 'edit' : row.accessMode === 'view_only' ? 'view_only' : 'edit',
    ownerUid: ownerAdminUid,
    ownerAdminUid,
    organizationId: primaryOrgId,
    organizationName: primaryOrgId ? row.organizationName ?? null : null,
    assignedOrganizationIds: assignedOrgIds,
    assignedProjectIds,
    assignedVillages: normalizeStringArray(row.assignedVillages),
    assignedForms: safeRole === 'admin' ? [] : normalizeStringArray(row.assignedForms),
    assignedThemes: safeRole === 'admin' ? [] : normalizeStringArray(row.assignedThemes),
    viewForms: safeRole === 'admin' ? [] : normalizeStringArray(row.viewForms),
    editForms: safeRole === 'admin' ? [] : normalizeStringArray(row.editForms),
    hiddenForms: safeRole === 'admin' ? [] : normalizeStringArray(row.hiddenForms),
    canCreateTempForms: hasTeamMember ? Boolean(row.canCreateTempForms) : false,
    canCreateFieldWorkers: hasTeamMember ? Boolean(row.canCreateFieldWorkers) : false,
    canAssignVillagesToFieldWorkers: hasTeamMember
      ? Boolean(row.canAssignVillagesToFieldWorkers)
      : false,
    workAssignmentRows: hasTeamMember
      ? sanitizeWorkAssignmentRows(row.workAssignmentRows)
      : [],
    scopedRoleAssignments,
    hasOwnAdminAccount,
    activeAccountMode,
    stateName: row.stateName ?? '',
    districtName: row.districtName ?? '',
    isActive: row.isActive !== false,
    isPlatformOwner:
      safeRole === 'admin' &&
      row.isActive !== false &&
      (row.email || '').trim().toLowerCase() === getAppOwnerEmail(),
    lastLoginAt:
      row.lastLoginAt instanceof Date ? row.lastLoginAt.toISOString() : String(row.lastLoginAt || ''),
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
  };
}

export async function syncOrLoadActor(decoded: DecodedIdToken): Promise<BackendActor> {
  const uid = decoded.uid;
  const email = (decoded.email || '').trim().toLowerCase();
  const tokenName = typeof decoded.name === 'string' ? decoded.name.trim().slice(0, 160) : '';
  const appOwnerEmail = getAppOwnerEmail();
  const isOwner = Boolean(email && email === appOwnerEmail && decoded.email_verified === true);

  if (!isSqlConfigured()) {
    throw new Error('Cloud SQL is not configured on the server.');
  }

  try {
    const existingRows = await sqlDb.select().from(users).where(eq(users.uid, uid)).limit(1);
    const existing = existingRows[0];

        if (existing) {
          const resolvedOwnerUid = isOwner
            ? uid
            : existing.ownerUid && existing.ownerUid.trim()
              ? existing.ownerUid.trim()
              : uid;
          const resolvedRole = isOwner ? 'admin' : normalizeRole(existing.role, 'admin');

          const [updated] = await sqlDb
            .update(users)
            .set({
              email: email || existing.email,
              displayName: existing.displayName || tokenName || email.split('@')[0] || 'User',
              role: resolvedRole,
              ownerUid: resolvedOwnerUid,
              ...(isOwner ? { hasOwnAdminAccount: true, activeAccountMode: 'own_admin' } : {}),
              lastLoginAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(users.uid, uid))
            .returning();

          return serializeUserRow(updated ?? existing);
        }

        // New user in PostgreSQL: check pre-authorized invitation by email unless App Owner
        let invitation: typeof roleInvitations.$inferSelect | undefined;
        if (!isOwner && email) {
          const invRows = await sqlDb
            .select()
            .from(roleInvitations)
            .where(eq(roleInvitations.email, email))
            .orderBy(desc(roleInvitations.createdAt))
            .limit(1);
          invitation = invRows[0];
        }

        const assignedRole: BackendSecurityRole = isOwner
          ? 'admin'
          : invitation
            ? normalizeRole(invitation.role, 'field_worker')
            : 'admin';
        const assignedOwnerUid = isOwner
          ? uid
          : invitation
            ? invitation.ownerUid?.trim() || invitation.invitedByUid || uid
            : uid;

        const scopedAssignments = invitation
          ? sanitizeScopedRoleAssignments(invitation.scopedRoleAssignments)
          : [];
        const hasTeamMember = hasRoleInProfileOrScopes(
          assignedRole,
          'team_member',
          scopedAssignments
        );
        const isOwnAdmin = isOwner || !invitation;

        const [inserted] = await sqlDb
          .insert(users)
          .values({
            uid,
            email,
            displayName:
              invitation?.displayName || tokenName || (email ? email.split('@')[0] : 'Portal User'),
            role: assignedRole,
            accessMode:
              assignedRole === 'admin'
                ? 'edit'
                : invitation?.accessMode === 'view_only'
                  ? 'view_only'
                  : 'edit',
            ownerUid: assignedOwnerUid,
            organizationId: assignedRole === 'admin' ? null : invitation?.organizationId ?? null,
            organizationName: assignedRole === 'admin' ? null : invitation?.organizationName ?? null,
            assignedOrganizationIds:
              assignedRole === 'admin'
                ? []
                : normalizeStringArray(invitation?.assignedOrganizationIds),
            assignedProjectIds:
              assignedRole === 'admin' ? [] : normalizeStringArray(invitation?.assignedProjectIds),
            assignedVillages: normalizeStringArray(invitation?.assignedVillages),
            assignedForms: assignedRole === 'admin' ? [] : normalizeStringArray(invitation?.assignedForms),
            assignedThemes:
              assignedRole === 'admin' ? [] : normalizeStringArray(invitation?.assignedThemes),
            viewForms: assignedRole === 'admin' ? [] : normalizeStringArray(invitation?.viewForms),
            editForms: assignedRole === 'admin' ? [] : normalizeStringArray(invitation?.editForms),
            hiddenForms: assignedRole === 'admin' ? [] : normalizeStringArray(invitation?.hiddenForms),
            canCreateTempForms: hasTeamMember ? Boolean(invitation?.canCreateTempForms) : false,
            canCreateFieldWorkers: hasTeamMember ? Boolean(invitation?.canCreateFieldWorkers) : false,
            canAssignVillagesToFieldWorkers: hasTeamMember
              ? Boolean(invitation?.canAssignVillagesToFieldWorkers)
              : false,
            workAssignmentRows: hasTeamMember
              ? sanitizeWorkAssignmentRows(invitation?.workAssignmentRows)
              : [],
            scopedRoleAssignments: scopedAssignments,
            hasOwnAdminAccount: isOwnAdmin,
            activeAccountMode: isOwnAdmin ? 'own_admin' : 'assigned_role',
            stateName: invitation?.stateName || 'Madhya Pradesh',
            districtName: invitation?.districtName || 'Mandla',
            isActive: true,
            lastLoginAt: new Date(),
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: users.uid,
            set: {
              email,
              lastLoginAt: new Date(),
              updatedAt: new Date(),
            },
          })
          .returning();

        return serializeUserRow(inserted);
  } catch (error) {
    console.error('Failed to resolve authenticated user in Cloud SQL:', error);
    const wrapped = new Error('Failed to load user access profile.', { cause: error }) as Error & {
      status?: number;
    };
    if (isTransientSqlError(error)) {
      wrapped.status = 503;
    }
    throw wrapped;
  }
}

async function verifyBearerToken(
  req: AuthRequest,
  res: Response
): Promise<DecodedIdToken | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token.' });
    return null;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty bearer token.' });
    return null;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
    return null;
  }

  const email = (decoded.email || '').trim().toLowerCase();
  const signInProvider = decoded.firebase?.sign_in_provider;
  const isVerified = decoded.email_verified === true || signInProvider === 'password';
  if (!email || !isVerified) {
    res.status(403).json({ error: 'Forbidden: A verified email account is required.' });
    return null;
  }

  if (!isSqlConfigured()) {
    res.status(503).json({ error: 'Cloud SQL database is not configured on this server.' });
    return null;
  }

  return decoded;
}

/**
 * Verifies Firebase Auth token without auto-creating a database user row.
 * Used for session check and pre-login invitation vs Own Admin choice routes.
 */
export const requireFirebaseUser = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const decoded = await verifyBearerToken(req, res);
  if (!decoded) return;
  req.user = decoded;
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const decoded = await verifyBearerToken(req, res);
  if (!decoded) return;

  try {
    const actor = await syncOrLoadActor(decoded);
    if (!actor.isActive) {
      res.status(403).json({ error: 'Forbidden: User account is deactivated.' });
      return;
    }
    req.user = decoded;
    req.actor = actor;
    next();
  } catch (error: any) {
    const status =
      typeof error?.status === 'number'
        ? error.status
        : isTransientSqlError(error)
          ? 503
          : 500;
    res.status(status).json({ error: error?.message || 'Unable to authenticate user profile.' });
  }
};

export function isSuperAdminRequest(req: AuthRequest): boolean {
  if (!req.user || !req.actor) return false;
  if (req.user.email_verified !== true) return false;
  if (!req.actor.isActive) return false;
  if (req.actor.role !== 'admin') return false;
  const tokenEmail = (req.user.email || '').trim().toLowerCase();
  const actorEmail = (req.actor.email || '').trim().toLowerCase();
  const ownerEmail = getAppOwnerEmail();
  return Boolean(ownerEmail && tokenEmail === ownerEmail && actorEmail === ownerEmail);
}

/**
 * Strict server-side SUPER_ADMIN (Platform Owner) authorization guard.
 * Blocks all non-owner requests (including L4 Organization Admins and field users)
 * with HTTP 403 Forbidden.
 */
export const requireSuperAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (!isSuperAdminRequest(req)) {
      res.status(403).json({
        error: 'Forbidden: Platform Owner (SUPER_ADMIN) authorization required.',
      });
      return;
    }
    next();
  });
};
