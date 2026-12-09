/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isSqlConfigured, sqlDb } from '../db/sqlPool.ts';
import { roleInvitations, users } from '../db/schema.ts';

export type BackendSecurityRole =
  | 'admin'
  | 'state_incharge'
  | 'project_manager'
  | 'team_member'
  | 'field_worker';

export interface BackendActor {
  uid: string;
  email: string;
  displayName: string;
  role: BackendSecurityRole;
  accessMode: 'edit' | 'view_only';
  ownerUid: string;
  organizationId: string | null;
  organizationName: string | null;
  assignedOrganizationIds: string[];
  assignedProjectIds: string[];
  assignedVillages: string[];
  assignedForms: string[];
  viewForms: string[];
  editForms: string[];
  hiddenForms: string[];
  stateName: string;
  districtName: string;
  isActive: boolean;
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

function getAppOwnerEmail(): string {
  return (process.env.VITE_APP_OWNER_EMAIL || 'vd6928@gmail.com').trim().toLowerCase();
}

function normalizeRole(raw: unknown, fallback: BackendSecurityRole = 'field_worker'): BackendSecurityRole {
  return typeof raw === 'string' && VALID_ROLES.has(raw as BackendSecurityRole)
    ? (raw as BackendSecurityRole)
    : fallback;
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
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
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.uid, uid))
        .returning();

      const row = updated ?? existing;
      return {
        uid: row.uid,
        email: row.email,
        displayName: row.displayName,
        role: normalizeRole(row.role, 'field_worker'),
        accessMode: row.accessMode === 'view_only' ? 'view_only' : 'edit',
        ownerUid: row.ownerUid?.trim() || row.uid,
        organizationId: row.organizationId ?? null,
        organizationName: row.organizationName ?? null,
        assignedOrganizationIds: normalizeStringArray(row.assignedOrganizationIds),
        assignedProjectIds: normalizeStringArray(row.assignedProjectIds),
        assignedVillages: normalizeStringArray(row.assignedVillages),
        assignedForms: normalizeStringArray(row.assignedForms),
        viewForms: normalizeStringArray(row.viewForms),
        editForms: normalizeStringArray(row.editForms),
        hiddenForms: normalizeStringArray(row.hiddenForms),
        stateName: row.stateName || 'Madhya Pradesh',
        districtName: row.districtName || 'Mandla',
        isActive: row.isActive !== false,
      };
    }

    // New user in PostgreSQL: check pre-authorized invitation by email unless App Owner
    let invitation: typeof roleInvitations.$inferSelect | undefined;
    if (!isOwner && email) {
      const invRows = await sqlDb
        .select()
        .from(roleInvitations)
        .where(eq(roleInvitations.email, email))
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

    const [inserted] = await sqlDb
      .insert(users)
      .values({
        uid,
        email,
        displayName:
          invitation?.displayName || tokenName || (email ? email.split('@')[0] : 'Portal User'),
        role: assignedRole,
        accessMode: invitation?.accessMode === 'view_only' ? 'view_only' : 'edit',
        ownerUid: assignedOwnerUid,
        organizationId: invitation?.organizationId ?? null,
        assignedOrganizationIds: normalizeStringArray(invitation?.assignedOrganizationIds),
        assignedProjectIds: normalizeStringArray(invitation?.assignedProjectIds),
        assignedVillages: normalizeStringArray(invitation?.assignedVillages),
        assignedForms: normalizeStringArray(invitation?.assignedForms),
        viewForms: normalizeStringArray(invitation?.viewForms),
        editForms: normalizeStringArray(invitation?.editForms),
        hiddenForms: normalizeStringArray(invitation?.hiddenForms),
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

    return {
      uid: inserted.uid,
      email: inserted.email,
      displayName: inserted.displayName,
      role: normalizeRole(inserted.role, 'field_worker'),
      accessMode: inserted.accessMode === 'view_only' ? 'view_only' : 'edit',
      ownerUid: inserted.ownerUid?.trim() || inserted.uid,
      organizationId: inserted.organizationId ?? null,
      organizationName: inserted.organizationName ?? null,
      assignedOrganizationIds: normalizeStringArray(inserted.assignedOrganizationIds),
      assignedProjectIds: normalizeStringArray(inserted.assignedProjectIds),
      assignedVillages: normalizeStringArray(inserted.assignedVillages),
      assignedForms: normalizeStringArray(inserted.assignedForms),
      viewForms: normalizeStringArray(inserted.viewForms),
      editForms: normalizeStringArray(inserted.editForms),
      hiddenForms: normalizeStringArray(inserted.hiddenForms),
      stateName: inserted.stateName || 'Madhya Pradesh',
      districtName: inserted.districtName || 'Mandla',
      isActive: inserted.isActive !== false,
    };
  } catch (error) {
    console.error('Failed to resolve authenticated user in Cloud SQL:', error);
    throw new Error('Failed to load user access profile.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty bearer token.' });
    return;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
    return;
  }

  const email = (decoded.email || '').trim().toLowerCase();
  const signInProvider = decoded.firebase?.sign_in_provider;
  const isVerified = decoded.email_verified === true || signInProvider === 'password';
  if (!email || !isVerified) {
    res.status(403).json({ error: 'Forbidden: A verified email account is required.' });
    return;
  }

  if (!isSqlConfigured()) {
    res.status(503).json({ error: 'Cloud SQL database is not configured on this server.' });
    return;
  }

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
    res.status(500).json({ error: error?.message || 'Unable to authenticate user profile.' });
  }
};
