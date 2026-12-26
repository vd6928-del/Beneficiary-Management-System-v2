/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Building2,
  Check,
  Database,
  Download,
  Droplet,
  Edit2,
  Eye,
  Filter,
  FolderKanban,
  LayoutList,
  Link2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DugwellBaselineRow,
  DugwellMeasurementRow,
  Form12DugwellRecord,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { useToast } from '../contexts/ToastContext';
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
  DropdownManagerButton,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  type ProjectGeoSelection,
  YEAR_OPTIONS,
  formatYearFY,
  normalizeYearDropdownOptions,
} from './FormFieldControls';
import ArithmeticCaptchaDeleteModal from './ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import DugwellRecordDetailModal from './DugwellRecordDetailModal';
import DugwellWaterColumnReport from './DugwellWaterColumnReport';

type DugwellCaptchaAction =
  | { kind: 'edit_record'; record: Form12DugwellRecord }
  | { kind: 'delete_record'; record: Form12DugwellRecord }
  | { kind: 'edit_baseline'; wellCode: string; label: string; sublabel?: string }
  | { kind: 'delete_baseline'; idx: number; wellCode: string; label: string; sublabel?: string }
  | { kind: 'edit_measurement'; wellCode: string; label: string; sublabel?: string }
  | { kind: 'delete_measurement'; wellCode: string; label: string; sublabel?: string };

function renameSetKeys(prev: Set<string>, renames: Map<string, string>): Set<string> {
  if (renames.size === 0 || prev.size === 0) return prev;
  let changed = false;
  const next = new Set<string>();
  prev.forEach((key) => {
    const mapped = renames.get(key);
    if (mapped && mapped !== key) {
      changed = true;
      next.add(mapped.toUpperCase());
    } else {
      next.add(key);
    }
  });
  return changed ? next : prev;
}

function hasMeasurementReading(row: DugwellMeasurementRow): boolean {
  return Boolean(
    row.depthToWaterMpM.trim() || row.wellStatus || row.waterQualityRemarks.trim()
  );
}

function normalizeGeoToken(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function hasPopulatedBaselineWell(w: DugwellBaselineRow): boolean {
  return Boolean(
    w.wellCode?.trim() ||
      w.ownerName?.trim() ||
      w.gpsCoordinates?.trim() ||
      w.yearOfConst?.trim() ||
      w.wellDiameterM?.trim() ||
      w.parapetHeightM?.trim() ||
      w.totalDepthFromMpM?.trim() ||
      w.liningType ||
      w.pumpingMode
  );
}

interface GeoHierarchyLike {
  organizationId?: string;
  organizationName?: string;
  projectId?: string;
  projectName?: string;
  stateName?: string;
  districtName?: string;
  tehsilName?: string;
  blockName?: string;
  clusterName?: string;
  cluster?: string;
  gramPanchayat?: string;
  villageName?: string;
  village?: string;
}

function getFullGeoHierarchyKey(geo: GeoHierarchyLike): string {
  return [
    (geo.organizationId || '').trim(),
    (geo.projectId || '').trim(),
    normalizeGeoToken(geo.stateName),
    normalizeGeoToken(geo.districtName),
    normalizeGeoToken(geo.tehsilName),
    normalizeGeoToken(geo.blockName),
    normalizeGeoToken(geo.clusterName || geo.cluster),
    normalizeGeoToken(geo.gramPanchayat),
    normalizeGeoToken(geo.villageName || geo.village),
  ].join('|');
}

function formatGeoHierarchyBreadcrumb(geo: GeoHierarchyLike): string {
  return [
    geo.projectName,
    geo.stateName,
    geo.districtName,
    geo.tehsilName,
    geo.blockName,
    geo.clusterName || geo.cluster,
    geo.gramPanchayat,
    geo.villageName || geo.village,
  ]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' › ');
}

function getGeoHierarchyMatchScore(
  rec: Form12DugwellRecord,
  geo: GeoHierarchyLike
): number | null {
  const targetVillage = normalizeGeoToken(geo.villageName || geo.village);
  if (!targetVillage) return null;
  if (normalizeGeoToken(rec.villageName || rec.village) !== targetVillage) return null;

  let score = 1;

  // Organization match (strict when both present; fallback to name)
  const targetOrgId = (geo.organizationId || '').trim();
  const recOrgId = (rec.organizationId || '').trim();
  if (targetOrgId && recOrgId) {
    if (targetOrgId !== recOrgId) return null;
    score += 2;
  } else {
    const tOrg = normalizeGeoToken(geo.organizationName);
    const rOrg = normalizeGeoToken(rec.organizationName);
    if (tOrg && rOrg) {
      if (tOrg !== rOrg) return null;
      score += 1;
    }
  }

  // Project match (strict when both present; fallback to name)
  const targetProjId = (geo.projectId || '').trim();
  const recProjId = (rec.projectId || '').trim();
  if (targetProjId && recProjId) {
    if (targetProjId !== recProjId) return null;
    score += 2;
  } else {
    const tProj = normalizeGeoToken(geo.projectName);
    const rProj = normalizeGeoToken(rec.projectName);
    if (tProj && rProj) {
      if (tProj !== rProj) return null;
      score += 1;
    }
  }

  // Remaining administrative hierarchy levels
  const pairs: Array<[string, string]> = [
    [normalizeGeoToken(geo.stateName), normalizeGeoToken(rec.stateName)],
    [normalizeGeoToken(geo.districtName), normalizeGeoToken(rec.districtName)],
    [normalizeGeoToken(geo.tehsilName), normalizeGeoToken(rec.tehsilName)],
    [normalizeGeoToken(geo.blockName), normalizeGeoToken(rec.blockName)],
    [
      normalizeGeoToken(geo.clusterName || geo.cluster),
      normalizeGeoToken(rec.clusterName || rec.cluster),
    ],
    [normalizeGeoToken(geo.gramPanchayat), normalizeGeoToken(rec.gramPanchayat)],
  ];

  for (const [targetVal, recVal] of pairs) {
    if (targetVal && recVal) {
      if (targetVal !== recVal) return null;
      score += 1;
    } else if (targetVal && !recVal) {
      // Allow partial legacy record to remain discoverable with lower priority than exact matches
      score -= 0.1;
    }
  }

  return score;
}

interface DugwellMonitoringFormProps {
  dugwellLogs: Form12DugwellRecord[];
  onAdd: (record: Form12DugwellRecord) => Promise<void> | void;
  onUpdate: (record: Form12DugwellRecord) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
  externalEditRecord?: Form12DugwellRecord | null;
  onClearExternalEdit?: () => void;
  onOpenLocationDirectory?: () => void;
}

const HYDROLOGICAL_YEARS = YEAR_OPTIONS;

function getDefaultHydrologicalYear(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const start = m >= 6 ? y : y - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

function createInitialBaselineWells(count = 6): DugwellBaselineRow[] {
  return Array.from({ length: count }, () => ({
    wellCode: '',
    ownership: '',
    ownerName: '',
    gpsCoordinates: '',
    yearOfConst: '',
    wellDiameterM: '',
    parapetHeightM: '',
    totalDepthFromMpM: '',
    liningType: '',
    pumpingMode: '',
  }));
}

function createInitialMeasurementRows(count = 18): DugwellMeasurementRow[] {
  return Array.from({ length: count }, (_, idx) => ({
    srNo: idx + 1,
    wellCode: '',
    observationDateTime: '',
    depthToWaterMpM: '',
    parapetHeightM: '',
    waterLevelBglM: '',
    waterColumnM: '',
    wellStatus: '',
    waterQualityRemarks: '',
  }));
}

function parseNumeric(val: string | number | undefined | null): number | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function dedupeStrings(items: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function computeRowDerivedValues(
  row: DugwellMeasurementRow,
  wellMap: Map<string, DugwellBaselineRow>
): { waterLevelBgl: number | null; waterColumn: number | null } {
  const depthA = parseNumeric(row.depthToWaterMpM);
  const linkedWell = row.wellCode ? wellMap.get(row.wellCode.trim().toUpperCase()) : undefined;
  const parapetB =
    parseNumeric(row.parapetHeightM) ??
    (linkedWell ? parseNumeric(linkedWell.parapetHeightM) : null);
  const totalDepth = linkedWell ? parseNumeric(linkedWell.totalDepthFromMpM) : null;

  const waterLevelBgl =
    depthA !== null && parapetB !== null ? Number((depthA - parapetB).toFixed(2)) : null;
  const waterColumn =
    depthA !== null && totalDepth !== null
      ? Number(Math.max(0, totalDepth - depthA).toFixed(2))
      : null;

  return { waterLevelBgl, waterColumn };
}

function getObservationMonth(dateTimeStr: string): number | null {
  if (!dateTimeStr || dateTimeStr.length < 7) return null;
  const parts = dateTimeStr.slice(0, 10).split('-');
  if (parts.length < 2) return null;
  const m = Number(parts[1]);
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m : null;
}

type DugwellSeasonKey = 'pre_monsoon' | 'monsoon' | 'post_monsoon' | 'winter';

interface DugwellSeasonMeta {
  key: DugwellSeasonKey;
  label: string;
  monthsLabel: string;
  months: number[];
  badgeClass: string;
  cardClass: string;
}

const DUGWELL_SEASONS: DugwellSeasonMeta[] = [
  {
    key: 'pre_monsoon',
    label: 'Pre-Monsoon',
    monthsLabel: 'Mar–May',
    months: [3, 4, 5],
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    cardClass: 'bg-amber-50/70 border-amber-200 text-amber-950',
  },
  {
    key: 'monsoon',
    label: 'Monsoon',
    monthsLabel: 'Jun–Sep',
    months: [6, 7, 8, 9],
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    cardClass: 'bg-sky-50/70 border-sky-200 text-sky-950',
  },
  {
    key: 'post_monsoon',
    label: 'Post-Monsoon',
    monthsLabel: 'Oct–Nov',
    months: [10, 11],
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    cardClass: 'bg-emerald-50/70 border-emerald-200 text-emerald-950',
  },
  {
    key: 'winter',
    label: 'Winter',
    monthsLabel: 'Dec–Feb',
    months: [12, 1, 2],
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    cardClass: 'bg-indigo-50/70 border-indigo-200 text-indigo-950',
  },
];

function getSeasonFromMonth(month: number | null): DugwellSeasonMeta | null {
  if (!month) return null;
  return DUGWELL_SEASONS.find((s) => s.months.includes(month)) || null;
}

function getSeasonFromDateTime(dateTimeStr: string): DugwellSeasonMeta | null {
  return getSeasonFromMonth(getObservationMonth(dateTimeStr));
}

interface DugwellMonthMeta {
  value: number;
  name: string;
  shortName: string;
  seasonKey: DugwellSeasonKey;
}

const DUGWELL_MONTHS: DugwellMonthMeta[] = [
  { value: 1, name: 'January', shortName: 'Jan', seasonKey: 'winter' },
  { value: 2, name: 'February', shortName: 'Feb', seasonKey: 'winter' },
  { value: 3, name: 'March', shortName: 'Mar', seasonKey: 'pre_monsoon' },
  { value: 4, name: 'April', shortName: 'Apr', seasonKey: 'pre_monsoon' },
  { value: 5, name: 'May', shortName: 'May', seasonKey: 'pre_monsoon' },
  { value: 6, name: 'June', shortName: 'Jun', seasonKey: 'monsoon' },
  { value: 7, name: 'July', shortName: 'Jul', seasonKey: 'monsoon' },
  { value: 8, name: 'August', shortName: 'Aug', seasonKey: 'monsoon' },
  { value: 9, name: 'September', shortName: 'Sep', seasonKey: 'monsoon' },
  { value: 10, name: 'October', shortName: 'Oct', seasonKey: 'post_monsoon' },
  { value: 11, name: 'November', shortName: 'Nov', seasonKey: 'post_monsoon' },
  { value: 12, name: 'December', shortName: 'Dec', seasonKey: 'winter' },
];

function getDefaultYearForMonth(monthNum: number, hydrologicalYear: string): number {
  const match = /^(\d{4})/.exec((hydrologicalYear || '').trim());
  if (match) {
    const startYear = Number(match[1]);
    if (Number.isFinite(startYear) && startYear >= 1900 && startYear <= 2200) {
      return monthNum >= 6 ? startYear : startYear + 1;
    }
  }
  return new Date().getFullYear();
}

function codePart3(val: string | undefined | null): string {
  return String(val || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 3);
}

function buildAutoWellCode(
  meta: {
    stateName: string;
    projectName: string;
    districtName: string;
    villageName: string;
    ownerName: string;
  },
  rowIndex: number
): string {
  const ownerPart = codePart3(meta.ownerName);
  if (!ownerPart) return '';
  const parts = [
    codePart3(meta.stateName),
    codePart3(meta.projectName),
    codePart3(meta.districtName),
    codePart3(meta.villageName),
    ownerPart,
  ].filter(Boolean);
  return `${parts.join('-')}-${String(rowIndex + 1).padStart(2, '0')}`;
}

function buildDateTimeForMonth(
  monthNum: number,
  hydrologicalYear: string,
  existingDateTime?: string
): string {
  const existing = (existingDateTime || '').trim();
  const hasExisting = /^\d{4}-\d{2}-\d{2}/.test(existing);
  const year = getDefaultYearForMonth(monthNum, hydrologicalYear);
  const rawDay = hasExisting ? Number(existing.slice(8, 10)) : 1;
  const maxDay = new Date(year, monthNum, 0).getDate();
  const day = Math.min(Math.max(1, Number.isFinite(rawDay) ? rawDay : 1), maxDay);
  const timePart =
    existing.includes('T') && existing.split('T')[1]
      ? existing.split('T')[1].slice(0, 5)
      : '08:30';
  return `${year}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}T${timePart}`;
}

function getMonthDateBounds(
  monthNum: number | '',
  hydrologicalYear: string
): { min?: string; max?: string } {
  if (monthNum === '') return {};
  const year = getDefaultYearForMonth(monthNum, hydrologicalYear);
  const mm = String(monthNum).padStart(2, '0');
  const maxDay = String(new Date(year, monthNum, 0).getDate()).padStart(2, '0');
  return {
    min: `${year}-${mm}-01T00:00`,
    max: `${year}-${mm}-${maxDay}T23:59`,
  };
}

export default function DugwellMonitoringForm({
  dugwellLogs,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
  externalEditRecord = null,
  onClearExternalEdit,
}: DugwellMonitoringFormProps) {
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
  } = usePortalConfig();

  // Administrative Organization, Project & Geography Selection State
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [selectedProjectName, setSelectedProjectName] = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState('');
  const [selectedOrgName, setSelectedOrgName] = useState('');
  const [selectedState, setSelectedState] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [selectedTehsil, setSelectedTehsil] = useState('');
  const [selectedBlock, setSelectedBlock] = useState('');
  const [selectedCluster, setSelectedCluster] = useState('');
  const [selectedGramPanchayat, setSelectedGramPanchayat] = useState('');
  const [selectedVillage, setSelectedVillage] = useState('');

  // Section 1: Administrative & Monitoring Cluster Details
  const [villageCode, setVillageCode] = useState('');
  const [watershedName, setWatershedName] = useState('');
  const [hydrologicalYear, setHydrologicalYear] = useState('');
  const [monitoringFrequency, setMonitoringFrequency] = useState<
    'Monthly' | 'Pre & Post Monsoon'
  >('Monthly');
  const [selectedEntryMonth, setSelectedEntryMonth] = useState<number | ''>('');
  const [selectedEntrySeason, setSelectedEntrySeason] = useState<DugwellSeasonKey | ''>('');
  const [observerName, setObserverName] = useState('');

  // Section 2: Observation Dugwell Baseline Inventory
  const [baselineWells, setBaselineWells] = useState<DugwellBaselineRow[]>(() =>
    createInitialBaselineWells(6)
  );

  // Section 3: Water Level Measurement Log (auto-filled 1-to-1 from linked Baseline Wells — no extra rows)
  const [measurementLogs, setMeasurementLogs] = useState<DugwellMeasurementRow[]>([]);

  // Section 4: Seasonal Summary Overrides & Signatures
  const [preMonsoonOverride, setPreMonsoonOverride] = useState('');
  const [postMonsoonOverride, setPostMonsoonOverride] = useState('');
  const [drySiltedOverride, setDrySiltedOverride] = useState('');
  const [observerSignature, setObserverSignature] = useState('');
  const [verifiedBy, setVerifiedBy] = useState('');

  // Edit / UI State
  const { showToast } = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formNotice, setFormNotice] = useState<{
    type: 'error';
    message: string;
  } | null>(null);
  const [viewingRecord, setViewingRecord] = useState<Form12DugwellRecord | null>(null);
  const [captchaAction, setCaptchaAction] = useState<DugwellCaptchaAction | null>(null);
  const [savedBaselineRowCodes, setSavedBaselineRowCodes] = useState<Set<string>>(
    () => new Set()
  );
  const [unlockedBaselineCodes, setUnlockedBaselineCodes] = useState<Set<string>>(
    () => new Set()
  );
  const [savedMeasurementRowCodes, setSavedMeasurementRowCodes] = useState<Set<string>>(
    () => new Set()
  );
  const [unlockedMeasurementCodes, setUnlockedMeasurementCodes] = useState<Set<string>>(
    () => new Set()
  );
  const [showBaselineView, setShowBaselineView] = useState(false);
  const [showReportView, setShowReportView] = useState(false);
  const [activeBaselineSourceId, setActiveBaselineSourceId] = useState<string | null>(null);
  const lastAutoLoadedGeoKeyRef = useRef('');
  const lastAutoLoadedFromRecordIdRef = useRef<string | null>(null);

  const collectBaselineCodes = (
    wells: DugwellBaselineRow[],
    geo: { stateName: string; projectName: string; districtName: string; villageName: string }
  ): Set<string> => {
    const next = new Set<string>();
    wells.forEach((w, idx) => {
      const hasContent = Boolean(
        w.wellCode.trim() ||
          w.ownerName.trim() ||
          w.gpsCoordinates.trim() ||
          w.yearOfConst.trim() ||
          w.wellDiameterM.trim() ||
          w.parapetHeightM.trim() ||
          w.totalDepthFromMpM.trim() ||
          w.liningType ||
          w.pumpingMode
      );
      if (!hasContent) return;
      const raw = w.wellCode.trim().toUpperCase();
      if (raw) {
        next.add(raw);
      } else {
        const generated = buildAutoWellCode({ ...geo, ownerName: w.ownerName }, idx);
        if (generated) next.add(generated.toUpperCase());
      }
    });
    return next;
  };

  const collectSavedMeasurementCodes = (logs: DugwellMeasurementRow[]): Set<string> => {
    const next = new Set<string>();
    logs.forEach((row) => {
      const code = row.wellCode.trim().toUpperCase();
      if (code && hasMeasurementReading(row)) {
        next.add(code);
      }
    });
    return next;
  };

  // Table Filters
  const [tableSearch, setTableSearch] = useState('');
  const [tableOrgFilter, setTableOrgFilter] = useState('');
  const [tableProjectFilter, setTableProjectFilter] = useState('');
  const [tableStateFilter, setTableStateFilter] = useState('');
  const [tableDistrictFilter, setTableDistrictFilter] = useState('');
  const [tableTehsilFilter, setTableTehsilFilter] = useState('');
  const [tableBlockFilter, setTableBlockFilter] = useState('');
  const [tableClusterFilter, setTableClusterFilter] = useState('');
  const [tableGpFilter, setTableGpFilter] = useState('');
  const [tableVillageFilter, setTableVillageFilter] = useState('');
  const [tableYearFilter, setTableYearFilter] = useState('');
  const [tableMonthFilter, setTableMonthFilter] = useState<number | ''>('');
  const [tableViewMode, setTableViewMode] = useState<'detailed' | 'summary'>('detailed');
  const [showTableGeoFilters, setShowTableGeoFilters] = useState(true);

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

  const orderedOrganizations = useMemo(
    () => sortByEntryOrder(organizations),
    [organizations]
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

  // Strict 9-level linked option lists (entry order preserved):
  // Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
  const projectChoices = cascadedGeo.projects;
  const stateChoices = cascadedGeo.states;
  const districtChoices = cascadedGeo.districts;
  const tehsilChoices = cascadedGeo.tehsils;
  const blockChoices = cascadedGeo.blocks;
  const clusterChoices = cascadedGeo.clusters;
  const gramPanchayatChoices = cascadedGeo.gramPanchayats;
  const villageChoices = cascadedGeo.villages;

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

  const handleBaselineProjectGeoChange = (next: ProjectGeoSelection) => {
    applyGeoState({
      organizationId: next.organizationId || '',
      organizationName: next.organizationName || '',
      projectId: next.projectId || '',
      projectName: next.projectName || '',
      stateName: next.stateName || '',
      districtName: next.districtName || '',
      tehsilName: next.tehsilName || '',
      blockName: next.blockName || '',
      clusterName: next.clusterName || '',
      gramPanchayat: next.gramPanchayat || '',
      villageName: next.villageName || '',
    });
    if (formNotice) setFormNotice(null);
  };

  // Keep active workspace Org / Project synced on load without clearing selected location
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

  const handleGeoFieldChange = (field: GeoHierarchyField, nextValue: string) => {
    if (field === 'organizationId' && orgLockActive) return;
    if (field === 'projectId' && projLockActive) return;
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

  // Populate form when editing an existing record
  const loadRecordForEdit = (rec: Form12DugwellRecord) => {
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

    setVillageCode(rec.villageCode || '');
    setWatershedName(rec.watershedName || '');
    setHydrologicalYear(formatYearFY(rec.hydrologicalYear) || getDefaultHydrologicalYear());
    setMonitoringFrequency(rec.monitoringFrequency || 'Monthly');
    setObserverName(rec.observerName || '');

    const loadedWells: DugwellBaselineRow[] =
      Array.isArray(rec.dugwellData?.baselineWells) &&
      rec.dugwellData.baselineWells.length > 0
        ? rec.dugwellData.baselineWells.map((w) => ({
            ...w,
            ownership:
              w.ownership ||
              (w.ownerName?.trim().toLowerCase() === 'community' ? 'Community' : ''),
          }))
        : createInitialBaselineWells(6);
    const loadedLogs =
      Array.isArray(rec.dugwellData?.measurementLogs) &&
      rec.dugwellData.measurementLogs.length > 0
        ? rec.dugwellData.measurementLogs
        : [];

    lastAutoLoadedGeoKeyRef.current = getFullGeoHierarchyKey(resolved);
    lastAutoLoadedFromRecordIdRef.current = rec.id;
    setActiveBaselineSourceId(rec.id);

    setBaselineWells(loadedWells);
    setMeasurementLogs(loadedLogs);
    setSavedBaselineRowCodes(
      collectBaselineCodes(loadedWells, {
        stateName: resolved.stateName || '',
        projectName: resolved.projectName || '',
        districtName: resolved.districtName || '',
        villageName: resolved.villageName || '',
      })
    );
    setUnlockedBaselineCodes(new Set());
    setSavedMeasurementRowCodes(collectSavedMeasurementCodes(loadedLogs));
    setUnlockedMeasurementCodes(new Set());
    const firstDatedLog = loadedLogs.find((l) => getObservationMonth(l.observationDateTime));
    const initialMonth = firstDatedLog
      ? getObservationMonth(firstDatedLog.observationDateTime)
      : null;
    setSelectedEntryMonth(initialMonth || '');
    setSelectedEntrySeason(initialMonth ? getSeasonFromMonth(initialMonth)?.key || '' : '');
    setPreMonsoonOverride(
      rec.preMonsoonAvgBglM !== null && rec.preMonsoonAvgBglM !== undefined
        ? String(rec.preMonsoonAvgBglM)
        : ''
    );
    setPostMonsoonOverride(
      rec.postMonsoonAvgBglM !== null && rec.postMonsoonAvgBglM !== undefined
        ? String(rec.postMonsoonAvgBglM)
        : ''
    );
    setDrySiltedOverride(
      typeof rec.totalDrySiltedWells === 'number' && rec.totalDrySiltedWells > 0
        ? String(rec.totalDrySiltedWells)
        : ''
    );
    setObserverSignature(rec.observerSignature || '');
    setVerifiedBy(rec.verifiedBy || '');
    setShowBaselineView(isBaselineInventoryRecord(rec));
    setShowReportView(false);
    setFormNotice(null);

    if (hideEntryForm && onShowEntryForm) {
      onShowEntryForm();
    }
  };

  useEffect(() => {
    if (externalEditRecord) {
      loadRecordForEdit(externalEditRecord);
      onClearExternalEdit?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalEditRecord]);

  const resetForm = () => {
    setEditingId(null);
    setVillageCode('');
    setWatershedName('');
    setHydrologicalYear('');
    setMonitoringFrequency('Monthly');
    setSelectedEntryMonth('');
    setSelectedEntrySeason('');
    setObserverName('');
    setBaselineWells(createInitialBaselineWells(6));
    setMeasurementLogs([]);
    setSavedBaselineRowCodes(new Set());
    setUnlockedBaselineCodes(new Set());
    setSavedMeasurementRowCodes(new Set());
    setUnlockedMeasurementCodes(new Set());
    lastAutoLoadedGeoKeyRef.current = '';
    lastAutoLoadedFromRecordIdRef.current = null;
    setActiveBaselineSourceId(null);
    setPreMonsoonOverride('');
    setPostMonsoonOverride('');
    setDrySiltedOverride('');
    setObserverSignature('');
    setVerifiedBy('');
    setFormNotice(null);
  };

  // Lookup map for well static parameters
  const wellLookup = useMemo(() => {
    const map = new Map<string, DugwellBaselineRow>();
    for (const w of baselineWells) {
      const code = w.wellCode.trim().toUpperCase();
      if (code) map.set(code, w);
    }
    return map;
  }, [baselineWells]);

  const wellCodeOptions = useMemo(
    () => dedupeStrings(baselineWells.map((w) => w.wellCode)),
    [baselineWells]
  );

  // Saved Form 12 records matching the selected Project & Geography that contain baseline wells
  // Saved Form 12 records matching the full selected Project & Geography Hierarchy that contain baseline wells
  const matchingSavedBaselineRecords = useMemo(() => {
    if (!selectedVillage.trim()) return [];
    const scored: Array<{ rec: Form12DugwellRecord; score: number }> = [];
    for (const rec of dugwellLogs) {
      if (editingId && rec.id === editingId) continue;
      const wells = rec.dugwellData?.baselineWells;
      if (!Array.isArray(wells) || !wells.some(hasPopulatedBaselineWell)) continue;
      const score = getGeoHierarchyMatchScore(rec, geoSelection);
      if (score === null) continue;
      scored.push({ rec, score });
    }
    return scored
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (b.rec.createdAt || '').localeCompare(a.rec.createdAt || '');
      })
      .map((item) => item.rec);
  }, [dugwellLogs, selectedVillage, geoSelection, editingId]);

  // Saved Geography Hierarchies with populated baseline well inventories (for quick opening in Water Level Measurement Log)
  const savedBaselineLocations = useMemo(() => {
    const byGeoKey = new Map<
      string,
      { rec: Form12DugwellRecord; geoKey: string; label: string; wellCount: number }
    >();
    const sorted = [...dugwellLogs].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );

    for (const rec of sorted) {
      if (isOrgScopedWorkspace && activeOrganization && rec.organizationId && rec.organizationId !== activeOrganization.id) {
        continue;
      }
      if (isProjectScopedWorkspace && activeProject && rec.projectId && rec.projectId !== activeProject.id) {
        continue;
      }
      if (
        allowedVillages &&
        !canAccessVillage(
          profile?.role,
          allowedVillages,
          rec.village || rec.villageName || ''
        )
      ) {
        continue;
      }
      const wells = rec.dugwellData?.baselineWells;
      if (!Array.isArray(wells)) continue;
      const populatedCount = wells.filter(hasPopulatedBaselineWell).length;
      if (populatedCount === 0) continue;

      const key = getFullGeoHierarchyKey(rec);
      if (byGeoKey.has(key)) continue;
      byGeoKey.set(key, {
        rec,
        geoKey: key,
        label: formatGeoHierarchyBreadcrumb(rec) || rec.village || 'Saved Location',
        wellCount: populatedCount,
      });
    }

    return Array.from(byGeoKey.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [
    dugwellLogs,
    isOrgScopedWorkspace,
    activeOrganization,
    isProjectScopedWorkspace,
    activeProject,
    allowedVillages,
    profile,
  ]);

  const activeBaselineSourceRecord = useMemo(
    () =>
      activeBaselineSourceId
        ? dugwellLogs.find((r) => r.id === activeBaselineSourceId) || null
        : null,
    [activeBaselineSourceId, dugwellLogs]
  );

  const handleLoadBaselineFromRecord = (rec: Form12DugwellRecord, applyRecordGeo = false) => {
    const rawWells = rec.dugwellData?.baselineWells || [];
    const incomingWells: DugwellBaselineRow[] = rawWells
      .filter(hasPopulatedBaselineWell)
      .map((w) => ({
        ...w,
        ownership:
          w.ownership ||
          (w.ownerName?.trim().toLowerCase() === 'community' ? 'Community' : ''),
      }));
    if (incomingWells.length === 0) return;

    let geoForCodes = {
      stateName: selectedState,
      projectName: geoSelection.projectName,
      districtName: selectedDistrict,
      villageName: selectedVillage,
    };

    if (applyRecordGeo) {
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
          clusterName: rec.clusterName || rec.cluster || '',
          gramPanchayat: rec.gramPanchayat || '',
          villageName: rec.villageName || rec.village || '',
        },
        allowedVillages,
        fallbackDropdowns,
        lockedFields,
      });
      applyGeoState(resolved);
      lastAutoLoadedGeoKeyRef.current = getFullGeoHierarchyKey(resolved);
      geoForCodes = {
        stateName: resolved.stateName || '',
        projectName: resolved.projectName || '',
        districtName: resolved.districtName || '',
        villageName: resolved.villageName || '',
      };
    } else {
      lastAutoLoadedGeoKeyRef.current = getFullGeoHierarchyKey(geoSelection);
    }

    lastAutoLoadedFromRecordIdRef.current = rec.id;
    setActiveBaselineSourceId(rec.id);

    const parapetByCode = new Map<string, string>();
    incomingWells.forEach((w) => {
      const code = w.wellCode.trim().toUpperCase();
      if (code && w.parapetHeightM.trim()) {
        parapetByCode.set(code, w.parapetHeightM.trim());
      }
    });

    setBaselineWells(incomingWells);
    setSavedBaselineRowCodes(collectBaselineCodes(incomingWells, geoForCodes));
    setUnlockedBaselineCodes(new Set());
    setMeasurementLogs((logs) =>
      logs.map((row) => {
        const code = row.wellCode.trim().toUpperCase();
        const syncedParapet = code ? parapetByCode.get(code) : undefined;
        return syncedParapet && !row.parapetHeightM.trim()
          ? { ...row, parapetHeightM: syncedParapet }
          : row;
      })
    );

    const breadcrumb = formatGeoHierarchyBreadcrumb(rec) || rec.village;
    showToast(
      'success',
      `Opened ${incomingWells.length} saved well${incomingWells.length === 1 ? '' : 's'} for ${breadcrumb}.`
    );
  };

  // Automatically keep every Well Code generated from State, Project, District, Village & Owner Name
  useEffect(() => {
    const renameMap = new Map<string, string>();
    let changed = false;

    const nextWells = baselineWells.map((well, idx) => {
      const nextCode = buildAutoWellCode(
        {
          stateName: selectedState,
          projectName: geoSelection.projectName,
          districtName: selectedDistrict,
          villageName: selectedVillage,
          ownerName: well.ownerName,
        },
        idx
      );
      if (nextCode !== well.wellCode) {
        changed = true;
        const oldUpper = well.wellCode.trim().toUpperCase();
        if (oldUpper && nextCode) {
          renameMap.set(oldUpper, nextCode);
        }
        return { ...well, wellCode: nextCode };
      }
      return well;
    });

    if (!changed) return;
    setBaselineWells(nextWells);
    if (renameMap.size > 0) {
      setSavedBaselineRowCodes((prev) => renameSetKeys(prev, renameMap));
      setUnlockedBaselineCodes((prev) => renameSetKeys(prev, renameMap));
      setSavedMeasurementRowCodes((prev) => renameSetKeys(prev, renameMap));
      setUnlockedMeasurementCodes((prev) => renameSetKeys(prev, renameMap));
      setMeasurementLogs((logs) =>
        logs.map((m) => {
          const mapped = renameMap.get(m.wellCode.trim().toUpperCase());
          return mapped ? { ...m, wellCode: mapped } : m;
        })
      );
    }
  }, [
    selectedState,
    geoSelection.projectName,
    selectedDistrict,
    selectedVillage,
    baselineWells,
  ]);

  // Auto-load (or cleanly clear stale) saved baseline wells when full 9-level Project & Geography Hierarchy changes
  useEffect(() => {
    if (editingId) return;
    if (!selectedVillage.trim()) {
      if (lastAutoLoadedFromRecordIdRef.current !== null) {
        setBaselineWells(createInitialBaselineWells(6));
        setMeasurementLogs([]);
        setSavedBaselineRowCodes(new Set());
        setUnlockedBaselineCodes(new Set());
        setSavedMeasurementRowCodes(new Set());
        setUnlockedMeasurementCodes(new Set());
        lastAutoLoadedFromRecordIdRef.current = null;
        setActiveBaselineSourceId(null);
      }
      lastAutoLoadedGeoKeyRef.current = '';
      return;
    }

    const geoKey = getFullGeoHierarchyKey(geoSelection);
    const latestRec = matchingSavedBaselineRecords[0] || null;
    const isGeoChanged = lastAutoLoadedGeoKeyRef.current !== geoKey;

    if (isGeoChanged) {
      lastAutoLoadedGeoKeyRef.current = geoKey;
      if (latestRec) {
        const incomingWells: DugwellBaselineRow[] = (
          latestRec.dugwellData?.baselineWells || []
        )
          .filter(hasPopulatedBaselineWell)
          .map((w) => ({
            ...w,
            ownership:
              w.ownership ||
              (w.ownerName?.trim().toLowerCase() === 'community' ? 'Community' : ''),
          }));
        if (incomingWells.length > 0) {
          setBaselineWells(incomingWells);
          setSavedBaselineRowCodes(
            collectBaselineCodes(incomingWells, {
              stateName: selectedState,
              projectName: geoSelection.projectName,
              districtName: selectedDistrict,
              villageName: selectedVillage,
            })
          );
          setUnlockedBaselineCodes(new Set());
          setSavedMeasurementRowCodes(new Set());
          setUnlockedMeasurementCodes(new Set());
          lastAutoLoadedFromRecordIdRef.current = latestRec.id;
          setActiveBaselineSourceId(latestRec.id);
        }
      } else if (lastAutoLoadedFromRecordIdRef.current !== null) {
        // Clear stale wells loaded from a previous geography so they never leak into a new village
        setBaselineWells(createInitialBaselineWells(6));
        setMeasurementLogs([]);
        setSavedBaselineRowCodes(new Set());
        setUnlockedBaselineCodes(new Set());
        setSavedMeasurementRowCodes(new Set());
        setUnlockedMeasurementCodes(new Set());
        lastAutoLoadedFromRecordIdRef.current = null;
        setActiveBaselineSourceId(null);
      }
      return;
    }

    // Handle async arrival of saved baseline records after the user already selected the geography
    if (lastAutoLoadedFromRecordIdRef.current === null && latestRec) {
      const hasManualWellEntries = baselineWells.some(
        (w) =>
          w.ownerName.trim() ||
          w.gpsCoordinates.trim() ||
          w.totalDepthFromMpM.trim() ||
          w.parapetHeightM.trim() ||
          w.wellDiameterM.trim() ||
          Boolean(w.liningType) ||
          Boolean(w.pumpingMode)
      );
      if (!hasManualWellEntries) {
        const incomingWells: DugwellBaselineRow[] = (
          latestRec.dugwellData?.baselineWells || []
        )
          .filter(hasPopulatedBaselineWell)
          .map((w) => ({
            ...w,
            ownership:
              w.ownership ||
              (w.ownerName?.trim().toLowerCase() === 'community' ? 'Community' : ''),
          }));
        if (incomingWells.length > 0) {
          setBaselineWells(incomingWells);
          setSavedBaselineRowCodes(
            collectBaselineCodes(incomingWells, {
              stateName: selectedState,
              projectName: geoSelection.projectName,
              districtName: selectedDistrict,
              villageName: selectedVillage,
            })
          );
          setUnlockedBaselineCodes(new Set());
          lastAutoLoadedFromRecordIdRef.current = latestRec.id;
          setActiveBaselineSourceId(latestRec.id);
        }
      }
    }
  }, [
    editingId,
    geoSelection,
    selectedState,
    selectedDistrict,
    selectedVillage,
    matchingSavedBaselineRecords,
    baselineWells,
  ]);

  // Keep Water Level Measurement Log rows strictly 1-to-1 with linked Well Codes (no extra blank rows)
  useEffect(() => {
    const desiredCodes = dedupeStrings(baselineWells.map((w) => w.wellCode));

    const alreadySynced =
      measurementLogs.length === desiredCodes.length &&
      measurementLogs.every(
        (row, i) =>
          row.wellCode.trim().toUpperCase() === desiredCodes[i].toUpperCase() &&
          row.srNo === i + 1
      );

    if (alreadySynced) return;

    const existingByCode = new Map<string, DugwellMeasurementRow>();
    measurementLogs.forEach((row) => {
      const key = row.wellCode.trim().toUpperCase();
      if (key && !existingByCode.has(key)) {
        existingByCode.set(key, row);
      }
    });

    const defaultMonth =
      selectedEntryMonth !== ''
        ? selectedEntryMonth
        : selectedEntrySeason
          ? DUGWELL_SEASONS.find((s) => s.key === selectedEntrySeason)?.months[0] || null
          : null;

    const nextLogs: DugwellMeasurementRow[] = desiredCodes.map((code, idx) => {
      const upper = code.toUpperCase();
      const matchedWell = wellLookup.get(upper);
      const existing = existingByCode.get(upper);
      if (existing) {
        return {
          ...existing,
          srNo: idx + 1,
          wellCode: code,
          parapetHeightM: existing.parapetHeightM || matchedWell?.parapetHeightM || '',
        };
      }
      return {
        srNo: idx + 1,
        wellCode: code,
        observationDateTime: defaultMonth
          ? buildDateTimeForMonth(defaultMonth, hydrologicalYear)
          : '',
        depthToWaterMpM: '',
        parapetHeightM: matchedWell?.parapetHeightM || '',
        waterLevelBglM: '',
        waterColumnM: '',
        wellStatus: '',
        waterQualityRemarks: '',
      };
    });

    setMeasurementLogs(nextLogs);
  }, [
    baselineWells,
    measurementLogs,
    wellLookup,
    selectedEntryMonth,
    selectedEntrySeason,
    hydrologicalYear,
  ]);

  // Baseline Well row updaters (synced with linked Water Level Measurement Log rows)
  const updateBaselineWell = (
    idx: number,
    field: keyof DugwellBaselineRow,
    value: string
  ) => {
    const prevRow = baselineWells[idx];
    if (!prevRow) return;

    const nextRow: DugwellBaselineRow = { ...prevRow, [field]: value };

    // Auto-fill Owner Name when Ownership = Community; clear when switched back to Individual
    if (field === 'ownership') {
      if (value === 'Community') {
        nextRow.ownerName = 'Community';
      } else if (prevRow.ownerName.trim().toLowerCase() === 'community') {
        nextRow.ownerName = '';
      }
    }

    const oldCode = prevRow.wellCode.trim().toUpperCase();
    const nextCode = buildAutoWellCode(
      {
        stateName: selectedState,
        projectName: geoSelection.projectName,
        districtName: selectedDistrict,
        villageName: selectedVillage,
        ownerName: nextRow.ownerName,
      },
      idx
    );
    nextRow.wellCode = nextCode;

    setBaselineWells((prev) => prev.map((row, i) => (i === idx ? nextRow : row)));

    // Keep linked measurement rows & lock/unlock states synchronized when Well Code updates
    if (oldCode && nextCode !== prevRow.wellCode) {
      const codeRename = new Map<string, string>([[oldCode, nextCode.toUpperCase()]]);
      setSavedBaselineRowCodes((prev) => renameSetKeys(prev, codeRename));
      setUnlockedBaselineCodes((prev) => renameSetKeys(prev, codeRename));
      setSavedMeasurementRowCodes((prev) => renameSetKeys(prev, codeRename));
      setUnlockedMeasurementCodes((prev) => renameSetKeys(prev, codeRename));
      setMeasurementLogs((logs) =>
        logs.map((m) =>
          m.wellCode.trim().toUpperCase() === oldCode ? { ...m, wellCode: nextCode } : m
        )
      );
    }

    // If parapetHeightM updated, sync to linked measurement rows that are blank or matched the previous baseline value
    if (field === 'parapetHeightM') {
      const targetCode = (nextCode || prevRow.wellCode).trim().toUpperCase();
      if (targetCode) {
        setMeasurementLogs((logs) =>
          logs.map((m) =>
            m.wellCode.trim().toUpperCase() === targetCode &&
            (!m.parapetHeightM || m.parapetHeightM === prevRow.parapetHeightM)
              ? { ...m, parapetHeightM: value }
              : m
          )
        );
      }
    }
  };

  const addBaselineWellRow = () => {
    if (baselineWells.length >= 20) return;
    setBaselineWells((prev) => [
      ...prev,
      {
        wellCode: '',
        ownership: '',
        ownerName: '',
        gpsCoordinates: '',
        yearOfConst: '',
        wellDiameterM: '',
        parapetHeightM: '',
        totalDepthFromMpM: '',
        liningType: '',
        pumpingMode: '',
      },
    ]);
  };

  const removeBaselineWellRow = (idx: number) => {
    if (baselineWells.length <= 1) return;
    const removedCode = baselineWells[idx]?.wellCode.trim().toUpperCase() || '';
    setBaselineWells((prev) => prev.filter((_, i) => i !== idx));
    if (removedCode) {
      setSavedBaselineRowCodes((prev) => {
        if (!prev.has(removedCode)) return prev;
        const next = new Set(prev);
        next.delete(removedCode);
        return next;
      });
      setUnlockedBaselineCodes((prev) => {
        if (!prev.has(removedCode)) return prev;
        const next = new Set(prev);
        next.delete(removedCode);
        return next;
      });
      setSavedMeasurementRowCodes((prev) => {
        if (!prev.has(removedCode)) return prev;
        const next = new Set(prev);
        next.delete(removedCode);
        return next;
      });
      setUnlockedMeasurementCodes((prev) => {
        if (!prev.has(removedCode)) return prev;
        const next = new Set(prev);
        next.delete(removedCode);
        return next;
      });
    }
  };

  const handleConfirmCaptcha = async () => {
    const action = captchaAction;
    if (!action) return;
    setCaptchaAction(null);

    if (action.kind === 'edit_record') {
      loadRecordForEdit(action.record);
      return;
    }

    if (action.kind === 'delete_record') {
      await onDelete(action.record.id);
      return;
    }

    if (action.kind === 'edit_baseline') {
      const code = action.wellCode.trim().toUpperCase();
      if (code) {
        setUnlockedBaselineCodes((prev) => {
          const next = new Set(prev);
          next.add(code);
          return next;
        });
      }
      showToast('success', `Unlocked baseline well ${action.wellCode} for editing.`);
      return;
    }

    if (action.kind === 'delete_baseline') {
      const targetIdx = action.wellCode
        ? baselineWells.findIndex(
            (w) => w.wellCode.trim().toUpperCase() === action.wellCode.trim().toUpperCase()
          )
        : action.idx;
      if (targetIdx >= 0 && baselineWells.length > 1) {
        removeBaselineWellRow(targetIdx);
        showToast('success', `Deleted baseline well ${action.wellCode || `Row ${targetIdx + 1}`}.`);
      }
      return;
    }

    if (action.kind === 'edit_measurement') {
      const code = action.wellCode.trim().toUpperCase();
      if (code) {
        setUnlockedMeasurementCodes((prev) => {
          const next = new Set(prev);
          next.add(code);
          return next;
        });
      }
      showToast('success', `Unlocked reading for well ${action.wellCode} for editing.`);
      return;
    }

    if (action.kind === 'delete_measurement') {
      const code = action.wellCode.trim().toUpperCase();
      if (!code) return;
      setMeasurementLogs((prev) =>
        prev.map((row) =>
          row.wellCode.trim().toUpperCase() === code
            ? {
                ...row,
                depthToWaterMpM: '',
                waterLevelBglM: '',
                waterColumnM: '',
                wellStatus: '',
                waterQualityRemarks: '',
              }
            : row
        )
      );
      setSavedMeasurementRowCodes((prev) => {
        if (!prev.has(code)) return prev;
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
      setUnlockedMeasurementCodes((prev) => {
        if (!prev.has(code)) return prev;
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
      showToast('success', `Cleared saved reading for well ${action.wellCode}.`);
    }
  };

  // Linked Month & Monsoon Season selectors (Section 1 & Water Level Measurement Log)
  const handleEntryMonthChange = (rawVal: string) => {
    if (!rawVal) {
      setSelectedEntryMonth('');
      setSelectedEntrySeason('');
      return;
    }
    const monthNum = Number(rawVal);
    if (!Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) return;
    setSelectedEntryMonth(monthNum);
    const linkedSeason = getSeasonFromMonth(monthNum);
    if (linkedSeason) {
      setSelectedEntrySeason(linkedSeason.key);
    }
    // Apply the selected month directly to the whole Water Level Measurement Log table
    setMeasurementLogs((prev) =>
      prev.map((row) => ({
        ...row,
        observationDateTime: buildDateTimeForMonth(
          monthNum,
          hydrologicalYear,
          row.observationDateTime
        ),
      }))
    );
  };

  const handleEntrySeasonChange = (rawVal: string) => {
    const nextSeason = rawVal as DugwellSeasonKey | '';
    setSelectedEntrySeason(nextSeason);
    if (!nextSeason) return;
    const season = DUGWELL_SEASONS.find((s) => s.key === nextSeason);
    if (
      season &&
      selectedEntryMonth !== '' &&
      !season.months.includes(selectedEntryMonth)
    ) {
      setSelectedEntryMonth('');
    }
  };

  const handleHydrologicalYearChange = (nextYear: string) => {
    setHydrologicalYear(nextYear);
    if (!nextYear.trim()) return;
    // Keep all rows' year locked to the selected Hydrological Year
    setMeasurementLogs((prev) =>
      prev.map((row) => {
        const targetMonth =
          selectedEntryMonth !== ''
            ? selectedEntryMonth
            : getObservationMonth(row.observationDateTime);
        if (!targetMonth) return row;
        return {
          ...row,
          observationDateTime: buildDateTimeForMonth(
            targetMonth,
            nextYear,
            row.observationDateTime
          ),
        };
      })
    );
  };

  // Measurement Log row updaters
  const updateMeasurementRow = (
    idx: number,
    field: keyof DugwellMeasurementRow,
    value: string
  ) => {
    setMeasurementLogs((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const updated = { ...row, [field]: value };
        if (field === 'wellCode') {
          const matchedWell = wellLookup.get(value.trim().toUpperCase());
          if (matchedWell && matchedWell.parapetHeightM) {
            updated.parapetHeightM = matchedWell.parapetHeightM;
          }
          // Auto-link selected Month / Monsoon Season when choosing a well in a fresh row
          if (value.trim() && !updated.observationDateTime.trim()) {
            const defaultMonth =
              selectedEntryMonth !== ''
                ? selectedEntryMonth
                : selectedEntrySeason
                  ? DUGWELL_SEASONS.find((s) => s.key === selectedEntrySeason)?.months[0] || null
                  : null;
            if (defaultMonth) {
              updated.observationDateTime = buildDateTimeForMonth(
                defaultMonth,
                hydrologicalYear
              );
            }
          }
        }
        return updated;
      })
    );
  };

  // Live Hydrogeological Computations for Section 3 & Section 4
  const liveStats = useMemo(() => {
    const populatedWells = baselineWells.filter(
      (w) =>
        w.ownerName.trim() ||
        w.gpsCoordinates.trim() ||
        w.totalDepthFromMpM.trim() ||
        w.parapetHeightM.trim() ||
        w.wellDiameterM.trim() ||
        w.liningType ||
        w.pumpingMode
    );

    const seasonBgls: Record<DugwellSeasonKey, number[]> = {
      pre_monsoon: [],
      monsoon: [],
      post_monsoon: [],
      winter: [],
    };
    const seasonCounts: Record<DugwellSeasonKey, number> = {
      pre_monsoon: 0,
      monsoon: 0,
      post_monsoon: 0,
      winter: 0,
    };
    const dryWellCodes = new Set<string>();
    let loggedMeasurements = 0;

    measurementLogs.forEach((row) => {
      const hasData =
        Boolean(row.wellCode.trim()) &&
        (Boolean(row.depthToWaterMpM.trim()) ||
          Boolean(row.observationDateTime.trim()) ||
          Boolean(row.wellStatus));
      if (!hasData) return;
      loggedMeasurements += 1;

      const { waterLevelBgl, waterColumn } = computeRowDerivedValues(row, wellLookup);
      const season = getSeasonFromDateTime(row.observationDateTime);
      if (season) {
        seasonCounts[season.key] += 1;
        if (waterLevelBgl !== null) {
          seasonBgls[season.key].push(waterLevelBgl);
        }
      }

      if (
        row.wellStatus === 'Dry' ||
        row.wellStatus === 'Silted' ||
        (waterColumn !== null && waterColumn <= 0)
      ) {
        dryWellCodes.add(row.wellCode.trim().toUpperCase() || `ROW-${row.srNo}`);
      }
    });

    const avgOrNull = (arr: number[]) =>
      arr.length > 0 ? Number((arr.reduce((s, n) => s + n, 0) / arr.length).toFixed(2)) : null;

    const autoPreAvg = avgOrNull(seasonBgls.pre_monsoon);
    const autoMonsoonAvg = avgOrNull(seasonBgls.monsoon);
    const autoPostAvg = avgOrNull(seasonBgls.post_monsoon);
    const autoWinterAvg = avgOrNull(seasonBgls.winter);
    const autoDryCount = dryWellCodes.size;

    const effectivePreAvg = parseNumeric(preMonsoonOverride) ?? autoPreAvg;
    const effectivePostAvg = parseNumeric(postMonsoonOverride) ?? autoPostAvg;
    const effectiveNetRise =
      effectivePreAvg !== null && effectivePostAvg !== null
        ? Number((effectivePreAvg - effectivePostAvg).toFixed(2))
        : null;
    const effectiveDryCount =
      parseNumeric(drySiltedOverride) !== null
        ? Math.max(0, Math.round(Number(drySiltedOverride)))
        : autoDryCount;

    return {
      populatedWellsCount: populatedWells.length,
      loggedMeasurements,
      autoPreAvg,
      autoMonsoonAvg,
      autoPostAvg,
      autoWinterAvg,
      seasonAverages: {
        pre_monsoon: autoPreAvg,
        monsoon: autoMonsoonAvg,
        post_monsoon: autoPostAvg,
        winter: autoWinterAvg,
      } as Record<DugwellSeasonKey, number | null>,
      seasonCounts,
      autoDryCount,
      effectivePreAvg,
      effectivePostAvg,
      effectiveNetRise,
      effectiveDryCount,
    };
  }, [
    baselineWells,
    measurementLogs,
    wellLookup,
    preMonsoonOverride,
    postMonsoonOverride,
    drySiltedOverride,
  ]);

  const normalizeOwnershipKey = (raw: string | undefined | null, ownerName?: string): string => {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean === 'community' || clean === 'individual') return clean;
    if (String(ownerName || '').trim().toLowerCase() === 'community') return 'community';
    return clean;
  };

  const formatOwnershipLabel = (key: string): string => {
    if (key === 'community') return 'Community';
    if (key === 'individual') return 'Individual';
    return 'Unspecified';
  };

  const getMonthLabel = (monthNum: number | null): string => {
    if (!monthNum) return '';
    return DUGWELL_MONTHS.find((m) => m.value === monthNum)?.name || `Month ${monthNum}`;
  };

  const hasSubstantiveReadingValue = (m: DugwellMeasurementRow): boolean =>
    Boolean(
      m.depthToWaterMpM?.trim() ||
        m.waterLevelBglM?.trim() ||
        m.waterColumnM?.trim() ||
        m.wellStatus?.trim() ||
        m.waterQualityRemarks?.trim()
    );

  // Detect duplicate (Village + Well Code + Ownership + Hydrological Year + Month) conflicts
  const measurementDuplicateInfo = useMemo(() => {
    type DuplicateConflict = {
      rowIndex: number;
      wellCode: string;
      ownershipKey: string;
      ownershipLabel: string;
      village: string;
      yearFY: string;
      monthNum: number;
      monthLabel: string;
      source: 'saved' | 'in_form';
      isBlocking: boolean;
      existingObserver?: string;
    };

    const byRowIndex = new Map<number, DuplicateConflict>();
    const blockingConflicts: DuplicateConflict[] = [];
    const infoConflicts: DuplicateConflict[] = [];

    if (showBaselineView) {
      return { byRowIndex, blockingConflicts, infoConflicts };
    }

    const activeVillage = selectedVillage.trim();
    const activeVillageNorm = normalizeGeoToken(activeVillage);
    const activeYearFY = formatYearFY(hydrologicalYear);
    if (!activeVillageNorm || !activeYearFY) {
      return { byRowIndex, blockingConflicts, infoConflicts };
    }

    // Index existing saved measurement readings for the same village & hydrological year
    const savedIndex = new Map<
      string,
      { observerName: string; ownershipKey: string; recId: string }
    >();

    for (const rec of dugwellLogs) {
      if (editingId && rec.id === editingId) continue;
      const recVillageNorm = normalizeGeoToken(rec.village || rec.villageName);
      if (recVillageNorm !== activeVillageNorm) continue;
      const recYearFY = formatYearFY(rec.hydrologicalYear);
      if (!recYearFY || recYearFY !== activeYearFY) continue;

      const recWellMap = new Map<string, DugwellBaselineRow>();
      for (const w of rec.dugwellData?.baselineWells || []) {
        const code = (w.wellCode || '').trim().toUpperCase();
        if (code) recWellMap.set(code, w);
      }

      const recLogs = rec.dugwellData?.measurementLogs || [];
      const fallbackMonth =
        recLogs.map((l) => getObservationMonth(l.observationDateTime)).find((m) => m !== null) ||
        null;

      for (const savedRow of recLogs) {
        if (!hasSubstantiveReadingValue(savedRow)) continue;
        const code = (savedRow.wellCode || '').trim().toUpperCase();
        if (!code) continue;
        const mNum = getObservationMonth(savedRow.observationDateTime) ?? fallbackMonth;
        if (!mNum) continue;
        const matchedWell = recWellMap.get(code);
        const ownershipKey = normalizeOwnershipKey(matchedWell?.ownership, matchedWell?.ownerName);
        const key = `${activeVillageNorm}|${code}|${ownershipKey}|${recYearFY}|${mNum}`;
        if (!savedIndex.has(key)) {
          savedIndex.set(key, {
            observerName: rec.observerName || '',
            ownershipKey,
            recId: rec.id,
          });
        }
        // Also index wildcard ownership fallback for legacy rows missing ownership metadata
        if (!ownershipKey) {
          const legacyKey = `${activeVillageNorm}|${code}||${recYearFY}|${mNum}`;
          if (!savedIndex.has(legacyKey)) {
            savedIndex.set(legacyKey, {
              observerName: rec.observerName || '',
              ownershipKey: '',
              recId: rec.id,
            });
          }
        }
      }
    }

    // Track populated rows inside the current form to prevent duplicate rows within a single save
    const seenInForm = new Map<string, number>();

    measurementLogs.forEach((row, idx) => {
      const code = (row.wellCode || '').trim().toUpperCase();
      if (!code) return;
      const monthNum =
        selectedEntryMonth !== ''
          ? selectedEntryMonth
          : getObservationMonth(row.observationDateTime);
      if (!monthNum) return;

      const matchedWell = wellLookup.get(code);
      const ownershipKey = normalizeOwnershipKey(matchedWell?.ownership, matchedWell?.ownerName);
      const ownershipLabel = formatOwnershipLabel(ownershipKey);
      const monthLabel = getMonthLabel(monthNum);
      const hasReading = hasSubstantiveReadingValue(row);

      const exactKey = `${activeVillageNorm}|${code}|${ownershipKey}|${activeYearFY}|${monthNum}`;
      const legacySavedKey = `${activeVillageNorm}|${code}||${activeYearFY}|${monthNum}`;
      const savedHit =
        savedIndex.get(exactKey) || (ownershipKey ? savedIndex.get(legacySavedKey) : undefined);

      if (savedHit) {
        const conflict: DuplicateConflict = {
          rowIndex: idx,
          wellCode: row.wellCode.trim(),
          ownershipKey,
          ownershipLabel,
          village: activeVillage,
          yearFY: activeYearFY,
          monthNum,
          monthLabel,
          source: 'saved',
          isBlocking: hasReading,
          existingObserver: savedHit.observerName,
        };
        byRowIndex.set(idx, conflict);
        if (hasReading) {
          blockingConflicts.push(conflict);
        } else {
          infoConflicts.push(conflict);
        }
        return;
      }

      if (hasReading) {
        const firstIdx = seenInForm.get(exactKey);
        if (firstIdx !== undefined) {
          const conflict: DuplicateConflict = {
            rowIndex: idx,
            wellCode: row.wellCode.trim(),
            ownershipKey,
            ownershipLabel,
            village: activeVillage,
            yearFY: activeYearFY,
            monthNum,
            monthLabel,
            source: 'in_form',
            isBlocking: true,
          };
          byRowIndex.set(idx, conflict);
          blockingConflicts.push(conflict);
        } else {
          seenInForm.set(exactKey, idx);
        }
      }
    });

    return { byRowIndex, blockingConflicts, infoConflicts };
  }, [
    showBaselineView,
    selectedVillage,
    hydrologicalYear,
    selectedEntryMonth,
    dugwellLogs,
    editingId,
    measurementLogs,
    wellLookup,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || submitting) return;

    const missingFields: string[] = [];
    if (!effectiveOrgId.trim()) missingFields.push('Organization');
    if (!effectiveProjectId.trim()) missingFields.push('Project');
    if (!selectedState.trim()) missingFields.push('State');
    if (!selectedDistrict.trim()) missingFields.push('District');
    if (!selectedTehsil.trim()) missingFields.push('Tehsil');
    if (!selectedBlock.trim()) missingFields.push('Block');
    if (!selectedCluster.trim()) missingFields.push('Cluster');
    if (!selectedGramPanchayat.trim()) missingFields.push('Gram Panchayat');
    const cleanVillage = selectedVillage.trim();
    if (!cleanVillage) missingFields.push('Village');
    if (!showBaselineView) {
      if (!hydrologicalYear.trim()) missingFields.push('Hydrological Year');
      if (!observerName.trim()) missingFields.push('Facilitator / Observer Name');
      if (selectedEntryMonth === '') missingFields.push('Monitoring Month');
      if (!selectedEntrySeason) missingFields.push('Monsoon Season');
    }

    if (missingFields.length > 0) {
      setFormNotice({
        type: 'error',
        message: `Please fill all required (*) fields before saving: ${missingFields.join(', ')}.`,
      });
      return;
    }

    // Prevent duplicate well measurement entries for the same Village + Well Code + Ownership + Year + Month
    if (!showBaselineView && measurementDuplicateInfo.blockingConflicts.length > 0) {
      const sample = measurementDuplicateInfo.blockingConflicts
        .slice(0, 3)
        .map(
          (c) =>
            `${c.wellCode} (${c.ownershipLabel}) — ${c.village}, ${c.monthLabel} ${c.yearFY}`
        )
        .join('; ');
      const extra =
        measurementDuplicateInfo.blockingConflicts.length > 3
          ? ` (+${measurementDuplicateInfo.blockingConflicts.length - 3} more)`
          : '';
      const msg = `Duplicate entry blocked: Data is already recorded for this well in the same village, month, and year (${sample}${extra}).`;
      setFormNotice({ type: 'error', message: msg });
      showToast('error', msg);
      return;
    }

    // Materialize computed values into measurement rows before persisting
    const computedLogs: DugwellMeasurementRow[] = measurementLogs.map((row, i) => {
      const { waterLevelBgl, waterColumn } = computeRowDerivedValues(row, wellLookup);
      return {
        ...row,
        srNo: i + 1,
        waterLevelBglM: waterLevelBgl !== null ? waterLevelBgl.toFixed(2) : '',
        waterColumnM: waterColumn !== null ? waterColumn.toFixed(2) : '',
      };
    });

    const recordPayload: Form12DugwellRecord = {
      id: editingId || `dugwell_${Date.now()}`,
      organizationId: selectedOrgId || undefined,
      organizationName: selectedOrgName || undefined,
      projectId: selectedProjectId || undefined,
      projectName: selectedProjectName || undefined,
      stateName: selectedState.trim(),
      districtName: selectedDistrict.trim(),
      tehsilName: selectedTehsil.trim(),
      blockName: selectedBlock.trim(),
      clusterName: selectedCluster.trim(),
      villageName: cleanVillage,
      entryDate: new Date().toISOString().slice(0, 10),
      village: cleanVillage,
      villageCode: villageCode.trim(),
      gramPanchayat: selectedGramPanchayat.trim(),
      cluster: selectedCluster.trim(),
      watershedName: watershedName.trim(),
      hydrologicalYear: showBaselineView && !editingId ? '' : hydrologicalYear.trim(),
      monitoringFrequency,
      observerName: showBaselineView && !editingId ? '' : observerName.trim(),
      totalObservationWells: liveStats.populatedWellsCount,
      totalMeasurementsLogged: liveStats.loggedMeasurements,
      preMonsoonAvgBglM: liveStats.effectivePreAvg,
      postMonsoonAvgBglM: liveStats.effectivePostAvg,
      netSeasonalRiseM: liveStats.effectiveNetRise,
      totalDrySiltedWells: liveStats.effectiveDryCount,
      observerSignature: observerSignature.trim(),
      verifiedBy: verifiedBy.trim(),
      dugwellData: {
        baselineWells,
        measurementLogs: computedLogs,
      },
      createdAt: new Date().toISOString(),
    };

    setSubmitting(true);
    setFormNotice(null);
    try {
      if (editingId) {
        await onUpdate(recordPayload);
        showToast(
          'success',
          showBaselineView
            ? `Updated Observation Dugwell Baseline Inventory for ${cleanVillage}.`
            : `Updated Form 12 Dugwell Groundwater Sheet for ${cleanVillage}${hydrologicalYear ? ` (${hydrologicalYear})` : ''}.`
        );
        setEditingId(null);
        setSavedBaselineRowCodes(
          collectBaselineCodes(baselineWells, {
            stateName: selectedState,
            projectName: geoSelection.projectName,
            districtName: selectedDistrict,
            villageName: selectedVillage,
          })
        );
        setUnlockedBaselineCodes(new Set());
        setSavedMeasurementRowCodes(collectSavedMeasurementCodes(computedLogs));
        setUnlockedMeasurementCodes(new Set());
      } else {
        await onAdd(recordPayload);
        showToast(
          'success',
          showBaselineView
            ? `Saved Observation Dugwell Baseline Inventory for ${cleanVillage}.`
            : `Saved Form 12 Dugwell Groundwater Sheet for ${cleanVillage}${hydrologicalYear ? ` (${hydrologicalYear})` : ''}.`
        );
        resetForm();
      }
    } catch (err: any) {
      setFormNotice({
        type: 'error',
        message: err?.message || 'Failed to save Dugwell Monitoring sheet.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Classify saved Form 12 records into Baseline Inventory vs Water Level Measurement Log
  const hasPopulatedMeasurementRow = (m: DugwellMeasurementRow): boolean =>
    Boolean(
      m.observationDateTime?.trim() ||
        m.depthToWaterMpM?.trim() ||
        m.waterLevelBglM?.trim() ||
        m.waterColumnM?.trim() ||
        m.wellStatus?.trim() ||
        m.waterQualityRemarks?.trim()
    );

  const isBaselineInventoryRecord = (rec: Form12DugwellRecord): boolean => {
    const hasYear = Boolean((rec.hydrologicalYear || '').trim());
    const loggedCount = Number(rec.totalMeasurementsLogged) || 0;
    const hasReadingRows = (rec.dugwellData?.measurementLogs || []).some(
      hasPopulatedMeasurementRow
    );
    return !hasYear && loggedCount === 0 && !hasReadingRows;
  };

  const baselineSavedRecords = useMemo(
    () => dugwellLogs.filter((rec) => isBaselineInventoryRecord(rec)),
    [dugwellLogs]
  );

  const measurementLogSavedRecords = useMemo(
    () => dugwellLogs.filter((rec) => !isBaselineInventoryRecord(rec)),
    [dugwellLogs]
  );

  const activeSummaryRecords = showBaselineView
    ? baselineSavedRecords
    : measurementLogSavedRecords;

  // Cascading Project & Geography Filter Options derived from active saved records
  const matchOpt = (a: string | undefined, b: string) =>
    !b || normalizeGeoToken(a) === normalizeGeoToken(b);

  const tableGeoOptions = useMemo(() => {
    const recs = activeSummaryRecords;
    const orgs = dedupeStrings(recs.map((r) => r.organizationName || '')).sort();

    const afterOrg = recs.filter((r) => matchOpt(r.organizationName, tableOrgFilter));
    const projects = dedupeStrings(afterOrg.map((r) => r.projectName || '')).sort();

    const afterProject = afterOrg.filter((r) => matchOpt(r.projectName, tableProjectFilter));
    const states = dedupeStrings(afterProject.map((r) => r.stateName || '')).sort();

    const afterState = afterProject.filter((r) => matchOpt(r.stateName, tableStateFilter));
    const districts = dedupeStrings(afterState.map((r) => r.districtName || '')).sort();

    const afterDistrict = afterState.filter((r) => matchOpt(r.districtName, tableDistrictFilter));
    const tehsils = dedupeStrings(afterDistrict.map((r) => r.tehsilName || '')).sort();

    const afterTehsil = afterDistrict.filter((r) => matchOpt(r.tehsilName, tableTehsilFilter));
    const blocks = dedupeStrings(afterTehsil.map((r) => r.blockName || '')).sort();

    const afterBlock = afterTehsil.filter((r) => matchOpt(r.blockName, tableBlockFilter));
    const clusters = dedupeStrings(
      afterBlock.map((r) => r.cluster || r.clusterName || '')
    ).sort();

    const afterCluster = afterBlock.filter((r) =>
      matchOpt(r.cluster || r.clusterName, tableClusterFilter)
    );
    const gps = dedupeStrings(afterCluster.map((r) => r.gramPanchayat || '')).sort();

    const afterGp = afterCluster.filter((r) => matchOpt(r.gramPanchayat, tableGpFilter));
    const villages = dedupeStrings(afterGp.map((r) => r.village || '')).sort();

    return {
      orgs,
      projects,
      states,
      districts,
      tehsils,
      blocks,
      clusters,
      gps,
      villages,
    };
  }, [
    activeSummaryRecords,
    tableOrgFilter,
    tableProjectFilter,
    tableStateFilter,
    tableDistrictFilter,
    tableTehsilFilter,
    tableBlockFilter,
    tableClusterFilter,
    tableGpFilter,
  ]);

  const activeTableFilterCount = useMemo(
    () =>
      [
        tableOrgFilter,
        tableProjectFilter,
        tableStateFilter,
        tableDistrictFilter,
        tableTehsilFilter,
        tableBlockFilter,
        tableClusterFilter,
        tableGpFilter,
        tableVillageFilter,
        !showBaselineView ? tableYearFilter : '',
        !showBaselineView && tableMonthFilter !== '' ? String(tableMonthFilter) : '',
        tableSearch.trim(),
      ].filter(Boolean).length,
    [
      tableOrgFilter,
      tableProjectFilter,
      tableStateFilter,
      tableDistrictFilter,
      tableTehsilFilter,
      tableBlockFilter,
      tableClusterFilter,
      tableGpFilter,
      tableVillageFilter,
      showBaselineView,
      tableYearFilter,
      tableMonthFilter,
      tableSearch,
    ]
  );

  const clearAllTableFilters = () => {
    setTableOrgFilter('');
    setTableProjectFilter('');
    setTableStateFilter('');
    setTableDistrictFilter('');
    setTableTehsilFilter('');
    setTableBlockFilter('');
    setTableClusterFilter('');
    setTableGpFilter('');
    setTableVillageFilter('');
    setTableYearFilter('');
    setTableMonthFilter('');
    setTableSearch('');
  };

  const matchTableFiltersToCurrentForm = () => {
    setTableOrgFilter(selectedOrgName || '');
    setTableProjectFilter(selectedProjectName || '');
    setTableStateFilter(selectedState || '');
    setTableDistrictFilter(selectedDistrict || '');
    setTableTehsilFilter(selectedTehsil || '');
    setTableBlockFilter(selectedBlock || '');
    setTableClusterFilter(selectedCluster || '');
    setTableGpFilter(selectedGramPanchayat || '');
    setTableVillageFilter(selectedVillage || '');
    if (!showBaselineView) {
      setTableYearFilter(formatYearFY(hydrologicalYear) || '');
      setTableMonthFilter(selectedEntryMonth);
    }
  };

  // Summary Table Filtering & KPIs (strictly scoped to the active page)
  const tableYears = useMemo(
    () =>
      normalizeYearDropdownOptions(
        measurementLogSavedRecords.map((r) => r.hydrologicalYear),
        YEAR_OPTIONS
      ),
    [measurementLogSavedRecords]
  );

  const filteredLogs = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return activeSummaryRecords.filter((rec) => {
      if (!matchOpt(rec.organizationName, tableOrgFilter)) return false;
      if (!matchOpt(rec.projectName, tableProjectFilter)) return false;
      if (!matchOpt(rec.stateName, tableStateFilter)) return false;
      if (!matchOpt(rec.districtName, tableDistrictFilter)) return false;
      if (!matchOpt(rec.tehsilName, tableTehsilFilter)) return false;
      if (!matchOpt(rec.blockName, tableBlockFilter)) return false;
      if (!matchOpt(rec.cluster || rec.clusterName, tableClusterFilter)) return false;
      if (!matchOpt(rec.gramPanchayat, tableGpFilter)) return false;
      if (!matchOpt(rec.village, tableVillageFilter)) return false;
      if (
        !showBaselineView &&
        tableYearFilter &&
        formatYearFY(rec.hydrologicalYear) !== tableYearFilter
      ) {
        return false;
      }
      if (!showBaselineView && tableMonthFilter !== '') {
        const hasMonthReading = (rec.dugwellData?.measurementLogs || []).some(
          (m) =>
            hasPopulatedMeasurementRow(m) &&
            getObservationMonth(m.observationDateTime) === tableMonthFilter
        );
        if (!hasMonthReading) return false;
      }
      if (!q) return true;
      const wellCodeMatch =
        (rec.dugwellData?.baselineWells || []).some(
          (w) =>
            (w.wellCode || '').toLowerCase().includes(q) ||
            (w.ownerName || '').toLowerCase().includes(q) ||
            (w.ownership || '').toLowerCase().includes(q)
        );
      return (
        rec.village.toLowerCase().includes(q) ||
        (rec.gramPanchayat || '').toLowerCase().includes(q) ||
        (rec.cluster || rec.clusterName || '').toLowerCase().includes(q) ||
        (rec.blockName || '').toLowerCase().includes(q) ||
        (rec.tehsilName || '').toLowerCase().includes(q) ||
        (rec.districtName || '').toLowerCase().includes(q) ||
        (rec.stateName || '').toLowerCase().includes(q) ||
        (rec.watershedName || '').toLowerCase().includes(q) ||
        (rec.observerName || '').toLowerCase().includes(q) ||
        (rec.projectName || '').toLowerCase().includes(q) ||
        (rec.organizationName || '').toLowerCase().includes(q) ||
        (rec.hydrologicalYear || '').toLowerCase().includes(q) ||
        wellCodeMatch
      );
    });
  }, [
    activeSummaryRecords,
    showBaselineView,
    tableOrgFilter,
    tableProjectFilter,
    tableStateFilter,
    tableDistrictFilter,
    tableTehsilFilter,
    tableBlockFilter,
    tableClusterFilter,
    tableGpFilter,
    tableVillageFilter,
    tableYearFilter,
    tableMonthFilter,
    tableSearch,
  ]);

  // Flattened detailed tabular rows for Baseline Inventory
  const detailedBaselineRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const out: Array<{ rec: Form12DugwellRecord; well: DugwellBaselineRow; wellIndex: number }> = [];
    for (const rec of filteredLogs) {
      const wells = (rec.dugwellData?.baselineWells || []).filter(hasPopulatedBaselineWell);
      wells.forEach((well, wellIndex) => {
        if (q) {
          const hit =
            (well.wellCode || '').toLowerCase().includes(q) ||
            (well.ownerName || '').toLowerCase().includes(q) ||
            (well.ownership || '').toLowerCase().includes(q) ||
            (well.gpsCoordinates || '').toLowerCase().includes(q) ||
            rec.village.toLowerCase().includes(q) ||
            (rec.gramPanchayat || '').toLowerCase().includes(q) ||
            (rec.projectName || '').toLowerCase().includes(q) ||
            (rec.districtName || '').toLowerCase().includes(q) ||
            (rec.stateName || '').toLowerCase().includes(q) ||
            (rec.watershedName || '').toLowerCase().includes(q);
          if (!hit) return;
        }
        out.push({ rec, well, wellIndex });
      });
    }
    return out;
  }, [filteredLogs, tableSearch]);

  // Flattened detailed tabular rows for Water Level Measurement Log
  const detailedMeasurementRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    const out: Array<{
      rec: Form12DugwellRecord;
      row: DugwellMeasurementRow;
      matchedWell?: DugwellBaselineRow;
      monthNum: number | null;
      seasonLabel: string;
    }> = [];
    for (const rec of filteredLogs) {
      const recWellMap = new Map<string, DugwellBaselineRow>();
      for (const w of rec.dugwellData?.baselineWells || []) {
        const code = (w.wellCode || '').trim().toUpperCase();
        if (code) recWellMap.set(code, w);
      }
      const logs = (rec.dugwellData?.measurementLogs || []).filter(hasPopulatedMeasurementRow);
      for (const row of logs) {
        const monthNum = getObservationMonth(row.observationDateTime);
        if (tableMonthFilter !== '' && monthNum !== tableMonthFilter) continue;
        const matchedWell = recWellMap.get((row.wellCode || '').trim().toUpperCase());
        const seasonLabel = getSeasonFromMonth(monthNum)?.label || '—';
        if (q) {
          const hit =
            (row.wellCode || '').toLowerCase().includes(q) ||
            (matchedWell?.ownerName || '').toLowerCase().includes(q) ||
            (matchedWell?.ownership || '').toLowerCase().includes(q) ||
            (row.wellStatus || '').toLowerCase().includes(q) ||
            (row.waterQualityRemarks || '').toLowerCase().includes(q) ||
            rec.village.toLowerCase().includes(q) ||
            (rec.gramPanchayat || '').toLowerCase().includes(q) ||
            (rec.projectName || '').toLowerCase().includes(q) ||
            (rec.observerName || '').toLowerCase().includes(q) ||
            (rec.hydrologicalYear || '').toLowerCase().includes(q);
          if (!hit) continue;
        }
        out.push({ rec, row, matchedWell, monthNum, seasonLabel });
      }
    }
    return out;
  }, [filteredLogs, tableMonthFilter, tableSearch]);

  const tableMetrics = useMemo(() => {
    const totalSheets = filteredLogs.length;
    const totalWells = filteredLogs.reduce(
      (s, r) => s + (Number(r.totalObservationWells) || 0),
      0
    );
    const totalReadings = filteredLogs.reduce(
      (s, r) => s + (Number(r.totalMeasurementsLogged) || 0),
      0
    );
    const totalDry = filteredLogs.reduce(
      (s, r) => s + (Number(r.totalDrySiltedWells) || 0),
      0
    );
    const uniqueVillages = new Set(
      filteredLogs.map((r) => (r.village || '').trim().toLowerCase()).filter(Boolean)
    ).size;
    const rises = filteredLogs
      .map((r) => r.netSeasonalRiseM)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const avgRecharge =
      rises.length > 0
        ? Number((rises.reduce((s, n) => s + n, 0) / rises.length).toFixed(2))
        : null;

    return { totalSheets, totalWells, totalReadings, totalDry, avgRecharge, uniqueVillages };
  }, [filteredLogs]);

  const handleExportSheetCSV = () => {
    if (showBaselineView) {
      if (tableViewMode === 'detailed') {
        const rows = detailedBaselineRows.map(({ rec, well }, idx) => ({
          'S.No': idx + 1,
          Organization: rec.organizationName || '',
          Project: rec.projectName || '',
          State: rec.stateName || '',
          District: rec.districtName || '',
          Tehsil: rec.tehsilName || '',
          Block: rec.blockName || '',
          Cluster: rec.cluster || rec.clusterName || '',
          'Gram Panchayat': rec.gramPanchayat || '',
          Village: rec.village,
          'Village Code': rec.villageCode || '',
          Watershed: rec.watershedName || '',
          'Well Code': well.wellCode || '',
          Ownership: well.ownership || '',
          'Owner Name & Father/Husband': well.ownerName || '',
          'GPS (Lat / Long)': well.gpsCoordinates || '',
          'Year of Construction': well.yearOfConst || '',
          'Well Dia. (m)': well.wellDiameterM || '',
          'Parapet Height (agl, m)': well.parapetHeightM || '',
          'Total Depth from MP (m)': well.totalDepthFromMpM || '',
          'Lining (L)': well.liningType || '',
          'Pumping (P)': well.pumpingMode || '',
          'Saved Date': rec.entryDate || (rec.createdAt ? rec.createdAt.slice(0, 10) : ''),
        }));
        onExportCSV(rows, 'Form12_Dugwell_Baseline_Inventory_Detailed');
        return;
      }

      const baselineRows = filteredLogs.map((rec, idx) => {
        const codes = (rec.dugwellData?.baselineWells || [])
          .filter(hasPopulatedBaselineWell)
          .map((w) => w.wellCode)
          .filter(Boolean)
          .join(', ');
        return {
          'S.No': idx + 1,
          Organization: rec.organizationName || '',
          Project: rec.projectName || '',
          State: rec.stateName || '',
          District: rec.districtName || '',
          Tehsil: rec.tehsilName || '',
          Block: rec.blockName || '',
          Cluster: rec.cluster || rec.clusterName || '',
          'Gram Panchayat': rec.gramPanchayat || '',
          Village: rec.village,
          'Village Code': rec.villageCode || '',
          'Watershed / Micro-Watershed': rec.watershedName || '',
          'Observation Wells': rec.totalObservationWells,
          'Well Codes': codes,
          'Saved Date': rec.entryDate || (rec.createdAt ? rec.createdAt.slice(0, 10) : ''),
        };
      });
      onExportCSV(baselineRows, 'Form12_Dugwell_Baseline_Inventory');
      return;
    }

    if (tableViewMode === 'detailed') {
      const rows = detailedMeasurementRows.map(({ rec, row, matchedWell, monthNum, seasonLabel }, idx) => ({
        'S.No': idx + 1,
        'Hydrological Year': formatYearFY(rec.hydrologicalYear),
        Month: monthNum ? getMonthLabel(monthNum) : '',
        Season: seasonLabel === '—' ? '' : seasonLabel,
        Organization: rec.organizationName || '',
        Project: rec.projectName || '',
        State: rec.stateName || '',
        District: rec.districtName || '',
        Tehsil: rec.tehsilName || '',
        Block: rec.blockName || '',
        Cluster: rec.cluster || rec.clusterName || '',
        'Gram Panchayat': rec.gramPanchayat || '',
        Village: rec.village,
        'Observer Name': rec.observerName || '',
        'Well Code': row.wellCode || '',
        Ownership: matchedWell?.ownership || '',
        'Owner Name': matchedWell?.ownerName || '',
        'Obs. Date & Time': row.observationDateTime || '',
        'Depth to Water from MP (A) [m]': row.depthToWaterMpM || '',
        'Parapet Height (B) [m]': row.parapetHeightM || matchedWell?.parapetHeightM || '',
        'Water Level bgl (A-B) [m]': row.waterLevelBglM || '',
        'Water Column [m]': row.waterColumnM || '',
        'Well Status': row.wellStatus || '',
        'Water Quality / Remarks': row.waterQualityRemarks || '',
      }));
      onExportCSV(rows, 'Form12_Dugwell_Water_Level_Measurement_Log_Detailed');
      return;
    }

    const rows = filteredLogs.map((rec, idx) => {
      const recLogs = rec.dugwellData?.measurementLogs || [];
      const monsoonVals: number[] = [];
      const winterVals: number[] = [];
      recLogs.forEach((m) => {
        const bgl = parseNumeric(m.waterLevelBglM);
        if (bgl === null) return;
        const season = getSeasonFromDateTime(m.observationDateTime);
        if (season?.key === 'monsoon') monsoonVals.push(bgl);
        if (season?.key === 'winter') winterVals.push(bgl);
      });
      const avg = (arr: number[]) =>
        arr.length > 0 ? Number((arr.reduce((s, n) => s + n, 0) / arr.length).toFixed(2)) : '';

      return {
        'S.No': idx + 1,
        Project: rec.projectName || '',
        State: rec.stateName || '',
        District: rec.districtName || '',
        Tehsil: rec.tehsilName || '',
        Block: rec.blockName || '',
        Cluster: rec.cluster || rec.clusterName || '',
        'Gram Panchayat': rec.gramPanchayat || '',
        Village: rec.village,
        'Village Code': rec.villageCode || '',
        'Watershed / Micro-Watershed': rec.watershedName || '',
        'Hydrological Year': formatYearFY(rec.hydrologicalYear),
        'Monitoring Frequency': rec.monitoringFrequency,
        'Observer Name': rec.observerName || '',
        'Observation Wells': rec.totalObservationWells,
        'Measurements Logged': rec.totalMeasurementsLogged,
        'Pre-Monsoon Avg (Mar-May, m bgl)':
          rec.preMonsoonAvgBglM !== null && rec.preMonsoonAvgBglM !== undefined
            ? rec.preMonsoonAvgBglM
            : '',
        'Monsoon Avg (Jun-Sep, m bgl)': avg(monsoonVals),
        'Post-Monsoon Avg (Oct-Nov, m bgl)':
          rec.postMonsoonAvgBglM !== null && rec.postMonsoonAvgBglM !== undefined
            ? rec.postMonsoonAvgBglM
            : '',
        'Winter Avg (Dec-Feb, m bgl)': avg(winterVals),
        'Net Seasonal Rise / Recharge (m)':
          rec.netSeasonalRiseM !== null && rec.netSeasonalRiseM !== undefined
            ? rec.netSeasonalRiseM
            : '',
        'Total Dry / Silted Wells': rec.totalDrySiltedWells,
        'Observer Signature': rec.observerSignature || '',
        'Verified By': rec.verifiedBy || '',
      };
    });
    onExportCSV(rows, 'Form12_Dugwell_Water_Level_Measurement_Log');
  };

  const canEditRow = (rec: Form12DugwellRecord) =>
    Boolean(
      profile &&
        canModifyRecord(
          profile.role,
          profile.uid,
          profile.assignedVillages,
          rec.village,
          rec.createdByUid || null
        )
    );

  return (
    <div className="space-y-6">
      {/* Inline Feedback Notice */}
      {formNotice && (
        <div className="p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 bg-rose-50 border-rose-200 text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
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
      )}

      {/* Main Entry Section */}
      {!hideEntryForm && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* FORM 12 SHEET (Exact PDF Structure: Banner + Sections 1, 2, 3, 4) */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {/* Official Form Header Banner */}
            <div className="bg-[#E1F3D8] text-slate-900 px-4 py-2.5 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-900/10 text-emerald-950">
                    Form 12{editingId ? ' · Editing' : ''}
                  </span>
                  <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900">
                    DUGWELL GROUNDWATER LEVEL MONITORING &amp; MEASUREMENT FORM
                  </h2>
                </div>
                <p className="text-[11px] text-slate-700 mt-0.5 leading-snug">
                  Standard Hydrogeological / Watershed Observation Sheet (Pre-Monsoon, Monsoon &amp; Post-Monsoon Water Level Log)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowReportView(false);
                    setShowBaselineView(true);
                  }}
                  aria-pressed={!showReportView && showBaselineView}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                    !showReportView && showBaselineView
                      ? 'bg-emerald-900 text-white border-emerald-900 shadow-xs'
                      : 'bg-white hover:bg-emerald-50 text-emerald-950 border-emerald-300'
                  }`}
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>
                    Observation Dugwell Baseline Inventory ({liveStats.populatedWellsCount})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowReportView(false);
                    setShowBaselineView(false);
                  }}
                  aria-pressed={!showReportView && !showBaselineView}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                    !showReportView && !showBaselineView
                      ? 'bg-emerald-900 text-white border-emerald-900 shadow-xs'
                      : 'bg-white hover:bg-emerald-50 text-emerald-950 border-emerald-300'
                  }`}
                >
                  <Droplet className="w-3.5 h-3.5" />
                  <span>
                    Water Level Measurement Log ({wellCodeOptions.length})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowReportView(true)}
                  aria-pressed={showReportView}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                    showReportView
                      ? 'bg-emerald-900 text-white border-emerald-900 shadow-xs'
                      : 'bg-white hover:bg-emerald-50 text-emerald-950 border-emerald-300'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Water Column Report</span>
                </button>
                <DropdownManagerButton
                  formTitle="Form 12: Dugwell Groundwater Monitoring"
                  fields={[
                    { fieldKey: 'dugwell_hydrological_year', label: 'Hydrological Year' },
                  ]}
                />
              </div>
            </div>

            <div className="p-3.5 sm:p-4 space-y-4">
              {showReportView ? (
                <DugwellWaterColumnReport
                  dugwellLogs={dugwellLogs}
                  currentGeo={{
                    orgName: selectedOrgName,
                    projectName: selectedProjectName,
                    stateName: selectedState,
                    districtName: selectedDistrict,
                    tehsilName: selectedTehsil,
                    blockName: selectedBlock,
                    clusterName: selectedCluster,
                    gramPanchayat: selectedGramPanchayat,
                    villageName: selectedVillage,
                    hydrologicalYear,
                  }}
                  canExportData={Boolean(permissions?.canExportData)}
                  onExportCSV={onExportCSV}
                />
              ) : showBaselineView ? (
                /* IN-PAGE VIEW: OBSERVATION DUGWELL BASELINE INVENTORY (STATIC PARAMETERS) */
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShowBaselineView(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to Water Level Measurement Log</span>
                    </button>
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <Link2 className="w-3.5 h-3.5 text-emerald-700" />
                      <span>
                        Linked live to Water Level Measurement Log ({wellCodeOptions.length} well
                        {wellCodeOptions.length === 1 ? '' : 's'} available)
                      </span>
                    </div>
                  </div>

                  {/* PROJECT & GEOGRAPHY SELECTION WINDOW FOR LINKING BASELINE INVENTORY */}
                  <div className="space-y-2.5">
                    <ProjectGeoLinkSelector
                      value={geoSelection}
                      onChange={handleBaselineProjectGeoChange}
                      compact
                      headerClassName="-mx-3 -mt-3 px-3 py-2.5 rounded-t-[11px] bg-[#E1F3D8] border-b border-emerald-200"
                      requiredFields={{
                        organizationId: true,
                        projectId: true,
                        stateName: true,
                        districtName: true,
                        tehsilName: true,
                        blockName: true,
                        clusterName: true,
                        gramPanchayat: true,
                        villageName: true,
                      }}
                    />

                    {/* Linked Location & Saved Village Baseline Import Bar */}
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-slate-700 min-w-0">
                          <Link2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span className="font-semibold text-emerald-950">Baseline Linked To:</span>
                          {selectedVillage ? (
                            <span className="font-medium text-emerald-900">
                              {formatGeoHierarchyBreadcrumb(geoSelection)}
                            </span>
                          ) : (
                            <span className="text-slate-600">
                              Select Organization, Project &amp; full Geography Hierarchy above to link these observation dugwells.
                            </span>
                          )}
                        </div>

                        {selectedVillage && matchingSavedBaselineRecords.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-slate-600 font-medium">
                              Load saved wells:
                            </span>
                            {matchingSavedBaselineRecords.slice(0, 3).map((rec) => {
                              const count = (rec.dugwellData?.baselineWells || []).filter(
                                hasPopulatedBaselineWell
                              ).length;
                              const isActiveSource = activeBaselineSourceId === rec.id;
                              return (
                                <button
                                  key={rec.id}
                                  type="button"
                                  onClick={() => handleLoadBaselineFromRecord(rec)}
                                  className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                                    isActiveSource
                                      ? 'bg-emerald-800 border-emerald-800 text-white'
                                      : 'bg-white hover:bg-emerald-100 border-emerald-300 text-emerald-900'
                                  }`}
                                  title={`Import baseline wells from saved Geography Hierarchy (${formatGeoHierarchyBreadcrumb(rec)})`}
                                >
                                  <Database
                                    className={`w-3 h-3 ${isActiveSource ? 'text-emerald-100' : 'text-emerald-700'}`}
                                  />
                                  <span>
                                    {formatYearFY(rec.hydrologicalYear) || 'Baseline'} ({count} well
                                    {count === 1 ? '' : 's'})
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {savedBaselineLocations.length > 0 && (
                        <div className="pt-2 border-t border-emerald-200/70 flex flex-wrap items-center gap-2">
                          <label
                            htmlFor="dugwell-baseline-geo-picker"
                            className="text-[11px] font-semibold text-emerald-950 shrink-0"
                          >
                            Open Saved Baseline by Geography:
                          </label>
                          <select
                            id="dugwell-baseline-geo-picker"
                            value={activeBaselineSourceId && savedBaselineLocations.some((o) => o.rec.id === activeBaselineSourceId) ? activeBaselineSourceId : ''}
                            onChange={(e) => {
                              const found = savedBaselineLocations.find(
                                (o) => o.rec.id === e.target.value
                              );
                              if (found) handleLoadBaselineFromRecord(found.rec, true);
                            }}
                            className="flex-1 min-w-[260px] max-w-2xl px-2.5 py-1 rounded-md border border-emerald-300 bg-white text-[11px] font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                          >
                            <option value="">
                              -- Choose saved Project &amp; Geography Hierarchy ({savedBaselineLocations.length}) --
                            </option>
                            {savedBaselineLocations.map((opt) => (
                              <option key={opt.rec.id} value={opt.rec.id}>
                                {opt.label} — {opt.wellCount} well{opt.wellCount === 1 ? '' : 's'} (
                                {formatYearFY(opt.rec.hydrologicalYear) || 'Baseline'})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="bg-emerald-900 text-white px-4 py-2.5 rounded-lg flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider">
                        2. Observation Dugwell Baseline Inventory (Static Parameters)
                      </h3>
                      <p className="text-[11px] text-emerald-200/90 mt-0.5">
                        {geoSelection.projectName || 'No Project Selected'}
                        {selectedVillage ? ` · ${selectedVillage}` : ''} — Well Code, Parapet Height (agl), and Total Depth from MP auto-link to Water Level Measurement Log calculations.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addBaselineWellRow}
                      disabled={baselineWells.length >= 20}
                      className="px-2.5 py-1 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-50 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 transition"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Well Row</span>
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse min-w-[1560px]">
                      <thead>
                        <tr className="bg-emerald-50/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-emerald-950">
                          <th className="py-2.5 px-2.5 min-w-[260px] w-[260px]">
                            Well Code (Auto)
                          </th>
                          <th className="py-2.5 px-2.5 w-32">Ownership</th>
                          <th className="py-2.5 px-2.5 min-w-[290px] w-[290px]">
                            Owner Name &amp; Father/Husband
                          </th>
                          <th className="py-2.5 px-2.5 min-w-[210px] w-52">
                            GPS Coordinates (Lat / Long)
                          </th>
                          <th className="py-2.5 px-2.5 w-24">Year of Const.</th>
                          <th className="py-2.5 px-2.5 w-24">Well Dia. (m)</th>
                          <th className="py-2.5 px-2.5 w-28">Parapet Height (agl, m)</th>
                          <th className="py-2.5 px-2.5 w-28">Total Depth from MP (m)</th>
                          <th className="py-2.5 px-2.5 min-w-[304px]">
                            Lining (L) &amp; Pumping (P)*
                          </th>
                          <th className="py-2.5 px-2 w-24 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {baselineWells.map((well, idx) => {
                          const wellKey = well.wellCode.trim().toUpperCase();
                          const isSavedRow = Boolean(wellKey && savedBaselineRowCodes.has(wellKey));
                          const isUnlocked = Boolean(wellKey && unlockedBaselineCodes.has(wellKey));
                          const isRowLocked = isSavedRow && !isUnlocked;
                          const rowSublabel = [
                            well.ownerName?.trim(),
                            well.ownership || '',
                            selectedVillage || '',
                          ]
                            .filter(Boolean)
                            .join(' · ');

                          return (
                          <tr
                            key={idx}
                            className={
                              isRowLocked
                                ? 'bg-slate-50/50 hover:bg-slate-50'
                                : isUnlocked
                                  ? 'bg-amber-50/30 hover:bg-amber-50/50'
                                  : 'hover:bg-slate-50/70'
                            }
                          >
                            <td className="p-1.5 min-w-[260px]">
                              <input
                                type="text"
                                value={well.wellCode}
                                readOnly
                                tabIndex={-1}
                                placeholder="Auto-generated"
                                title={
                                  well.wellCode ||
                                  'Auto-generated read-only code from State, Project, District, Village & Owner Name'
                                }
                                className="w-full min-w-[244px] px-2.5 py-1.5 border border-slate-200 rounded text-xs font-mono font-bold text-slate-800 bg-slate-100 cursor-not-allowed focus:outline-none"
                              />
                            </td>
                            <td className="p-1.5">
                              <select
                                aria-label={`Ownership for well row ${idx + 1}`}
                                value={well.ownership || ''}
                                disabled={isRowLocked}
                                onChange={(e) =>
                                  updateBaselineWell(idx, 'ownership', e.target.value)
                                }
                                className={`w-full px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                  isRowLocked
                                    ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                    : 'bg-white'
                                }`}
                              >
                                <option value="">-- Select --</option>
                                <option value="Community">Community</option>
                                <option value="Individual">Individual</option>
                              </select>
                            </td>
                            <td className="p-1.5 min-w-[290px]">
                              <input
                                type="text"
                                value={well.ownerName}
                                readOnly={isRowLocked || well.ownership === 'Community'}
                                onChange={(e) =>
                                  updateBaselineWell(idx, 'ownerName', e.target.value)
                                }
                                placeholder={
                                  well.ownership === 'Community'
                                    ? 'Community'
                                    : 'Owner Name & Father/Husband Name'
                                }
                                title={
                                  well.ownerName || 'Enter Owner Name & Father/Husband Name'
                                }
                                className={`w-full min-w-[274px] px-2.5 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                  isRowLocked || well.ownership === 'Community'
                                    ? 'bg-slate-100 text-slate-700 font-medium cursor-not-allowed'
                                    : 'bg-white'
                                }`}
                              />
                            </td>
                            <td className="p-1.5 min-w-[210px]">
                              <input
                                type="text"
                                value={well.gpsCoordinates}
                                disabled={isRowLocked}
                                onChange={(e) =>
                                  updateBaselineWell(idx, 'gpsCoordinates', e.target.value)
                                }
                                placeholder="22.612345, 80.521678"
                                title={well.gpsCoordinates || 'Enter Latitude, Longitude (e.g. 22.612345, 80.521678)'}
                                className={`w-full min-w-[196px] px-2.5 py-1.5 border border-slate-200 rounded text-xs font-mono focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                  isRowLocked
                                    ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                    : 'bg-white'
                                }`}
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={well.yearOfConst}
                                disabled={isRowLocked}
                                onChange={(e) =>
                                  updateBaselineWell(idx, 'yearOfConst', e.target.value)
                                }
                                placeholder="2018"
                                maxLength={10}
                                className={`w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono tabular-nums focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                  isRowLocked
                                    ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                    : 'bg-white'
                                }`}
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={well.wellDiameterM}
                                disabled={isRowLocked}
                                onChange={(e) =>
                                  updateBaselineWell(idx, 'wellDiameterM', e.target.value)
                                }
                                placeholder="0.00"
                                className={`w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono tabular-nums text-right focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                  isRowLocked
                                    ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                    : 'bg-white'
                                }`}
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={well.parapetHeightM}
                                disabled={isRowLocked}
                                onChange={(e) =>
                                  updateBaselineWell(idx, 'parapetHeightM', e.target.value)
                                }
                                placeholder="0.00"
                                className={`w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono tabular-nums text-right focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                  isRowLocked
                                    ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                    : 'bg-white'
                                }`}
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={well.totalDepthFromMpM}
                                disabled={isRowLocked}
                                onChange={(e) =>
                                  updateBaselineWell(idx, 'totalDepthFromMpM', e.target.value)
                                }
                                placeholder="0.00"
                                className={`w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono tabular-nums text-right focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                  isRowLocked
                                    ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                    : 'bg-white'
                                }`}
                              />
                            </td>
                            <td className="p-1.5 min-w-[304px]">
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={well.liningType}
                                  disabled={isRowLocked}
                                  onChange={(e) =>
                                    updateBaselineWell(idx, 'liningType', e.target.value)
                                  }
                                  aria-label={`Lining status for ${well.wellCode}`}
                                  className={`flex-1 min-w-[138px] px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                    isRowLocked
                                      ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                      : 'bg-white'
                                  }`}
                                >
                                  <option value="">L: — Select —</option>
                                  <option value="P">L: P (Pucca)</option>
                                  <option value="K">L: K (Kuchha)</option>
                                  <option value="R">L: R (Ring)</option>
                                </select>
                                <select
                                  value={well.pumpingMode}
                                  disabled={isRowLocked}
                                  onChange={(e) =>
                                    updateBaselineWell(idx, 'pumpingMode', e.target.value)
                                  }
                                  aria-label={`Pumping mode for ${well.wellCode}`}
                                  className={`flex-1 min-w-[146px] px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                    isRowLocked
                                      ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                      : 'bg-white'
                                  }`}
                                >
                                  <option value="">P: — Select —</option>
                                  <option value="E">P: E (Electric)</option>
                                  <option value="D">P: D (Diesel)</option>
                                  <option value="S">P: S (Solar)</option>
                                  <option value="M">P: M (Manual)</option>
                                </select>
                              </div>
                            </td>
                            <td className="p-1.5 text-center whitespace-nowrap">
                              <span className="inline-flex items-center justify-center gap-1">
                                {isSavedRow &&
                                  (isUnlocked ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setUnlockedBaselineCodes((prev) => {
                                          const next = new Set(prev);
                                          next.delete(wellKey);
                                          return next;
                                        })
                                      }
                                      className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded transition"
                                      title="Lock baseline row"
                                      aria-label={`Lock baseline well ${well.wellCode}`}
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCaptchaAction({
                                          kind: 'edit_baseline',
                                          wellCode: well.wellCode,
                                          label: well.wellCode || `Well Row ${idx + 1}`,
                                          sublabel: rowSublabel || undefined,
                                        })
                                      }
                                      className="inline-flex items-center gap-0.5 p-1.5 text-amber-700 hover:text-amber-900 hover:bg-amber-50 rounded transition"
                                      title="Edit baseline well (CAPTCHA protected)"
                                      aria-label={`Edit baseline well ${well.wellCode}`}
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                      <CaptchaLockIndicator size="xs" />
                                    </button>
                                  ))}
                                {baselineWells.length > 1 &&
                                  (isSavedRow ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCaptchaAction({
                                          kind: 'delete_baseline',
                                          idx,
                                          wellCode: well.wellCode,
                                          label: well.wellCode || `Well Row ${idx + 1}`,
                                          sublabel: rowSublabel || undefined,
                                        })
                                      }
                                      className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                      title="Delete baseline well (CAPTCHA protected)"
                                      aria-label={`Delete baseline well ${well.wellCode}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <CaptchaLockIndicator size="xs" />
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => removeBaselineWellRow(idx)}
                                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                      title="Remove unsaved well row"
                                      aria-label={`Remove unsaved well row ${idx + 1}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  ))}
                              </span>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="space-y-0.5 text-[11px] text-slate-500">
                      <p>
                        *Lining (L): P = Pucca/Lined, K = Kuchha/Unlined, R = Ring Well | Pumping Mode (P): E = Electric, D = Diesel, S = Solar, M = Manual/None
                      </p>
                      <p>
                        <span className="font-semibold text-slate-600">Remark:</span> Agl = Above Ground Level, MP = Measuring Point, BGL = Below Ground Level
                      </p>
                    </div>
                  </div>
                </section>
              ) : (
                <>
                  {/* SECTION 1: ADMINISTRATIVE & MONITORING CLUSTER DETAILS */}
                  <section className="space-y-4">
                    <div className="bg-emerald-900 text-white px-4 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider">
                        1. Administrative &amp; Monitoring Cluster Details
                      </h3>
                      <span className="text-[11px] text-emerald-200">
                        {selectedProjectName || 'No Project Selected'}
                        {selectedVillage ? ` · ${selectedVillage}` : ''}
                      </span>
                    </div>

                    {/* Linked Organization, Project & Administrative Location Fields */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-slate-500" />
                          <span>
                            Organization <span className="text-rose-500">*</span>
                          </span>
                        </label>
                        <select
                          value={effectiveOrgId}
                          disabled={orgLockActive}
                          required={!orgLockActive}
                          onChange={(e) => handleGeoFieldChange('organizationId', e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        >
                          {!orgLockActive && <option value="">-- Select Organization --</option>}
                          {(orgLockActive && activeOrganization
                            ? [activeOrganization]
                            : orderedOrganizations
                          ).map((org) => (
                            <option key={org.id} value={org.id}>
                              {org.name} {org.code ? `(${org.code})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                          <FolderKanban className="w-3.5 h-3.5 text-slate-500" />
                          <span>
                            Project <span className="text-rose-500">*</span>
                          </span>
                        </label>
                        <select
                          value={effectiveProjectId}
                          disabled={projLockActive}
                          required={!projLockActive}
                          onChange={(e) => handleGeoFieldChange('projectId', e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        >
                          {!projLockActive && <option value="">-- Select Project --</option>}
                          {(projLockActive && activeProject
                            ? [activeProject]
                            : projectChoices
                          ).map((proj) => (
                            <option key={proj.id} value={proj.id}>
                              {proj.name} {proj.code ? `(${proj.code})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          State <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={selectedState}
                          onChange={(e) => handleGeoFieldChange('stateName', e.target.value)}
                          required
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          District <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={selectedDistrict}
                          onChange={(e) => handleGeoFieldChange('districtName', e.target.value)}
                          required
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tehsil <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={selectedTehsil}
                          onChange={(e) => handleGeoFieldChange('tehsilName', e.target.value)}
                          required
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Block <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={selectedBlock}
                          onChange={(e) => handleGeoFieldChange('blockName', e.target.value)}
                          required
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Cluster <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={selectedCluster}
                          onChange={(e) => handleGeoFieldChange('clusterName', e.target.value)}
                          required
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Gram Panchayat (GP) <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={selectedGramPanchayat}
                          onChange={(e) => handleGeoFieldChange('gramPanchayat', e.target.value)}
                          required
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        >
                          <option value="">-- Select Gram Panchayat --</option>
                          {gramPanchayatChoices.map((gp) => (
                            <option key={gp} value={gp}>
                              {gp}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Village Name <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={selectedVillage}
                          onChange={(e) => handleGeoFieldChange('villageName', e.target.value)}
                          required
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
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

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                      <ManagedDropdown
                        fieldKey="dugwell_hydrological_year"
                        label="Hydrological Year (20__ - 20__)"
                        value={hydrologicalYear}
                        onChange={handleHydrologicalYearChange}
                        defaultOptions={HYDROLOGICAL_YEARS}
                        required
                        placeholder="-- Select Hydrological Year --"
                        accentRingClass="focus:ring-emerald-600"
                      />

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Facilitator / Observer Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={observerName}
                          onChange={(e) => setObserverName(e.target.value)}
                          required
                          placeholder="Enter observer full name"
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>

                      <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <div>
                          <label
                            htmlFor="dugwell-entry-month"
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Monitoring Month (Linked to Season){' '}
                            <span className="text-rose-500">*</span>
                          </label>
                          <select
                            id="dugwell-entry-month"
                            value={selectedEntryMonth === '' ? '' : String(selectedEntryMonth)}
                            onChange={(e) => handleEntryMonthChange(e.target.value)}
                            required
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          >
                            <option value="">-- Select Month (All 12) --</option>
                            {DUGWELL_MONTHS.map((m) => (
                              <option key={m.value} value={String(m.value)}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="dugwell-entry-season"
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Monsoon Season (Linked to Month){' '}
                            <span className="text-rose-500">*</span>
                          </label>
                          <select
                            id="dugwell-entry-season"
                            value={selectedEntrySeason}
                            onChange={(e) => handleEntrySeasonChange(e.target.value)}
                            required
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          >
                            <option value="">-- All Seasons --</option>
                            {DUGWELL_SEASONS.map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.label} ({s.monthsLabel})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-2 flex flex-wrap items-center gap-1.5">
                          {DUGWELL_SEASONS.map((s) => {
                            const isActive =
                              selectedEntrySeason === s.key || !selectedEntrySeason;
                            return (
                              <button
                                key={s.key}
                                type="button"
                                onClick={() =>
                                  handleEntrySeasonChange(
                                    selectedEntrySeason === s.key ? '' : s.key
                                  )
                                }
                                className={`px-2 py-0.5 rounded border text-[10px] font-semibold transition ${
                                  isActive
                                    ? s.badgeClass
                                    : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'
                                } ${
                                  selectedEntrySeason === s.key
                                    ? 'ring-1 ring-offset-1 ring-emerald-500'
                                    : ''
                                }`}
                              >
                                {s.monthsLabel} = {s.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Standard Measurement Formula & Field Rules */}
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
                      <span className="font-bold text-slate-900">
                        Standard Measurement Formula &amp; Field Rules (All readings in Meters):
                      </span>{' '}
                      1) Measure from a fixed, painted Measuring Point (MP) on the parapet wall.{' '}
                      2) Water Level below Ground Level (bgl) ={' '}
                      <span className="font-mono text-slate-900">
                        [Depth to Water from MP] &minus; [Parapet Height above Ground]
                      </span>
                      .{' '}
                      3) Water Column Height ={' '}
                      <span className="font-mono text-slate-900">
                        [Total Well Depth from MP] &minus; [Depth to Water from MP]
                      </span>
                      .{' '}
                      4) Record static water level early morning before pumping; note &apos;Pumping&apos; if motor is running.
                    </div>
                  </section>

                  {/* WATER LEVEL MEASUREMENT LOG (LINKED TO BASELINE INVENTORY) */}
                  <section className="space-y-3">
                    <div className="bg-emerald-900 text-white px-4 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider">
                        Water Level Measurement Log (Depth to Water &amp; Water Column in Meters)
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono text-emerald-200 tabular-nums">
                          {liveStats.loggedMeasurements} / {measurementLogs.length} wells
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowBaselineView(true)}
                          className="px-2.5 py-1 bg-white/15 hover:bg-white/25 text-white border border-white/25 rounded text-[11px] font-semibold inline-flex items-center gap-1 transition"
                        >
                          <Database className="w-3 h-3" />
                          <span>Baseline Inventory ({liveStats.populatedWellsCount})</span>
                        </button>
                      </div>
                    </div>

                    {/* Linked Baseline Inventory Summary Strip (Synced by Saved Geography Hierarchy) */}
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-900 shrink-0">
                            <Link2 className="w-3.5 h-3.5 text-emerald-700" />
                            <span>
                              Linked Baseline Wells
                              {selectedVillage ? ` (${selectedVillage})` : ''}:
                            </span>
                          </span>
                          {wellCodeOptions.length === 0 ? (
                            <span className="text-slate-600">
                              Select a saved Geography Hierarchy below or in Section 1 to auto-open its well inventory.
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {baselineWells
                                .filter((w) => w.wellCode.trim())
                                .map((w, i) => (
                                  <span
                                    key={`${w.wellCode}-${i}`}
                                    className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[11px] text-slate-700 font-mono"
                                    title={[
                                      w.ownerName ? `Owner: ${w.ownerName}` : '',
                                      w.parapetHeightM ? `Parapet: ${w.parapetHeightM} m` : '',
                                      w.totalDepthFromMpM ? `Depth: ${w.totalDepthFromMpM} m` : '',
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  >
                                    <strong className="text-emerald-900">{w.wellCode.trim()}</strong>
                                    {w.totalDepthFromMpM ? ` · ${w.totalDepthFromMpM}m` : ''}
                                    {w.parapetHeightM ? ` (P:${w.parapetHeightM}m)` : ''}
                                  </span>
                                ))}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowBaselineView(true)}
                          className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 hover:underline shrink-0"
                        >
                          {wellCodeOptions.length === 0 ? 'Add Wells →' : 'Edit Baseline Wells →'}
                        </button>
                      </div>

                      {savedBaselineLocations.length > 0 && (
                        <div className="pt-2 border-t border-emerald-200/70 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                            <label
                              htmlFor="dugwell-log-geo-inventory"
                              className="text-[11px] font-semibold text-emerald-950 shrink-0"
                            >
                              Open Well Inventory (Saved Geography Hierarchy):
                            </label>
                            <select
                              id="dugwell-log-geo-inventory"
                              value={
                                activeBaselineSourceId &&
                                savedBaselineLocations.some(
                                  (o) => o.rec.id === activeBaselineSourceId
                                )
                                  ? activeBaselineSourceId
                                  : ''
                              }
                              onChange={(e) => {
                                const found = savedBaselineLocations.find(
                                  (o) => o.rec.id === e.target.value
                                );
                                if (found) handleLoadBaselineFromRecord(found.rec, true);
                              }}
                              className="flex-1 min-w-[240px] max-w-2xl px-2.5 py-1 rounded-md border border-emerald-300 bg-white text-[11px] font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                            >
                              <option value="">
                                -- Select saved Geography Hierarchy ({savedBaselineLocations.length}) --
                              </option>
                              {savedBaselineLocations.map((opt) => (
                                <option key={opt.rec.id} value={opt.rec.id}>
                                  {opt.label} — {opt.wellCount} well{opt.wellCount === 1 ? '' : 's'} (
                                  {formatYearFY(opt.rec.hydrologicalYear) || 'Baseline'})
                                </option>
                              ))}
                            </select>
                          </div>

                          {activeBaselineSourceRecord && (
                            <span className="text-[10px] font-medium text-emerald-800 truncate max-w-full">
                              Loaded: {formatGeoHierarchyBreadcrumb(activeBaselineSourceRecord)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {!showBaselineView &&
                      (measurementDuplicateInfo.blockingConflicts.length > 0 ||
                        measurementDuplicateInfo.infoConflicts.length > 0) && (
                        <div
                          role="alert"
                          className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                            measurementDuplicateInfo.blockingConflicts.length > 0
                              ? 'bg-rose-50 border-rose-300 text-rose-900'
                              : 'bg-amber-50 border-amber-300 text-amber-900'
                          }`}
                        >
                          <AlertCircle
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              measurementDuplicateInfo.blockingConflicts.length > 0
                                ? 'text-rose-600'
                                : 'text-amber-600'
                            }`}
                          />
                          <div className="min-w-0">
                            {measurementDuplicateInfo.blockingConflicts.length > 0 ? (
                              <>
                                <p className="font-bold">
                                  Duplicate entry blocked ({measurementDuplicateInfo.blockingConflicts.length}{' '}
                                  {measurementDuplicateInfo.blockingConflicts.length === 1
                                    ? 'well'
                                    : 'wells'}
                                  )
                                </p>
                                <p className="text-[11px] mt-0.5">
                                  Same Well Code, Ownership, Village, Year, and Month already exist:{' '}
                                  <span className="font-mono font-semibold">
                                    {measurementDuplicateInfo.blockingConflicts
                                      .slice(0, 3)
                                      .map(
                                        (c) =>
                                          `${c.wellCode} (${c.ownershipLabel}) · ${c.monthLabel} ${c.yearFY}`
                                      )
                                      .join(', ')}
                                    {measurementDuplicateInfo.blockingConflicts.length > 3
                                      ? ` +${measurementDuplicateInfo.blockingConflicts.length - 3} more`
                                      : ''}
                                  </span>
                                  . Clear the conflicting reading or change the Monitoring Month/Year to save.
                                </p>
                              </>
                            ) : (
                              <>
                                <p className="font-bold">
                                  Existing readings found for this Village, Month &amp; Year (
                                  {measurementDuplicateInfo.infoConflicts.length}{' '}
                                  {measurementDuplicateInfo.infoConflicts.length === 1
                                    ? 'well'
                                    : 'wells'}
                                  )
                                </p>
                                <p className="text-[11px] mt-0.5">
                                  Data is already saved for{' '}
                                  <span className="font-mono font-semibold">
                                    {measurementDuplicateInfo.infoConflicts
                                      .slice(0, 3)
                                      .map((c) => `${c.wellCode} (${c.ownershipLabel})`)
                                      .join(', ')}
                                    {measurementDuplicateInfo.infoConflicts.length > 3
                                      ? ` +${measurementDuplicateInfo.infoConflicts.length - 3} more`
                                      : ''}
                                  </span>
                                  . Entering a duplicate reading will be blocked — leave these blank or edit the saved record instead.
                                </p>
                              </>
                            )}
                          </div>
                        </div>
                      )}

                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse min-w-[1140px]">
                        <thead>
                          <tr className="bg-sky-50/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-700">
                            <th className="py-2.5 px-2.5 w-12 text-center">Sr.</th>
                            <th className="py-2.5 px-2.5 w-52">Well Code (Linked)</th>
                            <th className="py-2.5 px-2.5 w-44">
                              <span className="inline-flex items-center gap-1">
                                <Lock className="w-3 h-3 text-slate-500" />
                                <span>Month &amp; Season (Locked)</span>
                              </span>
                            </th>
                            <th className="py-2.5 px-2.5 w-48">Observation Date &amp; Time</th>
                            <th className="py-2.5 px-2.5 w-32 text-right">
                              Depth to Water from MP (A) [m]
                            </th>
                            <th className="py-2.5 px-2.5 w-28 text-right">
                              Parapet Height (B) [m]
                            </th>
                            <th className="py-2.5 px-2.5 w-32 text-right">
                              Water Level bgl (A &minus; B) [m]
                            </th>
                            <th className="py-2.5 px-2.5 w-28 text-right">
                              Water Column [m]
                            </th>
                            <th className="py-2.5 px-2.5 min-w-[230px]">
                              Well Status &amp; Water Quality* (Static/Pump/Dry)
                            </th>
                            <th className="py-2.5 px-2 w-24 text-center">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {measurementLogs.length === 0 ? (
                            <tr>
                              <td
                                colSpan={10}
                                className="py-8 px-4 text-center text-xs text-slate-500"
                              >
                                <p className="font-semibold text-slate-700">
                                  No linked observation wells for the selected Project &amp; Village.
                                </p>
                                <p className="mt-1">
                                  Select a Project &amp; Village with saved wells, or open{' '}
                                  <button
                                    type="button"
                                    onClick={() => setShowBaselineView(true)}
                                    className="font-semibold text-emerald-700 hover:text-emerald-900 underline"
                                  >
                                    Observation Dugwell Baseline Inventory
                                  </button>{' '}
                                  to add wells — rows will auto-fill here with no extra blank rows.
                                </p>
                              </td>
                            </tr>
                          ) : (
                          measurementLogs.map((row, idx) => {
                            const rowMonth = getObservationMonth(row.observationDateTime);
                            const rowSeason = getSeasonFromMonth(rowMonth);
                            const lockedMonth =
                              selectedEntryMonth !== '' ? selectedEntryMonth : rowMonth;
                            const lockedSeason =
                              selectedEntryMonth !== ''
                                ? getSeasonFromMonth(selectedEntryMonth)
                                : selectedEntrySeason
                                  ? DUGWELL_SEASONS.find(
                                      (s) => s.key === selectedEntrySeason
                                    ) || rowSeason
                                  : rowSeason;
                            const dateBounds = getMonthDateBounds(
                              selectedEntryMonth,
                              hydrologicalYear
                            );
                            const { waterLevelBgl, waterColumn } = computeRowDerivedValues(
                              row,
                              wellLookup
                            );
                            const matchedWell = row.wellCode.trim()
                              ? wellLookup.get(row.wellCode.trim().toUpperCase())
                              : undefined;
                            const mKey = row.wellCode.trim().toUpperCase();
                            const isSavedMeasurement = Boolean(
                              mKey && savedMeasurementRowCodes.has(mKey)
                            );
                            const isMeasurementUnlocked = Boolean(
                              mKey && unlockedMeasurementCodes.has(mKey)
                            );
                            const isMeasurementLocked =
                              isSavedMeasurement && !isMeasurementUnlocked;
                            const measurementSublabel = [
                              matchedWell?.ownerName?.trim(),
                              row.depthToWaterMpM ? `Depth: ${row.depthToWaterMpM}m` : '',
                              lockedSeason?.label || '',
                              hydrologicalYear ? formatYearFY(hydrologicalYear) : '',
                            ]
                              .filter(Boolean)
                              .join(' · ');

                            const dupConflict = measurementDuplicateInfo.byRowIndex.get(idx);
                            const isDupBlocking = Boolean(dupConflict?.isBlocking);
                            const isDupSavedInfo = Boolean(dupConflict && !dupConflict.isBlocking);

                            return (
                              <tr
                                key={row.wellCode || idx}
                                className={
                                  isDupBlocking
                                    ? 'bg-rose-50/70 hover:bg-rose-50'
                                    : isDupSavedInfo
                                      ? 'bg-amber-50/40 hover:bg-amber-50/60'
                                      : isMeasurementLocked
                                        ? 'bg-slate-50/50 hover:bg-slate-50'
                                        : isMeasurementUnlocked
                                          ? 'bg-amber-50/30 hover:bg-amber-50/50'
                                          : 'hover:bg-slate-50/70'
                                }
                              >
                                <td className="p-1.5 text-center font-mono tabular-nums font-semibold text-slate-500">
                                  {String(idx + 1).padStart(2, '0')}
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={row.wellCode}
                                    readOnly
                                    tabIndex={-1}
                                    title="Auto-filled from Project & Geography linked Baseline Inventory"
                                    className={`w-full px-2 py-1.5 border rounded text-xs font-mono font-bold bg-slate-100 cursor-not-allowed focus:outline-none ${
                                      isDupBlocking
                                        ? 'border-rose-400 text-rose-800'
                                        : 'border-slate-200 text-slate-800'
                                    }`}
                                  />
                                  {matchedWell &&
                                    (matchedWell.ownership ||
                                      matchedWell.ownerName ||
                                      matchedWell.totalDepthFromMpM) && (
                                      <div className="text-[10px] text-emerald-700 truncate mt-0.5 px-0.5">
                                        {[
                                          matchedWell.ownership || '',
                                          matchedWell.ownerName?.trim(),
                                          matchedWell.totalDepthFromMpM
                                            ? `Depth: ${matchedWell.totalDepthFromMpM}m`
                                            : '',
                                        ]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </div>
                                    )}
                                  {dupConflict && (
                                    <div
                                      className={`mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold leading-tight inline-flex items-center gap-1 ${
                                        isDupBlocking
                                          ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                          : 'bg-amber-100 text-amber-800 border border-amber-200'
                                      }`}
                                    >
                                      <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                                      <span>
                                        {dupConflict.source === 'in_form'
                                          ? 'Duplicate row in this sheet'
                                          : isDupBlocking
                                            ? `Already saved (${dupConflict.monthLabel} ${dupConflict.yearFY})`
                                            : `Saved in ${dupConflict.monthLabel} ${dupConflict.yearFY}`}
                                      </span>
                                    </div>
                                  )}
                                </td>
                                <td className="p-1.5 space-y-1">
                                  <select
                                    aria-label={`Row ${idx + 1} month (locked)`}
                                    value={lockedMonth ? String(lockedMonth) : ''}
                                    disabled
                                    title="Locked to Hydrological Year & Monitoring Month in Section 1"
                                    className="w-full px-2 py-1 border border-slate-200 rounded text-xs bg-slate-100 text-slate-700 cursor-not-allowed focus:outline-none"
                                  >
                                    <option value="">-- Month --</option>
                                    {DUGWELL_MONTHS.map((m) => (
                                      <option key={m.value} value={String(m.value)}>
                                        {m.name}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    aria-label={`Row ${idx + 1} monsoon season (locked)`}
                                    value={lockedSeason?.key || ''}
                                    disabled
                                    title="Locked to Monsoon Season & Monitoring Month in Section 1"
                                    className={`w-full px-2 py-1 border rounded text-[11px] font-medium cursor-not-allowed focus:outline-none ${
                                      lockedSeason
                                        ? `${lockedSeason.badgeClass} opacity-90`
                                        : 'border-slate-200 bg-slate-100 text-slate-500'
                                    }`}
                                  >
                                    <option value="">-- Season --</option>
                                    {DUGWELL_SEASONS.map((s) => (
                                      <option key={s.key} value={s.key}>
                                        {s.label} ({s.monthsLabel})
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="datetime-local"
                                    value={row.observationDateTime}
                                    min={dateBounds.min}
                                    max={dateBounds.max}
                                    disabled={isMeasurementLocked}
                                    onChange={(e) =>
                                      updateMeasurementRow(
                                        idx,
                                        'observationDateTime',
                                        e.target.value
                                      )
                                    }
                                    className={`w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                      isMeasurementLocked
                                        ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                        : 'bg-white'
                                    }`}
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={row.depthToWaterMpM}
                                    disabled={isMeasurementLocked}
                                    onChange={(e) =>
                                      updateMeasurementRow(
                                        idx,
                                        'depthToWaterMpM',
                                        e.target.value
                                      )
                                    }
                                    placeholder="0.00"
                                    className={`w-full px-2 py-1.5 border border-slate-200 rounded text-xs font-mono tabular-nums text-right focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                      isMeasurementLocked
                                        ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                        : 'bg-white'
                                    }`}
                                  />
                                </td>
                                <td
                                  title="Auto-linked from Observation Dugwell Baseline Inventory (view only)"
                                  className="p-1.5 text-right font-mono tabular-nums font-semibold text-slate-800 bg-slate-50/70"
                                >
                                  {(() => {
                                    const parapetVal =
                                      parseNumeric(row.parapetHeightM) ??
                                      (matchedWell
                                        ? parseNumeric(matchedWell.parapetHeightM)
                                        : null);
                                    return parapetVal !== null ? parapetVal.toFixed(2) : '—';
                                  })()}
                                </td>
                                <td className="p-1.5 text-right font-mono tabular-nums font-semibold text-slate-900 bg-slate-50/70">
                                  {waterLevelBgl !== null ? waterLevelBgl.toFixed(2) : '—'}
                                </td>
                                <td
                                  className={`p-1.5 text-right font-mono tabular-nums font-semibold bg-slate-50/70 ${
                                    waterColumn !== null && waterColumn <= 0
                                      ? 'text-rose-700'
                                      : 'text-emerald-800'
                                  }`}
                                >
                                  {waterColumn !== null ? waterColumn.toFixed(2) : '—'}
                                </td>
                                <td className="p-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      value={row.wellStatus}
                                      disabled={isMeasurementLocked}
                                      onChange={(e) =>
                                        updateMeasurementRow(idx, 'wellStatus', e.target.value)
                                      }
                                      className={`w-28 px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-emerald-600 shrink-0 ${
                                        isMeasurementLocked
                                          ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                          : 'bg-white'
                                      }`}
                                    >
                                      <option value="">Status</option>
                                      <option value="Static">Static</option>
                                      <option value="Pumping">Pumping</option>
                                      <option value="Dry">Dry</option>
                                      <option value="Silted">Silted</option>
                                    </select>
                                    <input
                                      type="text"
                                      value={row.waterQualityRemarks}
                                      disabled={isMeasurementLocked}
                                      onChange={(e) =>
                                        updateMeasurementRow(
                                          idx,
                                          'waterQualityRemarks',
                                          e.target.value
                                        )
                                      }
                                      placeholder="Quality / remarks (Clear, Turbid...)"
                                      className={`flex-1 min-w-0 px-2 py-1.5 border border-slate-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-emerald-600 ${
                                        isMeasurementLocked
                                          ? 'bg-slate-100 text-slate-700 cursor-not-allowed'
                                          : 'bg-white'
                                      }`}
                                    />
                                  </div>
                                </td>
                                <td className="p-1.5 text-center whitespace-nowrap">
                                  {isSavedMeasurement ? (
                                    <span className="inline-flex items-center justify-center gap-1">
                                      {isMeasurementUnlocked ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setUnlockedMeasurementCodes((prev) => {
                                              const next = new Set(prev);
                                              next.delete(mKey);
                                              return next;
                                            })
                                          }
                                          className="p-1.5 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 rounded transition"
                                          title="Lock reading"
                                          aria-label={`Lock reading for ${row.wellCode}`}
                                        >
                                          <Check className="w-3.5 h-3.5" />
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setCaptchaAction({
                                              kind: 'edit_measurement',
                                              wellCode: row.wellCode,
                                              label: row.wellCode || `Row ${idx + 1}`,
                                              sublabel: measurementSublabel || undefined,
                                            })
                                          }
                                          className="inline-flex items-center gap-0.5 p-1.5 text-amber-700 hover:text-amber-900 hover:bg-amber-50 rounded transition"
                                          title="Edit saved reading (CAPTCHA protected)"
                                          aria-label={`Edit saved reading for ${row.wellCode}`}
                                        >
                                          <Edit2 className="w-3.5 h-3.5" />
                                          <CaptchaLockIndicator size="xs" />
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCaptchaAction({
                                            kind: 'delete_measurement',
                                            wellCode: row.wellCode,
                                            label: row.wellCode || `Row ${idx + 1}`,
                                            sublabel: measurementSublabel || undefined,
                                          })
                                        }
                                        className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                        title="Clear saved reading (CAPTCHA protected)"
                                        aria-label={`Delete saved reading for ${row.wellCode}`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <CaptchaLockIndicator size="xs" />
                                      </button>
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-medium text-slate-400">
                                      New
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          }))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-[11px] text-slate-500 pt-0.5">
                      <span className="font-semibold text-slate-600">Remark:</span> Agl = Above Ground Level, MP = Measuring Point, BGL = Below Ground Level
                    </p>
                  </section>

                  {/* SECTION 3: SEASONAL GROUNDWATER FLUCTUATION SUMMARY & VERIFICATION */}
                  <section className="space-y-4">
                    <div className="bg-emerald-900 text-white px-4 py-2 rounded-lg">
                      <h3 className="text-xs font-bold uppercase tracking-wider">
                        3. Seasonal Groundwater Fluctuation Summary &amp; Verification
                      </h3>
                    </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-xs font-semibold text-slate-700">
                          Pre-Monsoon Avg. Water Level (Mar–May, m bgl)
                        </label>
                        {liveStats.autoPreAvg !== null && (
                          <span className="text-[11px] font-mono text-amber-700">
                            Auto (Mar–May): {liveStats.autoPreAvg.toFixed(2)} m
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        value={preMonsoonOverride}
                        onChange={(e) => setPreMonsoonOverride(e.target.value)}
                        placeholder={
                          liveStats.autoPreAvg !== null
                            ? `${liveStats.autoPreAvg.toFixed(2)} (auto from Mar–May logs)`
                            : 'Auto from Mar–May logs or enter manually (m)'
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-xs font-semibold text-slate-700">
                          Post-Monsoon Avg. Water Level (Oct–Nov, m bgl)
                        </label>
                        {liveStats.autoPostAvg !== null && (
                          <span className="text-[11px] font-mono text-emerald-700">
                            Auto (Oct–Nov): {liveStats.autoPostAvg.toFixed(2)} m
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        value={postMonsoonOverride}
                        onChange={(e) => setPostMonsoonOverride(e.target.value)}
                        placeholder={
                          liveStats.autoPostAvg !== null
                            ? `${liveStats.autoPostAvg.toFixed(2)} (auto from Oct–Nov logs)`
                            : 'Auto from Oct–Nov logs or enter manually (m)'
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Monsoon Avg. Water Level (Jun–Sep, m bgl)
                      </label>
                      <div className="px-3 py-2 border border-sky-200 rounded-lg bg-sky-50/50 flex items-center justify-between">
                        <span className="text-xs text-sky-900/80">
                          Auto from Jun–Sep logs ({liveStats.seasonCounts.monsoon} readings)
                        </span>
                        <span className="text-sm font-bold font-mono tabular-nums text-sky-900">
                          {liveStats.autoMonsoonAvg !== null
                            ? `${liveStats.autoMonsoonAvg.toFixed(2)} m`
                            : '—'}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Winter Avg. Water Level (Dec–Feb, m bgl)
                      </label>
                      <div className="px-3 py-2 border border-indigo-200 rounded-lg bg-indigo-50/50 flex items-center justify-between">
                        <span className="text-xs text-indigo-900/80">
                          Auto from Dec–Feb logs ({liveStats.seasonCounts.winter} readings)
                        </span>
                        <span className="text-sm font-bold font-mono tabular-nums text-indigo-900">
                          {liveStats.autoWinterAvg !== null
                            ? `${liveStats.autoWinterAvg.toFixed(2)} m`
                            : '—'}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Net Seasonal Water Table Rise / Recharge (m)
                      </label>
                      <div className="px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 flex items-center justify-between">
                        <span className="text-xs text-slate-500">
                          Pre-Monsoon Avg &minus; Post-Monsoon Avg
                        </span>
                        <span
                          className={`text-sm font-bold font-mono tabular-nums ${
                            liveStats.effectiveNetRise === null
                              ? 'text-slate-400'
                              : liveStats.effectiveNetRise >= 0
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {liveStats.effectiveNetRise !== null
                            ? `${liveStats.effectiveNetRise >= 0 ? '+' : ''}${liveStats.effectiveNetRise.toFixed(2)} m`
                            : '—'}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-xs font-semibold text-slate-700">
                          Total Dry / Silted Wells Observed (Nos.)
                        </label>
                        <span className="text-[11px] font-mono text-slate-500">
                          Auto detected: {liveStats.autoDryCount}
                        </span>
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={drySiltedOverride}
                        onChange={(e) => setDrySiltedOverride(e.target.value)}
                        placeholder={`${liveStats.autoDryCount} (auto-counted from Section 3)`}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Observer / Field Facilitator Signature
                      </label>
                      <input
                        type="text"
                        value={observerSignature}
                        onChange={(e) => setObserverSignature(e.target.value)}
                        placeholder="Name & date of facilitator"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Verified By (Hydrogeologist / MIS Officer)
                      </label>
                      <input
                        type="text"
                        value={verifiedBy}
                        onChange={(e) => setVerifiedBy(e.target.value)}
                        placeholder="Verifier name & designation"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                    </div>
                  </div>
                </section>
                </>
              )}

                {/* Form Action Bar */}
                <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    Baseline Wells: <strong className="text-slate-800">{liveStats.populatedWellsCount}</strong>{' '}
                    · Measurements Logged:{' '}
                    <strong className="text-slate-800">{liveStats.loggedMeasurements}</strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={resetForm}
                      className="px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{editingId ? 'Cancel Edit' : 'Reset Sheet'}</span>
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {submitting
                          ? 'Saving...'
                          : showBaselineView
                            ? editingId
                              ? 'Update Baseline Inventory'
                              : 'Save Baseline Inventory'
                            : editingId
                              ? 'Update Form 12 Record'
                              : 'Save Form 12 Record'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
        </form>
      )}

      {/* Standalone Report View when Entry Form is hidden (View-Only mode) */}
      {hideEntryForm && showReportView && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
            <button
              type="button"
              onClick={() => setShowReportView(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Saved Records</span>
            </button>
          </div>
          <DugwellWaterColumnReport
            dugwellLogs={dugwellLogs}
            currentGeo={{
              orgName: selectedOrgName,
              projectName: selectedProjectName,
              stateName: selectedState,
              districtName: selectedDistrict,
              tehsilName: selectedTehsil,
              blockName: selectedBlock,
              clusterName: selectedCluster,
              gramPanchayat: selectedGramPanchayat,
              villageName: selectedVillage,
              hydrologicalYear,
            }}
            canExportData={Boolean(permissions?.canExportData)}
            onExportCSV={onExportCSV}
          />
        </div>
      )}

      {/* SAVED FORM 12 SUMMARY / DETAILED TABLE (Separated by Active View + Project & Geography Filters) */}
      {!hideSummaryTable && !showReportView && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-2 border-b border-emerald-200 bg-[#E1F3D8] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {showBaselineView ? (
                <Database className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <Droplet className="w-4 h-4 text-blue-700 shrink-0" />
              )}
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                {showBaselineView
                  ? `Saved Observation Dugwell Baseline Inventory Records (${filteredLogs.length}${filteredLogs.length !== baselineSavedRecords.length ? ` of ${baselineSavedRecords.length}` : ''})`
                  : `Saved Water Level Measurement Log Records (${filteredLogs.length}${filteredLogs.length !== measurementLogSavedRecords.length ? ` of ${measurementLogSavedRecords.length}` : ''})`}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* View Mode Switcher: Detailed Table vs Summary Sheets */}
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setTableViewMode('detailed')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                    tableViewMode === 'detailed'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Table2 className="w-3 h-3" />
                  <span>
                    Detailed Table (
                    {showBaselineView
                      ? detailedBaselineRows.length
                      : detailedMeasurementRows.length}
                    )
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTableViewMode('summary')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                    tableViewMode === 'summary'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <LayoutList className="w-3 h-3" />
                  <span>Sheets ({filteredLogs.length})</span>
                </button>
              </div>

              {hideEntryForm && (
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowBaselineView(true)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                      showBaselineView
                        ? 'bg-emerald-800 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Baseline Inventory ({baselineSavedRecords.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowReportView(false);
                      setShowBaselineView(false);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                      !showReportView && !showBaselineView
                        ? 'bg-emerald-800 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Measurement Log ({measurementLogSavedRecords.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReportView(true)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer inline-flex items-center gap-1 ${
                      showReportView
                        ? 'bg-emerald-800 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <BarChart3 className="w-3 h-3" />
                    <span>Report</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {showBaselineView ? (
            <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200">
              {[
                {
                  label: 'Saved Baseline Records',
                  value: String(tableMetrics.totalSheets),
                  accent: 'text-slate-900',
                },
                {
                  label: 'Observation Wells',
                  value: String(detailedBaselineRows.length || tableMetrics.totalWells),
                  accent: 'text-emerald-800',
                },
                {
                  label: 'Villages Covered',
                  value: String(tableMetrics.uniqueVillages),
                  accent: 'text-blue-700',
                },
              ].map((m) => (
                <div key={m.label} className="px-3 py-1.5 flex items-baseline justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                    {m.label}
                  </p>
                  <p className={`text-sm font-bold font-mono tabular-nums shrink-0 ${m.accent}`}>
                    {m.value}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
              {[
                {
                  label: 'Measurement Log Sheets',
                  value: String(tableMetrics.totalSheets),
                  accent: 'text-slate-900',
                },
                {
                  label: 'Observation Wells',
                  value: String(tableMetrics.totalWells),
                  accent: 'text-emerald-800',
                },
                {
                  label: 'Readings Logged',
                  value: String(detailedMeasurementRows.length || tableMetrics.totalReadings),
                  accent: 'text-blue-700',
                },
                {
                  label: 'Avg Seasonal Recharge',
                  value:
                    tableMetrics.avgRecharge !== null
                      ? `${tableMetrics.avgRecharge >= 0 ? '+' : ''}${tableMetrics.avgRecharge.toFixed(2)} m`
                      : '—',
                  accent: 'text-emerald-700',
                },
                {
                  label: 'Dry / Silted Wells',
                  value: String(tableMetrics.totalDry),
                  accent: 'text-rose-700',
                },
              ].map((m) => (
                <div key={m.label} className="px-3 py-1.5 flex items-baseline justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 truncate">
                    {m.label}
                  </p>
                  <p className={`text-sm font-bold font-mono tabular-nums shrink-0 ${m.accent}`}>
                    {m.value}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Search, Project & Geography Filter Toolbar */}
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                <div className="flex-1 min-w-[200px] max-w-xs flex items-center gap-2">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    data-ignore-dirty="true"
                    value={tableSearch}
                    onChange={(e) => setTableSearch(e.target.value)}
                    placeholder={
                      showBaselineView
                        ? 'Search well code, owner, village...'
                        : 'Search well code, owner, village, observer...'
                    }
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {!showBaselineView && (
                  <>
                    <select
                      data-ignore-dirty="true"
                      value={tableYearFilter}
                      onChange={(e) => setTableYearFilter(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="">All Years ({tableYears.length})</option>
                      {tableYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                    <select
                      data-ignore-dirty="true"
                      value={tableMonthFilter === '' ? '' : String(tableMonthFilter)}
                      onChange={(e) =>
                        setTableMonthFilter(e.target.value ? Number(e.target.value) : '')
                      }
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="">All Months</option>
                      {DUGWELL_MONTHS.map((m) => (
                        <option key={m.value} value={String(m.value)}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowTableGeoFilters((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                    showTableGeoFilters
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  <span>
                    Project &amp; Geography Filters
                    {activeTableFilterCount > 0 ? ` (${activeTableFilterCount})` : ''}
                  </span>
                </button>

                {(selectedOrgName || selectedProjectName || selectedVillage) && (
                  <button
                    type="button"
                    onClick={matchTableFiltersToCurrentForm}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 bg-white hover:bg-sky-50 text-sky-800 border border-sky-200 transition cursor-pointer"
                    title="Filter saved records using the Project & Geography currently selected above"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Match Current Form</span>
                  </button>
                )}

                {activeTableFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={clearAllTableFilters}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Clear Filters</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {hideEntryForm && onShowEntryForm && (
                  <button
                    type="button"
                    onClick={onShowEntryForm}
                    className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-900 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {showBaselineView ? 'New Baseline Inventory' : 'New Monitoring Sheet'}
                    </span>
                  </button>
                )}

                {permissions?.canExportData && (
                  <button
                    type="button"
                    onClick={handleExportSheetCSV}
                    disabled={filteredLogs.length === 0}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV</span>
                  </button>
                )}
              </div>
            </div>

            {/* Cascading Project & Geography Selection Filter Grid */}
            {showTableGeoFilters && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-2 pt-2 border-t border-slate-200/80">
                {[
                  {
                    label: 'Organization',
                    value: tableOrgFilter,
                    options: tableGeoOptions.orgs,
                    onChange: (val: string) => {
                      setTableOrgFilter(val);
                      setTableProjectFilter('');
                      setTableStateFilter('');
                      setTableDistrictFilter('');
                      setTableTehsilFilter('');
                      setTableBlockFilter('');
                      setTableClusterFilter('');
                      setTableGpFilter('');
                      setTableVillageFilter('');
                    },
                  },
                  {
                    label: 'Project',
                    value: tableProjectFilter,
                    options: tableGeoOptions.projects,
                    onChange: (val: string) => {
                      setTableProjectFilter(val);
                      setTableStateFilter('');
                      setTableDistrictFilter('');
                      setTableTehsilFilter('');
                      setTableBlockFilter('');
                      setTableClusterFilter('');
                      setTableGpFilter('');
                      setTableVillageFilter('');
                    },
                  },
                  {
                    label: 'State',
                    value: tableStateFilter,
                    options: tableGeoOptions.states,
                    onChange: (val: string) => {
                      setTableStateFilter(val);
                      setTableDistrictFilter('');
                      setTableTehsilFilter('');
                      setTableBlockFilter('');
                      setTableClusterFilter('');
                      setTableGpFilter('');
                      setTableVillageFilter('');
                    },
                  },
                  {
                    label: 'District',
                    value: tableDistrictFilter,
                    options: tableGeoOptions.districts,
                    onChange: (val: string) => {
                      setTableDistrictFilter(val);
                      setTableTehsilFilter('');
                      setTableBlockFilter('');
                      setTableClusterFilter('');
                      setTableGpFilter('');
                      setTableVillageFilter('');
                    },
                  },
                  {
                    label: 'Tehsil',
                    value: tableTehsilFilter,
                    options: tableGeoOptions.tehsils,
                    onChange: (val: string) => {
                      setTableTehsilFilter(val);
                      setTableBlockFilter('');
                      setTableClusterFilter('');
                      setTableGpFilter('');
                      setTableVillageFilter('');
                    },
                  },
                  {
                    label: 'Block',
                    value: tableBlockFilter,
                    options: tableGeoOptions.blocks,
                    onChange: (val: string) => {
                      setTableBlockFilter(val);
                      setTableClusterFilter('');
                      setTableGpFilter('');
                      setTableVillageFilter('');
                    },
                  },
                  {
                    label: 'Cluster',
                    value: tableClusterFilter,
                    options: tableGeoOptions.clusters,
                    onChange: (val: string) => {
                      setTableClusterFilter(val);
                      setTableGpFilter('');
                      setTableVillageFilter('');
                    },
                  },
                  {
                    label: 'Gram Panchayat',
                    value: tableGpFilter,
                    options: tableGeoOptions.gps,
                    onChange: (val: string) => {
                      setTableGpFilter(val);
                      setTableVillageFilter('');
                    },
                  },
                  {
                    label: 'Village',
                    value: tableVillageFilter,
                    options: tableGeoOptions.villages,
                    onChange: (val: string) => setTableVillageFilter(val),
                  },
                ].map((f) => (
                  <div key={f.label} className="min-w-0">
                    <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-500 mb-0.5 truncate">
                      {f.label}
                    </label>
                    <select
                      data-ignore-dirty="true"
                      value={f.value}
                      onChange={(e) => f.onChange(e.target.value)}
                      className="w-full px-2 py-1.5 text-[11px] bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600 truncate"
                    >
                      <option value="">All ({f.options.length})</option>
                      {f.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            {filteredLogs.length === 0 ? (
              <div className="px-6 py-10 text-center">
                {showBaselineView ? (
                  <>
                    <Database className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">
                      {activeTableFilterCount > 0
                        ? 'No saved Baseline Inventory records match the selected Project & Geography filters'
                        : 'No Observation Dugwell Baseline Inventory records saved yet'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {activeTableFilterCount > 0
                        ? 'Adjust or clear the Project & Geography filters above to view more records.'
                        : 'Select all Project & Geography details above, add static well parameters, and click Save Baseline Inventory.'}
                    </p>
                  </>
                ) : (
                  <>
                    <Droplet className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">
                      {activeTableFilterCount > 0
                        ? 'No saved Water Level Measurement Log records match the selected filters'
                        : 'No Water Level Measurement Log records saved yet'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {activeTableFilterCount > 0
                        ? 'Adjust or clear the Project & Geography filters above to view more records.'
                        : 'Select your geography and monitoring details above, enter water level readings, and save Form 12.'}
                    </p>
                  </>
                )}
              </div>
            ) : showBaselineView && tableViewMode === 'detailed' ? (
              <div className="space-y-0">
                {detailedBaselineRows.length === 0 ? (
                  <div className="px-6 py-10 text-center text-xs text-slate-500">
                    No saved observation well rows match the current search/filters.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse min-w-[1640px]">
                    <thead>
                      <tr className="bg-emerald-50/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        <th className="py-2.5 px-2.5 text-center w-12">Sr.</th>
                        <th className="py-2.5 px-3 min-w-[190px]">Project / Village</th>
                        <th className="py-2.5 px-3 min-w-[160px]">GP / Cluster / Block</th>
                        <th className="py-2.5 px-3 min-w-[190px]">Well Code</th>
                        <th className="py-2.5 px-2.5">Ownership</th>
                        <th className="py-2.5 px-3 min-w-[190px]">Owner Name &amp; Father/Husband</th>
                        <th className="py-2.5 px-3 min-w-[160px]">GPS (Lat / Long)</th>
                        <th className="py-2.5 px-2 text-center">Year</th>
                        <th className="py-2.5 px-2 text-right">Dia. (m)</th>
                        <th className="py-2.5 px-2 text-right">Parapet (agl, m)</th>
                        <th className="py-2.5 px-2 text-right">Total Depth MP (m)</th>
                        <th className="py-2.5 px-2.5">Lining (L)</th>
                        <th className="py-2.5 px-2.5">Pumping (P)</th>
                        <th className="py-2.5 px-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {detailedBaselineRows.map(({ rec, well, wellIndex }, flatIdx) => (
                        <tr
                          key={`${rec.id}_${well.wellCode || wellIndex}`}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="py-2 px-2.5 text-center font-mono text-slate-500">
                            {String(flatIdx + 1).padStart(2, '0')}
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-semibold text-slate-900">{rec.village}</div>
                            <div className="text-[10px] text-slate-500 truncate max-w-[200px]">
                              {rec.projectName || rec.districtName || '—'}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-slate-600 text-[11px]">
                            <div>{rec.gramPanchayat || '—'}</div>
                            <div className="text-[10px] text-slate-400">
                              {[rec.cluster || rec.clusterName, rec.blockName]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                            </div>
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                            {well.wellCode || '—'}
                          </td>
                          <td className="py-2 px-2.5">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                                well.ownership === 'Community'
                                  ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                  : well.ownership === 'Individual'
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'text-slate-500'
                              }`}
                            >
                              {well.ownership || '—'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-slate-800 font-medium">
                            {well.ownerName || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                            {well.gpsCoordinates || '—'}
                          </td>
                          <td className="py-2 px-2 text-center font-mono text-slate-700">
                            {well.yearOfConst || '—'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-800">
                            {well.wellDiameterM || '—'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-800">
                            {well.parapetHeightM || '—'}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-emerald-800">
                            {well.totalDepthFromMpM || '—'}
                          </td>
                          <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap text-[11px]">
                            {well.liningType === 'P'
                              ? 'Pucca (P)'
                              : well.liningType === 'K'
                                ? 'Kuchha (K)'
                                : well.liningType === 'R'
                                  ? 'Ring (R)'
                                  : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-slate-700 whitespace-nowrap text-[11px]">
                            {well.pumpingMode === 'E'
                              ? 'Electric (E)'
                              : well.pumpingMode === 'D'
                                ? 'Diesel (D)'
                                : well.pumpingMode === 'S'
                                  ? 'Solar (S)'
                                  : well.pumpingMode === 'M'
                                    ? 'Manual (M)'
                                    : '—'}
                          </td>
                          <td className="py-2 px-2.5 text-right whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingRecord(rec)}
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition cursor-pointer"
                                title="View full baseline sheet in tabular modal"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {canEditRow(rec) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCaptchaAction({ kind: 'edit_record', record: rec })
                                  }
                                  className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded transition cursor-pointer"
                                  title="Edit baseline inventory (CAPTCHA protected)"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                  <CaptchaLockIndicator size="xs" />
                                </button>
                              )}
                              {permissions?.canDeleteRecords && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCaptchaAction({ kind: 'delete_record', record: rec })
                                  }
                                  className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer"
                                  title="Delete baseline inventory (CAPTCHA protected)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <CaptchaLockIndicator size="xs" />
                                </button>
                              )}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="px-4 py-2 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-800">Remark:</span> Agl = Above Ground Level, MP = Measuring Point, BGL = Below Ground Level
                </div>
              </div>
            ) : !showBaselineView && tableViewMode === 'detailed' ? (
              <div className="space-y-0">
                {detailedMeasurementRows.length === 0 ? (
                  <div className="px-6 py-10 text-center text-xs text-slate-500">
                    No saved water level measurement reading rows match the current search/filters.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse min-w-[1640px]">
                    <thead>
                      <tr className="bg-sky-50/80 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        <th className="py-2.5 px-2.5 text-center w-12">Sr.</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Year / Month</th>
                        <th className="py-2.5 px-3 min-w-[180px]">Project / Village</th>
                        <th className="py-2.5 px-3 min-w-[180px]">Well Code</th>
                        <th className="py-2.5 px-2.5">Ownership</th>
                        <th className="py-2.5 px-3 min-w-[150px]">Owner Name</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Obs. Date &amp; Time</th>
                        <th className="py-2.5 px-2 text-right">Depth MP (A) [m]</th>
                        <th className="py-2.5 px-2 text-right">Parapet (B) [m]</th>
                        <th className="py-2.5 px-2 text-right">WL bgl (A−B) [m]</th>
                        <th className="py-2.5 px-2 text-right">Water Col. [m]</th>
                        <th className="py-2.5 px-2.5">Status</th>
                        <th className="py-2.5 px-3 min-w-[160px]">Remarks</th>
                        <th className="py-2.5 px-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {detailedMeasurementRows.map(
                        ({ rec, row, matchedWell, monthNum, seasonLabel }, flatIdx) => (
                          <tr
                            key={`${rec.id}_${row.wellCode}_${flatIdx}`}
                            className="hover:bg-slate-50/80 transition-colors"
                          >
                            <td className="py-2 px-2.5 text-center font-mono text-slate-500">
                              {String(flatIdx + 1).padStart(2, '0')}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              <div className="font-mono font-semibold text-slate-900">
                                {formatYearFY(rec.hydrologicalYear) || '—'}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {monthNum ? `${getMonthLabel(monthNum)} · ${seasonLabel}` : seasonLabel}
                              </div>
                            </td>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-slate-900">{rec.village}</div>
                              <div className="text-[10px] text-slate-500 truncate max-w-[190px]">
                                {rec.projectName || rec.districtName || '—'}
                              </div>
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                              {row.wellCode || '—'}
                            </td>
                            <td className="py-2 px-2.5">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                                  matchedWell?.ownership === 'Community'
                                    ? 'bg-sky-50 text-sky-800 border border-sky-200'
                                    : matchedWell?.ownership === 'Individual'
                                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                      : 'text-slate-500'
                                }`}
                              >
                                {matchedWell?.ownership || '—'}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-slate-800">
                              {matchedWell?.ownerName || '—'}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                              {row.observationDateTime
                                ? row.observationDateTime.replace('T', ' ')
                                : '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-800">
                              {row.depthToWaterMpM || '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                              {row.parapetHeightM || matchedWell?.parapetHeightM || '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-blue-800">
                              {row.waterLevelBglM || '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-emerald-800">
                              {row.waterColumnM || '—'}
                            </td>
                            <td className="py-2 px-2.5">
                              {row.wellStatus ? (
                                <span
                                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                                    row.wellStatus === 'Dry' || row.wellStatus === 'Silted'
                                      ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                      : row.wellStatus === 'Pumping'
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  }`}
                                >
                                  {row.wellStatus}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-700 text-[11px]">
                              {row.waterQualityRemarks || '—'}
                            </td>
                            <td className="py-2 px-2.5 text-right whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setViewingRecord(rec)}
                                  className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition cursor-pointer"
                                  title="View full measurement log sheet in tabular modal"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {canEditRow(rec) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCaptchaAction({ kind: 'edit_record', record: rec })
                                    }
                                    className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded transition cursor-pointer"
                                    title="Edit monitoring sheet (CAPTCHA protected)"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                    <CaptchaLockIndicator size="xs" />
                                  </button>
                                )}
                                {permissions?.canDeleteRecords && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCaptchaAction({ kind: 'delete_record', record: rec })
                                    }
                                    className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition cursor-pointer"
                                    title="Delete monitoring sheet (CAPTCHA protected)"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <CaptchaLockIndicator size="xs" />
                                  </button>
                                )}
                              </span>
                            </td>
                          </tr>
                        )
                      )}
                    </tbody>
                  </table>
                )}
                <div className="px-4 py-2 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-800">Remark:</span> Agl = Above Ground Level, MP = Measuring Point, BGL = Below Ground Level
                </div>
              </div>
            ) : showBaselineView ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Project / Village</th>
                    <th className="py-2.5 px-4">GP / Cluster / Tehsil</th>
                    <th className="py-2.5 px-4">Block / District / State</th>
                    <th className="py-2.5 px-4">Watershed</th>
                    <th className="py-2.5 px-4 text-right">Wells</th>
                    <th className="py-2.5 px-4">Saved Well Codes</th>
                    <th className="py-2.5 px-4">Saved Date</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredLogs.map((rec) => {
                    const wellCodes = (rec.dugwellData?.baselineWells || [])
                      .filter(hasPopulatedBaselineWell)
                      .map((w) => w.wellCode)
                      .filter(Boolean);
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">
                            {rec.village}
                            {rec.villageCode ? (
                              <span className="ml-1.5 text-[10px] font-mono text-slate-500">
                                ({rec.villageCode})
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                            {rec.projectName || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          <div>{rec.gramPanchayat || '—'}</div>
                          <div className="text-[11px] text-slate-400">
                            {[rec.cluster || rec.clusterName, rec.tehsilName]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">
                          <div>{rec.blockName || '—'}</div>
                          <div className="text-[11px] text-slate-400">
                            {[rec.districtName, rec.stateName].filter(Boolean).join(', ') || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {rec.watershedName || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-800">
                          {rec.totalObservationWells}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700 max-w-[240px]">
                          {wellCodes.length > 0 ? (
                            <span title={wellCodes.join(', ')}>
                              {wellCodes.slice(0, 2).join(', ')}
                              {wellCodes.length > 2 ? ` +${wellCodes.length - 2} more` : ''}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                          {rec.entryDate || (rec.createdAt ? rec.createdAt.slice(0, 10) : '—')}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(rec)}
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                              title="View baseline inventory details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {canEditRow(rec) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setCaptchaAction({ kind: 'edit_record', record: rec })
                                }
                                className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded transition"
                                title="Edit baseline inventory (CAPTCHA protected)"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                <CaptchaLockIndicator size="xs" />
                              </button>
                            )}
                            {permissions?.canDeleteRecords && (
                              <button
                                type="button"
                                onClick={() =>
                                  setCaptchaAction({ kind: 'delete_record', record: rec })
                                }
                                className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                title="Delete baseline inventory (CAPTCHA protected)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <CaptchaLockIndicator size="xs" />
                              </button>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-4">Hydro. Year</th>
                    <th className="py-2.5 px-4">Project / Village</th>
                    <th className="py-2.5 px-4">GP / Cluster / Tehsil</th>
                    <th className="py-2.5 px-4">Watershed</th>
                    <th className="py-2.5 px-4 text-right">Wells</th>
                    <th className="py-2.5 px-4 text-right">Readings</th>
                    <th className="py-2.5 px-4 text-right">Pre / Post (m bgl)</th>
                    <th className="py-2.5 px-4 text-right">Net Rise (m)</th>
                    <th className="py-2.5 px-4 text-right">Dry</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredLogs.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                        {formatYearFY(rec.hydrologicalYear) || '—'}
                        {rec.hydrologicalYear && (
                          <div className="text-[10px] font-sans font-normal text-slate-500">
                            {rec.monitoringFrequency}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">
                          {rec.village}
                          {rec.villageCode ? (
                            <span className="ml-1.5 text-[10px] font-mono text-slate-500">
                              ({rec.villageCode})
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                          {rec.projectName || rec.districtName || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        <div>{rec.gramPanchayat || '—'}</div>
                        <div className="text-[11px] text-slate-400">
                          {[rec.cluster || rec.clusterName, rec.tehsilName]
                            .filter(Boolean)
                            .join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {rec.watershedName || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                        {rec.totalObservationWells}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                        {rec.totalMeasurementsLogged}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {rec.preMonsoonAvgBglM !== null && rec.preMonsoonAvgBglM !== undefined
                          ? rec.preMonsoonAvgBglM.toFixed(2)
                          : '—'}{' '}
                        /{' '}
                        {rec.postMonsoonAvgBglM !== null && rec.postMonsoonAvgBglM !== undefined
                          ? rec.postMonsoonAvgBglM.toFixed(2)
                          : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                          rec.netSeasonalRiseM === null || rec.netSeasonalRiseM === undefined
                            ? 'text-slate-400'
                            : rec.netSeasonalRiseM >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {rec.netSeasonalRiseM !== null && rec.netSeasonalRiseM !== undefined
                          ? `${rec.netSeasonalRiseM >= 0 ? '+' : ''}${rec.netSeasonalRiseM.toFixed(2)}`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-rose-700">
                        {rec.totalDrySiltedWells}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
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
                              onClick={() =>
                                setCaptchaAction({ kind: 'edit_record', record: rec })
                              }
                              className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded transition"
                              title="Edit monitoring sheet (CAPTCHA protected)"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <CaptchaLockIndicator size="xs" />
                            </button>
                          )}
                          {permissions?.canDeleteRecords && (
                            <button
                              type="button"
                              onClick={() =>
                                setCaptchaAction({ kind: 'delete_record', record: rec })
                              }
                              className="inline-flex items-center gap-0.5 p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                              title="Delete monitoring sheet (CAPTCHA protected)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <CaptchaLockIndicator size="xs" />
                            </button>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      <DugwellRecordDetailModal
        record={viewingRecord}
        isBaselineOnly={Boolean(viewingRecord && isBaselineInventoryRecord(viewingRecord))}
        onClose={() => setViewingRecord(null)}
        canEdit={Boolean(viewingRecord && canEditRow(viewingRecord))}
        onEdit={
          viewingRecord
            ? () => {
                const target = viewingRecord;
                setViewingRecord(null);
                setCaptchaAction({ kind: 'edit_record', record: target });
              }
            : undefined
        }
      />

      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(captchaAction)}
        title={
          captchaAction?.kind === 'edit_record'
            ? 'Verify to Edit Monitoring Sheet'
            : captchaAction?.kind === 'delete_record'
              ? 'Verify to Delete Monitoring Sheet'
              : captchaAction?.kind === 'edit_baseline'
                ? 'Verify to Edit Baseline Well'
                : captchaAction?.kind === 'delete_baseline'
                  ? 'Verify to Delete Baseline Well'
                  : captchaAction?.kind === 'edit_measurement'
                    ? 'Verify to Edit Water Level Reading'
                    : 'Verify to Delete Water Level Reading'
        }
        itemLabel={
          captchaAction?.kind === 'edit_record' || captchaAction?.kind === 'delete_record'
            ? `${captchaAction.record.village} — ${formatYearFY(captchaAction.record.hydrologicalYear) || 'Baseline Inventory'}`
            : captchaAction?.label || ''
        }
        itemSublabel={
          captchaAction?.kind === 'edit_record' || captchaAction?.kind === 'delete_record'
            ? [
                captchaAction.record.projectName,
                `${captchaAction.record.totalObservationWells} wells`,
                `${captchaAction.record.totalMeasurementsLogged} readings`,
              ]
                .filter(Boolean)
                .join(' · ')
            : captchaAction?.sublabel
        }
        warningMessage={
          captchaAction?.kind === 'delete_record'
            ? 'This permanently removes the entire saved Dugwell Groundwater Monitoring sheet and all linked readings.'
            : captchaAction?.kind === 'delete_baseline'
              ? 'Deleting this saved observation well removes its static parameters and unlinks its row from the Water Level Measurement Log.'
              : captchaAction?.kind === 'delete_measurement'
                ? 'This clears the saved water level reading values for this well while keeping the linked well row in the sheet.'
                : captchaAction?.kind === 'edit_record'
                  ? 'Solve the arithmetic check to unlock and edit this saved monitoring sheet.'
                  : captchaAction?.kind === 'edit_baseline'
                    ? 'Solve the arithmetic check to unlock this saved baseline well row for editing.'
                    : 'Solve the arithmetic check to unlock this saved water level reading for editing.'
        }
        confirmButtonLabel={
          captchaAction?.kind === 'edit_record'
            ? 'Unlock & Edit Sheet'
            : captchaAction?.kind === 'edit_baseline'
              ? 'Unlock Baseline Row'
              : captchaAction?.kind === 'edit_measurement'
                ? 'Unlock Reading Row'
                : captchaAction?.kind === 'delete_measurement'
                  ? 'Clear Saved Reading'
                  : 'Delete Permanently'
        }
        tone={
          captchaAction?.kind === 'edit_record' ||
          captchaAction?.kind === 'edit_baseline' ||
          captchaAction?.kind === 'edit_measurement'
            ? 'warning'
            : 'danger'
        }
        onConfirm={handleConfirmCaptcha}
        onCancel={() => setCaptchaAction(null)}
      />
    </div>
  );
}
