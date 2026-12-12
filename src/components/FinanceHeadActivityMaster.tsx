/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  FinanceMasterItemType,
  FinanceMasterRecord,
  FinanceMasterStatus,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from './FormFieldControls';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Edit2,
  Filter,
  FolderTree,
  GitBranch,
  Layers,
  ListChecks,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface FinanceHeadActivityMasterProps {
  masters: FinanceMasterRecord[];
  onAdd: (record: FinanceMasterRecord) => void | Promise<void>;
  onUpdate: (record: FinanceMasterRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

type MasterSectionTab = 'budget_head' | 'sub_head' | 'activity' | 'hierarchy';

interface DraftMasterRow {
  tempKey: string;
  code: string;
  name: string;
  categoryType: string;
  parentHeadId: string;
  parentSubHeadId: string;
  unitOfMeasure: string;
  status: FinanceMasterStatus;
  remarks: string;
}

const HEAD_COST_CATEGORIES = [
  'Program Cost',
  'Training & Capacity Building',
  'HR & Staff Honorarium',
  'Agricultural / Field Inputs',
  'Infrastructure & Watershed',
  'Equipment & Capital Assets',
  'Travel & Monitoring',
  'Office & Administration',
  'M&E & Audit',
  'Contingency / Other',
];

const ACTIVITY_UNITS = [
  'Per Event / Session',
  'Per Farmer / Beneficiary',
  'Per Village',
  'Per Hectare / Acre',
  'Per Unit / Kit',
  'Per Month',
  'Per Structure',
  'Lump Sum',
];

function createEmptyDraftRow(
  seed: Partial<DraftMasterRow> = {}
): DraftMasterRow {
  return {
    tempKey: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    code: '',
    name: '',
    categoryType: 'Program Cost',
    parentHeadId: '',
    parentSubHeadId: '',
    unitOfMeasure: 'Per Event / Session',
    status: 'Active',
    remarks: '',
    ...seed,
  };
}

function generateDeleteMathCaptcha(): { expression: string; answer: number } {
  const ops = ['+', '-', '×'] as const;
  const op = ops[Math.floor(Math.random() * ops.length)];
  if (op === '+') {
    const a = Math.floor(Math.random() * 14) + 5;
    const b = Math.floor(Math.random() * 14) + 3;
    return { expression: `${a} + ${b}`, answer: a + b };
  }
  if (op === '-') {
    const a = Math.floor(Math.random() * 15) + 12;
    const b = Math.floor(Math.random() * 10) + 2;
    return { expression: `${a} - ${b}`, answer: a - b };
  }
  const a = Math.floor(Math.random() * 7) + 3;
  const b = Math.floor(Math.random() * 6) + 2;
  return { expression: `${a} × ${b}`, answer: a * b };
}

function nextAutoMasterCode(
  type: FinanceMasterItemType,
  existingCount: number,
  offset = 0
): string {
  const prefix = type === 'budget_head' ? 'BH' : type === 'sub_head' ? 'SH' : 'ACT';
  return `${prefix}-${String(existingCount + offset + 1).padStart(3, '0')}`;
}

export default function FinanceHeadActivityMaster({
  masters,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: FinanceHeadActivityMasterProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [activeSection, setActiveSection] = useState<MasterSectionTab>('budget_head');
  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );

  // Separate tabular draft rows for each creation type
  const [headDraftRows, setHeadDraftRows] = useState<DraftMasterRow[]>(() => [
    createEmptyDraftRow(),
  ]);
  const [subHeadDraftRows, setSubHeadDraftRows] = useState<DraftMasterRow[]>(() => [
    createEmptyDraftRow(),
  ]);
  const [activityDraftRows, setActivityDraftRows] = useState<DraftMasterRow[]>(() => [
    createEmptyDraftRow(),
  ]);

  // Single-row edit state
  const [editingRecord, setEditingRecord] = useState<FinanceMasterRecord | null>(null);
  const [editDraft, setEditDraft] = useState<DraftMasterRow | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  // Register search & filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [filterHeadId, setFilterHeadId] = useState('ALL');
  const [filterSubHeadId, setFilterSubHeadId] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');

  // Delete CAPTCHA modal state
  const [deleteTarget, setDeleteTarget] = useState<{
    record: FinanceMasterRecord;
    linkedChildrenCount: number;
  } | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState(() => generateDeleteMathCaptcha());
  const [deleteAnswer, setDeleteAnswer] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!editingRecord) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingRecord, resolveGeoSelection]);

  // Reset filters when switching tab
  useEffect(() => {
    setFormError(null);
    setSuccessNote(null);
    setSearchQuery('');
    setFilterHeadId('ALL');
    setFilterSubHeadId('ALL');
    setFilterStatus('ALL');
  }, [activeSection]);

  // =========================================================================
  // PARTITIONED MASTER LISTS & LOOKUP MAPS
  // =========================================================================
  const budgetHeads = useMemo(
    () =>
      masters
        .filter((m) => m.itemType === 'budget_head')
        .sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name)),
    [masters]
  );

  const subHeads = useMemo(
    () =>
      masters
        .filter((m) => m.itemType === 'sub_head')
        .sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name)),
    [masters]
  );

  const activities = useMemo(
    () =>
      masters
        .filter((m) => m.itemType === 'activity')
        .sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name)),
    [masters]
  );

  const headById = useMemo(() => {
    const map = new Map<string, FinanceMasterRecord>();
    budgetHeads.forEach((h) => map.set(h.id, h));
    return map;
  }, [budgetHeads]);

  const subHeadById = useMemo(() => {
    const map = new Map<string, FinanceMasterRecord>();
    subHeads.forEach((s) => map.set(s.id, s));
    return map;
  }, [subHeads]);

  const activeBudgetHeads = useMemo(
    () => budgetHeads.filter((h) => h.status !== 'Inactive'),
    [budgetHeads]
  );

  const getSubHeadsForHead = (headId: string, onlyActive = false): FinanceMasterRecord[] => {
    if (!headId) return [];
    return subHeads.filter(
      (s) => s.parentHeadId === headId && (!onlyActive || s.status !== 'Inactive')
    );
  };

  const resolveHeadLabel = (rec: FinanceMasterRecord): string => {
    const live = rec.parentHeadId ? headById.get(rec.parentHeadId) : null;
    if (live) return live.code ? `${live.code} — ${live.name}` : live.name;
    return rec.parentHeadName || '—';
  };

  const resolveSubHeadLabel = (rec: FinanceMasterRecord): string => {
    const live = rec.parentSubHeadId ? subHeadById.get(rec.parentSubHeadId) : null;
    if (live) return live.code ? `${live.code} — ${live.name}` : live.name;
    return rec.parentSubHeadName || '—';
  };

  // =========================================================================
  // GEO METADATA BUILDER
  // =========================================================================
  const buildGeoMeta = (selection: ProjectGeoSelection) => ({
    organizationId: selection.organizationId || undefined,
    organizationName: selection.organizationName || undefined,
    projectId: selection.projectId || undefined,
    projectName: selection.projectName || undefined,
    stateName: selection.stateName || undefined,
    districtName: selection.districtName || undefined,
    tehsilName: selection.tehsilName || undefined,
    blockName: selection.blockName || undefined,
    clusterName: selection.clusterName || undefined,
    villageName: selection.villageName || undefined,
    village: selection.villageName || '',
  });

  // =========================================================================
  // DRAFT TABLE ROW HELPERS
  // =========================================================================
  const currentDraftRows =
    activeSection === 'budget_head'
      ? headDraftRows
      : activeSection === 'sub_head'
        ? subHeadDraftRows
        : activityDraftRows;

  const setCurrentDraftRows =
    activeSection === 'budget_head'
      ? setHeadDraftRows
      : activeSection === 'sub_head'
        ? setSubHeadDraftRows
        : setActivityDraftRows;

  const handleAddDraftRow = () => {
    setFormError(null);
    setCurrentDraftRows((prev) => {
      const last = prev[prev.length - 1];
      return [
        ...prev,
        createEmptyDraftRow({
          parentHeadId:
            activeSection === 'sub_head' || activeSection === 'activity'
              ? last?.parentHeadId || ''
              : '',
          parentSubHeadId: activeSection === 'activity' ? last?.parentSubHeadId || '' : '',
          categoryType: last?.categoryType || 'Program Cost',
          unitOfMeasure: last?.unitOfMeasure || 'Per Event / Session',
        }),
      ];
    });
  };

  const handleUpdateDraftRow = (
    tempKey: string,
    patch: Partial<DraftMasterRow>
  ) => {
    setFormError(null);
    setCurrentDraftRows((prev) =>
      prev.map((row) => {
        if (row.tempKey !== tempKey) return row;
        const next = { ...row, ...patch };
        // If Budget Head changed on an Activity row, clear linked Sub-Head if it no longer belongs
        if (patch.parentHeadId !== undefined && activeSection === 'activity') {
          const validSubs = getSubHeadsForHead(patch.parentHeadId);
          if (!validSubs.some((s) => s.id === next.parentSubHeadId)) {
            next.parentSubHeadId = '';
          }
        }
        return next;
      })
    );
  };

  const handleRemoveDraftRow = (tempKey: string) => {
    setCurrentDraftRows((prev) => {
      const filtered = prev.filter((r) => r.tempKey !== tempKey);
      return filtered.length > 0 ? filtered : [createEmptyDraftRow()];
    });
  };

  const handleResetDraftTable = () => {
    setFormError(null);
    setSuccessNote(null);
    setCurrentDraftRows([createEmptyDraftRow()]);
  };

  // =========================================================================
  // SAVE MULTI-ROW TABULAR ENTRY
  // =========================================================================
  const handleSaveTabularRows = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeSection === 'hierarchy') return;

    setFormError(null);
    setSuccessNote(null);

    const nonEmptyRows = currentDraftRows.filter(
      (r) => r.name.trim() !== '' || r.code.trim() !== '' || r.remarks.trim() !== ''
    );
    if (nonEmptyRows.length === 0) {
      setFormError('Please enter at least one row before saving.');
      return;
    }

    // Validate every filled row
    for (let i = 0; i < nonEmptyRows.length; i++) {
      const row = nonEmptyRows[i];
      const rowNum = i + 1;
      if (!row.name.trim()) {
        setFormError(`Row #${rowNum}: Name is required.`);
        return;
      }
      if (activeSection === 'sub_head' && !row.parentHeadId) {
        setFormError(`Row #${rowNum}: Please select a Linked Budget Head from the dropdown.`);
        return;
      }
      if (activeSection === 'activity') {
        if (!row.parentHeadId) {
          setFormError(`Row #${rowNum}: Please select a Linked Budget Head from the dropdown.`);
          return;
        }
        if (!row.parentSubHeadId) {
          setFormError(`Row #${rowNum}: Please select a Linked Sub-Head from the dropdown.`);
          return;
        }
      }
    }

    const baseCount =
      activeSection === 'budget_head'
        ? budgetHeads.length
        : activeSection === 'sub_head'
          ? subHeads.length
          : activities.length;

    setSubmitting(true);
    try {
      let savedCount = 0;
      for (let i = 0; i < nonEmptyRows.length; i++) {
        const row = nonEmptyRows[i];
        const linkedHead = row.parentHeadId ? headById.get(row.parentHeadId) : null;
        const linkedSubHead = row.parentSubHeadId ? subHeadById.get(row.parentSubHeadId) : null;

        const record: FinanceMasterRecord = {
          id: generateId(),
          createdAt: new Date().toISOString(),
          ...buildGeoMeta(geo),
          itemType: activeSection,
          code: row.code.trim() || nextAutoMasterCode(activeSection, baseCount, i),
          name: row.name.trim(),
          categoryType:
            activeSection === 'budget_head' ? row.categoryType || 'Program Cost' : '',
          parentHeadId: linkedHead ? linkedHead.id : '',
          parentHeadName: linkedHead ? linkedHead.name : '',
          parentSubHeadId: linkedSubHead ? linkedSubHead.id : '',
          parentSubHeadName: linkedSubHead ? linkedSubHead.name : '',
          unitOfMeasure: activeSection === 'activity' ? row.unitOfMeasure || '' : '',
          status: row.status || 'Active',
          remarks: row.remarks.trim(),
        };

        await onAdd(record);
        savedCount += 1;
      }

      setCurrentDraftRows([
        createEmptyDraftRow({
          parentHeadId:
            activeSection === 'sub_head' || activeSection === 'activity'
              ? nonEmptyRows[nonEmptyRows.length - 1]?.parentHeadId || ''
              : '',
          parentSubHeadId:
            activeSection === 'activity'
              ? nonEmptyRows[nonEmptyRows.length - 1]?.parentSubHeadId || ''
              : '',
        }),
      ]);
      setSuccessNote(
        `Saved ${savedCount} ${
          activeSection === 'budget_head'
            ? savedCount === 1
              ? 'Budget Head'
              : 'Budget Heads'
            : activeSection === 'sub_head'
              ? savedCount === 1
                ? 'Sub-Head'
                : 'Sub-Heads'
              : savedCount === 1
                ? 'Activity'
                : 'Activities'
        } successfully.`
      );
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save rows right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // EDIT EXISTING ROW MODAL / FORM
  // =========================================================================
  const startEditing = (rec: FinanceMasterRecord) => {
    setEditingRecord(rec);
    setEditDraft({
      tempKey: rec.id,
      code: rec.code || '',
      name: rec.name || '',
      categoryType: rec.categoryType || 'Program Cost',
      parentHeadId: rec.parentHeadId || '',
      parentSubHeadId: rec.parentSubHeadId || '',
      unitOfMeasure: rec.unitOfMeasure || 'Per Event / Session',
      status: rec.status || 'Active',
      remarks: rec.remarks || '',
    });
    setFormError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord || !editDraft) return;
    if (!editDraft.name.trim()) {
      setFormError('Name is required.');
      return;
    }
    if (editingRecord.itemType === 'sub_head' && !editDraft.parentHeadId) {
      setFormError('Please select a Linked Budget Head.');
      return;
    }
    if (
      editingRecord.itemType === 'activity' &&
      (!editDraft.parentHeadId || !editDraft.parentSubHeadId)
    ) {
      setFormError('Please select both Linked Budget Head and Linked Sub-Head.');
      return;
    }

    const linkedHead = editDraft.parentHeadId ? headById.get(editDraft.parentHeadId) : null;
    const linkedSubHead = editDraft.parentSubHeadId
      ? subHeadById.get(editDraft.parentSubHeadId)
      : null;

    const updated: FinanceMasterRecord = {
      ...editingRecord,
      code: editDraft.code.trim() || editingRecord.code,
      name: editDraft.name.trim(),
      categoryType:
        editingRecord.itemType === 'budget_head'
          ? editDraft.categoryType || 'Program Cost'
          : editingRecord.categoryType,
      parentHeadId: linkedHead ? linkedHead.id : '',
      parentHeadName: linkedHead ? linkedHead.name : '',
      parentSubHeadId: linkedSubHead ? linkedSubHead.id : '',
      parentSubHeadName: linkedSubHead ? linkedSubHead.name : '',
      unitOfMeasure:
        editingRecord.itemType === 'activity' ? editDraft.unitOfMeasure : '',
      status: editDraft.status,
      remarks: editDraft.remarks.trim(),
    };

    setSubmitting(true);
    try {
      await onUpdate(updated);
      setEditingRecord(null);
      setEditDraft(null);
      setFormError(null);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to update entry.');
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // DELETE CAPTCHA HANDLERS
  // =========================================================================
  const openDeleteModal = (record: FinanceMasterRecord) => {
    let linkedChildrenCount = 0;
    if (record.itemType === 'budget_head') {
      linkedChildrenCount =
        subHeads.filter((s) => s.parentHeadId === record.id).length +
        activities.filter((a) => a.parentHeadId === record.id).length;
    } else if (record.itemType === 'sub_head') {
      linkedChildrenCount = activities.filter((a) => a.parentSubHeadId === record.id).length;
    }
    setDeleteTarget({ record, linkedChildrenCount });
    setDeleteCaptcha(generateDeleteMathCaptcha());
    setDeleteAnswer('');
    setDeleteError(null);
  };

  const confirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    if (Number(deleteAnswer.trim()) !== deleteCaptcha.answer) {
      setDeleteError('Incorrect answer. Please solve the math challenge to confirm deletion.');
      setDeleteCaptcha(generateDeleteMathCaptcha());
      setDeleteAnswer('');
      return;
    }
    setDeleting(true);
    try {
      await onDelete(deleteTarget.record.id);
      setDeleteTarget(null);
    } catch (err: any) {
      setDeleteError(err?.message || 'Unable to delete record right now.');
    } finally {
      setDeleting(false);
    }
  };

  // =========================================================================
  // FILTERED TABLES & HIERARCHY ROWS
  // =========================================================================
  const filteredHeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return budgetHeads.filter((h) => {
      if (filterStatus !== 'ALL' && h.status !== filterStatus) return false;
      if (!q) return true;
      return [h.code, h.name, h.categoryType, h.remarks, h.projectName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [budgetHeads, filterStatus, searchQuery]);

  const filteredSubHeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subHeads.filter((s) => {
      if (filterStatus !== 'ALL' && s.status !== filterStatus) return false;
      if (filterHeadId !== 'ALL' && s.parentHeadId !== filterHeadId) return false;
      if (!q) return true;
      return [s.code, s.name, resolveHeadLabel(s), s.remarks, s.projectName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [subHeads, filterStatus, filterHeadId, searchQuery, headById]);

  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activities.filter((a) => {
      if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
      if (filterHeadId !== 'ALL' && a.parentHeadId !== filterHeadId) return false;
      if (filterSubHeadId !== 'ALL' && a.parentSubHeadId !== filterSubHeadId) return false;
      if (!q) return true;
      return [
        a.code,
        a.name,
        resolveHeadLabel(a),
        resolveSubHeadLabel(a),
        a.unitOfMeasure,
        a.remarks,
        a.projectName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [activities, filterStatus, filterHeadId, filterSubHeadId, searchQuery, headById, subHeadById]);

  // Unified Hierarchy mapping rows: every Activity, plus Sub-Heads without activities, plus Heads without sub-heads
  const hierarchyRows = useMemo(() => {
    const rows: Array<{
      key: string;
      headId: string;
      headCode: string;
      headName: string;
      headCategory: string;
      subHeadId: string;
      subHeadCode: string;
      subHeadName: string;
      activityCode: string;
      activityName: string;
      unit: string;
      status: string;
      remarks: string;
    }> = [];

    for (const head of budgetHeads) {
      const childSubs = subHeads.filter((s) => s.parentHeadId === head.id);
      if (childSubs.length === 0) {
        rows.push({
          key: `h_${head.id}`,
          headId: head.id,
          headCode: head.code,
          headName: head.name,
          headCategory: head.categoryType,
          subHeadId: '',
          subHeadCode: '',
          subHeadName: '— (No Sub-Head linked yet)',
          activityCode: '',
          activityName: '—',
          unit: '',
          status: head.status,
          remarks: head.remarks,
        });
        continue;
      }
      for (const sub of childSubs) {
        const childActs = activities.filter((a) => a.parentSubHeadId === sub.id);
        if (childActs.length === 0) {
          rows.push({
            key: `s_${sub.id}`,
            headId: head.id,
            headCode: head.code,
            headName: head.name,
            headCategory: head.categoryType,
            subHeadId: sub.id,
            subHeadCode: sub.code,
            subHeadName: sub.name,
            activityCode: '',
            activityName: '— (No Activity linked yet)',
            unit: '',
            status: sub.status,
            remarks: sub.remarks,
          });
          continue;
        }
        for (const act of childActs) {
          rows.push({
            key: `a_${act.id}`,
            headId: head.id,
            headCode: head.code,
            headName: head.name,
            headCategory: head.categoryType,
            subHeadId: sub.id,
            subHeadCode: sub.code,
            subHeadName: sub.name,
            activityCode: act.code,
            activityName: act.name,
            unit: act.unitOfMeasure,
            status: act.status,
            remarks: act.remarks,
          });
        }
      }
    }

    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (filterHeadId !== 'ALL' && r.headId !== filterHeadId) return false;
      if (filterSubHeadId !== 'ALL' && r.subHeadId !== filterSubHeadId) return false;
      if (filterStatus !== 'ALL' && r.status !== filterStatus) return false;
      if (!q) return true;
      return [
        r.headCode,
        r.headName,
        r.headCategory,
        r.subHeadCode,
        r.subHeadName,
        r.activityCode,
        r.activityName,
        r.unit,
        r.remarks,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [budgetHeads, subHeads, activities, filterHeadId, filterSubHeadId, filterStatus, searchQuery]);

  // =========================================================================
  // CSV EXPORT
  // =========================================================================
  const handleExportCurrentCSV = () => {
    if (activeSection === 'budget_head') {
      onExportCSV(
        filteredHeads.map((h, i) => ({
          'S.No': i + 1,
          'Head Code': h.code,
          'Budget Head Name': h.name,
          'Cost Category': h.categoryType,
          'Linked Sub-Heads': subHeads.filter((s) => s.parentHeadId === h.id).length,
          'Linked Activities': activities.filter((a) => a.parentHeadId === h.id).length,
          Status: h.status,
          Organization: h.organizationName || '',
          Project: h.projectName || '',
          Remarks: h.remarks,
        })),
        'Finance_Budget_Heads_Master.csv'
      );
      return;
    }
    if (activeSection === 'sub_head') {
      onExportCSV(
        filteredSubHeads.map((s, i) => ({
          'S.No': i + 1,
          'Sub-Head Code': s.code,
          'Linked Budget Head': resolveHeadLabel(s),
          'Sub-Head Name': s.name,
          'Linked Activities': activities.filter((a) => a.parentSubHeadId === s.id).length,
          Status: s.status,
          Organization: s.organizationName || '',
          Project: s.projectName || '',
          Remarks: s.remarks,
        })),
        'Finance_SubHeads_Master.csv'
      );
      return;
    }
    if (activeSection === 'activity') {
      onExportCSV(
        filteredActivities.map((a, i) => ({
          'S.No': i + 1,
          'Activity Code': a.code,
          'Linked Budget Head': resolveHeadLabel(a),
          'Linked Sub-Head': resolveSubHeadLabel(a),
          'Activity Name': a.name,
          'Unit / Frequency': a.unitOfMeasure,
          Status: a.status,
          Organization: a.organizationName || '',
          Project: a.projectName || '',
          Remarks: a.remarks,
        })),
        'Finance_Activities_Master.csv'
      );
      return;
    }
    onExportCSV(
      hierarchyRows.map((r, i) => ({
        'S.No': i + 1,
        'Head Code': r.headCode,
        'Budget Head': r.headName,
        'Cost Category': r.headCategory,
        'Sub-Head Code': r.subHeadCode,
        'Sub-Head': r.subHeadName,
        'Activity Code': r.activityCode,
        Activity: r.activityName,
        'Unit / Frequency': r.unit,
        Status: r.status,
        Remarks: r.remarks,
      })),
      'Finance_Budget_Head_SubHead_Activity_Hierarchy.csv'
    );
  };

  const filterSubHeadOptions = useMemo(() => {
    if (filterHeadId === 'ALL') return subHeads;
    return subHeads.filter((s) => s.parentHeadId === filterHeadId);
  }, [subHeads, filterHeadId]);

  const statusPill = (status: string) =>
    status === 'Inactive'
      ? 'bg-slate-100 text-slate-600 border-slate-300'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';

  return (
    <div className="space-y-5">
      {/* =================================================================== */}
      {/* KPI SUMMARY CARDS                                                   */}
      {/* =================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setActiveSection('budget_head')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeSection === 'budget_head'
              ? 'border-blue-500 ring-2 ring-blue-100'
              : 'border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>1. Budget Heads</span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
            {budgetHeads.length}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700 font-medium">
            {activeBudgetHeads.length} active primary heads
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('sub_head')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeSection === 'sub_head'
              ? 'border-indigo-500 ring-2 ring-indigo-100'
              : 'border-slate-200 hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>2. Sub-Heads</span>
            <GitBranch className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums">
            {subHeads.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Linked to Budget Heads via dropdown
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('activity')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeSection === 'activity'
              ? 'border-emerald-500 ring-2 ring-emerald-100'
              : 'border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>3. Linked Activities</span>
            <ListChecks className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
            {activities.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Linked to Budget Head &amp; Sub-Head
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('hierarchy')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeSection === 'hierarchy'
              ? 'border-purple-500 ring-2 ring-purple-100'
              : 'border-slate-200 hover:border-purple-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Linked Hierarchy Map</span>
            <FolderTree className="w-4 h-4 text-purple-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-purple-700 tabular-nums">
            {hierarchyRows.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Head → Sub-Head → Activity view
          </div>
        </button>
      </div>

      {/* =================================================================== */}
      {/* SECTION SWITCHER BAR                                                */}
      {/* =================================================================== */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap gap-1.5 shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveSection('budget_head')}
          className={`flex-1 min-w-[160px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
            activeSection === 'budget_head'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>1. Budget Head Creation</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeSection === 'budget_head'
                ? 'bg-blue-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {budgetHeads.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('sub_head')}
          className={`flex-1 min-w-[160px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
            activeSection === 'sub_head'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          <span>2. Sub-Head Creation</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeSection === 'sub_head'
                ? 'bg-indigo-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {subHeads.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('activity')}
          className={`flex-1 min-w-[160px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
            activeSection === 'activity'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <ListChecks className="w-3.5 h-3.5" />
          <span>3. Activities Creation</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeSection === 'activity'
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {activities.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('hierarchy')}
          className={`flex-1 min-w-[160px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
            activeSection === 'hierarchy'
              ? 'bg-purple-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <FolderTree className="w-3.5 h-3.5" />
          <span>4. Linked Mapping View</span>
        </button>
      </div>

      {/* =================================================================== */}
      {/* TABULAR MULTI-ROW CREATION FORM (TABS 1, 2, 3)                      */}
      {/* =================================================================== */}
      {!hideEntryForm && activeSection !== 'hierarchy' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#8AAEF7] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {activeSection === 'budget_head' && <Layers className="w-5 h-5 text-blue-900" />}
              {activeSection === 'sub_head' && <GitBranch className="w-5 h-5 text-blue-900" />}
              {activeSection === 'activity' && <ListChecks className="w-5 h-5 text-blue-900" />}
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeSection === 'budget_head' && 'Budget Head Creation (Tabular Form)'}
                  {activeSection === 'sub_head' &&
                    'Sub-Head Creation — Linked to Budget Head Dropdown (Tabular Form)'}
                  {activeSection === 'activity' &&
                    'Activities Creation — Linked to Budget Head & Sub-Head Dropdowns (Tabular Form)'}
                </h3>
                <p className="text-[11px] text-slate-700">
                  {activeSection === 'budget_head' &&
                    'Create multiple primary Budget Heads in tabular format. These heads automatically populate dropdowns in Sub-Heads, Budget Master, and Expense Entry.'}
                  {activeSection === 'sub_head' &&
                    'Select a parent Budget Head from the dropdown in each row and create linked Sub-Heads in bulk.'}
                  {activeSection === 'activity' &&
                    'Select a Budget Head and its linked Sub-Head from the cascading dropdowns in each row to register project activities.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleAddDraftRow}
              className="px-3.5 py-1.5 bg-white hover:bg-blue-50 text-blue-800 border border-blue-300 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Row</span>
            </button>
          </div>

          <form onSubmit={handleSaveTabularRows} className="p-5 space-y-4">
            {/* Organization & Project Scope */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2">
                Organization &amp; Project Scope (Optional Location)
              </div>
              <ProjectGeoLinkSelector
                value={geo}
                onChange={setGeo}
                compact={true}
                showVillage={false}
                showGramPanchayat={false}
                requiredFields={{
                  stateName: false,
                  districtName: false,
                  blockName: false,
                  villageName: false,
                }}
              />
            </div>

            {/* Parent Missing Callout */}
            {activeSection === 'sub_head' && budgetHeads.length === 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                <div className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Please create at least one <strong>Budget Head</strong> first so you can link Sub-Heads via dropdown.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSection('budget_head')}
                  className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold inline-flex items-center gap-1"
                >
                  <span>Go to Budget Head Creation</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}

            {activeSection === 'activity' && (budgetHeads.length === 0 || subHeads.length === 0) && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                <div className="flex items-center gap-2 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Please create both <strong>Budget Heads</strong> and <strong>Sub-Heads</strong> first so you can link Activities via cascading dropdowns.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setActiveSection(budgetHeads.length === 0 ? 'budget_head' : 'sub_head')
                  }
                  className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold inline-flex items-center gap-1"
                >
                  <span>
                    {budgetHeads.length === 0
                      ? 'Create Budget Heads First'
                      : 'Create Sub-Heads First'}
                  </span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}

            {formError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {successNote && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{successNote}</span>
              </div>
            )}

            {/* INLINE TABULAR ENTRY TABLE */}
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <th className="py-2.5 px-2.5 font-bold w-10 text-center">#</th>
                    {(activeSection === 'sub_head' || activeSection === 'activity') && (
                      <th className="py-2.5 px-2.5 font-bold min-w-[200px]">
                        Link Budget Head *
                      </th>
                    )}
                    {activeSection === 'activity' && (
                      <th className="py-2.5 px-2.5 font-bold min-w-[200px]">
                        Link Sub-Head *
                      </th>
                    )}
                    <th className="py-2.5 px-2.5 font-bold w-28">Code</th>
                    <th className="py-2.5 px-2.5 font-bold min-w-[210px]">
                      {activeSection === 'budget_head'
                        ? 'Budget Head Name *'
                        : activeSection === 'sub_head'
                          ? 'Sub-Head Name *'
                          : 'Activity Name *'}
                    </th>
                    {activeSection === 'budget_head' && (
                      <th className="py-2.5 px-2.5 font-bold min-w-[170px]">Cost Category</th>
                    )}
                    {activeSection === 'activity' && (
                      <th className="py-2.5 px-2.5 font-bold min-w-[160px]">Unit / Frequency</th>
                    )}
                    <th className="py-2.5 px-2.5 font-bold w-28">Status</th>
                    <th className="py-2.5 px-2.5 font-bold min-w-[160px]">Remarks</th>
                    <th className="py-2.5 px-2.5 font-bold w-12 text-center">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {currentDraftRows.map((row, idx) => {
                    const rowSubHeads =
                      activeSection === 'activity'
                        ? getSubHeadsForHead(row.parentHeadId, true)
                        : [];
                    const autoCode = nextAutoMasterCode(
                      activeSection,
                      activeSection === 'budget_head'
                        ? budgetHeads.length
                        : activeSection === 'sub_head'
                          ? subHeads.length
                          : activities.length,
                      idx
                    );

                    return (
                      <tr key={row.tempKey} className="hover:bg-blue-50/30">
                        <td className="py-2 px-2.5 text-center font-mono font-bold text-slate-500">
                          {idx + 1}
                        </td>

                        {(activeSection === 'sub_head' || activeSection === 'activity') && (
                          <td className="py-2 px-2.5">
                            <select
                              value={row.parentHeadId}
                              onChange={(e) =>
                                handleUpdateDraftRow(row.tempKey, {
                                  parentHeadId: e.target.value,
                                })
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="">-- Select Budget Head --</option>
                              {budgetHeads.map((h) => (
                                <option key={h.id} value={h.id}>
                                  {h.code} — {h.name}
                                  {h.status === 'Inactive' ? ' (Inactive)' : ''}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}

                        {activeSection === 'activity' && (
                          <td className="py-2 px-2.5">
                            <select
                              value={row.parentSubHeadId}
                              disabled={!row.parentHeadId}
                              onChange={(e) =>
                                handleUpdateDraftRow(row.tempKey, {
                                  parentSubHeadId: e.target.value,
                                })
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100 disabled:text-slate-400"
                            >
                              <option value="">
                                {!row.parentHeadId
                                  ? '-- Select Budget Head first --'
                                  : rowSubHeads.length === 0
                                    ? '-- No Sub-Heads under this Head --'
                                    : '-- Select Sub-Head --'}
                              </option>
                              {rowSubHeads.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.code} — {s.name}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}

                        <td className="py-2 px-2.5">
                          <input
                            type="text"
                            value={row.code}
                            onChange={(e) =>
                              handleUpdateDraftRow(row.tempKey, { code: e.target.value })
                            }
                            placeholder={autoCode}
                            className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-mono bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </td>

                        <td className="py-2 px-2.5">
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) =>
                              handleUpdateDraftRow(row.tempKey, { name: e.target.value })
                            }
                            placeholder={
                              activeSection === 'budget_head'
                                ? 'e.g. Sustainable Agriculture'
                                : activeSection === 'sub_head'
                                  ? 'e.g. Crop Demonstration'
                                  : 'e.g. Kharif Seed Kit Distribution'
                            }
                            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </td>

                        {activeSection === 'budget_head' && (
                          <td className="py-2 px-2.5">
                            <select
                              value={row.categoryType}
                              onChange={(e) =>
                                handleUpdateDraftRow(row.tempKey, {
                                  categoryType: e.target.value,
                                })
                              }
                              className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              {HEAD_COST_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}

                        {activeSection === 'activity' && (
                          <td className="py-2 px-2.5">
                            <select
                              value={row.unitOfMeasure}
                              onChange={(e) =>
                                handleUpdateDraftRow(row.tempKey, {
                                  unitOfMeasure: e.target.value,
                                })
                              }
                              className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              {ACTIVITY_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </td>
                        )}

                        <td className="py-2 px-2.5">
                          <select
                            value={row.status}
                            onChange={(e) =>
                              handleUpdateDraftRow(row.tempKey, {
                                status: e.target.value as FinanceMasterStatus,
                              })
                            }
                            className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="Active">Active</option>
                            <option value="Inactive">Inactive</option>
                          </select>
                        </td>

                        <td className="py-2 px-2.5">
                          <input
                            type="text"
                            value={row.remarks}
                            onChange={(e) =>
                              handleUpdateDraftRow(row.tempKey, { remarks: e.target.value })
                            }
                            placeholder="Optional note..."
                            className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </td>

                        <td className="py-2 px-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftRow(row.tempKey)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                            title="Remove Row"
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

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleAddDraftRow}
                className="px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Another Row</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetDraftTable}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear Table</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {submitting
                      ? 'Saving Rows...'
                      : activeSection === 'budget_head'
                        ? 'Save Budget Head Rows'
                        : activeSection === 'sub_head'
                          ? 'Save Linked Sub-Head Rows'
                          : 'Save Linked Activity Rows'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* SAVED REGISTER / HIERARCHY TABLE                                    */}
      {/* =================================================================== */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#CDCEFD] border-b border-[#9CA1FA] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {activeSection === 'budget_head' &&
                  `Saved Budget Heads Register (${filteredHeads.length})`}
                {activeSection === 'sub_head' &&
                  `Saved Sub-Heads Register — Linked to Budget Heads (${filteredSubHeads.length})`}
                {activeSection === 'activity' &&
                  `Saved Activities Register — Linked to Heads & Sub-Heads (${filteredActivities.length})`}
                {activeSection === 'hierarchy' &&
                  `Complete Linked Hierarchy Table: Budget Head → Sub-Head → Activity (${hierarchyRows.length})`}
              </h3>
              <p className="text-[11px] text-slate-700">
                {activeSection === 'budget_head' &&
                  'All active Budget Heads are automatically available in Sub-Head, Activity, Budget Master, and Expense Entry dropdowns.'}
                {activeSection === 'sub_head' &&
                  'Filter by Budget Head to view or manage linked Sub-Heads.'}
                {activeSection === 'activity' &&
                  'Filter by Budget Head and Sub-Head to view linked Activities.'}
                {activeSection === 'hierarchy' &&
                  'End-to-end chart of accounts mapping across Budget Heads, Sub-Heads, and Activities.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {hideEntryForm && onShowEntryForm && activeSection !== 'hierarchy' && (
                <button
                  type="button"
                  onClick={onShowEntryForm}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Entries</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleExportCurrentCSV}
                className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by code, name, category, or remarks..."
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {(activeSection === 'sub_head' ||
              activeSection === 'activity' ||
              activeSection === 'hierarchy') && (
              <div className="flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={filterHeadId}
                  onChange={(e) => {
                    setFilterHeadId(e.target.value);
                    setFilterSubHeadId('ALL');
                  }}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 max-w-[220px]"
                >
                  <option value="ALL">All Budget Heads</option>
                  {budgetHeads.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.code} — {h.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(activeSection === 'activity' || activeSection === 'hierarchy') && (
              <select
                value={filterSubHeadId}
                onChange={(e) => setFilterSubHeadId(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 max-w-[220px]"
              >
                <option value="ALL">All Sub-Heads</option>
                {filterSubHeadOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>

          {/* SAVED BUDGET HEADS TABLE */}
          {activeSection === 'budget_head' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">Code</th>
                    <th className="py-2.5 px-3 font-bold">Budget Head Name</th>
                    <th className="py-2.5 px-3 font-bold">Cost Category</th>
                    <th className="py-2.5 px-3 font-bold text-center">Linked Sub-Heads</th>
                    <th className="py-2.5 px-3 font-bold text-center">Linked Activities</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold">Remarks</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredHeads.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        No Budget Heads created yet. Add one or more rows in the tabular form above.
                      </td>
                    </tr>
                  ) : (
                    filteredHeads.map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 font-mono font-bold text-blue-700">
                          {h.code}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          {h.name}
                          {h.projectName && (
                            <div className="text-[10px] font-normal text-slate-500">
                              {h.projectName}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{h.categoryType || '—'}</td>
                        <td className="py-2.5 px-3 text-center font-mono font-semibold text-indigo-700">
                          {subHeads.filter((s) => s.parentHeadId === h.id).length}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono font-semibold text-emerald-700">
                          {activities.filter((a) => a.parentHeadId === h.id).length}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPill(
                              h.status
                            )}`}
                          >
                            {h.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-[200px] truncate">
                          {h.remarks || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!hideEntryForm && (
                              <button
                                type="button"
                                onClick={() => startEditing(h)}
                                className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                title="Edit Budget Head"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => openDeleteModal(h)}
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                title="Delete Budget Head"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* SAVED SUB-HEADS TABLE */}
          {activeSection === 'sub_head' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">Code</th>
                    <th className="py-2.5 px-3 font-bold">Linked Budget Head</th>
                    <th className="py-2.5 px-3 font-bold">Sub-Head Name</th>
                    <th className="py-2.5 px-3 font-bold text-center">Linked Activities</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold">Remarks</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSubHeads.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        No Sub-Heads created yet. Select a Budget Head in the tabular form above to add Sub-Heads.
                      </td>
                    </tr>
                  ) : (
                    filteredSubHeads.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 font-mono font-bold text-indigo-700">
                          {s.code}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-medium">
                            {resolveHeadLabel(s)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{s.name}</td>
                        <td className="py-2.5 px-3 text-center font-mono font-semibold text-emerald-700">
                          {activities.filter((a) => a.parentSubHeadId === s.id).length}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPill(
                              s.status
                            )}`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-[200px] truncate">
                          {s.remarks || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!hideEntryForm && (
                              <button
                                type="button"
                                onClick={() => startEditing(s)}
                                className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                title="Edit Sub-Head"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => openDeleteModal(s)}
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                title="Delete Sub-Head"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* SAVED ACTIVITIES TABLE */}
          {activeSection === 'activity' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">Code</th>
                    <th className="py-2.5 px-3 font-bold">Linked Budget Head</th>
                    <th className="py-2.5 px-3 font-bold">Linked Sub-Head</th>
                    <th className="py-2.5 px-3 font-bold">Activity Name</th>
                    <th className="py-2.5 px-3 font-bold">Unit / Frequency</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold">Remarks</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredActivities.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        No Activities created yet. Link a Budget Head and Sub-Head in the tabular form above to create Activities.
                      </td>
                    </tr>
                  ) : (
                    filteredActivities.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-700">
                          {a.code}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-medium">
                            {resolveHeadLabel(a)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-medium">
                            {resolveSubHeadLabel(a)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-900">{a.name}</td>
                        <td className="py-2.5 px-3 text-slate-700">{a.unitOfMeasure || '—'}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPill(
                              a.status
                            )}`}
                          >
                            {a.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-[180px] truncate">
                          {a.remarks || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {!hideEntryForm && (
                              <button
                                type="button"
                                onClick={() => startEditing(a)}
                                className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                title="Edit Activity"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => openDeleteModal(a)}
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                title="Delete Activity"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* COMPLETE LINKED HIERARCHY TABLE */}
          {activeSection === 'hierarchy' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">Budget Head</th>
                    <th className="py-2.5 px-3 font-bold">Cost Category</th>
                    <th className="py-2.5 px-3 font-bold">Linked Sub-Head</th>
                    <th className="py-2.5 px-3 font-bold">Linked Activity</th>
                    <th className="py-2.5 px-3 font-bold">Unit / Frequency</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {hierarchyRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-500">
                        No linked hierarchy records yet. Create Budget Heads, Sub-Heads, and Activities using the tabs above.
                      </td>
                    </tr>
                  ) : (
                    hierarchyRows.map((r) => (
                      <tr key={r.key} className="hover:bg-slate-50/80">
                        <td className="py-2.5 px-3 font-semibold text-slate-900">
                          <span className="font-mono text-blue-700 mr-1.5">{r.headCode}</span>
                          {r.headName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{r.headCategory || '—'}</td>
                        <td className="py-2.5 px-3">
                          {r.subHeadCode ? (
                            <span className="font-medium text-indigo-900">
                              <span className="font-mono text-indigo-700 mr-1.5">
                                {r.subHeadCode}
                              </span>
                              {r.subHeadName}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">{r.subHeadName}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          {r.activityCode ? (
                            <span className="font-medium text-emerald-900">
                              <span className="font-mono text-emerald-700 mr-1.5">
                                {r.activityCode}
                              </span>
                              {r.activityName}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">{r.activityName}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">{r.unit || '—'}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPill(
                              r.status
                            )}`}
                          >
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* EDIT MODAL                                                          */}
      {/* =================================================================== */}
      {editingRecord && editDraft && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="px-5 py-3.5 bg-[#C6D9FC] border-b border-[#8AAEF7] flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {editingRecord.itemType === 'budget_head' && `Edit Budget Head — ${editingRecord.code}`}
                {editingRecord.itemType === 'sub_head' && `Edit Sub-Head — ${editingRecord.code}`}
                {editingRecord.itemType === 'activity' && `Edit Activity — ${editingRecord.code}`}
              </h4>
              <button
                type="button"
                onClick={() => {
                  setEditingRecord(null);
                  setEditDraft(null);
                }}
                className="p-1 rounded-lg text-slate-700 hover:bg-white/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-5 space-y-4">
              {formError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {(editingRecord.itemType === 'sub_head' ||
                  editingRecord.itemType === 'activity') && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Linked Budget Head *
                    </label>
                    <select
                      value={editDraft.parentHeadId}
                      onChange={(e) => {
                        const nextHeadId = e.target.value;
                        const validSubs = getSubHeadsForHead(nextHeadId);
                        setEditDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                parentHeadId: nextHeadId,
                                parentSubHeadId: validSubs.some(
                                  (s) => s.id === prev.parentSubHeadId
                                )
                                  ? prev.parentSubHeadId
                                  : '',
                              }
                            : prev
                        );
                      }}
                      required
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                      <option value="">-- Select Budget Head --</option>
                      {budgetHeads.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.code} — {h.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {editingRecord.itemType === 'activity' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Linked Sub-Head *
                    </label>
                    <select
                      value={editDraft.parentSubHeadId}
                      disabled={!editDraft.parentHeadId}
                      onChange={(e) =>
                        setEditDraft((prev) =>
                          prev ? { ...prev, parentSubHeadId: e.target.value } : prev
                        )
                      }
                      required
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white disabled:bg-slate-100"
                    >
                      <option value="">-- Select Sub-Head --</option>
                      {getSubHeadsForHead(editDraft.parentHeadId).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} — {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Code</label>
                  <input
                    type="text"
                    value={editDraft.code}
                    onChange={(e) =>
                      setEditDraft((prev) => (prev ? { ...prev, code: e.target.value } : prev))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={editDraft.status}
                    onChange={(e) =>
                      setEditDraft((prev) =>
                        prev ? { ...prev, status: e.target.value as FinanceMasterStatus } : prev
                      )
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Name *
                  </label>
                  <input
                    type="text"
                    value={editDraft.name}
                    onChange={(e) =>
                      setEditDraft((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                    }
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                {editingRecord.itemType === 'budget_head' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Cost Category
                    </label>
                    <select
                      value={editDraft.categoryType}
                      onChange={(e) =>
                        setEditDraft((prev) =>
                          prev ? { ...prev, categoryType: e.target.value } : prev
                        )
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                      {HEAD_COST_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {editingRecord.itemType === 'activity' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Unit / Frequency
                    </label>
                    <select
                      value={editDraft.unitOfMeasure}
                      onChange={(e) =>
                        setEditDraft((prev) =>
                          prev ? { ...prev, unitOfMeasure: e.target.value } : prev
                        )
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs bg-white"
                    >
                      {ACTIVITY_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Remarks
                  </label>
                  <input
                    type="text"
                    value={editDraft.remarks}
                    onChange={(e) =>
                      setEditDraft((prev) => (prev ? { ...prev, remarks: e.target.value } : prev))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setEditingRecord(null);
                    setEditDraft(null);
                  }}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Updating...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ARITHMETIC CAPTCHA DELETE MODAL                                     */}
      {/* =================================================================== */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>Confirm Permanent Deletion</span>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 text-rose-700 hover:bg-rose-100 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={confirmDelete} className="p-5 space-y-4">
              <div className="text-xs text-slate-700 space-y-1">
                <p>You are about to permanently delete:</p>
                <p className="font-bold text-slate-900">
                  {deleteTarget.record.code} — {deleteTarget.record.name}
                </p>
                {deleteTarget.linkedChildrenCount > 0 && (
                  <p className="mt-2 p-2 rounded bg-amber-50 border border-amber-200 text-amber-800 font-medium">
                    Note: {deleteTarget.linkedChildrenCount} linked child item(s) currently reference this record.
                  </p>
                )}
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Solve to confirm:{' '}
                  <span className="font-mono font-bold text-rose-700 text-sm">
                    {deleteCaptcha.expression} = ?
                  </span>
                </label>
                <input
                  type="number"
                  value={deleteAnswer}
                  onChange={(e) => {
                    setDeleteAnswer(e.target.value);
                    setDeleteError(null);
                  }}
                  required
                  autoFocus
                  placeholder="Enter numeric answer"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                {deleteError && (
                  <p className="text-[11px] font-semibold text-rose-600">{deleteError}</p>
                )}
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={deleting}
                  className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold"
                >
                  {deleting ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
