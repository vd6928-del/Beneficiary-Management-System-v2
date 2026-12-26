/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { and, desc, eq, getTableColumns, isNull, ne, or, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import {
  ensureBeneficiariesSchemaOnDemand,
  ensureCostAllocationSchemaOnDemand,
  ensureCraActivitiesSchemaOnDemand,
  ensureFinanceSchemaOnDemand,
  ensureInventorySchemaOnDemand,
  ensureKharifCropSurveysSchemaOnDemand,
  ensureLandRecordsSchemaOnDemand,
  ensureOrganizationOfficesSchemaOnDemand,
  ensureRabiCropSurveysSchemaOnDemand,
  ensureSwcWorksSchemaOnDemand,
  ensureTrainingsMeetingsSchemaOnDemand,
  ensureWaterStorageStructuresSchemaOnDemand,
  ensureZaidCropSurveysSchemaOnDemand,
  extractSqlErrorCode,
  isTransientSqlError,
  pool,
  sqlDb,
} from './sqlPool.ts';
import { enforceFormAccessAndValidationSql } from './uiConfigSql.ts';
import {
  normalizeLinkedCategory,
  normalizeLinkedGender,
} from '../lib/landRecordsRules.ts';
import { resolveBeneficiaryFamilyUniqueId } from '../lib/beneficiaryId.ts';
import {
  computeWhsStorageMetrics,
  computeWhsTotalContribution,
  isWhsIndividualOwnership,
  parseWhsNonNegativeNumber,
  validateWhsWorkDates,
} from '../lib/waterStorageRules.ts';
import {
  computeSwcEarthworkCum,
  computeSwcTotalContribution,
  isSwcIndividualOwnership,
  parseSwcNonNegativeInt,
  parseSwcNonNegativeNumber,
  validateSwcWorkDates,
} from '../lib/swcWorkRules.ts';
import {
  generateUniqueSixDigitMeetingId,
  isValidSixDigitMeetingId,
} from '../lib/trainingMeetingUtils.ts';
import {
  IFSC_REGEX,
  PAN_REGEX,
  PAN_VERIFICATION_STATUS_OPTIONS,
  validateAccountNumberForBank,
} from '../data/indianBanks.ts';
import {
  buildVendorUniqueId,
  EMAIL_REGEX,
  GST_REGISTRATION_STATUS_OPTIONS,
  MSME_ENTERPRISE_TYPE_OPTIONS,
  MSME_MAJOR_ACTIVITY_OPTIONS,
  PIN_CODE_REGEX,
  validateGstinForStatus,
  VENDOR_ACCOUNT_TYPE_OPTIONS,
  VENDOR_CONSTITUTION_OPTIONS,
  VENDOR_STATUS_OPTIONS,
  VENDOR_TYPE_OPTIONS,
} from '../data/vendorOptions.ts';
import {
  beneficiaries,
  convergences,
  costCategories,
  costCentres,
  craActivities,
  cropCuttingLogs,
  cropDemoRecords,
  dugwellLogs,
  financeBeneficiaryAccounts,
  financeBudgets,
  financeExpenses,
  financeGrants,
  financeMasters,
  financePurchaseOrders,
  financeVendorAccounts,
  financeWorkOrders,
  healthNutrition,
  inventoryAllocations,
  inventoryGodowns,
  inventoryItems,
  inventoryStockEntries,
  inventoryTransfers,
  kharifCropSurveys,
  landRecords,
  netPlans,
  organizationOffices,
  rabiCropSurveys,
  rainfallLogs,
  sprinklers,
  swcWorks,
  trainingsMeetings,
  waterBudgets,
  waterStorageStructures,
  zaidCropSurveys,
} from './schema.ts';
import type { BackendActor } from '../middleware/auth.ts';
import {
  createBeneficiaryForActor,
  deleteBeneficiaryForActor,
  HttpStatusError,
  listBeneficiariesForActor,
  updateBeneficiaryForActor,
} from './beneficiariesSql.ts';
import {
  canAccessForm,
  canAccessOrganization,
  canAccessProject,
  canAccessVillage,
  canEditForm,
  canModifyRecord,
  getEffectiveAssignedOrgIds,
  getEffectivePermissions,
  MODULE_TO_FORM_KEY,
} from '../lib/roles.ts';
import {
  OFFICE_LEVEL_TYPES,
  type LocationScopeType,
  type ModuleKey,
  type OfficeLevelType,
  type OrderGstRate,
  type PurchaseOrderLineItem,
  type TrainingParticipant,
  type WorkOrderLineItem,
  type WorkOrderUnit,
} from '../types.ts';

export type FormModuleKey = Exclude<ModuleKey, 'beneficiaries'>;

export const FORM_MODULE_TABLES = {
  landRecords: landRecords,
  activities: craActivities,
  trainings: trainingsMeetings,
  nutritionLogs: healthNutrition,
  convergences: convergences,
  sprinklers: sprinklers,
  cropDemoRecords: cropDemoRecords,
  waterBudgets: waterBudgets,
  netPlans: netPlans,
  rainfallLogs: rainfallLogs,
  dugwellLogs: dugwellLogs,
  waterStorageStructures: waterStorageStructures,
  swcWorks: swcWorks,
  cropCuttingLogs: cropCuttingLogs,
  financeGrants: financeGrants,
  financeBudgets: financeBudgets,
  financeExpenses: financeExpenses,
  financeMasters: financeMasters,
  financeBeneficiaryAccounts: financeBeneficiaryAccounts,
  financeVendorAccounts: financeVendorAccounts,
  financeWorkOrders: financeWorkOrders,
  financePurchaseOrders: financePurchaseOrders,
  costCategories: costCategories,
  costCentres: costCentres,
  inventoryGodowns: inventoryGodowns,
  inventoryItems: inventoryItems,
  inventoryStockEntries: inventoryStockEntries,
  inventoryTransfers: inventoryTransfers,
  inventoryAllocations: inventoryAllocations,
  kharifCropSurveys: kharifCropSurveys,
  rabiCropSurveys: rabiCropSurveys,
  zaidCropSurveys: zaidCropSurveys,
} as const;

export const ALL_MODULE_KEYS: ModuleKey[] = [
  'beneficiaries',
  'landRecords',
  'activities',
  'trainings',
  'nutritionLogs',
  'convergences',
  'sprinklers',
  'cropDemoRecords',
  'waterBudgets',
  'netPlans',
  'rainfallLogs',
  'dugwellLogs',
  'waterStorageStructures',
  'swcWorks',
  'cropCuttingLogs',
  'financeGrants',
  'financeBudgets',
  'financeExpenses',
  'financeMasters',
  'financeBeneficiaryAccounts',
  'financeVendorAccounts',
  'financeWorkOrders',
  'financePurchaseOrders',
  'costCategories',
  'costCentres',
  'inventoryGodowns',
  'inventoryItems',
  'inventoryStockEntries',
  'inventoryTransfers',
  'inventoryAllocations',
  'kharifCropSurveys',
  'rabiCropSurveys',
  'zaidCropSurveys',
];

function isFinanceModule(module: ModuleKey): boolean {
  return (
    module === 'financeGrants' ||
    module === 'financeBudgets' ||
    module === 'financeExpenses' ||
    module === 'financeMasters' ||
    module === 'financeBeneficiaryAccounts' ||
    module === 'financeVendorAccounts' ||
    module === 'financeWorkOrders' ||
    module === 'financePurchaseOrders' ||
    module === 'costCategories' ||
    module === 'costCentres'
  );
}

function isOrderModule(
  module: ModuleKey
): module is 'financeWorkOrders' | 'financePurchaseOrders' {
  return module === 'financeWorkOrders' || module === 'financePurchaseOrders';
}

function isInventoryModule(module: ModuleKey): boolean {
  return (
    module === 'inventoryGodowns' ||
    module === 'inventoryItems' ||
    module === 'inventoryStockEntries' ||
    module === 'inventoryTransfers' ||
    module === 'inventoryAllocations'
  );
}

function isCostMasterModule(module: ModuleKey): boolean {
  return module === 'costCategories' || module === 'costCentres';
}

function isCostAllocationModule(module: ModuleKey): boolean {
  return (
    module === 'activities' ||
    module === 'trainings' ||
    module === 'nutritionLogs' ||
    module === 'convergences' ||
    module === 'sprinklers' ||
    module === 'cropDemoRecords' ||
    module === 'financeGrants' ||
    module === 'financeBudgets' ||
    module === 'financeExpenses' ||
    module === 'financeWorkOrders' ||
    module === 'financePurchaseOrders' ||
    module === 'inventoryStockEntries' ||
    module === 'inventoryTransfers' ||
    module === 'inventoryAllocations'
  );
}

export function isValidFormModule(value: string): value is FormModuleKey {
  return Object.prototype.hasOwnProperty.call(FORM_MODULE_TABLES, value);
}

export function isValidAnyModule(value: string): value is ModuleKey {
  return ALL_MODULE_KEYS.includes(value as ModuleKey);
}

function asString(v: unknown, fallback = '', maxLen = 2000): string {
  if (typeof v === 'string') return v.trim().slice(0, maxLen);
  if (typeof v === 'number' && Number.isFinite(v)) return String(v).slice(0, maxLen);
  return fallback;
}

function asOptionalString(v: unknown, maxLen = 2000): string | null {
  if (typeof v === 'string' && v.trim().length > 0) return v.trim().slice(0, maxLen);
  return null;
}

function asNumber(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function asOptionalNumber(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const parsed = Number(v);
  return Number.isFinite(parsed) ? parsed : null;
}

function asInt(v: unknown, fallback = 0): number {
  return Math.round(asNumber(v, fallback));
}

function asOptionalInt(v: unknown): number | null {
  const n = asOptionalNumber(v);
  return n !== null ? Math.round(n) : null;
}

function asGender(v: unknown): 'Male' | 'Female' | 'Other' {
  const s = asString(v, 'Male', 20);
  if (s === 'Female' || s === 'Other') return s;
  return 'Male';
}

function asBeneficiaryType(v: unknown): 'Direct' | 'Indirect' {
  return asString(v, 'Direct', 20) === 'Indirect' ? 'Indirect' : 'Direct';
}

function asWorkStatus(v: unknown): 'Planned' | 'In Progress' | 'Completed' | 'Delayed' {
  const s = asString(v, 'Planned', 30);
  if (s === 'In Progress' || s === 'Completed' || s === 'Delayed') return s;
  return 'Planned';
}

function asWaterStatus(v: unknown): 'Safe' | 'Unsafe' {
  return asString(v, 'Safe', 20) === 'Unsafe' ? 'Unsafe' : 'Safe';
}

function asGaugeType(v: unknown): 'Manual / Ordinary' | 'Automatic (AWS)' {
  return asString(v, 'Manual / Ordinary', 40) === 'Automatic (AWS)'
    ? 'Automatic (AWS)'
    : 'Manual / Ordinary';
}

function asMonitoringFrequency(v: unknown): 'Monthly' | 'Pre & Post Monsoon' {
  return asString(v, 'Monthly', 40) === 'Pre & Post Monsoon'
    ? 'Pre & Post Monsoon'
    : 'Monthly';
}

function sanitizeJsonObject(input: unknown, fallback: Record<string, unknown> = {}): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return fallback;
  }
  try {
    return JSON.parse(JSON.stringify(input)) as Record<string, unknown>;
  } catch {
    return fallback;
  }
}

function sanitizeStringArray(input: unknown, maxItems = 60, maxLen = 120): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function isManagerOrAbove(actor: BackendActor): boolean {
  return (
    actor.role === 'admin' ||
    actor.role === 'state_incharge' ||
    actor.role === 'project_manager'
  );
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
  const allowed = getEffectiveAssignedOrgIds(actor);
  return canAccessOrganization(actor.role, allowed, orgId);
}

function projectAllowedForActor(actor: BackendActor, projectId: string | null | undefined): boolean {
  if (actor.role === 'admin') return true;
  return canAccessProject(actor.role, actor.assignedProjectIds, projectId);
}

function villageAllowedForActor(actor: BackendActor, village: string): boolean {
  return canAccessVillage(actor.role, actor.assignedVillages, village);
}

const ALL_PROJECTS_SCOPE_ID = 'ALL_PROJECTS';

function canManageAllProjectsScope(actor: BackendActor): boolean {
  return actor.role === 'admin' || actor.assignedProjectIds.length === 0;
}

function isVendorAllProjectsRow(module: FormModuleKey, projectId: string | null | undefined): boolean {
  return module === 'financeVendorAccounts' && String(projectId ?? '').trim() === ALL_PROJECTS_SCOPE_ID;
}

function isOrgWideCostMasterRow(module: FormModuleKey, projectId: string | null | undefined): boolean {
  if (!isCostMasterModule(module)) return false;
  const clean = String(projectId ?? '').trim();
  return !clean || clean === ALL_PROJECTS_SCOPE_ID;
}

function canReadFormRow(
  actor: BackendActor,
  module: FormModuleKey,
  row: Record<string, any>
): boolean {
  const formKey = MODULE_TO_FORM_KEY[module];
  if (isCostMasterModule(module)) {
    const hidden = Array.isArray(actor.hiddenForms) ? actor.hiddenForms : [];
    if (hidden.includes('financeCostCentres')) return false;
  } else if (formKey && !canAccessForm(actor, formKey)) {
    return false;
  }
  if (!matchesOwnerScope(actor, row.ownerUid, row.createdByUid)) return false;
  if (!orgAllowedForActor(actor, row.organizationId)) return false;
  if (
    !isVendorAllProjectsRow(module, row.projectId) &&
    !isOrgWideCostMasterRow(module, row.projectId) &&
    !projectAllowedForActor(actor, row.projectId) &&
    !(
      module === 'inventoryTransfers' &&
      row.toProjectId &&
      projectAllowedForActor(actor, row.toProjectId)
    )
  ) {
    return false;
  }
  if (
    !isFinanceModule(module) &&
    !isInventoryModule(module) &&
    !isManagerOrAbove(actor) &&
    actor.assignedProjectIds.length === 0 &&
    getEffectiveAssignedOrgIds(actor).length === 0 &&
    actor.assignedVillages.length > 0
  ) {
    return villageAllowedForActor(actor, String(row.village || ''));
  }
  return true;
}

function serializeFormRow(row: Record<string, any>) {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === 'updatedAt') continue;
    if (v === null || v === undefined) continue;
    if (v instanceof Date) {
      out[k] = v.toISOString();
    } else {
      out[k] = v;
    }
  }
  if (row.ownerUid) {
    out.ownerAdminUid = row.ownerUid;
  }
  out.createdAt =
    row.createdAt instanceof Date
      ? row.createdAt.toISOString()
      : String(row.createdAt || new Date().toISOString());
  return out;
}

function buildAuditGeoCreateColumns(actor: BackendActor, body: Record<string, unknown>, village: string) {
  const now = new Date();
  return {
    ownerUid: actor.ownerUid,
    createdByUid: actor.uid,
    createdByEmail: actor.email,
    role: actor.role,
    organizationId: asOptionalString(body.organizationId, 128),
    organizationName: asOptionalString(body.organizationName, 200),
    projectId: asOptionalString(body.projectId, 128),
    projectName: asOptionalString(body.projectName, 200),
    stateName: asOptionalString(body.stateName, 120),
    districtName: asOptionalString(body.districtName, 120),
    tehsilName: asOptionalString(body.tehsilName, 120),
    blockName: asOptionalString(body.blockName, 120),
    clusterName: asOptionalString(body.clusterName ?? body.cluster, 120),
    villageName: asOptionalString(body.villageName, 120) || village,
    month: asOptionalString(body.month, 40),
    entryDate: asOptionalString(body.entryDate, 40),
    createdAt: now,
    updatedAt: now,
  };
}

function buildAuditGeoUpdateColumns(existing: Record<string, any>, body: Record<string, unknown>, village: string) {
  return {
    ownerUid: existing.ownerUid || undefined,
    organizationId:
      body.organizationId !== undefined
        ? asOptionalString(body.organizationId, 128)
        : existing.organizationId ?? null,
    organizationName:
      body.organizationName !== undefined
        ? asOptionalString(body.organizationName, 200)
        : existing.organizationName ?? null,
    projectId:
      body.projectId !== undefined
        ? asOptionalString(body.projectId, 128)
        : existing.projectId ?? null,
    projectName:
      body.projectName !== undefined
        ? asOptionalString(body.projectName, 200)
        : existing.projectName ?? null,
    stateName:
      body.stateName !== undefined
        ? asOptionalString(body.stateName, 120)
        : existing.stateName ?? null,
    districtName:
      body.districtName !== undefined
        ? asOptionalString(body.districtName, 120)
        : existing.districtName ?? null,
    tehsilName:
      body.tehsilName !== undefined
        ? asOptionalString(body.tehsilName, 120)
        : existing.tehsilName ?? null,
    blockName:
      body.blockName !== undefined
        ? asOptionalString(body.blockName, 120)
        : existing.blockName ?? null,
    clusterName:
      body.clusterName !== undefined || body.cluster !== undefined
        ? asOptionalString(body.clusterName ?? body.cluster, 120)
        : existing.clusterName ?? null,
    villageName: asOptionalString(body.villageName, 120) || village,
    month:
      body.month !== undefined ? asOptionalString(body.month, 40) : existing.month ?? null,
    entryDate:
      body.entryDate !== undefined
        ? asOptionalString(body.entryDate, 40)
        : existing.entryDate ?? null,
    updatedAt: new Date(),
  };
}

function getTodayYmdIST(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function deriveFyYearFromYmd(dateStr: string): string {
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const y = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isFinite(y) || !Number.isFinite(month) || month < 1 || month > 12) return '';
  const fyStart = month >= 4 ? y : y - 1;
  return `${fyStart}-${String(fyStart + 1).slice(-2)}`;
}

function validatePdfJpgPngAttachment(
  rawValue: unknown,
  fieldLabel: string,
  fallbackName: string
): string {
  if (typeof rawValue !== 'string' || !rawValue.trim()) return '';
  const trimmed = rawValue.trim();
  if (trimmed.length > 8_000_000) {
    throw new HttpStatusError(400, `${fieldLabel} exceeds maximum allowed size (5 MB).`);
  }
  try {
    const parsed = JSON.parse(trimmed) as {
      __attachment?: boolean;
      kind?: string;
      name?: string;
      mimeType?: string;
      size?: number;
      dataUrl?: string;
    };
    const allowedMimes = new Set(['application/pdf', 'image/jpeg', 'image/png']);
    const dataUrl = typeof parsed?.dataUrl === 'string' ? parsed.dataUrl : '';
    const mimeMatch = dataUrl.match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,/i);
    if (!parsed || parsed.__attachment !== true || !mimeMatch) {
      throw new HttpStatusError(400, `${fieldLabel} must be a valid PDF, JPG, or PNG file.`);
    }
    const verifiedMime = mimeMatch[1].toLowerCase();
    if (!allowedMimes.has(verifiedMime)) {
      throw new HttpStatusError(400, `${fieldLabel} must be a valid PDF, JPG, or PNG file.`);
    }
    const cleanName =
      String(parsed.name || fallbackName)
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
        .trim()
        .slice(0, 140) || fallbackName;
    return JSON.stringify({
      __attachment: true,
      kind: verifiedMime === 'application/pdf' ? 'document' : 'photo',
      name: cleanName,
      mimeType: verifiedMime,
      size:
        typeof parsed.size === 'number' && Number.isFinite(parsed.size)
          ? Math.max(0, Math.round(parsed.size))
          : 0,
      dataUrl,
    });
  } catch (err) {
    if (err instanceof HttpStatusError) throw err;
    throw new HttpStatusError(400, `Invalid ${fieldLabel} format.`);
  }
}

function extractOptionalCostAllocationInputs(body: Record<string, unknown>) {
  return {
    costCategoryId: asString(body.costCategoryId, '', 128),
    costCategoryName: asString(body.costCategoryName, '', 240),
    costCentreId: asString(body.costCentreId, '', 128),
    costCentreName: asString(body.costCentreName, '', 240),
  };
}

const VALID_OFFICE_LEVEL_SET = new Set<string>(OFFICE_LEVEL_TYPES);

function normalizeLocationScopeType(
  rawValue: unknown,
  fallback: LocationScopeType = 'Project Village'
): LocationScopeType {
  if (rawValue === 'Office Level') return 'Office Level';
  if (rawValue === 'Project Village') return 'Project Village';
  return fallback;
}

function extractOfficeLocationInputs(
  body: Record<string, unknown>,
  fallbackScope: LocationScopeType = 'Project Village'
) {
  const locationScopeType = normalizeLocationScopeType(body.locationScopeType, fallbackScope);
  if (locationScopeType !== 'Office Level') {
    return {
      locationScopeType: 'Project Village' as LocationScopeType,
      officeLevelType: '',
      officeId: '',
      officeName: '',
      officeAddress: '',
    };
  }
  const rawLevel = asString(body.officeLevelType, '', 80);
  const officeLevelType = VALID_OFFICE_LEVEL_SET.has(rawLevel) ? (rawLevel as OfficeLevelType) : '';
  return {
    locationScopeType,
    officeLevelType,
    officeId: asString(body.officeId, '', 128),
    officeName: asString(body.officeName, '', 200),
    officeAddress: asString(body.officeAddress, '', 500),
  };
}

function applyResolvedOfficeToMutableAndGeo(
  office: Record<string, any>,
  mutableCols: Record<string, unknown>,
  geoTarget?: Record<string, unknown>
) {
  const stateName = String(office.stateName || '').trim();
  const districtName = String(office.districtName || '').trim();
  const tehsilName = String(office.tehsilName || '').trim();
  const blockName = String(office.blockName || '').trim();
  const address = String(office.address || '').trim();

  mutableCols.locationScopeType = 'Office Level';
  mutableCols.officeLevelType = String(office.officeLevelType || '').trim();
  mutableCols.officeId = String(office.id || '').trim();
  mutableCols.officeName = String(office.officeName || '').trim();
  mutableCols.officeAddress = address;
  mutableCols.village = '';
  if ('gramPanchayat' in mutableCols) {
    mutableCols.gramPanchayat = '';
  }

  if (geoTarget) {
    geoTarget.stateName = stateName;
    geoTarget.districtName = districtName;
    geoTarget.tehsilName = tehsilName;
    geoTarget.blockName = blockName;
    geoTarget.clusterName = '';
    geoTarget.gramPanchayat = '';
    geoTarget.villageName = '';
    geoTarget.village = '';
  }
}

function clearOfficeFromMutableCols(mutableCols: Record<string, unknown>) {
  mutableCols.locationScopeType = 'Project Village';
  mutableCols.officeLevelType = '';
  mutableCols.officeId = '';
  mutableCols.officeName = '';
  mutableCols.officeAddress = '';
}

async function resolveOfficeRecordForWriteSql(
  actor: BackendActor,
  officeId: string,
  expectedOfficeLevelType: string,
  targetOrgId: string | null,
  targetProjectId: string | null,
  allowAllProjectsScope = false,
  unchangedOfficeId?: string
): Promise<Record<string, any>> {
  const cleanOfficeId = officeId.trim();
  if (!cleanOfficeId) {
    throw new HttpStatusError(400, 'Please select an Office Name when Location Scope is Office Level.');
  }

  let rows: Record<string, any>[] = [];
  try {
    rows = (await sqlDb
      .select()
      .from(organizationOffices)
      .where(eq(organizationOffices.id, cleanOfficeId))
      .limit(1)) as Record<string, any>[];
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703') {
      const healed = await ensureOrganizationOfficesSchemaOnDemand();
      if (healed) {
        rows = (await sqlDb
          .select()
          .from(organizationOffices)
          .where(eq(organizationOffices.id, cleanOfficeId))
          .limit(1)) as Record<string, any>[];
      }
    } else {
      throw err;
    }
  }

  const office = rows[0];
  if (!office) {
    throw new HttpStatusError(400, 'Selected Office does not exist in Office Hierarchy.');
  }
  if (!matchesOwnerScope(actor, office.ownerUid)) {
    throw new HttpStatusError(403, 'Access denied to selected Office workspace.');
  }
  if (!orgAllowedForActor(actor, office.organizationId)) {
    throw new HttpStatusError(403, 'Selected Office belongs to another organization.');
  }

  const oOrg = String(office.organizationId || '').trim();
  const rowOrg = String(targetOrgId || '').trim();
  if (oOrg && rowOrg && oOrg !== rowOrg) {
    throw new HttpStatusError(400, 'Selected Office belongs to a different organization.');
  }

  const oProj = String(office.projectId || '').trim();
  const rowProj = String(targetProjectId || '').trim();
  if (
    oProj &&
    oProj !== ALL_PROJECTS_SCOPE_ID &&
    rowProj &&
    rowProj !== ALL_PROJECTS_SCOPE_ID &&
    oProj !== rowProj &&
    !allowAllProjectsScope
  ) {
    throw new HttpStatusError(400, 'Selected Office is scoped to a different project.');
  }
  if (oProj === ALL_PROJECTS_SCOPE_ID && !allowAllProjectsScope && rowProj === ALL_PROJECTS_SCOPE_ID) {
    // Both org-wide
  }

  const cleanExpectedLevel = expectedOfficeLevelType.trim();
  if (cleanExpectedLevel && String(office.officeLevelType || '').trim() !== cleanExpectedLevel) {
    throw new HttpStatusError(
      400,
      `Selected Office "${office.officeName}" is a "${office.officeLevelType}", not "${cleanExpectedLevel}".`
    );
  }

  const isSameExistingOffice = Boolean(unchangedOfficeId) && unchangedOfficeId === office.id;
  if (!isSameExistingOffice && String(office.status || 'Active') === 'Inactive') {
    throw new HttpStatusError(400, `Selected Office "${office.officeName}" is Inactive.`);
  }

  return office;
}

function buildFormMutableColumns(module: FormModuleKey, body: Record<string, unknown>): Record<string, unknown> {
  switch (module) {
    case 'activities': {
      const rawFormData =
        body.formData && typeof body.formData === 'object' && !Array.isArray(body.formData)
          ? (body.formData as Record<string, unknown>)
          : {};

      const cleanStringArray = (val: unknown, maxItems = 40, maxLen = 120): string[] => {
        if (!Array.isArray(val)) return [];
        const seen = new Set<string>();
        const out: string[] = [];
        for (const item of val) {
          const s = asString(item, '', maxLen);
          if (!s || seen.has(s)) continue;
          seen.add(s);
          out.push(s);
          if (out.length >= maxItems) break;
        }
        return out;
      };

      const sanitizeFieldPhoto = (rawPhoto: unknown): string => {
        if (typeof rawPhoto !== 'string' || !rawPhoto.trim()) return '';
        const trimmed = rawPhoto.trim();
        if (trimmed.length > 8_000_000) {
          throw new HttpStatusError(400, 'Field Photo exceeds maximum allowed size (5 MB).');
        }
        try {
          const parsed = JSON.parse(trimmed) as {
            __attachment?: boolean;
            name?: string;
            mimeType?: string;
            size?: number;
            dataUrl?: string;
          };
          const dataUrl = typeof parsed?.dataUrl === 'string' ? parsed.dataUrl : '';
          const mimeMatch = dataUrl.match(/^data:(image\/jpeg|image\/png|image\/webp|image\/gif);base64,/i);
          if (!parsed || parsed.__attachment !== true || !mimeMatch) {
            throw new HttpStatusError(400, 'Field Photo must be a valid JPG, PNG, or WEBP image.');
          }
          const verifiedMime = mimeMatch[1].toLowerCase();
          const cleanName =
            String(parsed.name || 'field_photo.jpg')
              .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
              .trim()
              .slice(0, 140) || 'field_photo.jpg';
          return JSON.stringify({
            __attachment: true,
            kind: 'photo',
            name: cleanName,
            mimeType: verifiedMime,
            size:
              typeof parsed.size === 'number' && Number.isFinite(parsed.size)
                ? Math.max(0, Math.round(parsed.size))
                : 0,
            dataUrl,
          });
        } catch (err) {
          if (err instanceof HttpStatusError) throw err;
          throw new HttpStatusError(400, 'Invalid Field Photo format.');
        }
      };

      let cleanedFormData: Record<string, unknown> = {};
      if (rawFormData.relatedFormKey === 'crop_rotation_practices') {
        const irrigationSource = asString(rawFormData.irrigationSource, '', 60);
        const rawAvailability = asString(rawFormData.irrigationAvailability, '', 60);
        // Mandatory business rule: if Irrigation Source is Rainfed, Irrigation Availability must be None
        const irrigationAvailability =
          irrigationSource === 'Rainfed' ? 'None' : rawAvailability;

        cleanedFormData = {
          relatedFormKey: 'crop_rotation_practices',
          landRecordId: asString(rawFormData.landRecordId, '', 128),
          khasraNumber: asString(rawFormData.khasraNumber, '', 120),
          landType: asString(rawFormData.landType, '', 120),
          ownershipType: asString(rawFormData.ownershipType, '', 120),
          landTypeOwnership: asString(rawFormData.landTypeOwnership, '', 200),
          soilTypes: cleanStringArray(rawFormData.soilTypes, 20, 80),
          sowingDate: asString(rawFormData.sowingDate, '', 40),
          previousCrops: cleanStringArray(rawFormData.previousCrops, 40, 120),
          previousCropOther: asString(rawFormData.previousCropOther, '', 160),
          currentRotationCrops: cleanStringArray(rawFormData.currentRotationCrops, 40, 120),
          currentRotationCropOther: asString(rawFormData.currentRotationCropOther, '', 160),
          nextPlannedCrop: asString(rawFormData.nextPlannedCrop, '', 160),
          areaUnderCropRotationHa: asNumber(rawFormData.areaUnderCropRotationHa),
          irrigationSource,
          irrigationAvailability,
          seedVariety: asString(rawFormData.seedVariety, '', 160),
          bioInputPractices: cleanStringArray(rawFormData.bioInputPractices, 20, 80),
          primaryObjective: asString(rawFormData.primaryObjective, '', 160),
          remarks: asString(rawFormData.remarks, '', 2000),
          fieldPhoto: sanitizeFieldPhoto(rawFormData.fieldPhoto),
          geoTag: asString(rawFormData.geoTag, '', 120),
        };
      } else if (rawFormData.relatedFormKey === 'soil_health_card_reports') {
        const sampleCollectionDate = asString(rawFormData.sampleCollectionDate, '', 40);
        const reportShcDate = asString(rawFormData.reportShcDate, '', 40);
        const testingStatus = asString(rawFormData.testingStatus, '', 80);
        const todayIst = getTodayYmdIST();

        if (!sampleCollectionDate || !/^\d{4}-\d{2}-\d{2}$/.test(sampleCollectionDate)) {
          throw new HttpStatusError(400, 'Sample Collection Date is required (YYYY-MM-DD).');
        }
        if (sampleCollectionDate > todayIst) {
          throw new HttpStatusError(
            400,
            'Sample Collection Date cannot be in the future (must be <= Today).'
          );
        }

        const statusesRequiringReport = new Set(['Report Received', 'Soil Health Card Issued']);
        if (statusesRequiringReport.has(testingStatus)) {
          if (!reportShcDate || !/^\d{4}-\d{2}-\d{2}$/.test(reportShcDate)) {
            throw new HttpStatusError(
              400,
              `Report / SHC Date is required when Testing Status is "${testingStatus}".`
            );
          }
        } else if (reportShcDate && !/^\d{4}-\d{2}-\d{2}$/.test(reportShcDate)) {
          throw new HttpStatusError(400, 'Report / SHC Date must be in YYYY-MM-DD format.');
        }

        if (reportShcDate && reportShcDate < sampleCollectionDate) {
          throw new HttpStatusError(
            400,
            'Report / SHC Date must be on or after Sample Collection Date.'
          );
        }

        const rawAmendments = cleanStringArray(rawFormData.recommendedAmendments, 20, 120);
        const recommendedAmendments = rawAmendments.includes('None')
          ? ['None']
          : rawAmendments;

        const soilHealthCardAttachment = validatePdfJpgPngAttachment(
          rawFormData.soilHealthCardAttachment,
          'Soil Health Card Attachment',
          'soil_health_card'
        );

        const testingLabSource = asString(rawFormData.testingLabSource, '', 120);
        cleanedFormData = {
          relatedFormKey: 'soil_health_card_reports',
          landRecordId: asString(rawFormData.landRecordId, '', 128),
          selectedLandRecordIds: cleanStringArray(rawFormData.selectedLandRecordIds, 20, 128),
          selectedKhasras: cleanStringArray(rawFormData.selectedKhasras, 40, 120),
          aadhaarNo: asString(rawFormData.aadhaarNo, '', 20),
          mobileNo: asString(rawFormData.mobileNo, '', 20),
          khasraNumber: asString(rawFormData.khasraNumber, '', 300),
          totalRakbaHa: asNumber(rawFormData.totalRakbaHa),
          sampleIdShcNo: asString(rawFormData.sampleIdShcNo, '', 120),
          sampleCollectionDate,
          samplingDepth: asString(rawFormData.samplingDepth, '', 120),
          soilTypes: cleanStringArray(rawFormData.soilTypes, 20, 80),
          testingLabSource,
          testingLabSourceOther:
            testingLabSource === 'Other'
              ? asString(rawFormData.testingLabSourceOther, '', 160)
              : '',
          testingStatus,
          reportShcDate,
          soilPh: asString(rawFormData.soilPh, '', 80),
          electricalConductivity: asString(rawFormData.electricalConductivity, '', 80),
          organicCarbon: asString(rawFormData.organicCarbon, '', 80),
          availableNitrogen: asString(rawFormData.availableNitrogen, '', 60),
          availablePhosphorus: asString(rawFormData.availablePhosphorus, '', 60),
          availablePotassium: asString(rawFormData.availablePotassium, '', 60),
          sulphur: asString(rawFormData.sulphur, '', 60),
          micronutrients: asString(rawFormData.micronutrients, '', 60),
          recommendedAmendments,
          soilHealthCardAttachment,
          remarks: asString(rawFormData.remarks, '', 2000),
        };
      } else if (rawFormData.relatedFormKey === 'mixed_intercropping') {
        const todayIst = getTodayYmdIST();
        const sowingDate = asString(rawFormData.sowingDate, '', 40);
        if (sowingDate) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(sowingDate)) {
            throw new HttpStatusError(400, 'Sowing Date must be in YYYY-MM-DD format.');
          }
          if (sowingDate > todayIst) {
            throw new HttpStatusError(
              400,
              'Sowing Date cannot be in the future (must be <= Today).'
            );
          }
        }

        const primaryCrop = asString(rawFormData.primaryCrop, '', 160);
        if (!primaryCrop) {
          throw new HttpStatusError(400, 'Primary / Main Crop is required.');
        }

        const rawCompanionCrops = cleanStringArray(rawFormData.companionCrops, 40, 120);
        const hasCompanionFallow = rawCompanionCrops.includes('Fallow');
        const hasCompanionActive = rawCompanionCrops.some((c) => c !== 'Fallow');

        if (primaryCrop === 'Fallow' && hasCompanionActive) {
          throw new HttpStatusError(
            400,
            'Fallow cannot be mixed with active Companion / Inter-mixed Crop(s).'
          );
        }
        if (hasCompanionFallow && primaryCrop !== 'Fallow') {
          throw new HttpStatusError(
            400,
            'Fallow cannot be selected in Companion / Inter-mixed Crop(s) alongside an active Primary Crop.'
          );
        }
        if (hasCompanionFallow && hasCompanionActive) {
          throw new HttpStatusError(
            400,
            'Fallow cannot be combined with other active Companion / Inter-mixed Crop(s).'
          );
        }
        if (primaryCrop !== 'Fallow' && rawCompanionCrops.length === 0) {
          throw new HttpStatusError(
            400,
            'Please select at least one Companion / Inter-mixed Crop.'
          );
        }

        const croppingPattern = asString(rawFormData.croppingPattern, '', 120);
        if (!croppingPattern) {
          throw new HttpStatusError(400, 'Cropping Pattern / Layout is required.');
        }

        const adoptionSource = asString(rawFormData.adoptionSource, '', 120);
        if (!adoptionSource) {
          throw new HttpStatusError(400, 'Adoption Source / Reason is required.');
        }

        const areaUnderMixedCroppingHa = asNumber(rawFormData.areaUnderMixedCroppingHa);
        if (!Number.isFinite(areaUnderMixedCroppingHa) || areaUnderMixedCroppingHa <= 0) {
          throw new HttpStatusError(
            400,
            'Area Under Mixed/Inter Cropping (ha) must be greater than 0.'
          );
        }

        const cultivableAreaHa = asNumber(rawFormData.cultivableAreaHa);
        if (cultivableAreaHa > 0 && areaUnderMixedCroppingHa > cultivableAreaHa) {
          throw new HttpStatusError(
            400,
            `Area Under Mixed/Inter Cropping (${areaUnderMixedCroppingHa} ha) cannot exceed Cultivable Area (${cultivableAreaHa} ha).`
          );
        }

        const companionCrops =
          primaryCrop === 'Fallow'
            ? hasCompanionFallow
              ? ['Fallow']
              : []
            : rawCompanionCrops;

        cleanedFormData = {
          relatedFormKey: 'mixed_intercropping',
          landRecordId: asString(rawFormData.landRecordId, '', 128),
          aadhaarNo: asString(rawFormData.aadhaarNo, '', 20),
          mobileNo: asString(rawFormData.mobileNo, '', 20),
          khasraNumber: asString(rawFormData.khasraNumber, '', 300),
          totalRakbaHa: asNumber(rawFormData.totalRakbaHa),
          cultivableAreaHa,
          soilTypes: cleanStringArray(rawFormData.soilTypes, 20, 80),
          sowingDate,
          primaryCrop,
          primaryCropOther:
            primaryCrop === 'Other'
              ? asString(rawFormData.primaryCropOther, '', 160)
              : '',
          companionCrops,
          companionCropsOther: companionCrops.includes('Other')
            ? asString(rawFormData.companionCropsOther, '', 160)
            : '',
          seedVarietyUsed: asString(rawFormData.seedVarietyUsed, '', 160),
          croppingPattern,
          croppingPatternOther:
            croppingPattern === 'Other'
              ? asString(rawFormData.croppingPatternOther, '', 160)
              : '',
          areaUnderMixedCroppingHa,
          irrigationSources: cleanStringArray(rawFormData.irrigationSources, 20, 80),
          adoptionSource,
          remarks: asString(rawFormData.remarks, '', 2000),
        };
      } else if (rawFormData.relatedFormKey === 'organic_fertilizers_formulations') {
        const rawPeriod = asString(rawFormData.reportingPeriod, 'Seasonally', 40);
        const reportingPeriod =
          rawPeriod === 'Monthly' || rawPeriod === 'Quarterly' || rawPeriod === 'Seasonally'
            ? rawPeriod
            : 'Seasonally';
        const reportingMonth = asString(rawFormData.reportingMonth, '', 40);
        const reportingQuarter = asString(rawFormData.reportingQuarter, '', 60);
        const reportingPeriodDetail = asString(rawFormData.reportingPeriodDetail, '', 80);
        const cropSeasonFilter = asString(rawFormData.cropSeasonFilter, '', 40);

        if (!reportingPeriodDetail) {
          throw new HttpStatusError(
            400,
            `Please select a ${
              reportingPeriod === 'Monthly'
                ? 'Month'
                : reportingPeriod === 'Quarterly'
                  ? 'Quarter'
                  : 'Season'
            } for the reporting period.`
          );
        }

        const cropsSelected = cleanStringArray(rawFormData.cropsSelected, 40, 120);
        if (cropsSelected.length === 0) {
          throw new HttpStatusError(400, 'Please select at least one Crop Name.');
        }

        const organicFertilizers = cleanStringArray(rawFormData.organicFertilizers, 40, 160);
        const organicFormulations = cleanStringArray(rawFormData.organicFormulations, 40, 160);
        if (organicFertilizers.length === 0 && organicFormulations.length === 0) {
          throw new HttpStatusError(
            400,
            'Please fill at least one tab: select Organic Fertilizers (Tab 1) or Organic Formulations (Tab 2).'
          );
        }

        const cleanCropUsages = (
          rawList: unknown,
          defaultUnit: 'Quintal' | 'Liter'
        ): Array<{
          cropName: string;
          inputName: string;
          quantityUsed: number;
          unit: 'Quintal' | 'Liter';
          coveredAreaHa: number;
        }> => {
          if (!Array.isArray(rawList)) return [];
          const out: Array<{
            cropName: string;
            inputName: string;
            quantityUsed: number;
            unit: 'Quintal' | 'Liter';
            coveredAreaHa: number;
          }> = [];
          const seenPair = new Set<string>();
          for (const item of rawList) {
            if (!item || typeof item !== 'object') continue;
            const r = item as Record<string, unknown>;
            const cropName = asString(r.cropName, '', 120);
            if (!cropName) continue;
            const inputName = asString(
              r.inputName ?? r.fertilizerName ?? r.formulationName,
              '',
              160
            );
            const pairKey = `${cropName.toLowerCase()}::${inputName.toLowerCase()}`;
            if (seenPair.has(pairKey)) continue;
            seenPair.add(pairKey);
            const qty = Math.max(0, asNumber(r.quantityUsed));
            const area = Math.max(0, asNumber(r.coveredAreaHa));
            const unit = r.unit === 'Liter' || r.unit === 'Quintal' ? r.unit : defaultUnit;
            out.push({
              cropName,
              inputName,
              quantityUsed: Math.round(qty * 1000) / 1000,
              unit,
              coveredAreaHa: Math.round(area * 10000) / 10000,
            });
            if (out.length >= 400) break;
          }
          return out;
        };

        const fertilizerCropUsages =
          organicFertilizers.length > 0
            ? cleanCropUsages(rawFormData.fertilizerCropUsages, 'Quintal')
            : [];
        const formulationCropUsages =
          organicFormulations.length > 0
            ? cleanCropUsages(rawFormData.formulationCropUsages, 'Liter')
            : [];

        const sumTotals = (
          rows: Array<{ quantityUsed: number; unit: 'Quintal' | 'Liter'; coveredAreaHa: number }>
        ) => {
          let totalQuintal = 0;
          let totalLiter = 0;
          let totalArea = 0;
          for (const row of rows) {
            if (row.unit === 'Liter') totalLiter += row.quantityUsed;
            else totalQuintal += row.quantityUsed;
            totalArea += row.coveredAreaHa;
          }
          return {
            totalQuintal: Math.round(totalQuintal * 1000) / 1000,
            totalLiter: Math.round(totalLiter * 1000) / 1000,
            totalArea: Math.round(totalArea * 10000) / 10000,
          };
        };

        const fertTotals = sumTotals(fertilizerCropUsages);
        const formTotals = sumTotals(formulationCropUsages);

        cleanedFormData = {
          relatedFormKey: 'organic_fertilizers_formulations',
          familyUniqueId: asString(rawFormData.familyUniqueId, '', 120),
          memberUniqueId: asString(rawFormData.memberUniqueId, '', 120),
          landRecordId: asString(rawFormData.landRecordId, '', 128),
          aadhaarNo: asString(rawFormData.aadhaarNo, '', 20),
          mobileNo: asString(rawFormData.mobileNo, '', 20),
          khasraNumber: asString(rawFormData.khasraNumber, '', 300),
          totalRakbaHa: Math.max(0, asNumber(rawFormData.totalRakbaHa)),
          reportingPeriod,
          reportingMonth,
          reportingQuarter,
          reportingPeriodDetail,
          cropSeasonFilter,
          cropsSelected,
          cropsOther: cropsSelected.includes('Other')
            ? asString(rawFormData.cropsOther, '', 160)
            : '',
          fertilizersTabEnabled: organicFertilizers.length > 0,
          organicFertilizers,
          fertilizerCropUsages,
          fertilizerTotalQuintal: fertTotals.totalQuintal,
          fertilizerTotalLiter: fertTotals.totalLiter,
          fertilizerTotalCoveredAreaHa: fertTotals.totalArea,
          formulationsTabEnabled: organicFormulations.length > 0,
          organicFormulations,
          formulationCropUsages,
          formulationTotalQuintal: formTotals.totalQuintal,
          formulationTotalLiter: formTotals.totalLiter,
          formulationTotalCoveredAreaHa: formTotals.totalArea,
          remarks: asString(rawFormData.remarks, '', 2000),
        };
      }

      const resolvedYear =
        cleanedFormData.relatedFormKey === 'soil_health_card_reports' &&
        typeof cleanedFormData.sampleCollectionDate === 'string'
          ? deriveFyYearFromYmd(cleanedFormData.sampleCollectionDate) || asString(body.year, '', 40)
          : asString(body.year, '', 40);

      return {
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        village: asString(body.village, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        nameOfFarmer: asString(body.nameOfFarmer, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        year: resolvedYear,
        season: asString(body.season, '', 60),
        theme: asString(body.theme, '', 160),
        activityName: asString(body.activityName, '', 240),
        unit1Name: asString(body.unit1Name, '', 100),
        unit1Value: asNumber(body.unit1Value),
        unit2Name: asOptionalString(body.unit2Name, 100),
        unit2Value: asOptionalNumber(body.unit2Value),
        unit3Name: asOptionalString(body.unit3Name, 100),
        unit3Value: asOptionalNumber(body.unit3Value),
        remark: asOptionalString(body.remark, 1000),
        ...extractOptionalCostAllocationInputs(body),
        formData: cleanedFormData,
      };
    }

    case 'trainings': {
      const rawParticipants = Array.isArray(body.participants) ? body.participants : [];
      const seen = new Set<string>();
      const cleanedParticipants: TrainingParticipant[] = [];
      for (const item of rawParticipants) {
        if (!item || typeof item !== 'object') continue;
        const row = item as Record<string, unknown>;
        const uId = asString(row.uniqueId, '', 120);
        const name = asString(row.nameOfParticipant, '', 160);
        if (!uId && !name) continue;
        const dedupeKey = (uId || name).toLowerCase();
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        cleanedParticipants.push({
          uniqueId: uId,
          nameOfParticipant: name || uId,
          fatherHusbandName: asString(row.fatherHusbandName, '', 160),
          gender: asGender(row.gender),
          category: asString(row.category, '', 80) || undefined,
          hamletTola: asString(row.hamletTola, '', 160) || undefined,
          aadhaarNo: asString(row.aadhaarNo, '', 30) || undefined,
          mobileNo: asString(row.mobileNo, '', 30) || undefined,
          village: asString(row.village ?? body.village, '', 120) || undefined,
          beneficiaryType: asBeneficiaryType(row.beneficiaryType ?? body.beneficiaryType),
        });
        if (cleanedParticipants.length >= 500) break;
      }

      if (cleanedParticipants.length === 0) {
        const fallbackUniqueId = asString(body.uniqueId, '', 120);
        const fallbackName = asString(body.nameOfParticipant, '', 160);
        if (fallbackUniqueId || fallbackName) {
          cleanedParticipants.push({
            uniqueId: fallbackUniqueId,
            nameOfParticipant: fallbackName || fallbackUniqueId,
            fatherHusbandName: asString(body.fatherHusbandName, '', 160),
            gender: asGender(body.gender),
            aadhaarNo: asString(body.aadhaarNo, '', 30) || undefined,
            mobileNo: asString(body.mobileNo, '', 30) || undefined,
            village: asString(body.village, '', 120) || undefined,
            beneficiaryType: asBeneficiaryType(body.beneficiaryType),
          });
        }
      }

      const primary = cleanedParticipants[0];
      const rawMeetingId = asString(body.meetingId, '', 20);
      const meetingId = isValidSixDigitMeetingId(rawMeetingId)
        ? rawMeetingId.trim().toUpperCase()
        : generateUniqueSixDigitMeetingId([]);

      return {
        meetingId,
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        village: asString(body.village, '', 120),
        uniqueId: primary?.uniqueId || asString(body.uniqueId, '', 120),
        nameOfParticipant: primary?.nameOfParticipant || asString(body.nameOfParticipant, '', 160),
        fatherHusbandName: primary?.fatherHusbandName || asString(body.fatherHusbandName, '', 160),
        gender: primary?.gender || asGender(body.gender),
        aadhaarNo: primary?.aadhaarNo || asString(body.aadhaarNo, '', 30),
        mobileNo: primary?.mobileNo || asString(body.mobileNo, '', 30),
        participants: cleanedParticipants,
        theme: asString(body.theme, '', 160),
        activityName: asString(body.activityName, '', 240),
        dateOfTrainingMeeting: asString(body.dateOfTrainingMeeting, '', 40),
        year: asString(body.year, '', 40),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        agenda: asString(body.agenda, '', 1000),
        remarks: asOptionalString(body.remarks, 1000),
        ...extractOptionalCostAllocationInputs(body),
      };
    }

    case 'nutritionLogs':
      return {
        cluster: asString(body.cluster, '', 120),
        village: asString(body.village, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        nameOfFarmer: asString(body.nameOfFarmer, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        year: asString(body.year, '', 40),
        season: asString(body.season, '', 60),
        theme: asString(body.theme, '', 160),
        activityName: asString(body.activityName, '', 240),
        areaHa: asNumber(body.areaHa),
        remark: asOptionalString(body.remark, 1000),
        ...extractOptionalCostAllocationInputs(body),
      };

    case 'convergences':
      return {
        cluster: asString(body.cluster, '', 120),
        village: asString(body.village, '', 120),
        samagraId: asString(body.samagraId, '', 100),
        nameOfBeneficiary: asString(body.nameOfBeneficiary, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        theme: asString(body.theme, '', 160),
        khasraNo: asString(body.khasraNo, '', 120),
        areaPlannedHa: asNumber(body.areaPlannedHa),
        nameOfDepartment: asString(body.nameOfDepartment, '', 200),
        typesOfActivitiesWork: asString(body.typesOfActivitiesWork, '', 200),
        activityName: asString(body.activityName, '', 240),
        length: asOptionalNumber(body.length),
        width: asOptionalNumber(body.width),
        height: asOptionalNumber(body.height),
        volumeCum: asOptionalNumber(body.volumeCum),
        capacityCrLiter: asOptionalNumber(body.capacityCrLiter),
        lat: asOptionalNumber(body.lat),
        long: asOptionalNumber(body.long),
        implementationBy: asString(body.implementationBy, '', 200),
        scheme: asString(body.scheme, '', 200),
        estimatedAmount: asNumber(body.estimatedAmount),
        planSubmittedDate: asOptionalString(body.planSubmittedDate, 40),
        sanctionDate: asOptionalString(body.sanctionDate, 40),
        tsAs: asOptionalString(body.tsAs, 120),
        areaCoveredHa: asOptionalNumber(body.areaCoveredHa),
        workStatus: asWorkStatus(body.workStatus),
        workStartingDate: asOptionalString(body.workStartingDate, 40),
        workCompletionDate: asOptionalString(body.workCompletionDate, 40),
        completionYear: asOptionalString(body.completionYear, 40),
        actualExpenses: asOptionalNumber(body.actualExpenses),
        evidencePhoto: asOptionalString(body.evidencePhoto, 500),
        evidenceProceedings: asOptionalString(body.evidenceProceedings, 500),
        evidenceLetter: asOptionalString(body.evidenceLetter, 500),
        ...extractOptionalCostAllocationInputs(body),
      };

    case 'sprinklers':
      return {
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        village: asString(body.village, '', 120),
        year: asString(body.year, '', 40),
        nameOfFarmer: asString(body.nameOfFarmer, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        theme: asString(body.theme, '', 160),
        activity: asString(body.activity, '', 240),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        khasraNo: asString(body.khasraNo, '', 120),
        contributionAmount: asNumber(body.contributionAmount),
        receiptNo: asString(body.receiptNo, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        mobileNo: asString(body.mobileNo, '', 30),
        areaCoveredHac: asNumber(body.areaCoveredHac),
        photo1: asOptionalString(body.photo1, 500),
        photo2: asOptionalString(body.photo2, 500),
        relatedDocuments: asOptionalString(body.relatedDocuments, 500),
        ...extractOptionalCostAllocationInputs(body),
      };

    case 'cropDemoRecords': {
      const expSeed = asOptionalNumber(body.expOnSeed);
      const expSowing = asOptionalNumber(body.expOnSowing);
      const expFert = asOptionalNumber(body.expOnFertilizer);
      const expWeed = asOptionalNumber(body.expOnWeeding);
      const expIrr = asOptionalNumber(body.expOnIrrigation);
      const expTools = asOptionalNumber(body.expOnTools);
      const expIpm = asOptionalNumber(body.expOnIpm);
      const expNpm = asOptionalNumber(body.expOnNpm);
      const expOther = asOptionalNumber(body.otherExp);
      const computedTotalExp =
        asOptionalNumber(body.totalExp) ??
        Number(
          (
            (expSeed || 0) +
            (expSowing || 0) +
            (expFert || 0) +
            (expWeed || 0) +
            (expIrr || 0) +
            (expTools || 0) +
            (expIpm || 0) +
            (expNpm || 0) +
            (expOther || 0)
          ).toFixed(2)
        );
      const sellVal = asOptionalNumber(body.sellValue);
      const computedNetProfit =
        asOptionalNumber(body.netProfit) ??
        (sellVal !== null ? Number((sellVal - computedTotalExp).toFixed(2)) : null);

      return {
        sn: asOptionalString(body.sn, 40),
        nameOfProject: asString(body.nameOfProject, '', 200),
        dist: asString(body.dist, '', 120),
        block: asString(body.block, '', 120),
        cluster: asString(body.cluster, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        village: asString(body.village, '', 120),
        theme: asString(body.theme, '', 160),
        activityName: asString(body.activityName, '', 240),
        year: asString(body.year, '', 40),
        season: asString(body.season, '', 60),
        farmerIdSamagra: asString(body.farmerIdSamagra, '', 100),
        nameOfFarmer: asString(body.nameOfFarmer, '', 160),
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: asGender(body.gender),
        beneficiaryType: asBeneficiaryType(body.beneficiaryType),
        totalAreaHa: asOptionalNumber(body.totalAreaHa),
        cultivableLandHa: asOptionalNumber(body.cultivableLandHa),
        fallowLandHa: asOptionalNumber(body.fallowLandHa),
        areaInKharifHa: asOptionalNumber(body.areaInKharifHa),
        areaInRabiHa: asOptionalNumber(body.areaInRabiHa),
        demoAreaHa: asOptionalNumber(body.demoAreaHa),
        isSriSciDemoFarmer: asString(body.isSriSciDemoFarmer, 'No', 20),
        farmPreciseAppUser: asString(body.farmPreciseAppUser, 'No', 20),
        mobileNo: asString(body.mobileNo, '', 30),
        mainCrop: asString(body.mainCrop, '', 120),
        demoCrop: asString(body.demoCrop, '', 120),
        sowingTransplantingDate: asOptionalString(body.sowingTransplantingDate, 40),
        nameOfIntercrop: asOptionalString(body.nameOfIntercrop, 120),
        plantSpaceDetails: asOptionalString(body.plantSpaceDetails, 200),
        soilTesting: asString(body.soilTesting, 'No', 20),
        cropRotationHa: asOptionalNumber(body.cropRotationHa),
        mixedCroppingHa: asOptionalNumber(body.mixedCroppingHa),
        interCroppingHa: asOptionalNumber(body.interCroppingHa),
        dashparniArkLiter: asOptionalNumber(body.dashparniArkLiter),
        nskeNeemarkLiter: asOptionalNumber(body.nskeNeemarkLiter),
        neemastraLiter: asOptionalNumber(body.neemastraLiter),
        trapCropName: asOptionalString(body.trapCropName, 120),
        birdPerchesNo: asOptionalInt(body.birdPerchesNo),
        pheromoneTrapNo: asOptionalInt(body.pheromoneTrapNo),
        lightTrapNo: asOptionalInt(body.lightTrapNo),
        yellowTrapNo: asOptionalInt(body.yellowTrapNo),
        greenManureCultivationHa: asOptionalNumber(body.greenManureCultivationHa),
        useOfFym: asString(body.useOfFym, 'No', 20),
        compostingPitsFym: asString(body.compostingPitsFym, 'No', 20),
        tetraVermiBed: asString(body.tetraVermiBed, 'No', 20),
        lowCostVermiBed: asString(body.lowCostVermiBed, 'No', 20),
        nadep: asString(body.nadep, 'No', 20),
        amrutKhadPits: asString(body.amrutKhadPits, 'No', 20),
        seedRootTreatment: asString(body.seedRootTreatment, 'No', 20),
        useOfWasteDecomposer: asString(body.useOfWasteDecomposer, 'No', 20),
        jeevamrutLitre: asOptionalNumber(body.jeevamrutLitre),
        amrutPaniLitre: asOptionalNumber(body.amrutPaniLitre),
        vermiWashLitre: asOptionalNumber(body.vermiWashLitre),
        cropResidueMulching: asString(body.cropResidueMulching, 'No', 20),
        bbfAreaHa: asOptionalNumber(body.bbfAreaHa),
        dripAreaHa: asOptionalNumber(body.dripAreaHa),
        sprinklerAreaHa: asOptionalNumber(body.sprinklerAreaHa),
        waterBudgetingExercise: asOptionalString(body.waterBudgetingExercise, 200),
        livestockHealthCampGp: asOptionalString(body.livestockHealthCampGp, 200),
        goatRearing: asOptionalString(body.goatRearing, 200),
        backyardPoultry: asOptionalString(body.backyardPoultry, 200),
        cattleSheepPenning: asOptionalString(body.cattleSheepPenning, 200),
        promotionOfFodderCrop: asOptionalString(body.promotionOfFodderCrop, 200),
        silage: asOptionalString(body.silage, 200),
        kitchenGardeningAreaHa: asOptionalNumber(body.kitchenGardeningAreaHa),
        multiLayerFarmingAreaHa: asOptionalNumber(body.multiLayerFarmingAreaHa),
        cultivationOfMilletsAreaHa: asOptionalNumber(body.cultivationOfMilletsAreaHa),
        beneficiaryFarmersExposure: asString(body.beneficiaryFarmersExposure, 'No', 20),
        beneficiaryFfs: asString(body.beneficiaryFfs, 'No', 20),
        beneficiaryAgroMetAdvisory: asString(body.beneficiaryAgroMetAdvisory, 'No', 20),
        beneficiaryBrc: asString(body.beneficiaryBrc, 'No', 20),
        expOnSeed: expSeed,
        expOnSowing: expSowing,
        expOnFertilizer: expFert,
        expOnWeeding: expWeed,
        expOnIrrigation: expIrr,
        expOnTools: expTools,
        expOnIpm: expIpm,
        expOnNpm: expNpm,
        otherExp: expOther,
        totalExp: computedTotalExp,
        totalProductionKg: asOptionalNumber(body.totalProductionKg),
        sellValue: sellVal,
        netProfit: computedNetProfit,
        photo1: asOptionalString(body.photo1, 500),
        photo2: asOptionalString(body.photo2, 500),
        relatedDocuments: asOptionalString(body.relatedDocuments, 500),
        ...extractOptionalCostAllocationInputs(body),
      };
    }

    case 'waterBudgets':
      return {
        village: asString(body.village, '', 120),
        monthYear: asString(body.monthYear, '', 60),
        villageAreaHa: asNumber(body.villageAreaHa),
        rainfallMm: asNumber(body.rainfallMm),
        totalRainfallWater: asNumber(body.totalRainfallWater),
        totalNaturalWater: asNumber(body.totalNaturalWater),
        structuresWater: asNumber(body.structuresWater),
        importedWater: asNumber(body.importedWater),
        totalAvailableWater: asNumber(body.totalAvailableWater),
        drinkingWaterNeed: asNumber(body.drinkingWaterNeed),
        nonAgriEtLoss: asNumber(body.nonAgriEtLoss),
        waterLeftForCrops: asNumber(body.waterLeftForCrops),
        kharifTotalWater: asNumber(body.kharifTotalWater),
        kharifWaterIndex: asNumber(body.kharifWaterIndex),
        remainingAfterKharif: asNumber(body.remainingAfterKharif),
        rabiSummerTotalWater: asNumber(body.rabiSummerTotalWater),
        finalWaterBalance: asNumber(body.finalWaterBalance),
        rabiWaterIndex: asNumber(body.rabiWaterIndex),
        status: asWaterStatus(body.status),
        budgetData: sanitizeJsonObject(body.budgetData, {}),
      };

    case 'netPlans': {
      const irrigatedLandHa = asNumber(body.irrigatedLandHa);
      const unirrigatedLandHa = asNumber(body.unirrigatedLandHa);
      const wastelandHa = Number(asNumber(body.wastelandHa).toFixed(3));
      const netPlanData = sanitizeJsonObject(body.netPlanData, {});
      const rawBreakdown =
        netPlanData &&
        typeof netPlanData === 'object' &&
        !Array.isArray(netPlanData) &&
        netPlanData.wastelandBreakdown &&
        typeof netPlanData.wastelandBreakdown === 'object'
          ? (netPlanData.wastelandBreakdown as Record<string, unknown>)
          : null;
      const isLandRecordLinked = Boolean(body._landRecordLinked);
      if (rawBreakdown && !isLandRecordLinked) {
        const bushesHa = asNumber(rawBreakdown.bushesLandHa);
        const stonyHa = asNumber(rawBreakdown.stonyLandHa);
        const fodderHa = asNumber(rawBreakdown.grazingLandHa);
        const breakdownSum = Number((bushesHa + stonyHa + fodderHa).toFixed(3));
        if (Math.abs(wastelandHa - breakdownSum) > 1e-3 && (wastelandHa > 0 || breakdownSum > 0)) {
          throw new HttpStatusError(
            400,
            `Validation failed: Barren Land / Wasteland / Non-Agricultural Area (${wastelandHa} ha) must equal Bushes / Scrub Land (${bushesHa} ha) + Stony Land (${stonyHa} ha) + Fodder / Pasture Area (${fodderHa} ha) = ${breakdownSum} ha.`
          );
        }
      }
      const totalAreaRaw = asOptionalNumber(body.totalAreaHa);
      const totalAreaHa =
        totalAreaRaw !== null
          ? totalAreaRaw
          : Number((irrigatedLandHa + unirrigatedLandHa + wastelandHa).toFixed(3));
      const rawCultivationRows = Array.isArray(netPlanData.cultivationRows)
        ? (netPlanData.cultivationRows as Array<Record<string, unknown>>)
        : [];
      const seasonAreaTotals = new Map<string, { label: string; total: number }>();
      for (const crow of rawCultivationRows) {
        if (!crow || typeof crow !== 'object') continue;
        const areaVal = asNumber(crow.areaHa);
        if (areaVal < 0) {
          throw new HttpStatusError(
            400,
            'Validation failed: Crop Area (ha) cannot be negative.'
          );
        }
        if (areaVal === 0) continue;
        const rawSeason = asString(crow.season, '', 60).trim();
        const sLower = rawSeason.toLowerCase();
        let seasonKey = '__unspecified__';
        let seasonLabel = 'Unspecified Season';
        if (sLower.includes('खरीफ') || sLower.includes('kharif')) {
          seasonKey = 'kharif';
          seasonLabel = 'Kharif';
        } else if (sLower.includes('रबी') || sLower.includes('rabi')) {
          seasonKey = 'rabi';
          seasonLabel = 'Rabi';
        } else if (sLower.includes('जायद') || sLower.includes('zaid') || sLower.includes('zayad')) {
          seasonKey = 'zaid';
          seasonLabel = 'Zaid';
        } else if (sLower.includes('वार्षिक') || sLower.includes('annual')) {
          seasonKey = 'annual';
          seasonLabel = 'Annual';
        } else if (rawSeason) {
          seasonKey = sLower;
          seasonLabel = rawSeason;
        }
        const existing = seasonAreaTotals.get(seasonKey);
        if (existing) {
          existing.total += areaVal;
        } else {
          seasonAreaTotals.set(seasonKey, { label: seasonLabel, total: areaVal });
        }
      }
      for (const { label, total } of seasonAreaTotals.values()) {
        const roundedTotal = Number(total.toFixed(3));
        if (roundedTotal > 0 && roundedTotal - totalAreaHa > 0.01) {
          throw new HttpStatusError(
            400,
            `Validation failed: Total Crop Area for ${label} (${roundedTotal.toFixed(2)} ha) cannot exceed Total Area / Kul Rakba (${totalAreaHa.toFixed(2)} ha).`
          );
        }
      }
      const planDate = asString(body.planDate ?? body.entryDate, '', 40);
      if (!planDate) {
        throw new HttpStatusError(
          400,
          'Validation failed: Year, Month, and Plan Date are required.'
        );
      }
      const planMonth = asString(body.month, '', 40);
      if (!planMonth) {
        throw new HttpStatusError(
          400,
          'Validation failed: Month is required for Net Planning.'
        );
      }
      return {
        village: asString(body.village, '', 120),
        farmerName: asString(body.farmerName, '', 160),
        uniqueId: asString(body.uniqueId, '', 120),
        khasraNo: asString(body.khasraNo, '', 120),
        planDate,
        totalAreaHa,
        irrigatedLandHa,
        unirrigatedLandHa,
        wastelandHa,
        netPlanData,
      };
    }

    case 'rainfallLogs': {
      const monthNumber = Math.min(12, Math.max(1, asInt(body.monthNumber, 1)));
      return {
        village: asString(body.village, '', 120),
        villageCode: asString(body.villageCode, '', 60),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        stationId: asString(body.stationId, '', 80),
        gaugeType: asGaugeType(body.gaugeType),
        gpsCoordinates: asString(body.gpsCoordinates, '', 100),
        year: asString(body.year, String(new Date().getFullYear()), 10),
        monthNumber,
        monthYear: asString(body.monthYear, '', 60),
        observerName: asString(body.observerName, '', 160),
        observerMobile: asString(body.observerMobile, '', 30),
        standardObservationTime: asString(
          body.standardObservationTime,
          '08:30 AM IST',
          40
        ),
        totalMonthlyRainfallMm: Number(asNumber(body.totalMonthlyRainfallMm).toFixed(2)),
        normalRainfallMm: asOptionalNumber(body.normalRainfallMm),
        totalRainyDays: Math.max(0, asInt(body.totalRainyDays)),
        totalDryDays: Math.max(0, asInt(body.totalDryDays)),
        highest24HrRainfallMm: Number(asNumber(body.highest24HrRainfallMm).toFixed(2)),
        highest24HrDate: asString(body.highest24HrDate, '', 40),
        departureFromNormalPct: asOptionalNumber(body.departureFromNormalPct),
        observerSignatureDate: asString(body.observerSignatureDate, '', 120),
        verifiedByDate: asString(body.verifiedByDate, '', 120),
        rainfallData: sanitizeJsonObject(body.rainfallData, { entries: {} }),
      };
    }

    case 'dugwellLogs': {
      const preAvg = asOptionalNumber(body.preMonsoonAvgBglM);
      const postAvg = asOptionalNumber(body.postMonsoonAvgBglM);
      const netRiseRaw = asOptionalNumber(body.netSeasonalRiseM);
      const netSeasonalRiseM =
        netRiseRaw !== null
          ? Number(netRiseRaw.toFixed(2))
          : preAvg !== null && postAvg !== null
            ? Number((preAvg - postAvg).toFixed(2))
            : null;
      return {
        village: asString(body.village, '', 120),
        villageCode: asString(body.villageCode, '', 60),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        watershedName: asString(body.watershedName, '', 160),
        hydrologicalYear: asString(body.hydrologicalYear, '', 40),
        monitoringFrequency: asMonitoringFrequency(body.monitoringFrequency),
        observerName: asString(body.observerName, '', 160),
        totalObservationWells: Math.max(0, asInt(body.totalObservationWells)),
        totalMeasurementsLogged: Math.max(0, asInt(body.totalMeasurementsLogged)),
        preMonsoonAvgBglM: preAvg !== null ? Number(preAvg.toFixed(2)) : null,
        postMonsoonAvgBglM: postAvg !== null ? Number(postAvg.toFixed(2)) : null,
        netSeasonalRiseM,
        totalDrySiltedWells: Math.max(0, asInt(body.totalDrySiltedWells)),
        observerSignature: asString(body.observerSignature, '', 160),
        verifiedBy: asString(body.verifiedBy, '', 160),
        dugwellData: sanitizeJsonObject(body.dugwellData, {
          baselineWells: [],
          measurementLogs: [],
        }),
      };
    }

    case 'waterStorageStructures': {
      const ownership = asString(body.ownership, 'Individual', 80) || 'Individual';
      const ownershipOtherName =
        ownership.trim().toLowerCase() === 'other'
          ? asString(body.ownershipOtherName, '', 160)
          : '';
      const familyUniqueId = asString(body.familyUniqueId, '', 120);
      const memberUniqueId = asString(body.memberUniqueId, '', 120);
      const aadhaarNumber = asString(body.aadhaarNumber, '', 40);
      const mobileNumber = asString(body.mobileNumber, '', 40);
      const isIndividual = isWhsIndividualOwnership(ownership);

      if (isIndividual) {
        if (!familyUniqueId) {
          throw new HttpStatusError(400, 'Family Unique ID is required for Individual ownership.');
        }
        if (!memberUniqueId) {
          throw new HttpStatusError(400, 'Member Unique ID is required for Individual ownership.');
        }
        if (!aadhaarNumber) {
          throw new HttpStatusError(400, 'Aadhaar Number is required for Individual ownership.');
        }
      }

      const workStartingDate = asString(body.workStartingDate, '', 40);
      const workEndDate = asString(body.workEndDate, '', 40);
      const dateError = validateWhsWorkDates(workStartingDate, workEndDate);
      if (dateError) {
        throw new HttpStatusError(400, dateError);
      }

      const cashContribution = parseWhsNonNegativeNumber(body.cashContribution);
      const kindShramdanContribution = parseWhsNonNegativeNumber(body.kindShramdanContribution);
      const totalContribution = computeWhsTotalContribution(
        cashContribution,
        kindShramdanContribution
      );

      const avgWidthM = parseWhsNonNegativeNumber(body.avgWidthM);
      const avgHeightDepthM = parseWhsNonNegativeNumber(body.avgHeightDepthM);
      const avgLengthOrBackwaterM = parseWhsNonNegativeNumber(body.avgLengthOrBackwaterM);
      const storage = computeWhsStorageMetrics(
        avgWidthM,
        avgHeightDepthM,
        avgLengthOrBackwaterM
      );

      const MAX_PHOTO_STR_LEN = 6_000_000;
      const cleanPhoto = (val: unknown) => {
        if (typeof val !== 'string') return '';
        const t = val.trim();
        return t.length <= MAX_PHOTO_STR_LEN ? t : '';
      };

      return {
        village: asString(body.village, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        ownership,
        ownershipOtherName,
        familyUniqueId,
        memberUniqueId,
        beneficiaryName: asString(body.beneficiaryName, '', 180),
        fatherHusbandName: asString(body.fatherHusbandName, '', 180),
        gender: asString(body.gender, '', 40),
        aadhaarNumber,
        mobileNumber,
        khasraNumber: asString(body.khasraNumber, '', 120),
        totalAreaHa: parseWhsNonNegativeNumber(body.totalAreaHa),
        structureType: asString(body.structureType, 'Farm Pond', 100) || 'Farm Pond',
        workYear: asString(body.workYear, '', 40),
        workMonth: asString(body.workMonth, '', 40),
        workStartingDate,
        workEndDate,
        workStatus: asString(body.workStatus, 'Planned', 60) || 'Planned',
        typeOfWork: asString(body.typeOfWork, 'New', 40) || 'New',
        gpsCoordinates: asString(body.gpsCoordinates, '', 120),
        estimatedCost: parseWhsNonNegativeNumber(body.estimatedCost),
        totalActualExpenses: parseWhsNonNegativeNumber(body.totalActualExpenses),
        cashContribution,
        kindShramdanContribution,
        totalContribution,
        avgWidthM,
        avgHeightDepthM,
        avgLengthOrBackwaterM,
        volumeM3: storage.volumeM3,
        storageCapacityTcm: storage.storageCapacityTcm,
        beforeWorkPhoto: cleanPhoto(body.beforeWorkPhoto),
        beforeWorkPhotoGps: asString(body.beforeWorkPhotoGps, '', 120),
        beforeWorkPhotoCapturedAt: asString(body.beforeWorkPhotoCapturedAt, '', 60),
        duringWorkPhoto: cleanPhoto(body.duringWorkPhoto),
        duringWorkPhotoGps: asString(body.duringWorkPhotoGps, '', 120),
        duringWorkPhotoCapturedAt: asString(body.duringWorkPhotoCapturedAt, '', 60),
        afterWorkPhoto: cleanPhoto(body.afterWorkPhoto),
        afterWorkPhotoGps: asString(body.afterWorkPhotoGps, '', 120),
        afterWorkPhotoCapturedAt: asString(body.afterWorkPhotoCapturedAt, '', 60),
        remarks: asString(body.remarks, '', 1000),
      };
    }

    case 'swcWorks': {
      const ownership = asString(body.ownership, 'Individual', 80) || 'Individual';
      const ownershipOtherName =
        ownership.trim().toLowerCase() === 'other'
          ? asString(body.ownershipOtherName, '', 160)
          : '';
      const familyUniqueId = asString(body.familyUniqueId, '', 120);
      const memberUniqueId = asString(body.memberUniqueId, '', 120);
      const aadhaarNumber = asString(body.aadhaarNumber, '', 40);
      const mobileNumber = asString(body.mobileNumber, '', 40);
      const isIndividual = isSwcIndividualOwnership(ownership);

      if (isIndividual) {
        if (!familyUniqueId) {
          throw new HttpStatusError(400, 'Family Unique ID is required for Individual ownership.');
        }
        if (!memberUniqueId) {
          throw new HttpStatusError(400, 'Member Unique ID is required for Individual ownership.');
        }
        if (!aadhaarNumber) {
          throw new HttpStatusError(400, 'Aadhaar Number is required for Individual ownership.');
        }
      }

      const workStartingDate = asString(body.workStartingDate, '', 40);
      const workEndDate = asString(body.workEndDate, '', 40);
      const dateError = validateSwcWorkDates(workStartingDate, workEndDate);
      if (dateError) {
        throw new HttpStatusError(400, dateError);
      }

      const swcWorkCategory =
        asString(body.swcWorkCategory, 'Area Treatment', 100) || 'Area Treatment';
      const activityWork = asString(body.activityWork, '', 160);
      const cashContribution = parseSwcNonNegativeNumber(body.cashContribution);
      const kindShramdanContribution = parseSwcNonNegativeNumber(body.kindShramdanContribution);
      const totalContribution = computeSwcTotalContribution(
        cashContribution,
        kindShramdanContribution
      );

      const defaultHasDim =
        swcWorkCategory === 'Biological / Vegetative Measures' ? 'No' : 'Yes';
      const rawHasDim = asString(body.hasDimensions, defaultHasDim, 10);
      const hasDimensions =
        rawHasDim.trim().toLowerCase() === 'yes' ? 'Yes' : 'No';
      const numUnits =
        hasDimensions === 'Yes' ? parseSwcNonNegativeNumber(body.numUnits) : 0;
      const avgWidthM =
        hasDimensions === 'Yes' ? parseSwcNonNegativeNumber(body.avgWidthM) : 0;
      const avgHeightDepthM =
        hasDimensions === 'Yes' ? parseSwcNonNegativeNumber(body.avgHeightDepthM) : 0;
      const avgLengthM =
        hasDimensions === 'Yes' ? parseSwcNonNegativeNumber(body.avgLengthM) : 0;
      const earthworkCum = computeSwcEarthworkCum(
        hasDimensions,
        numUnits,
        avgWidthM,
        avgHeightDepthM,
        avgLengthM
      );
      const saplingsSlipsCount = parseSwcNonNegativeInt(body.saplingsSlipsCount);

      const MAX_PHOTO_STR_LEN = 6_000_000;
      const cleanPhoto = (val: unknown) => {
        if (typeof val !== 'string') return '';
        const t = val.trim();
        return t.length <= MAX_PHOTO_STR_LEN ? t : '';
      };

      return {
        village: asString(body.village, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        ownership,
        ownershipOtherName,
        familyUniqueId,
        memberUniqueId,
        beneficiaryName: asString(body.beneficiaryName, '', 180),
        fatherHusbandName: asString(body.fatherHusbandName, '', 180),
        gender: asString(body.gender, '', 40),
        aadhaarNumber,
        mobileNumber,
        khasraNumber: asString(body.khasraNumber, '', 120),
        totalAreaHa: parseSwcNonNegativeNumber(body.totalAreaHa),
        swcWorkCategory,
        activityWork,
        typeOfWork: asString(body.typeOfWork, 'New', 40) || 'New',
        workStatus: asString(body.workStatus, 'Planned', 60) || 'Planned',
        workYear: asString(body.workYear, '', 40),
        workMonth: asString(body.workMonth, '', 40),
        workStartingDate,
        workEndDate,
        gpsCoordinates: asString(body.gpsCoordinates, '', 120),
        estimatedCost: parseSwcNonNegativeNumber(body.estimatedCost),
        totalActualExpenses: parseSwcNonNegativeNumber(body.totalActualExpenses),
        cashContribution,
        kindShramdanContribution,
        totalContribution,
        hasDimensions,
        numUnits,
        avgWidthM,
        avgHeightDepthM,
        avgLengthM,
        earthworkCum,
        saplingsSlipsCount,
        areaTreatedHa: parseSwcNonNegativeNumber(body.areaTreatedHa),
        beforeWorkPhoto: cleanPhoto(body.beforeWorkPhoto),
        beforeWorkPhotoGps: asString(body.beforeWorkPhotoGps, '', 120),
        beforeWorkPhotoCapturedAt: asString(body.beforeWorkPhotoCapturedAt, '', 60),
        duringWorkPhoto: cleanPhoto(body.duringWorkPhoto),
        duringWorkPhotoGps: asString(body.duringWorkPhotoGps, '', 120),
        duringWorkPhotoCapturedAt: asString(body.duringWorkPhotoCapturedAt, '', 60),
        afterWorkPhoto: cleanPhoto(body.afterWorkPhoto),
        afterWorkPhotoGps: asString(body.afterWorkPhotoGps, '', 120),
        afterWorkPhotoCapturedAt: asString(body.afterWorkPhotoCapturedAt, '', 60),
        remarks: asString(body.remarks, '', 1000),
      };
    }

    case 'cropCuttingLogs': {
      const avgDemo = asOptionalNumber(body.avgDemoProductivityKgHa);
      const avgCtrl = asOptionalNumber(body.avgControlProductivityKgHa);
      const gainRaw = asOptionalNumber(body.productivityGainPct);
      const productivityGainPct =
        gainRaw !== null
          ? Number(gainRaw.toFixed(2))
          : avgDemo !== null && avgCtrl !== null && avgCtrl > 0
            ? Number((((avgDemo - avgCtrl) / avgCtrl) * 100).toFixed(2))
            : null;
      return {
        village: asString(body.village, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        year: asString(body.year, '', 40),
        season: asString(body.season, '', 60),
        crop: asString(body.crop, '', 120),
        totalFarmerRows: Math.max(0, asInt(body.totalFarmerRows)),
        avgDemoProductivityKgHa: avgDemo !== null ? Number(avgDemo.toFixed(2)) : null,
        avgControlProductivityKgHa: avgCtrl !== null ? Number(avgCtrl.toFixed(2)) : null,
        productivityGainPct,
        observerName: asString(body.observerName, '', 160),
        cropCuttingData: sanitizeJsonObject(body.cropCuttingData, { rows: [] }),
      };
    }

    case 'landRecords': {
      const AREA_TOLERANCE_HA = 0.01;
      const numericFieldsToCheck: Array<[string, unknown]> = [
        ['Total Land Holding (ha)', body.totalLandHoldingHa],
        ['Cultivable Area (ha)', body.cultivableAreaHa],
        ['Net Sown Area (ha)', body.netSownAreaHa],
        ['Kharif Sown Area (ha)', body.kharifSownAreaHa],
        ['Rabi Sown Area (ha)', body.rabiSownAreaHa],
        ['Zayad Sown Area (ha)', body.zayadSownAreaHa],
        ['Horticulture / Plantation Area (ha)', body.horticulturePlantationAreaHa],
        ['Fodder / Pasture Area (ha)', body.fodderPastureAreaHa],
        ['Barren Land / Wasteland / Non-Agricultural Area (ha)', body.barrenWastelandNonAgriAreaHa],
        ['a. Bushes / Scrub Land (ha)', body.bushesScrubLandAreaHa],
        ['b. Stony Land (ha)', body.stonyLandAreaHa],
        ['Cultivable / Culturable Wasteland (ha)', body.cultivableWastelandAreaHa],
        ['Organic / Natural Farming Area (ha)', body.organicFarmingAreaHa],
      ];
      for (const [label, rawVal] of numericFieldsToCheck) {
        if (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '' && asNumber(rawVal) < 0) {
          throw new HttpStatusError(400, `Validation failed: ${label} must be >= 0.`);
        }
      }
      if (
        body.existingTreesCount !== undefined &&
        body.existingTreesCount !== null &&
        String(body.existingTreesCount).trim() !== ''
      ) {
        const treesNum = asNumber(body.existingTreesCount);
        if (treesNum < 0 || !Number.isInteger(treesNum)) {
          throw new HttpStatusError(
            400,
            'Validation failed: Number of Existing Fruit / Timber Trees must be a non-negative integer.'
          );
        }
      }

      const totalLandHoldingHa = Number(asNumber(body.totalLandHoldingHa).toFixed(4));
      const cultivableAreaHa = Number(asNumber(body.cultivableAreaHa).toFixed(4));
      const netSownAreaHa = Number(asNumber(body.netSownAreaHa).toFixed(4));
      const kharifSownAreaHa = Number(asNumber(body.kharifSownAreaHa).toFixed(4));
      const rabiSownAreaHa = Number(asNumber(body.rabiSownAreaHa).toFixed(4));
      const zayadSownAreaHa = Number(asNumber(body.zayadSownAreaHa).toFixed(4));
      const kharifFallowLandHa = Math.max(
        0,
        Number((cultivableAreaHa - kharifSownAreaHa).toFixed(4))
      );
      const rabiFallowLandHa = Math.max(
        0,
        Number((cultivableAreaHa - rabiSownAreaHa).toFixed(4))
      );
      const zayadFallowLandHa = Math.max(
        0,
        Number((cultivableAreaHa - zayadSownAreaHa).toFixed(4))
      );
      const horticulturePlantationAreaHa = Number(
        asNumber(body.horticulturePlantationAreaHa).toFixed(4)
      );
      const fodderPastureAreaHa = Number(asNumber(body.fodderPastureAreaHa).toFixed(4));
      const barrenWastelandNonAgriAreaHa = Number(
        asNumber(body.barrenWastelandNonAgriAreaHa).toFixed(4)
      );
      const bushesScrubLandAreaHa =
        barrenWastelandNonAgriAreaHa > 0
          ? Number(asNumber(body.bushesScrubLandAreaHa).toFixed(4))
          : 0;
      const stonyLandAreaHa =
        barrenWastelandNonAgriAreaHa > 0
          ? Number(asNumber(body.stonyLandAreaHa).toFixed(4))
          : 0;
      const cultivableWastelandAreaHa = Number(
        asNumber(body.cultivableWastelandAreaHa).toFixed(4)
      );
      const organicFarmingAreaHa = Number(asNumber(body.organicFarmingAreaHa).toFixed(4));

      if (cultivableAreaHa - totalLandHoldingHa > AREA_TOLERANCE_HA) {
        throw new HttpStatusError(
          400,
          `Validation failed: Cultivable Area (${cultivableAreaHa.toFixed(2)} ha) cannot exceed Total Land Holding (${totalLandHoldingHa.toFixed(2)} ha).`
        );
      }

      if (netSownAreaHa - cultivableAreaHa > AREA_TOLERANCE_HA) {
        throw new HttpStatusError(
          400,
          `Validation failed: Net Sown Area (${netSownAreaHa.toFixed(2)} ha) cannot exceed Cultivable Area (${cultivableAreaHa.toFixed(2)} ha).`
        );
      }

      if (organicFarmingAreaHa - cultivableAreaHa > AREA_TOLERANCE_HA) {
        throw new HttpStatusError(
          400,
          `Validation failed: Organic / Natural Farming Area (${organicFarmingAreaHa.toFixed(2)} ha) cannot exceed Cultivable Area (${cultivableAreaHa.toFixed(2)} ha).`
        );
      }

      const expectedTotalHoldingHa = Number(
        (
          netSownAreaHa +
          horticulturePlantationAreaHa +
          fodderPastureAreaHa +
          cultivableWastelandAreaHa +
          barrenWastelandNonAgriAreaHa
        ).toFixed(4)
      );
      if (Math.abs(totalLandHoldingHa - expectedTotalHoldingHa) > AREA_TOLERANCE_HA) {
        throw new HttpStatusError(
          400,
          `Validation failed: Total Land Holding (${totalLandHoldingHa.toFixed(2)} ha) must equal Net Sown (${netSownAreaHa.toFixed(2)}) + Horticulture (${horticulturePlantationAreaHa.toFixed(2)}) + Fodder (${fodderPastureAreaHa.toFixed(2)}) + Culturable Wasteland (${cultivableWastelandAreaHa.toFixed(2)}) + Barren / Wasteland / Non-Agri (${barrenWastelandNonAgriAreaHa.toFixed(2)}) = ${expectedTotalHoldingHa.toFixed(2)} ha.`
        );
      }

      if (kharifSownAreaHa - cultivableAreaHa > AREA_TOLERANCE_HA) {
        throw new HttpStatusError(
          400,
          `Validation failed: Kharif Sown Area (${kharifSownAreaHa.toFixed(2)} ha) cannot exceed Cultivable Area (${cultivableAreaHa.toFixed(2)} ha).`
        );
      }
      if (rabiSownAreaHa - cultivableAreaHa > AREA_TOLERANCE_HA) {
        throw new HttpStatusError(
          400,
          `Validation failed: Rabi Sown Area (${rabiSownAreaHa.toFixed(2)} ha) cannot exceed Cultivable Area (${cultivableAreaHa.toFixed(2)} ha).`
        );
      }
      if (zayadSownAreaHa - cultivableAreaHa > AREA_TOLERANCE_HA) {
        throw new HttpStatusError(
          400,
          `Validation failed: Zayad Sown Area (${zayadSownAreaHa.toFixed(2)} ha) cannot exceed Cultivable Area (${cultivableAreaHa.toFixed(2)} ha).`
        );
      }

      if (
        barrenWastelandNonAgriAreaHa > 0 &&
        bushesScrubLandAreaHa + stonyLandAreaHa - barrenWastelandNonAgriAreaHa > AREA_TOLERANCE_HA
      ) {
        throw new HttpStatusError(
          400,
          `Validation failed: Bushes / Scrub Land (${bushesScrubLandAreaHa.toFixed(2)}) + Stony Land (${stonyLandAreaHa.toFixed(2)}) cannot exceed Barren Land / Wasteland / Non-Agricultural Area (${barrenWastelandNonAgriAreaHa.toFixed(2)} ha).`
        );
      }

      const ownershipType = asString(body.ownershipType, 'Self-owned Land', 80) || 'Self-owned Land';
      const landType = asString(body.landType, 'Irrigated', 80) || 'Irrigated';
      let irrigationStatus =
        asString(body.irrigationStatus, 'Fully Irrigated', 80) || 'Fully Irrigated';
      if (landType.trim().toLowerCase() === 'unirrigated') {
        irrigationStatus = 'Unirrigated';
      } else if (
        landType.trim().toLowerCase() === 'irrigated' &&
        irrigationStatus.trim().toLowerCase() === 'unirrigated'
      ) {
        throw new HttpStatusError(
          400,
          'Validation failed: Irrigation Status cannot be "Unirrigated" when Land Type is "Irrigated".'
        );
      }
      const landSlope = asString(body.landSlope, 'Flat', 80) || 'Flat';
      const forestRevenueLandType =
        asString(body.forestRevenueLandType, 'Private Revenue Land', 80) || 'Private Revenue Land';

      const cleanGender = normalizeLinkedGender(asString(body.gender, '', 40));
      const cleanCategory = normalizeLinkedCategory(asString(body.category, '', 120));

      const normStatus = irrigationStatus.trim().toLowerCase();
      const isStatusUnirrigated = normStatus === 'unirrigated';
      const isStatusFullyOrPartially =
        normStatus === 'fully irrigated' || normStatus === 'partially irrigated';
      const irrigationSources = isStatusUnirrigated
        ? ['Rainfed']
        : sanitizeStringArray(body.irrigationSources);
      const microIrrigationSystems = isStatusUnirrigated
        ? ['None']
        : sanitizeStringArray(body.microIrrigationSystems);

      if (
        isStatusFullyOrPartially &&
        irrigationSources.some((item) => item.trim().toLowerCase() === 'rainfed')
      ) {
        throw new HttpStatusError(
          400,
          `Validation failed: Irrigation Source cannot include "Rainfed" when Irrigation Status is "${irrigationStatus}".`
        );
      }
      if (
        isStatusFullyOrPartially &&
        microIrrigationSystems.some((item) => item.trim().toLowerCase() === 'none')
      ) {
        throw new HttpStatusError(
          400,
          `Validation failed: Irrigation Method cannot include "None" when Irrigation Status is "${irrigationStatus}".`
        );
      }

      const rawSourceAreas =
        body.irrigationSourceAreas &&
        typeof body.irrigationSourceAreas === 'object' &&
        !Array.isArray(body.irrigationSourceAreas)
          ? (body.irrigationSourceAreas as Record<string, unknown>)
          : {};
      const irrigationSourceAreas: Record<string, number> = {};
      let totalSourceAreaHa = 0;
      for (const src of irrigationSources) {
        const val = Math.max(0, Number(asNumber(rawSourceAreas[src]).toFixed(4)));
        irrigationSourceAreas[src] = val;
        totalSourceAreaHa += val;
      }
      totalSourceAreaHa = Number(totalSourceAreaHa.toFixed(4));
      if (totalSourceAreaHa - netSownAreaHa > 1e-6) {
        throw new HttpStatusError(
          400,
          `Validation failed: Total Irrigation Source Area (${totalSourceAreaHa} ha) cannot exceed Net Sown Area (${netSownAreaHa} ha).`
        );
      }

      const rawMethodAreas =
        body.irrigationMethodAreas &&
        typeof body.irrigationMethodAreas === 'object' &&
        !Array.isArray(body.irrigationMethodAreas)
          ? (body.irrigationMethodAreas as Record<string, unknown>)
          : {};
      const irrigationMethodAreas: Record<string, number> = {};
      let totalMethodAreaHa = 0;
      for (const method of microIrrigationSystems) {
        const isNone = method.trim().toLowerCase() === 'none';
        const val = isNone
          ? 0
          : Math.max(0, Number(asNumber(rawMethodAreas[method]).toFixed(4)));
        irrigationMethodAreas[method] = val;
        totalMethodAreaHa += val;
      }
      totalMethodAreaHa = Number(totalMethodAreaHa.toFixed(4));
      if (totalMethodAreaHa - netSownAreaHa > 1e-6) {
        throw new HttpStatusError(
          400,
          `Validation failed: Total Irrigation Method Area (${totalMethodAreaHa} ha) cannot exceed Net Sown Area (${netSownAreaHa} ha).`
        );
      }

      const rawUniqueId = asString(body.uniqueId, '', 120);
      const rawFamilyUniqueId = asString(body.familyUniqueId, '', 120).toUpperCase();
      const familyUniqueId =
        rawFamilyUniqueId ||
        (rawUniqueId ? resolveBeneficiaryFamilyUniqueId({ uniqueId: rawUniqueId }) : '');

      return {
        village: asString(body.village, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        farmerName: asString(body.farmerName, '', 160),
        familyUniqueId,
        uniqueId: rawUniqueId,
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        gender: cleanGender,
        category: cleanCategory,
        ownershipType,
        khasraNumber: asString(body.khasraNumber, '', 120),
        landType,
        soilTypes: sanitizeStringArray(body.soilTypes),
        totalLandHoldingHa,
        cultivableAreaHa,
        netSownAreaHa,
        kharifSownAreaHa,
        kharifFallowLandHa,
        rabiSownAreaHa,
        rabiFallowLandHa,
        zayadSownAreaHa,
        zayadFallowLandHa,
        irrigationSources,
        irrigationSourceAreas,
        irrigationStatus,
        majorKharifCrops: sanitizeStringArray(body.majorKharifCrops),
        majorRabiCrops: sanitizeStringArray(body.majorRabiCrops),
        horticulturePlantationAreaHa,
        majorZayadiCrops: sanitizeStringArray(body.majorZayadiCrops),
        microIrrigationSystems,
        irrigationMethodAreas,
        landSlope,
        forestRevenueLandType,
        existingTreesCount: Math.max(0, asInt(body.existingTreesCount)),
        fodderPastureAreaHa,
        barrenWastelandNonAgriAreaHa,
        bushesScrubLandAreaHa,
        stonyLandAreaHa,
        cultivableWastelandAreaHa,
        organicFarmingAreaHa,
        gpsCoordinates: asString(body.gpsCoordinates, '', 120),
      };
    }

    case 'kharifCropSurveys': {
      const totalAreaHa = Math.max(0, Number(asNumber(body.totalAreaHa).toFixed(4)));
      const rawTotalAreaSownHa = Math.max(0, Number(asNumber(body.totalAreaSownHa).toFixed(4)));
      const otherUseTypes = sanitizeStringArray(body.otherUseTypes, 20, 80);
      const rawBreakdown =
        body.otherUseAreaBreakdown &&
        typeof body.otherUseAreaBreakdown === 'object' &&
        !Array.isArray(body.otherUseAreaBreakdown)
          ? (body.otherUseAreaBreakdown as Record<string, unknown>)
          : {};
      const otherUseAreaBreakdown: Record<string, number> = {};
      let sumOtherUse = 0;
      for (const useType of otherUseTypes) {
        const val = Math.max(0, Number(asNumber(rawBreakdown[useType]).toFixed(4)));
        otherUseAreaBreakdown[useType] = val;
        sumOtherUse += val;
      }
      const totalAreaInOtherUseHa = Number(sumOtherUse.toFixed(4));

      const rawCropEntries = Array.isArray(body.cropEntries) ? body.cropEntries : [];
      const sanitizedEntries: Array<{
        cropName: string;
        otherCropName?: string;
        areaHa?: number;
      }> = [];
      for (const item of rawCropEntries.slice(0, 25)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const cropName = asString(obj.cropName, '', 120);
        if (!cropName) continue;
        const otherCropName =
          cropName === 'Other' ? asString(obj.otherCropName, '', 120) : '';
        const hasAreaVal =
          obj.areaHa !== undefined && obj.areaHa !== null && String(obj.areaHa).trim() !== '';
        const parsedAreaHa = hasAreaVal
          ? Math.max(0, Number(asNumber(obj.areaHa).toFixed(4)))
          : undefined;
        const entry: { cropName: string; otherCropName?: string; areaHa?: number } = {
          cropName,
        };
        if (otherCropName) entry.otherCropName = otherCropName;
        if (cropName.toLowerCase() === 'fallow') {
          entry.areaHa = 0;
        } else if (parsedAreaHa !== undefined) {
          entry.areaHa = parsedAreaHa;
        }
        sanitizedEntries.push(entry);
      }

      const rawNumCrops = Math.min(25, Math.max(0, asInt(body.numberOfCropsSown)));
      const hasFallowCrop = sanitizedEntries.some(
        (c) => c.cropName.toLowerCase() === 'fallow'
      );

      if ((rawNumCrops === 0 || hasFallowCrop) && rawTotalAreaSownHa > 1e-6) {
        throw new HttpStatusError(
          400,
          'Validation failed: When Number of Crops Sown is 0 or crop is Fallow, Kharif Cropped Area (Total Area Sown) must be 0 ha.'
        );
      }

      const totalAreaSownHa =
        rawNumCrops === 0 || hasFallowCrop ? 0 : rawTotalAreaSownHa;

      if (totalAreaSownHa === 0) {
        const nonFallowExists = sanitizedEntries.some(
          (c) => c.cropName.toLowerCase() !== 'fallow'
        );
        if (nonFallowExists) {
          throw new HttpStatusError(
            400,
            'Validation failed: When Total Area Sown is 0 ha, Number of Crops Sown must be 0 or crop must be limited to Fallow.'
          );
        }
      } else {
        if (rawNumCrops < 1) {
          throw new HttpStatusError(
            400,
            'Validation failed: Number of Crops Sown must be at least 1 when Total Area Sown is greater than 0 ha.'
          );
        }
        if (sanitizedEntries.length < rawNumCrops) {
          throw new HttpStatusError(
            400,
            `Validation failed: Please select all ${rawNumCrops} crop name(s) corresponding to Number of Crops Sown.`
          );
        }
      }

      if (totalAreaHa > 0 && totalAreaSownHa - totalAreaHa > 1e-6) {
        throw new HttpStatusError(
          400,
          'Validation failed: Total Area Sown cannot exceed Total Area (ha).'
        );
      }
      if (
        totalAreaHa > 0 &&
        totalAreaSownHa + totalAreaInOtherUseHa - totalAreaHa > 1e-6
      ) {
        throw new HttpStatusError(
          400,
          'Validation failed: Total Area Sown + Total Area in Other Use cannot exceed Total Area (ha).'
        );
      }

      const fallowAreaHa = Math.max(
        0,
        Number((totalAreaHa - (totalAreaSownHa + totalAreaInOtherUseHa)).toFixed(4))
      );

      const finalCropEntries =
        totalAreaSownHa === 0 && rawNumCrops === 0
          ? []
          : sanitizedEntries
              .slice(0, Math.max(rawNumCrops, hasFallowCrop ? 1 : 0))
              .map((c) =>
                totalAreaSownHa === 0 || c.cropName.toLowerCase() === 'fallow'
                  ? { ...c, areaHa: 0 }
                  : c
              );

      const sumCropAreasHa = Number(
        finalCropEntries
          .reduce((acc, c) => acc + (typeof c.areaHa === 'number' ? c.areaHa : 0), 0)
          .toFixed(4)
      );
      if (totalAreaSownHa > 0 && sumCropAreasHa - totalAreaSownHa > 1e-6) {
        throw new HttpStatusError(
          400,
          `Validation failed: Sum of crop-wise areas (${sumCropAreasHa.toFixed(2)} ha) cannot exceed Total Area Sown (${totalAreaSownHa.toFixed(2)} ha).`
        );
      }

      const cropNamesSummary =
        finalCropEntries.length > 0
          ? finalCropEntries
              .map((c) => {
                const baseLabel =
                  c.cropName === 'Other' && c.otherCropName
                    ? `Other (${c.otherCropName})`
                    : c.cropName;
                if (typeof c.areaHa === 'number' && c.areaHa > 0) {
                  return `${baseLabel} (${c.areaHa.toFixed(2)} ha)`;
                }
                return baseLabel;
              })
              .join(', ')
          : 'Fallow';

      const totalProductionQuintal = Math.max(
        0,
        Number(asNumber(body.totalProductionQuintal).toFixed(3))
      );
      const grossValueOfProduce = Math.max(
        0,
        Number(asNumber(body.grossValueOfProduce).toFixed(2))
      );
      const costOfCultivation = Math.max(
        0,
        Number(asNumber(body.costOfCultivation).toFixed(2))
      );
      const netIncome = Number((grossValueOfProduce - costOfCultivation).toFixed(2));

      const cleanGender = normalizeLinkedGender(asString(body.gender, '', 40));
      const cleanCategory = normalizeLinkedCategory(asString(body.category, '', 120));

      return {
        village: asString(body.village, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        farmerName: asString(body.farmerName, '', 160),
        gender: cleanGender,
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        category: cleanCategory,
        aadhaarNo: asString(body.aadhaarNo, '', 40),
        mobileNo: asString(body.mobileNo, '', 40),
        surveySeason: 'Kharif',
        surveyYear: asString(body.surveyYear, '', 40),
        landRecordId: asString(body.landRecordId, '', 120),
        landOwnership: asString(body.landOwnership, '', 120),
        khasraNumber: asString(body.khasraNumber, '', 120),
        soilType: asString(body.soilType, '', 240),
        totalAreaHa,
        totalAreaSownHa,
        otherUseTypes,
        otherUseAreaBreakdown,
        totalAreaInOtherUseHa,
        fallowAreaHa,
        numberOfCropsSown: totalAreaSownHa === 0 && !hasFallowCrop ? 0 : rawNumCrops,
        cropEntries: finalCropEntries,
        cropNamesSummary,
        totalProductionQuintal,
        grossValueOfProduce,
        costOfCultivation,
        netIncome,
      };
    }

    case 'rabiCropSurveys': {
      const cleanOrg = asString(body.organizationId, '', 128) || asString(body.organizationName, '', 200);
      const cleanProj = asString(body.projectId, '', 128) || asString(body.projectName, '', 200);
      const cleanState = asString(body.stateName, '', 120);
      const cleanDistrict = asString(body.districtName, '', 120);
      const cleanBlock = asString(body.blockName, '', 120);
      const cleanVillage = asString(body.village ?? body.villageName, '', 120);
      if (!cleanOrg || !cleanProj || !cleanState || !cleanDistrict || !cleanBlock || !cleanVillage) {
        throw new HttpStatusError(
          400,
          'Validation failed: Organizations, Projects & Geographic Hierarchy (Organization, Project, State, District, Block, and Village) are compulsory for Rabi Crop & Area Survey.'
        );
      }

      const totalAreaHa = Math.max(0, Number(asNumber(body.totalAreaHa).toFixed(4)));
      const rawTotalAreaSownHa = Math.max(0, Number(asNumber(body.totalAreaSownHa).toFixed(4)));
      const otherUseTypes = sanitizeStringArray(body.otherUseTypes, 20, 80);
      const rawBreakdown =
        body.otherUseAreaBreakdown &&
        typeof body.otherUseAreaBreakdown === 'object' &&
        !Array.isArray(body.otherUseAreaBreakdown)
          ? (body.otherUseAreaBreakdown as Record<string, unknown>)
          : {};
      const otherUseAreaBreakdown: Record<string, number> = {};
      let sumOtherUse = 0;
      for (const useType of otherUseTypes) {
        const val = Math.max(0, Number(asNumber(rawBreakdown[useType]).toFixed(4)));
        otherUseAreaBreakdown[useType] = val;
        sumOtherUse += val;
      }
      const totalAreaInOtherUseHa = Number(sumOtherUse.toFixed(4));

      const rawCropEntries = Array.isArray(body.cropEntries) ? body.cropEntries : [];
      const sanitizedEntries: Array<{
        cropName: string;
        otherCropName?: string;
        areaHa?: number;
      }> = [];
      const seenCropKeys = new Set<string>();
      for (const item of rawCropEntries.slice(0, 25)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const cropName = asString(obj.cropName, '', 120);
        if (!cropName) continue;
        const otherCropName =
          cropName === 'Other' ? asString(obj.otherCropName, '', 120) : '';
        const normalizedCropKey = cropName.trim().toLowerCase();
        if (seenCropKeys.has(normalizedCropKey)) {
          const displayLabel =
            cropName === 'Other' && otherCropName ? `Other (${otherCropName})` : cropName;
          throw new HttpStatusError(
            400,
            `Validation failed: Duplicate crop "${displayLabel}" is not allowed. The same crop cannot be selected more than once.`
          );
        }
        seenCropKeys.add(normalizedCropKey);
        const areaHa =
          normalizedCropKey === 'fallow'
            ? 0
            : Math.max(0, Number(asNumber(obj.areaHa).toFixed(4)));
        const entry: { cropName: string; otherCropName?: string; areaHa?: number } = {
          cropName,
        };
        if (otherCropName) entry.otherCropName = otherCropName;
        if (areaHa > 0) entry.areaHa = areaHa;
        sanitizedEntries.push(entry);
      }

      const rawNumCrops = Math.min(25, Math.max(0, asInt(body.numberOfCropsSown)));
      const hasFallowCrop = sanitizedEntries.some(
        (c) => c.cropName.toLowerCase() === 'fallow'
      );
      const isZeroOrFallow = rawNumCrops === 0 || hasFallowCrop;

      if (isZeroOrFallow && rawTotalAreaSownHa > 1e-6) {
        throw new HttpStatusError(
          400,
          'Validation failed: When Number of Crops Sown is 0 or Crop Name is Fallow, Total Area Sown must be 0 ha.'
        );
      }

      const totalAreaSownHa = isZeroOrFallow ? 0 : rawTotalAreaSownHa;

      if (totalAreaSownHa === 0) {
        const nonFallowExists = sanitizedEntries.some(
          (c) => c.cropName.toLowerCase() !== 'fallow'
        );
        if (nonFallowExists) {
          throw new HttpStatusError(
            400,
            'Validation failed: When Total Area Sown is 0 ha, Number of Crops Sown must be 0 or Crop Name must be Fallow.'
          );
        }
      } else {
        if (rawNumCrops < 1) {
          throw new HttpStatusError(
            400,
            'Validation failed: Number of Crops Sown must be at least 1 when Total Area Sown is greater than 0 ha.'
          );
        }
        if (sanitizedEntries.length < rawNumCrops) {
          throw new HttpStatusError(
            400,
            `Validation failed: Please select all ${rawNumCrops} crop name(s) corresponding to Number of Crops Sown.`
          );
        }
      }

      if (totalAreaHa > 0 && totalAreaSownHa - totalAreaHa > 1e-6) {
        throw new HttpStatusError(
          400,
          'Validation failed: Total Area Sown cannot exceed Total Area (ha).'
        );
      }
      if (
        totalAreaHa > 0 &&
        totalAreaSownHa + totalAreaInOtherUseHa - totalAreaHa > 1e-6
      ) {
        throw new HttpStatusError(
          400,
          'Validation failed: Total Area Sown + Total Area in Other Use cannot exceed Total Area (ha).'
        );
      }

      const fallowAreaHa = Math.max(
        0,
        Number((totalAreaHa - (totalAreaSownHa + totalAreaInOtherUseHa)).toFixed(4))
      );

      const finalCropEntries =
        totalAreaSownHa === 0 && rawNumCrops === 0
          ? []
          : sanitizedEntries
              .slice(0, Math.max(rawNumCrops, hasFallowCrop ? 1 : 0))
              .map((c) => {
                if (totalAreaSownHa === 0 || c.cropName.toLowerCase() === 'fallow') {
                  return c.otherCropName
                    ? { cropName: c.cropName, otherCropName: c.otherCropName, areaHa: 0 }
                    : { cropName: c.cropName, areaHa: 0 };
                }
                return c;
              });

      const sumCropAreasHa = Number(
        finalCropEntries.reduce((acc, c) => acc + (c.areaHa ?? 0), 0).toFixed(4)
      );
      if (totalAreaSownHa > 0 && sumCropAreasHa - totalAreaSownHa > 1e-6) {
        throw new HttpStatusError(
          400,
          `Validation failed: Sum of crop-wise areas (${sumCropAreasHa.toFixed(2)} ha) cannot exceed Total Area Sown (${totalAreaSownHa.toFixed(2)} ha).`
        );
      }

      const cropNamesSummary =
        finalCropEntries.length > 0
          ? finalCropEntries
              .map((c) => {
                const label =
                  c.cropName === 'Other' && c.otherCropName
                    ? `Other (${c.otherCropName})`
                    : c.cropName;
                return c.areaHa && c.areaHa > 0
                  ? `${label} (${c.areaHa.toFixed(2)} ha)`
                  : label;
              })
              .join(', ')
          : 'Fallow';

      // Irrigation System, Sources, Types & Source-Wise Reconciliation
      const allowedIrrigationSystems = new Set([
        'Individual',
        'Collective',
        'Unirrigated (Rainfed)',
      ]);
      const rawIrrigationSystem = asString(body.irrigationSystem, '', 60);
      const irrigationSystem = allowedIrrigationSystems.has(rawIrrigationSystem)
        ? rawIrrigationSystem
        : isZeroOrFallow
          ? 'Unirrigated (Rainfed)'
          : '';

      if (totalAreaSownHa > 0 && !irrigationSystem) {
        throw new HttpStatusError(
          400,
          'Validation failed: Please select Irrigation System / Arrangement.'
        );
      }

      const isRainfed = irrigationSystem === 'Unirrigated (Rainfed)';
      const rawSources = isRainfed ? [] : sanitizeStringArray(body.irrigationSources, 12, 60);
      const hasNoneSource = rawSources.some((s) => s.toLowerCase() === 'none');
      const irrigationSources = isRainfed
        ? []
        : hasNoneSource
          ? ['None']
          : rawSources;

      const isIrrigationLockedZero = isZeroOrFallow || isRainfed || hasNoneSource;
      const sourceSet = new Set(irrigationSources.map((s) => s.toLowerCase()));

      const irrigatedSprinklerHa = isIrrigationLockedZero
        ? 0
        : Math.max(0, Number(asNumber(body.irrigatedSprinklerHa).toFixed(4)));
      const irrigatedDripHa = isIrrigationLockedZero
        ? 0
        : Math.max(0, Number(asNumber(body.irrigatedDripHa).toFixed(4)));
      const irrigatedRaingunHa = isIrrigationLockedZero
        ? 0
        : Math.max(0, Number(asNumber(body.irrigatedRaingunHa).toFixed(4)));
      const irrigatedSurfaceFloodHa = isIrrigationLockedZero
        ? 0
        : Math.max(0, Number(asNumber(body.irrigatedSurfaceFloodHa).toFixed(4)));
      const totalIrrigatedAreaHa = Number(
        (
          irrigatedSprinklerHa +
          irrigatedDripHa +
          irrigatedRaingunHa +
          irrigatedSurfaceFloodHa
        ).toFixed(4)
      );

      if (totalIrrigatedAreaHa - totalAreaSownHa > 1e-4) {
        throw new HttpStatusError(
          400,
          `Validation failed: Total Irrigated Area (${totalIrrigatedAreaHa.toFixed(2)} ha) cannot exceed Total Area Sown (${totalAreaSownHa.toFixed(2)} ha).`
        );
      }

      const sourceDugWellHa =
        isIrrigationLockedZero || !sourceSet.has('dug well')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceDugWellHa).toFixed(4)));
      const sourceTubewellHa =
        isIrrigationLockedZero || !sourceSet.has('tubewell')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceTubewellHa).toFixed(4)));
      const sourceRiverHa =
        isIrrigationLockedZero || !sourceSet.has('river')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceRiverHa).toFixed(4)));
      const sourceFarmPondHa =
        isIrrigationLockedZero || !sourceSet.has('farm pond')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceFarmPondHa).toFixed(4)));
      const sourceCheckDamHa =
        isIrrigationLockedZero || !sourceSet.has('check dam')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceCheckDamHa).toFixed(4)));
      const sourceEarthenCheckDamHa =
        isIrrigationLockedZero || !sourceSet.has('earthen check dam')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceEarthenCheckDamHa).toFixed(4)));
      const sourceOtherStructureHa =
        isIrrigationLockedZero || !sourceSet.has('other')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceOtherStructureHa).toFixed(4)));

      const sourceWiseTotalIrrigatedAreaHa = Number(
        (
          sourceDugWellHa +
          sourceTubewellHa +
          sourceRiverHa +
          sourceFarmPondHa +
          sourceCheckDamHa +
          sourceEarthenCheckDamHa +
          sourceOtherStructureHa
        ).toFixed(4)
      );

      if (Math.abs(sourceWiseTotalIrrigatedAreaHa - totalIrrigatedAreaHa) > 1e-3) {
        throw new HttpStatusError(
          400,
          `Validation failed: Source-Wise Rabi Irrigated Area (${sourceWiseTotalIrrigatedAreaHa.toFixed(2)} ha) must equal Total Irrigated Area by Irrigation Type (${totalIrrigatedAreaHa.toFixed(2)} ha).`
        );
      }

      const otherIrrigationSourceName =
        !isIrrigationLockedZero && (sourceSet.has('other') || sourceOtherStructureHa > 0)
          ? asString(body.otherIrrigationSourceName, '', 160)
          : '';
      if (
        !isIrrigationLockedZero &&
        (sourceSet.has('other') || sourceOtherStructureHa > 0) &&
        !otherIrrigationSourceName
      ) {
        throw new HttpStatusError(
          400,
          'Validation failed: Please enter Other Source / Structure Name when "Other" irrigation source is selected.'
        );
      }

      const irrigationSupportedBy = isIrrigationLockedZero
        ? ''
        : asString(body.irrigationSupportedBy, '', 120);

      const totalProductionQuintal = isZeroOrFallow
        ? 0
        : Math.max(0, Number(asNumber(body.totalProductionQuintal).toFixed(3)));
      const grossValueOfProduce = Math.max(
        0,
        Number(asNumber(body.grossValueOfProduce).toFixed(2))
      );
      const costOfCultivation = Math.max(
        0,
        Number(asNumber(body.costOfCultivation).toFixed(2))
      );
      const netIncome = Number((grossValueOfProduce - costOfCultivation).toFixed(2));

      const cleanGender = normalizeLinkedGender(asString(body.gender, '', 40));
      const cleanCategory = normalizeLinkedCategory(asString(body.category, '', 120));

      return {
        village: cleanVillage,
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster ?? body.clusterName, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        farmerName: asString(body.farmerName, '', 160),
        gender: cleanGender,
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        category: cleanCategory,
        aadhaarNo: asString(body.aadhaarNo, '', 40),
        mobileNo: asString(body.mobileNo, '', 40),
        surveySeason: 'Rabi',
        surveyYear: asString(body.surveyYear, '', 40),
        landRecordId: asString(body.landRecordId, '', 120),
        landOwnership: asString(body.landOwnership, '', 120),
        khasraNumber: asString(body.khasraNumber, '', 120),
        soilType: asString(body.soilType, '', 240),
        totalAreaHa,
        totalAreaSownHa,
        otherUseTypes,
        otherUseAreaBreakdown,
        totalAreaInOtherUseHa,
        fallowAreaHa,
        numberOfCropsSown: totalAreaSownHa === 0 && !hasFallowCrop ? 0 : rawNumCrops,
        cropEntries: finalCropEntries,
        cropNamesSummary,
        irrigationSystem,
        irrigationSources,
        otherIrrigationSourceName,
        irrigatedSprinklerHa,
        irrigatedDripHa,
        irrigatedRaingunHa,
        irrigatedSurfaceFloodHa,
        totalIrrigatedAreaHa,
        sourceDugWellHa,
        sourceTubewellHa,
        sourceRiverHa,
        sourceFarmPondHa,
        sourceCheckDamHa,
        sourceEarthenCheckDamHa,
        sourceOtherStructureHa,
        sourceWiseTotalIrrigatedAreaHa,
        irrigationSupportedBy,
        totalProductionQuintal,
        grossValueOfProduce,
        costOfCultivation,
        netIncome,
      };
    }

    case 'zaidCropSurveys': {
      const cleanOrg = asString(body.organizationId, '', 128) || asString(body.organizationName, '', 200);
      const cleanProj = asString(body.projectId, '', 128) || asString(body.projectName, '', 200);
      const cleanState = asString(body.stateName, '', 120);
      const cleanDistrict = asString(body.districtName, '', 120);
      const cleanBlock = asString(body.blockName, '', 120);
      const cleanVillage = asString(body.village ?? body.villageName, '', 120);
      if (!cleanOrg || !cleanProj || !cleanState || !cleanDistrict || !cleanBlock || !cleanVillage) {
        throw new HttpStatusError(
          400,
          'Validation failed: Organizations, Projects & Geographic Hierarchy (Organization, Project, State, District, Block, and Village) are compulsory for Zaid Crop & Area Survey.'
        );
      }

      const totalAreaHa = Math.max(0, Number(asNumber(body.totalAreaHa).toFixed(4)));
      const rawTotalAreaSownHa = Math.max(0, Number(asNumber(body.totalAreaSownHa).toFixed(4)));
      const otherUseTypes = sanitizeStringArray(body.otherUseTypes, 20, 80);
      const rawBreakdown =
        body.otherUseAreaBreakdown &&
        typeof body.otherUseAreaBreakdown === 'object' &&
        !Array.isArray(body.otherUseAreaBreakdown)
          ? (body.otherUseAreaBreakdown as Record<string, unknown>)
          : {};
      const otherUseAreaBreakdown: Record<string, number> = {};
      let sumOtherUse = 0;
      for (const useType of otherUseTypes) {
        const val = Math.max(0, Number(asNumber(rawBreakdown[useType]).toFixed(4)));
        otherUseAreaBreakdown[useType] = val;
        sumOtherUse += val;
      }
      const totalAreaInOtherUseHa = Number(sumOtherUse.toFixed(4));

      const rawCropEntries = Array.isArray(body.cropEntries) ? body.cropEntries : [];
      const sanitizedEntries: Array<{
        cropName: string;
        otherCropName?: string;
        areaHa?: number;
      }> = [];
      const seenCropKeys = new Set<string>();
      for (const item of rawCropEntries.slice(0, 25)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const cropName = asString(obj.cropName, '', 120);
        if (!cropName) continue;
        const otherCropName =
          cropName === 'Other' ? asString(obj.otherCropName, '', 120) : '';
        const normalizedCropKey = cropName.trim().toLowerCase();
        if (seenCropKeys.has(normalizedCropKey)) {
          const displayLabel =
            cropName === 'Other' && otherCropName ? `Other (${otherCropName})` : cropName;
          throw new HttpStatusError(
            400,
            `Validation failed: Duplicate crop "${displayLabel}" is not allowed. The same crop cannot be selected more than once.`
          );
        }
        seenCropKeys.add(normalizedCropKey);
        const areaHa =
          normalizedCropKey === 'fallow'
            ? 0
            : Math.max(0, Number(asNumber(obj.areaHa).toFixed(4)));
        const entry: { cropName: string; otherCropName?: string; areaHa?: number } = {
          cropName,
        };
        if (otherCropName) entry.otherCropName = otherCropName;
        if (areaHa > 0) entry.areaHa = areaHa;
        sanitizedEntries.push(entry);
      }

      const rawNumCrops = Math.min(25, Math.max(0, asInt(body.numberOfCropsSown)));
      const hasFallowCrop = sanitizedEntries.some(
        (c) => c.cropName.toLowerCase() === 'fallow'
      );
      const isZeroOrFallow = rawNumCrops === 0 || hasFallowCrop;

      if (isZeroOrFallow && rawTotalAreaSownHa > 1e-6) {
        throw new HttpStatusError(
          400,
          'Validation failed: When Number of Crops Sown is 0 or Crop Name is Fallow, Total Area Sown must be 0 ha.'
        );
      }

      const totalAreaSownHa = isZeroOrFallow ? 0 : rawTotalAreaSownHa;

      if (totalAreaSownHa === 0) {
        const nonFallowExists = sanitizedEntries.some(
          (c) => c.cropName.toLowerCase() !== 'fallow'
        );
        if (nonFallowExists) {
          throw new HttpStatusError(
            400,
            'Validation failed: When Total Area Sown is 0 ha, Number of Crops Sown must be 0 or Crop Name must be Fallow.'
          );
        }
      } else {
        if (rawNumCrops < 1) {
          throw new HttpStatusError(
            400,
            'Validation failed: Number of Crops Sown must be at least 1 when Total Area Sown is greater than 0 ha.'
          );
        }
        if (sanitizedEntries.length < rawNumCrops) {
          throw new HttpStatusError(
            400,
            `Validation failed: Please select all ${rawNumCrops} crop name(s) corresponding to Number of Crops Sown.`
          );
        }
      }

      if (totalAreaHa > 0 && totalAreaSownHa - totalAreaHa > 1e-6) {
        throw new HttpStatusError(
          400,
          'Validation failed: Total Area Sown cannot exceed Total Area (ha).'
        );
      }
      if (
        totalAreaHa > 0 &&
        totalAreaSownHa + totalAreaInOtherUseHa - totalAreaHa > 1e-6
      ) {
        throw new HttpStatusError(
          400,
          'Validation failed: Total Area Sown + Total Area in Other Use cannot exceed Total Area (ha).'
        );
      }

      const fallowAreaHa = Math.max(
        0,
        Number((totalAreaHa - (totalAreaSownHa + totalAreaInOtherUseHa)).toFixed(4))
      );

      const finalCropEntries =
        totalAreaSownHa === 0 && rawNumCrops === 0
          ? []
          : sanitizedEntries
              .slice(0, Math.max(rawNumCrops, hasFallowCrop ? 1 : 0))
              .map((c) => {
                if (totalAreaSownHa === 0 || c.cropName.toLowerCase() === 'fallow') {
                  return c.otherCropName
                    ? { cropName: c.cropName, otherCropName: c.otherCropName, areaHa: 0 }
                    : { cropName: c.cropName, areaHa: 0 };
                }
                return c;
              });

      const sumCropAreasHa = Number(
        finalCropEntries.reduce((acc, c) => acc + (c.areaHa ?? 0), 0).toFixed(4)
      );
      if (totalAreaSownHa > 0 && sumCropAreasHa - totalAreaSownHa > 1e-6) {
        throw new HttpStatusError(
          400,
          `Validation failed: Sum of crop-wise areas (${sumCropAreasHa.toFixed(2)} ha) cannot exceed Total Area Sown (${totalAreaSownHa.toFixed(2)} ha).`
        );
      }

      const cropNamesSummary =
        finalCropEntries.length > 0
          ? finalCropEntries
              .map((c) => {
                const label =
                  c.cropName === 'Other' && c.otherCropName
                    ? `Other (${c.otherCropName})`
                    : c.cropName;
                return c.areaHa && c.areaHa > 0
                  ? `${label} (${c.areaHa.toFixed(2)} ha)`
                  : label;
              })
              .join(', ')
          : 'Fallow';

      // Irrigation System, Sources, Types & Source-Wise Reconciliation
      const allowedIrrigationSystems = new Set([
        'Individual',
        'Collective',
        'Unirrigated (Rainfed)',
      ]);
      const rawIrrigationSystem = asString(body.irrigationSystem, '', 60);
      const irrigationSystem = allowedIrrigationSystems.has(rawIrrigationSystem)
        ? rawIrrigationSystem
        : isZeroOrFallow
          ? 'Unirrigated (Rainfed)'
          : '';

      if (totalAreaSownHa > 0 && !irrigationSystem) {
        throw new HttpStatusError(
          400,
          'Validation failed: Please select Irrigation System / Arrangement.'
        );
      }

      const isRainfed = irrigationSystem === 'Unirrigated (Rainfed)';
      const rawSources = isRainfed ? [] : sanitizeStringArray(body.irrigationSources, 12, 60);
      const hasNoneSource = rawSources.some((s) => s.toLowerCase() === 'none');
      const irrigationSources = isRainfed
        ? []
        : hasNoneSource
          ? ['None']
          : rawSources;

      const isIrrigationLockedZero = isZeroOrFallow || isRainfed || hasNoneSource;
      const sourceSet = new Set(irrigationSources.map((s) => s.toLowerCase()));

      const irrigatedSprinklerHa = isIrrigationLockedZero
        ? 0
        : Math.max(0, Number(asNumber(body.irrigatedSprinklerHa).toFixed(4)));
      const irrigatedDripHa = isIrrigationLockedZero
        ? 0
        : Math.max(0, Number(asNumber(body.irrigatedDripHa).toFixed(4)));
      const irrigatedRaingunHa = isIrrigationLockedZero
        ? 0
        : Math.max(0, Number(asNumber(body.irrigatedRaingunHa).toFixed(4)));
      const irrigatedSurfaceFloodHa = isIrrigationLockedZero
        ? 0
        : Math.max(0, Number(asNumber(body.irrigatedSurfaceFloodHa).toFixed(4)));
      const totalIrrigatedAreaHa = Number(
        (
          irrigatedSprinklerHa +
          irrigatedDripHa +
          irrigatedRaingunHa +
          irrigatedSurfaceFloodHa
        ).toFixed(4)
      );

      if (totalIrrigatedAreaHa - totalAreaSownHa > 1e-4) {
        throw new HttpStatusError(
          400,
          `Validation failed: Total Irrigated Area (${totalIrrigatedAreaHa.toFixed(2)} ha) cannot exceed Total Area Sown (${totalAreaSownHa.toFixed(2)} ha).`
        );
      }

      const sourceDugWellHa =
        isIrrigationLockedZero || !sourceSet.has('dug well')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceDugWellHa).toFixed(4)));
      const sourceTubewellHa =
        isIrrigationLockedZero || !sourceSet.has('tubewell')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceTubewellHa).toFixed(4)));
      const sourceRiverHa =
        isIrrigationLockedZero || !sourceSet.has('river')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceRiverHa).toFixed(4)));
      const sourceFarmPondHa =
        isIrrigationLockedZero || !sourceSet.has('farm pond')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceFarmPondHa).toFixed(4)));
      const sourceCheckDamHa =
        isIrrigationLockedZero || !sourceSet.has('check dam')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceCheckDamHa).toFixed(4)));
      const sourceEarthenCheckDamHa =
        isIrrigationLockedZero || !sourceSet.has('earthen check dam')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceEarthenCheckDamHa).toFixed(4)));
      const sourceOtherStructureHa =
        isIrrigationLockedZero || !sourceSet.has('other')
          ? 0
          : Math.max(0, Number(asNumber(body.sourceOtherStructureHa).toFixed(4)));

      const sourceWiseTotalIrrigatedAreaHa = Number(
        (
          sourceDugWellHa +
          sourceTubewellHa +
          sourceRiverHa +
          sourceFarmPondHa +
          sourceCheckDamHa +
          sourceEarthenCheckDamHa +
          sourceOtherStructureHa
        ).toFixed(4)
      );

      if (Math.abs(sourceWiseTotalIrrigatedAreaHa - totalIrrigatedAreaHa) > 1e-3) {
        throw new HttpStatusError(
          400,
          `Validation failed: Source-Wise Zaid Irrigated Area (${sourceWiseTotalIrrigatedAreaHa.toFixed(2)} ha) must equal Total Irrigated Area by Irrigation Type (${totalIrrigatedAreaHa.toFixed(2)} ha).`
        );
      }

      const otherIrrigationSourceName =
        !isIrrigationLockedZero && (sourceSet.has('other') || sourceOtherStructureHa > 0)
          ? asString(body.otherIrrigationSourceName, '', 160)
          : '';
      if (
        !isIrrigationLockedZero &&
        (sourceSet.has('other') || sourceOtherStructureHa > 0) &&
        !otherIrrigationSourceName
      ) {
        throw new HttpStatusError(
          400,
          'Validation failed: Please enter Other Source / Structure Name when "Other" irrigation source is selected.'
        );
      }

      const irrigationSupportedBy = isIrrigationLockedZero
        ? ''
        : asString(body.irrigationSupportedBy, '', 120);

      const totalProductionQuintal = isZeroOrFallow
        ? 0
        : Math.max(0, Number(asNumber(body.totalProductionQuintal).toFixed(3)));
      const grossValueOfProduce = Math.max(
        0,
        Number(asNumber(body.grossValueOfProduce).toFixed(2))
      );
      const costOfCultivation = Math.max(
        0,
        Number(asNumber(body.costOfCultivation).toFixed(2))
      );
      const netIncome = Number((grossValueOfProduce - costOfCultivation).toFixed(2));

      const cleanGender = normalizeLinkedGender(asString(body.gender, '', 40));
      const cleanCategory = normalizeLinkedCategory(asString(body.category, '', 120));

      return {
        village: cleanVillage,
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        cluster: asString(body.cluster ?? body.clusterName, '', 120),
        uniqueId: asString(body.uniqueId, '', 120),
        farmerName: asString(body.farmerName, '', 160),
        gender: cleanGender,
        fatherHusbandName: asString(body.fatherHusbandName, '', 160),
        category: cleanCategory,
        aadhaarNo: asString(body.aadhaarNo, '', 40),
        mobileNo: asString(body.mobileNo, '', 40),
        surveySeason: 'Zaid',
        surveyYear: asString(body.surveyYear, '', 40),
        landRecordId: asString(body.landRecordId, '', 120),
        landOwnership: asString(body.landOwnership, '', 120),
        khasraNumber: asString(body.khasraNumber, '', 120),
        soilType: asString(body.soilType, '', 240),
        totalAreaHa,
        totalAreaSownHa,
        otherUseTypes,
        otherUseAreaBreakdown,
        totalAreaInOtherUseHa,
        fallowAreaHa,
        numberOfCropsSown: totalAreaSownHa === 0 && !hasFallowCrop ? 0 : rawNumCrops,
        cropEntries: finalCropEntries,
        cropNamesSummary,
        irrigationSystem,
        irrigationSources,
        otherIrrigationSourceName,
        irrigatedSprinklerHa,
        irrigatedDripHa,
        irrigatedRaingunHa,
        irrigatedSurfaceFloodHa,
        totalIrrigatedAreaHa,
        sourceDugWellHa,
        sourceTubewellHa,
        sourceRiverHa,
        sourceFarmPondHa,
        sourceCheckDamHa,
        sourceEarthenCheckDamHa,
        sourceOtherStructureHa,
        sourceWiseTotalIrrigatedAreaHa,
        irrigationSupportedBy,
        totalProductionQuintal,
        grossValueOfProduce,
        costOfCultivation,
        netIncome,
      };
    }

    case 'financeGrants': {
      const sanctionedAmount = Math.max(0, Number(asNumber(body.sanctionedAmount).toFixed(2)));
      const receivedAmount = Math.max(0, Number(asNumber(body.receivedAmount).toFixed(2)));
      const rawStatus = asString(body.status, 'Sanctioned', 40);
      const status =
        rawStatus === 'Partially Received' || rawStatus === 'Received' || rawStatus === 'Closed'
          ? rawStatus
          : 'Sanctioned';
      return {
        village: asString(body.village, '', 120),
        financialYear: asString(body.financialYear, '', 40),
        receiptDate: asString(body.receiptDate, '', 40),
        grantCode: asString(body.grantCode, '', 80),
        donorName: asString(body.donorName, '', 200),
        grantTitle: asString(body.grantTitle, '', 240),
        trancheNo: asString(body.trancheNo, '', 60),
        sanctionedAmount,
        receivedAmount,
        paymentMode: asString(body.paymentMode, 'NEFT / RTGS', 80) || 'NEFT / RTGS',
        referenceNo: asString(body.referenceNo, '', 120),
        bankAccount: asString(body.bankAccount, '', 160),
        utilizationDeadline: asString(body.utilizationDeadline, '', 40),
        status,
        remarks: asString(body.remarks, '', 2000),
        ...extractOptionalCostAllocationInputs(body),
      };
    }

    case 'financeBudgets': {
      const allocatedAmount = Math.max(0, Number(asNumber(body.allocatedAmount).toFixed(2)));
      const revisedRaw = asOptionalNumber(body.revisedAmount);
      const revisedAmount =
        revisedRaw !== null ? Math.max(0, Number(revisedRaw.toFixed(2))) : allocatedAmount;
      const rawStatus = asString(body.status, 'Approved', 40);
      const status =
        rawStatus === 'Draft' || rawStatus === 'Revised' || rawStatus === 'Frozen'
          ? rawStatus
          : 'Approved';
      return {
        village: asString(body.village, '', 120),
        financialYear: asString(body.financialYear, '', 40),
        budgetCode: asString(body.budgetCode, '', 80),
        budgetHead: asString(body.budgetHead, '', 200),
        subHead: asString(body.subHead, '', 200),
        linkedGrantId: asString(body.linkedGrantId, '', 128),
        linkedGrantTitle: asString(body.linkedGrantTitle, '', 240),
        allocatedAmount,
        revisedAmount,
        q1Allocation: Math.max(0, Number(asNumber(body.q1Allocation).toFixed(2))),
        q2Allocation: Math.max(0, Number(asNumber(body.q2Allocation).toFixed(2))),
        q3Allocation: Math.max(0, Number(asNumber(body.q3Allocation).toFixed(2))),
        q4Allocation: Math.max(0, Number(asNumber(body.q4Allocation).toFixed(2))),
        status,
        remarks: asString(body.remarks, '', 2000),
        ...extractOptionalCostAllocationInputs(body),
      };
    }

    case 'financeExpenses': {
      const grossAmount = Math.max(0, Number(asNumber(body.grossAmount).toFixed(2)));
      const tdsDeduction = Math.max(0, Number(asNumber(body.tdsDeduction).toFixed(2)));
      const computedNet = Math.max(0, Number((grossAmount - tdsDeduction).toFixed(2)));
      const netRaw = asOptionalNumber(body.netAmount);
      const netAmount =
        netRaw !== null && netRaw >= 0 ? Number(netRaw.toFixed(2)) : computedNet;
      const rawStatus = asString(body.approvalStatus, 'Pending', 40);
      const approvalStatus =
        rawStatus === 'Approved' || rawStatus === 'Paid' || rawStatus === 'Rejected'
          ? rawStatus
          : 'Pending';

      const rawPayeeType = asString(body.payeeType, 'other', 30).toLowerCase();
      const payeeType =
        rawPayeeType === 'beneficiary' || rawPayeeType === 'vendor' ? rawPayeeType : 'other';
      const payeeAccountId =
        payeeType === 'other' ? '' : asString(body.payeeAccountId, '', 4000);
      const payeeUniqueId =
        payeeType === 'other' ? '' : asString(body.payeeUniqueId, '', 4000);

      // Strictly whitelist payee metadata fields and NEVER allow attachment/data-URL fields
      const rawDetails =
        payeeType !== 'other' &&
        body.payeeDetails &&
        typeof body.payeeDetails === 'object' &&
        !Array.isArray(body.payeeDetails)
          ? (body.payeeDetails as Record<string, unknown>)
          : null;

      const payeeDetails: Record<string, unknown> = {};
      if (rawDetails) {
        const stringFieldLimits: Array<[string, number]> = [
          ['uniqueId', 120],
          ['name', 240],
          ['mobileNo', 30],
          ['alternateMobileNo', 30],
          ['emailId', 160],
          ['aadhaarNo', 30],
          ['panNumber', 30],
          ['accountType', 40],
          ['accountHolderName', 240],
          ['bankName', 200],
          ['branchName', 200],
          ['accountNumber', 60],
          ['ifscCode', 30],
          ['beneficiaryId', 128],
          ['fatherHusbandName', 200],
          ['gramPanchayat', 160],
          ['village', 160],
          ['tehsilName', 160],
          ['blockName', 160],
          ['clusterName', 160],
          ['entryDate', 40],
          ['vendorType', 160],
          ['constitutionType', 120],
          ['contactPersonName', 200],
          ['legalName', 240],
          ['tradeName', 240],
          ['vendorState', 120],
          ['vendorDistrict', 120],
          ['city', 120],
          ['pinCode', 20],
          ['fullAddress', 600],
          ['gstRegistrationStatus', 80],
          ['gstinUin', 40],
          ['tdsApplicable', 20],
          ['tdsSectionRate', 160],
          ['lowerNilTdsCertNo', 120],
          ['msmeUdyamNo', 80],
          ['msmeEnterpriseType', 80],
          ['msmeMajorActivity', 80],
          ['status', 40],
          ['organizationName', 200],
          ['projectName', 200],
          ['stateName', 120],
          ['districtName', 120],
          ['remarks', 1000],
        ];
        for (const [field, maxLen] of stringFieldLimits) {
          const val = asString(rawDetails[field], '', maxLen);
          if (val) payeeDetails[field] = val;
        }
        if (Array.isArray(rawDetails.panVerificationStatus)) {
          const statuses = sanitizeStringArray(rawDetails.panVerificationStatus, 10, 60);
          if (statuses.length > 0) {
            payeeDetails.panVerificationStatus = statuses;
          }
        }

        // Strictly whitelist multi-beneficiary array (excluding any attachment fields)
        if (payeeType === 'beneficiary' && Array.isArray(rawDetails.beneficiaries)) {
          const beneficiaryFieldLimits: Array<[string, number]> = [
            ['accountId', 128],
            ['beneficiaryId', 128],
            ['uniqueId', 120],
            ['name', 240],
            ['fatherHusbandName', 200],
            ['aadhaarNo', 30],
            ['mobileNo', 30],
            ['panNumber', 30],
            ['bankName', 200],
            ['branchName', 200],
            ['accountNumber', 60],
            ['ifscCode', 30],
            ['organizationName', 200],
            ['projectName', 200],
            ['stateName', 120],
            ['districtName', 120],
            ['tehsilName', 160],
            ['blockName', 160],
            ['clusterName', 160],
            ['gramPanchayat', 160],
            ['village', 160],
            ['entryDate', 40],
            ['remarks', 1000],
          ];
          const seenBenKeys = new Set<string>();
          const cleanedBeneficiaries: Record<string, unknown>[] = [];
          for (const item of rawDetails.beneficiaries) {
            if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
            const row = item as Record<string, unknown>;
            const cleanItem: Record<string, unknown> = {};
            for (const [field, maxLen] of beneficiaryFieldLimits) {
              const val = asString(row[field], '', maxLen);
              if (val) cleanItem[field] = val;
            }
            if (Array.isArray(row.panVerificationStatus)) {
              const statuses = sanitizeStringArray(row.panVerificationStatus, 10, 60);
              if (statuses.length > 0) {
                cleanItem.panVerificationStatus = statuses;
              }
            }
            const dedupeKey = String(
              cleanItem.accountId || cleanItem.uniqueId || cleanItem.name || ''
            )
              .trim()
              .toLowerCase();
            if (!dedupeKey || seenBenKeys.has(dedupeKey)) continue;
            seenBenKeys.add(dedupeKey);
            cleanedBeneficiaries.push(cleanItem);
            if (cleanedBeneficiaries.length >= 250) break;
          }
          if (cleanedBeneficiaries.length > 0) {
            payeeDetails.beneficiaries = cleanedBeneficiaries;
            payeeDetails.selectedCount = cleanedBeneficiaries.length;
          }
        }
      }

      return {
        village: asString(body.village, '', 120),
        financialYear: asString(body.financialYear, '', 40),
        expenseDate: asString(body.expenseDate, '', 40),
        voucherNo: asString(body.voucherNo, '', 80),
        linkedBudgetId: asString(body.linkedBudgetId, '', 128),
        budgetHead: asString(body.budgetHead, '', 200),
        subHead: asString(body.subHead, '', 200),
        linkedGrantId: asString(body.linkedGrantId, '', 128),
        linkedGrantTitle: asString(body.linkedGrantTitle, '', 240),
        activityTheme: asString(body.activityTheme, '', 160),
        payeeType,
        payeeAccountId,
        payeeUniqueId,
        payeeDetails,
        vendorPayeeName: asString(body.vendorPayeeName, '', 600),
        paymentMode: asString(body.paymentMode, 'NEFT / RTGS', 80) || 'NEFT / RTGS',
        referenceNo: asString(body.referenceNo, '', 120),
        grossAmount,
        tdsDeduction,
        netAmount,
        billInvoiceNo: asString(body.billInvoiceNo, '', 120),
        approvalStatus,
        description: asString(body.description, '', 2000),
        remarks: asString(body.remarks, '', 2000),
        ...extractOptionalCostAllocationInputs(body),
      };
    }

    case 'financeMasters': {
      const rawType = asString(body.itemType, 'budget_head', 40);
      const itemType =
        rawType === 'sub_head' || rawType === 'activity' ? rawType : 'budget_head';
      const rawStatus = asString(body.status, 'Active', 30);
      const status = rawStatus === 'Inactive' ? 'Inactive' : 'Active';
      return {
        village: asString(body.village, '', 120),
        itemType,
        code: asString(body.code, '', 80),
        name: asString(body.name, '', 240),
        categoryType: asString(body.categoryType, 'Program Cost', 120) || 'Program Cost',
        parentHeadId: asString(body.parentHeadId, '', 128),
        parentHeadName: asString(body.parentHeadName, '', 240),
        parentSubHeadId: asString(body.parentSubHeadId, '', 128),
        parentSubHeadName: asString(body.parentSubHeadName, '', 240),
        unitOfMeasure: asString(body.unitOfMeasure, '', 80),
        status,
        remarks: asString(body.remarks, '', 2000),
      };
    }

    case 'financeBeneficiaryAccounts': {
      const allowedStatuses = new Set<string>(PAN_VERIFICATION_STATUS_OPTIONS);
      const rawStatuses = Array.isArray(body.panVerificationStatus)
        ? body.panVerificationStatus
        : typeof body.panVerificationStatus === 'string' && body.panVerificationStatus.trim()
          ? body.panVerificationStatus.split(',')
          : [];
      const panVerificationStatus = Array.from(
        new Set(
          rawStatuses
            .map((s) => (typeof s === 'string' ? s.trim() : ''))
            .filter((s) => allowedStatuses.has(s))
        )
      );
      if (panVerificationStatus.length === 0) {
        panVerificationStatus.push('Pending');
      }

      const panNumber = asString(body.panNumber, '', 10).toUpperCase();
      if (panNumber && !PAN_REGEX.test(panNumber)) {
        throw new HttpStatusError(
          400,
          'PAN Number must be 10 characters in valid format (e.g., ABCDE1234F).'
        );
      }

      const bankName = asString(body.bankName, '', 160);
      if (!bankName) {
        throw new HttpStatusError(400, 'Name of the Bank is required.');
      }

      const branchName = asString(body.branchName, '', 160);
      if (!branchName) {
        throw new HttpStatusError(400, 'Branch Name is required.');
      }

      const ifscCode = asString(body.ifscCode, '', 11).toUpperCase();
      if (!ifscCode || !IFSC_REGEX.test(ifscCode)) {
        throw new HttpStatusError(
          400,
          'IFS Code must be 11 characters in valid RBI format (e.g., SBIN0001234).'
        );
      }

      const rawAcc = asString(body.accountNumber, '', 32);
      const accCheck = validateAccountNumberForBank(rawAcc, bankName);
      if (!accCheck.valid) {
        throw new HttpStatusError(400, accCheck.error || 'Invalid bank account number.');
      }

      const rawAadhaar = asString(body.aadhaarNo, '', 30).replace(/[\s-]/g, '');
      if (rawAadhaar && !/^\d{12}$/.test(rawAadhaar)) {
        throw new HttpStatusError(400, 'Aadhaar Number must be exactly 12 digits.');
      }

      const rawMobile = asString(body.mobileNo, '', 30).replace(/[\s-]/g, '');
      const normalizedMobile =
        rawMobile.startsWith('+91') && rawMobile.length === 13
          ? rawMobile.slice(3)
          : rawMobile.startsWith('91') && rawMobile.length === 12
            ? rawMobile.slice(2)
            : rawMobile;
      if (normalizedMobile && !/^\d{10}$/.test(normalizedMobile)) {
        throw new HttpStatusError(400, 'Mobile Number must be exactly 10 digits.');
      }

      const aadhaarAttachment = validatePdfJpgPngAttachment(
        body.aadhaarAttachment,
        'Aadhaar Attachment',
        'aadhaar_card'
      );
      const panAttachment = validatePdfJpgPngAttachment(
        body.panAttachment,
        'PAN Attachment',
        'pan_card'
      );
      const bankPassbookAttachment = validatePdfJpgPngAttachment(
        body.bankPassbookAttachment,
        'Bank Passbook Attachment',
        'bank_passbook'
      );

      return {
        village: asString(body.village, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        beneficiaryId: asString(body.beneficiaryId, '', 128),
        beneficiaryUniqueId: asString(body.beneficiaryUniqueId, '', 120),
        beneficiaryName: asString(body.beneficiaryName, '', 200),
        fatherHusbandName: asString(body.fatherHusbandName, '', 200),
        aadhaarNo: rawAadhaar,
        mobileNo: normalizedMobile,
        panNumber,
        panVerificationStatus,
        bankName,
        branchName,
        ifscCode,
        accountNumber: accCheck.digits,
        remarks: asString(body.remarks, '', 2000),
        aadhaarAttachment,
        panAttachment,
        bankPassbookAttachment,
      };
    }
    case 'financeVendorAccounts': {
      const legalName = asString(body.legalName, '', 220);
      if (!legalName) {
        throw new HttpStatusError(400, 'Legal Name is required.');
      }
      const tradeName = asString(body.tradeName, '', 220);
      const vendorState = asString(body.vendorState, '', 120);
      if (!vendorState) {
        throw new HttpStatusError(400, 'State is required.');
      }

      const rawUniqueId = asString(body.uniqueId, '', 80)
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '');
      const uniqueId =
        rawUniqueId || buildVendorUniqueId(tradeName || legalName, vendorState);

      const allowedVendorTypes = new Set<string>(VENDOR_TYPE_OPTIONS);
      const rawVendorType = asString(body.vendorType, 'Supplier', 120);
      const vendorType = allowedVendorTypes.has(rawVendorType) ? rawVendorType : 'Other';

      const allowedConstitutions = new Set<string>(VENDOR_CONSTITUTION_OPTIONS);
      const rawConstitution = asString(body.constitutionType, 'Proprietorship', 80);
      const constitutionType = allowedConstitutions.has(rawConstitution)
        ? rawConstitution
        : 'Individual';

      const rawPin = asString(body.pinCode, '', 20).replace(/\s+/g, '');
      if (rawPin && !PIN_CODE_REGEX.test(rawPin)) {
        throw new HttpStatusError(400, 'PIN Code must be exactly 6 digits.');
      }

      const tdsApplicable = asString(body.tdsApplicable, 'No', 10) === 'Yes' ? 'Yes' : 'No';
      const lowerNilTdsCertNo =
        tdsApplicable === 'Yes' ? asString(body.lowerNilTdsCertNo, '', 120) : '';
      const tdsSectionRate =
        tdsApplicable === 'Yes' ? asString(body.tdsSectionRate, '', 160) : '';

      const allowedGstStatuses = new Set<string>(GST_REGISTRATION_STATUS_OPTIONS);
      const rawGstStatus = asString(body.gstRegistrationStatus, 'Unregistered', 60);
      const gstRegistrationStatus = allowedGstStatuses.has(rawGstStatus)
        ? rawGstStatus
        : 'Unregistered';

      const gstCheck = validateGstinForStatus(
        asString(body.gstinUin, '', 20),
        gstRegistrationStatus
      );
      if (!gstCheck.valid) {
        throw new HttpStatusError(400, gstCheck.error || 'Invalid GSTIN / UIN.');
      }

      const normalizeTenDigitPhone = (rawVal: unknown, fieldLabel: string): string => {
        const cleaned = asString(rawVal, '', 30).replace(/[\s-]/g, '');
        if (!cleaned) return '';
        const normalized =
          cleaned.startsWith('+91') && cleaned.length === 13
            ? cleaned.slice(3)
            : cleaned.startsWith('91') && cleaned.length === 12
              ? cleaned.slice(2)
              : cleaned;
        if (!/^\d{10}$/.test(normalized)) {
          throw new HttpStatusError(400, `${fieldLabel} must be exactly 10 digits.`);
        }
        return normalized;
      };

      const mobileNo = normalizeTenDigitPhone(body.mobileNo, 'Mobile / Contact No.');
      const alternateMobileNo = normalizeTenDigitPhone(
        body.alternateMobileNo,
        'Alternate Mobile No.'
      );

      const emailId = asString(body.emailId, '', 160);
      if (emailId && !EMAIL_REGEX.test(emailId)) {
        throw new HttpStatusError(400, 'Please enter a valid Email ID.');
      }

      const aadhaarNo = asString(body.aadhaarNo, '', 30).replace(/[\s-]/g, '');
      if (aadhaarNo && !/^\d{12}$/.test(aadhaarNo)) {
        throw new HttpStatusError(400, 'Aadhaar Number must be exactly 12 digits.');
      }

      const panNumber = asString(body.panNumber, '', 10).toUpperCase();
      if (panNumber && !PAN_REGEX.test(panNumber)) {
        throw new HttpStatusError(
          400,
          'PAN Number must be 10 characters in valid format (e.g., ABCDE1234F).'
        );
      }

      const allowedMsmeTypes = new Set<string>(MSME_ENTERPRISE_TYPE_OPTIONS);
      const rawMsmeType = asString(body.msmeEnterpriseType, 'Not Applicable', 60);
      const msmeEnterpriseType = allowedMsmeTypes.has(rawMsmeType)
        ? rawMsmeType
        : 'Not Applicable';

      const allowedMsmeActivities = new Set<string>(MSME_MAJOR_ACTIVITY_OPTIONS);
      const rawMsmeActivity = asString(body.msmeMajorActivity, 'Not Applicable', 60);
      const msmeMajorActivity = allowedMsmeActivities.has(rawMsmeActivity)
        ? rawMsmeActivity
        : 'Not Applicable';

      const allowedAccountTypes = new Set<string>(VENDOR_ACCOUNT_TYPE_OPTIONS);
      const rawAccountType = asString(body.accountType, 'Current', 40);
      const accountType = allowedAccountTypes.has(rawAccountType) ? rawAccountType : 'Current';

      const bankName = asString(body.bankName, '', 160);
      if (!bankName) {
        throw new HttpStatusError(400, 'Bank Name is required.');
      }

      const branchName = asString(body.branchName, '', 160);
      if (!branchName) {
        throw new HttpStatusError(400, 'Branch Name is required.');
      }

      const ifscCode = asString(body.ifscCode, '', 11).toUpperCase();
      if (!ifscCode || !IFSC_REGEX.test(ifscCode)) {
        throw new HttpStatusError(
          400,
          'IFSC Code must be 11 characters in valid RBI format (e.g., SBIN0001234).'
        );
      }

      const rawBankAcc = asString(body.bankAccountNumber, '', 32);
      const accCheck = validateAccountNumberForBank(rawBankAcc, bankName);
      if (!accCheck.valid) {
        throw new HttpStatusError(400, accCheck.error || 'Invalid Bank Account Number.');
      }

      const allowedStatuses = new Set<string>(VENDOR_STATUS_OPTIONS);
      const rawStatus = asString(body.status, 'Active', 40);
      const status = allowedStatuses.has(rawStatus) ? rawStatus : 'Active';

      // Strictly validate optional Cancelled Cheque / Passbook attachment (PDF / JPG / PNG only)
      let bankProofAttachment = '';
      if (typeof body.bankProofAttachment === 'string' && body.bankProofAttachment.trim()) {
        const rawProof = body.bankProofAttachment.trim();
        if (rawProof.length > 8_000_000) {
          throw new HttpStatusError(
            400,
            'Bank Proof attachment exceeds maximum allowed size (5 MB).'
          );
        }
        try {
          const parsed = JSON.parse(rawProof) as {
            __attachment?: boolean;
            kind?: string;
            name?: string;
            mimeType?: string;
            size?: number;
            dataUrl?: string;
          };
          const allowedProofMimes = new Set(['application/pdf', 'image/jpeg', 'image/png']);
          const dataUrl = typeof parsed?.dataUrl === 'string' ? parsed.dataUrl : '';
          const mimeMatch = dataUrl.match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,/i);
          if (!parsed || parsed.__attachment !== true || !mimeMatch) {
            throw new HttpStatusError(
              400,
              'Bank Proof must be a valid PDF, JPG, or PNG file.'
            );
          }
          const verifiedMime = mimeMatch[1].toLowerCase();
          if (!allowedProofMimes.has(verifiedMime)) {
            throw new HttpStatusError(
              400,
              'Bank Proof must be a valid PDF, JPG, or PNG file.'
            );
          }
          const cleanName = String(parsed.name || 'bank_proof')
            .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
            .trim()
            .slice(0, 140) || 'bank_proof';
          bankProofAttachment = JSON.stringify({
            __attachment: true,
            kind: verifiedMime === 'application/pdf' ? 'document' : 'photo',
            name: cleanName,
            mimeType: verifiedMime,
            size:
              typeof parsed.size === 'number' && Number.isFinite(parsed.size)
                ? Math.max(0, Math.round(parsed.size))
                : 0,
            dataUrl,
          });
        } catch (err) {
          if (err instanceof HttpStatusError) throw err;
          throw new HttpStatusError(400, 'Invalid Bank Proof attachment format.');
        }
      }

      return {
        village: asString(body.village, '', 120),
        uniqueId,
        vendorType,
        constitutionType,
        contactPersonName: asString(body.contactPersonName, '', 180),
        legalName,
        tradeName,
        vendorState,
        vendorDistrict: asString(body.vendorDistrict, '', 120),
        city: asString(body.city, '', 120),
        pinCode: rawPin,
        fullAddress: asString(body.fullAddress, '', 1000),
        tdsApplicable,
        lowerNilTdsCertNo,
        tdsSectionRate,
        gstRegistrationStatus,
        gstinUin: gstCheck.cleaned,
        mobileNo,
        alternateMobileNo,
        emailId,
        aadhaarNo,
        panNumber,
        msmeUdyamNo: asString(body.msmeUdyamNo, '', 60).toUpperCase(),
        msmeEnterpriseType,
        msmeMajorActivity,
        accountType,
        accountHolderName: asString(body.accountHolderName, legalName, 220),
        bankName,
        branchName,
        bankAccountNumber: accCheck.digits,
        ifscCode,
        status,
        remarks: asString(body.remarks, '', 2000),
        bankProofAttachment,
      };
    }

    case 'financeWorkOrders': {
      const workOrderDate = asString(body.workOrderDate, '', 40);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(workOrderDate)) {
        throw new HttpStatusError(400, 'Work Order Date is required in YYYY-MM-DD format.');
      }
      const financialYear = deriveFyYearFromYmd(workOrderDate);
      if (!financialYear) {
        throw new HttpStatusError(400, 'Unable to derive Financial Year from Work Order Date.');
      }
      const vendorId = asString(body.vendorId, '', 128);
      if (!vendorId) {
        throw new HttpStatusError(400, 'Please select a Contractor / Vendor.');
      }
      const workTitle = asString(body.workTitle, '', 300);
      if (!workTitle) {
        throw new HttpStatusError(400, 'Work Title is required.');
      }
      const workStartDate = asString(body.workStartDate, '', 40);
      if (workStartDate && !/^\d{4}-\d{2}-\d{2}$/.test(workStartDate)) {
        throw new HttpStatusError(400, 'Work Start Date must be in YYYY-MM-DD format.');
      }
      const expectedCompletionDate = asString(body.expectedCompletionDate, '', 40);
      if (expectedCompletionDate && !/^\d{4}-\d{2}-\d{2}$/.test(expectedCompletionDate)) {
        throw new HttpStatusError(400, 'Expected Completion Date must be in YYYY-MM-DD format.');
      }
      if (expectedCompletionDate && workStartDate && expectedCompletionDate < workStartDate) {
        throw new HttpStatusError(
          400,
          'Expected Completion Date must be on or after Work Start Date.'
        );
      }
      if (expectedCompletionDate && expectedCompletionDate < workOrderDate) {
        throw new HttpStatusError(
          400,
          'Expected Completion Date cannot be before Work Order Date.'
        );
      }

      const allowedStatuses = new Set([
        'Draft',
        'Issued',
        'In Progress',
        'Partially Billed',
        'Completed',
        'Cancelled',
      ]);
      const rawStatus = asString(body.orderStatus, 'Draft', 40);
      const orderStatus = allowedStatuses.has(rawStatus) ? rawStatus : 'Draft';

      const allowedUnits = new Set<WorkOrderUnit>([
        'Cum',
        'Sqm',
        'Rmt',
        'Nos',
        'Mandays',
        'LS',
        'Hour',
        'Day',
        'Other',
      ]);
      const allowedGst = new Set<OrderGstRate>([0, 5, 12, 18, 28]);
      const round2 = (n: number) => Math.round(n * 100) / 100;
      const rawLines = Array.isArray(body.lineItems) ? body.lineItems : [];
      if (rawLines.length === 0) {
        throw new HttpStatusError(400, 'At least one Work Line Item is required.');
      }
      const lineItems: WorkOrderLineItem[] = rawLines.slice(0, 200).map((rawItem, idx) => {
        const item = rawItem && typeof rawItem === 'object' ? (rawItem as Record<string, unknown>) : {};
        const description = asString(item.description, '', 400);
        if (!description) {
          throw new HttpStatusError(400, `Line Item #${idx + 1}: Activity / Item Description is required.`);
        }
        const rawUnit = asString(item.unit, 'Nos', 30) as WorkOrderUnit;
        const unit: WorkOrderUnit = allowedUnits.has(rawUnit) ? rawUnit : 'Nos';
        const quantity = asNumber(item.quantity, 0);
        if (quantity <= 0) {
          throw new HttpStatusError(400, `Line Item #${idx + 1}: Quantity must be greater than zero.`);
        }
        const rate = Math.max(0, asNumber(item.rate, 0));
        const rawGst = Number(item.gstPct ?? 0) as OrderGstRate;
        const gstPct: OrderGstRate = allowedGst.has(rawGst) ? rawGst : 0;
        const baseAmount = round2(quantity * rate);
        const gstAmount = round2((baseAmount * gstPct) / 100);
        const totalLineAmount = round2(baseAmount + gstAmount);
        return {
          id: asString(item.id, '', 80) || crypto.randomUUID(),
          srNo: idx + 1,
          description,
          unit,
          quantity,
          rate,
          baseAmount,
          gstPct,
          gstAmount,
          totalLineAmount,
        };
      });

      const subTotalBaseAmount = round2(lineItems.reduce((s, l) => s + l.baseAmount, 0));
      const totalGstAmount = round2(lineItems.reduce((s, l) => s + l.gstAmount, 0));
      const grossWorkOrderValue = round2(subTotalBaseAmount + totalGstAmount);
      const retentionPct = Math.max(0, Math.min(100, asNumber(body.retentionPct, 0)));
      const retentionAmount = round2((grossWorkOrderValue * retentionPct) / 100);
      const tdsPct = Math.max(0, Math.min(100, asNumber(body.tdsPct, 0)));
      const tdsAmount = round2((subTotalBaseAmount * tdsPct) / 100);
      const netPayableCeiling = round2(
        Math.max(0, grossWorkOrderValue - retentionAmount - tdsAmount)
      );
      const billedPaidAmount = round2(Math.max(0, asNumber(body.billedPaidAmount, 0)));
      if (billedPaidAmount > netPayableCeiling + 0.01) {
        throw new HttpStatusError(
          400,
          'Billed / Paid Amount to Date cannot exceed Net Payable Ceiling.'
        );
      }
      const remainingBalance = round2(Math.max(0, netPayableCeiling - billedPaidAmount));

      return {
        village: asString(body.village ?? body.villageName, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        workOrderNo: asString(body.workOrderNo, '', 80),
        workOrderDate,
        financialYear,
        vendorId,
        vendorName: asString(body.vendorName, '', 240),
        vendorGstin: asString(body.vendorGstin, '', 30),
        vendorPan: asString(body.vendorPan, '', 20),
        vendorMobile: asString(body.vendorMobile, '', 30),
        workTitle,
        siteReference: asString(body.siteReference, '', 240),
        workStartDate,
        expectedCompletionDate,
        linkedGodownId: asString(body.linkedGodownId, '', 128),
        linkedGodownName: asString(body.linkedGodownName, '', 200),
        orderStatus,
        lineItems,
        subTotalBaseAmount,
        totalGstAmount,
        grossWorkOrderValue,
        retentionPct,
        retentionAmount,
        tdsPct,
        tdsAmount,
        netPayableCeiling,
        billedPaidAmount,
        remainingBalance,
        remarks: asString(body.remarks, '', 2000),
        ...extractOptionalCostAllocationInputs(body),
        ...extractOfficeLocationInputs(body),
      };
    }

    case 'financePurchaseOrders': {
      const poDate = asString(body.poDate, '', 40);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(poDate)) {
        throw new HttpStatusError(400, 'PO Date is required in YYYY-MM-DD format.');
      }
      const financialYear = deriveFyYearFromYmd(poDate);
      if (!financialYear) {
        throw new HttpStatusError(400, 'Unable to derive Financial Year from PO Date.');
      }
      const vendorId = asString(body.vendorId, '', 128);
      if (!vendorId) {
        throw new HttpStatusError(400, 'Please select a Supplier / Vendor.');
      }
      const deliveryGodownId = asString(body.deliveryGodownId, '', 128);
      if (!deliveryGodownId) {
        throw new HttpStatusError(400, 'Delivery Godown is compulsory.');
      }
      const expectedDeliveryDate = asString(body.expectedDeliveryDate, '', 40);
      if (expectedDeliveryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expectedDeliveryDate)) {
        throw new HttpStatusError(400, 'Expected Delivery Date must be in YYYY-MM-DD format.');
      }
      if (expectedDeliveryDate && expectedDeliveryDate < poDate) {
        throw new HttpStatusError(400, 'Expected Delivery Date cannot be before PO Date.');
      }

      const allowedStatuses = new Set([
        'Draft',
        'Approved',
        'Issued to Vendor',
        'Partially Received',
        'Fully Received',
        'Closed',
        'Cancelled',
      ]);
      const rawStatus = asString(body.poStatus, 'Draft', 40);
      const poStatus = allowedStatuses.has(rawStatus) ? rawStatus : 'Draft';

      const allowedGst = new Set<OrderGstRate>([0, 5, 12, 18, 28]);
      const round2 = (n: number) => Math.round(n * 100) / 100;
      const round4 = (n: number) => Math.round(n * 10000) / 10000;
      const rawLines = Array.isArray(body.lineItems) ? body.lineItems : [];
      if (rawLines.length === 0) {
        throw new HttpStatusError(400, 'At least one Purchase Order Item Row is required.');
      }

      const lineItems: PurchaseOrderLineItem[] = rawLines.slice(0, 200).map((rawItem, idx) => {
        const item = rawItem && typeof rawItem === 'object' ? (rawItem as Record<string, unknown>) : {};
        const itemId = asString(item.itemId, '', 128);
        if (!itemId) {
          throw new HttpStatusError(400, `Item Row #${idx + 1}: Please select an Item from Inventory Item Master.`);
        }
        const orderedQty = round4(asNumber(item.orderedQty, 0));
        if (orderedQty <= 0) {
          throw new HttpStatusError(400, `Item Row #${idx + 1}: Ordered Quantity must be greater than zero.`);
        }
        const unitPrice = Math.max(0, asNumber(item.unitPrice, 0));
        const grossLine = round2(orderedQty * unitPrice);
        const discountAmount = round2(Math.max(0, asNumber(item.discountAmount, 0)));
        if (discountAmount > grossLine + 0.01) {
          throw new HttpStatusError(
            400,
            `Item Row #${idx + 1}: Discount cannot exceed Ordered Qty × Unit Price.`
          );
        }
        const taxableAmount = round2(Math.max(0, grossLine - discountAmount));
        const rawGst = Number(item.gstPct ?? 0) as OrderGstRate;
        const gstPct: OrderGstRate = allowedGst.has(rawGst) ? rawGst : 0;
        const gstAmount = round2((taxableAmount * gstPct) / 100);
        const lineTotal = round2(taxableAmount + gstAmount);
        return {
          id: asString(item.id, '', 80) || crypto.randomUUID(),
          srNo: idx + 1,
          itemId,
          itemCode: asString(item.itemCode, '', 60),
          itemName: asString(item.itemName, '', 200),
          itemCategory: asString(item.itemCategory, '', 60),
          subCategory: asString(item.subCategory, '', 120),
          hsnSacCode: asString(item.hsnSacCode, '', 40),
          uom: asString(item.uom, 'Piece', 30),
          orderedQty,
          unitPrice,
          discountAmount,
          taxableAmount,
          gstPct,
          gstAmount,
          lineTotal,
          receivedQty: 0,
          pendingQty: orderedQty,
        };
      });

      const totalTaxableAmount = round2(lineItems.reduce((s, l) => s + l.taxableAmount, 0));
      const totalGstAmount = round2(lineItems.reduce((s, l) => s + l.gstAmount, 0));
      const freightLoadingCharges = round2(Math.max(0, asNumber(body.freightLoadingCharges, 0)));
      const grandTotalPoValue = round2(
        totalTaxableAmount + totalGstAmount + freightLoadingCharges
      );
      const invoicedPaidAmount = round2(Math.max(0, asNumber(body.invoicedPaidAmount, 0)));
      if (invoicedPaidAmount > grandTotalPoValue + 0.01) {
        throw new HttpStatusError(
          400,
          'Invoiced / Paid Amount cannot exceed Grand Total PO Value.'
        );
      }
      const pendingPayableBalance = round2(Math.max(0, grandTotalPoValue - invoicedPaidAmount));

      return {
        village: asString(body.village ?? body.villageName, '', 120),
        gramPanchayat: asString(body.gramPanchayat, '', 120),
        poNumber: asString(body.poNumber, '', 80),
        poDate,
        financialYear,
        vendorId,
        vendorName: asString(body.vendorName, '', 240),
        vendorGstin: asString(body.vendorGstin, '', 30),
        vendorPan: asString(body.vendorPan, '', 20),
        vendorMobile: asString(body.vendorMobile, '', 30),
        deliveryGodownId,
        deliveryGodownName: asString(body.deliveryGodownName, '', 200),
        godownLocationAddress: asString(body.godownLocationAddress, '', 400),
        godownInchargeName: asString(body.godownInchargeName, '', 160),
        godownInchargePhone: asString(body.godownInchargePhone, '', 30),
        expectedDeliveryDate,
        poStatus,
        lineItems,
        totalTaxableAmount,
        totalGstAmount,
        freightLoadingCharges,
        grandTotalPoValue,
        invoicedPaidAmount,
        pendingPayableBalance,
        remarks: asString(body.remarks, '', 2000),
        ...extractOptionalCostAllocationInputs(body),
        ...extractOfficeLocationInputs(body),
      };
    }

    case 'costCategories': {
      const name = asString(body.name, '', 200);
      if (!name) {
        throw new HttpStatusError(400, 'Cost Category Name is required.');
      }
      const allowedScopes = new Set([
        'All Modules',
        'Finance Only',
        'Projects & Activities',
        'Beneficiary & Inputs',
      ]);
      const rawScope = asString(body.allocationScope, 'All Modules', 60);
      const allocationScope = allowedScopes.has(rawScope) ? rawScope : 'All Modules';
      const status = asString(body.status, 'Active', 30) === 'Inactive' ? 'Inactive' : 'Active';
      return {
        village: asString(body.village, '', 120),
        code: asString(body.code, '', 60).toUpperCase(),
        name,
        allocationScope,
        allowRevenueItems: body.allowRevenueItems === false ? false : true,
        allowNonRevenueItems: Boolean(body.allowNonRevenueItems),
        description: asString(body.description, '', 1000),
        status,
        remarks: asString(body.remarks, '', 2000),
        ...extractOfficeLocationInputs(body),
      };
    }

    case 'costCentres': {
      const costCategoryId = asString(body.costCategoryId, '', 128);
      if (!costCategoryId) {
        throw new HttpStatusError(400, 'Please select a Cost Category for this Cost Centre.');
      }
      const name = asString(body.name, '', 200);
      if (!name) {
        throw new HttpStatusError(400, 'Cost Centre Name is required.');
      }
      const allowedTypes = new Set([
        'Project',
        'Activity / Program',
        'Beneficiary / Group',
        'Department / Unit',
        'Village / Cluster',
        'General',
      ]);
      const rawType = asString(body.centreType, 'Project', 60);
      const centreType = allowedTypes.has(rawType) ? rawType : 'Project';
      const status = asString(body.status, 'Active', 30) === 'Inactive' ? 'Inactive' : 'Active';
      return {
        village: asString(body.village, '', 120),
        costCategoryId,
        costCategoryName: asString(body.costCategoryName, '', 240),
        code: asString(body.code, '', 60).toUpperCase(),
        name,
        centreType,
        linkedProjectId: asString(body.linkedProjectId, '', 128),
        linkedProjectName: asString(body.linkedProjectName, '', 200),
        description: asString(body.description, '', 1000),
        status,
        remarks: asString(body.remarks, '', 2000),
        ...extractOfficeLocationInputs(body),
      };
    }

    case 'inventoryGodowns': {
      const name = asString(body.name, '', 200);
      if (!name) {
        throw new HttpStatusError(400, 'Godown / Store Name is required.');
      }
      const allowedTypes = new Set([
        'Project Office Main Store',
        'Block Store',
        'Cluster Sub-Store',
        'Village Storage Point',
      ]);
      const rawType = asString(body.godownType, 'Project Office Main Store', 80);
      const godownType = allowedTypes.has(rawType) ? rawType : 'Project Office Main Store';
      const status = asString(body.status, 'Active', 30) === 'Inactive' ? 'Inactive' : 'Active';
      const rawPhone = asString(body.storeInchargePhone, '', 30).replace(/[\s-]/g, '');
      const normalizedPhone =
        rawPhone.startsWith('+91') && rawPhone.length === 13
          ? rawPhone.slice(3)
          : rawPhone.startsWith('91') && rawPhone.length === 12
            ? rawPhone.slice(2)
            : rawPhone;
      if (normalizedPhone && !/^\d{10}$/.test(normalizedPhone)) {
        throw new HttpStatusError(400, 'Store In-charge Phone must be 10 digits.');
      }
      return {
        village: asString(body.village, '', 120),
        code: asString(body.code, '', 60).toUpperCase(),
        name,
        godownType,
        locationAddress: asString(body.locationAddress, '', 400),
        storeInchargeName: asString(body.storeInchargeName, '', 160),
        storeInchargePhone: normalizedPhone,
        capacityNote: asString(body.capacityNote, '', 200),
        status,
        remarks: asString(body.remarks, '', 2000),
        ...extractOfficeLocationInputs(body),
      };
    }

    case 'inventoryItems': {
      const itemName = asString(body.itemName, '', 200);
      if (!itemName) {
        throw new HttpStatusError(400, 'Item / Asset Name is required.');
      }
      const itemCategory =
        asString(body.itemCategory, 'Consumable Material', 40) === 'Fixed Asset'
          ? 'Fixed Asset'
          : 'Consumable Material';
      const allowedUnits = new Set(['Kg', 'Litre', 'Piece', 'Packet', 'Set', 'Meter']);
      const rawUnit = asString(body.unit, 'Piece', 30);
      const unit = allowedUnits.has(rawUnit) ? rawUnit : 'Piece';
      const assetTagSerialNo = asString(body.assetTagSerialNo, '', 120).toUpperCase();
      if (itemCategory === 'Fixed Asset' && !assetTagSerialNo) {
        throw new HttpStatusError(400, 'Asset Tag / Serial No. is required for Fixed Assets.');
      }
      const allowedConditions = new Set(['Working', 'Under Repair', 'Damaged']);
      const rawCond = asString(body.assetCondition, 'Working', 40);
      const assetCondition = allowedConditions.has(rawCond) ? rawCond : 'Working';
      const status = asString(body.status, 'Active', 30) === 'Inactive' ? 'Inactive' : 'Active';
      const purchaseValue = Math.max(0, asNumber(body.purchaseValue, 0));
      const reorderLevel = Math.max(0, asNumber(body.reorderLevel, 0));
      return {
        village: asString(body.village, '', 120),
        itemCode: asString(body.itemCode, '', 60).toUpperCase(),
        itemName,
        itemCategory,
        subCategory: asString(body.subCategory, '', 120),
        unit,
        assetTagSerialNo,
        purchaseValue,
        purchaseDate: asString(body.purchaseDate, '', 40),
        assetCondition,
        assignedCustodian: asString(body.assignedCustodian, '', 160),
        currentProjectId: asString(body.currentProjectId ?? body.projectId, '', 128),
        currentProjectName: asString(body.currentProjectName ?? body.projectName, '', 200),
        currentGodownId: asString(body.currentGodownId, '', 128),
        currentGodownName: asString(body.currentGodownName, '', 200),
        reorderLevel,
        status,
        description: asString(body.description, '', 1000),
        remarks: asString(body.remarks, '', 2000),
        ...extractOfficeLocationInputs(body),
      };
    }

    case 'inventoryStockEntries': {
      const godownId = asString(body.godownId, '', 128);
      if (!godownId) {
        throw new HttpStatusError(400, 'Please select a Godown / Store.');
      }
      const itemId = asString(body.itemId, '', 128);
      if (!itemId) {
        throw new HttpStatusError(400, 'Please select an Item / Fixed Asset.');
      }
      const entryDate = asString(body.entryDate, '', 40);
      if (!entryDate) {
        throw new HttpStatusError(400, 'Inward / Opening Stock Date is required.');
      }
      const quantity = asNumber(body.quantity, 0);
      if (quantity <= 0) {
        throw new HttpStatusError(400, 'Quantity must be greater than zero.');
      }
      const unitRate = Math.max(0, asNumber(body.unitRate, 0));
      const computedTotal = Math.round(quantity * unitRate * 100) / 100;
      const totalValue = Math.max(0, asNumber(body.totalValue, computedTotal) || computedTotal);
      const entryType =
        asString(body.entryType, 'Purchase / Inward', 40) === 'Opening Stock'
          ? 'Opening Stock'
          : 'Purchase / Inward';
      const rawSourceOrderType = asString(body.sourceOrderType, '', 10).toUpperCase();
      const sourceOrderType =
        rawSourceOrderType === 'PO' || rawSourceOrderType === 'WO' ? rawSourceOrderType : '';
      return {
        village: asString(body.village, '', 120),
        entryType,
        entryDate,
        voucherInvoiceNo: asString(body.voucherInvoiceNo, '', 100),
        godownId,
        godownName: asString(body.godownName, '', 200),
        itemId,
        itemCode: asString(body.itemCode, '', 60),
        itemName: asString(body.itemName, '', 200),
        itemCategory:
          asString(body.itemCategory, 'Consumable Material', 40) === 'Fixed Asset'
            ? 'Fixed Asset'
            : 'Consumable Material',
        unit: asString(body.unit, 'Piece', 30),
        assetTagSerialNo: asString(body.assetTagSerialNo, '', 120).toUpperCase(),
        quantity,
        unitRate,
        totalValue,
        vendorId: asString(body.vendorId, '', 128),
        vendorName: asString(body.vendorName, '', 240),
        sourceOrderType,
        sourceOrderId: sourceOrderType ? asString(body.sourceOrderId, '', 128) : '',
        sourceOrderNo: sourceOrderType ? asString(body.sourceOrderNo, '', 80) : '',
        remarks: asString(body.remarks, '', 2000),
        ...extractOptionalCostAllocationInputs(body),
        ...extractOfficeLocationInputs(body),
      };
    }

    case 'inventoryTransfers': {
      const fromGodownId = asString(body.fromGodownId, '', 128);
      const toGodownId = asString(body.toGodownId, '', 128);
      if (!fromGodownId || !toGodownId) {
        throw new HttpStatusError(400, 'Both Source Godown and Destination Godown are required.');
      }
      if (fromGodownId === toGodownId) {
        throw new HttpStatusError(400, 'Source Godown and Destination Godown cannot be the same.');
      }
      const itemId = asString(body.itemId, '', 128);
      if (!itemId) {
        throw new HttpStatusError(400, 'Please select an Item or Fixed Asset to transfer.');
      }
      const transferDate = asString(body.transferDate, '', 40);
      if (!transferDate) {
        throw new HttpStatusError(400, 'Transfer Date is required.');
      }
      const quantity = asNumber(body.quantity, 0);
      if (quantity <= 0) {
        throw new HttpStatusError(400, 'Transfer Quantity must be greater than zero.');
      }
      const allowedTransferTypes = new Set([
        'Office to Village / Store',
        'Project to Project',
        'Store to Store',
      ]);
      const rawTransferType = asString(body.transferType, 'Office to Village / Store', 60);
      const transferType = allowedTransferTypes.has(rawTransferType)
        ? rawTransferType
        : 'Office to Village / Store';
      const allowedConditions = new Set(['Working', 'Under Repair', 'Damaged']);
      const rawCond = asString(body.assetCondition, 'Working', 40);
      const assetCondition = allowedConditions.has(rawCond) ? rawCond : 'Working';
      return {
        village: asString(body.village, '', 120),
        transferDate,
        challanRefNo: asString(body.challanRefNo, '', 100),
        transferType,
        fromProjectId: asString(body.fromProjectId, '', 128),
        fromProjectName: asString(body.fromProjectName, '', 200),
        fromGodownId,
        fromGodownName: asString(body.fromGodownName, '', 200),
        toProjectId: asString(body.toProjectId, '', 128),
        toProjectName: asString(body.toProjectName, '', 200),
        toGodownId,
        toGodownName: asString(body.toGodownName, '', 200),
        toVillage: asString(body.toVillage, '', 120),
        itemId,
        itemCode: asString(body.itemCode, '', 60),
        itemName: asString(body.itemName, '', 200),
        itemCategory:
          asString(body.itemCategory, 'Consumable Material', 40) === 'Fixed Asset'
            ? 'Fixed Asset'
            : 'Consumable Material',
        unit: asString(body.unit, 'Piece', 30),
        assetTagSerialNo: asString(body.assetTagSerialNo, '', 120).toUpperCase(),
        quantity,
        newCustodian: asString(body.newCustodian, '', 160),
        assetCondition,
        remarks: asString(body.remarks, '', 2000),
        ...extractOptionalCostAllocationInputs(body),
        ...extractOfficeLocationInputs(body),
      };
    }

    case 'inventoryAllocations': {
      const godownId = asString(body.godownId, '', 128);
      if (!godownId) {
        throw new HttpStatusError(400, 'Please select a Source Godown / Store.');
      }
      const itemId = asString(body.itemId, '', 128);
      if (!itemId) {
        throw new HttpStatusError(400, 'Please select an Item / Asset to allocate.');
      }
      const handoverDate = asString(body.handoverDate, '', 40);
      if (!handoverDate) {
        throw new HttpStatusError(400, 'Handover Date is required.');
      }
      const quantity = asNumber(body.quantity, 0);
      if (quantity <= 0) {
        throw new HttpStatusError(400, 'Allocation Quantity must be greater than zero.');
      }
      const allowedRecipients = new Set(['Village', 'VDC / SHG', 'Beneficiary']);
      const rawRecipientType = asString(body.recipientType, 'Beneficiary', 40);
      const recipientType = allowedRecipients.has(rawRecipientType) ? rawRecipientType : 'Beneficiary';
      const recipientName = asString(body.recipientName, '', 200);
      const vdcShgName = asString(body.vdcShgName, '', 200);
      const village = asString(body.village, '', 120);
      if (!recipientName && !vdcShgName && !village) {
        throw new HttpStatusError(
          400,
          'Please select or enter a Village, VDC/SHG, or Beneficiary recipient.'
        );
      }
      return {
        village,
        handoverDate,
        allocationRefNo: asString(body.allocationRefNo, '', 100),
        godownId,
        godownName: asString(body.godownName, '', 200),
        itemId,
        itemCode: asString(body.itemCode, '', 60),
        itemName: asString(body.itemName, '', 200),
        itemCategory:
          asString(body.itemCategory, 'Consumable Material', 40) === 'Fixed Asset'
            ? 'Fixed Asset'
            : 'Consumable Material',
        unit: asString(body.unit, 'Piece', 30),
        assetTagSerialNo: asString(body.assetTagSerialNo, '', 120).toUpperCase(),
        quantity,
        recipientType,
        beneficiaryId: asString(body.beneficiaryId, '', 128),
        beneficiaryUniqueId: asString(body.beneficiaryUniqueId, '', 120),
        recipientName: recipientName || vdcShgName || village,
        vdcShgName,
        handoverBy: asString(body.handoverBy, '', 160),
        remarks: asString(body.remarks, '', 2000),
        ...extractOptionalCostAllocationInputs(body),
        ...extractOfficeLocationInputs(body),
      };
    }
  }
}

async function getExistingTableColumns(table: any): Promise<Set<string>> {
  try {
    const pgName = getTableConfig(table).name;
    const res = await pool.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
      [pgName]
    );
    return new Set(
      (res.rows as Array<{ column_name?: string }>)
        .map((r) => String(r.column_name || '').trim())
        .filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

async function selectExistingColumnsFallback(
  table: any,
  scopeFilter: any
): Promise<Record<string, any>[] | null> {
  const existingCols = await getExistingTableColumns(table);
  if (existingCols.size === 0) return null;

  const allCols = getTableColumns(table) as Record<string, any>;
  const selectShape: Record<string, any> = {};
  for (const [propKey, colDef] of Object.entries(allCols)) {
    if (colDef && typeof colDef.name === 'string' && existingCols.has(colDef.name)) {
      selectShape[propKey] = colDef;
    }
  }
  if (Object.keys(selectShape).length === 0) return null;

  const query = sqlDb.select(selectShape).from(table);
  const filteredQuery = selectShape.ownerUid ? query.where(scopeFilter) : query;
  const orderedRows = selectShape.createdAt
    ? await filteredQuery.orderBy(desc(table.createdAt))
    : await filteredQuery;
  return orderedRows as Record<string, any>[];
}

async function withLandRecordsSchemaRecovery<T>(
  module: FormModuleKey,
  operation: () => Promise<T>
): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (module === 'landRecords' && (code === '42P01' || code === '42703')) {
      const healed = await ensureLandRecordsSchemaOnDemand();
      if (healed) {
        return await operation();
      }
      console.error('Land Records schema recovery failed:', err);
      throw new HttpStatusError(
        503,
        'Land Records database table is not initialized yet. Please retry after schema update or grant CREATE/ALTER privilege on schema public.',
        { cause: err }
      );
    }
    if (module === 'waterStorageStructures' && (code === '42P01' || code === '42703')) {
      const healed = await ensureWaterStorageStructuresSchemaOnDemand();
      if (healed) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Water Storage Structure database table is not initialized yet. Please retry after schema update.',
        { cause: err }
      );
    }
    if (module === 'swcWorks' && (code === '42P01' || code === '42703')) {
      const healed = await ensureSwcWorksSchemaOnDemand();
      if (healed) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Soil & Water Conservation (SWC) Works database table is not initialized yet. Please retry after schema update.',
        { cause: err }
      );
    }
    if (module === 'activities' && (code === '42P01' || code === '42703')) {
      const healed = await ensureCraActivitiesSchemaOnDemand();
      if (healed) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Cloud SQL database tables or columns are not initialized yet. Please run schema setup and retry.',
        { cause: err }
      );
    }
    if (module === 'trainings' && (code === '42P01' || code === '42703')) {
      const healed = await ensureTrainingsMeetingsSchemaOnDemand();
      if (healed) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Trainings & Meetings database table needs schema update. Please retry after schema update.',
        { cause: err }
      );
    }
    if (isInventoryModule(module) && (code === '42P01' || code === '42703')) {
      const healedInv = await ensureInventorySchemaOnDemand();
      if (healedInv) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Inventory & Assets database tables are not initialized yet. Please retry after schema update.',
        { cause: err }
      );
    }
    if (module === 'kharifCropSurveys' && (code === '42P01' || code === '42703')) {
      const healedKharif = await ensureKharifCropSurveysSchemaOnDemand();
      if (healedKharif) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Kharif Crop Survey database table is not initialized yet. Please retry after schema update.',
        { cause: err }
      );
    }
    if (module === 'rabiCropSurveys' && (code === '42P01' || code === '42703')) {
      const healedRabi = await ensureRabiCropSurveysSchemaOnDemand();
      if (healedRabi) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Rabi Crop Survey database table is not initialized yet. Please retry after schema update.',
        { cause: err }
      );
    }
    if (module === 'zaidCropSurveys' && (code === '42P01' || code === '42703')) {
      const healedZaid = await ensureZaidCropSurveysSchemaOnDemand();
      if (healedZaid) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Zaid Crop Survey database table is not initialized yet. Please retry after schema update.',
        { cause: err }
      );
    }
    if ((isFinanceModule(module) || isCostAllocationModule(module)) && (code === '42P01' || code === '42703')) {
      const healedFinance = isFinanceModule(module) ? await ensureFinanceSchemaOnDemand() : false;
      const healedCost =
        isCostAllocationModule(module) || isCostMasterModule(module)
          ? await ensureCostAllocationSchemaOnDemand()
          : false;
      if (healedFinance || healedCost) {
        return await operation();
      }
      throw new HttpStatusError(
        503,
        'Finance or Cost Allocation database tables are not initialized yet. Please retry after schema update.',
        { cause: err }
      );
    }
    throw err;
  }
}

export async function listFormRecordsSql(actor: BackendActor, module: FormModuleKey) {
  const formKey = MODULE_TO_FORM_KEY[module];
  if (isCostMasterModule(module)) {
    const hidden = Array.isArray(actor.hiddenForms) ? actor.hiddenForms : [];
    if (hidden.includes('financeCostCentres')) {
      throw new HttpStatusError(403, 'Access denied: Cost Categories & Centres are hidden for your role.');
    }
  } else if (formKey && !canAccessForm(actor, formKey)) {
    throw new HttpStatusError(403, 'Access denied: This form is not assigned to your role.');
  }

  const table = FORM_MODULE_TABLES[module] as any;
  const scopeFilter =
    actor.role === 'admin' && actor.ownerUid === actor.uid
      ? or(eq(table.ownerUid, actor.ownerUid), isNull(table.ownerUid))
      : eq(table.ownerUid, actor.ownerUid);

  try {
    const rows = (await withLandRecordsSchemaRecovery(module, () =>
      sqlDb
        .select()
        .from(table)
        .where(scopeFilter)
        .orderBy(desc(table.createdAt))
    )) as Record<string, any>[];

    return rows
      .filter((r) => canReadFormRow(actor, module, r))
      .map(serializeFormRow);
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42703') {
      try {
        const fallbackRows = await selectExistingColumnsFallback(table, scopeFilter);
        if (fallbackRows) {
          console.warn(
            `Loaded ${module} using existing-column fallback because new schema columns are pending migration.`
          );
          return fallbackRows
            .filter((r) => canReadFormRow(actor, module, r))
            .map(serializeFormRow);
        }
      } catch (fallbackErr) {
        console.error(`Column-intersection fallback failed loading ${module}:`, fallbackErr);
      }
    }
    if (err instanceof HttpStatusError) {
      throw err;
    }
    if (code === '42P01' || code === '42703') {
      console.error(`Missing table or column loading ${module} (${code}):`, err);
      throw new HttpStatusError(
        503,
        'Cloud SQL database tables or columns are not initialized yet. Please run schema setup and retry.',
        { cause: err }
      );
    }
    if (code === '42501') {
      console.error(`Database permission denied loading ${module}:`, err);
      throw new HttpStatusError(
        503,
        `Cloud SQL permission denied while loading ${module}. Grant SELECT privilege to the database user.`,
        { cause: err }
      );
    }
    if (isTransientSqlError(err)) {
      console.warn(`Transient Cloud SQL error loading ${module}:`, err);
      throw new HttpStatusError(
        503,
        'Cloud SQL connection was temporarily interrupted. Please retry in a moment.',
        { cause: err }
      );
    }
    console.error(`Database query failed loading ${module}:`, err);
    throw new Error(`Unable to load ${module} records right now.`, { cause: err });
  }
}

export async function listAllModulesForActorSql(
  actor: BackendActor,
  excludeModules: ModuleKey[] = []
) {
  const excluded = new Set<ModuleKey>(excludeModules);
  const result: Record<ModuleKey, any[]> = {
    beneficiaries: [],
    landRecords: [],
    activities: [],
    trainings: [],
    nutritionLogs: [],
    convergences: [],
    sprinklers: [],
    cropDemoRecords: [],
    waterBudgets: [],
    netPlans: [],
    rainfallLogs: [],
    dugwellLogs: [],
    waterStorageStructures: [],
    swcWorks: [],
    cropCuttingLogs: [],
    financeGrants: [],
    financeBudgets: [],
    financeExpenses: [],
    financeMasters: [],
    financeBeneficiaryAccounts: [],
    financeVendorAccounts: [],
    financeWorkOrders: [],
    financePurchaseOrders: [],
    costCategories: [],
    costCentres: [],
    inventoryGodowns: [],
    inventoryItems: [],
    inventoryStockEntries: [],
    inventoryTransfers: [],
    inventoryAllocations: [],
    kharifCropSurveys: [],
    rabiCropSurveys: [],
    zaidCropSurveys: [],
  };
  const errors: Partial<Record<ModuleKey, string>> = {};

  const targetModules = ALL_MODULE_KEYS.filter((m) => !excluded.has(m));
  let first5xxError: HttpStatusError | null = null;
  let successCount = 0;
  const CONCURRENCY = 2;
  for (let i = 0; i < targetModules.length; i += CONCURRENCY) {
    const batch = targetModules.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (mod) => {
        try {
          if (mod === 'beneficiaries') {
            result.beneficiaries = await listBeneficiariesForActor(actor);
          } else {
            result[mod] = await listFormRecordsSql(actor, mod);
          }
          successCount += 1;
        } catch (err: any) {
          if (isTransientSqlError(err) || extractSqlErrorCode(err) === '28P01') {
            console.warn(`Transient Cloud SQL error loading ${mod}:`, err);
            throw new HttpStatusError(
              503,
              'Cloud SQL connection was temporarily interrupted. Please retry in a moment.'
            );
          }
          if (err instanceof HttpStatusError) {
            if (err.status >= 500 && !first5xxError) {
              first5xxError = err;
            }
            errors[mod] = err.message;
            return;
          }
          console.error(`Failed to load ${mod} records from Cloud SQL:`, err);
          errors[mod] = `Unable to load ${mod} records right now.`;
        }
      })
    );
  }

  if (successCount === 0 && first5xxError) {
    throw first5xxError;
  }

  return { ...result, _errors: errors };
}

export async function listModuleRecordsSql(actor: BackendActor, module: ModuleKey) {
  if (module === 'beneficiaries') {
    return listBeneficiariesForActor(actor);
  }
  return listFormRecordsSql(actor, module);
}

function normalizeDugwellYearFY(raw: unknown): string {
  const s = String(raw || '').trim();
  const match = /^(\d{4})(?:\s*[-/]\s*(\d{2,4}))?$/.exec(s);
  if (match) {
    const start = Number(match[1]);
    if (Number.isFinite(start) && start >= 1900 && start <= 2200) {
      const endTwo = String((start + 1) % 100).padStart(2, '0');
      return `${start}-${endTwo}`;
    }
  }
  return s.toLowerCase();
}

function extractDugwellMonth(dateTimeStr: unknown): number | null {
  const s = String(dateTimeStr || '').trim();
  if (s.length < 7) return null;
  const parts = s.slice(0, 10).split('-');
  if (parts.length < 2) return null;
  const m = Number(parts[1]);
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m : null;
}

function normalizeDugwellOwnership(raw: unknown, ownerName?: unknown): string {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'community' || s === 'individual') return s;
  if (String(ownerName || '').trim().toLowerCase() === 'community') return 'community';
  return s;
}

function hasDugwellSubstantiveReading(row: Record<string, unknown>): boolean {
  return Boolean(
    String(row.depthToWaterMpM || '').trim() ||
      String(row.waterLevelBglM || '').trim() ||
      String(row.waterColumnM || '').trim() ||
      String(row.wellStatus || '').trim() ||
      String(row.waterQualityRemarks || '').trim()
  );
}

const DUGWELL_MONTH_NAMES = [
  '',
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

async function assertNoDuplicateDugwellMeasurementSql(
  ownerUid: string,
  mutableCols: Record<string, unknown>,
  excludeId?: string
): Promise<void> {
  const village = String(mutableCols.village || '').trim();
  const villageNorm = village.toLowerCase().replace(/\s+/g, ' ');
  const yearFY = normalizeDugwellYearFY(mutableCols.hydrologicalYear);
  // Skip validation for static Baseline Inventory-only saves (no hydrological year)
  if (!villageNorm || !yearFY) return;

  const dataObj =
    mutableCols.dugwellData && typeof mutableCols.dugwellData === 'object'
      ? (mutableCols.dugwellData as Record<string, unknown>)
      : {};
  const incomingWells = Array.isArray(dataObj.baselineWells)
    ? (dataObj.baselineWells as Array<Record<string, unknown>>)
    : [];
  const incomingLogs = Array.isArray(dataObj.measurementLogs)
    ? (dataObj.measurementLogs as Array<Record<string, unknown>>)
    : [];

  if (incomingLogs.length === 0) return;

  const incomingWellMap = new Map<string, Record<string, unknown>>();
  for (const w of incomingWells) {
    if (!w || typeof w !== 'object') continue;
    const code = String(w.wellCode || '').trim().toUpperCase();
    if (code) incomingWellMap.set(code, w);
  }

  const fallbackMonth =
    incomingLogs.map((l) => extractDugwellMonth(l?.observationDateTime)).find((m) => m !== null) ||
    null;

  const incomingKeys = new Set<string>();
  const incomingEntries: Array<{
    wellCode: string;
    ownershipKey: string;
    monthNum: number;
    exactKey: string;
    legacyKey: string;
  }> = [];

  for (const row of incomingLogs) {
    if (!row || typeof row !== 'object' || !hasDugwellSubstantiveReading(row)) continue;
    const wellCode = String(row.wellCode || '').trim().toUpperCase();
    if (!wellCode) continue;
    const monthNum = extractDugwellMonth(row.observationDateTime) ?? fallbackMonth;
    if (!monthNum) continue;
    const matchedWell = incomingWellMap.get(wellCode);
    const ownershipKey = normalizeDugwellOwnership(matchedWell?.ownership, matchedWell?.ownerName);
    const exactKey = `${villageNorm}|${wellCode}|${ownershipKey}|${yearFY}|${monthNum}`;
    const legacyKey = `${villageNorm}|${wellCode}||${yearFY}|${monthNum}`;
    if (incomingKeys.has(exactKey)) {
      const monthName = DUGWELL_MONTH_NAMES[monthNum] || `Month ${monthNum}`;
      const ownershipLabel =
        ownershipKey === 'community'
          ? 'Community'
          : ownershipKey === 'individual'
            ? 'Individual'
            : 'Unspecified';
      throw new HttpStatusError(
        409,
        `Duplicate Water Level Measurement Log entry blocked: Well ${wellCode} (${ownershipLabel}) appears more than once for ${village} in ${monthName} ${yearFY}.`
      );
    }
    incomingKeys.add(exactKey);
    incomingEntries.push({ wellCode, ownershipKey, monthNum, exactKey, legacyKey });
  }

  if (incomingEntries.length === 0) return;

  const existingRows = await sqlDb
    .select({
      id: dugwellLogs.id,
      village: dugwellLogs.village,
      hydrologicalYear: dugwellLogs.hydrologicalYear,
      dugwellData: dugwellLogs.dugwellData,
    })
    .from(dugwellLogs)
    .where(eq(dugwellLogs.ownerUid, ownerUid));

  const savedKeys = new Set<string>();
  for (const rec of existingRows) {
    if (excludeId && rec.id === excludeId) continue;
    const recVillageNorm = String(rec.village || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (recVillageNorm !== villageNorm) continue;
    const recYearFY = normalizeDugwellYearFY(rec.hydrologicalYear);
    if (!recYearFY || recYearFY !== yearFY) continue;

    const recData =
      rec.dugwellData && typeof rec.dugwellData === 'object'
        ? (rec.dugwellData as Record<string, unknown>)
        : {};
    const recWells = Array.isArray(recData.baselineWells)
      ? (recData.baselineWells as Array<Record<string, unknown>>)
      : [];
    const recLogs = Array.isArray(recData.measurementLogs)
      ? (recData.measurementLogs as Array<Record<string, unknown>>)
      : [];

    const recWellMap = new Map<string, Record<string, unknown>>();
    for (const w of recWells) {
      if (!w || typeof w !== 'object') continue;
      const code = String(w.wellCode || '').trim().toUpperCase();
      if (code) recWellMap.set(code, w);
    }

    const recFallbackMonth =
      recLogs.map((l) => extractDugwellMonth(l?.observationDateTime)).find((m) => m !== null) ||
      null;

    for (const savedRow of recLogs) {
      if (!savedRow || typeof savedRow !== 'object' || !hasDugwellSubstantiveReading(savedRow)) {
        continue;
      }
      const code = String(savedRow.wellCode || '').trim().toUpperCase();
      if (!code) continue;
      const mNum = extractDugwellMonth(savedRow.observationDateTime) ?? recFallbackMonth;
      if (!mNum) continue;
      const matched = recWellMap.get(code);
      const ownershipKey = normalizeDugwellOwnership(matched?.ownership, matched?.ownerName);
      savedKeys.add(`${villageNorm}|${code}|${ownershipKey}|${recYearFY}|${mNum}`);
      if (!ownershipKey) {
        savedKeys.add(`${villageNorm}|${code}||${recYearFY}|${mNum}`);
      }
    }
  }

  for (const entry of incomingEntries) {
    if (savedKeys.has(entry.exactKey) || (entry.ownershipKey && savedKeys.has(entry.legacyKey))) {
      const monthName = DUGWELL_MONTH_NAMES[entry.monthNum] || `Month ${entry.monthNum}`;
      const ownershipLabel =
        entry.ownershipKey === 'community'
          ? 'Community'
          : entry.ownershipKey === 'individual'
            ? 'Individual'
            : 'Unspecified';
      throw new HttpStatusError(
        409,
        `Duplicate Water Level Measurement Log entry blocked: Well ${entry.wellCode} (${ownershipLabel}) is already recorded for ${village} in ${monthName} ${yearFY}.`
      );
    }
  }
}

async function assertNoDuplicateBeneficiaryAccountSql(
  ownerUid: string,
  params: {
    aadhaarNo: string;
    panNumber: string;
    accountNumber: string;
    excludeId?: string;
  }
): Promise<void> {
  const cleanAadhaar = params.aadhaarNo.replace(/\D/g, '');
  const cleanPan = params.panNumber.trim().toUpperCase();
  const cleanAccount = params.accountNumber.replace(/\D/g, '');

  const matchConds = [];
  if (cleanAadhaar) {
    matchConds.push(
      sql`REGEXP_REPLACE(${financeBeneficiaryAccounts.aadhaarNo}, '[^0-9]', '', 'g') = ${cleanAadhaar}`
    );
  }
  if (cleanPan) {
    matchConds.push(sql`UPPER(TRIM(${financeBeneficiaryAccounts.panNumber})) = ${cleanPan}`);
  }
  if (cleanAccount) {
    matchConds.push(
      sql`REGEXP_REPLACE(${financeBeneficiaryAccounts.accountNumber}, '[^0-9]', '', 'g') = ${cleanAccount}`
    );
  }

  if (matchConds.length === 0) return;

  const whereConds = [eq(financeBeneficiaryAccounts.ownerUid, ownerUid), or(...matchConds)];
  if (params.excludeId) {
    whereConds.push(ne(financeBeneficiaryAccounts.id, params.excludeId));
  }

  const conflicts = await withLandRecordsSchemaRecovery('financeBeneficiaryAccounts', () =>
    sqlDb
      .select({
        id: financeBeneficiaryAccounts.id,
        beneficiaryName: financeBeneficiaryAccounts.beneficiaryName,
        beneficiaryUniqueId: financeBeneficiaryAccounts.beneficiaryUniqueId,
        aadhaarNo: financeBeneficiaryAccounts.aadhaarNo,
        panNumber: financeBeneficiaryAccounts.panNumber,
        accountNumber: financeBeneficiaryAccounts.accountNumber,
      })
      .from(financeBeneficiaryAccounts)
      .where(and(...whereConds))
      .limit(5)
  );

  if (conflicts.length === 0) return;

  const formatHolder = (row: (typeof conflicts)[number]) => {
    const name = row.beneficiaryName?.trim() || 'another beneficiary';
    const uid = row.beneficiaryUniqueId?.trim() || '';
    return uid ? `${name} (#${uid})` : name;
  };

  const reasons: string[] = [];
  if (cleanAadhaar) {
    const dup = conflicts.find(
      (r) => String(r.aadhaarNo || '').replace(/\D/g, '') === cleanAadhaar
    );
    if (dup) {
      reasons.push(`Aadhaar Number (${cleanAadhaar}) is already registered for ${formatHolder(dup)}`);
    }
  }
  if (cleanPan) {
    const dup = conflicts.find((r) => String(r.panNumber || '').trim().toUpperCase() === cleanPan);
    if (dup) {
      reasons.push(`PAN Number (${cleanPan}) is already registered for ${formatHolder(dup)}`);
    }
  }
  if (cleanAccount) {
    const dup = conflicts.find(
      (r) => String(r.accountNumber || '').replace(/\D/g, '') === cleanAccount
    );
    if (dup) {
      reasons.push(
        `Bank Account Number (${cleanAccount}) is already registered for ${formatHolder(dup)}`
      );
    }
  }

  if (reasons.length > 0) {
    throw new HttpStatusError(409, `Duplicate Beneficiary Account blocked: ${reasons.join(' · ')}.`);
  }
}

async function assertNoDuplicateVendorAccountSql(
  ownerUid: string,
  params: {
    aadhaarNo: string;
    panNumber: string;
    bankAccountNumber: string;
    excludeId?: string;
  }
): Promise<void> {
  const cleanAadhaar = params.aadhaarNo.replace(/\D/g, '');
  const cleanPan = params.panNumber.trim().toUpperCase();
  const cleanAccount = params.bankAccountNumber.replace(/\D/g, '');

  const matchConds = [];
  if (cleanAadhaar) {
    matchConds.push(
      sql`REGEXP_REPLACE(${financeVendorAccounts.aadhaarNo}, '[^0-9]', '', 'g') = ${cleanAadhaar}`
    );
  }
  if (cleanPan) {
    matchConds.push(sql`UPPER(TRIM(${financeVendorAccounts.panNumber})) = ${cleanPan}`);
  }
  if (cleanAccount) {
    matchConds.push(
      sql`REGEXP_REPLACE(${financeVendorAccounts.bankAccountNumber}, '[^0-9]', '', 'g') = ${cleanAccount}`
    );
  }

  if (matchConds.length === 0) return;

  const whereConds = [eq(financeVendorAccounts.ownerUid, ownerUid), or(...matchConds)];
  if (params.excludeId) {
    whereConds.push(ne(financeVendorAccounts.id, params.excludeId));
  }

  const conflicts = await withLandRecordsSchemaRecovery('financeVendorAccounts', () =>
    sqlDb
      .select({
        id: financeVendorAccounts.id,
        legalName: financeVendorAccounts.legalName,
        tradeName: financeVendorAccounts.tradeName,
        uniqueId: financeVendorAccounts.uniqueId,
        aadhaarNo: financeVendorAccounts.aadhaarNo,
        panNumber: financeVendorAccounts.panNumber,
        bankAccountNumber: financeVendorAccounts.bankAccountNumber,
      })
      .from(financeVendorAccounts)
      .where(and(...whereConds))
      .limit(5)
  );

  if (conflicts.length === 0) return;

  const formatHolder = (row: (typeof conflicts)[number]) => {
    const name = row.tradeName?.trim() || row.legalName?.trim() || 'another vendor';
    const uid = row.uniqueId?.trim() || '';
    return uid ? `${name} (#${uid})` : name;
  };

  const reasons: string[] = [];
  if (cleanPan) {
    const dup = conflicts.find((r) => String(r.panNumber || '').trim().toUpperCase() === cleanPan);
    if (dup) {
      reasons.push(`PAN Number (${cleanPan}) is already registered for ${formatHolder(dup)}`);
    }
  }
  if (cleanAadhaar) {
    const dup = conflicts.find(
      (r) => String(r.aadhaarNo || '').replace(/\D/g, '') === cleanAadhaar
    );
    if (dup) {
      reasons.push(`Aadhaar Number (${cleanAadhaar}) is already registered for ${formatHolder(dup)}`);
    }
  }
  if (cleanAccount) {
    const dup = conflicts.find(
      (r) => String(r.bankAccountNumber || '').replace(/\D/g, '') === cleanAccount
    );
    if (dup) {
      reasons.push(
        `Bank Account Number (${cleanAccount}) is already registered for ${formatHolder(dup)}`
      );
    }
  }

  if (reasons.length > 0) {
    throw new HttpStatusError(409, `Duplicate Vendor Account blocked: ${reasons.join(' · ')}.`);
  }
}

async function assertMixedIntercroppingCultivableAreaSql(
  ownerUid: string,
  mutableCols: Record<string, unknown>
): Promise<void> {
  const fd =
    mutableCols.formData && typeof mutableCols.formData === 'object'
      ? (mutableCols.formData as Record<string, unknown>)
      : null;
  if (!fd || fd.relatedFormKey !== 'mixed_intercropping') return;

  const area = Number(fd.areaUnderMixedCroppingHa ?? 0);
  const landRecordId = String(fd.landRecordId || '').trim();
  const uniqueId = String(mutableCols.uniqueId || '').trim();

  if (landRecordId) {
    const rows = (await withLandRecordsSchemaRecovery('landRecords', () =>
      sqlDb
        .select({
          cultivableAreaHa: landRecords.cultivableAreaHa,
          ownerUid: landRecords.ownerUid,
        })
        .from(landRecords)
        .where(eq(landRecords.id, landRecordId))
        .limit(1)
    )) as Array<{ cultivableAreaHa?: number | null; ownerUid?: string | null }>;
    const lr = rows[0];
    if (lr && (!lr.ownerUid || lr.ownerUid === ownerUid)) {
      const limit = Number(lr.cultivableAreaHa) || 0;
      if (limit > 0 && area > limit) {
        throw new HttpStatusError(
          400,
          `Area Under Mixed/Inter Cropping (${area} ha) exceeds selected Khasra Cultivable Area (${limit} ha).`
        );
      }
      return;
    }
  }

  if (uniqueId) {
    const lrRows = (await withLandRecordsSchemaRecovery('landRecords', () =>
      sqlDb
        .select({
          cultivableAreaHa: landRecords.cultivableAreaHa,
          ownerUid: landRecords.ownerUid,
        })
        .from(landRecords)
        .where(
          and(
            eq(landRecords.uniqueId, uniqueId),
            or(eq(landRecords.ownerUid, ownerUid), isNull(landRecords.ownerUid))
          )
        )
    )) as Array<{ cultivableAreaHa?: number | null }>;
    if (lrRows.length > 0) {
      const totalCultivable = lrRows.reduce(
        (sum, r) => sum + (Number(r.cultivableAreaHa) || 0),
        0
      );
      if (totalCultivable > 0 && area > totalCultivable) {
        throw new HttpStatusError(
          400,
          `Area Under Mixed/Inter Cropping (${area} ha) exceeds farmer's Cultivable Area (${Number(
            totalCultivable.toFixed(4)
          )} ha).`
        );
      }
    }
  }
}

export async function createModuleRecordSql(
  actor: BackendActor,
  module: ModuleKey,
  body: Record<string, unknown>
) {
  if (module === 'beneficiaries') {
    return createBeneficiaryForActor(actor, body);
  }

  if (actor.role !== 'admin' && actor.accessMode === 'view_only') {
    throw new HttpStatusError(
      403,
      'Data entry permission is deactivated for your account (View Only).'
    );
  }
  const perms = getEffectivePermissions(actor);
  if (!perms.canCreateRecords) {
    throw new HttpStatusError(403, 'Your role or form permissions do not allow creating records.');
  }

  const formKey = MODULE_TO_FORM_KEY[module];
  if (formKey && !canEditForm(actor, formKey)) {
    throw new HttpStatusError(
      403,
      'This form is set to View Only or Hidden in your assigned permissions. You cannot add new records here.'
    );
  }

  const bodyFormData =
    body.formData && typeof body.formData === 'object'
      ? (body.formData as Record<string, unknown>)
      : null;
  const craRelatedKey = asString(bodyFormData?.relatedFormKey, '', 80);
  const effectiveUiFormKey =
    module === 'activities'
      ? craRelatedKey === 'soil_health_card_reports' ||
        String(body.theme || '').toLowerCase().includes('soil')
        ? 'cra:soil_health_card_reports'
        : craRelatedKey === 'mixed_intercropping' ||
            String(body.theme || '').toLowerCase().includes('mixed')
          ? 'cra:mixed_intercropping'
          : craRelatedKey === 'organic_fertilizers_formulations' ||
              String(body.activityName || '').toLowerCase().includes('organic fertilizers')
            ? 'cra:organic_fertilizers_formulations'
            : 'cra:crop_rotation_practices'
      : formKey;

  const requestedOrderScope = isOrderModule(module)
    ? normalizeLocationScopeType(body.locationScopeType, 'Project Village')
    : 'Project Village';
  const skipMandatoryVillage =
    (isFinanceModule(module) && !isOrderModule(module)) ||
    isInventoryModule(module) ||
    (isOrderModule(module) && requestedOrderScope === 'Office Level');

  await enforceFormAccessAndValidationSql({
    actor,
    formKey: effectiveUiFormKey,
    payload: body,
    isPartialUpdate: false,
    skipFields: skipMandatoryVillage ? ['village', 'villageName'] : undefined,
  });
  const village = asString(body.village ?? body.villageName, '', 120);
  if (!skipMandatoryVillage && !village) {
    throw new HttpStatusError(400, 'A valid village must be selected.');
  }

  const targetOrgId = asOptionalString(body.organizationId, 128);
  if (targetOrgId && !orgAllowedForActor(actor, targetOrgId)) {
    throw new HttpStatusError(
      403,
      'Access denied. Please select one of your assigned organizations before submitting this form.'
    );
  }

  const targetProjectId = asOptionalString(body.projectId, 128);
  const isAllProjectsVendor = isVendorAllProjectsRow(module, targetProjectId);
  const isOrgWideCostMaster =
    isCostMasterModule(module) && (!targetProjectId || targetProjectId === ALL_PROJECTS_SCOPE_ID);
  if (isAllProjectsVendor || isOrgWideCostMaster) {
    if (!canManageAllProjectsScope(actor)) {
      throw new HttpStatusError(
        403,
        'Access denied. Only users with organization-wide project access can manage organization-wide records.'
      );
    }
  } else if (!projectAllowedForActor(actor, targetProjectId)) {
    throw new HttpStatusError(
      403,
      'Access denied. Please select one of your assigned projects before submitting this form.'
    );
  }

  if (!skipMandatoryVillage && !villageAllowedForActor(actor, village)) {
    throw new HttpStatusError(
      403,
      actor.role === 'field_worker'
        ? `Field Workers can view records of all project villages, but can only submit forms for their own assigned village(s) (${actor.assignedVillages.join(', ')}).`
        : `Access denied. Your account is not authorized to submit records for ${village}.`
    );
  }

  let resolvedBody: Record<string, any> = isAllProjectsVendor
    ? {
        ...body,
        projectId: ALL_PROJECTS_SCOPE_ID,
        projectName: 'All Projects',
      }
    : { ...body };
  if (module === 'landRecords') {
    resolvedBody = await enrichLandRecordPayloadWithBeneficiary(actor, resolvedBody);
  } else if (module === 'trainings') {
    resolvedBody = await enrichTrainingMeetingPayload(actor, resolvedBody);
  } else {
    resolvedBody = await enforceBeneficiaryMasterFieldsSql(actor, module, resolvedBody);
    if (module === 'netPlans') {
      resolvedBody = await enrichNetPlanPayloadWithLandRecord(actor, resolvedBody);
    }
  }

  const table = FORM_MODULE_TABLES[module] as any;
  const cleanId =
    asString(resolvedBody.id, '', 128).replace(/[^a-zA-Z0-9_-]/g, '_') || crypto.randomUUID();
  const mutableCols = buildFormMutableColumns(module, { ...resolvedBody, village });

  if (module === 'activities') {
    await assertMixedIntercroppingCultivableAreaSql(actor.ownerUid, mutableCols);
  } else if (module === 'dugwellLogs') {
    await assertNoDuplicateDugwellMeasurementSql(actor.ownerUid, mutableCols as Record<string, unknown>);
  } else if (module === 'financeBeneficiaryAccounts') {
    await assertNoDuplicateBeneficiaryAccountSql(actor.ownerUid, {
      aadhaarNo: String((mutableCols as Record<string, unknown>).aadhaarNo || ''),
      panNumber: String((mutableCols as Record<string, unknown>).panNumber || ''),
      accountNumber: String((mutableCols as Record<string, unknown>).accountNumber || ''),
    });
  } else if (module === 'financeVendorAccounts') {
    await assertNoDuplicateVendorAccountSql(actor.ownerUid, {
      aadhaarNo: String((mutableCols as Record<string, unknown>).aadhaarNo || ''),
      panNumber: String((mutableCols as Record<string, unknown>).panNumber || ''),
      bankAccountNumber: String((mutableCols as Record<string, unknown>).bankAccountNumber || ''),
    });
  } else if (module === 'costCategories') {
    await assertNoDuplicateCostCategorySql(actor.ownerUid, targetOrgId, String(mutableCols.name || ''));
    await resolveCostMasterOfficeScopeSql(
      actor,
      targetOrgId,
      targetProjectId,
      mutableCols,
      resolvedBody
    );
  } else if (module === 'costCentres') {
    await assertAndResolveCostCentreParentSql(
      actor,
      actor.ownerUid,
      targetOrgId,
      mutableCols
    );
    await resolveCostMasterOfficeScopeSql(
      actor,
      targetOrgId,
      targetProjectId,
      mutableCols,
      resolvedBody
    );
  } else if (isInventoryModule(module)) {
    await validateInventoryMutationSql(
      actor,
      actor.ownerUid,
      module,
      targetOrgId,
      mutableCols,
      undefined,
      resolvedBody
    );
  } else if (isOrderModule(module)) {
    await validateWorkOrPurchaseOrderMutationSql(
      actor,
      actor.ownerUid,
      module,
      resolvedBody,
      targetOrgId,
      targetProjectId,
      village,
      mutableCols
    );
  }

  if (isCostAllocationModule(module)) {
    await resolveOptionalCostAllocationSql(
      actor,
      actor.ownerUid,
      targetOrgId,
      mutableCols
    );
  }

  const effectiveVillageForAudit =
    mutableCols.locationScopeType === 'Office Level' ? '' : String(mutableCols.village ?? village);

  const effectiveResolvedBody =
    module === 'inventoryTransfers' && mutableCols.fromProjectId
      ? {
          ...resolvedBody,
          projectId: mutableCols.fromProjectId,
          projectName: mutableCols.fromProjectName || resolvedBody.projectName,
        }
      : isOrderModule(module)
        ? {
            ...resolvedBody,
            entryDate:
              asString(resolvedBody.entryDate, '', 40) ||
              String(mutableCols.workOrderDate || mutableCols.poDate || ''),
            month:
              asString(resolvedBody.month, '', 40) ||
              String(mutableCols.workOrderDate || mutableCols.poDate || '').slice(0, 7),
          }
        : resolvedBody;

  const values = {
    id: cleanId,
    ...buildAuditGeoCreateColumns(actor, effectiveResolvedBody, effectiveVillageForAudit),
    ...mutableCols,
  };

  const insertedRows = (await withLandRecordsSchemaRecovery(module, () =>
    sqlDb.insert(table).values(values).returning()
  )) as Record<string, any>[];
  const savedRow = insertedRows[0];

  if (savedRow && isInventoryModule(module)) {
    await syncFixedAssetLocationAfterInventoryWriteSql(actor.ownerUid, module, savedRow);
  }

  return serializeFormRow(savedRow);
}

async function assertNoDuplicateCostCategorySql(
  ownerUid: string,
  organizationId: string | null,
  name: string,
  excludeId?: string
): Promise<void> {
  const cleanName = name.trim().toLowerCase();
  if (!cleanName) return;
  const rows = (await withLandRecordsSchemaRecovery('costCategories', () =>
    sqlDb
      .select({
        id: costCategories.id,
        name: costCategories.name,
        organizationId: costCategories.organizationId,
      })
      .from(costCategories)
      .where(or(eq(costCategories.ownerUid, ownerUid), isNull(costCategories.ownerUid)))
  )) as Array<{ id: string; name: string; organizationId: string | null }>;

  const targetOrg = (organizationId || '').trim();
  const conflict = rows.find((row) => {
    if (excludeId && row.id === excludeId) return false;
    const rowOrg = (row.organizationId || '').trim();
    if (targetOrg && rowOrg && rowOrg !== targetOrg) return false;
    if (!targetOrg && rowOrg) return false;
    return row.name.trim().toLowerCase() === cleanName;
  });

  if (conflict) {
    throw new HttpStatusError(
      409,
      `Cost Category "${conflict.name}" already exists in this organization.`
    );
  }
}

async function assertAndResolveCostCentreParentSql(
  actor: BackendActor,
  ownerUid: string,
  targetOrgId: string | null,
  mutableCols: Record<string, unknown>,
  existingRow?: Record<string, any>
): Promise<void> {
  const costCategoryId = String(mutableCols.costCategoryId || '').trim();
  const parentRows = (await withLandRecordsSchemaRecovery('costCategories', () =>
    sqlDb
      .select()
      .from(costCategories)
      .where(eq(costCategories.id, costCategoryId))
      .limit(1)
  )) as Record<string, any>[];
  const parent = parentRows[0];
  if (!parent) {
    throw new HttpStatusError(400, 'Selected Cost Category does not exist.');
  }
  if (!matchesOwnerScope(actor, parent.ownerUid, parent.createdByUid)) {
    throw new HttpStatusError(403, 'Access denied to selected Cost Category workspace.');
  }
  if (!orgAllowedForActor(actor, parent.organizationId)) {
    throw new HttpStatusError(403, 'Selected Cost Category belongs to another organization.');
  }
  const parentOrg = String(parent.organizationId || '').trim();
  const centreOrg = String(targetOrgId || '').trim();
  if (parentOrg && centreOrg && parentOrg !== centreOrg) {
    throw new HttpStatusError(
      400,
      'Cost Centre organization must match the selected Cost Category organization.'
    );
  }
  const parentChanged = !existingRow || String(existingRow.costCategoryId || '') !== parent.id;
  if (parentChanged && String(parent.status || 'Active') === 'Inactive') {
    throw new HttpStatusError(
      400,
      `Cannot link Cost Centre to Inactive Cost Category "${parent.name}".`
    );
  }

  const centreName = String(mutableCols.name || '').trim().toLowerCase();
  const siblings = (await withLandRecordsSchemaRecovery('costCentres', () =>
    sqlDb
      .select({ id: costCentres.id, name: costCentres.name })
      .from(costCentres)
      .where(
        and(
          eq(costCentres.costCategoryId, parent.id),
          or(eq(costCentres.ownerUid, ownerUid), isNull(costCentres.ownerUid))
        )
      )
  )) as Array<{ id: string; name: string }>;

  const dup = siblings.find(
    (s) =>
      (!existingRow || s.id !== String(existingRow.id)) &&
      s.name.trim().toLowerCase() === centreName
  );
  if (dup) {
    throw new HttpStatusError(
      409,
      `Cost Centre "${dup.name}" already exists under Cost Category "${parent.name}".`
    );
  }

  mutableCols.costCategoryId = parent.id;
  mutableCols.costCategoryName = String(parent.name || '').trim();
}

async function resolveCostMasterOfficeScopeSql(
  actor: BackendActor,
  targetOrgId: string | null,
  targetProjectId: string | null,
  mutableCols: Record<string, unknown>,
  geoTarget: Record<string, unknown>,
  existingRow?: Record<string, any>
): Promise<void> {
  const scopeType = normalizeLocationScopeType(mutableCols.locationScopeType, 'Project Village');
  if (scopeType !== 'Office Level') {
    clearOfficeFromMutableCols(mutableCols);
    return;
  }
  const officeLevelType = String(mutableCols.officeLevelType || '').trim();
  const officeId = String(mutableCols.officeId || '').trim();
  if (!officeLevelType) {
    throw new HttpStatusError(400, 'Office Level Type is compulsory when Location Scope is Office Level.');
  }
  const office = await resolveOfficeRecordForWriteSql(
    actor,
    officeId,
    officeLevelType,
    targetOrgId,
    targetProjectId,
    true,
    existingRow ? String(existingRow.officeId || '') : undefined
  );
  applyResolvedOfficeToMutableAndGeo(office, mutableCols, geoTarget);
}

async function resolveOptionalCostAllocationSql(
  actor: BackendActor,
  ownerUid: string,
  targetOrgId: string | null,
  mutableCols: Record<string, unknown>,
  existingRow?: Record<string, any>
): Promise<void> {
  const rawCatId = String(mutableCols.costCategoryId || '').trim();
  const rawCentreId = String(mutableCols.costCentreId || '').trim();

  if (!rawCatId && !rawCentreId) {
    mutableCols.costCategoryId = '';
    mutableCols.costCategoryName = '';
    mutableCols.costCentreId = '';
    mutableCols.costCentreName = '';
    return;
  }

  if (rawCentreId) {
    const centreRows = (await withLandRecordsSchemaRecovery('costCentres', () =>
      sqlDb.select().from(costCentres).where(eq(costCentres.id, rawCentreId)).limit(1)
    )) as Record<string, any>[];
    const centre = centreRows[0];
    if (!centre) {
      throw new HttpStatusError(400, 'Selected Cost Centre does not exist.');
    }
    if (!matchesOwnerScope(actor, centre.ownerUid, centre.createdByUid)) {
      throw new HttpStatusError(403, 'Access denied to selected Cost Centre.');
    }
    if (!orgAllowedForActor(actor, centre.organizationId)) {
      throw new HttpStatusError(403, 'Selected Cost Centre belongs to another organization.');
    }
    const centreOrg = String(centre.organizationId || '').trim();
    const rowOrg = String(targetOrgId || '').trim();
    if (centreOrg && rowOrg && centreOrg !== rowOrg) {
      throw new HttpStatusError(400, 'Selected Cost Centre belongs to another organization.');
    }
    if (rawCatId && String(centre.costCategoryId || '') !== rawCatId) {
      throw new HttpStatusError(
        400,
        'Selected Cost Centre does not belong to the chosen Cost Category.'
      );
    }

    const parentCatId = String(centre.costCategoryId || '').trim();
    const catRows = parentCatId
      ? ((await withLandRecordsSchemaRecovery('costCategories', () =>
          sqlDb.select().from(costCategories).where(eq(costCategories.id, parentCatId)).limit(1)
        )) as Record<string, any>[])
      : [];
    const cat = catRows[0];
    if (!cat) {
      throw new HttpStatusError(400, 'Parent Cost Category for selected Cost Centre not found.');
    }
    if (!matchesOwnerScope(actor, cat.ownerUid, cat.createdByUid)) {
      throw new HttpStatusError(403, 'Access denied to parent Cost Category.');
    }

    const isLegacyUnchangedCentre =
      Boolean(existingRow) && String(existingRow?.costCentreId || '') === centre.id;
    const isLegacyUnchangedCat =
      Boolean(existingRow) && String(existingRow?.costCategoryId || '') === cat.id;

    if (!isLegacyUnchangedCentre && String(centre.status || 'Active') === 'Inactive') {
      throw new HttpStatusError(400, `Cost Centre "${centre.name}" is Inactive.`);
    }
    if (!isLegacyUnchangedCat && String(cat.status || 'Active') === 'Inactive') {
      throw new HttpStatusError(400, `Cost Category "${cat.name}" is Inactive.`);
    }

    mutableCols.costCategoryId = cat.id;
    mutableCols.costCategoryName = String(cat.name || '').trim();
    mutableCols.costCentreId = centre.id;
    mutableCols.costCentreName = String(centre.name || '').trim();
    return;
  }

  // Only Cost Category selected (Cost Centre optional / not selected)
  const catRows = (await withLandRecordsSchemaRecovery('costCategories', () =>
    sqlDb.select().from(costCategories).where(eq(costCategories.id, rawCatId)).limit(1)
  )) as Record<string, any>[];
  const cat = catRows[0];
  if (!cat) {
    throw new HttpStatusError(400, 'Selected Cost Category does not exist.');
  }
  if (!matchesOwnerScope(actor, cat.ownerUid, cat.createdByUid)) {
    throw new HttpStatusError(403, 'Access denied to selected Cost Category.');
  }
  if (!orgAllowedForActor(actor, cat.organizationId)) {
    throw new HttpStatusError(403, 'Selected Cost Category belongs to another organization.');
  }
  const catOrg = String(cat.organizationId || '').trim();
  const rowOrg = String(targetOrgId || '').trim();
  if (catOrg && rowOrg && catOrg !== rowOrg) {
    throw new HttpStatusError(400, 'Selected Cost Category belongs to another organization.');
  }
  const isLegacyUnchangedCat =
    Boolean(existingRow) && String(existingRow?.costCategoryId || '') === cat.id;
  if (!isLegacyUnchangedCat && String(cat.status || 'Active') === 'Inactive') {
    throw new HttpStatusError(400, `Cost Category "${cat.name}" is Inactive.`);
  }
  mutableCols.costCategoryId = cat.id;
  mutableCols.costCategoryName = String(cat.name || '').trim();
  mutableCols.costCentreId = '';
  mutableCols.costCentreName = '';
}

interface BeneficiaryMasterLookupRow {
  id: string;
  uniqueId: string;
  familyUniqueId: string | null;
  name: string;
  fatherHusbandName: string;
  gender: string;
  category: string | null;
  hamletTola: string | null;
  aadhaarNo: string | null;
  mobileNo: string | null;
  village: string;
}

async function selectBeneficiaryMasterRowsSafe(
  whereExpr: any,
  limitCount?: number
): Promise<BeneficiaryMasterLookupRow[]> {
  const runFullSelect = () => {
    const q = sqlDb
      .select({
        id: beneficiaries.id,
        uniqueId: beneficiaries.uniqueId,
        familyUniqueId: beneficiaries.familyUniqueId,
        name: beneficiaries.name,
        fatherHusbandName: beneficiaries.fatherHusbandName,
        gender: beneficiaries.gender,
        category: beneficiaries.category,
        hamletTola: beneficiaries.hamletTola,
        aadhaarNo: beneficiaries.aadhaarNo,
        mobileNo: beneficiaries.mobileNo,
        village: beneficiaries.village,
      })
      .from(beneficiaries)
      .where(whereExpr);
    return limitCount ? q.limit(limitCount) : q;
  };

  try {
    return (await runFullSelect()) as BeneficiaryMasterLookupRow[];
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703') {
      const healed = await ensureBeneficiariesSchemaOnDemand();
      if (healed) {
        return (await runFullSelect()) as BeneficiaryMasterLookupRow[];
      }
      if (code === '42703') {
        const existingCols = await getExistingTableColumns(beneficiaries);
        if (existingCols.size > 0 && existingCols.has('unique_id')) {
          const allCols = getTableColumns(beneficiaries) as Record<string, any>;
          const wantedKeys = [
            'id',
            'uniqueId',
            'familyUniqueId',
            'name',
            'fatherHusbandName',
            'gender',
            'category',
            'hamletTola',
            'aadhaarNo',
            'mobileNo',
            'village',
          ];
          const selectShape: Record<string, any> = {};
          for (const key of wantedKeys) {
            const colDef = allCols[key];
            if (colDef && typeof colDef.name === 'string' && existingCols.has(colDef.name)) {
              selectShape[key] = colDef;
            }
          }
          if (selectShape.uniqueId) {
            const fallbackQuery = sqlDb
              .select(selectShape)
              .from(beneficiaries)
              .where(whereExpr);
            const rawRows = (await (limitCount
              ? fallbackQuery.limit(limitCount)
              : fallbackQuery)) as Record<string, any>[];
            return rawRows.map((r) => ({
              id: String(r.id ?? ''),
              uniqueId: String(r.uniqueId ?? ''),
              familyUniqueId: r.familyUniqueId ?? null,
              name: String(r.name ?? ''),
              fatherHusbandName: String(r.fatherHusbandName ?? ''),
              gender: String(r.gender ?? ''),
              category: r.category ?? null,
              hamletTola: r.hamletTola ?? null,
              aadhaarNo: r.aadhaarNo ?? null,
              mobileNo: r.mobileNo ?? null,
              village: String(r.village ?? ''),
            }));
          }
        }
      }
    }
    throw err;
  }
}

async function enrichLandRecordPayloadWithBeneficiary(
  actor: BackendActor,
  body: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const uniqueId = asString(body.uniqueId, '', 120);
  if (!uniqueId) return body;

  const ownerFilter =
    actor.role === 'admin' && actor.ownerUid === actor.uid
      ? or(eq(beneficiaries.ownerUid, actor.ownerUid), isNull(beneficiaries.ownerUid))
      : eq(beneficiaries.ownerUid, actor.ownerUid);

  const matchedRows = await selectBeneficiaryMasterRowsSafe(
    and(ownerFilter, eq(beneficiaries.uniqueId, uniqueId)),
    1
  );

  const master = matchedRows[0];
  if (!master) return body;

  return {
    ...body,
    uniqueId: master.uniqueId || uniqueId,
    familyUniqueId: resolveBeneficiaryFamilyUniqueId({
      familyUniqueId: master.familyUniqueId,
      uniqueId: master.uniqueId || uniqueId,
    }),
    farmerName: master.name || '',
    fatherHusbandName: master.fatherHusbandName || '',
    gender: normalizeLinkedGender(master.gender),
    category: normalizeLinkedCategory(master.category),
  };
}

async function enrichNetPlanPayloadWithLandRecord(
  actor: BackendActor,
  body: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const rawNetPlanData =
    body.netPlanData && typeof body.netPlanData === 'object' && !Array.isArray(body.netPlanData)
      ? (body.netPlanData as Record<string, unknown>)
      : {};
  const landRecordId = asString(rawNetPlanData.landRecordId, '', 128);
  const uniqueId = asString(body.uniqueId, '', 120);
  const khasraNo = asString(body.khasraNo, '', 120);

  if (!landRecordId && (!uniqueId || !khasraNo)) {
    return body;
  }

  const ownerFilter =
    actor.role === 'admin' && actor.ownerUid === actor.uid
      ? or(eq(landRecords.ownerUid, actor.ownerUid), isNull(landRecords.ownerUid))
      : eq(landRecords.ownerUid, actor.ownerUid);

  let matchedRow:
    | {
        id: string;
        khasraNumber: string;
        totalLandHoldingHa: number;
        barrenWastelandNonAgriAreaHa: number;
        bushesScrubLandAreaHa: number;
        stonyLandAreaHa: number;
        fodderPastureAreaHa: number;
      }
    | undefined;

  if (landRecordId) {
    const rows = (await withLandRecordsSchemaRecovery('landRecords', () =>
      sqlDb
        .select({
          id: landRecords.id,
          khasraNumber: landRecords.khasraNumber,
          totalLandHoldingHa: landRecords.totalLandHoldingHa,
          barrenWastelandNonAgriAreaHa: landRecords.barrenWastelandNonAgriAreaHa,
          bushesScrubLandAreaHa: landRecords.bushesScrubLandAreaHa,
          stonyLandAreaHa: landRecords.stonyLandAreaHa,
          fodderPastureAreaHa: landRecords.fodderPastureAreaHa,
        })
        .from(landRecords)
        .where(and(ownerFilter, eq(landRecords.id, landRecordId)))
        .limit(1)
    )) as Array<{
      id: string;
      khasraNumber: string;
      totalLandHoldingHa: number;
      barrenWastelandNonAgriAreaHa: number;
      bushesScrubLandAreaHa: number;
      stonyLandAreaHa: number;
      fodderPastureAreaHa: number;
    }>;
    matchedRow = rows[0];
  }

  if (!matchedRow && uniqueId && khasraNo) {
    const rows = (await withLandRecordsSchemaRecovery('landRecords', () =>
      sqlDb
        .select({
          id: landRecords.id,
          khasraNumber: landRecords.khasraNumber,
          totalLandHoldingHa: landRecords.totalLandHoldingHa,
          barrenWastelandNonAgriAreaHa: landRecords.barrenWastelandNonAgriAreaHa,
          bushesScrubLandAreaHa: landRecords.bushesScrubLandAreaHa,
          stonyLandAreaHa: landRecords.stonyLandAreaHa,
          fodderPastureAreaHa: landRecords.fodderPastureAreaHa,
        })
        .from(landRecords)
        .where(and(ownerFilter, eq(landRecords.uniqueId, uniqueId)))
    )) as Array<{
      id: string;
      khasraNumber: string;
      totalLandHoldingHa: number;
      barrenWastelandNonAgriAreaHa: number;
      bushesScrubLandAreaHa: number;
      stonyLandAreaHa: number;
      fodderPastureAreaHa: number;
    }>;
    const targetKhasra = khasraNo.trim().toLowerCase();
    matchedRow = rows.find(
      (r) => String(r.khasraNumber || '').trim().toLowerCase() === targetKhasra
    );
  }

  if (!matchedRow) {
    return body;
  }

  const totalAreaHa = Number(asNumber(matchedRow.totalLandHoldingHa).toFixed(3));
  const wastelandHa = Number(asNumber(matchedRow.barrenWastelandNonAgriAreaHa).toFixed(3));
  const bushesHa = Number(asNumber(matchedRow.bushesScrubLandAreaHa).toFixed(3));
  const stonyHa = Number(asNumber(matchedRow.stonyLandAreaHa).toFixed(3));
  const fodderHa = Number(asNumber(matchedRow.fodderPastureAreaHa).toFixed(3));

  return {
    ...body,
    khasraNo: matchedRow.khasraNumber || khasraNo,
    totalAreaHa,
    wastelandHa,
    _landRecordLinked: true,
    netPlanData: {
      ...rawNetPlanData,
      landRecordId: matchedRow.id,
      wastelandBreakdown: {
        bushesLandHa: String(bushesHa),
        stonyLandHa: String(stonyHa),
        grazingLandHa: String(fodderHa),
      },
    },
  };
}

async function enforceBeneficiaryMasterFieldsSql(
  actor: BackendActor,
  module: FormModuleKey,
  body: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const trackedModules = new Set<FormModuleKey>([
    'activities',
    'nutritionLogs',
    'sprinklers',
    'cropDemoRecords',
    'netPlans',
    'waterStorageStructures',
    'swcWorks',
    'kharifCropSurveys',
    'rabiCropSurveys',
    'zaidCropSurveys',
    'financeBeneficiaryAccounts',
  ]);
  if (!trackedModules.has(module)) return body;

  const lookupUniqueId =
    module === 'financeBeneficiaryAccounts'
      ? asString(body.beneficiaryUniqueId, '', 120)
      : module === 'waterStorageStructures' || module === 'swcWorks'
        ? asString(body.memberUniqueId ?? body.uniqueId, '', 120)
        : asString(body.uniqueId, '', 120);
  if (!lookupUniqueId) return body;

  const ownerFilter =
    actor.role === 'admin' && actor.ownerUid === actor.uid
      ? or(eq(beneficiaries.ownerUid, actor.ownerUid), isNull(beneficiaries.ownerUid))
      : eq(beneficiaries.ownerUid, actor.ownerUid);

  const matchedRows = await selectBeneficiaryMasterRowsSafe(
    and(ownerFilter, eq(beneficiaries.uniqueId, lookupUniqueId)),
    1
  );

  const master = matchedRows[0];
  if (!master) return body;

  const resolvedFamId = resolveBeneficiaryFamilyUniqueId({
    familyUniqueId: master.familyUniqueId,
    uniqueId: master.uniqueId || lookupUniqueId,
  });

  if (module === 'financeBeneficiaryAccounts') {
    return {
      ...body,
      beneficiaryId: master.id,
      beneficiaryUniqueId: master.uniqueId,
      beneficiaryName: master.name || '',
      fatherHusbandName: master.fatherHusbandName || '',
      aadhaarNo: master.aadhaarNo || '',
      mobileNo: master.mobileNo || '',
    };
  }

  if (module === 'waterStorageStructures' || module === 'swcWorks') {
    return {
      ...body,
      familyUniqueId: resolvedFamId,
      memberUniqueId: master.uniqueId,
      beneficiaryName: master.name || '',
      fatherHusbandName: master.fatherHusbandName || '',
      gender: master.gender || '',
      aadhaarNumber: master.aadhaarNo || '',
      mobileNumber: master.mobileNo || '',
    };
  }

  if (module === 'sprinklers') {
    return {
      ...body,
      uniqueId: master.uniqueId,
      nameOfFarmer: master.name || '',
      fatherHusbandName: master.fatherHusbandName || '',
      gender: master.gender || body.gender,
      mobileNo: master.mobileNo || '',
    };
  }

  if (module === 'nutritionLogs') {
    return {
      ...body,
      uniqueId: master.uniqueId,
      nameOfFarmer: master.name || '',
      fatherHusbandName: master.fatherHusbandName || '',
      gender: master.gender || body.gender,
    };
  }

  if (module === 'activities') {
    const rawFormData =
      body.formData && typeof body.formData === 'object' && !Array.isArray(body.formData)
        ? (body.formData as Record<string, unknown>)
        : null;
    const nextFormData = rawFormData
      ? {
          ...rawFormData,
          ...(rawFormData.familyUniqueId !== undefined ? { familyUniqueId: resolvedFamId } : {}),
          ...(rawFormData.memberUniqueId !== undefined ? { memberUniqueId: master.uniqueId } : {}),
          ...(rawFormData.aadhaarNo !== undefined ? { aadhaarNo: master.aadhaarNo || '' } : {}),
          ...(rawFormData.mobileNo !== undefined ? { mobileNo: master.mobileNo || '' } : {}),
        }
      : body.formData;
    return {
      ...body,
      uniqueId: master.uniqueId,
      nameOfFarmer: master.name || '',
      fatherHusbandName: master.fatherHusbandName || '',
      gender: master.gender || body.gender,
      ...(nextFormData !== undefined ? { formData: nextFormData } : {}),
    };
  }

  if (
    module === 'kharifCropSurveys' ||
    module === 'rabiCropSurveys' ||
    module === 'zaidCropSurveys'
  ) {
    return {
      ...body,
      uniqueId: master.uniqueId,
      farmerName: master.name || '',
      fatherHusbandName: master.fatherHusbandName || '',
      gender: master.gender || '',
      category: master.category || '',
      aadhaarNo: master.aadhaarNo || '',
      mobileNo: master.mobileNo || '',
    };
  }

  return {
    ...body,
    uniqueId: master.uniqueId,
    farmerName: master.name || '',
    nameOfFarmer: master.name || '',
    fatherHusbandName: master.fatherHusbandName || '',
    gender: master.gender || body.gender,
    ...(body.familyUniqueId !== undefined ? { familyUniqueId: resolvedFamId } : {}),
  };
}

async function enrichTrainingMeetingPayload(
  actor: BackendActor,
  body: Record<string, unknown>,
  existingRecord?: Record<string, any>
): Promise<Record<string, unknown>> {
  const ownerFilter =
    actor.role === 'admin' && actor.ownerUid === actor.uid
      ? or(eq(beneficiaries.ownerUid, actor.ownerUid), isNull(beneficiaries.ownerUid))
      : eq(beneficiaries.ownerUid, actor.ownerUid);

  const requestedMeetingId = asString(body.meetingId ?? existingRecord?.meetingId, '', 20);
  let resolvedMeetingId = isValidSixDigitMeetingId(requestedMeetingId)
    ? requestedMeetingId.trim().toUpperCase()
    : '';

  if (!resolvedMeetingId) {
    const existingRows = await withLandRecordsSchemaRecovery('trainings', () =>
      sqlDb
        .select({ meetingId: trainingsMeetings.meetingId })
        .from(trainingsMeetings)
        .where(
          actor.role === 'admin' && actor.ownerUid === actor.uid
            ? or(eq(trainingsMeetings.ownerUid, actor.ownerUid), isNull(trainingsMeetings.ownerUid))
            : eq(trainingsMeetings.ownerUid, actor.ownerUid)
        )
    );
    resolvedMeetingId = generateUniqueSixDigitMeetingId(
      existingRows.map((r) => r.meetingId)
    );
  }

  const rawParticipants = Array.isArray(body.participants) ? body.participants : [];
  const baseList: Record<string, unknown>[] =
    rawParticipants.length > 0
      ? rawParticipants.filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
      : asString(body.uniqueId, '', 120) || asString(body.nameOfParticipant, '', 160)
        ? [
            {
              uniqueId: body.uniqueId,
              nameOfParticipant: body.nameOfParticipant,
              fatherHusbandName: body.fatherHusbandName,
              gender: body.gender,
              aadhaarNo: body.aadhaarNo,
              mobileNo: body.mobileNo,
              village: body.village,
              beneficiaryType: body.beneficiaryType,
            },
          ]
        : [];

  if (baseList.length === 0) {
    return {
      ...body,
      meetingId: resolvedMeetingId,
      participants: [],
    };
  }

  const masterRows = await selectBeneficiaryMasterRowsSafe(ownerFilter);

  const masterMap = new Map<string, (typeof masterRows)[number]>();
  for (const row of masterRows) {
    const key = String(row.uniqueId || '').trim().toLowerCase();
    if (key && !masterMap.has(key)) {
      masterMap.set(key, row);
    }
  }

  const enrichedParticipants = baseList.map((item) => {
    const uId = asString(item.uniqueId, '', 120);
    const matched = uId ? masterMap.get(uId.toLowerCase()) : undefined;
    return {
      uniqueId: matched ? matched.uniqueId : uId,
      nameOfParticipant: matched ? matched.name || '' : asString(item.nameOfParticipant, '', 160),
      fatherHusbandName: matched
        ? matched.fatherHusbandName || ''
        : asString(item.fatherHusbandName, '', 160),
      gender: matched ? asGender(matched.gender) : asGender(item.gender),
      category: matched ? matched.category || undefined : asString(item.category, '', 80) || undefined,
      hamletTola: matched
        ? matched.hamletTola || undefined
        : asString(item.hamletTola, '', 160) || undefined,
      aadhaarNo: matched ? matched.aadhaarNo || undefined : asString(item.aadhaarNo, '', 30) || undefined,
      mobileNo: matched ? matched.mobileNo || undefined : asString(item.mobileNo, '', 30) || undefined,
      village: matched?.village || asString(item.village, '', 120) || asString(body.village, '', 120) || undefined,
      beneficiaryType: asBeneficiaryType(item.beneficiaryType ?? body.beneficiaryType),
    };
  });

  const primary = enrichedParticipants[0];
  return {
    ...body,
    meetingId: resolvedMeetingId,
    participants: enrichedParticipants,
    uniqueId: primary?.uniqueId || asString(body.uniqueId, '', 120),
    nameOfParticipant: primary?.nameOfParticipant || asString(body.nameOfParticipant, '', 160),
    fatherHusbandName: primary?.fatherHusbandName || asString(body.fatherHusbandName, '', 160),
    gender: primary?.gender || asGender(body.gender),
    aadhaarNo: primary?.aadhaarNo || asString(body.aadhaarNo, '', 30),
    mobileNo: primary?.mobileNo || asString(body.mobileNo, '', 30),
  };
}

export async function updateModuleRecordSql(
  actor: BackendActor,
  module: ModuleKey,
  id: string,
  body: Record<string, unknown>
) {
  if (module === 'beneficiaries') {
    return updateBeneficiaryForActor(actor, id, body);
  }

  if (actor.role !== 'admin' && actor.accessMode === 'view_only') {
    throw new HttpStatusError(
      403,
      'Data entry permission is deactivated for your account (View Only).'
    );
  }

  const table = FORM_MODULE_TABLES[module] as any;
  const cleanId = asString(id, '', 128);
  if (!cleanId) {
    throw new HttpStatusError(400, 'Invalid record ID.');
  }

  const rows = (await withLandRecordsSchemaRecovery(module, () =>
    sqlDb
      .select()
      .from(table)
      .where(eq(table.id, cleanId))
      .limit(1)
  )) as Record<string, any>[];
  const existing = rows[0];
  if (!existing) {
    throw new HttpStatusError(404, 'Record not found.');
  }

  if (!matchesOwnerScope(actor, existing.ownerUid, existing.createdByUid)) {
    throw new HttpStatusError(
      403,
      'Access denied. This record belongs to another administrator workspace.'
    );
  }
  if (!orgAllowedForActor(actor, existing.organizationId)) {
    throw new HttpStatusError(403, 'Access denied. This record belongs to another organization.');
  }
  const existingProjectId = existing.projectId ? String(existing.projectId) : null;
  const existingIsAllProjectsVendor = isVendorAllProjectsRow(module, existingProjectId);
  const existingIsOrgWideCostMaster = isOrgWideCostMasterRow(module, existingProjectId);
  if (existingIsAllProjectsVendor || existingIsOrgWideCostMaster) {
    if (!canManageAllProjectsScope(actor)) {
      throw new HttpStatusError(
        403,
        'Access denied. Only users with organization-wide project access can modify organization-wide records.'
      );
    }
  } else if (!projectAllowedForActor(actor, existingProjectId)) {
    throw new HttpStatusError(403, 'Access denied. This record belongs to another project.');
  }

  const formKey = MODULE_TO_FORM_KEY[module];
  if (formKey && !canEditForm(actor, formKey)) {
    throw new HttpStatusError(
      403,
      'This form is set to View Only or Hidden in your assigned permissions. You cannot modify records here.'
    );
  }

  const bodyFormData =
    body.formData && typeof body.formData === 'object'
      ? (body.formData as Record<string, unknown>)
      : null;
  const existingFormData =
    existing.formData && typeof existing.formData === 'object'
      ? (existing.formData as Record<string, unknown>)
      : null;
  const craRelatedKey = asString(
    bodyFormData?.relatedFormKey ?? existingFormData?.relatedFormKey,
    '',
    80
  );
  const effectiveUiFormKey =
    module === 'activities'
      ? craRelatedKey === 'soil_health_card_reports' ||
        String(body.theme || existing.theme || '').toLowerCase().includes('soil')
        ? 'cra:soil_health_card_reports'
        : craRelatedKey === 'mixed_intercropping' ||
            String(body.theme || existing.theme || '').toLowerCase().includes('mixed')
          ? 'cra:mixed_intercropping'
          : craRelatedKey === 'organic_fertilizers_formulations' ||
              String(body.activityName || existing.activityName || '')
                .toLowerCase()
                .includes('organic fertilizers')
            ? 'cra:organic_fertilizers_formulations'
            : 'cra:crop_rotation_practices'
      : formKey;

  const requestedOrderScope = isOrderModule(module)
    ? normalizeLocationScopeType(
        body.locationScopeType,
        normalizeLocationScopeType(existing.locationScopeType, 'Project Village')
      )
    : 'Project Village';
  const skipMandatoryVillage =
    (isFinanceModule(module) && !isOrderModule(module)) ||
    isInventoryModule(module) ||
    (isOrderModule(module) && requestedOrderScope === 'Office Level');

  await enforceFormAccessAndValidationSql({
    actor,
    formKey: effectiveUiFormKey,
    payload: body,
    isPartialUpdate: true,
    skipFields: skipMandatoryVillage ? ['village', 'villageName'] : undefined,
  });
  const skipExistingVillageCheck =
    skipMandatoryVillage ||
    (isOrderModule(module) && String(existing.locationScopeType || '') === 'Office Level');
  if (
    !skipExistingVillageCheck &&
    !canModifyRecord(
      actor.role,
      actor.uid,
      actor.assignedVillages,
      String(existing.village || ''),
      existing.createdByUid ? String(existing.createdByUid) : null,
      actor.assignedProjectIds,
      existingProjectId,
      actor.accessMode
    )
  ) {
    throw new HttpStatusError(
      403,
      actor.role === 'field_worker'
        ? 'Field Workers can view records of all project villages, but can only edit forms for their own assigned village(s).'
        : 'Access denied. You cannot modify records outside your assigned scope.'
    );
  }

  const targetVillage = asString(
    body.village ?? body.villageName,
    String(existing.village || ''),
    120
  );
  if (!skipMandatoryVillage && (!targetVillage || !villageAllowedForActor(actor, targetVillage))) {
    throw new HttpStatusError(
      403,
      actor.role === 'field_worker'
        ? `Field Workers can only save edits under their own assigned village(s) (${actor.assignedVillages.join(', ')}).`
        : `You are not authorized to move this record to ${targetVillage}.`
    );
  }

  const safeBody: Record<string, unknown> =
    actor.role === 'field_worker' || actor.role === 'team_member'
      ? {
          ...body,
          village: targetVillage,
          organizationId: existing.organizationId ?? body.organizationId,
          organizationName: existing.organizationName ?? body.organizationName,
          projectId: existing.projectId ?? body.projectId,
          projectName: existing.projectName ?? body.projectName,
        }
      : { ...body, village: targetVillage };

  const targetOrgId = asOptionalString(safeBody.organizationId, 128);
  if (targetOrgId && !orgAllowedForActor(actor, targetOrgId)) {
    throw new HttpStatusError(
      403,
      'Access denied. You cannot move this record to an unassigned organization.'
    );
  }
  const targetProjectId = asOptionalString(safeBody.projectId, 128);
  const targetIsAllProjectsVendor = isVendorAllProjectsRow(module, targetProjectId);
  const targetIsOrgWideCostMaster =
    isCostMasterModule(module) && (!targetProjectId || targetProjectId === ALL_PROJECTS_SCOPE_ID);
  if (targetIsAllProjectsVendor || targetIsOrgWideCostMaster) {
    if (!canManageAllProjectsScope(actor)) {
      throw new HttpStatusError(
        403,
        'Access denied. Only users with organization-wide project access can assign organization-wide records.'
      );
    }
  } else if (!projectAllowedForActor(actor, targetProjectId)) {
    throw new HttpStatusError(
      403,
      'Access denied. You cannot move this record to an unassigned project.'
    );
  }

  const normalizedSafeBody = targetIsAllProjectsVendor
    ? {
        ...safeBody,
        projectId: ALL_PROJECTS_SCOPE_ID,
        projectName: 'All Projects',
      }
    : { ...safeBody };

  const preResolvedBody: Record<string, any> =
    module === 'landRecords'
      ? await enrichLandRecordPayloadWithBeneficiary(actor, normalizedSafeBody)
      : module === 'trainings'
        ? await enrichTrainingMeetingPayload(actor, normalizedSafeBody, existing)
        : await enforceBeneficiaryMasterFieldsSql(actor, module, normalizedSafeBody);

  const resolvedBody: Record<string, any> =
    module === 'netPlans'
      ? await enrichNetPlanPayloadWithLandRecord(actor, preResolvedBody)
      : preResolvedBody;

  const mutableCols = buildFormMutableColumns(module, resolvedBody);

  const effectiveOwnerUid = String(existing.ownerUid || actor.ownerUid);
  if (module === 'activities') {
    await assertMixedIntercroppingCultivableAreaSql(effectiveOwnerUid, mutableCols);
  } else if (module === 'dugwellLogs') {
    await assertNoDuplicateDugwellMeasurementSql(
      effectiveOwnerUid,
      mutableCols as Record<string, unknown>,
      String(existing.id)
    );
  } else if (module === 'financeBeneficiaryAccounts') {
    await assertNoDuplicateBeneficiaryAccountSql(effectiveOwnerUid, {
      aadhaarNo: String((mutableCols as Record<string, unknown>).aadhaarNo || ''),
      panNumber: String((mutableCols as Record<string, unknown>).panNumber || ''),
      accountNumber: String((mutableCols as Record<string, unknown>).accountNumber || ''),
      excludeId: String(existing.id),
    });
  } else if (module === 'financeVendorAccounts') {
    await assertNoDuplicateVendorAccountSql(effectiveOwnerUid, {
      aadhaarNo: String((mutableCols as Record<string, unknown>).aadhaarNo || ''),
      panNumber: String((mutableCols as Record<string, unknown>).panNumber || ''),
      bankAccountNumber: String((mutableCols as Record<string, unknown>).bankAccountNumber || ''),
      excludeId: String(existing.id),
    });
  } else if (module === 'costCategories') {
    await assertNoDuplicateCostCategorySql(
      effectiveOwnerUid,
      targetOrgId,
      String(mutableCols.name || ''),
      String(existing.id)
    );
    await resolveCostMasterOfficeScopeSql(
      actor,
      targetOrgId,
      targetProjectId,
      mutableCols,
      resolvedBody,
      existing
    );
  } else if (module === 'costCentres') {
    await assertAndResolveCostCentreParentSql(
      actor,
      effectiveOwnerUid,
      targetOrgId,
      mutableCols,
      existing
    );
    await resolveCostMasterOfficeScopeSql(
      actor,
      targetOrgId,
      targetProjectId,
      mutableCols,
      resolvedBody,
      existing
    );
  } else if (isInventoryModule(module)) {
    await validateInventoryMutationSql(
      actor,
      effectiveOwnerUid,
      module,
      targetOrgId,
      mutableCols,
      existing,
      resolvedBody
    );
  } else if (isOrderModule(module)) {
    await validateWorkOrPurchaseOrderMutationSql(
      actor,
      effectiveOwnerUid,
      module,
      resolvedBody,
      targetOrgId,
      targetProjectId,
      targetVillage,
      mutableCols,
      existing
    );
  }

  if (isCostAllocationModule(module)) {
    await resolveOptionalCostAllocationSql(
      actor,
      effectiveOwnerUid,
      targetOrgId,
      mutableCols,
      existing
    );
  }

  const effectiveVillageForAudit =
    mutableCols.locationScopeType === 'Office Level'
      ? ''
      : String(mutableCols.village ?? targetVillage);

  const effectiveResolvedBody =
    module === 'inventoryTransfers' && mutableCols.fromProjectId
      ? {
          ...resolvedBody,
          projectId: mutableCols.fromProjectId,
          projectName: mutableCols.fromProjectName || resolvedBody.projectName,
        }
      : isOrderModule(module)
        ? {
            ...resolvedBody,
            entryDate:
              asString(resolvedBody.entryDate, '', 40) ||
              String(mutableCols.workOrderDate || mutableCols.poDate || existing.entryDate || ''),
            month:
              asString(resolvedBody.month, '', 40) ||
              String(mutableCols.workOrderDate || mutableCols.poDate || existing.entryDate || '').slice(0, 7),
          }
        : resolvedBody;

  const updateSet = {
    ...mutableCols,
    ...buildAuditGeoUpdateColumns(existing, effectiveResolvedBody, effectiveVillageForAudit),
    ownerUid: existing.ownerUid || actor.ownerUid,
  };

  const [updated] = await withLandRecordsSchemaRecovery(module, () =>
    sqlDb
      .update(table)
      .set(updateSet)
      .where(eq(table.id, existing.id))
      .returning()
  );

  if (
    module === 'costCategories' &&
    updated &&
    String(updated.name || '').trim() !== String(existing.name || '').trim()
  ) {
    await withLandRecordsSchemaRecovery('costCentres', () =>
      sqlDb
        .update(costCentres)
        .set({
          costCategoryName: String(updated.name || '').trim(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(costCentres.costCategoryId, String(existing.id)),
            or(eq(costCentres.ownerUid, effectiveOwnerUid), isNull(costCentres.ownerUid))
          )
        )
    );
  }

  if (updated && isInventoryModule(module)) {
    await syncFixedAssetLocationAfterInventoryWriteSql(effectiveOwnerUid, module, updated);
  }

  return serializeFormRow(updated);
}

export async function deleteModuleRecordSql(
  actor: BackendActor,
  module: ModuleKey,
  id: string
): Promise<boolean> {
  if (module === 'beneficiaries') {
    await deleteBeneficiaryForActor(actor, id);
    return true;
  }

  if (actor.role !== 'admin' && actor.accessMode === 'view_only') {
    throw new HttpStatusError(
      403,
      'Data entry permission is deactivated for your account (View Only).'
    );
  }
  const perms = getEffectivePermissions(actor);
  if (!perms.canDeleteRecords) {
    throw new HttpStatusError(
      403,
      'Access denied. Your role does not have permission to delete records.'
    );
  }

  await enforceFormAccessAndValidationSql({
    actor,
    formKey: MODULE_TO_FORM_KEY[module],
  });

  const table = FORM_MODULE_TABLES[module] as any;
  const cleanId = asString(id, '', 128);
  if (!cleanId) return false;

  const rows = (await withLandRecordsSchemaRecovery(module, () =>
    sqlDb
      .select()
      .from(table)
      .where(eq(table.id, cleanId))
      .limit(1)
  )) as Record<string, any>[];
  const existing = rows[0];
  if (!existing) return false;

  if (!matchesOwnerScope(actor, existing.ownerUid, existing.createdByUid)) {
    throw new HttpStatusError(
      403,
      'Access denied. This record belongs to another administrator workspace.'
    );
  }
  if (!orgAllowedForActor(actor, existing.organizationId)) {
    throw new HttpStatusError(403, 'Access denied. This record belongs to another organization.');
  }
  const existingProjectId = existing.projectId ? String(existing.projectId) : null;
  const deleteIsAllProjectsVendor = isVendorAllProjectsRow(module, existingProjectId);
  const deleteIsOrgWideCostMaster = isOrgWideCostMasterRow(module, existingProjectId);
  if (deleteIsAllProjectsVendor || deleteIsOrgWideCostMaster) {
    if (!canManageAllProjectsScope(actor)) {
      throw new HttpStatusError(
        403,
        'Access denied. Only users with organization-wide project access can delete organization-wide records.'
      );
    }
  } else if (!projectAllowedForActor(actor, existingProjectId)) {
    throw new HttpStatusError(403, 'Access denied. This record belongs to another project.');
  }
  const deleteFormKey = MODULE_TO_FORM_KEY[module];
  if (deleteFormKey && !canEditForm(actor, deleteFormKey)) {
    throw new HttpStatusError(403, 'Access denied. You do not have permission to delete records here.');
  }
  if (
    ((!isFinanceModule(module) || isOrderModule(module)) &&
      !isInventoryModule(module)) &&
    !villageAllowedForActor(actor, String(existing.village || ''))
  ) {
    throw new HttpStatusError(
      403,
      'Access denied. You cannot delete records outside your assigned villages.'
    );
  }

  if (module === 'costCategories') {
    const linkedCentres = (await withLandRecordsSchemaRecovery('costCentres', () =>
      sqlDb
        .select({ id: costCentres.id })
        .from(costCentres)
        .where(eq(costCentres.costCategoryId, String(existing.id)))
    )) as Array<{ id: string }>;
    if (linkedCentres.length > 0) {
      throw new HttpStatusError(
        409,
        `Cannot delete Cost Category "${existing.name}" because ${linkedCentres.length} Cost Centre(s) are linked to it. Delete or reassign linked Cost Centres first.`
      );
    }
  }

  if (module === 'financePurchaseOrders') {
    const lines = Array.isArray(existing.lineItems) ? existing.lineItems : [];
    const hasReceived = lines.some((l: any) => Number(l?.receivedQty || 0) > 0);
    if (hasReceived) {
      throw new HttpStatusError(
        409,
        `Cannot delete Purchase Order "${existing.poNumber}" because stock has already been received into the godown against this order.`
      );
    }
  }

  const effectiveOwnerUid = String(existing.ownerUid || actor.ownerUid);
  if (isInventoryModule(module)) {
    await validateInventoryDeleteSql(effectiveOwnerUid, module, existing);
  }

  await sqlDb.delete(table).where(eq(table.id, existing.id));
  return true;
}

export async function seedAllModulesSql(
  actor: BackendActor,
  seedData: Partial<Record<ModuleKey, any[]>>,
  excludeModules: ModuleKey[] = []
): Promise<{ inserted: number }> {
  if (actor.role !== 'admin') {
    throw new HttpStatusError(403, 'Only Administrators can populate demo data.');
  }

  const excluded = new Set<ModuleKey>(excludeModules);
  const checkTable = excluded.has('beneficiaries') ? craActivities : beneficiaries;
  const existingCheck = await sqlDb
    .select({ id: checkTable.id })
    .from(checkTable)
    .where(eq(checkTable.ownerUid, actor.ownerUid))
    .limit(1);
  if (existingCheck.length > 0) {
    throw new HttpStatusError(409, 'Demo data can only be populated when the catalog is empty.');
  }

  let inserted = 0;

  if (!excluded.has('beneficiaries') && Array.isArray(seedData.beneficiaries)) {
    for (const row of seedData.beneficiaries) {
      if (!row || typeof row !== 'object') continue;
      await createBeneficiaryForActor(actor, row as Record<string, unknown>);
      inserted += 1;
    }
  }

  for (const mod of ALL_MODULE_KEYS) {
    if (mod === 'beneficiaries' || excluded.has(mod)) continue;
    const rows = seedData[mod];
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const table = FORM_MODULE_TABLES[mod] as any;
    const batchValues: Record<string, unknown>[] = [];
    for (const raw of rows) {
      if (!raw || typeof raw !== 'object') continue;
      const body = raw as Record<string, unknown>;
      const village = asString(body.village ?? body.villageName, 'Sukhram', 120);
      const cleanId =
        asString(body.id, '', 128).replace(/[^a-zA-Z0-9_-]/g, '_') || crypto.randomUUID();
      batchValues.push({
        id: cleanId,
        ...buildAuditGeoCreateColumns(actor, body, village),
        ...buildFormMutableColumns(mod, { ...body, village }),
      });
    }
    for (let i = 0; i < batchValues.length; i += 200) {
      const chunk = batchValues.slice(i, i + 200);
      await withLandRecordsSchemaRecovery(mod, () =>
        sqlDb.insert(table).values(chunk).onConflictDoNothing()
      );
      inserted += chunk.length;
    }
  }

  return { inserted };
}

async function computeGodownItemBalanceSql(
  ownerUid: string,
  godownId: string,
  itemId: string,
  exclude?: { module: FormModuleKey; id: string }
): Promise<{
  totalInward: number;
  transfersIn: number;
  transfersOut: number;
  allocationsOut: number;
  available: number;
}> {
  const ownerFilter = (table: any) =>
    or(eq(table.ownerUid, ownerUid), isNull(table.ownerUid));

  const [stockRows, transferInRows, transferOutRows, allocRows] = await Promise.all([
    withLandRecordsSchemaRecovery('inventoryStockEntries', () =>
      sqlDb
        .select({ id: inventoryStockEntries.id, quantity: inventoryStockEntries.quantity })
        .from(inventoryStockEntries)
        .where(
          and(
            ownerFilter(inventoryStockEntries),
            eq(inventoryStockEntries.godownId, godownId),
            eq(inventoryStockEntries.itemId, itemId)
          )
        )
    ) as Promise<Array<{ id: string; quantity: number }>>,
    withLandRecordsSchemaRecovery('inventoryTransfers', () =>
      sqlDb
        .select({ id: inventoryTransfers.id, quantity: inventoryTransfers.quantity })
        .from(inventoryTransfers)
        .where(
          and(
            ownerFilter(inventoryTransfers),
            eq(inventoryTransfers.toGodownId, godownId),
            eq(inventoryTransfers.itemId, itemId)
          )
        )
    ) as Promise<Array<{ id: string; quantity: number }>>,
    withLandRecordsSchemaRecovery('inventoryTransfers', () =>
      sqlDb
        .select({ id: inventoryTransfers.id, quantity: inventoryTransfers.quantity })
        .from(inventoryTransfers)
        .where(
          and(
            ownerFilter(inventoryTransfers),
            eq(inventoryTransfers.fromGodownId, godownId),
            eq(inventoryTransfers.itemId, itemId)
          )
        )
    ) as Promise<Array<{ id: string; quantity: number }>>,
    withLandRecordsSchemaRecovery('inventoryAllocations', () =>
      sqlDb
        .select({ id: inventoryAllocations.id, quantity: inventoryAllocations.quantity })
        .from(inventoryAllocations)
        .where(
          and(
            ownerFilter(inventoryAllocations),
            eq(inventoryAllocations.godownId, godownId),
            eq(inventoryAllocations.itemId, itemId)
          )
        )
    ) as Promise<Array<{ id: string; quantity: number }>>,
  ]);

  const round4 = (n: number) => Math.round(n * 10000) / 10000;
  const totalInward = round4(
    stockRows
      .filter((r) => !(exclude?.module === 'inventoryStockEntries' && r.id === exclude.id))
      .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0)
  );
  const transfersIn = round4(
    transferInRows
      .filter((r) => !(exclude?.module === 'inventoryTransfers' && r.id === exclude.id))
      .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0)
  );
  const transfersOut = round4(
    transferOutRows
      .filter((r) => !(exclude?.module === 'inventoryTransfers' && r.id === exclude.id))
      .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0)
  );
  const allocationsOut = round4(
    allocRows
      .filter((r) => !(exclude?.module === 'inventoryAllocations' && r.id === exclude.id))
      .reduce((sum, r) => sum + (Number(r.quantity) || 0), 0)
  );
  const available = round4(totalInward + transfersIn - transfersOut - allocationsOut);

  return { totalInward, transfersIn, transfersOut, allocationsOut, available };
}

async function fetchInventoryGodownByIdSql(
  actor: BackendActor,
  godownId: string,
  label: string
): Promise<Record<string, any>> {
  const rows = (await withLandRecordsSchemaRecovery('inventoryGodowns', () =>
    sqlDb.select().from(inventoryGodowns).where(eq(inventoryGodowns.id, godownId)).limit(1)
  )) as Record<string, any>[];
  const row = rows[0];
  if (!row) {
    throw new HttpStatusError(400, `${label} does not exist.`);
  }
  if (!matchesOwnerScope(actor, row.ownerUid, row.createdByUid)) {
    throw new HttpStatusError(403, `Access denied to ${label} workspace.`);
  }
  if (!orgAllowedForActor(actor, row.organizationId)) {
    throw new HttpStatusError(403, `${label} belongs to another organization.`);
  }
  return row;
}

async function fetchInventoryItemByIdSql(
  actor: BackendActor,
  itemId: string
): Promise<Record<string, any>> {
  const rows = (await withLandRecordsSchemaRecovery('inventoryItems', () =>
    sqlDb.select().from(inventoryItems).where(eq(inventoryItems.id, itemId)).limit(1)
  )) as Record<string, any>[];
  const row = rows[0];
  if (!row) {
    throw new HttpStatusError(400, 'Selected Item / Fixed Asset does not exist.');
  }
  if (!matchesOwnerScope(actor, row.ownerUid, row.createdByUid)) {
    throw new HttpStatusError(403, 'Access denied to selected Item / Fixed Asset workspace.');
  }
  if (!orgAllowedForActor(actor, row.organizationId)) {
    throw new HttpStatusError(403, 'Selected Item / Fixed Asset belongs to another organization.');
  }
  return row;
}

async function validateInventoryMutationSql(
  actor: BackendActor,
  ownerUid: string,
  module: FormModuleKey,
  targetOrgId: string | null,
  mutableCols: Record<string, unknown>,
  existingRow?: Record<string, any>,
  geoTarget?: Record<string, unknown>
): Promise<void> {
  if (module === 'inventoryGodowns') {
    const scopeType = normalizeLocationScopeType(mutableCols.locationScopeType, 'Project Village');
    if (scopeType === 'Office Level') {
      const officeLevelType = String(mutableCols.officeLevelType || '').trim();
      const officeId = String(mutableCols.officeId || '').trim();
      if (!officeLevelType) {
        throw new HttpStatusError(400, 'Office Level Type is compulsory for Office Level Godowns.');
      }
      const targetProjectId = geoTarget ? asOptionalString(geoTarget.projectId, 128) : null;
      const office = await resolveOfficeRecordForWriteSql(
        actor,
        officeId,
        officeLevelType,
        targetOrgId,
        targetProjectId,
        true,
        existingRow ? String(existingRow.officeId || '') : undefined
      );
      applyResolvedOfficeToMutableAndGeo(office, mutableCols, geoTarget);
      if (!String(mutableCols.locationAddress || '').trim() && office.address) {
        mutableCols.locationAddress = String(office.address || '').trim();
      }
    } else {
      clearOfficeFromMutableCols(mutableCols);
    }

    const code = String(mutableCols.code || '').trim().toLowerCase();
    if (!code) return;
    const rows = (await withLandRecordsSchemaRecovery('inventoryGodowns', () =>
      sqlDb
        .select({
          id: inventoryGodowns.id,
          code: inventoryGodowns.code,
          name: inventoryGodowns.name,
          organizationId: inventoryGodowns.organizationId,
        })
        .from(inventoryGodowns)
        .where(or(eq(inventoryGodowns.ownerUid, ownerUid), isNull(inventoryGodowns.ownerUid)))
    )) as Array<{ id: string; code: string; name: string; organizationId: string | null }>;
    const org = (targetOrgId || '').trim();
    const conflict = rows.find((r) => {
      if (existingRow && r.id === String(existingRow.id)) return false;
      const rowOrg = (r.organizationId || '').trim();
      if (org && rowOrg && org !== rowOrg) return false;
      return r.code.trim().toLowerCase() === code;
    });
    if (conflict) {
      throw new HttpStatusError(
        409,
        `Godown Code "${conflict.code}" is already used by "${conflict.name}".`
      );
    }
    return;
  }

  if (module === 'inventoryItems') {
    const itemCategory = String(mutableCols.itemCategory || '');
    const tag = String(mutableCols.assetTagSerialNo || '').trim().toUpperCase();
    if (itemCategory === 'Fixed Asset' && tag) {
      const rows = (await withLandRecordsSchemaRecovery('inventoryItems', () =>
        sqlDb
          .select({
            id: inventoryItems.id,
            itemName: inventoryItems.itemName,
            assetTagSerialNo: inventoryItems.assetTagSerialNo,
          })
          .from(inventoryItems)
          .where(
            and(
              or(eq(inventoryItems.ownerUid, ownerUid), isNull(inventoryItems.ownerUid)),
              eq(inventoryItems.assetTagSerialNo, tag)
            )
          )
      )) as Array<{ id: string; itemName: string; assetTagSerialNo: string }>;
      const dup = rows.find((r) => !existingRow || r.id !== String(existingRow.id));
      if (dup) {
        throw new HttpStatusError(
          409,
          `Asset Tag / Serial No. "${tag}" is already assigned to "${dup.itemName}".`
        );
      }
    }
    return;
  }

  if (module === 'inventoryStockEntries') {
    const godownId = String(mutableCols.godownId || '').trim();
    const itemId = String(mutableCols.itemId || '').trim();
    const qty = Number(mutableCols.quantity || 0);
    const godown = await fetchInventoryGodownByIdSql(actor, godownId, 'Selected Godown / Store');
    const item = await fetchInventoryItemByIdSql(actor, itemId);

    const gOrg = String(godown.organizationId || '').trim();
    const rowOrg = String(targetOrgId || '').trim();
    if (gOrg && rowOrg && gOrg !== rowOrg) {
      throw new HttpStatusError(400, 'Selected Godown belongs to a different organization.');
    }
    if (
      (!existingRow || String(existingRow.godownId) !== godown.id) &&
      String(godown.status || 'Active') === 'Inactive'
    ) {
      throw new HttpStatusError(400, `Godown "${godown.name}" is Inactive.`);
    }
    if (
      (!existingRow || String(existingRow.itemId) !== item.id) &&
      String(item.status || 'Active') === 'Inactive'
    ) {
      throw new HttpStatusError(400, `Item "${item.itemName}" is Inactive.`);
    }

    if (String(mutableCols.entryType || '') === 'Purchase / Inward' && !existingRow) {
      if (!String(mutableCols.costCategoryId || '').trim()) {
        throw new HttpStatusError(400, 'Cost Category is compulsory for Purchase / Inward stock entries.');
      }
      if (!String(mutableCols.costCentreId || '').trim()) {
        throw new HttpStatusError(400, 'Cost Centre is compulsory for Purchase / Inward stock entries.');
      }
    }

    // Resolve Office Level context from explicit selection or Godown
    const requestedScope = normalizeLocationScopeType(
      mutableCols.locationScopeType,
      normalizeLocationScopeType(godown.locationScopeType, 'Project Village')
    );
    const targetProjectId = geoTarget ? asOptionalString(geoTarget.projectId, 128) : null;
    if (requestedScope === 'Office Level' || String(godown.locationScopeType || '') === 'Office Level') {
      const explicitOfficeId = String(mutableCols.officeId || '').trim();
      const effectiveOfficeId = explicitOfficeId || String(godown.officeId || '').trim();
      const effectiveLevel =
        String(mutableCols.officeLevelType || '').trim() ||
        String(godown.officeLevelType || '').trim();
      if (effectiveOfficeId) {
        const office = await resolveOfficeRecordForWriteSql(
          actor,
          effectiveOfficeId,
          effectiveLevel,
          targetOrgId,
          targetProjectId,
          true,
          existingRow ? String(existingRow.officeId || '') : undefined
        );
        applyResolvedOfficeToMutableAndGeo(office, mutableCols, geoTarget);
      } else if (requestedScope === 'Office Level') {
        throw new HttpStatusError(400, 'Please select an Office Name when Location Scope is Office Level.');
      } else {
        clearOfficeFromMutableCols(mutableCols);
      }
    } else {
      clearOfficeFromMutableCols(mutableCols);
      if (!String(mutableCols.village || '').trim() && godown.village) {
        mutableCols.village = String(godown.village || '').trim();
        if (geoTarget) {
          geoTarget.villageName = String(godown.villageName || godown.village || '').trim();
          geoTarget.stateName = asString(geoTarget.stateName, '', 120) || String(godown.stateName || '');
          geoTarget.districtName =
            asString(geoTarget.districtName, '', 120) || String(godown.districtName || '');
          geoTarget.blockName = asString(geoTarget.blockName, '', 120) || String(godown.blockName || '');
        }
      }
    }

    // Validate & normalize optional Linked PO / WO tag
    const sourceOrderType = String(mutableCols.sourceOrderType || '').trim().toUpperCase();
    const sourceOrderId = String(mutableCols.sourceOrderId || '').trim();
    if (sourceOrderType && sourceOrderId) {
      if (sourceOrderType === 'PO') {
        const poRows = (await withLandRecordsSchemaRecovery('financePurchaseOrders', () =>
          sqlDb
            .select()
            .from(financePurchaseOrders)
            .where(eq(financePurchaseOrders.id, sourceOrderId))
            .limit(1)
        )) as Record<string, any>[];
        const po = poRows[0];
        if (!po) throw new HttpStatusError(400, 'Linked Purchase Order does not exist.');
        if (!matchesOwnerScope(actor, po.ownerUid, po.createdByUid)) {
          throw new HttpStatusError(403, 'Access denied to linked Purchase Order.');
        }
        const poOrg = String(po.organizationId || '').trim();
        if (poOrg && rowOrg && poOrg !== rowOrg) {
          throw new HttpStatusError(400, 'Linked Purchase Order belongs to a different organization.');
        }
        mutableCols.sourceOrderType = 'PO';
        mutableCols.sourceOrderId = po.id;
        mutableCols.sourceOrderNo = String(po.poNumber || '');
      } else if (sourceOrderType === 'WO') {
        const woRows = (await withLandRecordsSchemaRecovery('financeWorkOrders', () =>
          sqlDb
            .select()
            .from(financeWorkOrders)
            .where(eq(financeWorkOrders.id, sourceOrderId))
            .limit(1)
        )) as Record<string, any>[];
        const wo = woRows[0];
        if (!wo) throw new HttpStatusError(400, 'Linked Work Order does not exist.');
        if (!matchesOwnerScope(actor, wo.ownerUid, wo.createdByUid)) {
          throw new HttpStatusError(403, 'Access denied to linked Work Order.');
        }
        const woOrg = String(wo.organizationId || '').trim();
        if (woOrg && rowOrg && woOrg !== rowOrg) {
          throw new HttpStatusError(400, 'Linked Work Order belongs to a different organization.');
        }
        mutableCols.sourceOrderType = 'WO';
        mutableCols.sourceOrderId = wo.id;
        mutableCols.sourceOrderNo = String(wo.workOrderNo || '');
      } else {
        mutableCols.sourceOrderType = '';
        mutableCols.sourceOrderId = '';
        mutableCols.sourceOrderNo = '';
      }
    } else {
      mutableCols.sourceOrderType = '';
      mutableCols.sourceOrderId = '';
      mutableCols.sourceOrderNo = '';
    }

    if (String(item.itemCategory) === 'Fixed Asset') {
      if (qty !== 1) {
        throw new HttpStatusError(
          400,
          'Fixed Asset inward quantity must be 1 per unique Asset Tag / Serial No.'
        );
      }
      const existingInwards = (await withLandRecordsSchemaRecovery('inventoryStockEntries', () =>
        sqlDb
          .select({ id: inventoryStockEntries.id })
          .from(inventoryStockEntries)
          .where(
            and(
              or(eq(inventoryStockEntries.ownerUid, ownerUid), isNull(inventoryStockEntries.ownerUid)),
              eq(inventoryStockEntries.itemId, item.id)
            )
          )
      )) as Array<{ id: string }>;
      const other = existingInwards.find((r) => !existingRow || r.id !== String(existingRow.id));
      if (other) {
        throw new HttpStatusError(
          409,
          `Fixed Asset "${item.itemName}" (${item.assetTagSerialNo}) already has an Opening / Inward stock entry.`
        );
      }
    }

    if (existingRow) {
      const oldG = String(existingRow.godownId || '');
      const oldI = String(existingRow.itemId || '');
      const bal = await computeGodownItemBalanceSql(ownerUid, oldG, oldI, {
        module: 'inventoryStockEntries',
        id: String(existingRow.id),
      });
      const newContribution = oldG === godown.id && oldI === item.id ? qty : 0;
      if (bal.available + newContribution < 0) {
        throw new HttpStatusError(
          409,
          `Cannot modify this stock inward entry because stock from "${godown.name}" has already been transferred or allocated.`
        );
      }
    }

    mutableCols.godownId = godown.id;
    mutableCols.godownName = String(godown.name || '');
    mutableCols.itemId = item.id;
    mutableCols.itemCode = String(item.itemCode || '');
    mutableCols.itemName = String(item.itemName || '');
    mutableCols.itemCategory = String(item.itemCategory || 'Consumable Material');
    mutableCols.unit = String(item.unit || 'Piece');
    mutableCols.assetTagSerialNo = String(item.assetTagSerialNo || '');

    const vendorId = String(mutableCols.vendorId || '').trim();
    if (vendorId && !String(mutableCols.vendorName || '').trim()) {
      const vRows = (await withLandRecordsSchemaRecovery('financeVendorAccounts', () =>
        sqlDb
          .select({
            legalName: financeVendorAccounts.legalName,
            tradeName: financeVendorAccounts.tradeName,
          })
          .from(financeVendorAccounts)
          .where(eq(financeVendorAccounts.id, vendorId))
          .limit(1)
      )) as Array<{ legalName: string; tradeName: string }>;
      if (vRows[0]) {
        mutableCols.vendorName = vRows[0].tradeName || vRows[0].legalName || '';
      }
    }
    return;
  }

  if (module === 'inventoryTransfers') {
    const fromGodownId = String(mutableCols.fromGodownId || '').trim();
    const toGodownId = String(mutableCols.toGodownId || '').trim();
    const itemId = String(mutableCols.itemId || '').trim();
    const qty = Number(mutableCols.quantity || 0);

    const [fromGodown, toGodown, item] = await Promise.all([
      fetchInventoryGodownByIdSql(actor, fromGodownId, 'Source Godown'),
      fetchInventoryGodownByIdSql(actor, toGodownId, 'Destination Godown'),
      fetchInventoryItemByIdSql(actor, itemId),
    ]);

    if (fromGodown.id === toGodown.id) {
      throw new HttpStatusError(400, 'Source Godown and Destination Godown cannot be the same.');
    }
    const fromOrg = String(fromGodown.organizationId || '').trim();
    const toOrg = String(toGodown.organizationId || '').trim();
    if (fromOrg && toOrg && fromOrg !== toOrg) {
      throw new HttpStatusError(
        400,
        'Source Godown and Destination Godown must belong to the same organization.'
      );
    }
    if (
      (!existingRow || String(existingRow.toGodownId) !== toGodown.id) &&
      String(toGodown.status || 'Active') === 'Inactive'
    ) {
      throw new HttpStatusError(400, `Destination Godown "${toGodown.name}" is Inactive.`);
    }

    if (String(item.itemCategory) === 'Fixed Asset' && qty !== 1) {
      throw new HttpStatusError(400, 'Fixed Asset transfer quantity must be 1.');
    }

    const sourceBalance = await computeGodownItemBalanceSql(
      ownerUid,
      fromGodown.id,
      item.id,
      existingRow ? { module: 'inventoryTransfers', id: String(existingRow.id) } : undefined
    );
    if (qty > sourceBalance.available) {
      throw new HttpStatusError(
        400,
        `Insufficient stock in "${fromGodown.name}" for "${item.itemName}". Available: ${sourceBalance.available} ${item.unit}, Requested: ${qty} ${item.unit}.`
      );
    }

    if (existingRow) {
      const oldToG = String(existingRow.toGodownId || '');
      const oldItem = String(existingRow.itemId || '');
      const destBalanceWithoutOld = await computeGodownItemBalanceSql(ownerUid, oldToG, oldItem, {
        module: 'inventoryTransfers',
        id: String(existingRow.id),
      });
      const newContribution = oldToG === toGodown.id && oldItem === item.id ? qty : 0;
      if (destBalanceWithoutOld.available + newContribution < 0) {
        throw new HttpStatusError(
          409,
          `Cannot modify this transfer because stock at destination "${toGodown.name}" has already been shifted or allocated.`
        );
      }
    }

    mutableCols.fromGodownId = fromGodown.id;
    mutableCols.fromGodownName = String(fromGodown.name || '');
    mutableCols.fromProjectId = String(fromGodown.projectId || mutableCols.fromProjectId || '');
    mutableCols.fromProjectName = String(
      fromGodown.projectName || mutableCols.fromProjectName || ''
    );
    mutableCols.toGodownId = toGodown.id;
    mutableCols.toGodownName = String(toGodown.name || '');
    mutableCols.toProjectId = String(toGodown.projectId || mutableCols.toProjectId || '');
    mutableCols.toProjectName = String(toGodown.projectName || mutableCols.toProjectName || '');
    mutableCols.toVillage = String(toGodown.village || mutableCols.toVillage || '');
    if (String(toGodown.locationScopeType || '') === 'Office Level' && toGodown.officeId) {
      mutableCols.locationScopeType = 'Office Level';
      mutableCols.officeLevelType = String(toGodown.officeLevelType || '');
      mutableCols.officeId = String(toGodown.officeId || '');
      mutableCols.officeName = String(toGodown.officeName || '');
      mutableCols.officeAddress = String(toGodown.officeAddress || '');
      mutableCols.toVillage = '';
    } else if (String(fromGodown.locationScopeType || '') === 'Office Level' && !toGodown.village) {
      clearOfficeFromMutableCols(mutableCols);
    } else {
      clearOfficeFromMutableCols(mutableCols);
    }
    mutableCols.itemId = item.id;
    mutableCols.itemCode = String(item.itemCode || '');
    mutableCols.itemName = String(item.itemName || '');
    mutableCols.itemCategory = String(item.itemCategory || 'Consumable Material');
    mutableCols.unit = String(item.unit || 'Piece');
    mutableCols.assetTagSerialNo = String(item.assetTagSerialNo || '');
    return;
  }

  if (module === 'inventoryAllocations') {
    const godownId = String(mutableCols.godownId || '').trim();
    const itemId = String(mutableCols.itemId || '').trim();
    const qty = Number(mutableCols.quantity || 0);

    const [godown, item] = await Promise.all([
      fetchInventoryGodownByIdSql(actor, godownId, 'Source Godown'),
      fetchInventoryItemByIdSql(actor, itemId),
    ]);

    if (String(item.itemCategory) === 'Fixed Asset' && qty !== 1) {
      throw new HttpStatusError(400, 'Fixed Asset allocation quantity must be 1.');
    }

    const balance = await computeGodownItemBalanceSql(
      ownerUid,
      godown.id,
      item.id,
      existingRow ? { module: 'inventoryAllocations', id: String(existingRow.id) } : undefined
    );
    if (qty > balance.available) {
      throw new HttpStatusError(
        400,
        `Insufficient stock in "${godown.name}" for "${item.itemName}". Available: ${balance.available} ${item.unit}, Requested: ${qty} ${item.unit}.`
      );
    }

    mutableCols.godownId = godown.id;
    mutableCols.godownName = String(godown.name || '');
    mutableCols.itemId = item.id;
    mutableCols.itemCode = String(item.itemCode || '');
    mutableCols.itemName = String(item.itemName || '');
    mutableCols.itemCategory = String(item.itemCategory || 'Consumable Material');
    mutableCols.unit = String(item.unit || 'Piece');
    mutableCols.assetTagSerialNo = String(item.assetTagSerialNo || '');

    const scopeType = normalizeLocationScopeType(
      mutableCols.locationScopeType,
      normalizeLocationScopeType(godown.locationScopeType, 'Project Village')
    );
    const targetProjectId = geoTarget ? asOptionalString(geoTarget.projectId, 128) : null;
    if (scopeType === 'Office Level') {
      const effectiveOfficeId =
        String(mutableCols.officeId || '').trim() || String(godown.officeId || '').trim();
      const effectiveLevel =
        String(mutableCols.officeLevelType || '').trim() ||
        String(godown.officeLevelType || '').trim();
      if (effectiveOfficeId) {
        const office = await resolveOfficeRecordForWriteSql(
          actor,
          effectiveOfficeId,
          effectiveLevel,
          targetOrgId,
          targetProjectId,
          true,
          existingRow ? String(existingRow.officeId || '') : undefined
        );
        applyResolvedOfficeToMutableAndGeo(office, mutableCols, geoTarget);
      } else {
        clearOfficeFromMutableCols(mutableCols);
      }
    } else {
      clearOfficeFromMutableCols(mutableCols);
    }

    const beneficiaryId = String(mutableCols.beneficiaryId || '').trim();
    if (beneficiaryId) {
      const bRows = await sqlDb
        .select({
          uniqueId: beneficiaries.uniqueId,
          name: beneficiaries.name,
          village: beneficiaries.village,
        })
        .from(beneficiaries)
        .where(eq(beneficiaries.id, beneficiaryId))
        .limit(1);
      if (bRows[0]) {
        if (!String(mutableCols.beneficiaryUniqueId || '').trim()) {
          mutableCols.beneficiaryUniqueId = bRows[0].uniqueId || '';
        }
        if (!String(mutableCols.recipientName || '').trim()) {
          mutableCols.recipientName = bRows[0].name || '';
        }
        if (
          mutableCols.locationScopeType !== 'Office Level' &&
          !String(mutableCols.village || '').trim()
        ) {
          mutableCols.village = bRows[0].village || '';
        }
      }
    }
  }
}

async function validateInventoryDeleteSql(
  ownerUid: string,
  module: FormModuleKey,
  existing: Record<string, any>
): Promise<void> {
  const id = String(existing.id || '');
  const ownerFilter = (table: any) =>
    or(eq(table.ownerUid, ownerUid), isNull(table.ownerUid));

  if (module === 'inventoryGodowns') {
    const [inwards, transfers, allocs] = await Promise.all([
      sqlDb
        .select({ id: inventoryStockEntries.id })
        .from(inventoryStockEntries)
        .where(and(ownerFilter(inventoryStockEntries), eq(inventoryStockEntries.godownId, id)))
        .limit(1),
      sqlDb
        .select({ id: inventoryTransfers.id })
        .from(inventoryTransfers)
        .where(
          and(
            ownerFilter(inventoryTransfers),
            or(eq(inventoryTransfers.fromGodownId, id), eq(inventoryTransfers.toGodownId, id))
          )
        )
        .limit(1),
      sqlDb
        .select({ id: inventoryAllocations.id })
        .from(inventoryAllocations)
        .where(and(ownerFilter(inventoryAllocations), eq(inventoryAllocations.godownId, id)))
        .limit(1),
    ]);
    if (inwards.length > 0 || transfers.length > 0 || allocs.length > 0) {
      throw new HttpStatusError(
        409,
        `Cannot delete Godown "${existing.name}" because it has stock inward, transfer, or allocation history.`
      );
    }
    return;
  }

  if (module === 'inventoryItems') {
    const [inwards, transfers, allocs] = await Promise.all([
      sqlDb
        .select({ id: inventoryStockEntries.id })
        .from(inventoryStockEntries)
        .where(and(ownerFilter(inventoryStockEntries), eq(inventoryStockEntries.itemId, id)))
        .limit(1),
      sqlDb
        .select({ id: inventoryTransfers.id })
        .from(inventoryTransfers)
        .where(and(ownerFilter(inventoryTransfers), eq(inventoryTransfers.itemId, id)))
        .limit(1),
      sqlDb
        .select({ id: inventoryAllocations.id })
        .from(inventoryAllocations)
        .where(and(ownerFilter(inventoryAllocations), eq(inventoryAllocations.itemId, id)))
        .limit(1),
    ]);
    if (inwards.length > 0 || transfers.length > 0 || allocs.length > 0) {
      throw new HttpStatusError(
        409,
        `Cannot delete Item "${existing.itemName}" because it is referenced in stock or transfer entries.`
      );
    }
    return;
  }

  if (module === 'inventoryStockEntries') {
    const bal = await computeGodownItemBalanceSql(
      ownerUid,
      String(existing.godownId || ''),
      String(existing.itemId || ''),
      { module: 'inventoryStockEntries', id }
    );
    if (bal.available < 0) {
      throw new HttpStatusError(
        409,
        `Cannot delete this Stock Inward entry because ${Math.abs(bal.available)} ${existing.unit || 'units'} have already been transferred or allocated from "${existing.godownName}".`
      );
    }
    return;
  }

  if (module === 'inventoryTransfers') {
    const bal = await computeGodownItemBalanceSql(
      ownerUid,
      String(existing.toGodownId || ''),
      String(existing.itemId || ''),
      { module: 'inventoryTransfers', id }
    );
    if (bal.available < 0) {
      throw new HttpStatusError(
        409,
        `Cannot delete this Transfer because the stock at destination "${existing.toGodownName}" has already been shifted or allocated.`
      );
    }
  }
}

async function syncFixedAssetLocationAfterInventoryWriteSql(
  ownerUid: string,
  module: FormModuleKey,
  savedRow: Record<string, any>
): Promise<void> {
  if (
    module !== 'inventoryStockEntries' &&
    module !== 'inventoryTransfers' &&
    module !== 'inventoryAllocations'
  ) {
    return;
  }
  const itemId = String(savedRow.itemId || '').trim();
  if (!itemId) return;

  const itemRows = (await withLandRecordsSchemaRecovery('inventoryItems', () =>
    sqlDb.select().from(inventoryItems).where(eq(inventoryItems.id, itemId)).limit(1)
  )) as Record<string, any>[];
  const item = itemRows[0];
  if (!item || String(item.itemCategory) !== 'Fixed Asset') return;

  if (module === 'inventoryStockEntries') {
    const updatePatch: Record<string, unknown> = {
      currentGodownId: String(savedRow.godownId || ''),
      currentGodownName: String(savedRow.godownName || ''),
      currentProjectId: String(savedRow.projectId || item.currentProjectId || ''),
      currentProjectName: String(savedRow.projectName || item.currentProjectName || ''),
      locationScopeType: String(savedRow.locationScopeType || 'Project Village'),
      officeLevelType: String(savedRow.officeLevelType || ''),
      officeId: String(savedRow.officeId || ''),
      officeName: String(savedRow.officeName || ''),
      officeAddress: String(savedRow.officeAddress || ''),
      village:
        savedRow.locationScopeType === 'Office Level'
          ? ''
          : String(savedRow.village || item.village || ''),
      updatedAt: new Date(),
    };
    await sqlDb.update(inventoryItems).set(updatePatch).where(eq(inventoryItems.id, item.id));
    return;
  }

  if (module === 'inventoryTransfers') {
    const updatePatch: Record<string, unknown> = {
      currentGodownId: String(savedRow.toGodownId || ''),
      currentGodownName: String(savedRow.toGodownName || ''),
      currentProjectId: String(savedRow.toProjectId || item.currentProjectId || ''),
      currentProjectName: String(savedRow.toProjectName || item.currentProjectName || ''),
      locationScopeType: String(savedRow.locationScopeType || 'Project Village'),
      officeLevelType: String(savedRow.officeLevelType || ''),
      officeId: String(savedRow.officeId || ''),
      officeName: String(savedRow.officeName || ''),
      officeAddress: String(savedRow.officeAddress || ''),
      village:
        savedRow.locationScopeType === 'Office Level'
          ? ''
          : String(savedRow.toVillage || savedRow.village || item.village || ''),
      assetCondition: String(savedRow.assetCondition || item.assetCondition || 'Working'),
      updatedAt: new Date(),
    };
    if (String(savedRow.newCustodian || '').trim()) {
      updatePatch.assignedCustodian = String(savedRow.newCustodian).trim();
    }
    await sqlDb.update(inventoryItems).set(updatePatch).where(eq(inventoryItems.id, item.id));
    return;
  }

  if (module === 'inventoryAllocations') {
    const recipientDisplay = String(
      savedRow.recipientName || savedRow.vdcShgName || savedRow.village || 'Allocated'
    ).trim();
    await sqlDb
      .update(inventoryItems)
      .set({
        currentGodownId: '',
        currentGodownName: `Allocated: ${recipientDisplay}`,
        assignedCustodian: recipientDisplay,
        locationScopeType: String(savedRow.locationScopeType || 'Project Village'),
        officeLevelType: String(savedRow.officeLevelType || ''),
        officeId: String(savedRow.officeId || ''),
        officeName: String(savedRow.officeName || ''),
        officeAddress: String(savedRow.officeAddress || ''),
        village: String(savedRow.village || item.village || ''),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(inventoryItems.id, item.id),
          or(eq(inventoryItems.ownerUid, ownerUid), isNull(inventoryItems.ownerUid))
        )
      );
  }
}

async function generateNextOrderNumberSql(
  ownerUid: string,
  table: any,
  noColumn: any,
  fyColumn: any,
  prefix: 'WO' | 'PO',
  financialYear: string,
  module: FormModuleKey
): Promise<string> {
  const rows = (await withLandRecordsSchemaRecovery(module, () =>
    sqlDb
      .select({ orderNo: noColumn })
      .from(table)
      .where(
        and(
          or(eq(table.ownerUid, ownerUid), isNull(table.ownerUid)),
          eq(fyColumn, financialYear)
        )
      )
  )) as Array<{ orderNo: string }>;

  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedFy = financialYear.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^${escapedPrefix}/${escapedFy}/(\\d+)$`, 'i');

  let maxSeq = 0;
  for (const r of rows) {
    const match = String(r.orderNo || '').trim().match(regex);
    if (match) {
      const seq = Number(match[1]);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}/${financialYear}/${String(maxSeq + 1).padStart(4, '0')}`;
}

async function fetchVendorMasterForOrderSql(
  actor: BackendActor,
  vendorId: string,
  targetOrgId: string | null,
  targetProjectId: string | null
): Promise<Record<string, any>> {
  const rows = (await withLandRecordsSchemaRecovery('financeVendorAccounts', () =>
    sqlDb
      .select()
      .from(financeVendorAccounts)
      .where(eq(financeVendorAccounts.id, vendorId))
      .limit(1)
  )) as Record<string, any>[];
  const vendor = rows[0];
  if (!vendor) {
    throw new HttpStatusError(400, 'Selected Vendor / Contractor does not exist in Vendor Master.');
  }
  if (!matchesOwnerScope(actor, vendor.ownerUid, vendor.createdByUid)) {
    throw new HttpStatusError(403, 'Access denied to selected Vendor workspace.');
  }
  if (!orgAllowedForActor(actor, vendor.organizationId)) {
    throw new HttpStatusError(403, 'Selected Vendor belongs to another organization.');
  }
  const vOrg = String(vendor.organizationId || '').trim();
  const rowOrg = String(targetOrgId || '').trim();
  if (vOrg && rowOrg && vOrg !== rowOrg) {
    throw new HttpStatusError(400, 'Selected Vendor belongs to a different organization.');
  }
  const vProj = String(vendor.projectId || '').trim();
  const rowProj = String(targetProjectId || '').trim();
  if (vProj && vProj !== ALL_PROJECTS_SCOPE_ID && rowProj && vProj !== rowProj) {
    throw new HttpStatusError(400, 'Selected Vendor is scoped to a different project.');
  }
  return vendor;
}

async function validateWorkOrPurchaseOrderMutationSql(
  actor: BackendActor,
  ownerUid: string,
  module: 'financeWorkOrders' | 'financePurchaseOrders',
  body: Record<string, unknown>,
  targetOrgId: string | null,
  targetProjectId: string | null,
  village: string,
  mutableCols: Record<string, unknown>,
  existingRow?: Record<string, any>
): Promise<void> {
  // 1. Compulsory Organizations, Projects & Location Scope (Project Village vs Office Level)
  if (!targetOrgId) {
    throw new HttpStatusError(400, 'Organization is compulsory.');
  }
  if (!targetProjectId || targetProjectId === ALL_PROJECTS_SCOPE_ID) {
    throw new HttpStatusError(400, 'Project is compulsory.');
  }
  const locationScopeType = normalizeLocationScopeType(
    mutableCols.locationScopeType ?? body.locationScopeType,
    'Project Village'
  );
  if (locationScopeType === 'Office Level') {
    const officeLevelType = String(mutableCols.officeLevelType || '').trim();
    const officeId = String(mutableCols.officeId || '').trim();
    if (!officeLevelType) {
      throw new HttpStatusError(400, 'Office Level Type is compulsory when Location Scope is Office Level.');
    }
    const office = await resolveOfficeRecordForWriteSql(
      actor,
      officeId,
      officeLevelType,
      targetOrgId,
      targetProjectId,
      false,
      existingRow ? String(existingRow.officeId || '') : undefined
    );
    applyResolvedOfficeToMutableAndGeo(office, mutableCols, body);
  } else {
    clearOfficeFromMutableCols(mutableCols);
    const stateName = asString(body.stateName, '', 120);
    const districtName = asString(body.districtName, '', 120);
    const blockName = asString(body.blockName, '', 120);
    const gramPanchayat = asString(body.gramPanchayat, '', 120);
    if (!stateName) throw new HttpStatusError(400, 'State is compulsory.');
    if (!districtName) throw new HttpStatusError(400, 'District is compulsory.');
    if (!blockName) throw new HttpStatusError(400, 'Block is compulsory.');
    if (!gramPanchayat) throw new HttpStatusError(400, 'Gram Panchayat is compulsory.');
    if (!village) throw new HttpStatusError(400, 'Village is compulsory.');
  }

  // 2. Compulsory Cost Category & Cost Centre
  if (!String(mutableCols.costCategoryId || '').trim()) {
    throw new HttpStatusError(400, 'Cost Category is compulsory.');
  }
  if (!String(mutableCols.costCentreId || '').trim()) {
    throw new HttpStatusError(400, 'Cost Centre is compulsory.');
  }

  // 3. Vendor Master lookup + auto-fetch read-only text fields
  const vendorId = String(mutableCols.vendorId || '').trim();
  const vendor = await fetchVendorMasterForOrderSql(actor, vendorId, targetOrgId, targetProjectId);
  const vendorChanged = !existingRow || String(existingRow.vendorId || '') !== vendor.id;
  if (vendorChanged && String(vendor.status || 'Active') !== 'Active') {
    throw new HttpStatusError(
      400,
      `Selected Vendor "${vendor.tradeName || vendor.legalName}" is "${vendor.status}". Only Active vendors can be assigned.`
    );
  }
  mutableCols.vendorId = vendor.id;
  mutableCols.vendorName = String(vendor.tradeName || vendor.legalName || '').trim();
  mutableCols.vendorGstin = String(vendor.gstinUin || '').trim();
  mutableCols.vendorPan = String(vendor.panNumber || '').trim();
  mutableCols.vendorMobile = String(vendor.mobileNo || '').trim();

  if (module === 'financeWorkOrders') {
    const linkedGodownId = String(mutableCols.linkedGodownId || '').trim();
    if (linkedGodownId) {
      const godown = await fetchInventoryGodownByIdSql(actor, linkedGodownId, 'Linked Godown');
      const gOrg = String(godown.organizationId || '').trim();
      if (gOrg && targetOrgId && gOrg !== targetOrgId) {
        throw new HttpStatusError(400, 'Linked Godown belongs to a different organization.');
      }
      const godownChanged = !existingRow || String(existingRow.linkedGodownId || '') !== godown.id;
      if (godownChanged && String(godown.status || 'Active') === 'Inactive') {
        throw new HttpStatusError(400, `Linked Godown "${godown.name}" is Inactive.`);
      }
      mutableCols.linkedGodownId = godown.id;
      mutableCols.linkedGodownName = String(godown.name || '').trim();
    } else {
      mutableCols.linkedGodownId = '';
      mutableCols.linkedGodownName = '';
    }

    if (existingRow) {
      mutableCols.workOrderNo = String(existingRow.workOrderNo || '').trim();
    } else {
      mutableCols.workOrderNo = await generateNextOrderNumberSql(
        ownerUid,
        financeWorkOrders,
        financeWorkOrders.workOrderNo,
        financeWorkOrders.financialYear,
        'WO',
        String(mutableCols.financialYear || ''),
        'financeWorkOrders'
      );
    }
    return;
  }

  // Purchase Order specific validations & enrichments
  const deliveryGodownId = String(mutableCols.deliveryGodownId || '').trim();
  const deliveryGodown = await fetchInventoryGodownByIdSql(
    actor,
    deliveryGodownId,
    'Delivery Godown'
  );
  const gOrg = String(deliveryGodown.organizationId || '').trim();
  if (gOrg && targetOrgId && gOrg !== targetOrgId) {
    throw new HttpStatusError(400, 'Delivery Godown belongs to a different organization.');
  }
  const godownChanged =
    !existingRow || String(existingRow.deliveryGodownId || '') !== deliveryGodown.id;
  if (godownChanged && String(deliveryGodown.status || 'Active') === 'Inactive') {
    throw new HttpStatusError(400, `Delivery Godown "${deliveryGodown.name}" is Inactive.`);
  }
  mutableCols.deliveryGodownId = deliveryGodown.id;
  mutableCols.deliveryGodownName = String(deliveryGodown.name || '').trim();
  mutableCols.godownLocationAddress = String(deliveryGodown.locationAddress || '').trim();
  mutableCols.godownInchargeName = String(deliveryGodown.storeInchargeName || '').trim();
  mutableCols.godownInchargePhone = String(deliveryGodown.storeInchargePhone || '').trim();

  const existingLines: PurchaseOrderLineItem[] = Array.isArray(existingRow?.lineItems)
    ? (existingRow.lineItems as PurchaseOrderLineItem[])
    : [];
  const existingById = new Map(existingLines.map((l) => [String(l.id || ''), l]));
  const incomingLines = mutableCols.lineItems as PurchaseOrderLineItem[];
  const round4 = (n: number) => Math.round(n * 10000) / 10000;

  // Ensure previously received lines are not removed
  if (existingRow) {
    const incomingIds = new Set(incomingLines.map((l) => l.id));
    for (const oldLine of existingLines) {
      if (Number(oldLine.receivedQty || 0) > 0 && !incomingIds.has(String(oldLine.id || ''))) {
        throw new HttpStatusError(
          400,
          `Cannot remove Item "${oldLine.itemName}" because ${oldLine.receivedQty} ${oldLine.uom} has already been received via GRN.`
        );
      }
    }
    if (
      String(mutableCols.poStatus || '') === 'Cancelled' &&
      existingLines.some((l) => Number(l.receivedQty || 0) > 0)
    ) {
      throw new HttpStatusError(
        400,
        'Cannot cancel a Purchase Order that already has stock received in a godown. Mark it as Closed instead.'
      );
    }
  }

  // Resolve Inventory Item Master details for every line item
  const uniqueItemIds = Array.from(new Set(incomingLines.map((l) => l.itemId)));
  const itemById = new Map<string, Record<string, any>>();
  await Promise.all(
    uniqueItemIds.map(async (itemId) => {
      const item = await fetchInventoryItemByIdSql(actor, itemId);
      const iOrg = String(item.organizationId || '').trim();
      if (iOrg && targetOrgId && iOrg !== targetOrgId) {
        throw new HttpStatusError(
          400,
          `Inventory Item "${item.itemName}" belongs to a different organization.`
        );
      }
      itemById.set(item.id, item);
    })
  );

  const enrichedLines: PurchaseOrderLineItem[] = incomingLines.map((line, idx) => {
    const item = itemById.get(line.itemId)!;
    const prevLine = existingById.get(line.id);
    const prevReceived = round4(Math.max(0, Number(prevLine?.receivedQty || 0)));
    const isNewOrChangedItem = !prevLine || String(prevLine.itemId) !== line.itemId;
    if (isNewOrChangedItem && String(item.status || 'Active') === 'Inactive') {
      throw new HttpStatusError(400, `Item "${item.itemName}" is Inactive.`);
    }
    if (prevReceived > 0 && String(prevLine?.itemId || '') !== line.itemId) {
      throw new HttpStatusError(
        400,
        `Item Row #${idx + 1}: Cannot change Item after stock has already been received.`
      );
    }
    if (line.orderedQty + 0.0001 < prevReceived) {
      throw new HttpStatusError(
        400,
        `Item "${item.itemName}": Ordered Qty (${line.orderedQty}) cannot be less than already received Qty (${prevReceived}).`
      );
    }
    const pendingQty = round4(Math.max(0, line.orderedQty - prevReceived));
    return {
      ...line,
      srNo: idx + 1,
      itemCode: String(item.itemCode || ''),
      itemName: String(item.itemName || ''),
      itemCategory: String(item.itemCategory || ''),
      subCategory: String(item.subCategory || ''),
      uom: String(item.unit || 'Piece'),
      receivedQty: prevReceived,
      pendingQty,
    };
  });

  mutableCols.lineItems = enrichedLines;

  // Keep receipt-derived statuses consistent when lines already have receipts
  if (existingRow) {
    const anyReceived = enrichedLines.some((l) => l.receivedQty > 0);
    const allReceived = enrichedLines.every((l) => l.pendingQty <= 0.0001);
    if (
      anyReceived &&
      mutableCols.poStatus !== 'Closed' &&
      mutableCols.poStatus !== 'Cancelled'
    ) {
      mutableCols.poStatus = allReceived ? 'Fully Received' : 'Partially Received';
    }
    mutableCols.poNumber = String(existingRow.poNumber || '').trim();
  } else {
    mutableCols.poNumber = await generateNextOrderNumberSql(
      ownerUid,
      financePurchaseOrders,
      financePurchaseOrders.poNumber,
      financePurchaseOrders.financialYear,
      'PO',
      String(mutableCols.financialYear || ''),
      'financePurchaseOrders'
    );
  }
}

export async function receivePurchaseOrderGrnSql(
  actor: BackendActor,
  poId: string,
  body: Record<string, unknown>
): Promise<{
  record: Record<string, any>;
  stockEntries: Record<string, any>[];
}> {
  if (actor.role !== 'admin' && actor.accessMode === 'view_only') {
    throw new HttpStatusError(
      403,
      'Data entry permission is deactivated for your account (View Only).'
    );
  }
  const perms = getEffectivePermissions(actor);
  if (!perms.canCreateRecords) {
    throw new HttpStatusError(403, 'Your role permissions do not allow recording stock receipts.');
  }
  if (!canEditForm(actor, 'financePurchaseOrders')) {
    throw new HttpStatusError(
      403,
      'Purchase Order Book is set to View Only or Hidden in your assigned permissions.'
    );
  }

  const cleanPoId = asString(poId, '', 128);
  if (!cleanPoId) {
    throw new HttpStatusError(400, 'Invalid Purchase Order ID.');
  }
  const grnDate = asString(body.grnDate, '', 40);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(grnDate)) {
    throw new HttpStatusError(400, 'GRN Date is required in YYYY-MM-DD format.');
  }
  const challanInvoiceNo = asString(body.challanInvoiceNo, '', 80);
  const grnRemarks = asString(body.remarks, '', 1200);
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw new HttpStatusError(400, 'Please enter received quantity for at least one PO line item.');
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const round4 = (n: number) => Math.round(n * 10000) / 10000;

  const parsedInputs: Array<{ id: string; itemId: string; receiveQty: number }> = [];
  const seenLineIds = new Set<string>();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const lineId = asString(obj.id, '', 80);
    const itemId = asString(obj.itemId, '', 128);
    const receiveQty = round4(asNumber(obj.receiveQty, 0));
    if (receiveQty <= 0) continue;
    if (!lineId || !itemId) {
      throw new HttpStatusError(400, 'Each GRN item entry must reference a valid PO line and Item.');
    }
    if (seenLineIds.has(lineId)) {
      throw new HttpStatusError(400, 'Duplicate PO line items detected in GRN submission.');
    }
    seenLineIds.add(lineId);
    parsedInputs.push({ id: lineId, itemId, receiveQty });
  }
  if (parsedInputs.length === 0) {
    throw new HttpStatusError(400, 'Enter a positive Receive Qty for at least one pending item.');
  }

  await enforceFormAccessAndValidationSql({
    actor,
    formKey: 'financePurchaseOrders',
  });

  await ensureFinanceSchemaOnDemand();
  await ensureInventorySchemaOnDemand();

  return await sqlDb.transaction(async (tx) => {
    const poRows = (await tx
      .select()
      .from(financePurchaseOrders)
      .where(eq(financePurchaseOrders.id, cleanPoId))
      .limit(1)) as Record<string, any>[];
    const po = poRows[0];
    if (!po) {
      throw new HttpStatusError(404, 'Purchase Order not found.');
    }
    if (!matchesOwnerScope(actor, po.ownerUid, po.createdByUid)) {
      throw new HttpStatusError(403, 'Access denied. This Purchase Order belongs to another workspace.');
    }
    if (!orgAllowedForActor(actor, po.organizationId)) {
      throw new HttpStatusError(403, 'Access denied. This Purchase Order belongs to another organization.');
    }
    if (!projectAllowedForActor(actor, po.projectId)) {
      throw new HttpStatusError(403, 'Access denied. This Purchase Order belongs to another project.');
    }
    if (
      String(po.locationScopeType || '') !== 'Office Level' &&
      !villageAllowedForActor(actor, String(po.village || po.villageName || ''))
    ) {
      throw new HttpStatusError(403, 'Access denied. You cannot receive stock outside your assigned villages.');
    }

    const allowedGrnStatuses = new Set(['Approved', 'Issued to Vendor', 'Partially Received']);
    if (!allowedGrnStatuses.has(String(po.poStatus || ''))) {
      throw new HttpStatusError(
        400,
        `Cannot receive GRN when PO Status is "${po.poStatus}". Allowed statuses: Approved, Issued to Vendor, Partially Received.`
      );
    }

    const godownRows = (await tx
      .select()
      .from(inventoryGodowns)
      .where(eq(inventoryGodowns.id, String(po.deliveryGodownId || '')))
      .limit(1)) as Record<string, any>[];
    const godown = godownRows[0];
    if (!godown) {
      throw new HttpStatusError(400, 'Assigned Delivery Godown no longer exists.');
    }

    const existingLines: PurchaseOrderLineItem[] = Array.isArray(po.lineItems)
      ? (po.lineItems as PurchaseOrderLineItem[])
      : [];
    const inputMap = new Map(parsedInputs.map((x) => [x.id, x]));
    const effectiveOwnerUid = String(po.ownerUid || actor.ownerUid);

    for (const inp of parsedInputs) {
      const targetLine = existingLines.find((l) => l.id === inp.id && l.itemId === inp.itemId);
      if (!targetLine) {
        throw new HttpStatusError(400, 'GRN references a line item that does not belong to this PO.');
      }
      const pending = round4(Math.max(0, Number(targetLine.orderedQty) - Number(targetLine.receivedQty || 0)));
      if (inp.receiveQty > pending + 0.0001) {
        throw new HttpStatusError(
          400,
          `Receive Qty (${inp.receiveQty}) exceeds Pending Qty (${pending}) for "${targetLine.itemName}".`
        );
      }
    }

    const insertedStockRows: Record<string, any>[] = [];
    const now = new Date();
    const updatedLines: PurchaseOrderLineItem[] = [];

    for (const line of existingLines) {
      const inp = inputMap.get(line.id);
      if (!inp) {
        const pendingQty = round4(Math.max(0, Number(line.orderedQty) - Number(line.receivedQty || 0)));
        updatedLines.push({ ...line, pendingQty });
        continue;
      }

      const itemRows = (await tx
        .select()
        .from(inventoryItems)
        .where(eq(inventoryItems.id, line.itemId))
        .limit(1)) as Record<string, any>[];
      const item = itemRows[0];
      if (!item) {
        throw new HttpStatusError(400, `Inventory Item "${line.itemName}" no longer exists.`);
      }

      if (String(item.itemCategory) === 'Fixed Asset') {
        if (inp.receiveQty !== 1) {
          throw new HttpStatusError(
            400,
            `Fixed Asset "${item.itemName}" inward quantity must be 1 per unique Asset Tag / Serial No.`
          );
        }
        const existingAssets = await tx
          .select({ id: inventoryStockEntries.id })
          .from(inventoryStockEntries)
          .where(
            and(
              or(
                eq(inventoryStockEntries.ownerUid, effectiveOwnerUid),
                isNull(inventoryStockEntries.ownerUid)
              ),
              eq(inventoryStockEntries.itemId, item.id)
            )
          )
          .limit(1);
        if (existingAssets.length > 0) {
          throw new HttpStatusError(
            409,
            `Fixed Asset "${item.itemName}" (${item.assetTagSerialNo}) already has an inward stock entry.`
          );
        }
      }

      const orderedQty = Math.max(0.0001, Number(line.orderedQty || 0));
      const unitRate = round2(Number(line.lineTotal || 0) / orderedQty);
      const totalValue = round2(inp.receiveQty * unitRate);
      const voucherRef = challanInvoiceNo
        ? `${po.poNumber} / ${challanInvoiceNo}`
        : String(po.poNumber || '');
      const remarksJoined = [grnRemarks, `GRN against PO ${po.poNumber}`]
        .filter(Boolean)
        .join(' — ');

      const poIsOffice = String(po.locationScopeType || '') === 'Office Level';
      const stockRowValues = {
        id: crypto.randomUUID(),
        ownerUid: effectiveOwnerUid,
        createdByUid: actor.uid,
        createdByEmail: actor.email,
        role: actor.role,
        organizationId: po.organizationId || null,
        organizationName: po.organizationName || null,
        projectId: po.projectId || null,
        projectName: po.projectName || null,
        stateName: po.stateName || null,
        districtName: po.districtName || null,
        tehsilName: po.tehsilName || null,
        blockName: po.blockName || null,
        clusterName: po.clusterName || null,
        villageName: poIsOffice ? '' : po.villageName || po.village || '',
        month: grnDate.slice(0, 7),
        entryDate: grnDate,
        createdAt: now,
        updatedAt: now,
        village: poIsOffice ? '' : String(po.village || po.villageName || ''),
        locationScopeType: poIsOffice ? 'Office Level' : 'Project Village',
        officeLevelType: poIsOffice ? String(po.officeLevelType || godown.officeLevelType || '') : '',
        officeId: poIsOffice ? String(po.officeId || godown.officeId || '') : '',
        officeName: poIsOffice ? String(po.officeName || godown.officeName || '') : '',
        officeAddress: poIsOffice ? String(po.officeAddress || godown.officeAddress || '') : '',
        sourceOrderType: 'PO',
        sourceOrderId: String(po.id || ''),
        sourceOrderNo: String(po.poNumber || ''),
        entryType: 'Purchase / Inward',
        voucherInvoiceNo: voucherRef,
        godownId: godown.id,
        godownName: String(godown.name || ''),
        itemId: item.id,
        itemCode: String(item.itemCode || ''),
        itemName: String(item.itemName || ''),
        itemCategory: String(item.itemCategory || 'Consumable Material'),
        unit: String(item.unit || 'Piece'),
        assetTagSerialNo: String(item.assetTagSerialNo || ''),
        quantity: inp.receiveQty,
        unitRate,
        totalValue,
        vendorId: String(po.vendorId || ''),
        vendorName: String(po.vendorName || ''),
        remarks: remarksJoined,
        costCategoryId: String(po.costCategoryId || ''),
        costCategoryName: String(po.costCategoryName || ''),
        costCentreId: String(po.costCentreId || ''),
        costCentreName: String(po.costCentreName || ''),
      };

      const [insertedStock] = await tx
        .insert(inventoryStockEntries)
        .values(stockRowValues)
        .returning();
      if (insertedStock) {
        insertedStockRows.push(insertedStock);
      }

      if (String(item.itemCategory) === 'Fixed Asset') {
        await tx
          .update(inventoryItems)
          .set({
            currentGodownId: godown.id,
            currentGodownName: String(godown.name || ''),
            currentProjectId: String(po.projectId || item.currentProjectId || ''),
            currentProjectName: String(po.projectName || item.currentProjectName || ''),
            locationScopeType: poIsOffice ? 'Office Level' : 'Project Village',
            officeLevelType: poIsOffice
              ? String(po.officeLevelType || godown.officeLevelType || '')
              : '',
            officeId: poIsOffice ? String(po.officeId || godown.officeId || '') : '',
            officeName: poIsOffice ? String(po.officeName || godown.officeName || '') : '',
            officeAddress: poIsOffice ? String(po.officeAddress || godown.officeAddress || '') : '',
            village: poIsOffice ? '' : String(po.village || item.village || ''),
            updatedAt: now,
          })
          .where(eq(inventoryItems.id, item.id));
      }

      const newReceived = round4(Number(line.receivedQty || 0) + inp.receiveQty);
      const newPending = round4(Math.max(0, Number(line.orderedQty || 0) - newReceived));
      updatedLines.push({
        ...line,
        receivedQty: newReceived,
        pendingQty: newPending,
      });
    }

    const allReceived = updatedLines.every((l) => l.pendingQty <= 0.0001);
    const nextPoStatus = allReceived ? 'Fully Received' : 'Partially Received';

    const [updatedPo] = await tx
      .update(financePurchaseOrders)
      .set({
        lineItems: updatedLines,
        poStatus: nextPoStatus,
        updatedAt: now,
      })
      .where(eq(financePurchaseOrders.id, po.id))
      .returning();

    return {
      record: serializeFormRow(updatedPo),
      stockEntries: insertedStockRows.map(serializeFormRow),
    };
  });
}

