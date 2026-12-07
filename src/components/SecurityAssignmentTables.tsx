/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  FolderKanban,
  GitBranch,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  ROLE_HIERARCHY,
  createEmptyScopedRoleAssignment,
  type AccessMode,
  type ScopedRoleAssignment,
  type SecurityRole,
} from '../lib/roles';

/* ============================================================================
 * 1. TABULAR ROLE ASSIGNMENT TABLE (with Checkboxes & "+ Add Row")
 * ============================================================================ */

export interface CustomRoleRow {
  id: string;
  label: string;
  baseRole: SecurityRole;
  scopeNote: string;
}

interface RoleAssignmentTableProps {
  assignableRoles: SecurityRole[];
  selectedRole: SecurityRole;
  onSelectRole: (role: SecurityRole) => void;
  disabled?: boolean;
  compact?: boolean;
  title?: string;
}

export function RoleAssignmentTable({
  assignableRoles,
  selectedRole,
  onSelectRole,
  disabled = false,
  compact = false,
  title = 'Role Assignment Table',
}: RoleAssignmentTableProps) {
  const [customRows, setCustomRows] = useState<CustomRoleRow[]>([]);
  const [selectedCustomRowId, setSelectedCustomRowId] = useState<string | null>(null);

  const handleAddRoleRow = () => {
    if (disabled || assignableRoles.length === 0) return;
    const defaultBase =
      assignableRoles.includes('team_member')
        ? 'team_member'
        : assignableRoles.includes('field_worker')
          ? 'field_worker'
          : assignableRoles[0];
    const newRow: CustomRoleRow = {
      id: `custom_role_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: '',
      baseRole: defaultBase,
      scopeNote: ROLE_HIERARCHY[defaultBase].scopeSummary,
    };
    setCustomRows((prev) => [...prev, newRow]);
    setSelectedCustomRowId(newRow.id);
    onSelectRole(defaultBase);
  };

  const handleUpdateCustomRow = (id: string, patch: Partial<CustomRoleRow>) => {
    setCustomRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next = { ...row, ...patch };
        if (patch.baseRole && selectedCustomRowId === id) {
          onSelectRole(patch.baseRole);
        }
        return next;
      })
    );
  };

  const handleRemoveCustomRow = (id: string) => {
    setCustomRows((prev) => prev.filter((r) => r.id !== id));
    if (selectedCustomRowId === id) {
      setSelectedCustomRowId(null);
    }
  };

  const selectedMeta = ROLE_HIERARCHY[selectedRole];
  const activeCustomRow = customRows.find((r) => r.id === selectedCustomRowId) || null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-slate-700 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900">{title}</h4>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              · {assignableRoles.length + customRows.length} role(s)
            </span>
          </div>
          {!compact && (
            <p className="text-[11px] text-slate-500 mt-0.5">
              Select a role using the checkbox, or click Add Row to define a custom designation mapped to a security level.
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={disabled || assignableRoles.length === 0}
          onClick={handleAddRoleRow}
          className="px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Row
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-600">
              <th className="py-2 px-3 font-semibold text-center w-12">Select</th>
              <th className="py-2 px-2.5 font-semibold text-center w-10">#</th>
              <th className="py-2 px-3 font-semibold w-28">Level</th>
              <th className="py-2 px-3 font-semibold min-w-[165px]">Role / Designation</th>
              <th className="py-2 px-3 font-semibold min-w-[230px]">Access Scope &amp; Rights</th>
              <th className="py-2 px-3 font-semibold text-right w-20">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {assignableRoles.map((roleKey, idx) => {
              const meta = ROLE_HIERARCHY[roleKey];
              const isSelected = selectedRole === roleKey && !selectedCustomRowId;
              return (
                <tr
                  key={roleKey}
                  onClick={() => {
                    if (disabled) return;
                    setSelectedCustomRowId(null);
                    onSelectRole(roleKey);
                  }}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <td
                    className="py-2 px-3 text-center align-middle"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={isSelected}
                      onChange={() => {
                        setSelectedCustomRowId(null);
                        onSelectRole(roleKey);
                      }}
                      aria-label={`Select role ${meta.label}`}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                    />
                  </td>
                  <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-[11px] font-semibold text-slate-700 whitespace-nowrap">
                    Level {meta.levelLabel}
                  </td>
                  <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">
                    {meta.label}
                  </td>
                  <td className="py-2 px-3 text-[11px] text-slate-600">
                    {meta.scopeSummary}
                  </td>
                  <td className="py-2 px-3 text-right text-[11px] text-slate-400 whitespace-nowrap">
                    {isSelected ? (
                      <span className="font-semibold text-blue-700">Selected</span>
                    ) : (
                      <span>System</span>
                    )}
                  </td>
                </tr>
              );
            })}

            {customRows.map((cRow, cIdx) => {
              const isSelected = selectedCustomRowId === cRow.id;
              return (
                <tr
                  key={cRow.id}
                  className={`transition-colors ${
                    isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <td className="py-2 px-3 text-center align-middle">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={isSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedCustomRowId(cRow.id);
                          onSelectRole(cRow.baseRole);
                        } else {
                          setSelectedCustomRowId(null);
                        }
                      }}
                      aria-label={`Select custom role row ${cIdx + 1}`}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                    />
                  </td>
                  <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                    {assignableRoles.length + cIdx + 1}
                  </td>
                  <td className="py-2 px-3">
                    <select
                      disabled={disabled}
                      value={cRow.baseRole}
                      onChange={(e) => {
                        const nextRole = e.target.value as SecurityRole;
                        handleUpdateCustomRow(cRow.id, {
                          baseRole: nextRole,
                          scopeNote: ROLE_HIERARCHY[nextRole].scopeSummary,
                        });
                      }}
                      className="w-full px-2 py-1 border border-slate-200 rounded text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {assignableRoles.map((r) => (
                        <option key={r} value={r}>
                          L{ROLE_HIERARCHY[r].levelLabel} ({ROLE_HIERARCHY[r].label})
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      disabled={disabled}
                      value={cRow.label}
                      onChange={(e) =>
                        handleUpdateCustomRow(cRow.id, { label: e.target.value })
                      }
                      placeholder="Enter new role name..."
                      className="w-full px-2.5 py-1 border border-slate-200 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <input
                      type="text"
                      disabled={disabled}
                      value={cRow.scopeNote}
                      onChange={(e) =>
                        handleUpdateCustomRow(cRow.id, { scopeNote: e.target.value })
                      }
                      placeholder="Role scope / responsibilities"
                      className="w-full px-2.5 py-1 border border-slate-200 rounded text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleRemoveCustomRow(cRow.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                      title="Remove custom role row"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
        <span className="font-semibold text-slate-800">Active Role:</span>
        <span className="font-semibold text-blue-700">
          {activeCustomRow?.label.trim()
            ? `${activeCustomRow.label.trim()} (${selectedMeta.shortLabel})`
            : selectedMeta.shortLabel}
        </span>
        <span aria-hidden="true" className="text-slate-300">·</span>
        <span className="truncate">{selectedMeta.scopeSummary}</span>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. TABULAR VILLAGE ASSIGNMENT TABLE (with Checkboxes, Hierarchy & "+ Add Row")
 * ============================================================================ */

export interface VillageHierarchyItem {
  village: string;
  gramPanchayat?: string;
  cluster?: string;
  block?: string;
  tehsil?: string;
  district?: string;
  state?: string;
  source?: string;
}

interface CustomVillageDraftRow {
  id: string;
  village: string;
  gramPanchayat: string;
  cluster: string;
  block: string;
  tehsil: string;
  selected: boolean;
}

export interface VillageGeoFilterConfig {
  sourceLabel?: string;
  states: string[];
  districts: string[];
  tehsils: string[];
  blocks: string[];
  clusters: string[];
  gramPanchayats: string[];
  state: string;
  district: string;
  tehsil: string;
  block: string;
  cluster: string;
  gramPanchayat: string;
  onChangeState?: (val: string) => void;
  onChangeDistrict?: (val: string) => void;
  onChangeTehsil: (val: string) => void;
  onChangeBlock: (val: string) => void;
  onChangeCluster: (val: string) => void;
  onChangeGramPanchayat: (val: string) => void;
}

interface VillageAssignmentTableProps {
  availableVillages: VillageHierarchyItem[];
  selectedVillages: string[];
  onChangeSelectedVillages: (next: string[]) => void;
  geoFilters?: VillageGeoFilterConfig;
  title?: string;
  subtitle?: string;
  emptyScopeHint?: string;
  disabled?: boolean;
  compact?: boolean;
}

function dedupeVillagesList(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function VillageAssignmentTable({
  availableVillages,
  selectedVillages,
  onChangeSelectedVillages,
  geoFilters,
  title = 'Village Assignment Table',
  subtitle,
  emptyScopeHint = 'Leave unchecked to allow all project villages, or check specific villages.',
  disabled = false,
  compact = false,
}: VillageAssignmentTableProps) {
  const [search, setSearch] = useState('');
  const [customRows, setCustomRows] = useState<CustomVillageDraftRow[]>([]);

  // Combine available hierarchy villages + any already-assigned villages not currently in filtered hierarchy
  const baseRows = useMemo<VillageHierarchyItem[]>(() => {
    const map = new Map<string, VillageHierarchyItem>();
    for (const item of availableVillages) {
      const clean = item.village.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { ...item, village: clean });
      }
    }
    const customNameKeys = new Set(
      customRows.map((r) => r.village.trim().toLowerCase()).filter(Boolean)
    );
    for (const assigned of selectedVillages) {
      const clean = assigned.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!map.has(key) && !customNameKeys.has(key)) {
        map.set(key, {
          village: clean,
          source: 'Assigned',
        });
      }
    }
    return Array.from(map.values());
  }, [availableVillages, selectedVillages, customRows]);

  const filteredBaseRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return baseRows;
    return baseRows.filter((row) =>
      [row.village, row.gramPanchayat, row.cluster, row.block, row.tehsil]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [baseRows, search]);

  const selectedKeySet = useMemo(
    () => new Set(selectedVillages.map((v) => v.trim().toLowerCase()).filter(Boolean)),
    [selectedVillages]
  );

  const allFilteredSelected =
    filteredBaseRows.length > 0 &&
    filteredBaseRows.every((r) => selectedKeySet.has(r.village.toLowerCase()));

  const toggleVillage = (name: string) => {
    if (disabled) return;
    const clean = name.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (selectedKeySet.has(key)) {
      onChangeSelectedVillages(
        selectedVillages.filter((v) => v.trim().toLowerCase() !== key)
      );
    } else {
      onChangeSelectedVillages(dedupeVillagesList([...selectedVillages, clean]));
    }
  };

  const handleToggleAllFiltered = () => {
    if (disabled || filteredBaseRows.length === 0) return;
    if (allFilteredSelected) {
      const filteredKeys = new Set(
        filteredBaseRows.map((r) => r.village.toLowerCase())
      );
      onChangeSelectedVillages(
        selectedVillages.filter((v) => !filteredKeys.has(v.trim().toLowerCase()))
      );
    } else {
      onChangeSelectedVillages(
        dedupeVillagesList([
          ...selectedVillages,
          ...filteredBaseRows.map((r) => r.village),
        ])
      );
    }
  };

  const handleAddVillageRow = () => {
    if (disabled) return;
    setCustomRows((prev) => [
      ...prev,
      {
        id: `custom_village_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        village: '',
        gramPanchayat: geoFilters?.gramPanchayat || '',
        cluster: geoFilters?.cluster || '',
        block: geoFilters?.block || '',
        tehsil: geoFilters?.tehsil || '',
        selected: true,
      },
    ]);
  };

  const handleCustomVillageChange = (
    id: string,
    patch: Partial<CustomVillageDraftRow>
  ) => {
    const existing = customRows.find((r) => r.id === id);
    if (!existing) return;
    const oldClean = existing.village.trim();
    const updated = { ...existing, ...patch };
    const newClean = updated.village.trim();

    setCustomRows((prev) => prev.map((r) => (r.id === id ? updated : r)));

    // Sync selection list cleanly when village name or checkbox changes
    let nextSelected = [...selectedVillages];
    if (oldClean) {
      nextSelected = nextSelected.filter(
        (v) => v.trim().toLowerCase() !== oldClean.toLowerCase()
      );
    }
    if (updated.selected && newClean) {
      nextSelected = dedupeVillagesList([...nextSelected, newClean]);
    }
    onChangeSelectedVillages(nextSelected);
  };

  const handleRemoveCustomRow = (id: string) => {
    const existing = customRows.find((r) => r.id === id);
    setCustomRows((prev) => prev.filter((r) => r.id !== id));
    if (existing?.village.trim()) {
      const key = existing.village.trim().toLowerCase();
      onChangeSelectedVillages(
        selectedVillages.filter((v) => v.trim().toLowerCase() !== key)
      );
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      {/* Header Toolbar */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900">{title}</h4>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              · {selectedVillages.length} selected
            </span>
            {geoFilters?.sourceLabel && (
              <span className="text-[11px] text-slate-500">
                · {geoFilters.sourceLabel}
              </span>
            )}
          </div>
          {subtitle && !compact && (
            <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedVillages.length > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setCustomRows((prev) => prev.map((r) => ({ ...r, selected: false })));
                onChangeSelectedVillages([]);
              }}
              className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded transition whitespace-nowrap"
            >
              Clear All
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={handleAddVillageRow}
            className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Row
          </button>
        </div>
      </div>

      {/* Cascading Geographic Hierarchy Filter Strip */}
      {geoFilters && (
        <div className="px-3.5 py-2.5 bg-slate-50/50 border-b border-slate-200 space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
            <GitBranch className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>Geographic Hierarchy Filters</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {geoFilters.onChangeState && (
              <select
                value={geoFilters.state}
                disabled={disabled}
                onChange={(e) => geoFilters.onChangeState?.(e.target.value)}
                aria-label="Filter by State"
                className="px-2 py-1.5 border border-slate-200 rounded-md text-[11px] bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All States</option>
                {geoFilters.states.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}
            {geoFilters.onChangeDistrict && (
              <select
                value={geoFilters.district}
                disabled={disabled}
                onChange={(e) => geoFilters.onChangeDistrict?.(e.target.value)}
                aria-label="Filter by District"
                className="px-2 py-1.5 border border-slate-200 rounded-md text-[11px] bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Districts</option>
                {geoFilters.districts.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>
            )}
            <select
              value={geoFilters.tehsil}
              disabled={disabled}
              onChange={(e) => geoFilters.onChangeTehsil(e.target.value)}
              aria-label="Filter by Tehsil"
              className="px-2 py-1.5 border border-slate-200 rounded-md text-[11px] bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Tehsils</option>
              {geoFilters.tehsils.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={geoFilters.block}
              disabled={disabled}
              onChange={(e) => geoFilters.onChangeBlock(e.target.value)}
              aria-label="Filter by Block"
              className="px-2 py-1.5 border border-slate-200 rounded-md text-[11px] bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Blocks</option>
              {geoFilters.blocks.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
            <select
              value={geoFilters.cluster}
              disabled={disabled}
              onChange={(e) => geoFilters.onChangeCluster(e.target.value)}
              aria-label="Filter by Cluster"
              className="px-2 py-1.5 border border-slate-200 rounded-md text-[11px] bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Clusters</option>
              {geoFilters.clusters.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={geoFilters.gramPanchayat}
              disabled={disabled}
              onChange={(e) => geoFilters.onChangeGramPanchayat(e.target.value)}
              aria-label="Filter by Gram Panchayat"
              className="px-2 py-1.5 border border-slate-200 rounded-md text-[11px] bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All GPs</option>
              {geoFilters.gramPanchayats.map((gp) => (
                <option key={gp} value={gp}>
                  {gp}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Search bar */}
      <div className="px-3.5 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-white">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search village, GP, cluster, block..."
            className="w-full pl-8 pr-2.5 py-1 border border-slate-200 rounded-md text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <span className="text-[11px] text-slate-500 font-mono tabular-nums">
          Showing {filteredBaseRows.length + customRows.length} row(s)
        </span>
      </div>

      {/* Tabular Village Grid */}
      <div className={`overflow-x-auto ${compact ? 'max-h-56' : 'max-h-72'} overflow-y-auto`}>
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
            <tr>
              <th className="py-2 px-3 text-center w-12">
                <input
                  type="checkbox"
                  disabled={disabled || filteredBaseRows.length === 0}
                  checked={allFilteredSelected}
                  onChange={handleToggleAllFiltered}
                  aria-label="Select all visible villages"
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                />
              </th>
              <th className="py-2 px-2.5 font-semibold text-center w-10">#</th>
              <th className="py-2 px-3 font-semibold min-w-[155px]">Village Name</th>
              <th className="py-2 px-3 font-semibold min-w-[125px]">Gram Panchayat</th>
              <th className="py-2 px-3 font-semibold min-w-[125px]">Cluster / Block</th>
              <th className="py-2 px-3 font-semibold min-w-[110px]">Tehsil</th>
              <th className="py-2 px-3 font-semibold text-right w-20">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredBaseRows.map((row, idx) => {
              const isChecked = selectedKeySet.has(row.village.toLowerCase());
              const clusterBlock = [row.cluster, row.block].filter(Boolean).join(' · ');
              return (
                <tr
                  key={`${row.village.toLowerCase()}_${idx}`}
                  onClick={() => toggleVillage(row.village)}
                  className={`cursor-pointer transition-colors ${
                    isChecked ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <td
                    className="py-2 px-3 text-center align-middle"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={isChecked}
                      onChange={() => toggleVillage(row.village)}
                      aria-label={`Select village ${row.village}`}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                    />
                  </td>
                  <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="py-2 px-3 font-semibold text-slate-900">
                    {row.village}
                  </td>
                  <td className="py-2 px-3 text-[11px] text-slate-600">
                    {row.gramPanchayat || '—'}
                  </td>
                  <td className="py-2 px-3 text-[11px] text-slate-600">
                    {clusterBlock || '—'}
                  </td>
                  <td className="py-2 px-3 text-[11px] text-slate-600">
                    {row.tehsil || '—'}
                  </td>
                  <td className="py-2 px-3 text-right text-[11px] text-slate-400 whitespace-nowrap">
                    {isChecked ? (
                      <span className="font-semibold text-blue-700">Assigned</span>
                    ) : (
                      <span>{row.source || 'Directory'}</span>
                    )}
                  </td>
                </tr>
              );
            })}

            {customRows.map((cRow, cIdx) => (
              <tr
                key={cRow.id}
                className={cRow.selected ? 'bg-blue-50/60' : 'hover:bg-slate-50'}
              >
                <td className="py-2 px-3 text-center align-middle">
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={cRow.selected}
                    onChange={(e) =>
                      handleCustomVillageChange(cRow.id, { selected: e.target.checked })
                    }
                    aria-label={`Select new village row ${cIdx + 1}`}
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                  />
                </td>
                <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                  {filteredBaseRows.length + cIdx + 1}
                </td>
                <td className="py-2 px-3">
                  <input
                    type="text"
                    disabled={disabled}
                    value={cRow.village}
                    onChange={(e) =>
                      handleCustomVillageChange(cRow.id, { village: e.target.value })
                    }
                    placeholder="Enter new village name..."
                    className="w-full px-2 py-1 border border-slate-200 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </td>
                <td className="py-2 px-3">
                  <input
                    type="text"
                    disabled={disabled}
                    value={cRow.gramPanchayat}
                    onChange={(e) =>
                      handleCustomVillageChange(cRow.id, {
                        gramPanchayat: e.target.value,
                      })
                    }
                    placeholder="GP (optional)"
                    className="w-full px-2 py-1 border border-slate-200 rounded text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </td>
                <td className="py-2 px-3">
                  <input
                    type="text"
                    disabled={disabled}
                    value={cRow.cluster}
                    onChange={(e) =>
                      handleCustomVillageChange(cRow.id, { cluster: e.target.value })
                    }
                    placeholder="Cluster / Block"
                    className="w-full px-2 py-1 border border-slate-200 rounded text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </td>
                <td className="py-2 px-3">
                  <input
                    type="text"
                    disabled={disabled}
                    value={cRow.tehsil}
                    onChange={(e) =>
                      handleCustomVillageChange(cRow.id, { tehsil: e.target.value })
                    }
                    placeholder="Tehsil"
                    className="w-full px-2 py-1 border border-slate-200 rounded text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </td>
                <td className="py-2 px-3 text-right">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveCustomRow(cRow.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                    title="Remove village row"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}

            {filteredBaseRows.length === 0 && customRows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 px-4 text-center text-[11px] text-slate-500">
                  No villages match the current filter. Click &quot;Add Row&quot; to add a new village directly.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Summary */}
      <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span className="truncate">
          {selectedVillages.length > 0
            ? `Selected Villages (${selectedVillages.length}): ${selectedVillages.slice(0, 6).join(', ')}${selectedVillages.length > 6 ? ` +${selectedVillages.length - 6} more` : ''}`
            : emptyScopeHint}
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. TABULAR ORGANIZATION & PROJECT SELECTION TABLES (Checkbox Selection)
 * ============================================================================ */

interface OrgSelectionTableProps {
  organizations: Array<{
    id: string;
    name: string;
    code: string;
    stateName?: string;
    districtName?: string;
  }>;
  selectedOrgIds: string[];
  onToggleOrg: (orgId: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  allowUnrestrictedAll?: boolean;
  disabled?: boolean;
}

export function OrganizationSelectionTable({
  organizations,
  selectedOrgIds,
  onToggleOrg,
  onSelectAll,
  onClearAll,
  allowUnrestrictedAll = false,
  disabled = false,
}: OrgSelectionTableProps) {
  const allSelected =
    organizations.length > 0 && selectedOrgIds.length === organizations.length;

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <h4 className="text-xs font-bold text-slate-900">Organization Assignment</h4>
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            ·{' '}
            {selectedOrgIds.length > 0
              ? `${selectedOrgIds.length} selected`
              : allowUnrestrictedAll
                ? 'All Organizations'
                : `${organizations.length} available`}
          </span>
        </div>
        {organizations.length > 1 && (
          <div className="flex items-center gap-2 text-[11px]">
            <button
              type="button"
              disabled={disabled}
              onClick={allSelected ? onClearAll : onSelectAll}
              className="font-semibold text-indigo-600 hover:underline whitespace-nowrap"
            >
              {allSelected ? 'Clear' : 'Select All'}
            </button>
          </div>
        )}
      </div>

      <div className="overflow-x-auto max-h-48 overflow-y-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 bg-slate-50/90 border-b border-slate-200 text-[11px] text-slate-600">
            <tr>
              <th className="py-1.5 px-3 text-center w-12">
                <input
                  type="checkbox"
                  disabled={disabled || organizations.length === 0}
                  checked={allSelected}
                  onChange={allSelected ? onClearAll : onSelectAll}
                  aria-label="Select all organizations"
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
              </th>
              <th className="py-1.5 px-2.5 font-semibold text-center w-10">#</th>
              <th className="py-1.5 px-3 font-semibold">Organization Name</th>
              <th className="py-1.5 px-3 font-semibold w-28">Code</th>
              <th className="py-1.5 px-3 font-semibold">Location</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {organizations.map((org, idx) => {
              const checked = selectedOrgIds.includes(org.id);
              const locationText = [org.districtName, org.stateName]
                .filter(Boolean)
                .join(', ');
              return (
                <tr
                  key={org.id}
                  onClick={() => !disabled && onToggleOrg(org.id)}
                  className={`cursor-pointer transition-colors ${
                    checked ? 'bg-indigo-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <td
                    className="py-1.5 px-3 text-center align-middle"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={checked}
                      onChange={() => onToggleOrg(org.id)}
                      aria-label={`Select organization ${org.name}`}
                      className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </td>
                  <td className="py-1.5 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-3 font-semibold text-slate-900">{org.name}</td>
                  <td className="py-1.5 px-3 font-mono text-[11px] text-slate-600">
                    {org.code || '—'}
                  </td>
                  <td className="py-1.5 px-3 text-[11px] text-slate-500">
                    {locationText || '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface ProjectSelectionTableProps {
  projects: Array<{
    id: string;
    name: string;
    code?: string;
    organizationId?: string | null;
    organizationName?: string | null;
    stateName?: string;
    districtName?: string;
  }>;
  selectedProjectIds: string[];
  orgNameMap: Map<string, string>;
  locationCountByProject: Map<string, number>;
  onToggleProject: (projectId: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  disabled?: boolean;
}

export function ProjectSelectionTable({
  projects,
  selectedProjectIds,
  orgNameMap,
  locationCountByProject,
  onToggleProject,
  onSelectAll,
  onClearAll,
  disabled = false,
}: ProjectSelectionTableProps) {
  const allSelected =
    projects.length > 0 && selectedProjectIds.length === projects.length;

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FolderKanban className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <h4 className="text-xs font-bold text-slate-900">Project Assignment</h4>
          <span className="text-[11px] text-slate-500 font-mono tabular-nums">
            · {selectedProjectIds.length} selected · synced with Project Team
          </span>
        </div>
        {projects.length > 1 && (
          <button
            type="button"
            disabled={disabled}
            onClick={allSelected ? onClearAll : onSelectAll}
            className="text-[11px] font-semibold text-emerald-700 hover:underline whitespace-nowrap"
          >
            {allSelected ? 'Clear' : 'Select All'}
          </button>
        )}
      </div>

      <div className="overflow-x-auto max-h-48 overflow-y-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 bg-slate-50/90 border-b border-slate-200 text-[11px] text-slate-600">
            <tr>
              <th className="py-1.5 px-3 text-center w-12">
                <input
                  type="checkbox"
                  disabled={disabled || projects.length === 0}
                  checked={allSelected}
                  onChange={allSelected ? onClearAll : onSelectAll}
                  aria-label="Select all projects"
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
              </th>
              <th className="py-1.5 px-2.5 font-semibold text-center w-10">#</th>
              <th className="py-1.5 px-3 font-semibold">Project Name</th>
              <th className="py-1.5 px-3 font-semibold">Organization</th>
              <th className="py-1.5 px-3 font-semibold text-right w-24">Locations</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {projects.map((p, idx) => {
              const checked = selectedProjectIds.includes(p.id);
              const orgLabel =
                (p.organizationId && orgNameMap.get(p.organizationId)) ||
                p.organizationName ||
                '—';
              const locCount = locationCountByProject.get(p.id) || 0;
              return (
                <tr
                  key={p.id}
                  onClick={() => !disabled && onToggleProject(p.id)}
                  className={`cursor-pointer transition-colors ${
                    checked ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <td
                    className="py-1.5 px-3 text-center align-middle"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={checked}
                      onChange={() => onToggleProject(p.id)}
                      aria-label={`Select project ${p.name}`}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                    />
                  </td>
                  <td className="py-1.5 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-3 font-semibold text-slate-900">
                    {p.name}
                    {p.code ? (
                      <span className="ml-1.5 text-[11px] font-mono font-normal text-slate-500">
                        ({p.code})
                      </span>
                    ) : null}
                  </td>
                  <td className="py-1.5 px-3 text-[11px] text-slate-600">{orgLabel}</td>
                  <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[11px] text-slate-600">
                    {locCount}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. MULTI-ORGANIZATION / MULTI-PROJECT SCOPED ROLE ASSIGNMENT MATRIX
 *    Assign the same or different role per Organization or Project
 * ============================================================================ */

export interface ScopedRoleAssignmentsTableProps {
  organizations: Array<{
    id: string;
    name: string;
    code?: string;
  }>;
  projects: Array<{
    id: string;
    name: string;
    code?: string;
    organizationId?: string | null;
    organizationName?: string | null;
  }>;
  assignableRoles: SecurityRole[];
  rows: ScopedRoleAssignment[];
  onChangeRows: (next: ScopedRoleAssignment[]) => void;
  defaultRole: SecurityRole;
  defaultAccessMode?: AccessMode;
  selectedOrgIds?: string[];
  selectedProjectIds?: string[];
  allowAllOrganizations?: boolean;
  lockedOrgId?: string | null;
  compact?: boolean;
  disabled?: boolean;
}

export function ScopedRoleAssignmentsTable({
  organizations,
  projects,
  assignableRoles,
  rows,
  onChangeRows,
  defaultRole,
  defaultAccessMode = 'edit',
  selectedOrgIds = [],
  selectedProjectIds = [],
  allowAllOrganizations = true,
  lockedOrgId = null,
  compact = false,
  disabled = false,
}: ScopedRoleAssignmentsTableProps) {
  const orgNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of organizations) m.set(o.id, o.name);
    return m;
  }, [organizations]);

  const projectById = useMemo(() => {
    const m = new Map<string, (typeof projects)[number]>();
    for (const p of projects) m.set(p.id, p);
    return m;
  }, [projects]);

  const duplicateRowIds = useMemo(() => {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const row of rows) {
      if (!row.organizationId && !row.projectId) continue;
      const key = `${row.organizationId}::${row.projectId}`;
      if (seen.has(key)) {
        dupes.add(row.id);
      } else {
        seen.add(key);
      }
    }
    return dupes;
  }, [rows]);

  const safeDefaultRole: SecurityRole = assignableRoles.includes(defaultRole)
    ? defaultRole
    : assignableRoles[0] || 'field_worker';

  const handleAddRow = () => {
    if (disabled || rows.length >= 30) return;
    const base = createEmptyScopedRoleAssignment(
      safeDefaultRole,
      defaultAccessMode,
      rows.length
    );
    if (lockedOrgId) {
      base.organizationId = lockedOrgId;
      base.organizationName = orgNameById.get(lockedOrgId) || '';
    } else if (organizations.length === 1 && !allowAllOrganizations) {
      base.organizationId = organizations[0].id;
      base.organizationName = organizations[0].name;
    }
    onChangeRows([...rows, base]);
  };

  const handleAutoFillFromSelected = () => {
    if (disabled) return;
    const existingKeys = new Set(
      rows
        .filter((r) => r.organizationId || r.projectId)
        .map((r) => `${r.organizationId}::${r.projectId}`)
    );
    const additions: ScopedRoleAssignment[] = [];
    const orgsCoveredByProjects = new Set<string>();

    for (const pid of selectedProjectIds) {
      const proj = projectById.get(pid);
      if (!proj) continue;
      const orgId = lockedOrgId || proj.organizationId || '';
      if (orgId) orgsCoveredByProjects.add(orgId);
      const key = `${orgId}::${proj.id}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      additions.push({
        id: `scope_proj_${proj.id}_${Date.now()}_${additions.length}`,
        organizationId: orgId,
        organizationName: orgId ? orgNameById.get(orgId) || proj.organizationName || '' : '',
        projectId: proj.id,
        projectName: proj.name,
        role: safeDefaultRole,
        accessMode: safeDefaultRole === 'admin' ? 'edit' : defaultAccessMode,
      });
    }

    for (const oid of selectedOrgIds) {
      if (orgsCoveredByProjects.has(oid)) continue;
      const key = `${oid}::`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      additions.push({
        id: `scope_org_${oid}_${Date.now()}_${additions.length}`,
        organizationId: oid,
        organizationName: orgNameById.get(oid) || '',
        projectId: '',
        projectName: '',
        role: safeDefaultRole,
        accessMode: safeDefaultRole === 'admin' ? 'edit' : defaultAccessMode,
      });
    }

    if (additions.length > 0) {
      onChangeRows([...rows, ...additions].slice(0, 30));
    }
  };

  const handleUpdateRow = (id: string, patch: Partial<ScopedRoleAssignment>) => {
    onChangeRows(
      rows.map((row) => {
        if (row.id !== id) return row;
        const next: ScopedRoleAssignment = { ...row, ...patch };
        if (next.role === 'admin') {
          next.accessMode = 'edit';
        }
        return next;
      })
    );
  };

  const generateDeleteMathCaptcha = () => {
    const ops: Array<'+' | '-' | '×'> = ['+', '-', '×'];
    const op = ops[Math.floor(Math.random() * ops.length)];
    if (op === '+') {
      const a = Math.floor(Math.random() * 18) + 4;
      const b = Math.floor(Math.random() * 15) + 3;
      return { expression: `${a} + ${b}`, answer: a + b };
    }
    if (op === '-') {
      const a = Math.floor(Math.random() * 18) + 12;
      const b = Math.floor(Math.random() * 10) + 2;
      return { expression: `${a} - ${b}`, answer: a - b };
    }
    const a = Math.floor(Math.random() * 8) + 2;
    const b = Math.floor(Math.random() * 8) + 2;
    return { expression: `${a} × ${b}`, answer: a * b };
  };

  const [deleteTargetRow, setDeleteTargetRow] = useState<ScopedRoleAssignment | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState<{ expression: string; answer: number }>(
    () => generateDeleteMathCaptcha()
  );
  const [deleteCaptchaInput, setDeleteCaptchaInput] = useState('');
  const [deleteCaptchaError, setDeleteCaptchaError] = useState<string | null>(null);

  const requestDeleteRow = (row: ScopedRoleAssignment) => {
    if (disabled) return;
    setDeleteTargetRow(row);
    setDeleteCaptcha(generateDeleteMathCaptcha());
    setDeleteCaptchaInput('');
    setDeleteCaptchaError(null);
  };

  const handleConfirmDeleteRow = () => {
    if (!deleteTargetRow) return;
    const trimmed = deleteCaptchaInput.trim();
    const parsed = Number.parseInt(trimmed, 10);
    if (!trimmed || Number.isNaN(parsed) || parsed !== deleteCaptcha.answer) {
      setDeleteCaptchaError(
        'Incorrect Math CAPTCHA answer. Please solve the new question to confirm delete.'
      );
      setDeleteCaptcha(generateDeleteMathCaptcha());
      setDeleteCaptchaInput('');
      return;
    }
    onChangeRows(rows.filter((r) => r.id !== deleteTargetRow.id));
    setDeleteTargetRow(null);
    setDeleteCaptchaInput('');
    setDeleteCaptchaError(null);
  };

  const canAutoFill = selectedProjectIds.length > 0 || selectedOrgIds.length > 0;

  return (
    <div className="rounded-lg border border-indigo-200 bg-white overflow-hidden">
      <div className="px-3.5 py-2.5 bg-indigo-50/60 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <GitBranch className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
            <h4 className="text-xs font-bold text-slate-900">
              Organization &amp; Project Wise Roles
            </h4>
            <span className="text-[11px] text-indigo-700 font-mono tabular-nums font-semibold">
              · {rows.length > 0 ? `${rows.length} scope rule(s)` : 'Optional multi-scope override'}
            </span>
          </div>
          {!compact && (
            <p className="text-[11px] text-slate-600 mt-0.5">
              Assign the <strong>same role or different roles</strong> to this user across different Organizations or Projects (e.g., Project Manager in Project A and Field Worker / Team Member in Project B).
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {canAutoFill && (
            <button
              type="button"
              disabled={disabled || rows.length >= 30}
              onClick={handleAutoFillFromSelected}
              className="px-2.5 py-1.5 rounded-md bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-700 disabled:opacity-50 text-[11px] font-semibold transition whitespace-nowrap"
              title="Populate rows for each checked Organization / Project above"
            >
              Load Selected ({selectedProjectIds.length > 0 ? selectedProjectIds.length : selectedOrgIds.length})
            </button>
          )}
          <button
            type="button"
            disabled={disabled || assignableRoles.length === 0 || rows.length >= 30}
            onClick={handleAddRow}
            className="px-2.5 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Org / Project Role
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="px-3.5 py-3 text-[11px] text-slate-500 bg-white">
          Default role (<strong className="text-slate-700">{ROLE_HIERARCHY[safeDefaultRole].shortLabel}</strong>) applies to all assigned Organizations &amp; Projects. Click <strong>Add Org / Project Role</strong> to set a specific role (same or different) for individual Organizations or Projects.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] text-slate-600">
                <th className="py-2 px-2.5 font-semibold text-center w-9">#</th>
                <th className="py-2 px-3 font-semibold min-w-[175px]">Organization</th>
                <th className="py-2 px-3 font-semibold min-w-[195px]">Project</th>
                <th className="py-2 px-3 font-semibold min-w-[170px]">Role for This Scope</th>
                <th className="py-2 px-3 font-semibold min-w-[125px]">Access Mode</th>
                <th className="py-2 px-3 font-semibold text-right w-16">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, idx) => {
                const filteredProjects = row.organizationId
                  ? projects.filter(
                      (p) => !p.organizationId || p.organizationId === row.organizationId
                    )
                  : projects;
                const isDuplicate = duplicateRowIds.has(row.id);
                const isIncomplete = !row.organizationId && !row.projectId;
                return (
                  <tr
                    key={row.id}
                    className={
                      isDuplicate
                        ? 'bg-amber-50/70'
                        : isIncomplete
                          ? 'bg-slate-50/60'
                          : 'hover:bg-slate-50/60'
                    }
                  >
                    <td className="py-2 px-2.5 text-center font-mono tabular-nums text-[11px] text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3">
                      <select
                        disabled={disabled || Boolean(lockedOrgId)}
                        value={row.organizationId}
                        onChange={(e) => {
                          const nextOrgId = e.target.value;
                          const nextOrgName = nextOrgId ? orgNameById.get(nextOrgId) || '' : '';
                          const currentProj = row.projectId ? projectById.get(row.projectId) : null;
                          const keepProject =
                            currentProj &&
                            (!nextOrgId ||
                              !currentProj.organizationId ||
                              currentProj.organizationId === nextOrgId);
                          handleUpdateRow(row.id, {
                            organizationId: nextOrgId,
                            organizationName: nextOrgName,
                            projectId: keepProject ? row.projectId : '',
                            projectName: keepProject ? row.projectName : '',
                          });
                        }}
                        aria-label={`Row ${idx + 1} Organization`}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                      >
                        {allowAllOrganizations && !lockedOrgId && (
                          <option value="">Select Organization...</option>
                        )}
                        {organizations.map((org) => (
                          <option key={org.id} value={org.id}>
                            {org.name}
                            {org.code ? ` (${org.code})` : ''}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <select
                        disabled={disabled}
                        value={row.projectId}
                        onChange={(e) => {
                          const nextProjId = e.target.value;
                          const proj = nextProjId ? projectById.get(nextProjId) : null;
                          const inferredOrgId =
                            proj?.organizationId && !row.organizationId
                              ? proj.organizationId
                              : row.organizationId;
                          const inferredOrgName = inferredOrgId
                            ? orgNameById.get(inferredOrgId) || proj?.organizationName || ''
                            : '';
                          handleUpdateRow(row.id, {
                            organizationId: inferredOrgId,
                            organizationName: inferredOrgName,
                            projectId: nextProjId,
                            projectName: proj?.name || '',
                          });
                        }}
                        aria-label={`Row ${idx + 1} Project`}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        <option value="">
                          {row.organizationId
                            ? 'All Projects in Organization'
                            : 'Select Project (optional)'}
                        </option>
                        {filteredProjects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                            {p.code ? ` (${p.code})` : ''}
                          </option>
                        ))}
                      </select>
                      {isDuplicate && (
                        <div className="text-[10px] font-semibold text-amber-700 mt-0.5">
                          Duplicate Organization/Project row
                        </div>
                      )}
                      {isIncomplete && (
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Select an Organization or Project to activate this row
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <select
                        disabled={disabled}
                        value={row.role}
                        onChange={(e) =>
                          handleUpdateRow(row.id, {
                            role: e.target.value as SecurityRole,
                          })
                        }
                        aria-label={`Row ${idx + 1} Role`}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-[11px] font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      >
                        {assignableRoles.map((roleKey) => (
                          <option key={roleKey} value={roleKey}>
                            {ROLE_HIERARCHY[roleKey].shortLabel}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <select
                        disabled={disabled || row.role === 'admin'}
                        value={row.role === 'admin' ? 'edit' : row.accessMode}
                        onChange={(e) =>
                          handleUpdateRow(row.id, {
                            accessMode: e.target.value as AccessMode,
                          })
                        }
                        aria-label={`Row ${idx + 1} Access Mode`}
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                      >
                        <option value="edit">Data Edit</option>
                        <option value="view_only">View Only</option>
                      </select>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => requestDeleteRow(row)}
                        className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                        title="Delete scope role row (Math CAPTCHA required)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Math CAPTCHA Verification Modal for Deleting a Scope Role Row */}
      {deleteTargetRow && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setDeleteTargetRow(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scoped-role-delete-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4 text-left"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4
                  id="scoped-role-delete-title"
                  className="text-sm font-bold text-slate-900"
                >
                  Confirm Delete Scope Role
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Are you sure you want to delete the{' '}
                  <strong className="text-slate-900">
                    {ROLE_HIERARCHY[deleteTargetRow.role]?.shortLabel || deleteTargetRow.role}
                  </strong>{' '}
                  role rule for{' '}
                  <strong className="text-slate-900">
                    {(deleteTargetRow.organizationId &&
                      orgNameById.get(deleteTargetRow.organizationId)) ||
                      deleteTargetRow.organizationName ||
                      'Unselected Organization'}
                    {deleteTargetRow.projectId
                      ? ` / ${
                          projectById.get(deleteTargetRow.projectId)?.name ||
                          deleteTargetRow.projectName ||
                          deleteTargetRow.projectId
                        }`
                      : deleteTargetRow.organizationId
                        ? ' (All Projects)'
                        : ''}
                  </strong>
                  ?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetRow(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="scoped-role-delete-captcha-input"
                  className="text-xs font-semibold text-slate-700"
                >
                  Solve Math CAPTCHA to unlock Delete
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteCaptcha(generateDeleteMathCaptcha());
                    setDeleteCaptchaInput('');
                    setDeleteCaptchaError(null);
                  }}
                  className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded inline-flex items-center gap-1 transition"
                  title="Generate a new math question"
                >
                  <RefreshCw className="w-3 h-3" />
                  New Question
                </button>
              </div>

              <div className="flex items-center gap-3">
                <div className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-sm font-bold text-slate-900 tracking-wider select-none whitespace-nowrap">
                  {deleteCaptcha.expression} = ?
                </div>
                <input
                  id="scoped-role-delete-captcha-input"
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={deleteCaptchaInput}
                  onChange={(e) => {
                    setDeleteCaptchaInput(e.target.value);
                    if (deleteCaptchaError) setDeleteCaptchaError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleConfirmDeleteRow();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setDeleteTargetRow(null);
                    }
                  }}
                  placeholder="Enter answer"
                  className="flex-1 min-w-0 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              {deleteCaptchaError && (
                <div className="flex items-start gap-1.5 text-[11px] font-medium text-rose-700">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{deleteCaptchaError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTargetRow(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  deleteCaptchaInput.trim() === '' ||
                  Number.parseInt(deleteCaptchaInput.trim(), 10) !== deleteCaptcha.answer
                }
                onClick={handleConfirmDeleteRow}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Role Rule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

