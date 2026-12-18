/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { and, desc, eq, getTableColumns, inArray, isNull, ne, or } from 'drizzle-orm';
import {
  ensureBeneficiariesSchemaOnDemand,
  extractSqlErrorCode,
  isTransientSqlError,
  pool,
  sqlDb,
} from './sqlPool.ts';
import {
  beneficiaries,
  beneficiaryDocuments,
  type SqlBeneficiaryDocumentRow,
  type SqlBeneficiaryRow,
} from './schema.ts';
import type { BackendActor } from '../middleware/auth.ts';
import {
  isSelfHeadRelation,
  normalizeLegacyRelationOption,
  RELATION_WITH_HEAD_OPTIONS,
  resolveBeneficiaryFamilyUniqueId,
  SELF_HEAD_RELATION_VALUE,
  validateBeneficiaryCombinationUniqueId,
  validateFamilyUniqueId,
} from '../lib/beneficiaryId.ts';
import { enforceFormAccessAndValidationSql } from './uiConfigSql.ts';

export class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.status = status;
  }
}

async function withBeneficiariesSchemaRecovery<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    if (isTransientSqlError(err)) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      try {
        return await operation();
      } catch (retryErr) {
        err = retryErr;
      }
    }
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703') {
      const healed = await ensureBeneficiariesSchemaOnDemand();
      if (healed) {
        return await operation();
      }
    }
    throw err;
  }
}

async function selectExistingBeneficiaryColumnsFallback(
  scopeFilter: any
): Promise<SqlBeneficiaryRow[] | null> {
  const { rows: colRows } = await pool.query<{ column_name: string }>(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'beneficiaries'`
  );
  const existingCols = new Set(colRows.map((r) => r.column_name));
  if (existingCols.size === 0) return null;

  const allCols = getTableColumns(beneficiaries) as Record<string, any>;
  const selectShape: Record<string, any> = {};
  for (const [propKey, colDef] of Object.entries(allCols)) {
    if (colDef && typeof colDef.name === 'string' && existingCols.has(colDef.name)) {
      selectShape[propKey] = colDef;
    }
  }
  if (Object.keys(selectShape).length === 0) return null;

  const query = sqlDb.select(selectShape).from(beneficiaries);
  const filteredQuery = selectShape.ownerUid ? query.where(scopeFilter) : query;
  const rawRows = selectShape.createdAt
    ? await filteredQuery.orderBy(desc(beneficiaries.createdAt))
    : await filteredQuery;

  const now = new Date();
  return (rawRows as Record<string, any>[]).map((r) => ({
    id: r.id ?? '',
    ownerUid: r.ownerUid ?? null,
    createdByUid: r.createdByUid ?? null,
    createdByEmail: r.createdByEmail ?? null,
    role: r.role ?? 'field_worker',
    organizationId: r.organizationId ?? null,
    organizationName: r.organizationName ?? null,
    projectId: r.projectId ?? null,
    projectName: r.projectName ?? null,
    stateName: r.stateName ?? null,
    districtName: r.districtName ?? null,
    tehsilName: r.tehsilName ?? null,
    blockName: r.blockName ?? null,
    clusterName: r.clusterName ?? null,
    villageName: r.villageName ?? null,
    month: r.month ?? null,
    entryDate: r.entryDate ?? null,
    createdAt: r.createdAt instanceof Date ? r.createdAt : now,
    updatedAt: r.updatedAt instanceof Date ? r.updatedAt : now,
    uniqueId: r.uniqueId ?? '',
    familyUniqueId: r.familyUniqueId ?? null,
    memberUniqueId: r.memberUniqueId ?? null,
    relationWithHead: r.relationWithHead ?? null,
    isHeadOfFamily: typeof r.isHeadOfFamily === 'boolean' ? r.isHeadOfFamily : r.headOfHh === 'Yes',
    isPrimaryBeneficiary:
      typeof r.isPrimaryBeneficiary === 'boolean' ? r.isPrimaryBeneficiary : true,
    name: r.name ?? '',
    fatherHusbandName: r.fatherHusbandName ?? '',
    gender: r.gender ?? 'Male',
    dob: r.dob ?? null,
    age: r.age ?? null,
    education: r.education ?? null,
    occupation: r.occupation ?? null,
    pinCode: r.pinCode ?? null,
    village: r.village ?? r.villageName ?? '',
    cluster: r.cluster ?? r.clusterName ?? '',
    gramPanchayat: r.gramPanchayat ?? '',
    samagraId: r.samagraId ?? null,
    aadhaarNo: r.aadhaarNo ?? null,
    mobileNo: r.mobileNo ?? null,
    hamletTola: r.hamletTola ?? null,
    headOfHh: r.headOfHh ?? null,
    category: r.category ?? null,
  }));
}

function cleanStr(val: unknown, maxLen = 200, fallback = ''): string {
  if (typeof val === 'string') return val.trim().slice(0, maxLen);
  if (typeof val === 'number' && Number.isFinite(val)) return String(val).slice(0, maxLen);
  return fallback;
}

function cleanOptStr(val: unknown, maxLen = 200): string | null {
  if (typeof val === 'string' && val.trim().length > 0) return val.trim().slice(0, maxLen);
  return null;
}

function normalizeGender(val: unknown): 'Male' | 'Female' | 'Other' {
  const s = cleanStr(val, 20, 'Male');
  if (s === 'Female' || s === 'Other') return s;
  return 'Male';
}

function parseBoolFlag(val: unknown, fallback: boolean): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'true' || s === 'yes' || s === '1') return true;
    if (s === 'false' || s === 'no' || s === '0') return false;
  }
  return fallback;
}

function normalizeRelationWithHead(val: unknown, isHead: boolean): string | null {
  const clean = cleanOptStr(val, 80);
  if (!clean) return isHead ? SELF_HEAD_RELATION_VALUE : null;
  const matched = RELATION_WITH_HEAD_OPTIONS.find(
    (opt) => opt.toLowerCase() === clean.toLowerCase()
  );
  return matched || normalizeLegacyRelationOption(clean, isHead);
}

function canEditDirectoryForm(actor: BackendActor): boolean {
  if (!actor.isActive || actor.accessMode === 'view_only') return false;
  if (actor.role === 'admin') return true;
  if (actor.hiddenForms.includes('directory')) return false;
  if (actor.editForms.length > 0 || actor.viewForms.length > 0) {
    return actor.editForms.includes('directory');
  }
  if (actor.assignedForms.length > 0) {
    return actor.assignedForms.includes('directory');
  }
  return true;
}

function canViewDirectoryForm(actor: BackendActor): boolean {
  if (!actor.isActive) return false;
  if (actor.role === 'admin') return true;
  if (actor.hiddenForms.includes('directory')) return false;
  if (actor.editForms.length > 0 || actor.viewForms.length > 0) {
    return actor.editForms.includes('directory') || actor.viewForms.includes('directory');
  }
  if (actor.assignedForms.length > 0) {
    return actor.assignedForms.includes('directory');
  }
  return true;
}

function isManagerOrAbove(actor: BackendActor): boolean {
  return (
    actor.role === 'admin' ||
    actor.role === 'state_incharge' ||
    actor.role === 'project_manager'
  );
}

function villageAllowedForActor(actor: BackendActor, village: string): boolean {
  if (isManagerOrAbove(actor)) return true;
  if (actor.assignedVillages.length === 0) return true;
  const target = village.trim().toLowerCase();
  return actor.assignedVillages.some((v) => v.trim().toLowerCase() === target);
}

function projectAllowedForActor(actor: BackendActor, projectId: string | null | undefined): boolean {
  if (actor.role === 'admin') return true;
  if (actor.assignedProjectIds.length === 0) return true;
  if (!projectId) return false;
  return actor.assignedProjectIds.includes(projectId);
}

function orgAllowedForActor(actor: BackendActor, organizationId: string | null | undefined): boolean {
  if (actor.role === 'admin') return true;
  const allowed = new Set<string>(actor.assignedOrganizationIds);
  if (actor.organizationId) allowed.add(actor.organizationId);
  if (allowed.size === 0) return true;
  if (!organizationId) return false;
  return allowed.has(organizationId);
}

function matchesOwnerScope(actor: BackendActor, rowOwnerUid: string | null, rowCreatedByUid?: string | null): boolean {
  if (rowOwnerUid && rowOwnerUid.trim()) {
    return rowOwnerUid.trim() === actor.ownerUid;
  }
  // Legacy rows created before owner_uid column existed: allow same creator or tenant owner
  if (rowCreatedByUid && rowCreatedByUid.trim()) {
    return rowCreatedByUid.trim() === actor.ownerUid || rowCreatedByUid.trim() === actor.uid;
  }
  // Pre-existing legacy seed rows without owner_uid/created_by_uid are accessible only to root tenant admin
  return actor.role === 'admin' && actor.ownerUid === actor.uid;
}

export function canReadBeneficiaryRow(actor: BackendActor, row: SqlBeneficiaryRow): boolean {
  if (!canViewDirectoryForm(actor)) return false;
  if (!matchesOwnerScope(actor, row.ownerUid, row.createdByUid)) return false;
  if (!orgAllowedForActor(actor, row.organizationId)) return false;
  if (!projectAllowedForActor(actor, row.projectId)) return false;
  if (
    !isManagerOrAbove(actor) &&
    actor.assignedProjectIds.length === 0 &&
    actor.assignedOrganizationIds.length === 0 &&
    !actor.organizationId &&
    actor.assignedVillages.length > 0
  ) {
    return villageAllowedForActor(actor, row.village);
  }
  return true;
}

export function canModifyBeneficiaryRow(actor: BackendActor, row: SqlBeneficiaryRow): boolean {
  if (!canEditDirectoryForm(actor)) return false;
  if (!matchesOwnerScope(actor, row.ownerUid, row.createdByUid)) return false;
  if (!orgAllowedForActor(actor, row.organizationId)) return false;
  if (!projectAllowedForActor(actor, row.projectId)) return false;
  if (!villageAllowedForActor(actor, row.village)) return false;
  if (
    actor.role === 'field_worker' &&
    actor.assignedVillages.length === 0 &&
    row.createdByUid !== actor.uid
  ) {
    return false;
  }
  return true;
}

export function canDeleteBeneficiaryRow(actor: BackendActor, row: SqlBeneficiaryRow): boolean {
  if (!isManagerOrAbove(actor)) return false;
  return canModifyBeneficiaryRow(actor, row);
}

export function serializeBeneficiaryRow(row: SqlBeneficiaryRow) {
  const resolvedFamilyId =
    cleanOptStr(row.familyUniqueId, 120)?.toUpperCase() ||
    resolveBeneficiaryFamilyUniqueId({
      familyUniqueId: row.familyUniqueId,
      uniqueId: row.uniqueId,
    }) ||
    undefined;
  const isHead = Boolean(row.isHeadOfFamily || row.headOfHh === 'Yes');

  return {
    id: row.id,
    ownerUid: row.ownerUid ?? undefined,
    createdByUid: row.createdByUid ?? undefined,
    createdByEmail: row.createdByEmail ?? undefined,
    role: row.role ?? undefined,
    organizationId: row.organizationId ?? undefined,
    organizationName: row.organizationName ?? undefined,
    projectId: row.projectId ?? undefined,
    projectName: row.projectName ?? undefined,
    stateName: row.stateName ?? undefined,
    districtName: row.districtName ?? undefined,
    tehsilName: row.tehsilName ?? undefined,
    blockName: row.blockName ?? undefined,
    clusterName: row.clusterName ?? undefined,
    villageName: row.villageName || row.village || undefined,
    uniqueId: row.uniqueId,
    familyUniqueId: resolvedFamilyId,
    memberUniqueId: cleanOptStr(row.memberUniqueId, 120)?.toUpperCase() || row.uniqueId,
    relationWithHead: row.relationWithHead ?? (isHead ? SELF_HEAD_RELATION_VALUE : undefined),
    isHeadOfFamily: isHead,
    isPrimaryBeneficiary: row.isPrimaryBeneficiary !== false,
    name: row.name,
    fatherHusbandName: row.fatherHusbandName,
    gender: row.gender as 'Male' | 'Female' | 'Other',
    dob: row.dob ?? undefined,
    age: row.age ?? undefined,
    education: row.education ?? undefined,
    occupation: row.occupation ?? undefined,
    pinCode: row.pinCode ?? undefined,
    village: row.village || row.villageName || '',
    cluster: row.cluster || row.clusterName || '',
    gramPanchayat: row.gramPanchayat,
    samagraId: row.samagraId ?? undefined,
    aadhaarNo: row.aadhaarNo ?? undefined,
    mobileNo: row.mobileNo ?? undefined,
    hamletTola: row.hamletTola ?? undefined,
    headOfHH: ((isHead ? 'Yes' : row.headOfHh) as 'Yes' | 'No' | undefined) ?? undefined,
    category: row.category ?? undefined,
    month: row.month ?? undefined,
    entryDate: row.entryDate ?? undefined,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export function serializeDocumentRow(row: SqlBeneficiaryDocumentRow) {
  return {
    id: row.id,
    beneficiaryId: row.beneficiaryId,
    ownerUid: row.ownerUid,
    uploadedByUid: row.uploadedByUid,
    uploadedByEmail: row.uploadedByEmail,
    uploadedByRole: row.uploadedByRole,
    village: row.village,
    documentType: row.documentType,
    originalFilename: row.originalFilename,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
}

export async function listBeneficiariesForActor(
  actor: BackendActor,
  filters: { village?: string; projectId?: string; familyUniqueId?: string; search?: string } = {}
) {
  if (!canViewDirectoryForm(actor)) {
    throw new HttpStatusError(403, 'Access denied: Beneficiary directory is not assigned to your role.');
  }

  const scopeFilter =
    actor.role === 'admin' && actor.ownerUid === actor.uid
      ? or(eq(beneficiaries.ownerUid, actor.ownerUid), isNull(beneficiaries.ownerUid))
      : eq(beneficiaries.ownerUid, actor.ownerUid);

  try {
    let rows: SqlBeneficiaryRow[];
    try {
      rows = await withBeneficiariesSchemaRecovery(() =>
        sqlDb
          .select()
          .from(beneficiaries)
          .where(scopeFilter)
          .orderBy(desc(beneficiaries.createdAt))
      );
    } catch (innerErr) {
      if (extractSqlErrorCode(innerErr) === '42703') {
        const fallbackRows = await selectExistingBeneficiaryColumnsFallback(scopeFilter);
        if (fallbackRows) {
          console.warn(
            'Loaded beneficiaries using existing-column fallback because new schema columns are pending migration.'
          );
          rows = fallbackRows;
        } else {
          throw innerErr;
        }
      } else {
        throw innerErr;
      }
    }

    let scoped = rows.filter((r) => canReadBeneficiaryRow(actor, r));

    if (filters.village && filters.village !== 'All') {
      const targetVillage = filters.village.trim().toLowerCase();
      scoped = scoped.filter((r) => (r.village || '').trim().toLowerCase() === targetVillage);
    }
    if (filters.projectId && filters.projectId !== 'ALL') {
      scoped = scoped.filter((r) => r.projectId === filters.projectId);
    }
    if (filters.familyUniqueId && filters.familyUniqueId !== 'ALL') {
      const targetFam = filters.familyUniqueId.trim().toUpperCase();
      scoped = scoped.filter(
        (r) =>
          resolveBeneficiaryFamilyUniqueId({
            familyUniqueId: r.familyUniqueId,
            uniqueId: r.uniqueId,
          }) === targetFam
      );
    }
    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      scoped = scoped.filter((r) => {
        const fam = resolveBeneficiaryFamilyUniqueId({
          familyUniqueId: r.familyUniqueId,
          uniqueId: r.uniqueId,
        }).toLowerCase();
        return (
          (r.name || '').toLowerCase().includes(q) ||
          (r.uniqueId || '').toLowerCase().includes(q) ||
          fam.includes(q) ||
          (r.memberUniqueId && r.memberUniqueId.toLowerCase().includes(q)) ||
          (r.aadhaarNo && r.aadhaarNo.includes(q)) ||
          (r.mobileNo && r.mobileNo.includes(q)) ||
          (r.pinCode && r.pinCode.includes(q)) ||
          (r.relationWithHead && r.relationWithHead.toLowerCase().includes(q)) ||
          (r.village || '').toLowerCase().includes(q)
        );
      });
    }

    return scoped.map(serializeBeneficiaryRow);
  } catch (error) {
    if (error instanceof HttpStatusError) throw error;
    const code = extractSqlErrorCode(error);
    if (code === '42P01' || code === '42703') {
      console.error(`Missing table or column in listBeneficiariesForActor (${code}):`, error);
      throw new HttpStatusError(
        503,
        'Beneficiaries Cloud SQL schema needs initialization. Please grant CREATE/ALTER permission or run schema setup and retry.',
        { cause: error }
      );
    }
    if (code === '42501') {
      console.error('Permission denied in listBeneficiariesForActor:', error);
      throw new HttpStatusError(
        503,
        'Cloud SQL permission denied while reading beneficiaries. Grant SELECT privilege to the database user.',
        { cause: error }
      );
    }
    if (isTransientSqlError(error)) {
      console.warn('Transient Cloud SQL error in listBeneficiariesForActor:', error);
      throw new HttpStatusError(
        503,
        'Cloud SQL connection was temporarily interrupted. Please retry in a moment.',
        { cause: error }
      );
    }
    console.error('Database query failed in listBeneficiariesForActor:', error);
    throw new HttpStatusError(500, 'Failed to fetch beneficiaries from Cloud SQL.', { cause: error });
  }
}

export async function getBeneficiaryForActor(actor: BackendActor, id: string): Promise<SqlBeneficiaryRow> {
  const cleanId = cleanStr(id, 128);
  if (!cleanId) {
    throw new HttpStatusError(400, 'Invalid beneficiary ID.');
  }

  let row: SqlBeneficiaryRow | undefined;
  try {
    let rows: SqlBeneficiaryRow[];
    try {
      rows = await withBeneficiariesSchemaRecovery(() =>
        sqlDb.select().from(beneficiaries).where(eq(beneficiaries.id, cleanId)).limit(1)
      );
    } catch (innerErr) {
      if (extractSqlErrorCode(innerErr) === '42703') {
        const fallbackRows = await selectExistingBeneficiaryColumnsFallback(
          eq(beneficiaries.id, cleanId)
        );
        if (fallbackRows) {
          rows = fallbackRows.slice(0, 1);
        } else {
          throw innerErr;
        }
      } else {
        throw innerErr;
      }
    }
    row = rows[0];
  } catch (error) {
    if (isTransientSqlError(error)) {
      throw new HttpStatusError(
        503,
        'Cloud SQL connection was temporarily interrupted. Please retry in a moment.',
        { cause: error }
      );
    }
    console.error('Database query failed in getBeneficiaryForActor:', error);
    throw new HttpStatusError(500, 'Failed to load beneficiary record.', { cause: error });
  }

  if (!row) {
    throw new HttpStatusError(404, 'Beneficiary record not found.');
  }
  if (!canReadBeneficiaryRow(actor, row)) {
    throw new HttpStatusError(403, 'Access denied for this beneficiary record.');
  }
  return row;
}

function prepareBeneficiaryInsertValues(
  actor: BackendActor,
  body: Record<string, unknown>,
  now: Date
) {
  const name = cleanStr(body.name, 160);
  const village = cleanStr(body.village, 120) || cleanStr(body.villageName, 120);
  const uniqueId = cleanStr(body.uniqueId, 120).toUpperCase();

  if (!name || !village || !uniqueId) {
    throw new HttpStatusError(400, 'Beneficiary Name, Village, and Unique ID are required.');
  }

  const organizationId = cleanOptStr(body.organizationId, 128);
  const projectId = cleanOptStr(body.projectId, 128);
  if (organizationId && !orgAllowedForActor(actor, organizationId)) {
    throw new HttpStatusError(403, 'Access denied: Organization is outside your assigned scope.');
  }
  if (!projectAllowedForActor(actor, projectId)) {
    throw new HttpStatusError(403, 'Access denied: Project is outside your assigned scope.');
  }
  if (!villageAllowedForActor(actor, village)) {
    throw new HttpStatusError(403, `Access denied: You are not authorized for village ${village}.`);
  }

  const stateName = cleanOptStr(body.stateName, 120) || actor.stateName;
  const districtName = cleanOptStr(body.districtName, 120) || actor.districtName;
  const blockName = cleanOptStr(body.blockName, 120);
  const rawFamilyUniqueId = cleanOptStr(body.familyUniqueId, 120)?.toUpperCase() || null;
  const resolvedFamilyUniqueId =
    rawFamilyUniqueId ||
    resolveBeneficiaryFamilyUniqueId({
      familyUniqueId: rawFamilyUniqueId,
      uniqueId,
    }) ||
    null;

  if (stateName && districtName && blockName) {
    if (rawFamilyUniqueId) {
      const famErr = validateFamilyUniqueId(rawFamilyUniqueId, {
        stateName,
        districtName,
        blockName,
        villageName: village,
      });
      if (famErr) {
        throw new HttpStatusError(400, famErr);
      }
    }
    const comboErr = validateBeneficiaryCombinationUniqueId(
      uniqueId,
      {
        stateName,
        districtName,
        blockName,
        villageName: village,
      },
      rawFamilyUniqueId
    );
    if (comboErr) {
      throw new HttpStatusError(400, comboErr);
    }
  }

  const aadhaarNo = cleanOptStr(body.aadhaarNo, 20);
  if (aadhaarNo && !/^\d{12}$/.test(aadhaarNo)) {
    throw new HttpStatusError(400, 'Aadhaar Number must be exactly 12 digits.');
  }

  const mobileNo = cleanOptStr(body.mobileNo, 30);
  if (mobileNo && !/^\d{10}$/.test(mobileNo)) {
    throw new HttpStatusError(400, 'Mobile Number must be exactly 10 digits.');
  }

  const pinCode = cleanOptStr(body.pinCode, 16);
  if (pinCode && !/^\d{6}$/.test(pinCode)) {
    throw new HttpStatusError(400, 'PIN Code must be exactly 6 digits.');
  }

  const isHeadOfFamily = parseBoolFlag(
    body.isHeadOfFamily,
    body.headOfHH === 'Yes' ||
      isSelfHeadRelation(typeof body.relationWithHead === 'string' ? body.relationWithHead : '')
  );
  const headOfHh = isHeadOfFamily ? 'Yes' : cleanOptStr(body.headOfHH, 20) || 'No';
  const relationWithHead = normalizeRelationWithHead(body.relationWithHead, isHeadOfFamily);
  const isPrimaryBeneficiary = parseBoolFlag(body.isPrimaryBeneficiary, true);
  const memberUniqueId = cleanOptStr(body.memberUniqueId, 120)?.toUpperCase() || uniqueId;

  const id = cleanStr(body.id, 128).replace(/[^a-zA-Z0-9_-]/g, '_') || crypto.randomUUID();

  return {
    id,
    ownerUid: actor.ownerUid,
    createdByUid: actor.uid,
    createdByEmail: actor.email,
    role: actor.role,
    organizationId,
    organizationName: cleanOptStr(body.organizationName, 200),
    projectId,
    projectName: cleanOptStr(body.projectName, 200),
    stateName,
    districtName,
    tehsilName: cleanOptStr(body.tehsilName, 120),
    blockName,
    clusterName: cleanOptStr(body.clusterName, 120) || cleanOptStr(body.cluster, 120),
    villageName: village,
    uniqueId,
    familyUniqueId: resolvedFamilyUniqueId,
    memberUniqueId,
    relationWithHead,
    isHeadOfFamily,
    isPrimaryBeneficiary,
    name,
    fatherHusbandName: cleanStr(body.fatherHusbandName, 160, ''),
    gender: normalizeGender(body.gender),
    dob: cleanOptStr(body.dob, 32),
    age: cleanOptStr(body.age, 20),
    education: cleanOptStr(body.education, 120),
    occupation: cleanOptStr(body.occupation, 120),
    pinCode,
    village,
    cluster: cleanStr(body.cluster, 120, '') || cleanStr(body.clusterName, 120, ''),
    gramPanchayat: cleanStr(body.gramPanchayat, 120, ''),
    samagraId: cleanOptStr(body.samagraId, 100),
    aadhaarNo,
    mobileNo,
    hamletTola: cleanOptStr(body.hamletTola, 120),
    headOfHh,
    category: cleanOptStr(body.category, 120),
    month: cleanOptStr(body.month, 40),
    entryDate: cleanOptStr(body.entryDate, 40),
    createdAt: now,
    updatedAt: now,
  };
}

export async function createBeneficiaryForActor(
  actor: BackendActor,
  body: Record<string, unknown>
) {
  if (!canEditDirectoryForm(actor)) {
    throw new HttpStatusError(403, 'Access denied: Your role cannot create beneficiary records.');
  }

  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'directory',
    payload: body,
    isPartialUpdate: false,
  });

  const now = new Date();
  const rowValues = prepareBeneficiaryInsertValues(actor, body, now);

  try {
    const inserted = await withBeneficiariesSchemaRecovery(async () => {
      const existingUid = await sqlDb
        .select({ id: beneficiaries.id, name: beneficiaries.name })
        .from(beneficiaries)
        .where(eq(beneficiaries.uniqueId, rowValues.uniqueId))
        .limit(1);
      if (existingUid[0]) {
        throw new HttpStatusError(
          409,
          `Duplicate Unique ID: ${rowValues.uniqueId} is already assigned to ${existingUid[0].name}.`
        );
      }

      if (rowValues.aadhaarNo) {
        const existingAadhaar = await sqlDb
          .select({ id: beneficiaries.id, name: beneficiaries.name, uniqueId: beneficiaries.uniqueId })
          .from(beneficiaries)
          .where(
            and(
              eq(beneficiaries.ownerUid, actor.ownerUid),
              eq(beneficiaries.aadhaarNo, rowValues.aadhaarNo)
            )
          )
          .limit(1);
        if (existingAadhaar[0]) {
          throw new HttpStatusError(
            409,
            `Duplicate Beneficiary: Aadhaar Number ${rowValues.aadhaarNo} is already registered to ${existingAadhaar[0].name} (ID #${existingAadhaar[0].uniqueId}).`
          );
        }
      }

      const [row] = await sqlDb.insert(beneficiaries).values(rowValues).returning();
      return row;
    });
    return serializeBeneficiaryRow(inserted);
  } catch (error) {
    if (error instanceof HttpStatusError) throw error;
    const code = extractSqlErrorCode(error);
    if (code === '42P01' || code === '42703') {
      throw new HttpStatusError(
        503,
        'Beneficiaries Cloud SQL schema needs initialization. Please grant CREATE/ALTER permission or run schema setup and retry.',
        { cause: error }
      );
    }
    if (isTransientSqlError(error)) {
      throw new HttpStatusError(
        503,
        'Cloud SQL connection was temporarily interrupted. Please retry in a moment.',
        { cause: error }
      );
    }
    console.error('Database insert failed in createBeneficiaryForActor:', error);
    throw new HttpStatusError(500, 'Failed to save beneficiary in Cloud SQL.', { cause: error });
  }
}

export async function createBeneficiaryFamilyBatchForActor(
  actor: BackendActor,
  members: Record<string, unknown>[]
) {
  if (!canEditDirectoryForm(actor)) {
    throw new HttpStatusError(403, 'Access denied: Your role cannot create beneficiary records.');
  }
  if (!Array.isArray(members) || members.length === 0) {
    throw new HttpStatusError(400, 'At least one family member is required.');
  }
  if (members.length > 30) {
    throw new HttpStatusError(400, 'At most 30 family members can be saved in one batch.');
  }

  for (const m of members) {
    await enforceFormAccessAndValidationSql({
      actor,
      formKey: 'directory',
      payload: m,
      isPartialUpdate: false,
    });
  }

  const now = new Date();
  const preparedRows = members.map((m, idx) =>
    prepareBeneficiaryInsertValues(actor, m, new Date(now.getTime() + idx))
  );

  const seenUids = new Set<string>();
  const seenAadhaars = new Set<string>();
  let headCount = 0;

  for (const row of preparedRows) {
    if (seenUids.has(row.uniqueId)) {
      throw new HttpStatusError(400, `Duplicate Member Unique ID in family batch: ${row.uniqueId}.`);
    }
    seenUids.add(row.uniqueId);

    if (row.aadhaarNo) {
      if (seenAadhaars.has(row.aadhaarNo)) {
        throw new HttpStatusError(
          400,
          `Duplicate Aadhaar Number in family batch: ${row.aadhaarNo} (${row.name}).`
        );
      }
      seenAadhaars.add(row.aadhaarNo);
    }

    if (row.isHeadOfFamily) {
      headCount += 1;
    }
  }

  if (headCount > 1) {
    throw new HttpStatusError(400, 'Only one member in a family can be marked as Head of Family.');
  }

  try {
    const insertedRows = await withBeneficiariesSchemaRecovery(async () => {
      const existingUids = await sqlDb
        .select({ id: beneficiaries.id, name: beneficiaries.name, uniqueId: beneficiaries.uniqueId })
        .from(beneficiaries)
        .where(inArray(beneficiaries.uniqueId, Array.from(seenUids)));
      if (existingUids[0]) {
        throw new HttpStatusError(
          409,
          `Duplicate Unique ID: ${existingUids[0].uniqueId} is already assigned to ${existingUids[0].name}.`
        );
      }

      if (seenAadhaars.size > 0) {
        const existingAadhaars = await sqlDb
          .select({
            id: beneficiaries.id,
            name: beneficiaries.name,
            uniqueId: beneficiaries.uniqueId,
            aadhaarNo: beneficiaries.aadhaarNo,
          })
          .from(beneficiaries)
          .where(
            and(
              eq(beneficiaries.ownerUid, actor.ownerUid),
              inArray(beneficiaries.aadhaarNo, Array.from(seenAadhaars))
            )
          );
        if (existingAadhaars[0]) {
          throw new HttpStatusError(
            409,
            `Duplicate Beneficiary: Aadhaar Number ${existingAadhaars[0].aadhaarNo} is already registered to ${existingAadhaars[0].name} (ID #${existingAadhaars[0].uniqueId}).`
          );
        }
      }

      return sqlDb.transaction(async (tx) => {
        return tx.insert(beneficiaries).values(preparedRows).returning();
      });
    });

    return insertedRows.map(serializeBeneficiaryRow);
  } catch (error) {
    if (error instanceof HttpStatusError) throw error;
    const code = extractSqlErrorCode(error);
    if (code === '42P01' || code === '42703') {
      throw new HttpStatusError(
        503,
        'Beneficiaries Cloud SQL schema needs initialization. Please grant CREATE/ALTER permission or run schema setup and retry.',
        { cause: error }
      );
    }
    if (isTransientSqlError(error)) {
      throw new HttpStatusError(
        503,
        'Cloud SQL connection was temporarily interrupted. Please retry in a moment.',
        { cause: error }
      );
    }
    console.error('Database batch insert failed in createBeneficiaryFamilyBatchForActor:', error);
    throw new HttpStatusError(500, 'Failed to save family members in Cloud SQL.', {
      cause: error,
    });
  }
}

export async function updateBeneficiaryForActor(
  actor: BackendActor,
  id: string,
  body: Record<string, unknown>
) {
  const existing = await getBeneficiaryForActor(actor, id);
  if (!canModifyBeneficiaryRow(actor, existing)) {
    throw new HttpStatusError(403, 'Access denied: You cannot edit this beneficiary record.');
  }

  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'directory',
    payload: body,
    isPartialUpdate: true,
  });

  const village =
    cleanStr(body.village, 120) || cleanStr(body.villageName, 120) || existing.village;
  if (!villageAllowedForActor(actor, village)) {
    throw new HttpStatusError(403, `Access denied: You cannot move this record to ${village}.`);
  }

  const organizationId =
    body.organizationId !== undefined
      ? cleanOptStr(body.organizationId, 128)
      : existing.organizationId;
  const projectId =
    body.projectId !== undefined ? cleanOptStr(body.projectId, 128) : existing.projectId;

  if (!isManagerOrAbove(actor)) {
    if (existing.organizationId && organizationId !== existing.organizationId) {
      throw new HttpStatusError(403, 'Access denied: Cannot reassign organization.');
    }
    if (existing.projectId && projectId !== existing.projectId) {
      throw new HttpStatusError(403, 'Access denied: Cannot reassign project.');
    }
  } else {
    if (organizationId && !orgAllowedForActor(actor, organizationId)) {
      throw new HttpStatusError(403, 'Access denied: Target organization is outside your scope.');
    }
    if (!projectAllowedForActor(actor, projectId)) {
      throw new HttpStatusError(403, 'Access denied: Target project is outside your scope.');
    }
  }

  const name = cleanStr(body.name, 160, existing.name);
  const uniqueId = cleanStr(body.uniqueId, 120, existing.uniqueId).toUpperCase();
  if (!name || !village || !uniqueId) {
    throw new HttpStatusError(400, 'Beneficiary Name, Village, and Unique ID are required.');
  }

  const aadhaarNo =
    body.aadhaarNo !== undefined ? cleanOptStr(body.aadhaarNo, 20) : existing.aadhaarNo;
  if (aadhaarNo && !/^\d{12}$/.test(aadhaarNo)) {
    throw new HttpStatusError(400, 'Aadhaar Number must be exactly 12 digits.');
  }

  const mobileNo =
    body.mobileNo !== undefined ? cleanOptStr(body.mobileNo, 30) : existing.mobileNo;
  if (mobileNo && !/^\d{10}$/.test(mobileNo)) {
    throw new HttpStatusError(400, 'Mobile Number must be exactly 10 digits.');
  }

  const pinCode =
    body.pinCode !== undefined ? cleanOptStr(body.pinCode, 16) : existing.pinCode;
  if (pinCode && !/^\d{6}$/.test(pinCode)) {
    throw new HttpStatusError(400, 'PIN Code must be exactly 6 digits.');
  }

  const nextFamilyUniqueId =
    body.familyUniqueId !== undefined
      ? cleanOptStr(body.familyUniqueId, 120)?.toUpperCase() || null
      : existing.familyUniqueId ||
        resolveBeneficiaryFamilyUniqueId({
          familyUniqueId: existing.familyUniqueId,
          uniqueId,
        }) ||
        null;

  const nextIsHeadOfFamily =
    body.isHeadOfFamily !== undefined
      ? parseBoolFlag(body.isHeadOfFamily, existing.isHeadOfFamily)
      : body.headOfHH !== undefined
        ? body.headOfHH === 'Yes'
        : isSelfHeadRelation(
              typeof body.relationWithHead === 'string' ? body.relationWithHead : ''
            )
          ? true
          : Boolean(existing.isHeadOfFamily || existing.headOfHh === 'Yes');

  const nextHeadOfHh =
    body.isHeadOfFamily !== undefined
      ? nextIsHeadOfFamily
        ? 'Yes'
        : 'No'
      : body.headOfHH !== undefined
        ? cleanOptStr(body.headOfHH, 20)
        : existing.headOfHh;

  const nextRelationWithHead =
    body.relationWithHead !== undefined
      ? normalizeRelationWithHead(body.relationWithHead, nextIsHeadOfFamily)
      : existing.relationWithHead ?? (nextIsHeadOfFamily ? SELF_HEAD_RELATION_VALUE : null);

  const nextIsPrimaryBeneficiary =
    body.isPrimaryBeneficiary !== undefined
      ? parseBoolFlag(body.isPrimaryBeneficiary, existing.isPrimaryBeneficiary)
      : existing.isPrimaryBeneficiary;

  try {
    const updated = await withBeneficiariesSchemaRecovery(async () => {
      if (uniqueId !== existing.uniqueId.toUpperCase()) {
        const dupUid = await sqlDb
          .select({ id: beneficiaries.id, name: beneficiaries.name })
          .from(beneficiaries)
          .where(and(eq(beneficiaries.uniqueId, uniqueId), ne(beneficiaries.id, existing.id)))
          .limit(1);
        if (dupUid[0]) {
          throw new HttpStatusError(
            409,
            `Duplicate Unique ID: ${uniqueId} is already assigned to ${dupUid[0].name}.`
          );
        }
      }

      if (aadhaarNo) {
        const dupAadhaar = await sqlDb
          .select({ id: beneficiaries.id, name: beneficiaries.name, uniqueId: beneficiaries.uniqueId })
          .from(beneficiaries)
          .where(
            and(
              eq(beneficiaries.ownerUid, existing.ownerUid || actor.ownerUid),
              eq(beneficiaries.aadhaarNo, aadhaarNo),
              ne(beneficiaries.id, existing.id)
            )
          )
          .limit(1);
        if (dupAadhaar[0]) {
          throw new HttpStatusError(
            409,
            `Duplicate Beneficiary: Aadhaar Number ${aadhaarNo} is already registered to ${dupAadhaar[0].name} (ID #${dupAadhaar[0].uniqueId}).`
          );
        }
      }

      const [row] = await sqlDb
        .update(beneficiaries)
        .set({
          ownerUid: existing.ownerUid || actor.ownerUid,
          organizationId,
          organizationName:
            body.organizationName !== undefined
              ? cleanOptStr(body.organizationName, 200)
              : existing.organizationName,
          projectId,
          projectName:
            body.projectName !== undefined
              ? cleanOptStr(body.projectName, 200)
              : existing.projectName,
          stateName:
            body.stateName !== undefined ? cleanOptStr(body.stateName, 120) : existing.stateName,
          districtName:
            body.districtName !== undefined
              ? cleanOptStr(body.districtName, 120)
              : existing.districtName,
          tehsilName:
            body.tehsilName !== undefined ? cleanOptStr(body.tehsilName, 120) : existing.tehsilName,
          blockName:
            body.blockName !== undefined ? cleanOptStr(body.blockName, 120) : existing.blockName,
          clusterName:
            body.clusterName !== undefined || body.cluster !== undefined
              ? cleanOptStr(body.clusterName, 120) || cleanOptStr(body.cluster, 120)
              : existing.clusterName,
          villageName: village,
          uniqueId,
          familyUniqueId: nextFamilyUniqueId,
          memberUniqueId:
            body.memberUniqueId !== undefined
              ? cleanOptStr(body.memberUniqueId, 120)?.toUpperCase() || uniqueId
              : existing.memberUniqueId || uniqueId,
          relationWithHead: nextRelationWithHead,
          isHeadOfFamily: nextIsHeadOfFamily,
          isPrimaryBeneficiary: nextIsPrimaryBeneficiary,
          name,
          fatherHusbandName:
            body.fatherHusbandName !== undefined
              ? cleanStr(body.fatherHusbandName, 160, '')
              : existing.fatherHusbandName,
          gender: body.gender !== undefined ? normalizeGender(body.gender) : existing.gender,
          dob: body.dob !== undefined ? cleanOptStr(body.dob, 32) : existing.dob,
          age: body.age !== undefined ? cleanOptStr(body.age, 20) : existing.age,
          education:
            body.education !== undefined ? cleanOptStr(body.education, 120) : existing.education,
          occupation:
            body.occupation !== undefined ? cleanOptStr(body.occupation, 120) : existing.occupation,
          pinCode,
          village,
          cluster:
            body.cluster !== undefined || body.clusterName !== undefined
              ? cleanStr(body.cluster, 120, '') || cleanStr(body.clusterName, 120, '')
              : existing.cluster,
          gramPanchayat:
            body.gramPanchayat !== undefined
              ? cleanStr(body.gramPanchayat, 120, '')
              : existing.gramPanchayat,
          samagraId:
            body.samagraId !== undefined ? cleanOptStr(body.samagraId, 100) : existing.samagraId,
          aadhaarNo,
          mobileNo,
          hamletTola:
            body.hamletTola !== undefined ? cleanOptStr(body.hamletTola, 120) : existing.hamletTola,
          headOfHh: nextHeadOfHh,
          category:
            body.category !== undefined ? cleanOptStr(body.category, 120) : existing.category,
          month: body.month !== undefined ? cleanOptStr(body.month, 40) : existing.month,
          entryDate:
            body.entryDate !== undefined ? cleanOptStr(body.entryDate, 40) : existing.entryDate,
          updatedAt: new Date(),
        })
        .where(eq(beneficiaries.id, existing.id))
        .returning();
      return row;
    });

    return serializeBeneficiaryRow(updated);
  } catch (error) {
    if (error instanceof HttpStatusError) throw error;
    const code = extractSqlErrorCode(error);
    if (code === '42P01' || code === '42703') {
      throw new HttpStatusError(
        503,
        'Beneficiaries Cloud SQL schema needs initialization. Please grant CREATE/ALTER permission or run schema setup and retry.',
        { cause: error }
      );
    }
    if (isTransientSqlError(error)) {
      throw new HttpStatusError(
        503,
        'Cloud SQL connection was temporarily interrupted. Please retry in a moment.',
        { cause: error }
      );
    }
    console.error('Database update failed in updateBeneficiaryForActor:', error);
    throw new HttpStatusError(500, 'Failed to update beneficiary in Cloud SQL.', { cause: error });
  }
}

export async function listBeneficiaryDocumentsForActor(
  actor: BackendActor,
  beneficiaryId: string
) {
  const beneficiary = await getBeneficiaryForActor(actor, beneficiaryId);
  try {
    const rows = await withBeneficiariesSchemaRecovery(() =>
      sqlDb
        .select()
        .from(beneficiaryDocuments)
        .where(eq(beneficiaryDocuments.beneficiaryId, beneficiary.id))
        .orderBy(desc(beneficiaryDocuments.createdAt))
    );

    return rows
      .filter((d) => matchesOwnerScope(actor, d.ownerUid, d.uploadedByUid))
      .map(serializeDocumentRow);
  } catch (error) {
    console.error('Database query failed in listBeneficiaryDocumentsForActor:', error);
    throw new HttpStatusError(500, 'Failed to load beneficiary documents.', { cause: error });
  }
}

export async function getBeneficiaryDocumentForActor(
  actor: BackendActor,
  beneficiaryId: string,
  docId: string
): Promise<{ beneficiary: SqlBeneficiaryRow; document: SqlBeneficiaryDocumentRow }> {
  const beneficiary = await getBeneficiaryForActor(actor, beneficiaryId);
  const cleanDocId = cleanStr(docId, 128);
  if (!cleanDocId) {
    throw new HttpStatusError(400, 'Invalid document ID.');
  }

  try {
    const rows = await withBeneficiariesSchemaRecovery(() =>
      sqlDb
        .select()
        .from(beneficiaryDocuments)
        .where(
          and(
            eq(beneficiaryDocuments.id, cleanDocId),
            eq(beneficiaryDocuments.beneficiaryId, beneficiary.id)
          )
        )
        .limit(1)
    );

    const docRow = rows[0];
    if (!docRow) {
      throw new HttpStatusError(404, 'Document not found.');
    }
    if (!matchesOwnerScope(actor, docRow.ownerUid, docRow.uploadedByUid)) {
      throw new HttpStatusError(403, 'Access denied for this document.');
    }
    return { beneficiary, document: docRow };
  } catch (error) {
    if (error instanceof HttpStatusError) throw error;
    console.error('Database query failed in getBeneficiaryDocumentForActor:', error);
    throw new HttpStatusError(500, 'Failed to load document metadata.', { cause: error });
  }
}

export async function createBeneficiaryDocumentRecord(params: {
  id: string;
  beneficiaryId: string;
  ownerUid: string;
  uploadedByUid: string;
  uploadedByEmail: string;
  uploadedByRole: string;
  village: string;
  documentType: string;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  gcsBucket: string;
  gcsObjectPath: string;
}) {
  try {
    const now = new Date();
    const [inserted] = await withBeneficiariesSchemaRecovery(() =>
      sqlDb
        .insert(beneficiaryDocuments)
        .values({
          ...params,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
    );
    return serializeDocumentRow(inserted);
  } catch (error) {
    console.error('Database insert failed in createBeneficiaryDocumentRecord:', error);
    throw new HttpStatusError(500, 'Failed to save document metadata in Cloud SQL.', {
      cause: error,
    });
  }
}

export async function deleteBeneficiaryDocumentRecord(docId: string): Promise<void> {
  try {
    await withBeneficiariesSchemaRecovery(() =>
      sqlDb.delete(beneficiaryDocuments).where(eq(beneficiaryDocuments.id, docId))
    );
  } catch (error) {
    console.error('Database delete failed in deleteBeneficiaryDocumentRecord:', error);
    throw new HttpStatusError(500, 'Failed to remove document metadata from Cloud SQL.', {
      cause: error,
    });
  }
}

export async function deleteBeneficiaryForActor(
  actor: BackendActor,
  id: string
): Promise<{ deletedDocs: SqlBeneficiaryDocumentRow[] }> {
  const existing = await getBeneficiaryForActor(actor, id);
  if (!canDeleteBeneficiaryRow(actor, existing)) {
    throw new HttpStatusError(403, 'Access denied: Only Admins or Managers can delete beneficiaries.');
  }

  try {
    return await withBeneficiariesSchemaRecovery(async () => {
      const docs = await sqlDb
        .select()
        .from(beneficiaryDocuments)
        .where(eq(beneficiaryDocuments.beneficiaryId, existing.id));

      await sqlDb.delete(beneficiaries).where(eq(beneficiaries.id, existing.id));
      return { deletedDocs: docs };
    });
  } catch (error) {
    console.error('Database delete failed in deleteBeneficiaryForActor:', error);
    throw new HttpStatusError(500, 'Failed to delete beneficiary from Cloud SQL.', { cause: error });
  }
}
