/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { and, asc, desc, eq, isNull, or } from 'drizzle-orm';
import {
  ensureOrganizationOfficesSchemaOnDemand,
  ensureOrgOfficeLocationsSchemaOnDemand,
  extractSqlErrorCode,
  sqlDb,
} from './sqlPool.ts';
import {
  dropdownOptions,
  locationDirectory,
  orgOfficeLocationDirectory,
  organizationOffices,
  organizations,
  portalCustomForms,
  portalCustomFormSubmissions,
  portalProjectLocations,
  portalProjects,
  portalProjectTeamMembers,
  type SqlDropdownOptionRow,
  type SqlLocationDirectoryRow,
  type SqlOrgOfficeLocationDirectoryRow,
  type SqlOrganizationOfficeRow,
  type SqlOrganizationRow,
  type SqlPortalCustomFormRow,
  type SqlPortalCustomFormSubmissionRow,
  type SqlPortalProjectLocationRow,
  type SqlPortalProjectRow,
  type SqlPortalProjectTeamMemberRow,
} from './schema.ts';
import type { BackendActor } from '../middleware/auth.ts';
import { HttpStatusError } from './beneficiariesSql.ts';
import { safeBumpSchemaVersion } from './schemaVersionSql.ts';
import {
  canManageTargetRole,
  getEffectiveAssignedOrgIds,
  getEffectivePermissions,
  isValidAccessMode,
  isValidSecurityRole,
  sanitizeWorkAssignmentRows,
  type AccessMode,
  type SecurityRole,
} from '../lib/roles.ts';
import { OFFICE_LEVEL_TYPES, type CustomFormField, type OfficeLevelType } from '../types.ts';
import { enforceFormAccessAndValidationSql } from './uiConfigSql.ts';

const VALID_CUSTOM_FIELD_TYPES = new Set([
  'text',
  'number',
  'mobile',
  'email',
  'date',
  'datetime',
  'select',
  'multiselect',
  'amount',
  'area_hectare',
  'area_acre',
  'unique_id',
  'textarea',
  'checkbox',
  'latlong',
  'photo',
  'document',
]);

function cleanStr(val: unknown, maxLen = 200, fallback = ''): string {
  if (typeof val === 'string') return val.trim().slice(0, maxLen);
  if (typeof val === 'number' && Number.isFinite(val)) return String(val).slice(0, maxLen);
  return fallback;
}

function cleanOptStr(val: unknown, maxLen = 200): string | null {
  if (typeof val === 'string' && val.trim().length > 0) return val.trim().slice(0, maxLen);
  return null;
}

function sanitizeIdList(input: unknown, maxLen = 128, maxItems = 40): string[] {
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

function sanitizeThemesList(input: unknown): string[] {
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

function sanitizeFormFields(input: unknown): CustomFormField[] {
  if (!Array.isArray(input)) return [];
  const result: CustomFormField[] = [];
  for (let i = 0; i < input.length && i < 60; i++) {
    const raw = input[i] as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') continue;
    const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 160) : '';
    if (!label) continue;
    const type =
      typeof raw.type === 'string' && VALID_CUSTOM_FIELD_TYPES.has(raw.type)
        ? (raw.type as CustomFormField['type'])
        : 'text';
    const id =
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim().slice(0, 64)
        : `field_${i + 1}_${Math.random().toString(36).slice(2, 7)}`;
    const required = Boolean(raw.required);
    const placeholder =
      typeof raw.placeholder === 'string' && raw.placeholder.trim()
        ? raw.placeholder.trim().slice(0, 160)
        : undefined;
    const options =
      (type === 'select' || type === 'multiselect') && Array.isArray(raw.options)
        ? raw.options
            .map((o) => (typeof o === 'string' ? o.trim().slice(0, 100) : ''))
            .filter(Boolean)
            .slice(0, 50)
        : undefined;

    result.push({
      id,
      label,
      type,
      required,
      ...(placeholder ? { placeholder } : {}),
      ...(options ? { options } : {}),
    });
  }
  return result;
}

function matchesOwnerScope(
  actor: BackendActor,
  rowOwnerUid: string | null | undefined,
  rowCreatedByUid?: string | null
): boolean {
  if (rowOwnerUid && rowOwnerUid.trim()) {
    return rowOwnerUid.trim() === actor.ownerUid;
  }
  if (rowCreatedByUid && rowCreatedByUid.trim()) {
    return rowCreatedByUid.trim() === actor.ownerUid || rowCreatedByUid.trim() === actor.uid;
  }
  return actor.role === 'admin' && actor.ownerUid === actor.uid;
}

function orgAllowedForActor(actor: BackendActor, orgId: string | null | undefined): boolean {
  if (actor.role === 'admin') return true;
  const allowed = new Set(getEffectiveAssignedOrgIds(actor));
  if (allowed.size === 0) return true;
  if (!orgId) return false;
  return allowed.has(orgId);
}

function projectAllowedForActor(actor: BackendActor, projectId: string | null | undefined): boolean {
  if (actor.role === 'admin') return true;
  if (actor.assignedProjectIds.length === 0) return true;
  if (!projectId) return false;
  return actor.assignedProjectIds.includes(projectId);
}

function villageAllowedForActor(actor: BackendActor, village: string): boolean {
  if (
    actor.role === 'admin' ||
    actor.role === 'state_incharge' ||
    actor.role === 'project_manager'
  ) {
    return true;
  }
  if (actor.assignedVillages.length === 0) return true;
  const target = village.trim().toLowerCase();
  if (!target) return true;
  return actor.assignedVillages.some((v) => v.trim().toLowerCase() === target);
}

function serializeOrgRow(row: SqlOrganizationRow) {
  return {
    id: row.id,
    ownerAdminUid: row.ownerUid,
    name: row.name,
    code: row.code,
    description: row.description || '',
    stateName: row.stateName || 'Madhya Pradesh',
    districtName: row.districtName || 'Mandla',
    contactPerson: row.contactPerson || '',
    contactEmail: row.contactEmail || '',
    contactPhone: row.contactPhone || '',
    status: (row.status === 'Inactive' ? 'Inactive' : 'Active') as 'Active' | 'Inactive',
    createdByUid: row.createdByUid,
    createdByEmail: row.createdByEmail,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

const VALID_OFFICE_LEVELS = new Set<string>(OFFICE_LEVEL_TYPES);

function serializeOfficeRow(row: SqlOrganizationOfficeRow) {
  const safeLevel: OfficeLevelType = VALID_OFFICE_LEVELS.has(row.officeLevelType)
    ? (row.officeLevelType as OfficeLevelType)
    : 'Project Office';
  return {
    id: row.id,
    ownerAdminUid: row.ownerUid,
    organizationId: row.organizationId || '',
    organizationName: row.organizationName || '',
    projectId: row.projectId || 'ALL_PROJECTS',
    projectName: row.projectName || 'All Projects',
    officeLevelType: safeLevel,
    officeCode: row.officeCode || '',
    officeName: row.officeName || '',
    stateName: row.stateName || '',
    districtName: row.districtName || '',
    tehsilName: row.tehsilName || '',
    blockName: row.blockName || '',
    address: row.address || '',
    inchargeName: row.inchargeName || '',
    inchargePhone: row.inchargePhone || '',
    status: (row.status === 'Inactive' ? 'Inactive' : 'Active') as 'Active' | 'Inactive',
    createdByUid: row.createdByUid,
    createdByEmail: row.createdByEmail,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

function serializeProjectRow(row: SqlPortalProjectRow) {
  return {
    id: row.id,
    ownerAdminUid: row.ownerUid,
    organizationId: row.organizationId || '',
    organizationName: row.organizationName || '',
    name: row.name,
    code: row.code,
    stateName: row.stateName || 'Madhya Pradesh',
    districtName: row.districtName || 'Mandla',
    tehsil: row.tehsil || '',
    blockName: row.blockName || '',
    clusterName: row.clusterName || '',
    description: row.description || '',
    status: (row.status === 'Completed' || row.status === 'On Hold' ? row.status : 'Active') as
      | 'Active'
      | 'Completed'
      | 'On Hold',
    createdByUid: row.createdByUid,
    createdByEmail: row.createdByEmail,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

function serializeProjectLocationRow(row: SqlPortalProjectLocationRow) {
  return {
    id: row.id,
    projectId: row.projectId,
    stateName: row.stateName || 'Madhya Pradesh',
    districtName: row.districtName || 'Mandla',
    tehsil: row.tehsil || '',
    block: row.block || '',
    cluster: row.cluster || '',
    village: row.village,
    gramPanchayat: row.gramPanchayat || '',
    createdByUid: row.createdByUid,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
  };
}

function serializeProjectTeamMemberRow(row: SqlPortalProjectTeamMemberRow) {
  const safeRole: SecurityRole = isValidSecurityRole(row.role) ? row.role : 'field_worker';
  const assignedVillages = sanitizeVillages(row.assignedVillages);
  return {
    id: row.id,
    projectId: row.projectId,
    memberName: row.memberName,
    memberEmail: row.memberEmail,
    role: safeRole,
    accessMode: (safeRole === 'admin'
      ? 'edit'
      : isValidAccessMode(row.accessMode)
        ? row.accessMode
        : 'edit') as AccessMode,
    assignedForms: safeRole === 'admin' ? [] : sanitizeIdList(row.assignedForms, 80, 40),
    assignedThemes: safeRole === 'admin' ? [] : sanitizeThemesList(row.assignedThemes),
    viewForms: safeRole === 'admin' ? [] : sanitizeIdList(row.viewForms, 80, 40),
    editForms: safeRole === 'admin' ? [] : sanitizeIdList(row.editForms, 80, 40),
    hiddenForms: safeRole === 'admin' ? [] : sanitizeIdList(row.hiddenForms, 80, 40),
    canCreateTempForms: safeRole === 'team_member' ? Boolean(row.canCreateTempForms) : false,
    canCreateFieldWorkers:
      safeRole === 'team_member' ? Boolean(row.canCreateFieldWorkers) : false,
    canAssignVillagesToFieldWorkers:
      safeRole === 'team_member' ? Boolean(row.canAssignVillagesToFieldWorkers) : false,
    workAssignmentRows:
      safeRole === 'team_member' ? sanitizeWorkAssignmentRows(row.workAssignmentRows) : [],
    assignedTehsil: row.assignedTehsil || '',
    assignedBlock: row.assignedBlock || '',
    assignedCluster: row.assignedCluster || '',
    assignedVillage: row.assignedVillage || assignedVillages.join(', '),
    assignedVillages,
    assignedByUid: row.assignedByUid,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
  };
}

function serializeLocationDirectoryRow(row: SqlLocationDirectoryRow) {
  return {
    id: row.id,
    ownerAdminUid: row.ownerUid,
    stateName: row.stateName,
    districtName: row.districtName,
    tehsilName: row.tehsilName || '',
    blockName: row.blockName,
    clusterName: row.clusterName || '',
    gramPanchayat: row.gramPanchayat || '',
    villageName: row.villageName,
    createdByUid: row.createdByUid,
    createdByEmail: row.createdByEmail,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

function serializeOrgOfficeLocationRow(row: SqlOrgOfficeLocationDirectoryRow) {
  return {
    id: row.id,
    ownerAdminUid: row.ownerUid,
    stateName: row.stateName,
    districtName: row.districtName,
    tehsilName: row.tehsilName || '',
    blockName: row.blockName || '',
    cityTownName: row.cityTownName || '',
    createdByUid: row.createdByUid,
    createdByEmail: row.createdByEmail,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

function serializeDropdownRow(row: SqlDropdownOptionRow) {
  return {
    id: row.id,
    ownerAdminUid: row.ownerUid,
    fieldKey: row.fieldKey,
    value: row.value,
    createdByUid: row.createdByUid,
    createdByEmail: row.createdByEmail,
    createdByRole: (isValidSecurityRole(row.createdByRole)
      ? row.createdByRole
      : 'admin') as SecurityRole,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
  };
}

function serializeCustomFormRow(row: SqlPortalCustomFormRow, submissionCount = 0) {
  return {
    id: row.id,
    ownerAdminUid: row.ownerUid,
    organizationId: row.organizationId ?? null,
    organizationName: row.organizationName ?? null,
    projectId: row.projectId ?? null,
    projectName: row.projectName ?? null,
    title: row.title,
    description: row.description || '',
    fields: Array.isArray(row.fields) ? row.fields : [],
    isActive: row.isActive !== false && row.isArchived !== true,
    isArchived: row.isArchived === true,
    archivedAt: row.archivedAt ?? null,
    archivedByUid: row.archivedByUid ?? null,
    archivedByEmail: row.archivedByEmail ?? null,
    expiresAt: row.expiresAt ?? null,
    createdByUid: row.createdByUid,
    createdByEmail: row.createdByEmail,
    createdByRole: (isValidSecurityRole(row.createdByRole)
      ? row.createdByRole
      : 'project_manager') as SecurityRole,
    submissionCount,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

function serializeCustomSubmissionRow(row: SqlPortalCustomFormSubmissionRow) {
  return {
    id: row.id,
    formId: row.formId,
    organizationId: row.organizationId ?? null,
    organizationName: row.organizationName ?? null,
    projectId: row.projectId ?? null,
    village: row.village || '',
    responses:
      row.responses && typeof row.responses === 'object' ? row.responses : {},
    submittedByUid: row.submittedByUid,
    submittedByEmail: row.submittedByEmail,
    submittedByRole: (isValidSecurityRole(row.submittedByRole)
      ? row.submittedByRole
      : 'field_worker') as SecurityRole,
    createdAt:
      row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
  };
}

// ======================= ORGANIZATIONS =======================

export async function listOrganizationsSql(actor: BackendActor) {
  const rows = await sqlDb
    .select()
    .from(organizations)
    .where(eq(organizations.ownerUid, actor.ownerUid))
    .orderBy(desc(organizations.createdAt));

  return rows
    .filter((r) => orgAllowedForActor(actor, r.id))
    .map(serializeOrgRow);
}

export async function createOrganizationSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageOrganizations) {
    throw new HttpStatusError(403, 'Access denied: Only Admins can create organizations.');
  }
  const name = cleanStr(body.name, 200);
  if (!name) {
    throw new HttpStatusError(400, 'Organization name is required.');
  }
  const cleanCode = (
    cleanStr(body.code, 60) || `ORG-${Math.random().toString(36).slice(2, 7)}`
  )
    .toUpperCase()
    .slice(0, 60);

  const now = new Date();
  const [inserted] = await sqlDb
    .insert(organizations)
    .values({
      id: crypto.randomUUID(),
      ownerUid: actor.ownerUid,
      name,
      code: cleanCode,
      description: cleanStr(body.description, 1500, ''),
      stateName: cleanStr(body.stateName, 120, 'Madhya Pradesh'),
      districtName: cleanStr(body.districtName, 120, 'Mandla'),
      contactPerson: cleanStr(body.contactPerson, 160, ''),
      contactEmail: cleanStr(body.contactEmail, 200, '').toLowerCase(),
      contactPhone: cleanStr(body.contactPhone, 30, ''),
      status: body.status === 'Inactive' ? 'Inactive' : 'Active',
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return serializeOrgRow(inserted);
}

export async function updateOrganizationSql(
  actor: BackendActor,
  id: string,
  updates: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageOrganizations) {
    throw new HttpStatusError(403, 'Access denied: Only Admins can update organizations.');
  }
  const cleanId = cleanStr(id, 128);
  const rows = await sqlDb
    .select()
    .from(organizations)
    .where(and(eq(organizations.id, cleanId), eq(organizations.ownerUid, actor.ownerUid)))
    .limit(1);
  const current = rows[0];
  if (!current) {
    throw new HttpStatusError(404, 'Organization not found.');
  }

  const [updated] = await sqlDb
    .update(organizations)
    .set({
      name:
        updates.name !== undefined ? cleanStr(updates.name, 200, current.name) : current.name,
      code:
        updates.code !== undefined && cleanStr(updates.code, 60)
          ? cleanStr(updates.code, 60).toUpperCase()
          : current.code,
      stateName:
        updates.stateName !== undefined
          ? cleanStr(updates.stateName, 120, current.stateName)
          : current.stateName,
      districtName:
        updates.districtName !== undefined
          ? cleanStr(updates.districtName, 120, current.districtName)
          : current.districtName,
      description:
        updates.description !== undefined
          ? cleanStr(updates.description, 1500)
          : current.description,
      contactPerson:
        updates.contactPerson !== undefined
          ? cleanStr(updates.contactPerson, 160)
          : current.contactPerson,
      contactEmail:
        updates.contactEmail !== undefined
          ? cleanStr(updates.contactEmail, 200).toLowerCase()
          : current.contactEmail,
      contactPhone:
        updates.contactPhone !== undefined
          ? cleanStr(updates.contactPhone, 30)
          : current.contactPhone,
      status:
        updates.status === 'Inactive' || updates.status === 'Active'
          ? updates.status
          : current.status,
      updatedAt: new Date(),
    })
    .where(eq(organizations.id, current.id))
    .returning();

  return serializeOrgRow(updated);
}

export async function deleteOrganizationSql(actor: BackendActor, id: string): Promise<boolean> {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageOrganizations) {
    throw new HttpStatusError(403, 'Access denied: Only Admins can delete organizations.');
  }
  const cleanId = cleanStr(id, 128);
  const deleted = await sqlDb
    .delete(organizations)
    .where(and(eq(organizations.id, cleanId), eq(organizations.ownerUid, actor.ownerUid)))
    .returning({ id: organizations.id });
  return deleted.length > 0;
}

// ======================= ORGANIZATION & PROJECT OFFICES =======================

async function withOfficesSchemaRecovery<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703') {
      const healed = await ensureOrganizationOfficesSchemaOnDemand();
      if (healed) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Organization Offices database table is not initialized yet. Please retry after schema update.'
      );
    }
    throw err;
  }
}

export async function listOfficesSql(actor: BackendActor) {
  const rows = await withOfficesSchemaRecovery(() =>
    sqlDb
      .select()
      .from(organizationOffices)
      .where(eq(organizationOffices.ownerUid, actor.ownerUid))
      .orderBy(desc(organizationOffices.createdAt))
  );

  return rows
    .filter((r) => !r.organizationId || orgAllowedForActor(actor, r.organizationId))
    .filter(
      (r) =>
        !r.projectId ||
        r.projectId === 'ALL_PROJECTS' ||
        projectAllowedForActor(actor, r.projectId)
    )
    .map(serializeOfficeRow);
}

export async function createOfficeSql(actor: BackendActor, body: Record<string, unknown>) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && !perms.canManageOrganizations) {
    throw new HttpStatusError(
      403,
      'Access denied: Only Admins, State Incharges, or Project Managers can create offices.'
    );
  }

  const organizationId = cleanStr(body.organizationId, 128);
  if (!organizationId) {
    throw new HttpStatusError(400, 'Organization is required for creating an office.');
  }
  if (!orgAllowedForActor(actor, organizationId)) {
    throw new HttpStatusError(403, 'Access denied: Selected organization is outside your scope.');
  }
  const orgRows = await sqlDb
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(and(eq(organizations.id, organizationId), eq(organizations.ownerUid, actor.ownerUid)))
    .limit(1);
  if (!orgRows[0]) {
    throw new HttpStatusError(400, 'Selected Organization does not exist.');
  }
  const organizationName = orgRows[0].name;

  const rawProjectId = cleanStr(body.projectId, 128) || 'ALL_PROJECTS';
  const rawLevel = cleanStr(body.officeLevelType, 80);
  if (!VALID_OFFICE_LEVELS.has(rawLevel)) {
    throw new HttpStatusError(400, 'Please select a valid Office Level Type.');
  }
  const officeLevelType = rawLevel as OfficeLevelType;

  let projectId = 'ALL_PROJECTS';
  let projectName = 'All Projects';
  if (rawProjectId !== 'ALL_PROJECTS') {
    const proj = await loadProjectForActor(actor, rawProjectId);
    if (proj.organizationId && proj.organizationId !== organizationId) {
      throw new HttpStatusError(400, 'Selected Project belongs to a different Organization.');
    }
    projectId = proj.id;
    projectName = proj.name;
  } else if (actor.assignedProjectIds.length > 0) {
    throw new HttpStatusError(
      403,
      'Access denied: Project-scoped users must link offices to an assigned project.'
    );
  }

  if (officeLevelType === 'Project Office' && projectId === 'ALL_PROJECTS') {
    throw new HttpStatusError(400, 'A specific Project is required for a Project Office.');
  }

  const officeName = cleanStr(body.officeName, 200);
  if (!officeName) {
    throw new HttpStatusError(400, 'Office Name is required.');
  }
  const stateName = cleanStr(body.stateName, 120);
  const districtName = cleanStr(body.districtName, 120);
  const tehsilName = cleanStr(body.tehsilName, 120);
  const blockName = cleanStr(body.blockName, 120);
  const address = cleanStr(body.address, 500);
  if (!stateName) {
    throw new HttpStatusError(400, 'State is required for an office.');
  }
  if (
    officeLevelType !== 'State Level Office' &&
    !districtName
  ) {
    throw new HttpStatusError(400, `District is required for ${officeLevelType}.`);
  }
  if (officeLevelType === 'Tehsil Level Office' && !tehsilName) {
    throw new HttpStatusError(400, 'Tehsil is required for Tehsil Level Office.');
  }
  if (officeLevelType === 'Block Level Office' && !blockName) {
    throw new HttpStatusError(400, 'Block is required for Block Level Office.');
  }
  if (!address) {
    throw new HttpStatusError(400, 'Office Address is required.');
  }

  const officeCode = (
    cleanStr(body.officeCode, 60) || `OFF-${Math.random().toString(36).slice(2, 7)}`
  )
    .toUpperCase()
    .slice(0, 60);

  const existing = await withOfficesSchemaRecovery(() =>
    sqlDb
      .select({
        id: organizationOffices.id,
        organizationId: organizationOffices.organizationId,
        officeCode: organizationOffices.officeCode,
        officeName: organizationOffices.officeName,
      })
      .from(organizationOffices)
      .where(eq(organizationOffices.ownerUid, actor.ownerUid))
  );
  const dup = existing.find(
    (r) =>
      r.organizationId === organizationId &&
      (r.officeName.trim().toLowerCase() === officeName.toLowerCase() ||
        r.officeCode.trim().toLowerCase() === officeCode.toLowerCase())
  );
  if (dup) {
    throw new HttpStatusError(
      409,
      `Office "${dup.officeName}" (${dup.officeCode}) already exists in this organization.`
    );
  }

  const now = new Date();
  const [inserted] = await withOfficesSchemaRecovery(() =>
    sqlDb
      .insert(organizationOffices)
      .values({
        id: crypto.randomUUID(),
        ownerUid: actor.ownerUid,
        organizationId,
        organizationName,
        projectId,
        projectName,
        officeLevelType,
        officeCode,
        officeName,
        stateName,
        districtName,
        tehsilName,
        blockName,
        address,
        inchargeName: cleanStr(body.inchargeName, 160),
        inchargePhone: cleanStr(body.inchargePhone, 30),
        status: body.status === 'Inactive' ? 'Inactive' : 'Active',
        createdByUid: actor.uid,
        createdByEmail: actor.email,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  );

  return serializeOfficeRow(inserted);
}

export async function updateOfficeSql(
  actor: BackendActor,
  id: string,
  updates: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && !perms.canManageOrganizations) {
    throw new HttpStatusError(
      403,
      'Access denied: Only Admins, State Incharges, or Project Managers can update offices.'
    );
  }

  const cleanId = cleanStr(id, 128);
  const rows = await withOfficesSchemaRecovery(() =>
    sqlDb
      .select()
      .from(organizationOffices)
      .where(and(eq(organizationOffices.id, cleanId), eq(organizationOffices.ownerUid, actor.ownerUid)))
      .limit(1)
  );
  const current = rows[0];
  if (!current) {
    throw new HttpStatusError(404, 'Office not found.');
  }
  if (!orgAllowedForActor(actor, current.organizationId)) {
    throw new HttpStatusError(403, 'Access denied: Office belongs to another organization.');
  }

  const nextOrgId =
    updates.organizationId !== undefined
      ? cleanStr(updates.organizationId, 128)
      : current.organizationId;
  if (!nextOrgId || !orgAllowedForActor(actor, nextOrgId)) {
    throw new HttpStatusError(403, 'Access denied: Invalid or unauthorized Organization.');
  }
  const orgRows = await sqlDb
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(and(eq(organizations.id, nextOrgId), eq(organizations.ownerUid, actor.ownerUid)))
    .limit(1);
  if (!orgRows[0]) {
    throw new HttpStatusError(400, 'Selected Organization does not exist.');
  }
  const nextOrgName = orgRows[0].name;

  const rawLevel =
    updates.officeLevelType !== undefined
      ? cleanStr(updates.officeLevelType, 80)
      : current.officeLevelType;
  if (!VALID_OFFICE_LEVELS.has(rawLevel)) {
    throw new HttpStatusError(400, 'Please select a valid Office Level Type.');
  }
  const officeLevelType = rawLevel as OfficeLevelType;

  const rawProjId =
    updates.projectId !== undefined
      ? cleanStr(updates.projectId, 128) || 'ALL_PROJECTS'
      : current.projectId;
  let nextProjId = 'ALL_PROJECTS';
  let nextProjName = 'All Projects';
  if (rawProjId !== 'ALL_PROJECTS') {
    const proj = await loadProjectForActor(actor, rawProjId);
    if (proj.organizationId && proj.organizationId !== nextOrgId) {
      throw new HttpStatusError(400, 'Selected Project belongs to a different Organization.');
    }
    nextProjId = proj.id;
    nextProjName = proj.name;
  } else if (actor.assignedProjectIds.length > 0) {
    throw new HttpStatusError(
      403,
      'Access denied: Project-scoped users must assign offices to an authorized project.'
    );
  }
  if (officeLevelType === 'Project Office' && nextProjId === 'ALL_PROJECTS') {
    throw new HttpStatusError(400, 'A specific Project is required for a Project Office.');
  }

  const officeName =
    updates.officeName !== undefined
      ? cleanStr(updates.officeName, 200, current.officeName)
      : current.officeName;
  if (!officeName) {
    throw new HttpStatusError(400, 'Office Name is required.');
  }
  const stateName =
    updates.stateName !== undefined
      ? cleanStr(updates.stateName, 120, current.stateName)
      : current.stateName;
  const districtName =
    updates.districtName !== undefined ? cleanStr(updates.districtName, 120) : current.districtName;
  const tehsilName =
    updates.tehsilName !== undefined ? cleanStr(updates.tehsilName, 120) : current.tehsilName;
  const blockName =
    updates.blockName !== undefined ? cleanStr(updates.blockName, 120) : current.blockName;
  const address =
    updates.address !== undefined ? cleanStr(updates.address, 500) : current.address;

  if (!stateName) {
    throw new HttpStatusError(400, 'State is required for an office.');
  }
  if (officeLevelType !== 'State Level Office' && !districtName) {
    throw new HttpStatusError(400, `District is required for ${officeLevelType}.`);
  }
  if (officeLevelType === 'Tehsil Level Office' && !tehsilName) {
    throw new HttpStatusError(400, 'Tehsil is required for Tehsil Level Office.');
  }
  if (officeLevelType === 'Block Level Office' && !blockName) {
    throw new HttpStatusError(400, 'Block is required for Block Level Office.');
  }
  if (!address) {
    throw new HttpStatusError(400, 'Office Address is required.');
  }

  const officeCode =
    updates.officeCode !== undefined && cleanStr(updates.officeCode, 60)
      ? cleanStr(updates.officeCode, 60).toUpperCase()
      : current.officeCode;

  const [updated] = await withOfficesSchemaRecovery(() =>
    sqlDb
      .update(organizationOffices)
      .set({
        organizationId: nextOrgId,
        organizationName: nextOrgName,
        projectId: nextProjId,
        projectName: nextProjName,
        officeLevelType,
        officeCode,
        officeName,
        stateName,
        districtName,
        tehsilName,
        blockName,
        address,
        inchargeName:
          updates.inchargeName !== undefined
            ? cleanStr(updates.inchargeName, 160)
            : current.inchargeName,
        inchargePhone:
          updates.inchargePhone !== undefined
            ? cleanStr(updates.inchargePhone, 30)
            : current.inchargePhone,
        status:
          updates.status === 'Inactive' || updates.status === 'Active'
            ? updates.status
            : current.status,
        updatedAt: new Date(),
      })
      .where(eq(organizationOffices.id, current.id))
      .returning()
  );

  return serializeOfficeRow(updated);
}

export async function deleteOfficeSql(actor: BackendActor, id: string): Promise<boolean> {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && !perms.canManageOrganizations) {
    throw new HttpStatusError(
      403,
      'Access denied: Only Admins, State Incharges, or Project Managers can delete offices.'
    );
  }
  const cleanId = cleanStr(id, 128);
  const rows = await withOfficesSchemaRecovery(() =>
    sqlDb
      .select()
      .from(organizationOffices)
      .where(and(eq(organizationOffices.id, cleanId), eq(organizationOffices.ownerUid, actor.ownerUid)))
      .limit(1)
  );
  const current = rows[0];
  if (!current) return false;
  if (!orgAllowedForActor(actor, current.organizationId)) {
    throw new HttpStatusError(403, 'Access denied: Office belongs to another organization.');
  }
  await withOfficesSchemaRecovery(() =>
    sqlDb.delete(organizationOffices).where(eq(organizationOffices.id, current.id))
  );
  return true;
}

// ======================= PROJECTS, LOCATIONS & TEAM =======================

async function loadProjectForActor(actor: BackendActor, projectId: string) {
  const cleanId = cleanStr(projectId, 128);
  if (!cleanId) throw new HttpStatusError(400, 'Invalid project ID.');
  const rows = await sqlDb
    .select()
    .from(portalProjects)
    .where(eq(portalProjects.id, cleanId))
    .limit(1);
  const proj = rows[0];
  if (!proj) throw new HttpStatusError(404, 'Project not found.');
  if (!matchesOwnerScope(actor, proj.ownerUid, proj.createdByUid)) {
    throw new HttpStatusError(403, 'Access denied: Project belongs to another workspace.');
  }
  if (!orgAllowedForActor(actor, proj.organizationId)) {
    throw new HttpStatusError(403, 'Access denied: Project belongs to another organization.');
  }
  if (!projectAllowedForActor(actor, proj.id)) {
    throw new HttpStatusError(403, 'Access denied: Project is outside your assigned scope.');
  }
  return proj;
}

export async function listProjectsBundleSql(
  actor: BackendActor,
  options: { includeTeam?: boolean; organizationIds?: string[] | null; projectIds?: string[] | null } = {}
) {
  const scopeFilter =
    actor.role === 'admin' && actor.ownerUid === actor.uid
      ? or(eq(portalProjects.ownerUid, actor.ownerUid), isNull(portalProjects.ownerUid))
      : eq(portalProjects.ownerUid, actor.ownerUid);

  const rawProjects = await sqlDb
    .select()
    .from(portalProjects)
    .where(scopeFilter)
    .orderBy(desc(portalProjects.createdAt));

  const filterOrgSet =
    options.organizationIds && options.organizationIds.length > 0
      ? new Set(options.organizationIds)
      : null;
  const filterProjSet =
    options.projectIds && options.projectIds.length > 0
      ? new Set(options.projectIds)
      : null;

  const visibleProjects = rawProjects
    .filter((p) => matchesOwnerScope(actor, p.ownerUid, p.createdByUid))
    .filter((p) => orgAllowedForActor(actor, p.organizationId))
    .filter((p) => projectAllowedForActor(actor, p.id))
    .filter((p) => !filterOrgSet || !p.organizationId || filterOrgSet.has(p.organizationId))
    .filter((p) => !filterProjSet || filterProjSet.has(p.id))
    .map(serializeProjectRow);

  const projectIdSet = new Set(visibleProjects.map((p) => p.id));
  if (projectIdSet.size === 0) {
    return { projects: [], locations: [], teamMembers: [] };
  }

  const rawLocations = await sqlDb
    .select()
    .from(portalProjectLocations)
    .where(eq(portalProjectLocations.ownerUid, actor.ownerUid))
    .orderBy(desc(portalProjectLocations.createdAt));

  const locations = rawLocations
    .filter((l) => projectIdSet.has(l.projectId))
    .map(serializeProjectLocationRow);

  const perms = getEffectivePermissions(actor);
  const canViewTeam =
    Boolean(options.includeTeam) &&
    (actor.role === 'admin' ||
      actor.role === 'state_incharge' ||
      actor.role === 'project_manager' ||
      (actor.role === 'team_member' && perms.canViewProjectAuditAndTeam));

  let teamMembers: ReturnType<typeof serializeProjectTeamMemberRow>[] = [];
  if (canViewTeam) {
    const rawTeam = await sqlDb
      .select()
      .from(portalProjectTeamMembers)
      .where(eq(portalProjectTeamMembers.ownerUid, actor.ownerUid))
      .orderBy(desc(portalProjectTeamMembers.createdAt));
    teamMembers = rawTeam
      .filter((t) => projectIdSet.has(t.projectId))
      .map(serializeProjectTeamMemberRow);
  }

  return { projects: visibleProjects, locations, teamMembers };
}

export async function createProjectSql(actor: BackendActor, body: Record<string, unknown>) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects) {
    throw new HttpStatusError(403, 'Access denied: Your role cannot create projects.');
  }
  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'projects',
    payload: body,
  });
  const name = cleanStr(body.name, 200);
  if (!name) {
    throw new HttpStatusError(400, 'Project name is required.');
  }
  const orgId = cleanStr(body.organizationId, 128);
  if (orgId && !orgAllowedForActor(actor, orgId)) {
    throw new HttpStatusError(403, 'Access denied: Organization is outside your assigned scope.');
  }

  const cleanCode = (
    cleanStr(body.code, 60) || `PRJ-${Math.random().toString(36).slice(2, 7)}`
  )
    .toUpperCase()
    .slice(0, 60);

  const now = new Date();
  const [inserted] = await sqlDb
    .insert(portalProjects)
    .values({
      id: crypto.randomUUID(),
      ownerUid: actor.ownerUid,
      organizationId: orgId,
      organizationName: cleanStr(body.organizationName, 200),
      name,
      code: cleanCode,
      stateName: cleanStr(body.stateName, 120, 'Madhya Pradesh'),
      districtName: cleanStr(body.districtName, 120, 'Mandla'),
      tehsil: cleanStr(body.tehsil, 120),
      blockName: cleanStr(body.blockName, 120),
      clusterName: cleanStr(body.clusterName, 120),
      villageName: cleanStr(body.villageName, 120),
      description: cleanStr(body.description, 1500),
      status:
        body.status === 'Completed' || body.status === 'On Hold' ? body.status : 'Active',
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return serializeProjectRow(inserted);
}

export async function updateProjectSql(
  actor: BackendActor,
  id: string,
  updates: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects) {
    throw new HttpStatusError(403, 'Access denied: Your role cannot edit projects.');
  }
  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'projects',
    payload: updates,
    isPartialUpdate: true,
  });
  const current = await loadProjectForActor(actor, id);
  const nextOrgId =
    updates.organizationId !== undefined
      ? cleanStr(updates.organizationId, 128)
      : current.organizationId;
  if (nextOrgId && !orgAllowedForActor(actor, nextOrgId)) {
    throw new HttpStatusError(403, 'Access denied: Target organization is outside your scope.');
  }

  const [updated] = await sqlDb
    .update(portalProjects)
    .set({
      ownerUid: current.ownerUid || actor.ownerUid,
      organizationId: nextOrgId,
      organizationName:
        updates.organizationName !== undefined
          ? cleanStr(updates.organizationName, 200)
          : current.organizationName,
      name: updates.name !== undefined ? cleanStr(updates.name, 200, current.name) : current.name,
      code:
        updates.code !== undefined && cleanStr(updates.code, 60)
          ? cleanStr(updates.code, 60).toUpperCase()
          : current.code,
      stateName:
        updates.stateName !== undefined
          ? cleanStr(updates.stateName, 120, current.stateName)
          : current.stateName,
      districtName:
        updates.districtName !== undefined
          ? cleanStr(updates.districtName, 120, current.districtName)
          : current.districtName,
      tehsil:
        updates.tehsil !== undefined ? cleanStr(updates.tehsil, 120) : current.tehsil,
      blockName:
        updates.blockName !== undefined
          ? cleanStr(updates.blockName, 120)
          : current.blockName,
      clusterName:
        updates.clusterName !== undefined
          ? cleanStr(updates.clusterName, 120)
          : current.clusterName,
      description:
        updates.description !== undefined
          ? cleanStr(updates.description, 1500)
          : current.description,
      status:
        updates.status === 'Completed' ||
        updates.status === 'On Hold' ||
        updates.status === 'Active'
          ? updates.status
          : current.status,
      updatedAt: new Date(),
    })
    .where(eq(portalProjects.id, current.id))
    .returning();

  return serializeProjectRow(updated);
}

export async function deleteProjectSql(actor: BackendActor, id: string): Promise<boolean> {
  if (actor.role !== 'admin' && actor.role !== 'state_incharge') {
    throw new HttpStatusError(403, 'Access denied: Only Admins or State Incharges can delete projects.');
  }
  const current = await loadProjectForActor(actor, id);
  await sqlDb.delete(portalProjects).where(eq(portalProjects.id, current.id));
  return true;
}

export async function listProjectLocationsSql(actor: BackendActor, projectId: string) {
  const proj = await loadProjectForActor(actor, projectId);
  const rows = await sqlDb
    .select()
    .from(portalProjectLocations)
    .where(eq(portalProjectLocations.projectId, proj.id))
    .orderBy(desc(portalProjectLocations.createdAt));
  return rows.map(serializeProjectLocationRow);
}

export async function addProjectLocationSql(
  actor: BackendActor,
  projectId: string,
  body: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects) {
    throw new HttpStatusError(403, 'Access denied: Your role cannot add project locations.');
  }
  const proj = await loadProjectForActor(actor, projectId);
  const village = cleanStr(body.village ?? body.villageName, 120);
  if (!village) throw new HttpStatusError(400, 'Village is required.');

  const now = new Date();
  const [inserted] = await sqlDb
    .insert(portalProjectLocations)
    .values({
      id: crypto.randomUUID(),
      ownerUid: proj.ownerUid || actor.ownerUid,
      projectId: proj.id,
      stateName: cleanStr(body.stateName, 120, proj.stateName || 'Madhya Pradesh'),
      districtName: cleanStr(body.districtName, 120, proj.districtName || 'Mandla'),
      tehsil: cleanStr(body.tehsil, 120),
      block: cleanStr(body.block ?? body.blockName, 120),
      cluster: cleanStr(body.cluster ?? body.clusterName, 120),
      village,
      gramPanchayat: cleanStr(body.gramPanchayat, 120),
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return serializeProjectLocationRow(inserted);
}

export async function addProjectLocationsBatchSql(
  actor: BackendActor,
  projectId: string,
  body: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects) {
    throw new HttpStatusError(403, 'Access denied: Your role cannot assign project locations.');
  }
  const proj = await loadProjectForActor(actor, projectId);
  const rawRows = Array.isArray(body.rows) ? body.rows : [];
  if (rawRows.length === 0) return [];

  const defaultState = cleanStr(body.defaultStateName, 120, proj.stateName || 'Madhya Pradesh');
  const defaultDistrict = cleanStr(body.defaultDistrictName, 120, proj.districtName || 'Mandla');
  const now = new Date();

  const valuesToInsert = rawRows
    .slice(0, 500)
    .map((r) => {
      if (!r || typeof r !== 'object') return null;
      const row = r as Record<string, unknown>;
      const village = cleanStr(row.village, 120);
      if (!village) return null;
      return {
        id: crypto.randomUUID(),
        ownerUid: proj.ownerUid || actor.ownerUid,
        projectId: proj.id,
        stateName: cleanStr(row.stateName, 120, defaultState),
        districtName: cleanStr(row.districtName, 120, defaultDistrict),
        tehsil: cleanStr(row.tehsil, 120),
        block: cleanStr(row.block, 120),
        cluster: cleanStr(row.cluster, 120),
        village,
        gramPanchayat: cleanStr(row.gramPanchayat, 120),
        createdByUid: actor.uid,
        createdByEmail: actor.email,
        createdAt: now,
        updatedAt: now,
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null);

  if (valuesToInsert.length === 0) return [];
  const inserted = await sqlDb
    .insert(portalProjectLocations)
    .values(valuesToInsert)
    .returning();
  return inserted.map(serializeProjectLocationRow);
}

export async function updateProjectLocationSql(
  actor: BackendActor,
  projectId: string,
  locationId: string,
  updates: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects) {
    throw new HttpStatusError(403, 'Access denied.');
  }
  const proj = await loadProjectForActor(actor, projectId);
  const cleanLocId = cleanStr(locationId, 128);

  const rows = await sqlDb
    .select()
    .from(portalProjectLocations)
    .where(
      and(
        eq(portalProjectLocations.id, cleanLocId),
        eq(portalProjectLocations.projectId, proj.id)
      )
    )
    .limit(1);
  const current = rows[0];
  if (!current) throw new HttpStatusError(404, 'Project location not found.');

  const [updated] = await sqlDb
    .update(portalProjectLocations)
    .set({
      tehsil: updates.tehsil !== undefined ? cleanStr(updates.tehsil, 120) : current.tehsil,
      block: updates.block !== undefined ? cleanStr(updates.block, 120) : current.block,
      cluster: updates.cluster !== undefined ? cleanStr(updates.cluster, 120) : current.cluster,
      village:
        updates.village !== undefined
          ? cleanStr(updates.village, 120, current.village)
          : current.village,
      gramPanchayat:
        updates.gramPanchayat !== undefined
          ? cleanStr(updates.gramPanchayat, 120)
          : current.gramPanchayat,
      updatedAt: new Date(),
    })
    .where(eq(portalProjectLocations.id, current.id))
    .returning();

  return serializeProjectLocationRow(updated);
}

export async function deleteProjectLocationSql(
  actor: BackendActor,
  projectId: string,
  locationId: string
): Promise<boolean> {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects) {
    throw new HttpStatusError(403, 'Access denied.');
  }
  const proj = await loadProjectForActor(actor, projectId);
  const cleanLocId = cleanStr(locationId, 128);
  const deleted = await sqlDb
    .delete(portalProjectLocations)
    .where(
      and(
        eq(portalProjectLocations.id, cleanLocId),
        eq(portalProjectLocations.projectId, proj.id)
      )
    )
    .returning({ id: portalProjectLocations.id });
  return deleted.length > 0;
}

export async function listProjectTeamSql(actor: BackendActor, projectId: string) {
  const proj = await loadProjectForActor(actor, projectId);
  const perms = getEffectivePermissions(actor);
  if (
    actor.role !== 'admin' &&
    actor.role !== 'state_incharge' &&
    actor.role !== 'project_manager' &&
    !(actor.role === 'team_member' && perms.canViewProjectAuditAndTeam)
  ) {
    throw new HttpStatusError(403, 'Access denied: Cannot view project team.');
  }
  const rows = await sqlDb
    .select()
    .from(portalProjectTeamMembers)
    .where(eq(portalProjectTeamMembers.projectId, proj.id))
    .orderBy(desc(portalProjectTeamMembers.createdAt));
  return rows.map(serializeProjectTeamMemberRow);
}

export async function addProjectTeamMemberSql(
  actor: BackendActor,
  projectId: string,
  body: Record<string, unknown>
) {
  const proj = await loadProjectForActor(actor, projectId);
  const role: SecurityRole = isValidSecurityRole(body.role) ? body.role : 'field_worker';
  if (!canManageTargetRole(actor.role, role, actor)) {
    throw new HttpStatusError(403, `Access denied: Cannot assign ${role} to this project.`);
  }
  if (actor.role === 'team_member' && !actor.canCreateFieldWorkers) {
    throw new HttpStatusError(403, 'Access denied: Cannot add new Field Workers.');
  }

  const memberEmail = cleanStr(body.memberEmail, 200).toLowerCase();
  const memberName = cleanStr(body.memberName, 160, memberEmail.split('@')[0] || 'Member');
  if (!memberEmail || !memberEmail.includes('@')) {
    throw new HttpStatusError(400, 'A valid member email is required.');
  }

  const cleanVillages = sanitizeVillages(
    Array.isArray(body.assignedVillages) && body.assignedVillages.length > 0
      ? body.assignedVillages
      : typeof body.assignedVillage === 'string'
        ? body.assignedVillage.split(',')
        : []
  );
  const cleanVillageSummary = cleanStr(
    cleanVillages.length > 0 ? cleanVillages.join(', ') : body.assignedVillage,
    500
  );
  const accessMode: AccessMode =
    role === 'admin' ? 'edit' : isValidAccessMode(body.accessMode) ? body.accessMode : 'edit';
  const now = new Date();

  const [inserted] = await sqlDb
    .insert(portalProjectTeamMembers)
    .values({
      id: crypto.randomUUID(),
      ownerUid: proj.ownerUid || actor.ownerUid,
      projectId: proj.id,
      memberName,
      memberEmail,
      role,
      accessMode,
      assignedForms: role === 'admin' ? [] : sanitizeIdList(body.assignedForms, 80, 40),
      assignedThemes: role === 'admin' ? [] : sanitizeThemesList(body.assignedThemes),
      viewForms: role === 'admin' ? [] : sanitizeIdList(body.viewForms, 80, 40),
      editForms: role === 'admin' ? [] : sanitizeIdList(body.editForms, 80, 40),
      hiddenForms: role === 'admin' ? [] : sanitizeIdList(body.hiddenForms, 80, 40),
      canCreateTempForms: role === 'team_member' ? Boolean(body.canCreateTempForms) : false,
      canCreateFieldWorkers: role === 'team_member' ? Boolean(body.canCreateFieldWorkers) : false,
      canAssignVillagesToFieldWorkers:
        role === 'team_member' ? Boolean(body.canAssignVillagesToFieldWorkers) : false,
      workAssignmentRows:
        role === 'team_member' ? sanitizeWorkAssignmentRows(body.workAssignmentRows ?? []) : [],
      assignedTehsil: cleanStr(body.assignedTehsil, 120),
      assignedBlock: cleanStr(body.assignedBlock, 120),
      assignedCluster: cleanStr(body.assignedCluster, 120),
      assignedVillage: cleanVillageSummary,
      assignedVillages: cleanVillages,
      assignedByUid: actor.uid,
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return serializeProjectTeamMemberRow(inserted);
}

export async function updateProjectTeamMemberSql(
  actor: BackendActor,
  projectId: string,
  memberId: string,
  updates: Record<string, unknown>
) {
  const proj = await loadProjectForActor(actor, projectId);
  const cleanMemberId = cleanStr(memberId, 128);

  const rows = await sqlDb
    .select()
    .from(portalProjectTeamMembers)
    .where(
      and(
        eq(portalProjectTeamMembers.id, cleanMemberId),
        eq(portalProjectTeamMembers.projectId, proj.id)
      )
    )
    .limit(1);
  const currentRow = rows[0];
  if (!currentRow) throw new HttpStatusError(404, 'Team member not found.');
  const current = serializeProjectTeamMemberRow(currentRow);

  if (!canManageTargetRole(actor.role, current.role, actor)) {
    throw new HttpStatusError(403, 'Access denied: Cannot modify this team member.');
  }

  const nextVillages =
    updates.assignedVillages !== undefined
      ? sanitizeVillages(updates.assignedVillages)
      : updates.assignedVillage !== undefined
        ? sanitizeVillages(String(updates.assignedVillage).split(','))
        : current.assignedVillages;
  const nextVillageSummary = cleanStr(
    nextVillages.length > 0
      ? nextVillages.join(', ')
      : updates.assignedVillage ?? current.assignedVillage,
    500
  );

  if (updates.onlyVillagesUpdate) {
    const [updated] = await sqlDb
      .update(portalProjectTeamMembers)
      .set({
        assignedTehsil:
          updates.assignedTehsil !== undefined
            ? cleanStr(updates.assignedTehsil, 120)
            : current.assignedTehsil,
        assignedBlock:
          updates.assignedBlock !== undefined
            ? cleanStr(updates.assignedBlock, 120)
            : current.assignedBlock,
        assignedCluster:
          updates.assignedCluster !== undefined
            ? cleanStr(updates.assignedCluster, 120)
            : current.assignedCluster,
        assignedVillage: nextVillageSummary,
        assignedVillages: nextVillages,
        updatedAt: new Date(),
      })
      .where(eq(portalProjectTeamMembers.id, current.id))
      .returning();
    return serializeProjectTeamMemberRow(updated);
  }

  const nextRole: SecurityRole = isValidSecurityRole(updates.role)
    ? updates.role
    : current.role;
  if (!canManageTargetRole(actor.role, nextRole, actor)) {
    throw new HttpStatusError(403, `Access denied: Cannot set role ${nextRole}.`);
  }

  const [updated] = await sqlDb
    .update(portalProjectTeamMembers)
    .set({
      role: nextRole,
      accessMode:
        nextRole === 'admin'
          ? 'edit'
          : updates.accessMode !== undefined && isValidAccessMode(updates.accessMode)
            ? updates.accessMode
            : current.accessMode,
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
            ? sanitizeThemesList(updates.assignedThemes)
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
      canCreateTempForms:
        nextRole === 'team_member'
          ? updates.canCreateTempForms !== undefined
            ? Boolean(updates.canCreateTempForms)
            : current.canCreateTempForms
          : false,
      canCreateFieldWorkers:
        nextRole === 'team_member'
          ? updates.canCreateFieldWorkers !== undefined
            ? Boolean(updates.canCreateFieldWorkers)
            : current.canCreateFieldWorkers
          : false,
      canAssignVillagesToFieldWorkers:
        nextRole === 'team_member'
          ? updates.canAssignVillagesToFieldWorkers !== undefined
            ? Boolean(updates.canAssignVillagesToFieldWorkers)
            : current.canAssignVillagesToFieldWorkers
          : false,
      workAssignmentRows:
        nextRole === 'team_member'
          ? updates.workAssignmentRows !== undefined
            ? sanitizeWorkAssignmentRows(updates.workAssignmentRows)
            : current.workAssignmentRows
          : [],
      assignedTehsil:
        updates.assignedTehsil !== undefined
          ? cleanStr(updates.assignedTehsil, 120)
          : current.assignedTehsil,
      assignedBlock:
        updates.assignedBlock !== undefined
          ? cleanStr(updates.assignedBlock, 120)
          : current.assignedBlock,
      assignedCluster:
        updates.assignedCluster !== undefined
          ? cleanStr(updates.assignedCluster, 120)
          : current.assignedCluster,
      assignedVillage: nextVillageSummary,
      assignedVillages: nextVillages,
      updatedAt: new Date(),
    })
    .where(eq(portalProjectTeamMembers.id, current.id))
    .returning();

  return serializeProjectTeamMemberRow(updated);
}

export async function deleteProjectTeamMemberSql(
  actor: BackendActor,
  projectId: string,
  memberId: string
): Promise<boolean> {
  const proj = await loadProjectForActor(actor, projectId);
  const cleanMemberId = cleanStr(memberId, 128);
  const rows = await sqlDb
    .select()
    .from(portalProjectTeamMembers)
    .where(
      and(
        eq(portalProjectTeamMembers.id, cleanMemberId),
        eq(portalProjectTeamMembers.projectId, proj.id)
      )
    )
    .limit(1);
  if (!rows[0]) return false;
  const current = serializeProjectTeamMemberRow(rows[0]);
  if (!canManageTargetRole(actor.role, current.role, actor)) {
    throw new HttpStatusError(403, 'Access denied: Cannot remove this team member.');
  }
  await sqlDb
    .delete(portalProjectTeamMembers)
    .where(eq(portalProjectTeamMembers.id, rows[0].id));
  return true;
}

export async function syncUserAssignmentToProjectTeamsSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const memberEmail = cleanStr(body.memberEmail, 200).toLowerCase();
  if (!memberEmail) {
    return { syncedProjectIds: [], removedProjectIds: [], skippedProjectIds: [] };
  }
  const memberName = cleanStr(body.memberName, 160, memberEmail.split('@')[0] || 'Team Member');
  const role: SecurityRole = isValidSecurityRole(body.role) ? body.role : 'field_worker';
  const nextProjectIds = sanitizeIdList(body.assignedProjectIds, 128, 30);
  const prevProjectIds = sanitizeIdList(body.previousProjectIds, 128, 30);
  const nextSet = new Set(nextProjectIds);
  const removedCandidates = body.canRemoveFromUnassignedProjects
    ? prevProjectIds.filter((pid) => !nextSet.has(pid))
    : [];
  const onlyVillagesUpdate = Boolean(body.onlyVillagesUpdate);

  const syncedProjectIds: string[] = [];
  const removedProjectIds: string[] = [];
  const skippedProjectIds: string[] = [];

  for (const projectId of nextProjectIds) {
    try {
      await loadProjectForActor(actor, projectId);
      const existing = await sqlDb
        .select()
        .from(portalProjectTeamMembers)
        .where(
          and(
            eq(portalProjectTeamMembers.projectId, projectId),
            eq(portalProjectTeamMembers.ownerUid, actor.ownerUid)
          )
        );
      const match = existing.find(
        (m) => m.memberEmail.trim().toLowerCase() === memberEmail
      );

      if (match) {
        await updateProjectTeamMemberSql(actor, projectId, match.id, {
          role,
          accessMode: body.accessMode,
          assignedForms: body.assignedForms,
          assignedThemes: body.assignedThemes,
          viewForms: body.viewForms,
          editForms: body.editForms,
          hiddenForms: body.hiddenForms,
          canCreateTempForms: body.canCreateTempForms,
          canCreateFieldWorkers: body.canCreateFieldWorkers,
          canAssignVillagesToFieldWorkers: body.canAssignVillagesToFieldWorkers,
          workAssignmentRows: body.workAssignmentRows,
          assignedTehsil: body.assignedTehsil,
          assignedBlock: body.assignedBlock,
          assignedCluster: body.assignedCluster,
          assignedVillages: body.assignedVillages,
          onlyVillagesUpdate,
        });
      } else if (!onlyVillagesUpdate) {
        await addProjectTeamMemberSql(actor, projectId, {
          memberName,
          memberEmail,
          role,
          accessMode: body.accessMode,
          assignedForms: body.assignedForms,
          assignedThemes: body.assignedThemes,
          viewForms: body.viewForms,
          editForms: body.editForms,
          hiddenForms: body.hiddenForms,
          canCreateTempForms: body.canCreateTempForms,
          canCreateFieldWorkers: body.canCreateFieldWorkers,
          canAssignVillagesToFieldWorkers: body.canAssignVillagesToFieldWorkers,
          workAssignmentRows: body.workAssignmentRows,
          assignedTehsil: body.assignedTehsil,
          assignedBlock: body.assignedBlock,
          assignedCluster: body.assignedCluster,
          assignedVillages: body.assignedVillages,
        });
      }
      syncedProjectIds.push(projectId);
    } catch {
      skippedProjectIds.push(projectId);
    }
  }

  for (const oldProjectId of removedCandidates) {
    try {
      await loadProjectForActor(actor, oldProjectId);
      const existing = await sqlDb
        .select()
        .from(portalProjectTeamMembers)
        .where(
          and(
            eq(portalProjectTeamMembers.projectId, oldProjectId),
            eq(portalProjectTeamMembers.ownerUid, actor.ownerUid)
          )
        );
      const matches = existing.filter(
        (m) => m.memberEmail.trim().toLowerCase() === memberEmail
      );
      for (const m of matches) {
        await deleteProjectTeamMemberSql(actor, oldProjectId, m.id);
      }
      if (matches.length > 0) {
        removedProjectIds.push(oldProjectId);
      }
    } catch {
      skippedProjectIds.push(oldProjectId);
    }
  }

  return { syncedProjectIds, removedProjectIds, skippedProjectIds };
}

// ======================= LOCATION DIRECTORY =======================

export async function listLocationDirectorySql(actor: BackendActor) {
  const rows = await sqlDb
    .select()
    .from(locationDirectory)
    .where(eq(locationDirectory.ownerUid, actor.ownerUid))
    .orderBy(desc(locationDirectory.createdAt));
  return rows.map(serializeLocationDirectoryRow);
}

export async function createLocationDirectorySql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && actor.role !== 'admin') {
    throw new HttpStatusError(403, 'Access denied: Cannot add Location Directory entries.');
  }
  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'locationDirectory',
    payload: body,
  });
  const stateName = cleanStr(body.stateName, 120);
  const districtName = cleanStr(body.districtName, 120);
  const tehsilName = cleanStr(body.tehsilName, 120);
  const blockName = cleanStr(body.blockName, 120);
  const clusterName = cleanStr(body.clusterName, 120);
  const gramPanchayat = cleanStr(body.gramPanchayat, 120);
  const villageName = cleanStr(body.villageName, 120);

  const missing: string[] = [];
  if (!stateName) missing.push('State');
  if (!districtName) missing.push('District');
  if (!tehsilName) missing.push('Tehsil');
  if (!blockName) missing.push('Block');
  if (!clusterName) missing.push('Cluster');
  if (!gramPanchayat) missing.push('Gram Panchayat');
  if (!villageName) missing.push('Village');
  if (missing.length > 0) {
    throw new HttpStatusError(
      400,
      `All 7 Location Directory fields are mandatory. Missing: ${missing.join(', ')}.`
    );
  }

  const now = new Date();
  const [inserted] = await sqlDb
    .insert(locationDirectory)
    .values({
      id: crypto.randomUUID(),
      ownerUid: actor.ownerUid,
      stateName,
      districtName,
      tehsilName,
      blockName,
      clusterName,
      gramPanchayat,
      villageName,
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  void safeBumpSchemaVersion({
    kind: 'location',
    summary: `Location directory updated: ${villageName}, ${districtName}.`,
    topics: ['location_directory'],
    updatedByEmail: actor.email,
  });
  return serializeLocationDirectoryRow(inserted);
}

export async function createLocationDirectoryBatchSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && actor.role !== 'admin') {
    throw new HttpStatusError(403, 'Access denied: Cannot add Location Directory entries.');
  }
  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'locationDirectory',
    payload: body,
    isPartialUpdate: true,
  });
  const rawEntries = Array.isArray(body.entries) ? body.entries : [];
  if (rawEntries.length === 0) return [];

  const now = new Date();
  const values: Array<typeof locationDirectory.$inferInsert> = [];

  for (let i = 0; i < Math.min(rawEntries.length, 500); i += 1) {
    const e = rawEntries[i];
    if (!e || typeof e !== 'object') continue;
    const item = e as Record<string, unknown>;
    const stateName = cleanStr(item.stateName, 120);
    const districtName = cleanStr(item.districtName, 120);
    const tehsilName = cleanStr(item.tehsilName, 120);
    const blockName = cleanStr(item.blockName, 120);
    const clusterName = cleanStr(item.clusterName, 120);
    const gramPanchayat = cleanStr(item.gramPanchayat, 120);
    const villageName = cleanStr(item.villageName, 120);

    if (
      !stateName &&
      !districtName &&
      !tehsilName &&
      !blockName &&
      !clusterName &&
      !gramPanchayat &&
      !villageName
    ) {
      continue;
    }

    const missing: string[] = [];
    if (!stateName) missing.push('State');
    if (!districtName) missing.push('District');
    if (!tehsilName) missing.push('Tehsil');
    if (!blockName) missing.push('Block');
    if (!clusterName) missing.push('Cluster');
    if (!gramPanchayat) missing.push('Gram Panchayat');
    if (!villageName) missing.push('Village');
    if (missing.length > 0) {
      throw new HttpStatusError(
        400,
        `Row #${i + 1}: All 7 Location Directory fields are mandatory. Missing: ${missing.join(', ')}.`
      );
    }

    values.push({
      id: crypto.randomUUID(),
      ownerUid: actor.ownerUid,
      stateName,
      districtName,
      tehsilName,
      blockName,
      clusterName,
      gramPanchayat,
      villageName,
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (values.length === 0) return [];
  const inserted = await sqlDb.insert(locationDirectory).values(values).returning();
  void safeBumpSchemaVersion({
    kind: 'location',
    summary: `Batch added ${inserted.length} location directory entr${inserted.length === 1 ? 'y' : 'ies'}.`,
    topics: ['location_directory'],
    updatedByEmail: actor.email,
  });
  return inserted.map(serializeLocationDirectoryRow);
}

export async function updateLocationDirectorySql(
  actor: BackendActor,
  id: string,
  updates: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && actor.role !== 'admin') {
    throw new HttpStatusError(403, 'Access denied.');
  }
  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'locationDirectory',
    payload: updates,
    isPartialUpdate: true,
  });
  const cleanId = cleanStr(id, 128);
  const rows = await sqlDb
    .select()
    .from(locationDirectory)
    .where(and(eq(locationDirectory.id, cleanId), eq(locationDirectory.ownerUid, actor.ownerUid)))
    .limit(1);
  const current = rows[0];
  if (!current) throw new HttpStatusError(404, 'Location entry not found.');

  const stateName =
    updates.stateName !== undefined ? cleanStr(updates.stateName, 120) : current.stateName;
  const districtName =
    updates.districtName !== undefined
      ? cleanStr(updates.districtName, 120)
      : current.districtName;
  const tehsilName =
    updates.tehsilName !== undefined ? cleanStr(updates.tehsilName, 120) : current.tehsilName;
  const blockName =
    updates.blockName !== undefined ? cleanStr(updates.blockName, 120) : current.blockName;
  const clusterName =
    updates.clusterName !== undefined ? cleanStr(updates.clusterName, 120) : current.clusterName;
  const gramPanchayat =
    updates.gramPanchayat !== undefined
      ? cleanStr(updates.gramPanchayat, 120)
      : current.gramPanchayat;
  const villageName =
    updates.villageName !== undefined ? cleanStr(updates.villageName, 120) : current.villageName;

  const missing: string[] = [];
  if (!stateName) missing.push('State');
  if (!districtName) missing.push('District');
  if (!tehsilName) missing.push('Tehsil');
  if (!blockName) missing.push('Block');
  if (!clusterName) missing.push('Cluster');
  if (!gramPanchayat) missing.push('Gram Panchayat');
  if (!villageName) missing.push('Village');
  if (missing.length > 0) {
    throw new HttpStatusError(
      400,
      `All 7 Location Directory fields are mandatory. Missing: ${missing.join(', ')}.`
    );
  }

  const [updated] = await sqlDb
    .update(locationDirectory)
    .set({
      stateName,
      districtName,
      tehsilName,
      blockName,
      clusterName,
      gramPanchayat,
      villageName,
      updatedAt: new Date(),
    })
    .where(eq(locationDirectory.id, current.id))
    .returning();

  void safeBumpSchemaVersion({
    kind: 'location',
    summary: `Location directory updated: ${villageName}, ${districtName}.`,
    topics: ['location_directory'],
    updatedByEmail: actor.email,
  });
  return serializeLocationDirectoryRow(updated);
}

export async function deleteLocationDirectorySql(
  actor: BackendActor,
  id: string
): Promise<boolean> {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && actor.role !== 'admin') {
    throw new HttpStatusError(403, 'Access denied.');
  }
  const cleanId = cleanStr(id, 128);
  const deleted = await sqlDb
    .delete(locationDirectory)
    .where(and(eq(locationDirectory.id, cleanId), eq(locationDirectory.ownerUid, actor.ownerUid)))
    .returning({ id: locationDirectory.id });
  if (deleted.length > 0) {
    void safeBumpSchemaVersion({
      kind: 'location',
      summary: 'Location directory entry deleted.',
      topics: ['location_directory'],
      updatedByEmail: actor.email,
    });
  }
  return deleted.length > 0;
}

// ======================= ORG & OFFICE LOCATIONS DIRECTORY =======================

async function withOrgOfficeLocationsSchemaRecovery<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703') {
      const healed = await ensureOrgOfficeLocationsSchemaOnDemand();
      if (healed) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Organizations & Office Locations table is initializing. Please retry in a few seconds.'
      );
    }
    throw err;
  }
}

export async function listOrgOfficeLocationsSql(actor: BackendActor) {
  const rows = await withOrgOfficeLocationsSchemaRecovery(() =>
    sqlDb
      .select()
      .from(orgOfficeLocationDirectory)
      .where(eq(orgOfficeLocationDirectory.ownerUid, actor.ownerUid))
      .orderBy(desc(orgOfficeLocationDirectory.createdAt))
  );
  return rows.map(serializeOrgOfficeLocationRow);
}

export async function createOrgOfficeLocationSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && !perms.canManageOrganizations && actor.role !== 'admin') {
    throw new HttpStatusError(
      403,
      'Access denied: Cannot add Organizations & Office Location entries.'
    );
  }
  const stateName = cleanStr(body.stateName, 120);
  const districtName = cleanStr(body.districtName, 120);
  const tehsilName = cleanStr(body.tehsilName, 120);
  const blockName = cleanStr(body.blockName, 120);
  const cityTownName = cleanStr(body.cityTownName, 120);

  const missing: string[] = [];
  if (!stateName) missing.push('State');
  if (!districtName) missing.push('District');
  if (missing.length > 0) {
    throw new HttpStatusError(
      400,
      `State and District are mandatory for Organization & Office locations. Missing: ${missing.join(', ')}.`
    );
  }

  const now = new Date();
  const [inserted] = await withOrgOfficeLocationsSchemaRecovery(() =>
    sqlDb
      .insert(orgOfficeLocationDirectory)
      .values({
        id: crypto.randomUUID(),
        ownerUid: actor.ownerUid,
        stateName,
        districtName,
        tehsilName,
        blockName,
        cityTownName,
        createdByUid: actor.uid,
        createdByEmail: actor.email,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  );
  return serializeOrgOfficeLocationRow(inserted);
}

export async function createOrgOfficeLocationsBatchSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && !perms.canManageOrganizations && actor.role !== 'admin') {
    throw new HttpStatusError(
      403,
      'Access denied: Cannot add Organizations & Office Location entries.'
    );
  }
  const rawEntries = Array.isArray(body.entries) ? body.entries : [];
  if (rawEntries.length === 0) return [];

  const now = new Date();
  const values: Array<typeof orgOfficeLocationDirectory.$inferInsert> = [];

  for (let i = 0; i < Math.min(rawEntries.length, 500); i += 1) {
    const e = rawEntries[i];
    if (!e || typeof e !== 'object') continue;
    const item = e as Record<string, unknown>;
    const stateName = cleanStr(item.stateName, 120);
    const districtName = cleanStr(item.districtName, 120);
    const tehsilName = cleanStr(item.tehsilName, 120);
    const blockName = cleanStr(item.blockName, 120);
    const cityTownName = cleanStr(item.cityTownName, 120);

    if (!stateName && !districtName && !tehsilName && !blockName && !cityTownName) {
      continue;
    }

    const missing: string[] = [];
    if (!stateName) missing.push('State');
    if (!districtName) missing.push('District');
    if (missing.length > 0) {
      throw new HttpStatusError(
        400,
        `Row #${i + 1}: State and District are mandatory. Missing: ${missing.join(', ')}.`
      );
    }

    values.push({
      id: crypto.randomUUID(),
      ownerUid: actor.ownerUid,
      stateName,
      districtName,
      tehsilName,
      blockName,
      cityTownName,
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (values.length === 0) return [];
  const inserted = await withOrgOfficeLocationsSchemaRecovery(() =>
    sqlDb.insert(orgOfficeLocationDirectory).values(values).returning()
  );
  return inserted.map(serializeOrgOfficeLocationRow);
}

export async function updateOrgOfficeLocationSql(
  actor: BackendActor,
  id: string,
  updates: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && !perms.canManageOrganizations && actor.role !== 'admin') {
    throw new HttpStatusError(403, 'Access denied.');
  }
  const cleanId = cleanStr(id, 128);
  const rows = await withOrgOfficeLocationsSchemaRecovery(() =>
    sqlDb
      .select()
      .from(orgOfficeLocationDirectory)
      .where(
        and(
          eq(orgOfficeLocationDirectory.id, cleanId),
          eq(orgOfficeLocationDirectory.ownerUid, actor.ownerUid)
        )
      )
      .limit(1)
  );
  const current = rows[0];
  if (!current) throw new HttpStatusError(404, 'Organization / Office location entry not found.');

  const stateName =
    updates.stateName !== undefined ? cleanStr(updates.stateName, 120) : current.stateName;
  const districtName =
    updates.districtName !== undefined
      ? cleanStr(updates.districtName, 120)
      : current.districtName;
  const tehsilName =
    updates.tehsilName !== undefined ? cleanStr(updates.tehsilName, 120) : current.tehsilName;
  const blockName =
    updates.blockName !== undefined ? cleanStr(updates.blockName, 120) : current.blockName;
  const cityTownName =
    updates.cityTownName !== undefined
      ? cleanStr(updates.cityTownName, 120)
      : current.cityTownName;

  const missing: string[] = [];
  if (!stateName) missing.push('State');
  if (!districtName) missing.push('District');
  if (missing.length > 0) {
    throw new HttpStatusError(
      400,
      `State and District are mandatory. Missing: ${missing.join(', ')}.`
    );
  }

  const [updated] = await withOrgOfficeLocationsSchemaRecovery(() =>
    sqlDb
      .update(orgOfficeLocationDirectory)
      .set({
        stateName,
        districtName,
        tehsilName,
        blockName,
        cityTownName,
        updatedAt: new Date(),
      })
      .where(eq(orgOfficeLocationDirectory.id, current.id))
      .returning()
  );

  return serializeOrgOfficeLocationRow(updated);
}

export async function deleteOrgOfficeLocationSql(
  actor: BackendActor,
  id: string
): Promise<boolean> {
  const perms = getEffectivePermissions(actor);
  if (!perms.canManageProjects && !perms.canManageOrganizations && actor.role !== 'admin') {
    throw new HttpStatusError(403, 'Access denied.');
  }
  const cleanId = cleanStr(id, 128);
  const deleted = await withOrgOfficeLocationsSchemaRecovery(() =>
    sqlDb
      .delete(orgOfficeLocationDirectory)
      .where(
        and(
          eq(orgOfficeLocationDirectory.id, cleanId),
          eq(orgOfficeLocationDirectory.ownerUid, actor.ownerUid)
        )
      )
      .returning({ id: orgOfficeLocationDirectory.id })
  );
  return deleted.length > 0;
}

// ======================= DROPDOWN OPTIONS =======================

export async function listDropdownOptionsSql(actor: BackendActor) {
  const rows = await sqlDb
    .select()
    .from(dropdownOptions)
    .where(eq(dropdownOptions.ownerUid, actor.ownerUid))
    .orderBy(asc(dropdownOptions.createdAt));
  return rows.map(serializeDropdownRow);
}

export async function addDropdownOptionSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  if (
    actor.role !== 'admin' &&
    actor.role !== 'state_incharge' &&
    actor.role !== 'project_manager'
  ) {
    throw new HttpStatusError(403, 'Access denied: Cannot add dropdown options.');
  }
  const fieldKey = cleanStr(body.fieldKey, 120);
  const value = cleanStr(body.value, 200);
  if (!fieldKey || !value) {
    throw new HttpStatusError(400, 'fieldKey and value are required.');
  }
  const [inserted] = await sqlDb
    .insert(dropdownOptions)
    .values({
      id: crypto.randomUUID(),
      ownerUid: actor.ownerUid,
      fieldKey,
      value,
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      createdByRole: actor.role,
      createdAt: new Date(),
    })
    .returning();
  void safeBumpSchemaVersion({
    kind: 'dropdown',
    summary: `Dropdown option added for "${fieldKey}": ${value}.`,
    topics: ['dropdown_options'],
    updatedByEmail: actor.email,
  });
  return serializeDropdownRow(inserted);
}

export async function deleteDropdownOptionSql(
  actor: BackendActor,
  id: string
): Promise<boolean> {
  if (
    actor.role !== 'admin' &&
    actor.role !== 'state_incharge' &&
    actor.role !== 'project_manager'
  ) {
    throw new HttpStatusError(403, 'Access denied: Cannot delete dropdown options.');
  }
  const cleanId = cleanStr(id, 128);
  const deleted = await sqlDb
    .delete(dropdownOptions)
    .where(and(eq(dropdownOptions.id, cleanId), eq(dropdownOptions.ownerUid, actor.ownerUid)))
    .returning({ id: dropdownOptions.id, fieldKey: dropdownOptions.fieldKey });
  if (deleted.length > 0) {
    void safeBumpSchemaVersion({
      kind: 'dropdown',
      summary: `Dropdown option removed from "${deleted[0].fieldKey}".`,
      topics: ['dropdown_options'],
      updatedByEmail: actor.email,
    });
  }
  return deleted.length > 0;
}

// ======================= CUSTOM TEMPORARY FORMS =======================

async function loadCustomFormForActor(actor: BackendActor, formId: string) {
  const cleanId = cleanStr(formId, 128);
  if (!cleanId) throw new HttpStatusError(400, 'Invalid form ID.');
  const rows = await sqlDb
    .select()
    .from(portalCustomForms)
    .where(eq(portalCustomForms.id, cleanId))
    .limit(1);
  const row = rows[0];
  if (!row) throw new HttpStatusError(404, 'Temporary form not found.');
  if (!matchesOwnerScope(actor, row.ownerUid, row.createdByUid)) {
    throw new HttpStatusError(403, 'Access denied for this temporary form.');
  }
  if (!orgAllowedForActor(actor, row.organizationId)) {
    throw new HttpStatusError(403, 'Access denied: Form belongs to another organization.');
  }
  if (!projectAllowedForActor(actor, row.projectId)) {
    throw new HttpStatusError(403, 'Access denied: Form belongs to another project.');
  }
  return row;
}

export async function listCustomFormsWithCountsSql(
  actor: BackendActor,
  options: { includeInactive?: boolean; onlySubmittedByUid?: string } = {}
) {
  const scopeFilter =
    actor.role === 'admin' && actor.ownerUid === actor.uid
      ? or(eq(portalCustomForms.ownerUid, actor.ownerUid), isNull(portalCustomForms.ownerUid))
      : eq(portalCustomForms.ownerUid, actor.ownerUid);

  const forms = await sqlDb
    .select()
    .from(portalCustomForms)
    .where(scopeFilter)
    .orderBy(desc(portalCustomForms.createdAt));

  const visibleForms = forms.filter((f) => {
    if (!matchesOwnerScope(actor, f.ownerUid, f.createdByUid)) return false;
    if (!orgAllowedForActor(actor, f.organizationId)) return false;
    if (!projectAllowedForActor(actor, f.projectId)) return false;
    if (!options.includeInactive && (f.isActive === false || f.isArchived === true)) {
      return false;
    }
    return true;
  });

  if (visibleForms.length === 0) return [];

  const subs = await sqlDb
    .select({
      formId: portalCustomFormSubmissions.formId,
      submittedByUid: portalCustomFormSubmissions.submittedByUid,
    })
    .from(portalCustomFormSubmissions)
    .where(eq(portalCustomFormSubmissions.ownerUid, actor.ownerUid));

  const countMap = new Map<string, number>();
  for (const s of subs) {
    if (options.onlySubmittedByUid && s.submittedByUid !== options.onlySubmittedByUid) {
      continue;
    }
    countMap.set(s.formId, (countMap.get(s.formId) || 0) + 1);
  }

  return visibleForms.map((f) => serializeCustomFormRow(f, countMap.get(f.id) || 0));
}

export async function getCustomFormByIdSql(actor: BackendActor, formId: string) {
  const row = await loadCustomFormForActor(actor, formId);
  return serializeCustomFormRow(row, 0);
}

export async function createCustomFormSql(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canDesignTempForms) {
    throw new HttpStatusError(403, 'Access denied: Your role cannot design temporary forms.');
  }

  const projectId = cleanStr(body.projectId, 128);
  if (!projectId) {
    throw new HttpStatusError(
      400,
      'Please select a respective project. Temporary forms can only be created for a specific project.'
    );
  }
  await loadProjectForActor(actor, projectId);

  const fields = sanitizeFormFields(body.fields);
  if (fields.length === 0) {
    throw new HttpStatusError(400, 'Add at least one field to the temporary form.');
  }
  const title = cleanStr(body.title, 200);
  if (!title) {
    throw new HttpStatusError(400, 'Form title is required.');
  }

  const now = new Date();
  const [inserted] = await sqlDb
    .insert(portalCustomForms)
    .values({
      id: crypto.randomUUID(),
      ownerUid: actor.ownerUid,
      organizationId: cleanOptStr(body.organizationId, 128),
      organizationName: cleanOptStr(body.organizationName, 200),
      projectId,
      projectName: cleanOptStr(body.projectName, 200),
      title,
      description: cleanStr(body.description, 1500),
      fields,
      isActive: body.isActive !== false,
      isArchived: false,
      archivedAt: null,
      archivedByUid: null,
      archivedByEmail: null,
      expiresAt: cleanOptStr(body.expiresAt, 40),
      stateName: cleanStr(body.stateName, 120, 'Madhya Pradesh'),
      districtName: cleanStr(body.districtName, 120, 'Mandla'),
      blockName: cleanStr(body.blockName, 120),
      villageName: cleanStr(body.villageName, 120),
      createdByUid: actor.uid,
      createdByEmail: actor.email,
      createdByRole: actor.role,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  void safeBumpSchemaVersion({
    kind: 'custom_form',
    summary: `Custom form created: ${title}.`,
    topics: ['custom_forms'],
    updatedByEmail: actor.email,
  });
  return serializeCustomFormRow(inserted, 0);
}

export async function updateCustomFormSql(
  actor: BackendActor,
  formId: string,
  updates: Record<string, unknown>
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canDesignTempForms) {
    throw new HttpStatusError(403, 'Access denied: Your role cannot edit temporary forms.');
  }
  const current = await loadCustomFormForActor(actor, formId);
  if (current.isArchived) {
    throw new HttpStatusError(
      400,
      'Restore this archived temporary form before modifying its fields or settings.'
    );
  }

  const nextFields =
    updates.fields !== undefined
      ? sanitizeFormFields(updates.fields)
      : Array.isArray(current.fields)
        ? current.fields
        : [];
  if (nextFields.length === 0) {
    throw new HttpStatusError(400, 'Form must have at least one field.');
  }

  const nextProjectId = current.projectId
    ? current.projectId
    : updates.projectId !== undefined
      ? cleanOptStr(updates.projectId, 128)
      : current.projectId;

  const [updated] = await sqlDb
    .update(portalCustomForms)
    .set({
      organizationId:
        updates.organizationId !== undefined
          ? cleanOptStr(updates.organizationId, 128)
          : current.organizationId,
      organizationName:
        updates.organizationName !== undefined
          ? cleanOptStr(updates.organizationName, 200)
          : current.organizationName,
      projectId: nextProjectId,
      projectName:
        updates.projectName !== undefined
          ? cleanOptStr(updates.projectName, 200)
          : current.projectName,
      title:
        updates.title !== undefined && cleanStr(updates.title, 200)
          ? cleanStr(updates.title, 200)
          : current.title,
      description:
        updates.description !== undefined
          ? cleanStr(updates.description, 1500)
          : current.description,
      fields: nextFields,
      isActive: updates.isActive !== undefined ? Boolean(updates.isActive) : current.isActive,
      expiresAt:
        updates.expiresAt !== undefined
          ? cleanOptStr(updates.expiresAt, 40)
          : current.expiresAt,
      updatedAt: new Date(),
    })
    .where(eq(portalCustomForms.id, current.id))
    .returning();

  void safeBumpSchemaVersion({
    kind: 'custom_form',
    summary: `Custom form schema updated: ${updated.title}.`,
    topics: ['custom_forms'],
    updatedByEmail: actor.email,
  });
  return serializeCustomFormRow(updated, 0);
}

export async function archiveCustomFormSql(actor: BackendActor, formId: string) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canDesignTempForms) {
    throw new HttpStatusError(403, 'Access denied.');
  }
  const current = await loadCustomFormForActor(actor, formId);
  const [updated] = await sqlDb
    .update(portalCustomForms)
    .set({
      isArchived: true,
      isActive: false,
      archivedAt: new Date().toISOString().slice(0, 40),
      archivedByUid: actor.uid,
      archivedByEmail: actor.email,
      updatedAt: new Date(),
    })
    .where(eq(portalCustomForms.id, current.id))
    .returning();
  void safeBumpSchemaVersion({
    kind: 'custom_form',
    summary: `Custom form archived: ${updated.title}.`,
    topics: ['custom_forms'],
    updatedByEmail: actor.email,
  });
  return serializeCustomFormRow(updated, 0);
}

export async function restoreCustomFormSql(
  actor: BackendActor,
  formId: string,
  reopenActive = true
) {
  const perms = getEffectivePermissions(actor);
  if (!perms.canDesignTempForms) {
    throw new HttpStatusError(403, 'Access denied.');
  }
  const current = await loadCustomFormForActor(actor, formId);
  const [updated] = await sqlDb
    .update(portalCustomForms)
    .set({
      isArchived: false,
      isActive: Boolean(reopenActive),
      archivedAt: null,
      archivedByUid: null,
      archivedByEmail: null,
      updatedAt: new Date(),
    })
    .where(eq(portalCustomForms.id, current.id))
    .returning();
  void safeBumpSchemaVersion({
    kind: 'custom_form',
    summary: `Custom form restored: ${updated.title}.`,
    topics: ['custom_forms'],
    updatedByEmail: actor.email,
  });
  return serializeCustomFormRow(updated, 0);
}

export async function deleteCustomFormSql(actor: BackendActor, formId: string): Promise<boolean> {
  const perms = getEffectivePermissions(actor);
  if (!perms.canDesignTempForms) {
    throw new HttpStatusError(403, 'Access denied.');
  }
  const current = await loadCustomFormForActor(actor, formId);
  await sqlDb.delete(portalCustomForms).where(eq(portalCustomForms.id, current.id));
  void safeBumpSchemaVersion({
    kind: 'custom_form',
    summary: `Custom form deleted: ${current.title}.`,
    topics: ['custom_forms'],
    updatedByEmail: actor.email,
  });
  return true;
}

export async function listCustomFormSubmissionsSql(
  actor: BackendActor,
  formId: string,
  onlySubmittedByUid?: string
) {
  const form = await loadCustomFormForActor(actor, formId);
  const rows = await sqlDb
    .select()
    .from(portalCustomFormSubmissions)
    .where(eq(portalCustomFormSubmissions.formId, form.id))
    .orderBy(desc(portalCustomFormSubmissions.createdAt));

  return rows
    .filter((r) => matchesOwnerScope(actor, r.ownerUid, r.submittedByUid))
    .filter((r) => !onlySubmittedByUid || r.submittedByUid === onlySubmittedByUid)
    .map(serializeCustomSubmissionRow);
}

export async function createCustomFormSubmissionSql(
  actor: BackendActor,
  formId: string,
  body: Record<string, unknown>
) {
  if (actor.role !== 'admin' && actor.accessMode === 'view_only') {
    throw new HttpStatusError(
      403,
      'Data entry permission is deactivated for your account (View Only).'
    );
  }
  const perms = getEffectivePermissions(actor);
  if (!perms.canCreateRecords) {
    throw new HttpStatusError(403, 'Access denied: View-only role cannot submit responses.');
  }
  const form = await loadCustomFormForActor(actor, formId);
  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'tempForms',
    payload: body,
    isPartialUpdate: false,
  });
  const village = cleanStr(body.village, 120);
  if (!villageAllowedForActor(actor, village)) {
    throw new HttpStatusError(
      403,
      `Access denied: You are not authorized to submit responses for ${village}.`
    );
  }
  const responses =
    body.responses && typeof body.responses === 'object'
      ? (body.responses as Record<string, string | number | boolean>)
      : {};

  const now = new Date();
  const [inserted] = await sqlDb
    .insert(portalCustomFormSubmissions)
    .values({
      id: crypto.randomUUID(),
      ownerUid: form.ownerUid || actor.ownerUid,
      formId: form.id,
      organizationId: form.organizationId ?? cleanOptStr(body.organizationId, 128),
      organizationName: form.organizationName ?? cleanOptStr(body.organizationName, 200),
      projectId: form.projectId ?? cleanOptStr(body.projectId, 128),
      village,
      stateName: cleanStr(body.stateName, 120, 'Madhya Pradesh'),
      districtName: cleanStr(body.districtName, 120, 'Mandla'),
      blockName: cleanStr(body.blockName, 120),
      responses,
      submittedByUid: actor.uid,
      submittedByEmail: actor.email,
      submittedByRole: actor.role,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return serializeCustomSubmissionRow(inserted);
}

export async function bulkCreateCustomFormSubmissionsSql(
  actor: BackendActor,
  formId: string,
  body: Record<string, unknown>
): Promise<number> {
  if (actor.role !== 'admin' && actor.accessMode === 'view_only') {
    throw new HttpStatusError(
      403,
      'Data entry permission is deactivated for your account (View Only).'
    );
  }
  const perms = getEffectivePermissions(actor);
  if (!perms.canCreateRecords) {
    throw new HttpStatusError(403, 'Access denied.');
  }
  const form = await loadCustomFormForActor(actor, formId);
  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'tempForms',
  });
  const fields: CustomFormField[] = Array.isArray(form.fields)
    ? form.fields
    : sanitizeFormFields(body.fields);
  const rawRows = Array.isArray(body.rows) ? body.rows.slice(0, 500) : [];
  if (rawRows.length === 0) return 0;

  const now = new Date();
  const valuesToInsert: Array<typeof portalCustomFormSubmissions.$inferInsert> = [];

  for (const rawRow of rawRows) {
    if (!rawRow || typeof rawRow !== 'object') continue;
    const row = rawRow as Record<string, unknown>;
    const village = cleanStr(row.village, 120);
    if (village && !villageAllowedForActor(actor, village)) {
      throw new HttpStatusError(
        403,
        `Access denied: Village ${village} is outside your assigned scope.`
      );
    }
    const rawResponses =
      row.responses && typeof row.responses === 'object'
        ? (row.responses as Record<string, unknown>)
        : {};
    const sanitizedResponses: Record<string, string | number | boolean> = {};
    let hasAnyValue = Boolean(village);

    for (const field of fields) {
      const val = rawResponses[field.id];
      if (field.type === 'checkbox') {
        const lower = String(val ?? '').trim().toLowerCase();
        const boolVal =
          typeof val === 'boolean'
            ? val
            : ['yes', 'true', '1', 'y', 'haan', 'ha'].includes(lower);
        sanitizedResponses[field.id] = boolVal;
        if (val !== undefined && val !== null && val !== '') hasAnyValue = true;
      } else if (
        field.type === 'number' ||
        field.type === 'amount' ||
        field.type === 'area_hectare' ||
        field.type === 'area_acre'
      ) {
        if (val === undefined || val === null || String(val).trim() === '') {
          sanitizedResponses[field.id] = '';
        } else {
          const num = Number(
            String(val)
              .replace(/[₹,]/g, '')
              .replace(/\b(rs\.?|inr|ha|hectare|hectares|acre|acres)\b/gi, '')
              .trim()
          );
          if (Number.isFinite(num)) {
            sanitizedResponses[field.id] = num;
            hasAnyValue = true;
          } else {
            sanitizedResponses[field.id] = '';
          }
        }
      } else {
        const rawStr =
          val !== undefined && val !== null ? String(val).trim().slice(0, 2000) : '';
        const strVal = field.type === 'unique_id' ? rawStr.toUpperCase() : rawStr;
        sanitizedResponses[field.id] = strVal;
        if (strVal) hasAnyValue = true;
      }
    }

    if (hasAnyValue) {
      valuesToInsert.push({
        id: crypto.randomUUID(),
        ownerUid: form.ownerUid || actor.ownerUid,
        formId: form.id,
        organizationId: form.organizationId ?? cleanOptStr(body.organizationId, 128),
        organizationName: form.organizationName ?? cleanOptStr(body.organizationName, 200),
        projectId: form.projectId ?? cleanOptStr(body.projectId, 128),
        village,
        stateName: cleanStr(body.stateName, 120, 'Madhya Pradesh'),
        districtName: cleanStr(body.districtName, 120, 'Mandla'),
        blockName: cleanStr(body.blockName, 120),
        responses: sanitizedResponses,
        submittedByUid: actor.uid,
        submittedByEmail: actor.email,
        submittedByRole: actor.role,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  if (valuesToInsert.length === 0) return 0;
  for (let i = 0; i < valuesToInsert.length; i += 250) {
    await sqlDb
      .insert(portalCustomFormSubmissions)
      .values(valuesToInsert.slice(i, i + 250));
  }
  return valuesToInsert.length;
}

export async function deleteCustomFormSubmissionSql(
  actor: BackendActor,
  formId: string,
  submissionId: string
): Promise<boolean> {
  const form = await loadCustomFormForActor(actor, formId);
  const perms = getEffectivePermissions(actor);
  const cleanSubId = cleanStr(submissionId, 128);
  const rows = await sqlDb
    .select()
    .from(portalCustomFormSubmissions)
    .where(
      and(
        eq(portalCustomFormSubmissions.id, cleanSubId),
        eq(portalCustomFormSubmissions.formId, form.id)
      )
    )
    .limit(1);
  const existing = rows[0];
  if (!existing) return false;

  if (actor.role !== 'admin' && actor.accessMode === 'view_only') {
    throw new HttpStatusError(
      403,
      'Data entry permission is deactivated for your account (View Only).'
    );
  }
  if (!perms.canDeleteRecords && existing.submittedByUid !== actor.uid) {
    throw new HttpStatusError(403, 'Access denied: Cannot delete this submission.');
  }
  await sqlDb
    .delete(portalCustomFormSubmissions)
    .where(eq(portalCustomFormSubmissions.id, existing.id));
  return true;
}
