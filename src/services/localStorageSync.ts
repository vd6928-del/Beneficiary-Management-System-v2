/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Beneficiary, ModuleKey, UserProfile } from '../types';
import { VILLAGES } from '../types';
import { createModuleRecord } from '../db/records';
import { createBeneficiaryViaApi } from './beneficiaryApi';
import { listCustomFormsWithCounts, listCustomFormSubmissions } from '../db/customForms';
import { listProjectsBundle } from '../db/projects';
import { resolveTenantAdminUid } from '../db/users';
import { getEffectiveAssignedOrgIds } from '../lib/roles';

const MIGRATION_FLAG_KEY = 'cra_firestore_local_sync_done_v1';

const KEY_TO_MODULE: Record<string, ModuleKey> = {
  beneficiaries: 'beneficiaries',
  cra_beneficiaries: 'beneficiaries',
  master_beneficiaries: 'beneficiaries',
  cra_activities: 'activities',
  activities: 'activities',
  form1_cra: 'activities',
  trainings: 'trainings',
  trainings_meetings: 'trainings',
  trainings_meets: 'trainings',
  form2_trainings: 'trainings',
  health_nutrition: 'nutritionLogs',
  nutritionLogs: 'nutritionLogs',
  nutrition_logs: 'nutritionLogs',
  form3_nutrition: 'nutritionLogs',
  convergences: 'convergences',
  convergence: 'convergences',
  form4_convergence: 'convergences',
  sprinklers: 'sprinklers',
  form5_sprinklers: 'sprinklers',
  crop_demo_records: 'cropDemoRecords',
  cropDemoRecords: 'cropDemoRecords',
  crop_demo_sheet: 'cropDemoRecords',
  form8_crop_demo: 'cropDemoRecords',
  water_budgets: 'waterBudgets',
  waterBudgets: 'waterBudgets',
  water_budget: 'waterBudgets',
  form9_water_budget: 'waterBudgets',
  net_plans: 'netPlans',
  netPlans: 'netPlans',
  bhumi_niyojan: 'netPlans',
  form10_net_plan: 'netPlans',
  rainfall_logs: 'rainfallLogs',
  rainfallLogs: 'rainfallLogs',
  daily_rainfall: 'rainfallLogs',
  form11_rainfall: 'rainfallLogs',
  dugwell_logs: 'dugwellLogs',
  dugwellLogs: 'dugwellLogs',
  dugwell_monitoring: 'dugwellLogs',
  form12_dugwell: 'dugwellLogs',
  water_storage_structures: 'waterStorageStructures',
  waterStorageStructures: 'waterStorageStructures',
  whs_details: 'waterStorageStructures',
  swc_works: 'swcWorks',
  swcWorks: 'swcWorks',
  crop_cutting_logs: 'cropCuttingLogs',
  cropCuttingLogs: 'cropCuttingLogs',
  crop_cutting_data: 'cropCuttingLogs',
  form13_crop_cutting: 'cropCuttingLogs',
  land_records: 'landRecords',
  landRecords: 'landRecords',
  land_records_detail: 'landRecords',
  finance_grants: 'financeGrants',
  financeGrants: 'financeGrants',
  finance_budgets: 'financeBudgets',
  financeBudgets: 'financeBudgets',
  finance_expenses: 'financeExpenses',
  financeExpenses: 'financeExpenses',
  finance_masters: 'financeMasters',
  financeMasters: 'financeMasters',
  finance_beneficiary_accounts: 'financeBeneficiaryAccounts',
  financeBeneficiaryAccounts: 'financeBeneficiaryAccounts',
  finance_vendor_accounts: 'financeVendorAccounts',
  financeVendorAccounts: 'financeVendorAccounts',
  cost_categories: 'costCategories',
  costCategories: 'costCategories',
  cost_centres: 'costCentres',
  costCentres: 'costCentres',
  finance_work_orders: 'financeWorkOrders',
  financeWorkOrders: 'financeWorkOrders',
  finance_purchase_orders: 'financePurchaseOrders',
  financePurchaseOrders: 'financePurchaseOrders',
  inventory_godowns: 'inventoryGodowns',
  inventoryGodowns: 'inventoryGodowns',
  inventory_items: 'inventoryItems',
  inventoryItems: 'inventoryItems',
  inventory_stock_entries: 'inventoryStockEntries',
  inventoryStockEntries: 'inventoryStockEntries',
  inventory_transfers: 'inventoryTransfers',
  inventoryTransfers: 'inventoryTransfers',
  inventory_allocations: 'inventoryAllocations',
  inventoryAllocations: 'inventoryAllocations',
  kharif_crop_surveys: 'kharifCropSurveys',
  kharifCropSurveys: 'kharifCropSurveys',
  rabi_crop_surveys: 'rabiCropSurveys',
  rabiCropSurveys: 'rabiCropSurveys',
  zaid_crop_surveys: 'zaidCropSurveys',
  zaidCropSurveys: 'zaidCropSurveys',
};

export const MODULE_DISPLAY_LABELS: Record<ModuleKey, string> = {
  beneficiaries: 'Beneficiary Register',
  landRecords: 'Land Records Detail',
  activities: 'Climate-Resilient Agriculture (CRA)',
  trainings: 'Form 2: Trainings & Meetings',
  nutritionLogs: 'Form 3: Health & Nutrition',
  convergences: 'Form 4: Convergence',
  sprinklers: 'Beneficiary Cash Contribution Register',
  cropDemoRecords: 'Form 8: Crop Demo Sheet',
  waterBudgets: 'Form 9: Water Budget',
  netPlans: 'Form 10: भूमि नियोजन पत्रिका (Net Plan)',
  rainfallLogs: 'Form 11: Daily Rainfall Log Sheet',
  dugwellLogs: 'Form 12: Dugwell Groundwater Monitoring',
  waterStorageStructures: 'Water Storage Structure (WHS) Details',
  swcWorks: 'Soil & Water Conservation (SWC) Works',
  cropCuttingLogs: 'Form 13: Crop Cutting Data',
  financeGrants: 'Finance: Grants & Fund Receipts',
  financeBudgets: 'Finance: Budget Master',
  financeExpenses: 'Finance: Expense Entry',
  financeMasters: 'Finance: Budget Head, Sub-Head & Activity Master',
  financeBeneficiaryAccounts: 'Finance: Beneficiary Account',
  financeVendorAccounts: 'Finance: Vendor Accounts',
  costCategories: 'Finance: Cost Category Master',
  costCentres: 'Finance: Cost Centre Master',
  financeWorkOrders: 'Finance: Work Order Book',
  financePurchaseOrders: 'Finance: Purchase Order Book',
  inventoryGodowns: 'Inventory: Godown & Store Master',
  inventoryItems: 'Inventory: Item & Asset Catalog',
  inventoryStockEntries: 'Inventory: Opening & Stock Inward',
  inventoryTransfers: 'Inventory: Stock & Asset Transfers',
  inventoryAllocations: 'Inventory: Village & Beneficiary Allocations',
  kharifCropSurveys: 'Kharif Crop & Area Survey',
  rabiCropSurveys: 'Rabi Crop & Area Survey',
  zaidCropSurveys: 'Zaid Crop & Area Survey',
};

export interface LocalStorageSyncCandidate {
  storageKey: string;
  module: ModuleKey;
  records: Record<string, unknown>[];
}

export interface LocalStorageScanResult {
  candidates: LocalStorageSyncCandidate[];
  totalRecords: number;
  moduleSummary: Array<{ module: ModuleKey; label: string; count: number }>;
}

function inferModuleFromRecord(row: Record<string, unknown>): ModuleKey | null {
  if ('khasraNumber' in row || 'ownershipType' in row) {
    return 'landRecords';
  }
  if ('cropCuttingData' in row || 'avgDemoProductivityKgHa' in row) {
    return 'cropCuttingLogs';
  }
  if ('dugwellData' in row || 'hydrologicalYear' in row || 'monitoringFrequency' in row) {
    return 'dugwellLogs';
  }
  if ('storageCapacityTcm' in row || 'avgLengthOrBackwaterM' in row || 'structureType' in row) {
    return 'waterStorageStructures';
  }
  if ('swcWorkCategory' in row || 'earthworkCum' in row || 'saplingsSlipsCount' in row) {
    return 'swcWorks';
  }
  if ('rainfallData' in row || 'totalMonthlyRainfallMm' in row || 'gaugeType' in row) {
    return 'rainfallLogs';
  }
  if ('netPlanData' in row || ('khasraNo' in row && 'irrigatedLandHa' in row)) {
    return 'netPlans';
  }
  if ('budgetData' in row || 'kharifWaterIndex' in row || 'rabiWaterIndex' in row) {
    return 'waterBudgets';
  }
  if ('farmerIdSamagra' in row || 'demoCrop' in row || 'isSriSciDemoFarmer' in row) {
    return 'cropDemoRecords';
  }
  if ('areaCoveredHac' in row || 'contributionAmount' in row || 'receiptNo' in row) {
    return 'sprinklers';
  }
  if ('workStatus' in row || 'nameOfDepartment' in row || 'areaPlannedHa' in row) {
    return 'convergences';
  }
  if ('areaHa' in row && 'nameOfFarmer' in row) {
    return 'nutritionLogs';
  }
  if ('dateOfTrainingMeeting' in row || 'nameOfParticipant' in row) {
    return 'trainings';
  }
  if ('unit1Name' in row || 'unit1Value' in row) {
    return 'activities';
  }
  if ('uniqueId' in row && 'name' in row && 'village' in row) {
    return 'beneficiaries';
  }
  return null;
}

function isValidLocalRecord(row: unknown): row is Record<string, unknown> {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
  const obj = row as Record<string, unknown>;
  return typeof obj.village === 'string' && VILLAGES.includes(obj.village as any);
}

/**
 * Scans browser localStorage for any legacy unsynced form entries (e.g., older
 * form entries saved before Cloud SQL migration).
 */
export function detectUnsyncedLocalStorageEntries(): LocalStorageScanResult {
  const empty: LocalStorageScanResult = {
    candidates: [],
    totalRecords: 0,
    moduleSummary: [],
  };
  if (typeof window === 'undefined' || !window.localStorage) return empty;

  try {
    if (window.localStorage.getItem(MIGRATION_FLAG_KEY) === 'done') {
      return empty;
    }

    const candidates: LocalStorageSyncCandidate[] = [];
    const countsByModule = new Map<ModuleKey, number>();

    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (
        key.startsWith('firebase:') ||
        key.startsWith('__') ||
        key === MIGRATION_FLAG_KEY
      ) {
        continue;
      }

      const raw = window.localStorage.getItem(key);
      if (!raw || !raw.trim().startsWith('[')) continue;

      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      if (!Array.isArray(parsed) || parsed.length === 0) continue;

      const validRows = parsed.filter(isValidLocalRecord);
      if (validRows.length === 0) continue;

      const normalizedKey = key.trim();
      const lowerKey = normalizedKey.toLowerCase();
      const mappedModule =
        KEY_TO_MODULE[normalizedKey] ||
        KEY_TO_MODULE[lowerKey] ||
        inferModuleFromRecord(validRows[0]);

      if (!mappedModule) continue;

      candidates.push({
        storageKey: key,
        module: mappedModule,
        records: validRows,
      });
      countsByModule.set(
        mappedModule,
        (countsByModule.get(mappedModule) || 0) + validRows.length
      );
    }

    const moduleSummary = Array.from(countsByModule.entries()).map(([module, count]) => ({
      module,
      label: MODULE_DISPLAY_LABELS[module],
      count,
    }));
    const totalRecords = moduleSummary.reduce((sum, item) => sum + item.count, 0);

    return { candidates, totalRecords, moduleSummary };
  } catch {
    return empty;
  }
}

function buildDedupeFingerprint(module: ModuleKey, row: Record<string, any>): string {
  const village = String(row.village || '').trim().toLowerCase();
  switch (module) {
    case 'beneficiaries':
      return `${village}|${String(row.uniqueId || '').trim().toLowerCase()}|${String(row.name || '').trim().toLowerCase()}`;
    case 'activities':
      return `${village}|${String(row.uniqueId || '').trim().toLowerCase()}|${String(row.activityName || '').trim().toLowerCase()}|${String(row.year || '')}`;
    case 'trainings':
      return `${village}|${String(row.uniqueId || '').trim().toLowerCase()}|${String(row.dateOfTrainingMeeting || '')}|${String(row.activityName || '').trim().toLowerCase()}`;
    case 'nutritionLogs':
      return `${village}|${String(row.uniqueId || '').trim().toLowerCase()}|${String(row.activityName || '').trim().toLowerCase()}|${String(row.year || '')}`;
    case 'convergences':
      return `${village}|${String(row.samagraId || '').trim().toLowerCase()}|${String(row.activityName || '').trim().toLowerCase()}|${String(row.khasraNo || '').trim().toLowerCase()}`;
    case 'sprinklers':
      return `${village}|${String(row.uniqueId || '').trim().toLowerCase()}|${String(row.receiptNo || '').trim().toLowerCase()}`;
    case 'cropDemoRecords':
      return `${village}|${String(row.farmerIdSamagra || '').trim().toLowerCase()}|${String(row.demoCrop || '').trim().toLowerCase()}|${String(row.year || '')}`;
    case 'waterBudgets':
      return `${village}|${String(row.monthYear || '').trim().toLowerCase()}`;
    case 'netPlans':
      return `${village}|${String(row.farmerName || '').trim().toLowerCase()}|${String(row.khasraNo || '').trim().toLowerCase()}`;
    case 'rainfallLogs':
      return `${village}|${String(row.year || '').trim()}|${String(row.month || '').trim().toLowerCase()}`;
    case 'dugwellLogs':
      return `${village}|${String(row.hydrologicalYear || '').trim()}|${String(row.watershedName || '').trim().toLowerCase()}`;
    case 'waterStorageStructures':
      return `${village}|${String(row.structureType || '').trim().toLowerCase()}|${String(row.khasraNumber || '').trim().toLowerCase()}|${String(row.workYear || '').trim()}`;
    case 'swcWorks':
      return `${village}|${String(row.swcWorkCategory || '').trim().toLowerCase()}|${String(row.activityWork || '').trim().toLowerCase()}|${String(row.khasraNumber || '').trim().toLowerCase()}|${String(row.workYear || '').trim()}`;
    case 'cropCuttingLogs':
      return `${village}|${String(row.year || '').trim()}|${String(row.season || '').trim().toLowerCase()}|${String(row.crop || '').trim().toLowerCase()}`;
    case 'landRecords':
      return `${village}|${String(row.khasraNumber || '').trim().toLowerCase()}|${String(row.farmerName || '').trim().toLowerCase()}`;
    case 'financeGrants':
      return `${String(row.grantCode || '').trim().toLowerCase()}|${String(row.donorName || '').trim().toLowerCase()}|${String(row.trancheNo || '').trim().toLowerCase()}`;
    case 'financeBudgets':
      return `${String(row.financialYear || '').trim().toLowerCase()}|${String(row.budgetCode || '').trim().toLowerCase()}|${String(row.budgetHead || '').trim().toLowerCase()}`;
    case 'financeExpenses':
      return `${String(row.voucherNo || '').trim().toLowerCase()}|${String(row.expenseDate || '').trim()}|${String(row.vendorPayeeName || '').trim().toLowerCase()}`;
    case 'financeMasters':
      return `${String(row.itemType || '').trim().toLowerCase()}|${String(row.code || '').trim().toLowerCase()}|${String(row.name || '').trim().toLowerCase()}`;
    case 'financeBeneficiaryAccounts':
      return `${String(row.panNumber || '').trim().toUpperCase()}|${String(row.accountNumber || '').trim()}|${String(row.ifscCode || '').trim().toUpperCase()}`;
    case 'financeVendorAccounts':
      return `${String(row.uniqueId || '').trim().toUpperCase()}|${String(row.bankAccountNumber || '').trim()}|${String(row.ifscCode || '').trim().toUpperCase()}`;
    case 'costCategories':
      return `${String(row.organizationId || '').trim()}|${String(row.code || '').trim().toLowerCase()}|${String(row.name || '').trim().toLowerCase()}`;
    case 'costCentres':
      return `${String(row.organizationId || '').trim()}|${String(row.costCategoryId || '').trim()}|${String(row.name || '').trim().toLowerCase()}`;
    case 'financeWorkOrders':
      return `${String(row.organizationId || '').trim()}|${String(row.financialYear || '').trim()}|${String(row.workOrderNo || '').trim().toUpperCase()}`;
    case 'financePurchaseOrders':
      return `${String(row.organizationId || '').trim()}|${String(row.financialYear || '').trim()}|${String(row.poNumber || '').trim().toUpperCase()}`;
    case 'inventoryGodowns':
      return `${String(row.organizationId || '').trim()}|${String(row.code || '').trim().toLowerCase()}|${String(row.name || '').trim().toLowerCase()}`;
    case 'inventoryItems':
      return `${String(row.organizationId || '').trim()}|${String(row.assetTagSerialNo || row.itemCode || '').trim().toUpperCase()}|${String(row.itemName || '').trim().toLowerCase()}`;
    case 'inventoryStockEntries':
      return `${String(row.entryDate || '')}|${String(row.godownId || '')}|${String(row.itemId || '')}|${String(row.voucherInvoiceNo || '').trim().toLowerCase()}`;
    case 'inventoryTransfers':
      return `${String(row.transferDate || '')}|${String(row.fromGodownId || '')}|${String(row.toGodownId || '')}|${String(row.itemId || '')}|${String(row.challanRefNo || '').trim().toLowerCase()}`;
    case 'inventoryAllocations':
      return `${String(row.handoverDate || '')}|${String(row.godownId || '')}|${String(row.itemId || '')}|${String(row.recipientName || '').trim().toLowerCase()}`;
    case 'kharifCropSurveys':
      return `${village}|${String(row.uniqueId || '').trim().toLowerCase()}|${String(row.khasraNumber || '').trim().toLowerCase()}|${String(row.surveyYear || '').trim()}`;
    case 'rabiCropSurveys':
      return `${village}|${String(row.uniqueId || '').trim().toLowerCase()}|${String(row.khasraNumber || '').trim().toLowerCase()}|${String(row.surveyYear || '').trim()}`;
    case 'zaidCropSurveys':
      return `${village}|${String(row.uniqueId || '').trim().toLowerCase()}|${String(row.khasraNumber || '').trim().toLowerCase()}|${String(row.surveyYear || '').trim()}`;
  }
}

/**
 * Performs a one-time deduplicated import of legacy localStorage entries into
 * Cloud SQL PostgreSQL via the Cloud Run API and clears migrated browser keys.
 */
export async function syncLocalStorageEntriesToFirestore(
  actor: UserProfile,
  existingByModule: Partial<Record<ModuleKey, Record<string, any>[]>>
): Promise<{ imported: number; skippedDuplicates: number; failed: number }> {
  const scan = detectUnsyncedLocalStorageEntries();
  if (scan.candidates.length === 0) {
    return { imported: 0, skippedDuplicates: 0, failed: 0 };
  }

  let imported = 0;
  let skippedDuplicates = 0;
  let failed = 0;

  for (const candidate of scan.candidates) {
    const existingList = existingByModule[candidate.module] || [];
    const seen = new Set<string>(
      existingList.map((r) => buildDedupeFingerprint(candidate.module, r))
    );

    let candidateHadFailure = false;

    for (const row of candidate.records) {
      const fp = buildDedupeFingerprint(candidate.module, row);
      if (seen.has(fp)) {
        skippedDuplicates += 1;
        continue;
      }
      try {
        if (candidate.module === 'beneficiaries') {
          await createBeneficiaryViaApi(row as unknown as Beneficiary);
        } else {
          await createModuleRecord(candidate.module, row, actor);
        }
        seen.add(fp);
        imported += 1;
      } catch (err) {
        console.error(
          `Failed to migrate localStorage entry (${candidate.module}):`,
          err
        );
        failed += 1;
        candidateHadFailure = true;
      }
    }

    if (!candidateHadFailure) {
      try {
        window.localStorage.removeItem(candidate.storageKey);
      } catch {
        // Ignore storage cleanup error
      }
    }
  }

  if (failed === 0) {
    try {
      window.localStorage.setItem(MIGRATION_FLAG_KEY, 'done');
    } catch {
      // Ignore storage flag error
    }
  }

  return { imported, skippedDuplicates, failed };
}

export function dismissLocalStorageSyncBanner(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(MIGRATION_FLAG_KEY, 'done');
  } catch {
    // Ignore storage error
  }
}

/**
 * Builds a comprehensive JSON backup from the Cloud Run PostgreSQL API, combining
 * all domain form modules with Projects/Locations/Team and Temporary Forms.
 */
export async function buildFullFirestoreBackup(
  domainData: {
    beneficiaries: unknown[];
    landRecords?: unknown[];
    activities: unknown[];
    trainings: unknown[];
    nutritionLogs: unknown[];
    convergences: unknown[];
    sprinklers: unknown[];
    cropDemoRecords: unknown[];
    waterBudgets: unknown[];
    netPlans: unknown[];
    rainfallLogs: unknown[];
    dugwellLogs: unknown[];
    waterStorageStructures?: unknown[];
    swcWorks?: unknown[];
    cropCuttingLogs: unknown[];
    financeGrants?: unknown[];
    financeBudgets?: unknown[];
    financeExpenses?: unknown[];
    financeMasters?: unknown[];
    financeBeneficiaryAccounts?: unknown[];
    financeVendorAccounts?: unknown[];
    costCategories?: unknown[];
    costCentres?: unknown[];
    financeWorkOrders?: unknown[];
    financePurchaseOrders?: unknown[];
    inventoryGodowns?: unknown[];
    inventoryItems?: unknown[];
    inventoryStockEntries?: unknown[];
    inventoryTransfers?: unknown[];
    inventoryAllocations?: unknown[];
    kharifCropSurveys?: unknown[];
    rabiCropSurveys?: unknown[];
    zaidCropSurveys?: unknown[];
  },
  actor: UserProfile
): Promise<Record<string, unknown>> {
  const includeTeam =
    actor.role === 'admin' ||
    actor.role === 'state_incharge' ||
    actor.role === 'project_manager' ||
    (actor.role === 'team_member' &&
      Boolean(actor.canCreateFieldWorkers || actor.canAssignVillagesToFieldWorkers));
  const includeInactive =
    actor.role === 'admin' ||
    actor.role === 'project_manager' ||
    actor.role === 'state_incharge' ||
    (actor.role === 'team_member' && Boolean(actor.canCreateTempForms));
  const tenantAdminUid = resolveTenantAdminUid(actor);
  const assignedOrgIds = getEffectiveAssignedOrgIds(actor);
  const orgScope = assignedOrgIds.length > 0 ? assignedOrgIds : null;
  const assignedProjects =
    actor.role !== 'admin' && Array.isArray(actor.assignedProjectIds) && actor.assignedProjectIds.length > 0
      ? actor.assignedProjectIds
      : null;
  const onlyOwnUid =
    (actor.role === 'field_worker' || actor.role === 'team_member') && !orgScope && !assignedProjects
      ? actor.uid
      : undefined;

  const [projectsBundle, customForms] = await Promise.all([
    listProjectsBundle(includeTeam, orgScope, assignedProjects, tenantAdminUid).catch(() => ({
      projects: [],
      locations: [],
      teamMembers: [],
    })),
    listCustomFormsWithCounts(
      includeInactive,
      onlyOwnUid,
      orgScope,
      assignedProjects,
      tenantAdminUid
    ).catch(() => []),
  ]);

  const customFormSubmissions: Record<string, unknown[]> = {};
  await Promise.all(
    customForms.map(async (form) => {
      try {
        customFormSubmissions[form.id] = await listCustomFormSubmissions(
          form.id,
          onlyOwnUid
        );
      } catch {
        customFormSubmissions[form.id] = [];
      }
    })
  );

  return {
    exportedAt: new Date().toISOString(),
    exportedBy: actor.email,
    source: 'Cloud Run PostgreSQL API',
    beneficiaries: domainData.beneficiaries,
    land_records: domainData.landRecords || [],
    cra_activities: domainData.activities,
    trainings_meetings: domainData.trainings,
    health_nutrition: domainData.nutritionLogs,
    convergences: domainData.convergences,
    sprinklers: domainData.sprinklers,
    crop_demo_records: domainData.cropDemoRecords,
    water_budgets: domainData.waterBudgets,
    net_plans: domainData.netPlans,
    rainfall_logs: domainData.rainfallLogs,
    dugwell_logs: domainData.dugwellLogs,
    water_storage_structures: domainData.waterStorageStructures || [],
    swc_works: domainData.swcWorks || [],
    crop_cutting_logs: domainData.cropCuttingLogs,
    finance_grants: domainData.financeGrants || [],
    finance_budgets: domainData.financeBudgets || [],
    finance_expenses: domainData.financeExpenses || [],
    finance_masters: domainData.financeMasters || [],
    finance_beneficiary_accounts: domainData.financeBeneficiaryAccounts || [],
    finance_vendor_accounts: domainData.financeVendorAccounts || [],
    cost_categories: domainData.costCategories || [],
    cost_centres: domainData.costCentres || [],
    finance_work_orders: domainData.financeWorkOrders || [],
    finance_purchase_orders: domainData.financePurchaseOrders || [],
    inventory_godowns: domainData.inventoryGodowns || [],
    inventory_items: domainData.inventoryItems || [],
    inventory_stock_entries: domainData.inventoryStockEntries || [],
    inventory_transfers: domainData.inventoryTransfers || [],
    inventory_allocations: domainData.inventoryAllocations || [],
    kharif_crop_surveys: domainData.kharifCropSurveys || [],
    rabi_crop_surveys: domainData.rabiCropSurveys || [],
    zaid_crop_surveys: domainData.zaidCropSurveys || [],
    projects: projectsBundle.projects,
    projects_locations: projectsBundle.locations,
    projects_team: projectsBundle.teamMembers,
    temporary_forms: customForms,
    temporary_form_submissions: customFormSubmissions,
  };
}
