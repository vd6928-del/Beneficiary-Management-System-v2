/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'crypto';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import {
  ensureDashboardConfigsSchemaOnDemand,
  extractSqlErrorCode,
  sqlDb,
} from './sqlPool.ts';
import {
  costCategories,
  costCentres,
  dashboardConfigs,
  type SqlDashboardConfigRow,
} from './schema.ts';
import type { BackendActor } from '../middleware/auth.ts';
import { HttpStatusError, listBeneficiariesForActor } from './beneficiariesSql.ts';
import {
  ALL_MODULE_KEYS,
  isValidAnyModule,
  listFormRecordsSql,
} from './formsSql.ts';
import {
  listCustomFormsWithCountsSql,
  listCustomFormSubmissionsSql,
  listOrganizationsSql,
  listProjectsBundleSql,
} from './portalSql.ts';
import { listAuditLogsForActorSql } from './adminSql.ts';
import {
  canAccessForm,
  canAccessOrganization,
  canAccessProject,
  getEffectiveAssignedOrgIds,
  getEffectivePermissions,
  isValidSecurityRole,
  MODULE_TO_FORM_KEY,
  resolveEffectiveProfileForScope,
  type SecurityRole,
} from '../lib/roles.ts';
import type { ModuleKey } from '../types.ts';
import type {
  DashboardAuditLogItem,
  DashboardBudgetAlertItem,
  DashboardConfigScopeType,
  DashboardConfigVisibility,
  DashboardDuplicateFlagItem,
  DashboardInsightsResponse,
  DashboardKycGstFlagItem,
  DashboardOverviewResponse,
  DashboardSavedConfig,
  DashboardScopeFilters,
  DashboardTaskDraftItem,
  DashboardTaskIncompleteItem,
  DashboardTaskPendingItem,
  ExplorerAggregationOp,
  ExplorerColumnDef,
  ExplorerMetricSpec,
  ExplorerRequest,
  ExplorerResponse,
} from '../types/myDashboard.ts';

interface ModuleMeta {
  key: ModuleKey;
  label: string;
  tabId: string;
  category: string;
  formKey: string;
}

const MODULE_META_LIST: ModuleMeta[] = [
  { key: 'beneficiaries', label: 'Beneficiary Register', tabId: 'directory', category: 'Baseline & Household', formKey: 'directory' },
  { key: 'landRecords', label: 'Land Records Detail', tabId: 'landRecords', category: 'Baseline & Household', formKey: 'landRecords' },
  { key: 'activities', label: 'Climate-Resilient Agriculture (CRA)', tabId: 'cra', category: 'Climate-Resilient Agriculture', formKey: 'cra' },
  { key: 'trainings', label: 'Trainings & Meetings (Form 2)', tabId: 'trainings', category: 'Trainings & Capacity Building', formKey: 'trainings' },
  { key: 'nutritionLogs', label: 'Health & Nutrition (Form 3)', tabId: 'nutrition', category: 'Healthcare & Nutrition', formKey: 'nutrition' },
  { key: 'convergences', label: 'Convergence (Form 4)', tabId: 'convergence', category: 'Convergence & Govt Schemes', formKey: 'convergence' },
  { key: 'sprinklers', label: 'Beneficiary Cash Contribution Register', tabId: 'sprinkler', category: 'Climate-Resilient Agriculture', formKey: 'sprinkler' },
  { key: 'cropDemoRecords', label: 'Crop Demo Sheet (Form 8)', tabId: 'cropDemo', category: 'Climate-Resilient Agriculture', formKey: 'cropDemo' },
  { key: 'waterBudgets', label: 'Water Budget (Form 9)', tabId: 'waterBudget', category: 'Watershed Development', formKey: 'waterBudget' },
  { key: 'netPlans', label: 'Net Plan (Form 10)', tabId: 'netPlan', category: 'Watershed Development', formKey: 'netPlan' },
  { key: 'rainfallLogs', label: 'Daily Rainfall Log (Form 11)', tabId: 'rainfall', category: 'Watershed Development', formKey: 'rainfall' },
  { key: 'dugwellLogs', label: 'Dugwell Water Level (Form 12)', tabId: 'dugwell', category: 'Watershed Development', formKey: 'dugwell' },
  { key: 'waterStorageStructures', label: 'Water Storage Structure (WHS) Details', tabId: 'waterStorageStructure', category: 'Watershed Development', formKey: 'waterStorageStructure' },
  { key: 'swcWorks', label: 'Soil & Water Conservation (SWC) Works', tabId: 'swcWork', category: 'Watershed Development', formKey: 'swcWork' },
  { key: 'cropCuttingLogs', label: 'Crop Cutting Data (Form 13)', tabId: 'cropCutting', category: 'Climate-Resilient Agriculture', formKey: 'cropCutting' },
  { key: 'financeGrants', label: 'Finance: Grants & Receipts', tabId: 'financeGrants', category: 'Finance Management', formKey: 'financeGrants' },
  { key: 'financeMasters', label: 'Finance: Head & Activity Master', tabId: 'financeMasters', category: 'Finance Management', formKey: 'financeMasters' },
  { key: 'financeBudgets', label: 'Finance: Budget Master', tabId: 'financeBudgets', category: 'Finance Management', formKey: 'financeBudgets' },
  { key: 'financeExpenses', label: 'Finance: Expense Entry', tabId: 'financeExpenses', category: 'Finance Management', formKey: 'financeExpenses' },
  { key: 'financeBeneficiaryAccounts', label: 'Finance: Beneficiary Accounts', tabId: 'financeBeneficiaryAccounts', category: 'Finance Management', formKey: 'financeBeneficiaryAccounts' },
  { key: 'financeVendorAccounts', label: 'Finance: Vendor Accounts', tabId: 'financeVendorAccounts', category: 'Finance Management', formKey: 'financeVendorAccounts' },
  { key: 'costCategories', label: 'Finance: Cost Categories', tabId: 'financeCostCentres', category: 'Finance Management', formKey: 'financeCostCentres' },
  { key: 'costCentres', label: 'Finance: Cost Centres', tabId: 'financeCostCentres', category: 'Finance Management', formKey: 'financeCostCentres' },
  { key: 'financeWorkOrders', label: 'Finance: Work Order Book', tabId: 'financeWorkOrders', category: 'Finance Management', formKey: 'financeWorkOrders' },
  { key: 'financePurchaseOrders', label: 'Finance: Purchase Order Book', tabId: 'financePurchaseOrders', category: 'Finance Management', formKey: 'financePurchaseOrders' },
  { key: 'inventoryGodowns', label: 'Inventory: Godown & Store Master', tabId: 'inventoryGodowns', category: 'Inventory & Stock Management', formKey: 'inventoryGodowns' },
  { key: 'inventoryItems', label: 'Inventory: Item & Asset Catalog', tabId: 'inventoryCatalog', category: 'Inventory & Stock Management', formKey: 'inventoryCatalog' },
  { key: 'inventoryStockEntries', label: 'Inventory: Opening & Stock Inward', tabId: 'inventoryCatalog', category: 'Inventory & Stock Management', formKey: 'inventoryCatalog' },
  { key: 'inventoryTransfers', label: 'Inventory: Stock & Asset Transfers', tabId: 'inventoryTransfers', category: 'Inventory & Stock Management', formKey: 'inventoryTransfers' },
  { key: 'inventoryAllocations', label: 'Inventory: Village & Beneficiary Allocations', tabId: 'inventoryAllocations', category: 'Inventory & Stock Management', formKey: 'inventoryAllocations' },
  { key: 'kharifCropSurveys', label: 'Kharif Crop & Area Survey', tabId: 'kharifCropSurvey', category: 'Surveys', formKey: 'kharifCropSurvey' },
  { key: 'rabiCropSurveys', label: 'Rabi Crop & Area Survey', tabId: 'rabiCropSurvey', category: 'Surveys', formKey: 'rabiCropSurvey' },
  { key: 'zaidCropSurveys', label: 'Zaid Crop & Area Survey', tabId: 'zaidCropSurvey', category: 'Surveys', formKey: 'zaidCropSurvey' },
];

const MODULE_META_MAP = new Map<ModuleKey, ModuleMeta>(
  MODULE_META_LIST.map((m) => [m.key, m])
);

const SENSITIVE_ID_KEYS = new Set([
  'uniqueId',
  'familyUniqueId',
  'memberUniqueId',
  'beneficiaryUniqueId',
  'aadhaarNo',
  'mobileNo',
  'alternateMobileNo',
  'observerMobile',
  'samagraId',
  'samagraIdNo',
  'farmerIdSamagra',
  'pinCode',
  'pincode',
  'panNumber',
  'accountNumber',
  'accountNo',
  'bankAccountNumber',
  'bankAccount',
  'ifscCode',
  'gstinUin',
  'msmeUdyamNo',
  'lowerNilTdsCertNo',
  'khasraNumber',
  'khasraNo',
  'voucherNo',
  'billInvoiceNo',
  'grantCode',
  'budgetCode',
  'referenceNo',
  'meetingId',
  'receiptNo',
  'sampleIdShcNo',
  'sampleId',
  'villageCode',
  'stationId',
  'tsAs',
  'sn',
  'code',
]);

const CRA_SUBFORM_DATASETS = [
  {
    key: 'cra_crop_rotation_practices',
    subKey: 'crop_rotation_practices',
    formKey: 'cra:crop_rotation_practices',
    label: 'CRA: Crop Rotation Practices',
    tabId: 'cra:crop_rotation_practices',
    category: 'Climate-Resilient Agriculture',
  },
  {
    key: 'cra_soil_health_card_reports',
    subKey: 'soil_health_card_reports',
    formKey: 'cra:soil_health_card_reports',
    label: 'CRA: Soil Health Card Reports',
    tabId: 'cra:soil_health_card_reports',
    category: 'Climate-Resilient Agriculture',
  },
  {
    key: 'cra_mixed_intercropping',
    subKey: 'mixed_intercropping',
    formKey: 'cra:mixed_intercropping',
    label: 'CRA: Mixed & Intercropping',
    tabId: 'cra:mixed_intercropping',
    category: 'Climate-Resilient Agriculture',
  },
  {
    key: 'cra_organic_fertilizers_formulations',
    subKey: 'organic_fertilizers_formulations',
    formKey: 'cra:organic_fertilizers_formulations',
    label: 'CRA: Use of Organic Fertilizers & Organic Formulations',
    tabId: 'cra:organic_fertilizers_formulations',
    category: 'Climate-Resilient Agriculture',
  },
] as const;

const CRA_SUBFORM_DATASET_MAP = new Map<string, (typeof CRA_SUBFORM_DATASETS)[number]>(
  CRA_SUBFORM_DATASETS.map((d) => [d.key, d])
);

function resolveCraSubKeyForRow(row: Record<string, any>): string {
  const fd = row.formData && typeof row.formData === 'object' ? row.formData : {};
  const rel = String(fd.relatedFormKey || '').trim();
  if (
    rel === 'crop_rotation_practices' ||
    rel === 'soil_health_card_reports' ||
    rel === 'mixed_intercropping' ||
    rel === 'organic_fertilizers_formulations'
  ) {
    return rel;
  }
  const name = String(row.activityName || '').trim();
  if (name === 'Soil Health Card Reports') return 'soil_health_card_reports';
  if (name === 'Mixed & Intercropping') return 'mixed_intercropping';
  if (name === 'Use of Organic Fertilizers & Organic Formulations') {
    return 'organic_fertilizers_formulations';
  }
  return 'crop_rotation_practices';
}

function cleanStr(val: unknown, maxLen = 200, fallback = ''): string {
  if (typeof val === 'string') return val.trim().slice(0, maxLen);
  if (typeof val === 'number' && Number.isFinite(val)) return String(val).slice(0, maxLen);
  return fallback;
}

function asNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function parseDateIso(val: unknown): string {
  if (typeof val !== 'string') return '';
  const clean = val.trim();
  if (!clean) return '';
  const isoMatch = clean.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().slice(0, 10);
}

function parseFilters(raw: Partial<DashboardScopeFilters> | Record<string, unknown>): DashboardScopeFilters {
  const periodRaw = Number(raw.periodDays);
  const periodDays: 7 | 30 | 90 = periodRaw === 7 || periodRaw === 90 ? periodRaw : 30;
  return {
    organizationId: cleanStr(raw.organizationId, 128, 'ALL') || 'ALL',
    projectId: cleanStr(raw.projectId, 128, 'ALL') || 'ALL',
    districtName: cleanStr(raw.districtName, 120, 'ALL') || 'ALL',
    blockName: cleanStr(raw.blockName, 120, 'ALL') || 'ALL',
    village: cleanStr(raw.village, 120, 'ALL') || 'ALL',
    status: cleanStr(raw.status, 120, 'ALL') || 'ALL',
    category: cleanStr(raw.category, 160, 'ALL') || 'ALL',
    costCategory: cleanStr(raw.costCategory, 200, 'ALL') || 'ALL',
    costCentre: cleanStr(raw.costCentre, 200, 'ALL') || 'ALL',
    dateFrom: parseDateIso(raw.dateFrom),
    dateTo: parseDateIso(raw.dateTo),
    periodDays,
    search: cleanStr(raw.search, 160, ''),
  };
}

function resolveEffectiveActorForDashboard(
  rawActor: BackendActor,
  filters: DashboardScopeFilters
): BackendActor {
  const orgId = filters.organizationId !== 'ALL' ? filters.organizationId : null;
  const projId = filters.projectId !== 'ALL' ? filters.projectId : null;

  if (orgId && rawActor.role !== 'admin') {
    const allowedOrgs = getEffectiveAssignedOrgIds(rawActor);
    if (!canAccessOrganization(rawActor.role, allowedOrgs, orgId)) {
      throw new HttpStatusError(403, 'Access denied: Selected organization is outside your assigned scope.');
    }
  }
  if (projId && rawActor.role !== 'admin') {
    if (!canAccessProject(rawActor.role, rawActor.assignedProjectIds, projId)) {
      throw new HttpStatusError(403, 'Access denied: Selected project is outside your assigned scope.');
    }
  }

  const { profile } = resolveEffectiveProfileForScope(rawActor, orgId, projId);
  return (profile || rawActor) as BackendActor;
}

function getPermittedModulesForActor(actor: BackendActor): ModuleMeta[] {
  return MODULE_META_LIST.filter((m) => canAccessForm(actor, m.formKey));
}

function extractRecordDate(row: Record<string, any>): string {
  const candidates = [
    row.entryDate,
    row.workOrderDate,
    row.poDate,
    row.expenseDate,
    row.receiptDate,
    row.dateOfTrainingMeeting,
    row.sowingDate,
    row.date,
    row.harvestDate,
    row.measurementDate,
    row.createdAt,
  ];
  for (const c of candidates) {
    const parsed = parseDateIso(c);
    if (parsed) return parsed;
  }
  return '';
}

function extractStatus(module: ModuleKey, row: Record<string, any>): string {
  if (module === 'financeExpenses') return cleanStr(row.approvalStatus || row.status, 80, '');
  if (module === 'financeBeneficiaryAccounts') {
    const ver = Array.isArray(row.panVerificationStatus) ? row.panVerificationStatus : [];
    return ver.length > 0 ? ver.join(', ') : '';
  }
  if (module === 'activities') {
    const fd = row.formData && typeof row.formData === 'object' ? row.formData : {};
    if (typeof fd.testingStatus === 'string' && fd.testingStatus.trim()) {
      return fd.testingStatus.trim();
    }
    return cleanStr(row.status, 100, '');
  }
  if (module === 'convergences') return cleanStr(row.workStatus || row.status, 80, '');
  if (module === 'waterBudgets') return cleanStr(row.status, 80, '');
  if (module === 'financeWorkOrders') return cleanStr(row.orderStatus, 80, '');
  if (module === 'financePurchaseOrders') return cleanStr(row.poStatus, 80, '');
  if (
    module === 'financeGrants' ||
    module === 'financeBudgets' ||
    module === 'financeMasters' ||
    module === 'financeVendorAccounts'
  ) {
    return cleanStr(row.status, 80, '');
  }
  return cleanStr(row.status || row.workStatus, 80, '');
}

function extractCategory(meta: ModuleMeta, row: Record<string, any>): string {
  if (meta.key === 'activities') return cleanStr(row.theme, 120, meta.category);
  if (meta.key === 'trainings' || meta.key === 'nutritionLogs' || meta.key === 'convergences') {
    return cleanStr(row.theme || row.department, 120, meta.category);
  }
  if (meta.key === 'financeExpenses' || meta.key === 'financeBudgets') {
    return cleanStr(row.budgetHead || row.activityTheme, 120, meta.category);
  }
  return meta.category;
}

function extractEntityName(meta: ModuleMeta, row: Record<string, any>): string {
  return (
    cleanStr(
      row.name ||
        row.itemName ||
        row.recipientName ||
        row.farmerName ||
        row.nameOfFarmer ||
        row.nameOfParticipant ||
        row.nameOfBeneficiary ||
        row.beneficiaryName ||
        row.legalName ||
        row.tradeName ||
        row.workTitle ||
        row.workOrderNo ||
        row.poNumber ||
        row.vendorName ||
        row.grantTitle ||
        row.budgetHead ||
        row.vendorPayeeName ||
        row.village,
      200
    ) || meta.label
  );
}

function extractAreaHa(module: ModuleKey, row: Record<string, any>): number {
  if (module === 'landRecords') return asNum(row.cultivableAreaHa ?? row.totalLandHoldingHa, 0);
  if (module === 'nutritionLogs') return asNum(row.areaHa, 0);
  if (module === 'convergences') return asNum(row.areaCoveredHa ?? row.areaPlannedHa, 0);
  if (module === 'sprinklers') return asNum(row.areaCoveredHac ?? row.totalAreaSprinklerHa, 0);
  if (module === 'cropDemoRecords') return asNum(row.demoAreaHa ?? row.totalAreaHa, 0);
  if (module === 'waterBudgets') return asNum(row.villageAreaHa, 0);
  if (module === 'netPlans') return asNum(row.totalAreaHa, 0);
  if (module === 'swcWorks') return asNum(row.areaTreatedHa, 0);
  if (module === 'activities') {
    const fd = row.formData && typeof row.formData === 'object' ? row.formData : {};
    if (fd.areaUnderCropRotationHa !== undefined) return asNum(fd.areaUnderCropRotationHa, 0);
    if (fd.areaUnderMixedCroppingHa !== undefined) return asNum(fd.areaUnderMixedCroppingHa, 0);
    if (fd.areaUnderMixedIntercroppingHa !== undefined) {
      return asNum(fd.areaUnderMixedIntercroppingHa, 0);
    }
    if (
      fd.relatedFormKey === 'organic_fertilizers_formulations' &&
      (fd.fertilizerTotalCoveredAreaHa !== undefined || fd.formulationTotalCoveredAreaHa !== undefined)
    ) {
      const fertArea = asNum(fd.fertilizerTotalCoveredAreaHa, 0);
      const formArea = asNum(fd.formulationTotalCoveredAreaHa, 0);
      const maxArea = Math.max(fertArea, formArea);
      if (maxArea > 0) return maxArea;
    }
    if (fd.totalRakbaHa !== undefined) return asNum(fd.totalRakbaHa, 0);
    if (String(row.unit1Name || '').toLowerCase().includes('ha')) {
      return asNum(row.unit1Value, 0);
    }
  }
  return 0;
}

function extractAmountRs(module: ModuleKey, row: Record<string, any>): number {
  if (module === 'financeGrants') return asNum(row.sanctionedAmount, 0);
  if (module === 'financeBudgets') return asNum(row.revisedAmount || row.allocatedAmount, 0);
  if (module === 'financeExpenses') return asNum(row.netAmount || row.grossAmount, 0);
  if (module === 'financeWorkOrders') return asNum(row.grossWorkOrderValue, 0);
  if (module === 'financePurchaseOrders') return asNum(row.grandTotalPoValue, 0);
  if (module === 'convergences') {
    return asNum(row.actualExpenses || row.estimatedAmount || row.beneficiaryContributionRs, 0);
  }
  if (module === 'sprinklers') return asNum(row.contributionAmount || row.totalAmount, 0);
  if (module === 'cropDemoRecords') return asNum(row.netProfit ?? row.netProfitRs ?? row.totalExp, 0);
  if (module === 'inventoryItems') return asNum(row.purchaseValue, 0);
  if (module === 'inventoryStockEntries') return asNum(row.totalValue, 0);
  if (module === 'waterStorageStructures' || module === 'swcWorks') {
    return asNum(row.totalActualExpenses || row.estimatedCost, 0);
  }
  return 0;
}

function matchesScopeFilters(
  meta: ModuleMeta,
  row: Record<string, any>,
  filters: DashboardScopeFilters
): boolean {
  if (filters.organizationId !== 'ALL') {
    if (cleanStr(row.organizationId, 128) !== filters.organizationId) return false;
  }
  if (filters.projectId !== 'ALL') {
    const rowProj = cleanStr(row.projectId, 128);
    if (rowProj !== filters.projectId && !(meta.key === 'financeVendorAccounts' && rowProj === 'ALL_PROJECTS')) {
      return false;
    }
  }
  if (filters.districtName !== 'ALL') {
    if (cleanStr(row.districtName, 120).toLowerCase() !== filters.districtName.toLowerCase()) {
      return false;
    }
  }
  if (filters.blockName !== 'ALL') {
    if (cleanStr(row.blockName, 120).toLowerCase() !== filters.blockName.toLowerCase()) {
      return false;
    }
  }
  if (filters.village !== 'ALL') {
    const rv = cleanStr(row.village || row.villageName, 120).toLowerCase();
    if (rv !== filters.village.toLowerCase()) return false;
  }
  if (filters.status !== 'ALL') {
    if (extractStatus(meta.key, row).toLowerCase() !== filters.status.toLowerCase()) {
      return false;
    }
  }
  if (filters.category !== 'ALL') {
    if (extractCategory(meta, row).toLowerCase() !== filters.category.toLowerCase()) {
      return false;
    }
  }
  if (filters.costCategory !== 'ALL') {
    const qCostCat = filters.costCategory.toLowerCase();
    const rowCatName = cleanStr(row.costCategoryName, 240).toLowerCase();
    const rowCatId = cleanStr(row.costCategoryId, 128).toLowerCase();
    if (rowCatName !== qCostCat && rowCatId !== qCostCat) {
      return false;
    }
  }
  if (filters.costCentre !== 'ALL') {
    const qCostCtr = filters.costCentre.toLowerCase();
    const rowCtrName = cleanStr(row.costCentreName, 240).toLowerCase();
    const rowCtrId = cleanStr(row.costCentreId, 128).toLowerCase();
    if (rowCtrName !== qCostCtr && rowCtrId !== qCostCtr) {
      return false;
    }
  }
  if (filters.dateFrom || filters.dateTo) {
    const d = extractRecordDate(row);
    if (!d) return false;
    if (filters.dateFrom && d < filters.dateFrom) return false;
    if (filters.dateTo && d > filters.dateTo) return false;
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    const hay = [
      extractEntityName(meta, row),
      row.uniqueId,
      row.beneficiaryUniqueId,
      row.village,
      row.blockName,
      row.districtName,
      row.projectName,
      row.organizationName,
      row.activityName,
      row.theme,
      row.costCategoryName,
      row.costCentreName,
      row.khasraNumber,
      row.khasraNo,
      row.voucherNo,
      row.grantTitle,
      row.budgetHead,
      row.panNumber,
      row.aadhaarNo,
      row.mobileNo,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

async function loadScopedCostMasterRowsSql(
  actor: BackendActor,
  organizationIdFilter: string
) {
  try {
    const [catRows, ctrRows] = await Promise.all([
      sqlDb
        .select({
          id: costCategories.id,
          name: costCategories.name,
          organizationId: costCategories.organizationId,
        })
        .from(costCategories)
        .where(or(eq(costCategories.ownerUid, actor.ownerUid), isNull(costCategories.ownerUid))),
      sqlDb
        .select({
          id: costCentres.id,
          name: costCentres.name,
          costCategoryId: costCentres.costCategoryId,
          costCategoryName: costCentres.costCategoryName,
          organizationId: costCentres.organizationId,
        })
        .from(costCentres)
        .where(or(eq(costCentres.ownerUid, actor.ownerUid), isNull(costCentres.ownerUid))),
    ]);

    const matchesOrg = (orgId: string | null | undefined) =>
      organizationIdFilter === 'ALL' || !orgId || orgId === organizationIdFilter;

    return {
      categories: catRows.filter((r) => matchesOrg(r.organizationId)),
      centres: ctrRows.filter((r) => matchesOrg(r.organizationId)),
    };
  } catch {
    return { categories: [], centres: [] };
  }
}

async function fetchScopedModuleRecords(
  actor: BackendActor,
  meta: ModuleMeta
): Promise<Record<string, any>[]> {
  try {
    if (meta.key === 'beneficiaries') {
      return (await listBeneficiariesForActor(actor)) as unknown as Record<string, any>[];
    }
    return (await listFormRecordsSql(actor, meta.key)) as Record<string, any>[];
  } catch (err) {
    if (err instanceof HttpStatusError && (err.status === 403 || err.status === 404)) {
      return [];
    }
    throw err;
  }
}

async function loadPermittedDataBundle(
  actor: BackendActor,
  modulesToLoad: ModuleMeta[]
): Promise<Map<ModuleKey, Record<string, any>[]>> {
  const result = new Map<ModuleKey, Record<string, any>[]>();
  const CONCURRENCY = 3;
  for (let i = 0; i < modulesToLoad.length; i += CONCURRENCY) {
    const batch = modulesToLoad.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (meta) => {
        const rows = await fetchScopedModuleRecords(actor, meta);
        result.set(meta.key, rows);
      })
    );
  }
  return result;
}

function isBlank(v: unknown): boolean {
  return v === undefined || v === null || String(v).trim() === '';
}

function countIncompleteAndPending(
  bundle: Map<ModuleKey, Record<string, any>[]>,
  filters: DashboardScopeFilters
) {
  let incompleteCount = 0;
  let pendingCount = 0;

  const bens = (bundle.get('beneficiaries') || []).filter((r) =>
    matchesScopeFilters(MODULE_META_MAP.get('beneficiaries')!, r, filters)
  );
  for (const b of bens) {
    if (isBlank(b.aadhaarNo) || isBlank(b.mobileNo) || isBlank(b.fatherHusbandName)) {
      incompleteCount += 1;
    }
  }

  const lands = (bundle.get('landRecords') || []).filter((r) =>
    matchesScopeFilters(MODULE_META_MAP.get('landRecords')!, r, filters)
  );
  for (const l of lands) {
    if (isBlank(l.khasraNumber) || !Array.isArray(l.soilTypes) || l.soilTypes.length === 0) {
      incompleteCount += 1;
    }
  }

  const cra = (bundle.get('activities') || []).filter((r) =>
    matchesScopeFilters(MODULE_META_MAP.get('activities')!, r, filters)
  );
  for (const a of cra) {
    const fd = a.formData && typeof a.formData === 'object' ? a.formData : {};
    if (fd.testingStatus === 'Sample Collected' || fd.testingStatus === 'Sent to Lab') {
      pendingCount += 1;
    }
  }

  const exps = (bundle.get('financeExpenses') || []).filter((r) =>
    matchesScopeFilters(MODULE_META_MAP.get('financeExpenses')!, r, filters)
  );
  for (const e of exps) {
    if (String(e.approvalStatus || '').toLowerCase() === 'pending') {
      pendingCount += 1;
    }
  }

  const benAccs = (bundle.get('financeBeneficiaryAccounts') || []).filter((r) =>
    matchesScopeFilters(MODULE_META_MAP.get('financeBeneficiaryAccounts')!, r, filters)
  );
  for (const acc of benAccs) {
    if (
      isBlank(acc.panNumber) ||
      isBlank(acc.accountNumber) ||
      isBlank(acc.ifscCode) ||
      isBlank(acc.bankPassbookAttachment)
    ) {
      incompleteCount += 1;
    }
  }

  return { incompleteCount, pendingCount };
}

export async function getMyDashboardOverviewSql(
  rawActor: BackendActor,
  rawQuery: Record<string, unknown>
): Promise<DashboardOverviewResponse> {
  const filters = parseFilters(rawQuery);
  const actor = resolveEffectiveActorForDashboard(rawActor, filters);
  const perms = getEffectivePermissions(actor);
  const permittedModules = getPermittedModulesForActor(actor);

  const [orgs, projectsBundle, bundle, costMasters] = await Promise.all([
    listOrganizationsSql(actor).catch(() => []),
    listProjectsBundleSql(actor, { includeTeam: false }).catch(() => ({
      projects: [],
      locations: [],
      teamMembers: [],
    })),
    loadPermittedDataBundle(actor, permittedModules),
    loadScopedCostMasterRowsSql(actor, filters.organizationId),
  ]);

  const districts = new Set<string>();
  const blocks = new Set<string>();
  const villages = new Set<string>();
  const statuses = new Set<string>();
  const categories = new Set<string>();
  const costCategorySet = new Set<string>();
  const costCentreSet = new Set<string>();
  const costCategoryCentresMap = new Map<string, Set<string>>();

  const catNameById = new Map<string, string>();
  for (const cat of costMasters.categories) {
    const catName = cleanStr(cat.name, 200);
    if (catName) {
      costCategorySet.add(catName);
      if (cat.id) catNameById.set(cat.id, catName);
      if (!costCategoryCentresMap.has(catName)) {
        costCategoryCentresMap.set(catName, new Set<string>());
      }
    }
  }
  for (const ctr of costMasters.centres) {
    const ctrName = cleanStr(ctr.name, 200);
    const catName =
      cleanStr(ctr.costCategoryName, 200) || catNameById.get(ctr.costCategoryId) || '';
    if (ctrName) costCentreSet.add(ctrName);
    if (catName) {
      costCategorySet.add(catName);
      const bucket = costCategoryCentresMap.get(catName) || new Set<string>();
      if (ctrName) bucket.add(ctrName);
      costCategoryCentresMap.set(catName, bucket);
    }
  }

  for (const loc of projectsBundle.locations) {
    if (loc.districtName) districts.add(loc.districtName);
    if (loc.block) blocks.add(loc.block);
    if (loc.village) villages.add(loc.village);
  }

  const now = new Date();
  const msDay = 24 * 60 * 60 * 1000;
  const currentStart = new Date(now.getTime() - filters.periodDays * msDay)
    .toISOString()
    .slice(0, 10);
  const prevStart = new Date(now.getTime() - filters.periodDays * 2 * msDay)
    .toISOString()
    .slice(0, 10);

  let totalBeneficiaries = 0;
  let totalLandRecords = 0;
  let totalCultivableHa = 0;
  let totalFormSubmissions = 0;
  let financeGrantsSanctioned = 0;
  let financeBudgetAllocated = 0;
  let financeExpenseNet = 0;

  let curBens = 0;
  let prevBens = 0;
  let curSubs = 0;
  let prevSubs = 0;
  let curArea = 0;
  let prevArea = 0;
  let curExpense = 0;
  let prevExpense = 0;

  let lastSyncAt: string | null = null;
  let lastEntrySummary: string | null = null;
  let lastCreatedMs = 0;

  const activeVillageSet = new Set<string>();
  const activeProjectSet = new Set<string>();
  const permittedModuleCounts: DashboardOverviewResponse['permittedModules'] = [];

  for (const meta of permittedModules) {
    const rawRows = bundle.get(meta.key) || [];
    for (const r of rawRows) {
      if (r.districtName) districts.add(cleanStr(r.districtName, 120));
      if (r.blockName) blocks.add(cleanStr(r.blockName, 120));
      const v = cleanStr(r.village || r.villageName, 120);
      if (v) villages.add(v);
      statuses.add(extractStatus(meta.key, r));
      categories.add(extractCategory(meta, r));

      const recCostCat = cleanStr(r.costCategoryName, 200);
      const recCostCtr = cleanStr(r.costCentreName, 200);
      if (recCostCat) {
        costCategorySet.add(recCostCat);
        const bucket = costCategoryCentresMap.get(recCostCat) || new Set<string>();
        if (recCostCtr) bucket.add(recCostCtr);
        costCategoryCentresMap.set(recCostCat, bucket);
      }
      if (recCostCtr) {
        costCentreSet.add(recCostCtr);
      }
    }

    const filteredRows = rawRows.filter((r) => matchesScopeFilters(meta, r, filters));
    permittedModuleCounts.push({
      key: meta.key,
      label: meta.label,
      tabId: meta.tabId,
      count: filteredRows.length,
      category: meta.category,
    });
    if (meta.key === 'activities') {
      for (const ds of CRA_SUBFORM_DATASETS) {
        if (canAccessForm(actor, ds.formKey)) {
          const subRows = filteredRows.filter((r) => resolveCraSubKeyForRow(r) === ds.subKey);
          permittedModuleCounts.push({
            key: ds.key,
            label: ds.label,
            tabId: ds.tabId,
            count: subRows.length,
            category: ds.category,
          });
        }
      }
    }

    for (const r of filteredRows) {
      const v = cleanStr(r.village || r.villageName, 120);
      if (v) activeVillageSet.add(v.toLowerCase());
      if (r.projectId && r.projectId !== 'ALL_PROJECTS') {
        activeProjectSet.add(String(r.projectId));
      }

      const createdStr = cleanStr(r.createdAt, 64);
      const createdMs = createdStr ? new Date(createdStr).getTime() : 0;
      if (Number.isFinite(createdMs) && createdMs > lastCreatedMs) {
        lastCreatedMs = createdMs;
        lastSyncAt = createdStr;
        lastEntrySummary = `${meta.label}: ${extractEntityName(meta, r)}${v ? ` (${v})` : ''}`;
      }

      const d = extractRecordDate(r);
      const inCur = d >= currentStart;
      const inPrev = d >= prevStart && d < currentStart;
      const areaHa = extractAreaHa(meta.key, r);

      if (meta.key === 'beneficiaries') {
        totalBeneficiaries += 1;
        if (inCur) curBens += 1;
        else if (inPrev) prevBens += 1;
      } else {
        totalFormSubmissions += 1;
        if (inCur) curSubs += 1;
        else if (inPrev) prevSubs += 1;
      }

      if (meta.key === 'landRecords') {
        totalLandRecords += 1;
        totalCultivableHa += areaHa;
        if (inCur) curArea += areaHa;
        else if (inPrev) prevArea += areaHa;
      }

      if (meta.key === 'financeGrants') {
        financeGrantsSanctioned += asNum(r.sanctionedAmount, 0);
      } else if (meta.key === 'financeBudgets') {
        financeBudgetAllocated += asNum(r.revisedAmount || r.allocatedAmount, 0);
      } else if (meta.key === 'financeExpenses') {
        const amt = asNum(r.netAmount || r.grossAmount, 0);
        financeExpenseNet += amt;
        if (inCur) curExpense += amt;
        else if (inPrev) prevExpense += amt;
      }
    }
  }

  const { incompleteCount, pendingCount } = countIncompleteAndPending(bundle, filters);
  const budgetBase = financeBudgetAllocated > 0 ? financeBudgetAllocated : financeGrantsSanctioned;
  const financeUtilizationPct =
    budgetBase > 0 ? Math.round((financeExpenseNet / budgetBase) * 1000) / 10 : 0;

  const canViewFinance = permittedModules.some((m) => m.category === 'Finance Management');

  const calcDeltaPct = (cur: number, prev: number): number | null => {
    if (prev === 0) return cur > 0 ? 100 : 0;
    return Math.round(((cur - prev) / prev) * 1000) / 10;
  };

  const visibleProjects = projectsBundle.projects.filter((p) => {
    if (filters.organizationId !== 'ALL' && p.organizationId !== filters.organizationId) {
      return false;
    }
    if (filters.projectId !== 'ALL' && p.id !== filters.projectId) {
      return false;
    }
    return true;
  });

  const comparisonMetrics: DashboardOverviewResponse['comparison']['metrics'] = [
    {
      id: 'beneficiaries',
      label: 'New Beneficiaries',
      current: curBens,
      previous: prevBens,
      delta: curBens - prevBens,
      deltaPct: calcDeltaPct(curBens, prevBens),
      format: 'number',
    },
    {
      id: 'submissions',
      label: 'Form Submissions',
      current: curSubs,
      previous: prevSubs,
      delta: curSubs - prevSubs,
      deltaPct: calcDeltaPct(curSubs, prevSubs),
      format: 'number',
    },
    {
      id: 'area',
      label: 'Cultivable Area Added',
      current: Math.round(curArea * 100) / 100,
      previous: Math.round(prevArea * 100) / 100,
      delta: Math.round((curArea - prevArea) * 100) / 100,
      deltaPct: calcDeltaPct(curArea, prevArea),
      format: 'area',
    },
    ...(canViewFinance
      ? [
          {
            id: 'expense',
            label: 'Disbursed / Expenses',
            current: Math.round(curExpense),
            previous: Math.round(prevExpense),
            delta: Math.round(curExpense - prevExpense),
            deltaPct: calcDeltaPct(curExpense, prevExpense),
            format: 'currency' as const,
          },
        ]
      : []),
  ];

  return {
    kpis: {
      totalBeneficiaries,
      totalLandRecords,
      totalCultivableHa: Math.round(totalCultivableHa * 100) / 100,
      totalFormSubmissions,
      activeProjectsCount: Math.max(activeProjectSet.size, visibleProjects.length),
      activeVillagesCount: activeVillageSet.size,
      financeGrantsSanctioned: Math.round(financeGrantsSanctioned),
      financeBudgetAllocated: Math.round(financeBudgetAllocated),
      financeExpenseNet: Math.round(financeExpenseNet),
      financeUtilizationPct,
      pendingApprovalsCount: pendingCount,
      incompleteRecordsCount: incompleteCount,
    },
    comparison: {
      periodDays: filters.periodDays,
      currentLabel: `Last ${filters.periodDays}d`,
      previousLabel: `Prior ${filters.periodDays}d`,
      metrics: comparisonMetrics,
    },
    lastSyncAt,
    lastEntrySummary,
    permittedModules: permittedModuleCounts,
    filterOptions: {
      organizations: orgs.map((o) => ({ id: o.id, name: o.name })),
      projects: projectsBundle.projects.map((p) => ({
        id: p.id,
        name: p.name,
        organizationId: p.organizationId,
      })),
      districts: Array.from(districts).filter(Boolean).sort(),
      blocks: Array.from(blocks).filter(Boolean).sort(),
      villages: Array.from(villages).filter(Boolean).sort(),
      statuses: Array.from(statuses).filter(Boolean).sort(),
      categories: Array.from(categories).filter(Boolean).sort(),
      costCategories: Array.from(costCategorySet).filter(Boolean).sort(),
      costCentres: Array.from(costCentreSet).filter(Boolean).sort(),
      costCategoryCentres: Object.fromEntries(
        Array.from(costCategoryCentresMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([cat, ctrSet]) => [cat, Array.from(ctrSet).filter(Boolean).sort()])
      ),
    },
    roleCapabilities: {
      role: actor.role,
      isManagerOrAdmin:
        actor.role === 'admin' ||
        actor.role === 'state_incharge' ||
        actor.role === 'project_manager',
      canViewFinance,
      canExportData: Boolean(perms.canExportData),
      canPublishWorkspaceTemplates:
        actor.role === 'admin' ||
        actor.role === 'state_incharge' ||
        actor.role === 'project_manager',
      canViewAuditLogs: Boolean(perms.canViewAuditLogs || perms.canViewProjectAuditAndTeam),
    },
  };
}

export async function getMyDashboardInsightsSql(
  rawActor: BackendActor,
  rawQuery: Record<string, unknown>
): Promise<DashboardInsightsResponse> {
  const filters = parseFilters(rawQuery);
  const actor = resolveEffectiveActorForDashboard(rawActor, filters);
  const perms = getEffectivePermissions(actor);
  const permittedModules = getPermittedModulesForActor(actor);

  const [projectsBundle, customForms, bundle, rawAuditLogs] = await Promise.all([
    listProjectsBundleSql(actor, { includeTeam: false }).catch(() => ({
      projects: [],
      locations: [],
      teamMembers: [],
    })),
    canAccessForm(actor, 'tempForms')
      ? listCustomFormsWithCountsSql(actor, { includeInactive: false }).catch(() => [])
      : Promise.resolve([]),
    loadPermittedDataBundle(actor, permittedModules),
    perms.canViewAuditLogs || perms.canViewProjectAuditAndTeam
      ? listAuditLogsForActorSql(actor, 40).catch(() => [])
      : Promise.resolve([]),
  ]);

  const incompleteRecords: DashboardTaskIncompleteItem[] = [];
  const pendingApprovalsPayments: DashboardTaskPendingItem[] = [];
  const recentDraftsAndTempForms: DashboardTaskDraftItem[] = [];
  const budgetUtilisationAlerts: DashboardBudgetAlertItem[] = [];
  const missingKycGstFlags: DashboardKycGstFlagItem[] = [];
  const duplicateChecks: DashboardDuplicateFlagItem[] = [];

  const filteredByModule = new Map<ModuleKey, Record<string, any>[]>();
  for (const meta of permittedModules) {
    const rows = (bundle.get(meta.key) || []).filter((r) => matchesScopeFilters(meta, r, filters));
    filteredByModule.set(meta.key, rows);
  }

  // 1. Incomplete Records & KYC/GST Flags
  for (const b of filteredByModule.get('beneficiaries') || []) {
    const missing: string[] = [];
    if (isBlank(b.aadhaarNo)) missing.push('Aadhaar No.');
    if (isBlank(b.mobileNo)) missing.push('Mobile No.');
    if (isBlank(b.fatherHusbandName)) missing.push('Father/Husband Name');
    if (missing.length > 0) {
      if (incompleteRecords.length < 25) {
        incompleteRecords.push({
          id: String(b.id),
          moduleKey: 'beneficiaries',
          tabId: 'directory',
          title: cleanStr(b.name, 140, 'Beneficiary'),
          subtitle: `Unique ID: ${cleanStr(b.uniqueId, 60, '—')}`,
          missingFields: missing,
          village: cleanStr(b.village, 100, '—'),
          date: extractRecordDate(b),
        });
      }
      if ((missing.includes('Aadhaar No.') || missing.includes('Mobile No.')) && missingKycGstFlags.length < 25) {
        missingKycGstFlags.push({
          id: `kyc-ben-${b.id}`,
          moduleKey: 'beneficiaries',
          tabId: 'directory',
          entityName: cleanStr(b.name, 140, 'Beneficiary'),
          uniqueId: cleanStr(b.uniqueId, 60, '—'),
          village: cleanStr(b.village, 100, '—'),
          missingItems: missing.filter((m) => m !== 'Father/Husband Name'),
        });
      }
    }
  }

  for (const l of filteredByModule.get('landRecords') || []) {
    const missing: string[] = [];
    if (isBlank(l.khasraNumber)) missing.push('Khasra / Survey No.');
    if (!Array.isArray(l.soilTypes) || l.soilTypes.length === 0) missing.push('Soil Type');
    if (asNum(l.cultivableAreaHa, 0) <= 0) missing.push('Cultivable Area');
    if (missing.length > 0 && incompleteRecords.length < 25) {
      incompleteRecords.push({
        id: String(l.id),
        moduleKey: 'landRecords',
        tabId: 'landRecords',
        title: cleanStr(l.farmerName, 140, 'Land Record'),
        subtitle: `Khasra: ${cleanStr(l.khasraNumber, 60, 'Missing')}`,
        missingFields: missing,
        village: cleanStr(l.village, 100, '—'),
        date: extractRecordDate(l),
      });
    }
  }

  for (const a of filteredByModule.get('activities') || []) {
    const fd = a.formData && typeof a.formData === 'object' ? a.formData : {};
    if (fd.testingStatus === 'Sample Collected' || fd.testingStatus === 'Sent to Lab') {
      if (pendingApprovalsPayments.length < 25) {
        pendingApprovalsPayments.push({
          id: String(a.id),
          moduleKey: 'activities',
          tabId: 'cra',
          title: `${cleanStr(a.nameOfFarmer, 120, 'Farmer')} · SHC Report`,
          subtitle: `${cleanStr(fd.sampleId || a.activityName, 120)}`,
          status: String(fd.testingStatus),
          village: cleanStr(a.village, 100, '—'),
          date: extractRecordDate(a),
        });
      }
    }
  }

  // 2. Pending Finance Approvals & Bank/KYC/GST Flags
  for (const exp of filteredByModule.get('financeExpenses') || []) {
    if (String(exp.approvalStatus || '').toLowerCase() === 'pending') {
      if (pendingApprovalsPayments.length < 25) {
        pendingApprovalsPayments.push({
          id: String(exp.id),
          moduleKey: 'financeExpenses',
          tabId: 'financeExpenses',
          title: cleanStr(exp.vendorPayeeName || exp.budgetHead, 140, 'Pending Expense'),
          subtitle: `Voucher ${cleanStr(exp.voucherNo, 40, '—')} · ${cleanStr(exp.budgetHead, 80)}`,
          amountRs: Math.round(asNum(exp.netAmount || exp.grossAmount, 0)),
          status: cleanStr(exp.approvalStatus, 40, 'Pending'),
          village: cleanStr(exp.village, 100, '—'),
          date: extractRecordDate(exp),
        });
      }
    }
  }

  for (const acc of filteredByModule.get('financeBeneficiaryAccounts') || []) {
    const missing: string[] = [];
    if (isBlank(acc.panNumber)) missing.push('PAN');
    if (isBlank(acc.accountNumber)) missing.push('Bank Account');
    if (isBlank(acc.ifscCode)) missing.push('IFSC');
    if (isBlank(acc.bankPassbookAttachment)) missing.push('Passbook Doc');
    if (missing.length > 0 && missingKycGstFlags.length < 25) {
      missingKycGstFlags.push({
        id: `kyc-acc-${acc.id}`,
        moduleKey: 'financeBeneficiaryAccounts',
        tabId: 'financeBeneficiaryAccounts',
        entityName: cleanStr(acc.beneficiaryName, 140, 'Beneficiary Account'),
        uniqueId: cleanStr(acc.beneficiaryUniqueId, 60, '—'),
        village: cleanStr(acc.village, 100, '—'),
        missingItems: missing,
      });
    }
    const ver = Array.isArray(acc.panVerificationStatus) ? acc.panVerificationStatus : [];
    if (ver.some((s: unknown) => String(s).toLowerCase().includes('pending')) && pendingApprovalsPayments.length < 25) {
      pendingApprovalsPayments.push({
        id: String(acc.id),
        moduleKey: 'financeBeneficiaryAccounts',
        tabId: 'financeBeneficiaryAccounts',
        title: `${cleanStr(acc.beneficiaryName, 120)} · PAN Verification`,
        subtitle: `PAN ${cleanStr(acc.panNumber, 20, '—')} · ${cleanStr(acc.bankName, 80)}`,
        status: ver.join(', '),
        village: cleanStr(acc.village, 100, '—'),
        date: extractRecordDate(acc),
      });
    }
  }

  for (const vnd of filteredByModule.get('financeVendorAccounts') || []) {
    const missing: string[] = [];
    if (String(vnd.gstRegistrationStatus || '').toLowerCase() === 'registered' && isBlank(vnd.gstinUin)) {
      missing.push('GSTIN');
    }
    if (isBlank(vnd.panNumber)) missing.push('PAN');
    if (isBlank(vnd.bankAccountNumber)) missing.push('Bank Account');
    if (isBlank(vnd.bankProofAttachment)) missing.push('Bank Proof');
    if (missing.length > 0 && missingKycGstFlags.length < 25) {
      missingKycGstFlags.push({
        id: `kyc-vnd-${vnd.id}`,
        moduleKey: 'financeVendorAccounts',
        tabId: 'financeVendorAccounts',
        entityName: cleanStr(vnd.legalName || vnd.tradeName, 140, 'Vendor'),
        uniqueId: cleanStr(vnd.uniqueId, 60, '—'),
        village: cleanStr(vnd.city || vnd.village, 100, '—'),
        missingItems: missing,
      });
    }
  }

  // 3. Budget / Grant Utilisation Alerts
  const budgets = filteredByModule.get('financeBudgets') || [];
  const grants = filteredByModule.get('financeGrants') || [];
  const expenses = filteredByModule.get('financeExpenses') || [];
  const expenseByBudget = new Map<string, number>();
  const expenseByGrant = new Map<string, number>();
  for (const e of expenses) {
    const amt = asNum(e.netAmount || e.grossAmount, 0);
    if (e.linkedBudgetId) {
      expenseByBudget.set(String(e.linkedBudgetId), (expenseByBudget.get(String(e.linkedBudgetId)) || 0) + amt);
    }
    if (e.linkedGrantId) {
      expenseByGrant.set(String(e.linkedGrantId), (expenseByGrant.get(String(e.linkedGrantId)) || 0) + amt);
    }
  }
  for (const b of budgets) {
    const alloc = asNum(b.revisedAmount || b.allocatedAmount, 0);
    const used = expenseByBudget.get(String(b.id)) || 0;
    const pct = alloc > 0 ? Math.round((used / alloc) * 1000) / 10 : 0;
    if (pct >= 80 || used > alloc) {
      budgetUtilisationAlerts.push({
        id: `bdg-${b.id}`,
        kind: 'budget',
        title: `${cleanStr(b.budgetHead, 120)} · ${cleanStr(b.subHead, 80, cleanStr(b.budgetCode, 40))}`,
        subtitle: cleanStr(b.projectName || b.financialYear, 120, 'Budget Line'),
        allocatedOrSanctioned: Math.round(alloc),
        utilized: Math.round(used),
        utilizationPct: pct,
        severity: pct >= 100 ? 'critical' : 'warning',
      });
    }
  }
  for (const g of grants) {
    const sanctioned = asNum(g.sanctionedAmount, 0);
    const used = expenseByGrant.get(String(g.id)) || 0;
    const pct = sanctioned > 0 ? Math.round((used / sanctioned) * 1000) / 10 : 0;
    const deadline = parseDateIso(g.utilizationDeadline);
    const soonDays = deadline ? Math.round((new Date(deadline).getTime() - Date.now()) / 86400000) : 999;
    if (pct >= 80 || soonDays <= 30) {
      budgetUtilisationAlerts.push({
        id: `grt-${g.id}`,
        kind: 'grant',
        title: cleanStr(g.grantTitle || g.grantCode, 140, 'Grant'),
        subtitle: `${cleanStr(g.donorName, 100)} · ${cleanStr(g.financialYear, 30)}`,
        allocatedOrSanctioned: Math.round(sanctioned),
        utilized: Math.round(used),
        utilizationPct: pct,
        severity: pct >= 100 || soonDays <= 7 ? 'critical' : 'warning',
        deadline: deadline || undefined,
      });
    }
  }

  // 4. Duplicate Checks (Aadhaar, PAN, Bank Account, Unique ID)
  const addDuplicatesFromMap = (
    map: Map<string, Array<{ name: string }>>,
    moduleKey: ModuleKey,
    tabId: string,
    fieldLabel: string
  ) => {
    for (const [val, items] of map.entries()) {
      if (items.length > 1 && duplicateChecks.length < 20) {
        duplicateChecks.push({
          id: `dup-${moduleKey}-${fieldLabel}-${val}`,
          moduleKey,
          tabId,
          fieldLabel,
          duplicateValue: val,
          count: items.length,
          affectedNames: items.slice(0, 4).map((i) => i.name),
        });
      }
    }
  };

  const benAadhaarMap = new Map<string, Array<{ name: string }>>();
  for (const b of filteredByModule.get('beneficiaries') || []) {
    const aad = cleanStr(b.aadhaarNo, 30).replace(/\D/g, '');
    if (aad.length >= 12) {
      const list = benAadhaarMap.get(aad) || [];
      list.push({ name: cleanStr(b.name, 80, b.uniqueId || 'Beneficiary') });
      benAadhaarMap.set(aad, list);
    }
  }
  addDuplicatesFromMap(benAadhaarMap, 'beneficiaries', 'directory', 'Aadhaar No.');

  const benAccPanMap = new Map<string, Array<{ name: string }>>();
  const benAccNoMap = new Map<string, Array<{ name: string }>>();
  for (const a of filteredByModule.get('financeBeneficiaryAccounts') || []) {
    const pan = cleanStr(a.panNumber, 20).toUpperCase();
    if (pan.length === 10) {
      const list = benAccPanMap.get(pan) || [];
      list.push({ name: cleanStr(a.beneficiaryName, 80, 'Account') });
      benAccPanMap.set(pan, list);
    }
    const accNo = cleanStr(a.accountNumber, 40).replace(/\s+/g, '');
    if (accNo.length >= 8) {
      const list = benAccNoMap.get(accNo) || [];
      list.push({ name: cleanStr(a.beneficiaryName, 80, 'Account') });
      benAccNoMap.set(accNo, list);
    }
  }
  addDuplicatesFromMap(benAccPanMap, 'financeBeneficiaryAccounts', 'financeBeneficiaryAccounts', 'PAN Number');
  addDuplicatesFromMap(benAccNoMap, 'financeBeneficiaryAccounts', 'financeBeneficiaryAccounts', 'Bank Account');

  // 5. Recent Drafts / Planned Works / Temporary Forms
  for (const cf of customForms) {
    if (filters.organizationId !== 'ALL' && cf.organizationId && cf.organizationId !== filters.organizationId) {
      continue;
    }
    if (filters.projectId !== 'ALL' && cf.projectId && cf.projectId !== filters.projectId) {
      continue;
    }
    if (recentDraftsAndTempForms.length < 15) {
      recentDraftsAndTempForms.push({
        id: `tf-${cf.id}`,
        kind: 'temp_form',
        tabId: 'tempForms',
        formId: cf.id,
        title: cf.title,
        subtitle: cf.projectName || cf.organizationName || 'Temporary Form',
        countOrStatus: `${cf.submissionCount || 0} submissions`,
        dueDate: cf.expiresAt || undefined,
      });
    }
  }
  for (const conv of filteredByModule.get('convergences') || []) {
    if (conv.workStatus === 'Planned' || conv.workStatus === 'In Progress' || conv.workStatus === 'Delayed') {
      if (recentDraftsAndTempForms.length < 20) {
        recentDraftsAndTempForms.push({
          id: `conv-${conv.id}`,
          kind: 'planned_work',
          tabId: 'convergence',
          title: cleanStr(conv.activityName, 120, 'Convergence Work'),
          subtitle: `${cleanStr(conv.nameOfBeneficiary, 80)} · ${cleanStr(conv.village, 60)}`,
          countOrStatus: cleanStr(conv.workStatus, 30, 'Planned'),
        });
      }
    }
  }

  // 6. Charts: Geographic Breakdown (Blocks & Villages), Trend Over Time, Module Share
  const geoAgg = new Map<string, { label: string; filterType: 'block' | 'village'; beneficiaries: number; submissions: number; areaHa: number; expenseNet: number }>();
  const trendAgg = new Map<string, { monthKey: string; label: string; beneficiaries: number; submissions: number; expenseNet: number }>();
  const moduleShare: DashboardInsightsResponse['charts']['moduleShare'] = [];
  const projectAgg = new Map<string, { id: string; name: string; organizationName: string; status: string; beneficiariesCount: number; submissionsCount: number; areaHa: number; villages: Set<string>; lastEntryAt: string | null }>();
  const villageAgg = new Map<string, { village: string; blockName: string; districtName: string; beneficiariesCount: number; submissionsCount: number; areaHa: number; lastEntryAt: string | null }>();

  for (const p of projectsBundle.projects) {
    if (filters.organizationId !== 'ALL' && p.organizationId !== filters.organizationId) continue;
    if (filters.projectId !== 'ALL' && p.id !== filters.projectId) continue;
    projectAgg.set(p.id, {
      id: p.id,
      name: p.name,
      organizationName: p.organizationName || 'Workspace',
      status: p.status,
      beneficiariesCount: 0,
      submissionsCount: 0,
      areaHa: 0,
      villages: new Set<string>(),
      lastEntryAt: null,
    });
  }

  // Determine whether multiple blocks exist to choose Block vs Village breakdown cleanly
  const distinctBlocks = new Set<string>();
  for (const rows of filteredByModule.values()) {
    for (const r of rows) {
      if (r.blockName && String(r.blockName).trim()) distinctBlocks.add(String(r.blockName).trim());
    }
  }
  const useBlockBreakdown = filters.blockName === 'ALL' && filters.village === 'ALL' && distinctBlocks.size > 1;

  for (const meta of permittedModules) {
    const rows = filteredByModule.get(meta.key) || [];
    if (rows.length > 0) {
      moduleShare.push({
        moduleKey: meta.key,
        label: meta.label,
        tabId: meta.tabId,
        count: rows.length,
      });
    }

    for (const r of rows) {
      const village = cleanStr(r.village || r.villageName, 120);
      const block = cleanStr(r.blockName, 120);
      const district = cleanStr(r.districtName, 120);
      const geoLabel = useBlockBreakdown ? (block || village || 'Unspecified') : (village || block || 'Unspecified');
      const geoKey = geoLabel.toLowerCase();

      if (!geoAgg.has(geoKey)) {
        geoAgg.set(geoKey, {
          label: geoLabel,
          filterType: useBlockBreakdown && block ? 'block' : 'village',
          beneficiaries: 0,
          submissions: 0,
          areaHa: 0,
          expenseNet: 0,
        });
      }
      const gItem = geoAgg.get(geoKey)!;
      const areaHa = meta.key === 'landRecords' ? extractAreaHa(meta.key, r) : 0;
      const expenseNet = meta.key === 'financeExpenses' ? asNum(r.netAmount || r.grossAmount, 0) : 0;

      if (meta.key === 'beneficiaries') gItem.beneficiaries += 1;
      else gItem.submissions += 1;
      gItem.areaHa += areaHa;
      gItem.expenseNet += expenseNet;

      const d = extractRecordDate(r);
      if (d) {
        const monthKey = d.slice(0, 7);
        if (!trendAgg.has(monthKey)) {
          const dt = new Date(`${monthKey}-01T00:00:00Z`);
          const lbl = Number.isNaN(dt.getTime())
            ? monthKey
            : dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
          trendAgg.set(monthKey, {
            monthKey,
            label: lbl,
            beneficiaries: 0,
            submissions: 0,
            expenseNet: 0,
          });
        }
        const tItem = trendAgg.get(monthKey)!;
        if (meta.key === 'beneficiaries') tItem.beneficiaries += 1;
        else tItem.submissions += 1;
        tItem.expenseNet += expenseNet;
      }

      const pid = cleanStr(r.projectId, 128);
      if (pid && projectAgg.has(pid)) {
        const pItem = projectAgg.get(pid)!;
        if (meta.key === 'beneficiaries') pItem.beneficiariesCount += 1;
        else pItem.submissionsCount += 1;
        pItem.areaHa += areaHa;
        if (village) pItem.villages.add(village.toLowerCase());
        const created = cleanStr(r.createdAt, 64);
        if (created && (!pItem.lastEntryAt || created > pItem.lastEntryAt)) {
          pItem.lastEntryAt = created;
        }
      }

      if (village) {
        const vKey = village.toLowerCase();
        if (!villageAgg.has(vKey)) {
          villageAgg.set(vKey, {
            village,
            blockName: block || '—',
            districtName: district || '—',
            beneficiariesCount: 0,
            submissionsCount: 0,
            areaHa: 0,
            lastEntryAt: null,
          });
        }
        const vItem = villageAgg.get(vKey)!;
        if (meta.key === 'beneficiaries') vItem.beneficiariesCount += 1;
        else vItem.submissionsCount += 1;
        vItem.areaHa += areaHa;
        const created = cleanStr(r.createdAt, 64);
        if (created && (!vItem.lastEntryAt || created > vItem.lastEntryAt)) {
          vItem.lastEntryAt = created;
        }
      }
    }
  }

  const geographicBreakdown = Array.from(geoAgg.values())
    .sort((a, b) => b.submissions + b.beneficiaries - (a.submissions + a.beneficiaries))
    .slice(0, 12)
    .map((g) => ({
      ...g,
      areaHa: Math.round(g.areaHa * 100) / 100,
      expenseNet: Math.round(g.expenseNet),
    }));

  const trendOverTime = Array.from(trendAgg.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .slice(-12)
    .map((t) => ({
      ...t,
      expenseNet: Math.round(t.expenseNet),
    }));

  const projectsSnapshot = Array.from(projectAgg.values()).map((p) => ({
    id: p.id,
    name: p.name,
    organizationName: p.organizationName,
    status: p.status,
    beneficiariesCount: p.beneficiariesCount,
    submissionsCount: p.submissionsCount,
    areaHa: Math.round(p.areaHa * 100) / 100,
    villagesCount: p.villages.size,
    lastEntryAt: p.lastEntryAt,
  }));

  const villagesSnapshot = Array.from(villageAgg.values())
    .sort((a, b) => b.submissionsCount + b.beneficiariesCount - (a.submissionsCount + a.beneficiariesCount))
    .slice(0, 20)
    .map((v) => ({
      ...v,
      areaHa: Math.round(v.areaHa * 100) / 100,
    }));

  // 7. Recent Activity / Audit Log (for field workers without audit access, show own recent entries safely)
  let recentAuditLogs: DashboardAuditLogItem[] = [];
  if (rawAuditLogs.length > 0) {
    recentAuditLogs = rawAuditLogs
      .filter((log) => {
        if (filters.projectId !== 'ALL' && log.projectId && log.projectId !== filters.projectId) {
          return false;
        }
        if (filters.village !== 'ALL' && log.village && log.village.toLowerCase() !== filters.village.toLowerCase()) {
          return false;
        }
        return true;
      })
      .slice(0, 15)
      .map((l) => ({
        id: l.id,
        actorEmail: l.actorEmail,
        actorRole: l.actorRole,
        action: l.action,
        resourceType: l.resourceType,
        village: l.village,
        summary: l.summary,
        createdAt: l.createdAt,
      }));
  } else {
    const ownEntries: DashboardAuditLogItem[] = [];
    for (const meta of permittedModules) {
      for (const r of filteredByModule.get(meta.key) || []) {
        if (r.createdByUid === actor.uid || actor.role === 'field_worker') {
          ownEntries.push({
            id: `${meta.key}-${r.id}`,
            actorEmail: cleanStr(r.createdByEmail, 120, actor.email),
            actorRole: cleanStr(r.role, 40, actor.role),
            action: 'ENTRY',
            resourceType: meta.label,
            village: cleanStr(r.village, 100) || null,
            summary: `${meta.label}: ${extractEntityName(meta, r)}`,
            createdAt: cleanStr(r.createdAt, 64),
          });
        }
      }
    }
    recentAuditLogs = ownEntries
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 15);
  }

  return {
    tasks: {
      incompleteRecords,
      pendingApprovalsPayments,
      recentDraftsAndTempForms,
    },
    alerts: {
      budgetUtilisationAlerts: budgetUtilisationAlerts.sort((a, b) => b.utilizationPct - a.utilizationPct),
      missingKycGstFlags,
      duplicateChecks,
    },
    charts: {
      geographicBreakdown,
      trendOverTime,
      moduleShare: moduleShare.sort((a, b) => b.count - a.count),
    },
    progressSnapshots: {
      projects: projectsSnapshot,
      villages: villagesSnapshot,
    },
    recentAuditLogs,
  };
}

// ======================= BIG TABLE + PIVOT / AGGREGATION EXPLORER =======================

const COMMON_EXPLORER_COLUMNS: ExplorerColumnDef[] = [
  { key: 'moduleLabel', label: 'Module / Form', type: 'text', defaultVisible: true },
  { key: 'entityName', label: 'Beneficiary / Entity Name', type: 'text', defaultVisible: true },
  { key: 'uniqueId', label: 'Unique ID / Code', type: 'sensitive_id', defaultVisible: true },
  { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
  { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  { key: 'stateName', label: 'State', type: 'text', defaultVisible: false },
  { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
  { key: 'tehsilName', label: 'Tehsil', type: 'text', defaultVisible: false },
  { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
  { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
  { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
  { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
  { key: 'samagraId', label: 'Samagra ID', type: 'sensitive_id', defaultVisible: false },
  { key: 'aadhaarNo', label: 'Aadhaar No', type: 'sensitive_id', defaultVisible: false },
  { key: 'mobileNo', label: 'Mobile No', type: 'sensitive_id', defaultVisible: false },
  { key: 'category', label: 'Category / Theme', type: 'text', defaultVisible: true },
  { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
  { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
  { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
  { key: 'areaHa', label: 'Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'amountRs', label: 'Amount (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
  { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
  { key: 'month', label: 'Month', type: 'text', defaultVisible: false },
  { key: 'createdByEmail', label: 'Entered By', type: 'text', defaultVisible: false },
];

const MODULE_EXPLORER_COLUMNS: Partial<Record<ModuleKey, ExplorerColumnDef[]>> = {
  beneficiaries: [
    { key: 'uniqueId', label: 'Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'name', label: 'Beneficiary Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: true },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'socialCategory', label: 'Category', type: 'text', defaultVisible: true },
    { key: 'headOfHH', label: 'Head of HH', type: 'text', defaultVisible: true },
    { key: 'samagraId', label: 'Samagra ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'aadhaarNo', label: 'Aadhaar No', type: 'sensitive_id', defaultVisible: true },
    { key: 'mobileNo', label: 'Mobile No', type: 'sensitive_id', defaultVisible: true },
    { key: 'hamletTola', label: 'Hamlet / Tola', type: 'text', defaultVisible: false },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: true },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: true },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'tehsilName', label: 'Tehsil', type: 'text', defaultVisible: false },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: true },
    { key: 'stateName', label: 'State', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
    { key: 'createdByEmail', label: 'Entered By', type: 'text', defaultVisible: false },
  ],
  landRecords: [
    { key: 'khasraNumber', label: 'Khasra / Survey No', type: 'sensitive_id', defaultVisible: true },
    { key: 'uniqueId', label: 'Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'farmerName', label: 'Beneficiary Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: true },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'socialCategory', label: 'Category', type: 'text', defaultVisible: true },
    { key: 'ownershipType', label: 'Ownership Type', type: 'text', defaultVisible: true },
    { key: 'landType', label: 'Land Type', type: 'text', defaultVisible: true },
    { key: 'totalLandHoldingHa', label: 'Total Holding (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'cultivableAreaHa', label: 'Cultivable Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'netSownAreaHa', label: 'Net Sown Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'kharifSownAreaHa', label: 'Kharif Sown (Ha)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'rabiSownAreaHa', label: 'Rabi Sown (Ha)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'zayadSownAreaHa', label: 'Zayad Sown (Ha)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'irrigationStatus', label: 'Irrigation Status', type: 'text', defaultVisible: true },
    { key: 'soilTypes', label: 'Soil Types', type: 'text', defaultVisible: false },
    { key: 'existingTreesCount', label: 'Existing Trees', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  activities: [
    { key: 'uniqueId', label: 'Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'nameOfFarmer', label: 'Farmer Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'beneficiaryType', label: 'Beneficiary Type', type: 'text', defaultVisible: true },
    { key: 'year', label: 'Year', type: 'text', defaultVisible: true },
    { key: 'season', label: 'Season', type: 'text', defaultVisible: true },
    { key: 'theme', label: 'Theme', type: 'text', defaultVisible: true },
    { key: 'activityName', label: 'Activity / Practice', type: 'text', defaultVisible: true },
    { key: 'khasraNumber', label: 'Khasra No', type: 'sensitive_id', defaultVisible: true },
    { key: 'aadhaarNo', label: 'Aadhaar No', type: 'sensitive_id', defaultVisible: false },
    { key: 'mobileNo', label: 'Mobile No', type: 'sensitive_id', defaultVisible: false },
    { key: 'sampleIdShcNo', label: 'Sample / SHC ID', type: 'sensitive_id', defaultVisible: false },
    { key: 'testingStatus', label: 'Testing Status', type: 'text', defaultVisible: true },
    { key: 'areaHa', label: 'Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'unit1Name', label: 'Unit 1 Name', type: 'text', defaultVisible: false },
    { key: 'unit1Value', label: 'Unit 1 Value', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'unit2Name', label: 'Unit 2 Name', type: 'text', defaultVisible: false },
    { key: 'unit2Value', label: 'Unit 2 Value', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'remark', label: 'Remark', type: 'text', defaultVisible: false },
    { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
  ],
  trainings: [
    { key: 'meetingId', label: 'Meeting ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'dateOfTrainingMeeting', label: 'Meeting Date', type: 'date', defaultVisible: true },
    { key: 'year', label: 'Year', type: 'text', defaultVisible: true },
    { key: 'theme', label: 'Theme', type: 'text', defaultVisible: true },
    { key: 'activityName', label: 'Training / Meeting', type: 'text', defaultVisible: true },
    { key: 'participantCount', label: 'Participants Count', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'nameOfParticipant', label: 'Lead Participant', type: 'text', defaultVisible: true },
    { key: 'uniqueId', label: 'Participant Unique ID', type: 'sensitive_id', defaultVisible: false },
    { key: 'mobileNo', label: 'Mobile No', type: 'sensitive_id', defaultVisible: false },
    { key: 'aadhaarNo', label: 'Aadhaar No', type: 'sensitive_id', defaultVisible: false },
    { key: 'beneficiaryType', label: 'Beneficiary Type', type: 'text', defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'agenda', label: 'Agenda', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: true },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'remarks', label: 'Remarks', type: 'text', defaultVisible: false },
  ],
  nutritionLogs: [
    { key: 'uniqueId', label: 'Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'nameOfFarmer', label: 'Farmer Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'beneficiaryType', label: 'Beneficiary Type', type: 'text', defaultVisible: true },
    { key: 'year', label: 'Year', type: 'text', defaultVisible: true },
    { key: 'season', label: 'Season', type: 'text', defaultVisible: true },
    { key: 'theme', label: 'Theme', type: 'text', defaultVisible: true },
    { key: 'activityName', label: 'Activity', type: 'text', defaultVisible: true },
    { key: 'areaHa', label: 'Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'remark', label: 'Remark', type: 'text', defaultVisible: false },
    { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
  ],
  convergences: [
    { key: 'samagraId', label: 'Samagra ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'nameOfBeneficiary', label: 'Beneficiary Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'khasraNo', label: 'Khasra No', type: 'sensitive_id', defaultVisible: true },
    { key: 'nameOfDepartment', label: 'Department', type: 'text', defaultVisible: true },
    { key: 'scheme', label: 'Scheme', type: 'text', defaultVisible: true },
    { key: 'activityName', label: 'Work / Activity', type: 'text', defaultVisible: true },
    { key: 'areaPlannedHa', label: 'Planned Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'areaCoveredHa', label: 'Covered Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'estimatedAmount', label: 'Est. Amount (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'actualExpenses', label: 'Actual Expenses (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'workStatus', label: 'Work Status', type: 'text', defaultVisible: true },
    { key: 'tsAs', label: 'TS / AS Ref', type: 'sensitive_id', defaultVisible: false },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
  ],
  sprinklers: [
    { key: 'uniqueId', label: 'Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'nameOfFarmer', label: 'Farmer Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'mobileNo', label: 'Mobile No', type: 'sensitive_id', defaultVisible: true },
    { key: 'khasraNo', label: 'Khasra No', type: 'sensitive_id', defaultVisible: true },
    { key: 'year', label: 'Year', type: 'text', defaultVisible: true },
    { key: 'theme', label: 'Theme', type: 'text', defaultVisible: true },
    { key: 'activity', label: 'Activity', type: 'text', defaultVisible: true },
    { key: 'receiptNo', label: 'Receipt No', type: 'sensitive_id', defaultVisible: true },
    { key: 'areaCoveredHac', label: 'Area Covered (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'contributionAmount', label: 'Contribution (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
  ],
  cropDemoRecords: [
    { key: 'farmerIdSamagra', label: 'Samagra / Farmer ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'nameOfFarmer', label: 'Farmer Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'mobileNo', label: 'Mobile No', type: 'sensitive_id', defaultVisible: true },
    { key: 'year', label: 'Year', type: 'text', defaultVisible: true },
    { key: 'season', label: 'Season', type: 'text', defaultVisible: true },
    { key: 'mainCrop', label: 'Main Crop', type: 'text', defaultVisible: true },
    { key: 'demoCrop', label: 'Demo Crop', type: 'text', defaultVisible: true },
    { key: 'totalAreaHa', label: 'Total Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'demoAreaHa', label: 'Demo Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalExp', label: 'Total Expense (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'totalProductionKg', label: 'Production (Kg)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'sellValue', label: 'Sell Value (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'netProfit', label: 'Net Profit (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
  ],
  waterBudgets: [
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'monthYear', label: 'Month / Year', type: 'text', defaultVisible: true },
    { key: 'villageAreaHa', label: 'Village Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'rainfallMm', label: 'Rainfall (mm)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalAvailableWater', label: 'Available Water (Cr.L)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'waterLeftForCrops', label: 'Water For Crops (Cr.L)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'kharifTotalWater', label: 'Kharif Need (Cr.L)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'rabiSummerTotalWater', label: 'Rabi/Summer Need (Cr.L)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'finalWaterBalance', label: 'Final Balance (Cr.L)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  netPlans: [
    { key: 'planDate', label: 'Plan Date', type: 'date', defaultVisible: true },
    { key: 'uniqueId', label: 'Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'farmerName', label: 'Farmer Name', type: 'text', defaultVisible: true },
    { key: 'khasraNo', label: 'Khasra No', type: 'sensitive_id', defaultVisible: true },
    { key: 'totalAreaHa', label: 'Total Area (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'irrigatedLandHa', label: 'Irrigated (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'unirrigatedLandHa', label: 'Unirrigated (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'wastelandHa', label: 'Wasteland (Ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  ],
  rainfallLogs: [
    { key: 'monthYear', label: 'Month & Year', type: 'text', defaultVisible: true },
    { key: 'stationId', label: 'Station ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'villageCode', label: 'Village Code', type: 'sensitive_id', defaultVisible: false },
    { key: 'gaugeType', label: 'Gauge Type', type: 'text', defaultVisible: true },
    { key: 'observerName', label: 'Observer', type: 'text', defaultVisible: true },
    { key: 'observerMobile', label: 'Observer Mobile', type: 'sensitive_id', defaultVisible: false },
    { key: 'totalMonthlyRainfallMm', label: 'Total Rain (mm)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalRainyDays', label: 'Rainy Days', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalDryDays', label: 'Dry/Tr Days', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'highest24HrRainfallMm', label: 'Peak 24-Hr (mm)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'highest24HrDate', label: 'Peak Date', type: 'date', defaultVisible: false },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  dugwellLogs: [
    { key: 'hydrologicalYear', label: 'Hydrological Year', type: 'text', defaultVisible: true },
    { key: 'monitoringFrequency', label: 'Frequency', type: 'text', defaultVisible: true },
    { key: 'watershedName', label: 'Watershed', type: 'text', defaultVisible: true },
    { key: 'villageCode', label: 'Village Code', type: 'sensitive_id', defaultVisible: false },
    { key: 'totalObservationWells', label: 'Wells Logged', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalMeasurementsLogged', label: 'Readings Logged', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'preMonsoonAvgBglM', label: 'Pre-Monsoon Avg (m bgl)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'postMonsoonAvgBglM', label: 'Post-Monsoon Avg (m bgl)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'netSeasonalRiseM', label: 'Net Rise (m)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalDrySiltedWells', label: 'Dry / Silted Wells', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'observerName', label: 'Observer', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  waterStorageStructures: [
    { key: 'structureType', label: 'Structure Type', type: 'text', defaultVisible: true },
    { key: 'ownership', label: 'Ownership', type: 'text', defaultVisible: true },
    { key: 'ownershipOtherName', label: 'Other Ownership Name', type: 'text', defaultVisible: false },
    { key: 'familyUniqueId', label: 'Family Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'memberUniqueId', label: 'Member Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'beneficiaryName', label: 'Beneficiary Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: false },
    { key: 'aadhaarNumber', label: 'Aadhaar Number', type: 'sensitive_id', defaultVisible: false },
    { key: 'mobileNumber', label: 'Mobile Number', type: 'sensitive_id', defaultVisible: false },
    { key: 'khasraNumber', label: 'Khasra / Survey Number', type: 'sensitive_id', defaultVisible: true },
    { key: 'totalAreaHa', label: 'Total Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'workYear', label: 'Year of Work', type: 'text', defaultVisible: true },
    { key: 'workMonth', label: 'Month of Work', type: 'text', defaultVisible: true },
    { key: 'workStartingDate', label: 'Work Starting Date', type: 'date', defaultVisible: true },
    { key: 'workEndDate', label: 'Work End Date', type: 'date', defaultVisible: true },
    { key: 'workStatus', label: 'Work Status', type: 'text', defaultVisible: true },
    { key: 'typeOfWork', label: 'Type of Work', type: 'text', defaultVisible: true },
    { key: 'gpsCoordinates', label: 'Work Site Lat / Long', type: 'text', defaultVisible: false },
    { key: 'estimatedCost', label: 'Estimated Cost (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'totalActualExpenses', label: 'Actual Expenses (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'cashContribution', label: 'Cash Contribution (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'kindShramdanContribution', label: 'Kind / Shramdan Contribution (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'totalContribution', label: 'Total Contribution (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'avgWidthM', label: 'Avg Width (m)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'avgHeightDepthM', label: 'Avg Height / Depth (m)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'avgLengthOrBackwaterM', label: 'Avg Length / Backwater (m)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'volumeM3', label: 'Volume (m³)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'storageCapacityTcm', label: 'Storage Capacity (TCM)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'storageLiters', label: 'Storage Capacity (Liters)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'storageHaM', label: 'Storage Capacity (ha-m)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'storageMcm', label: 'Storage Capacity (MCM)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'beforePhotoStatus', label: 'Before Photo', type: 'text', defaultVisible: false },
    { key: 'duringPhotoStatus', label: 'During Photo', type: 'text', defaultVisible: false },
    { key: 'afterPhotoStatus', label: 'After Photo', type: 'text', defaultVisible: false },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  swcWorks: [
    { key: 'swcWorkCategory', label: 'SWC Work Category', type: 'text', defaultVisible: true },
    { key: 'activityWork', label: 'Activity / Work', type: 'text', defaultVisible: true },
    { key: 'ownership', label: 'Ownership', type: 'text', defaultVisible: true },
    { key: 'ownershipOtherName', label: 'Other Ownership Name', type: 'text', defaultVisible: false },
    { key: 'familyUniqueId', label: 'Family Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'memberUniqueId', label: 'Member Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'beneficiaryName', label: 'Beneficiary Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: false },
    { key: 'aadhaarNumber', label: 'Aadhaar Number', type: 'sensitive_id', defaultVisible: false },
    { key: 'mobileNumber', label: 'Mobile Number', type: 'sensitive_id', defaultVisible: false },
    { key: 'khasraNumber', label: 'Khasra / Survey Number', type: 'sensitive_id', defaultVisible: true },
    { key: 'totalAreaHa', label: 'Total Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'typeOfWork', label: 'Type of Work', type: 'text', defaultVisible: true },
    { key: 'workStatus', label: 'Work Status', type: 'text', defaultVisible: true },
    { key: 'workYear', label: 'Year of Work', type: 'text', defaultVisible: true },
    { key: 'workMonth', label: 'Month of Work', type: 'text', defaultVisible: true },
    { key: 'workStartingDate', label: 'Work Starting Date', type: 'date', defaultVisible: true },
    { key: 'workEndDate', label: 'Work End Date', type: 'date', defaultVisible: true },
    { key: 'gpsCoordinates', label: 'Work Site Lat / Long', type: 'text', defaultVisible: false },
    { key: 'estimatedCost', label: 'Estimated Cost (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'totalActualExpenses', label: 'Actual Expenses (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'cashContribution', label: 'Cash Contribution (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'kindShramdanContribution', label: 'Kind / Shramdan Contribution (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'totalContribution', label: 'Total Contribution (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'hasDimensions', label: 'Has Dimensions?', type: 'text', defaultVisible: true },
    { key: 'numUnits', label: 'No. of Units', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'avgWidthM', label: 'Avg Width (m)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'avgHeightDepthM', label: 'Avg Height / Depth (m)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'avgLengthM', label: 'Avg Length (m)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'earthworkCum', label: 'Earth Work (m³)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'saplingsSlipsCount', label: 'Saplings / Slips Count', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'areaTreatedHa', label: 'Area Treated (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'beforePhotoStatus', label: 'Before Photo', type: 'text', defaultVisible: false },
    { key: 'duringPhotoStatus', label: 'During Photo', type: 'text', defaultVisible: false },
    { key: 'afterPhotoStatus', label: 'After Photo', type: 'text', defaultVisible: false },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  cropCuttingLogs: [
    { key: 'year', label: 'Year', type: 'text', defaultVisible: true },
    { key: 'season', label: 'Season', type: 'text', defaultVisible: true },
    { key: 'crop', label: 'Crop', type: 'text', defaultVisible: true },
    { key: 'totalFarmerRows', label: 'Farmer Plots', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'avgDemoProductivityKgHa', label: 'Demo Avg (kg/ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'avgControlProductivityKgHa', label: 'Control Avg (kg/ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'productivityGainPct', label: 'Productivity Gain (%)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'observerName', label: 'Observer', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  kharifCropSurveys: [
    { key: 'uniqueId', label: 'Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'farmerName', label: 'Beneficiary / Farmer Name', type: 'text', defaultVisible: true },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'category', label: 'Category', type: 'text', defaultVisible: true },
    { key: 'surveyYear', label: 'Survey Year', type: 'text', defaultVisible: true },
    { key: 'surveySeason', label: 'Season', type: 'text', defaultVisible: true },
    { key: 'khasraNumber', label: 'Khasra / Survey No.', type: 'text', defaultVisible: true },
    { key: 'landOwnership', label: 'Land Ownership', type: 'text', defaultVisible: false },
    { key: 'soilType', label: 'Soil Type', type: 'text', defaultVisible: false },
    { key: 'totalAreaHa', label: 'Total Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalAreaSownHa', label: 'Total Area Sown (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalAreaInOtherUseHa', label: 'Area in Other Use (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'fallowAreaHa', label: 'Fallow Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'numberOfCropsSown', label: 'No. of Crops Sown', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'cropNamesSummary', label: 'Crop Name(s)', type: 'text', defaultVisible: true },
    { key: 'totalProductionQuintal', label: 'Total Production (Qtl)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'grossValueOfProduce', label: 'Gross Value (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'costOfCultivation', label: 'Cost of Cultivation (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'netIncome', label: 'Net Income (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  rabiCropSurveys: [
    { key: 'uniqueId', label: 'Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'farmerName', label: 'Beneficiary / Farmer Name', type: 'text', defaultVisible: true },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'category', label: 'Category', type: 'text', defaultVisible: true },
    { key: 'surveyYear', label: 'Survey Year', type: 'text', defaultVisible: true },
    { key: 'surveySeason', label: 'Season', type: 'text', defaultVisible: true },
    { key: 'khasraNumber', label: 'Khasra / Survey No.', type: 'text', defaultVisible: true },
    { key: 'landOwnership', label: 'Land Ownership', type: 'text', defaultVisible: false },
    { key: 'soilType', label: 'Soil Type', type: 'text', defaultVisible: false },
    { key: 'totalAreaHa', label: 'Total Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalAreaSownHa', label: 'Total Area Sown (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalAreaInOtherUseHa', label: 'Area in Other Use (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'fallowAreaHa', label: 'Fallow Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'numberOfCropsSown', label: 'No. of Crops Sown', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'cropNamesSummary', label: 'Crop Name(s)', type: 'text', defaultVisible: true },
    { key: 'irrigationSystem', label: 'Irrigation System', type: 'text', defaultVisible: true },
    { key: 'totalIrrigatedAreaHa', label: 'Total Irrigated Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'sourceWiseTotalIrrigatedAreaHa', label: 'Source-Wise Irrigated (ha)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'irrigationSupportedBy', label: 'Irrigation Supported By', type: 'text', defaultVisible: true },
    { key: 'totalProductionQuintal', label: 'Total Production (Qtl)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'grossValueOfProduce', label: 'Gross Value (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'costOfCultivation', label: 'Cost of Cultivation (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'netIncome', label: 'Net Income (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  zaidCropSurveys: [
    { key: 'uniqueId', label: 'Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'farmerName', label: 'Beneficiary / Farmer Name', type: 'text', defaultVisible: true },
    { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: false },
    { key: 'category', label: 'Category', type: 'text', defaultVisible: true },
    { key: 'surveyYear', label: 'Survey Year', type: 'text', defaultVisible: true },
    { key: 'surveySeason', label: 'Season', type: 'text', defaultVisible: true },
    { key: 'khasraNumber', label: 'Khasra / Survey No.', type: 'text', defaultVisible: true },
    { key: 'landOwnership', label: 'Land Ownership', type: 'text', defaultVisible: false },
    { key: 'soilType', label: 'Soil Type', type: 'text', defaultVisible: false },
    { key: 'totalAreaHa', label: 'Total Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalAreaSownHa', label: 'Total Area Sown (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'totalAreaInOtherUseHa', label: 'Area in Other Use (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'fallowAreaHa', label: 'Fallow Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'numberOfCropsSown', label: 'No. of Crops Sown', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'cropNamesSummary', label: 'Crop Name(s)', type: 'text', defaultVisible: true },
    { key: 'irrigationSystem', label: 'Irrigation System', type: 'text', defaultVisible: true },
    { key: 'totalIrrigatedAreaHa', label: 'Total Irrigated Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'sourceWiseTotalIrrigatedAreaHa', label: 'Source-Wise Irrigated (ha)', type: 'number', aggregatable: true, defaultVisible: false },
    { key: 'irrigationSupportedBy', label: 'Irrigation Supported By', type: 'text', defaultVisible: true },
    { key: 'totalProductionQuintal', label: 'Total Production (Qtl)', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'grossValueOfProduce', label: 'Gross Value (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'costOfCultivation', label: 'Cost of Cultivation (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'netIncome', label: 'Net Income (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'recordDate', label: 'Entry Date', type: 'date', defaultVisible: true },
  ],
  financeMasters: [
    { key: 'code', label: 'Master Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'itemType', label: 'Item Type', type: 'text', defaultVisible: true },
    { key: 'name', label: 'Head / Activity Name', type: 'text', defaultVisible: true },
    { key: 'categoryType', label: 'Category Type', type: 'text', defaultVisible: true },
    { key: 'parentHeadName', label: 'Parent Head', type: 'text', defaultVisible: true },
    { key: 'parentSubHeadName', label: 'Parent Sub-Head', type: 'text', defaultVisible: true },
    { key: 'unitOfMeasure', label: 'Unit', type: 'text', defaultVisible: true },
    { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'remarks', label: 'Remarks', type: 'text', defaultVisible: false },
  ],
  financeGrants: [
    { key: 'grantCode', label: 'Grant Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'financialYear', label: 'Financial Year', type: 'text', defaultVisible: true },
    { key: 'receiptDate', label: 'Receipt Date', type: 'date', defaultVisible: true },
    { key: 'donorName', label: 'Donor / Agency', type: 'text', defaultVisible: true },
    { key: 'grantTitle', label: 'Grant Title', type: 'text', defaultVisible: true },
    { key: 'trancheNo', label: 'Tranche No', type: 'text', defaultVisible: true },
    { key: 'sanctionedAmount', label: 'Sanctioned (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'receivedAmount', label: 'Received (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'paymentMode', label: 'Payment Mode', type: 'text', defaultVisible: true },
    { key: 'referenceNo', label: 'Reference No', type: 'sensitive_id', defaultVisible: false },
    { key: 'bankAccount', label: 'Bank Account', type: 'sensitive_id', defaultVisible: false },
    { key: 'utilizationDeadline', label: 'Deadline', type: 'date', defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  ],
  financeBudgets: [
    { key: 'budgetCode', label: 'Budget Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'financialYear', label: 'Financial Year', type: 'text', defaultVisible: true },
    { key: 'budgetHead', label: 'Budget Head', type: 'text', defaultVisible: true },
    { key: 'subHead', label: 'Sub-Head', type: 'text', defaultVisible: true },
    { key: 'linkedGrantTitle', label: 'Linked Grant', type: 'text', defaultVisible: true },
    { key: 'allocatedAmount', label: 'Allocated (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'revisedAmount', label: 'Revised (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'q1Allocation', label: 'Q1 (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'q2Allocation', label: 'Q2 (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'q3Allocation', label: 'Q3 (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'q4Allocation', label: 'Q4 (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  ],
  financeExpenses: [
    { key: 'voucherNo', label: 'Voucher No', type: 'sensitive_id', defaultVisible: true },
    { key: 'expenseDate', label: 'Expense Date', type: 'date', defaultVisible: true },
    { key: 'financialYear', label: 'Financial Year', type: 'text', defaultVisible: true },
    { key: 'budgetHead', label: 'Budget Head', type: 'text', defaultVisible: true },
    { key: 'subHead', label: 'Sub-Head', type: 'text', defaultVisible: true },
    { key: 'activityTheme', label: 'Activity Theme', type: 'text', defaultVisible: false },
    { key: 'vendorPayeeName', label: 'Payee / Vendor', type: 'text', defaultVisible: true },
    { key: 'payeeType', label: 'Payee Type', type: 'text', defaultVisible: true },
    { key: 'payeeUniqueId', label: 'Payee Unique ID', type: 'sensitive_id', defaultVisible: false },
    { key: 'paymentMode', label: 'Payment Mode', type: 'text', defaultVisible: true },
    { key: 'referenceNo', label: 'Reference / UTR No', type: 'sensitive_id', defaultVisible: false },
    { key: 'billInvoiceNo', label: 'Bill / Invoice No', type: 'sensitive_id', defaultVisible: true },
    { key: 'grossAmount', label: 'Gross Amount (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'tdsDeduction', label: 'TDS Deduction (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'netAmount', label: 'Net Amount (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'approvalStatus', label: 'Approval Status', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
  ],
  financeBeneficiaryAccounts: [
    { key: 'beneficiaryUniqueId', label: 'Beneficiary Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'beneficiaryName', label: 'Beneficiary Name', type: 'text', defaultVisible: true },
    { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: true },
    { key: 'aadhaarNo', label: 'Aadhaar No', type: 'sensitive_id', defaultVisible: true },
    { key: 'mobileNo', label: 'Mobile No', type: 'sensitive_id', defaultVisible: true },
    { key: 'panNumber', label: 'PAN Number', type: 'sensitive_id', defaultVisible: true },
    { key: 'panVerificationStatus', label: 'PAN Verification', type: 'text', defaultVisible: true },
    { key: 'bankName', label: 'Bank Name', type: 'text', defaultVisible: true },
    { key: 'branchName', label: 'Branch Name', type: 'text', defaultVisible: false },
    { key: 'accountNumber', label: 'Bank Account No', type: 'sensitive_id', defaultVisible: true },
    { key: 'ifscCode', label: 'IFSC Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
  ],
  financeVendorAccounts: [
    { key: 'uniqueId', label: 'Vendor Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'legalName', label: 'Legal Name', type: 'text', defaultVisible: true },
    { key: 'tradeName', label: 'Trade Name', type: 'text', defaultVisible: true },
    { key: 'vendorType', label: 'Vendor Type', type: 'text', defaultVisible: true },
    { key: 'constitutionType', label: 'Constitution', type: 'text', defaultVisible: false },
    { key: 'contactPersonName', label: 'Contact Person', type: 'text', defaultVisible: true },
    { key: 'mobileNo', label: 'Mobile No', type: 'sensitive_id', defaultVisible: true },
    { key: 'alternateMobileNo', label: 'Alt. Mobile No', type: 'sensitive_id', defaultVisible: false },
    { key: 'emailId', label: 'Email', type: 'text', defaultVisible: false },
    { key: 'vendorState', label: 'State', type: 'text', defaultVisible: false },
    { key: 'vendorDistrict', label: 'District', type: 'text', defaultVisible: false },
    { key: 'city', label: 'City', type: 'text', defaultVisible: false },
    { key: 'pinCode', label: 'PIN Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'panNumber', label: 'PAN Number', type: 'sensitive_id', defaultVisible: true },
    { key: 'gstRegistrationStatus', label: 'GST Status', type: 'text', defaultVisible: true },
    { key: 'gstinUin', label: 'GSTIN / UIN', type: 'sensitive_id', defaultVisible: true },
    { key: 'aadhaarNo', label: 'Aadhaar No', type: 'sensitive_id', defaultVisible: false },
    { key: 'msmeUdyamNo', label: 'MSME / Udyam No', type: 'sensitive_id', defaultVisible: false },
    { key: 'tdsApplicable', label: 'TDS Applicable', type: 'text', defaultVisible: false },
    { key: 'bankName', label: 'Bank Name', type: 'text', defaultVisible: true },
    { key: 'accountNumber', label: 'Account No', type: 'sensitive_id', defaultVisible: true },
    { key: 'ifscCode', label: 'IFSC Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  ],
  financeWorkOrders: [
    { key: 'workOrderNo', label: 'Work Order No.', type: 'sensitive_id', defaultVisible: true },
    { key: 'workOrderDate', label: 'WO Date', type: 'date', defaultVisible: true },
    { key: 'financialYear', label: 'Financial Year', type: 'text', defaultVisible: true },
    { key: 'workTitle', label: 'Work Title', type: 'text', defaultVisible: true },
    { key: 'vendorName', label: 'Contractor / Vendor', type: 'text', defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'linkedGodownName', label: 'Linked Godown', type: 'text', defaultVisible: false },
    { key: 'grossWorkOrderValue', label: 'Gross WO Value (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'netPayableCeiling', label: 'Net Payable Ceiling (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'billedPaidAmount', label: 'Billed / Paid (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'remainingBalance', label: 'Remaining Balance (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'orderStatus', label: 'Status', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
  ],
  financePurchaseOrders: [
    { key: 'poNumber', label: 'PO Number', type: 'sensitive_id', defaultVisible: true },
    { key: 'poDate', label: 'PO Date', type: 'date', defaultVisible: true },
    { key: 'financialYear', label: 'Financial Year', type: 'text', defaultVisible: true },
    { key: 'vendorName', label: 'Supplier / Vendor', type: 'text', defaultVisible: true },
    { key: 'deliveryGodownName', label: 'Delivery Godown', type: 'text', defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'totalTaxableAmount', label: 'Taxable Amount (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'totalGstAmount', label: 'Total GST (₹)', type: 'currency', aggregatable: true, defaultVisible: false },
    { key: 'grandTotalPoValue', label: 'Grand Total PO (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'invoicedPaidAmount', label: 'Invoiced / Paid (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'pendingPayableBalance', label: 'Pending Payable (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'poStatus', label: 'PO Status', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
  ],
  inventoryGodowns: [
    { key: 'code', label: 'Godown Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'name', label: 'Godown / Store Name', type: 'text', defaultVisible: true },
    { key: 'godownType', label: 'Store Type', type: 'text', defaultVisible: true },
    { key: 'storeInchargeName', label: 'Store In-charge', type: 'text', defaultVisible: true },
    { key: 'storeInchargePhone', label: 'In-charge Phone', type: 'sensitive_id', defaultVisible: true },
    { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: true },
    { key: 'blockName', label: 'Block', type: 'text', defaultVisible: false },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
  ],
  inventoryItems: [
    { key: 'itemCode', label: 'Item Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'itemName', label: 'Item / Asset Name', type: 'text', defaultVisible: true },
    { key: 'itemCategory', label: 'Item Category', type: 'text', defaultVisible: true },
    { key: 'unit', label: 'Unit', type: 'text', defaultVisible: true },
    { key: 'assetTagSerialNo', label: 'Asset Tag / Serial No', type: 'sensitive_id', defaultVisible: true },
    { key: 'purchaseValue', label: 'Purchase Value (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'purchaseDate', label: 'Purchase Date', type: 'date', defaultVisible: true },
    { key: 'assetCondition', label: 'Condition', type: 'text', defaultVisible: true },
    { key: 'assignedCustodian', label: 'Assigned Custodian', type: 'text', defaultVisible: true },
    { key: 'currentGodownName', label: 'Current Godown / Location', type: 'text', defaultVisible: true },
    { key: 'currentProjectName', label: 'Current Project', type: 'text', defaultVisible: true },
    { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
  ],
  inventoryStockEntries: [
    { key: 'entryDate', label: 'Entry Date', type: 'date', defaultVisible: true },
    { key: 'entryType', label: 'Entry Type', type: 'text', defaultVisible: true },
    { key: 'voucherInvoiceNo', label: 'Voucher / Invoice No', type: 'sensitive_id', defaultVisible: true },
    { key: 'godownName', label: 'Godown / Store', type: 'text', defaultVisible: true },
    { key: 'itemName', label: 'Item / Asset', type: 'text', defaultVisible: true },
    { key: 'itemCategory', label: 'Category', type: 'text', defaultVisible: true },
    { key: 'unit', label: 'Unit', type: 'text', defaultVisible: true },
    { key: 'quantity', label: 'Quantity', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'unitRate', label: 'Unit Rate (₹)', type: 'currency', defaultVisible: true },
    { key: 'totalValue', label: 'Total Value (₹)', type: 'currency', aggregatable: true, defaultVisible: true },
    { key: 'vendorName', label: 'Vendor', type: 'text', defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  ],
  inventoryTransfers: [
    { key: 'transferDate', label: 'Transfer Date', type: 'date', defaultVisible: true },
    { key: 'challanRefNo', label: 'Challan / Ref No', type: 'sensitive_id', defaultVisible: true },
    { key: 'transferType', label: 'Transfer Type', type: 'text', defaultVisible: true },
    { key: 'fromProjectName', label: 'From Project', type: 'text', defaultVisible: true },
    { key: 'fromGodownName', label: 'From Godown', type: 'text', defaultVisible: true },
    { key: 'toProjectName', label: 'To Project', type: 'text', defaultVisible: true },
    { key: 'toGodownName', label: 'To Godown', type: 'text', defaultVisible: true },
    { key: 'itemName', label: 'Item / Asset', type: 'text', defaultVisible: true },
    { key: 'assetTagSerialNo', label: 'Asset Tag', type: 'sensitive_id', defaultVisible: true },
    { key: 'quantity', label: 'Quantity', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'unit', label: 'Unit', type: 'text', defaultVisible: true },
    { key: 'newCustodian', label: 'New Custodian', type: 'text', defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
  ],
  inventoryAllocations: [
    { key: 'handoverDate', label: 'Handover Date', type: 'date', defaultVisible: true },
    { key: 'allocationRefNo', label: 'Allocation Ref No', type: 'sensitive_id', defaultVisible: true },
    { key: 'godownName', label: 'Source Godown', type: 'text', defaultVisible: true },
    { key: 'itemName', label: 'Item / Asset', type: 'text', defaultVisible: true },
    { key: 'quantity', label: 'Quantity', type: 'number', aggregatable: true, defaultVisible: true },
    { key: 'unit', label: 'Unit', type: 'text', defaultVisible: true },
    { key: 'recipientType', label: 'Recipient Type', type: 'text', defaultVisible: true },
    { key: 'recipientName', label: 'Recipient / Beneficiary', type: 'text', defaultVisible: true },
    { key: 'beneficiaryUniqueId', label: 'Beneficiary Unique ID', type: 'sensitive_id', defaultVisible: true },
    { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'costCentreName', label: 'Cost Centre', type: 'text', defaultVisible: true },
    { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  ],
  costCategories: [
    { key: 'code', label: 'Category Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'name', label: 'Cost Category Name', type: 'text', defaultVisible: true },
    { key: 'allocationScope', label: 'Allocation Scope', type: 'text', defaultVisible: true },
    { key: 'allowRevenueItems', label: 'Revenue Items', type: 'text', defaultVisible: true },
    { key: 'allowNonRevenueItems', label: 'Non-Revenue Items', type: 'text', defaultVisible: true },
    { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
    { key: 'description', label: 'Description', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: true },
  ],
  costCentres: [
    { key: 'code', label: 'Centre Code', type: 'sensitive_id', defaultVisible: true },
    { key: 'name', label: 'Cost Centre Name', type: 'text', defaultVisible: true },
    { key: 'costCategoryName', label: 'Cost Category', type: 'text', defaultVisible: true },
    { key: 'centreType', label: 'Centre Type', type: 'text', defaultVisible: true },
    { key: 'linkedProjectName', label: 'Linked Project', type: 'text', defaultVisible: true },
    { key: 'status', label: 'Status', type: 'text', defaultVisible: true },
    { key: 'description', label: 'Description', type: 'text', defaultVisible: true },
    { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: true },
  ],
};

function inferColumnType(key: string): ExplorerColumnDef['type'] {
  if (
    SENSITIVE_ID_KEYS.has(key) ||
    /(pincode|pin_code|samagra|aadhaar|mobile|accountno|accountnumber|ifsc|gstin|pan_?number|khasra|voucher|receipt|unique_?id|stationid|villagecode)/i.test(
      key
    )
  ) {
    return 'sensitive_id';
  }
  if (/(amount|cost|profit|funding|deduction|contribution|budget|sellvalue)/i.test(key)) {
    return 'currency';
  }
  if (/(ha|area|count|participants|rainfall|level|yield|value|earthwork|plants|q1|q2|q3|q4|production)/i.test(key)) {
    return 'number';
  }
  if (/(date|createdAt|deadline)/i.test(key)) return 'date';
  return 'text';
}

function humanizeFieldKey(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/\bha\b/gi, '(Ha)')
    .replace(/\brs\b/gi, '(₹)')
    .replace(/^./, (s) => s.toUpperCase())
    .trim();
}

function normalizeRowForExplorer(meta: ModuleMeta, raw: Record<string, any>): Record<string, unknown> {
  const dateStr = extractRecordDate(raw);
  const fd = raw.formData && typeof raw.formData === 'object' ? raw.formData : {};
  const participantCount =
    meta.key === 'trainings'
      ? Array.isArray(raw.participants) && raw.participants.length > 0
        ? raw.participants.length
        : asNum(raw.participantCount, 1)
      : undefined;

  const base: Record<string, unknown> = {
    id: String(raw.id || ''),
    moduleKey: meta.key,
    moduleLabel: meta.label,
    tabId: meta.tabId,
    entityName: extractEntityName(meta, raw),
    uniqueId: cleanStr(
      raw.uniqueId ||
        raw.beneficiaryUniqueId ||
        raw.farmerIdSamagra ||
        raw.voucherNo ||
        raw.grantCode ||
        raw.budgetCode ||
        raw.meetingId,
      100
    ),
    organizationName: cleanStr(raw.organizationName, 160),
    projectName: cleanStr(raw.projectName || raw.nameOfProject, 160),
    stateName: cleanStr(raw.stateName, 120),
    districtName: cleanStr(raw.districtName || raw.dist, 120),
    tehsilName: cleanStr(raw.tehsilName || raw.tehsil, 120),
    blockName: cleanStr(raw.blockName || raw.block, 120),
    cluster: cleanStr(raw.cluster || raw.clusterName, 120),
    gramPanchayat: cleanStr(raw.gramPanchayat, 120),
    village: cleanStr(raw.village || raw.villageName, 120),
    samagraId: cleanStr(raw.samagraId || raw.samagraIdNo || raw.farmerIdSamagra, 64),
    aadhaarNo: cleanStr(raw.aadhaarNo || fd.aadhaarNo, 64),
    mobileNo: cleanStr(raw.mobileNo || raw.observerMobile || fd.mobileNo, 64),
    pinCode: cleanStr(raw.pinCode, 32),
    socialCategory: cleanStr(raw.category, 100),
    category: extractCategory(meta, raw),
    costCategoryName: cleanStr(raw.costCategoryName, 240),
    costCentreName: cleanStr(raw.costCentreName, 240),
    status: extractStatus(meta.key, raw),
    khasraNumber: cleanStr(raw.khasraNumber || raw.khasraNo || fd.khasraNumber, 100),
    khasraNo: cleanStr(raw.khasraNo || raw.khasraNumber || fd.khasraNumber, 100),
    areaHa: Math.round(extractAreaHa(meta.key, raw) * 100) / 100,
    amountRs: Math.round(extractAmountRs(meta.key, raw) * 100) / 100,
    recordDate: dateStr,
    month: dateStr ? dateStr.slice(0, 7) : '',
    createdByEmail: cleanStr(raw.createdByEmail, 160),
  };

  if (participantCount !== undefined) {
    base.participantCount = participantCount;
  }

  // Merge scalar dataset-specific fields cleanly without overwriting explicit base fields
  const skip = new Set([
    'ownerUid',
    'ownerAdminUid',
    'createdByUid',
    'organizationId',
    'projectId',
    'costCategoryId',
    'costCentreId',
    'formData',
    'participants',
    'payeeDetails',
    'budgetData',
    'netPlanData',
    'rainfallData',
    'dugwellData',
    'cropCuttingData',
    'cropEntries',
    'otherUseAreaBreakdown',
    'soilTypes',
    'irrigationSources',
    'irrigationSourceAreas',
    'irrigationMethodAreas',
    'panVerificationStatus',
    'category',
    'beforeWorkPhoto',
    'duringWorkPhoto',
    'afterWorkPhoto',
  ]);
  for (const [k, v] of Object.entries(raw)) {
    if (skip.has(k) || k in base) continue;
    if (Array.isArray(v)) {
      base[k] = v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ');
    } else if (v && typeof v === 'object') {
      continue;
    } else {
      base[k] = v;
    }
  }
  if (Array.isArray(raw.soilTypes)) base.soilTypes = raw.soilTypes.join(', ');
  if (Array.isArray(raw.irrigationSources)) base.irrigationSources = raw.irrigationSources.join(', ');
  if (raw.irrigationSourceAreas && typeof raw.irrigationSourceAreas === 'object' && !Array.isArray(raw.irrigationSourceAreas)) {
    base.irrigationSourceAreas = Object.entries(raw.irrigationSourceAreas as Record<string, unknown>)
      .map(([k, val]) => `${k}: ${Number(val) || 0} ha`)
      .join(', ');
  }
  if (raw.irrigationMethodAreas && typeof raw.irrigationMethodAreas === 'object' && !Array.isArray(raw.irrigationMethodAreas)) {
    base.irrigationMethodAreas = Object.entries(raw.irrigationMethodAreas as Record<string, unknown>)
      .map(([k, val]) => `${k}: ${Number(val) || 0} ha`)
      .join(', ');
  }
  if (Array.isArray(raw.panVerificationStatus)) {
    base.panVerificationStatus = raw.panVerificationStatus.join(', ');
  }
  if ('volumeM3' in raw && 'storageCapacityTcm' in raw) {
    const vol = Number(raw.volumeM3);
    const safeVol = Number.isFinite(vol) && vol > 0 ? vol : 0;
    base.volumeM3 = safeVol;
    base.storageCapacityTcm = safeVol > 0 ? safeVol / 1000 : 0;
    base.storageLiters = safeVol * 1000;
    base.storageHaM = safeVol / 10000;
    base.storageMcm = safeVol / 1000000;
    base.beforePhotoStatus = raw.beforeWorkPhoto ? 'Attached' : '—';
    base.duringPhotoStatus = raw.duringWorkPhoto ? 'Attached' : '—';
    base.afterPhotoStatus = raw.afterWorkPhoto ? 'Attached' : '—';
  }
  if ('swcWorkCategory' in raw && 'earthworkCum' in raw) {
    const ew = Number(raw.earthworkCum);
    base.earthworkCum = Number.isFinite(ew) && ew > 0 ? ew : 0;
    base.beforePhotoStatus = raw.beforeWorkPhoto ? 'Attached' : '—';
    base.duringPhotoStatus = raw.duringWorkPhoto ? 'Attached' : '—';
    base.afterPhotoStatus = raw.afterWorkPhoto ? 'Attached' : '—';
  }
  if (fd && typeof fd === 'object') {
    for (const [fk, fv] of Object.entries(fd)) {
      if (fv && typeof fv === 'object' && !Array.isArray(fv)) continue;
      if (!(fk in base) || isBlank(base[fk])) {
        if (Array.isArray(fv)) {
          base[fk] = fv
            .map((item) => {
              if (item && typeof item === 'object') {
                const rowObj = item as Record<string, unknown>;
                if (rowObj.cropName) {
                  const inputPart = rowObj.inputName ? ` — ${rowObj.inputName}` : '';
                  return `${rowObj.cropName}${inputPart}: ${rowObj.quantityUsed ?? 0} ${rowObj.unit ?? 'Quintal'} (${rowObj.coveredAreaHa ?? 0} ha)`;
                }
                return JSON.stringify(item);
              }
              return String(item);
            })
            .join('; ');
        } else {
          base[fk] = fv;
        }
      }
    }
  }
  return base;
}

const ORGANIC_FERTILIZERS_EXPLORER_COLUMNS: ExplorerColumnDef[] = [
  { key: 'familyUniqueId', label: 'Family Unique ID', type: 'sensitive_id', defaultVisible: true },
  { key: 'memberUniqueId', label: 'Member Unique ID', type: 'sensitive_id', defaultVisible: true },
  { key: 'uniqueId', label: 'Beneficiary ID', type: 'sensitive_id', defaultVisible: false },
  { key: 'nameOfFarmer', label: 'Beneficiary / Farmer Name', type: 'text', defaultVisible: true },
  { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: true },
  { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
  { key: 'aadhaarNo', label: 'Aadhaar Number', type: 'sensitive_id', defaultVisible: false },
  { key: 'mobileNo', label: 'Mobile Number', type: 'sensitive_id', defaultVisible: true },
  { key: 'khasraNumber', label: 'Khasra / Survey No', type: 'sensitive_id', defaultVisible: true },
  { key: 'totalRakbaHa', label: 'Total Rakba (ha)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'year', label: 'Year', type: 'text', defaultVisible: true },
  { key: 'reportingPeriod', label: 'Reporting Period', type: 'text', defaultVisible: true },
  { key: 'reportingPeriodDetail', label: 'Month / Quarter / Season', type: 'text', defaultVisible: true },
  { key: 'cropSeasonFilter', label: 'Crop Season', type: 'text', defaultVisible: true },
  { key: 'cropsSelected', label: 'Crop Name(s)', type: 'text', defaultVisible: true },
  { key: 'organicFertilizers', label: 'Organic Fertilizers (Tab 1)', type: 'text', defaultVisible: true },
  { key: 'fertilizerCropUsages', label: 'Fertilizer Qty by Crop & Name', type: 'text', defaultVisible: true },
  { key: 'fertilizerTotalQuintal', label: 'Fertilizer Qty (Quintal)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'fertilizerTotalLiter', label: 'Fertilizer Qty (Liter)', type: 'number', aggregatable: true, defaultVisible: false },
  { key: 'fertilizerTotalCoveredAreaHa', label: 'Fertilizer Covered Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'organicFormulations', label: 'Organic Formulations (Tab 2)', type: 'text', defaultVisible: true },
  { key: 'formulationCropUsages', label: 'Formulation Qty by Crop & Name', type: 'text', defaultVisible: true },
  { key: 'formulationTotalQuintal', label: 'Formulation Qty (Quintal)', type: 'number', aggregatable: true, defaultVisible: false },
  { key: 'formulationTotalLiter', label: 'Formulation Qty (Liter)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'formulationTotalCoveredAreaHa', label: 'Formulation Covered Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
  { key: 'gramPanchayat', label: 'Gram Panchayat', type: 'text', defaultVisible: false },
  { key: 'cluster', label: 'Cluster', type: 'text', defaultVisible: false },
  { key: 'blockName', label: 'Block', type: 'text', defaultVisible: true },
  { key: 'districtName', label: 'District', type: 'text', defaultVisible: false },
  { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
  { key: 'remark', label: 'Remark', type: 'text', defaultVisible: false },
  { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
];

const CROP_ROTATION_EXPLORER_COLUMNS: ExplorerColumnDef[] = [
  { key: 'uniqueId', label: 'Beneficiary ID', type: 'sensitive_id', defaultVisible: true },
  { key: 'nameOfFarmer', label: 'Farmer Name', type: 'text', defaultVisible: true },
  { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: true },
  { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
  { key: 'khasraNumber', label: 'Khasra / Survey No', type: 'sensitive_id', defaultVisible: true },
  { key: 'landType', label: 'Land Type', type: 'text', defaultVisible: true },
  { key: 'soilTypes', label: 'Soil Types', type: 'text', defaultVisible: false },
  { key: 'year', label: 'Year', type: 'text', defaultVisible: true },
  { key: 'season', label: 'Season', type: 'text', defaultVisible: true },
  { key: 'sowingDate', label: 'Sowing Date', type: 'date', defaultVisible: true },
  { key: 'previousCrops', label: 'Previous Crops', type: 'text', defaultVisible: true },
  { key: 'currentRotationCrops', label: 'Current Rotation Crops', type: 'text', defaultVisible: true },
  { key: 'nextPlannedCrop', label: 'Next Planned Crop', type: 'text', defaultVisible: true },
  { key: 'areaUnderCropRotationHa', label: 'Rotation Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'irrigationSource', label: 'Irrigation Source', type: 'text', defaultVisible: true },
  { key: 'irrigationAvailability', label: 'Irrigation Availability', type: 'text', defaultVisible: false },
  { key: 'primaryObjective', label: 'Primary Objective', type: 'text', defaultVisible: true },
  { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
  { key: 'blockName', label: 'Block', type: 'text', defaultVisible: false },
  { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
];

const SOIL_HEALTH_CARD_EXPLORER_COLUMNS: ExplorerColumnDef[] = [
  { key: 'uniqueId', label: 'Beneficiary ID', type: 'sensitive_id', defaultVisible: true },
  { key: 'nameOfFarmer', label: 'Farmer Name', type: 'text', defaultVisible: true },
  { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: true },
  { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
  { key: 'aadhaarNo', label: 'Aadhaar Number', type: 'sensitive_id', defaultVisible: false },
  { key: 'mobileNo', label: 'Mobile Number', type: 'sensitive_id', defaultVisible: true },
  { key: 'khasraNumber', label: 'Khasra / Survey No', type: 'sensitive_id', defaultVisible: true },
  { key: 'totalRakbaHa', label: 'Total Rakba (ha)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'sampleIdShcNo', label: 'Sample / SHC No', type: 'sensitive_id', defaultVisible: true },
  { key: 'sampleCollectionDate', label: 'Sample Date', type: 'date', defaultVisible: true },
  { key: 'testingLabSource', label: 'Testing Lab', type: 'text', defaultVisible: true },
  { key: 'testingStatus', label: 'Testing Status', type: 'text', defaultVisible: true },
  { key: 'reportShcDate', label: 'Report Date', type: 'date', defaultVisible: true },
  { key: 'soilPh', label: 'Soil pH', type: 'number', defaultVisible: true },
  { key: 'electricalConductivity', label: 'EC', type: 'number', defaultVisible: false },
  { key: 'organicCarbon', label: 'Organic Carbon', type: 'number', defaultVisible: false },
  { key: 'availableNitrogen', label: 'Nitrogen (N)', type: 'number', defaultVisible: false },
  { key: 'availablePhosphorus', label: 'Phosphorus (P)', type: 'number', defaultVisible: false },
  { key: 'availablePotassium', label: 'Potassium (K)', type: 'number', defaultVisible: false },
  { key: 'recommendedAmendments', label: 'Recommended Amendments', type: 'text', defaultVisible: true },
  { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
  { key: 'blockName', label: 'Block', type: 'text', defaultVisible: false },
  { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
];

const MIXED_INTERCROPPING_EXPLORER_COLUMNS: ExplorerColumnDef[] = [
  { key: 'uniqueId', label: 'Beneficiary ID', type: 'sensitive_id', defaultVisible: true },
  { key: 'nameOfFarmer', label: 'Farmer Name', type: 'text', defaultVisible: true },
  { key: 'fatherHusbandName', label: 'Father / Husband Name', type: 'text', defaultVisible: true },
  { key: 'gender', label: 'Gender', type: 'text', defaultVisible: true },
  { key: 'aadhaarNo', label: 'Aadhaar Number', type: 'sensitive_id', defaultVisible: false },
  { key: 'mobileNo', label: 'Mobile Number', type: 'sensitive_id', defaultVisible: true },
  { key: 'khasraNumber', label: 'Khasra / Survey No', type: 'sensitive_id', defaultVisible: true },
  { key: 'totalRakbaHa', label: 'Total Rakba (ha)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'year', label: 'Year', type: 'text', defaultVisible: true },
  { key: 'season', label: 'Season', type: 'text', defaultVisible: true },
  { key: 'sowingDate', label: 'Sowing Date', type: 'date', defaultVisible: true },
  { key: 'primaryCrop', label: 'Primary Crop', type: 'text', defaultVisible: true },
  { key: 'companionCrops', label: 'Companion Crops', type: 'text', defaultVisible: true },
  { key: 'croppingPattern', label: 'Cropping Pattern', type: 'text', defaultVisible: true },
  { key: 'areaUnderMixedCroppingHa', label: 'Mixed / Intercrop Area (ha)', type: 'number', aggregatable: true, defaultVisible: true },
  { key: 'irrigationSources', label: 'Irrigation Sources', type: 'text', defaultVisible: true },
  { key: 'adoptionSource', label: 'Adoption Source', type: 'text', defaultVisible: false },
  { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
  { key: 'blockName', label: 'Block', type: 'text', defaultVisible: false },
  { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
  { key: 'recordDate', label: 'Record Date', type: 'date', defaultVisible: true },
];

const CRA_SUBFORM_COLUMNS_MAP: Record<string, ExplorerColumnDef[]> = {
  cra_crop_rotation_practices: CROP_ROTATION_EXPLORER_COLUMNS,
  cra_soil_health_card_reports: SOIL_HEALTH_CARD_EXPLORER_COLUMNS,
  cra_mixed_intercropping: MIXED_INTERCROPPING_EXPLORER_COLUMNS,
  cra_organic_fertilizers_formulations: ORGANIC_FERTILIZERS_EXPLORER_COLUMNS,
};

function formatCustomFieldExplorerValue(rawVal: unknown): unknown {
  if (rawVal === undefined || rawVal === null || rawVal === '') return '';
  if (typeof rawVal === 'boolean') return rawVal ? 'Yes' : 'No';
  if (typeof rawVal === 'string') {
    const trimmed = rawVal.trim();
    if (trimmed.startsWith('{') && trimmed.includes('"name"')) {
      try {
        const parsed = JSON.parse(trimmed) as { name?: string };
        if (parsed && typeof parsed.name === 'string' && parsed.name.trim()) {
          return parsed.name.trim();
        }
      } catch {
        // fall through to raw string
      }
    }
    return trimmed;
  }
  return rawVal;
}

function mapCustomFieldTypeToExplorerType(fieldType: string): ExplorerColumnDef['type'] {
  if (fieldType === 'mobile' || fieldType === 'unique_id') return 'sensitive_id';
  if (fieldType === 'amount') return 'currency';
  if (fieldType === 'number' || fieldType === 'area_hectare' || fieldType === 'area_acre') {
    return 'number';
  }
  if (fieldType === 'date' || fieldType === 'datetime') return 'date';
  return 'text';
}

function computeAggregationValue(
  rows: Array<Record<string, unknown>>,
  field: string,
  op: ExplorerAggregationOp
): number {
  if (op === 'COUNT') return rows.length;
  if (op === 'DISTINCT_COUNT') {
    const s = new Set<string>();
    for (const r of rows) {
      const v = r[field];
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        s.add(String(v).trim().toLowerCase());
      }
    }
    return s.size;
  }
  let sum = 0;
  let numCount = 0;
  for (const r of rows) {
    const v = r[field];
    if (v === undefined || v === null || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) {
      sum += n;
      numCount += 1;
    }
  }
  if (op === 'SUM') return Math.round(sum * 100) / 100;
  if (op === 'AVG') return numCount > 0 ? Math.round((sum / numCount) * 100) / 100 : 0;
  return 0;
}

export async function runMyDashboardExplorerSql(
  rawActor: BackendActor,
  body: Record<string, unknown>
): Promise<ExplorerResponse> {
  const reqBody = body as unknown as Partial<ExplorerRequest>;
  const filters = parseFilters((reqBody.filters || {}) as Record<string, unknown>);
  const actor = resolveEffectiveActorForDashboard(rawActor, filters);
  const permittedModules = getPermittedModulesForActor(actor);

  const canTempForms = canAccessForm(actor, 'tempForms');
  const permittedCraDatasets = CRA_SUBFORM_DATASETS.filter((ds) =>
    canAccessForm(actor, ds.formKey)
  );
  const availableDatasets = [
    ...permittedModules.map((m) => ({ key: m.key, label: m.label, category: m.category })),
    ...permittedCraDatasets.map((ds) => ({
      key: ds.key,
      label: ds.label,
      category: ds.category,
    })),
    ...(canTempForms
      ? [{ key: 'custom_submissions', label: 'Create Own Forms (Submissions)', category: 'Dynamic' }]
      : []),
  ];

  const rawRequestedDataset = cleanStr(reqBody.dataset, 64, '');
  const defaultDatasetKey = availableDatasets[0]?.key || '';
  const requestedDataset =
    !rawRequestedDataset || rawRequestedDataset === 'all_forms'
      ? defaultDatasetKey
      : rawRequestedDataset;

  const matchedCraDataset = CRA_SUBFORM_DATASET_MAP.get(requestedDataset);
  if (
    requestedDataset &&
    requestedDataset !== 'custom_submissions' &&
    !matchedCraDataset &&
    !isValidAnyModule(requestedDataset)
  ) {
    throw new HttpStatusError(400, 'Invalid explorer dataset requested.');
  }
  if (requestedDataset === 'custom_submissions' && !canTempForms) {
    throw new HttpStatusError(403, 'Access denied: Temporary forms are not assigned to your role.');
  }
  if (matchedCraDataset && !canAccessForm(actor, matchedCraDataset.formKey)) {
    throw new HttpStatusError(
      403,
      `Access denied: ${matchedCraDataset.label} is not assigned to your role.`
    );
  }
  if (requestedDataset && requestedDataset !== 'custom_submissions' && !matchedCraDataset) {
    const fk = MODULE_TO_FORM_KEY[requestedDataset];
    if (fk && !canAccessForm(actor, fk)) {
      throw new HttpStatusError(403, 'Access denied: Dataset is not assigned to your role.');
    }
  }

  let normalizedRows: Array<Record<string, unknown>> = [];
  let datasetLabel = availableDatasets[0]?.label || 'No Permitted Modules';
  let columns: ExplorerColumnDef[] = [...COMMON_EXPLORER_COLUMNS];

  if (matchedCraDataset) {
    datasetLabel = matchedCraDataset.label;
    columns = CRA_SUBFORM_COLUMNS_MAP[matchedCraDataset.key] || ORGANIC_FERTILIZERS_EXPLORER_COLUMNS;
    const activitiesMeta = MODULE_META_MAP.get('activities');
    if (activitiesMeta) {
      const bundle = await loadPermittedDataBundle(actor, [activitiesMeta]);
      const rawRows = (bundle.get('activities') || []).filter(
        (r) =>
          resolveCraSubKeyForRow(r) === matchedCraDataset.subKey &&
          matchesScopeFilters(activitiesMeta, r, filters)
      );
      for (const r of rawRows) {
        normalizedRows.push(normalizeRowForExplorer(activitiesMeta, r));
      }
    }
  } else if (requestedDataset === 'custom_submissions') {
    datasetLabel = 'Create Own Forms (Submissions)';
    const customForms = await listCustomFormsWithCountsSql(actor, { includeInactive: false });
    const scopedForms = customForms.filter((cf) => {
      if (filters.organizationId !== 'ALL' && cf.organizationId !== filters.organizationId) return false;
      if (filters.projectId !== 'ALL' && cf.projectId !== filters.projectId) return false;
      return true;
    });
    const customFieldCols: ExplorerColumnDef[] = [];
    const seenFieldKeys = new Set<string>();
    const multipleForms = scopedForms.length > 1;
    const allSubs: Array<Record<string, unknown>> = [];
    for (const cf of scopedForms) {
      for (const field of cf.fields || []) {
        const colKey = `field_${field.id}`;
        if (!seenFieldKeys.has(colKey)) {
          seenFieldKeys.add(colKey);
          const fType = mapCustomFieldTypeToExplorerType(field.type);
          customFieldCols.push({
            key: colKey,
            label: multipleForms ? `${cf.title}: ${field.label}` : field.label,
            type: fType,
            aggregatable: fType === 'number' || fType === 'currency',
            defaultVisible: customFieldCols.length < 10,
          });
        }
      }
      const subs = await listCustomFormSubmissionsSql(actor, cf.id);
      for (const s of subs) {
        if (filters.costCategory !== 'ALL' || filters.costCentre !== 'ALL') continue;
        if (filters.village !== 'ALL' && s.village.toLowerCase() !== filters.village.toLowerCase()) continue;
        const d = parseDateIso(s.createdAt);
        if (filters.dateFrom && (!d || d < filters.dateFrom)) continue;
        if (filters.dateTo && (!d || d > filters.dateTo)) continue;
        const subMeta = s as unknown as Record<string, unknown>;
        const cfMeta = cf as unknown as Record<string, unknown>;
        const rowObj: Record<string, unknown> = {
          id: s.id,
          moduleKey: 'tempForms',
          moduleLabel: cf.title,
          tabId: 'tempForms',
          entityName: cf.title,
          uniqueId: s.id.slice(0, 8),
          organizationName: s.organizationName || cf.organizationName || '',
          projectName: cf.projectName || '',
          stateName: String(subMeta.stateName || cfMeta.stateName || ''),
          districtName: String(subMeta.districtName || cfMeta.districtName || ''),
          tehsilName: String(subMeta.tehsilName || cfMeta.tehsilName || ''),
          blockName: String(subMeta.blockName || cfMeta.blockName || ''),
          cluster: String(subMeta.clusterName || cfMeta.clusterName || ''),
          gramPanchayat: String(subMeta.gramPanchayat || cfMeta.gramPanchayat || ''),
          village: s.village || '',
          category: 'Temporary Form',
          costCategoryName: '',
          costCentreName: '',
          status: 'Submitted',
          areaHa: 0,
          amountRs: 0,
          recordDate: d,
          month: d ? d.slice(0, 7) : '',
          createdByEmail: s.submittedByEmail,
        };
        if (s.responses && typeof s.responses === 'object') {
          for (const field of cf.fields || []) {
            rowObj[`field_${field.id}`] = formatCustomFieldExplorerValue(s.responses[field.id]);
          }
        }
        allSubs.push(rowObj);
      }
    }
    normalizedRows = allSubs;
    columns = [
      { key: 'moduleLabel', label: 'Custom Form', type: 'text', defaultVisible: true },
      { key: 'village', label: 'Village', type: 'text', defaultVisible: true },
      { key: 'blockName', label: 'Block', type: 'text', defaultVisible: false },
      { key: 'projectName', label: 'Project', type: 'text', defaultVisible: true },
      { key: 'organizationName', label: 'Organization', type: 'text', defaultVisible: false },
      ...customFieldCols,
      { key: 'recordDate', label: 'Submitted Date', type: 'date', defaultVisible: true },
      { key: 'createdByEmail', label: 'Submitted By', type: 'text', defaultVisible: true },
    ];
  } else {
    const targetModules = requestedDataset
      ? permittedModules.filter((m) => m.key === requestedDataset)
      : [];
    if (targetModules[0]) {
      datasetLabel = targetModules[0].label;
      const explicitCols = MODULE_EXPLORER_COLUMNS[targetModules[0].key];
      if (explicitCols && explicitCols.length > 0) {
        columns = explicitCols;
      }
    }

    const bundle = await loadPermittedDataBundle(actor, targetModules);
    for (const meta of targetModules) {
      const rawRows = (bundle.get(meta.key) || []).filter((r) => matchesScopeFilters(meta, r, filters));
      for (const r of rawRows) {
        normalizedRows.push(normalizeRowForExplorer(meta, r));
      }
    }

    // Fallback only if a module has no explicit schema entry (never truncate or mutate explicit schemas)
    if (
      targetModules[0] &&
      !MODULE_EXPLORER_COLUMNS[targetModules[0].key] &&
      normalizedRows.length > 0
    ) {
      const baseKeys = new Set(COMMON_EXPLORER_COLUMNS.map((c) => c.key));
      const extraKeys = new Set<string>();
      for (const r of normalizedRows) {
        for (const k of Object.keys(r)) {
          if (!baseKeys.has(k) && k !== 'id' && k !== 'moduleKey' && k !== 'tabId') {
            extraKeys.add(k);
          }
        }
      }
      const extras: ExplorerColumnDef[] = Array.from(extraKeys)
        .sort()
        .map((k) => {
          const type = inferColumnType(k);
          return {
            key: k,
            label: humanizeFieldKey(k),
            type,
            aggregatable: type === 'number' || type === 'currency',
            defaultVisible: SENSITIVE_ID_KEYS.has(k) || type === 'currency' || type === 'number',
          };
        });
      columns = [...COMMON_EXPLORER_COLUMNS, ...extras];
    }
  }

  // Sort
  const sortBy = cleanStr(reqBody.sortBy, 64, 'recordDate') || 'recordDate';
  const sortDir = reqBody.sortDir === 'asc' ? 'asc' : 'desc';
  normalizedRows.sort((a, b) => {
    const av = a[sortBy] ?? '';
    const bv = b[sortBy] ?? '';
    if (typeof av === 'number' && typeof bv === 'number') {
      return sortDir === 'asc' ? av - bv : bv - av;
    }
    const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
    return sortDir === 'asc' ? cmp : -cmp;
  });

  const totalCount = normalizedRows.length;

  // Aggregations & GroupBy
  const metrics: ExplorerMetricSpec[] =
    Array.isArray(reqBody.metrics) && reqBody.metrics.length > 0
      ? reqBody.metrics.slice(0, 8)
      : [
          { field: 'id', op: 'COUNT', label: 'Record Count' },
          { field: 'areaHa', op: 'SUM', label: 'Total Area (Ha)' },
          { field: 'amountRs', op: 'SUM', label: 'Total Amount (₹)' },
        ];

  const summaryTotals: Record<string, number> = {};
  for (const m of metrics) {
    const metricKey = `${m.op}:${m.field}`;
    summaryTotals[metricKey] = computeAggregationValue(normalizedRows, m.field, m.op);
  }

  const groupBy = cleanStr(reqBody.groupBy, 64, '');
  const groupedRows: Array<Record<string, unknown>> = [];
  if (groupBy) {
    const groups = new Map<string, Array<Record<string, unknown>>>();
    for (const r of normalizedRows) {
      const gVal = cleanStr(r[groupBy], 160, '(Blank)') || '(Blank)';
      const bucket = groups.get(gVal) || [];
      bucket.push(r);
      groups.set(gVal, bucket);
    }
    for (const [groupKey, groupItems] of groups.entries()) {
      const out: Record<string, unknown> = {
        [groupBy]: groupKey,
        _groupKey: groupKey,
        _count: groupItems.length,
      };
      for (const m of metrics) {
        out[`${m.op}:${m.field}`] = computeAggregationValue(groupItems, m.field, m.op);
      }
      groupedRows.push(out);
    }
    groupedRows.sort((a, b) => Number(b._count || 0) - Number(a._count || 0));
  }

  const pageSize = reqBody.exportAll
    ? 5000
    : Math.min(200, Math.max(10, Number(reqBody.pageSize) || 50));
  const page = reqBody.exportAll ? 1 : Math.max(1, Number(reqBody.page) || 1);
  const startIdx = (page - 1) * pageSize;
  const pagedRows = normalizedRows.slice(startIdx, startIdx + pageSize);

  return {
    dataset: requestedDataset,
    datasetLabel,
    availableDatasets,
    columns,
    rows: pagedRows,
    groupedRows,
    summaryTotals,
    totalCount,
    page,
    pageSize,
  };
}

// ======================= SAVED DASHBOARD CONFIGS & REPORT TEMPLATES =======================

const VALID_SCOPE_TYPES = new Set<DashboardConfigScopeType>([
  'user_layout',
  'report_template',
  'filter_preset',
  'favorite_forms',
]);

function serializeDashboardConfigRow(row: SqlDashboardConfigRow): DashboardSavedConfig {
  return {
    id: row.id,
    ownerAdminUid: row.ownerUid,
    scopeType: VALID_SCOPE_TYPES.has(row.scopeType as DashboardConfigScopeType)
      ? (row.scopeType as DashboardConfigScopeType)
      : 'user_layout',
    visibility: row.visibility === 'workspace' ? 'workspace' : 'private',
    name: row.name,
    description: row.description || '',
    createdByUid: row.createdByUid,
    createdByEmail: row.createdByEmail,
    createdByRole: (isValidSecurityRole(row.createdByRole)
      ? row.createdByRole
      : 'field_worker') as SecurityRole,
    targetRole: row.targetRole || 'all',
    payload: row.payload && typeof row.payload === 'object' ? row.payload : {},
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt || ''),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  };
}

async function withDashboardConfigsSchema<T>(op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703') {
      const ok = await ensureDashboardConfigsSchemaOnDemand();
      if (ok) {
        return await op();
      }
    }
    throw err;
  }
}

export async function listDashboardConfigsSql(actor: BackendActor): Promise<DashboardSavedConfig[]> {
  const rows = await withDashboardConfigsSchema(() =>
    sqlDb
      .select()
      .from(dashboardConfigs)
      .where(eq(dashboardConfigs.ownerUid, actor.ownerUid))
      .orderBy(desc(dashboardConfigs.updatedAt))
  );

  return rows
    .filter((r) => {
      if (r.visibility === 'workspace') {
        return r.targetRole === 'all' || r.targetRole === actor.role || actor.role === 'admin';
      }
      return r.createdByUid === actor.uid;
    })
    .map(serializeDashboardConfigRow);
}

export async function createDashboardConfigSql(
  actor: BackendActor,
  body: Record<string, unknown>
): Promise<DashboardSavedConfig> {
  const scopeType: DashboardConfigScopeType = VALID_SCOPE_TYPES.has(
    body.scopeType as DashboardConfigScopeType
  )
    ? (body.scopeType as DashboardConfigScopeType)
    : 'user_layout';
  const visibility: DashboardConfigVisibility =
    body.visibility === 'workspace' ? 'workspace' : 'private';

  const canPublishWorkspace =
    actor.role === 'admin' ||
    actor.role === 'state_incharge' ||
    actor.role === 'project_manager';

  if (visibility === 'workspace' && !canPublishWorkspace) {
    throw new HttpStatusError(
      403,
      'Access denied: Only Admins, State Incharges, or Project Managers can save shared workspace templates.'
    );
  }

  const name = cleanStr(body.name, 140);
  if (!name) {
    throw new HttpStatusError(400, 'Configuration / Template name is required.');
  }

  const payload =
    body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? (JSON.parse(JSON.stringify(body.payload)) as Record<string, unknown>)
      : {};

  const now = new Date();
  const [inserted] = await withDashboardConfigsSchema(() =>
    sqlDb
      .insert(dashboardConfigs)
      .values({
        id: crypto.randomUUID(),
        ownerUid: actor.ownerUid,
        scopeType,
        visibility,
        name,
        description: cleanStr(body.description, 400),
        createdByUid: actor.uid,
        createdByEmail: actor.email,
        createdByRole: actor.role,
        targetRole: cleanStr(body.targetRole, 40, 'all') || 'all',
        payload,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
  );

  return serializeDashboardConfigRow(inserted);
}

export async function updateDashboardConfigSql(
  actor: BackendActor,
  id: string,
  body: Record<string, unknown>
): Promise<DashboardSavedConfig> {
  const cleanId = cleanStr(id, 128);
  const rows = await withDashboardConfigsSchema(() =>
    sqlDb
      .select()
      .from(dashboardConfigs)
      .where(and(eq(dashboardConfigs.id, cleanId), eq(dashboardConfigs.ownerUid, actor.ownerUid)))
      .limit(1)
  );
  const existing = rows[0];
  if (!existing) {
    throw new HttpStatusError(404, 'Saved dashboard configuration not found.');
  }

  const isManager =
    actor.role === 'admin' ||
    actor.role === 'state_incharge' ||
    actor.role === 'project_manager';

  if (existing.visibility === 'private' && existing.createdByUid !== actor.uid) {
    throw new HttpStatusError(403, 'Access denied: Cannot modify another user’s private configuration.');
  }
  if (existing.visibility === 'workspace' && !isManager && existing.createdByUid !== actor.uid) {
    throw new HttpStatusError(403, 'Access denied: Only Admins or Managers can update shared workspace templates.');
  }

  const nextVisibility: DashboardConfigVisibility =
    body.visibility === 'workspace' || body.visibility === 'private'
      ? body.visibility
      : (existing.visibility as DashboardConfigVisibility);
  if (nextVisibility === 'workspace' && !isManager) {
    throw new HttpStatusError(403, 'Access denied: Cannot publish shared workspace template.');
  }

  const nextPayload =
    body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? (JSON.parse(JSON.stringify(body.payload)) as Record<string, unknown>)
      : existing.payload;

  const [updated] = await withDashboardConfigsSchema(() =>
    sqlDb
      .update(dashboardConfigs)
      .set({
        name: body.name !== undefined && cleanStr(body.name, 140) ? cleanStr(body.name, 140) : existing.name,
        description: body.description !== undefined ? cleanStr(body.description, 400) : existing.description,
        visibility: nextVisibility,
        targetRole: body.targetRole !== undefined ? cleanStr(body.targetRole, 40, 'all') : existing.targetRole,
        payload: nextPayload,
        updatedAt: new Date(),
      })
      .where(eq(dashboardConfigs.id, existing.id))
      .returning()
  );

  return serializeDashboardConfigRow(updated);
}

export async function deleteDashboardConfigSql(actor: BackendActor, id: string): Promise<boolean> {
  const cleanId = cleanStr(id, 128);
  const rows = await withDashboardConfigsSchema(() =>
    sqlDb
      .select()
      .from(dashboardConfigs)
      .where(and(eq(dashboardConfigs.id, cleanId), eq(dashboardConfigs.ownerUid, actor.ownerUid)))
      .limit(1)
  );
  const existing = rows[0];
  if (!existing) return false;

  const isManager =
    actor.role === 'admin' ||
    actor.role === 'state_incharge' ||
    actor.role === 'project_manager';

  if (existing.visibility === 'private' && existing.createdByUid !== actor.uid) {
    throw new HttpStatusError(403, 'Access denied.');
  }
  if (existing.visibility === 'workspace' && !isManager && existing.createdByUid !== actor.uid) {
    throw new HttpStatusError(403, 'Access denied: Only Admins or Managers can delete shared workspace templates.');
  }

  await withDashboardConfigsSchema(() =>
    sqlDb.delete(dashboardConfigs).where(eq(dashboardConfigs.id, existing.id))
  );
  return true;
}
