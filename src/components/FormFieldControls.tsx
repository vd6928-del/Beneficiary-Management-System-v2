/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  FolderKanban,
  Lock,
  MapPin,
  Plus,
  RotateCcw,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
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

export const YEAR_OPTIONS: string[] = Array.from(
  { length: 2050 - 2020 + 1 },
  (_, idx) => {
    const startYear = 2020 + idx;
    return `${startYear}-${String(startYear + 1).slice(-2)}`;
  }
);

export const MONTH_OPTIONS = [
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

export function deriveYearMonthFromDate(dateStr: string): {
  year: string;
  month: string;
  fyYear: string;
} {
  if (!dateStr || dateStr.length < 7) {
    return { year: '', month: '', fyYear: '' };
  }
  const parts = dateStr.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return { year: '', month: '', fyYear: '' };
  }
  const monthName = MONTH_OPTIONS[m - 1] || '';
  const fyStart = m >= 4 ? y : y - 1;
  const fyYear = `${fyStart}-${String(fyStart + 1).slice(-2)}`;
  return { year: String(y), month: monthName, fyYear };
}

export function formatYearFY(
  raw: string | number | undefined | null,
  fallbackDate?: string
): string {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) {
    return fallbackDate ? deriveYearMonthFromDate(fallbackDate).fyYear : '';
  }
  const shortFyMatch = cleaned.match(/^(\d{4})\s*-\s*(\d{2})$/);
  if (shortFyMatch) {
    return `${shortFyMatch[1]}-${shortFyMatch[2]}`;
  }
  const longFyMatch = cleaned.match(/^(\d{4})\s*-\s*(\d{4})$/);
  if (longFyMatch) {
    return `${longFyMatch[1]}-${longFyMatch[2].slice(-2)}`;
  }
  const singleYearMatch = cleaned.match(/^(\d{4})$/);
  if (singleYearMatch) {
    const start = Number(singleYearMatch[1]);
    if (Number.isFinite(start) && start >= 1900 && start <= 2100) {
      return `${start}-${String(start + 1).slice(-2)}`;
    }
  }
  return cleaned;
}

export function formatMonthYearFY(
  monthYear: string | undefined | null,
  fallbackMonth?: string,
  fallbackYear?: string
): string {
  const cleaned = String(monthYear ?? '').trim();
  if (cleaned) {
    if (/\d{4}-\d{2}\b/.test(cleaned)) {
      return cleaned;
    }
    return cleaned.replace(/\b(\d{4})\b/, (_, yr) => formatYearFY(yr));
  }
  const m = String(fallbackMonth ?? '').trim();
  const y = formatYearFY(fallbackYear);
  return [m, y].filter(Boolean).join(' ');
}

export function normalizeYearDropdownOptions(
  options: string[],
  baseYears: string[] = YEAR_OPTIONS
): string[] {
  const seen = new Set<string>();
  const combined: string[] = [];
  for (const item of [...baseYears, ...options]) {
    const formatted = formatYearFY(item);
    if (!formatted) continue;
    if (!seen.has(formatted)) {
      seen.add(formatted);
      combined.push(formatted);
    }
  }
  return combined.sort((a, b) => a.localeCompare(b));
}

interface ManagedDropdownProps {
  fieldKey: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  defaultOptions: string[];
  required?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  accentRingClass?: string;
}

/**
 * Dropdown control with built-in "+ Add" option management strictly for
 * Admin, Project Manager, and State Incharge roles.
 */
export function ManagedDropdown({
  fieldKey,
  label,
  value,
  onChange,
  defaultOptions,
  required = false,
  placeholder = '-- Select --',
  disabled = false,
  className = '',
  accentRingClass = 'focus:ring-blue-500',
}: ManagedDropdownProps) {
  const { profile } = useAuth();
  const {
    getOptions,
    getCustomOptionsForField,
    canManageDropdowns,
    addDropdownOption,
    removeDropdownOption,
  } = usePortalConfig();
  const [adding, setAdding] = useState(false);
  const [newOptionText, setNewOptionText] = useState('');
  const [saving, setSaving] = useState(false);

  const isFieldWorkerVillageRestricted =
    fieldKey === 'village_name' &&
    profile?.role === 'field_worker' &&
    Array.isArray(profile.assignedVillages) &&
    profile.assignedVillages.length > 0;

  const customFieldOptions = useMemo(
    () => getCustomOptionsForField(fieldKey),
    [getCustomOptionsForField, fieldKey]
  );

  const isYearField =
    fieldKey === 'dugwell_hydrological_year' ||
    fieldKey === 'cropCutting.year' ||
    fieldKey === 'reporting_year';

  const normalizedValue = isYearField ? formatYearFY(value) : value;

  const mergedOptions = useMemo(() => {
    const base = isFieldWorkerVillageRestricted
      ? [...(profile?.assignedVillages || [])]
      : getOptions(fieldKey, defaultOptions);
    const list = isYearField ? normalizeYearDropdownOptions(base) : base;
    if (
      normalizedValue &&
      !list.some((o) => o.toLowerCase() === normalizedValue.toLowerCase())
    ) {
      return [normalizedValue, ...list];
    }
    return list;
  }, [
    isFieldWorkerVillageRestricted,
    profile?.assignedVillages,
    getOptions,
    fieldKey,
    defaultOptions,
    isYearField,
    normalizedValue,
  ]);

  const handleSaveNewOption = async () => {
    const clean = newOptionText.trim();
    if (!clean || saving) return;
    setSaving(true);
    try {
      const ok = await addDropdownOption(fieldKey, clean);
      if (ok) {
        onChange(clean);
        setNewOptionText('');
        setAdding(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveCustomOption = async (id: string, optValue: string) => {
    await removeDropdownOption(id);
    if (value.trim().toLowerCase() === optValue.trim().toLowerCase()) {
      onChange('');
    }
  };

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-xs font-semibold text-gray-700 truncate">
          {label} {required && <span className="text-red-500">*</span>}
          {isFieldWorkerVillageRestricted && (
            <span className="ml-1 text-[10px] font-medium text-emerald-700">
              (Own Villages)
            </span>
          )}
        </label>
        {canManageDropdowns && !disabled && (
          <button
            type="button"
            onClick={() => setAdding((prev) => !prev)}
            className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-0.5 shrink-0"
            title={`Add or remove dropdown values for ${label} (Admin / PM / State Incharge)`}
          >
            <Plus className="w-3 h-3" />
            <span>{adding ? 'Close' : 'Add Option'}</span>
          </button>
        )}
      </div>

      <select
        value={normalizedValue}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        disabled={disabled}
        className={`w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 ${accentRingClass} disabled:bg-gray-100 disabled:text-gray-500`}
      >
        <option value="">{placeholder}</option>
        {mergedOptions.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>

      {adding && canManageDropdowns && (
        <div className="mt-1.5 space-y-1.5 p-2 bg-blue-50/80 border border-blue-200 rounded-lg">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newOptionText}
              onChange={(e) => setNewOptionText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSaveNewOption();
                }
              }}
              placeholder={`New ${label} value...`}
              className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-blue-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
              autoFocus
            />
            <button
              type="button"
              disabled={saving || !newOptionText.trim()}
              onClick={() => void handleSaveNewOption()}
              className="px-2 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
            >
              <Check className="w-3 h-3" />
              <span>Add</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(false);
                setNewOptionText('');
              }}
              className="p-1 text-slate-500 hover:text-slate-800 rounded"
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {customFieldOptions.length > 0 && (
            <div className="pt-1 border-t border-blue-200/70 max-h-28 overflow-y-auto space-y-1">
              {customFieldOptions.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 px-2 py-1 bg-white/90 rounded border border-blue-100 text-[11px]"
                >
                  <span className="truncate text-slate-700 font-medium">{item.value}</span>
                  <button
                    type="button"
                    onClick={() => void handleRemoveCustomOption(item.id, item.value)}
                    className="p-0.5 text-slate-400 hover:text-rose-600 rounded shrink-0"
                    title={`Remove "${item.value}"`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface ProjectGeoSelection {
  organizationId: string;
  organizationName: string;
  projectId: string;
  projectName: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat?: string;
  villageName: string;
}

export const EMPTY_PROJECT_GEO: ProjectGeoSelection = {
  organizationId: '',
  organizationName: '',
  projectId: '',
  projectName: '',
  stateName: '',
  districtName: '',
  tehsilName: '',
  blockName: '',
  clusterName: '',
  gramPanchayat: '',
  villageName: '',
};

interface ProjectGeoLinkSelectorProps {
  value: ProjectGeoSelection;
  onChange: (next: ProjectGeoSelection) => void;
  showVillage?: boolean;
  showGramPanchayat?: boolean;
  compact?: boolean;
  lockedOrganizationId?: string | null;
  lockedProjectId?: string | null;
  requiredFields?: Partial<
    Record<'stateName' | 'districtName' | 'blockName' | 'villageName', boolean>
  >;
}

/**
 * Shared hook that resolves/enriches partial geo fields (from a Beneficiary or saved record)
 * into a complete 9-level ProjectGeoSelection without breaking workspace locks.
 */
export function useGeoSelectionResolver() {
  const { profile } = useAuth();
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

  const isOrgScopedWorkspace = activeOrganizationId !== 'ALL' && Boolean(activeOrganization);
  const isProjectScopedWorkspace = activeProjectId !== 'ALL' && Boolean(activeProject);

  const effectiveProjects = scopedProjects.length > 0 ? scopedProjects : projects;
  const effectiveLocations =
    scopedProjectLocations.length > 0 ? scopedProjectLocations : projectLocations;

  const allowedVillages = useMemo(
    () =>
      profile?.role === 'field_worker' && profile.assignedVillages.length > 0
        ? profile.assignedVillages
        : null,
    [profile]
  );

  const linkedNodes = useMemo(
    () =>
      buildLinkedGeoNodes({
        organizations,
        projects: effectiveProjects,
        projectLocations: effectiveLocations,
        locationDirectory,
        allowedVillages,
      }),
    [organizations, effectiveProjects, effectiveLocations, locationDirectory, allowedVillages]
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

  const lockedFields = useMemo<GeoLockedFields>(
    () => ({
      organizationId: isOrgScopedWorkspace || isOrganizationLocked,
      projectId: isProjectScopedWorkspace || isProjectLocked,
    }),
    [isOrgScopedWorkspace, isOrganizationLocked, isProjectScopedWorkspace, isProjectLocked]
  );

  return useMemo(
    () => (seed: Partial<ProjectGeoSelection>): ProjectGeoSelection => {
      const mergedSeed: Partial<GeoHierarchyState> = {
        ...seed,
        ...(isOrgScopedWorkspace && activeOrganization
          ? {
              organizationId: activeOrganization.id,
              organizationName: activeOrganization.name,
            }
          : {}),
        ...(isProjectScopedWorkspace && activeProject
          ? {
              projectId: activeProject.id,
              projectName: activeProject.name,
            }
          : {}),
      };
      return resolveRecordGeoSelection({
        nodes: linkedNodes,
        organizations,
        projects: effectiveProjects,
        locationDirectory,
        seed: mergedSeed,
        allowedVillages,
        fallbackDropdowns,
        lockedFields,
      });
    },
    [
      linkedNodes,
      organizations,
      effectiveProjects,
      locationDirectory,
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
      isOrgScopedWorkspace,
      activeOrganization,
      isProjectScopedWorkspace,
      activeProject,
    ]
  );
}

/**
 * Links any form strictly in entry order across the complete hierarchy:
 * Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
 */
export function ProjectGeoLinkSelector({
  value,
  onChange,
  showVillage = true,
  showGramPanchayat = true,
  compact = false,
  lockedOrganizationId = null,
  lockedProjectId = null,
  requiredFields = {},
}: ProjectGeoLinkSelectorProps) {
  const { profile } = useAuth();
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

  const effectiveProjects = scopedProjects.length > 0 ? scopedProjects : projects;
  const effectiveProjectLocations =
    scopedProjectLocations.length > 0 ? scopedProjectLocations : projectLocations;

  const propOrg = useMemo(
    () =>
      lockedOrganizationId
        ? organizations.find((o) => o.id === lockedOrganizationId) || null
        : null,
    [lockedOrganizationId, organizations]
  );
  const propProject = useMemo(
    () =>
      lockedProjectId
        ? effectiveProjects.find((p) => p.id === lockedProjectId) ||
          projects.find((p) => p.id === lockedProjectId) ||
          null
        : null,
    [lockedProjectId, effectiveProjects, projects]
  );

  const isOrgScopedWorkspace =
    (activeOrganizationId !== 'ALL' && Boolean(activeOrganization)) || Boolean(propOrg);
  const isProjectScopedWorkspace =
    (activeProjectId !== 'ALL' && Boolean(activeProject)) || Boolean(propProject);

  const lockedTargetOrg = propOrg || (activeOrganizationId !== 'ALL' ? activeOrganization : null);
  const lockedTargetProj = propProject || (activeProjectId !== 'ALL' ? activeProject : null);

  const orgLockActive = isOrgScopedWorkspace || isOrganizationLocked || Boolean(lockedOrganizationId);
  const projLockActive = isProjectScopedWorkspace || isProjectLocked || Boolean(lockedProjectId);

  const lockedFields = useMemo<GeoLockedFields>(
    () => ({
      organizationId: orgLockActive,
      projectId: projLockActive,
    }),
    [orgLockActive, projLockActive]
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

  const linkedNodes = useMemo(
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

  const effectiveOrgId =
    isOrgScopedWorkspace && lockedTargetOrg ? lockedTargetOrg.id : value.organizationId;

  const effectiveProjectId =
    isProjectScopedWorkspace && lockedTargetProj ? lockedTargetProj.id : value.projectId;

  const currentGeoState = useMemo<GeoHierarchyState>(
    () => ({
      organizationId: effectiveOrgId,
      organizationName:
        (isOrgScopedWorkspace && lockedTargetOrg?.name) || value.organizationName || '',
      projectId: effectiveProjectId,
      projectName:
        (isProjectScopedWorkspace && lockedTargetProj?.name) || value.projectName || '',
      stateName: value.stateName || '',
      districtName: value.districtName || '',
      tehsilName: value.tehsilName || '',
      blockName: value.blockName || '',
      clusterName: value.clusterName || '',
      gramPanchayat: value.gramPanchayat || '',
      villageName: value.villageName || '',
    }),
    [
      effectiveOrgId,
      effectiveProjectId,
      isOrgScopedWorkspace,
      isProjectScopedWorkspace,
      lockedTargetOrg,
      lockedTargetProj,
      value,
    ]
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

  // Auto-sync form's Organization & Project selection with the active isolated workspace
  // without wiping already-selected location/village fields
  useEffect(() => {
    const needsOrgSync =
      isOrgScopedWorkspace &&
      Boolean(lockedTargetOrg) &&
      value.organizationId !== lockedTargetOrg!.id;
    const needsProjectSync =
      isProjectScopedWorkspace &&
      Boolean(lockedTargetProj) &&
      value.projectId !== lockedTargetProj!.id;

    if (!needsOrgSync && !needsProjectSync) return;

    let synced: GeoHierarchyState = {
      ...currentGeoState,
      organizationId: value.organizationId,
      organizationName: value.organizationName,
      projectId: value.projectId,
      projectName: value.projectName,
    };

    if (needsOrgSync && lockedTargetOrg) {
      synced = applyGeoSelectionChange({
        nodes: linkedNodes,
        organizations,
        projects: effectiveProjects,
        locationDirectory,
        current: synced,
        field: 'organizationId',
        nextValue: lockedTargetOrg.id,
        allowedVillages,
        fallbackDropdowns,
      });
    }

    if (needsProjectSync && lockedTargetProj) {
      synced = applyGeoSelectionChange({
        nodes: linkedNodes,
        organizations,
        projects: effectiveProjects,
        locationDirectory,
        current: synced,
        field: 'projectId',
        nextValue: lockedTargetProj.id,
        allowedVillages,
        fallbackDropdowns,
        lockedFields: { organizationId: orgLockActive, projectId: false },
      });
      if (isOrgScopedWorkspace && lockedTargetOrg) {
        synced.organizationId = lockedTargetOrg.id;
        synced.organizationName = lockedTargetOrg.name;
      }
    }

    onChange({
      ...value,
      ...synced,
      stateName: synced.stateName || value.stateName || '',
      districtName: synced.districtName || value.districtName || '',
      tehsilName: synced.tehsilName || value.tehsilName || '',
      blockName: synced.blockName || value.blockName || '',
      clusterName: synced.clusterName || value.clusterName || '',
      gramPanchayat: synced.gramPanchayat || value.gramPanchayat || '',
      villageName: synced.villageName || value.villageName || '',
    });
  }, [
    isOrgScopedWorkspace,
    isProjectScopedWorkspace,
    lockedTargetOrg,
    lockedTargetProj,
    orgLockActive,
    value,
    currentGeoState,
    linkedNodes,
    organizations,
    effectiveProjects,
    locationDirectory,
    allowedVillages,
    fallbackDropdowns,
    onChange,
  ]);

  const cascaded = useMemo(
    () =>
      getCascadedGeoOptions({
        nodes: linkedNodes,
        projects: effectiveProjects,
        locationDirectory,
        selection: currentGeoState,
        allowedVillages,
        fallbackDropdowns,
        lockedFields,
      }),
    [
      linkedNodes,
      effectiveProjects,
      locationDirectory,
      currentGeoState,
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
    ]
  );

  const handleFieldChange = (field: GeoHierarchyField, nextValue: string) => {
    if (field === 'organizationId' && orgLockActive) return;
    if (field === 'projectId' && projLockActive) return;

    const updated = applyGeoSelectionChange({
      nodes: linkedNodes,
      organizations,
      projects: effectiveProjects,
      locationDirectory,
      current: currentGeoState,
      field,
      nextValue,
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
    });
    onChange({
      ...value,
      ...updated,
    });
  };

  const hasAnyResettableGeo = Boolean(
    (!orgLockActive && currentGeoState.organizationId) ||
      (!projLockActive && currentGeoState.projectId) ||
      currentGeoState.stateName ||
      currentGeoState.districtName ||
      currentGeoState.tehsilName ||
      currentGeoState.blockName ||
      currentGeoState.clusterName ||
      currentGeoState.gramPanchayat ||
      currentGeoState.villageName
  );

  const handleResetGeo = () => {
    onChange({
      organizationId: orgLockActive && lockedTargetOrg ? lockedTargetOrg.id : '',
      organizationName: orgLockActive && lockedTargetOrg ? lockedTargetOrg.name : '',
      projectId: projLockActive && lockedTargetProj ? lockedTargetProj.id : '',
      projectName: projLockActive && lockedTargetProj ? lockedTargetProj.name : '',
      stateName: '',
      districtName: '',
      tehsilName: '',
      blockName: '',
      clusterName: '',
      gramPanchayat: '',
      villageName: '',
    });
  };

  const selectClass =
    'w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-700 disabled:cursor-not-allowed';

  return (
    <div
      className={`${
        compact ? 'p-3' : 'p-4'
      } mb-4 bg-slate-50/90 border border-[#B8CDFA] rounded-xl space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <FolderKanban className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>Project &amp; Geography Selection</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-500 hidden sm:inline">
            Organization &rarr; Project &rarr; State &rarr; District &rarr; Tehsil &rarr; Block &rarr; Cluster &rarr; GP &rarr; Village
          </span>
          {hasAnyResettableGeo && (
            <button
              type="button"
              onClick={handleResetGeo}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[10px] font-semibold text-slate-600 transition"
              title="Reset location selection"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Reset Location</span>
            </button>
          )}
        </div>
      </div>

      {locationDirectory.length === 0 && scopedProjectLocations.length === 0 && (
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
          <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            The Location Directory is currently empty. Please save all mandatory fields in the <strong>Location Directory</strong> tab first, so that all dropdowns here populate automatically.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
            <Building2 className="w-3 h-3 text-slate-500" />
            Organization
            {isOrgScopedWorkspace && (
              <span className="ml-1 text-[10px] font-medium text-indigo-600">
                (Workspace Locked)
              </span>
            )}
          </label>
          <select
            value={effectiveOrgId}
            disabled={orgLockActive}
            onChange={(e) => handleFieldChange('organizationId', e.target.value)}
            className={selectClass}
          >
            {!orgLockActive && (
              <option value="">-- Select Organization --</option>
            )}
            {(orgLockActive && lockedTargetOrg
              ? [lockedTargetOrg]
              : orderedOrganizations
            ).map((org) => (
              <option key={org.id} value={org.id}>
                {org.name} {org.code ? `(${org.code})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
            <span>Project Name</span>
            {projLockActive && (
              <span className="ml-1 text-[10px] font-medium text-indigo-600 inline-flex items-center gap-0.5">
                <Lock className="w-2.5 h-2.5" />
                (Locked)
              </span>
            )}
          </label>
          <select
            value={effectiveProjectId}
            disabled={projLockActive}
            onChange={(e) => handleFieldChange('projectId', e.target.value)}
            className={selectClass}
          >
            {!projLockActive && (
              <option value="">-- Select Project --</option>
            )}
            {(projLockActive && lockedTargetProj
              ? [lockedTargetProj]
              : cascaded.projects
            ).map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.name} {proj.code ? `(${proj.code})` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            State {requiredFields.stateName && <span className="text-red-500">*</span>}
          </label>
          <select
            value={currentGeoState.stateName}
            onChange={(e) => handleFieldChange('stateName', e.target.value)}
            className={selectClass}
          >
            <option value="">-- Select State --</option>
            {cascaded.states.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            District {requiredFields.districtName && <span className="text-red-500">*</span>}
          </label>
          <select
            value={currentGeoState.districtName}
            onChange={(e) => handleFieldChange('districtName', e.target.value)}
            className={selectClass}
          >
            <option value="">-- Select District --</option>
            {cascaded.districts.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Tehsil
          </label>
          <select
            value={currentGeoState.tehsilName}
            onChange={(e) => handleFieldChange('tehsilName', e.target.value)}
            className={selectClass}
          >
            <option value="">-- Select Tehsil --</option>
            {cascaded.tehsils.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Block {requiredFields.blockName && <span className="text-red-500">*</span>}
          </label>
          <select
            value={currentGeoState.blockName}
            onChange={(e) => handleFieldChange('blockName', e.target.value)}
            className={selectClass}
          >
            <option value="">-- Select Block --</option>
            {cascaded.blocks.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Cluster
          </label>
          <select
            value={currentGeoState.clusterName}
            onChange={(e) => handleFieldChange('clusterName', e.target.value)}
            className={selectClass}
          >
            <option value="">-- Select Cluster --</option>
            {cascaded.clusters.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        {showGramPanchayat && (
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Gram Panchayat
            </label>
            <select
              value={currentGeoState.gramPanchayat}
              onChange={(e) => handleFieldChange('gramPanchayat', e.target.value)}
              className={selectClass}
            >
              <option value="">-- Select Gram Panchayat --</option>
              {cascaded.gramPanchayats.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        )}

        {showVillage && (
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Village {requiredFields.villageName && <span className="text-red-500">*</span>}
            </label>
            <select
              value={currentGeoState.villageName}
              onChange={(e) => handleFieldChange('villageName', e.target.value)}
              className={selectClass}
            >
              <option value="">-- Select Village --</option>
              {cascaded.villages.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
}

interface DatePeriodPickerProps {
  year: string;
  month: string;
  date: string;
  onChangeYear: (y: string) => void;
  onChangeMonth: (m: string) => void;
  onChangeDate: (d: string) => void;
  dateLabel?: string;
  requireDate?: boolean;
  useFinancialYearOnDateSync?: boolean;
  hideDate?: boolean;
  lockYearMonth?: boolean;
}

/**
 * Standardized Year + Month + Date picker for all applicable forms.
 * Selecting a Date automatically populates the corresponding Month & Year.
 * When `lockYearMonth` is true, Year & Month are locked (read-only) and strictly derived from Date.
 */
export function DatePeriodPicker({
  year,
  month,
  date,
  onChangeYear,
  onChangeMonth,
  onChangeDate,
  dateLabel = 'Date',
  requireDate = false,
  useFinancialYearOnDateSync = true,
  hideDate = false,
  lockYearMonth = false,
}: DatePeriodPickerProps) {
  const { getOptions } = usePortalConfig();
  const normalizedYear = formatYearFY(year, lockYearMonth ? date : undefined);
  const derivedFromDate = useMemo(() => deriveYearMonthFromDate(date), [date]);
  const effectiveMonth = lockYearMonth ? derivedFromDate.month || month : month;

  const yearChoices = useMemo(() => {
    const opts = normalizeYearDropdownOptions(
      getOptions('reporting_year', YEAR_OPTIONS)
    );
    if (normalizedYear && !opts.includes(normalizedYear)) {
      return [normalizedYear, ...opts];
    }
    return opts;
  }, [getOptions, normalizedYear]);

  const handleDateChange = (nextDate: string) => {
    onChangeDate(nextDate);
    if (nextDate) {
      const derived = deriveYearMonthFromDate(nextDate);
      if (derived.month) onChangeMonth(derived.month);
      if (useFinancialYearOnDateSync && derived.fyYear) {
        onChangeYear(derived.fyYear);
      } else if (derived.fyYear || derived.year) {
        onChangeYear(formatYearFY(derived.fyYear || derived.year));
      }
    } else if (lockYearMonth) {
      onChangeMonth('');
      onChangeYear('');
    }
  };

  const yearField = (
    <div>
      <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1">
          <Calendar className="w-3 h-3 text-slate-500" />
          <span>Year</span>
        </span>
        {lockYearMonth && (
          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-700">
            <Lock className="w-2.5 h-2.5" />
            <span>Auto-locked</span>
          </span>
        )}
      </label>
      <select
        value={normalizedYear}
        onChange={(e) => {
          if (!lockYearMonth) onChangeYear(e.target.value);
        }}
        disabled={lockYearMonth}
        title={
          lockYearMonth
            ? 'Year is locked and updates automatically when Date is selected'
            : undefined
        }
        className={`w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${
          lockYearMonth
            ? 'bg-slate-100 text-slate-700 font-semibold cursor-not-allowed'
            : 'bg-white'
        }`}
      >
        <option value="">{lockYearMonth ? 'Auto from Date' : '-- Select Year --'}</option>
        {yearChoices.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );

  const monthField = (
    <div>
      <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center justify-between gap-1">
        <span>Month</span>
        {lockYearMonth && (
          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-700">
            <Lock className="w-2.5 h-2.5" />
            <span>Auto-locked</span>
          </span>
        )}
      </label>
      <select
        value={effectiveMonth}
        onChange={(e) => {
          if (!lockYearMonth) onChangeMonth(e.target.value);
        }}
        disabled={lockYearMonth}
        title={
          lockYearMonth
            ? 'Month is locked and updates automatically when Date is selected'
            : undefined
        }
        className={`w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${
          lockYearMonth
            ? 'bg-slate-100 text-slate-700 font-semibold cursor-not-allowed'
            : 'bg-white'
        }`}
      >
        <option value="">{lockYearMonth ? 'Auto from Date' : '-- Select Month --'}</option>
        {MONTH_OPTIONS.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  );

  const dateField = !hideDate ? (
    <div>
      <label className="block text-xs font-semibold text-gray-700 mb-1">
        {dateLabel} {requireDate && <span className="text-red-500">*</span>}
      </label>
      <input
        type="date"
        value={date}
        required={requireDate}
        onChange={(e) => handleDateChange(e.target.value)}
        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
    </div>
  ) : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50/70 border border-slate-200/90 rounded-xl">
      {lockYearMonth ? (
        <>
          {dateField}
          {yearField}
          {monthField}
        </>
      ) : (
        <>
          {yearField}
          {monthField}
          {dateField}
        </>
      )}
    </div>
  );
}

interface DropdownManagerFieldDef {
  fieldKey: string;
  label: string;
}

interface DropdownManagerButtonProps {
  formTitle: string;
  fields: DropdownManagerFieldDef[];
}

/**
 * Dedicated form-level control allowing Admin, Project Manager, and State Incharge
 * to add or delete custom dropdown options for any selectable field in that form.
 */
export function DropdownManagerButton({
  formTitle,
  fields,
}: DropdownManagerButtonProps) {
  const {
    canManageDropdowns,
    locationDirectory,
    getCustomOptionsForField,
    addDropdownOption,
    removeDropdownOption,
  } = usePortalConfig();

  const [open, setOpen] = useState(false);
  const [selectedFieldKey, setSelectedFieldKey] = useState(fields[0]?.fieldKey || '');
  const [newVal, setNewVal] = useState('');
  const [dupError, setDupError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!canManageDropdowns || fields.length === 0) return null;

  const activeFieldKey = selectedFieldKey || fields[0].fieldKey;
  const activeFieldLabel =
    fields.find((f) => f.fieldKey === activeFieldKey)?.label || activeFieldKey;
  const customItems = getCustomOptionsForField(activeFieldKey);

  const existingNormalizedSet = new Set<string>(
    customItems.map((item) => item.value.trim().replace(/\s+/g, ' ').toLowerCase())
  );
  const dirKeyMap: Record<
    string,
    'stateName' | 'districtName' | 'tehsilName' | 'blockName' | 'clusterName' | 'gramPanchayat' | 'villageName'
  > = {
    state_name: 'stateName',
    district_name: 'districtName',
    tehsil_name: 'tehsilName',
    block_name: 'blockName',
    cluster_name: 'clusterName',
    gram_panchayat: 'gramPanchayat',
    village_name: 'villageName',
  };
  const mappedDirProp = dirKeyMap[activeFieldKey];
  if (mappedDirProp) {
    for (const entry of locationDirectory) {
      const val = String(entry[mappedDirProp] || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
      if (val) existingNormalizedSet.add(val);
    }
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newVal.trim().replace(/\s+/g, ' ');
    if (!cleaned || saving) return;
    if (existingNormalizedSet.has(cleaned.toLowerCase())) {
      setDupError(`Duplicate ${activeFieldLabel}: "${cleaned}" already exists.`);
      return;
    }
    setDupError(null);
    setSaving(true);
    try {
      await addDropdownOption(activeFieldKey, cleaned);
      setNewVal('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDupError(null);
          setOpen(true);
        }}
        className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0"
        title="Add or manage dropdown selection options for this form (Admin / Project Manager / State Incharge)"
      >
        <Settings2 className="w-3.5 h-3.5" />
        <span>Manage Dropdowns</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Manage Dropdown Options
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{formTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Select Dropdown Field
                </label>
                <select
                  value={activeFieldKey}
                  onChange={(e) => {
                    setSelectedFieldKey(e.target.value);
                    setDupError(null);
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {fields.map((f) => (
                    <option key={f.fieldKey} value={f.fieldKey}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <form onSubmit={handleAdd} className="space-y-1.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newVal}
                    onChange={(e) => {
                      setNewVal(e.target.value);
                      if (dupError) setDupError(null);
                    }}
                    placeholder="Enter new dropdown value..."
                    className={`flex-1 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 ${
                      dupError
                        ? 'border-rose-400 focus:ring-rose-500'
                        : 'border-slate-200 focus:ring-blue-500'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={saving || !newVal.trim()}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{saving ? 'Adding...' : 'Add Value'}</span>
                  </button>
                </div>
                {dupError && (
                  <p className="text-xs font-semibold text-rose-600">{dupError}</p>
                )}
              </form>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Added Custom Options ({customItems.length})
                </p>
                {customItems.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                    No custom values added for this dropdown yet.
                  </p>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {customItems.map((item) => (
                      <div
                        key={item.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-slate-800">{item.value}</span>
                          <span className="text-[10px] text-slate-400 ml-2">
                            by {item.createdByEmail}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void removeDropdownOption(item.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                          title="Delete custom option"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
