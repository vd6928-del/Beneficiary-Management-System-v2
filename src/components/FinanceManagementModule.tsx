/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  FinanceBudgetRecord,
  FinanceBudgetStatus,
  FinanceExpenseApprovalStatus,
  FinanceExpenseRecord,
  FinanceGrantRecord,
  FinanceGrantStatus,
  FinanceMasterRecord,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  EMPTY_PROJECT_GEO,
  ManagedDropdown,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from './FormFieldControls';
import {
  AlertTriangle,
  Building2,
  Calculator,
  CheckCircle2,
  Download,
  Edit2,
  Eye,
  Filter,
  IndianRupee,
  Landmark,
  PieChart,
  Plus,
  Receipt,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';

export type FinanceMode = 'grants' | 'budgets' | 'expenses';

interface FinanceManagementModuleProps {
  mode: FinanceMode;
  grants: FinanceGrantRecord[];
  budgets: FinanceBudgetRecord[];
  expenses: FinanceExpenseRecord[];
  masters?: FinanceMasterRecord[];
  onAddGrant: (record: FinanceGrantRecord) => void | Promise<void>;
  onUpdateGrant: (record: FinanceGrantRecord) => void | Promise<void>;
  onDeleteGrant: (id: string) => void | Promise<void>;
  onAddBudget: (record: FinanceBudgetRecord) => void | Promise<void>;
  onUpdateBudget: (record: FinanceBudgetRecord) => void | Promise<void>;
  onDeleteBudget: (id: string) => void | Promise<void>;
  onAddExpense: (record: FinanceExpenseRecord) => void | Promise<void>;
  onUpdateExpense: (record: FinanceExpenseRecord) => void | Promise<void>;
  onDeleteExpense: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

const DEFAULT_FINANCIAL_YEARS = [
  '2023-24',
  '2024-25',
  '2025-26',
  '2026-27',
  '2027-28',
];

const DEFAULT_PAYMENT_MODES = [
  'NEFT / RTGS',
  'IMPS',
  'UPI',
  'Cheque',
  'Demand Draft',
  'Bank Transfer',
  'FCRA Wire Transfer',
  'Cash',
];

const DEFAULT_BUDGET_HEADS = [
  'Program Activities',
  'Training & Capacity Building',
  'Agricultural Inputs & Seeds',
  'Water & Watershed Infrastructure',
  'Staff Salaries & Honorarium',
  'Community Mobilization',
  'Travel & Field Monitoring',
  'Equipment & Capital Assets',
  'Office & Administration',
  'M&E, Documentation & Audit',
  'Contingency & Miscellaneous',
];

const DEFAULT_ACTIVITY_THEMES = [
  'Sustainable Agriculture',
  'Watershed Development',
  'Trainings & Capacity Building',
  'Women & Child Empowerment',
  'Livelihoods & Micro-Enterprise',
  'Healthcare & Nutrition',
  'Convergence & Govt Schemes',
  'Governance & Administration',
  'Other',
];

const GRANT_STATUS_OPTIONS: FinanceGrantStatus[] = [
  'Sanctioned',
  'Partially Received',
  'Received',
  'Closed',
];

const BUDGET_STATUS_OPTIONS: FinanceBudgetStatus[] = [
  'Draft',
  'Approved',
  'Revised',
  'Frozen',
];

const EXPENSE_STATUS_OPTIONS: FinanceExpenseApprovalStatus[] = [
  'Pending',
  'Approved',
  'Paid',
  'Rejected',
];

function getCurrentFinancialYear(dateStr?: string): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  const valid = !Number.isNaN(d.getTime()) ? d : new Date();
  const year = valid.getFullYear();
  const month = valid.getMonth(); // 0-indexed: April is 3
  const startYear = month >= 3 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

function getTodayIso(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatINR(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function parseAmount(raw: string | number): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? Math.max(0, raw) : 0;
  const cleaned = String(raw || '').replace(/,/g, '').trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.max(0, Number(parsed.toFixed(2))) : 0;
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

function nextAutoCode(prefix: string, fy: string, existingCount: number): string {
  const cleanFy = (fy || getCurrentFinancialYear()).replace(/[^0-9-]/g, '');
  const seq = String(existingCount + 1).padStart(3, '0');
  return `${prefix}-${cleanFy}-${seq}`;
}

export default function FinanceManagementModule({
  mode,
  grants,
  budgets,
  expenses,
  masters = [],
  onAddGrant,
  onUpdateGrant,
  onDeleteGrant,
  onAddBudget,
  onUpdateBudget,
  onDeleteBudget,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: FinanceManagementModuleProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Filters & search
  const [searchQuery, setSearchQuery] = useState('');
  const [fyFilter, setFyFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [secondaryFilter, setSecondaryFilter] = useState('ALL');

  // Detail modal
  const [viewingRecord, setViewingRecord] = useState<Record<string, any> | null>(null);

  // Delete CAPTCHA modal
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    label: string;
    sublabel: string;
  } | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState(() => generateDeleteMathCaptcha());
  const [deleteAnswer, setDeleteAnswer] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // =========================================================================
  // FORM STATES: GRANTS & FUND RECEIPTS
  // =========================================================================
  const defaultFy = useMemo(() => getCurrentFinancialYear(), []);
  const [grantForm, setGrantForm] = useState({
    financialYear: defaultFy,
    receiptDate: getTodayIso(),
    grantCode: '',
    donorName: '',
    grantTitle: '',
    trancheNo: 'Tranche 1',
    sanctionedAmount: '',
    receivedAmount: '',
    paymentMode: 'NEFT / RTGS',
    referenceNo: '',
    bankAccount: '',
    utilizationDeadline: '',
    status: 'Sanctioned' as FinanceGrantStatus,
    remarks: '',
  });

  // =========================================================================
  // FORM STATES: BUDGET MASTER
  // =========================================================================
  const [budgetForm, setBudgetForm] = useState({
    financialYear: defaultFy,
    budgetCode: '',
    budgetHead: '',
    subHead: '',
    linkedGrantId: '',
    allocatedAmount: '',
    revisedAmount: '',
    revisedTouched: false,
    q1Allocation: '',
    q2Allocation: '',
    q3Allocation: '',
    q4Allocation: '',
    status: 'Approved' as FinanceBudgetStatus,
    remarks: '',
  });

  // =========================================================================
  // FORM STATES: EXPENSE ENTRY
  // =========================================================================
  const [expenseForm, setExpenseForm] = useState({
    financialYear: defaultFy,
    expenseDate: getTodayIso(),
    voucherNo: '',
    linkedBudgetId: '',
    budgetHead: '',
    subHead: '',
    linkedGrantId: '',
    linkedGrantTitle: '',
    activityTheme: '',
    vendorPayeeName: '',
    paymentMode: 'NEFT / RTGS',
    referenceNo: '',
    grossAmount: '',
    tdsDeduction: '',
    billInvoiceNo: '',
    approvalStatus: 'Pending' as FinanceExpenseApprovalStatus,
    description: '',
    remarks: '',
  });

  // Reset edit state & filters when switching Finance sub-category
  useEffect(() => {
    setEditingId(null);
    setFormError(null);
    setSearchQuery('');
    setFyFilter('ALL');
    setStatusFilter('ALL');
    setSecondaryFilter('ALL');
    setViewingRecord(null);
    setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
  }, [mode, resolveGeoSelection]);

  // Keep org/project workspace locks synced on fresh forms
  useEffect(() => {
    if (!editingId) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingId, resolveGeoSelection]);

  // =========================================================================
  // LINKED MASTER OPTIONS (BUDGET HEAD -> SUB-HEAD -> ACTIVITY)
  // =========================================================================
  const masterBudgetHeads = useMemo(
    () => masters.filter((m) => m.itemType === 'budget_head' && m.status !== 'Inactive'),
    [masters]
  );
  const masterSubHeads = useMemo(
    () => masters.filter((m) => m.itemType === 'sub_head' && m.status !== 'Inactive'),
    [masters]
  );
  const masterActivities = useMemo(
    () => masters.filter((m) => m.itemType === 'activity' && m.status !== 'Inactive'),
    [masters]
  );

  const mergedBudgetHeadOptions = useMemo(() => {
    const names = masterBudgetHeads.map((h) => h.name).filter(Boolean);
    return Array.from(new Set([...names, ...DEFAULT_BUDGET_HEADS]));
  }, [masterBudgetHeads]);

  const linkedSubHeadsForBudgetForm = useMemo(() => {
    const targetHead = budgetForm.budgetHead.trim().toLowerCase();
    if (!targetHead) return [];
    const matchedHeadIds = new Set(
      masterBudgetHeads
        .filter((h) => h.name.trim().toLowerCase() === targetHead)
        .map((h) => h.id)
    );
    return masterSubHeads
      .filter(
        (s) =>
          matchedHeadIds.has(s.parentHeadId) ||
          s.parentHeadName.trim().toLowerCase() === targetHead
      )
      .map((s) => s.name)
      .filter(Boolean);
  }, [budgetForm.budgetHead, masterBudgetHeads, masterSubHeads]);

  const linkedSubHeadsForExpenseForm = useMemo(() => {
    const targetHead = expenseForm.budgetHead.trim().toLowerCase();
    if (!targetHead) return [];
    const matchedHeadIds = new Set(
      masterBudgetHeads
        .filter((h) => h.name.trim().toLowerCase() === targetHead)
        .map((h) => h.id)
    );
    return masterSubHeads
      .filter(
        (s) =>
          matchedHeadIds.has(s.parentHeadId) ||
          s.parentHeadName.trim().toLowerCase() === targetHead
      )
      .map((s) => s.name)
      .filter(Boolean);
  }, [expenseForm.budgetHead, masterBudgetHeads, masterSubHeads]);

  const linkedActivitiesForExpenseForm = useMemo(() => {
    const targetHead = expenseForm.budgetHead.trim().toLowerCase();
    const targetSub = expenseForm.subHead.trim().toLowerCase();
    const matchedHeadIds = new Set(
      masterBudgetHeads
        .filter((h) => h.name.trim().toLowerCase() === targetHead)
        .map((h) => h.id)
    );
    const matchedSubIds = new Set(
      masterSubHeads
        .filter((s) => s.name.trim().toLowerCase() === targetSub)
        .map((s) => s.id)
    );
    const filtered = masterActivities.filter((a) => {
      if (targetSub) {
        return (
          matchedSubIds.has(a.parentSubHeadId) ||
          a.parentSubHeadName.trim().toLowerCase() === targetSub
        );
      }
      if (targetHead) {
        return (
          matchedHeadIds.has(a.parentHeadId) ||
          a.parentHeadName.trim().toLowerCase() === targetHead
        );
      }
      return true;
    });
    const names = filtered.map((a) => a.name).filter(Boolean);
    return Array.from(new Set([...names, ...DEFAULT_ACTIVITY_THEMES]));
  }, [
    expenseForm.budgetHead,
    expenseForm.subHead,
    masterBudgetHeads,
    masterSubHeads,
    masterActivities,
  ]);

  // =========================================================================
  // CROSS-MODULE UTILIZATION CALCULATIONS
  // =========================================================================
  const activeExpenses = useMemo(
    () => expenses.filter((e) => e.approvalStatus !== 'Rejected'),
    [expenses]
  );

  const spentByBudgetId = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of activeExpenses) {
      if (!exp.linkedBudgetId) continue;
      map.set(exp.linkedBudgetId, (map.get(exp.linkedBudgetId) || 0) + (Number(exp.grossAmount) || 0));
    }
    return map;
  }, [activeExpenses]);

  const spentByGrantId = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of activeExpenses) {
      if (!exp.linkedGrantId) continue;
      map.set(exp.linkedGrantId, (map.get(exp.linkedGrantId) || 0) + (Number(exp.grossAmount) || 0));
    }
    return map;
  }, [activeExpenses]);

  const budgetedByGrantId = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of budgets) {
      if (!b.linkedGrantId) continue;
      const eff = Number(b.revisedAmount) > 0 ? Number(b.revisedAmount) : Number(b.allocatedAmount) || 0;
      map.set(b.linkedGrantId, (map.get(b.linkedGrantId) || 0) + eff);
    }
    return map;
  }, [budgets]);

  // =========================================================================
  // RESET HELPERS
  // =========================================================================
  const resetGrantForm = () => {
    setEditingId(null);
    setFormError(null);
    setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    setGrantForm({
      financialYear: defaultFy,
      receiptDate: getTodayIso(),
      grantCode: '',
      donorName: '',
      grantTitle: '',
      trancheNo: 'Tranche 1',
      sanctionedAmount: '',
      receivedAmount: '',
      paymentMode: 'NEFT / RTGS',
      referenceNo: '',
      bankAccount: '',
      utilizationDeadline: '',
      status: 'Sanctioned',
      remarks: '',
    });
  };

  const resetBudgetForm = () => {
    setEditingId(null);
    setFormError(null);
    setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    setBudgetForm({
      financialYear: defaultFy,
      budgetCode: '',
      budgetHead: '',
      subHead: '',
      linkedGrantId: '',
      allocatedAmount: '',
      revisedAmount: '',
      revisedTouched: false,
      q1Allocation: '',
      q2Allocation: '',
      q3Allocation: '',
      q4Allocation: '',
      status: 'Approved',
      remarks: '',
    });
  };

  const resetExpenseForm = () => {
    setEditingId(null);
    setFormError(null);
    setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    setExpenseForm({
      financialYear: defaultFy,
      expenseDate: getTodayIso(),
      voucherNo: '',
      linkedBudgetId: '',
      budgetHead: '',
      subHead: '',
      linkedGrantId: '',
      linkedGrantTitle: '',
      activityTheme: '',
      vendorPayeeName: '',
      paymentMode: 'NEFT / RTGS',
      referenceNo: '',
      grossAmount: '',
      tdsDeduction: '',
      billInvoiceNo: '',
      approvalStatus: 'Pending',
      description: '',
      remarks: '',
    });
  };

  // =========================================================================
  // SUBMIT HANDLERS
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

  const handleSubmitGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const donorName = grantForm.donorName.trim();
    const grantTitle = grantForm.grantTitle.trim();
    const sanctionedAmount = parseAmount(grantForm.sanctionedAmount);
    const receivedAmount = parseAmount(grantForm.receivedAmount);

    if (!donorName) {
      setFormError('Please enter Donor / Funding Agency Name.');
      return;
    }
    if (!grantTitle) {
      setFormError('Please enter Grant / Fund Title.');
      return;
    }
    if (sanctionedAmount <= 0 && receivedAmount <= 0) {
      setFormError('Please enter a valid Sanctioned Amount or Received Amount.');
      return;
    }

    const fy = grantForm.financialYear || getCurrentFinancialYear(grantForm.receiptDate);
    const grantCode =
      grantForm.grantCode.trim() || nextAutoCode('GRT', fy, grants.length);

    const existingGrant = editingId ? grants.find((g) => g.id === editingId) : null;
    const record: FinanceGrantRecord = {
      id: editingId || generateId(),
      createdAt: existingGrant?.createdAt || new Date().toISOString(),
      ...buildGeoMeta(geo),
      financialYear: fy,
      receiptDate: grantForm.receiptDate,
      grantCode,
      donorName,
      grantTitle,
      trancheNo: grantForm.trancheNo.trim(),
      sanctionedAmount,
      receivedAmount,
      paymentMode: grantForm.paymentMode || 'NEFT / RTGS',
      referenceNo: grantForm.referenceNo.trim(),
      bankAccount: grantForm.bankAccount.trim(),
      utilizationDeadline: grantForm.utilizationDeadline,
      status: grantForm.status,
      remarks: grantForm.remarks.trim(),
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await onUpdateGrant(record);
      } else {
        await onAddGrant(record);
      }
      resetGrantForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save grant receipt. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const budgetHead = budgetForm.budgetHead.trim();
    const allocatedAmount = parseAmount(budgetForm.allocatedAmount);
    const revisedAmount =
      budgetForm.revisedAmount.trim() !== ''
        ? parseAmount(budgetForm.revisedAmount)
        : allocatedAmount;

    if (!budgetHead) {
      setFormError('Please select or enter a Budget Head.');
      return;
    }
    if (allocatedAmount <= 0 && revisedAmount <= 0) {
      setFormError('Please enter a valid Allocated Budget Amount.');
      return;
    }

    const fy = budgetForm.financialYear || defaultFy;
    const budgetCode =
      budgetForm.budgetCode.trim() || nextAutoCode('BDG', fy, budgets.length);
    const linkedGrant = grants.find((g) => g.id === budgetForm.linkedGrantId);

    const existingBudget = editingId ? budgets.find((b) => b.id === editingId) : null;
    const record: FinanceBudgetRecord = {
      id: editingId || generateId(),
      createdAt: existingBudget?.createdAt || new Date().toISOString(),
      ...buildGeoMeta(geo),
      financialYear: fy,
      budgetCode,
      budgetHead,
      subHead: budgetForm.subHead.trim(),
      linkedGrantId: linkedGrant ? linkedGrant.id : '',
      linkedGrantTitle: linkedGrant
        ? `${linkedGrant.grantCode} — ${linkedGrant.grantTitle}`
        : '',
      allocatedAmount,
      revisedAmount,
      q1Allocation: parseAmount(budgetForm.q1Allocation),
      q2Allocation: parseAmount(budgetForm.q2Allocation),
      q3Allocation: parseAmount(budgetForm.q3Allocation),
      q4Allocation: parseAmount(budgetForm.q4Allocation),
      status: budgetForm.status,
      remarks: budgetForm.remarks.trim(),
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await onUpdateBudget(record);
      } else {
        await onAddBudget(record);
      }
      resetBudgetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save budget head. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const budgetHead = expenseForm.budgetHead.trim();
    const vendorPayeeName = expenseForm.vendorPayeeName.trim();
    const grossAmount = parseAmount(expenseForm.grossAmount);
    const tdsDeduction = parseAmount(expenseForm.tdsDeduction);

    if (!budgetHead) {
      setFormError('Please link a Budget Line or select a Budget Head.');
      return;
    }
    if (!vendorPayeeName) {
      setFormError('Please enter Vendor / Payee Name.');
      return;
    }
    if (grossAmount <= 0) {
      setFormError('Please enter a valid Gross Expense Amount.');
      return;
    }
    if (tdsDeduction > grossAmount) {
      setFormError('TDS Deduction cannot exceed Gross Amount.');
      return;
    }

    const netAmount = Math.max(0, Number((grossAmount - tdsDeduction).toFixed(2)));
    const fy = expenseForm.financialYear || getCurrentFinancialYear(expenseForm.expenseDate);
    const voucherNo =
      expenseForm.voucherNo.trim() || nextAutoCode('VCH', fy, expenses.length);

    const linkedGrant = grants.find((g) => g.id === expenseForm.linkedGrantId);
    const resolvedGrantTitle = linkedGrant
      ? `${linkedGrant.grantCode} — ${linkedGrant.grantTitle}`
      : expenseForm.linkedGrantTitle;

    const existingExpense = editingId ? expenses.find((x) => x.id === editingId) : null;
    const record: FinanceExpenseRecord = {
      id: editingId || generateId(),
      createdAt: existingExpense?.createdAt || new Date().toISOString(),
      ...buildGeoMeta(geo),
      financialYear: fy,
      expenseDate: expenseForm.expenseDate,
      voucherNo,
      linkedBudgetId: expenseForm.linkedBudgetId,
      budgetHead,
      subHead: expenseForm.subHead.trim(),
      linkedGrantId: expenseForm.linkedGrantId,
      linkedGrantTitle: resolvedGrantTitle,
      activityTheme: expenseForm.activityTheme.trim(),
      vendorPayeeName,
      paymentMode: expenseForm.paymentMode || 'NEFT / RTGS',
      referenceNo: expenseForm.referenceNo.trim(),
      grossAmount,
      tdsDeduction,
      netAmount,
      billInvoiceNo: expenseForm.billInvoiceNo.trim(),
      approvalStatus: expenseForm.approvalStatus,
      description: expenseForm.description.trim(),
      remarks: expenseForm.remarks.trim(),
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await onUpdateExpense(record);
      } else {
        await onAddExpense(record);
      }
      resetExpenseForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save expense voucher. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // EDIT POPULATORS
  // =========================================================================
  const startEditGrant = (rec: FinanceGrantRecord) => {
    setEditingId(rec.id);
    setFormError(null);
    setGeo(
      resolveGeoSelection({
        organizationId: rec.organizationId || '',
        organizationName: rec.organizationName || '',
        projectId: rec.projectId || '',
        projectName: rec.projectName || '',
        stateName: rec.stateName || '',
        districtName: rec.districtName || '',
        tehsilName: rec.tehsilName || '',
        blockName: rec.blockName || '',
        clusterName: rec.clusterName || '',
        villageName: rec.villageName || rec.village || '',
      })
    );
    setGrantForm({
      financialYear: rec.financialYear || defaultFy,
      receiptDate: rec.receiptDate || '',
      grantCode: rec.grantCode || '',
      donorName: rec.donorName || '',
      grantTitle: rec.grantTitle || '',
      trancheNo: rec.trancheNo || '',
      sanctionedAmount: rec.sanctionedAmount ? String(rec.sanctionedAmount) : '',
      receivedAmount: rec.receivedAmount ? String(rec.receivedAmount) : '',
      paymentMode: rec.paymentMode || 'NEFT / RTGS',
      referenceNo: rec.referenceNo || '',
      bankAccount: rec.bankAccount || '',
      utilizationDeadline: rec.utilizationDeadline || '',
      status: rec.status || 'Sanctioned',
      remarks: rec.remarks || '',
    });
    if (hideEntryForm && onShowEntryForm) onShowEntryForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEditBudget = (rec: FinanceBudgetRecord) => {
    setEditingId(rec.id);
    setFormError(null);
    setGeo(
      resolveGeoSelection({
        organizationId: rec.organizationId || '',
        organizationName: rec.organizationName || '',
        projectId: rec.projectId || '',
        projectName: rec.projectName || '',
        stateName: rec.stateName || '',
        districtName: rec.districtName || '',
        tehsilName: rec.tehsilName || '',
        blockName: rec.blockName || '',
        clusterName: rec.clusterName || '',
        villageName: rec.villageName || rec.village || '',
      })
    );
    setBudgetForm({
      financialYear: rec.financialYear || defaultFy,
      budgetCode: rec.budgetCode || '',
      budgetHead: rec.budgetHead || '',
      subHead: rec.subHead || '',
      linkedGrantId: rec.linkedGrantId || '',
      allocatedAmount: rec.allocatedAmount ? String(rec.allocatedAmount) : '',
      revisedAmount: rec.revisedAmount ? String(rec.revisedAmount) : '',
      revisedTouched: true,
      q1Allocation: rec.q1Allocation ? String(rec.q1Allocation) : '',
      q2Allocation: rec.q2Allocation ? String(rec.q2Allocation) : '',
      q3Allocation: rec.q3Allocation ? String(rec.q3Allocation) : '',
      q4Allocation: rec.q4Allocation ? String(rec.q4Allocation) : '',
      status: rec.status || 'Approved',
      remarks: rec.remarks || '',
    });
    if (hideEntryForm && onShowEntryForm) onShowEntryForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startEditExpense = (rec: FinanceExpenseRecord) => {
    setEditingId(rec.id);
    setFormError(null);
    setGeo(
      resolveGeoSelection({
        organizationId: rec.organizationId || '',
        organizationName: rec.organizationName || '',
        projectId: rec.projectId || '',
        projectName: rec.projectName || '',
        stateName: rec.stateName || '',
        districtName: rec.districtName || '',
        tehsilName: rec.tehsilName || '',
        blockName: rec.blockName || '',
        clusterName: rec.clusterName || '',
        villageName: rec.villageName || rec.village || '',
      })
    );
    setExpenseForm({
      financialYear: rec.financialYear || defaultFy,
      expenseDate: rec.expenseDate || '',
      voucherNo: rec.voucherNo || '',
      linkedBudgetId: rec.linkedBudgetId || '',
      budgetHead: rec.budgetHead || '',
      subHead: rec.subHead || '',
      linkedGrantId: rec.linkedGrantId || '',
      linkedGrantTitle: rec.linkedGrantTitle || '',
      activityTheme: rec.activityTheme || '',
      vendorPayeeName: rec.vendorPayeeName || '',
      paymentMode: rec.paymentMode || 'NEFT / RTGS',
      referenceNo: rec.referenceNo || '',
      grossAmount: rec.grossAmount ? String(rec.grossAmount) : '',
      tdsDeduction: rec.tdsDeduction ? String(rec.tdsDeduction) : '',
      billInvoiceNo: rec.billInvoiceNo || '',
      approvalStatus: rec.approvalStatus || 'Pending',
      description: rec.description || '',
      remarks: rec.remarks || '',
    });
    if (hideEntryForm && onShowEntryForm) onShowEntryForm();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // =========================================================================
  // DELETE CAPTCHA HANDLERS
  // =========================================================================
  const openDeleteModal = (id: string, label: string, sublabel: string) => {
    setDeleteTarget({ id, label, sublabel });
    setDeleteCaptcha(generateDeleteMathCaptcha());
    setDeleteAnswer('');
    setDeleteError(null);
  };

  const confirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget) return;
    if (Number(deleteAnswer.trim()) !== deleteCaptcha.answer) {
      setDeleteError('Incorrect answer. Please solve the arithmetic challenge to confirm deletion.');
      setDeleteCaptcha(generateDeleteMathCaptcha());
      setDeleteAnswer('');
      return;
    }
    setDeleting(true);
    try {
      if (mode === 'grants') {
        await onDeleteGrant(deleteTarget.id);
      } else if (mode === 'budgets') {
        await onDeleteBudget(deleteTarget.id);
      } else {
        await onDeleteExpense(deleteTarget.id);
      }
      if (editingId === deleteTarget.id) {
        if (mode === 'grants') resetGrantForm();
        else if (mode === 'budgets') resetBudgetForm();
        else resetExpenseForm();
      }
      setDeleteTarget(null);
    } catch (err: any) {
      setDeleteError(err?.message || 'Unable to delete record right now.');
    } finally {
      setDeleting(false);
    }
  };

  // =========================================================================
  // FILTERED LISTS & KPIs
  // =========================================================================
  const allFys = useMemo(() => {
    const set = new Set<string>(DEFAULT_FINANCIAL_YEARS);
    grants.forEach((g) => g.financialYear && set.add(g.financialYear));
    budgets.forEach((b) => b.financialYear && set.add(b.financialYear));
    expenses.forEach((e) => e.financialYear && set.add(e.financialYear));
    return Array.from(set).sort();
  }, [grants, budgets, expenses]);

  const filteredGrants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return grants.filter((g) => {
      if (fyFilter !== 'ALL' && g.financialYear !== fyFilter) return false;
      if (statusFilter !== 'ALL' && g.status !== statusFilter) return false;
      if (!q) return true;
      return [
        g.grantCode,
        g.donorName,
        g.grantTitle,
        g.trancheNo,
        g.referenceNo,
        g.bankAccount,
        g.projectName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [grants, fyFilter, statusFilter, searchQuery]);

  const filteredBudgets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return budgets.filter((b) => {
      if (fyFilter !== 'ALL' && b.financialYear !== fyFilter) return false;
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (secondaryFilter !== 'ALL' && b.linkedGrantId !== secondaryFilter) return false;
      if (!q) return true;
      return [
        b.budgetCode,
        b.budgetHead,
        b.subHead,
        b.linkedGrantTitle,
        b.projectName,
        b.remarks,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [budgets, fyFilter, statusFilter, secondaryFilter, searchQuery]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((e) => {
      if (fyFilter !== 'ALL' && e.financialYear !== fyFilter) return false;
      if (statusFilter !== 'ALL' && e.approvalStatus !== statusFilter) return false;
      if (secondaryFilter !== 'ALL' && e.budgetHead !== secondaryFilter) return false;
      if (!q) return true;
      return [
        e.voucherNo,
        e.budgetHead,
        e.subHead,
        e.vendorPayeeName,
        e.billInvoiceNo,
        e.referenceNo,
        e.description,
        e.activityTheme,
        e.projectName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [expenses, fyFilter, statusFilter, secondaryFilter, searchQuery]);

  // Grant KPIs
  const grantKpis = useMemo(() => {
    const totalSanctioned = filteredGrants.reduce((s, g) => s + (Number(g.sanctionedAmount) || 0), 0);
    const totalReceived = filteredGrants.reduce((s, g) => s + (Number(g.receivedAmount) || 0), 0);
    const pending = Math.max(0, totalSanctioned - totalReceived);
    const pct = totalSanctioned > 0 ? Math.min(100, (totalReceived / totalSanctioned) * 100) : 0;
    return { count: filteredGrants.length, totalSanctioned, totalReceived, pending, pct };
  }, [filteredGrants]);

  // Budget KPIs
  const budgetKpis = useMemo(() => {
    const totalAllocated = filteredBudgets.reduce((s, b) => s + (Number(b.allocatedAmount) || 0), 0);
    const totalEffective = filteredBudgets.reduce(
      (s, b) => s + (Number(b.revisedAmount) > 0 ? Number(b.revisedAmount) : Number(b.allocatedAmount) || 0),
      0
    );
    const totalSpent = filteredBudgets.reduce((s, b) => s + (spentByBudgetId.get(b.id) || 0), 0);
    const balance = totalEffective - totalSpent;
    const pct = totalEffective > 0 ? (totalSpent / totalEffective) * 100 : 0;
    return { count: filteredBudgets.length, totalAllocated, totalEffective, totalSpent, balance, pct };
  }, [filteredBudgets, spentByBudgetId]);

  // Expense KPIs
  const expenseKpis = useMemo(() => {
    const valid = filteredExpenses.filter((e) => e.approvalStatus !== 'Rejected');
    const totalGross = valid.reduce((s, e) => s + (Number(e.grossAmount) || 0), 0);
    const totalTds = valid.reduce((s, e) => s + (Number(e.tdsDeduction) || 0), 0);
    const totalNet = valid.reduce((s, e) => s + (Number(e.netAmount) || 0), 0);
    const pendingCount = filteredExpenses.filter((e) => e.approvalStatus === 'Pending').length;
    return { count: filteredExpenses.length, totalGross, totalTds, totalNet, pendingCount };
  }, [filteredExpenses]);

  // Live selected budget balance preview in Expense Entry
  const selectedBudgetForExpense = useMemo(
    () => budgets.find((b) => b.id === expenseForm.linkedBudgetId) || null,
    [budgets, expenseForm.linkedBudgetId]
  );

  const selectedBudgetMetrics = useMemo(() => {
    if (!selectedBudgetForExpense) return null;
    const effectiveBudget =
      Number(selectedBudgetForExpense.revisedAmount) > 0
        ? Number(selectedBudgetForExpense.revisedAmount)
        : Number(selectedBudgetForExpense.allocatedAmount) || 0;
    const rawSpent = spentByBudgetId.get(selectedBudgetForExpense.id) || 0;
    const editingOwnAmount = editingId
      ? (() => {
          const prev = expenses.find((e) => e.id === editingId);
          if (
            prev &&
            prev.linkedBudgetId === selectedBudgetForExpense.id &&
            prev.approvalStatus !== 'Rejected'
          ) {
            return Number(prev.grossAmount) || 0;
          }
          return 0;
        })()
      : 0;
    const spentExcludingCurrent = Math.max(0, rawSpent - editingOwnAmount);
    const currentInput = parseAmount(expenseForm.grossAmount);
    const remainingBefore = effectiveBudget - spentExcludingCurrent;
    const remainingAfter = remainingBefore - currentInput;
    return {
      effectiveBudget,
      spentExcludingCurrent,
      remainingBefore,
      remainingAfter,
      overBudget: remainingAfter < 0,
    };
  }, [selectedBudgetForExpense, spentByBudgetId, editingId, expenses, expenseForm.grossAmount]);

  const quarterlySum =
    parseAmount(budgetForm.q1Allocation) +
    parseAmount(budgetForm.q2Allocation) +
    parseAmount(budgetForm.q3Allocation) +
    parseAmount(budgetForm.q4Allocation);

  const effectiveBudgetPreview =
    budgetForm.revisedAmount.trim() !== ''
      ? parseAmount(budgetForm.revisedAmount)
      : parseAmount(budgetForm.allocatedAmount);

  const computedExpenseNet = Math.max(
    0,
    Number((parseAmount(expenseForm.grossAmount) - parseAmount(expenseForm.tdsDeduction)).toFixed(2))
  );

  // =========================================================================
  // CSV EXPORT HANDLERS
  // =========================================================================
  const handleExportGrantsCSV = () => {
    const rows = filteredGrants.map((g, idx) => {
      const pending = Math.max(0, (Number(g.sanctionedAmount) || 0) - (Number(g.receivedAmount) || 0));
      const spent = spentByGrantId.get(g.id) || 0;
      return {
        'S.No': idx + 1,
        'Grant Code': g.grantCode,
        'Financial Year': g.financialYear,
        'Receipt Date': g.receiptDate,
        'Donor / Funding Agency': g.donorName,
        'Grant Title': g.grantTitle,
        'Tranche / Installment': g.trancheNo,
        'Sanctioned Amount (INR)': g.sanctionedAmount,
        'Received Amount (INR)': g.receivedAmount,
        'Pending Receivable (INR)': pending,
        'Utilized Against Grant (INR)': spent,
        'Payment Mode': g.paymentMode,
        'UTR / Reference No': g.referenceNo,
        'Bank Account / Ledger': g.bankAccount,
        'Utilization Deadline': g.utilizationDeadline,
        Status: g.status,
        Organization: g.organizationName || '',
        Project: g.projectName || '',
        State: g.stateName || '',
        District: g.districtName || '',
        Village: g.village || '',
        Remarks: g.remarks,
      };
    });
    onExportCSV(rows, 'Finance_Grants_Fund_Receipts.csv');
  };

  const handleExportBudgetsCSV = () => {
    const rows = filteredBudgets.map((b, idx) => {
      const effective =
        Number(b.revisedAmount) > 0 ? Number(b.revisedAmount) : Number(b.allocatedAmount) || 0;
      const spent = spentByBudgetId.get(b.id) || 0;
      const balance = effective - spent;
      const utilPct = effective > 0 ? Number(((spent / effective) * 100).toFixed(2)) : 0;
      return {
        'S.No': idx + 1,
        'Budget Code': b.budgetCode,
        'Financial Year': b.financialYear,
        'Budget Head': b.budgetHead,
        'Sub-Head / Line Item': b.subHead,
        'Linked Grant': b.linkedGrantTitle,
        'Allocated Amount (INR)': b.allocatedAmount,
        'Revised Amount (INR)': b.revisedAmount,
        'Q1 Apr-Jun (INR)': b.q1Allocation,
        'Q2 Jul-Sep (INR)': b.q2Allocation,
        'Q3 Oct-Dec (INR)': b.q3Allocation,
        'Q4 Jan-Mar (INR)': b.q4Allocation,
        'Utilized Expense (INR)': spent,
        'Remaining Balance (INR)': balance,
        'Utilization %': utilPct,
        Status: b.status,
        Organization: b.organizationName || '',
        Project: b.projectName || '',
        Remarks: b.remarks,
      };
    });
    onExportCSV(rows, 'Finance_Budget_Master.csv');
  };

  const handleExportExpensesCSV = () => {
    const rows = filteredExpenses.map((e, idx) => ({
      'S.No': idx + 1,
      'Voucher No': e.voucherNo,
      'Expense Date': e.expenseDate,
      'Financial Year': e.financialYear,
      'Budget Head': e.budgetHead,
      'Sub-Head': e.subHead,
      'Linked Grant': e.linkedGrantTitle,
      'Activity / Theme': e.activityTheme,
      'Vendor / Payee Name': e.vendorPayeeName,
      'Bill / Invoice No': e.billInvoiceNo,
      'Payment Mode': e.paymentMode,
      'UTR / Cheque / Reference No': e.referenceNo,
      'Gross Amount (INR)': e.grossAmount,
      'TDS Deduction (INR)': e.tdsDeduction,
      'Net Paid / Payable (INR)': e.netAmount,
      'Approval Status': e.approvalStatus,
      Description: e.description,
      Organization: e.organizationName || '',
      Project: e.projectName || '',
      Village: e.village || '',
      Remarks: e.remarks,
    }));
    onExportCSV(rows, 'Finance_Expense_Register.csv');
  };

  // Badge helper
  const statusBadgeClass = (status: string) => {
    switch (status) {
      case 'Received':
      case 'Approved':
      case 'Paid':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'Partially Received':
      case 'Revised':
      case 'Pending':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'Sanctioned':
      case 'Draft':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'Frozen':
      case 'Closed':
        return 'bg-slate-100 text-slate-700 border-slate-300';
      case 'Rejected':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  const distinctExpenseHeads = useMemo(
    () =>
      Array.from(
        new Set(expenses.map((e) => e.budgetHead).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b)),
    [expenses]
  );

  // =========================================================================
  // RENDER
  // =========================================================================
  return (
    <div className="space-y-5">
      {/* =================================================================== */}
      {/* KPI SUMMARY STRIP                                                   */}
      {/* =================================================================== */}
      {mode === 'grants' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Grants &amp; Tranches</span>
              <Landmark className="w-4 h-4 text-blue-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
              {grantKpis.count}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Active filtered grant entries</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Total Sanctioned</span>
              <IndianRupee className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums">
              {formatINR(grantKpis.totalSanctioned)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Approved donor commitment</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Total Fund Received</span>
              <Wallet className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
              {formatINR(grantKpis.totalReceived)}
            </div>
            <div className="mt-0.5 text-[11px] text-emerald-700 font-medium">
              {grantKpis.pct.toFixed(1)}% of sanctioned received
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Pending Receivable</span>
              <Building2 className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">
              {formatINR(grantKpis.pending)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Balance tranches awaited</div>
          </div>
        </div>
      )}

      {mode === 'budgets' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Budget Line Items</span>
              <PieChart className="w-4 h-4 text-blue-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
              {budgetKpis.count}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              Original: {formatINR(budgetKpis.totalAllocated)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Effective Budget</span>
              <IndianRupee className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums">
              {formatINR(budgetKpis.totalEffective)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Revised / approved ceiling</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Utilized (Booked)</span>
              <Receipt className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">
              {formatINR(budgetKpis.totalSpent)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600 font-medium">
              {budgetKpis.pct.toFixed(1)}% utilization across lines
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Available Balance</span>
              <Wallet className="w-4 h-4 text-emerald-600" />
            </div>
            <div
              className={`mt-1.5 text-2xl font-bold tabular-nums ${
                budgetKpis.balance < 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {formatINR(budgetKpis.balance)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {budgetKpis.balance < 0 ? 'Over-utilized budget alert' : 'Unspent budget available'}
            </div>
          </div>
        </div>
      )}

      {mode === 'expenses' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Expense Vouchers</span>
              <Receipt className="w-4 h-4 text-blue-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
              {expenseKpis.count}
            </div>
            <div className="mt-0.5 text-[11px] text-amber-700 font-medium">
              {expenseKpis.pendingCount} pending approval
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Total Gross Expense</span>
              <IndianRupee className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums">
              {formatINR(expenseKpis.totalGross)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Excluding rejected vouchers</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>TDS Deducted</span>
              <Calculator className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">
              {formatINR(expenseKpis.totalTds)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Statutory tax withheld</div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Net Payable / Paid</span>
              <Wallet className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">
              {formatINR(expenseKpis.totalNet)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Net disbursement amount</div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ENTRY FORM CARD                                                     */}
      {/* =================================================================== */}
      {!hideEntryForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#8AAEF7] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {mode === 'grants' && <Landmark className="w-5 h-5 text-blue-900" />}
              {mode === 'budgets' && <PieChart className="w-5 h-5 text-blue-900" />}
              {mode === 'expenses' && <Receipt className="w-5 h-5 text-blue-900" />}
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {mode === 'grants' &&
                    (editingId ? 'Edit Grant / Fund Receipt' : 'New Grant & Fund Receipt Entry')}
                  {mode === 'budgets' &&
                    (editingId ? 'Edit Budget Master Line' : 'New Budget Master Allocation')}
                  {mode === 'expenses' &&
                    (editingId ? 'Edit Expense Voucher' : 'New Expense Voucher Entry')}
                </h3>
                <p className="text-[11px] text-slate-700">
                  {mode === 'grants' &&
                    'Track donor sanctions, tranche receipts, bank references, and utilization deadlines.'}
                  {mode === 'budgets' &&
                    'Define financial-year budget heads, link to donor grants, and phase quarterly targets.'}
                  {mode === 'expenses' &&
                    'Record vouchers against Budget Master heads with automatic TDS and balance checks.'}
                </p>
              </div>
            </div>

            {editingId && (
              <button
                type="button"
                onClick={() => {
                  if (mode === 'grants') resetGrantForm();
                  else if (mode === 'budgets') resetBudgetForm();
                  else resetExpenseForm();
                }}
                className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <form
            onSubmit={
              mode === 'grants'
                ? handleSubmitGrant
                : mode === 'budgets'
                  ? handleSubmitBudget
                  : handleSubmitExpense
            }
            className="p-5 space-y-5"
          >
            {formError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Organization, Project & Optional Location Scope */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-2.5">
                Organization, Project &amp; Location Scope (Location fields optional for Project-level Finance)
              </div>
              <ProjectGeoLinkSelector
                value={geo}
                onChange={setGeo}
                compact={true}
                showVillage={true}
                showGramPanchayat={false}
                requiredFields={{
                  stateName: false,
                  districtName: false,
                  blockName: false,
                  villageName: false,
                }}
              />
            </div>

            {/* =============================================================== */}
            {/* FORM 1: GRANTS & FUND RECEIPTS                                  */}
            {/* =============================================================== */}
            {mode === 'grants' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Financial Year *
                  </label>
                  <select
                    value={grantForm.financialYear}
                    onChange={(e) =>
                      setGrantForm((p) => ({ ...p, financialYear: e.target.value }))
                    }
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {allFys.map((fy) => (
                      <option key={fy} value={fy}>
                        FY {fy}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Receipt / Sanction Date *
                  </label>
                  <input
                    type="date"
                    value={grantForm.receiptDate}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setGrantForm((p) => ({
                        ...p,
                        receiptDate: nextDate,
                        financialYear: nextDate ? getCurrentFinancialYear(nextDate) : p.financialYear,
                      }));
                    }}
                    required
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Grant Code
                  </label>
                  <input
                    type="text"
                    value={grantForm.grantCode}
                    onChange={(e) => setGrantForm((p) => ({ ...p, grantCode: e.target.value }))}
                    placeholder={`Auto: ${nextAutoCode('GRT', grantForm.financialYear, grants.length)}`}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tranche / Installment No.
                  </label>
                  <input
                    type="text"
                    value={grantForm.trancheNo}
                    onChange={(e) => setGrantForm((p) => ({ ...p, trancheNo: e.target.value }))}
                    placeholder="e.g. Tranche 1 / Installment 2"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Donor / Funding Agency Name *
                  </label>
                  <input
                    type="text"
                    value={grantForm.donorName}
                    onChange={(e) => setGrantForm((p) => ({ ...p, donorName: e.target.value }))}
                    required
                    placeholder="e.g. NABARD / Tata Trusts / CSR Partner / Govt Dept"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Grant / Fund Title *
                  </label>
                  <input
                    type="text"
                    value={grantForm.grantTitle}
                    onChange={(e) => setGrantForm((p) => ({ ...p, grantTitle: e.target.value }))}
                    required
                    placeholder="e.g. Climate Resilient Agriculture Phase II"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sanctioned Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={grantForm.sanctionedAmount}
                    onChange={(e) => {
                      const nextSanctioned = e.target.value;
                      setGrantForm((p) => {
                        const s = parseAmount(nextSanctioned);
                        const r = parseAmount(p.receivedAmount);
                        let nextStatus = p.status;
                        if (s > 0 && r >= s) nextStatus = 'Received';
                        else if (r > 0 && r < s) nextStatus = 'Partially Received';
                        else if (r === 0 && p.status !== 'Closed') nextStatus = 'Sanctioned';
                        return { ...p, sanctionedAmount: nextSanctioned, status: nextStatus };
                      });
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Received Amount (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={grantForm.receivedAmount}
                    onChange={(e) => {
                      const nextReceived = e.target.value;
                      setGrantForm((p) => {
                        const s = parseAmount(p.sanctionedAmount);
                        const r = parseAmount(nextReceived);
                        let nextStatus = p.status;
                        if (s > 0 && r >= s) nextStatus = 'Received';
                        else if (r > 0 && r < s) nextStatus = 'Partially Received';
                        else if (r === 0 && p.status !== 'Closed') nextStatus = 'Sanctioned';
                        return { ...p, receivedAmount: nextReceived, status: nextStatus };
                      });
                    }}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
                  />
                </div>

                <div>
                  <ManagedDropdown
                    fieldKey="finance_payment_mode"
                    label="Payment Mode"
                    value={grantForm.paymentMode}
                    onChange={(val) => setGrantForm((p) => ({ ...p, paymentMode: val }))}
                    defaultOptions={DEFAULT_PAYMENT_MODES}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    UTR / Cheque / Reference No.
                  </label>
                  <input
                    type="text"
                    value={grantForm.referenceNo}
                    onChange={(e) => setGrantForm((p) => ({ ...p, referenceNo: e.target.value }))}
                    placeholder="Bank UTR or Cheque No."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bank Account / Ledger
                  </label>
                  <input
                    type="text"
                    value={grantForm.bankAccount}
                    onChange={(e) => setGrantForm((p) => ({ ...p, bankAccount: e.target.value }))}
                    placeholder="e.g. SBI Project A/C - 4821"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Utilization Deadline
                  </label>
                  <input
                    type="date"
                    value={grantForm.utilizationDeadline}
                    onChange={(e) =>
                      setGrantForm((p) => ({ ...p, utilizationDeadline: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Grant Status *
                  </label>
                  <select
                    value={grantForm.status}
                    onChange={(e) =>
                      setGrantForm((p) => ({ ...p, status: e.target.value as FinanceGrantStatus }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {GRANT_STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pending Receivable (Auto)
                  </label>
                  <div className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-100 text-slate-800 font-bold tabular-nums">
                    {formatINR(
                      Math.max(
                        0,
                        parseAmount(grantForm.sanctionedAmount) -
                          parseAmount(grantForm.receivedAmount)
                      )
                    )}
                  </div>
                </div>

                <div className="md:col-span-2 lg:col-span-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Remarks / Sanction Letter Details
                  </label>
                  <input
                    type="text"
                    value={grantForm.remarks}
                    onChange={(e) => setGrantForm((p) => ({ ...p, remarks: e.target.value }))}
                    placeholder="MoU reference, conditions, or tranche notes..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* FORM 2: BUDGET MASTER                                           */}
            {/* =============================================================== */}
            {mode === 'budgets' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Financial Year *
                    </label>
                    <select
                      value={budgetForm.financialYear}
                      onChange={(e) =>
                        setBudgetForm((p) => ({ ...p, financialYear: e.target.value }))
                      }
                      required
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {allFys.map((fy) => (
                        <option key={fy} value={fy}>
                          FY {fy}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Budget Code
                    </label>
                    <input
                      type="text"
                      value={budgetForm.budgetCode}
                      onChange={(e) =>
                        setBudgetForm((p) => ({ ...p, budgetCode: e.target.value }))
                      }
                      placeholder={`Auto: ${nextAutoCode('BDG', budgetForm.financialYear, budgets.length)}`}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <ManagedDropdown
                      fieldKey="finance_budget_head"
                      label="Budget Head"
                      required
                      value={budgetForm.budgetHead}
                      onChange={(val) =>
                        setBudgetForm((p) => ({
                          ...p,
                          budgetHead: val,
                          subHead: val !== p.budgetHead ? '' : p.subHead,
                        }))
                      }
                      defaultOptions={mergedBudgetHeadOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Sub-Head / Line Item
                    </label>
                    {linkedSubHeadsForBudgetForm.length > 0 ? (
                      <select
                        value={budgetForm.subHead}
                        onChange={(e) =>
                          setBudgetForm((p) => ({ ...p, subHead: e.target.value }))
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">-- Select Linked Sub-Head --</option>
                        {linkedSubHeadsForBudgetForm.map((sh) => (
                          <option key={sh} value={sh}>
                            {sh}
                          </option>
                        ))}
                        {budgetForm.subHead &&
                          !linkedSubHeadsForBudgetForm.includes(budgetForm.subHead) && (
                            <option value={budgetForm.subHead}>{budgetForm.subHead}</option>
                          )}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={budgetForm.subHead}
                        onChange={(e) =>
                          setBudgetForm((p) => ({ ...p, subHead: e.target.value }))
                        }
                        placeholder="e.g. Farmer Field School / Seeds"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Linked Grant / Funding Source (Optional)
                    </label>
                    <select
                      value={budgetForm.linkedGrantId}
                      onChange={(e) =>
                        setBudgetForm((p) => ({ ...p, linkedGrantId: e.target.value }))
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">-- General / Unlinked Budget --</option>
                      {grants.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.grantCode} — {g.grantTitle} ({g.donorName}, Sanctioned:{' '}
                          {formatINR(g.sanctionedAmount)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Allocated Amount (₹) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={budgetForm.allocatedAmount}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBudgetForm((p) => ({
                          ...p,
                          allocatedAmount: val,
                          revisedAmount: p.revisedTouched ? p.revisedAmount : val,
                        }));
                      }}
                      required
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Revised / Effective Budget (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={budgetForm.revisedAmount}
                      onChange={(e) =>
                        setBudgetForm((p) => ({
                          ...p,
                          revisedAmount: e.target.value,
                          revisedTouched: true,
                        }))
                      }
                      placeholder="Defaults to Allocated"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
                    />
                  </div>
                </div>

                {/* Quarterly Phasing */}
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="text-xs font-bold text-indigo-950">
                      Quarterly Budget Phasing (Optional)
                      <span className="ml-2 font-normal text-indigo-700">
                        Sum: {formatINR(quarterlySum)}
                        {effectiveBudgetPreview > 0 && quarterlySum > 0 && (
                          <span
                            className={`ml-1.5 font-semibold ${
                              Math.abs(quarterlySum - effectiveBudgetPreview) > 1
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            (vs Effective {formatINR(effectiveBudgetPreview)})
                          </span>
                        )}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const eff = effectiveBudgetPreview;
                        if (eff <= 0) return;
                        const q = Number((eff / 4).toFixed(2));
                        const q4 = Number((eff - q * 3).toFixed(2));
                        setBudgetForm((p) => ({
                          ...p,
                          q1Allocation: String(q),
                          q2Allocation: String(q),
                          q3Allocation: String(q),
                          q4Allocation: String(q4),
                        }));
                      }}
                      className="px-2.5 py-1 bg-white hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[11px] font-semibold transition"
                    >
                      Auto-Split Equal Quarters
                    </button>
                  </div>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Q1 (Apr – Jun) ₹
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={budgetForm.q1Allocation}
                        onChange={(e) =>
                          setBudgetForm((p) => ({ ...p, q1Allocation: e.target.value }))
                        }
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-sm bg-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Q2 (Jul – Sep) ₹
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={budgetForm.q2Allocation}
                        onChange={(e) =>
                          setBudgetForm((p) => ({ ...p, q2Allocation: e.target.value }))
                        }
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-sm bg-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Q3 (Oct – Dec) ₹
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={budgetForm.q3Allocation}
                        onChange={(e) =>
                          setBudgetForm((p) => ({ ...p, q3Allocation: e.target.value }))
                        }
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-sm bg-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Q4 (Jan – Mar) ₹
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={budgetForm.q4Allocation}
                        onChange={(e) =>
                          setBudgetForm((p) => ({ ...p, q4Allocation: e.target.value }))
                        }
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-sm bg-white tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Budget Status *
                    </label>
                    <select
                      value={budgetForm.status}
                      onChange={(e) =>
                        setBudgetForm((p) => ({
                          ...p,
                          status: e.target.value as FinanceBudgetStatus,
                        }))
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {BUDGET_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Remarks / Cost Assumptions
                    </label>
                    <input
                      type="text"
                      value={budgetForm.remarks}
                      onChange={(e) => setBudgetForm((p) => ({ ...p, remarks: e.target.value }))}
                      placeholder="Unit rate assumptions, board approval date, or revision notes..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* FORM 3: EXPENSE ENTRY                                           */}
            {/* =============================================================== */}
            {mode === 'expenses' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Expense Date *
                    </label>
                    <input
                      type="date"
                      value={expenseForm.expenseDate}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        setExpenseForm((p) => ({
                          ...p,
                          expenseDate: nextDate,
                          financialYear: nextDate
                            ? getCurrentFinancialYear(nextDate)
                            : p.financialYear,
                        }));
                      }}
                      required
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Financial Year *
                    </label>
                    <select
                      value={expenseForm.financialYear}
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, financialYear: e.target.value }))
                      }
                      required
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {allFys.map((fy) => (
                        <option key={fy} value={fy}>
                          FY {fy}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Voucher No.
                    </label>
                    <input
                      type="text"
                      value={expenseForm.voucherNo}
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, voucherNo: e.target.value }))
                      }
                      placeholder={`Auto: ${nextAutoCode('VCH', expenseForm.financialYear, expenses.length)}`}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Bill / Invoice No.
                    </label>
                    <input
                      type="text"
                      value={expenseForm.billInvoiceNo}
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, billInvoiceNo: e.target.value }))
                      }
                      placeholder="Vendor Bill / Invoice No."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Link to Budget Master Line (Recommended)
                    </label>
                    <select
                      value={expenseForm.linkedBudgetId}
                      onChange={(e) => {
                        const bId = e.target.value;
                        const found = budgets.find((b) => b.id === bId);
                        if (found) {
                          setExpenseForm((p) => ({
                            ...p,
                            linkedBudgetId: found.id,
                            budgetHead: found.budgetHead,
                            subHead: found.subHead,
                            linkedGrantId: found.linkedGrantId || p.linkedGrantId,
                            linkedGrantTitle: found.linkedGrantTitle || p.linkedGrantTitle,
                            financialYear: found.financialYear || p.financialYear,
                          }));
                        } else {
                          setExpenseForm((p) => ({ ...p, linkedBudgetId: '' }));
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">-- Select Budget Line (or enter Head manually below) --</option>
                      {budgets.map((b) => {
                        const eff =
                          Number(b.revisedAmount) > 0
                            ? Number(b.revisedAmount)
                            : Number(b.allocatedAmount) || 0;
                        const spent = spentByBudgetId.get(b.id) || 0;
                        const bal = eff - spent;
                        return (
                          <option key={b.id} value={b.id}>
                            [{b.financialYear}] {b.budgetCode} — {b.budgetHead}
                            {b.subHead ? ` / ${b.subHead}` : ''} (Bal: {formatINR(bal)})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div>
                    <ManagedDropdown
                      fieldKey="finance_budget_head"
                      label="Budget Head"
                      required
                      value={expenseForm.budgetHead}
                      onChange={(val) =>
                        setExpenseForm((p) => ({
                          ...p,
                          budgetHead: val,
                          subHead: val !== p.budgetHead ? '' : p.subHead,
                        }))
                      }
                      defaultOptions={mergedBudgetHeadOptions}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Sub-Head
                    </label>
                    {linkedSubHeadsForExpenseForm.length > 0 ? (
                      <select
                        value={expenseForm.subHead}
                        onChange={(e) =>
                          setExpenseForm((p) => ({ ...p, subHead: e.target.value }))
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">-- Select Linked Sub-Head --</option>
                        {linkedSubHeadsForExpenseForm.map((sh) => (
                          <option key={sh} value={sh}>
                            {sh}
                          </option>
                        ))}
                        {expenseForm.subHead &&
                          !linkedSubHeadsForExpenseForm.includes(expenseForm.subHead) && (
                            <option value={expenseForm.subHead}>{expenseForm.subHead}</option>
                          )}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={expenseForm.subHead}
                        onChange={(e) =>
                          setExpenseForm((p) => ({ ...p, subHead: e.target.value }))
                        }
                        placeholder="Line item sub-head"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                  </div>
                </div>

                {/* Live Budget Balance Preview Banner */}
                {selectedBudgetMetrics && selectedBudgetForExpense && (
                  <div
                    className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                      selectedBudgetMetrics.overBudget
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      {selectedBudgetMetrics.overBudget ? (
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      <span>
                        Budget Line: {selectedBudgetForExpense.budgetCode} ({selectedBudgetForExpense.budgetHead})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 tabular-nums">
                      <span>
                        Effective: <strong>{formatINR(selectedBudgetMetrics.effectiveBudget)}</strong>
                      </span>
                      <span>
                        Already Spent:{' '}
                        <strong>{formatINR(selectedBudgetMetrics.spentExcludingCurrent)}</strong>
                      </span>
                      <span>
                        Balance After This Entry:{' '}
                        <strong
                          className={
                            selectedBudgetMetrics.overBudget ? 'text-rose-700' : 'text-emerald-700'
                          }
                        >
                          {formatINR(selectedBudgetMetrics.remainingAfter)}
                        </strong>
                      </span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Linked Grant (Optional)
                    </label>
                    <select
                      value={expenseForm.linkedGrantId}
                      onChange={(e) => {
                        const g = grants.find((x) => x.id === e.target.value);
                        setExpenseForm((p) => ({
                          ...p,
                          linkedGrantId: g ? g.id : '',
                          linkedGrantTitle: g ? `${g.grantCode} — ${g.grantTitle}` : '',
                        }));
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">-- Select Grant --</option>
                      {grants.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.grantCode} — {g.grantTitle}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <ManagedDropdown
                      fieldKey="finance_activity_theme"
                      label="Activity / Thematic Area"
                      value={expenseForm.activityTheme}
                      onChange={(val) => setExpenseForm((p) => ({ ...p, activityTheme: val }))}
                      defaultOptions={linkedActivitiesForExpenseForm}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Vendor / Payee Name *
                    </label>
                    <input
                      type="text"
                      value={expenseForm.vendorPayeeName}
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, vendorPayeeName: e.target.value }))
                      }
                      required
                      placeholder="Supplier, Consultant, or Staff Name"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <ManagedDropdown
                      fieldKey="finance_payment_mode"
                      label="Payment Mode"
                      value={expenseForm.paymentMode}
                      onChange={(val) => setExpenseForm((p) => ({ ...p, paymentMode: val }))}
                      defaultOptions={DEFAULT_PAYMENT_MODES}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Gross Amount (₹) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={expenseForm.grossAmount}
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, grossAmount: e.target.value }))
                      }
                      required
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      TDS Deduction (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={expenseForm.tdsDeduction}
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, tdsDeduction: e.target.value }))
                      }
                      placeholder="0.00"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Net Payable Amount (Auto)
                    </label>
                    <div className="w-full px-3 py-2 border border-emerald-200 rounded-lg text-sm bg-emerald-50 text-emerald-900 font-bold tabular-nums">
                      {formatINR(computedExpenseNet)}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      UTR / Cheque / Ref No.
                    </label>
                    <input
                      type="text"
                      value={expenseForm.referenceNo}
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, referenceNo: e.target.value }))
                      }
                      placeholder="Transaction / Cheque Ref"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Approval / Payment Status *
                    </label>
                    <select
                      value={expenseForm.approvalStatus}
                      onChange={(e) =>
                        setExpenseForm((p) => ({
                          ...p,
                          approvalStatus: e.target.value as FinanceExpenseApprovalStatus,
                        }))
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {EXPENSE_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Expense Particulars / Description
                    </label>
                    <input
                      type="text"
                      value={expenseForm.description}
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, description: e.target.value }))
                      }
                      placeholder="Purpose of expenditure, training venue, or procurement details..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Remarks
                    </label>
                    <input
                      type="text"
                      value={expenseForm.remarks}
                      onChange={(e) => setExpenseForm((p) => ({ ...p, remarks: e.target.value }))}
                      placeholder="Audit / verification note"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Submit Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  if (mode === 'grants') resetGrantForm();
                  else if (mode === 'budgets') resetBudgetForm();
                  else resetExpenseForm();
                }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Form</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? 'Saving...'
                    : editingId
                      ? mode === 'grants'
                        ? 'Update Grant Receipt'
                        : mode === 'budgets'
                          ? 'Update Budget Line'
                          : 'Update Expense Voucher'
                      : mode === 'grants'
                        ? 'Save Grant & Fund Receipt'
                        : mode === 'budgets'
                          ? 'Save Budget Line'
                          : 'Save Expense Voucher'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =================================================================== */}
      {/* REGISTER / SUMMARY TABLE                                            */}
      {/* =================================================================== */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#CDCEFD] border-b border-[#9CA1FA] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {mode === 'grants' && `Grants & Fund Receipts Register (${filteredGrants.length})`}
                {mode === 'budgets' && `Budget Master Register (${filteredBudgets.length})`}
                {mode === 'expenses' && `Expense Vouchers Register (${filteredExpenses.length})`}
              </h3>
              <p className="text-[11px] text-slate-700">
                {mode === 'grants' &&
                  'Live donor receipts with sanction vs receipt progress and linked utilization'}
                {mode === 'budgets' &&
                  'Live budget allocations with real-time expense utilization and remaining balance'}
                {mode === 'expenses' &&
                  'Complete voucher register with gross, TDS, net payout, and approval tracking'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hideEntryForm && onShowEntryForm && (
                <button
                  type="button"
                  onClick={onShowEntryForm}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {mode === 'grants'
                      ? 'Add Grant'
                      : mode === 'budgets'
                        ? 'Add Budget'
                        : 'Add Expense'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={
                  mode === 'grants'
                    ? handleExportGrantsCSV
                    : mode === 'budgets'
                      ? handleExportBudgetsCSV
                      : handleExportExpensesCSV
                }
                className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  mode === 'grants'
                    ? 'Search by Grant Code, Donor, Title, or UTR...'
                    : mode === 'budgets'
                      ? 'Search by Budget Code, Head, Sub-Head, or Grant...'
                      : 'Search by Voucher No, Vendor, Bill No, Head, or Description...'
                }
                className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={fyFilter}
                onChange={(e) => setFyFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
              >
                <option value="ALL">All FYs</option>
                {allFys.map((fy) => (
                  <option key={fy} value={fy}>
                    FY {fy}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
            >
              <option value="ALL">All Statuses</option>
              {(mode === 'grants'
                ? GRANT_STATUS_OPTIONS
                : mode === 'budgets'
                  ? BUDGET_STATUS_OPTIONS
                  : EXPENSE_STATUS_OPTIONS
              ).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            {mode === 'budgets' && grants.length > 0 && (
              <select
                value={secondaryFilter}
                onChange={(e) => setSecondaryFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 max-w-[220px]"
              >
                <option value="ALL">All Grants</option>
                {grants.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.grantCode} — {g.donorName}
                  </option>
                ))}
              </select>
            )}

            {mode === 'expenses' && distinctExpenseHeads.length > 0 && (
              <select
                value={secondaryFilter}
                onChange={(e) => setSecondaryFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 max-w-[220px]"
              >
                <option value="ALL">All Budget Heads</option>
                {distinctExpenseHeads.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* =============================================================== */}
          {/* TABLE 1: GRANTS & FUND RECEIPTS                                 */}
          {/* =============================================================== */}
          {mode === 'grants' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">Grant Code / FY</th>
                    <th className="py-2.5 px-3 font-bold">Donor &amp; Grant Title</th>
                    <th className="py-2.5 px-3 font-bold">Tranche &amp; Date</th>
                    <th className="py-2.5 px-3 font-bold text-right">Sanctioned</th>
                    <th className="py-2.5 px-3 font-bold text-right">Received</th>
                    <th className="py-2.5 px-3 font-bold text-right">Budgeted / Spent</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredGrants.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        No grants or fund receipts recorded yet. Add your first grant entry above.
                      </td>
                    </tr>
                  ) : (
                    filteredGrants.map((g) => {
                      const pct =
                        g.sanctionedAmount > 0
                          ? Math.min(100, (g.receivedAmount / g.sanctionedAmount) * 100)
                          : 0;
                      const budgeted = budgetedByGrantId.get(g.id) || 0;
                      const spent = spentByGrantId.get(g.id) || 0;
                      return (
                        <tr key={g.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-mono font-bold text-blue-700">{g.grantCode}</div>
                            <div className="text-[11px] text-slate-500">FY {g.financialYear}</div>
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-semibold text-slate-900">{g.grantTitle}</div>
                            <div className="text-[11px] text-slate-600">
                              Donor: <span className="font-medium">{g.donorName}</span>
                              {g.projectName ? ` • ${g.projectName}` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-medium text-slate-800">{g.trancheNo || '—'}</div>
                            <div className="text-[11px] text-slate-500">{g.receiptDate || '—'}</div>
                          </td>
                          <td className="py-2.5 px-3 align-top text-right font-semibold text-slate-900 tabular-nums">
                            {formatINR(g.sanctionedAmount)}
                          </td>
                          <td className="py-2.5 px-3 align-top text-right tabular-nums">
                            <div className="font-bold text-emerald-700">
                              {formatINR(g.receivedAmount)}
                            </div>
                            <div className="mt-1 w-24 ml-auto h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 rounded-full"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="text-[10px] text-slate-500">{pct.toFixed(0)}% rcvd</div>
                          </td>
                          <td className="py-2.5 px-3 align-top text-right tabular-nums">
                            <div className="text-slate-700">Bdg: {formatINR(budgeted)}</div>
                            <div className="text-[11px] text-amber-700 font-medium">
                              Exp: {formatINR(spent)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                                g.status
                              )}`}
                            >
                              {g.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingRecord(g)}
                                className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
                                title="View Grant Details"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {!hideEntryForm && (
                                <button
                                  type="button"
                                  onClick={() => startEditGrant(g)}
                                  className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                  title="Edit Grant"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openDeleteModal(
                                      g.id,
                                      `${g.grantCode} — ${g.grantTitle}`,
                                      `Donor: ${g.donorName} | Sanctioned: ${formatINR(g.sanctionedAmount)}`
                                    )
                                  }
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                  title="Delete Grant"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* =============================================================== */}
          {/* TABLE 2: BUDGET MASTER                                          */}
          {/* =============================================================== */}
          {mode === 'budgets' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">Code / FY</th>
                    <th className="py-2.5 px-3 font-bold">Budget Head &amp; Sub-Head</th>
                    <th className="py-2.5 px-3 font-bold">Linked Grant</th>
                    <th className="py-2.5 px-3 font-bold text-right">Effective Budget</th>
                    <th className="py-2.5 px-3 font-bold text-right">Utilized</th>
                    <th className="py-2.5 px-3 font-bold text-right">Balance &amp; %</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBudgets.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        No budget heads configured yet. Create your first Budget Master line above.
                      </td>
                    </tr>
                  ) : (
                    filteredBudgets.map((b) => {
                      const effective =
                        Number(b.revisedAmount) > 0
                          ? Number(b.revisedAmount)
                          : Number(b.allocatedAmount) || 0;
                      const spent = spentByBudgetId.get(b.id) || 0;
                      const balance = effective - spent;
                      const pct = effective > 0 ? (spent / effective) * 100 : 0;
                      const barColor =
                        pct > 100
                          ? 'bg-rose-500'
                          : pct >= 85
                            ? 'bg-amber-500'
                            : 'bg-blue-600';
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-mono font-bold text-blue-700">{b.budgetCode}</div>
                            <div className="text-[11px] text-slate-500">FY {b.financialYear}</div>
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-semibold text-slate-900">{b.budgetHead}</div>
                            {b.subHead && (
                              <div className="text-[11px] text-slate-600">{b.subHead}</div>
                            )}
                            {b.projectName && (
                              <div className="text-[10px] text-slate-500">{b.projectName}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-top max-w-[180px]">
                            <div className="text-slate-700 truncate" title={b.linkedGrantTitle}>
                              {b.linkedGrantTitle || 'General / Unlinked'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 align-top text-right tabular-nums">
                            <div className="font-bold text-slate-900">{formatINR(effective)}</div>
                            {b.revisedAmount !== b.allocatedAmount && b.allocatedAmount > 0 && (
                              <div className="text-[10px] text-slate-500">
                                Orig: {formatINR(b.allocatedAmount)}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-top text-right font-semibold text-amber-700 tabular-nums">
                            {formatINR(spent)}
                          </td>
                          <td className="py-2.5 px-3 align-top text-right tabular-nums">
                            <div
                              className={`font-bold ${
                                balance < 0 ? 'text-rose-600' : 'text-emerald-700'
                              }`}
                            >
                              {formatINR(balance)}
                            </div>
                            <div className="mt-1 w-24 ml-auto h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${barColor}`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <div className="text-[10px] text-slate-500">{pct.toFixed(1)}% used</div>
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                                b.status
                              )}`}
                            >
                              {b.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingRecord(b)}
                                className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
                                title="View Budget Line"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              {!hideEntryForm && (
                                <button
                                  type="button"
                                  onClick={() => startEditBudget(b)}
                                  className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                  title="Edit Budget Line"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openDeleteModal(
                                      b.id,
                                      `${b.budgetCode} — ${b.budgetHead}`,
                                      `FY ${b.financialYear} | Budget: ${formatINR(effective)}`
                                    )
                                  }
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                  title="Delete Budget Line"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* =============================================================== */}
          {/* TABLE 3: EXPENSE ENTRY                                          */}
          {/* =============================================================== */}
          {mode === 'expenses' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <th className="py-2.5 px-3 font-bold">Voucher &amp; Date</th>
                    <th className="py-2.5 px-3 font-bold">Budget Head &amp; Particulars</th>
                    <th className="py-2.5 px-3 font-bold">Vendor / Payee</th>
                    <th className="py-2.5 px-3 font-bold">Payment &amp; Ref</th>
                    <th className="py-2.5 px-3 font-bold text-right">Gross</th>
                    <th className="py-2.5 px-3 font-bold text-right">TDS / Net</th>
                    <th className="py-2.5 px-3 font-bold">Status</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-500">
                        No expense vouchers recorded yet. Enter your first voucher above.
                      </td>
                    </tr>
                  ) : (
                    filteredExpenses.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-mono font-bold text-blue-700">{e.voucherNo}</div>
                          <div className="text-[11px] text-slate-500">
                            {e.expenseDate} • FY {e.financialYear}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-top max-w-[240px]">
                          <div className="font-semibold text-slate-900">
                            {e.budgetHead}
                            {e.subHead ? ` — ${e.subHead}` : ''}
                          </div>
                          {e.description && (
                            <div className="text-[11px] text-slate-600 truncate" title={e.description}>
                              {e.description}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-medium text-slate-900">{e.vendorPayeeName}</div>
                          {e.billInvoiceNo && (
                            <div className="text-[11px] text-slate-500">Bill: {e.billInvoiceNo}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <div className="text-slate-800">{e.paymentMode}</div>
                          {e.referenceNo && (
                            <div className="text-[11px] font-mono text-slate-500">
                              {e.referenceNo}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top text-right font-semibold text-slate-900 tabular-nums">
                          {formatINR(e.grossAmount)}
                        </td>
                        <td className="py-2.5 px-3 align-top text-right tabular-nums">
                          <div className="font-bold text-emerald-700">{formatINR(e.netAmount)}</div>
                          {e.tdsDeduction > 0 && (
                            <div className="text-[10px] text-amber-700">
                              TDS: {formatINR(e.tdsDeduction)}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadgeClass(
                              e.approvalStatus
                            )}`}
                          >
                            {e.approvalStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(e)}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded"
                              title="View Voucher"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {!hideEntryForm && (
                              <button
                                type="button"
                                onClick={() => startEditExpense(e)}
                                className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded"
                                title="Edit Voucher"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() =>
                                  openDeleteModal(
                                    e.id,
                                    `${e.voucherNo} — ${e.vendorPayeeName}`,
                                    `${e.budgetHead} | Net: ${formatINR(e.netAmount)}`
                                  )
                                }
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                title="Delete Voucher"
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
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW DETAIL MODAL                                                   */}
      {/* =================================================================== */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[88vh] overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-[#C6D9FC] border-b border-[#8AAEF7] flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {mode === 'grants' && `Grant Receipt Details — ${viewingRecord.grantCode}`}
                {mode === 'budgets' && `Budget Master Details — ${viewingRecord.budgetCode}`}
                {mode === 'expenses' && `Expense Voucher Details — ${viewingRecord.voucherNo}`}
              </h4>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="p-1 rounded-lg text-slate-700 hover:bg-white/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {Object.entries(viewingRecord)
                .filter(
                  ([k, v]) =>
                    v !== '' &&
                    v !== null &&
                    v !== undefined &&
                    !['id', 'ownerUid', 'ownerAdminUid', 'createdByUid', 'organizationId', 'projectId', 'linkedGrantId', 'linkedBudgetId', 'role'].includes(k)
                )
                .map(([key, val]) => {
                  const prettyKey = key
                    .replace(/([A-Z])/g, ' $1')
                    .replace(/^./, (s) => s.toUpperCase());
                  const isAmount =
                    typeof val === 'number' &&
                    /(amount|allocation|deduction)/i.test(key);
                  return (
                    <div key={key} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        {prettyKey}
                      </div>
                      <div className="mt-0.5 text-slate-900 font-semibold break-words">
                        {isAmount ? formatINR(val) : String(val)}
                      </div>
                    </div>
                  );
                })}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold"
              >
                Close
              </button>
            </div>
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
                <p className="font-bold text-slate-900">{deleteTarget.label}</p>
                <p className="text-slate-500">{deleteTarget.sublabel}</p>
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
