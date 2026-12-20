/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  ensureFinanceSchemaOnDemand,
  ensureLandRecordsSchemaOnDemand,
  extractSqlErrorCode,
  sqlDb,
} from './sqlPool.ts';
import {
  beneficiaries,
  convergences,
  craActivities,
  cropCuttingLogs,
  cropDemoRecords,
  dropdownOptions,
  dugwellLogs,
  waterStorageStructures,
  swcWorks,
  financeBeneficiaryAccounts,
  financeBudgets,
  financeExpenses,
  financeGrants,
  financeMasters,
  financePurchaseOrders,
  financeVendorAccounts,
  financeWorkOrders,
  healthNutrition,
  kharifCropSurveys,
  landRecords,
  locationDirectory,
  netPlans,
  organizations,
  portalAuditLogs,
  portalCustomForms,
  portalProjects,
  rabiCropSurveys,
  rainfallLogs,
  roleInvitations,
  sprinklers,
  trainingsMeetings,
  users,
  waterBudgets,
  zaidCropSurveys,
  type SqlRoleInvitationRow,
  type SqlPortalAuditLogRow,
} from './schema.ts';
import {
  getAppOwnerEmail,
  normalizeRole,
  normalizeStringArray,
  serializeUserRow,
  type BackendActor,
  type BackendSecurityRole,
} from '../middleware/auth.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { HttpStatusError } from './beneficiariesSql.ts';
import {
  canControlDataEntryForTarget,
  canControlTeamMemberAccess,
  canManageTargetRole,
  getEffectiveAssignedOrgIds,
  getHighestRoleFromAssignments,
  hasOverlappingOrgScope,
  hasRoleInProfileOrScopes,
  isSameAccountIdentity,
  isValidAccessMode,
  isValidSecurityRole,
  ROLE_HIERARCHY,
  sanitizeScopedRoleAssignments,
  sanitizeWorkAssignmentRows,
  type AccessMode,
  type ScopedRoleAssignment,
  type SecurityRole,
} from '../lib/roles.ts';

function cleanStr(val: unknown, maxLen = 200, fallback = ''): string {
  if (typeof val === 'string') return val.trim().slice(0, maxLen);
  if (typeof val === 'number' && Number.isFinite(val)) return String(val).slice(0, maxLen);
  return fallback;
}

function cleanOptStr(val: unknown, maxLen = 200): string | null {
  if (typeof val === 'string' && val.trim().length > 0) return val.trim().slice(0, maxLen);
  return null;
}

function sanitizeVillages(input: unknown): string[] {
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

function sanitizeIdList(input: unknown, maxLen = 128, maxItems = 30): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().slice(0, maxLen);
    if (!clean || !/^[a-zA-Z0-9_:-]+$/.test(clean)) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeThemes(input: unknown): string[] {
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

export function serializeInvitationRow(row: SqlRoleInvitationRow) {
  const safeRole: SecurityRole = isValidSecurityRole(row.role) ? row.role : 'field_worker';
  const scopedRoleAssignments = sanitizeScopedRoleAssignments(row.scopedRoleAssignments);
  const hasTeamMember = hasRoleInProfileOrScopes(
    safeRole,
    'team_member',
    scopedRoleAssignments
  );
  const assignedOrganizationIds =
    safeRole === 'admin'
      ? []
      : sanitizeIdList([
          ...normalizeStringArray(row.assignedOrganizationIds),
          ...(row.organizationId ? [row.organizationId] : []),
          ...scopedRoleAssignments.map((a) => a.organizationId).filter(Boolean),
        ]);
  const primaryOrgId =
    safeRole === 'admin' ? null : row.organizationId || assignedOrganizationIds[0] || null;
  const assignedProjectIds =
    safeRole === 'admin'
      ? []
      : sanitizeIdList([
          ...normalizeStringArray(row.assignedProjectIds),
          ...scopedRoleAssignments.map((a) => a.projectId).filter(Boolean),
        ]);

  return {
    id: String(row.id),
    email: row.email,
    displayName: row.displayName || '',
    role: safeRole,
    accessMode: (safeRole === 'admin'
      ? 'edit'
      : isValidAccessMode(row.accessMode)
        ? row.accessMode
        : 'edit') as AccessMode,
    assignedForms: safeRole === 'admin' ? [] : sanitizeIdList(row.assignedForms, 80, 40),
    assignedThemes: safeRole === 'admin' ? [] : sanitizeThemes(row.assignedThemes),
    viewForms: safeRole === 'admin' ? [] : sanitizeIdList(row.viewForms, 80, 40),
    editForms: safeRole === 'admin' ? [] : sanitizeIdList(row.editForms, 80, 40),
    hiddenForms: safeRole === 'admin' ? [] : sanitizeIdList(row.hiddenForms, 80, 40),
    canCreateTempForms: hasTeamMember ? Boolean(row.canCreateTempForms) : false,
    canCreateFieldWorkers: hasTeamMember ? Boolean(row.canCreateFieldWorkers) : false,
    canAssignVillagesToFieldWorkers: hasTeamMember
      ? Boolean(row.canAssignVillagesToFieldWorkers)
      : false,
    workAssignmentRows: hasTeamMember
      ? sanitizeWorkAssignmentRows(row.workAssignmentRows)
      : [],
    scopedRoleAssignments,
    organizationId: primaryOrgId,
    organizationName: primaryOrgId ? row.organizationName ?? null : null,
    assignedOrganizationIds,
    assignedProjectIds,
    stateName: row.stateName || 'Madhya Pradesh',
    districtName: row.districtName || 'Mandla',
    assignedVillages: sanitizeVillages(row.assignedVillages),
    ownerAdminUid: row.ownerUid?.trim() || row.invitedByUid || '',
    invitedByUid: row.invitedByUid || '',
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
  };
}

export function serializeAuditLogRow(row: SqlPortalAuditLogRow) {
  return {
    id: row.id,
    actorUid: row.actorUid,
    actorEmail: row.actorEmail,
    actorRole: (isValidSecurityRole(row.actorRole)
      ? row.actorRole
      : 'field_worker') as SecurityRole,
    ownerAdminUid: row.ownerUid,
    projectId: row.projectId ?? null,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId ?? null,
    village: row.village ?? null,
    summary: row.summary,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
  };
}

async function findLatestInvitationForEmail(
  email: string,
  preferredOwnerUid?: string | null
): Promise<SqlRoleInvitationRow | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return null;
  const rows = await sqlDb
    .select()
    .from(roleInvitations)
    .where(eq(roleInvitations.email, cleanEmail))
    .orderBy(desc(roleInvitations.createdAt));

  if (rows.length === 0) return null;
  if (preferredOwnerUid && preferredOwnerUid.trim()) {
    const cleanPref = preferredOwnerUid.trim();
    const matched = rows.find((r) => (r.ownerUid || r.invitedByUid) === cleanPref);
    if (matched) return matched;
  }
  return rows[0];
}

export async function getAuthSessionSql(
  decoded: DecodedIdToken,
  preferredOwnerUid?: string | null
) {
  const uid = decoded.uid;
      const email = (decoded.email || '').trim().toLowerCase();
      const isOwner = Boolean(
        email && email === getAppOwnerEmail() && decoded.email_verified === true
      );

      const [userRows, invRow] = await Promise.all([
        sqlDb.select().from(users).where(eq(users.uid, uid)).limit(1),
        isOwner ? Promise.resolve(null) : findLatestInvitationForEmail(email, preferredOwnerUid),
      ]);

      const existingRow = userRows[0];
      let existingProfile = existingRow ? serializeUserRow(existingRow) : null;

      // Ensure the App Owner always stays elevated as active Admin on their own tenant
      if (isOwner && existingRow && existingRow.role !== 'admin') {
        const [promoted] = await sqlDb
          .update(users)
          .set({
            role: 'admin',
            ownerUid: uid,
            hasOwnAdminAccount: true,
            activeAccountMode: 'own_admin',
            updatedAt: new Date(),
          })
          .where(eq(users.uid, uid))
          .returning();
        if (promoted) {
          existingProfile = serializeUserRow(promoted);
        }
      }

      return {
        existingProfile,
        invitation: invRow ? serializeInvitationRow(invRow) : null,
      };
}

export async function touchUserLoginSql(
  decoded: DecodedIdToken,
  body: Record<string, unknown>
) {
  const uid = decoded.uid;
      const email = (decoded.email || '').trim().toLowerCase();
      const existingRows = await sqlDb.select().from(users).where(eq(users.uid, uid)).limit(1);
      const existing = existingRows[0];
      if (!existing) {
        return null;
      }
      if (existing.isActive === false) {
        return serializeUserRow(existing);
      }

      const fallbackName = cleanStr(
        body.displayName ?? decoded.name ?? email.split('@')[0],
        160,
        'User'
      );
      const photoUrl = cleanOptStr(body.photoUrl ?? decoded.picture, 500) ?? existing.photoUrl;
      let nextOwnerUid = existing.ownerUid?.trim() || '';
      if (!nextOwnerUid) {
        if (existing.role === 'admin' && existing.activeAccountMode !== 'assigned_role') {
          nextOwnerUid = uid;
        } else {
          const inv = await findLatestInvitationForEmail(email);
          nextOwnerUid = inv?.ownerUid?.trim() || inv?.invitedByUid || uid;
        }
      }

      const [updated] = await sqlDb
        .update(users)
        .set({
          email: email || existing.email,
          displayName: existing.displayName || fallbackName,
          photoUrl,
          ownerUid: nextOwnerUid,
          lastLoginAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.uid, uid))
        .returning();

      return serializeUserRow(updated ?? existing);
}

export async function activateOwnAdminSql(
  decoded: DecodedIdToken,
  body: Record<string, unknown>
) {
  const uid = decoded.uid;
  const email = (decoded.email || '').trim().toLowerCase();
  const cleanName = cleanStr(
    body.displayName ?? body.fullName ?? decoded.name ?? email.split('@')[0],
    160,
    'Admin'
  );
  const cleanMobile = cleanStr(body.mobileNo, 30, '');
  const cleanState = cleanStr(body.stateName, 120, 'Madhya Pradesh');
  const photoUrl = cleanOptStr(body.photoUrl ?? decoded.picture, 500);

  const existingRows = await sqlDb.select().from(users).where(eq(users.uid, uid)).limit(1);
  const existing = existingRows[0];

  if (existing) {
    if (existing.isActive === false) {
      return serializeUserRow(existing);
    }

    const nextDisplayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? cleanName
        : existing.displayName || cleanName;
    const nextMobile =
      typeof body.mobileNo === 'string' && body.mobileNo.trim()
        ? cleanMobile
        : existing.mobileNo || '';
    const nextState =
      typeof body.stateName === 'string' && body.stateName.trim()
        ? cleanState
        : existing.stateName || 'Madhya Pradesh';

    const [updated] = await sqlDb
      .update(users)
      .set({
        email: email || existing.email,
        displayName: nextDisplayName,
        mobileNo: nextMobile,
        stateName: nextState,
        photoUrl: photoUrl ?? existing.photoUrl,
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
        ownerUid: uid,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning();

    return serializeUserRow(updated);
  }

  const now = new Date();
  const [inserted] = await sqlDb
    .insert(users)
    .values({
      uid,
      email,
      displayName: cleanName,
      mobileNo: cleanMobile,
      photoUrl,
      role: 'admin',
      accessMode: 'edit',
      ownerUid: uid,
      organizationId: null,
      organizationName: null,
      assignedOrganizationIds: [],
      assignedProjectIds: [],
      stateName: cleanState,
      districtName: '',
      assignedVillages: [],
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
      hasOwnAdminAccount: true,
      activeAccountMode: 'own_admin',
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return serializeUserRow(inserted);
}

export async function activateAssignedRoleSql(
  decoded: DecodedIdToken,
  body: Record<string, unknown>
) {
  const uid = decoded.uid;
  const email = (decoded.email || '').trim().toLowerCase();
  const preferredOwner = cleanOptStr(body.ownerAdminUid, 128);
  const invIdRaw = cleanOptStr(body.invitationId, 64);

  let inv: SqlRoleInvitationRow | null = null;
  if (invIdRaw && /^\d+$/.test(invIdRaw)) {
    const byId = await sqlDb
      .select()
      .from(roleInvitations)
      .where(and(eq(roleInvitations.id, Number(invIdRaw)), eq(roleInvitations.email, email)))
      .limit(1);
    inv = byId[0] ?? null;
  }
  if (!inv) {
    inv = await findLatestInvitationForEmail(email, preferredOwner);
  }
  if (!inv) {
    throw new HttpStatusError(404, 'No assigned role was found for your email address.');
  }

  const serializedInv = serializeInvitationRow(inv);
  const role: SecurityRole = serializedInv.role;
  const resolvedOwnerUid = serializedInv.ownerAdminUid || serializedInv.invitedByUid || uid;
  const resolvedDisplayName = cleanStr(
    body.displayName ?? serializedInv.displayName ?? email.split('@')[0],
    160,
    'User'
  );
  const cleanMobile = cleanStr(body.mobileNo, 30, '');
  const resolvedState = cleanStr(
    body.stateName ?? serializedInv.stateName,
    120,
    serializedInv.stateName || 'Madhya Pradesh'
  );
  const resolvedDistrict = cleanStr(serializedInv.districtName, 120, 'Mandla');
  const photoUrl = cleanOptStr(body.photoUrl ?? decoded.picture, 500);

  const existingRows = await sqlDb.select().from(users).where(eq(users.uid, uid)).limit(1);
  const existing = existingRows[0];

  if (existing) {
    if (existing.isActive === false) {
      return serializeUserRow(existing);
    }

    const existingHasOwn =
      typeof existing.hasOwnAdminAccount === 'boolean'
        ? existing.hasOwnAdminAccount
        : existing.role === 'admin' && existing.activeAccountMode !== 'assigned_role';

    const [updated] = await sqlDb
      .update(users)
      .set({
        email: email || existing.email,
        displayName: existing.displayName || resolvedDisplayName,
        mobileNo: cleanMobile || existing.mobileNo || '',
        stateName: resolvedState || existing.stateName || '',
        districtName: resolvedDistrict || existing.districtName || '',
        photoUrl: photoUrl ?? existing.photoUrl,
        role,
        accessMode: serializedInv.accessMode,
        assignedForms: serializedInv.assignedForms,
        assignedThemes: serializedInv.assignedThemes,
        viewForms: serializedInv.viewForms,
        editForms: serializedInv.editForms,
        hiddenForms: serializedInv.hiddenForms,
        canCreateTempForms: serializedInv.canCreateTempForms,
        canCreateFieldWorkers: serializedInv.canCreateFieldWorkers,
        canAssignVillagesToFieldWorkers: serializedInv.canAssignVillagesToFieldWorkers,
        workAssignmentRows: serializedInv.workAssignmentRows,
        scopedRoleAssignments: serializedInv.scopedRoleAssignments,
        organizationId: serializedInv.organizationId,
        organizationName: serializedInv.organizationName,
        assignedOrganizationIds: serializedInv.assignedOrganizationIds,
        assignedProjectIds: serializedInv.assignedProjectIds,
        assignedVillages: serializedInv.assignedVillages,
        hasOwnAdminAccount: Boolean(existingHasOwn || body.preserveOwnAdminFlag),
        activeAccountMode: 'assigned_role',
        ownerUid: resolvedOwnerUid,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning();

    return serializeUserRow(updated);
  }

  const now = new Date();
  const [inserted] = await sqlDb
    .insert(users)
    .values({
      uid,
      email,
      displayName: resolvedDisplayName,
      mobileNo: cleanMobile,
      photoUrl,
      role,
      accessMode: serializedInv.accessMode,
      assignedForms: serializedInv.assignedForms,
      assignedThemes: serializedInv.assignedThemes,
      viewForms: serializedInv.viewForms,
      editForms: serializedInv.editForms,
      hiddenForms: serializedInv.hiddenForms,
      canCreateTempForms: serializedInv.canCreateTempForms,
      canCreateFieldWorkers: serializedInv.canCreateFieldWorkers,
      canAssignVillagesToFieldWorkers: serializedInv.canAssignVillagesToFieldWorkers,
      workAssignmentRows: serializedInv.workAssignmentRows,
      scopedRoleAssignments: serializedInv.scopedRoleAssignments,
      organizationId: serializedInv.organizationId,
      organizationName: serializedInv.organizationName,
      assignedOrganizationIds: serializedInv.assignedOrganizationIds,
      assignedProjectIds: serializedInv.assignedProjectIds,
      stateName: resolvedState,
      districtName: resolvedDistrict,
      assignedVillages: serializedInv.assignedVillages,
      hasOwnAdminAccount: Boolean(body.preserveOwnAdminFlag),
      activeAccountMode: 'assigned_role',
      ownerUid: resolvedOwnerUid,
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return serializeUserRow(inserted);
}

export async function backfillLegacyTenantOwnershipSql(actor: BackendActor): Promise<number> {
  if (actor.role !== 'admin' || actor.ownerUid !== actor.uid) {
    return 0;
  }

  const formTables = [
    beneficiaries,
    landRecords,
    craActivities,
    trainingsMeetings,
    healthNutrition,
    convergences,
    sprinklers,
    cropDemoRecords,
    waterBudgets,
    netPlans,
    rainfallLogs,
    dugwellLogs,
    waterStorageStructures,
    swcWorks,
    cropCuttingLogs,
    financeGrants,
    financeBudgets,
    financeExpenses,
    financeMasters,
    financeBeneficiaryAccounts,
    financeVendorAccounts,
    financeWorkOrders,
    financePurchaseOrders,
    kharifCropSurveys,
    rabiCropSurveys,
    zaidCropSurveys,
  ] as const;

  let updatedCount = 0;
  for (const tbl of formTables) {
    try {
      const res = await sqlDb
        .update(tbl)
        .set({ ownerUid: actor.uid })
        .where(and(isNull(tbl.ownerUid), eq(tbl.createdByUid, actor.uid)))
        .returning({ id: tbl.id });
      updatedCount += res.length;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      if (tbl === landRecords && (code === '42P01' || code === '42703')) {
        const healed = await ensureLandRecordsSchemaOnDemand();
        if (healed) {
          const res = await sqlDb
            .update(tbl)
            .set({ ownerUid: actor.uid })
            .where(and(isNull(tbl.ownerUid), eq(tbl.createdByUid, actor.uid)))
            .returning({ id: tbl.id });
          updatedCount += res.length;
        }
        continue;
      }
      if (
        (tbl === financeGrants ||
          tbl === financeBudgets ||
          tbl === financeExpenses ||
          tbl === financeMasters ||
          tbl === financeBeneficiaryAccounts ||
          tbl === financeVendorAccounts ||
          tbl === financeWorkOrders ||
          tbl === financePurchaseOrders) &&
        (code === '42P01' || code === '42703')
      ) {
        const healed = await ensureFinanceSchemaOnDemand();
        if (healed) {
          const res = await sqlDb
            .update(tbl)
            .set({ ownerUid: actor.uid })
            .where(and(isNull(tbl.ownerUid), eq(tbl.createdByUid, actor.uid)))
            .returning({ id: tbl.id });
          updatedCount += res.length;
        }
        continue;
      }
      throw err;
    }
  }
  return updatedCount;
}

export async function listUsersForActorSql(actor: BackendActor) {
  if (
    actor.role !== 'admin' &&
    actor.role !== 'state_incharge' &&
    actor.role !== 'project_manager' &&
    actor.role !== 'team_member'
  ) {
    return [actor];
  }

  const rows = await sqlDb
    .select()
    .from(users)
    .where(eq(users.ownerUid, actor.ownerUid))
    .orderBy(desc(users.createdAt));

  const tenantUsers = rows.map(serializeUserRow);
  const all = tenantUsers.some((u) => u.uid === actor.uid)
    ? tenantUsers
    : [actor, ...tenantUsers];

  if (actor.role === 'admin') {
    return all;
  }

  const actorOrgIds = getEffectiveAssignedOrgIds(actor);
  const actorProjectIds = Array.from(
    new Set((actor.assignedProjectIds || []).map((pid) => pid.trim()).filter(Boolean))
  );

  if (actor.role === 'state_incharge') {
    if (actorOrgIds.length === 0) return all;
    return all.filter((u) =>
      hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(u))
    );
  }

  if (actor.role === 'project_manager') {
    return all.filter((u) => {
      if (u.uid === actor.uid) return true;
      if (u.role !== 'team_member' && u.role !== 'field_worker') return false;
      if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(u))) return false;
      if (actorProjectIds.length > 0 && u.assignedProjectIds.length > 0) {
        return u.assignedProjectIds.some((pid) => actorProjectIds.includes(pid));
      }
      return true;
    });
  }

  // team_member — sees self, project peers/subordinates, and all field_workers in overlapping org & project scope
  return all.filter((u) => {
    if (u.uid === actor.uid) return true;
    if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(u))) return false;
    if (
      actorProjectIds.length > 0 &&
      u.assignedProjectIds.some((pid) => actorProjectIds.includes(pid))
    ) {
      return true;
    }
    if (u.role === 'field_worker') {
      if (actorProjectIds.length > 0 && u.assignedProjectIds.length > 0) {
        return u.assignedProjectIds.some((pid) => actorProjectIds.includes(pid));
      }
      return true;
    }
    return false;
  });
}

export async function listInvitationsForActorSql(actor: BackendActor) {
  if (
    actor.role !== 'admin' &&
    actor.role !== 'state_incharge' &&
    actor.role !== 'project_manager' &&
    actor.role !== 'team_member'
  ) {
    return [];
  }

  const rows = await sqlDb
    .select()
    .from(roleInvitations)
    .where(eq(roleInvitations.ownerUid, actor.ownerUid))
    .orderBy(desc(roleInvitations.createdAt));

  const all = rows.map(serializeInvitationRow);
  if (actor.role === 'admin') {
    return all;
  }

  const actorOrgIds = getEffectiveAssignedOrgIds(actor);
  const actorProjectIds = actor.assignedProjectIds || [];

  if (actor.role === 'state_incharge') {
    return all.filter(
      (inv) =>
        inv.role !== 'admin' &&
        hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(inv))
    );
  }

  if (actor.role === 'project_manager') {
    return all.filter((inv) => {
      if (inv.role !== 'team_member' && inv.role !== 'field_worker') return false;
      if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(inv))) return false;
      if (actorProjectIds.length > 0 && inv.assignedProjectIds.length > 0) {
        return inv.assignedProjectIds.some((pid) => actorProjectIds.includes(pid));
      }
      return true;
    });
  }

  // team_member
  const canManageFw = Boolean(
    actor.canCreateFieldWorkers || actor.canAssignVillagesToFieldWorkers
  );
  const cleanProjectIds = Array.from(
    new Set(actorProjectIds.map((pid) => pid.trim()).filter(Boolean))
  );
  return all.filter((inv) => {
    if (!hasOverlappingOrgScope(actorOrgIds, getEffectiveAssignedOrgIds(inv))) return false;
    const sharesProject =
      cleanProjectIds.length > 0 &&
      inv.assignedProjectIds.some((pid) => cleanProjectIds.includes(pid));
    if (sharesProject && inv.role === 'field_worker') return true;
    if (canManageFw && inv.role === 'field_worker') {
      if (cleanProjectIds.length > 0 && inv.assignedProjectIds.length > 0) {
        return sharesProject;
      }
      return true;
    }
    return false;
  });
}

function assertActorCanAssignRole(
  actor: BackendActor,
  targetRole: SecurityRole,
  options: { targetProjectIds?: string[]; targetOrgIds?: string[]; isNewCreation?: boolean } = {}
) {
  if (!canManageTargetRole(actor.role, targetRole, actor)) {
    throw new HttpStatusError(
      403,
      `Access denied: Your role cannot assign or manage ${targetRole} accounts.`
    );
  }
  if (actor.role === 'team_member') {
    if (options.isNewCreation && !actor.canCreateFieldWorkers) {
      throw new HttpStatusError(
        403,
        'Access denied: You only have permission to assign villages to existing Field Workers.'
      );
    }
  }
  if (actor.role !== 'admin') {
    const actorOrgIds = getEffectiveAssignedOrgIds(actor);
    const targetOrgIds = options.targetOrgIds || [];
    if (
      actorOrgIds.length > 0 &&
      targetOrgIds.length > 0 &&
      !targetOrgIds.every((id) => actorOrgIds.includes(id))
    ) {
      throw new HttpStatusError(
        403,
        'Access denied: Target organizations must stay within your assigned organizations.'
      );
    }
    const actorProjIds = actor.assignedProjectIds || [];
    const targetProjIds = options.targetProjectIds || [];
    if (
      (actor.role === 'project_manager' || actor.role === 'team_member') &&
      actorProjIds.length > 0 &&
      targetProjIds.length > 0 &&
      !targetProjIds.every((id) => actorProjIds.includes(id))
    ) {
      throw new HttpStatusError(
        403,
        'Access denied: Target projects must stay within your assigned projects.'
      );
    }
  }
}

export async function inviteOrUpdateUserRoleSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const normalizedEmail = cleanStr(body.email, 200).toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new HttpStatusError(400, 'A valid email address is required.');
  }

  const targetRole: SecurityRole = isValidSecurityRole(body.role)
    ? body.role
    : 'field_worker';
  const cleanScopedRoleAssignments = sanitizeScopedRoleAssignments(body.scopedRoleAssignments ?? []);
  const hasTeamMemberRole = hasRoleInProfileOrScopes(
    targetRole,
    'team_member',
    cleanScopedRoleAssignments
  );
  const hasVillageScopedRole =
    hasTeamMemberRole ||
    hasRoleInProfileOrScopes(targetRole, 'field_worker', cleanScopedRoleAssignments);

  const cleanVillages = hasVillageScopedRole ? sanitizeVillages(body.assignedVillages) : [];
  const cleanOrgIds =
    targetRole === 'admin'
      ? []
      : sanitizeIdList([
          ...(Array.isArray(body.assignedOrganizationIds) ? body.assignedOrganizationIds : []),
          ...(typeof body.organizationId === 'string' && body.organizationId.trim()
            ? [body.organizationId.trim()]
            : []),
          ...cleanScopedRoleAssignments.map((a) => a.organizationId).filter(Boolean),
        ]);
  const cleanOrgId = targetRole === 'admin' ? null : cleanOrgIds[0] ?? null;
  const cleanOrgName =
    cleanOrgId && typeof body.organizationName === 'string' && body.organizationName.trim()
      ? body.organizationName.trim().slice(0, 200)
      : null;
  const cleanProjectIds =
    targetRole === 'admin'
      ? []
      : sanitizeIdList([
          ...(Array.isArray(body.assignedProjectIds) ? body.assignedProjectIds : []),
          ...cleanScopedRoleAssignments.map((a) => a.projectId).filter(Boolean),
        ]);

  assertActorCanAssignRole(actor, targetRole, {
    targetOrgIds: cleanOrgIds,
    targetProjectIds: cleanProjectIds,
    isNewCreation: true,
  });

  const cleanAccessMode: AccessMode =
    targetRole === 'admin'
      ? 'edit'
      : isValidAccessMode(body.accessMode)
        ? body.accessMode
        : 'edit';
  const cleanForms = targetRole === 'admin' ? [] : sanitizeIdList(body.assignedForms, 80, 40);
  const cleanThemes = targetRole === 'admin' ? [] : sanitizeThemes(body.assignedThemes);
  const cleanViewForms = targetRole === 'admin' ? [] : sanitizeIdList(body.viewForms, 80, 40);
  const cleanEditForms = targetRole === 'admin' ? [] : sanitizeIdList(body.editForms, 80, 40);
  const cleanHiddenForms = targetRole === 'admin' ? [] : sanitizeIdList(body.hiddenForms, 80, 40);
  const cleanCanCreateTempForms = hasTeamMemberRole ? Boolean(body.canCreateTempForms) : false;
  const cleanCanCreateFieldWorkers = hasTeamMemberRole
    ? Boolean(body.canCreateFieldWorkers)
    : false;
  const cleanCanAssignVillagesToFieldWorkers = hasTeamMemberRole
    ? Boolean(body.canAssignVillagesToFieldWorkers)
    : false;
  const cleanWorkAssignmentRows = hasTeamMemberRole
    ? sanitizeWorkAssignmentRows(body.workAssignmentRows ?? [])
    : [];

  const displayName = cleanStr(body.displayName, 160, normalizedEmail.split('@')[0] || 'User');
  const stateName = cleanStr(body.stateName, 120, 'Madhya Pradesh');
  const districtName = cleanStr(body.districtName, 120, 'Mandla');
  const now = new Date();

  const existingInvRows = await sqlDb
    .select()
    .from(roleInvitations)
    .where(
      and(
        eq(roleInvitations.ownerUid, actor.ownerUid),
        eq(roleInvitations.email, normalizedEmail)
      )
    )
    .limit(1);

  const invCommon = {
    displayName,
    role: targetRole,
    accessMode: cleanAccessMode,
    ownerUid: actor.ownerUid,
    organizationId: cleanOrgId,
    organizationName: cleanOrgName,
    assignedOrganizationIds: cleanOrgIds,
    assignedProjectIds: cleanProjectIds,
    stateName,
    districtName,
    assignedVillages: cleanVillages,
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
    invitedByUid: actor.uid,
    updatedAt: now,
  };

  let savedInv: SqlRoleInvitationRow;
  if (existingInvRows[0]) {
    const [updatedInv] = await sqlDb
      .update(roleInvitations)
      .set(invCommon)
      .where(eq(roleInvitations.id, existingInvRows[0].id))
      .returning();
    savedInv = updatedInv;
  } else {
    const [insertedInv] = await sqlDb
      .insert(roleInvitations)
      .values({
        email: normalizedEmail,
        ...invCommon,
        createdAt: now,
      })
      .returning();
    savedInv = insertedInv;
  }

  // Also check if user already exists inside this admin tenant
  const existingUserRows = await sqlDb
    .select()
    .from(users)
    .where(and(eq(users.ownerUid, actor.ownerUid), eq(users.email, normalizedEmail)))
    .limit(1);
  const existingUser = existingUserRows[0];

  if (existingUser) {
    const current = serializeUserRow(existingUser);
    if (current.role === 'admin' && current.hasOwnAdminAccount && targetRole !== 'admin') {
      return {
        kind: 'invitation_saved' as const,
        invitation: serializeInvitationRow(savedInv),
      };
    }

    if (current.role === 'admin' && current.isActive && targetRole !== 'admin') {
      const otherAdmins = await sqlDb
        .select({ uid: users.uid })
        .from(users)
        .where(
          and(
            eq(users.ownerUid, actor.ownerUid),
            eq(users.role, 'admin'),
            eq(users.isActive, true),
            ne(users.uid, current.uid)
          )
        )
        .limit(1);
      if (otherAdmins.length === 0) {
        throw new HttpStatusError(409, 'LAST_ADMIN_GUARD');
      }
    }

    const [updatedUser] = await sqlDb
      .update(users)
      .set({
        displayName: displayName || current.displayName,
        role: targetRole,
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
        stateName: stateName || current.stateName,
        districtName: districtName || current.districtName,
        assignedVillages: cleanVillages,
        activeAccountMode: 'assigned_role',
        ownerUid: actor.ownerUid,
        isActive: true,
        updatedAt: now,
      })
      .where(eq(users.uid, existingUser.uid))
      .returning();

    return {
      kind: 'user_updated' as const,
      user: serializeUserRow(updatedUser),
    };
  }

  return {
    kind: 'invitation_saved' as const,
    invitation: serializeInvitationRow(savedInv),
  };
}

export async function deleteRoleInvitationSql(actor: BackendActor, idInput: string): Promise<boolean> {
  if (actor.role !== 'admin' && actor.role !== 'state_incharge' && actor.role !== 'project_manager') {
    throw new HttpStatusError(403, 'Access denied: Only Admins or Managers can delete invitations.');
  }

  const cleanId = cleanStr(idInput, 128);
  if (!/^\d+$/.test(cleanId)) {
    throw new HttpStatusError(400, 'Invalid invitation ID.');
  }

  const existingRows = await sqlDb
    .select()
    .from(roleInvitations)
    .where(and(eq(roleInvitations.id, Number(cleanId)), eq(roleInvitations.ownerUid, actor.ownerUid)))
    .limit(1);
  const existing = existingRows[0];
  if (!existing) {
    return false;
  }

  const inv = serializeInvitationRow(existing);
  assertActorCanAssignRole(actor, inv.role, {
    targetOrgIds: inv.assignedOrganizationIds,
    targetProjectIds: inv.assignedProjectIds,
  });

  await sqlDb.delete(roleInvitations).where(eq(roleInvitations.id, existing.id));
  return true;
}

function isPlatformOwnerAccount(target: {
  email?: string | null;
  isPlatformOwner?: boolean | null;
}): boolean {
  if (target.isPlatformOwner === true) return true;
  const email = typeof target.email === 'string' ? target.email.trim().toLowerCase() : '';
  return Boolean(email && email === getAppOwnerEmail());
}

function syncScopedAssignmentsAccessMode(
  assignments: ScopedRoleAssignment[] | undefined | null,
  nextAccessMode: AccessMode
): ScopedRoleAssignment[] {
  if (!Array.isArray(assignments) || assignments.length === 0) return [];
  return assignments.map((item) => ({
    ...item,
    accessMode: item.role === 'admin' ? 'edit' : nextAccessMode,
  }));
}

async function syncFirebaseAuthDisabledState(uid: string, isActive: boolean): Promise<void> {
  try {
    await adminAuth.updateUser(uid, { disabled: !isActive });
  } catch {
    // Best-effort sync; Cloud SQL users.isActive is the authoritative guard in requireAuth.
  }
}

export async function updateTeamMemberAccessControlsSql(
  actor: BackendActor,
  targetUserUid: string,
  payload: Record<string, unknown>
) {
  const cleanTargetUid = cleanStr(targetUserUid, 128);
  if (!cleanTargetUid) {
    throw new HttpStatusError(400, 'Invalid user ID.');
  }

  const hasIsActive = typeof payload.isActive === 'boolean';
  const hasAccessMode = payload.accessMode !== undefined;
  if (!hasIsActive && !hasAccessMode) {
    throw new HttpStatusError(400, 'Either isActive or accessMode must be provided.');
  }
  if (hasAccessMode && !isValidAccessMode(payload.accessMode)) {
    throw new HttpStatusError(400, 'Invalid accessMode. Expected "edit" or "view_only".');
  }

  const existingRows = await sqlDb
    .select()
    .from(users)
    .where(and(eq(users.uid, cleanTargetUid), eq(users.ownerUid, actor.ownerUid)))
    .limit(1);
  const existing = existingRows[0];
  if (!existing) {
    throw new HttpStatusError(404, 'User not found in your workspace.');
  }

  const current = serializeUserRow(existing);
  const appOwnerEmail = getAppOwnerEmail();

  if (isSameAccountIdentity(actor, current)) {
    throw new HttpStatusError(
      403,
      'Self-deactivation or modifying your own portal/data entry access is strictly prohibited.'
    );
  }

  if (isPlatformOwnerAccount(current)) {
    throw new HttpStatusError(
      403,
      'Super Admin account is protected and cannot be deactivated or restricted.'
    );
  }

  if (!canControlTeamMemberAccess(actor, current, { appOwnerEmail })) {
    throw new HttpStatusError(
      403,
      'Access denied: You can only activate or deactivate portal access and data entry permission for your subordinate team within your assigned scope.'
    );
  }

  if (hasAccessMode && !canControlDataEntryForTarget(actor, current, { appOwnerEmail })) {
    throw new HttpStatusError(
      403,
      'Access denied: Data entry permission toggle is only available for subordinate team roles below Admin.'
    );
  }

  const nextActive = hasIsActive ? Boolean(payload.isActive) : current.isActive;
  const nextAccessMode: AccessMode = hasAccessMode
    ? (payload.accessMode as AccessMode)
    : current.accessMode;

  if (current.role === 'admin' && current.isActive && !nextActive) {
    const otherAdmins = await sqlDb
      .select({ uid: users.uid })
      .from(users)
      .where(
        and(
          eq(users.ownerUid, actor.ownerUid),
          eq(users.role, 'admin'),
          eq(users.isActive, true),
          ne(users.uid, current.uid)
        )
      )
      .limit(1);
    if (otherAdmins.length === 0) {
      throw new HttpStatusError(409, 'LAST_ADMIN_GUARD');
    }
  }

  const nextScopedRoleAssignments = hasAccessMode
    ? syncScopedAssignmentsAccessMode(current.scopedRoleAssignments, nextAccessMode)
    : current.scopedRoleAssignments ?? [];

  const now = new Date();
  const [updated] = await sqlDb
    .update(users)
    .set({
      isActive: nextActive,
      accessMode: current.role === 'admin' ? 'edit' : nextAccessMode,
      scopedRoleAssignments: nextScopedRoleAssignments,
      updatedAt: now,
    })
    .where(and(eq(users.uid, current.uid), eq(users.ownerUid, actor.ownerUid)))
    .returning();

  if (hasIsActive && nextActive !== current.isActive) {
    await syncFirebaseAuthDisabledState(current.uid, nextActive);
  }

  const changeParts: string[] = [];
  if (hasIsActive) {
    changeParts.push(`Portal Access ${nextActive ? 'Activated' : 'Deactivated'}`);
  }
  if (hasAccessMode) {
    changeParts.push(
      `Data Entry Permission ${nextAccessMode === 'edit' ? 'Activated' : 'Deactivated (View Only)'}`
    );
  }

  try {
    await sqlDb.insert(portalAuditLogs).values({
      id: crypto.randomUUID(),
      ownerUid: actor.ownerUid,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      projectId:
        current.assignedProjectIds.length === 1 ? current.assignedProjectIds[0] : null,
      action: 'ROLE_CHANGE',
      resourceType: 'user_security',
      resourceId: current.uid,
      village: null,
      summary: `${changeParts.join(' · ')} for ${current.email} (${current.role}) by ${actor.email} (${actor.role})`,
      createdAt: now,
    });
  } catch {
    // Audit log insert failure should not roll back a completed security update.
  }

  return serializeUserRow(updated);
}

export async function updateUserSecurityProfileSql(
  actor: BackendActor,
  targetUserUid: string,
  updates: Record<string, unknown>
) {
  const cleanTargetUid = cleanStr(targetUserUid, 128);
  if (!cleanTargetUid) {
    throw new HttpStatusError(400, 'Invalid user ID.');
  }

  const existingRows = await sqlDb
    .select()
    .from(users)
    .where(and(eq(users.uid, cleanTargetUid), eq(users.ownerUid, actor.ownerUid)))
    .limit(1);
  const existing = existingRows[0];
  if (!existing) {
    throw new HttpStatusError(404, 'User not found in your workspace.');
  }

  const current = serializeUserRow(existing);
  const appOwnerEmail = getAppOwnerEmail();
  const isSelfTarget = isSameAccountIdentity(actor, current);
  const isSuperAdminTarget = isPlatformOwnerAccount(current);

  if (isSuperAdminTarget && !isSelfTarget) {
    throw new HttpStatusError(
      403,
      'Super Admin account is protected and cannot be modified or deactivated.'
    );
  }

  if (updates.onlyVillagesUpdate) {
    if (!canManageTargetRole(actor.role, current.role, actor)) {
      throw new HttpStatusError(403, 'Access denied: You cannot assign villages to this user.');
    }
    if (actor.role === 'team_member' && current.role !== 'field_worker') {
      throw new HttpStatusError(403, 'Team Members can only assign villages to Field Workers.');
    }
    const cleanVillages = sanitizeVillages(updates.assignedVillages ?? []);
    const [updated] = await sqlDb
      .update(users)
      .set({
        assignedVillages: cleanVillages,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, current.uid))
      .returning();
    return serializeUserRow(updated);
  }

  const nextRole: SecurityRole = isValidSecurityRole(updates.role)
    ? updates.role
    : current.role;
  const nextActive = updates.isActive !== undefined ? Boolean(updates.isActive) : current.isActive;
  const nextAccessModeCandidate: AccessMode =
    nextRole === 'admin'
      ? 'edit'
      : updates.accessMode !== undefined
        ? isValidAccessMode(updates.accessMode)
          ? updates.accessMode
          : 'edit'
        : current.accessMode;

  // Strictly block self-deactivation and self-restriction for ALL roles (Super Admin, Admin, State Incharge, Project Manager, Team Member)
  if (isSelfTarget) {
    if (updates.isActive !== undefined && nextActive !== current.isActive) {
      throw new HttpStatusError(
        403,
        'Self-deactivation or toggling your own portal access is strictly prohibited.'
      );
    }
    if (updates.accessMode !== undefined && nextAccessModeCandidate !== current.accessMode) {
      throw new HttpStatusError(
        403,
        'Modifying your own data entry permission is strictly prohibited.'
      );
    }
    if (isSuperAdminTarget && (nextRole !== 'admin' || !nextActive)) {
      throw new HttpStatusError(
        403,
        'Super Admin account cannot be demoted or deactivated.'
      );
    }
  }

  // Strictly prevent non-admin peers from activating/deactivating portal access or data entry of equal/higher roles
  const isTogglingPortalAccess =
    updates.isActive !== undefined && nextActive !== current.isActive;
  const isTogglingDataEntry =
    updates.accessMode !== undefined && nextAccessModeCandidate !== current.accessMode;
  if (
    (isTogglingPortalAccess || isTogglingDataEntry) &&
    !canControlTeamMemberAccess(actor, current, { appOwnerEmail })
  ) {
    throw new HttpStatusError(
      403,
      'Access denied: You can only activate or deactivate portal access and data entry permission for subordinate team members in your scope.'
    );
  }

  assertActorCanAssignRole(actor, current.role);
  if (nextRole !== current.role) {
    assertActorCanAssignRole(actor, nextRole);
  }

  if (
    current.role === 'admin' &&
    current.isActive &&
    (nextRole !== 'admin' || !nextActive)
  ) {
    const otherAdmins = await sqlDb
      .select({ uid: users.uid })
      .from(users)
      .where(
        and(
          eq(users.ownerUid, actor.ownerUid),
          eq(users.role, 'admin'),
          eq(users.isActive, true),
          ne(users.uid, current.uid)
        )
      )
      .limit(1);
    if (otherAdmins.length === 0) {
      throw new HttpStatusError(409, 'LAST_ADMIN_GUARD');
    }
  }

  const rawNextScopedRoleAssignments =
    updates.scopedRoleAssignments !== undefined
      ? sanitizeScopedRoleAssignments(updates.scopedRoleAssignments)
      : current.scopedRoleAssignments ?? [];
  const nextScopedRoleAssignments =
    updates.accessMode !== undefined && updates.scopedRoleAssignments === undefined
      ? syncScopedAssignmentsAccessMode(rawNextScopedRoleAssignments, nextAccessModeCandidate)
      : rawNextScopedRoleAssignments;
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
      : sanitizeIdList([
          ...(updates.assignedOrganizationIds !== undefined
            ? Array.isArray(updates.assignedOrganizationIds)
              ? updates.assignedOrganizationIds
              : []
            : updates.organizationId !== undefined
              ? typeof updates.organizationId === 'string' && updates.organizationId.trim()
                ? [updates.organizationId.trim()]
                : []
              : getEffectiveAssignedOrgIds(current)),
          ...nextScopedRoleAssignments.map((a) => a.organizationId).filter(Boolean),
        ]);
  const nextOrgId = nextRole === 'admin' ? null : nextOrgIds[0] ?? null;
  const nextOrgName = nextOrgId
    ? updates.organizationName !== undefined
      ? cleanOptStr(updates.organizationName, 200)
      : current.organizationName ?? null
    : null;
  const nextProjectIds =
    nextRole === 'admin'
      ? []
      : sanitizeIdList([
          ...(updates.assignedProjectIds !== undefined
            ? Array.isArray(updates.assignedProjectIds)
              ? updates.assignedProjectIds
              : []
            : current.assignedProjectIds ?? []),
          ...nextScopedRoleAssignments.map((a) => a.projectId).filter(Boolean),
        ]);

  if (actor.role !== 'admin') {
    assertActorCanAssignRole(actor, nextRole, {
      targetOrgIds: nextOrgIds,
      targetProjectIds: nextProjectIds,
    });
  }

  const nextAccessMode: AccessMode = nextAccessModeCandidate;

  const [updated] = await sqlDb
    .update(users)
    .set({
      role: nextRole,
      accessMode: nextAccessMode,
      assignedForms:
        nextRole === 'admin'
          ? []
          : updates.assignedForms !== undefined
            ? sanitizeIdList(updates.assignedForms, 80, 40)
            : current.assignedForms,
      assignedThemes:
        nextRole === 'admin'
          ? []
          : updates.assignedThemes !== undefined
            ? sanitizeThemes(updates.assignedThemes)
            : current.assignedThemes,
      viewForms:
        nextRole === 'admin'
          ? []
          : updates.viewForms !== undefined
            ? sanitizeIdList(updates.viewForms, 80, 40)
            : current.viewForms,
      editForms:
        nextRole === 'admin'
          ? []
          : updates.editForms !== undefined
            ? sanitizeIdList(updates.editForms, 80, 40)
            : current.editForms,
      hiddenForms:
        nextRole === 'admin'
          ? []
          : updates.hiddenForms !== undefined
            ? sanitizeIdList(updates.hiddenForms, 80, 40)
            : current.hiddenForms,
      canCreateTempForms: hasTeamMemberRole
        ? updates.canCreateTempForms !== undefined
          ? Boolean(updates.canCreateTempForms)
          : current.canCreateTempForms
        : false,
      canCreateFieldWorkers: hasTeamMemberRole
        ? updates.canCreateFieldWorkers !== undefined
          ? Boolean(updates.canCreateFieldWorkers)
          : current.canCreateFieldWorkers
        : false,
      canAssignVillagesToFieldWorkers: hasTeamMemberRole
        ? updates.canAssignVillagesToFieldWorkers !== undefined
          ? Boolean(updates.canAssignVillagesToFieldWorkers)
          : current.canAssignVillagesToFieldWorkers
        : false,
      workAssignmentRows: hasTeamMemberRole
        ? updates.workAssignmentRows !== undefined
          ? sanitizeWorkAssignmentRows(updates.workAssignmentRows)
          : current.workAssignmentRows
        : [],
      scopedRoleAssignments: nextScopedRoleAssignments,
      organizationId: nextOrgId,
      organizationName: nextOrgName,
      assignedOrganizationIds: nextOrgIds,
      assignedProjectIds: nextProjectIds,
      stateName:
        updates.stateName !== undefined
          ? cleanStr(updates.stateName, 120)
          : current.stateName,
      districtName:
        updates.districtName !== undefined
          ? cleanStr(updates.districtName, 120)
          : current.districtName,
      assignedVillages: nextVillages,
      isActive: nextActive,
      displayName:
        updates.displayName !== undefined
          ? cleanStr(updates.displayName, 160, current.displayName)
          : current.displayName,
      updatedAt: new Date(),
    })
    .where(eq(users.uid, current.uid))
    .returning();

  if (isTogglingPortalAccess) {
    await syncFirebaseAuthDisabledState(current.uid, nextActive);
  }

  return serializeUserRow(updated);
}

export async function syncProjectAssignmentToUserSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const normalizedEmail = cleanStr(body.email, 200).toLowerCase();
  const cleanProjectId = cleanStr(body.projectId, 128);
  const incomingVillages = sanitizeVillages(body.assignedVillages ?? []);
  const targetRole: SecurityRole = isValidSecurityRole(body.role) ? body.role : 'field_worker';
  const replaceVillages = Boolean(body.replaceVillages);
  const onlyVillagesUpdate = Boolean(body.onlyVillagesUpdate);

  if (!normalizedEmail || !cleanProjectId) {
    throw new HttpStatusError(400, 'Email and Project ID are required.');
  }

  assertActorCanAssignRole(actor, targetRole, {
    targetProjectIds: [cleanProjectId],
    isNewCreation: !onlyVillagesUpdate,
  });

  const existingUserRows = await sqlDb
    .select()
    .from(users)
    .where(and(eq(users.ownerUid, actor.ownerUid), eq(users.email, normalizedEmail)))
    .limit(1);
  const existingUserRow = existingUserRows[0];

  if (existingUserRow) {
    const current = serializeUserRow(existingUserRow);
    if (onlyVillagesUpdate && current.role === 'field_worker') {
      const mergedVillages = replaceVillages
        ? incomingVillages
        : sanitizeVillages([...current.assignedVillages, ...incomingVillages]);
      const updated = await updateUserSecurityProfileSql(actor, current.uid, {
        assignedVillages: mergedVillages,
        onlyVillagesUpdate: true,
      });
      return { kind: 'user_updated' as const, user: updated };
    }

    if (!(current.role === 'admin' && current.hasOwnAdminAccount && targetRole !== 'admin')) {
      const existingScoped = sanitizeScopedRoleAssignments(current.scopedRoleAssignments ?? []);
      const cleanOrgForProject = cleanStr(body.organizationId, 128);
      const hasOtherProjects = current.assignedProjectIds.some((pid) => pid !== cleanProjectId);
      const shouldStoreScoped =
        existingScoped.length > 0 || (hasOtherProjects && current.role !== targetRole);

      let mergedScopedRoles = existingScoped;
      if (shouldStoreScoped && cleanProjectId) {
        const upserted: ScopedRoleAssignment = {
          id: `scope_proj_${cleanProjectId}`,
          organizationId: cleanOrgForProject,
          organizationName: cleanStr(body.organizationName, 200),
          projectId: cleanProjectId,
          projectName: '',
          role: targetRole,
          accessMode: isValidAccessMode(body.accessMode)
            ? body.accessMode
            : current.accessMode || 'edit',
        };
        mergedScopedRoles = sanitizeScopedRoleAssignments([
          ...existingScoped.filter((a) => a.projectId !== cleanProjectId),
          upserted,
        ]);
      }

      const effectiveRole: SecurityRole =
        current.role === 'admin' || current.role === 'state_incharge'
          ? current.role
          : getHighestRoleFromAssignments(targetRole, [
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
          : sanitizeIdList([...current.assignedProjectIds, cleanProjectId]);

      const hasVillageScopedRole =
        hasRoleInProfileOrScopes(effectiveRole, 'field_worker', mergedScopedRoles) ||
        hasRoleInProfileOrScopes(effectiveRole, 'team_member', mergedScopedRoles);

      const mergedVillages = hasVillageScopedRole
        ? replaceVillages
          ? incomingVillages
          : sanitizeVillages([...current.assignedVillages, ...incomingVillages])
        : [];

      const mergedOrgIds =
        effectiveRole === 'admin'
          ? []
          : sanitizeIdList([
              ...getEffectiveAssignedOrgIds(current),
              ...(cleanOrgForProject ? [cleanOrgForProject] : []),
            ]);

      const updated = await updateUserSecurityProfileSql(actor, current.uid, {
        role: effectiveRole,
        scopedRoleAssignments: mergedScopedRoles,
        accessMode: body.accessMode !== undefined ? body.accessMode : current.accessMode,
        assignedForms: body.assignedForms !== undefined ? body.assignedForms : current.assignedForms,
        assignedThemes:
          body.assignedThemes !== undefined ? body.assignedThemes : current.assignedThemes,
        viewForms: body.viewForms !== undefined ? body.viewForms : current.viewForms,
        editForms: body.editForms !== undefined ? body.editForms : current.editForms,
        hiddenForms: body.hiddenForms !== undefined ? body.hiddenForms : current.hiddenForms,
        canCreateTempForms:
          body.canCreateTempForms !== undefined
            ? body.canCreateTempForms
            : current.canCreateTempForms,
        canCreateFieldWorkers:
          body.canCreateFieldWorkers !== undefined
            ? body.canCreateFieldWorkers
            : current.canCreateFieldWorkers,
        canAssignVillagesToFieldWorkers:
          body.canAssignVillagesToFieldWorkers !== undefined
            ? body.canAssignVillagesToFieldWorkers
            : current.canAssignVillagesToFieldWorkers,
        workAssignmentRows:
          body.workAssignmentRows !== undefined
            ? body.workAssignmentRows
            : current.workAssignmentRows,
        displayName: current.displayName || cleanStr(body.displayName, 160),
        organizationId: mergedOrgIds[0] ?? null,
        organizationName:
          mergedOrgIds.length > 1
            ? `${mergedOrgIds.length} Organizations`
            : cleanOptStr(body.organizationName, 200) ?? current.organizationName ?? null,
        assignedOrganizationIds: mergedOrgIds,
        assignedProjectIds: mergedProjectIds,
        assignedVillages: mergedVillages,
        stateName: cleanStr(body.stateName, 120) || current.stateName,
        districtName: cleanStr(body.districtName, 120) || current.districtName,
      });
      return { kind: 'user_updated' as const, user: updated };
    }
  }

  // Merge onto or create invitation
  const existingInvRows = await sqlDb
    .select()
    .from(roleInvitations)
    .where(
      and(
        eq(roleInvitations.ownerUid, actor.ownerUid),
        eq(roleInvitations.email, normalizedEmail)
      )
    )
    .limit(1);
  const existingInv = existingInvRows[0] ? serializeInvitationRow(existingInvRows[0]) : null;

  if (onlyVillagesUpdate && existingInv && existingInv.role === 'field_worker') {
    const mergedVillages = replaceVillages
      ? incomingVillages
      : sanitizeVillages([...existingInv.assignedVillages, ...incomingVillages]);
    const [updatedInv] = await sqlDb
      .update(roleInvitations)
      .set({ assignedVillages: mergedVillages, updatedAt: new Date() })
      .where(eq(roleInvitations.id, Number(existingInv.id)))
      .returning();
    return { kind: 'invitation_saved' as const, invitation: serializeInvitationRow(updatedInv) };
  }

  const existingInvScoped = sanitizeScopedRoleAssignments(
    existingInv?.scopedRoleAssignments ?? []
  );
  const invHasOtherProjects = Boolean(
    existingInv?.assignedProjectIds?.some((pid) => pid !== cleanProjectId)
  );
  const cleanOrgForInvProject = cleanStr(body.organizationId, 128);
  let mergedInvScoped = existingInvScoped;
  if (
    (existingInvScoped.length > 0 ||
      (invHasOtherProjects && existingInv && existingInv.role !== targetRole)) &&
    cleanProjectId
  ) {
    mergedInvScoped = sanitizeScopedRoleAssignments([
      ...existingInvScoped.filter((a) => a.projectId !== cleanProjectId),
      {
        id: `scope_proj_${cleanProjectId}`,
        organizationId: cleanOrgForInvProject,
        organizationName: cleanStr(body.organizationName, 200),
        projectId: cleanProjectId,
        projectName: '',
        role: targetRole,
        accessMode: isValidAccessMode(body.accessMode)
          ? body.accessMode
          : existingInv?.accessMode ?? 'edit',
      },
    ]);
  }

  const effectiveInvRole: SecurityRole = existingInv
    ? getHighestRoleFromAssignments(targetRole, [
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
    : targetRole;

  const mergedProjectIds = sanitizeIdList([
    ...(existingInv?.assignedProjectIds || []),
    cleanProjectId,
  ]);
  const hasInvVillageRole =
    hasRoleInProfileOrScopes(effectiveInvRole, 'field_worker', mergedInvScoped) ||
    hasRoleInProfileOrScopes(effectiveInvRole, 'team_member', mergedInvScoped);
  const mergedVillages = hasInvVillageRole
    ? replaceVillages
      ? incomingVillages
      : sanitizeVillages([...(existingInv?.assignedVillages || []), ...incomingVillages])
    : [];
  const mergedOrgIds =
    effectiveInvRole === 'admin'
      ? []
      : sanitizeIdList([
          ...getEffectiveAssignedOrgIds(existingInv),
          ...(cleanOrgForInvProject ? [cleanOrgForInvProject] : []),
        ]);

  return inviteOrUpdateUserRoleSql(actor, {
    email: normalizedEmail,
    displayName:
      cleanStr(body.displayName, 160) ||
      existingInv?.displayName ||
      normalizedEmail.split('@')[0],
    role: effectiveInvRole,
    scopedRoleAssignments: mergedInvScoped,
    accessMode: body.accessMode ?? existingInv?.accessMode ?? 'edit',
    assignedForms: body.assignedForms ?? existingInv?.assignedForms ?? [],
    assignedThemes: body.assignedThemes ?? existingInv?.assignedThemes ?? [],
    viewForms: body.viewForms ?? existingInv?.viewForms ?? [],
    editForms: body.editForms ?? existingInv?.editForms ?? [],
    hiddenForms: body.hiddenForms ?? existingInv?.hiddenForms ?? [],
    canCreateTempForms: body.canCreateTempForms ?? existingInv?.canCreateTempForms ?? false,
    canCreateFieldWorkers:
      body.canCreateFieldWorkers ?? existingInv?.canCreateFieldWorkers ?? false,
    canAssignVillagesToFieldWorkers:
      body.canAssignVillagesToFieldWorkers ??
      existingInv?.canAssignVillagesToFieldWorkers ??
      false,
    workAssignmentRows: body.workAssignmentRows ?? existingInv?.workAssignmentRows ?? [],
    organizationId: mergedOrgIds[0] ?? null,
    organizationName:
      mergedOrgIds.length > 1
        ? `${mergedOrgIds.length} Organizations`
        : cleanOptStr(body.organizationName, 200) ?? existingInv?.organizationName ?? null,
    assignedOrganizationIds: mergedOrgIds,
    assignedProjectIds: mergedProjectIds,
    stateName: cleanStr(body.stateName, 120) || existingInv?.stateName || 'Madhya Pradesh',
    districtName: cleanStr(body.districtName, 120) || existingInv?.districtName || 'Mandla',
    assignedVillages: mergedVillages,
  });
}

export async function removeProjectFromUserAssignmentSql(
  actor: BackendActor,
  body: Record<string, unknown>
): Promise<boolean> {
  if (actor.role !== 'admin' && actor.role !== 'state_incharge' && actor.role !== 'project_manager') {
    throw new HttpStatusError(403, 'Access denied.');
  }

  const normalizedEmail = cleanStr(body.email, 200).toLowerCase();
  const cleanProjectId = cleanStr(body.projectId, 128);
  const allowEmpty = Boolean(body.allowEmptyProjectIds);
  if (!normalizedEmail || !cleanProjectId) return false;

  let changed = false;

  const existingUserRows = await sqlDb
    .select()
    .from(users)
    .where(and(eq(users.ownerUid, actor.ownerUid), eq(users.email, normalizedEmail)))
    .limit(1);
  if (existingUserRows[0]) {
    const u = serializeUserRow(existingUserRows[0]);
    if (u.role !== 'admin' && u.assignedProjectIds.includes(cleanProjectId)) {
      const remaining = u.assignedProjectIds.filter((pid) => pid !== cleanProjectId);
      const remainingScoped = u.scopedRoleAssignments.filter((a) => a.projectId !== cleanProjectId);
      if (remaining.length > 0 || allowEmpty) {
        await updateUserSecurityProfileSql(actor, u.uid, {
          assignedProjectIds: remaining,
          scopedRoleAssignments: remainingScoped,
        });
        changed = true;
      }
    }
  }

  const existingInvRows = await sqlDb
    .select()
    .from(roleInvitations)
    .where(
      and(
        eq(roleInvitations.ownerUid, actor.ownerUid),
        eq(roleInvitations.email, normalizedEmail)
      )
    )
    .limit(1);
  if (existingInvRows[0]) {
    const inv = serializeInvitationRow(existingInvRows[0]);
    if (inv.role !== 'admin' && inv.assignedProjectIds.includes(cleanProjectId)) {
      const remaining = inv.assignedProjectIds.filter((pid) => pid !== cleanProjectId);
      const remainingScoped = inv.scopedRoleAssignments.filter((a) => a.projectId !== cleanProjectId);
      if (remaining.length > 0 || allowEmpty) {
        await sqlDb
          .update(roleInvitations)
          .set({
            assignedProjectIds: remaining,
            scopedRoleAssignments: remainingScoped,
            updatedAt: new Date(),
          })
          .where(eq(roleInvitations.id, existingInvRows[0].id));
        changed = true;
      }
    }
  }

  return changed;
}

export async function recordAuditLogSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const cleanProjectId =
    typeof body.projectId === 'string' && body.projectId.trim() && body.projectId !== 'ALL'
      ? body.projectId.trim().slice(0, 128)
      : null;

  const [inserted] = await sqlDb
    .insert(portalAuditLogs)
    .values({
      id: crypto.randomUUID(),
      ownerUid: actor.ownerUid,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: cleanStr(body.action, 80, 'ACTION'),
      resourceType: cleanStr(body.resourceType, 80, 'portal'),
      resourceId: cleanOptStr(body.resourceId, 200),
      projectId: cleanProjectId,
      village: cleanOptStr(body.village, 120),
      summary: cleanStr(body.summary, 500, 'Action performed'),
      createdAt: new Date(),
    })
    .returning();

  return serializeAuditLogRow(inserted);
}

export async function listAuditLogsForActorSql(actor: BackendActor, limitCount = 120) {
  const safeLimit = Math.min(500, Math.max(1, Math.round(limitCount || 120)));

  if (actor.role === 'admin' || actor.role === 'state_incharge') {
    const rows = await sqlDb
      .select()
      .from(portalAuditLogs)
      .where(eq(portalAuditLogs.ownerUid, actor.ownerUid))
      .orderBy(desc(portalAuditLogs.createdAt))
      .limit(safeLimit);
    return rows.map(serializeAuditLogRow);
  }

  const actorProjectIds = Array.from(
    new Set((actor.assignedProjectIds || []).map((pid) => pid.trim()).filter(Boolean))
  );

  if (actor.role === 'project_manager' && actorProjectIds.length === 0) {
    const rows = await sqlDb
      .select()
      .from(portalAuditLogs)
      .where(eq(portalAuditLogs.ownerUid, actor.ownerUid))
      .orderBy(desc(portalAuditLogs.createdAt))
      .limit(safeLimit);
    return rows.map(serializeAuditLogRow);
  }

  if (actor.role !== 'project_manager' && actor.role !== 'team_member') {
    return [];
  }

  const rows = await sqlDb
    .select()
    .from(portalAuditLogs)
    .where(eq(portalAuditLogs.ownerUid, actor.ownerUid))
    .orderBy(desc(portalAuditLogs.createdAt))
    .limit(500);

  return rows
    .filter(
      (r) =>
        r.actorUid === actor.uid ||
        (r.projectId && actorProjectIds.includes(r.projectId))
    )
    .slice(0, safeLimit)
    .map(serializeAuditLogRow);
}
