/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  CopyPlus,
  Download,
  Edit2,
  Eye,
  Filter,
  MapPin,
  MapPinned,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { useToast } from '../contexts/ToastContext';
import type { LocationDirectoryEntry } from '../types';
import {
  createLocationDirectoryEntriesBatch,
  deleteLocationDirectoryEntry,
  updateLocationDirectoryEntry,
} from '../db/locationDirectory';
import { resolveTenantAdminUid } from '../db/users';
import {
  INDIA_STATES_AND_UTS,
  getReferenceDistrictsForState,
} from '../data/indiaLocations';
import { DropdownManagerButton } from './FormFieldControls';
import RecordDetailModal from './RecordDetailModal';
import OrgOfficeLocationTab from './OrgOfficeLocationTab';
import { formatApiUserMessage } from '../lib/firebase';
import { sortByEntryOrder } from '../lib/geoHierarchy';

interface LocationDirectoryProps {
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
}

interface LocationDraftRow {
  rowKey: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  villageName: string;
}

type ColumnKey =
  | 'stateName'
  | 'districtName'
  | 'tehsilName'
  | 'blockName'
  | 'clusterName'
  | 'gramPanchayat'
  | 'villageName';

type SortKey = ColumnKey | 'createdAt';

type ColumnFilters = Record<ColumnKey, string>;

const EMPTY_COLUMN_FILTERS: ColumnFilters = {
  stateName: '',
  districtName: '',
  tehsilName: '',
  blockName: '',
  clusterName: '',
  gramPanchayat: '',
  villageName: '',
};

const BLANK_SENTINEL = '__BLANK__';

const DIRECTORY_COLUMNS: Array<{
  key: ColumnKey;
  fieldKey: string;
  label: string;
  minWidth: string;
  required?: boolean;
}> = [
  { key: 'stateName', fieldKey: 'state_name', label: 'State', minWidth: 'min-w-[155px]', required: true },
  { key: 'districtName', fieldKey: 'district_name', label: 'District', minWidth: 'min-w-[145px]', required: true },
  { key: 'tehsilName', fieldKey: 'tehsil_name', label: 'Tehsil', minWidth: 'min-w-[140px]', required: true },
  { key: 'blockName', fieldKey: 'block_name', label: 'Block', minWidth: 'min-w-[140px]', required: true },
  { key: 'clusterName', fieldKey: 'cluster_name', label: 'Cluster', minWidth: 'min-w-[140px]', required: true },
  { key: 'gramPanchayat', fieldKey: 'gram_panchayat', label: 'Gram Panchayat', minWidth: 'min-w-[155px]', required: true },
  { key: 'villageName', fieldKey: 'village_name', label: 'Village', minWidth: 'min-w-[155px]', required: true },
];

let rowCounter = 1;
function nextRowKey(): string {
  rowCounter += 1;
  return `loc_row_${Date.now()}_${rowCounter}`;
}

function createDraftRow(seed?: Partial<LocationDraftRow>): LocationDraftRow {
  return {
    rowKey: nextRowKey(),
    stateName: seed?.stateName ?? '',
    districtName: seed?.districtName ?? '',
    tehsilName: seed?.tehsilName ?? '',
    blockName: seed?.blockName ?? '',
    clusterName: seed?.clusterName ?? '',
    gramPanchayat: seed?.gramPanchayat ?? '',
    villageName: seed?.villageName ?? '',
  };
}

function createInitialDraftRows(): LocationDraftRow[] {
  return [createDraftRow(), createDraftRow(), createDraftRow()];
}

function normalizeText(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function dedupeList(values: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const clean = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function buildLocationSignature(loc: {
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  villageName: string;
}): string {
  return [
    loc.stateName,
    loc.districtName,
    loc.tehsilName,
    loc.blockName,
    loc.clusterName,
    loc.gramPanchayat,
    loc.villageName,
  ]
    .map((v) => normalizeText(v))
    .join('|');
}

function buildVillageScopeSignature(loc: {
  stateName: string;
  districtName: string;
  villageName: string;
}): string {
  return [loc.stateName, loc.districtName, loc.villageName]
    .map((v) => normalizeText(v))
    .join('|');
}

function isRowTouched(row: LocationDraftRow): boolean {
  return Boolean(
    row.stateName.trim() ||
      row.districtName.trim() ||
      row.tehsilName.trim() ||
      row.blockName.trim() ||
      row.clusterName.trim() ||
      row.gramPanchayat.trim() ||
      row.villageName.trim()
  );
}

const TODAY_FILTER_SENTINEL = '__TODAY__';

function getLocalDateKey(value: string | Date | undefined | null): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatEntryDate(value: string | Date | undefined | null): string {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateKeyLabel(dateKey: string): string {
  if (!dateKey) return '—';
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateKey;
  return formatEntryDate(new Date(parts[0], parts[1] - 1, parts[2]));
}

function generateDeleteMathCaptcha(): { expression: string; answer: number } {
  const ops = ['+', '-', '×'] as const;
  const op = ops[Math.floor(Math.random() * ops.length)];
  if (op === '+') {
    const a = Math.floor(Math.random() * 15) + 4;
    const b = Math.floor(Math.random() * 15) + 3;
    return { expression: `${a} + ${b}`, answer: a + b };
  }
  if (op === '-') {
    const a = Math.floor(Math.random() * 16) + 10;
    const b = Math.floor(Math.random() * (a - 3)) + 2;
    return { expression: `${a} - ${b}`, answer: a - b };
  }
  const a = Math.floor(Math.random() * 8) + 2;
  const b = Math.floor(Math.random() * 8) + 2;
  return { expression: `${a} × ${b}`, answer: a * b };
}

export default function LocationDirectory({
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
}: LocationDirectoryProps) {
  const { profile, permissions } = useAuth();
  const {
    locationDirectory,
    orgOfficeLocations,
    canManageDropdowns,
    getCustomOptionsForField,
    addDropdownOption,
    removeDropdownOption,
  } = usePortalConfig();

  const [activeTab, setActiveTab] = useState<'project_locations' | 'org_office_locations'>(
    'project_locations'
  );

  // Multi-row tabular entry state
  const [draftRows, setDraftRows] = useState<LocationDraftRow[]>(() =>
    createInitialDraftRows()
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LocationDirectoryEntry | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState<{ expression: string; answer: number }>(() =>
    generateDeleteMathCaptcha()
  );
  const [deleteCaptchaInput, setDeleteCaptchaInput] = useState('');
  const [deleteCaptchaError, setDeleteCaptchaError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<LocationDirectoryEntry | null>(null);
  const { showToast } = useToast();
  const [notice, setInlineNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const setNotice = useCallback(
    (next: { type: 'success' | 'error'; message: string } | null) => {
      if (next && next.type === 'success') {
        setInlineNotice(null);
        showToast('success', next.message);
        return;
      }
      setInlineNotice(next);
    },
    [showToast]
  );

  useEffect(() => {
    if (deleteTarget) {
      setDeleteCaptcha(generateDeleteMathCaptcha());
      setDeleteCaptchaInput('');
      setDeleteCaptchaError(null);
    }
  }, [deleteTarget]);

  const isDeleteCaptchaSolved =
    deleteCaptchaInput.trim() !== '' &&
    /^-?\d+$/.test(deleteCaptchaInput.trim()) &&
    Number(deleteCaptchaInput.trim()) === deleteCaptcha.answer;

  // Per-column inline "+ Add Option" header state
  const [addingColumnKey, setAddingColumnKey] = useState<ColumnKey | null>(null);
  const [newColumnOptionValue, setNewColumnOptionValue] = useState('');
  const [columnOptionError, setColumnOptionError] = useState<string | null>(null);
  const [savingColumnOption, setSavingColumnOption] = useState(false);

  // Saved directory table search, per-column filters, date filter, and sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [showColumnFilters, setShowColumnFilters] = useState(true);
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(EMPTY_COLUMN_FILTERS);
  const [dateFilter, setDateFilter] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Track current local calendar date so same-date entries are marked "Newly Added" automatically
  const [todayDateKey, setTodayDateKey] = useState<string>(() => getLocalDateKey(new Date()));

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const nextKey = getLocalDateKey(new Date());
      setTodayDateKey((prev) => (prev === nextKey ? prev : nextKey));
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const todayFormatted = useMemo(() => formatDateKeyLabel(todayDateKey), [todayDateKey]);

  // Location Directory create/edit/delete & option management restricted to Project Manager level and above (and disabled for View-Only accounts)
  const isManagerOrAbove = Boolean(
    profile &&
      permissions?.canCreateRecords &&
      (profile.role === 'admin' ||
        profile.role === 'state_incharge' ||
        profile.role === 'project_manager')
  );

  // Chronological entry order for Location Directory records and custom dropdown options
  const orderedDirectory = useMemo(
    () => sortByEntryOrder(locationDirectory),
    [locationDirectory]
  );

  // Custom options explicitly added via "+ Add Option" in chronological entry order (no hardcoded defaults for Tehsil/Block/Cluster/GP/Village)
  const customStates = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('state_name')),
    [getCustomOptionsForField]
  );
  const customDistricts = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('district_name')),
    [getCustomOptionsForField]
  );
  const customTehsils = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('tehsil_name')),
    [getCustomOptionsForField]
  );
  const customBlocks = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('block_name')),
    [getCustomOptionsForField]
  );
  const customClusters = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('cluster_name')),
    [getCustomOptionsForField]
  );
  const customGramPanchayats = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('gram_panchayat')),
    [getCustomOptionsForField]
  );
  const customVillages = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('village_name')),
    [getCustomOptionsForField]
  );

  // State & District retain India reference lists; Tehsil, Block, Cluster, GP & Village preserve exact entry order
  const stateOptions = useMemo(
    () =>
      dedupeList([
        ...orderedDirectory.map((e) => e.stateName),
        ...customStates.map((o) => o.value),
        ...INDIA_STATES_AND_UTS,
      ]),
    [customStates, orderedDirectory]
  );

  const tehsilOptions = useMemo(
    () =>
      dedupeList([
        ...orderedDirectory.map((e) => e.tehsilName),
        ...customTehsils.map((o) => o.value),
      ]),
    [customTehsils, orderedDirectory]
  );

  const blockOptions = useMemo(
    () =>
      dedupeList([
        ...orderedDirectory.map((e) => e.blockName),
        ...customBlocks.map((o) => o.value),
      ]),
    [customBlocks, orderedDirectory]
  );

  const clusterOptions = useMemo(
    () =>
      dedupeList([
        ...orderedDirectory.map((e) => e.clusterName),
        ...customClusters.map((o) => o.value),
      ]),
    [customClusters, orderedDirectory]
  );

  const gramPanchayatOptions = useMemo(
    () =>
      dedupeList([
        ...orderedDirectory.map((e) => e.gramPanchayat),
        ...customGramPanchayats.map((o) => o.value),
      ]),
    [customGramPanchayats, orderedDirectory]
  );

  const villageOptions = useMemo(() => {
    if (profile?.role === 'field_worker' && profile.assignedVillages.length > 0) {
      return dedupeList(profile.assignedVillages);
    }
    return dedupeList([
      ...orderedDirectory.map((e) => e.villageName),
      ...customVillages.map((o) => o.value),
    ]);
  }, [profile, customVillages, orderedDirectory]);

  const districtOptionsByState = useMemo(() => {
    const map = new Map<string, string[]>();
    const uniqueStates = dedupeList(draftRows.map((r) => r.stateName));
    const customDistrictVals = customDistricts.map((o) => o.value);
    for (const st of uniqueStates) {
      const refForState = getReferenceDistrictsForState(st);
      const savedForState = orderedDirectory
        .filter((e) => e.stateName.toLowerCase() === st.toLowerCase())
        .map((e) => e.districtName);
      map.set(
        st,
        dedupeList([...savedForState, ...customDistrictVals, ...refForState])
      );
    }
    return map;
  }, [draftRows, orderedDirectory, customDistricts]);

  const activeAddColumnMeta = useMemo(
    () => DIRECTORY_COLUMNS.find((c) => c.key === addingColumnKey) || null,
    [addingColumnKey]
  );

  const activeAddCustomOptions = useMemo(
    () => (activeAddColumnMeta ? getCustomOptionsForField(activeAddColumnMeta.fieldKey) : []),
    [activeAddColumnMeta, getCustomOptionsForField]
  );

  // Normalized existing value set per column (State -> Village) to prevent any duplicate option entry
  const existingColumnValueSets = useMemo<Record<ColumnKey, Set<string>>>(() => {
    const activeStates = dedupeList([
      ...draftRows.map((r) => r.stateName),
      ...locationDirectory.map((e) => e.stateName),
    ]);
    const refDistricts = activeStates.flatMap((st) => getReferenceDistrictsForState(st));

    return {
      stateName: new Set(
        [
          ...INDIA_STATES_AND_UTS,
          ...customStates.map((o) => o.value),
          ...locationDirectory.map((e) => e.stateName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
      districtName: new Set(
        [
          ...refDistricts,
          ...customDistricts.map((o) => o.value),
          ...locationDirectory.map((e) => e.districtName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
      tehsilName: new Set(
        [
          ...customTehsils.map((o) => o.value),
          ...locationDirectory.map((e) => e.tehsilName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
      blockName: new Set(
        [
          ...customBlocks.map((o) => o.value),
          ...locationDirectory.map((e) => e.blockName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
      clusterName: new Set(
        [
          ...customClusters.map((o) => o.value),
          ...locationDirectory.map((e) => e.clusterName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
      gramPanchayat: new Set(
        [
          ...customGramPanchayats.map((o) => o.value),
          ...locationDirectory.map((e) => e.gramPanchayat),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
      villageName: new Set(
        [
          ...customVillages.map((o) => o.value),
          ...locationDirectory.map((e) => e.villageName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
    };
  }, [
    draftRows,
    locationDirectory,
    customStates,
    customDistricts,
    customTehsils,
    customBlocks,
    customClusters,
    customGramPanchayats,
    customVillages,
  ]);

  const handleSaveHeaderOption = async () => {
    if (!isManagerOrAbove || !activeAddColumnMeta || savingColumnOption) return;
    const parts = newColumnOptionValue
      .split(',')
      .map((s) => s.trim().replace(/\s+/g, ' '))
      .filter(Boolean);
    if (parts.length === 0) return;

    const existingSet = existingColumnValueSets[activeAddColumnMeta.key];
    const seenInput = new Set<string>();
    const alreadyExisting: string[] = [];
    const repeatedInInput: string[] = [];

    for (const val of parts) {
      const key = normalizeText(val);
      if (existingSet.has(key)) {
        alreadyExisting.push(val);
      } else if (seenInput.has(key)) {
        repeatedInInput.push(val);
      } else {
        seenInput.add(key);
      }
    }

    if (alreadyExisting.length > 0 || repeatedInInput.length > 0) {
      const errors: string[] = [];
      if (alreadyExisting.length > 0) {
        errors.push(
          `"${alreadyExisting.join('", "')}" already exists in ${activeAddColumnMeta.label}`
        );
      }
      if (repeatedInInput.length > 0) {
        errors.push(`"${repeatedInInput.join('", "')}" entered more than once`);
      }
      setColumnOptionError(
        `Duplicate ${activeAddColumnMeta.label} not allowed: ${errors.join('; ')}.`
      );
      return;
    }

    setColumnOptionError(null);
    setSavingColumnOption(true);
    try {
      for (const val of parts) {
        await addDropdownOption(activeAddColumnMeta.fieldKey, val);
      }
      // If a single option was added, auto-select it in the first empty row for convenience
      if (parts.length === 1) {
        const addedVal = parts[0];
        const colKey = activeAddColumnMeta.key;
        setDraftRows((prev) => {
          const targetIdx = prev.findIndex((r) => !r[colKey].trim());
          if (targetIdx === -1) return prev;
          return prev.map((r, i) => (i === targetIdx ? { ...r, [colKey]: addedVal } : r));
        });
      }
      setNewColumnOptionValue('');
    } finally {
      setSavingColumnOption(false);
    }
  };

  const handleRemoveHeaderOption = async (optionId: string, optionValue: string) => {
    if (!isManagerOrAbove || !activeAddColumnMeta) return;
    await removeDropdownOption(optionId);
    const colKey = activeAddColumnMeta.key;
    const normVal = normalizeText(optionValue);
    setDraftRows((prev) =>
      prev.map((r) =>
        normalizeText(r[colKey]) === normVal ? { ...r, [colKey]: '' } : r
      )
    );
  };

  // Existing signatures sets for instant duplicate detection (full 7-column & State+District+Village)
  const existingSignatures = useMemo(() => {
    const set = new Set<string>();
    for (const entry of locationDirectory) {
      if (editingId && entry.id === editingId) continue;
      set.add(buildLocationSignature(entry));
    }
    return set;
  }, [locationDirectory, editingId]);

  const existingVillageScopeSignatures = useMemo(() => {
    const set = new Set<string>();
    for (const entry of locationDirectory) {
      if (editingId && entry.id === editingId) continue;
      if (!entry.villageName.trim()) continue;
      set.add(buildVillageScopeSignature(entry));
    }
    return set;
  }, [locationDirectory, editingId]);

  // Map each State+District+Village selection across draft rows -> row numbers for live dropdown disabling
  const draftVillageScopeRowMap = useMemo(() => {
    const map = new Map<string, Array<{ rowKey: string; rowNum: number }>>();
    draftRows.forEach((row, index) => {
      if (!row.stateName.trim() || !row.districtName.trim() || !row.villageName.trim()) {
        return;
      }
      const key = buildVillageScopeSignature(row);
      const list = map.get(key) || [];
      list.push({ rowKey: row.rowKey, rowNum: index + 1 });
      map.set(key, list);
    });
    return map;
  }, [draftRows]);

  // Row-level live validation state (blocks exact full-hierarchy duplicates AND duplicate villages in same State+District)
  const rowDiagnostics = useMemo(() => {
    const seenBatchFullSigs = new Map<string, number>();
    const seenBatchVillageSigs = new Map<string, number>();
    const map = new Map<
      string,
      { status: 'ready' | 'blank' | 'incomplete' | 'duplicate'; message?: string }
    >();

    draftRows.forEach((row, index) => {
      const hasState = Boolean(row.stateName.trim());
      const hasDistrict = Boolean(row.districtName.trim());
      const hasTehsil = Boolean(row.tehsilName.trim());
      const hasBlock = Boolean(row.blockName.trim());
      const hasCluster = Boolean(row.clusterName.trim());
      const hasGramPanchayat = Boolean(row.gramPanchayat.trim());
      const hasVillage = Boolean(row.villageName.trim());

      if (!editingId && !isRowTouched(row)) {
        map.set(row.rowKey, { status: 'blank' });
        return;
      }

      if (
        !hasState ||
        !hasDistrict ||
        !hasTehsil ||
        !hasBlock ||
        !hasCluster ||
        !hasGramPanchayat ||
        !hasVillage
      ) {
        const missing: string[] = [];
        if (!hasState) missing.push('State');
        if (!hasDistrict) missing.push('District');
        if (!hasTehsil) missing.push('Tehsil');
        if (!hasBlock) missing.push('Block');
        if (!hasCluster) missing.push('Cluster');
        if (!hasGramPanchayat) missing.push('Gram Panchayat');
        if (!hasVillage) missing.push('Village');
        map.set(row.rowKey, {
          status: 'incomplete',
          message: `Missing ${missing.join(', ')}`,
        });
        return;
      }

      const fullSig = buildLocationSignature(row);
      const villageScopeSig = buildVillageScopeSignature(row);

      if (existingSignatures.has(fullSig)) {
        map.set(row.rowKey, {
          status: 'duplicate',
          message: 'Exact location entry already exists in directory',
        });
        return;
      }
      if (existingVillageScopeSignatures.has(villageScopeSig)) {
        map.set(row.rowKey, {
          status: 'duplicate',
          message: `"${row.villageName.trim()}" is already saved under ${row.districtName.trim()}, ${row.stateName.trim()}`,
        });
        return;
      }

      const dupFullRow = seenBatchFullSigs.get(fullSig);
      if (dupFullRow !== undefined) {
        map.set(row.rowKey, {
          status: 'duplicate',
          message: `Duplicate of Row #${dupFullRow}`,
        });
        return;
      }

      const dupVillageRow = seenBatchVillageSigs.get(villageScopeSig);
      if (dupVillageRow !== undefined) {
        map.set(row.rowKey, {
          status: 'duplicate',
          message: `Duplicate village — already entered in Row #${dupVillageRow}`,
        });
        return;
      }

      seenBatchFullSigs.set(fullSig, index + 1);
      seenBatchVillageSigs.set(villageScopeSig, index + 1);
      map.set(row.rowKey, { status: 'ready' });
    });
    return map;
  }, [draftRows, editingId, existingSignatures, existingVillageScopeSignatures]);

  const readyRowsCount = useMemo(
    () =>
      draftRows.filter((r) => rowDiagnostics.get(r.rowKey)?.status === 'ready').length,
    [draftRows, rowDiagnostics]
  );

  const duplicateRowsCount = useMemo(
    () =>
      draftRows.filter((r) => rowDiagnostics.get(r.rowKey)?.status === 'duplicate').length,
    [draftRows, rowDiagnostics]
  );

  const incompleteRowsCount = useMemo(
    () =>
      draftRows.filter((r) => rowDiagnostics.get(r.rowKey)?.status === 'incomplete').length,
    [draftRows, rowDiagnostics]
  );

  // Draft table manipulation handlers
  const updateDraftCell = (rowKey: string, field: ColumnKey, value: string) => {
    setDraftRows((prev) =>
      prev.map((row) => {
        if (row.rowKey !== rowKey) return row;
        if (field === 'stateName') {
          const validRef = value ? getReferenceDistrictsForState(value) : [];
          const savedDist = locationDirectory
            .filter((e) => e.stateName.toLowerCase() === value.toLowerCase())
            .map((e) => e.districtName);
          const combined = new Set([...validRef, ...savedDist].map((d) => d.toLowerCase()));
          const keepDistrict =
            row.districtName && combined.has(row.districtName.toLowerCase());
          return {
            ...row,
            stateName: value,
            districtName: keepDistrict ? row.districtName : '',
          };
        }
        return { ...row, [field]: value };
      })
    );
  };

  const handleAddRows = (count = 1) => {
    if (editingId) return;
    setDraftRows((prev) => {
      const last = prev[prev.length - 1];
      const seed: Partial<LocationDraftRow> = last
        ? {
            stateName: last.stateName,
            districtName: last.districtName,
            tehsilName: last.tehsilName,
            blockName: last.blockName,
            clusterName: last.clusterName,
            gramPanchayat: last.gramPanchayat,
            villageName: '',
          }
        : {};
      const additions = Array.from({ length: count }, () => createDraftRow(seed));
      return [...prev, ...additions];
    });
  };

  const handleDuplicateRow = (rowKey: string) => {
    if (editingId) return;
    setDraftRows((prev) => {
      const idx = prev.findIndex((r) => r.rowKey === rowKey);
      if (idx === -1) return prev;
      const src = prev[idx];
      const cloned = createDraftRow({
        stateName: src.stateName,
        districtName: src.districtName,
        tehsilName: src.tehsilName,
        blockName: src.blockName,
        clusterName: src.clusterName,
        gramPanchayat: src.gramPanchayat,
        villageName: '',
      });
      const next = [...prev];
      next.splice(idx + 1, 0, cloned);
      return next;
    });
  };

  const handleRemoveRow = (rowKey: string) => {
    if (editingId) return;
    setDraftRows((prev) => {
      if (prev.length <= 1) {
        return [createDraftRow()];
      }
      return prev.filter((r) => r.rowKey !== rowKey);
    });
  };

  const handleCopyFirstHierarchyDown = () => {
    if (editingId || draftRows.length <= 1) return;
    setDraftRows((prev) => {
      const first = prev[0];
      if (!first) return prev;
      return prev.map((row, index) =>
        index === 0
          ? row
          : {
              ...row,
              stateName: first.stateName,
              districtName: first.districtName,
              tehsilName: first.tehsilName,
              blockName: first.blockName,
              clusterName: first.clusterName,
              gramPanchayat: first.gramPanchayat,
            }
      );
    });
  };

  const resetForm = () => {
    setEditingId(null);
    setDraftRows(createInitialDraftRows());
    setNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || saving) return;
    if (!isManagerOrAbove) {
      setNotice({
        type: 'error',
        message:
          'Location Directory entry and editing is restricted to Project Manager level and above.',
      });
      return;
    }

    // Single-record Edit Mode
    if (editingId) {
      const row = draftRows[0];
      if (!row) return;
      const diag = rowDiagnostics.get(row.rowKey);
      if (
        diag?.status === 'incomplete' ||
        !row.stateName.trim() ||
        !row.districtName.trim() ||
        !row.tehsilName.trim() ||
        !row.blockName.trim() ||
        !row.clusterName.trim() ||
        !row.gramPanchayat.trim() ||
        !row.villageName.trim()
      ) {
        setNotice({
          type: 'error',
          message:
            'All 7 Location Directory fields (State, District, Tehsil, Block, Cluster, Gram Panchayat, and Village) are mandatory.',
        });
        return;
      }
      if (diag?.status === 'duplicate') {
        setNotice({
          type: 'error',
          message: `Location "${row.villageName.trim()}" with the same hierarchy already exists in the directory.`,
        });
        return;
      }

      setSaving(true);
      setNotice(null);
      try {
        await updateLocationDirectoryEntry(editingId, {
          stateName: row.stateName.trim(),
          districtName: row.districtName.trim(),
          tehsilName: row.tehsilName.trim(),
          blockName: row.blockName.trim(),
          clusterName: row.clusterName.trim(),
          gramPanchayat: row.gramPanchayat.trim(),
          villageName: row.villageName.trim(),
        });
        setNotice({
          type: 'success',
          message: `Updated location "${row.villageName.trim()}" in Location Directory.`,
        });
        setEditingId(null);
        setDraftRows(createInitialDraftRows());
      } catch (err: unknown) {
        setNotice({
          type: 'error',
          message: formatApiUserMessage(
            err,
            'Could not update Location Directory entry right now.'
          ),
        });
      } finally {
        setSaving(false);
      }
      return;
    }

    // Multi-row Bulk Create Mode
    const touchedRows = draftRows.filter((r) => isRowTouched(r));
    if (touchedRows.length === 0) {
      setNotice({
        type: 'error',
        message:
          'Please enter at least one complete location row (State, District, Tehsil, Block, Cluster, Gram Panchayat, and Village are all mandatory).',
      });
      return;
    }

    const incompleteRows = touchedRows.filter(
      (r) => rowDiagnostics.get(r.rowKey)?.status === 'incomplete'
    );
    if (incompleteRows.length > 0) {
      setNotice({
        type: 'error',
        message: `${incompleteRows.length} row(s) are incomplete. All 7 fields (State, District, Tehsil, Block, Cluster, Gram Panchayat, and Village) are mandatory on every filled row before saving.`,
      });
      return;
    }

    const duplicateRows = touchedRows.filter(
      (r) => rowDiagnostics.get(r.rowKey)?.status === 'duplicate'
    );
    if (duplicateRows.length > 0) {
      setNotice({
        type: 'error',
        message: `${duplicateRows.length} row(s) are duplicates (already saved or repeated in the table). Please fix or remove duplicate rows before saving.`,
      });
      return;
    }

    const rowsToSave = touchedRows.filter(
      (r) => rowDiagnostics.get(r.rowKey)?.status === 'ready'
    );
    if (rowsToSave.length === 0) return;

    setSaving(true);
    setNotice(null);
    try {
      const tenantAdminUid = resolveTenantAdminUid(profile);
      await createLocationDirectoryEntriesBatch(
        rowsToSave.map((r) => ({
          ownerAdminUid: tenantAdminUid,
          stateName: r.stateName.trim(),
          districtName: r.districtName.trim(),
          tehsilName: r.tehsilName.trim(),
          blockName: r.blockName.trim(),
          clusterName: r.clusterName.trim(),
          gramPanchayat: r.gramPanchayat.trim(),
          villageName: r.villageName.trim(),
          createdByUid: profile.uid,
          createdByEmail: profile.email,
        }))
      );

      setDraftRows(createInitialDraftRows());
      setNotice({
        type: 'success',
        message:
          rowsToSave.length === 1
            ? `Saved "${rowsToSave[0].villageName.trim()}" to Location Directory and synced across portal dropdowns.`
            : `Saved ${rowsToSave.length} village entries to Location Directory and synced across portal dropdowns.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: formatApiUserMessage(
          err,
          'Could not save Location Directory entries right now.'
        ),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (entry: LocationDirectoryEntry) => {
    if (!isManagerOrAbove) {
      setNotice({
        type: 'error',
        message:
          'Only Project Manager, State Incharge, or Admin can edit Location Directory records.',
      });
      return;
    }
    setEditingId(entry.id);
    setDraftRows([
      createDraftRow({
        stateName: entry.stateName,
        districtName: entry.districtName,
        tehsilName: entry.tehsilName,
        blockName: entry.blockName,
        clusterName: entry.clusterName,
        gramPanchayat: entry.gramPanchayat,
        villageName: entry.villageName,
      }),
    ]);
    setNotice(null);
    if (hideEntryForm && onShowEntryForm) {
      onShowEntryForm();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmDelete = async () => {
    if (!isManagerOrAbove || !deleteTarget || deletingId) return;
    if (!isDeleteCaptchaSolved) {
      setDeleteCaptchaError(
        'Incorrect Math CAPTCHA answer. Please solve the equation correctly to confirm deletion.'
      );
      return;
    }
    const targetId = deleteTarget.id;
    const targetLabel = deleteTarget.villageName || 'location entry';
    setDeletingId(targetId);
    setDeleteCaptchaError(null);
    setNotice(null);
    try {
      await deleteLocationDirectoryEntry(targetId);
      if (editingId === targetId) {
        resetForm();
      }
      setDeleteTarget(null);
      setNotice({
        type: 'success',
        message: `Location Directory record "${targetLabel}" deleted.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: formatApiUserMessage(
          err,
          'You do not have permission to delete this location record.'
        ),
      });
    } finally {
      setDeletingId(null);
    }
  };

  // Per-column & date filter helpers
  const activeColumnFilterCount = useMemo(
    () =>
      Object.values(columnFilters).filter(Boolean).length + (dateFilter ? 1 : 0),
    [columnFilters, dateFilter]
  );

  const hasAnyFilter = Boolean(searchQuery.trim() || activeColumnFilterCount > 0);

  const handleColumnFilterChange = (colKey: ColumnKey, value: string) => {
    setColumnFilters((prev) => ({ ...prev, [colKey]: value }));
  };

  const handleClearAllFilters = () => {
    setSearchQuery('');
    setColumnFilters(EMPTY_COLUMN_FILTERS);
    setDateFilter('');
  };

  const handleToggleSort = (colKey: SortKey) => {
    if (sortKey !== colKey) {
      setSortKey(colKey);
      setSortDir(colKey === 'createdAt' ? 'desc' : 'asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortKey(null);
      setSortDir('asc');
    }
  };

  const newlyAddedTodayCount = useMemo(
    () =>
      locationDirectory.filter(
        (entry) => Boolean(entry.createdAt) && getLocalDateKey(entry.createdAt) === todayDateKey
      ).length,
    [locationDirectory, todayDateKey]
  );

  const availableDateKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const entry of locationDirectory) {
      const k = getLocalDateKey(entry.createdAt);
      if (k) keys.add(k);
    }
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [locationDirectory]);

  // Cross-filtered unique options for every single column
  const columnFilterOptions = useMemo(() => {
    const result: Record<ColumnKey, { values: string[]; hasBlank: boolean }> = {
      stateName: { values: [], hasBlank: false },
      districtName: { values: [], hasBlank: false },
      tehsilName: { values: [], hasBlank: false },
      blockName: { values: [], hasBlank: false },
      clusterName: { values: [], hasBlank: false },
      gramPanchayat: { values: [], hasBlank: false },
      villageName: { values: [], hasBlank: false },
    };

    const q = searchQuery.trim().toLowerCase();

    for (const col of DIRECTORY_COLUMNS) {
      const subset = orderedDirectory.filter((entry) => {
        for (const other of DIRECTORY_COLUMNS) {
          if (other.key === col.key) continue;
          const fVal = columnFilters[other.key];
          if (!fVal) continue;
          const cellVal = String(entry[other.key] || '').trim();
          if (fVal === BLANK_SENTINEL) {
            if (cellVal !== '') return false;
          } else if (cellVal.toLowerCase() !== fVal.toLowerCase()) {
            return false;
          }
        }
        if (q) {
          const matchesSearch =
            entry.stateName.toLowerCase().includes(q) ||
            entry.districtName.toLowerCase().includes(q) ||
            entry.tehsilName.toLowerCase().includes(q) ||
            entry.blockName.toLowerCase().includes(q) ||
            entry.clusterName.toLowerCase().includes(q) ||
            entry.gramPanchayat.toLowerCase().includes(q) ||
            entry.villageName.toLowerCase().includes(q);
          if (!matchesSearch) return false;
        }
        return true;
      });

      const hasBlank = subset.some((e) => !String(e[col.key] || '').trim());
      const values = dedupeList([
        ...subset.map((e) => e[col.key]),
        columnFilters[col.key] && columnFilters[col.key] !== BLANK_SENTINEL
          ? columnFilters[col.key]
          : '',
      ]);

      result[col.key] = { values, hasBlank };
    }

    return result;
  }, [orderedDirectory, columnFilters, searchQuery]);

  // Filtered + sorted directory rows
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = locationDirectory.filter((entry) => {
      for (const col of DIRECTORY_COLUMNS) {
        const fVal = columnFilters[col.key];
        if (!fVal) continue;
        const cellVal = String(entry[col.key] || '').trim();
        if (fVal === BLANK_SENTINEL) {
          if (cellVal !== '') return false;
        } else if (cellVal.toLowerCase() !== fVal.toLowerCase()) {
          return false;
        }
      }
      if (dateFilter) {
        const entryDateKey = getLocalDateKey(entry.createdAt);
        if (dateFilter === TODAY_FILTER_SENTINEL) {
          if (!entryDateKey || entryDateKey !== todayDateKey) return false;
        } else if (entryDateKey !== dateFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        entry.stateName.toLowerCase().includes(q) ||
        entry.districtName.toLowerCase().includes(q) ||
        entry.tehsilName.toLowerCase().includes(q) ||
        entry.blockName.toLowerCase().includes(q) ||
        entry.clusterName.toLowerCase().includes(q) ||
        entry.gramPanchayat.toLowerCase().includes(q) ||
        entry.villageName.toLowerCase().includes(q) ||
        formatEntryDate(entry.createdAt).toLowerCase().includes(q)
      );
    });

    if (!sortKey) return matched;
    return [...matched].sort((a, b) => {
      if (sortKey === 'createdAt') {
        const ta = a.createdAt ? Date.parse(a.createdAt) || 0 : 0;
        const tb = b.createdAt ? Date.parse(b.createdAt) || 0 : 0;
        return sortDir === 'asc' ? ta - tb : tb - ta;
      }
      const av = String(a[sortKey] || '').trim().toLowerCase();
      const bv = String(b[sortKey] || '').trim().toLowerCase();
      const cmp = av.localeCompare(bv);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [locationDirectory, searchQuery, columnFilters, dateFilter, todayDateKey, sortKey, sortDir]);

  // Summary metrics reflect the currently filtered view
  const summaryStats = useMemo(() => {
    const states = new Set<string>();
    const districts = new Set<string>();
    const tehsils = new Set<string>();
    const blocks = new Set<string>();
    const clusters = new Set<string>();
    const gps = new Set<string>();
    const villages = new Set<string>();
    for (const row of filteredEntries) {
      if (row.stateName) states.add(row.stateName.toLowerCase());
      if (row.districtName) districts.add(row.districtName.toLowerCase());
      if (row.tehsilName) tehsils.add(row.tehsilName.toLowerCase());
      if (row.blockName) blocks.add(row.blockName.toLowerCase());
      if (row.clusterName) clusters.add(row.clusterName.toLowerCase());
      if (row.gramPanchayat) gps.add(row.gramPanchayat.toLowerCase());
      if (row.villageName) villages.add(row.villageName.toLowerCase());
    }
    return {
      total: filteredEntries.length,
      states: states.size,
      districts: districts.size,
      tehsils: tehsils.size,
      blocks: blocks.size,
      clusters: clusters.size,
      gramPanchayats: gps.size,
      villages: villages.size,
    };
  }, [filteredEntries]);

  const handleExportDirectory = () => {
    const rows = filteredEntries.map((entry, idx) => {
      const isToday =
        Boolean(entry.createdAt) && getLocalDateKey(entry.createdAt) === todayDateKey;
      return {
        'S.No': idx + 1,
        State: entry.stateName,
        District: entry.districtName,
        Tehsil: entry.tehsilName,
        Block: entry.blockName,
        Cluster: entry.clusterName,
        'Gram Panchayat': entry.gramPanchayat,
        Village: entry.villageName,
        'Added Date': formatEntryDate(entry.createdAt),
        'Entry Mark': isToday ? 'Newly Added' : 'Saved',
        'Recorded By': entry.createdByEmail,
        'Created At': entry.createdAt,
      };
    });
    onExportCSV(rows, 'Location_Directory_Master');
  };

  // Location Directory edit/manage permission strictly limited to Project Manager level and above
  const canEditEntry = (_entry: LocationDirectoryEntry) => isManagerOrAbove;

  return (
    <div className="space-y-6">
      {/* Location Directory Tabs: Project Locations (Bulk Table Entry) vs Organizations & Office Locations */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('project_locations')}
          className={`flex-1 min-w-[230px] px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition ${
            activeTab === 'project_locations'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <MapPinned className="w-4 h-4 shrink-0" />
            <span className="text-left">
              Project Locations — Bulk Table Entry Form
            </span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${
              activeTab === 'project_locations'
                ? 'bg-blue-500/70 text-white'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {locationDirectory.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('org_office_locations')}
          className={`flex-1 min-w-[230px] px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 transition ${
            activeTab === 'org_office_locations'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Building2 className="w-4 h-4 shrink-0" />
            <span className="text-left">
              Organizations & Office Locations
            </span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${
              activeTab === 'org_office_locations'
                ? 'bg-indigo-500/70 text-white'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {orgOfficeLocations.length}
          </span>
        </button>
      </div>

      {activeTab === 'org_office_locations' ? (
        <OrgOfficeLocationTab
          onExportCSV={onExportCSV}
          hideSummaryTable={hideSummaryTable}
          hideEntryForm={hideEntryForm}
          onShowEntryForm={onShowEntryForm}
        />
      ) : (
        <>
          {/* Inline Notice Banner */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-500 hover:text-slate-800"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Read-only role notice for Field Workers (Location Directory entry restricted to Project Manager level & above) */}
      {!hideEntryForm && !isManagerOrAbove && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />
          <span>
            Location Directory management (adding, editing, or removing entries) is restricted to{' '}
            <strong>Project Manager level and above</strong> (Admin, State Incharge, Project Manager).
            You can browse and filter the saved directory below.
          </span>
        </div>
      )}

      {/* Multi-Row Tabular Entry Form (Project Manager level and above only) */}
      {!hideEntryForm && isManagerOrAbove && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-[#98b3f2] flex flex-wrap items-center justify-between gap-3 bg-[#B8CDFA]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white/90 text-blue-700 flex items-center justify-center shrink-0 shadow-xs">
                <MapPinned className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  {editingId
                    ? 'Edit Location Directory Entry'
                    : 'Location Directory — Bulk Table Entry Form'}
                </h3>
                <p className="text-xs text-slate-700 mt-0.5">
                  {editingId
                    ? 'Update all 7 mandatory fields of the selected village hierarchy and save changes.'
                    : 'All 7 fields (State, District, Tehsil, Block, Cluster, Gram Panchayat, and Village) are mandatory and linked exclusively to Project Creation & Project Villages.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!editingId && (
                <>
                  <button
                    type="button"
                    onClick={() => handleAddRows(1)}
                    className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Row</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddRows(5)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                    title="Add 5 rows carrying forward the last row's State, District, Tehsil, Block, Cluster & GP"
                  >
                    <CopyPlus className="w-3.5 h-3.5" />
                    <span>+5 Rows</span>
                  </button>
                  {draftRows.length > 1 && (
                    <button
                      type="button"
                      onClick={handleCopyFirstHierarchyDown}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                      title="Copy Row 1's State, District, Tehsil, Block, Cluster & Gram Panchayat to all rows below"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Row 1 Down</span>
                    </button>
                  )}
                </>
              )}
              <DropdownManagerButton
                formTitle="Location Directory (All 7 Geographic Dropdowns)"
                fields={[
                  { fieldKey: 'state_name', label: 'State' },
                  { fieldKey: 'district_name', label: 'District' },
                  { fieldKey: 'tehsil_name', label: 'Tehsil' },
                  { fieldKey: 'block_name', label: 'Block' },
                  { fieldKey: 'cluster_name', label: 'Cluster' },
                  { fieldKey: 'gram_panchayat', label: 'Gram Panchayat' },
                  { fieldKey: 'village_name', label: 'Village' },
                ]}
              />
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  {/* + Add Option Action Row directly above every column header */}
                  {canManageDropdowns && (
                    <tr className="bg-slate-50/90 border-b border-slate-200/80">
                      <th className="py-1.5 px-3 w-10" />
                      {DIRECTORY_COLUMNS.map((col) => {
                        const isOpen = addingColumnKey === col.key;
                        return (
                          <th key={col.key} className={`py-1.5 px-2.5 ${col.minWidth}`}>
                            <button
                              type="button"
                              onClick={() => {
                                setAddingColumnKey((prev) =>
                                  prev === col.key ? null : col.key
                                );
                                setNewColumnOptionValue('');
                                setColumnOptionError(null);
                              }}
                              className={`text-[11px] font-semibold inline-flex items-center gap-1 px-2 py-1 rounded-md border transition whitespace-nowrap ${
                                isOpen
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-blue-600 border-blue-200 hover:bg-blue-50 hover:text-blue-800'
                              }`}
                              title={`Add new ${col.label} dropdown options`}
                            >
                              {isOpen ? (
                                <X className="w-3 h-3" />
                              ) : (
                                <Plus className="w-3 h-3" />
                              )}
                              <span>{isOpen ? 'Close' : 'Add Option'}</span>
                            </button>
                          </th>
                        );
                      })}
                      {!editingId && <th className="py-1.5 px-3 w-20" />}
                    </tr>
                  )}

                  {/* Inline Add Option Panel when a column's + Add Option button is active */}
                  {canManageDropdowns && activeAddColumnMeta && (
                    <tr className="bg-blue-50/80 border-b border-blue-200">
                      <td colSpan={editingId ? 8 : 9} className="px-4 py-3">
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-blue-900">
                              Add Option for {activeAddColumnMeta.label}
                            </span>
                            <span className="text-[11px] text-blue-700">
                              Duplicate entries are blocked automatically · Separate multiple names with commas
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={newColumnOptionValue}
                              onChange={(e) => {
                                setNewColumnOptionValue(e.target.value);
                                if (columnOptionError) setColumnOptionError(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveHeaderOption();
                                }
                              }}
                              placeholder={`Enter new ${activeAddColumnMeta.label} value(s)...`}
                              className={`flex-1 min-w-[220px] max-w-md px-3 py-1.5 text-xs bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                                columnOptionError
                                  ? 'border-rose-400 focus:ring-rose-500'
                                  : 'border-blue-200 focus:ring-blue-500'
                              }`}
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={savingColumnOption || !newColumnOptionValue.trim()}
                              onClick={() => void handleSaveHeaderOption()}
                              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{savingColumnOption ? 'Adding...' : 'Add'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAddingColumnKey(null);
                                setNewColumnOptionValue('');
                                setColumnOptionError(null);
                              }}
                              className="px-2.5 py-1.5 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 rounded-lg text-xs font-semibold transition"
                            >
                              Done
                            </button>
                          </div>
                          {columnOptionError && (
                            <p className="text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{columnOptionError}</span>
                            </p>
                          )}

                          {activeAddCustomOptions.length > 0 && (
                            <div className="pt-2 border-t border-blue-200/70">
                              <p className="text-[11px] font-semibold text-blue-800 mb-1.5">
                                Added {activeAddColumnMeta.label} Options ({activeAddCustomOptions.length})
                              </p>
                              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                                {activeAddCustomOptions.map((item) => (
                                  <span
                                    key={item.id}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-blue-200 rounded-md text-xs text-slate-700 font-medium"
                                  >
                                    <span>{item.value}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleRemoveHeaderOption(item.id, item.value)
                                      }
                                      className="text-slate-400 hover:text-rose-600 transition"
                                      title={`Remove "${item.value}"`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Column Title Row */}
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-3 w-10 text-center">#</th>
                    {DIRECTORY_COLUMNS.map((col) => (
                      <th key={col.key} className={`py-2.5 px-2.5 ${col.minWidth}`}>
                        {col.label}{' '}
                        {col.required && <span className="text-rose-500">*</span>}
                      </th>
                    ))}
                    {!editingId && (
                      <th className="py-2.5 px-3 w-20 text-right">Row</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {draftRows.map((row, idx) => {
                    const diag = rowDiagnostics.get(row.rowKey);
                    const rowDistrictChoices = dedupeList([
                      ...(row.stateName ? districtOptionsByState.get(row.stateName) || [] : []),
                      ...customDistricts.map((o) => o.value),
                      row.districtName,
                    ]);

                    // Parent-linked saved entries in exact entry order + any unlinked "+ Add Option" values
                    const dirByDistrict = orderedDirectory.filter(
                      (e) =>
                        (!row.stateName ||
                          normalizeText(e.stateName) === normalizeText(row.stateName)) &&
                        (!row.districtName ||
                          normalizeText(e.districtName) === normalizeText(row.districtName))
                    );
                    const savedTehsilSet = new Set(
                      orderedDirectory.map((e) => normalizeText(e.tehsilName)).filter(Boolean)
                    );
                    const rowTehsilChoices = dedupeList([
                      ...(row.districtName
                        ? dirByDistrict.map((e) => e.tehsilName)
                        : tehsilOptions),
                      ...customTehsils
                        .map((o) => o.value)
                        .filter((v) => !row.districtName || !savedTehsilSet.has(normalizeText(v))),
                      row.tehsilName,
                    ]);

                    const dirByTehsil = dirByDistrict.filter(
                      (e) =>
                        !row.tehsilName ||
                        normalizeText(e.tehsilName) === normalizeText(row.tehsilName)
                    );
                    const savedBlockSet = new Set(
                      orderedDirectory.map((e) => normalizeText(e.blockName)).filter(Boolean)
                    );
                    const rowBlockChoices = dedupeList([
                      ...(row.districtName || row.tehsilName
                        ? dirByTehsil.map((e) => e.blockName)
                        : blockOptions),
                      ...customBlocks
                        .map((o) => o.value)
                        .filter(
                          (v) =>
                            !(row.districtName || row.tehsilName) ||
                            !savedBlockSet.has(normalizeText(v))
                        ),
                      row.blockName,
                    ]);

                    const dirByBlock = dirByTehsil.filter(
                      (e) =>
                        !row.blockName ||
                        normalizeText(e.blockName) === normalizeText(row.blockName)
                    );
                    const savedClusterSet = new Set(
                      orderedDirectory.map((e) => normalizeText(e.clusterName)).filter(Boolean)
                    );
                    const rowClusterChoices = dedupeList([
                      ...(row.districtName || row.tehsilName || row.blockName
                        ? dirByBlock.map((e) => e.clusterName)
                        : clusterOptions),
                      ...customClusters
                        .map((o) => o.value)
                        .filter(
                          (v) =>
                            !(row.districtName || row.tehsilName || row.blockName) ||
                            !savedClusterSet.has(normalizeText(v))
                        ),
                      row.clusterName,
                    ]);

                    const dirByCluster = dirByBlock.filter(
                      (e) =>
                        !row.clusterName ||
                        normalizeText(e.clusterName) === normalizeText(row.clusterName)
                    );
                    const savedGpSet = new Set(
                      orderedDirectory.map((e) => normalizeText(e.gramPanchayat)).filter(Boolean)
                    );
                    const rowGpChoices = dedupeList([
                      ...(row.districtName || row.tehsilName || row.blockName || row.clusterName
                        ? dirByCluster.map((e) => e.gramPanchayat)
                        : gramPanchayatOptions),
                      ...customGramPanchayats
                        .map((o) => o.value)
                        .filter(
                          (v) =>
                            !(
                              row.districtName ||
                              row.tehsilName ||
                              row.blockName ||
                              row.clusterName
                            ) || !savedGpSet.has(normalizeText(v))
                        ),
                      row.gramPanchayat,
                    ]);

                    const dirByGp = dirByCluster.filter(
                      (e) =>
                        !row.gramPanchayat ||
                        normalizeText(e.gramPanchayat) === normalizeText(row.gramPanchayat)
                    );
                    const savedVillageSet = new Set(
                      orderedDirectory.map((e) => normalizeText(e.villageName)).filter(Boolean)
                    );
                    const rowVillageChoices = dedupeList([
                      ...(row.districtName ||
                      row.tehsilName ||
                      row.blockName ||
                      row.clusterName ||
                      row.gramPanchayat
                        ? dirByGp.map((e) => e.villageName)
                        : villageOptions),
                      ...customVillages
                        .map((o) => o.value)
                        .filter(
                          (v) =>
                            !(
                              row.districtName ||
                              row.tehsilName ||
                              row.blockName ||
                              row.clusterName ||
                              row.gramPanchayat
                            ) || !savedVillageSet.has(normalizeText(v))
                        ),
                      row.villageName,
                    ]);

                    const rowBgClass =
                      diag?.status === 'duplicate'
                        ? 'bg-rose-50/60'
                        : diag?.status === 'incomplete'
                          ? 'bg-amber-50/60'
                          : diag?.status === 'ready'
                            ? 'bg-emerald-50/25'
                            : 'bg-white';

                    return (
                      <tr key={row.rowKey} className={`${rowBgClass} transition-colors`}>
                        <td className="py-2 px-3 text-center font-mono tabular-nums text-slate-400 align-top pt-3">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2 align-top">
                          <select
                            value={row.stateName}
                            onChange={(e) =>
                              updateDraftCell(row.rowKey, 'stateName', e.target.value)
                            }
                            aria-label={`Row ${idx + 1} State`}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="">-- Select State --</option>
                            {dedupeList([...stateOptions, row.stateName]).map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <select
                            value={row.districtName}
                            onChange={(e) =>
                              updateDraftCell(row.rowKey, 'districtName', e.target.value)
                            }
                            aria-label={`Row ${idx + 1} District`}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="">-- Select District --</option>
                            {rowDistrictChoices.map((dist) => (
                              <option key={dist} value={dist}>
                                {dist}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <select
                            value={row.tehsilName}
                            onChange={(e) =>
                              updateDraftCell(row.rowKey, 'tehsilName', e.target.value)
                            }
                            aria-label={`Row ${idx + 1} Tehsil`}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="">-- Select Tehsil --</option>
                            {rowTehsilChoices.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <select
                            value={row.blockName}
                            onChange={(e) =>
                              updateDraftCell(row.rowKey, 'blockName', e.target.value)
                            }
                            aria-label={`Row ${idx + 1} Block`}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="">-- Select Block --</option>
                            {rowBlockChoices.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <select
                            value={row.clusterName}
                            onChange={(e) =>
                              updateDraftCell(row.rowKey, 'clusterName', e.target.value)
                            }
                            aria-label={`Row ${idx + 1} Cluster`}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="">-- Select Cluster --</option>
                            {rowClusterChoices.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <select
                            value={row.gramPanchayat}
                            onChange={(e) =>
                              updateDraftCell(row.rowKey, 'gramPanchayat', e.target.value)
                            }
                            aria-label={`Row ${idx + 1} Gram Panchayat`}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="">-- Select GP --</option>
                            {rowGpChoices.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <select
                            value={row.villageName}
                            onChange={(e) =>
                              updateDraftCell(row.rowKey, 'villageName', e.target.value)
                            }
                            aria-label={`Row ${idx + 1} Village`}
                            className={`w-full px-2.5 py-1.5 text-xs bg-white border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                              diag?.status === 'duplicate'
                                ? 'border-rose-400 text-rose-900 font-semibold'
                                : diag?.status === 'incomplete'
                                  ? 'border-amber-400'
                                  : 'border-slate-200'
                            }`}
                          >
                            <option value="">-- Select Village --</option>
                            {rowVillageChoices.map((opt) => {
                              const scopeSig =
                                row.stateName.trim() && row.districtName.trim()
                                  ? buildVillageScopeSignature({
                                      stateName: row.stateName,
                                      districtName: row.districtName,
                                      villageName: opt,
                                    })
                                  : '';
                              const isCurrent =
                                normalizeText(row.villageName) === normalizeText(opt);
                              const alreadySaved =
                                Boolean(scopeSig) &&
                                existingVillageScopeSignatures.has(scopeSig);
                              const usedInOtherRow = scopeSig
                                ? (draftVillageScopeRowMap.get(scopeSig) || []).find(
                                    (item) => item.rowKey !== row.rowKey
                                  )
                                : undefined;
                              const disabled =
                                !isCurrent &&
                                (alreadySaved || Boolean(usedInOtherRow));
                              const suffix = alreadySaved
                                ? ' (Already in Directory)'
                                : usedInOtherRow
                                  ? ` (Selected in Row #${usedInOtherRow.rowNum})`
                                  : '';
                              return (
                                <option key={opt} value={opt} disabled={disabled}>
                                  {opt}
                                  {suffix}
                                </option>
                              );
                            })}
                          </select>
                          {diag?.message && (
                            <p
                              className={`text-[10px] font-medium mt-1 ${
                                diag.status === 'duplicate'
                                  ? 'text-rose-600'
                                  : 'text-amber-700'
                              }`}
                            >
                              {diag.message}
                            </p>
                          )}
                        </td>
                        {!editingId && (
                          <td className="py-2 px-2.5 text-right whitespace-nowrap align-top pt-2.5">
                            <span className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => handleDuplicateRow(row.rowKey)}
                                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                                title="Insert row below with same State, District, Tehsil, Block, Cluster & GP"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveRow(row.rowKey)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                title="Remove row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Entry Table Footer Actions */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                {!editingId && (
                  <button
                    type="button"
                    onClick={() => handleAddRows(1)}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Another Row</span>
                  </button>
                )}
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-600">
                  {editingId
                    ? 'Editing 1 record'
                    : `${draftRows.length} rows in table · ${readyRowsCount} ready to save${
                        duplicateRowsCount > 0 ? ` · ${duplicateRowsCount} duplicate` : ''
                      }${incompleteRowsCount > 0 ? ` · ${incompleteRowsCount} incomplete` : ''}`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {editingId ? (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Edit</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="px-3.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Table</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={saving || duplicateRowsCount > 0 || incompleteRowsCount > 0}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {saving
                      ? 'Saving...'
                      : editingId
                        ? 'Update Location'
                        : readyRowsCount > 1
                          ? `Save ${readyRowsCount} Village Entries`
                          : 'Save Location Entries'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Summary Metrics + Column-Filtered Saved Directory Table */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          {/* Saved Directory Section Header */}
          <div className="px-5 py-3.5 border-b border-[#98b3f2] bg-[#B8CDFA] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/90 text-blue-700 flex items-center justify-center shrink-0 shadow-xs">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Saved Location Directory Entries
                </h3>
                <p className="text-xs text-slate-700 mt-0.5">
                  All saved entries remain stored below in tabular form · Same-date entries ({todayFormatted}) are marked{' '}
                  <span className="font-semibold text-emerald-800">Newly Added</span>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setDateFilter((prev) =>
                    prev === TODAY_FILTER_SENTINEL ? '' : TODAY_FILTER_SENTINEL
                  )
                }
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap ${
                  dateFilter === TODAY_FILTER_SENTINEL
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                    : newlyAddedTodayCount > 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
                title={`Filter entries added today (${todayFormatted})`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Newly Added Today ({newlyAddedTodayCount})</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
            {[
              {
                label: hasAnyFilter ? 'Matching Rows' : 'Saved Entries',
                value: summaryStats.total,
                accent: 'text-blue-700',
              },
              { label: 'States', value: summaryStats.states, accent: 'text-slate-900' },
              { label: 'Districts', value: summaryStats.districts, accent: 'text-slate-900' },
              { label: 'Tehsils', value: summaryStats.tehsils, accent: 'text-slate-900' },
              { label: 'Blocks', value: summaryStats.blocks, accent: 'text-slate-900' },
              { label: 'Clusters', value: summaryStats.clusters, accent: 'text-slate-900' },
              {
                label: 'Gram Panchayats',
                value: summaryStats.gramPanchayats,
                accent: 'text-slate-900',
              },
              { label: 'Villages', value: summaryStats.villages, accent: 'text-emerald-700' },
            ].map((metric) => (
              <div key={metric.label} className="px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500 truncate">
                  {metric.label}
                </p>
                <p
                  className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${metric.accent}`}
                >
                  {metric.value}
                </p>
              </div>
            ))}
          </div>

          {/* Search, Column Filter Toggle & Export Toolbar */}
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              <div className="flex-1 min-w-[210px] max-w-sm flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search across all columns..."
                    className="w-full pl-3 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowColumnFilters((prev) => !prev)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                  showColumnFilters || activeColumnFilterCount > 0
                    ? 'bg-blue-50 border-blue-200 text-blue-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>
                  Column Filters
                  {activeColumnFilterCount > 0 ? ` (${activeColumnFilterCount})` : ''}
                </span>
              </button>

              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1 transition whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear All Filters</span>
                </button>
              )}

              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Showing {filteredEntries.length} of {locationDirectory.length}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hideEntryForm && onShowEntryForm && isManagerOrAbove && (
                <button
                  type="button"
                  onClick={onShowEntryForm}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Locations</span>
                </button>
              )}

              {permissions?.canExportData && (
                <button
                  type="button"
                  onClick={handleExportDirectory}
                  disabled={filteredEntries.length === 0}
                  className="px-3 py-1.5 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>
          </div>

          {/* Saved Directory Table with Inline Per-Column Filters & Sorting */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                {/* Column Header Row (Sortable) */}
                <tr className="bg-[#B8CDFA] border-b border-[#98b3f2] text-[11px] font-semibold text-slate-900">
                  <th className="py-2.5 px-3 w-12 text-center">#</th>
                  {DIRECTORY_COLUMNS.map((col) => {
                    const isSorted = sortKey === col.key;
                    const isFiltered = Boolean(columnFilters[col.key]);
                    return (
                      <th key={col.key} className={`py-2.5 px-3 ${col.minWidth}`}>
                        <button
                          type="button"
                          onClick={() => handleToggleSort(col.key)}
                          className={`inline-flex items-center gap-1 hover:text-blue-800 transition ${
                            isFiltered ? 'text-blue-800 underline' : ''
                          }`}
                          title={`Sort by ${col.label}`}
                        >
                          <span>{col.label}</span>
                          {isSorted ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-slate-900" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-slate-900" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 text-slate-500" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                  <th className="py-2.5 px-3 min-w-[140px]">
                    <button
                      type="button"
                      onClick={() => handleToggleSort('createdAt')}
                      className={`inline-flex items-center gap-1 hover:text-blue-800 transition ${
                        dateFilter ? 'text-emerald-800 underline' : ''
                      }`}
                      title="Sort by Added Date"
                    >
                      <CalendarDays className="w-3 h-3" />
                      <span>Added Date</span>
                      {sortKey === 'createdAt' ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="w-3 h-3 text-slate-900" />
                        ) : (
                          <ArrowDown className="w-3 h-3 text-slate-900" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-500" />
                      )}
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right w-28">Actions</th>
                </tr>

                {/* Per-Column Filter Row */}
                {showColumnFilters && (
                  <tr className="bg-[#B8CDFA] border-b border-[#98b3f2]">
                    <td className="py-2 px-3 text-center text-[10px] font-semibold text-slate-700">
                      Filter
                    </td>
                    {DIRECTORY_COLUMNS.map((col) => {
                      const opts = columnFilterOptions[col.key];
                      const activeVal = columnFilters[col.key];
                      return (
                        <td key={col.key} className="py-2 px-2">
                          <select
                            value={activeVal}
                            onChange={(e) =>
                              handleColumnFilterChange(col.key, e.target.value)
                            }
                            aria-label={`Filter by ${col.label}`}
                            className={`w-full px-2 py-1 text-[11px] rounded-md border focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                              activeVal
                                ? 'bg-blue-50 border-blue-300 text-blue-800 font-semibold'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <option value="">
                              All {col.label} ({opts.values.length})
                            </option>
                            {opts.hasBlank && (
                              <option value={BLANK_SENTINEL}>(Blank / Empty)</option>
                            )}
                            {opts.values.map((val) => (
                              <option key={val} value={val}>
                                {val}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    })}
                    <td className="py-2 px-2">
                      <select
                        value={dateFilter}
                        onChange={(e) => setDateFilter(e.target.value)}
                        aria-label="Filter by Added Date"
                        className={`w-full px-2 py-1 text-[11px] rounded-md border focus:outline-none focus:ring-2 focus:ring-emerald-500 ${
                          dateFilter
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <option value="">All Dates ({availableDateKeys.length})</option>
                        <option value={TODAY_FILTER_SENTINEL}>
                          Today · Newly Added ({newlyAddedTodayCount})
                        </option>
                        {availableDateKeys.map((dk) => (
                          <option key={dk} value={dk}>
                            {formatDateKeyLabel(dk)}
                            {dk === todayDateKey ? ' (Today)' : ''}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3 text-right">
                      {activeColumnFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setColumnFilters(EMPTY_COLUMN_FILTERS);
                            setDateFilter('');
                          }}
                          className="text-[11px] font-semibold text-blue-800 hover:text-blue-950 underline whitespace-nowrap"
                        >
                          Reset
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </thead>

              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredEntries.length === 0 ? (
                  <tr>
                    <td colSpan={DIRECTORY_COLUMNS.length + 3} className="px-6 py-12 text-center">
                      <MapPin className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-slate-700">
                        {locationDirectory.length === 0
                          ? 'No locations saved in Location Directory yet'
                          : 'No locations match the selected column filters'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                        {locationDirectory.length === 0
                          ? 'Use the bulk table form above to enter one or more villages and save them together.'
                          : 'Try clearing one or more column filters or adjusting your search query.'}
                      </p>
                      {hasAnyFilter && (
                        <button
                          type="button"
                          onClick={handleClearAllFilters}
                          className="mt-3 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition"
                        >
                          Clear All Filters
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((entry, idx) => {
                    const isNewlyAddedToday =
                      Boolean(entry.createdAt) &&
                      getLocalDateKey(entry.createdAt) === todayDateKey;
                    const formattedDate = formatEntryDate(entry.createdAt);

                    return (
                      <tr
                        key={entry.id}
                        className={`transition-colors ${
                          editingId === entry.id
                            ? 'bg-blue-50/60 hover:bg-blue-50/80'
                            : isNewlyAddedToday
                              ? 'bg-emerald-50/45 hover:bg-emerald-50/75 border-l-2 border-l-emerald-500'
                              : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">
                          {entry.stateName || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {entry.districtName || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {entry.tehsilName || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {entry.blockName || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {entry.clusterName || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {entry.gramPanchayat || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{entry.villageName || '—'}</span>
                            {isNewlyAddedToday && (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold whitespace-nowrap"
                                title={`Added today (${formattedDate})`}
                              >
                                <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                <span>Newly Added</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {isNewlyAddedToday ? (
                            <div className="flex flex-col">
                              <span className="text-[11px] font-semibold text-emerald-800 font-mono tabular-nums">
                                {formattedDate}
                              </span>
                              <span className="text-[10px] font-medium text-emerald-600">
                                Added Today
                              </span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {formattedDate}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(entry)}
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                              title="View location details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {canEditEntry(entry) && (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(entry)}
                                className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded transition"
                                title="Edit location"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isManagerOrAbove && (
                              <button
                                type="button"
                                disabled={deletingId === entry.id}
                                onClick={() => setDeleteTarget(entry)}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-50 rounded inline-flex items-center gap-0.5 transition"
                                title="Delete location (requires Math CAPTCHA)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <CaptchaLockIndicator size="xs" />
                              </button>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal with Math CAPTCHA */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleConfirmDelete();
            }}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Confirm Location Directory Deletion
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Are you sure you want to permanently delete{' '}
                  <strong className="text-slate-900">
                    {deleteTarget.villageName || 'this location'}
                  </strong>
                  {[
                    deleteTarget.gramPanchayat,
                    deleteTarget.blockName,
                    deleteTarget.districtName,
                    deleteTarget.stateName,
                  ]
                    .filter(Boolean)
                    .length > 0 && (
                    <>
                      {' '}
                      (
                      {[
                        deleteTarget.gramPanchayat,
                        deleteTarget.blockName,
                        deleteTarget.districtName,
                        deleteTarget.stateName,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      )
                    </>
                  )}
                  ? This action cannot be undone.
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Math CAPTCHA Box */}
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="loc-dir-delete-math-captcha-input"
                  className="text-xs font-semibold text-slate-700"
                >
                  Solve Math CAPTCHA to unlock Delete
                </label>
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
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
                  id="loc-dir-delete-math-captcha-input"
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  autoComplete="off"
                  disabled={Boolean(deletingId)}
                  value={deleteCaptchaInput}
                  onChange={(e) => {
                    setDeleteCaptchaInput(e.target.value);
                    if (deleteCaptchaError) setDeleteCaptchaError(null);
                  }}
                  placeholder="Enter answer"
                  className={`flex-1 px-3 py-2 border rounded-lg text-sm font-mono tabular-nums bg-white focus:outline-none focus:ring-2 ${
                    deleteCaptchaInput.trim() === ''
                      ? 'border-slate-300 focus:ring-blue-500'
                      : isDeleteCaptchaSolved
                        ? 'border-emerald-400 text-emerald-800 focus:ring-emerald-500'
                        : 'border-rose-300 text-rose-800 focus:ring-rose-500'
                  }`}
                />
              </div>

              {deleteCaptchaInput.trim() !== '' && isDeleteCaptchaSolved && (
                <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  CAPTCHA verified — you can proceed with deletion.
                </p>
              )}
              {deleteCaptchaError && (
                <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {deleteCaptchaError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(deletingId) || !isDeleteCaptchaSolved}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingId ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      <RecordDetailModal
        isOpen={Boolean(viewingRecord)}
        title="Location Directory Record"
        subtitle={
          viewingRecord
            ? `${viewingRecord.villageName} · ${viewingRecord.districtName}, ${viewingRecord.stateName}`
            : undefined
        }
        record={viewingRecord}
        onClose={() => setViewingRecord(null)}
        canEdit={Boolean(viewingRecord && canEditEntry(viewingRecord))}
        onEdit={
          viewingRecord
            ? () => {
                const target = viewingRecord;
                setViewingRecord(null);
                handleStartEdit(target);
              }
            : undefined
        }
      />
        </>
      )}
    </div>
  );
}
