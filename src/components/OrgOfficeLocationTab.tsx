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
import type { OrgOfficeLocationEntry } from '../types';
import {
  createOrgOfficeLocationEntriesBatch,
  deleteOrgOfficeLocationEntry,
  updateOrgOfficeLocationEntry,
} from '../db/orgOfficeLocations';
import { resolveTenantAdminUid } from '../db/users';
import {
  INDIA_STATES_AND_UTS,
  getReferenceDistrictsForState,
} from '../data/indiaLocations';
import { DropdownManagerButton } from './FormFieldControls';
import RecordDetailModal from './RecordDetailModal';
import { formatApiUserMessage } from '../lib/firebase';
import { sortByEntryOrder } from '../lib/geoHierarchy';

interface OrgOfficeLocationTabProps {
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideSummaryTable?: boolean;
  hideEntryForm?: boolean;
  onShowEntryForm?: () => void;
}

interface OrgOfficeDraftRow {
  rowKey: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  cityTownName: string;
}

type ColumnKey = 'stateName' | 'districtName' | 'tehsilName' | 'blockName' | 'cityTownName';
type DropdownColumnKey = 'stateName' | 'districtName' | 'tehsilName' | 'blockName';
type SortKey = ColumnKey | 'createdAt';
type ColumnFilters = Record<ColumnKey, string>;

const EMPTY_COLUMN_FILTERS: ColumnFilters = {
  stateName: '',
  districtName: '',
  tehsilName: '',
  blockName: '',
  cityTownName: '',
};

const BLANK_SENTINEL = '__BLANK__';
const TODAY_FILTER_SENTINEL = '__TODAY__';

const ORG_OFFICE_COLUMNS: Array<{
  key: ColumnKey;
  fieldKey?: string;
  label: string;
  minWidth: string;
  required?: boolean;
}> = [
  {
    key: 'stateName',
    fieldKey: 'org_office_state_name',
    label: 'State',
    minWidth: 'min-w-[165px]',
    required: true,
  },
  {
    key: 'districtName',
    fieldKey: 'org_office_district_name',
    label: 'District',
    minWidth: 'min-w-[165px]',
    required: true,
  },
  {
    key: 'tehsilName',
    fieldKey: 'org_office_tehsil_name',
    label: 'Tehsil',
    minWidth: 'min-w-[145px]',
    required: false,
  },
  {
    key: 'blockName',
    fieldKey: 'org_office_block_name',
    label: 'Block',
    minWidth: 'min-w-[145px]',
    required: false,
  },
  {
    key: 'cityTownName',
    label: 'City / HQ Place',
    minWidth: 'min-w-[160px]',
    required: false,
  },
];

const DROPDOWN_COLUMNS = ORG_OFFICE_COLUMNS.filter(
  (c): c is typeof c & { key: DropdownColumnKey; fieldKey: string } => Boolean(c.fieldKey)
);

let rowCounter = 1;
function nextRowKey(): string {
  rowCounter += 1;
  return `org_office_row_${Date.now()}_${rowCounter}`;
}

function createDraftRow(seed?: Partial<OrgOfficeDraftRow>): OrgOfficeDraftRow {
  return {
    rowKey: nextRowKey(),
    stateName: seed?.stateName ?? '',
    districtName: seed?.districtName ?? '',
    tehsilName: seed?.tehsilName ?? '',
    blockName: seed?.blockName ?? '',
    cityTownName: seed?.cityTownName ?? '',
  };
}

function createInitialDraftRows(): OrgOfficeDraftRow[] {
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

function buildOrgOfficeSignature(loc: {
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  cityTownName: string;
}): string {
  return [loc.stateName, loc.districtName, loc.tehsilName, loc.blockName, loc.cityTownName]
    .map((v) => normalizeText(v))
    .join('|');
}

function isRowTouched(row: OrgOfficeDraftRow): boolean {
  return Boolean(
    row.stateName.trim() ||
      row.districtName.trim() ||
      row.tehsilName.trim() ||
      row.blockName.trim() ||
      row.cityTownName.trim()
  );
}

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

export default function OrgOfficeLocationTab({
  onExportCSV,
  hideSummaryTable = false,
  hideEntryForm = false,
  onShowEntryForm,
}: OrgOfficeLocationTabProps) {
  const { profile, permissions } = useAuth();
  const {
    orgOfficeLocations,
    canManageDropdowns,
    getCustomOptionsForField,
    addDropdownOption,
    removeDropdownOption,
  } = usePortalConfig();

  const [draftRows, setDraftRows] = useState<OrgOfficeDraftRow[]>(() =>
    createInitialDraftRows()
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OrgOfficeLocationEntry | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState<{ expression: string; answer: number }>(() =>
    generateDeleteMathCaptcha()
  );
  const [deleteCaptchaInput, setDeleteCaptchaInput] = useState('');
  const [deleteCaptchaError, setDeleteCaptchaError] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<OrgOfficeLocationEntry | null>(null);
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

  const [addingColumnKey, setAddingColumnKey] = useState<DropdownColumnKey | null>(null);
  const [newColumnOptionValue, setNewColumnOptionValue] = useState('');
  const [columnOptionError, setColumnOptionError] = useState<string | null>(null);
  const [savingColumnOption, setSavingColumnOption] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [showColumnFilters, setShowColumnFilters] = useState(true);
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(EMPTY_COLUMN_FILTERS);
  const [dateFilter, setDateFilter] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [todayDateKey, setTodayDateKey] = useState<string>(() => getLocalDateKey(new Date()));

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const nextKey = getLocalDateKey(new Date());
      setTodayDateKey((prev) => (prev === nextKey ? prev : nextKey));
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const todayFormatted = useMemo(() => formatDateKeyLabel(todayDateKey), [todayDateKey]);

  const isManagerOrAbove = Boolean(
    profile &&
      permissions?.canCreateRecords &&
      (profile.role === 'admin' ||
        profile.role === 'state_incharge' ||
        profile.role === 'project_manager')
  );

  const orderedDirectory = useMemo(
    () => sortByEntryOrder(orgOfficeLocations),
    [orgOfficeLocations]
  );

  const customStates = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('org_office_state_name')),
    [getCustomOptionsForField]
  );
  const customDistricts = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('org_office_district_name')),
    [getCustomOptionsForField]
  );
  const customTehsils = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('org_office_tehsil_name')),
    [getCustomOptionsForField]
  );
  const customBlocks = useMemo(
    () => sortByEntryOrder(getCustomOptionsForField('org_office_block_name')),
    [getCustomOptionsForField]
  );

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

  const districtOptionsByState = useMemo(() => {
    const map = new Map<string, string[]>();
    const uniqueStates = dedupeList(draftRows.map((r) => r.stateName));
    const customDistrictVals = customDistricts.map((o) => o.value);
    for (const st of uniqueStates) {
      const refForState = getReferenceDistrictsForState(st);
      const savedForState = orderedDirectory
        .filter((e) => e.stateName.toLowerCase() === st.toLowerCase())
        .map((e) => e.districtName);
      map.set(st, dedupeList([...savedForState, ...customDistrictVals, ...refForState]));
    }
    return map;
  }, [draftRows, orderedDirectory, customDistricts]);

  const activeAddColumnMeta = useMemo(
    () => DROPDOWN_COLUMNS.find((c) => c.key === addingColumnKey) || null,
    [addingColumnKey]
  );

  const activeAddCustomOptions = useMemo(
    () => (activeAddColumnMeta ? getCustomOptionsForField(activeAddColumnMeta.fieldKey) : []),
    [activeAddColumnMeta, getCustomOptionsForField]
  );

  const existingColumnValueSets = useMemo<Record<DropdownColumnKey, Set<string>>>(() => {
    const activeStates = dedupeList([
      ...draftRows.map((r) => r.stateName),
      ...orgOfficeLocations.map((e) => e.stateName),
    ]);
    const refDistricts = activeStates.flatMap((st) => getReferenceDistrictsForState(st));

    return {
      stateName: new Set(
        [
          ...INDIA_STATES_AND_UTS,
          ...customStates.map((o) => o.value),
          ...orgOfficeLocations.map((e) => e.stateName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
      districtName: new Set(
        [
          ...refDistricts,
          ...customDistricts.map((o) => o.value),
          ...orgOfficeLocations.map((e) => e.districtName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
      tehsilName: new Set(
        [
          ...customTehsils.map((o) => o.value),
          ...orgOfficeLocations.map((e) => e.tehsilName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
      blockName: new Set(
        [
          ...customBlocks.map((o) => o.value),
          ...orgOfficeLocations.map((e) => e.blockName),
        ]
          .map(normalizeText)
          .filter(Boolean)
      ),
    };
  }, [
    draftRows,
    orgOfficeLocations,
    customStates,
    customDistricts,
    customTehsils,
    customBlocks,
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
      prev.map((r) => (normalizeText(r[colKey]) === normVal ? { ...r, [colKey]: '' } : r))
    );
  };

  const existingSignatures = useMemo(() => {
    const set = new Set<string>();
    for (const entry of orgOfficeLocations) {
      if (editingId && entry.id === editingId) continue;
      set.add(buildOrgOfficeSignature(entry));
    }
    return set;
  }, [orgOfficeLocations, editingId]);

  const rowDiagnostics = useMemo(() => {
    const seenBatchSigs = new Map<string, number>();
    const map = new Map<
      string,
      { status: 'ready' | 'blank' | 'incomplete' | 'duplicate'; message?: string }
    >();

    draftRows.forEach((row, index) => {
      const hasState = Boolean(row.stateName.trim());
      const hasDistrict = Boolean(row.districtName.trim());

      if (!editingId && !isRowTouched(row)) {
        map.set(row.rowKey, { status: 'blank' });
        return;
      }

      if (!hasState || !hasDistrict) {
        const missing: string[] = [];
        if (!hasState) missing.push('State');
        if (!hasDistrict) missing.push('District');
        map.set(row.rowKey, {
          status: 'incomplete',
          message: `Missing ${missing.join(', ')}`,
        });
        return;
      }

      const fullSig = buildOrgOfficeSignature(row);
      if (existingSignatures.has(fullSig)) {
        map.set(row.rowKey, {
          status: 'duplicate',
          message: 'Exact Organization / Office location already exists',
        });
        return;
      }

      const dupRow = seenBatchSigs.get(fullSig);
      if (dupRow !== undefined) {
        map.set(row.rowKey, {
          status: 'duplicate',
          message: `Duplicate of Row #${dupRow}`,
        });
        return;
      }

      seenBatchSigs.set(fullSig, index + 1);
      map.set(row.rowKey, { status: 'ready' });
    });
    return map;
  }, [draftRows, editingId, existingSignatures]);

  const readyRowsCount = useMemo(
    () => draftRows.filter((r) => rowDiagnostics.get(r.rowKey)?.status === 'ready').length,
    [draftRows, rowDiagnostics]
  );
  const duplicateRowsCount = useMemo(
    () => draftRows.filter((r) => rowDiagnostics.get(r.rowKey)?.status === 'duplicate').length,
    [draftRows, rowDiagnostics]
  );
  const incompleteRowsCount = useMemo(
    () => draftRows.filter((r) => rowDiagnostics.get(r.rowKey)?.status === 'incomplete').length,
    [draftRows, rowDiagnostics]
  );

  const updateDraftCell = (rowKey: string, field: ColumnKey, value: string) => {
    setDraftRows((prev) =>
      prev.map((row) => {
        if (row.rowKey !== rowKey) return row;
        if (field === 'stateName') {
          const validRef = value ? getReferenceDistrictsForState(value) : [];
          const savedDist = orgOfficeLocations
            .filter((e) => e.stateName.toLowerCase() === value.toLowerCase())
            .map((e) => e.districtName);
          const customDist = customDistricts.map((o) => o.value);
          const combined = new Set(
            [...validRef, ...savedDist, ...customDist].map((d) => d.toLowerCase())
          );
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
      const seed: Partial<OrgOfficeDraftRow> = last
        ? {
            stateName: last.stateName,
            districtName: last.districtName,
            tehsilName: last.tehsilName,
            blockName: last.blockName,
            cityTownName: '',
          }
        : {};
      return [...prev, ...Array.from({ length: count }, () => createDraftRow(seed))];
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
        cityTownName: '',
      });
      const next = [...prev];
      next.splice(idx + 1, 0, cloned);
      return next;
    });
  };

  const handleRemoveRow = (rowKey: string) => {
    if (editingId) return;
    setDraftRows((prev) => {
      if (prev.length <= 1) return [createDraftRow()];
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
          'Organization & Office Location entry is restricted to Project Manager level and above.',
      });
      return;
    }

    if (editingId) {
      const row = draftRows[0];
      if (!row) return;
      const diag = rowDiagnostics.get(row.rowKey);
      if (diag?.status === 'incomplete' || !row.stateName.trim() || !row.districtName.trim()) {
        setNotice({
          type: 'error',
          message: 'State and District are mandatory for Organization & Office locations.',
        });
        return;
      }
      if (diag?.status === 'duplicate') {
        setNotice({
          type: 'error',
          message: `This Organization / Office location (${row.districtName.trim()}, ${row.stateName.trim()}) already exists.`,
        });
        return;
      }

      setSaving(true);
      setNotice(null);
      try {
        await updateOrgOfficeLocationEntry(editingId, {
          stateName: row.stateName.trim(),
          districtName: row.districtName.trim(),
          tehsilName: row.tehsilName.trim(),
          blockName: row.blockName.trim(),
          cityTownName: row.cityTownName.trim(),
        });
        setNotice({
          type: 'success',
          message: `Updated "${row.districtName.trim()}, ${row.stateName.trim()}" in Organizations & Office Locations.`,
        });
        setEditingId(null);
        setDraftRows(createInitialDraftRows());
      } catch (err: unknown) {
        setNotice({
          type: 'error',
          message: formatApiUserMessage(
            err,
            'Could not update Organization / Office location right now.'
          ),
        });
      } finally {
        setSaving(false);
      }
      return;
    }

    const touchedRows = draftRows.filter((r) => isRowTouched(r));
    if (touchedRows.length === 0) {
      setNotice({
        type: 'error',
        message:
          'Please enter at least one Organization / Office location row (State and District are mandatory).',
      });
      return;
    }

    const incompleteRows = touchedRows.filter(
      (r) => rowDiagnostics.get(r.rowKey)?.status === 'incomplete'
    );
    if (incompleteRows.length > 0) {
      setNotice({
        type: 'error',
        message: `${incompleteRows.length} row(s) are incomplete. State and District are mandatory on every filled row.`,
      });
      return;
    }

    const duplicateRows = touchedRows.filter(
      (r) => rowDiagnostics.get(r.rowKey)?.status === 'duplicate'
    );
    if (duplicateRows.length > 0) {
      setNotice({
        type: 'error',
        message: `${duplicateRows.length} row(s) are duplicates. Please fix or remove duplicate rows before saving.`,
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
      await createOrgOfficeLocationEntriesBatch(
        rowsToSave.map((r) => ({
          ownerAdminUid: tenantAdminUid,
          stateName: r.stateName.trim(),
          districtName: r.districtName.trim(),
          tehsilName: r.tehsilName.trim(),
          blockName: r.blockName.trim(),
          cityTownName: r.cityTownName.trim(),
          createdByUid: profile.uid,
          createdByEmail: profile.email,
        }))
      );

      setDraftRows(createInitialDraftRows());
      setNotice({
        type: 'success',
        message:
          rowsToSave.length === 1
            ? `Saved "${rowsToSave[0].districtName.trim()}, ${rowsToSave[0].stateName.trim()}" for Organization & Office creation.`
            : `Saved ${rowsToSave.length} location(s) for Organization & Office creation.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: formatApiUserMessage(
          err,
          'Could not save Organization & Office locations right now.'
        ),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (entry: OrgOfficeLocationEntry) => {
    if (!isManagerOrAbove) {
      setNotice({
        type: 'error',
        message:
          'Only Project Manager, State Incharge, or Admin can edit Organization & Office locations.',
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
        cityTownName: entry.cityTownName,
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
    const targetLabel = `${deleteTarget.districtName}, ${deleteTarget.stateName}`;
    setDeletingId(targetId);
    setDeleteCaptchaError(null);
    setNotice(null);
    try {
      await deleteOrgOfficeLocationEntry(targetId);
      if (editingId === targetId) {
        resetForm();
      }
      setDeleteTarget(null);
      setNotice({
        type: 'success',
        message: `Organization / Office location "${targetLabel}" deleted.`,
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

  const activeColumnFilterCount = useMemo(
    () => Object.values(columnFilters).filter(Boolean).length + (dateFilter ? 1 : 0),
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
      orgOfficeLocations.filter(
        (entry) => Boolean(entry.createdAt) && getLocalDateKey(entry.createdAt) === todayDateKey
      ).length,
    [orgOfficeLocations, todayDateKey]
  );

  const availableDateKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const entry of orgOfficeLocations) {
      const k = getLocalDateKey(entry.createdAt);
      if (k) keys.add(k);
    }
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [orgOfficeLocations]);

  const columnFilterOptions = useMemo(() => {
    const result: Record<ColumnKey, { values: string[]; hasBlank: boolean }> = {
      stateName: { values: [], hasBlank: false },
      districtName: { values: [], hasBlank: false },
      tehsilName: { values: [], hasBlank: false },
      blockName: { values: [], hasBlank: false },
      cityTownName: { values: [], hasBlank: false },
    };

    const q = searchQuery.trim().toLowerCase();

    for (const col of ORG_OFFICE_COLUMNS) {
      const subset = orderedDirectory.filter((entry) => {
        for (const other of ORG_OFFICE_COLUMNS) {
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
            entry.cityTownName.toLowerCase().includes(q);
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

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = orgOfficeLocations.filter((entry) => {
      for (const col of ORG_OFFICE_COLUMNS) {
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
        entry.cityTownName.toLowerCase().includes(q) ||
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
  }, [orgOfficeLocations, searchQuery, columnFilters, dateFilter, todayDateKey, sortKey, sortDir]);

  const summaryStats = useMemo(() => {
    const states = new Set<string>();
    const districts = new Set<string>();
    const tehsils = new Set<string>();
    const blocks = new Set<string>();
    for (const row of filteredEntries) {
      if (row.stateName) states.add(row.stateName.toLowerCase());
      if (row.districtName) districts.add(row.districtName.toLowerCase());
      if (row.tehsilName) tehsils.add(row.tehsilName.toLowerCase());
      if (row.blockName) blocks.add(row.blockName.toLowerCase());
    }
    return {
      total: filteredEntries.length,
      states: states.size,
      districts: districts.size,
      tehsils: tehsils.size,
      blocks: blocks.size,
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
        'City / HQ Place': entry.cityTownName,
        'Added Date': formatEntryDate(entry.createdAt),
        'Entry Mark': isToday ? 'Newly Added' : 'Saved',
        'Recorded By': entry.createdByEmail,
        'Created At': entry.createdAt,
      };
    });
    onExportCSV(rows, 'Org_and_Office_Locations_Directory');
  };

  return (
    <div className="space-y-6">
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

      {!hideEntryForm && !isManagerOrAbove && (
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />
          <span>
            Organization & Office Location management is restricted to{' '}
            <strong>Project Manager level and above</strong> (Admin, State Incharge, Project Manager).
            You can browse and filter saved locations below.
          </span>
        </div>
      )}

      {!hideEntryForm && isManagerOrAbove && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-indigo-200 flex flex-wrap items-center justify-between gap-3 bg-indigo-50/90">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white text-indigo-700 flex items-center justify-center shrink-0 shadow-xs">
                <Building2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  {editingId
                    ? 'Edit Organization / Office Location'
                    : 'Organizations & Office Locations — Bulk Entry Form'}
                </h3>
                <p className="text-xs text-slate-700 mt-0.5">
                  {editingId
                    ? 'Update State, District, or optional Tehsil/Block/City for this Organization or Office location.'
                    : 'State & District are mandatory (Tehsil, Block & City/HQ Place are optional). Linked exclusively to New Organization & New Office creation.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!editingId && (
                <>
                  <button
                    type="button"
                    onClick={() => handleAddRows(1)}
                    className="px-3 py-1.5 bg-indigo-100 hover:bg-indigo-200 text-indigo-800 border border-indigo-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Row</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddRows(5)}
                    className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <CopyPlus className="w-3.5 h-3.5" />
                    <span>+5 Rows</span>
                  </button>
                  {draftRows.length > 1 && (
                    <button
                      type="button"
                      onClick={handleCopyFirstHierarchyDown}
                      className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Row 1 Down</span>
                    </button>
                  )}
                </>
              )}
              <DropdownManagerButton
                formTitle="Organizations & Office Location Dropdowns"
                fields={[
                  { fieldKey: 'org_office_state_name', label: 'State' },
                  { fieldKey: 'org_office_district_name', label: 'District' },
                  { fieldKey: 'org_office_tehsil_name', label: 'Tehsil' },
                  { fieldKey: 'org_office_block_name', label: 'Block' },
                ]}
              />
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  {canManageDropdowns && (
                    <tr className="bg-slate-50/90 border-b border-slate-200/80">
                      <th className="py-1.5 px-3 w-10" />
                      {ORG_OFFICE_COLUMNS.map((col) => {
                        if (!col.fieldKey) {
                          return <th key={col.key} className={`py-1.5 px-2.5 ${col.minWidth}`} />;
                        }
                        const colKey = col.key as DropdownColumnKey;
                        const isOpen = addingColumnKey === colKey;
                        return (
                          <th key={col.key} className={`py-1.5 px-2.5 ${col.minWidth}`}>
                            <button
                              type="button"
                              onClick={() => {
                                setAddingColumnKey((prev) => (prev === colKey ? null : colKey));
                                setNewColumnOptionValue('');
                                setColumnOptionError(null);
                              }}
                              className={`text-[11px] font-semibold inline-flex items-center gap-1 px-2 py-1 rounded-md border transition whitespace-nowrap ${
                                isOpen
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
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

                  {canManageDropdowns && activeAddColumnMeta && (
                    <tr className="bg-indigo-50/70 border-b border-indigo-200">
                      <td colSpan={editingId ? 6 : 7} className="px-4 py-3">
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-indigo-900">
                              Add Option for {activeAddColumnMeta.label}
                            </span>
                            <span className="text-[11px] text-indigo-700">
                              Duplicate entries blocked automatically · Separate multiple values with commas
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
                                  : 'border-indigo-200 focus:ring-indigo-500'
                              }`}
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={savingColumnOption || !newColumnOptionValue.trim()}
                              onClick={() => void handleSaveHeaderOption()}
                              className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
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
                            <div className="pt-2 border-t border-indigo-200/70">
                              <p className="text-[11px] font-semibold text-indigo-800 mb-1.5">
                                Added {activeAddColumnMeta.label} Options ({activeAddCustomOptions.length})
                              </p>
                              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                                {activeAddCustomOptions.map((item) => (
                                  <span
                                    key={item.id}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-indigo-200 rounded-md text-xs text-slate-700 font-medium"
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

                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2.5 px-3 w-10 text-center">#</th>
                    {ORG_OFFICE_COLUMNS.map((col) => (
                      <th key={col.key} className={`py-2.5 px-2.5 ${col.minWidth}`}>
                        {col.label}{' '}
                        {col.required ? (
                          <span className="text-rose-500">*</span>
                        ) : (
                          <span className="text-[10px] font-normal text-slate-400">(Optional)</span>
                        )}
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

                    const dirByDistrict = orderedDirectory.filter(
                      (e) =>
                        (!row.stateName ||
                          normalizeText(e.stateName) === normalizeText(row.stateName)) &&
                        (!row.districtName ||
                          normalizeText(e.districtName) === normalizeText(row.districtName))
                    );
                    const rowTehsilChoices = dedupeList([
                      ...(row.districtName ? dirByDistrict.map((e) => e.tehsilName) : tehsilOptions),
                      ...customTehsils.map((o) => o.value),
                      row.tehsilName,
                    ]);

                    const dirByTehsil = dirByDistrict.filter(
                      (e) =>
                        !row.tehsilName ||
                        normalizeText(e.tehsilName) === normalizeText(row.tehsilName)
                    );
                    const rowBlockChoices = dedupeList([
                      ...(row.districtName || row.tehsilName
                        ? dirByTehsil.map((e) => e.blockName)
                        : blockOptions),
                      ...customBlocks.map((o) => o.value),
                      row.blockName,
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
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                            className={`w-full px-2.5 py-1.5 text-xs bg-white border rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                              diag?.status === 'duplicate'
                                ? 'border-rose-400 text-rose-900 font-semibold'
                                : diag?.status === 'incomplete'
                                  ? 'border-amber-400'
                                  : 'border-slate-200'
                            }`}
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
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            <option value="">-- Optional Tehsil --</option>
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
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            <option value="">-- Optional Block --</option>
                            {rowBlockChoices.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2 px-2 align-top">
                          <input
                            type="text"
                            value={row.cityTownName}
                            onChange={(e) =>
                              updateDraftCell(row.rowKey, 'cityTownName', e.target.value)
                            }
                            placeholder="Optional city / HQ place"
                            aria-label={`Row ${idx + 1} City / HQ Place`}
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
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
                                className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded transition"
                                title="Insert row below with same State, District, Tehsil & Block"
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

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                {!editingId && (
                  <button
                    type="button"
                    onClick={() => handleAddRows(1)}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 transition"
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
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {saving
                      ? 'Saving...'
                      : editingId
                        ? 'Update Location'
                        : readyRowsCount > 1
                          ? `Save ${readyRowsCount} Org/Office Locations`
                          : 'Save Org/Office Location'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-indigo-200 bg-indigo-50/90 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white text-indigo-700 flex items-center justify-center shrink-0 shadow-xs">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Saved Organizations & Office Locations
                </h3>
                <p className="text-xs text-slate-700 mt-0.5">
                  Powers Organization Headquarters & New Office creation · Same-date entries ({todayFormatted}) are marked{' '}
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
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Newly Added Today ({newlyAddedTodayCount})</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
            {[
              {
                label: hasAnyFilter ? 'Matching Rows' : 'Saved Entries',
                value: summaryStats.total,
                accent: 'text-indigo-700',
              },
              { label: 'States', value: summaryStats.states, accent: 'text-slate-900' },
              { label: 'Districts', value: summaryStats.districts, accent: 'text-slate-900' },
              { label: 'Tehsils', value: summaryStats.tehsils, accent: 'text-slate-900' },
              { label: 'Blocks', value: summaryStats.blocks, accent: 'text-slate-900' },
            ].map((metric) => (
              <div key={metric.label} className="px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500 truncate">{metric.label}</p>
                <p className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${metric.accent}`}>
                  {metric.value}
                </p>
              </div>
            ))}
          </div>

          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              <div className="flex-1 min-w-[210px] max-w-sm flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Org / Office locations..."
                    className="w-full pl-3 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowColumnFilters((prev) => !prev)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
                  showColumnFilters || activeColumnFilterCount > 0
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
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
                Showing {filteredEntries.length} of {orgOfficeLocations.length}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hideEntryForm && onShowEntryForm && isManagerOrAbove && (
                <button
                  type="button"
                  onClick={onShowEntryForm}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Org/Office Locations</span>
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

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-indigo-50 border-b border-indigo-200 text-[11px] font-semibold text-slate-900">
                  <th className="py-2.5 px-3 w-12 text-center">#</th>
                  {ORG_OFFICE_COLUMNS.map((col) => {
                    const isSorted = sortKey === col.key;
                    const isFiltered = Boolean(columnFilters[col.key]);
                    return (
                      <th key={col.key} className={`py-2.5 px-3 ${col.minWidth}`}>
                        <button
                          type="button"
                          onClick={() => handleToggleSort(col.key)}
                          className={`inline-flex items-center gap-1 hover:text-indigo-800 transition ${
                            isFiltered ? 'text-indigo-800 underline' : ''
                          }`}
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
                      className={`inline-flex items-center gap-1 hover:text-indigo-800 transition ${
                        dateFilter ? 'text-emerald-800 underline' : ''
                      }`}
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

                {showColumnFilters && (
                  <tr className="bg-indigo-50/70 border-b border-indigo-200">
                    <td className="py-2 px-3 text-center text-[10px] font-semibold text-slate-700">
                      Filter
                    </td>
                    {ORG_OFFICE_COLUMNS.map((col) => {
                      const opts = columnFilterOptions[col.key];
                      const activeVal = columnFilters[col.key];
                      return (
                        <td key={col.key} className="py-2 px-2">
                          <select
                            value={activeVal}
                            onChange={(e) => handleColumnFilterChange(col.key, e.target.value)}
                            aria-label={`Filter by ${col.label}`}
                            className={`w-full px-2 py-1 text-[11px] rounded-md border focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                              activeVal
                                ? 'bg-indigo-50 border-indigo-300 text-indigo-800 font-semibold'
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
                          className="text-[11px] font-semibold text-indigo-800 hover:text-indigo-950 underline whitespace-nowrap"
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
                    <td colSpan={ORG_OFFICE_COLUMNS.length + 3} className="px-6 py-12 text-center">
                      <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-sm font-semibold text-slate-700">
                        {orgOfficeLocations.length === 0
                          ? 'No Organization / Office locations saved yet'
                          : 'No locations match the selected filters'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                        {orgOfficeLocations.length === 0
                          ? 'Add State and District entries above to enable Headquarters & Office selection in Organization and Office Creation.'
                          : 'Try clearing filters or adjusting your search query.'}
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
                            ? 'bg-indigo-50/60 hover:bg-indigo-50/80'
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
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{entry.districtName || '—'}</span>
                            {isNewlyAddedToday && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold whitespace-nowrap">
                                <Sparkles className="w-2.5 h-2.5 shrink-0" />
                                <span>Newly Added</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{entry.tehsilName || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-700">{entry.blockName || '—'}</td>
                        <td className="py-2.5 px-3 text-slate-700">{entry.cityTownName || '—'}</td>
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
                              className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded transition"
                              title="View location details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {isManagerOrAbove && (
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
                  Confirm Org / Office Location Deletion
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Are you sure you want to permanently delete{' '}
                  <strong className="text-slate-900">
                    {deleteTarget.districtName}, {deleteTarget.stateName}
                  </strong>
                  ? This action cannot be undone.
                </p>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="org-office-loc-delete-math-captcha"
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
                  id="org-office-loc-delete-math-captcha"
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
                      ? 'border-slate-300 focus:ring-indigo-500'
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
        title="Organization / Office Location Record"
        subtitle={
          viewingRecord
            ? `${viewingRecord.districtName}, ${viewingRecord.stateName}`
            : undefined
        }
        record={viewingRecord}
        onClose={() => setViewingRecord(null)}
        canEdit={Boolean(viewingRecord && isManagerOrAbove)}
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
    </div>
  );
}
