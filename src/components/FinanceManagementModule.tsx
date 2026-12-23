/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  FinanceBeneficiaryAccountRecord,
  FinanceBudgetRecord,
  FinanceBudgetStatus,
  FinanceExpenseApprovalStatus,
  FinanceExpenseBeneficiaryItem,
  FinanceExpensePayeeDetails,
  FinanceExpensePayeeType,
  FinanceExpenseRecord,
  FinanceGrantRecord,
  FinanceGrantStatus,
  FinanceMasterRecord,
  FinanceVendorAccountRecord,
  CostCategoryRecord,
  CostCentreRecord,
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
import CostAllocationFields from './CostAllocationFields';
import ArithmeticCaptchaDeleteModal from './ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import {
  AlertTriangle,
  Building2,
  Calculator,
  CheckCircle2,
  CreditCard,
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
  Store,
  Trash2,
  Users,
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
  beneficiaryAccounts?: FinanceBeneficiaryAccountRecord[];
  vendorAccounts?: FinanceVendorAccountRecord[];
  costCategories?: CostCategoryRecord[];
  costCentres?: CostCentreRecord[];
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

function nextAutoCode(prefix: string, fy: string, existingCount: number): string {
  const cleanFy = (fy || getCurrentFinancialYear()).replace(/[^0-9-]/g, '');
  const seq = String(existingCount + 1).padStart(3, '0');
  return `${prefix}-${cleanFy}-${seq}`;
}

function extractBeneficiaryItem(
  acc: FinanceBeneficiaryAccountRecord
): FinanceExpenseBeneficiaryItem {
  const item: FinanceExpenseBeneficiaryItem = {
    accountId: acc.id,
  };
  if (acc.beneficiaryId) item.beneficiaryId = acc.beneficiaryId;
  if (acc.beneficiaryUniqueId) item.uniqueId = acc.beneficiaryUniqueId;
  if (acc.beneficiaryName) item.name = acc.beneficiaryName;
  if (acc.fatherHusbandName) item.fatherHusbandName = acc.fatherHusbandName;
  if (acc.aadhaarNo) item.aadhaarNo = acc.aadhaarNo;
  if (acc.mobileNo) item.mobileNo = acc.mobileNo;
  if (acc.panNumber) item.panNumber = acc.panNumber;
  if (Array.isArray(acc.panVerificationStatus) && acc.panVerificationStatus.length > 0) {
    item.panVerificationStatus = [...acc.panVerificationStatus];
  }
  if (acc.bankName) item.bankName = acc.bankName;
  if (acc.branchName) item.branchName = acc.branchName;
  if (acc.accountNumber) item.accountNumber = acc.accountNumber;
  if (acc.ifscCode) item.ifscCode = acc.ifscCode;
  if (acc.organizationName) item.organizationName = acc.organizationName;
  if (acc.projectName) item.projectName = acc.projectName;
  if (acc.stateName) item.stateName = acc.stateName;
  if (acc.districtName) item.districtName = acc.districtName;
  if (acc.tehsilName) item.tehsilName = acc.tehsilName;
  if (acc.blockName) item.blockName = acc.blockName;
  if (acc.clusterName) item.clusterName = acc.clusterName;
  if (acc.gramPanchayat) item.gramPanchayat = acc.gramPanchayat;
  const villageVal = acc.villageName || acc.village || '';
  if (villageVal) item.village = villageVal;
  if (acc.entryDate) item.entryDate = acc.entryDate;
  if (acc.remarks) item.remarks = acc.remarks;
  return item;
}

function buildMultiBeneficiaryPayeePayload(items: FinanceExpenseBeneficiaryItem[]): {
  payeeAccountId: string;
  payeeUniqueId: string;
  payeeDetails: FinanceExpensePayeeDetails;
  vendorPayeeName: string;
} {
  if (items.length === 0) {
    return {
      payeeAccountId: '',
      payeeUniqueId: '',
      payeeDetails: {},
      vendorPayeeName: '',
    };
  }
  const first = items[0];
  const accountIds = items.map((i) => i.accountId).filter(Boolean);
  const uniqueIds = items.map((i) => i.uniqueId).filter((u): u is string => Boolean(u));
  const names = items.map((i) => i.name || i.uniqueId || 'Beneficiary').filter(Boolean);

  let vendorPayeeName = '';
  if (names.length === 1) {
    vendorPayeeName = names[0];
  } else if (names.length === 2) {
    vendorPayeeName = `${names[0]}, ${names[1]}`;
  } else {
    vendorPayeeName = `${names[0]}, ${names[1]} + ${names.length - 2} more (${names.length} Beneficiaries)`;
  }

  const payeeDetails: FinanceExpensePayeeDetails = {
    ...(first.beneficiaryId ? { beneficiaryId: first.beneficiaryId } : {}),
    ...(first.uniqueId ? { uniqueId: first.uniqueId } : {}),
    ...(first.name ? { name: first.name } : {}),
    ...(first.fatherHusbandName ? { fatherHusbandName: first.fatherHusbandName } : {}),
    ...(first.aadhaarNo ? { aadhaarNo: first.aadhaarNo } : {}),
    ...(first.mobileNo ? { mobileNo: first.mobileNo } : {}),
    ...(first.panNumber ? { panNumber: first.panNumber } : {}),
    ...(first.panVerificationStatus && first.panVerificationStatus.length > 0
      ? { panVerificationStatus: [...first.panVerificationStatus] }
      : {}),
    ...(first.bankName ? { bankName: first.bankName } : {}),
    ...(first.branchName ? { branchName: first.branchName } : {}),
    ...(first.accountNumber ? { accountNumber: first.accountNumber } : {}),
    ...(first.ifscCode ? { ifscCode: first.ifscCode } : {}),
    ...(first.organizationName ? { organizationName: first.organizationName } : {}),
    ...(first.projectName ? { projectName: first.projectName } : {}),
    ...(first.stateName ? { stateName: first.stateName } : {}),
    ...(first.districtName ? { districtName: first.districtName } : {}),
    ...(first.tehsilName ? { tehsilName: first.tehsilName } : {}),
    ...(first.blockName ? { blockName: first.blockName } : {}),
    ...(first.clusterName ? { clusterName: first.clusterName } : {}),
    ...(first.gramPanchayat ? { gramPanchayat: first.gramPanchayat } : {}),
    ...(first.village ? { village: first.village } : {}),
    ...(first.entryDate ? { entryDate: first.entryDate } : {}),
    ...(first.remarks ? { remarks: first.remarks } : {}),
    selectedCount: items.length,
    beneficiaries: items,
  };

  return {
    payeeAccountId: accountIds.join(','),
    payeeUniqueId: uniqueIds.join(', '),
    payeeDetails,
    vendorPayeeName,
  };
}

function getExpenseBeneficiariesList(rec: {
  payeeType?: string;
  payeeAccountId?: string;
  payeeUniqueId?: string;
  payeeDetails?: FinanceExpensePayeeDetails;
  vendorPayeeName?: string;
}): FinanceExpenseBeneficiaryItem[] {
  if (rec.payeeType !== 'beneficiary') return [];
  const pd = rec.payeeDetails;
  if (pd && Array.isArray(pd.beneficiaries) && pd.beneficiaries.length > 0) {
    return pd.beneficiaries;
  }
  if (pd && (pd.name || pd.uniqueId || pd.accountNumber || pd.panNumber)) {
    return [
      {
        accountId: rec.payeeAccountId || '',
        beneficiaryId: pd.beneficiaryId,
        uniqueId: pd.uniqueId || rec.payeeUniqueId,
        name: pd.name || rec.vendorPayeeName,
        fatherHusbandName: pd.fatherHusbandName,
        aadhaarNo: pd.aadhaarNo,
        mobileNo: pd.mobileNo,
        panNumber: pd.panNumber,
        panVerificationStatus: pd.panVerificationStatus,
        bankName: pd.bankName,
        branchName: pd.branchName,
        accountNumber: pd.accountNumber,
        ifscCode: pd.ifscCode,
        organizationName: pd.organizationName,
        projectName: pd.projectName,
        stateName: pd.stateName,
        districtName: pd.districtName,
        tehsilName: pd.tehsilName,
        blockName: pd.blockName,
        clusterName: pd.clusterName,
        gramPanchayat: pd.gramPanchayat,
        village: pd.village,
        entryDate: pd.entryDate,
        remarks: pd.remarks,
      },
    ];
  }
  return [];
}

/**
 * Extracts all Vendor Account details EXCEPT `bankProofAttachment` (attachments are strictly excluded).
 */
function extractVendorPayeeDetails(
  vendor: FinanceVendorAccountRecord
): FinanceExpensePayeeDetails {
  const details: FinanceExpensePayeeDetails = {};
  if (vendor.uniqueId) details.uniqueId = vendor.uniqueId;
  if (vendor.legalName) {
    details.name = vendor.legalName;
    details.legalName = vendor.legalName;
  }
  if (vendor.tradeName) details.tradeName = vendor.tradeName;
  if (vendor.contactPersonName) details.contactPersonName = vendor.contactPersonName;
  if (vendor.vendorType) details.vendorType = vendor.vendorType;
  if (vendor.constitutionType) details.constitutionType = vendor.constitutionType;
  if (vendor.status) details.status = vendor.status;
  if (vendor.vendorState) details.vendorState = vendor.vendorState;
  if (vendor.vendorDistrict) details.vendorDistrict = vendor.vendorDistrict;
  if (vendor.city) details.city = vendor.city;
  if (vendor.pinCode) details.pinCode = vendor.pinCode;
  if (vendor.fullAddress) details.fullAddress = vendor.fullAddress;
  if (vendor.mobileNo) details.mobileNo = vendor.mobileNo;
  if (vendor.alternateMobileNo) details.alternateMobileNo = vendor.alternateMobileNo;
  if (vendor.emailId) details.emailId = vendor.emailId;
  if (vendor.aadhaarNo) details.aadhaarNo = vendor.aadhaarNo;
  if (vendor.panNumber) details.panNumber = vendor.panNumber;
  if (vendor.gstRegistrationStatus) details.gstRegistrationStatus = vendor.gstRegistrationStatus;
  if (vendor.gstinUin) details.gstinUin = vendor.gstinUin;
  if (vendor.tdsApplicable) details.tdsApplicable = vendor.tdsApplicable;
  if (vendor.tdsSectionRate) details.tdsSectionRate = vendor.tdsSectionRate;
  if (vendor.lowerNilTdsCertNo) details.lowerNilTdsCertNo = vendor.lowerNilTdsCertNo;
  if (vendor.msmeUdyamNo) details.msmeUdyamNo = vendor.msmeUdyamNo;
  if (vendor.msmeEnterpriseType) details.msmeEnterpriseType = vendor.msmeEnterpriseType;
  if (vendor.msmeMajorActivity) details.msmeMajorActivity = vendor.msmeMajorActivity;
  if (vendor.accountType) details.accountType = vendor.accountType;
  if (vendor.accountHolderName) details.accountHolderName = vendor.accountHolderName;
  if (vendor.bankName) details.bankName = vendor.bankName;
  if (vendor.branchName) details.branchName = vendor.branchName;
  if (vendor.bankAccountNumber) details.accountNumber = vendor.bankAccountNumber;
  if (vendor.ifscCode) details.ifscCode = vendor.ifscCode;
  if (vendor.organizationName) details.organizationName = vendor.organizationName;
  if (vendor.projectName) details.projectName = vendor.projectName;
  if (vendor.stateName) details.stateName = vendor.stateName;
  if (vendor.districtName) details.districtName = vendor.districtName;
  if (vendor.remarks) details.remarks = vendor.remarks;
  return details;
}

function formatPayeeTypeLabel(type?: FinanceExpensePayeeType | string): string {
  if (type === 'beneficiary') return 'Beneficiary Payment';
  if (type === 'vendor') return 'Vendor Payment';
  return 'Other / Direct Payee';
}

export default function FinanceManagementModule({
  mode,
  grants,
  budgets,
  expenses,
  masters = [],
  beneficiaryAccounts = [],
  vendorAccounts = [],
  costCategories = [],
  costCentres = [],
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
  const {
    activeOrganization,
    activeProject,
    organizations,
    projects,
    locationDirectory,
  } = usePortalConfig();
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
  const [costCategoryFilter, setCostCategoryFilter] = useState('ALL');
  const [costCentreFilter, setCostCentreFilter] = useState('ALL');
  const [payeeTypeFilter, setPayeeTypeFilter] = useState<'ALL' | FinanceExpensePayeeType>('ALL');
  const [payeePickerSearch, setPayeePickerSearch] = useState('');
  const [benHierarchyFilter, setBenHierarchyFilter] = useState({
    organizationKey: '',
    projectKey: '',
    stateName: '',
    districtName: '',
    tehsilName: '',
    blockName: '',
    clusterName: '',
    gramPanchayat: '',
    village: '',
    showSelectedOnly: false,
  });

  // Detail modal
  const [viewingRecord, setViewingRecord] = useState<Record<string, any> | null>(null);

  // Delete CAPTCHA modal
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    label: string;
    sublabel: string;
    warningMessage?: string;
  } | null>(null);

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
    costCategoryId: '',
    costCategoryName: '',
    costCentreId: '',
    costCentreName: '',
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
    costCategoryId: '',
    costCategoryName: '',
    costCentreId: '',
    costCentreName: '',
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
    costCategoryId: '',
    costCategoryName: '',
    costCentreId: '',
    costCentreName: '',
    payeeType: 'beneficiary' as FinanceExpensePayeeType,
    payeeAccountId: '',
    selectedBeneficiaryAccountIds: [] as string[],
    payeeUniqueId: '',
    payeeDetails: {} as FinanceExpensePayeeDetails,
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
    setCostCategoryFilter('ALL');
    setCostCentreFilter('ALL');
    setPayeeTypeFilter('ALL');
    setPayeePickerSearch('');
    setBenHierarchyFilter({
      organizationKey: '',
      projectKey: '',
      stateName: '',
      districtName: '',
      tehsilName: '',
      blockName: '',
      clusterName: '',
      gramPanchayat: '',
      village: '',
      showSelectedOnly: false,
    });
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
      costCategoryId: '',
      costCategoryName: '',
      costCentreId: '',
      costCentreName: '',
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
      costCategoryId: '',
      costCategoryName: '',
      costCentreId: '',
      costCentreName: '',
      remarks: '',
    });
  };

  const resetExpenseForm = () => {
    setEditingId(null);
    setFormError(null);
    setPayeePickerSearch('');
    setBenHierarchyFilter({
      organizationKey: '',
      projectKey: '',
      stateName: '',
      districtName: '',
      tehsilName: '',
      blockName: '',
      clusterName: '',
      gramPanchayat: '',
      village: '',
      showSelectedOnly: false,
    });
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
      costCategoryId: '',
      costCategoryName: '',
      costCentreId: '',
      costCentreName: '',
      payeeType: 'beneficiary',
      payeeAccountId: '',
      selectedBeneficiaryAccountIds: [],
      payeeUniqueId: '',
      payeeDetails: {},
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
      costCategoryId: grantForm.costCategoryId,
      costCategoryName: grantForm.costCategoryName,
      costCentreId: grantForm.costCentreId,
      costCentreName: grantForm.costCentreName,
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
      costCategoryId: budgetForm.costCategoryId,
      costCategoryName: budgetForm.costCategoryName,
      costCentreId: budgetForm.costCentreId,
      costCentreName: budgetForm.costCentreName,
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
    if (
      expenseForm.payeeType === 'beneficiary' &&
      expenseForm.selectedBeneficiaryAccountIds.length === 0 &&
      !(expenseForm.payeeDetails.beneficiaries && expenseForm.payeeDetails.beneficiaries.length > 0)
    ) {
      setFormError(
        'Please select at least one Beneficiary Account for Beneficiary Payment (or switch Payment Type to Other / Direct Payee).'
      );
      return;
    }
    if (expenseForm.payeeType === 'vendor' && !expenseForm.payeeAccountId) {
      setFormError(
        'Please select a Vendor Account for Vendor Payment (or switch Payment Type to Other / Direct Payee).'
      );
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

    // Refresh latest account snapshots (excluding attachments) if still present in register
    let resolvedPayeeAccountId = '';
    let resolvedPayeeUniqueId = '';
    let resolvedPayeeDetails: FinanceExpensePayeeDetails = {};
    let resolvedPayeeName = vendorPayeeName;

    if (expenseForm.payeeType === 'beneficiary') {
      const prevMap = new Map<string, FinanceExpenseBeneficiaryItem>();
      for (const prevItem of expenseForm.payeeDetails.beneficiaries || []) {
        if (prevItem.accountId) prevMap.set(prevItem.accountId, prevItem);
      }
      const selectedItems: FinanceExpenseBeneficiaryItem[] = [];
      for (const accId of expenseForm.selectedBeneficiaryAccountIds) {
        const liveAcc = beneficiaryAccounts.find((a) => a.id === accId);
        if (liveAcc) {
          selectedItems.push(extractBeneficiaryItem(liveAcc));
        } else if (prevMap.has(accId)) {
          selectedItems.push(prevMap.get(accId)!);
        }
      }
      if (selectedItems.length === 0 && expenseForm.payeeDetails.beneficiaries?.length) {
        selectedItems.push(...expenseForm.payeeDetails.beneficiaries);
      }
      const built = buildMultiBeneficiaryPayeePayload(selectedItems);
      resolvedPayeeAccountId = built.payeeAccountId;
      resolvedPayeeUniqueId = built.payeeUniqueId;
      resolvedPayeeDetails = built.payeeDetails;
      if (built.vendorPayeeName) {
        resolvedPayeeName = built.vendorPayeeName;
      }
    } else if (expenseForm.payeeType === 'vendor' && expenseForm.payeeAccountId) {
      const liveVendor = vendorAccounts.find((v) => v.id === expenseForm.payeeAccountId);
      resolvedPayeeAccountId = expenseForm.payeeAccountId;
      resolvedPayeeDetails = liveVendor
        ? extractVendorPayeeDetails(liveVendor)
        : expenseForm.payeeDetails || {};
      resolvedPayeeUniqueId =
        liveVendor?.uniqueId || expenseForm.payeeUniqueId || resolvedPayeeDetails.uniqueId || '';
    }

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
      costCategoryId: expenseForm.costCategoryId,
      costCategoryName: expenseForm.costCategoryName,
      costCentreId: expenseForm.costCentreId,
      costCentreName: expenseForm.costCentreName,
      payeeType: expenseForm.payeeType,
      payeeAccountId: expenseForm.payeeType === 'other' ? '' : resolvedPayeeAccountId,
      payeeUniqueId: expenseForm.payeeType === 'other' ? '' : resolvedPayeeUniqueId,
      payeeDetails: expenseForm.payeeType === 'other' ? {} : resolvedPayeeDetails,
      vendorPayeeName: resolvedPayeeName,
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
      costCategoryId: rec.costCategoryId || '',
      costCategoryName: rec.costCategoryName || '',
      costCentreId: rec.costCentreId || '',
      costCentreName: rec.costCentreName || '',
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
      costCategoryId: rec.costCategoryId || '',
      costCategoryName: rec.costCategoryName || '',
      costCentreId: rec.costCentreId || '',
      costCentreName: rec.costCentreName || '',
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
    setPayeePickerSearch('');
    const editPayeeType: FinanceExpensePayeeType =
      rec.payeeType === 'beneficiary' || rec.payeeType === 'vendor' ? rec.payeeType : 'other';
    const restoredBeneficiaries =
      editPayeeType === 'beneficiary' ? getExpenseBeneficiariesList(rec) : [];
    const restoredBenIds =
      editPayeeType === 'beneficiary'
        ? Array.from(
            new Set([
              ...restoredBeneficiaries.map((b) => b.accountId).filter(Boolean),
              ...(rec.payeeAccountId || '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            ])
          )
        : [];
    const restoredPayeeDetails: FinanceExpensePayeeDetails =
      editPayeeType === 'beneficiary' && restoredBeneficiaries.length > 0
        ? {
            ...((rec.payeeDetails && typeof rec.payeeDetails === 'object'
              ? rec.payeeDetails
              : {}) as FinanceExpensePayeeDetails),
            selectedCount: restoredBeneficiaries.length,
            beneficiaries: restoredBeneficiaries,
          }
        : ((rec.payeeDetails && typeof rec.payeeDetails === 'object'
            ? rec.payeeDetails
            : {}) as FinanceExpensePayeeDetails);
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
      costCategoryId: rec.costCategoryId || '',
      costCategoryName: rec.costCategoryName || '',
      costCentreId: rec.costCentreId || '',
      costCentreName: rec.costCentreName || '',
      payeeType: editPayeeType,
      payeeAccountId: rec.payeeAccountId || '',
      selectedBeneficiaryAccountIds: restoredBenIds,
      payeeUniqueId: rec.payeeUniqueId || '',
      payeeDetails: restoredPayeeDetails,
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
  const openDeleteModal = (
    id: string,
    label: string,
    sublabel: string,
    warningMessage?: string
  ) => {
    setDeleteTarget({ id, label, sublabel, warningMessage });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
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

  const matchesCostFilters = (rec: {
    costCategoryId?: string;
    costCategoryName?: string;
    costCentreId?: string;
    costCentreName?: string;
  }) => {
    if (costCategoryFilter !== 'ALL') {
      const catMatch =
        rec.costCategoryId === costCategoryFilter ||
        (rec.costCategoryName && rec.costCategoryName === costCategoryFilter);
      if (!catMatch) return false;
    }
    if (costCentreFilter !== 'ALL') {
      const cenMatch =
        rec.costCentreId === costCentreFilter ||
        (rec.costCentreName && rec.costCentreName === costCentreFilter);
      if (!cenMatch) return false;
    }
    return true;
  };

  const filteredGrants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return grants.filter((g) => {
      if (fyFilter !== 'ALL' && g.financialYear !== fyFilter) return false;
      if (statusFilter !== 'ALL' && g.status !== statusFilter) return false;
      if (!matchesCostFilters(g)) return false;
      if (!q) return true;
      return [
        g.grantCode,
        g.donorName,
        g.grantTitle,
        g.trancheNo,
        g.referenceNo,
        g.bankAccount,
        g.projectName,
        g.costCategoryName,
        g.costCentreName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [grants, fyFilter, statusFilter, costCategoryFilter, costCentreFilter, searchQuery]);

  const filteredBudgets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return budgets.filter((b) => {
      if (fyFilter !== 'ALL' && b.financialYear !== fyFilter) return false;
      if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
      if (secondaryFilter !== 'ALL' && b.linkedGrantId !== secondaryFilter) return false;
      if (!matchesCostFilters(b)) return false;
      if (!q) return true;
      return [
        b.budgetCode,
        b.budgetHead,
        b.subHead,
        b.linkedGrantTitle,
        b.projectName,
        b.costCategoryName,
        b.costCentreName,
        b.remarks,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    budgets,
    fyFilter,
    statusFilter,
    secondaryFilter,
    costCategoryFilter,
    costCentreFilter,
    searchQuery,
  ]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((e) => {
      if (fyFilter !== 'ALL' && e.financialYear !== fyFilter) return false;
      if (statusFilter !== 'ALL' && e.approvalStatus !== statusFilter) return false;
      if (secondaryFilter !== 'ALL' && e.budgetHead !== secondaryFilter) return false;
      if (!matchesCostFilters(e)) return false;
      const effectivePayeeType: FinanceExpensePayeeType =
        e.payeeType === 'beneficiary' || e.payeeType === 'vendor' ? e.payeeType : 'other';
      if (payeeTypeFilter !== 'ALL' && effectivePayeeType !== payeeTypeFilter) return false;
      if (!q) return true;
      const pd = e.payeeDetails || {};
      const benList = getExpenseBeneficiariesList(e);
      const benSearchTokens = benList.flatMap((b) => [
        b.uniqueId,
        b.name,
        b.fatherHusbandName,
        b.mobileNo,
        b.aadhaarNo,
        b.panNumber,
        b.bankName,
        b.branchName,
        b.accountNumber,
        b.ifscCode,
        b.village,
        b.gramPanchayat,
        b.districtName,
      ]);
      return [
        e.voucherNo,
        e.budgetHead,
        e.subHead,
        e.vendorPayeeName,
        e.payeeUniqueId,
        formatPayeeTypeLabel(effectivePayeeType),
        pd.panNumber,
        pd.gstinUin,
        pd.bankName,
        pd.accountNumber,
        pd.ifscCode,
        pd.mobileNo,
        pd.aadhaarNo,
        pd.village,
        pd.tradeName,
        ...benSearchTokens,
        e.billInvoiceNo,
        e.referenceNo,
        e.description,
        e.activityTheme,
        e.costCategoryName,
        e.costCentreName,
        e.projectName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    expenses,
    fyFilter,
    statusFilter,
    secondaryFilter,
    costCategoryFilter,
    costCentreFilter,
    payeeTypeFilter,
    searchQuery,
  ]);

  // Cascading Registered Organization, Project & Geographic Hierarchy options for Beneficiary Payment picker
  const normFilterVal = (val?: string | null) => String(val || '').trim().toLowerCase();

  const benOrgOptions = useMemo(() => {
    const map = new Map<string, { value: string; label: string; id?: string; name: string }>();
    for (const org of organizations) {
      if (!org.name) continue;
      const key = normFilterVal(org.name);
      map.set(key, { value: org.name, label: org.code ? `${org.name} (${org.code})` : org.name, id: org.id, name: org.name });
    }
    for (const acc of beneficiaryAccounts) {
      const name = String(acc.organizationName || '').trim();
      if (!name) continue;
      const key = normFilterVal(name);
      if (!map.has(key)) {
        map.set(key, { value: name, label: name, id: acc.organizationId, name });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [organizations, beneficiaryAccounts]);

  const benAccountsByOrg = useMemo(() => {
    const targetOrg = normFilterVal(benHierarchyFilter.organizationKey);
    if (!targetOrg) return beneficiaryAccounts;
    const matchedOrgObj = organizations.find((o) => normFilterVal(o.name) === targetOrg);
    return beneficiaryAccounts.filter((acc) => {
      if (matchedOrgObj && acc.organizationId && acc.organizationId === matchedOrgObj.id) return true;
      return normFilterVal(acc.organizationName) === targetOrg;
    });
  }, [beneficiaryAccounts, benHierarchyFilter.organizationKey, organizations]);

  const benProjectOptions = useMemo(() => {
    const targetOrg = normFilterVal(benHierarchyFilter.organizationKey);
    const matchedOrgObj = targetOrg
      ? organizations.find((o) => normFilterVal(o.name) === targetOrg)
      : null;
    const map = new Map<string, { value: string; label: string; id?: string; name: string }>();
    for (const proj of projects) {
      if (!proj.name) continue;
      if (targetOrg) {
        const orgMatch =
          (matchedOrgObj && proj.organizationId === matchedOrgObj.id) ||
          normFilterVal(proj.organizationName) === targetOrg;
        if (!orgMatch) continue;
      }
      const key = normFilterVal(proj.name);
      map.set(key, {
        value: proj.name,
        label: proj.code ? `${proj.name} (${proj.code})` : proj.name,
        id: proj.id,
        name: proj.name,
      });
    }
    for (const acc of benAccountsByOrg) {
      const name = String(acc.projectName || '').trim();
      if (!name) continue;
      const key = normFilterVal(name);
      if (!map.has(key)) {
        map.set(key, { value: name, label: name, id: acc.projectId, name });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [projects, organizations, benAccountsByOrg, benHierarchyFilter.organizationKey]);

  const benAccountsByProject = useMemo(() => {
    const targetProj = normFilterVal(benHierarchyFilter.projectKey);
    if (!targetProj) return benAccountsByOrg;
    const matchedProjObj = projects.find((p) => normFilterVal(p.name) === targetProj);
    return benAccountsByOrg.filter((acc) => {
      if (matchedProjObj && acc.projectId && acc.projectId === matchedProjObj.id) return true;
      return normFilterVal(acc.projectName) === targetProj;
    });
  }, [benAccountsByOrg, benHierarchyFilter.projectKey, projects]);

  const benGeoOptions = useMemo(() => {
    const fState = normFilterVal(benHierarchyFilter.stateName);
    const fDist = normFilterVal(benHierarchyFilter.districtName);
    const fTehsil = normFilterVal(benHierarchyFilter.tehsilName);
    const fBlock = normFilterVal(benHierarchyFilter.blockName);
    const fCluster = normFilterVal(benHierarchyFilter.clusterName);
    const fGp = normFilterVal(benHierarchyFilter.gramPanchayat);

    const mergeSorted = (vals: Array<string | undefined | null>) => {
      const map = new Map<string, string>();
      for (const v of vals) {
        const clean = String(v || '').trim();
        if (!clean) continue;
        const k = clean.toLowerCase();
        if (!map.has(k)) map.set(k, clean);
      }
      return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
    };

    const accStates = benAccountsByProject.map((a) => a.stateName);
    const dirStates = locationDirectory.map((d) => d.stateName);
    const states = mergeSorted([...accStates, ...dirStates]);

    const accByState = fState
      ? benAccountsByProject.filter((a) => normFilterVal(a.stateName) === fState)
      : benAccountsByProject;
    const dirByState = fState
      ? locationDirectory.filter((d) => normFilterVal(d.stateName) === fState)
      : locationDirectory;
    const districts = mergeSorted([
      ...accByState.map((a) => a.districtName),
      ...dirByState.map((d) => d.districtName),
    ]);

    const accByDist = fDist
      ? accByState.filter((a) => normFilterVal(a.districtName) === fDist)
      : accByState;
    const dirByDist = fDist
      ? dirByState.filter((d) => normFilterVal(d.districtName) === fDist)
      : dirByState;
    const tehsils = mergeSorted([
      ...accByDist.map((a) => a.tehsilName),
      ...dirByDist.map((d) => d.tehsilName),
    ]);

    const accByTehsil = fTehsil
      ? accByDist.filter((a) => normFilterVal(a.tehsilName) === fTehsil)
      : accByDist;
    const dirByTehsil = fTehsil
      ? dirByDist.filter((d) => normFilterVal(d.tehsilName) === fTehsil)
      : dirByDist;
    const blocks = mergeSorted([
      ...accByTehsil.map((a) => a.blockName),
      ...dirByTehsil.map((d) => d.blockName),
    ]);

    const accByBlock = fBlock
      ? accByTehsil.filter((a) => normFilterVal(a.blockName) === fBlock)
      : accByTehsil;
    const dirByBlock = fBlock
      ? dirByTehsil.filter((d) => normFilterVal(d.blockName) === fBlock)
      : dirByTehsil;
    const clusters = mergeSorted([
      ...accByBlock.map((a) => a.clusterName),
      ...dirByBlock.map((d) => d.clusterName),
    ]);

    const accByCluster = fCluster
      ? accByBlock.filter((a) => normFilterVal(a.clusterName) === fCluster)
      : accByBlock;
    const dirByCluster = fCluster
      ? dirByBlock.filter((d) => normFilterVal(d.clusterName) === fCluster)
      : dirByBlock;
    const gramPanchayats = mergeSorted([
      ...accByCluster.map((a) => a.gramPanchayat),
      ...dirByCluster.map((d) => d.gramPanchayat),
    ]);

    const accByGp = fGp
      ? accByCluster.filter((a) => normFilterVal(a.gramPanchayat) === fGp)
      : accByCluster;
    const dirByGp = fGp
      ? dirByCluster.filter((d) => normFilterVal(d.gramPanchayat) === fGp)
      : dirByCluster;
    const villages = mergeSorted([
      ...accByGp.map((a) => a.villageName || a.village),
      ...dirByGp.map((d) => d.villageName),
    ]);

    return { states, districts, tehsils, blocks, clusters, gramPanchayats, villages };
  }, [
    benAccountsByProject,
    locationDirectory,
    benHierarchyFilter.stateName,
    benHierarchyFilter.districtName,
    benHierarchyFilter.tehsilName,
    benHierarchyFilter.blockName,
    benHierarchyFilter.clusterName,
    benHierarchyFilter.gramPanchayat,
  ]);

  const hasActiveBenHierarchyFilter = Boolean(
    benHierarchyFilter.organizationKey ||
      benHierarchyFilter.projectKey ||
      benHierarchyFilter.stateName ||
      benHierarchyFilter.districtName ||
      benHierarchyFilter.tehsilName ||
      benHierarchyFilter.blockName ||
      benHierarchyFilter.clusterName ||
      benHierarchyFilter.gramPanchayat ||
      benHierarchyFilter.village ||
      benHierarchyFilter.showSelectedOnly ||
      payeePickerSearch.trim()
  );

  const filteredBeneficiaryAccountOptions = useMemo(() => {
    const q = payeePickerSearch.trim().toLowerCase();
    const fState = normFilterVal(benHierarchyFilter.stateName);
    const fDist = normFilterVal(benHierarchyFilter.districtName);
    const fTehsil = normFilterVal(benHierarchyFilter.tehsilName);
    const fBlock = normFilterVal(benHierarchyFilter.blockName);
    const fCluster = normFilterVal(benHierarchyFilter.clusterName);
    const fGp = normFilterVal(benHierarchyFilter.gramPanchayat);
    const fVillage = normFilterVal(benHierarchyFilter.village);
    const selectedSet = new Set(expenseForm.selectedBeneficiaryAccountIds);

    return benAccountsByProject.filter((acc) => {
      if (benHierarchyFilter.showSelectedOnly && !selectedSet.has(acc.id)) return false;
      if (fState && normFilterVal(acc.stateName) !== fState) return false;
      if (fDist && normFilterVal(acc.districtName) !== fDist) return false;
      if (fTehsil && normFilterVal(acc.tehsilName) !== fTehsil) return false;
      if (fBlock && normFilterVal(acc.blockName) !== fBlock) return false;
      if (fCluster && normFilterVal(acc.clusterName) !== fCluster) return false;
      if (fGp && normFilterVal(acc.gramPanchayat) !== fGp) return false;
      if (fVillage && normFilterVal(acc.villageName || acc.village) !== fVillage) return false;
      if (!q) return true;
      return [
        acc.beneficiaryUniqueId,
        acc.beneficiaryName,
        acc.fatherHusbandName,
        acc.organizationName,
        acc.projectName,
        acc.stateName,
        acc.districtName,
        acc.tehsilName,
        acc.blockName,
        acc.clusterName,
        acc.gramPanchayat,
        acc.villageName || acc.village,
        acc.mobileNo,
        acc.aadhaarNo,
        acc.panNumber,
        Array.isArray(acc.panVerificationStatus) ? acc.panVerificationStatus.join(' ') : '',
        acc.bankName,
        acc.branchName,
        acc.accountNumber,
        acc.ifscCode,
        acc.remarks,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    benAccountsByProject,
    benHierarchyFilter.stateName,
    benHierarchyFilter.districtName,
    benHierarchyFilter.tehsilName,
    benHierarchyFilter.blockName,
    benHierarchyFilter.clusterName,
    benHierarchyFilter.gramPanchayat,
    benHierarchyFilter.village,
    benHierarchyFilter.showSelectedOnly,
    expenseForm.selectedBeneficiaryAccountIds,
    payeePickerSearch,
  ]);

  const allFilteredBeneficiariesSelected = useMemo(() => {
    if (filteredBeneficiaryAccountOptions.length === 0) return false;
    const selectedSet = new Set(expenseForm.selectedBeneficiaryAccountIds);
    return filteredBeneficiaryAccountOptions.every((acc) => selectedSet.has(acc.id));
  }, [filteredBeneficiaryAccountOptions, expenseForm.selectedBeneficiaryAccountIds]);

  const handleToggleAllFilteredBeneficiaries = () => {
    const filteredIds = filteredBeneficiaryAccountOptions.map((a) => a.id);
    if (filteredIds.length === 0) return;
    if (allFilteredBeneficiariesSelected) {
      const filteredSet = new Set(filteredIds);
      const remaining = expenseForm.selectedBeneficiaryAccountIds.filter(
        (id) => !filteredSet.has(id)
      );
      applyBeneficiarySelectionIds(remaining, expenseForm.payeeDetails.beneficiaries || []);
    } else {
      const merged = Array.from(
        new Set([...expenseForm.selectedBeneficiaryAccountIds, ...filteredIds])
      );
      applyBeneficiarySelectionIds(merged, expenseForm.payeeDetails.beneficiaries || []);
    }
  };

  const handleResetBenHierarchyFilter = () => {
    setPayeePickerSearch('');
    setBenHierarchyFilter({
      organizationKey: '',
      projectKey: '',
      stateName: '',
      districtName: '',
      tehsilName: '',
      blockName: '',
      clusterName: '',
      gramPanchayat: '',
      village: '',
      showSelectedOnly: false,
    });
  };

  const filteredVendorAccountOptions = useMemo(() => {
    const q = payeePickerSearch.trim().toLowerCase();
    if (!q) return vendorAccounts;
    return vendorAccounts.filter((v) =>
      [
        v.uniqueId,
        v.legalName,
        v.tradeName,
        v.contactPersonName,
        v.vendorType,
        v.mobileNo,
        v.panNumber,
        v.gstinUin,
        v.bankName,
        v.bankAccountNumber,
        v.ifscCode,
        v.vendorState,
        v.vendorDistrict,
        v.city,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [vendorAccounts, payeePickerSearch]);

  const handleSelectPayeeType = (nextType: FinanceExpensePayeeType) => {
    setPayeePickerSearch('');
    setBenHierarchyFilter({
      organizationKey: '',
      projectKey: '',
      stateName: '',
      districtName: '',
      tehsilName: '',
      blockName: '',
      clusterName: '',
      gramPanchayat: '',
      village: '',
      showSelectedOnly: false,
    });
    setFormError(null);
    setExpenseForm((p) => ({
      ...p,
      payeeType: nextType,
      payeeAccountId: '',
      selectedBeneficiaryAccountIds: [],
      payeeUniqueId: '',
      payeeDetails: {},
      vendorPayeeName: nextType === 'other' ? p.vendorPayeeName : '',
    }));
  };

  const applyBeneficiarySelectionIds = (
    nextIds: string[],
    prevSnapshots: FinanceExpenseBeneficiaryItem[] = []
  ) => {
    const uniqueIds = Array.from(new Set(nextIds.filter(Boolean)));
    const prevMap = new Map<string, FinanceExpenseBeneficiaryItem>();
    for (const s of prevSnapshots) {
      if (s.accountId) prevMap.set(s.accountId, s);
    }
    const items: FinanceExpenseBeneficiaryItem[] = [];
    for (const id of uniqueIds) {
      const liveAcc = beneficiaryAccounts.find((a) => a.id === id);
      if (liveAcc) {
        items.push(extractBeneficiaryItem(liveAcc));
      } else if (prevMap.has(id)) {
        items.push(prevMap.get(id)!);
      }
    }
    const built = buildMultiBeneficiaryPayeePayload(items);
    setExpenseForm((p) => ({
      ...p,
      payeeType: 'beneficiary',
      selectedBeneficiaryAccountIds: items.map((i) => i.accountId).filter(Boolean),
      payeeAccountId: built.payeeAccountId,
      payeeUniqueId: built.payeeUniqueId,
      payeeDetails: built.payeeDetails,
      vendorPayeeName: built.vendorPayeeName,
    }));
  };

  const handleToggleBeneficiaryAccount = (accountId: string) => {
    const exists = expenseForm.selectedBeneficiaryAccountIds.includes(accountId);
    const nextIds = exists
      ? expenseForm.selectedBeneficiaryAccountIds.filter((id) => id !== accountId)
      : [...expenseForm.selectedBeneficiaryAccountIds, accountId];
    applyBeneficiarySelectionIds(nextIds, expenseForm.payeeDetails.beneficiaries || []);
  };

  const handleSelectAllFilteredBeneficiaries = () => {
    const filteredIds = filteredBeneficiaryAccountOptions.map((a) => a.id);
    const merged = Array.from(
      new Set([...expenseForm.selectedBeneficiaryAccountIds, ...filteredIds])
    );
    applyBeneficiarySelectionIds(merged, expenseForm.payeeDetails.beneficiaries || []);
  };

  const handleClearSelectedBeneficiaries = () => {
    applyBeneficiarySelectionIds([]);
  };

  const selectedBeneficiaryItems = useMemo<FinanceExpenseBeneficiaryItem[]>(() => {
    if (expenseForm.payeeType !== 'beneficiary') return [];
    if (
      Array.isArray(expenseForm.payeeDetails.beneficiaries) &&
      expenseForm.payeeDetails.beneficiaries.length > 0
    ) {
      return expenseForm.payeeDetails.beneficiaries;
    }
    return expenseForm.selectedBeneficiaryAccountIds
      .map((id) => beneficiaryAccounts.find((a) => a.id === id))
      .filter((a): a is FinanceBeneficiaryAccountRecord => Boolean(a))
      .map(extractBeneficiaryItem);
  }, [
    expenseForm.payeeType,
    expenseForm.payeeDetails.beneficiaries,
    expenseForm.selectedBeneficiaryAccountIds,
    beneficiaryAccounts,
  ]);

  const handleSelectVendorAccount = (vendorId: string) => {
    const vendor = vendorAccounts.find((v) => v.id === vendorId);
    if (!vendor) {
      setExpenseForm((p) => ({
        ...p,
        payeeAccountId: '',
        selectedBeneficiaryAccountIds: [],
        payeeUniqueId: '',
        payeeDetails: {},
        vendorPayeeName: '',
      }));
      return;
    }
    const details = extractVendorPayeeDetails(vendor);
    setExpenseForm((p) => ({
      ...p,
      payeeType: 'vendor',
      payeeAccountId: vendor.id,
      selectedBeneficiaryAccountIds: [],
      payeeUniqueId: vendor.uniqueId || '',
      payeeDetails: details,
      vendorPayeeName:
        vendor.tradeName && vendor.tradeName !== vendor.legalName
          ? `${vendor.legalName} (${vendor.tradeName})`
          : vendor.legalName || '',
    }));
  };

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
        'Cost Category': g.costCategoryName || '',
        'Cost Centre': g.costCentreName || '',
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
        'Cost Category': b.costCategoryName || '',
        'Cost Centre': b.costCentreName || '',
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
    const joinBen = (
      list: FinanceExpenseBeneficiaryItem[],
      pick: (b: FinanceExpenseBeneficiaryItem) => string | undefined
    ) =>
      list
        .map((b) => (pick(b) || '').trim())
        .filter(Boolean)
        .join(' | ');

    const rows = filteredExpenses.map((e, idx) => {
      const pd = e.payeeDetails || {};
      const benList = getExpenseBeneficiariesList(e);
      const isMultiBen = e.payeeType === 'beneficiary' && benList.length > 0;
      return {
        'S.No': idx + 1,
        'Voucher No': e.voucherNo,
        'Expense Date': e.expenseDate,
        'Financial Year': e.financialYear,
        'Payment Type': formatPayeeTypeLabel(e.payeeType),
        'Selected Beneficiary Count': isMultiBen ? benList.length : e.payeeType === 'vendor' ? 1 : '',
        'Payee Unique ID': isMultiBen
          ? joinBen(benList, (b) => b.uniqueId)
          : e.payeeUniqueId || pd.uniqueId || '',
        'Vendor / Payee Name': isMultiBen
          ? joinBen(benList, (b) => b.name)
          : e.vendorPayeeName,
        'Father / Husband Name': isMultiBen
          ? joinBen(benList, (b) => b.fatherHusbandName)
          : pd.fatherHusbandName || '',
        'Vendor Type': pd.vendorType || '',
        'Constitution Type': pd.constitutionType || '',
        'Contact Person': pd.contactPersonName || '',
        'Mobile No.': isMultiBen ? joinBen(benList, (b) => b.mobileNo) : pd.mobileNo || '',
        'Email ID': pd.emailId || '',
        'Aadhaar Number': isMultiBen ? joinBen(benList, (b) => b.aadhaarNo) : pd.aadhaarNo || '',
        'PAN Number': isMultiBen ? joinBen(benList, (b) => b.panNumber) : pd.panNumber || '',
        'PAN Verification Status': isMultiBen
          ? joinBen(benList, (b) =>
              Array.isArray(b.panVerificationStatus) ? b.panVerificationStatus.join(', ') : ''
            )
          : Array.isArray(pd.panVerificationStatus)
            ? pd.panVerificationStatus.join(', ')
            : '',
        'GST Status': pd.gstRegistrationStatus || '',
        'GSTIN / UIN': pd.gstinUin || '',
        'TDS Applicable': pd.tdsApplicable || '',
        'TDS Section / Rate': pd.tdsSectionRate || '',
        'MSME / Udyam No.': pd.msmeUdyamNo || '',
        'Account Type': pd.accountType || '',
        'Account Holder Name': pd.accountHolderName || '',
        'Bank Name': isMultiBen ? joinBen(benList, (b) => b.bankName) : pd.bankName || '',
        'Branch Name': isMultiBen ? joinBen(benList, (b) => b.branchName) : pd.branchName || '',
        'Account Number': isMultiBen
          ? joinBen(benList, (b) => b.accountNumber)
          : pd.accountNumber || '',
        'IFSC Code': isMultiBen ? joinBen(benList, (b) => b.ifscCode) : pd.ifscCode || '',
        'Beneficiary State': isMultiBen ? joinBen(benList, (b) => b.stateName) : pd.stateName || '',
        'Beneficiary District': isMultiBen
          ? joinBen(benList, (b) => b.districtName)
          : pd.districtName || '',
        'Beneficiary Tehsil': isMultiBen ? joinBen(benList, (b) => b.tehsilName) : pd.tehsilName || '',
        'Beneficiary Block': isMultiBen ? joinBen(benList, (b) => b.blockName) : pd.blockName || '',
        'Beneficiary Cluster': isMultiBen
          ? joinBen(benList, (b) => b.clusterName)
          : pd.clusterName || '',
        'Beneficiary Gram Panchayat': isMultiBen
          ? joinBen(benList, (b) => b.gramPanchayat)
          : pd.gramPanchayat || '',
        'Beneficiary Village': isMultiBen ? joinBen(benList, (b) => b.village) : pd.village || '',
        'Account Remarks': isMultiBen ? joinBen(benList, (b) => b.remarks) : pd.remarks || '',
        'Budget Head': e.budgetHead,
        'Sub-Head': e.subHead,
        'Linked Grant': e.linkedGrantTitle,
        'Activity / Theme': e.activityTheme,
        'Cost Category': e.costCategoryName || '',
        'Cost Centre': e.costCentreName || '',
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
        Village: e.village || pd.village || '',
        Remarks: e.remarks,
      };
    });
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

  const filterCostCategories = useMemo(
    () =>
      [...costCategories]
        .filter((c) => c.status !== 'Inactive' || c.id === costCategoryFilter)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [costCategories, costCategoryFilter]
  );

  const filterCostCentres = useMemo(() => {
    if (costCategoryFilter === 'ALL') return [];
    return [...costCentres]
      .filter((c) => c.costCategoryId === costCategoryFilter)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [costCentres, costCategoryFilter]);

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

            {/* Organization, Project & Optional Location Scope (Grants & Budgets only) */}
            {mode !== 'expenses' && (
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
            )}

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
                  <CostAllocationFields
                    value={{
                      costCategoryId: grantForm.costCategoryId,
                      costCategoryName: grantForm.costCategoryName,
                      costCentreId: grantForm.costCentreId,
                      costCentreName: grantForm.costCentreName,
                    }}
                    onChange={(next) =>
                      setGrantForm((p) => ({
                        ...p,
                        ...next,
                      }))
                    }
                    costCategories={costCategories}
                    costCentres={costCentres}
                    organizationId={geo.organizationId || activeOrganization?.id}
                    moduleScope="Finance Only"
                    compact
                  />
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

                <CostAllocationFields
                  value={{
                    costCategoryId: budgetForm.costCategoryId,
                    costCategoryName: budgetForm.costCategoryName,
                    costCentreId: budgetForm.costCentreId,
                    costCentreName: budgetForm.costCentreName,
                  }}
                  onChange={(next) =>
                    setBudgetForm((p) => ({
                      ...p,
                      ...next,
                    }))
                  }
                  costCategories={costCategories}
                  costCentres={costCentres}
                  organizationId={geo.organizationId || activeOrganization?.id}
                  moduleScope="Finance Only"
                  compact
                />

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
                            costCategoryId: !p.costCategoryId
                              ? found.costCategoryId || ''
                              : p.costCategoryId,
                            costCategoryName: !p.costCategoryId
                              ? found.costCategoryName || ''
                              : p.costCategoryName,
                            costCentreId: !p.costCategoryId
                              ? found.costCentreId || ''
                              : p.costCentreId,
                            costCentreName: !p.costCategoryId
                              ? found.costCentreName || ''
                              : p.costCentreName,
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

                {/* Tally-style Cost Category & Cost Centre Allocation (Optional) */}
                <CostAllocationFields
                  value={{
                    costCategoryId: expenseForm.costCategoryId,
                    costCategoryName: expenseForm.costCategoryName,
                    costCentreId: expenseForm.costCentreId,
                    costCentreName: expenseForm.costCentreName,
                  }}
                  onChange={(next) =>
                    setExpenseForm((p) => ({
                      ...p,
                      ...next,
                    }))
                  }
                  costCategories={costCategories}
                  costCentres={costCentres}
                  organizationId={geo.organizationId || activeOrganization?.id}
                  moduleScope="Finance Only"
                  compact
                />

                {/* =============================================================== */}
                {/* INTEGRATED PAYEE SELECTION: BENEFICIARY / VENDOR / DIRECT       */}
                {/* =============================================================== */}
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <CreditCard className="w-4 h-4 text-indigo-700" />
                        <span>Payment Category &amp; Payee Account Selection</span>
                      </h5>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Choose <strong>Beneficiary Payment</strong> or <strong>Vendor Payment</strong> to auto-fetch complete verified profile, PAN/GST/TDS &amp; bank details (attachments excluded).
                      </p>
                    </div>
                    <div className="inline-flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-lg border border-slate-200 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => handleSelectPayeeType('beneficiary')}
                        className={`px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition ${
                          expenseForm.payeeType === 'beneficiary'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Beneficiary Payment</span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                            expenseForm.payeeType === 'beneficiary'
                              ? 'bg-emerald-700 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {beneficiaryAccounts.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectPayeeType('vendor')}
                        className={`px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition ${
                          expenseForm.payeeType === 'vendor'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Store className="w-3.5 h-3.5" />
                        <span>Vendor Payment</span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                            expenseForm.payeeType === 'vendor'
                              ? 'bg-indigo-700 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {vendorAccounts.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectPayeeType('other')}
                        className={`px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 transition ${
                          expenseForm.payeeType === 'other'
                            ? 'bg-slate-800 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span>Other / Direct</span>
                      </button>
                    </div>
                  </div>

                  {/* BENEFICIARY ACCOUNT MULTI-SELECT TABULAR PICKER WITH HIERARCHY FILTERS */}
                  {expenseForm.payeeType === 'beneficiary' && (
                    <div className="space-y-3">
                      {/* REGISTERED ORGANIZATION, PROJECT & GEOGRAPHIC HIERARCHY FILTER BAR */}
                      <div className="rounded-xl border border-emerald-200/90 bg-white p-3 space-y-2.5 shadow-2xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                            <Filter className="w-3.5 h-3.5 text-emerald-700" />
                            <span>
                              Filter Beneficiary Account Register — Registered Organization, Project &amp; Geographic Hierarchy
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {hasActiveBenHierarchyFilter && (
                              <button
                                type="button"
                                onClick={handleResetBenHierarchyFilter}
                                className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[10px] font-semibold inline-flex items-center gap-1 transition"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Reset Filters</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Registered Organization
                            </label>
                            <select
                              value={benHierarchyFilter.organizationKey}
                              onChange={(e) =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  organizationKey: e.target.value,
                                  projectKey: '',
                                  stateName: '',
                                  districtName: '',
                                  tehsilName: '',
                                  blockName: '',
                                  clusterName: '',
                                  gramPanchayat: '',
                                  village: '',
                                }))
                              }
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">All Organizations</option>
                              {benOrgOptions.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Project
                            </label>
                            <select
                              value={benHierarchyFilter.projectKey}
                              onChange={(e) =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  projectKey: e.target.value,
                                  stateName: '',
                                  districtName: '',
                                  tehsilName: '',
                                  blockName: '',
                                  clusterName: '',
                                  gramPanchayat: '',
                                  village: '',
                                }))
                              }
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">All Projects</option>
                              {benProjectOptions.map((pr) => (
                                <option key={pr.value} value={pr.value}>
                                  {pr.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              State
                            </label>
                            <select
                              value={benHierarchyFilter.stateName}
                              onChange={(e) =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  stateName: e.target.value,
                                  districtName: '',
                                  tehsilName: '',
                                  blockName: '',
                                  clusterName: '',
                                  gramPanchayat: '',
                                  village: '',
                                }))
                              }
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">All States</option>
                              {benGeoOptions.states.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              District
                            </label>
                            <select
                              value={benHierarchyFilter.districtName}
                              onChange={(e) =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  districtName: e.target.value,
                                  tehsilName: '',
                                  blockName: '',
                                  clusterName: '',
                                  gramPanchayat: '',
                                  village: '',
                                }))
                              }
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">All Districts</option>
                              {benGeoOptions.districts.map((d) => (
                                <option key={d} value={d}>
                                  {d}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Tehsil
                            </label>
                            <select
                              value={benHierarchyFilter.tehsilName}
                              onChange={(e) =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  tehsilName: e.target.value,
                                  blockName: '',
                                  clusterName: '',
                                  gramPanchayat: '',
                                  village: '',
                                }))
                              }
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">All Tehsils</option>
                              {benGeoOptions.tehsils.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Block
                            </label>
                            <select
                              value={benHierarchyFilter.blockName}
                              onChange={(e) =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  blockName: e.target.value,
                                  clusterName: '',
                                  gramPanchayat: '',
                                  village: '',
                                }))
                              }
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">All Blocks</option>
                              {benGeoOptions.blocks.map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Cluster
                            </label>
                            <select
                              value={benHierarchyFilter.clusterName}
                              onChange={(e) =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  clusterName: e.target.value,
                                  gramPanchayat: '',
                                  village: '',
                                }))
                              }
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">All Clusters</option>
                              {benGeoOptions.clusters.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Gram Panchayat
                            </label>
                            <select
                              value={benHierarchyFilter.gramPanchayat}
                              onChange={(e) =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  gramPanchayat: e.target.value,
                                  village: '',
                                }))
                              }
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">All Gram Panchayats</option>
                              {benGeoOptions.gramPanchayats.map((gp) => (
                                <option key={gp} value={gp}>
                                  {gp}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Village
                            </label>
                            <select
                              value={benHierarchyFilter.village}
                              onChange={(e) =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  village: e.target.value,
                                }))
                              }
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">All Villages</option>
                              {benGeoOptions.villages.map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                              Quick Search
                            </label>
                            <div className="flex items-center gap-2">
                              <Search className="w-3 h-3 text-slate-400 shrink-0" />
                              <div className="relative flex-1 min-w-0">
                                <input
                                  type="text"
                                  value={payeePickerSearch}
                                  onChange={(e) => setPayeePickerSearch(e.target.value)}
                                  placeholder="Name, ID, PAN, A/c, Bank..."
                                  className="w-full pl-3 pr-2 py-1.5 border border-emerald-300 rounded-lg text-[11px] bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* TOOLBAR: COUNTS & BULK SELECTION ACTIONS */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="text-slate-600 font-medium">
                              Showing{' '}
                              <strong className="text-slate-900 tabular-nums">
                                {filteredBeneficiaryAccountOptions.length}
                              </strong>{' '}
                              of{' '}
                              <strong className="text-slate-900 tabular-nums">
                                {beneficiaryAccounts.length}
                              </strong>{' '}
                              Beneficiary Accounts
                            </span>
                            <span className="px-2 py-0.5 rounded bg-emerald-100 border border-emerald-200 text-emerald-900 font-bold tabular-nums">
                              {selectedBeneficiaryItems.length} Selected
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setBenHierarchyFilter((p) => ({
                                  ...p,
                                  showSelectedOnly: !p.showSelectedOnly,
                                }))
                              }
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition ${
                                benHierarchyFilter.showSelectedOnly
                                  ? 'bg-emerald-600 text-white border-emerald-700'
                                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {benHierarchyFilter.showSelectedOnly
                                ? `Showing Selected (${selectedBeneficiaryItems.length})`
                                : `Show Selected Only (${selectedBeneficiaryItems.length})`}
                            </button>
                            <button
                              type="button"
                              onClick={handleToggleAllFilteredBeneficiaries}
                              disabled={filteredBeneficiaryAccountOptions.length === 0}
                              className="px-2.5 py-1 rounded-md bg-white hover:bg-emerald-50 disabled:opacity-50 border border-emerald-300 text-emerald-800 text-[11px] font-semibold transition"
                            >
                              {allFilteredBeneficiariesSelected
                                ? `Deselect Filtered (${filteredBeneficiaryAccountOptions.length})`
                                : `Select All Filtered (${filteredBeneficiaryAccountOptions.length})`}
                            </button>
                            {selectedBeneficiaryItems.length > 0 && (
                              <button
                                type="button"
                                onClick={handleClearSelectedBeneficiaries}
                                className="px-2.5 py-1 rounded-md bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold transition"
                              >
                                Clear All
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* FILTERED TABULAR BENEFICIARY ACCOUNT REGISTER SELECTION FORM */}
                      <div className="rounded-xl border border-emerald-300 bg-white overflow-hidden shadow-2xs">
                        {beneficiaryAccounts.length === 0 ? (
                          <div className="p-5 text-center text-xs text-slate-500">
                            No Beneficiary Accounts found. Please add entries in{' '}
                            <strong>Finance Management &gt; Beneficiary Account</strong> first.
                          </div>
                        ) : filteredBeneficiaryAccountOptions.length === 0 ? (
                          <div className="p-5 text-center text-xs text-slate-500 space-y-2">
                            <div>
                              No Beneficiary Accounts match the active Organization / Project / Geographic Hierarchy filters.
                            </div>
                            {hasActiveBenHierarchyFilter && (
                              <button
                                type="button"
                                onClick={handleResetBenHierarchyFilter}
                                className="px-3 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-semibold"
                              >
                                Reset All Filters
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="max-h-72 overflow-auto">
                            <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
                              <thead className="sticky top-0 z-20 bg-emerald-50 text-slate-800 border-b border-emerald-200 shadow-2xs">
                                <tr>
                                  <th className="py-2 px-2.5 sticky left-0 z-30 bg-emerald-50 border-r border-emerald-200/70">
                                    <input
                                      type="checkbox"
                                      checked={allFilteredBeneficiariesSelected}
                                      onChange={handleToggleAllFilteredBeneficiaries}
                                      aria-label="Select all filtered beneficiaries"
                                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                    />
                                  </th>
                                  <th className="py-2 px-2.5 font-bold">#</th>
                                  <th className="py-2 px-2.5 font-bold">Unique ID</th>
                                  <th className="py-2 px-2.5 font-bold">Beneficiary Name</th>
                                  <th className="py-2 px-2.5 font-bold">Father / Husband</th>
                                  <th className="py-2 px-2.5 font-bold">Mobile No.</th>
                                  <th className="py-2 px-2.5 font-bold">Aadhaar No.</th>
                                  <th className="py-2 px-2.5 font-bold">PAN Number</th>
                                  <th className="py-2 px-2.5 font-bold">PAN Verification Status</th>
                                  <th className="py-2 px-2.5 font-bold">Bank Name</th>
                                  <th className="py-2 px-2.5 font-bold">Branch Name</th>
                                  <th className="py-2 px-2.5 font-bold">Account Number</th>
                                  <th className="py-2 px-2.5 font-bold">IFSC Code</th>
                                  <th className="py-2 px-2.5 font-bold">Registered Organization</th>
                                  <th className="py-2 px-2.5 font-bold">Project</th>
                                  <th className="py-2 px-2.5 font-bold">State</th>
                                  <th className="py-2 px-2.5 font-bold">District</th>
                                  <th className="py-2 px-2.5 font-bold">Tehsil</th>
                                  <th className="py-2 px-2.5 font-bold">Block</th>
                                  <th className="py-2 px-2.5 font-bold">Cluster</th>
                                  <th className="py-2 px-2.5 font-bold">Gram Panchayat</th>
                                  <th className="py-2 px-2.5 font-bold">Village</th>
                                  <th className="py-2 px-2.5 font-bold">Entry Date</th>
                                  <th className="py-2 px-2.5 font-bold">Remarks</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {filteredBeneficiaryAccountOptions.map((acc, idx) => {
                                  const isSelected =
                                    expenseForm.selectedBeneficiaryAccountIds.includes(acc.id);
                                  const statuses = Array.isArray(acc.panVerificationStatus)
                                    ? acc.panVerificationStatus
                                    : [];
                                  const hasPanAlert = statuses.some(
                                    (s) => s === 'Invalid / Inactive' || s === 'Name Mismatch'
                                  );
                                  const isPanVerified =
                                    !hasPanAlert && statuses.includes('Verified / Active');
                                  return (
                                    <tr
                                      key={acc.id}
                                      onClick={() => handleToggleBeneficiaryAccount(acc.id)}
                                      className={`cursor-pointer transition ${
                                        isSelected
                                          ? 'bg-emerald-50/90 hover:bg-emerald-100/70'
                                          : 'hover:bg-slate-50'
                                      }`}
                                    >
                                      <td
                                        className={`py-2 px-2.5 sticky left-0 z-10 border-r border-slate-100 ${
                                          isSelected ? 'bg-emerald-50' : 'bg-white'
                                        }`}
                                        onClick={(ev) => ev.stopPropagation()}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={isSelected}
                                          onChange={() => handleToggleBeneficiaryAccount(acc.id)}
                                          aria-label={`Select ${acc.beneficiaryName}`}
                                          className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                        />
                                      </td>
                                      <td className="py-2 px-2.5 font-mono text-slate-500">
                                        {idx + 1}
                                      </td>
                                      <td className="py-2 px-2.5 font-mono font-bold text-blue-700">
                                        {acc.beneficiaryUniqueId || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 font-bold text-slate-900">
                                        {acc.beneficiaryName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.fatherHusbandName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 font-mono text-slate-700">
                                        {acc.mobileNo || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 font-mono text-slate-700">
                                        {acc.aadhaarNo || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 font-mono font-semibold text-slate-900">
                                        {acc.panNumber || '—'}
                                      </td>
                                      <td className="py-2 px-2.5">
                                        {statuses.length > 0 ? (
                                          <span
                                            className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                              hasPanAlert
                                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                : isPanVerified
                                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                                            }`}
                                          >
                                            {statuses.join(', ')}
                                          </span>
                                        ) : (
                                          '—'
                                        )}
                                      </td>
                                      <td className="py-2 px-2.5 font-medium text-slate-900">
                                        {acc.bankName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.branchName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 font-mono font-semibold text-slate-900">
                                        {acc.accountNumber || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 font-mono text-indigo-700">
                                        {acc.ifscCode || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.organizationName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.projectName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.stateName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.districtName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.tehsilName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.blockName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.clusterName || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.gramPanchayat || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.villageName || acc.village || '—'}
                                      </td>
                                      <td className="py-2 px-2.5 text-slate-700">
                                        {acc.entryDate || '—'}
                                      </td>
                                      <td
                                        className="py-2 px-2.5 text-slate-700 max-w-[200px] truncate"
                                        title={acc.remarks || ''}
                                      >
                                        {acc.remarks || '—'}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>

                      {/* SELECTED BENEFICIARY CHIPS */}
                      {selectedBeneficiaryItems.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedBeneficiaryItems.map((item, idx) => (
                            <span
                              key={item.accountId || item.uniqueId || idx}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-950 text-[11px] font-semibold"
                            >
                              <span>
                                {item.name || 'Beneficiary'}
                                {item.uniqueId ? (
                                  <span className="font-mono text-[10px] text-emerald-800 ml-1">
                                    [{item.uniqueId}]
                                  </span>
                                ) : null}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleToggleBeneficiaryAccount(item.accountId)}
                                className="p-0.5 rounded-full hover:bg-emerald-200 text-emerald-900"
                                title="Remove beneficiary"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      {/* FETCHED BENEFICIARY ACCOUNT REGISTER FULL DETAILS */}
                      {selectedBeneficiaryItems.length > 0 && (
                        <div className="rounded-xl border border-emerald-200 bg-white p-3.5 space-y-3 shadow-2xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-100">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
                                Fetched Beneficiary Account Register Details (
                                {selectedBeneficiaryItems.length}{' '}
                                {selectedBeneficiaryItems.length === 1
                                  ? 'Beneficiary'
                                  : 'Beneficiaries'}
                                )
                              </span>
                              {selectedBeneficiaryItems.length === 1 &&
                                selectedBeneficiaryItems[0].uniqueId && (
                                  <span className="font-mono text-[11px] font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                                    {selectedBeneficiaryItems[0].uniqueId}
                                  </span>
                                )}
                            </div>
                            {selectedBeneficiaryItems.some(
                              (item) =>
                                Array.isArray(item.panVerificationStatus) &&
                                item.panVerificationStatus.some(
                                  (s) => s === 'Invalid / Inactive' || s === 'Name Mismatch'
                                )
                            ) && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700">
                                <AlertTriangle className="w-3 h-3" />
                                <span>PAN Status Alert on selected beneficiary — verify before paying</span>
                              </span>
                            )}
                          </div>

                          {selectedBeneficiaryItems.length === 1 ? (
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-[11px]">
                              {[
                                ['Beneficiary Name', selectedBeneficiaryItems[0].name],
                                ['Father / Husband Name', selectedBeneficiaryItems[0].fatherHusbandName],
                                ['Unique ID', selectedBeneficiaryItems[0].uniqueId],
                                ['Mobile No.', selectedBeneficiaryItems[0].mobileNo],
                                ['Aadhaar Number', selectedBeneficiaryItems[0].aadhaarNo],
                                ['PAN Number', selectedBeneficiaryItems[0].panNumber],
                                [
                                  'PAN Verification Status',
                                  Array.isArray(selectedBeneficiaryItems[0].panVerificationStatus)
                                    ? selectedBeneficiaryItems[0].panVerificationStatus.join(', ')
                                    : '',
                                ],
                                ['Bank Name', selectedBeneficiaryItems[0].bankName],
                                ['Branch Name', selectedBeneficiaryItems[0].branchName],
                                ['Account Number', selectedBeneficiaryItems[0].accountNumber],
                                ['IFSC Code', selectedBeneficiaryItems[0].ifscCode],
                                ['Organization', selectedBeneficiaryItems[0].organizationName],
                                ['Project', selectedBeneficiaryItems[0].projectName],
                                ['State', selectedBeneficiaryItems[0].stateName],
                                ['District', selectedBeneficiaryItems[0].districtName],
                                ['Tehsil', selectedBeneficiaryItems[0].tehsilName],
                                ['Block', selectedBeneficiaryItems[0].blockName],
                                ['Cluster', selectedBeneficiaryItems[0].clusterName],
                                ['Gram Panchayat', selectedBeneficiaryItems[0].gramPanchayat],
                                ['Village', selectedBeneficiaryItems[0].village],
                                ['Entry Date', selectedBeneficiaryItems[0].entryDate],
                                ['Account Remarks', selectedBeneficiaryItems[0].remarks],
                              ]
                                .filter(([, val]) => Boolean(val))
                                .map(([label, val]) => (
                                  <div
                                    key={label as string}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-100"
                                  >
                                    <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                                      {label}
                                    </div>
                                    <div className="font-semibold text-slate-900 break-words">
                                      {val}
                                    </div>
                                  </div>
                                ))}
                            </div>
                          ) : (
                            <div className="overflow-x-auto rounded-lg border border-slate-200">
                              <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
                                <thead>
                                  <tr className="bg-emerald-50/80 text-slate-700 border-b border-emerald-200">
                                    <th className="py-2 px-2.5 font-bold">#</th>
                                    <th className="py-2 px-2.5 font-bold">Unique ID</th>
                                    <th className="py-2 px-2.5 font-bold">Beneficiary Name</th>
                                    <th className="py-2 px-2.5 font-bold">Father / Husband</th>
                                    <th className="py-2 px-2.5 font-bold">Mobile No.</th>
                                    <th className="py-2 px-2.5 font-bold">Aadhaar No.</th>
                                    <th className="py-2 px-2.5 font-bold">PAN No.</th>
                                    <th className="py-2 px-2.5 font-bold">PAN Status</th>
                                    <th className="py-2 px-2.5 font-bold">Bank Name</th>
                                    <th className="py-2 px-2.5 font-bold">Branch Name</th>
                                    <th className="py-2 px-2.5 font-bold">Account Number</th>
                                    <th className="py-2 px-2.5 font-bold">IFSC Code</th>
                                    <th className="py-2 px-2.5 font-bold">Organization</th>
                                    <th className="py-2 px-2.5 font-bold">Project</th>
                                    <th className="py-2 px-2.5 font-bold">State</th>
                                    <th className="py-2 px-2.5 font-bold">District</th>
                                    <th className="py-2 px-2.5 font-bold">Tehsil</th>
                                    <th className="py-2 px-2.5 font-bold">Block</th>
                                    <th className="py-2 px-2.5 font-bold">Cluster</th>
                                    <th className="py-2 px-2.5 font-bold">Gram Panchayat</th>
                                    <th className="py-2 px-2.5 font-bold">Village</th>
                                    <th className="py-2 px-2.5 font-bold">Entry Date</th>
                                    <th className="py-2 px-2.5 font-bold">Remarks</th>
                                    <th className="py-2 px-2.5 font-bold text-right">Remove</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {selectedBeneficiaryItems.map((b, idx) => (
                                    <tr key={b.accountId || b.uniqueId || idx} className="hover:bg-slate-50">
                                      <td className="py-1.5 px-2.5 text-slate-500 font-mono">
                                        {idx + 1}
                                      </td>
                                      <td className="py-1.5 px-2.5 font-mono font-bold text-blue-700">
                                        {b.uniqueId || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 font-semibold text-slate-900">
                                        {b.name || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.fatherHusbandName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 font-mono text-slate-700">
                                        {b.mobileNo || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 font-mono text-slate-700">
                                        {b.aadhaarNo || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 font-mono font-semibold text-slate-800">
                                        {b.panNumber || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {Array.isArray(b.panVerificationStatus) &&
                                        b.panVerificationStatus.length > 0
                                          ? b.panVerificationStatus.join(', ')
                                          : '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 font-medium text-slate-900">
                                        {b.bankName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.branchName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 font-mono font-semibold text-slate-900">
                                        {b.accountNumber || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 font-mono text-indigo-700">
                                        {b.ifscCode || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.organizationName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.projectName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.stateName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.districtName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.tehsilName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.blockName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.clusterName || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.gramPanchayat || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.village || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700">
                                        {b.entryDate || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-slate-700 max-w-[200px] truncate" title={b.remarks || ''}>
                                        {b.remarks || '—'}
                                      </td>
                                      <td className="py-1.5 px-2.5 text-right">
                                        <button
                                          type="button"
                                          onClick={() => handleToggleBeneficiaryAccount(b.accountId)}
                                          className="p-1 rounded hover:bg-rose-50 text-slate-500 hover:text-rose-700"
                                          title="Remove beneficiary"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* VENDOR ACCOUNT PICKER */}
                  {expenseForm.payeeType === 'vendor' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="relative">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Search Vendor Register
                          </label>
                          <div className="flex items-center gap-2">
                            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <div className="relative flex-1 min-w-0">
                              <input
                                type="text"
                                value={payeePickerSearch}
                                onChange={(e) => setPayeePickerSearch(e.target.value)}
                                placeholder="Search Vendor name, ID, GSTIN, PAN, bank..."
                                className="w-full pl-3 pr-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="md:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Select Vendor Account (Vendor Accounts Register) *
                          </label>
                          <select
                            value={expenseForm.payeeAccountId}
                            onChange={(e) => handleSelectVendorAccount(e.target.value)}
                            className="w-full px-3 py-2 border border-indigo-300 rounded-lg text-xs font-medium bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            <option value="">
                              {vendorAccounts.length === 0
                                ? '-- No Vendor Accounts found (Add in Finance > Vendor Accounts first) --'
                                : `-- Select Vendor Account (${filteredVendorAccountOptions.length} available) --`}
                            </option>
                            {filteredVendorAccountOptions.map((v) => (
                              <option key={v.id} value={v.id}>
                                [{v.uniqueId}] {v.legalName}
                                {v.tradeName && v.tradeName !== v.legalName
                                  ? ` (${v.tradeName})`
                                  : ''}{' '}
                                — {v.vendorType}
                                {v.bankName ? ` · ${v.bankName} (${v.bankAccountNumber})` : ''}
                                {v.status !== 'Active' ? ` [${v.status.toUpperCase()}]` : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* FETCHED VENDOR ACCOUNT FULL DETAILS CARD (EXCLUDING ATTACHMENTS) */}
                      {expenseForm.payeeAccountId && (
                        <div className="rounded-xl border border-indigo-200 bg-white p-3.5 space-y-3 shadow-2xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-indigo-100">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold uppercase tracking-wider">
                                Fetched Vendor Details (Attachments Excluded)
                              </span>
                              {expenseForm.payeeUniqueId && (
                                <span className="font-mono text-[11px] font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                                  {expenseForm.payeeUniqueId}
                                </span>
                              )}
                              {expenseForm.payeeDetails.tdsApplicable === 'Yes' && (
                                <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                                  TDS Applicable
                                  {expenseForm.payeeDetails.tdsSectionRate
                                    ? `: ${expenseForm.payeeDetails.tdsSectionRate}`
                                    : ''}
                                </span>
                              )}
                            </div>
                            {expenseForm.payeeDetails.status &&
                              expenseForm.payeeDetails.status !== 'Active' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700">
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Vendor Status: {expenseForm.payeeDetails.status}</span>
                                </span>
                              )}
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-[11px]">
                            {[
                              ['Unique ID', expenseForm.payeeDetails.uniqueId],
                              ['Legal Name', expenseForm.payeeDetails.legalName],
                              ['Trade Name', expenseForm.payeeDetails.tradeName],
                              ['Vendor Type', expenseForm.payeeDetails.vendorType],
                              ['Constitution / Entity', expenseForm.payeeDetails.constitutionType],
                              ['Contact Person', expenseForm.payeeDetails.contactPersonName],
                              ['Vendor Status', expenseForm.payeeDetails.status],
                              ['Mobile No.', expenseForm.payeeDetails.mobileNo],
                              ['Alternate Mobile', expenseForm.payeeDetails.alternateMobileNo],
                              ['Email ID', expenseForm.payeeDetails.emailId],
                              ['State (Address)', expenseForm.payeeDetails.vendorState],
                              ['District (Address)', expenseForm.payeeDetails.vendorDistrict],
                              ['City', expenseForm.payeeDetails.city],
                              ['PIN Code', expenseForm.payeeDetails.pinCode],
                              ['Full Address / Landmark', expenseForm.payeeDetails.fullAddress],
                              ['PAN Number', expenseForm.payeeDetails.panNumber],
                              ['Aadhaar Number', expenseForm.payeeDetails.aadhaarNo],
                              ['GST Status', expenseForm.payeeDetails.gstRegistrationStatus],
                              ['GSTIN / UIN', expenseForm.payeeDetails.gstinUin],
                              ['TDS Applicable', expenseForm.payeeDetails.tdsApplicable],
                              ['TDS Section / Rate', expenseForm.payeeDetails.tdsSectionRate],
                              ['Lower / Nil TDS Cert No.', expenseForm.payeeDetails.lowerNilTdsCertNo],
                              ['MSME / Udyam No.', expenseForm.payeeDetails.msmeUdyamNo],
                              ['MSME Enterprise Type', expenseForm.payeeDetails.msmeEnterpriseType],
                              ['MSME Major Activity', expenseForm.payeeDetails.msmeMajorActivity],
                              ['Account Type', expenseForm.payeeDetails.accountType],
                              ['Account Holder / Favouring', expenseForm.payeeDetails.accountHolderName],
                              ['Bank Name', expenseForm.payeeDetails.bankName],
                              ['Branch Name', expenseForm.payeeDetails.branchName],
                              ['Bank Account Number', expenseForm.payeeDetails.accountNumber],
                              ['IFSC Code', expenseForm.payeeDetails.ifscCode],
                              ['Scope Organization', expenseForm.payeeDetails.organizationName],
                              ['Scope Project', expenseForm.payeeDetails.projectName],
                              ['Scope State', expenseForm.payeeDetails.stateName],
                              ['Scope District', expenseForm.payeeDetails.districtName],
                              ['Vendor Remarks', expenseForm.payeeDetails.remarks],
                            ]
                              .filter(([, val]) => Boolean(val))
                              .map(([label, val]) => (
                                <div
                                  key={label as string}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-100"
                                >
                                  <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                                    {label}
                                  </div>
                                  <div className="font-semibold text-slate-900 break-words">
                                    {val}
                                  </div>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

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
                      {expenseForm.payeeType === 'beneficiary'
                        ? selectedBeneficiaryItems.length > 1
                          ? `Beneficiary Payees (${selectedBeneficiaryItems.length} Selected) *`
                          : 'Beneficiary Payee Name *'
                        : expenseForm.payeeType === 'vendor'
                          ? 'Vendor Payee Name *'
                          : 'Vendor / Payee Name *'}
                    </label>
                    <input
                      type="text"
                      value={expenseForm.vendorPayeeName}
                      readOnly={
                        (expenseForm.payeeType === 'beneficiary' &&
                          selectedBeneficiaryItems.length > 0) ||
                        (expenseForm.payeeType === 'vendor' && Boolean(expenseForm.payeeAccountId))
                      }
                      onChange={(e) =>
                        setExpenseForm((p) => ({ ...p, vendorPayeeName: e.target.value }))
                      }
                      required
                      placeholder={
                        expenseForm.payeeType === 'beneficiary'
                          ? 'Auto-filled from selected Beneficiary Account(s)'
                          : expenseForm.payeeType === 'vendor'
                            ? 'Auto-filled from selected Vendor Account'
                            : 'Staff, Consultant, or Direct Payee Name'
                      }
                      className={`w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                        (expenseForm.payeeType === 'beneficiary' &&
                          selectedBeneficiaryItems.length > 0) ||
                        (expenseForm.payeeType === 'vendor' && Boolean(expenseForm.payeeAccountId))
                          ? 'bg-slate-50 font-semibold text-slate-900'
                          : 'bg-white'
                      }`}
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
            <div className="flex-1 min-w-[200px] flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0">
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
                  className="w-full pl-3 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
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

            {mode === 'expenses' && (
              <select
                value={payeeTypeFilter}
                onChange={(e) =>
                  setPayeeTypeFilter(e.target.value as 'ALL' | FinanceExpensePayeeType)
                }
                className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
              >
                <option value="ALL">All Payment Types</option>
                <option value="beneficiary">Beneficiary Payment</option>
                <option value="vendor">Vendor Payment</option>
                <option value="other">Other / Direct Payee</option>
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

            {filterCostCategories.length > 0 && (
              <>
                <select
                  value={costCategoryFilter}
                  onChange={(e) => {
                    setCostCategoryFilter(e.target.value);
                    setCostCentreFilter('ALL');
                  }}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 max-w-[210px]"
                >
                  <option value="ALL">All Cost Categories</option>
                  {filterCostCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                {costCategoryFilter !== 'ALL' && (
                  <select
                    value={costCentreFilter}
                    onChange={(e) => setCostCentreFilter(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-700 max-w-[210px]"
                  >
                    <option value="ALL">All Cost Centres</option>
                    {filterCostCentres.map((cc) => (
                      <option key={cc.id} value={cc.id}>
                        {cc.name}
                      </option>
                    ))}
                  </select>
                )}
              </>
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
                            {(g.costCategoryName || g.costCentreName) && (
                              <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-800">
                                <span>{g.costCategoryName || 'Cost'}</span>
                                {g.costCentreName ? <span>→ {g.costCentreName}</span> : null}
                              </div>
                            )}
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
                                  onClick={() => {
                                    const linkedBudgetCount = budgets.filter(
                                      (b) => b.linkedGrantId === g.id
                                    ).length;
                                    const linkedExpenseCount = expenses.filter(
                                      (e) => e.linkedGrantId === g.id
                                    ).length;
                                    const parts: string[] = [];
                                    if (linkedBudgetCount > 0) {
                                      parts.push(`${linkedBudgetCount} budget line(s)`);
                                    }
                                    if (linkedExpenseCount > 0) {
                                      parts.push(`${linkedExpenseCount} expense voucher(s)`);
                                    }
                                    const warning =
                                      parts.length > 0
                                        ? `Note: ${parts.join(' and ')} currently reference this grant.`
                                        : undefined;
                                    openDeleteModal(
                                      g.id,
                                      `${g.grantCode} — ${g.grantTitle}`,
                                      `Donor: ${g.donorName} | Sanctioned: ${formatINR(g.sanctionedAmount)}`,
                                      warning
                                    );
                                  }}
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded inline-flex items-center gap-0.5"
                                  title="Delete Grant (Arithmetic CAPTCHA Protected)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <CaptchaLockIndicator size="xs" />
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
                            {(b.costCategoryName || b.costCentreName) && (
                              <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-800">
                                <span>{b.costCategoryName || 'Cost'}</span>
                                {b.costCentreName ? <span>→ {b.costCentreName}</span> : null}
                              </div>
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
                                  onClick={() => {
                                    const linkedExpenseCount = expenses.filter(
                                      (e) => e.linkedBudgetId === b.id
                                    ).length;
                                    const warning =
                                      linkedExpenseCount > 0
                                        ? `Note: ${linkedExpenseCount} expense voucher(s) are currently linked to this budget line.`
                                        : undefined;
                                    openDeleteModal(
                                      b.id,
                                      `${b.budgetCode} — ${b.budgetHead}`,
                                      `FY ${b.financialYear} | Budget: ${formatINR(effective)}`,
                                      warning
                                    );
                                  }}
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded inline-flex items-center gap-0.5"
                                  title="Delete Budget Line (Arithmetic CAPTCHA Protected)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <CaptchaLockIndicator size="xs" />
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
                          {(e.costCategoryName || e.costCentreName) && (
                            <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-800">
                              <span>{e.costCategoryName || 'Cost'}</span>
                              {e.costCentreName ? <span>→ {e.costCentreName}</span> : null}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-top min-w-[220px]">
                          {(() => {
                            const rowBenList = getExpenseBeneficiariesList(e);
                            const isMultiBen = rowBenList.length > 1;
                            const firstUnique =
                              rowBenList[0]?.uniqueId || e.payeeUniqueId || e.payeeDetails?.uniqueId;
                            return (
                              <>
                                <div className="flex flex-wrap items-center gap-1 mb-0.5">
                                  <span
                                    className={`inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                      e.payeeType === 'beneficiary'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : e.payeeType === 'vendor'
                                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                          : 'bg-slate-100 text-slate-600 border-slate-200'
                                    }`}
                                  >
                                    {formatPayeeTypeLabel(e.payeeType)}
                                  </span>
                                  {isMultiBen && (
                                    <span className="inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-600 text-white">
                                      {rowBenList.length} Beneficiaries
                                    </span>
                                  )}
                                  {firstUnique && (
                                    <span className="font-mono text-[9px] font-bold text-blue-800 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                                      {firstUnique}
                                      {isMultiBen ? ` +${rowBenList.length - 1}` : ''}
                                    </span>
                                  )}
                                </div>
                                <div className="font-semibold text-slate-900">{e.vendorPayeeName}</div>
                                {isMultiBen ? (
                                  <div className="text-[10px] text-slate-600 mt-0.5">
                                    {rowBenList.length} Beneficiary Accounts linked · Click View to inspect all Bank &amp; PAN details
                                  </div>
                                ) : (
                                  <>
                                    {e.payeeDetails?.bankName && (
                                      <div className="text-[10px] text-slate-600 mt-0.5">
                                        {e.payeeDetails.bankName}
                                        {e.payeeDetails.accountNumber ? (
                                          <span className="font-mono font-semibold text-slate-800">
                                            {' '}
                                            · {e.payeeDetails.accountNumber}
                                          </span>
                                        ) : null}
                                        {e.payeeDetails.ifscCode ? (
                                          <span className="font-mono text-indigo-700">
                                            {' '}
                                            ({e.payeeDetails.ifscCode})
                                          </span>
                                        ) : null}
                                      </div>
                                    )}
                                    {(e.payeeDetails?.panNumber || e.payeeDetails?.gstinUin) && (
                                      <div className="text-[10px] font-mono text-slate-500">
                                        {e.payeeDetails.panNumber ? `PAN: ${e.payeeDetails.panNumber}` : ''}
                                        {e.payeeDetails.panNumber && e.payeeDetails.gstinUin ? ' · ' : ''}
                                        {e.payeeDetails.gstinUin ? `GSTIN: ${e.payeeDetails.gstinUin}` : ''}
                                      </div>
                                    )}
                                  </>
                                )}
                                {e.billInvoiceNo && (
                                  <div className="text-[11px] text-slate-500">Bill: {e.billInvoiceNo}</div>
                                )}
                              </>
                            );
                          })()}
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
                                className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded inline-flex items-center gap-0.5"
                                title="Delete Voucher (Arithmetic CAPTCHA Protected)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <CaptchaLockIndicator size="xs" />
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
          <div
            className={`bg-white rounded-xl border border-slate-200 shadow-2xl w-full ${
              mode === 'expenses' && getExpenseBeneficiariesList(viewingRecord).length > 1
                ? 'max-w-5xl'
                : 'max-w-2xl'
            } max-h-[88vh] overflow-hidden flex flex-col`}
          >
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
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {Object.entries(viewingRecord)
                  .filter(
                    ([k, v]) =>
                      v !== '' &&
                      v !== null &&
                      v !== undefined &&
                      ![
                        'id',
                        'ownerUid',
                        'ownerAdminUid',
                        'createdByUid',
                        'organizationId',
                        'projectId',
                        'linkedGrantId',
                        'linkedBudgetId',
                        'costCategoryId',
                        'costCentreId',
                        'payeeAccountId',
                        'payeeDetails',
                        'role',
                      ].includes(k)
                  )
                  .map(([key, val]) => {
                    const prettyKey = key
                      .replace(/([A-Z])/g, ' $1')
                      .replace(/^./, (s) => s.toUpperCase());
                    const isAmount =
                      typeof val === 'number' &&
                      /(amount|allocation|deduction)/i.test(key);
                    const displayVal =
                      key === 'payeeType'
                        ? formatPayeeTypeLabel(String(val))
                        : isAmount
                          ? formatINR(val)
                          : String(val);
                    return (
                      <div key={key} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {prettyKey}
                        </div>
                        <div className="mt-0.5 text-slate-900 font-semibold break-words">
                          {displayVal}
                        </div>
                      </div>
                    );
                  })}
              </div>

              {mode === 'expenses' &&
                viewingRecord.payeeType === 'beneficiary' &&
                (() => {
                  const modalBenList = getExpenseBeneficiariesList(viewingRecord);
                  if (modalBenList.length === 0) return null;
                  return (
                    <div className="pt-3 border-t border-slate-200 space-y-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-emerald-700" />
                        <span>
                          Linked Beneficiary Account Register Details ({modalBenList.length}{' '}
                          {modalBenList.length === 1 ? 'Beneficiary' : 'Beneficiaries'} Fetched)
                        </span>
                      </div>
                      {modalBenList.length === 1 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {[
                            ['Unique ID', modalBenList[0].uniqueId],
                            ['Beneficiary Name', modalBenList[0].name],
                            ['Father / Husband Name', modalBenList[0].fatherHusbandName],
                            ['Mobile No.', modalBenList[0].mobileNo],
                            ['Aadhaar Number', modalBenList[0].aadhaarNo],
                            ['PAN Number', modalBenList[0].panNumber],
                            [
                              'PAN Verification Status',
                              Array.isArray(modalBenList[0].panVerificationStatus)
                                ? modalBenList[0].panVerificationStatus.join(', ')
                                : '',
                            ],
                            ['Bank Name', modalBenList[0].bankName],
                            ['Branch Name', modalBenList[0].branchName],
                            ['Account Number', modalBenList[0].accountNumber],
                            ['IFSC Code', modalBenList[0].ifscCode],
                            ['Organization', modalBenList[0].organizationName],
                            ['Project', modalBenList[0].projectName],
                            ['State', modalBenList[0].stateName],
                            ['District', modalBenList[0].districtName],
                            ['Tehsil', modalBenList[0].tehsilName],
                            ['Block', modalBenList[0].blockName],
                            ['Cluster', modalBenList[0].clusterName],
                            ['Gram Panchayat', modalBenList[0].gramPanchayat],
                            ['Village', modalBenList[0].village],
                            ['Entry Date', modalBenList[0].entryDate],
                            ['Account Remarks', modalBenList[0].remarks],
                          ]
                            .filter(([, v]) => Boolean(v))
                            .map(([label, val]) => (
                              <div
                                key={label as string}
                                className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100"
                              >
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                  {label}
                                </div>
                                <div className="mt-0.5 text-slate-900 font-semibold break-words">
                                  {val}
                                </div>
                              </div>
                            ))}
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-lg border border-emerald-200">
                          <table className="w-full text-left border-collapse text-[11px] whitespace-nowrap">
                            <thead>
                              <tr className="bg-emerald-50 text-slate-700 border-b border-emerald-200">
                                <th className="py-2 px-2.5 font-bold">#</th>
                                <th className="py-2 px-2.5 font-bold">Unique ID</th>
                                <th className="py-2 px-2.5 font-bold">Beneficiary Name</th>
                                <th className="py-2 px-2.5 font-bold">Father / Husband</th>
                                <th className="py-2 px-2.5 font-bold">Mobile No.</th>
                                <th className="py-2 px-2.5 font-bold">Aadhaar No.</th>
                                <th className="py-2 px-2.5 font-bold">PAN No.</th>
                                <th className="py-2 px-2.5 font-bold">PAN Status</th>
                                <th className="py-2 px-2.5 font-bold">Bank Name</th>
                                <th className="py-2 px-2.5 font-bold">Branch</th>
                                <th className="py-2 px-2.5 font-bold">Account Number</th>
                                <th className="py-2 px-2.5 font-bold">IFSC Code</th>
                                <th className="py-2 px-2.5 font-bold">Organization</th>
                                <th className="py-2 px-2.5 font-bold">Project</th>
                                <th className="py-2 px-2.5 font-bold">State</th>
                                <th className="py-2 px-2.5 font-bold">District</th>
                                <th className="py-2 px-2.5 font-bold">Tehsil</th>
                                <th className="py-2 px-2.5 font-bold">Block</th>
                                <th className="py-2 px-2.5 font-bold">Cluster</th>
                                <th className="py-2 px-2.5 font-bold">Gram Panchayat</th>
                                <th className="py-2 px-2.5 font-bold">Village</th>
                                <th className="py-2 px-2.5 font-bold">Entry Date</th>
                                <th className="py-2 px-2.5 font-bold">Remarks</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {modalBenList.map((b, idx) => (
                                <tr key={b.accountId || b.uniqueId || idx} className="hover:bg-slate-50">
                                  <td className="py-1.5 px-2.5 font-mono text-slate-500">{idx + 1}</td>
                                  <td className="py-1.5 px-2.5 font-mono font-bold text-blue-700">
                                    {b.uniqueId || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-semibold text-slate-900">
                                    {b.name || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.fatherHusbandName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono text-slate-700">
                                    {b.mobileNo || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono text-slate-700">
                                    {b.aadhaarNo || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono font-semibold text-slate-800">
                                    {b.panNumber || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {Array.isArray(b.panVerificationStatus) &&
                                    b.panVerificationStatus.length > 0
                                      ? b.panVerificationStatus.join(', ')
                                      : '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-medium text-slate-900">
                                    {b.bankName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.branchName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono font-semibold text-slate-900">
                                    {b.accountNumber || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono text-indigo-700">
                                    {b.ifscCode || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.organizationName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.projectName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.stateName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.districtName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.tehsilName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.blockName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.clusterName || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.gramPanchayat || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.village || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.entryDate || '—'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    {b.remarks || '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })()}

              {mode === 'expenses' &&
                viewingRecord.payeeType === 'vendor' &&
                viewingRecord.payeeDetails &&
                typeof viewingRecord.payeeDetails === 'object' &&
                Object.keys(viewingRecord.payeeDetails).length > 0 && (
                  <div className="pt-3 border-t border-slate-200">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 mb-2.5 flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5 text-indigo-700" />
                      <span>Linked Vendor Account Details (Fetched · Attachments Excluded)</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {Object.entries(viewingRecord.payeeDetails as Record<string, any>)
                        .filter(
                          ([k, v]) =>
                            k !== 'beneficiaryId' &&
                            k !== 'bankProofAttachment' &&
                            k !== 'beneficiaries' &&
                            k !== 'selectedCount' &&
                            v !== '' &&
                            v !== null &&
                            v !== undefined &&
                            (!Array.isArray(v) || v.length > 0)
                        )
                        .map(([key, val]) => {
                          const prettyKey = key
                            .replace(/([A-Z])/g, ' $1')
                            .replace(/^./, (s) => s.toUpperCase());
                          const formattedVal = Array.isArray(val) ? val.join(', ') : String(val);
                          return (
                            <div
                              key={key}
                              className="p-2.5 rounded-lg bg-indigo-50/40 border border-indigo-100"
                            >
                              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                {prettyKey}
                              </div>
                              <div className="mt-0.5 text-slate-900 font-semibold break-words">
                                {formattedVal}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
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
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(deleteTarget)}
        title={
          mode === 'grants'
            ? 'Confirm Grant Receipt Deletion'
            : mode === 'budgets'
              ? 'Confirm Budget Master Deletion'
              : 'Confirm Expense Voucher Deletion'
        }
        itemLabel={deleteTarget?.label || ''}
        itemSublabel={deleteTarget?.sublabel}
        warningMessage={deleteTarget?.warningMessage}
        confirmButtonLabel="Delete Permanently"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
