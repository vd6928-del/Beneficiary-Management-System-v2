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
  Form6FarmerFieldSchool,
  Form7VDCMeetingRecord,
  Form8CropDemoRecord,
  Form9WaterBudgetRecord,
  Form11RainfallRecord,
  Form12DugwellRecord,
  Form13CropCuttingRecord,
  LandRecord,
  LocationDirectoryEntry,
  OrganizationRecord,
  ProjectLocation,
  ProjectRecord,
} from '../types';
import { getMeetingParticipants } from '../lib/trainingMeetingUtils';

export interface GeoProjectFilters {
  organization: string;
  state: string;
  district: string;
  project: string;
  village: string;
}

export const EMPTY_GEO_PROJECT_FILTERS: GeoProjectFilters = {
  organization: 'ALL',
  state: 'ALL',
  district: 'ALL',
  project: 'ALL',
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
  ffsLogs: Form6FarmerFieldSchool[];
  vdcMeetings: Form7VDCMeetingRecord[];
  cropDemoRecords: Form8CropDemoRecord[];
  waterBudgets: Form9WaterBudgetRecord[];
  netPlans: Form10NetPlanRecord[];
  rainfallLogs: Form11RainfallRecord[];
  dugwellLogs: Form12DugwellRecord[];
  cropCuttingLogs: Form13CropCuttingRecord[];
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
  | 'trainings'
  | 'nutritionLogs'
  | 'convergences'
  | 'sprinklers'
  | 'ffsLogs'
  | 'vdcMeetings'
  | 'cropDemoRecords'
  | 'waterBudgets'
  | 'netPlans'
  | 'rainfallLogs'
  | 'dugwellLogs'
  | 'cropCuttingLogs'
  | `custom:${string}`;

export interface FormSummaryItem {
  key: FormSelectionKey;
  tabId:
    | 'directory'
    | 'landRecords'
    | 'cra'
    | 'trainings'
    | 'nutrition'
    | 'convergence'
    | 'sprinkler'
    | 'ffs'
    | 'vdc'
    | 'cropDemo'
    | 'waterBudget'
    | 'netPlan'
    | 'rainfall'
    | 'dugwell'
    | 'cropCutting'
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
  states: string[];
  districts: string[];
  projects: ProjectOption[];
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

  const statesSet = new Set<string>();
  const districtsByState = new Map<string, Set<string>>();
  const addGeo = (stRaw?: string, distRaw?: string) => {
    const st = (stRaw || '').trim();
    const dist = (distRaw || '').trim();
    if (st) {
      statesSet.add(st);
      if (!districtsByState.has(st)) districtsByState.set(st, new Set<string>());
      if (dist) districtsByState.get(st)!.add(dist);
    } else if (dist) {
      if (!districtsByState.has('')) districtsByState.set('', new Set<string>());
      districtsByState.get('')!.add(dist);
    }
  };

  if (orgCtx.selectedOrgId === 'ALL') {
    for (const loc of data.locationDirectory || []) {
      addGeo(loc.stateName, loc.districtName);
    }
    for (const org of data.organizations || []) {
      addGeo(org.stateName, org.districtName);
    }
  } else {
    const selectedOrg = (data.organizations || []).find((o) => o.id === orgCtx.selectedOrgId);
    if (selectedOrg) addGeo(selectedOrg.stateName, selectedOrg.districtName);
  }

  // From scoped projects and project locations
  for (const p of scopedProjects) {
    addGeo(p.stateName, p.districtName);
  }
  for (const loc of scopedLocations) {
    addGeo(loc.stateName, loc.districtName);
  }

  // From organization-scoped records
  const allRecs: Array<{
    organizationId?: string;
    organizationName?: string;
    projectId?: string;
    projectName?: string;
    nameOfProject?: string;
    stateName?: string;
    districtName?: string;
    dist?: string;
    village?: string;
    villageName?: string;
  }> = [
    ...data.beneficiaries,
    ...(data.landRecords || []),
    ...data.activities,
    ...data.trainings,
    ...data.nutritionLogs,
    ...data.convergences,
    ...data.sprinklers,
    ...data.ffsLogs,
    ...data.vdcMeetings,
    ...data.cropDemoRecords,
    ...data.waterBudgets,
    ...data.netPlans,
    ...data.rainfallLogs,
    ...data.dugwellLogs,
    ...data.cropCuttingLogs,
  ].filter((r) => recordMatchesOrganization(r, orgCtx));

  for (const r of allRecs) {
    addGeo(r.stateName, r.districtName || r.dist);
  }

  const states = Array.from(statesSet).sort((a, b) => a.localeCompare(b));

  const districtsSet = new Set<string>();
  if (currentFilters.state === 'ALL') {
    for (const s of districtsByState.values()) {
      s.forEach((d) => districtsSet.add(d));
    }
  } else {
    (districtsByState.get(currentFilters.state) || new Set<string>()).forEach((d) =>
      districtsSet.add(d)
    );
  }
  const districts = Array.from(districtsSet).sort((a, b) => a.localeCompare(b));

  // Build project options from org-scoped Firestore projects + free-text nameOfProject
  const projectOptionsMap = new Map<string, ProjectOption>();
  const locationsByProject = new Map<string, string[]>();
  for (const loc of scopedLocations) {
    if (!locationsByProject.has(loc.projectId)) {
      locationsByProject.set(loc.projectId, []);
    }
    if (loc.village.trim()) {
      locationsByProject.get(loc.projectId)!.push(loc.village.trim());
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

  for (const f of data.ffsLogs.filter((r) => recordMatchesOrganization(r, orgCtx))) {
    addTextProject(f.nameOfProject, f.stateName, f.districtName || f.dist, f.village, f.organizationId);
  }
  for (const c of data.cropDemoRecords.filter((r) => recordMatchesOrganization(r, orgCtx))) {
    addTextProject(c.nameOfProject, c.stateName, c.districtName || c.dist, c.village, c.organizationId);
  }

  const projects = Array.from(projectOptionsMap.values())
    .filter((p) => {
      if (currentFilters.state !== 'ALL' && norm(p.stateName) !== norm(currentFilters.state)) {
        return false;
      }
      if (
        currentFilters.district !== 'ALL' &&
        norm(p.districtName) !== norm(currentFilters.district)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.label.localeCompare(b.label));

  // Villages list derived strictly from Location Directory, scoped project locations, and records
  const villagesSet = new Set<string>(
    orgCtx.selectedOrgId === 'ALL'
      ? (data.locationDirectory || []).map((l) => l.villageName.trim()).filter(Boolean)
      : []
  );
  for (const loc of scopedLocations) {
    if (loc.village.trim()) villagesSet.add(loc.village.trim());
  }
  for (const r of allRecs) {
    const v = (r.village || r.villageName || '').trim();
    if (v) villagesSet.add(v);
  }

  let villages = Array.from(villagesSet);
  if (currentFilters.project !== 'ALL') {
    const selectedProj = projectOptionsMap.get(currentFilters.project);
    if (selectedProj && selectedProj.villages.length > 0) {
      villages = Array.from(new Set(selectedProj.villages));
    }
  }
  villages.sort((a, b) => a.localeCompare(b));

  return {
    organizations: orgList,
    states,
    districts,
    projects,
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
    village?: string;
    villageName?: string;
    nameOfProject?: string;
  },
  filters: GeoProjectFilters,
  orgCtx: OrgMatchContext,
  selectedProjectOpt: ProjectOption | null,
  villageToProjectMeta: Map<string, { stateName: string; districtName: string }>
): boolean {
  // 1. Strict Organization Isolation check first
  if (!recordMatchesOrganization(record, orgCtx)) {
    return false;
  }

  const village = (record.village || record.villageName || '').trim();
  const mappedGeo = village ? villageToProjectMeta.get(norm(village)) : undefined;
  const recState = (record.stateName || mappedGeo?.stateName || '').trim();
  const recDistrict = (
    record.districtName ||
    record.dist ||
    mappedGeo?.districtName ||
    ''
  ).trim();

  if (filters.state !== 'ALL' && norm(recState) !== norm(filters.state)) {
    return false;
  }
  if (filters.district !== 'ALL' && norm(recDistrict) !== norm(filters.district)) {
    return false;
  }
  if (filters.village !== 'ALL' && norm(village) !== norm(filters.village)) {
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
    ffsLogs: Form6FarmerFieldSchool[];
    vdcMeetings: Form7VDCMeetingRecord[];
    cropDemoRecords: Form8CropDemoRecord[];
    waterBudgets: Form9WaterBudgetRecord[];
    netPlans: Form10NetPlanRecord[];
    rainfallLogs: Form11RainfallRecord[];
    dugwellLogs: Form12DugwellRecord[];
    cropCuttingLogs: Form13CropCuttingRecord[];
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
    ffsTotalAttendance: number;
    ffsExposureVisits: number;
    vdcMeetingsAttendedTotal: number;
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

  const projectById = orgCtx.projectById;

  const villageToProjectMeta = new Map<string, { stateName: string; districtName: string }>();
  for (const loc of data.projectLocations) {
    const parent = projectById.get(loc.projectId);
    if (
      parent &&
      loc.village.trim() &&
      (orgCtx.selectedOrgId === 'ALL' || parent.organizationId === orgCtx.selectedOrgId)
    ) {
      villageToProjectMeta.set(norm(loc.village), {
        stateName: (loc.stateName || parent.stateName || '').trim(),
        districtName: (loc.districtName || parent.districtName || '').trim(),
      });
    }
  }
  for (const dir of data.locationDirectory || []) {
    if (dir.villageName.trim() && !villageToProjectMeta.has(norm(dir.villageName))) {
      villageToProjectMeta.set(norm(dir.villageName), {
        stateName: (dir.stateName || '').trim(),
        districtName: (dir.districtName || '').trim(),
      });
    }
  }

  const filterList = <
    T extends {
      organizationId?: string;
      organizationName?: string;
      projectId?: string;
      projectName?: string;
      stateName?: string;
      districtName?: string;
      dist?: string;
      village?: string;
      villageName?: string;
      nameOfProject?: string;
    }
  >(
    list: T[]
  ): T[] =>
    list.filter((item) =>
      recordMatchesFilters(item, filters, orgCtx, selectedProjectOpt, villageToProjectMeta)
    );

  const beneficiaries = filterList(data.beneficiaries);
  const landRecords = filterList(data.landRecords || []);
  const activities = filterList(data.activities);
  const trainings = filterList(data.trainings);
  const nutritionLogs = filterList(data.nutritionLogs);
  const convergences = filterList(data.convergences);
  const sprinklers = filterList(data.sprinklers);
  const ffsLogs = filterList(data.ffsLogs);
  const vdcMeetings = filterList(data.vdcMeetings);
  const cropDemoRecords = filterList(data.cropDemoRecords);
  const waterBudgets = filterList(data.waterBudgets);
  const netPlans = filterList(data.netPlans);
  const rainfallLogs = filterList(data.rainfallLogs);
  const dugwellLogs = filterList(data.dugwellLogs);
  const cropCuttingLogs = filterList(data.cropCuttingLogs);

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
  ffsLogs.forEach((f) => registerFarm(f.uniqueId, f.nameOfFarmer, f.village));
  cropDemoRecords.forEach((c) => registerFarm(c.farmerIdSamagra, c.nameOfFarmer, c.village));
  netPlans.forEach((n) => registerFarm(n.uniqueId || n.khasraNo, n.farmerName, n.village));
  cropCuttingLogs.forEach((cc) => {
    const rows = cc.cropCuttingData?.rows || [];
    rows.forEach((row) => registerFarm(undefined, row.farmerName, cc.village));
  });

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
  const ffsVillages = countVillages(ffsLogs);
  const vdcVillages = countVillages(vdcMeetings);
  const cropVillages = countVillages(cropDemoRecords);
  const wbVillages = countVillages(waterBudgets);
  const npVillages = countVillages(netPlans);
  const rfVillages = countVillages(rainfallLogs);
  const dwVillages = countVillages(dugwellLogs);
  const ccVillages = countVillages(cropCuttingLogs);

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
        if (nw.treatmentType?.trim() || nw.totalEarthworkCum?.trim()) netPlanPlannedWorksCount++;
      });
    }
    if (Array.isArray(d.wastelandWorks)) {
      d.wastelandWorks.forEach((ww) => {
        netPlanProposedPlants += Math.max(0, Math.round(toNum(ww.plantCount)));
        if (ww.treatment?.trim() || ww.plantCount?.trim()) netPlanPlannedWorksCount++;
      });
    }
    if (Array.isArray(d.cultivableWorks)) {
      d.cultivableWorks.forEach((cw) => {
        if (cw.treatmentType?.trim() || cw.bundNo?.trim()) netPlanPlannedWorksCount++;
      });
    }
  });

  // Participation & Capacity Building
  const craUnit1Total = activities.reduce((s, r) => s + toNum(r.unit1Value), 0);
  const trainingParticipantsCount = trainings.reduce(
    (sum, t) => sum + getMeetingParticipants(t).length,
    0
  );
  const ffsTotalAttendance = ffsLogs.reduce(
    (s, r) => s + toNum(r.totalPresenceIncludingPrevious),
    0
  );
  const ffsExposureVisits = ffsLogs.reduce(
    (s, r) => s + toNum(r.totalPresenceInExposureVisit),
    0
  );
  const vdcMeetingsAttendedTotal = vdcMeetings.reduce((s, r) => s + toNum(r.meetingsAttended), 0);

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
  tallyType(ffsLogs);
  tallyType(cropDemoRecords);

  const totalFormEntries =
    landRecords.length +
    activities.length +
    trainings.length +
    nutritionLogs.length +
    convergences.length +
    sprinklers.length +
    ffsLogs.length +
    vdcMeetings.length +
    cropDemoRecords.length +
    waterBudgets.length +
    netPlans.length +
    rainfallLogs.length +
    dugwellLogs.length +
    cropCuttingLogs.length;

  const formCounts = [
    landRecords.length,
    activities.length,
    trainings.length,
    nutritionLogs.length,
    convergences.length,
    sprinklers.length,
    ffsLogs.length,
    vdcMeetings.length,
    cropDemoRecords.length,
    waterBudgets.length,
    netPlans.length,
    rainfallLogs.length,
    dugwellLogs.length,
    cropCuttingLogs.length,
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
      code: 'Form 1',
      name: 'CRA Activities',
      shortName: 'CRA Activities',
      count: activities.length,
      villagesCount: actVillages,
      primaryMetricLabel: 'Unit-1 Total',
      primaryMetricValue: craUnit1Total.toFixed(2),
      secondaryMetricText: `${activities.filter((a) => a.beneficiaryType === 'Direct').length} Direct beneficiaries`,
    },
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
      name: 'Sprinkler Interventions',
      shortName: 'Sprinklers',
      count: sprinklers.length,
      villagesCount: sprVillages,
      primaryMetricLabel: 'Irrigated Area',
      primaryMetricValue: fmtHa(sprinklerAreaHa),
      secondaryMetricText: `Farmer share: ${fmtRs(sprinklerContributionAmount)}`,
    },
    {
      key: 'ffsLogs',
      tabId: 'ffs',
      code: 'Form 6',
      name: 'Farmer Field School (FFS)',
      shortName: 'FFS Training',
      count: ffsLogs.length,
      villagesCount: ffsVillages,
      primaryMetricLabel: 'Total Attendance',
      primaryMetricValue: String(ffsTotalAttendance),
      secondaryMetricText: `${ffsExposureVisits} Exposure visits`,
    },
    {
      key: 'vdcMeetings',
      tabId: 'vdc',
      code: 'Form 7',
      name: 'VDC Meetings',
      shortName: 'VDC Meetings',
      count: vdcMeetings.length,
      villagesCount: vdcVillages,
      primaryMetricLabel: 'Meetings Logged',
      primaryMetricValue: String(vdcMeetingsAttendedTotal),
      secondaryMetricText: `${vdcMeetings.filter((v) => v.headOfHH === 'Yes').length} HH Heads attended`,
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
      ffsLogs,
      vdcMeetings,
      cropDemoRecords,
      waterBudgets,
      netPlans,
      rainfallLogs,
      dugwellLogs,
      cropCuttingLogs,
      customForms,
    },
    totals: {
      predefinedFormCount: 14,
      temporaryFormCount: customForms.length,
      totalFormsConfigured: 14 + customForms.length,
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
      ffsTotalAttendance,
      ffsExposureVisits,
      vdcMeetingsAttendedTotal,
      directBeneficiariesCount,
      indirectBeneficiariesCount,
    },
    formSummaries,
  };
}
