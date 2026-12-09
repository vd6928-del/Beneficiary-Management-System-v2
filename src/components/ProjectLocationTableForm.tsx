/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Copy,
  CopyPlus,
  Database,
  Plus,
  Trash2,
} from 'lucide-react';
import type { LocationDirectoryEntry } from '../types';
import { dedupeInEntryOrder, sortByEntryOrder } from '../lib/geoHierarchy';

export interface ProjectLocationDraftRow {
  rowId: string;
  stateName: string;
  districtName: string;
  tehsil: string;
  block: string;
  cluster: string;
  gramPanchayat: string;
  village: string;
}

export type ProjectLocationRowStatus =
  | 'blank'
  | 'incomplete'
  | 'duplicate_in_form'
  | 'duplicate_in_project'
  | 'ready';

export interface ProjectLocationRowDiagnostic {
  status: ProjectLocationRowStatus;
  message?: string;
  duplicateOfRow?: number;
}

let draftRowCounter = 0;

export function createEmptyProjectLocationRow(
  seed?: Partial<Omit<ProjectLocationDraftRow, 'rowId'>>
): ProjectLocationDraftRow {
  draftRowCounter += 1;
  return {
    rowId: `proj-loc-${Date.now()}-${draftRowCounter}`,
    stateName: seed?.stateName ?? '',
    districtName: seed?.districtName ?? '',
    tehsil: seed?.tehsil ?? '',
    block: seed?.block ?? '',
    cluster: seed?.cluster ?? '',
    gramPanchayat: seed?.gramPanchayat ?? '',
    village: seed?.village ?? '',
  };
}

export function createInitialProjectLocationRows(
  count = 3,
  seed?: Partial<Omit<ProjectLocationDraftRow, 'rowId'>>
): ProjectLocationDraftRow[] {
  return Array.from({ length: Math.max(1, count) }, () =>
    createEmptyProjectLocationRow({
      stateName: seed?.stateName ?? '',
      districtName: seed?.districtName ?? '',
      tehsil: seed?.tehsil ?? '',
      block: seed?.block ?? '',
      cluster: seed?.cluster ?? '',
      gramPanchayat: '',
      village: '',
    })
  );
}

function norm(value: string): string {
  return value.trim().toLowerCase();
}

function uniqueInEntryOrder(values: string[]): string[] {
  return dedupeInEntryOrder(values);
}

export function isProjectLocationRowBlank(row: ProjectLocationDraftRow): boolean {
  return (
    !row.tehsil.trim() &&
    !row.block.trim() &&
    !row.cluster.trim() &&
    !row.gramPanchayat.trim() &&
    !row.village.trim()
  );
}

/**
 * Evaluates every draft row for completeness and strict duplicate-village validation
 * (both across rows inside the same form AND against villages already assigned to the project).
 */
export function evaluateProjectLocationRows(
  rows: ProjectLocationDraftRow[],
  existingProjectVillages: string[]
): {
  diagnostics: Record<string, ProjectLocationRowDiagnostic>;
  readyRows: ProjectLocationDraftRow[];
  duplicateInFormCount: number;
  duplicateInProjectCount: number;
  incompleteCount: number;
  hasErrors: boolean;
} {
  const existingSet = new Set(
    existingProjectVillages.map((v) => norm(v)).filter(Boolean)
  );
  const firstRowByVillage = new Map<string, number>();
  const diagnostics: Record<string, ProjectLocationRowDiagnostic> = {};
  const readyRows: ProjectLocationDraftRow[] = [];
  let duplicateInFormCount = 0;
  let duplicateInProjectCount = 0;
  let incompleteCount = 0;

  rows.forEach((row, index) => {
    const villageKey = norm(row.village);

    if (!villageKey) {
      diagnostics[row.rowId] = { status: 'blank' };
      return;
    }

    if (
      !row.tehsil.trim() ||
      !row.block.trim() ||
      !row.cluster.trim() ||
      !row.gramPanchayat.trim()
    ) {
      incompleteCount += 1;
      diagnostics[row.rowId] = {
        status: 'incomplete',
        message: 'Tehsil, Block, Cluster, and Gram Panchayat are all mandatory for this village.',
      };
      return;
    }

    if (existingSet.has(villageKey)) {
      duplicateInProjectCount += 1;
      diagnostics[row.rowId] = {
        status: 'duplicate_in_project',
        message: `"${row.village.trim()}" is already assigned to this project.`,
      };
      return;
    }

    const firstIdx = firstRowByVillage.get(villageKey);
    if (firstIdx !== undefined) {
      duplicateInFormCount += 1;
      diagnostics[row.rowId] = {
        status: 'duplicate_in_form',
        duplicateOfRow: firstIdx + 1,
        message: `Duplicate village — already entered in Row #${firstIdx + 1}.`,
      };
      return;
    }

    firstRowByVillage.set(villageKey, index);
    diagnostics[row.rowId] = { status: 'ready' };
    readyRows.push(row);
  });

  return {
    diagnostics,
    readyRows,
    duplicateInFormCount,
    duplicateInProjectCount,
    incompleteCount,
    hasErrors:
      duplicateInFormCount > 0 ||
      duplicateInProjectCount > 0 ||
      incompleteCount > 0,
  };
}

interface ProjectLocationTableFormProps {
  locationDirectory: LocationDirectoryEntry[];
  rows: ProjectLocationDraftRow[];
  onChangeRows: React.Dispatch<React.SetStateAction<ProjectLocationDraftRow[]>>;
  existingProjectVillages: string[];
  projectState?: string;
  projectDistrict?: string;
  isEditingSingle?: boolean;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}

export default function ProjectLocationTableForm({
  locationDirectory,
  rows,
  onChangeRows,
  existingProjectVillages,
  projectState,
  projectDistrict,
  isEditingSingle = false,
  title = 'Assign Villages from Location Directory',
  subtitle = 'Select Tehsil, Block, Cluster, Gram Panchayat, and Village from the Location Directory. Add multiple rows to save several villages at once; duplicate villages are automatically blocked.',
  compact = false,
}: ProjectLocationTableFormProps) {
  const [scopeToProjectGeo, setScopeToProjectGeo] = useState(true);

  // Preserve exact chronological entry order of Location Directory records
  const orderedDirectory = useMemo(
    () => sortByEntryOrder(locationDirectory),
    [locationDirectory]
  );

  // Filter Location Directory by project's state/district when matching entries exist
  const matchingProjectGeoEntries = useMemo(() => {
    const st = norm(projectState || '');
    const dist = norm(projectDistrict || '');
    if (!st && !dist) return orderedDirectory;
    return orderedDirectory.filter(
      (entry) =>
        (!st || norm(entry.stateName) === st) &&
        (!dist || norm(entry.districtName) === dist)
    );
  }, [orderedDirectory, projectState, projectDistrict]);

  const activeDirectory = useMemo(() => {
    if (scopeToProjectGeo && matchingProjectGeoEntries.length > 0) {
      return matchingProjectGeoEntries;
    }
    return orderedDirectory;
  }, [scopeToProjectGeo, matchingProjectGeoEntries, orderedDirectory]);

  const existingVillageSet = useMemo(
    () => new Set(existingProjectVillages.map((v) => norm(v)).filter(Boolean)),
    [existingProjectVillages]
  );

  // Map each selected village (normalized) -> row number(s) in this form for instant duplicate blocking
  const villageRowIndexMap = useMemo(() => {
    const map = new Map<string, { rowId: string; rowNum: number }[]>();
    rows.forEach((row, idx) => {
      const key = norm(row.village);
      if (!key) return;
      const list = map.get(key) || [];
      list.push({ rowId: row.rowId, rowNum: idx + 1 });
      map.set(key, list);
    });
    return map;
  }, [rows]);

  const evaluation = useMemo(
    () => evaluateProjectLocationRows(rows, existingProjectVillages),
    [rows, existingProjectVillages]
  );

  const updateRowField = (
    rowId: string,
    field: keyof Omit<ProjectLocationDraftRow, 'rowId'>,
    value: string
  ) => {
    onChangeRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        const next: ProjectLocationDraftRow = { ...row, [field]: value };

        // Cascade clearing / auto-filling strictly from Location Directory entries
        if (field === 'tehsil') {
          const matched = activeDirectory.filter(
            (e) => !value || norm(e.tehsilName) === norm(value)
          );
          if (
            next.block &&
            !matched.some((e) => norm(e.blockName) === norm(next.block))
          ) {
            next.block = '';
            next.cluster = '';
            next.gramPanchayat = '';
            next.village = '';
          }
          if (
            next.cluster &&
            !matched.some(
              (e) =>
                (!next.block || norm(e.blockName) === norm(next.block)) &&
                norm(e.clusterName) === norm(next.cluster)
            )
          ) {
            next.cluster = '';
            next.gramPanchayat = '';
            next.village = '';
          }
          if (
            next.village &&
            !matched.some(
              (e) =>
                (!next.block || norm(e.blockName) === norm(next.block)) &&
                (!next.cluster || norm(e.clusterName) === norm(next.cluster)) &&
                norm(e.villageName) === norm(next.village)
            )
          ) {
            next.gramPanchayat = '';
            next.village = '';
          }
        } else if (field === 'block') {
          const matched = activeDirectory.filter(
            (e) =>
              (!next.tehsil || norm(e.tehsilName) === norm(next.tehsil)) &&
              (!value || norm(e.blockName) === norm(value))
          );
          // Auto-fill Tehsil if blank and unambiguous
          if (value && !next.tehsil) {
            const tehsils = uniqueInEntryOrder(matched.map((e) => e.tehsilName));
            if (tehsils.length === 1) next.tehsil = tehsils[0];
          }
          if (
            next.cluster &&
            !matched.some((e) => norm(e.clusterName) === norm(next.cluster))
          ) {
            next.cluster = '';
            next.gramPanchayat = '';
            next.village = '';
          }
          if (
            next.village &&
            !matched.some(
              (e) =>
                (!next.cluster || norm(e.clusterName) === norm(next.cluster)) &&
                norm(e.villageName) === norm(next.village)
            )
          ) {
            next.gramPanchayat = '';
            next.village = '';
          }
        } else if (field === 'cluster') {
          const matched = activeDirectory.filter(
            (e) =>
              (!next.tehsil || norm(e.tehsilName) === norm(next.tehsil)) &&
              (!next.block || norm(e.blockName) === norm(next.block)) &&
              (!value || norm(e.clusterName) === norm(value))
          );
          if (value) {
            if (!next.tehsil) {
              const tehsils = uniqueInEntryOrder(matched.map((e) => e.tehsilName));
              if (tehsils.length === 1) next.tehsil = tehsils[0];
            }
            if (!next.block) {
              const blocks = uniqueInEntryOrder(matched.map((e) => e.blockName));
              if (blocks.length === 1) next.block = blocks[0];
            }
          }
          if (
            next.gramPanchayat &&
            !matched.some(
              (e) => norm(e.gramPanchayat) === norm(next.gramPanchayat)
            )
          ) {
            next.gramPanchayat = '';
          }
          if (
            next.village &&
            !matched.some((e) => norm(e.villageName) === norm(next.village))
          ) {
            next.village = '';
          }
        } else if (field === 'gramPanchayat') {
          const matched = activeDirectory.filter(
            (e) =>
              (!next.tehsil || norm(e.tehsilName) === norm(next.tehsil)) &&
              (!next.block || norm(e.blockName) === norm(next.block)) &&
              (!next.cluster || norm(e.clusterName) === norm(next.cluster)) &&
              (!value || norm(e.gramPanchayat) === norm(value))
          );
          if (value) {
            if (!next.tehsil) {
              const tehsils = uniqueInEntryOrder(matched.map((e) => e.tehsilName));
              if (tehsils.length === 1) next.tehsil = tehsils[0];
            }
            if (!next.block) {
              const blocks = uniqueInEntryOrder(matched.map((e) => e.blockName));
              if (blocks.length === 1) next.block = blocks[0];
            }
            if (!next.cluster) {
              const clusters = uniqueInEntryOrder(matched.map((e) => e.clusterName));
              if (clusters.length === 1) next.cluster = clusters[0];
            }
          }
          if (
            next.village &&
            !matched.some((e) => norm(e.villageName) === norm(next.village))
          ) {
            next.village = '';
          }
        } else if (field === 'village') {
          // Picking a village auto-fills its full hierarchy from Location Directory
          if (value) {
            const exact =
              activeDirectory.find(
                (e) =>
                  norm(e.villageName) === norm(value) &&
                  (!next.tehsil || norm(e.tehsilName) === norm(next.tehsil)) &&
                  (!next.block || norm(e.blockName) === norm(next.block)) &&
                  (!next.cluster || norm(e.clusterName) === norm(next.cluster)) &&
                  (!next.gramPanchayat ||
                    norm(e.gramPanchayat) === norm(next.gramPanchayat))
              ) ||
              activeDirectory.find((e) => norm(e.villageName) === norm(value)) ||
              locationDirectory.find((e) => norm(e.villageName) === norm(value));

            if (exact) {
              next.stateName = exact.stateName || next.stateName;
              next.districtName = exact.districtName || next.districtName;
              next.tehsil = exact.tehsilName;
              next.block = exact.blockName;
              next.cluster = exact.clusterName;
              next.gramPanchayat = exact.gramPanchayat || '';
              next.village = exact.villageName;
            }
          }
        }

        return next;
      })
    );
  };

  const handleAddRows = (count: number) => {
    onChangeRows((prev) => {
      const last = prev[prev.length - 1];
      const added = Array.from({ length: count }, () =>
        createEmptyProjectLocationRow({
          stateName: last?.stateName || projectState || '',
          districtName: last?.districtName || projectDistrict || '',
          tehsil: last?.tehsil || '',
          block: last?.block || '',
          cluster: last?.cluster || '',
          gramPanchayat: last?.gramPanchayat || '',
          village: '',
        })
      );
      return [...prev, ...added];
    });
  };

  const handleDuplicateRowBelow = (index: number) => {
    onChangeRows((prev) => {
      const source = prev[index];
      if (!source) return prev;
      const copy = createEmptyProjectLocationRow({
        stateName: source.stateName,
        districtName: source.districtName,
        tehsil: source.tehsil,
        block: source.block,
        cluster: source.cluster,
        gramPanchayat: source.gramPanchayat,
        village: '',
      });
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const handleRemoveRow = (rowId: string) => {
    onChangeRows((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((r) => r.rowId !== rowId);
    });
  };

  const handleCopyRow1HierarchyDown = () => {
    onChangeRows((prev) => {
      if (prev.length <= 1) return prev;
      const first = prev[0];
      return prev.map((row, idx) =>
        idx === 0
          ? row
          : {
              ...row,
              stateName: first.stateName,
              districtName: first.districtName,
              tehsil: first.tehsil,
              block: first.block,
              cluster: first.cluster,
              gramPanchayat: first.gramPanchayat,
            }
      );
    });
  };

  // Options for Tehsil column
  const tehsilBaseOptions = useMemo(
    () => uniqueInEntryOrder(activeDirectory.map((e) => e.tehsilName)),
    [activeDirectory]
  );

  const selectClass =
    'w-full min-w-[125px] px-2.5 py-1.5 border border-slate-200 rounded-md text-xs bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

  const hasGeoMismatchFallback =
    scopeToProjectGeo &&
    Boolean(projectState || projectDistrict) &&
    matchingProjectGeoEntries.length === 0 &&
    locationDirectory.length > 0;

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white ${
        compact ? 'p-4' : 'p-5'
      } space-y-3`}
    >
      {/* Header & Row Action Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600 shrink-0" />
            <h4 className="text-sm font-bold text-slate-900">{title}</h4>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
        </div>

        {!isEditingSingle && locationDirectory.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {Boolean(projectState || projectDistrict) &&
              matchingProjectGeoEntries.length > 0 &&
              matchingProjectGeoEntries.length < locationDirectory.length && (
                <button
                  type="button"
                  onClick={() => setScopeToProjectGeo((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap ${
                    scopeToProjectGeo
                      ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {scopeToProjectGeo
                    ? `Filtered: ${projectDistrict || projectState} (${matchingProjectGeoEntries.length})`
                    : `All Directory (${locationDirectory.length})`}
                </button>
              )}

            {rows.length > 1 && (
              <button
                type="button"
                onClick={handleCopyRow1HierarchyDown}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                title="Copy Row #1 Tehsil, Block, Cluster & Gram Panchayat to all rows below"
              >
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                Copy Row 1 Down
              </button>
            )}

            <button
              type="button"
              onClick={() => handleAddRows(1)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Row
            </button>

            <button
              type="button"
              onClick={() => handleAddRows(5)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              +5 Rows
            </button>
          </div>
        )}
      </div>

      {hasGeoMismatchFallback && (
        <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>
            No Location Directory entries match{' '}
            <strong>
              {[projectDistrict, projectState].filter(Boolean).join(', ')}
            </strong>{' '}
            yet — showing all{' '}
            <strong className="tabular-nums">{locationDirectory.length}</strong>{' '}
            Location Directory entries.
          </span>
        </div>
      )}

      {/* Empty Location Directory Guard (No "+ Add Option" allowed here) */}
      {locationDirectory.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-1.5">
          <p className="text-xs font-semibold text-slate-700">
            Location Directory is empty
          </p>
          <p className="text-[11px] text-slate-500">
            Please add Tehsil, Block, Cluster, Gram Panchayat, and Village entries in{' '}
            <strong>Location Directory</strong> first so they can be assigned to projects here.
          </p>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-2.5 px-2.5 w-10 text-center">#</th>
                  <th className="py-2.5 px-2.5">
                    Tehsil <span className="text-rose-500">*</span>
                  </th>
                  <th className="py-2.5 px-2.5">
                    Block <span className="text-rose-500">*</span>
                  </th>
                  <th className="py-2.5 px-2.5">
                    Cluster <span className="text-rose-500">*</span>
                  </th>
                  <th className="py-2.5 px-2.5">
                    Gram Panchayat <span className="text-rose-500">*</span>
                  </th>
                  <th className="py-2.5 px-2.5">
                    Village <span className="text-rose-500">*</span>
                  </th>
                  {!isEditingSingle && (
                    <th className="py-2.5 px-2.5 w-20 text-right">Row</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, idx) => {
                  const diag = evaluation.diagnostics[row.rowId];
                  const isDup =
                    diag?.status === 'duplicate_in_form' ||
                    diag?.status === 'duplicate_in_project';
                  const isIncomplete = diag?.status === 'incomplete';

                  // Cascaded options strictly sourced from activeDirectory
                  const tehsilOptions =
                    row.tehsil &&
                    !tehsilBaseOptions.some((t) => norm(t) === norm(row.tehsil))
                      ? [row.tehsil, ...tehsilBaseOptions]
                      : tehsilBaseOptions;

                  const blockCandidates = activeDirectory.filter(
                    (e) => !row.tehsil || norm(e.tehsilName) === norm(row.tehsil)
                  );
                  const blockOptionsBase = uniqueInEntryOrder(
                    blockCandidates.map((e) => e.blockName)
                  );
                  const blockOptions =
                    row.block &&
                    !blockOptionsBase.some((b) => norm(b) === norm(row.block))
                      ? [row.block, ...blockOptionsBase]
                      : blockOptionsBase;

                  const clusterCandidates = blockCandidates.filter(
                    (e) => !row.block || norm(e.blockName) === norm(row.block)
                  );
                  const clusterOptionsBase = uniqueInEntryOrder(
                    clusterCandidates.map((e) => e.clusterName)
                  );
                  const clusterOptions =
                    row.cluster &&
                    !clusterOptionsBase.some((c) => norm(c) === norm(row.cluster))
                      ? [row.cluster, ...clusterOptionsBase]
                      : clusterOptionsBase;

                  const gpCandidates = clusterCandidates.filter(
                    (e) =>
                      !row.cluster || norm(e.clusterName) === norm(row.cluster)
                  );
                  const gpOptionsBase = uniqueInEntryOrder(
                    gpCandidates.map((e) => e.gramPanchayat)
                  );
                  const gpOptions =
                    row.gramPanchayat &&
                    !gpOptionsBase.some(
                      (g) => norm(g) === norm(row.gramPanchayat)
                    )
                      ? [row.gramPanchayat, ...gpOptionsBase]
                      : gpOptionsBase;

                  const villageCandidates = gpCandidates.filter(
                    (e) =>
                      !row.gramPanchayat ||
                      norm(e.gramPanchayat) === norm(row.gramPanchayat)
                  );
                  const villageOptionsBase = uniqueInEntryOrder(
                    villageCandidates.map((e) => e.villageName)
                  );
                  const villageOptions =
                    row.village &&
                    !villageOptionsBase.some(
                      (v) => norm(v) === norm(row.village)
                    )
                      ? [row.village, ...villageOptionsBase]
                      : villageOptionsBase;

                  return (
                    <tr
                      key={row.rowId}
                      className={
                        isDup
                          ? 'bg-rose-50/70'
                          : isIncomplete
                            ? 'bg-amber-50/60'
                            : 'hover:bg-slate-50/60'
                      }
                    >
                      <td className="py-2 px-2.5 text-center font-mono text-[11px] font-semibold text-slate-500 tabular-nums align-top pt-3">
                        {idx + 1}
                      </td>

                      {/* Tehsil */}
                      <td className="py-2 px-2 align-top">
                        <select
                          aria-label={`Row ${idx + 1} Tehsil`}
                          value={row.tehsil}
                          onChange={(e) =>
                            updateRowField(row.rowId, 'tehsil', e.target.value)
                          }
                          className={selectClass}
                        >
                          <option value="">-- Tehsil --</option>
                          {tehsilOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Block */}
                      <td className="py-2 px-2 align-top">
                        <select
                          aria-label={`Row ${idx + 1} Block`}
                          value={row.block}
                          onChange={(e) =>
                            updateRowField(row.rowId, 'block', e.target.value)
                          }
                          className={selectClass}
                        >
                          <option value="">-- Block --</option>
                          {blockOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Cluster */}
                      <td className="py-2 px-2 align-top">
                        <select
                          aria-label={`Row ${idx + 1} Cluster`}
                          value={row.cluster}
                          onChange={(e) =>
                            updateRowField(row.rowId, 'cluster', e.target.value)
                          }
                          className={selectClass}
                        >
                          <option value="">-- Cluster --</option>
                          {clusterOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Gram Panchayat */}
                      <td className="py-2 px-2 align-top">
                        <select
                          aria-label={`Row ${idx + 1} Gram Panchayat`}
                          value={row.gramPanchayat}
                          onChange={(e) =>
                            updateRowField(
                              row.rowId,
                              'gramPanchayat',
                              e.target.value
                            )
                          }
                          className={selectClass}
                        >
                          <option value="">-- Gram Panchayat --</option>
                          {gpOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Village with strict duplicate blocking */}
                      <td className="py-2 px-2 align-top">
                        <select
                          aria-label={`Row ${idx + 1} Village`}
                          value={row.village}
                          onChange={(e) =>
                            updateRowField(row.rowId, 'village', e.target.value)
                          }
                          className={`${selectClass} ${
                            isDup
                              ? 'border-rose-400 ring-1 ring-rose-300 text-rose-800 font-semibold'
                              : isIncomplete
                                ? 'border-amber-400'
                                : row.village
                                  ? 'border-blue-300 font-semibold text-blue-800'
                                  : ''
                          }`}
                        >
                          <option value="">-- Select Village --</option>
                          {villageOptions.map((opt) => {
                            const key = norm(opt);
                            const isCurrentValue = norm(row.village) === key;
                            const alreadyInProject =
                              existingVillageSet.has(key);
                            const usedInOtherRow = (
                              villageRowIndexMap.get(key) || []
                            ).find((entry) => entry.rowId !== row.rowId);

                            const disabled =
                              !isCurrentValue &&
                              (alreadyInProject || Boolean(usedInOtherRow));

                            const suffix = alreadyInProject
                              ? ' (Already Assigned)'
                              : usedInOtherRow
                                ? ` (Selected in Row #${usedInOtherRow.rowNum})`
                                : '';

                            return (
                              <option
                                key={opt}
                                value={opt}
                                disabled={disabled}
                              >
                                {opt}
                                {suffix}
                              </option>
                            );
                          })}
                        </select>
                        {diag?.message && (
                          <p
                            className={`mt-1 text-[10px] font-semibold flex items-center gap-1 ${
                              isDup ? 'text-rose-600' : 'text-amber-700'
                            }`}
                          >
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>{diag.message}</span>
                          </p>
                        )}
                      </td>

                      {/* Per-row actions */}
                      {!isEditingSingle && (
                        <td className="py-2 px-2 text-right whitespace-nowrap align-top pt-2.5">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDuplicateRowBelow(idx)}
                              className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                              title="Insert row below with same Tehsil/Block/Cluster"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={rows.length <= 1}
                              onClick={() => handleRemoveRow(row.rowId)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 rounded transition"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Table Footer Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              <span>
                <strong className="text-slate-700">{rows.length}</strong> row
                {rows.length === 1 ? '' : 's'}
              </span>
              <span className="text-emerald-700 font-semibold">
                {evaluation.readyRows.length} ready to save
              </span>
              {evaluation.duplicateInFormCount > 0 && (
                <span className="text-rose-600 font-semibold">
                  {evaluation.duplicateInFormCount} duplicate in form
                </span>
              )}
              {evaluation.duplicateInProjectCount > 0 && (
                <span className="text-rose-600 font-semibold">
                  {evaluation.duplicateInProjectCount} already assigned
                </span>
              )}
              {evaluation.incompleteCount > 0 && (
                <span className="text-amber-700 font-semibold">
                  {evaluation.incompleteCount} incomplete
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-400">
              Source: Location Directory ({activeDirectory.length} records) · Duplicate villages prevented
            </span>
          </div>
        </>
      )}
    </div>
  );
}
