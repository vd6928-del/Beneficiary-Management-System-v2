/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  Download,
  Edit2,
  Eye,
  FolderKanban,
  Info,
  MapPin,
  MapPinned,
  Plus,
  RotateCcw,
  Save,
  Search,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Beneficiary,
  CropCuttingRow,
  Form13CropCuttingRecord,
  LocationDirectoryEntry,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { canAccessVillage, canModifyRecord } from '../lib/roles';
import {
  applyGeoSelectionChange,
  buildLinkedGeoNodes,
  getCascadedGeoOptions,
  resolveRecordGeoSelection,
  sortByEntryOrder,
  type FallbackGeoDropdowns,
  type GeoHierarchyField,
  type GeoHierarchyState,
  type GeoLockedFields,
} from '../lib/geoHierarchy';
import {
  ManagedDropdown,
  YEAR_OPTIONS,
  formatYearFY,
  normalizeYearDropdownOptions,
} from './FormFieldControls';
import RecordDetailModal from './RecordDetailModal';

interface CropCuttingFormProps {
  cropCuttingLogs: Form13CropCuttingRecord[];
  beneficiaries: Beneficiary[];
  onAdd: (record: Form13CropCuttingRecord) => Promise<void> | void;
  onUpdate: (record: Form13CropCuttingRecord) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form13CropCuttingRecord | null;
  onClearExternalEdit?: () => void;
  onOpenLocationDirectory?: () => void;
}

const DEFAULT_YEARS = YEAR_OPTIONS;
const DEFAULT_SEASONS = ['Kharif', 'Rabi', 'Summer / Zaid'];
const DEFAULT_CROPS = [
  'Paddy',
  'Wheat',
  'Maize',
  'Soybean',
  'Gram (Chana)',
  'Mustard',
  'Kodo / Kutki (Millet)',
  'Arhar (Tur)',
  'Moong',
  'Urad',
  'Jowar',
  'Groundnut',
  'Vegetables',
];

function getDefaultYear(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const start = m >= 6 ? y : y - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

function dedupeStrings(values: Array<string | undefined | null>): string[] {
  const map = new Map<string, string>();
  for (const raw of values) {
    const clean = (raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!map.has(key)) map.set(key, clean);
  }
  return Array.from(map.values());
}

function parseOptionalNumeric(raw: string): number | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Exact Crop Cutting Experiment (2m x 2m = 4 m² per cut) formulas from uploaded file:
 * - Plot Area (m²) = Area (Guntha/R) * 100  [1 R / Guntha = 100 m²]
 * - Plot Area (acre) = Area (Guntha/R) / 40 [40 Guntha = 1 acre]
 * - Number of Crop cutting (2x2) = COUNT(cut1..cut5)
 * - Total Grain Wt. of Crop cutting (kg) = SUM(cut1..cut5 in g) / 1000
 * - Yield in kg/plot = (Total Grain Wt. (kg) / (N * 4)) * Plot Area (m²)
 * - Productivity (kg/ha) = (Total Grain Wt. (kg) / (N * 4)) * 10000
 */
function computePlotMetrics(
  areaGunthaR: string,
  cutsG: [string, string, string, string, string]
) {
  const areaR = parseOptionalNumeric(areaGunthaR);
  const areaSqM = areaR !== null && areaR >= 0 ? areaR * 100 : 0;
  const areaAcre = areaR !== null && areaR >= 0 ? areaR / 40 : 0;

  let cutCount = 0;
  let totalGrams = 0;
  for (const raw of cutsG) {
    const val = parseOptionalNumeric(raw);
    if (val !== null && val >= 0) {
      cutCount += 1;
      totalGrams += val;
    }
  }

  const totalGrainKg = totalGrams / 1000;
  const sampledAreaSqM = cutCount * 4; // Each 2m x 2m crop cutting = 4 m²

  const yieldKgPerPlot =
    cutCount > 0 && areaSqM > 0 ? (totalGrainKg / sampledAreaSqM) * areaSqM : null;
  const productivityKgHa =
    cutCount > 0 ? (totalGrainKg / sampledAreaSqM) * 10000 : null;

  return {
    areaSqM,
    areaAcre,
    cutCount,
    totalGrainKg,
    yieldKgPerPlot,
    productivityKgHa,
  };
}

function createEmptyRow(
  srNo: number,
  defaults: { year: string; season: string; crop: string }
): CropCuttingRow {
  return {
    srNo,
    farmerName: '',
    year: defaults.year,
    season: defaults.season,
    crop: defaults.crop,
    gpsCoordinates: '',
    demoAreaGunthaR: '',
    demoAreaSqM: '0',
    demoAreaAcre: '0.00',
    demoCutCount: 0,
    demoCut1G: '',
    demoCut2G: '',
    demoCut3G: '',
    demoCut4G: '',
    demoCut5G: '',
    demoTotalGrainKg: '0.00',
    demoYieldKgPerPlot: '',
    demoProductivityKgHa: '',
    controlAreaGunthaR: '',
    controlAreaSqM: '0',
    controlAreaAcre: '0.00',
    controlCutCount: 0,
    controlCut1G: '',
    controlCut2G: '',
    controlCut3G: '',
    controlCut4G: '',
    controlCut5G: '',
    controlTotalGrainKg: '0.00',
    controlYieldKgPerPlot: '',
    controlProductivityKgHa: '',
  };
}

function createInitialRows(
  count: number,
  defaults: { year: string; season: string; crop: string }
): CropCuttingRow[] {
  return Array.from({ length: count }, (_, idx) => createEmptyRow(idx + 1, defaults));
}

function isRowPopulated(row: CropCuttingRow): boolean {
  return Boolean(
    row.farmerName.trim() ||
      row.gpsCoordinates.trim() ||
      row.demoAreaGunthaR.trim() ||
      row.demoCut1G.trim() ||
      row.demoCut2G.trim() ||
      row.demoCut3G.trim() ||
      row.demoCut4G.trim() ||
      row.demoCut5G.trim() ||
      row.controlAreaGunthaR.trim() ||
      row.controlCut1G.trim() ||
      row.controlCut2G.trim() ||
      row.controlCut3G.trim() ||
      row.controlCut4G.trim() ||
      row.controlCut5G.trim()
  );
}

export default function CropCuttingForm({
  cropCuttingLogs,
  beneficiaries,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord = null,
  onClearExternalEdit,
  onOpenLocationDirectory,
}: CropCuttingFormProps) {
  const { profile, permissions } = useAuth();
  const {
    organizations,
    projects,
    scopedProjects,
    projectLocations,
    scopedProjectLocations,
    locationDirectory,
    dropdownOptions,
    allStates,
    allDistricts,
    allTehsils,
    allBlocks,
    allClusters,
    allGramPanchayats,
    allVillages,
    activeOrganizationId,
    activeOrganization,
    isOrganizationLocked,
    activeProjectId,
    activeProject,
    isProjectLocked,
    getOptions,
  } = usePortalConfig();

  // Pre-form Location Directory & Project context state
  const [selectedDirectoryId, setSelectedDirectoryId] = useState<string>('');
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');
  const [selectedOrgName, setSelectedOrgName] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedProjectName, setSelectedProjectName] = useState<string>('');
  const [selectedState, setSelectedState] = useState<string>('');
  const [selectedDistrict, setSelectedDistrict] = useState<string>('');
  const [selectedTehsil, setSelectedTehsil] = useState<string>('');
  const [selectedBlock, setSelectedBlock] = useState<string>('');
  const [selectedCluster, setSelectedCluster] = useState<string>('');
  const [selectedGramPanchayat, setSelectedGramPanchayat] = useState<string>('');
  const [selectedVillage, setSelectedVillage] = useState<string>('');

  // Sheet-level metadata
  const [sheetYear, setSheetYear] = useState<string>('');
  const [sheetSeason, setSheetSeason] = useState<string>('');
  const [sheetCrop, setSheetCrop] = useState<string>('');
  const [observerName, setObserverName] = useState<string>('');

  // Spreadsheet rows (default 10 blank rows)
  const [rows, setRows] = useState<CropCuttingRow[]>(() =>
    createInitialRows(10, { year: '', season: '', crop: '' })
  );

  // Editing / UI feedback / Saved table state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formNotice, setFormNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form13CropCuttingRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState<string>('');
  const [tableVillageFilter, setTableVillageFilter] = useState<string>('');
  const [tableCropFilter, setTableCropFilter] = useState<string>('');

  const effectiveProjects = useMemo(
    () => (scopedProjects.length > 0 ? scopedProjects : projects),
    [scopedProjects, projects]
  );

  const effectiveProjectLocations = useMemo(
    () => (scopedProjectLocations.length > 0 ? scopedProjectLocations : projectLocations),
    [scopedProjectLocations, projectLocations]
  );

  const allowedVillages = useMemo(
    () =>
      profile?.role === 'field_worker' && profile.assignedVillages.length > 0
        ? profile.assignedVillages
        : null,
    [profile]
  );

  // Scope-authorized Location Directory records in exact chronological entry order
  const authorizedLocationDirectory = useMemo(() => {
    const ordered = sortByEntryOrder(locationDirectory);
    if (!profile) return ordered;
    return ordered.filter(
      (entry) =>
        !entry.villageName ||
        canAccessVillage(profile.role, profile.assignedVillages, entry.villageName)
    );
  }, [locationDirectory, profile]);

  const hasSavedDirectory = authorizedLocationDirectory.length > 0;

  const orderedOrganizations = useMemo(
    () => sortByEntryOrder(organizations),
    [organizations]
  );

  const orderedProjects = useMemo(
    () => sortByEntryOrder(effectiveProjects),
    [effectiveProjects]
  );

  const linkedGeoNodes = useMemo(
    () =>
      buildLinkedGeoNodes({
        organizations,
        projects: effectiveProjects,
        projectLocations: effectiveProjectLocations,
        locationDirectory,
        allowedVillages,
      }),
    [organizations, effectiveProjects, effectiveProjectLocations, locationDirectory, allowedVillages]
  );

  const isOrgScopedWorkspace = activeOrganizationId !== 'ALL' && Boolean(activeOrganization);
  const isProjectScopedWorkspace = activeProjectId !== 'ALL' && Boolean(activeProject);
  const orgLockActive = isOrgScopedWorkspace || isOrganizationLocked;
  const projLockActive = isProjectScopedWorkspace || isProjectLocked;

  const lockedFields = useMemo<GeoLockedFields>(
    () => ({
      organizationId: orgLockActive,
      projectId: projLockActive,
    }),
    [orgLockActive, projLockActive]
  );

  const fallbackDropdowns = useMemo<FallbackGeoDropdowns>(() => {
    const byKey = (key: string) =>
      dropdownOptions.filter((d) => d.fieldKey === key).map((d) => d.value);
    return {
      states: allStates,
      districts: allDistricts,
      tehsils: allTehsils,
      blocks: allBlocks,
      clusters: allClusters,
      gramPanchayats: allGramPanchayats,
      villages: allVillages,
      customStates: byKey('state_name'),
      customDistricts: byKey('district_name'),
      customTehsils: byKey('tehsil_name'),
      customBlocks: byKey('block_name'),
      customClusters: byKey('cluster_name'),
      customGramPanchayats: byKey('gram_panchayat'),
      customVillages: byKey('village_name'),
    };
  }, [
    dropdownOptions,
    allStates,
    allDistricts,
    allTehsils,
    allBlocks,
    allClusters,
    allGramPanchayats,
    allVillages,
  ]);

  const effectiveOrgId = isOrgScopedWorkspace && activeOrganization ? activeOrganization.id : selectedOrgId;
  const effectiveProjectId = isProjectScopedWorkspace && activeProject ? activeProject.id : selectedProjectId;

  const geoSelection = useMemo<GeoHierarchyState>(
    () => ({
      organizationId: effectiveOrgId,
      organizationName: (isOrgScopedWorkspace && activeOrganization?.name) || selectedOrgName,
      projectId: effectiveProjectId,
      projectName: (isProjectScopedWorkspace && activeProject?.name) || selectedProjectName,
      stateName: selectedState,
      districtName: selectedDistrict,
      tehsilName: selectedTehsil,
      blockName: selectedBlock,
      clusterName: selectedCluster,
      gramPanchayat: selectedGramPanchayat,
      villageName: selectedVillage,
    }),
    [
      effectiveOrgId,
      effectiveProjectId,
      isOrgScopedWorkspace,
      isProjectScopedWorkspace,
      activeOrganization,
      activeProject,
      selectedOrgName,
      selectedProjectName,
      selectedState,
      selectedDistrict,
      selectedTehsil,
      selectedBlock,
      selectedCluster,
      selectedGramPanchayat,
      selectedVillage,
    ]
  );

  const cascadedGeo = useMemo(
    () =>
      getCascadedGeoOptions({
        nodes: linkedGeoNodes,
        projects: effectiveProjects,
        locationDirectory,
        selection: geoSelection,
        allowedVillages,
        fallbackDropdowns,
        lockedFields,
      }),
    [linkedGeoNodes, effectiveProjects, locationDirectory, geoSelection, allowedVillages, fallbackDropdowns, lockedFields]
  );

  const projectChoices = cascadedGeo.projects;
  const stateChoices = cascadedGeo.states;
  const districtChoices = cascadedGeo.districts;
  const tehsilChoices = cascadedGeo.tehsils;
  const blockChoices = cascadedGeo.blocks;
  const clusterChoices = cascadedGeo.clusters;
  const gpChoices = cascadedGeo.gramPanchayats;
  const villageChoices = cascadedGeo.villages;

  const selectedProjectObj = useMemo(
    () => effectiveProjects.find((p) => p.id === effectiveProjectId) || null,
    [effectiveProjects, effectiveProjectId]
  );

  const selectedOrganizationObj = useMemo(() => {
    const orgId = effectiveOrgId || selectedProjectObj?.organizationId;
    if (!orgId) return null;
    return organizations.find((o) => o.id === orgId) || null;
  }, [organizations, effectiveOrgId, selectedProjectObj]);

  // Dynamic dropdown options for Year / Season / Crop
  const yearOptions = useMemo(
    () => normalizeYearDropdownOptions(getOptions('cropCutting.year', DEFAULT_YEARS)),
    [getOptions]
  );
  const seasonOptions = useMemo(
    () => getOptions('cropCutting.season', DEFAULT_SEASONS),
    [getOptions]
  );
  const cropOptions = useMemo(
    () => getOptions('cropCutting.crop', DEFAULT_CROPS),
    [getOptions]
  );

  // Farmer suggestions from Master Beneficiary Catalog for the chosen village
  const villageFarmers = useMemo(() => {
    if (!selectedVillage) return beneficiaries;
    const filtered = beneficiaries.filter(
      (b) => b.village.toLowerCase() === selectedVillage.toLowerCase()
    );
    return filtered.length > 0 ? filtered : beneficiaries;
  }, [beneficiaries, selectedVillage]);

  const applyGeoState = (next: GeoHierarchyState) => {
    setSelectedOrgId(next.organizationId);
    setSelectedOrgName(next.organizationName);
    setSelectedProjectId(next.projectId);
    setSelectedProjectName(next.projectName);
    setSelectedState(next.stateName);
    setSelectedDistrict(next.districtName);
    setSelectedTehsil(next.tehsilName);
    setSelectedBlock(next.blockName);
    setSelectedCluster(next.clusterName);
    setSelectedGramPanchayat(next.gramPanchayat);
    setSelectedVillage(next.villageName);
  };

  // Keep active workspace Org / Project synced cleanly without losing selected location
  useEffect(() => {
    const needsOrgSync =
      isOrgScopedWorkspace &&
      Boolean(activeOrganization) &&
      selectedOrgId !== activeOrganization!.id;
    const needsProjectSync =
      isProjectScopedWorkspace &&
      Boolean(activeProject) &&
      selectedProjectId !== activeProject!.id;

    if (!needsOrgSync && !needsProjectSync) return;

    const synced = resolveRecordGeoSelection({
      nodes: linkedGeoNodes,
      organizations,
      projects: effectiveProjects,
      locationDirectory,
      seed: {
        ...geoSelection,
        ...(needsOrgSync && activeOrganization
          ? { organizationId: activeOrganization.id, organizationName: activeOrganization.name }
          : {}),
        ...(needsProjectSync && activeProject
          ? { projectId: activeProject.id, projectName: activeProject.name }
          : {}),
      },
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
    });
    applyGeoState(synced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOrgScopedWorkspace, isProjectScopedWorkspace, activeOrganization?.id, activeProject?.id]);

  // Apply a saved Location Directory entry directly (preserving linked Organization/Project)
  const applyLocationDirectoryEntry = (entry: LocationDirectoryEntry) => {
    setSelectedDirectoryId(entry.id);
    const resolved = applyGeoSelectionChange({
      nodes: linkedGeoNodes,
      organizations,
      projects: effectiveProjects,
      locationDirectory,
      current: {
        ...geoSelection,
        stateName: entry.stateName || '',
        districtName: entry.districtName || '',
        tehsilName: entry.tehsilName || '',
        blockName: entry.blockName || '',
        clusterName: entry.clusterName || '',
        gramPanchayat: entry.gramPanchayat || '',
        villageName: entry.villageName || '',
      },
      field: 'villageName',
      nextValue: entry.villageName || '',
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
      allowParentReconcile: true,
    });
    applyGeoState({
      ...resolved,
      stateName: entry.stateName || resolved.stateName,
      districtName: entry.districtName || resolved.districtName,
      tehsilName: entry.tehsilName || resolved.tehsilName,
      blockName: entry.blockName || resolved.blockName,
      clusterName: entry.clusterName || resolved.clusterName,
      gramPanchayat: entry.gramPanchayat || resolved.gramPanchayat,
      villageName: entry.villageName || '',
    });
  };

  const handleGeoFieldChange = (field: GeoHierarchyField, nextValue: string) => {
    if (field === 'organizationId' && orgLockActive) return;
    if (field === 'projectId' && projLockActive) return;
    setSelectedDirectoryId('');
    const next = applyGeoSelectionChange({
      nodes: linkedGeoNodes,
      organizations,
      projects: effectiveProjects,
      locationDirectory,
      current: geoSelection,
      field,
      nextValue,
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
    });
    applyGeoState(next);
  };

  // Row updater keeping formulas live
  const updateRowField = (
    idx: number,
    field: keyof CropCuttingRow,
    value: string
  ) => {
    setRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      createEmptyRow(prev.length + 1, {
        year: sheetYear,
        season: sheetSeason,
        crop: sheetCrop,
      }),
    ]);
  };

  const handleRemoveRow = (idx: number) => {
    setRows((prev) => {
      if (prev.length <= 1) return prev;
      return prev
        .filter((_, i) => i !== idx)
        .map((r, i) => ({ ...r, srNo: i + 1 }));
    });
  };

  const handleApplySheetDefaultsToRows = () => {
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        year: row.year || sheetYear,
        season: row.season || sheetSeason,
        crop: row.crop || sheetCrop,
      }))
    );
  };

  // Live computed row metrics and sheet summary statistics
  const computedRows = useMemo(() => {
    return rows.map((row) => {
      const demo = computePlotMetrics(row.demoAreaGunthaR, [
        row.demoCut1G,
        row.demoCut2G,
        row.demoCut3G,
        row.demoCut4G,
        row.demoCut5G,
      ]);
      const control = computePlotMetrics(row.controlAreaGunthaR, [
        row.controlCut1G,
        row.controlCut2G,
        row.controlCut3G,
        row.controlCut4G,
        row.controlCut5G,
      ]);
      return { row, demo, control };
    });
  }, [rows]);

  const liveSummary = useMemo(() => {
    let populatedRows = 0;
    const demoProds: number[] = [];
    const ctrlProds: number[] = [];
    let totalDemoAreaSqM = 0;
    let totalCtrlAreaSqM = 0;

    for (const item of computedRows) {
      if (isRowPopulated(item.row)) populatedRows += 1;
      totalDemoAreaSqM += item.demo.areaSqM;
      totalCtrlAreaSqM += item.control.areaSqM;
      if (item.demo.productivityKgHa !== null) demoProds.push(item.demo.productivityKgHa);
      if (item.control.productivityKgHa !== null) ctrlProds.push(item.control.productivityKgHa);
    }

    const avgDemoProductivity =
      demoProds.length > 0
        ? demoProds.reduce((a, b) => a + b, 0) / demoProds.length
        : null;
    const avgControlProductivity =
      ctrlProds.length > 0
        ? ctrlProds.reduce((a, b) => a + b, 0) / ctrlProds.length
        : null;
    const productivityDiffKgHa =
      avgDemoProductivity !== null && avgControlProductivity !== null
        ? avgDemoProductivity - avgControlProductivity
        : null;
    const productivityGainPct =
      avgDemoProductivity !== null &&
      avgControlProductivity !== null &&
      avgControlProductivity > 0
        ? ((avgDemoProductivity - avgControlProductivity) / avgControlProductivity) * 100
        : null;

    return {
      populatedRows,
      demoSampledRows: demoProds.length,
      ctrlSampledRows: ctrlProds.length,
      totalDemoAreaHa: totalDemoAreaSqM / 10000,
      totalCtrlAreaHa: totalCtrlAreaSqM / 10000,
      avgDemoProductivity,
      avgControlProductivity,
      productivityDiffKgHa,
      productivityGainPct,
    };
  }, [computedRows]);

  const resetForm = (keepLocation = false) => {
    setEditingId(null);
    if (!keepLocation) {
      setSelectedDirectoryId('');
      setSelectedOrgId('');
      setSelectedOrgName('');
      setSelectedProjectId('');
      setSelectedProjectName('');
      setSelectedState('');
      setSelectedDistrict('');
      setSelectedTehsil('');
      setSelectedBlock('');
      setSelectedCluster('');
      setSelectedGramPanchayat('');
      setSelectedVillage('');
    }
    setSheetYear('');
    setSheetSeason('');
    setSheetCrop('');
    setObserverName('');
    setRows(createInitialRows(10, { year: '', season: '', crop: '' }));
    setFormNotice(null);
  };

  const loadRecordForEdit = (rec: Form13CropCuttingRecord) => {
    setEditingId(rec.id);
    const resolved = resolveRecordGeoSelection({
      nodes: linkedGeoNodes,
      organizations,
      projects: effectiveProjects,
      locationDirectory,
      seed: {
        organizationId: rec.organizationId || '',
        organizationName: rec.organizationName || '',
        projectId: rec.projectId || '',
        projectName: rec.projectName || '',
        stateName: rec.stateName || '',
        districtName: rec.districtName || '',
        tehsilName: rec.tehsilName || '',
        blockName: rec.blockName || '',
        clusterName: rec.cluster || rec.clusterName || '',
        gramPanchayat: rec.gramPanchayat || '',
        villageName: rec.village || '',
      },
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
    });
    applyGeoState(resolved);
    const formattedRecYear = formatYearFY(rec.year, rec.entryDate);
    setSheetYear(formattedRecYear);
    setSheetSeason(rec.season || '');
    setSheetCrop(rec.crop || '');
    setObserverName(rec.observerName || '');

    const matchingDir = authorizedLocationDirectory.find(
      (e) =>
        e.villageName.toLowerCase() === (rec.village || '').toLowerCase() &&
        (!rec.districtName ||
          e.districtName.toLowerCase() === rec.districtName.toLowerCase())
    );
    setSelectedDirectoryId(matchingDir ? matchingDir.id : '');

    const savedRows = rec.cropCuttingData?.rows;
    if (Array.isArray(savedRows) && savedRows.length > 0) {
      setRows(
        savedRows.map((r, idx) => ({
          ...createEmptyRow(idx + 1, {
            year: formattedRecYear,
            season: rec.season || '',
            crop: rec.crop || '',
          }),
          ...r,
          year: formatYearFY(r.year, rec.entryDate) || formattedRecYear,
          srNo: idx + 1,
        }))
      );
    } else {
      setRows(
        createInitialRows(10, {
          year: formattedRecYear,
          season: rec.season || '',
          crop: rec.crop || '',
        })
      );
    }
    setFormNotice(null);
    onShowEntryForm?.();
  };

  useEffect(() => {
    if (externalEditRecord) {
      loadRecordForEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
  }, [externalEditRecord]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanVillage = selectedVillage.trim();
    if (!cleanVillage) {
      setFormNotice({
        type: 'error',
        message: 'Please select a Village from the Location Directory before saving.',
      });
      return;
    }

    // Materialize exact formula outputs onto every row before persisting
    const materializedRows: CropCuttingRow[] = computedRows.map(
      ({ row, demo, control }, idx) => ({
        ...row,
        srNo: idx + 1,
        demoAreaSqM: demo.areaSqM.toFixed(0),
        demoAreaAcre: demo.areaAcre.toFixed(2),
        demoCutCount: demo.cutCount,
        demoTotalGrainKg: demo.totalGrainKg.toFixed(2),
        demoYieldKgPerPlot:
          demo.yieldKgPerPlot !== null ? demo.yieldKgPerPlot.toFixed(2) : '',
        demoProductivityKgHa:
          demo.productivityKgHa !== null ? demo.productivityKgHa.toFixed(2) : '',
        controlAreaSqM: control.areaSqM.toFixed(0),
        controlAreaAcre: control.areaAcre.toFixed(2),
        controlCutCount: control.cutCount,
        controlTotalGrainKg: control.totalGrainKg.toFixed(2),
        controlYieldKgPerPlot:
          control.yieldKgPerPlot !== null ? control.yieldKgPerPlot.toFixed(2) : '',
        controlProductivityKgHa:
          control.productivityKgHa !== null ? control.productivityKgHa.toFixed(2) : '',
      })
    );

    const recordPayload: Form13CropCuttingRecord = {
      id: editingId || `crop_cutting_${Date.now()}`,
      organizationId:
        selectedOrgId ||
        selectedOrganizationObj?.id ||
        selectedProjectObj?.organizationId ||
        undefined,
      organizationName:
        selectedOrgName ||
        selectedOrganizationObj?.name ||
        selectedProjectObj?.organizationName ||
        undefined,
      projectId: selectedProjectObj?.id || selectedProjectId || undefined,
      projectName: selectedProjectObj?.name || selectedProjectName || undefined,
      stateName: selectedState.trim(),
      districtName: selectedDistrict.trim(),
      tehsilName: selectedTehsil.trim(),
      blockName: selectedBlock.trim(),
      clusterName: selectedCluster.trim(),
      villageName: cleanVillage,
      entryDate: new Date().toISOString().slice(0, 10),
      village: cleanVillage,
      gramPanchayat: selectedGramPanchayat.trim(),
      cluster: selectedCluster.trim(),
      year: sheetYear.trim() || getDefaultYear(),
      season: sheetSeason.trim() || 'Kharif',
      crop: sheetCrop.trim() || 'Paddy',
      totalFarmerRows: liveSummary.populatedRows,
      avgDemoProductivityKgHa:
        liveSummary.avgDemoProductivity !== null
          ? Number(liveSummary.avgDemoProductivity.toFixed(2))
          : null,
      avgControlProductivityKgHa:
        liveSummary.avgControlProductivity !== null
          ? Number(liveSummary.avgControlProductivity.toFixed(2))
          : null,
      productivityGainPct:
        liveSummary.productivityGainPct !== null
          ? Number(liveSummary.productivityGainPct.toFixed(2))
          : null,
      observerName: observerName.trim(),
      cropCuttingData: {
        rows: materializedRows,
      },
      createdAt: new Date().toISOString(),
    };

    setSubmitting(true);
    setFormNotice(null);
    try {
      if (editingId) {
        await onUpdate(recordPayload);
        setFormNotice({
          type: 'success',
          message: `Updated Form 13 Crop Cutting Sheet for ${cleanVillage} (${recordPayload.crop}, ${recordPayload.season} ${recordPayload.year}).`,
        });
        setEditingId(null);
      } else {
        await onAdd(recordPayload);
        setFormNotice({
          type: 'success',
          message: `Saved Form 13 Crop Cutting Sheet for ${cleanVillage} (${recordPayload.crop}, ${recordPayload.season} ${recordPayload.year}).`,
        });
        resetForm(true);
      }
    } catch (err: any) {
      setFormNotice({
        type: 'error',
        message: err?.message || 'Failed to save Crop Cutting Data sheet.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportActiveSheetCSV = () => {
    const csvRows = computedRows
      .filter(({ row }) => isRowPopulated(row))
      .map(({ row, demo, control }) => ({
        'Sr. No.': row.srNo,
        'Name of the farmer': row.farmerName,
        Year: formatYearFY(row.year) || row.year,
        Season: row.season,
        Crop: row.crop,
        'GPS co-ordinates': row.gpsCoordinates,
        'Demo plot area (Guntha/R)': row.demoAreaGunthaR,
        'Demo plot area (m²)': demo.areaSqM.toFixed(0),
        'Demo plot area (acre)': demo.areaAcre.toFixed(2),
        'Demo Number of Crop cutting (2x2)': demo.cutCount.toFixed(1),
        'Demo Crop cutting-1 Weight (g)': row.demoCut1G,
        'Demo Crop cutting-2 Weight (g)': row.demoCut2G,
        'Demo Crop cutting-3 Weight (g)': row.demoCut3G,
        'Demo Crop cutting-4 Weight (g)': row.demoCut4G,
        'Demo Crop cutting-5 Weight (g)': row.demoCut5G,
        'Demo Total Grain Wt. of Crop cutting (kg)': demo.totalGrainKg.toFixed(2),
        'Demo Yield in kg/plot':
          demo.yieldKgPerPlot !== null ? demo.yieldKgPerPlot.toFixed(2) : '',
        'Demo Productivity (kg/ha)':
          demo.productivityKgHa !== null ? demo.productivityKgHa.toFixed(2) : '',
        'Control plot area (Guntha/R)': row.controlAreaGunthaR,
        'Control plot area (m²)': control.areaSqM.toFixed(0),
        'Control plot area (acre)': control.areaAcre.toFixed(2),
        'Control Number of Crop cutting (2x2)': control.cutCount.toFixed(1),
        'Control Crop cutting-1 Weight (g)': row.controlCut1G,
        'Control Crop cutting-2 Weight (g)': row.controlCut2G,
        'Control Crop cutting-3 Weight (g)': row.controlCut3G,
        'Control Crop cutting-4 Weight (g)': row.controlCut4G,
        'Control Crop cutting-5 Weight (g)': row.controlCut5G,
        'Control Total Grain Wt. of Crop cutting (kg)': control.totalGrainKg.toFixed(2),
        'Control Yield in kg/plot':
          control.yieldKgPerPlot !== null ? control.yieldKgPerPlot.toFixed(2) : '',
        'Control Productivity (kg/ha)':
          control.productivityKgHa !== null ? control.productivityKgHa.toFixed(2) : '',
        Village: selectedVillage,
        'Gram Panchayat': selectedGramPanchayat,
        Cluster: selectedCluster,
        Tehsil: selectedTehsil,
        District: selectedDistrict,
      }));
    onExportCSV(
      csvRows,
      `Form13_Crop_Cutting_${selectedVillage || 'Sheet'}_${sheetYear || 'Data'}`
    );
  };

  const handleExportSavedSummaryCSV = () => {
    const csvRows = filteredLogs.map((rec) => ({
      Village: rec.village,
      'Gram Panchayat': rec.gramPanchayat || '',
      Cluster: rec.cluster || rec.clusterName || '',
      Tehsil: rec.tehsilName || '',
      District: rec.districtName || '',
      Project: rec.projectName || '',
      Year: formatYearFY(rec.year, rec.entryDate),
      Season: rec.season,
      Crop: rec.crop,
      'Farmer Rows': rec.totalFarmerRows,
      'Avg Demo Productivity (kg/ha)':
        typeof rec.avgDemoProductivityKgHa === 'number'
          ? rec.avgDemoProductivityKgHa.toFixed(2)
          : '',
      'Avg Control Productivity (kg/ha)':
        typeof rec.avgControlProductivityKgHa === 'number'
          ? rec.avgControlProductivityKgHa.toFixed(2)
          : '',
      'Productivity Gain (%)':
        typeof rec.productivityGainPct === 'number'
          ? rec.productivityGainPct.toFixed(2)
          : '',
      Observer: rec.observerName || '',
      'Entry Date': rec.entryDate || '',
    }));
    onExportCSV(csvRows, 'Form13_Crop_Cutting_Saved_Sheets');
  };

  // Filtered saved sheets for bottom summary table
  const filteredLogs = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return cropCuttingLogs.filter((rec) => {
      if (tableVillageFilter && rec.village !== tableVillageFilter) return false;
      if (tableCropFilter && rec.crop !== tableCropFilter) return false;
      if (!q) return true;
      return [
        rec.village,
        rec.cluster,
        rec.gramPanchayat,
        rec.districtName,
        rec.tehsilName,
        rec.projectName,
        rec.crop,
        rec.season,
        formatYearFY(rec.year, rec.entryDate),
        rec.observerName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [cropCuttingLogs, tableSearch, tableVillageFilter, tableCropFilter]);

  const savedVillages = useMemo(
    () => dedupeStrings(cropCuttingLogs.map((r) => r.village)).sort((a, b) => a.localeCompare(b)),
    [cropCuttingLogs]
  );
  const savedCrops = useMemo(
    () => dedupeStrings(cropCuttingLogs.map((r) => r.crop)).sort((a, b) => a.localeCompare(b)),
    [cropCuttingLogs]
  );

  const canEditRow = (rec: Form13CropCuttingRecord) =>
    Boolean(
      profile &&
        canModifyRecord(
          profile.role,
          profile.uid,
          profile.assignedVillages,
          rec.village,
          rec.createdByUid
        )
    );

  const isLocationReady = Boolean(selectedVillage.trim());

  return (
    <div className="space-y-6">
      {/* Hidden form banner */}
      {hideEntryForm && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-blue-900">
            <Scissors className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              <strong>Form 13: Crop Cutting Data</strong> entry sheet is currently hidden.
            </span>
          </div>
          {onShowEntryForm && (
            <button
              type="button"
              onClick={onShowEntryForm}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
            >
              Show Entry Form
            </button>
          )}
        </div>
      )}

      {!hideEntryForm && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Form Header Banner */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Scissors className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">
                    Form 13: Crop Cutting Data (Demonstration vs Control Plot — 2m × 2m)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sustainable Agriculture · Linked with Location Directory · Live spreadsheet formulas preserved
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {editingId && (
                  <button
                    type="button"
                    onClick={() => resetForm(false)}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold flex items-center gap-1.5 transition"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Edit</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => resetForm(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {formNotice && (
              <div className="px-6 pt-4">
                <div
                  className={`p-3 rounded-lg border text-xs font-semibold flex items-center justify-between gap-3 ${
                    formNotice.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {formNotice.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>{formNotice.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormNotice(null)}
                    className="text-slate-500 hover:text-slate-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Pre-Form Location Selection (Linked to Location Directory) */}
            <div className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <MapPinned className="w-4 h-4 text-blue-600" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Location Directory Selection
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    ({authorizedLocationDirectory.length} saved directory{' '}
                    {authorizedLocationDirectory.length === 1 ? 'record' : 'records'})
                  </span>
                </div>
                {onOpenLocationDirectory && (
                  <button
                    type="button"
                    onClick={onOpenLocationDirectory}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Open Location Directory</span>
                  </button>
                )}
              </div>

              {/* Quick Select from Location Directory */}
              {hasSavedDirectory && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Quick Pick from Saved Location Directory
                  </label>
                  <select
                    value={selectedDirectoryId}
                    onChange={(e) => {
                      const entry = authorizedLocationDirectory.find(
                        (item) => item.id === e.target.value
                      );
                      if (entry) {
                        applyLocationDirectoryEntry(entry);
                      } else {
                        setSelectedDirectoryId('');
                      }
                    }}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">
                      -- Select Village from Location Directory (auto-fills District, Tehsil, Block, Cluster, GP) --
                    </option>
                    {authorizedLocationDirectory.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.villageName} — GP: {entry.gramPanchayat || '—'} · Cluster:{' '}
                        {entry.clusterName || '—'} · Tehsil: {entry.tehsilName || '—'} ·{' '}
                        {entry.districtName} ({entry.stateName})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Strictly Linked 9-Level Cascading Selectors: Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Organization
                  </label>
                  <select
                    value={effectiveOrgId}
                    disabled={orgLockActive}
                    onChange={(e) => handleGeoFieldChange('organizationId', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {!orgLockActive && <option value="">-- Select Organization --</option>}
                    {(orgLockActive && activeOrganization
                      ? [activeOrganization]
                      : orderedOrganizations
                    ).map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Project
                  </label>
                  <select
                    value={effectiveProjectId}
                    disabled={projLockActive}
                    onChange={(e) => handleGeoFieldChange('projectId', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {!projLockActive && <option value="">-- Select Project --</option>}
                    {(projLockActive && activeProject
                      ? [activeProject]
                      : projectChoices
                    ).map((proj) => (
                      <option key={proj.id} value={proj.id}>
                        {proj.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    State <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={selectedState}
                    onChange={(e) => handleGeoFieldChange('stateName', e.target.value)}
                    required
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Select State --</option>
                    {stateChoices.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    District
                  </label>
                  <select
                    value={selectedDistrict}
                    onChange={(e) => handleGeoFieldChange('districtName', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Select District --</option>
                    {districtChoices.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tehsil
                  </label>
                  <select
                    value={selectedTehsil}
                    onChange={(e) => handleGeoFieldChange('tehsilName', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Select Tehsil --</option>
                    {tehsilChoices.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Block
                  </label>
                  <select
                    value={selectedBlock}
                    onChange={(e) => handleGeoFieldChange('blockName', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Select Block --</option>
                    {blockChoices.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Cluster
                  </label>
                  <select
                    value={selectedCluster}
                    onChange={(e) => handleGeoFieldChange('clusterName', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Select Cluster --</option>
                    {clusterChoices.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Gram Panchayat
                  </label>
                  <select
                    value={selectedGramPanchayat}
                    onChange={(e) => handleGeoFieldChange('gramPanchayat', e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Select Gram Panchayat --</option>
                    {gpChoices.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Village <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={selectedVillage}
                    onChange={(e) => handleGeoFieldChange('villageName', e.target.value)}
                    required
                    className="w-full px-2.5 py-2 text-xs font-semibold rounded-lg border border-blue-300 bg-blue-50/40 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">-- Select Village --</option>
                    {villageChoices.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {!isLocationReady && (
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                  <Info className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    Select a <strong>Village</strong> above (from Location Directory) to open the Form 13 Crop Cutting Data entry sheet.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Main Crop Cutting Sheet (Visible Once Village Is Selected) */}
          {isLocationReady && (
            <>
              {/* Sheet Context & Live Calculated KPI Summary */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <ManagedDropdown
                      fieldKey="cropCutting.year"
                      label="Default Year"
                      defaultOptions={DEFAULT_YEARS}
                      value={sheetYear}
                      onChange={setSheetYear}
                    />
                  </div>

                  <div>
                    <ManagedDropdown
                      fieldKey="cropCutting.season"
                      label="Default Season"
                      defaultOptions={DEFAULT_SEASONS}
                      value={sheetSeason}
                      onChange={setSheetSeason}
                    />
                  </div>

                  <div>
                    <ManagedDropdown
                      fieldKey="cropCutting.crop"
                      label="Primary Crop"
                      defaultOptions={DEFAULT_CROPS}
                      value={sheetCrop}
                      onChange={setSheetCrop}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Observer / Field Facilitator
                    </label>
                    <input
                      type="text"
                      value={observerName}
                      onChange={(e) => setObserverName(e.target.value)}
                      placeholder="Facilitator name"
                      maxLength={160}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Live Summary Metrics Bar */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                    <div className="text-[11px] font-medium text-slate-500">
                      Farmer Entries Logged
                    </div>
                    <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                      {liveSummary.populatedRows}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        / {rows.length} rows
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                    <div className="text-[11px] font-medium text-emerald-800">
                      Avg Demo Productivity
                    </div>
                    <div className="text-lg font-bold text-emerald-900 font-mono tabular-nums mt-0.5">
                      {liveSummary.avgDemoProductivity !== null
                        ? `${liveSummary.avgDemoProductivity.toFixed(2)} kg/ha`
                        : '—'}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200/80">
                    <div className="text-[11px] font-medium text-amber-800">
                      Avg Control Productivity
                    </div>
                    <div className="text-lg font-bold text-amber-900 font-mono tabular-nums mt-0.5">
                      {liveSummary.avgControlProductivity !== null
                        ? `${liveSummary.avgControlProductivity.toFixed(2)} kg/ha`
                        : '—'}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200/80">
                    <div className="text-[11px] font-medium text-blue-800">
                      Demo vs Control Gain
                    </div>
                    <div className="text-lg font-bold text-blue-900 font-mono tabular-nums mt-0.5">
                      {liveSummary.productivityGainPct !== null
                        ? `${liveSummary.productivityGainPct >= 0 ? '+' : ''}${liveSummary.productivityGainPct.toFixed(1)}%`
                        : '—'}
                      {liveSummary.productivityDiffKgHa !== null && (
                        <span className="block text-[10px] font-normal text-blue-700">
                          {liveSummary.productivityDiffKgHa >= 0 ? '+' : ''}
                          {liveSummary.productivityDiffKgHa.toFixed(1)} kg/ha
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Exact 28-Column Crop Cutting Spreadsheet Table */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-800">
                      Crop Cutting Measurement Sheet — {selectedVillage}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      · Auto-calculated formulas intact (2m × 2m = 4 m² per cut)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleApplySheetDefaultsToRows}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold transition"
                      title="Fill blank Year, Season, and Crop cells with sheet defaults"
                    >
                      Fill Defaults
                    </button>
                    <button
                      type="button"
                      onClick={handleExportActiveSheetCSV}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Sheet CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddRow}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Farmer Row</span>
                    </button>
                  </div>
                </div>

                {/* Formula Reference Bar */}
                <div className="px-5 py-2 bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-600 flex flex-wrap gap-x-5 gap-y-1">
                  <span>
                    <strong>Area (m²)</strong> = Guntha/R × 100 · <strong>Acre</strong> = Guntha/R ÷ 40
                  </span>
                  <span>
                    <strong>Cuts (2×2)</strong> = COUNT(CC1..CC5)
                  </span>
                  <span>
                    <strong>Total Grain (kg)</strong> = SUM(g) ÷ 1000
                  </span>
                  <span>
                    <strong>Yield (kg/plot)</strong> = [Total kg ÷ (N × 4)] × Area (m²)
                  </span>
                  <span>
                    <strong>Productivity (kg/ha)</strong> = [Total kg ÷ (N × 4)] × 10,000
                  </span>
                </div>

                {/* Datalist for Farmer Catalog Autocomplete */}
                <datalist id="form13-farmer-list">
                  {villageFarmers.map((b) => (
                    <option key={b.id} value={b.name}>
                      {b.uniqueId ? `${b.uniqueId} · ${b.village}` : b.village}
                    </option>
                  ))}
                </datalist>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-[11px] min-w-[2350px]">
                    <thead>
                      {/* Group Header Row (Exact Row 1 from uploaded CSV) */}
                      <tr className="border-b border-slate-300 text-slate-800">
                        <th
                          colSpan={6}
                          className="px-2 py-2 text-left font-bold bg-slate-100 border-r border-slate-300"
                        >
                          Farmer &amp; Crop Identification
                        </th>
                        <th
                          colSpan={11}
                          className="px-2 py-2 text-center font-bold bg-emerald-100/80 text-emerald-950 border-r border-slate-300"
                        >
                          Demonstration plot
                        </th>
                        <th
                          colSpan={11}
                          className="px-2 py-2 text-center font-bold bg-amber-100/80 text-amber-950 border-r border-slate-300"
                        >
                          Control plot
                        </th>
                        <th className="px-2 py-2 bg-slate-100" />
                      </tr>

                      {/* Column Header Row (Exact Row 2 from uploaded CSV) */}
                      <tr className="border-b border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-700">
                        <th className="px-2 py-2 text-center border-r border-slate-200 w-12">
                          Sr. No.
                        </th>
                        <th className="px-2 py-2 text-left border-r border-slate-200 min-w-[170px]">
                          Name of the farmer
                        </th>
                        <th className="px-2 py-2 text-left border-r border-slate-200 w-24">
                          Year
                        </th>
                        <th className="px-2 py-2 text-left border-r border-slate-200 w-24">
                          Season
                        </th>
                        <th className="px-2 py-2 text-left border-r border-slate-200 w-28">
                          Crop
                        </th>
                        <th className="px-2 py-2 text-left border-r border-slate-300 w-32">
                          GPS co-ordinates
                        </th>

                        {/* Demonstration Plot Columns (G-Q) */}
                        <th className="px-2 py-2 text-right bg-emerald-50/60 border-r border-slate-200 w-24">
                          Demo plot area (Guntha/R)
                        </th>
                        <th className="px-2 py-2 text-right bg-emerald-50 border-r border-slate-200 w-28">
                          Demo plot area (acre) / (m²)
                        </th>
                        <th className="px-2 py-2 text-right bg-emerald-50 border-r border-slate-200 w-20">
                          Number of Crop cutting (2x2)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-emerald-50/60 border-r border-slate-200 w-20">
                          Crop cutting-1 Weight (g)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-emerald-50/60 border-r border-slate-200 w-20">
                          Crop cutting-2 Weight (g)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-emerald-50/60 border-r border-slate-200 w-20">
                          Crop cutting-3 Weight (g)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-emerald-50/60 border-r border-slate-200 w-20">
                          Crop cutting-4 Weight (g)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-emerald-50/60 border-r border-slate-200 w-20">
                          Crop cutting-5 Weight (g)
                        </th>
                        <th className="px-2 py-2 text-right bg-emerald-50 border-r border-slate-200 w-24">
                          Total Grain Wt. of Crop cutting (kg)
                        </th>
                        <th className="px-2 py-2 text-right bg-emerald-50 border-r border-slate-200 w-24">
                          Yield in kg/plot
                        </th>
                        <th className="px-2 py-2 text-right bg-emerald-100/70 border-r border-slate-300 w-28">
                          Productivity (kg/ha)
                        </th>

                        {/* Control Plot Columns (R-AB) */}
                        <th className="px-2 py-2 text-right bg-amber-50/60 border-r border-slate-200 w-24">
                          Control plot area (Guntha/R)
                        </th>
                        <th className="px-2 py-2 text-right bg-amber-50 border-r border-slate-200 w-28">
                          Control plot area (acre) / (m²)
                        </th>
                        <th className="px-2 py-2 text-right bg-amber-50 border-r border-slate-200 w-20">
                          Number of Crop cutting (2x2)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-amber-50/60 border-r border-slate-200 w-20">
                          Crop cutting-1 Weight (g)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-amber-50/60 border-r border-slate-200 w-20">
                          Crop cutting-2 Weight (g)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-amber-50/60 border-r border-slate-200 w-20">
                          Crop cutting-3 Weight (g)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-amber-50/60 border-r border-slate-200 w-20">
                          Crop cutting-4 Weight (g)
                        </th>
                        <th className="px-1.5 py-2 text-right bg-amber-50/60 border-r border-slate-200 w-20">
                          Crop cutting-5 Weight (g)
                        </th>
                        <th className="px-2 py-2 text-right bg-amber-50 border-r border-slate-200 w-24">
                          Total Grain Wt. of Crop cutting (kg)
                        </th>
                        <th className="px-2 py-2 text-right bg-amber-50 border-r border-slate-200 w-24">
                          Yield in kg/plot
                        </th>
                        <th className="px-2 py-2 text-right bg-amber-100/70 border-r border-slate-300 w-28">
                          Productivity (kg/ha)
                        </th>
                        <th className="px-2 py-2 text-center w-10">Del</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-200">
                      {computedRows.map(({ row, demo, control }, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/80">
                          <td className="px-2 py-1.5 text-center font-mono font-semibold text-slate-600 border-r border-slate-200">
                            {row.srNo}
                          </td>
                          <td className="p-1 border-r border-slate-200">
                            <input
                              type="text"
                              list="form13-farmer-list"
                              value={row.farmerName}
                              onChange={(e) =>
                                updateRowField(idx, 'farmerName', e.target.value)
                              }
                              placeholder="Farmer name"
                              className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 focus:border-blue-500 focus:outline-none bg-white"
                            />
                          </td>
                          <td className="p-1 border-r border-slate-200">
                            <select
                              value={formatYearFY(row.year) || row.year}
                              onChange={(e) => updateRowField(idx, 'year', e.target.value)}
                              className="w-full px-1.5 py-1 text-[11px] rounded border border-slate-200 focus:border-blue-500 focus:outline-none bg-white"
                            >
                              {yearOptions.map((yr) => (
                                <option key={yr} value={yr}>
                                  {yr}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1 border-r border-slate-200">
                            <select
                              value={row.season}
                              onChange={(e) => updateRowField(idx, 'season', e.target.value)}
                              className="w-full px-1.5 py-1 text-[11px] rounded border border-slate-200 focus:border-blue-500 focus:outline-none bg-white"
                            >
                              {seasonOptions.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1 border-r border-slate-200">
                            <input
                              type="text"
                              list="form13-crop-list"
                              value={row.crop}
                              onChange={(e) => updateRowField(idx, 'crop', e.target.value)}
                              placeholder="Crop"
                              className="w-full px-1.5 py-1 text-[11px] rounded border border-slate-200 focus:border-blue-500 focus:outline-none bg-white"
                            />
                          </td>
                          <td className="p-1 border-r border-slate-300">
                            <input
                              type="text"
                              value={row.gpsCoordinates}
                              onChange={(e) =>
                                updateRowField(idx, 'gpsCoordinates', e.target.value)
                              }
                              placeholder="Lat, Long"
                              className="w-full px-1.5 py-1 text-[11px] font-mono rounded border border-slate-200 focus:border-blue-500 focus:outline-none bg-white"
                            />
                          </td>

                          {/* Demonstration Plot Cells (G-Q) */}
                          <td className="p-1 border-r border-slate-200 bg-emerald-50/20">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={row.demoAreaGunthaR}
                              onChange={(e) =>
                                updateRowField(idx, 'demoAreaGunthaR', e.target.value)
                              }
                              placeholder="0"
                              className="w-full px-1.5 py-1 text-right font-mono text-[11px] rounded border border-emerald-200 focus:border-emerald-500 focus:outline-none bg-white"
                            />
                          </td>
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-emerald-50/50 border-r border-slate-200 text-emerald-950">
                            <div className="font-semibold">{demo.areaSqM.toFixed(0)} m²</div>
                            <div className="text-[10px] text-emerald-700">
                              {demo.areaAcre.toFixed(2)} ac
                            </div>
                          </td>
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-emerald-50/50 border-r border-slate-200 font-semibold text-emerald-900">
                            {demo.cutCount.toFixed(1)}
                          </td>
                          {(
                            [
                              'demoCut1G',
                              'demoCut2G',
                              'demoCut3G',
                              'demoCut4G',
                              'demoCut5G',
                            ] as const
                          ).map((field) => (
                            <td
                              key={field}
                              className="p-1 border-r border-slate-200 bg-emerald-50/20"
                            >
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={row[field]}
                                onChange={(e) => updateRowField(idx, field, e.target.value)}
                                placeholder="g"
                                className="w-full px-1.5 py-1 text-right font-mono text-[11px] rounded border border-emerald-200 focus:border-emerald-500 focus:outline-none bg-white"
                              />
                            </td>
                          ))}
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-emerald-50/50 border-r border-slate-200 font-semibold text-emerald-900">
                            {demo.totalGrainKg.toFixed(2)}
                          </td>
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-emerald-50/50 border-r border-slate-200 font-semibold text-emerald-900">
                            {demo.yieldKgPerPlot !== null
                              ? demo.yieldKgPerPlot.toFixed(2)
                              : '—'}
                          </td>
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-emerald-100/60 border-r border-slate-300 font-bold text-emerald-950">
                            {demo.productivityKgHa !== null
                              ? demo.productivityKgHa.toFixed(2)
                              : '—'}
                          </td>

                          {/* Control Plot Cells (R-AB) */}
                          <td className="p-1 border-r border-slate-200 bg-amber-50/20">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={row.controlAreaGunthaR}
                              onChange={(e) =>
                                updateRowField(idx, 'controlAreaGunthaR', e.target.value)
                              }
                              placeholder="0"
                              className="w-full px-1.5 py-1 text-right font-mono text-[11px] rounded border border-amber-200 focus:border-amber-500 focus:outline-none bg-white"
                            />
                          </td>
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-amber-50/50 border-r border-slate-200 text-amber-950">
                            <div className="font-semibold">{control.areaSqM.toFixed(0)} m²</div>
                            <div className="text-[10px] text-amber-700">
                              {control.areaAcre.toFixed(2)} ac
                            </div>
                          </td>
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-amber-50/50 border-r border-slate-200 font-semibold text-amber-900">
                            {control.cutCount.toFixed(1)}
                          </td>
                          {(
                            [
                              'controlCut1G',
                              'controlCut2G',
                              'controlCut3G',
                              'controlCut4G',
                              'controlCut5G',
                            ] as const
                          ).map((field) => (
                            <td
                              key={field}
                              className="p-1 border-r border-slate-200 bg-amber-50/20"
                            >
                              <input
                                type="number"
                                step="any"
                                min="0"
                                value={row[field]}
                                onChange={(e) => updateRowField(idx, field, e.target.value)}
                                placeholder="g"
                                className="w-full px-1.5 py-1 text-right font-mono text-[11px] rounded border border-amber-200 focus:border-amber-500 focus:outline-none bg-white"
                              />
                            </td>
                          ))}
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-amber-50/50 border-r border-slate-200 font-semibold text-amber-900">
                            {control.totalGrainKg.toFixed(2)}
                          </td>
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-amber-50/50 border-r border-slate-200 font-semibold text-amber-900">
                            {control.yieldKgPerPlot !== null
                              ? control.yieldKgPerPlot.toFixed(2)
                              : '—'}
                          </td>
                          <td className="px-2 py-1 text-right font-mono tabular-nums bg-amber-100/60 border-r border-slate-300 font-bold text-amber-950">
                            {control.productivityKgHa !== null
                              ? control.productivityKgHa.toFixed(2)
                              : '—'}
                          </td>

                          <td className="px-1.5 py-1 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(idx)}
                              disabled={rows.length <= 1}
                              className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 rounded transition"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <datalist id="form13-crop-list">
                  {cropOptions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>

                {/* Submit Footer */}
                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 flex items-center gap-2">
                    <FolderKanban className="w-4 h-4 text-slate-400" />
                    <span>
                      Saving to Cloud Database · Village:{' '}
                      <strong className="text-slate-900">{selectedVillage}</strong>
                      {selectedCluster ? ` · Cluster: ${selectedCluster}` : ''}
                    </span>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || !permissions?.canCreateRecords}
                    className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm transition"
                  >
                    <Save className="w-4 h-4" />
                    <span>
                      {submitting
                        ? 'Saving to Cloud Database...'
                        : editingId
                          ? 'Update Form 13 Sheet'
                          : 'Save Form 13 Crop Cutting Sheet'}
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}
        </form>
      )}

      {/* Saved Form 13 Records Summary Table */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                Saved Form 13 Crop Cutting Data Sheets ({filteredLogs.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Village-level Demonstration vs Control crop cutting experiments
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search village, crop, season..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 w-48"
                />
              </div>
              <select
                value={tableVillageFilter}
                onChange={(e) => setTableVillageFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
              >
                <option value="">All Villages</option>
                {savedVillages.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                value={tableCropFilter}
                onChange={(e) => setTableCropFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
              >
                <option value="">All Crops</option>
                {savedCrops.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExportSavedSummaryCSV}
                disabled={filteredLogs.length === 0}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {filteredLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No Form 13 Crop Cutting sheets saved yet for the current filter.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Year / Season</th>
                    <th className="py-2.5 px-4">Crop</th>
                    <th className="py-2.5 px-4">Village</th>
                    <th className="py-2.5 px-4">Cluster / GP</th>
                    <th className="py-2.5 px-4 text-right">Farmers</th>
                    <th className="py-2.5 px-4 text-right">Demo (kg/ha)</th>
                    <th className="py-2.5 px-4 text-right">Control (kg/ha)</th>
                    <th className="py-2.5 px-4 text-right">Gain (%)</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLogs.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-4 whitespace-nowrap font-medium text-slate-800">
                        {formatYearFY(rec.year, rec.entryDate)} · {rec.season}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {rec.crop}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-blue-700">
                        {rec.village}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {rec.cluster || rec.clusterName || '—'}
                        {rec.gramPanchayat ? ` · ${rec.gramPanchayat}` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                        {rec.totalFarmerRows}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {typeof rec.avgDemoProductivityKgHa === 'number'
                          ? rec.avgDemoProductivityKgHa.toFixed(2)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-800">
                        {typeof rec.avgControlProductivityKgHa === 'number'
                          ? rec.avgControlProductivityKgHa.toFixed(2)
                          : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${
                          typeof rec.productivityGainPct !== 'number'
                            ? 'text-slate-400'
                            : rec.productivityGainPct >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {typeof rec.productivityGainPct === 'number'
                          ? `${rec.productivityGainPct >= 0 ? '+' : ''}${rec.productivityGainPct.toFixed(1)}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {confirmDeleteId === rec.id ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                void onDelete(rec.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[11px] font-semibold"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 border border-slate-200 bg-white text-slate-600 rounded text-[11px]"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(rec)}
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                              title="View details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {canEditRow(rec) && (
                              <button
                                type="button"
                                onClick={() => loadRecordForEdit(rec)}
                                className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded transition"
                                title="Edit crop cutting sheet"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {permissions?.canDeleteRecords && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(rec.id)}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                title="Delete crop cutting sheet"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      <RecordDetailModal
        isOpen={Boolean(viewingRecord)}
        title="Form 13: Crop Cutting Data Sheet"
        subtitle={
          viewingRecord
            ? `${viewingRecord.village} · ${viewingRecord.crop} (${viewingRecord.season} ${viewingRecord.year})`
            : undefined
        }
        record={viewingRecord}
        onClose={() => setViewingRecord(null)}
        canEdit={Boolean(viewingRecord && canEditRow(viewingRecord))}
        onEdit={
          viewingRecord
            ? () => {
                const target = viewingRecord;
                setViewingRecord(null);
                loadRecordForEdit(target);
              }
            : undefined
        }
      />
    </div>
  );
}
