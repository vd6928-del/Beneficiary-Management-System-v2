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
  Plus,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';

export const YEAR_OPTIONS = [
  '2022-23',
  '2023-24',
  '2024-25',
  '2025-26',
  '2026-27',
  '2027-28',
  '2028-29',
  '2029-30',
  '2022',
  '2023',
  '2024',
  '2025',
  '2026',
  '2027',
  '2028',
  '2029',
  '2030',
];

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

  const mergedOptions = useMemo(() => {
    const base = isFieldWorkerVillageRestricted
      ? [...(profile?.assignedVillages || [])]
      : getOptions(fieldKey, defaultOptions);
    if (value && !base.some((o) => o.toLowerCase() === value.toLowerCase())) {
      return [value, ...base];
    }
    return base;
  }, [isFieldWorkerVillageRestricted, profile?.assignedVillages, getOptions, fieldKey, defaultOptions, value]);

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
        value={value}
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
  villageName: string;
}

export const EMPTY_PROJECT_GEO: ProjectGeoSelection = {
  organizationId: '',
  organizationName: '',
  projectId: '',
  projectName: '',
  stateName: 'Madhya Pradesh',
  districtName: 'Mandla',
  tehsilName: '',
  blockName: '',
  clusterName: '',
  villageName: '',
};

interface ProjectGeoLinkSelectorProps {
  value: ProjectGeoSelection;
  onChange: (next: ProjectGeoSelection) => void;
  showVillage?: boolean;
  compact?: boolean;
}

/**
 * Links any form to Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster (-> Village)
 * sourced from the Organization & Project Management screen.
 */
export function ProjectGeoLinkSelector({
  value,
  onChange,
  showVillage = false,
  compact = false,
}: ProjectGeoLinkSelectorProps) {
  const { profile } = useAuth();
  const {
    organizations,
    scopedProjects,
    scopedProjectLocations,
    activeOrganizationId,
    activeOrganization,
    isOrganizationLocked,
    activeProjectId,
    activeProject,
    isProjectLocked,
    allStates,
    allDistricts,
    allTehsils,
    allBlocks,
    allClusters,
    allVillages,
  } = usePortalConfig();

  const isOrgScopedWorkspace = activeOrganizationId !== 'ALL' && Boolean(activeOrganization);
  const isProjectScopedWorkspace = activeProjectId !== 'ALL' && Boolean(activeProject);

  // Auto-sync form's Organization & Project selection with the active isolated workspace
  useEffect(() => {
    const needsOrgSync =
      isOrgScopedWorkspace &&
      Boolean(activeOrganization) &&
      value.organizationId !== activeOrganization!.id;
    const needsProjectSync =
      isProjectScopedWorkspace &&
      Boolean(activeProject) &&
      value.projectId !== activeProject!.id;

    if (!needsOrgSync && !needsProjectSync) return;

    const targetOrgId = isProjectScopedWorkspace && activeProject?.organizationId
      ? activeProject.organizationId
      : isOrgScopedWorkspace && activeOrganization
        ? activeOrganization.id
        : value.organizationId;
    const targetOrgName = isProjectScopedWorkspace && activeProject?.organizationName
      ? activeProject.organizationName
      : isOrgScopedWorkspace && activeOrganization
        ? activeOrganization.name
        : value.organizationName;

    const currentProj = value.projectId
      ? scopedProjects.find((p) => p.id === value.projectId)
      : null;
    const projectBelongsToTargetOrg =
      Boolean(currentProj) && (!targetOrgId || currentProj!.organizationId === targetOrgId);

    const nextProjectId = isProjectScopedWorkspace && activeProject
      ? activeProject.id
      : projectBelongsToTargetOrg
        ? value.projectId
        : '';
    const nextProjectName = isProjectScopedWorkspace && activeProject
      ? activeProject.name
      : projectBelongsToTargetOrg
        ? value.projectName
        : '';

    const projLoc = nextProjectId
      ? scopedProjectLocations.find((l) => l.projectId === nextProjectId)
      : undefined;

    onChange({
      ...value,
      organizationId: targetOrgId,
      organizationName: targetOrgName,
      projectId: nextProjectId,
      projectName: nextProjectName,
      stateName:
        value.stateName ||
        activeProject?.stateName ||
        activeOrganization?.stateName ||
        'Madhya Pradesh',
      districtName:
        value.districtName ||
        activeProject?.districtName ||
        activeOrganization?.districtName ||
        'Mandla',
      tehsilName: value.tehsilName || activeProject?.tehsil || projLoc?.tehsil || '',
      blockName: value.blockName || activeProject?.blockName || projLoc?.block || '',
      clusterName: value.clusterName || activeProject?.clusterName || projLoc?.cluster || '',
    });
  }, [
    isOrgScopedWorkspace,
    isProjectScopedWorkspace,
    activeOrganization,
    activeProject,
    value,
    scopedProjects,
    scopedProjectLocations,
    onChange,
  ]);

  const effectiveOrgId = isOrgScopedWorkspace
    ? activeOrganizationId
    : value.organizationId;

  const effectiveProjectId = isProjectScopedWorkspace
    ? activeProjectId
    : value.projectId;

  const filteredProjects = useMemo(() => {
    if (!effectiveOrgId) return scopedProjects;
    return scopedProjects.filter((p) => p.organizationId === effectiveOrgId);
  }, [scopedProjects, effectiveOrgId]);

  const selectedProjectLocations = useMemo(() => {
    if (effectiveProjectId) {
      const matched = scopedProjectLocations.filter((l) => l.projectId === effectiveProjectId);
      if (matched.length > 0) return matched;
    }
    if (effectiveOrgId) {
      const allowedProjIds = new Set(filteredProjects.map((p) => p.id));
      const orgLocs = scopedProjectLocations.filter((l) => allowedProjIds.has(l.projectId));
      if (orgLocs.length > 0) return orgLocs;
    }
    return scopedProjectLocations;
  }, [scopedProjectLocations, effectiveProjectId, effectiveOrgId, filteredProjects]);

  const tehsilChoices = useMemo(() => {
    const set = new Set<string>(allTehsils);
    selectedProjectLocations.forEach((l) => l.tehsil && set.add(l.tehsil));
    return Array.from(set);
  }, [allTehsils, selectedProjectLocations]);

  const blockChoices = useMemo(() => {
    const set = new Set<string>(allBlocks);
    selectedProjectLocations
      .filter((l) => !value.tehsilName || l.tehsil === value.tehsilName)
      .forEach((l) => l.block && set.add(l.block));
    return Array.from(set);
  }, [allBlocks, selectedProjectLocations, value.tehsilName]);

  const clusterChoices = useMemo(() => {
    const set = new Set<string>(allClusters);
    selectedProjectLocations
      .filter(
        (l) =>
          (!value.tehsilName || l.tehsil === value.tehsilName) &&
          (!value.blockName || l.block === value.blockName)
      )
      .forEach((l) => l.cluster && set.add(l.cluster));
    return Array.from(set);
  }, [allClusters, selectedProjectLocations, value.tehsilName, value.blockName]);

  const villageChoices = useMemo(() => {
    if (profile?.role === 'field_worker' && profile.assignedVillages.length > 0) {
      return profile.assignedVillages;
    }
    const set = new Set<string>(allVillages);
    selectedProjectLocations.forEach((l) => l.village && set.add(l.village));
    return Array.from(set);
  }, [profile, allVillages, selectedProjectLocations]);

  const handleOrgChange = (orgId: string) => {
    if (isOrgScopedWorkspace || isOrganizationLocked) return;
    const org = organizations.find((o) => o.id === orgId);
    const currentProj = value.projectId
      ? scopedProjects.find((p) => p.id === value.projectId)
      : null;
    const keepProject = !orgId || (currentProj && currentProj.organizationId === orgId);
    onChange({
      ...value,
      organizationId: orgId,
      organizationName: org?.name || '',
      projectId: keepProject ? value.projectId : '',
      projectName: keepProject ? value.projectName : '',
      stateName: org?.stateName || value.stateName,
      districtName: org?.districtName || value.districtName,
    });
  };

  const handleProjectChange = (projId: string) => {
    if (isProjectScopedWorkspace || isProjectLocked) return;
    const proj = scopedProjects.find((p) => p.id === projId);
    if (!proj) {
      onChange({ ...value, projectId: '', projectName: '' });
      return;
    }
    const locs = scopedProjectLocations.filter((l) => l.projectId === proj.id);
    const firstLoc = locs[0];
    const nextVillage =
      profile?.role === 'field_worker' && profile.assignedVillages.length > 0
        ? value.villageName || profile.assignedVillages[0]
        : firstLoc?.village || value.villageName;
    onChange({
      ...value,
      organizationId: proj.organizationId || value.organizationId,
      organizationName: proj.organizationName || value.organizationName,
      projectId: proj.id,
      projectName: proj.name,
      stateName: proj.stateName || value.stateName,
      districtName: proj.districtName || value.districtName,
      tehsilName: proj.tehsil || firstLoc?.tehsil || value.tehsilName,
      blockName: proj.blockName || firstLoc?.block || value.blockName,
      clusterName: proj.clusterName || firstLoc?.cluster || value.clusterName,
      villageName: nextVillage,
    });
  };

  return (
    <div
      className={`${
        compact ? 'p-3' : 'p-4'
      } mb-4 bg-slate-50/90 border border-slate-200 rounded-xl space-y-3`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <FolderKanban className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          <span>Project &amp; Geography Selection</span>
        </div>
        <span className="text-[10px] text-slate-500">
          Linked to Organization &amp; Project Master
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {organizations.length > 0 && (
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
              disabled={isOrgScopedWorkspace || isOrganizationLocked}
              onChange={(e) => handleOrgChange(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-700 disabled:cursor-not-allowed"
            >
              {!isOrgScopedWorkspace && !isOrganizationLocked && (
                <option value="">-- Select Organization --</option>
              )}
              {(isOrgScopedWorkspace && activeOrganization
                ? [activeOrganization]
                : organizations
              ).map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.code})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
            <span>Project Name</span>
            {(isProjectScopedWorkspace || isProjectLocked) && (
              <span className="ml-1 text-[10px] font-medium text-indigo-600 inline-flex items-center gap-0.5">
                <Lock className="w-2.5 h-2.5" />
                (Workspace Locked)
              </span>
            )}
          </label>
          <select
            value={effectiveProjectId}
            disabled={isProjectScopedWorkspace || isProjectLocked}
            onChange={(e) => handleProjectChange(e.target.value)}
            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-700 disabled:cursor-not-allowed"
          >
            {!isProjectScopedWorkspace && !isProjectLocked && (
              <option value="">-- Select Project --</option>
            )}
            {(isProjectScopedWorkspace && activeProject
              ? [activeProject]
              : filteredProjects
            ).map((proj) => (
              <option key={proj.id} value={proj.id}>
                {proj.name} {proj.code ? `(${proj.code})` : ''}
              </option>
            ))}
          </select>
        </div>

        <ManagedDropdown
          fieldKey="state_name"
          label="State"
          value={value.stateName}
          onChange={(v) => onChange({ ...value, stateName: v })}
          defaultOptions={allStates}
          placeholder="Select State"
        />

        <ManagedDropdown
          fieldKey="district_name"
          label="District"
          value={value.districtName}
          onChange={(v) => onChange({ ...value, districtName: v })}
          defaultOptions={allDistricts}
          placeholder="Select District"
        />

        <ManagedDropdown
          fieldKey="tehsil_name"
          label="Tehsil"
          value={value.tehsilName}
          onChange={(v) => onChange({ ...value, tehsilName: v })}
          defaultOptions={tehsilChoices}
          placeholder="Select Tehsil"
        />

        <ManagedDropdown
          fieldKey="block_name"
          label="Block"
          value={value.blockName}
          onChange={(v) => onChange({ ...value, blockName: v })}
          defaultOptions={blockChoices}
          placeholder="Select Block"
        />

        <ManagedDropdown
          fieldKey="cluster_name"
          label="Cluster"
          value={value.clusterName}
          onChange={(v) => onChange({ ...value, clusterName: v })}
          defaultOptions={clusterChoices}
          placeholder="Select Cluster"
        />

        {showVillage && (
          <ManagedDropdown
            fieldKey="village_name"
            label="Village"
            value={value.villageName}
            onChange={(v) => onChange({ ...value, villageName: v })}
            defaultOptions={villageChoices}
            placeholder="Select Village"
          />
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
}

/**
 * Standardized Year + Month + Date picker for all applicable forms.
 * Selecting a Date automatically populates the corresponding Month & Year.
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
}: DatePeriodPickerProps) {
  const { getOptions } = usePortalConfig();
  const yearChoices = useMemo(() => {
    const opts = getOptions('reporting_year', YEAR_OPTIONS);
    if (year && !opts.includes(year)) return [year, ...opts];
    return opts;
  }, [getOptions, year]);

  const handleDateChange = (nextDate: string) => {
    onChangeDate(nextDate);
    if (nextDate) {
      const derived = deriveYearMonthFromDate(nextDate);
      if (derived.month) onChangeMonth(derived.month);
      if (useFinancialYearOnDateSync && derived.fyYear) {
        onChangeYear(derived.fyYear);
      } else if (derived.year) {
        onChangeYear(derived.year);
      }
    }
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50/70 border border-slate-200/90 rounded-xl">
      <div>
        <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
          <Calendar className="w-3 h-3 text-slate-500" />
          Year
        </label>
        <select
          value={year}
          onChange={(e) => onChangeYear(e.target.value)}
          className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">-- Select Year --</option>
          {yearChoices.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold text-gray-700 mb-1">
          Month
        </label>
        <select
          value={month}
          onChange={(e) => onChangeMonth(e.target.value)}
          className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">-- Select Month --</option>
          {MONTH_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      {!hideDate && (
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
