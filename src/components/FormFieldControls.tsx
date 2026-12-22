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
import {
  OFFICE_LEVEL_TYPES,
  type LocationScopeType,
  type OfficeLevelType,
} from '../types';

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

const ADD_NEW_PARENT_SENTINEL = '__ADD_NEW_PARENT__';

export function buildScopedDropdownFieldKey(
  baseFieldKey: string,
  parentValue: string
): string {
  const cleanParent = parentValue.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!cleanParent) return baseFieldKey;
  return `${baseFieldKey}::${cleanParent}`.slice(0, 120);
}

export interface ParentThemeLinkConfig {
  parentFieldKey: string;
  parentLabel: string;
  parentValue: string;
  parentDefaultOptions: string[];
  onParentChange: (newParentValue: string) => void;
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
  parentLink?: ParentThemeLinkConfig;
  isOptionDisabled?: (option: string) => boolean;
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
  parentLink,
  isOptionDisabled,
}: ManagedDropdownProps) {
  const { profile } = useAuth();
  const {
    dropdownOptions,
    getOptions,
    getCustomOptionsForField,
    canManageDropdowns,
    addDropdownOption,
    removeDropdownOption,
  } = usePortalConfig();
  const [adding, setAdding] = useState(false);
  const [newOptionText, setNewOptionText] = useState('');
  const [saving, setSaving] = useState(false);
  const [selectedParentForAdd, setSelectedParentForAdd] = useState('');
  const [newParentText, setNewParentText] = useState('');
  const [savingParent, setSavingParent] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const isFieldWorkerVillageRestricted =
    fieldKey === 'village_name' &&
    profile?.role === 'field_worker' &&
    Array.isArray(profile.assignedVillages) &&
    profile.assignedVillages.length > 0;

  const effectiveScopedFieldKey = useMemo(() => {
    if (!parentLink) return fieldKey;
    return parentLink.parentValue.trim()
      ? buildScopedDropdownFieldKey(fieldKey, parentLink.parentValue)
      : fieldKey;
  }, [fieldKey, parentLink]);

  const parentOptions = useMemo(() => {
    if (!parentLink) return [];
    return getOptions(parentLink.parentFieldKey, parentLink.parentDefaultOptions);
  }, [parentLink, getOptions]);

  const customFieldOptions = useMemo(() => {
    if (!parentLink) {
      return getCustomOptionsForField(fieldKey);
    }
    const targetParent =
      selectedParentForAdd && selectedParentForAdd !== ADD_NEW_PARENT_SENTINEL
        ? selectedParentForAdd
        : parentLink.parentValue;
    if (targetParent.trim()) {
      const scopedKey = buildScopedDropdownFieldKey(fieldKey, targetParent);
      return dropdownOptions.filter(
        (o) => o.fieldKey === scopedKey || o.fieldKey === fieldKey
      );
    }
    const prefix = `${fieldKey}::`;
    return dropdownOptions.filter(
      (o) => o.fieldKey === fieldKey || o.fieldKey.startsWith(prefix)
    );
  }, [
    parentLink,
    fieldKey,
    selectedParentForAdd,
    dropdownOptions,
    getCustomOptionsForField,
  ]);

  const isYearField =
    fieldKey === 'dugwell_hydrological_year' ||
    fieldKey === 'cropCutting.year' ||
    fieldKey === 'reporting_year' ||
    fieldKey === 'kharif_crop_survey_year' ||
    fieldKey === 'rabi_crop_survey_year' ||
    fieldKey === 'zaid_crop_survey_year';

  const normalizedValue = isYearField ? formatYearFY(value) : value;

  const mergedOptions = useMemo(() => {
    let base: string[];
    if (isFieldWorkerVillageRestricted) {
      base = [...(profile?.assignedVillages || [])];
    } else if (parentLink && !parentLink.parentValue.trim()) {
      const prefix = `${fieldKey}::`;
      const allCustomForField = dropdownOptions
        .filter((o) => o.fieldKey === fieldKey || o.fieldKey.startsWith(prefix))
        .map((o) => o.value);
      const seen = new Set<string>();
      base = [];
      for (const item of [...defaultOptions, ...allCustomForField]) {
        const clean = item.trim();
        if (!clean) continue;
        const low = clean.toLowerCase();
        if (seen.has(low)) continue;
        seen.add(low);
        base.push(clean);
      }
    } else if (parentLink) {
      const scopedBase = getOptions(effectiveScopedFieldKey, defaultOptions);
      const legacyCustom = getCustomOptionsForField(fieldKey).map((o) => o.value);
      const seen = new Set<string>();
      base = [];
      for (const item of [...scopedBase, ...legacyCustom]) {
        const clean = item.trim();
        if (!clean) continue;
        const low = clean.toLowerCase();
        if (seen.has(low)) continue;
        seen.add(low);
        base.push(clean);
      }
    } else {
      base = getOptions(fieldKey, defaultOptions);
    }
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
    parentLink,
    fieldKey,
    effectiveScopedFieldKey,
    dropdownOptions,
    getOptions,
    getCustomOptionsForField,
    defaultOptions,
    isYearField,
    normalizedValue,
  ]);

  const resolvedParentForAdd = useMemo(() => {
    if (!parentLink) return '';
    if (selectedParentForAdd === ADD_NEW_PARENT_SENTINEL) {
      return newParentText.trim().replace(/\s+/g, ' ');
    }
    return selectedParentForAdd.trim();
  }, [parentLink, selectedParentForAdd, newParentText]);

  const handleSaveNewParentOnly = async () => {
    if (!parentLink || savingParent) return;
    const cleanParent = newParentText.trim().replace(/\s+/g, ' ');
    if (!cleanParent) {
      setAddError(`Please enter a ${parentLink.parentLabel} name first.`);
      return;
    }
    setSavingParent(true);
    setAddError(null);
    try {
      const ok = await addDropdownOption(parentLink.parentFieldKey, cleanParent);
      if (ok) {
        const existingMatch = parentOptions.find(
          (p) => p.toLowerCase() === cleanParent.toLowerCase()
        );
        const finalParent = existingMatch || cleanParent;
        setSelectedParentForAdd(finalParent);
        setNewParentText('');
        parentLink.onParentChange(finalParent);
      }
    } finally {
      setSavingParent(false);
    }
  };

  const handleSaveNewOption = async () => {
    const clean = newOptionText.trim().replace(/\s+/g, ' ');
    if (saving) return;
    if (parentLink) {
      const targetParent = resolvedParentForAdd;
      if (!targetParent) {
        setAddError(
          `Please select or add a ${parentLink.parentLabel} first.`
        );
        return;
      }
      if (!clean) return;
      setAddError(null);
      setSaving(true);
      try {
        let finalParent = targetParent;
        const existingMatch = parentOptions.find(
          (p) => p.toLowerCase() === targetParent.toLowerCase()
        );
        if (existingMatch) {
          finalParent = existingMatch;
        } else {
          await addDropdownOption(parentLink.parentFieldKey, targetParent);
        }
        const targetFieldKey = buildScopedDropdownFieldKey(fieldKey, finalParent);
        const ok = await addDropdownOption(targetFieldKey, clean);
        if (ok) {
          parentLink.onParentChange(finalParent);
          onChange(clean);
          setNewOptionText('');
          setNewParentText('');
          setAdding(false);
        }
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!clean) return;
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

  const resolveParentLabelFromKey = (optFieldKey: string): string | null => {
    const prefix = `${fieldKey}::`;
    if (!optFieldKey.startsWith(prefix)) return null;
    const rawParent = optFieldKey.slice(prefix.length).trim().toLowerCase();
    const match = parentOptions.find((p) => p.toLowerCase() === rawParent);
    return match || optFieldKey.slice(prefix.length);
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
            onClick={() => {
              setAdding((prev) => {
                const next = !prev;
                if (next && parentLink) {
                  setSelectedParentForAdd(parentLink.parentValue || '');
                  setNewParentText('');
                  setAddError(null);
                }
                return next;
              });
            }}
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
        {mergedOptions.map((opt) => {
          const optDisabled = isOptionDisabled ? isOptionDisabled(opt) : false;
          return (
            <option key={opt} value={opt} disabled={optDisabled}>
              {opt}
            </option>
          );
        })}
      </select>

      {adding && canManageDropdowns && (
        <div className="mt-1.5 space-y-2 p-2.5 bg-blue-50/80 border border-blue-200 rounded-lg">
          {parentLink && (
            <div className="space-y-1.5 pb-2 border-b border-blue-200/80">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-blue-950">
                  Step 1: Select or Add {parentLink.parentLabel} First *
                </span>
                {selectedParentForAdd !== ADD_NEW_PARENT_SENTINEL && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedParentForAdd(ADD_NEW_PARENT_SENTINEL);
                      setAddError(null);
                    }}
                    className="text-[10px] font-semibold text-indigo-700 hover:text-indigo-900 underline underline-offset-2 shrink-0"
                  >
                    + New {parentLink.parentLabel}
                  </button>
                )}
              </div>

              <select
                value={selectedParentForAdd}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedParentForAdd(val);
                  setAddError(null);
                  if (val && val !== ADD_NEW_PARENT_SENTINEL) {
                    parentLink.onParentChange(val);
                  }
                }}
                className="w-full px-2 py-1.5 text-xs bg-white border border-blue-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 text-slate-800"
              >
                <option value="">
                  -- Select {parentLink.parentLabel} first --
                </option>
                {parentOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
                <option value={ADD_NEW_PARENT_SENTINEL}>
                  + Add New {parentLink.parentLabel}...
                </option>
              </select>

              {selectedParentForAdd === ADD_NEW_PARENT_SENTINEL && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newParentText}
                    onChange={(e) => {
                      setNewParentText(e.target.value);
                      if (addError) setAddError(null);
                    }}
                    placeholder={`Enter new ${parentLink.parentLabel} name...`}
                    className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-indigo-300 rounded focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    autoFocus
                  />
                  <button
                    type="button"
                    disabled={savingParent || !newParentText.trim()}
                    onClick={() => void handleSaveNewParentOnly()}
                    className="px-2 py-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <Check className="w-3 h-3" />
                    <span>{savingParent ? 'Saving...' : `Add ${parentLink.parentLabel}`}</span>
                  </button>
                </div>
              )}

              {!resolvedParentForAdd && (
                <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                  Please select or add a {parentLink.parentLabel} above before adding a new {label}.
                </p>
              )}
            </div>
          )}

          {parentLink && (
            <div className="text-[11px] font-bold text-blue-950">
              Step 2: New {label}
              {resolvedParentForAdd ? ` (Theme: ${resolvedParentForAdd})` : ''}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newOptionText}
              disabled={Boolean(parentLink && !resolvedParentForAdd)}
              onChange={(e) => {
                setNewOptionText(e.target.value);
                if (addError) setAddError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSaveNewOption();
                }
              }}
              placeholder={
                parentLink && !resolvedParentForAdd
                  ? `Select/Add ${parentLink.parentLabel} first...`
                  : `New ${label} value...`
              }
              className="flex-1 min-w-0 px-2 py-1 text-xs bg-white border border-blue-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-400"
              autoFocus={!parentLink}
            />
            <button
              type="button"
              disabled={
                saving ||
                !newOptionText.trim() ||
                Boolean(parentLink && !resolvedParentForAdd)
              }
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
                setNewParentText('');
                setAddError(null);
              }}
              className="p-1 text-slate-500 hover:text-slate-800 rounded"
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {addError && (
            <p className="text-[11px] font-semibold text-rose-600">{addError}</p>
          )}

          {customFieldOptions.length > 0 && (
            <div className="pt-1 border-t border-blue-200/70 max-h-28 overflow-y-auto space-y-1">
              {customFieldOptions.map((item) => {
                const parentTag = parentLink
                  ? resolveParentLabelFromKey(item.fieldKey)
                  : null;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 bg-white/90 rounded border border-blue-100 text-[11px]"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="truncate text-slate-700 font-medium">
                        {item.value}
                      </span>
                      {parentTag && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] shrink-0">
                          {parentTag}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemoveCustomOption(item.id, item.value)}
                      className="p-0.5 text-slate-400 hover:text-rose-600 rounded shrink-0"
                      title={`Remove "${item.value}"`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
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
  locationScopeType?: LocationScopeType;
  officeLevelType?: OfficeLevelType | '';
  officeId?: string;
  officeName?: string;
  officeAddress?: string;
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
  locationScopeType: 'Project Village',
  officeLevelType: '',
  officeId: '',
  officeName: '',
  officeAddress: '',
  stateName: '',
  districtName: '',
  tehsilName: '',
  blockName: '',
  clusterName: '',
  gramPanchayat: '',
  villageName: '',
};

export const ALL_PROJECTS_SCOPE_ID = 'ALL_PROJECTS';
export const ALL_PROJECTS_SCOPE_LABEL = 'All Projects';
export const ALL_STATES_SCOPE_VALUE = 'All States';
export const ALL_DISTRICTS_SCOPE_VALUE = 'All Districts';

interface ProjectGeoLinkSelectorProps {
  value: ProjectGeoSelection;
  onChange: (next: ProjectGeoSelection) => void;
  showTehsil?: boolean;
  showBlock?: boolean;
  showCluster?: boolean;
  showVillage?: boolean;
  showGramPanchayat?: boolean;
  allowScopeAllOptions?: boolean;
  enableOfficeScope?: boolean;
  allowAllProjectsInOfficeMode?: boolean;
  compact?: boolean;
  lockedOrganizationId?: string | null;
  lockedProjectId?: string | null;
  requiredFields?: Partial<
    Record<
      | 'organizationId'
      | 'projectId'
      | 'officeLevelType'
      | 'officeId'
      | 'stateName'
      | 'districtName'
      | 'tehsilName'
      | 'blockName'
      | 'clusterName'
      | 'gramPanchayat'
      | 'villageName',
      boolean
    >
  >;
  headerClassName?: string;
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
      const resolved = resolveRecordGeoSelection({
        nodes: linkedNodes,
        organizations,
        projects: effectiveProjects,
        locationDirectory,
        seed: mergedSeed,
        allowedVillages,
        fallbackDropdowns,
        lockedFields,
      });
      const isOffice = seed.locationScopeType === 'Office Level';
      return {
        ...resolved,
        locationScopeType: isOffice ? 'Office Level' : 'Project Village',
        officeLevelType: isOffice ? seed.officeLevelType || '' : '',
        officeId: isOffice ? seed.officeId || '' : '',
        officeName: isOffice ? seed.officeName || '' : '',
        officeAddress: isOffice ? seed.officeAddress || '' : '',
        ...(isOffice
          ? {
              stateName: seed.stateName || resolved.stateName || '',
              districtName: seed.districtName || resolved.districtName || '',
              tehsilName: seed.tehsilName || resolved.tehsilName || '',
              blockName: seed.blockName || resolved.blockName || '',
              clusterName: '',
              gramPanchayat: '',
              villageName: '',
            }
          : {}),
      };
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
  showTehsil = true,
  showBlock = true,
  showCluster = true,
  showVillage = true,
  showGramPanchayat = true,
  allowScopeAllOptions = false,
  enableOfficeScope = false,
  allowAllProjectsInOfficeMode = false,
  compact = false,
  lockedOrganizationId = null,
  lockedProjectId = null,
  requiredFields = {},
  headerClassName = '',
}: ProjectGeoLinkSelectorProps) {
  const { profile } = useAuth();
  const {
    organizations,
    projects,
    scopedProjects,
    projectLocations,
    scopedProjectLocations,
    locationDirectory,
    offices,
    dropdownOptions,
    allStates,
    allDistricts,
    allTehsils,
    allBlocks,
    allClusters,
    allGramPanchayats,
    allVillages,
    userAssignedProjectIds,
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

  const isOfficeMode = Boolean(
    enableOfficeScope && value.locationScopeType === 'Office Level'
  );

  const canApplyAllProjects = Boolean(
    (allowScopeAllOptions || (isOfficeMode && allowAllProjectsInOfficeMode)) &&
      !isProjectLocked &&
      !lockedProjectId &&
      (!userAssignedProjectIds || userAssignedProjectIds.length === 0)
  );
  const isAllProjects = Boolean(
    (allowScopeAllOptions || (isOfficeMode && allowAllProjectsInOfficeMode)) &&
      value.projectId === ALL_PROJECTS_SCOPE_ID
  );
  const isAllStates = Boolean(
    !isOfficeMode && allowScopeAllOptions && value.stateName === ALL_STATES_SCOPE_VALUE
  );
  const isAllDistricts = Boolean(
    !isOfficeMode && allowScopeAllOptions && value.districtName === ALL_DISTRICTS_SCOPE_VALUE
  );

  const effectiveOrgId =
    isOrgScopedWorkspace && lockedTargetOrg ? lockedTargetOrg.id : value.organizationId;

  const effectiveProjectId = isAllProjects
    ? ALL_PROJECTS_SCOPE_ID
    : isProjectScopedWorkspace && lockedTargetProj
      ? lockedTargetProj.id
      : value.projectId;

  const currentGeoState = useMemo<GeoHierarchyState>(
    () => ({
      organizationId: effectiveOrgId,
      organizationName:
        (isOrgScopedWorkspace && lockedTargetOrg?.name) || value.organizationName || '',
      projectId: effectiveProjectId,
      projectName: isAllProjects
        ? ALL_PROJECTS_SCOPE_LABEL
        : (isProjectScopedWorkspace && lockedTargetProj?.name) || value.projectName || '',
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
      isAllProjects,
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
  // without wiping already-selected location/village fields (or explicit All Projects scope)
  useEffect(() => {
    const needsOrgSync =
      isOrgScopedWorkspace &&
      Boolean(lockedTargetOrg) &&
      value.organizationId !== lockedTargetOrg!.id;
    const needsProjectSync =
      !isAllProjects &&
      isProjectScopedWorkspace &&
      Boolean(lockedTargetProj) &&
      value.projectId !== lockedTargetProj!.id;

    if (!needsOrgSync && !needsProjectSync) return;

    let synced: GeoHierarchyState = {
      ...currentGeoState,
      organizationId: value.organizationId,
      organizationName: value.organizationName,
      projectId: isAllProjects ? '' : value.projectId,
      projectName: isAllProjects ? '' : value.projectName,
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

    if (isOfficeMode) {
      onChange({
        ...value,
        ...synced,
        locationScopeType: 'Office Level',
        officeLevelType: value.officeLevelType || '',
        officeId: value.officeId || '',
        officeName: value.officeName || '',
        officeAddress: value.officeAddress || '',
        projectId: isAllProjects ? ALL_PROJECTS_SCOPE_ID : synced.projectId,
        projectName: isAllProjects ? ALL_PROJECTS_SCOPE_LABEL : synced.projectName,
        stateName: value.stateName || '',
        districtName: value.districtName || '',
        tehsilName: value.tehsilName || '',
        blockName: value.blockName || '',
        clusterName: '',
        gramPanchayat: '',
        villageName: '',
      });
      return;
    }

    onChange({
      ...value,
      ...synced,
      projectId: isAllProjects ? ALL_PROJECTS_SCOPE_ID : synced.projectId,
      projectName: isAllProjects ? ALL_PROJECTS_SCOPE_LABEL : synced.projectName,
      stateName: isAllStates ? ALL_STATES_SCOPE_VALUE : synced.stateName || value.stateName || '',
      districtName: isAllDistricts
        ? ALL_DISTRICTS_SCOPE_VALUE
        : synced.districtName || value.districtName || '',
      tehsilName: synced.tehsilName || value.tehsilName || '',
      blockName: synced.blockName || value.blockName || '',
      clusterName: synced.clusterName || value.clusterName || '',
      gramPanchayat: synced.gramPanchayat || value.gramPanchayat || '',
      villageName: synced.villageName || value.villageName || '',
    });
  }, [
    isOfficeMode,
    isAllProjects,
    isAllStates,
    isAllDistricts,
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

  const cascadeLookupState = useMemo<GeoHierarchyState>(
    () => ({
      ...currentGeoState,
      projectId: isAllProjects ? '' : currentGeoState.projectId,
      projectName: isAllProjects ? '' : currentGeoState.projectName,
      stateName: isAllStates ? '' : currentGeoState.stateName,
      districtName: isAllDistricts ? '' : currentGeoState.districtName,
    }),
    [currentGeoState, isAllProjects, isAllStates, isAllDistricts]
  );

  const cascaded = useMemo(
    () =>
      getCascadedGeoOptions({
        nodes: linkedNodes,
        projects: effectiveProjects,
        locationDirectory,
        selection: cascadeLookupState,
        allowedVillages,
        fallbackDropdowns,
        lockedFields,
      }),
    [
      linkedNodes,
      effectiveProjects,
      locationDirectory,
      cascadeLookupState,
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
    ]
  );

  const selectableOffices = useMemo(() => {
    const orgId = String(effectiveOrgId || '').trim();
    const projId = String(effectiveProjectId || '').trim();
    const levelFilter = String(value.officeLevelType || '').trim();
    return offices
      .filter((o) => {
        const isCurrent = Boolean(value.officeId && o.id === value.officeId);
        if (!isCurrent && o.status === 'Inactive') return false;
        if (!isCurrent && orgId && o.organizationId && o.organizationId !== orgId) {
          return false;
        }
        if (
          !isCurrent &&
          projId &&
          projId !== ALL_PROJECTS_SCOPE_ID &&
          o.projectId &&
          o.projectId !== ALL_PROJECTS_SCOPE_ID &&
          o.projectId !== projId
        ) {
          return false;
        }
        if (!isCurrent && levelFilter && o.officeLevelType !== levelFilter) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          a.officeLevelType.localeCompare(b.officeLevelType) ||
          a.officeName.localeCompare(b.officeName)
      );
  }, [offices, effectiveOrgId, effectiveProjectId, value.officeLevelType, value.officeId]);

  const selectedOfficeRecord = useMemo(
    () => offices.find((o) => o.id === value.officeId) || null,
    [offices, value.officeId]
  );

  const toggleAllProjects = (checked: boolean) => {
    if (!canApplyAllProjects) return;
    if (checked) {
      onChange({
        ...value,
        projectId: ALL_PROJECTS_SCOPE_ID,
        projectName: ALL_PROJECTS_SCOPE_LABEL,
      });
    } else {
      onChange({
        ...value,
        projectId: isProjectScopedWorkspace && lockedTargetProj ? lockedTargetProj.id : '',
        projectName: isProjectScopedWorkspace && lockedTargetProj ? lockedTargetProj.name : '',
      });
    }
  };

  const toggleAllStates = (checked: boolean) => {
    if (!allowScopeAllOptions) return;
    if (checked) {
      onChange({
        ...value,
        stateName: ALL_STATES_SCOPE_VALUE,
        districtName: ALL_DISTRICTS_SCOPE_VALUE,
      });
    } else {
      onChange({
        ...value,
        stateName: '',
        districtName: value.districtName === ALL_DISTRICTS_SCOPE_VALUE ? '' : value.districtName,
      });
    }
  };

  const toggleAllDistricts = (checked: boolean) => {
    if (!allowScopeAllOptions) return;
    if (checked) {
      onChange({
        ...value,
        districtName: ALL_DISTRICTS_SCOPE_VALUE,
      });
    } else {
      onChange({
        ...value,
        districtName: '',
      });
    }
  };

  const handleScopeTypeChange = (nextScope: LocationScopeType) => {
    if (!enableOfficeScope) return;
    if (nextScope === (value.locationScopeType === 'Office Level' ? 'Office Level' : 'Project Village')) {
      return;
    }
    onChange({
      ...value,
      organizationId: currentGeoState.organizationId,
      organizationName: currentGeoState.organizationName,
      projectId: currentGeoState.projectId,
      projectName: currentGeoState.projectName,
      locationScopeType: nextScope,
      officeLevelType: '',
      officeId: '',
      officeName: '',
      officeAddress: '',
      stateName: '',
      districtName: '',
      tehsilName: '',
      blockName: '',
      clusterName: '',
      gramPanchayat: '',
      villageName: '',
    });
  };

  const handleOfficeLevelChange = (nextLevel: OfficeLevelType | '') => {
    const currentStillMatches =
      selectedOfficeRecord &&
      (!nextLevel || selectedOfficeRecord.officeLevelType === nextLevel);
    onChange({
      ...value,
      locationScopeType: 'Office Level',
      officeLevelType: nextLevel,
      ...(currentStillMatches
        ? {}
        : {
            officeId: '',
            officeName: '',
            officeAddress: '',
            stateName: '',
            districtName: '',
            tehsilName: '',
            blockName: '',
            clusterName: '',
            gramPanchayat: '',
            villageName: '',
          }),
    });
  };

  const handleOfficeSelect = (nextOfficeId: string) => {
    const matched = offices.find((o) => o.id === nextOfficeId);
    if (!matched) {
      onChange({
        ...value,
        locationScopeType: 'Office Level',
        officeId: '',
        officeName: '',
        officeAddress: '',
        stateName: '',
        districtName: '',
        tehsilName: '',
        blockName: '',
        clusterName: '',
        gramPanchayat: '',
        villageName: '',
      });
      return;
    }
    onChange({
      ...value,
      locationScopeType: 'Office Level',
      officeLevelType: matched.officeLevelType,
      officeId: matched.id,
      officeName: matched.officeName,
      officeAddress: matched.address || '',
      stateName: matched.stateName || '',
      districtName: matched.districtName || '',
      tehsilName: matched.tehsilName || '',
      blockName: matched.blockName || '',
      clusterName: '',
      gramPanchayat: '',
      villageName: '',
    });
  };

  const handleFieldChange = (field: GeoHierarchyField, nextValue: string) => {
    if (allowScopeAllOptions || (isOfficeMode && allowAllProjectsInOfficeMode)) {
      if (field === 'projectId' && nextValue === ALL_PROJECTS_SCOPE_ID) {
        toggleAllProjects(true);
        return;
      }
      if (!isOfficeMode && allowScopeAllOptions && field === 'stateName' && nextValue === ALL_STATES_SCOPE_VALUE) {
        toggleAllStates(true);
        return;
      }
      if (!isOfficeMode && allowScopeAllOptions && field === 'districtName' && nextValue === ALL_DISTRICTS_SCOPE_VALUE) {
        toggleAllDistricts(true);
        return;
      }
    }

    if (field === 'organizationId' && orgLockActive) return;
    if (field === 'projectId' && projLockActive && !canApplyAllProjects) return;

    const updated = applyGeoSelectionChange({
      nodes: linkedNodes,
      organizations,
      projects: effectiveProjects,
      locationDirectory,
      current: cascadeLookupState,
      field,
      nextValue,
      allowedVillages,
      fallbackDropdowns,
      lockedFields:
        field === 'projectId' && canApplyAllProjects
          ? { organizationId: orgLockActive, projectId: false }
          : lockedFields,
    });

    if (isOfficeMode && (field === 'organizationId' || field === 'projectId')) {
      const nextOrgId = updated.organizationId;
      const nextProjId = updated.projectId;
      const officeStillValid =
        selectedOfficeRecord &&
        (!nextOrgId || !selectedOfficeRecord.organizationId || selectedOfficeRecord.organizationId === nextOrgId) &&
        (!nextProjId ||
          nextProjId === ALL_PROJECTS_SCOPE_ID ||
          !selectedOfficeRecord.projectId ||
          selectedOfficeRecord.projectId === ALL_PROJECTS_SCOPE_ID ||
          selectedOfficeRecord.projectId === nextProjId);

      onChange({
        ...value,
        organizationId: updated.organizationId,
        organizationName: updated.organizationName,
        projectId:
          field === 'projectId'
            ? updated.projectId
            : isAllProjects
              ? ALL_PROJECTS_SCOPE_ID
              : updated.projectId,
        projectName:
          field === 'projectId'
            ? updated.projectName
            : isAllProjects
              ? ALL_PROJECTS_SCOPE_LABEL
              : updated.projectName,
        locationScopeType: 'Office Level',
        ...(officeStillValid
          ? {}
          : {
              officeId: '',
              officeName: '',
              officeAddress: '',
              stateName: '',
              districtName: '',
              tehsilName: '',
              blockName: '',
            }),
        clusterName: '',
        gramPanchayat: '',
        villageName: '',
      });
      return;
    }

    onChange({
      ...value,
      ...updated,
      projectId:
        field === 'projectId'
          ? updated.projectId
          : isAllProjects
            ? ALL_PROJECTS_SCOPE_ID
            : updated.projectId,
      projectName:
        field === 'projectId'
          ? updated.projectName
          : isAllProjects
            ? ALL_PROJECTS_SCOPE_LABEL
            : updated.projectName,
      stateName:
        field === 'stateName'
          ? updated.stateName
          : isAllStates
            ? ALL_STATES_SCOPE_VALUE
            : updated.stateName,
      districtName:
        field === 'districtName'
          ? updated.districtName
          : field === 'stateName'
            ? isAllDistricts
              ? ALL_DISTRICTS_SCOPE_VALUE
              : updated.districtName
            : isAllDistricts
              ? ALL_DISTRICTS_SCOPE_VALUE
              : updated.districtName,
    });
  };

  const hasAnyResettableGeo = Boolean(
    (!orgLockActive && currentGeoState.organizationId) ||
      ((!projLockActive || isAllProjects) && currentGeoState.projectId) ||
      value.officeLevelType ||
      value.officeId ||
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
      locationScopeType: 'Project Village',
      officeLevelType: '',
      officeId: '',
      officeName: '',
      officeAddress: '',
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
      <div
        className={`flex flex-wrap items-center justify-between gap-2 ${headerClassName}`.trim()}
      >
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <FolderKanban className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>Project &amp; Geography Selection</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-500 hidden sm:inline">
            {(isOfficeMode
              ? ['Organization', 'Project', 'Office Level Type', 'Office Name', 'Auto-Fetched Geography']
              : [
                  'Organization',
                  'Project',
                  'State',
                  'District',
                  ...(showTehsil ? ['Tehsil'] : []),
                  ...(showBlock ? ['Block'] : []),
                  ...(showCluster ? ['Cluster'] : []),
                  ...(showGramPanchayat ? ['GP'] : []),
                  ...(showVillage ? ['Village'] : []),
                ]
            ).join(' \u2192 ')}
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

      {enableOfficeScope && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-lg bg-white border border-blue-200/90">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-700">Location / Scope Type:</span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => handleScopeTypeChange('Project Village')}
                className={`px-3 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition ${
                  !isOfficeMode
                    ? 'bg-[#ACC9F8] text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Project Village</span>
              </button>
              <button
                type="button"
                onClick={() => handleScopeTypeChange('Office Level')}
                className={`px-3 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition ${
                  isOfficeMode
                    ? 'bg-[#ACC9F8] text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Office Level</span>
              </button>
            </div>
          </div>
          <span className="text-[11px] text-slate-500">
            {isOfficeMode
              ? 'Tracks stock, godowns, POs, or WOs at State / District / Tehsil / Block / Project Office (Village not required)'
              : 'Compulsory State \u2192 District \u2192 Block \u2192 GP \u2192 Village hierarchy'}
          </span>
        </div>
      )}

      {!isOfficeMode && locationDirectory.length === 0 && scopedProjectLocations.length === 0 && (
        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
          <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            The Location Directory is currently empty. Please save all mandatory fields in the <strong>Location Directory</strong> tab first, so that all dropdowns here populate automatically.
          </span>
        </div>
      )}

      {allowScopeAllOptions && (
        <div className="flex flex-wrap items-center gap-2.5 p-2.5 rounded-lg bg-white border border-blue-200/80">
          <span className="text-[11px] font-bold text-slate-700 mr-1">Quick Applicability:</span>
          {canApplyAllProjects && (
            <label
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold cursor-pointer transition-colors ${
                isAllProjects
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300'
              }`}
            >
              <input
                type="checkbox"
                checked={isAllProjects}
                onChange={(e) => toggleAllProjects(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-blue-600"
              />
              <span>Apply to All Projects</span>
            </label>
          )}
          {!isOfficeMode && (
            <>
              <label
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold cursor-pointer transition-colors ${
                  isAllStates
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isAllStates}
                  onChange={(e) => toggleAllStates(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-blue-600"
                />
                <span>Apply to All States</span>
              </label>
              <label
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold cursor-pointer transition-colors ${
                  isAllDistricts
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isAllDistricts}
                  onChange={(e) => toggleAllDistricts(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-blue-600"
                />
                <span>Apply to All Districts</span>
              </label>
            </>
          )}
        </div>
      )}

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          isOfficeMode
            ? 'lg:grid-cols-2'
            : !showTehsil && !showBlock && !showCluster && !showGramPanchayat && !showVillage
              ? 'lg:grid-cols-4'
              : 'lg:grid-cols-3'
        } gap-3`}
      >
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
            <Building2 className="w-3 h-3 text-slate-500" />
            <span>Organization</span>
            {requiredFields.organizationId && <span className="text-red-500">*</span>}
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
            {!orgLockActive && <option value="">-- Select Organization --</option>}
            {(orgLockActive && lockedTargetOrg ? [lockedTargetOrg] : orderedOrganizations).map(
              (org) => (
                <option key={org.id} value={org.id}>
                  {org.name} {org.code ? `(${org.code})` : ''}
                </option>
              )
            )}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
            <span>Project Name</span>
            {requiredFields.projectId && <span className="text-red-500">*</span>}
            {isAllProjects ? (
              <span className="ml-1 text-[10px] font-semibold text-blue-700">(All Projects)</span>
            ) : (
              projLockActive && (
                <span className="ml-1 text-[10px] font-medium text-indigo-600 inline-flex items-center gap-0.5">
                  <Lock className="w-2.5 h-2.5" />
                  (Locked)
                </span>
              )
            )}
          </label>
          <select
            value={effectiveProjectId}
            disabled={projLockActive && !canApplyAllProjects}
            onChange={(e) => handleFieldChange('projectId', e.target.value)}
            className={selectClass}
          >
            {(!projLockActive || canApplyAllProjects) && (
              <option value="">-- Select Project --</option>
            )}
            {canApplyAllProjects && (
              <option value={ALL_PROJECTS_SCOPE_ID}>Apply to All Projects</option>
            )}
            {(projLockActive && !canApplyAllProjects && lockedTargetProj
              ? [lockedTargetProj]
              : cascaded.projects
            ).map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.name} {proj.code ? `(${proj.code})` : ''}
              </option>
            ))}
          </select>
        </div>

        {isOfficeMode ? (
          <>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Office Level Type{' '}
                {(requiredFields.officeLevelType ?? true) && <span className="text-red-500">*</span>}
              </label>
              <select
                value={value.officeLevelType || ''}
                onChange={(e) =>
                  handleOfficeLevelChange(e.target.value as OfficeLevelType | '')
                }
                className={selectClass}
              >
                <option value="">-- Select Office Level --</option>
                {OFFICE_LEVEL_TYPES.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Office Name{' '}
                {(requiredFields.officeId ?? true) && <span className="text-red-500">*</span>}
              </label>
              <select
                value={value.officeId || ''}
                onChange={(e) => handleOfficeSelect(e.target.value)}
                className={selectClass}
              >
                <option value="">-- Select Office Name --</option>
                {selectableOffices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.officeCode ? `${o.officeCode} — ` : ''}
                    {o.officeName} ({o.officeLevelType}
                    {o.districtName ? ` · ${o.districtName}` : o.stateName ? ` · ${o.stateName}` : ''})
                    {o.status === 'Inactive' ? ' [Inactive]' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 rounded-xl border border-indigo-200/80 bg-white p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-indigo-900">
                  Auto-Fetched Office Geography &amp; Address (Read-Only)
                </span>
                {selectableOffices.length === 0 && (
                  <span className="text-[11px] font-medium text-amber-700">
                    No matching offices found — add one in Project Management → Office Hierarchy.
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    State (Auto)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={currentGeoState.stateName || ''}
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    District (Auto)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={currentGeoState.districtName || ''}
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    Tehsil (Auto)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={currentGeoState.tehsilName || ''}
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    Block (Auto)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={currentGeoState.blockName || ''}
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                    Address (Auto)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={value.officeAddress || selectedOfficeRecord?.address || ''}
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-slate-100 text-slate-700 font-medium"
                  />
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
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
                {allowScopeAllOptions && (
                  <option value={ALL_STATES_SCOPE_VALUE}>Apply to All States</option>
                )}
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
                {allowScopeAllOptions && (
                  <option value={ALL_DISTRICTS_SCOPE_VALUE}>Apply to All Districts</option>
                )}
                {cascaded.districts.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {showTehsil && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Tehsil {requiredFields.tehsilName && <span className="text-red-500">*</span>}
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
            )}

            {showBlock && (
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
            )}

            {showCluster && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Cluster {requiredFields.clusterName && <span className="text-red-500">*</span>}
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
            )}

            {showGramPanchayat && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Gram Panchayat{' '}
                  {requiredFields.gramPanchayat && <span className="text-red-500">*</span>}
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
          </>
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
  requireYear?: boolean;
  requireMonth?: boolean;
  useFinancialYearOnDateSync?: boolean;
  hideDate?: boolean;
  lockYearMonth?: boolean;
  skipAutoSyncOnDateChange?: boolean;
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
  requireYear = false,
  requireMonth = false,
  useFinancialYearOnDateSync = true,
  hideDate = false,
  lockYearMonth = false,
  skipAutoSyncOnDateChange = false,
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
    if (skipAutoSyncOnDateChange) return;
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
          {requireYear && <span className="text-red-500">*</span>}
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
        required={requireYear}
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
        <span>
          Month {requireMonth && <span className="text-red-500">*</span>}
        </span>
        {lockYearMonth && (
          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-700">
            <Lock className="w-2.5 h-2.5" />
            <span>Auto-locked</span>
          </span>
        )}
      </label>
      <select
        value={effectiveMonth}
        required={requireMonth}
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
  parentFieldKey?: string;
  parentLabel?: string;
  parentDefaultOptions?: string[];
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
    dropdownOptions,
    locationDirectory,
    getOptions,
    getCustomOptionsForField,
    addDropdownOption,
    removeDropdownOption,
  } = usePortalConfig();

  const [open, setOpen] = useState(false);
  const [selectedFieldKey, setSelectedFieldKey] = useState(fields[0]?.fieldKey || '');
  const [selectedParentVal, setSelectedParentVal] = useState('');
  const [newParentVal, setNewParentVal] = useState('');
  const [savingParent, setSavingParent] = useState(false);
  const [newVal, setNewVal] = useState('');
  const [dupError, setDupError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!canManageDropdowns || fields.length === 0) return null;

  const activeFieldKey = selectedFieldKey || fields[0].fieldKey;
  const activeFieldDef = fields.find((f) => f.fieldKey === activeFieldKey) || fields[0];
  const activeFieldLabel = activeFieldDef?.label || activeFieldKey;

  const hasParentLink = Boolean(activeFieldDef?.parentFieldKey);
  const parentFieldKey = activeFieldDef?.parentFieldKey || '';
  const parentLabel = activeFieldDef?.parentLabel || 'Theme';
  const parentOptions = hasParentLink
    ? getOptions(parentFieldKey, activeFieldDef?.parentDefaultOptions || [])
    : [];

  const resolvedParentVal = hasParentLink
    ? selectedParentVal === ADD_NEW_PARENT_SENTINEL
      ? newParentVal.trim().replace(/\s+/g, ' ')
      : selectedParentVal.trim()
    : '';

  const effectiveSaveFieldKey =
    hasParentLink && resolvedParentVal
      ? buildScopedDropdownFieldKey(activeFieldKey, resolvedParentVal)
      : activeFieldKey;

  const customItems = hasParentLink
    ? dropdownOptions.filter(
        (o) =>
          o.fieldKey === activeFieldKey ||
          o.fieldKey.startsWith(`${activeFieldKey}::`)
      )
    : getCustomOptionsForField(activeFieldKey);

  const scopedDuplicateItems = hasParentLink
    ? dropdownOptions.filter((o) => o.fieldKey === effectiveSaveFieldKey)
    : customItems;

  const existingNormalizedSet = new Set<string>(
    scopedDuplicateItems.map((item) =>
      item.value.trim().replace(/\s+/g, ' ').toLowerCase()
    )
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

  const handleSaveNewParentModal = async () => {
    if (!hasParentLink || savingParent) return;
    const cleanParent = newParentVal.trim().replace(/\s+/g, ' ');
    if (!cleanParent) {
      setDupError(`Please enter a ${parentLabel} name first.`);
      return;
    }
    setSavingParent(true);
    setDupError(null);
    try {
      await addDropdownOption(parentFieldKey, cleanParent);
      const existingMatch = parentOptions.find(
        (p) => p.toLowerCase() === cleanParent.toLowerCase()
      );
      setSelectedParentVal(existingMatch || cleanParent);
      setNewParentVal('');
    } finally {
      setSavingParent(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (hasParentLink && !resolvedParentVal) {
      setDupError(
        `Please select or add a ${parentLabel} first.`
      );
      return;
    }
    const cleaned = newVal.trim().replace(/\s+/g, ' ');
    if (!cleaned) return;
    if (existingNormalizedSet.has(cleaned.toLowerCase())) {
      setDupError(`Duplicate ${activeFieldLabel}: "${cleaned}" already exists.`);
      return;
    }
    setDupError(null);
    setSaving(true);
    try {
      let finalSaveKey = activeFieldKey;
      if (hasParentLink && resolvedParentVal) {
        let finalParent = resolvedParentVal;
        const existingMatch = parentOptions.find(
          (p) => p.toLowerCase() === resolvedParentVal.toLowerCase()
        );
        if (existingMatch) {
          finalParent = existingMatch;
        } else {
          await addDropdownOption(parentFieldKey, resolvedParentVal);
        }
        finalSaveKey = buildScopedDropdownFieldKey(activeFieldKey, finalParent);
      }
      await addDropdownOption(finalSaveKey, cleaned);
      setNewVal('');
      setNewParentVal('');
    } finally {
      setSaving(false);
    }
  };

  const resolveItemParentBadge = (itemFieldKey: string): string | null => {
    const prefix = `${activeFieldKey}::`;
    if (!itemFieldKey.startsWith(prefix)) return null;
    const rawParent = itemFieldKey.slice(prefix.length).trim().toLowerCase();
    const match = parentOptions.find((p) => p.toLowerCase() === rawParent);
    return match || itemFieldKey.slice(prefix.length);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDupError(null);
          setSelectedParentVal('');
          setNewParentVal('');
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
                    setSelectedParentVal('');
                    setNewParentVal('');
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

              {hasParentLink && (
                <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-indigo-950">
                      Step 1: Select or Add {parentLabel} First *
                    </label>
                    {selectedParentVal !== ADD_NEW_PARENT_SENTINEL && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedParentVal(ADD_NEW_PARENT_SENTINEL);
                          setDupError(null);
                        }}
                        className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-950 underline underline-offset-2"
                      >
                        + Add New {parentLabel}
                      </button>
                    )}
                  </div>

                  <select
                    value={selectedParentVal}
                    onChange={(e) => {
                      setSelectedParentVal(e.target.value);
                      setDupError(null);
                    }}
                    className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Select {parentLabel} first --</option>
                    {parentOptions.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                    <option value={ADD_NEW_PARENT_SENTINEL}>
                      + Add New {parentLabel}...
                    </option>
                  </select>

                  {selectedParentVal === ADD_NEW_PARENT_SENTINEL && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newParentVal}
                        onChange={(e) => {
                          setNewParentVal(e.target.value);
                          if (dupError) setDupError(null);
                        }}
                        placeholder={`Enter new ${parentLabel} name...`}
                        className="flex-1 px-3 py-1.5 border border-indigo-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <button
                        type="button"
                        disabled={savingParent || !newParentVal.trim()}
                        onClick={() => void handleSaveNewParentModal()}
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shrink-0"
                      >
                        {savingParent ? 'Saving...' : `Add ${parentLabel}`}
                      </button>
                    </div>
                  )}

                  {!resolvedParentVal && (
                    <p className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      Please select or add a {parentLabel} above before adding a new {activeFieldLabel}.
                    </p>
                  )}
                </div>
              )}

              <form onSubmit={handleAdd} className="space-y-1.5">
                {hasParentLink && (
                  <label className="block text-xs font-bold text-slate-700">
                    Step 2: New {activeFieldLabel}
                    {resolvedParentVal ? ` (Theme: ${resolvedParentVal})` : ''}
                  </label>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newVal}
                    disabled={hasParentLink && !resolvedParentVal}
                    onChange={(e) => {
                      setNewVal(e.target.value);
                      if (dupError) setDupError(null);
                    }}
                    placeholder={
                      hasParentLink && !resolvedParentVal
                        ? `Select or add ${parentLabel} first...`
                        : 'Enter new dropdown value...'
                    }
                    className={`flex-1 px-3 py-2 border rounded-lg text-sm focus:outline-none focus:ring-2 disabled:bg-slate-100 disabled:text-slate-400 ${
                      dupError
                        ? 'border-rose-400 focus:ring-rose-500'
                        : 'border-slate-200 focus:ring-blue-500'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={
                      saving ||
                      !newVal.trim() ||
                      (hasParentLink && !resolvedParentVal)
                    }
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
                    {customItems.map((item) => {
                      const parentBadge = hasParentLink
                        ? resolveItemParentBadge(item.fieldKey)
                        : null;
                      return (
                        <div
                          key={item.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-slate-800">{item.value}</span>
                            {parentBadge && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold">
                                {parentBadge}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400">
                              by {item.createdByEmail}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void removeDropdownOption(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded shrink-0"
                            title="Delete custom option"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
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
