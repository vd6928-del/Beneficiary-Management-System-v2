/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Beneficiary,
  CustomForm,
  Form10NetPlanRecord,
  Form1CRAActivity,
  Form2TrainingMeeting,
  Form3HealthNutrition,
  Form4Convergence,
  Form5SprinklerActivity,
  Form8CropDemoRecord,
  Form9WaterBudgetRecord,
  Form11RainfallRecord,
  Form12DugwellRecord,
  Form13CropCuttingRecord,
  WaterStorageStructureRecord,
  SwcWorkRecord,
  KharifCropSurveyRecord,
  RabiCropSurveyRecord,
  ZaidCropSurveyRecord,
  LandRecord,
  LocationDirectoryEntry,
  OrganizationRecord,
  ProjectLocation,
  ProjectRecord,
  FinanceGrantRecord,
  FinanceMasterRecord,
  FinanceBudgetRecord,
  FinanceExpenseRecord,
  FinanceBeneficiaryAccountRecord,
  FinanceVendorAccountRecord,
  CostCategoryRecord,
  CostCentreRecord,
  FinanceWorkOrderRecord,
  FinancePurchaseOrderRecord,
  InventoryGodownRecord,
  InventoryItemRecord,
  InventoryStockEntryRecord,
  InventoryTransferRecord,
  InventoryAllocationRecord,
} from '../types';
import { getMeetingParticipants } from '../lib/trainingMeetingUtils';

export type CraSubFormKey =
  | 'crop_rotation_practices'
  | 'soil_health_card_reports'
  | 'mixed_intercropping'
  | 'organic_fertilizers_formulations';

export function resolveCraSubFormKey(activity: {
  formData?: unknown;
  activityName?: string;
}): CraSubFormKey {
  const fd = activity.formData as Record<string, unknown> | undefined;
  const rel = String(fd?.relatedFormKey ?? '').trim();
  if (
    rel === 'crop_rotation_practices' ||
    rel === 'soil_health_card_reports' ||
    rel === 'mixed_intercropping' ||
    rel === 'organic_fertilizers_formulations'
  ) {
    return rel;
  }
  const name = String(activity.activityName ?? '').trim();
  if (name === 'Soil Health Card Reports') return 'soil_health_card_reports';
  if (name === 'Mixed & Intercropping') return 'mixed_intercropping';
  if (name === 'Use of Organic Fertilizers & Organic Formulations') {
    return 'organic_fertilizers_formulations';
  }
  return 'crop_rotation_practices';
}

export function matchCraSubForm(
  activity: { formData?: unknown; activityName?: string },
  subKey: CraSubFormKey
): boolean {
  return resolveCraSubFormKey(activity) === subKey;
}

export interface GeoProjectFilters {
  organization: string;
  project: string;
  state: string;
  district: string;
  block: string;
  cluster: string;
  gramPanchayat: string;
  village: string;
}

export const EMPTY_GEO_PROJECT_FILTERS: GeoProjectFilters = {
  organization: 'ALL',
  project: 'ALL',
  state: 'ALL',
  district: 'ALL',
  block: 'ALL',
  cluster: 'ALL',
  gramPanchayat: 'ALL',
  village: 'ALL',
};

export interface AllDomainData {
  organizations?: OrganizationRecord[];
  beneficiaries: Beneficiary[];
  landRecords?: LandRecord[];
  activities: Form1CRAActivity[];
  trainings: Form2TrainingMeeting[];
  nutritionLogs: Form3HealthNutrition[];
  convergences: Form4Convergence[];
  sprinklers: Form5SprinklerActivity[];
  cropDemoRecords: Form8CropDemoRecord[];
  waterBudgets: Form9WaterBudgetRecord[];
  netPlans: Form10NetPlanRecord[];
  rainfallLogs: Form11RainfallRecord[];
  dugwellLogs: Form12DugwellRecord[];
  waterStorageStructures?: WaterStorageStructureRecord[];
  swcWorks?: SwcWorkRecord[];
  cropCuttingLogs: Form13CropCuttingRecord[];
  kharifCropSurveys?: KharifCropSurveyRecord[];
  rabiCropSurveys?: RabiCropSurveyRecord[];
  zaidCropSurveys?: ZaidCropSurveyRecord[];
  financeGrants?: FinanceGrantRecord[];
  financeMasters?: FinanceMasterRecord[];
  financeBudgets?: FinanceBudgetRecord[];
  financeExpenses?: FinanceExpenseRecord[];
  financeBeneficiaryAccounts?: FinanceBeneficiaryAccountRecord[];
  financeVendorAccounts?: FinanceVendorAccountRecord[];
  costCategories?: CostCategoryRecord[];
  costCentres?: CostCentreRecord[];
  financeWorkOrders?: FinanceWorkOrderRecord[];
  financePurchaseOrders?: FinancePurchaseOrderRecord[];
  inventoryGodowns?: InventoryGodownRecord[];
  inventoryItems?: InventoryItemRecord[];
  inventoryStockEntries?: InventoryStockEntryRecord[];
  inventoryTransfers?: InventoryTransferRecord[];
  inventoryAllocations?: InventoryAllocationRecord[];
  projects: ProjectRecord[];
  projectLocations: ProjectLocation[];
  locationDirectory?: LocationDirectoryEntry[];
  customForms: CustomForm[];
}

export type FormSelectionKey =
  | 'all'
  | 'beneficiaries'
  | 'landRecords'
  | 'activities'
  | 'cra:crop_rotation_practices'
  | 'cra:soil_health_card_reports'
  | 'cra:mixed_intercropping'
  | 'cra:organic_fertilizers_formulations'
  | 'trainings'
  | 'nutritionLogs'
  | 'convergences'
  | 'sprinklers'
  | 'cropDemoRecords'
  | 'waterBudgets'
  | 'netPlans'
  | 'rainfallLogs'
  | 'dugwellLogs'
  | 'waterStorageStructures'
  | 'swcWorks'
  | 'cropCuttingLogs'
  | 'kharifCropSurveys'
  | 'rabiCropSurveys'
  | 'zaidCropSurveys'
  | 'financeGrants'
  | 'financeMasters'
  | 'financeBudgets'
  | 'financeExpenses'
  | 'financeBeneficiaryAccounts'
  | 'financeVendorAccounts'
  | 'costCategories'
  | 'costCentres'
  | 'financeWorkOrders'
  | 'financePurchaseOrders'
  | 'inventoryGodowns'
  | 'inventoryItems'
  | 'inventoryStockEntries'
  | 'inventoryTransfers'
  | 'inventoryAllocations'
  | `custom:${string}`;

export interface FormSummaryItem {
  key: FormSelectionKey;
  tabId:
    | 'directory'
    | 'landRecords'
    | 'cra'
    | 'cra:crop_rotation_practices'
    | 'cra:soil_health_card_reports'
    | 'cra:mixed_intercropping'
    | 'cra:organic_fertilizers_formulations'
    | 'trainings'
    | 'nutrition'
    | 'convergence'
    | 'sprinkler'
    | 'cropDemo'
    | 'waterBudget'
    | 'netPlan'
    | 'rainfall'
    | 'dugwell'
    | 'waterStorageStructure'
    | 'swcWork'
    | 'cropCutting'
    | 'kharifCropSurvey'
    | 'rabiCropSurvey'
    | 'zaidCropSurvey'
    | 'financeGrants'
    | 'financeMasters'
    | 'financeBudgets'
    | 'financeExpenses'
    | 'financeBeneficiaryAccounts'
    | 'financeVendorAccounts'
    | 'financeCostCentres'
    | 'financeWorkOrders'
    | 'financePurchaseOrders'
    | 'inventoryGodowns'
    | 'inventoryCatalog'
    | 'inventoryTransfers'
    | 'inventoryAllocations'
    | 'tempForms';
  code: string;
  name: string;
  shortName: string;
  count: number;
  villagesCount: number;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricText: string;
}

export interface ProjectOption {
  value: string; // projectId or "name:<projectName>"
  label: string;
  organizationId?: string;
  stateName: string;
  districtName: string;
  villages: string[];
  matchNames: string[];
}

export interface OrganizationOption {
  id: string;
  name: string;
  code: string;
}

export interface FilterOptions {
  organizations: OrganizationOption[];
  projects: ProjectOption[];
  states: string[];
  districts: string[];
  blocks: string[];
  clusters: string[];
  gramPanchayats: string[];
  villages: string[];
}

const toNum = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v ?? '').trim());
  return Number.isFinite(n) ? n : 0;
};

const norm = (v: unknown): string => String(v ?? '').trim().toLowerCase();

export interface OrgMatchContext {
  selectedOrgId: string;
  selectedOrgNameNorm: string;
  projectById: Map<string, ProjectRecord>;
  projectByNameNorm: Map<string, ProjectRecord>;
}

export function createOrgMatchContext(
  selectedOrgId: string,
  organizations: OrganizationRecord[] = [],
  projects: ProjectRecord[] = []
): OrgMatchContext {
  const cleanOrgId = selectedOrgId && selectedOrgId !== 'ALL' ? selectedOrgId.trim() : 'ALL';
  const org = cleanOrgId !== 'ALL' ? organizations.find((o) => o.id === cleanOrgId) : null;
  const projectById = new Map<string, ProjectRecord>();
  const projectByNameNorm = new Map<string, ProjectRecord>();
  for (const p of projects) {
    projectById.set(p.id, p);
    if (p.name) projectByNameNorm.set(norm(p.name), p);
    if (p.code) projectByNameNorm.set(norm(p.code), p);
  }
  return {
    selectedOrgId: cleanOrgId,
    selectedOrgNameNorm: org ? norm(org.name) : '',
    projectById,
    projectByNameNorm,
  };
}

/**
 * Strictly determines whether a record belongs to the active organization workspace.
 * Guarantees zero cross-organization data bleed: records tagged to a different
 * organization (directly or via their parent project) or untagged records never
 * appear inside another organization's isolated view.
 */
export function recordMatchesOrganization(
  record: {
    organizationId?: string | null;
    organizationName?: string | null;
    projectId?: string | null;
    projectName?: string | null;
    nameOfProject?: string | null;
  },
  ctx: OrgMatchContext
): boolean {
  if (ctx.selectedOrgId === 'ALL') return true;

  const recOrgId = String(record.organizationId ?? '').trim();
  if (recOrgId) {
    return recOrgId === ctx.selectedOrgId;
  }

  const recProjId = String(record.projectId ?? '').trim();
  if (recProjId) {
    const parentProj = ctx.projectById.get(recProjId);
    if (parentProj?.organizationId) {
      return parentProj.organizationId === ctx.selectedOrgId;
    }
    return false;
  }

  const recOrgName = norm(record.organizationName);
  if (recOrgName && ctx.selectedOrgNameNorm) {
    return recOrgName === ctx.selectedOrgNameNorm;
  }

  const recProjName = norm(record.projectName || record.nameOfProject);
  if (recProjName) {
    const matchedProj = ctx.projectByNameNorm.get(recProjName);
    if (matchedProj?.organizationId) {
      return matchedProj.organizationId === ctx.selectedOrgId;
    }
  }

  return false;
}

export interface GeoMetaTuple {
  projectId?: string;
  projectNameNorm?: string;
  stateName: string;
  districtName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  village: string;
}

function buildVillageGeoMetaMap(
  data: AllDomainData,
  orgCtx: OrgMatchContext
): Map<string, Omit<GeoMetaTuple, 'projectId' | 'projectNameNorm' | 'village'>> {
  const map = new Map<
    string,
    {
      stateName: string;
      districtName: string;
      blockName: string;
      clusterName: string;
      gramPanchayat: string;
    }
  >();

  const mergeEntry = (
    villageRaw: unknown,
    patch: {
      stateName?: string;
      districtName?: string;
      blockName?: string;
      clusterName?: string;
      gramPanchayat?: string;
    }
  ) => {
    const vKey = norm(villageRaw);
    if (!vKey) return;
    const prev = map.get(vKey) || {
      stateName: '',
      districtName: '',
      blockName: '',
      clusterName: '',
      gramPanchayat: '',
    };
    map.set(vKey, {
      stateName: prev.stateName || (patch.stateName || '').trim(),
      districtName: prev.districtName || (patch.districtName || '').trim(),
      blockName: prev.blockName || (patch.blockName || '').trim(),
      clusterName: prev.clusterName || (patch.clusterName || '').trim(),
      gramPanchayat: prev.gramPanchayat || (patch.gramPanchayat || '').trim(),
    });
  };

  for (const loc of data.projectLocations) {
    const parent = orgCtx.projectById.get(loc.projectId);
    const cleanVillage = String(loc.village ?? '').trim();
    if (
      parent &&
      cleanVillage &&
      (orgCtx.selectedOrgId === 'ALL' || parent.organizationId === orgCtx.selectedOrgId)
    ) {
      mergeEntry(cleanVillage, {
        stateName: loc.stateName || parent.stateName,
        districtName: loc.districtName || parent.districtName,
        blockName: loc.block || parent.blockName,
        clusterName: loc.cluster || parent.clusterName,
        gramPanchayat: loc.gramPanchayat,
      });
    }
  }

  for (const dir of data.locationDirectory || []) {
    mergeEntry(dir.villageName, {
      stateName: dir.stateName,
      districtName: dir.districtName,
      blockName: dir.blockName,
      clusterName: dir.clusterName,
      gramPanchayat: dir.gramPanchayat,
    });
  }

  return map;
}

export function buildFilterOptions(
  data: AllDomainData,
  currentFilters: GeoProjectFilters
): FilterOptions {
  const orgList = (data.organizations || []).map((o) => ({
    id: o.id,
    name: o.name,
    code: o.code,
  }));
  const orgCtx = createOrgMatchContext(
    currentFilters.organization || 'ALL',
    data.organizations || [],
    data.projects
  );

  const scopedProjects =
    orgCtx.selectedOrgId === 'ALL'
      ? data.projects
      : data.projects.filter((p) => p.organizationId === orgCtx.selectedOrgId);

  const scopedProjectIds = new Set(scopedProjects.map((p) => p.id));
  const scopedLocations =
    orgCtx.selectedOrgId === 'ALL'
      ? data.projectLocations
      : data.projectLocations.filter((l) => scopedProjectIds.has(l.projectId));

  // Build project options from org-scoped projects + free-text nameOfProject
  const projectOptionsMap = new Map<string, ProjectOption>();
  const locationsByProject = new Map<string, string[]>();
  for (const loc of scopedLocations) {
    if (!locationsByProject.has(loc.projectId)) {
      locationsByProject.set(loc.projectId, []);
    }
    const cleanVillage = String(loc.village ?? '').trim();
    if (cleanVillage) {
      locationsByProject.get(loc.projectId)!.push(cleanVillage);
    }
  }

  for (const p of scopedProjects) {
    const pVillages = Array.from(new Set(locationsByProject.get(p.id) || []));
    projectOptionsMap.set(p.id, {
      value: p.id,
      label: p.code ? `${p.name} (${p.code})` : p.name,
      organizationId: p.organizationId || undefined,
      stateName: (p.stateName || '').trim(),
      districtName: (p.districtName || '').trim(),
      villages: pVillages,
      matchNames: [p.name, p.code].filter(Boolean).map(norm),
    });
  }

  const addTextProject = (
    projName?: string,
    st?: string,
    dist?: string,
    vil?: string,
    orgId?: string
  ) => {
    const clean = (projName || '').trim();
    if (!clean) return;
    const cleanNorm = norm(clean);
    for (const opt of projectOptionsMap.values()) {
      if (opt.matchNames.includes(cleanNorm)) {
        if (vil && !opt.villages.includes(vil)) opt.villages.push(vil);
        return;
      }
    }
    const key = `name:${cleanNorm}`;
    const existing = projectOptionsMap.get(key);
    if (existing) {
      if (vil && !existing.villages.includes(vil)) existing.villages.push(vil);
    } else {
      projectOptionsMap.set(key, {
        value: key,
        label: clean,
        organizationId: orgId,
        stateName: (st || '').trim(),
        districtName: (dist || '').trim(),
        villages: vil ? [vil] : [],
        matchNames: [cleanNorm],
      });
    }
  };

  for (const c of data.cropDemoRecords.filter((r) => recordMatchesOrganization(r, orgCtx))) {
    addTextProject(c.nameOfProject, c.stateName, c.districtName || c.dist, c.village, c.organizationId);
  }

  const projects = Array.from(projectOptionsMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label)
  );

  const selectedProjectOpt =
    currentFilters.project && currentFilters.project !== 'ALL'
      ? projectOptionsMap.get(currentFilters.project) || null
      : null;

  const villageMetaMap = buildVillageGeoMetaMap(data, orgCtx);

  type AnyGeoRec = {
    organizationId?: string;
    organizationName?: string;
    projectId?: string;
    projectName?: string;
    nameOfProject?: string;
    stateName?: string;
    districtName?: string;
    dist?: string;
    blockName?: string;
    block?: string;
    clusterName?: string;
    cluster?: string;
    gramPanchayat?: string;
    village?: string;
    villageName?: string;
  };

  const allOrgRecords: AnyGeoRec[] = [
    ...data.beneficiaries,
    ...(data.landRecords || []),
    ...data.activities,
    ...data.trainings,
    ...data.nutritionLogs,
    ...data.convergences,
    ...data.sprinklers,
    ...data.cropDemoRecords,
    ...data.waterBudgets,
    ...data.netPlans,
    ...data.rainfallLogs,
    ...data.dugwellLogs,
    ...(data.waterStorageStructures || []),
    ...(data.swcWorks || []),
    ...data.cropCuttingLogs,
    ...(data.kharifCropSurveys || []),
    ...(data.rabiCropSurveys || []),
    ...(data.zaidCropSurveys || []),
    ...(data.financeGrants || []),
    ...(data.financeMasters || []),
    ...(data.financeBudgets || []),
    ...(data.financeExpenses || []),
    ...(data.financeBeneficiaryAccounts || []),
    ...(data.financeVendorAccounts || []),
    ...(data.costCategories || []),
    ...(data.costCentres || []),
    ...(data.financeWorkOrders || []),
    ...(data.financePurchaseOrders || []),
    ...(data.inventoryGodowns || []),
    ...(data.inventoryItems || []),
    ...(data.inventoryStockEntries || []),
    ...(data.inventoryTransfers || []),
    ...(data.inventoryAllocations || []),
  ].filter((r) => recordMatchesOrganization(r, orgCtx));

  const tuples: GeoMetaTuple[] = [];

  if (orgCtx.selectedOrgId === 'ALL' && !selectedProjectOpt) {
    for (const dir of data.locationDirectory || []) {
      tuples.push({
        stateName: (dir.stateName || '').trim(),
        districtName: (dir.districtName || '').trim(),
        blockName: (dir.blockName || '').trim(),
        clusterName: (dir.clusterName || '').trim(),
        gramPanchayat: (dir.gramPanchayat || '').trim(),
        village: (dir.villageName || '').trim(),
      });
    }
    for (const org of data.organizations || []) {
      if (org.stateName || org.districtName) {
        tuples.push({
          stateName: (org.stateName || '').trim(),
          districtName: (org.districtName || '').trim(),
          blockName: '',
          clusterName: '',
          gramPanchayat: '',
          village: '',
        });
      }
    }
  } else if (orgCtx.selectedOrgId !== 'ALL' && !selectedProjectOpt) {
    const selectedOrg = (data.organizations || []).find((o) => o.id === orgCtx.selectedOrgId);
    if (selectedOrg && (selectedOrg.stateName || selectedOrg.districtName)) {
      tuples.push({
        stateName: (selectedOrg.stateName || '').trim(),
        districtName: (selectedOrg.districtName || '').trim(),
        blockName: '',
        clusterName: '',
        gramPanchayat: '',
        village: '',
      });
    }
  }

  for (const p of scopedProjects) {
    if (selectedProjectOpt && p.id !== selectedProjectOpt.value) continue;
    tuples.push({
      projectId: p.id,
      projectNameNorm: norm(p.name),
      stateName: (p.stateName || '').trim(),
      districtName: (p.districtName || '').trim(),
      blockName: (p.blockName || '').trim(),
      clusterName: (p.clusterName || '').trim(),
      gramPanchayat: '',
      village: '',
    });
  }

  for (const loc of scopedLocations) {
    const parent = orgCtx.projectById.get(loc.projectId);
    if (selectedProjectOpt && loc.projectId !== selectedProjectOpt.value) continue;
    tuples.push({
      projectId: loc.projectId,
      projectNameNorm: parent ? norm(parent.name) : undefined,
      stateName: (loc.stateName || parent?.stateName || '').trim(),
      districtName: (loc.districtName || parent?.districtName || '').trim(),
      blockName: (loc.block || parent?.blockName || '').trim(),
      clusterName: (loc.cluster || parent?.clusterName || '').trim(),
      gramPanchayat: (loc.gramPanchayat || '').trim(),
      village: (loc.village || '').trim(),
    });
  }

  for (const r of allOrgRecords) {
    const village = (r.village || r.villageName || '').trim();
    const mapped = village ? villageMetaMap.get(norm(village)) : undefined;
    const parentProj = r.projectId ? orgCtx.projectById.get(r.projectId) : undefined;
    const recProjId = String(r.projectId || '').trim();
    const recProjName = norm(r.projectName || r.nameOfProject);

    if (selectedProjectOpt) {
      if (recProjId) {
        if (recProjId !== selectedProjectOpt.value) continue;
      } else {
        const matchesProjName =
          recProjName.length > 0 && selectedProjectOpt.matchNames.includes(recProjName);
        const matchesProjVillage =
          selectedProjectOpt.villages.length > 0 &&
          selectedProjectOpt.villages.some((pv) => norm(pv) === norm(village));
        if (selectedProjectOpt.villages.length > 0) {
          if (!matchesProjName && !matchesProjVillage) continue;
        } else if (recProjName.length > 0) {
          if (!matchesProjName) continue;
        } else {
          continue;
        }
      }
    }

    tuples.push({
      projectId: recProjId || undefined,
      projectNameNorm: recProjName || undefined,
      stateName: (r.stateName || parentProj?.stateName || mapped?.stateName || '').trim(),
      districtName: (
        r.districtName ||
        r.dist ||
        parentProj?.districtName ||
        mapped?.districtName ||
        ''
      ).trim(),
      blockName: (r.blockName || r.block || parentProj?.blockName || mapped?.blockName || '').trim(),
      clusterName: (
        r.clusterName ||
        r.cluster ||
        parentProj?.clusterName ||
        mapped?.clusterName ||
        ''
      ).trim(),
      gramPanchayat: (r.gramPanchayat || mapped?.gramPanchayat || '').trim(),
      village,
    });
  }

  const collectSortedUnique = (items: GeoMetaTuple[], pick: (t: GeoMetaTuple) => string): string[] => {
    const byNorm = new Map<string, string>();
    for (const t of items) {
      const val = pick(t).trim();
      if (!val) continue;
      const key = val.toLowerCase();
      if (!byNorm.has(key)) byNorm.set(key, val);
    }
    return Array.from(byNorm.values()).sort((a, b) => a.localeCompare(b));
  };

  const matchLevel = (actual: string, filterVal: string | undefined): boolean => {
    if (!filterVal || filterVal === 'ALL') return true;
    return norm(actual) === norm(filterVal);
  };

  const states = collectSortedUnique(tuples, (t) => t.stateName);

  const afterState = tuples.filter((t) => matchLevel(t.stateName, currentFilters.state));
  const districts = collectSortedUnique(afterState, (t) => t.districtName);

  const afterDistrict = afterState.filter((t) =>
    matchLevel(t.districtName, currentFilters.district)
  );
  const blocks = collectSortedUnique(afterDistrict, (t) => t.blockName);

  const afterBlock = afterDistrict.filter((t) => matchLevel(t.blockName, currentFilters.block));
  const clusters = collectSortedUnique(afterBlock, (t) => t.clusterName);

  const afterCluster = afterBlock.filter((t) => matchLevel(t.clusterName, currentFilters.cluster));
  const gramPanchayats = collectSortedUnique(afterCluster, (t) => t.gramPanchayat);

  const afterGp = afterCluster.filter((t) =>
    matchLevel(t.gramPanchayat, currentFilters.gramPanchayat)
  );
  const villages = collectSortedUnique(afterGp, (t) => t.village);

  return {
    organizations: orgList,
    projects,
    states,
    districts,
    blocks,
    clusters,
    gramPanchayats,
    villages,
  };
}

function recordMatchesFilters(
  record: {
    organizationId?: string;
    organizationName?: string;
    projectId?: string;
    projectName?: string;
    stateName?: string;
    districtName?: string;
    dist?: string;
    blockName?: string;
    block?: string;
    clusterName?: string;
    cluster?: string;
    gramPanchayat?: string;
    village?: string;
    villageName?: string;
    nameOfProject?: string;
  },
  filters: GeoProjectFilters,
  orgCtx: OrgMatchContext,
  selectedProjectOpt: ProjectOption | null,
  villageToGeoMeta: Map<
    string,
    {
      stateName: string;
      districtName: string;
      blockName: string;
      clusterName: string;
      gramPanchayat: string;
    }
  >
): boolean {
  // 1. Strict Organization Isolation check first
  if (!recordMatchesOrganization(record, orgCtx)) {
    return false;
  }

  const village = (record.village || record.villageName || '').trim();
  const mappedGeo = village ? villageToGeoMeta.get(norm(village)) : undefined;
  const parentProj = record.projectId ? orgCtx.projectById.get(record.projectId) : undefined;
  const recState = (
    record.stateName ||
    parentProj?.stateName ||
    mappedGeo?.stateName ||
    ''
  ).trim();
  const recDistrict = (
    record.districtName ||
    record.dist ||
    parentProj?.districtName ||
    mappedGeo?.districtName ||
    ''
  ).trim();
  const recBlock = (
    record.blockName ||
    record.block ||
    parentProj?.blockName ||
    mappedGeo?.blockName ||
    ''
  ).trim();
  const recCluster = (
    record.clusterName ||
    record.cluster ||
    parentProj?.clusterName ||
    mappedGeo?.clusterName ||
    ''
  ).trim();
  const recGramPanchayat = (
    record.gramPanchayat ||
    mappedGeo?.gramPanchayat ||
    ''
  ).trim();

  if (filters.state && filters.state !== 'ALL' && norm(recState) !== norm(filters.state)) {
    return false;
  }
  if (filters.district && filters.district !== 'ALL' && norm(recDistrict) !== norm(filters.district)) {
    return false;
  }
  if (filters.block && filters.block !== 'ALL' && norm(recBlock) !== norm(filters.block)) {
    return false;
  }
  if (filters.cluster && filters.cluster !== 'ALL' && norm(recCluster) !== norm(filters.cluster)) {
    return false;
  }
  if (
    filters.gramPanchayat &&
    filters.gramPanchayat !== 'ALL' &&
    norm(recGramPanchayat) !== norm(filters.gramPanchayat)
  ) {
    return false;
  }
  if (filters.village && filters.village !== 'ALL' && norm(village) !== norm(filters.village)) {
    return false;
  }
  if (selectedProjectOpt) {
    const recProjId = String(record.projectId || '').trim();
    if (recProjId) {
      return recProjId === selectedProjectOpt.value;
    }
    const recProj = norm(record.projectName || record.nameOfProject);
    const matchesProjName = recProj.length > 0 && selectedProjectOpt.matchNames.includes(recProj);
    const matchesProjVillage =
      selectedProjectOpt.villages.length > 0 &&
      selectedProjectOpt.villages.some((pv) => norm(pv) === norm(village));
    if (selectedProjectOpt.villages.length > 0) {
      if (!matchesProjName && !matchesProjVillage) return false;
    } else if (recProj.length > 0) {
      if (!matchesProjName) return false;
    } else {
      if (
        norm(recState) !== norm(selectedProjectOpt.stateName) ||
        norm(recDistrict) !== norm(selectedProjectOpt.districtName)
      ) {
        return false;
      }
    }
  }
  return true;
}

export interface FilteredAnalyticsResult {
  filtered: {
    beneficiaries: Beneficiary[];
    landRecords: LandRecord[];
    activities: Form1CRAActivity[];
    trainings: Form2TrainingMeeting[];
    nutritionLogs: Form3HealthNutrition[];
    convergences: Form4Convergence[];
    sprinklers: Form5SprinklerActivity[];
    cropDemoRecords: Form8CropDemoRecord[];
    waterBudgets: Form9WaterBudgetRecord[];
    netPlans: Form10NetPlanRecord[];
    rainfallLogs: Form11RainfallRecord[];
    dugwellLogs: Form12DugwellRecord[];
    waterStorageStructures: WaterStorageStructureRecord[];
    swcWorks: SwcWorkRecord[];
    cropCuttingLogs: Form13CropCuttingRecord[];
    kharifCropSurveys: KharifCropSurveyRecord[];
    rabiCropSurveys: RabiCropSurveyRecord[];
    zaidCropSurveys: ZaidCropSurveyRecord[];
    financeGrants: FinanceGrantRecord[];
    financeMasters: FinanceMasterRecord[];
    financeBudgets: FinanceBudgetRecord[];
    financeExpenses: FinanceExpenseRecord[];
    financeBeneficiaryAccounts: FinanceBeneficiaryAccountRecord[];
    financeVendorAccounts: FinanceVendorAccountRecord[];
    costCategories: CostCategoryRecord[];
    costCentres: CostCentreRecord[];
    financeWorkOrders: FinanceWorkOrderRecord[];
    financePurchaseOrders: FinancePurchaseOrderRecord[];
    inventoryGodowns: InventoryGodownRecord[];
    inventoryItems: InventoryItemRecord[];
    inventoryStockEntries: InventoryStockEntryRecord[];
    inventoryTransfers: InventoryTransferRecord[];
    inventoryAllocations: InventoryAllocationRecord[];
    customForms: CustomForm[];
  };
  totals: {
    predefinedFormCount: number;
    temporaryFormCount: number;
    totalFormsConfigured: number;
    formsWithEntriesCount: number;
    totalBeneficiaries: number;
    totalFormEntries: number;
    totalAllRecordsIncludingCatalog: number;
    uniqueFarmsCount: number;
    activeVillagesCount: number;
    activeVillagesList: string[];

    // Land & Farm Area Calculations (Ha)
    cropDemoTotalAreaHa: number;
    cropDemoCultivableAreaHa: number;
    cropDemoDemoAreaHa: number;
    netPlanTotalAreaHa: number;
    netPlanIrrigatedHa: number;
    netPlanUnirrigatedHa: number;
    netPlanWastelandHa: number;
    combinedFarmAreaHa: number;
    sprinklerAreaHa: number;
    convergencePlannedHa: number;
    convergenceCoveredHa: number;
    nutritionAreaHa: number;
    totalTreatedInterventionAreaHa: number;

    // Financial & Production Calculations
    convergenceEstimatedAmount: number;
    convergenceActualExpenses: number;
    sprinklerContributionAmount: number;
    totalProgramFunding: number;
    cropDemoTotalExpenses: number;
    cropDemoSellValue: number;
    cropDemoNetProfit: number;
    cropDemoProductionKg: number;

    // Water & Soil Conservation Calculations
    waterBudgetAvailableCrL: number;
    waterBudgetCropNeedCrL: number;
    waterBudgetNetBalanceCrL: number;
    waterBudgetSafeCount: number;
    waterBudgetUnsafeCount: number;
    netPlanTotalEarthworkCum: number;
    netPlanProposedPlants: number;
    netPlanPlannedWorksCount: number;

    // Participation & Capacity Building Calculations
    craUnit1Total: number;
    trainingParticipantsCount: number;
    directBeneficiariesCount: number;
    indirectBeneficiariesCount: number;
  };
  formSummaries: FormSummaryItem[];
}

export function computeFilteredAnalytics(
  data: AllDomainData,
  filters: GeoProjectFilters
): FilteredAnalyticsResult {
  const orgCtx = createOrgMatchContext(
    filters.organization || 'ALL',
    data.organizations || [],
    data.projects
  );

  const options = buildFilterOptions(data, {
    ...EMPTY_GEO_PROJECT_FILTERS,
    organization: filters.organization || 'ALL',
  });

  const selectedProjectOpt =
    filters.project !== 'ALL'
      ? options.projects.find((p) => p.value === filters.project) || null
      : null;

  const villageToGeoMeta = buildVillageGeoMetaMap(data, orgCtx);

  const filterList = <
    T extends {
      organizationId?: string;
      organizationName?: string;
      projectId?: string;
      projectName?: string;
      stateName?: string;
      districtName?: string;
      dist?: string;
      blockName?: string;
      block?: string;
      clusterName?: string;
      cluster?: string;
      gramPanchayat?: string;
      village?: string;
      villageName?: string;
      nameOfProject?: string;
    }
  >(
    list: T[]
  ): T[] =>
    list.filter((item) =>
      recordMatchesFilters(item, filters, orgCtx, selectedProjectOpt, villageToGeoMeta)
    );

  const beneficiaries = filterList(data.beneficiaries);
  const landRecords = filterList(data.landRecords || []);
  const activities = filterList(data.activities);
  const trainings = filterList(data.trainings);
  const nutritionLogs = filterList(data.nutritionLogs);
  const convergences = filterList(data.convergences);
  const sprinklers = filterList(data.sprinklers);
  const cropDemoRecords = filterList(data.cropDemoRecords);
  const waterBudgets = filterList(data.waterBudgets);
  const netPlans = filterList(data.netPlans);
  const rainfallLogs = filterList(data.rainfallLogs);
  const dugwellLogs = filterList(data.dugwellLogs);
  const waterStorageStructures = filterList(data.waterStorageStructures || []);
  const swcWorks = filterList(data.swcWorks || []);
  const cropCuttingLogs = filterList(data.cropCuttingLogs);
  const kharifCropSurveys = filterList(data.kharifCropSurveys || []);
  const rabiCropSurveys = filterList(data.rabiCropSurveys || []);
  const zaidCropSurveys = filterList(data.zaidCropSurveys || []);
  const financeGrants = filterList(data.financeGrants || []);
  const financeMasters = filterList(data.financeMasters || []);
  const financeBudgets = filterList(data.financeBudgets || []);
  const financeExpenses = filterList(data.financeExpenses || []);
  const financeBeneficiaryAccounts = filterList(data.financeBeneficiaryAccounts || []);
  const financeVendorAccounts = filterList(data.financeVendorAccounts || []);
  const costCategories = filterList(data.costCategories || []);
  const costCentres = filterList(data.costCentres || []);
  const financeWorkOrders = filterList(data.financeWorkOrders || []);
  const financePurchaseOrders = filterList(data.financePurchaseOrders || []);
  const inventoryGodowns = filterList(data.inventoryGodowns || []);
  const inventoryItems = filterList(data.inventoryItems || []);
  const inventoryStockEntries = filterList(data.inventoryStockEntries || []);
  const inventoryTransfers = filterList(data.inventoryTransfers || []);
  const inventoryAllocations = filterList(data.inventoryAllocations || []);

  const customForms = data.customForms.filter((cf) => {
    if (!recordMatchesOrganization(cf, orgCtx)) return false;
    if (!selectedProjectOpt) return true;
    if (!cf.projectId) return false;
    return cf.projectId === selectedProjectOpt.value;
  });

  // Unique Farms / Farmers deduplication across Master Catalog + Farmer-level forms
  const uniqueFarmKeys = new Set<string>();
  const registerFarm = (id?: string, name?: string, village?: string) => {
    const cleanId = norm(id);
    if (cleanId && cleanId.length >= 2) {
      uniqueFarmKeys.add(`id:${cleanId}`);
      return;
    }
    const cleanName = norm(name);
    if (cleanName) {
      uniqueFarmKeys.add(`nm:${cleanName}|${norm(village)}`);
    }
  };

  beneficiaries.forEach((b) => registerFarm(b.uniqueId || b.samagraId, b.name, b.village));
  landRecords.forEach((l) => registerFarm(l.uniqueId || l.khasraNumber, l.farmerName, l.village));
  activities.forEach((a) => registerFarm(a.uniqueId, a.nameOfFarmer, a.village));
  trainings.forEach((t) => {
    const participants = getMeetingParticipants(t);
    participants.forEach((p) => registerFarm(p.uniqueId, p.nameOfParticipant, p.village || t.village));
  });
  nutritionLogs.forEach((n) => registerFarm(n.uniqueId, n.nameOfFarmer, n.village));
  convergences.forEach((c) => registerFarm(c.samagraId, c.nameOfBeneficiary, c.village));
  sprinklers.forEach((s) => registerFarm(s.uniqueId, s.nameOfFarmer, s.village));
  cropDemoRecords.forEach((c) => registerFarm(c.farmerIdSamagra, c.nameOfFarmer, c.village));
  netPlans.forEach((n) => registerFarm(n.uniqueId || n.khasraNo, n.farmerName, n.village));
  cropCuttingLogs.forEach((cc) => {
    const rows = cc.cropCuttingData?.rows || [];
    rows.forEach((row) => registerFarm(undefined, row.farmerName, cc.village));
  });
  kharifCropSurveys.forEach((ks) => registerFarm(ks.uniqueId, ks.farmerName, ks.village));
  rabiCropSurveys.forEach((rs) => registerFarm(rs.uniqueId, rs.farmerName, rs.village));
  zaidCropSurveys.forEach((zs) => registerFarm(zs.uniqueId, zs.farmerName, zs.village));

  // Villages covered
  const villagesCovered = new Set<string>();
  const countVillages = (list: Array<{ village?: string }>) => {
    const set = new Set<string>();
    list.forEach((r) => {
      const v = (r.village || '').trim();
      if (v) {
        set.add(v);
        villagesCovered.add(v);
      }
    });
    return set.size;
  };

  const benVillages = countVillages(beneficiaries);
  const lrVillages = countVillages(landRecords);
  const actVillages = countVillages(activities);
  const trnVillages = countVillages(trainings);
  const nutVillages = countVillages(nutritionLogs);
  const convVillages = countVillages(convergences);
  const sprVillages = countVillages(sprinklers);
  const cropVillages = countVillages(cropDemoRecords);
  const wbVillages = countVillages(waterBudgets);
  const npVillages = countVillages(netPlans);
  const rfVillages = countVillages(rainfallLogs);
  const dwVillages = countVillages(dugwellLogs);
  const whsVillages = countVillages(waterStorageStructures);
  const swcVillages = countVillages(swcWorks);
  const ccVillages = countVillages(cropCuttingLogs);
  const ksVillages = countVillages(kharifCropSurveys);
  const rsVillages = countVillages(rabiCropSurveys);
  const zsVillages = countVillages(zaidCropSurveys);
  const fgVillages = countVillages(financeGrants);
  const fmVillages = countVillages(financeMasters);
  const fbVillages = countVillages(financeBudgets);
  const feVillages = countVillages(financeExpenses);
  const fbaVillages = countVillages(financeBeneficiaryAccounts);
  const fvaVillages = countVillages(financeVendorAccounts);
  const ccCatVillages = countVillages(costCategories);
  const ccCtrVillages = countVillages(costCentres);
  const fwoVillages = countVillages(financeWorkOrders);
  const fpoVillages = countVillages(financePurchaseOrders);
  const igVillages = countVillages(inventoryGodowns);
  const iiVillages = countVillages(inventoryItems);
  const isVillages = countVillages(inventoryStockEntries);
  const itVillages = countVillages(inventoryTransfers);
  const iaVillages = countVillages(inventoryAllocations);

  // Land & Farm Area Calculations
  const cropDemoTotalAreaHa = cropDemoRecords.reduce((s, r) => s + toNum(r.totalAreaHa), 0);
  const cropDemoCultivableAreaHa = cropDemoRecords.reduce((s, r) => s + toNum(r.cultivableLandHa), 0);
  const cropDemoDemoAreaHa = cropDemoRecords.reduce((s, r) => s + toNum(r.demoAreaHa), 0);
  const netPlanTotalAreaHa = netPlans.reduce((s, r) => s + toNum(r.totalAreaHa), 0);
  const netPlanIrrigatedHa = netPlans.reduce((s, r) => s + toNum(r.irrigatedLandHa), 0);
  const netPlanUnirrigatedHa = netPlans.reduce((s, r) => s + toNum(r.unirrigatedLandHa), 0);
  const netPlanWastelandHa = netPlans.reduce((s, r) => s + toNum(r.wastelandHa), 0);
  const combinedFarmAreaHa = cropDemoTotalAreaHa + netPlanTotalAreaHa;
  const sprinklerAreaHa = sprinklers.reduce((s, r) => s + toNum(r.areaCoveredHac), 0);
  const convergencePlannedHa = convergences.reduce((s, r) => s + toNum(r.areaPlannedHa), 0);
  const convergenceCoveredHa = convergences.reduce((s, r) => s + toNum(r.areaCoveredHa), 0);
  const nutritionAreaHa = nutritionLogs.reduce((s, r) => s + toNum(r.areaHa), 0);
  const totalTreatedInterventionAreaHa =
    sprinklerAreaHa +
    (convergenceCoveredHa > 0 ? convergenceCoveredHa : convergencePlannedHa) +
    nutritionAreaHa +
    cropDemoDemoAreaHa;

  // Financial & Production Calculations
  const convergenceEstimatedAmount = convergences.reduce((s, r) => s + toNum(r.estimatedAmount), 0);
  const convergenceActualExpenses = convergences.reduce((s, r) => s + toNum(r.actualExpenses), 0);
  const sprinklerContributionAmount = sprinklers.reduce((s, r) => s + toNum(r.contributionAmount), 0);
  const totalProgramFunding = convergenceEstimatedAmount + sprinklerContributionAmount;
  const cropDemoTotalExpenses = cropDemoRecords.reduce((s, r) => s + toNum(r.totalExp), 0);
  const cropDemoSellValue = cropDemoRecords.reduce((s, r) => s + toNum(r.sellValue), 0);
  const cropDemoNetProfit = cropDemoRecords.reduce((s, r) => s + toNum(r.netProfit), 0);
  const cropDemoProductionKg = cropDemoRecords.reduce((s, r) => s + toNum(r.totalProductionKg), 0);

  // Water & Conservation Calculations
  const waterBudgetAvailableCrL = waterBudgets.reduce((s, r) => s + toNum(r.totalAvailableWater), 0);
  const waterBudgetCropNeedCrL = waterBudgets.reduce(
    (s, r) => s + toNum(r.kharifTotalWater) + toNum(r.rabiSummerTotalWater),
    0
  );
  const waterBudgetNetBalanceCrL = waterBudgets.reduce((s, r) => s + toNum(r.finalWaterBalance), 0);
  const waterBudgetSafeCount = waterBudgets.filter((r) => r.status === 'Safe').length;
  const waterBudgetUnsafeCount = waterBudgets.filter((r) => r.status === 'Unsafe').length;

  let netPlanTotalEarthworkCum = 0;
  let netPlanProposedPlants = 0;
  let netPlanPlannedWorksCount = 0;
  netPlans.forEach((np) => {
    const d = np.netPlanData;
    if (!d) return;
    if (Array.isArray(d.nalaWorks)) {
      d.nalaWorks.forEach((nw) => {
        netPlanTotalEarthworkCum += toNum(nw.totalEarthworkCum);
        if (String(nw.treatmentType ?? '').trim() || String(nw.totalEarthworkCum ?? '').trim()) {
          netPlanPlannedWorksCount++;
        }
      });
    }
    if (Array.isArray(d.wastelandWorks)) {
      d.wastelandWorks.forEach((ww) => {
        netPlanProposedPlants += Math.max(0, Math.round(toNum(ww.plantCount)));
        if (String(ww.treatment ?? '').trim() || String(ww.plantCount ?? '').trim()) {
          netPlanPlannedWorksCount++;
        }
      });
    }
    if (Array.isArray(d.cultivableWorks)) {
      d.cultivableWorks.forEach((cw) => {
        if (String(cw.treatmentType ?? '').trim() || String(cw.bundNo ?? '').trim()) {
          netPlanPlannedWorksCount++;
        }
      });
    }
  });

  // Participation & Capacity Building
  const craUnit1Total = activities.reduce((s, r) => s + toNum(r.unit1Value), 0);
  const trainingParticipantsCount = trainings.reduce(
    (sum, t) => sum + getMeetingParticipants(t).length,
    0
  );

  let directBeneficiariesCount = 0;
  let indirectBeneficiariesCount = 0;
  const tallyType = (list: Array<{ beneficiaryType?: string }>) => {
    list.forEach((r) => {
      if (r.beneficiaryType === 'Direct') directBeneficiariesCount++;
      else if (r.beneficiaryType === 'Indirect') indirectBeneficiariesCount++;
    });
  };
  tallyType(activities);
  trainings.forEach((t) => {
    const participants = getMeetingParticipants(t);
    if (participants.length > 0) {
      participants.forEach((p) => {
        const bType = p.beneficiaryType || t.beneficiaryType;
        if (bType === 'Direct') directBeneficiariesCount++;
        else if (bType === 'Indirect') indirectBeneficiariesCount++;
      });
    } else if (t.beneficiaryType === 'Direct') {
      directBeneficiariesCount++;
    } else if (t.beneficiaryType === 'Indirect') {
      indirectBeneficiariesCount++;
    }
  });
  tallyType(nutritionLogs);
  tallyType(convergences);
  tallyType(sprinklers);
  tallyType(cropDemoRecords);

  const totalFormEntries =
    landRecords.length +
    activities.length +
    trainings.length +
    nutritionLogs.length +
    convergences.length +
    sprinklers.length +
    cropDemoRecords.length +
    waterBudgets.length +
    netPlans.length +
    rainfallLogs.length +
    dugwellLogs.length +
    waterStorageStructures.length +
    swcWorks.length +
    cropCuttingLogs.length +
    kharifCropSurveys.length +
    rabiCropSurveys.length +
    zaidCropSurveys.length +
    financeGrants.length +
    financeMasters.length +
    financeBudgets.length +
    financeExpenses.length +
    financeBeneficiaryAccounts.length +
    financeVendorAccounts.length +
    costCategories.length +
    costCentres.length +
    financeWorkOrders.length +
    financePurchaseOrders.length +
    inventoryGodowns.length +
    inventoryItems.length +
    inventoryStockEntries.length +
    inventoryTransfers.length +
    inventoryAllocations.length;

  const formCounts = [
    landRecords.length,
    activities.length,
    trainings.length,
    nutritionLogs.length,
    convergences.length,
    sprinklers.length,
    cropDemoRecords.length,
    waterBudgets.length,
    netPlans.length,
    rainfallLogs.length,
    dugwellLogs.length,
    waterStorageStructures.length,
    swcWorks.length,
    cropCuttingLogs.length,
    kharifCropSurveys.length,
    rabiCropSurveys.length,
    zaidCropSurveys.length,
    financeGrants.length,
    financeMasters.length,
    financeBudgets.length,
    financeExpenses.length,
    financeBeneficiaryAccounts.length,
    financeVendorAccounts.length,
    costCategories.length,
    costCentres.length,
    financeWorkOrders.length,
    financePurchaseOrders.length,
    inventoryGodowns.length,
    inventoryItems.length,
    inventoryStockEntries.length,
    inventoryTransfers.length,
    inventoryAllocations.length,
  ];
  const formsWithEntriesCount = formCounts.filter((c) => c > 0).length;

  const fmtHa = (n: number) => `${n.toFixed(2)} Ha`;
  const fmtRs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
  const landCultivableHa = landRecords.reduce((s, r) => s + toNum(r.cultivableAreaHa), 0);
  const landTotalHoldingHa = landRecords.reduce((s, r) => s + toNum(r.totalLandHoldingHa), 0);

  const formSummaries: FormSummaryItem[] = [
    {
      key: 'beneficiaries',
      tabId: 'directory',
      code: 'Master',
      name: 'Beneficiary Register',
      shortName: 'Beneficiary Register',
      count: beneficiaries.length,
      villagesCount: benVillages,
      primaryMetricLabel: 'Gender Split',
      primaryMetricValue: `${beneficiaries.filter((b) => b.gender === 'Male').length}M / ${
        beneficiaries.filter((b) => b.gender === 'Female').length
      }F`,
      secondaryMetricText: `${beneficiaries.filter((b) => b.headOfHH === 'Yes').length} Household Heads`,
    },
    {
      key: 'landRecords',
      tabId: 'landRecords',
      code: 'Baseline',
      name: 'Land Records Detail',
      shortName: 'Land Records Detail',
      count: landRecords.length,
      villagesCount: lrVillages,
      primaryMetricLabel: 'Cultivable Area',
      primaryMetricValue: fmtHa(landCultivableHa),
      secondaryMetricText: `${fmtHa(landTotalHoldingHa)} total holding · ${landRecords.reduce((s, r) => s + toNum(r.existingTreesCount), 0)} trees`,
    },
    {
      key: 'activities',
      tabId: 'cra',
      code: 'CRA',
      name: 'Climate-Resilient Agriculture (CRA)',
      shortName: 'CRA Forms',
      count: activities.length,
      villagesCount: actVillages,
      primaryMetricLabel: 'Unit-1 Total',
      primaryMetricValue: craUnit1Total.toFixed(2),
      secondaryMetricText: `${activities.filter((a) => a.beneficiaryType === 'Direct').length} Direct beneficiaries`,
    },
    (() => {
      const cropRotationActs = activities.filter((a) =>
        matchCraSubForm(a, 'crop_rotation_practices')
      );
      const totalArea = cropRotationActs.reduce((sum, a) => {
        const fd = a.formData as Record<string, unknown> | undefined;
        return sum + (toNum(fd?.areaUnderCropRotationHa) || toNum(a.unit1Value));
      }, 0);
      return {
        key: 'cra:crop_rotation_practices' as FormSelectionKey,
        tabId: 'cra:crop_rotation_practices' as const,
        code: 'CRA',
        name: 'Crop Rotation Practices',
        shortName: 'Crop Rotation',
        count: cropRotationActs.length,
        villagesCount: countVillages(cropRotationActs),
        primaryMetricLabel: 'Rotation Area',
        primaryMetricValue: fmtHa(totalArea),
        secondaryMetricText: `${new Set(cropRotationActs.map((a) => a.season).filter(Boolean)).size} Seasons tracked`,
      };
    })(),
    (() => {
      const shcActs = activities.filter((a) =>
        matchCraSubForm(a, 'soil_health_card_reports')
      );
      const completed = shcActs.filter((a) => {
        const fd = a.formData as Record<string, unknown> | undefined;
        const st = String(fd?.testingStatus ?? '').toLowerCase();
        return st.includes('report') || st.includes('issued') || st.includes('received') || st.includes('completed');
      }).length;
      const totalRakba = shcActs.reduce((sum, a) => {
        const fd = a.formData as Record<string, unknown> | undefined;
        return sum + (toNum(fd?.totalRakbaHa) || toNum(a.unit1Value));
      }, 0);
      return {
        key: 'cra:soil_health_card_reports' as FormSelectionKey,
        tabId: 'cra:soil_health_card_reports' as const,
        code: 'CRA',
        name: 'Soil Health Card Reports',
        shortName: 'Soil Health Card',
        count: shcActs.length,
        villagesCount: countVillages(shcActs),
        primaryMetricLabel: 'Total Rakba',
        primaryMetricValue: fmtHa(totalRakba),
        secondaryMetricText: `${completed} Reports received/issued`,
      };
    })(),
    (() => {
      const mixedActs = activities.filter((a) =>
        matchCraSubForm(a, 'mixed_intercropping')
      );
      const totalArea = mixedActs.reduce((sum, a) => {
        const fd = a.formData as Record<string, unknown> | undefined;
        return sum + (toNum(fd?.areaUnderMixedCroppingHa) || toNum(a.unit1Value));
      }, 0);
      return {
        key: 'cra:mixed_intercropping' as FormSelectionKey,
        tabId: 'cra:mixed_intercropping' as const,
        code: 'CRA',
        name: 'Mixed & Intercropping',
        shortName: 'Mixed & Intercropping',
        count: mixedActs.length,
        villagesCount: countVillages(mixedActs),
        primaryMetricLabel: 'Covered Area',
        primaryMetricValue: fmtHa(totalArea),
        secondaryMetricText: `${new Set(mixedActs.map((a) => String((a.formData as Record<string, unknown> | undefined)?.primaryCrop || '')).filter(Boolean)).size} Primary crops`,
      };
    })(),
    (() => {
      const organicActs = activities.filter((a) =>
        matchCraSubForm(a, 'organic_fertilizers_formulations')
      );
      const fertCount = organicActs.filter((a) => {
        const fd = a.formData as Record<string, unknown> | undefined;
        return Array.isArray(fd?.organicFertilizers) && fd.organicFertilizers.length > 0;
      }).length;
      const formCount = organicActs.filter((a) => {
        const fd = a.formData as Record<string, unknown> | undefined;
        return Array.isArray(fd?.organicFormulations) && fd.organicFormulations.length > 0;
      }).length;
      const totalCoveredHa = organicActs.reduce((sum, a) => {
        const fd = a.formData as Record<string, unknown> | undefined;
        const maxArea = Math.max(
          toNum(fd?.fertilizerTotalCoveredAreaHa),
          toNum(fd?.formulationTotalCoveredAreaHa),
          toNum(a.unit1Value)
        );
        return sum + maxArea;
      }, 0);
      return {
        key: 'cra:organic_fertilizers_formulations' as FormSelectionKey,
        tabId: 'cra:organic_fertilizers_formulations' as const,
        code: 'CRA',
        name: 'Use of Organic Fertilizers & Organic Formulations',
        shortName: 'Organic Fertilizers & Formulations',
        count: organicActs.length,
        villagesCount: countVillages(organicActs),
        primaryMetricLabel: 'Covered Area',
        primaryMetricValue: fmtHa(totalCoveredHa),
        secondaryMetricText: `${fertCount} Fertilizers · ${formCount} Formulations`,
      };
    })(),
    {
      key: 'trainings',
      tabId: 'trainings',
      code: 'Form 2',
      name: 'Trainings & Meetings',
      shortName: 'Trainings',
      count: trainings.length,
      villagesCount: trnVillages,
      primaryMetricLabel: 'Participants',
      primaryMetricValue: String(trainingParticipantsCount),
      secondaryMetricText: `${new Set(trainings.map((t) => t.theme).filter(Boolean)).size} Themes covered`,
    },
    {
      key: 'nutritionLogs',
      tabId: 'nutrition',
      code: 'Form 3',
      name: 'Health & Nutrition',
      shortName: 'Health & Nutrition',
      count: nutritionLogs.length,
      villagesCount: nutVillages,
      primaryMetricLabel: 'Area Covered',
      primaryMetricValue: fmtHa(nutritionAreaHa),
      secondaryMetricText: `${nutritionLogs.filter((n) => n.gender === 'Female').length} Women farmers`,
    },
    {
      key: 'convergences',
      tabId: 'convergence',
      code: 'Form 4',
      name: 'Convergence Projects',
      shortName: 'Convergence',
      count: convergences.length,
      villagesCount: convVillages,
      primaryMetricLabel: 'Est. Fund',
      primaryMetricValue: fmtRs(convergenceEstimatedAmount),
      secondaryMetricText: `${fmtHa(convergencePlannedHa)} planned · ${
        convergences.filter((c) => c.workStatus === 'Completed').length
      } completed`,
    },
    {
      key: 'sprinklers',
      tabId: 'sprinkler',
      code: 'Form 5',
      name: 'Beneficiary Cash Contribution Register',
      shortName: 'Beneficiary Cash Contribution Register',
      count: sprinklers.length,
      villagesCount: sprVillages,
      primaryMetricLabel: 'Irrigated Area',
      primaryMetricValue: fmtHa(sprinklerAreaHa),
      secondaryMetricText: `Farmer share: ${fmtRs(sprinklerContributionAmount)}`,
    },
    {
      key: 'cropDemoRecords',
      tabId: 'cropDemo',
      code: 'Form 8',
      name: 'Crop Demo & Progress Sheet',
      shortName: 'Crop Demo Sheet',
      count: cropDemoRecords.length,
      villagesCount: cropVillages,
      primaryMetricLabel: 'Net Profit',
      primaryMetricValue: fmtRs(cropDemoNetProfit),
      secondaryMetricText: `${fmtHa(cropDemoTotalAreaHa)} total · ${cropDemoProductionKg.toFixed(0)} kg yield`,
    },
    {
      key: 'waterBudgets',
      tabId: 'waterBudget',
      code: 'Form 9',
      name: 'पानी का बजट (Water Budget)',
      shortName: 'Water Budget',
      count: waterBudgets.length,
      villagesCount: wbVillages,
      primaryMetricLabel: 'Net Water Balance',
      primaryMetricValue: `${waterBudgetNetBalanceCrL.toFixed(2)} Cr.L`,
      secondaryMetricText: `${waterBudgetSafeCount} Safe · ${waterBudgetUnsafeCount} Unsafe`,
    },
    {
      key: 'netPlans',
      tabId: 'netPlan',
      code: 'Form 10',
      name: 'भूमि नियोजन पत्रिका (Net Plan)',
      shortName: 'Net Planning',
      count: netPlans.length,
      villagesCount: npVillages,
      primaryMetricLabel: 'Planned Area',
      primaryMetricValue: fmtHa(netPlanTotalAreaHa),
      secondaryMetricText: `${netPlanTotalEarthworkCum.toFixed(1)} m³ earthwork · ${netPlanProposedPlants} plants`,
    },
    {
      key: 'rainfallLogs',
      tabId: 'rainfall',
      code: 'Form 11',
      name: 'Daily Rainfall Measurement Log',
      shortName: 'Daily Rainfall',
      count: rainfallLogs.length,
      villagesCount: rfVillages,
      primaryMetricLabel: 'Total Rain Logged',
      primaryMetricValue: `${rainfallLogs
        .reduce((s, r) => s + toNum(r.totalMonthlyRainfallMm), 0)
        .toFixed(1)} mm`,
      secondaryMetricText: `${rainfallLogs.reduce(
        (s, r) => s + toNum(r.totalRainyDays),
        0
      )} Rainy days (>=2.5mm)`,
    },
    {
      key: 'dugwellLogs',
      tabId: 'dugwell',
      code: 'Form 12',
      name: 'Dugwell Groundwater Monitoring',
      shortName: 'Dugwell Water Level',
      count: dugwellLogs.length,
      villagesCount: dwVillages,
      primaryMetricLabel: 'Readings Logged',
      primaryMetricValue: String(
        dugwellLogs.reduce((s, r) => s + toNum(r.totalMeasurementsLogged), 0)
      ),
      secondaryMetricText: `${dugwellLogs.reduce(
        (s, r) => s + toNum(r.totalObservationWells),
        0
      )} wells · ${dugwellLogs.reduce(
        (s, r) => s + toNum(r.totalDrySiltedWells),
        0
      )} dry/silted`,
    },
    {
      key: 'waterStorageStructures',
      tabId: 'waterStorageStructure',
      code: 'WHS',
      name: 'Water Storage Structure (WHS) Details',
      shortName: 'WHS Details',
      count: waterStorageStructures.length,
      villagesCount: whsVillages,
      primaryMetricLabel: 'Storage (TCM)',
      primaryMetricValue: waterStorageStructures
        .reduce((s, r) => s + toNum(r.storageCapacityTcm), 0)
        .toFixed(3),
      secondaryMetricText: (() => {
        const vol = waterStorageStructures.reduce((s, r) => s + toNum(r.volumeM3), 0);
        const completed = waterStorageStructures.filter(
          (r) => String(r.workStatus || '').toLowerCase() === 'completed'
        ).length;
        return `${vol.toFixed(2)} m³ · ${(vol / 10000).toFixed(4)} ha-m · ${completed} completed`;
      })(),
    },
    {
      key: 'swcWorks',
      tabId: 'swcWork',
      code: 'SWC',
      name: 'Soil & Water Conservation (SWC) Works',
      shortName: 'SWC Works',
      count: swcWorks.length,
      villagesCount: swcVillages,
      primaryMetricLabel: 'Area Treated (ha)',
      primaryMetricValue: swcWorks
        .reduce((s, r) => s + toNum(r.areaTreatedHa), 0)
        .toFixed(2),
      secondaryMetricText: (() => {
        const ew = swcWorks.reduce((s, r) => s + toNum(r.earthworkCum), 0);
        const saplings = swcWorks.reduce((s, r) => s + toNum(r.saplingsSlipsCount), 0);
        const completed = swcWorks.filter(
          (r) => String(r.workStatus || '').toLowerCase() === 'completed'
        ).length;
        return `${ew.toFixed(2)} m³ earthwork${saplings > 0 ? ` · ${saplings.toLocaleString('en-IN')} saplings` : ''} · ${completed} completed`;
      })(),
    },
    {
      key: 'cropCuttingLogs',
      tabId: 'cropCutting',
      code: 'Form 13',
      name: 'Crop Cutting Data (Demo vs Control)',
      shortName: 'Crop Cutting Data',
      count: cropCuttingLogs.length,
      villagesCount: ccVillages,
      primaryMetricLabel: 'Farmer Plots',
      primaryMetricValue: String(
        cropCuttingLogs.reduce((s, r) => s + toNum(r.totalFarmerRows), 0)
      ),
      secondaryMetricText: (() => {
        const demos = cropCuttingLogs
          .map((r) => r.avgDemoProductivityKgHa)
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        const ctrls = cropCuttingLogs
          .map((r) => r.avgControlProductivityKgHa)
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        const avgD = demos.length > 0 ? demos.reduce((a, b) => a + b, 0) / demos.length : null;
        const avgC = ctrls.length > 0 ? ctrls.reduce((a, b) => a + b, 0) / ctrls.length : null;
        if (avgD !== null && avgC !== null) {
          return `Demo ${Math.round(avgD)} vs Ctrl ${Math.round(avgC)} kg/ha`;
        }
        return `${cropCuttingLogs.length} sheet${cropCuttingLogs.length === 1 ? '' : 's'} logged`;
      })(),
    },
    {
      key: 'kharifCropSurveys',
      tabId: 'kharifCropSurvey',
      code: 'Survey',
      name: 'Kharif Crop & Area Survey',
      shortName: 'Kharif Crop & Area Survey',
      count: kharifCropSurveys.length,
      villagesCount: ksVillages,
      primaryMetricLabel: 'Area Sown',
      primaryMetricValue: fmtHa(
        kharifCropSurveys.reduce((s, r) => s + toNum(r.totalAreaSownHa), 0)
      ),
      secondaryMetricText: `Net ${fmtRs(
        kharifCropSurveys.reduce((s, r) => s + toNum(r.netIncome), 0)
      )} · Fallow ${fmtHa(
        kharifCropSurveys.reduce((s, r) => s + toNum(r.fallowAreaHa), 0)
      )}`,
    },
    {
      key: 'rabiCropSurveys',
      tabId: 'rabiCropSurvey',
      code: 'Survey',
      name: 'Rabi Crop & Area Survey',
      shortName: 'Rabi Crop & Area Survey',
      count: rabiCropSurveys.length,
      villagesCount: rsVillages,
      primaryMetricLabel: 'Area Sown',
      primaryMetricValue: fmtHa(
        rabiCropSurveys.reduce((s, r) => s + toNum(r.totalAreaSownHa), 0)
      ),
      secondaryMetricText: `Irrigated ${fmtHa(
        rabiCropSurveys.reduce((s, r) => s + toNum(r.totalIrrigatedAreaHa), 0)
      )} · Net ${fmtRs(
        rabiCropSurveys.reduce((s, r) => s + toNum(r.netIncome), 0)
      )}`,
    },
    {
      key: 'zaidCropSurveys',
      tabId: 'zaidCropSurvey',
      code: 'Survey',
      name: 'Zaid Crop & Area Survey',
      shortName: 'Zaid Crop & Area Survey',
      count: zaidCropSurveys.length,
      villagesCount: zsVillages,
      primaryMetricLabel: 'Area Sown',
      primaryMetricValue: fmtHa(
        zaidCropSurveys.reduce((s, r) => s + toNum(r.totalAreaSownHa), 0)
      ),
      secondaryMetricText: `Irrigated ${fmtHa(
        zaidCropSurveys.reduce((s, r) => s + toNum(r.totalIrrigatedAreaHa), 0)
      )} · Net ${fmtRs(
        zaidCropSurveys.reduce((s, r) => s + toNum(r.netIncome), 0)
      )}`,
    },
    {
      key: 'financeGrants',
      tabId: 'financeGrants',
      code: 'Finance',
      name: 'Finance: Grants & Fund Receipts',
      shortName: 'Grants & Receipts',
      count: financeGrants.length,
      villagesCount: fgVillages,
      primaryMetricLabel: 'Sanctioned',
      primaryMetricValue: fmtRs(financeGrants.reduce((s, r) => s + toNum(r.sanctionedAmount), 0)),
      secondaryMetricText: `Received ${fmtRs(financeGrants.reduce((s, r) => s + toNum(r.receivedAmount), 0))}`,
    },
    {
      key: 'financeMasters',
      tabId: 'financeMasters',
      code: 'Finance',
      name: 'Finance: Budget Head, Sub-Head & Activity Master',
      shortName: 'Head & Activity Master',
      count: financeMasters.length,
      villagesCount: fmVillages,
      primaryMetricLabel: 'Active Items',
      primaryMetricValue: String(financeMasters.filter((r) => r.status === 'Active').length),
      secondaryMetricText: `${financeMasters.filter((r) => r.itemType === 'budget_head').length} Heads · ${financeMasters.filter((r) => r.itemType === 'sub_head').length} Sub-Heads · ${financeMasters.filter((r) => r.itemType === 'activity').length} Activities`,
    },
    {
      key: 'financeBudgets',
      tabId: 'financeBudgets',
      code: 'Finance',
      name: 'Finance: Budget Master',
      shortName: 'Budget Master',
      count: financeBudgets.length,
      villagesCount: fbVillages,
      primaryMetricLabel: 'Allocated',
      primaryMetricValue: fmtRs(financeBudgets.reduce((s, r) => s + toNum(r.revisedAmount || r.allocatedAmount), 0)),
      secondaryMetricText: `${financeBudgets.filter((r) => r.status === 'Approved' || r.status === 'Revised').length} Approved/Revised`,
    },
    {
      key: 'financeExpenses',
      tabId: 'financeExpenses',
      code: 'Finance',
      name: 'Finance: Expense Entry',
      shortName: 'Expense Entry',
      count: financeExpenses.length,
      villagesCount: feVillages,
      primaryMetricLabel: 'Net Expense',
      primaryMetricValue: fmtRs(financeExpenses.reduce((s, r) => s + toNum(r.netAmount || r.grossAmount), 0)),
      secondaryMetricText: `${financeExpenses.filter((r) => r.approvalStatus === 'Paid').length} Paid · ${financeExpenses.filter((r) => r.approvalStatus === 'Pending').length} Pending`,
    },
    {
      key: 'financeBeneficiaryAccounts',
      tabId: 'financeBeneficiaryAccounts',
      code: 'Finance',
      name: 'Finance: Beneficiary Accounts',
      shortName: 'Beneficiary Accounts',
      count: financeBeneficiaryAccounts.length,
      villagesCount: fbaVillages,
      primaryMetricLabel: 'Accounts',
      primaryMetricValue: String(financeBeneficiaryAccounts.length),
      secondaryMetricText: `${financeBeneficiaryAccounts.filter((r) => Array.isArray(r.panVerificationStatus) && r.panVerificationStatus.includes('Verified / Active')).length} PAN verified`,
    },
    {
      key: 'financeVendorAccounts',
      tabId: 'financeVendorAccounts',
      code: 'Finance',
      name: 'Finance: Vendor Accounts',
      shortName: 'Vendor Accounts',
      count: financeVendorAccounts.length,
      villagesCount: fvaVillages,
      primaryMetricLabel: 'Active Vendors',
      primaryMetricValue: String(financeVendorAccounts.filter((r) => r.status === 'Active').length),
      secondaryMetricText: `${financeVendorAccounts.filter((r) => r.tdsApplicable === 'Yes').length} TDS applicable`,
    },
    {
      key: 'costCategories',
      tabId: 'financeCostCentres',
      code: 'Finance',
      name: 'Finance: Cost Categories',
      shortName: 'Cost Categories',
      count: costCategories.length,
      villagesCount: ccCatVillages,
      primaryMetricLabel: 'Active',
      primaryMetricValue: String(costCategories.filter((r) => r.status === 'Active').length),
      secondaryMetricText: `${costCentres.length} linked cost centres`,
    },
    {
      key: 'costCentres',
      tabId: 'financeCostCentres',
      code: 'Finance',
      name: 'Finance: Cost Centres',
      shortName: 'Cost Centres',
      count: costCentres.length,
      villagesCount: ccCtrVillages,
      primaryMetricLabel: 'Active',
      primaryMetricValue: String(costCentres.filter((r) => r.status === 'Active').length),
      secondaryMetricText: `${new Set(costCentres.map((r) => r.centreType).filter(Boolean)).size} centre types`,
    },
    {
      key: 'financeWorkOrders',
      tabId: 'financeWorkOrders',
      code: 'Finance',
      name: 'Finance: Work Order Book',
      shortName: 'Work Order Book',
      count: financeWorkOrders.length,
      villagesCount: fwoVillages,
      primaryMetricLabel: 'Gross Value',
      primaryMetricValue: fmtRs(financeWorkOrders.reduce((s, r) => s + toNum(r.grossWorkOrderValue), 0)),
      secondaryMetricText: `Remaining ${fmtRs(financeWorkOrders.reduce((s, r) => s + toNum(r.remainingBalance), 0))}`,
    },
    {
      key: 'financePurchaseOrders',
      tabId: 'financePurchaseOrders',
      code: 'Finance',
      name: 'Finance: Purchase Order Book',
      shortName: 'Purchase Order Book',
      count: financePurchaseOrders.length,
      villagesCount: fpoVillages,
      primaryMetricLabel: 'PO Value',
      primaryMetricValue: fmtRs(financePurchaseOrders.reduce((s, r) => s + toNum(r.grandTotalPoValue), 0)),
      secondaryMetricText: `Pending ${fmtRs(financePurchaseOrders.reduce((s, r) => s + toNum(r.pendingPayableBalance), 0))}`,
    },
    {
      key: 'inventoryGodowns',
      tabId: 'inventoryGodowns',
      code: 'Inventory',
      name: 'Inventory: Godown & Store Master',
      shortName: 'Godown & Store Master',
      count: inventoryGodowns.length,
      villagesCount: igVillages,
      primaryMetricLabel: 'Active Stores',
      primaryMetricValue: String(inventoryGodowns.filter((r) => r.status === 'Active').length),
      secondaryMetricText: `${new Set(inventoryGodowns.map((r) => r.godownType).filter(Boolean)).size} store types`,
    },
    {
      key: 'inventoryItems',
      tabId: 'inventoryCatalog',
      code: 'Inventory',
      name: 'Inventory: Item & Asset Catalog',
      shortName: 'Item & Asset Catalog',
      count: inventoryItems.length,
      villagesCount: iiVillages,
      primaryMetricLabel: 'Catalog Value',
      primaryMetricValue: fmtRs(inventoryItems.reduce((s, r) => s + toNum(r.purchaseValue), 0)),
      secondaryMetricText: `${inventoryItems.filter((r) => r.itemCategory === 'Fixed Asset').length} Assets · ${inventoryItems.filter((r) => r.itemCategory === 'Consumable Material').length} Consumables`,
    },
    {
      key: 'inventoryStockEntries',
      tabId: 'inventoryCatalog',
      code: 'Inventory',
      name: 'Inventory: Opening & Stock Inward',
      shortName: 'Stock Inward',
      count: inventoryStockEntries.length,
      villagesCount: isVillages,
      primaryMetricLabel: 'Inward Value',
      primaryMetricValue: fmtRs(inventoryStockEntries.reduce((s, r) => s + toNum(r.totalValue), 0)),
      secondaryMetricText: `${inventoryStockEntries.reduce((s, r) => s + toNum(r.quantity), 0).toFixed(2)} total units received`,
    },
    {
      key: 'inventoryTransfers',
      tabId: 'inventoryTransfers',
      code: 'Inventory',
      name: 'Inventory: Stock & Asset Transfers',
      shortName: 'Stock & Asset Transfers',
      count: inventoryTransfers.length,
      villagesCount: itVillages,
      primaryMetricLabel: 'Qty Shifted',
      primaryMetricValue: inventoryTransfers.reduce((s, r) => s + toNum(r.quantity), 0).toFixed(2),
      secondaryMetricText: `${new Set(inventoryTransfers.map((r) => r.transferType).filter(Boolean)).size} transfer types`,
    },
    {
      key: 'inventoryAllocations',
      tabId: 'inventoryAllocations',
      code: 'Inventory',
      name: 'Inventory: Village & Beneficiary Allocations',
      shortName: 'Allocations',
      count: inventoryAllocations.length,
      villagesCount: iaVillages,
      primaryMetricLabel: 'Qty Allocated',
      primaryMetricValue: inventoryAllocations.reduce((s, r) => s + toNum(r.quantity), 0).toFixed(2),
      secondaryMetricText: `${inventoryAllocations.filter((r) => r.recipientType === 'Beneficiary').length} Beneficiary handovers`,
    },
  ];

  return {
    filtered: {
      beneficiaries,
      landRecords,
      activities,
      trainings,
      nutritionLogs,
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
      kharifCropSurveys,
      rabiCropSurveys,
      zaidCropSurveys,
      financeGrants,
      financeMasters,
      financeBudgets,
      financeExpenses,
      financeBeneficiaryAccounts,
      financeVendorAccounts,
      costCategories,
      costCentres,
      financeWorkOrders,
      financePurchaseOrders,
      inventoryGodowns,
      inventoryItems,
      inventoryStockEntries,
      inventoryTransfers,
      inventoryAllocations,
      customForms,
    },
    totals: {
      predefinedFormCount: formCounts.length,
      temporaryFormCount: customForms.length,
      totalFormsConfigured: formCounts.length + customForms.length,
      formsWithEntriesCount,
      totalBeneficiaries: beneficiaries.length,
      totalFormEntries,
      totalAllRecordsIncludingCatalog: beneficiaries.length + totalFormEntries,
      uniqueFarmsCount: uniqueFarmKeys.size,
      activeVillagesCount: villagesCovered.size,
      activeVillagesList: Array.from(villagesCovered).sort((a, b) => a.localeCompare(b)),

      cropDemoTotalAreaHa,
      cropDemoCultivableAreaHa,
      cropDemoDemoAreaHa,
      netPlanTotalAreaHa,
      netPlanIrrigatedHa,
      netPlanUnirrigatedHa,
      netPlanWastelandHa,
      combinedFarmAreaHa,
      sprinklerAreaHa,
      convergencePlannedHa,
      convergenceCoveredHa,
      nutritionAreaHa,
      totalTreatedInterventionAreaHa,

      convergenceEstimatedAmount,
      convergenceActualExpenses,
      sprinklerContributionAmount,
      totalProgramFunding,
      cropDemoTotalExpenses,
      cropDemoSellValue,
      cropDemoNetProfit,
      cropDemoProductionKg,

      waterBudgetAvailableCrL,
      waterBudgetCropNeedCrL,
      waterBudgetNetBalanceCrL,
      waterBudgetSafeCount,
      waterBudgetUnsafeCount,
      netPlanTotalEarthworkCum,
      netPlanProposedPlants,
      netPlanPlannedWorksCount,

      craUnit1Total,
      trainingParticipantsCount,
      directBeneficiariesCount,
      indirectBeneficiariesCount,
    },
    formSummaries,
  };
}
