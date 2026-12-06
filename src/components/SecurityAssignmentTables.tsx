/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Building2,
  FolderKanban,
  GitBranch,
  MapPin,
  Plus,
  Search,
  Shield,
  Trash2,
} from 'lucide-react';
import { ROLE_HIERARCHY, type SecurityRole } from '../lib/roles';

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
