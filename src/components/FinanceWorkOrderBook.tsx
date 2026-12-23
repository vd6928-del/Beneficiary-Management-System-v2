/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  Edit2,
  FileSpreadsheet,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import {
  OFFICE_LEVEL_TYPES,
  type CostAllocationSelection,
  type CostCategoryRecord,
  type CostCentreRecord,
  type FinanceVendorAccountRecord,
  type FinanceWorkOrderRecord,
  type InventoryGodownRecord,
  type OrderGstRate,
  type WorkOrderLineItem,
  type WorkOrderStatus,
  type WorkOrderUnit,
} from '../types';
import { generateId } from '../utils';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  ALL_PROJECTS_SCOPE_ID,
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from './FormFieldControls';
import CostAllocationFields, { EMPTY_COST_ALLOCATION } from './CostAllocationFields';
import ArithmeticCaptchaDeleteModal from './ArithmeticCaptchaDeleteModal';
import { exportInventoryToExcel, formatCurrencyINR } from '../lib/inventoryLedger';

interface FinanceWorkOrderBookProps {
  records: FinanceWorkOrderRecord[];
  vendors: FinanceVendorAccountRecord[];
  godowns: InventoryGodownRecord[];
  costCategories: CostCategoryRecord[];
  costCentres: CostCentreRecord[];
  onAdd: (record: FinanceWorkOrderRecord) => void | Promise<void>;
  onUpdate: (record: FinanceWorkOrderRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

const WO_UNITS: WorkOrderUnit[] = [
  'Cum',
  'Sqm',
  'Rmt',
  'Nos',
  'Mandays',
  'LS',
  'Hour',
  'Day',
  'Other',
];

const GST_RATES: OrderGstRate[] = [0, 5, 12, 18, 28];

const WO_STATUSES: WorkOrderStatus[] = [
  'Draft',
  'Issued',
  'In Progress',
  'Partially Billed',
  'Completed',
  'Cancelled',
];

function deriveFinancialYear(dateStr: string): string {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const y = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isFinite(y) || !Number.isFinite(month) || month < 1 || month > 12) return '';
  const fyStart = month >= 4 ? y : y - 1;
  return `${fyStart}-${String(fyStart + 1).slice(-2)}`;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function createEmptyWorkLine(srNo: number): WorkOrderLineItem {
  return {
    id: generateId(),
    srNo,
    description: '',
    unit: 'Nos',
    quantity: 1,
    rate: 0,
    baseAmount: 0,
    gstPct: 0,
    gstAmount: 0,
    totalLineAmount: 0,
  };
}

function recalculateWorkLine(item: WorkOrderLineItem, srNo: number): WorkOrderLineItem {
  const qty = Math.max(0, Number(item.quantity) || 0);
  const rate = Math.max(0, Number(item.rate) || 0);
  const gstPct = GST_RATES.includes(item.gstPct) ? item.gstPct : 0;
  const baseAmount = round2(qty * rate);
  const gstAmount = round2((baseAmount * gstPct) / 100);
  const totalLineAmount = round2(baseAmount + gstAmount);
  return {
    ...item,
    srNo,
    baseAmount,
    gstPct,
    gstAmount,
    totalLineAmount,
  };
}

function woStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Issued':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'In Progress':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'Partially Billed':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function computeNextWorkOrderPreview(
  records: FinanceWorkOrderRecord[],
  fy: string
): string {
  if (!fy) return 'WO/YYYY-YY/0001';
  const escaped = fy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^WO/${escaped}/(\\d+)$`, 'i');
  let maxSeq = 0;
  for (const r of records) {
    const match = String(r.workOrderNo || '').trim().match(regex);
    if (match) {
      const seq = Number(match[1]);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `WO/${fy}/${String(maxSeq + 1).padStart(4, '0')}`;
}

function formatWoLocationLabel(rec: {
  locationScopeType?: string;
  officeLevelType?: string;
  officeName?: string;
  village?: string;
  villageName?: string;
}): string {
  if (rec.locationScopeType === 'Office Level') {
    const lvl = rec.officeLevelType || 'Office Level';
    return rec.officeName ? `${lvl}: ${rec.officeName}` : lvl;
  }
  const v = rec.village || rec.villageName || '';
  return v ? `Village: ${v}` : 'Project Village';
}

function formatGodownScopeTag(g: InventoryGodownRecord): string {
  if (g.locationScopeType === 'Office Level') {
    return [g.officeLevelType, g.officeName].filter(Boolean).join(': ');
  }
  return g.villageName || g.village || g.blockName || '';
}

export default function FinanceWorkOrderBook({
  records,
  vendors,
  godowns,
  costCategories,
  costCentres,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: FinanceWorkOrderBookProps) {
  const { permissions, profile } = useAuth();
  const {
    activeOrganization,
    activeProject,
    organizations,
    projects,
  } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canEdit =
    Boolean(permissions?.canCreateRecords) &&
    (profile?.role === 'admin' || profile?.accessMode !== 'view_only');
  const canDelete =
    Boolean(permissions?.canDeleteRecords) &&
    (profile?.role === 'admin' || profile?.accessMode !== 'view_only');

  const todayYmd = () => new Date().toISOString().slice(0, 10);

  // Form State
  const [editingRecord, setEditingRecord] = useState<FinanceWorkOrderRecord | null>(null);
  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [workOrderDate, setWorkOrderDate] = useState<string>(todayYmd);
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);
  const [vendorId, setVendorId] = useState<string>('');
  const [workTitle, setWorkTitle] = useState<string>('');
  const [siteReference, setSiteReference] = useState<string>('');
  const [workStartDate, setWorkStartDate] = useState<string>(todayYmd);
  const [expectedCompletionDate, setExpectedCompletionDate] = useState<string>('');
  const [linkedGodownId, setLinkedGodownId] = useState<string>('');
  const [orderStatus, setOrderStatus] = useState<WorkOrderStatus>('Draft');
  const [lineItems, setLineItems] = useState<WorkOrderLineItem[]>([
    createEmptyWorkLine(1),
  ]);
  const [retentionPct, setRetentionPct] = useState<string>('0');
  const [tdsPct, setTdsPct] = useState<string>('0');
  const [billedPaidAmount, setBilledPaidAmount] = useState<string>('0');
  const [remarks, setRemarks] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  // Register Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [fyFilter, setFyFilter] = useState('ALL');
  const [locationScopeFilter, setLocationScopeFilter] = useState('ALL');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [costCategoryFilter, setCostCategoryFilter] = useState('ALL');
  const [costCentreFilter, setCostCentreFilter] = useState('ALL');
  const [vendorFilter, setVendorFilter] = useState('ALL');
  const [godownFilter, setGodownFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Protected Action Modals (Arithmetic CAPTCHA for Delete & Cancel, Print Preview)
  const [captchaAction, setCaptchaAction] = useState<
    | { kind: 'delete'; record: FinanceWorkOrderRecord }
    | { kind: 'cancel'; record: FinanceWorkOrderRecord; pendingUpdatePayload?: FinanceWorkOrderRecord }
    | null
  >(null);
  const [printPreviewRecord, setPrintPreviewRecord] =
    useState<FinanceWorkOrderRecord | null>(null);

  useEffect(() => {
    if (!editingRecord) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingRecord, resolveGeoSelection]);

  const derivedFinancialYear = useMemo(
    () => deriveFinancialYear(workOrderDate),
    [workOrderDate]
  );

  const displayWorkOrderNo = useMemo(() => {
    if (editingRecord) return editingRecord.workOrderNo;
    return computeNextWorkOrderPreview(records, derivedFinancialYear);
  }, [editingRecord, records, derivedFinancialYear]);

  const selectableVendors = useMemo(() => {
    const orgId = String(geo.organizationId || '').trim();
    const projId = String(geo.projectId || '').trim();
    return vendors
      .filter((v) => {
        const isCurrent = Boolean(vendorId && v.id === vendorId);
        if (!isCurrent && v.status !== 'Active') return false;
        if (!isCurrent && orgId && v.organizationId && v.organizationId !== orgId) {
          return false;
        }
        if (
          !isCurrent &&
          projId &&
          v.projectId &&
          v.projectId !== ALL_PROJECTS_SCOPE_ID &&
          v.projectId !== projId
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) =>
        (a.tradeName || a.legalName).localeCompare(b.tradeName || b.legalName)
      );
  }, [vendors, vendorId, geo.organizationId, geo.projectId]);

  const selectedVendor = useMemo(
    () => vendors.find((v) => v.id === vendorId) || null,
    [vendors, vendorId]
  );

  const { matchingGodowns, otherOrgGodowns } = useMemo(() => {
    const orgId = String(geo.organizationId || '').trim();
    const projId = String(geo.projectId || '').trim();
    const isOffice = geo.locationScopeType === 'Office Level';

    const activeOrgGodowns = godowns
      .filter((g) => {
        const isCurrent = Boolean(linkedGodownId && g.id === linkedGodownId);
        if (!isCurrent && g.status === 'Inactive') return false;
        if (!isCurrent && orgId && g.organizationId && g.organizationId !== orgId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const matchesScope = (g: InventoryGodownRecord) => {
      if (isOffice) {
        if (g.locationScopeType !== 'Office Level') return false;
        if (geo.officeId) return g.officeId === geo.officeId;
        if (geo.officeLevelType) return g.officeLevelType === geo.officeLevelType;
        return true;
      }
      if (g.locationScopeType === 'Office Level') return false;
      if (
        projId &&
        projId !== ALL_PROJECTS_SCOPE_ID &&
        g.projectId &&
        g.projectId !== ALL_PROJECTS_SCOPE_ID &&
        g.projectId !== projId
      ) {
        return false;
      }
      if (geo.villageName && (g.villageName || g.village)) {
        return (g.villageName || g.village) === geo.villageName;
      }
      return true;
    };

    const matching = activeOrgGodowns.filter(matchesScope);
    const matchingSet = new Set(matching.map((g) => g.id));
    const others = activeOrgGodowns.filter((g) => !matchingSet.has(g.id));
    return { matchingGodowns: matching, otherOrgGodowns: others };
  }, [
    godowns,
    linkedGodownId,
    geo.organizationId,
    geo.projectId,
    geo.locationScopeType,
    geo.officeLevelType,
    geo.officeId,
    geo.villageName,
  ]);

  const handleGeoChange = (nextGeo: ProjectGeoSelection) => {
    setGeo(nextGeo);
    const orgId = String(nextGeo.organizationId || '').trim();
    const projId = String(nextGeo.projectId || '').trim();
    const isOffice = nextGeo.locationScopeType === 'Office Level';
    const candidates = godowns.filter((g) => {
      if (g.status === 'Inactive') return false;
      if (orgId && g.organizationId && g.organizationId !== orgId) return false;
      if (isOffice) {
        if (g.locationScopeType !== 'Office Level') return false;
        if (nextGeo.officeId) return g.officeId === nextGeo.officeId;
        if (nextGeo.officeLevelType) return g.officeLevelType === nextGeo.officeLevelType;
        return false;
      }
      if (g.locationScopeType === 'Office Level') return false;
      if (
        projId &&
        projId !== ALL_PROJECTS_SCOPE_ID &&
        g.projectId &&
        g.projectId !== ALL_PROJECTS_SCOPE_ID &&
        g.projectId !== projId
      ) {
        return false;
      }
      if (nextGeo.villageName) {
        return (g.villageName || g.village) === nextGeo.villageName;
      }
      return false;
    });

    if (candidates.length > 0) {
      if (!candidates.some((c) => c.id === linkedGodownId)) {
        setLinkedGodownId(candidates[0].id);
      }
    } else if (
      (isOffice && nextGeo.officeId !== geo.officeId) ||
      nextGeo.locationScopeType !== geo.locationScopeType
    ) {
      setLinkedGodownId('');
    }
  };

  const selectedGodown = useMemo(
    () => godowns.find((g) => g.id === linkedGodownId) || null,
    [godowns, linkedGodownId]
  );

  // Live Summary Calculations
  const summary = useMemo(() => {
    const subTotalBaseAmount = round2(
      lineItems.reduce((s, l) => s + (Number(l.baseAmount) || 0), 0)
    );
    const totalGstAmount = round2(
      lineItems.reduce((s, l) => s + (Number(l.gstAmount) || 0), 0)
    );
    const grossWorkOrderValue = round2(subTotalBaseAmount + totalGstAmount);
    const retRate = Math.max(0, Math.min(100, Number(retentionPct) || 0));
    const retentionAmount = round2((grossWorkOrderValue * retRate) / 100);
    const tdsRate = Math.max(0, Math.min(100, Number(tdsPct) || 0));
    const tdsAmount = round2((subTotalBaseAmount * tdsRate) / 100);
    const netPayableCeiling = round2(
      Math.max(0, grossWorkOrderValue - retentionAmount - tdsAmount)
    );
    const billed = round2(Math.max(0, Number(billedPaidAmount) || 0));
    const remainingBalance = round2(netPayableCeiling - billed);
    return {
      subTotalBaseAmount,
      totalGstAmount,
      grossWorkOrderValue,
      retentionPct: retRate,
      retentionAmount,
      tdsPct: tdsRate,
      tdsAmount,
      netPayableCeiling,
      billedPaidAmount: billed,
      remainingBalance,
    };
  }, [lineItems, retentionPct, tdsPct, billedPaidAmount]);

  const resetForm = () => {
    setEditingRecord(null);
    setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    setWorkOrderDate(todayYmd());
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setVendorId('');
    setWorkTitle('');
    setSiteReference('');
    setWorkStartDate(todayYmd());
    setExpectedCompletionDate('');
    setLinkedGodownId('');
    setOrderStatus('Draft');
    setLineItems([createEmptyWorkLine(1)]);
    setRetentionPct('0');
    setTdsPct('0');
    setBilledPaidAmount('0');
    setRemarks('');
    setFormError(null);
  };

  const handleLoadForEdit = (rec: FinanceWorkOrderRecord) => {
    setEditingRecord(rec);
    setGeo(
      resolveGeoSelection({
        organizationId: rec.organizationId || '',
        organizationName: rec.organizationName || '',
        projectId: rec.projectId || '',
        projectName: rec.projectName || '',
        locationScopeType:
          rec.locationScopeType === 'Office Level' ? 'Office Level' : 'Project Village',
        officeLevelType: rec.officeLevelType || '',
        officeId: rec.officeId || '',
        officeName: rec.officeName || '',
        officeAddress: rec.officeAddress || '',
        stateName: rec.stateName || '',
        districtName: rec.districtName || '',
        tehsilName: rec.tehsilName || '',
        blockName: rec.blockName || '',
        clusterName: rec.clusterName || '',
        gramPanchayat: rec.gramPanchayat || '',
        villageName: rec.villageName || rec.village || '',
      })
    );
    setWorkOrderDate(rec.workOrderDate || todayYmd());
    setCostAllocation({
      costCategoryId: rec.costCategoryId || '',
      costCategoryName: rec.costCategoryName || '',
      costCentreId: rec.costCentreId || '',
      costCentreName: rec.costCentreName || '',
    });
    setVendorId(rec.vendorId || '');
    setWorkTitle(rec.workTitle || '');
    setSiteReference(rec.siteReference || '');
    setWorkStartDate(rec.workStartDate || '');
    setExpectedCompletionDate(rec.expectedCompletionDate || '');
    setLinkedGodownId(rec.linkedGodownId || '');
    setOrderStatus(rec.orderStatus || 'Draft');
    const items =
      Array.isArray(rec.lineItems) && rec.lineItems.length > 0
        ? rec.lineItems.map((l, idx) => recalculateWorkLine(l, idx + 1))
        : [createEmptyWorkLine(1)];
    setLineItems(items);
    setRetentionPct(String(rec.retentionPct ?? 0));
    setTdsPct(String(rec.tdsPct ?? 0));
    setBilledPaidAmount(String(rec.billedPaidAmount ?? 0));
    setRemarks(rec.remarks || '');
    setFormError(null);
    setSuccessNote(null);
    if (hideEntryForm && onShowEntryForm) {
      onShowEntryForm();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLineChange = (
    idx: number,
    patch: Partial<WorkOrderLineItem>
  ) => {
    setLineItems((prev) =>
      prev.map((row, i) =>
        i === idx ? recalculateWorkLine({ ...row, ...patch }, i + 1) : row
      )
    );
  };

  const handleAddLine = () => {
    setLineItems((prev) => [...prev, createEmptyWorkLine(prev.length + 1)]);
  };

  const handleRemoveLine = (idx: number) => {
    setLineItems((prev) => {
      if (prev.length <= 1) return prev;
      return prev
        .filter((_, i) => i !== idx)
        .map((row, i) => recalculateWorkLine(row, i + 1));
    });
  };

  const buildPayloadFromForm = (): FinanceWorkOrderRecord => {
    const resolvedOrgName =
      geo.organizationName ||
      organizations.find((o) => o.id === geo.organizationId)?.name ||
      '';
    const resolvedProjName =
      geo.projectName ||
      projects.find((p) => p.id === geo.projectId)?.name ||
      '';
    const vName =
      selectedVendor?.tradeName ||
      selectedVendor?.legalName ||
      editingRecord?.vendorName ||
      '';
    const isOffice = geo.locationScopeType === 'Office Level';
    return {
      id: editingRecord?.id || generateId(),
      organizationId: geo.organizationId,
      organizationName: resolvedOrgName,
      projectId: geo.projectId,
      projectName: resolvedProjName,
      locationScopeType: isOffice ? 'Office Level' : 'Project Village',
      officeLevelType: isOffice ? geo.officeLevelType || '' : '',
      officeId: isOffice ? geo.officeId || '' : '',
      officeName: isOffice ? geo.officeName || '' : '',
      officeAddress: isOffice ? geo.officeAddress || '' : '',
      stateName: geo.stateName,
      districtName: geo.districtName,
      tehsilName: geo.tehsilName,
      blockName: geo.blockName,
      clusterName: isOffice ? '' : geo.clusterName,
      gramPanchayat: isOffice ? '' : geo.gramPanchayat,
      villageName: isOffice ? '' : geo.villageName,
      village: isOffice ? '' : geo.villageName,
      entryDate: workOrderDate,
      month: workOrderDate.slice(0, 7),
      workOrderNo: editingRecord?.workOrderNo || displayWorkOrderNo,
      workOrderDate,
      financialYear: derivedFinancialYear,
      costCategoryId: costAllocation.costCategoryId,
      costCategoryName: costAllocation.costCategoryName,
      costCentreId: costAllocation.costCentreId,
      costCentreName: costAllocation.costCentreName,
      vendorId,
      vendorName: vName,
      vendorGstin: selectedVendor?.gstinUin || editingRecord?.vendorGstin || '',
      vendorPan: selectedVendor?.panNumber || editingRecord?.vendorPan || '',
      vendorMobile: selectedVendor?.mobileNo || editingRecord?.vendorMobile || '',
      workTitle: workTitle.trim(),
      siteReference: siteReference.trim(),
      workStartDate,
      expectedCompletionDate,
      linkedGodownId: linkedGodownId || '',
      linkedGodownName: selectedGodown?.name || '',
      orderStatus,
      lineItems: lineItems.map((l, idx) => recalculateWorkLine(l, idx + 1)),
      subTotalBaseAmount: summary.subTotalBaseAmount,
      totalGstAmount: summary.totalGstAmount,
      grossWorkOrderValue: summary.grossWorkOrderValue,
      retentionPct: summary.retentionPct,
      retentionAmount: summary.retentionAmount,
      tdsPct: summary.tdsPct,
      tdsAmount: summary.tdsAmount,
      netPayableCeiling: summary.netPayableCeiling,
      billedPaidAmount: summary.billedPaidAmount,
      remainingBalance: round2(Math.max(0, summary.remainingBalance)),
      remarks: remarks.trim(),
      createdAt: editingRecord?.createdAt || new Date().toISOString(),
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNote(null);

    if (!geo.organizationId) {
      setFormError('Organization is compulsory.');
      return;
    }
    if (!geo.projectId || geo.projectId === ALL_PROJECTS_SCOPE_ID) {
      setFormError('Project Name is compulsory.');
      return;
    }
    if (geo.locationScopeType === 'Office Level') {
      if (!geo.officeLevelType || !geo.officeId) {
        setFormError(
          'Office Level Type and Office Name are compulsory when Office Level scope is selected.'
        );
        return;
      }
    } else if (
      !geo.stateName ||
      !geo.districtName ||
      !geo.blockName ||
      !geo.gramPanchayat ||
      !geo.villageName
    ) {
      setFormError(
        'Complete Geographic Hierarchy (State, District, Block, Gram Panchayat, Village) is compulsory.'
      );
      return;
    }
    if (!costAllocation.costCategoryId || !costAllocation.costCentreId) {
      setFormError('Both Cost Category and Cost Centre are compulsory.');
      return;
    }
    if (!workOrderDate || !derivedFinancialYear) {
      setFormError('Please enter a valid Work Order Date.');
      return;
    }
    if (!vendorId) {
      setFormError('Please select a Contractor / Vendor.');
      return;
    }
    if (!workTitle.trim()) {
      setFormError('Work Title is required.');
      return;
    }
    if (expectedCompletionDate && workStartDate && expectedCompletionDate < workStartDate) {
      setFormError('Expected Completion Date must be on or after Work Start Date.');
      return;
    }
    if (expectedCompletionDate && expectedCompletionDate < workOrderDate) {
      setFormError('Expected Completion Date cannot be before Work Order Date.');
      return;
    }
    if (lineItems.length === 0) {
      setFormError('Add at least one Work Line Item.');
      return;
    }
    for (let i = 0; i < lineItems.length; i++) {
      const l = lineItems[i];
      if (!l.description.trim()) {
        setFormError(`Line #${i + 1}: Activity / Item Description is required.`);
        return;
      }
      if ((Number(l.quantity) || 0) <= 0) {
        setFormError(`Line #${i + 1}: Quantity must be greater than zero.`);
        return;
      }
    }
    if (summary.billedPaidAmount > summary.netPayableCeiling + 0.01) {
      setFormError('Billed / Paid Amount to Date cannot exceed Net Payable Ceiling.');
      return;
    }

    const payload = buildPayloadFromForm();

    // Protect transitions to Cancelled via Arithmetic CAPTCHA confirmation modal
    if (
      orderStatus === 'Cancelled' &&
      (!editingRecord || editingRecord.orderStatus !== 'Cancelled')
    ) {
      setCaptchaAction({
        kind: 'cancel',
        record: editingRecord || payload,
        pendingUpdatePayload: payload,
      });
      return;
    }

    setSubmitting(true);
    try {
      if (editingRecord) {
        await onUpdate(payload);
        setSuccessNote(`Work Order ${payload.workOrderNo} updated successfully.`);
      } else {
        await onAdd(payload);
        setSuccessNote(`Work Order created successfully for FY ${payload.financialYear}.`);
      }
      resetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Work Order.');
    } finally {
      setSubmitting(false);
    }
  };

  // Register Options
  const filterOptions = useMemo(() => {
    const fys = Array.from(new Set(records.map((r) => r.financialYear).filter(Boolean))).sort().reverse();
    const projs = Array.from(
      new Map(
        records
          .filter((r) => r.projectId)
          .map((r) => [r.projectId!, r.projectName || r.projectId!])
      ).entries()
    ).sort((a, b) => a[1].localeCompare(b[1]));
    const cats = Array.from(
      new Map(
        records
          .filter((r) => r.costCategoryId)
          .map((r) => [r.costCategoryId, r.costCategoryName || r.costCategoryId])
      ).entries()
    ).sort((a, b) => a[1].localeCompare(b[1]));
    const centres = Array.from(
      new Map(
        records
          .filter(
            (r) =>
              r.costCentreId &&
              (costCategoryFilter === 'ALL' || r.costCategoryId === costCategoryFilter)
          )
          .map((r) => [r.costCentreId, r.costCentreName || r.costCentreId])
      ).entries()
    ).sort((a, b) => a[1].localeCompare(b[1]));
    const vnds = Array.from(
      new Map(
        records
          .filter((r) => r.vendorId)
          .map((r) => [r.vendorId, r.vendorName || r.vendorId])
      ).entries()
    ).sort((a, b) => a[1].localeCompare(b[1]));
    const gds = Array.from(
      new Map(
        records
          .filter((r) => r.linkedGodownId)
          .map((r) => [r.linkedGodownId!, r.linkedGodownName || r.linkedGodownId!])
      ).entries()
    ).sort((a, b) => a[1].localeCompare(b[1]));
    return { fys, projs, cats, centres, vnds, gds };
  }, [records, costCategoryFilter]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (fyFilter !== 'ALL' && r.financialYear !== fyFilter) return false;
      if (locationScopeFilter !== 'ALL') {
        const isOffice = r.locationScopeType === 'Office Level';
        if (locationScopeFilter === 'Project Village' && isOffice) return false;
        if (locationScopeFilter === 'Office Level' && !isOffice) return false;
        if (
          locationScopeFilter !== 'Project Village' &&
          locationScopeFilter !== 'Office Level' &&
          (!isOffice || r.officeLevelType !== locationScopeFilter)
        ) {
          return false;
        }
      }
      if (projectFilter !== 'ALL' && r.projectId !== projectFilter) return false;
      if (costCategoryFilter !== 'ALL' && r.costCategoryId !== costCategoryFilter) return false;
      if (costCentreFilter !== 'ALL' && r.costCentreId !== costCentreFilter) return false;
      if (vendorFilter !== 'ALL' && r.vendorId !== vendorFilter) return false;
      if (godownFilter !== 'ALL' && r.linkedGodownId !== godownFilter) return false;
      if (statusFilter !== 'ALL' && r.orderStatus !== statusFilter) return false;
      if (q) {
        const hay = [
          r.workOrderNo,
          r.workTitle,
          r.vendorName,
          r.vendorGstin,
          r.vendorPan,
          r.siteReference,
          r.village,
          r.officeLevelType,
          r.officeName,
          r.officeAddress,
          r.costCategoryName,
          r.costCentreName,
          r.linkedGodownName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    records,
    searchQuery,
    fyFilter,
    locationScopeFilter,
    projectFilter,
    costCategoryFilter,
    costCentreFilter,
    vendorFilter,
    godownFilter,
    statusFilter,
  ]);

  const registerTotals = useMemo(() => {
    return filteredRecords.reduce(
      (acc, r) => {
        acc.gross += Number(r.grossWorkOrderValue) || 0;
        acc.net += Number(r.netPayableCeiling) || 0;
        acc.billed += Number(r.billedPaidAmount) || 0;
        acc.balance += Number(r.remainingBalance) || 0;
        return acc;
      },
      { gross: 0, net: 0, billed: 0, balance: 0 }
    );
  }, [filteredRecords]);

  const buildExportRows = () =>
    filteredRecords.map((r) => ({
      'Work Order No.': r.workOrderNo,
      'WO Date': r.workOrderDate,
      'Financial Year': r.financialYear,
      'Order Status': r.orderStatus,
      Organization: r.organizationName || '',
      Project: r.projectName || '',
      'Location Scope': formatWoLocationLabel(r),
      'Office Level Type': r.officeLevelType || '',
      'Office Name': r.officeName || '',
      'Office Address': r.officeAddress || '',
      State: r.stateName || '',
      District: r.districtName || '',
      Tehsil: r.tehsilName || '',
      Block: r.blockName || '',
      'Gram Panchayat': r.gramPanchayat || '',
      Village: r.village || r.villageName || '',
      'Cost Category': r.costCategoryName,
      'Cost Centre': r.costCentreName,
      'Contractor / Vendor': r.vendorName,
      'Vendor GSTIN': r.vendorGstin || '',
      'Vendor PAN': r.vendorPan || '',
      'Vendor Mobile': r.vendorMobile || '',
      'Work Title': r.workTitle,
      'Site Reference': r.siteReference || '',
      'Start Date': r.workStartDate || '',
      'Expected Completion': r.expectedCompletionDate || '',
      'Linked Godown': r.linkedGodownName || '',
      'Sub-Total Base (₹)': r.subTotalBaseAmount,
      'Total GST (₹)': r.totalGstAmount,
      'Gross WO Value (₹)': r.grossWorkOrderValue,
      'Retention %': r.retentionPct,
      'Retention Amount (₹)': r.retentionAmount,
      'TDS %': r.tdsPct,
      'TDS Amount (₹)': r.tdsAmount,
      'Net Payable Ceiling (₹)': r.netPayableCeiling,
      'Billed / Paid (₹)': r.billedPaidAmount,
      'Remaining Balance (₹)': r.remainingBalance,
      Remarks: r.remarks || '',
    }));

  const handleExportExcel = () => {
    const lineRows = filteredRecords.flatMap((r) =>
      (r.lineItems || []).map((l) => ({
        'Work Order No.': r.workOrderNo,
        'WO Date': r.workOrderDate,
        'Contractor / Vendor': r.vendorName,
        'Sr. No.': l.srNo,
        'Activity / Description': l.description,
        Unit: l.unit,
        Quantity: l.quantity,
        'Rate (₹)': l.rate,
        'Base Amount (₹)': l.baseAmount,
        'GST %': l.gstPct,
        'GST Amount (₹)': l.gstAmount,
        'Total Line Amount (₹)': l.totalLineAmount,
      }))
    );
    exportInventoryToExcel(
      [
        { name: 'Work Order Register', rows: buildExportRows() },
        { name: 'Work Order Line Items', rows: lineRows },
      ],
      `Work_Order_Book_${todayYmd()}.xlsx`
    );
  };

  return (
    <div className="space-y-6">
      {!hideEntryForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
        >
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-[#ACC9F8] text-slate-900">
                <ClipboardList className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editingRecord
                    ? `Edit Work Order — ${editingRecord.workOrderNo}`
                    : 'Create Work Order (WO Book)'}
                </h2>
                <p className="text-xs text-slate-500">
                  Integrated with Projects, Geographic Hierarchy, Cost Centres, Vendor Master &amp; Godowns
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-mono font-bold text-indigo-800">
                {displayWorkOrderNo}
              </span>
              {editingRecord && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>New WO</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-5 space-y-5">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}
            {successNote && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{successNote}</span>
              </div>
            )}

            {/* 1. Compulsory Organizations, Projects & Location Scope (Village or Office Level) */}
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Organization, Project &amp; Location Scope (Compulsory)
              </p>
              <ProjectGeoLinkSelector
                value={geo}
                onChange={handleGeoChange}
                enableOfficeScope={true}
                showTehsil
                showBlock
                showCluster
                showGramPanchayat
                showVillage
                requiredFields={{
                  organizationId: true,
                  projectId: true,
                  officeLevelType: true,
                  officeId: true,
                  stateName: true,
                  districtName: true,
                  blockName: true,
                  gramPanchayat: true,
                  villageName: true,
                }}
              />
            </div>

            {/* 2. Work Order Header & Dates */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Work Order Number (Auto)
                </label>
                <input
                  type="text"
                  readOnly
                  value={displayWorkOrderNo}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono font-bold bg-slate-100 text-slate-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Work Order Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={workOrderDate}
                  onChange={(e) => setWorkOrderDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Financial Year (Auto)
                </label>
                <input
                  type="text"
                  readOnly
                  value={derivedFinancialYear || '—'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-semibold bg-slate-100 text-slate-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Order Status <span className="text-red-500">*</span>
                </label>
                <select
                  value={orderStatus}
                  onChange={(e) => setOrderStatus(e.target.value as WorkOrderStatus)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {WO_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Cost Allocation (Compulsory) */}
            <CostAllocationFields
              value={costAllocation}
              onChange={setCostAllocation}
              costCategories={costCategories}
              costCentres={costCentres}
              organizationId={geo.organizationId}
              projectId={geo.projectId}
              officeId={geo.officeId}
              required
            />

            {/* 4. Contractor / Vendor Auto-Fetch & Work Scope */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Contractor / Vendor (Vendor Master) <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={vendorId}
                    onChange={(e) => setVendorId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Select Contractor / Vendor --</option>
                    {selectableVendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.tradeName || v.legalName} ({v.uniqueId})
                        {v.status !== 'Active' ? ` [${v.status}]` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Linked Godown for Material Issues (Optional
                    {geo.locationScopeType === 'Office Level' && geo.officeName
                      ? ` · ${geo.officeName}`
                      : ''}
                    )
                  </label>
                  <select
                    value={linkedGodownId}
                    onChange={(e) => setLinkedGodownId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- No Linked Godown (Optional) --</option>
                    {matchingGodowns.length > 0 && (
                      <optgroup
                        label={
                          geo.locationScopeType === 'Office Level'
                            ? `Matching Office Godowns (${geo.officeName || geo.officeLevelType || 'Office'})`
                            : 'Matching Project / Village Godowns'
                        }
                      >
                        {matchingGodowns.map((g) => {
                          const tag = formatGodownScopeTag(g);
                          return (
                            <option key={g.id} value={g.id}>
                              {g.code ? `${g.code} — ${g.name}` : g.name}
                              {tag ? ` [${tag}]` : ''}
                            </option>
                          );
                        })}
                      </optgroup>
                    )}
                    {otherOrgGodowns.length > 0 && (
                      <optgroup label="Other Organization Godowns">
                        {otherOrgGodowns.map((g) => {
                          const tag = formatGodownScopeTag(g);
                          return (
                            <option key={g.id} value={g.id}>
                              {g.code ? `${g.code} — ${g.name}` : g.name}
                              {tag ? ` [${tag}]` : ''}
                            </option>
                          );
                        })}
                      </optgroup>
                    )}
                  </select>
                </div>
              </div>

              {/* Read-Only Vendor Snapshot */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Vendor Name (Auto-Fetched)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={
                      selectedVendor
                        ? selectedVendor.tradeName || selectedVendor.legalName
                        : editingRecord?.vendorName || ''
                    }
                    placeholder="Select vendor..."
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white text-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    GSTIN (Auto-Fetched)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={selectedVendor?.gstinUin || editingRecord?.vendorGstin || ''}
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono bg-white text-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    PAN (Auto-Fetched)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={selectedVendor?.panNumber || editingRecord?.vendorPan || ''}
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono bg-white text-slate-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Mobile Number (Auto-Fetched)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={selectedVendor?.mobileNo || editingRecord?.vendorMobile || ''}
                    placeholder="—"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono bg-white text-slate-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-1">
                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Work Title <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={workTitle}
                    onChange={(e) => setWorkTitle(e.target.value)}
                    placeholder="e.g., Construction of Check Dam & Gabion Wall"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Site / Structure Reference
                  </label>
                  <input
                    type="text"
                    value={siteReference}
                    onChange={(e) => setSiteReference(e.target.value)}
                    placeholder="Survey/Khasra/Structure ID"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Work Start Date
                    </label>
                    <input
                      type="date"
                      value={workStartDate}
                      onChange={(e) => setWorkStartDate(e.target.value)}
                      className="w-full px-2 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Completion Date
                    </label>
                    <input
                      type="date"
                      min={workStartDate || workOrderDate}
                      value={expectedCompletionDate}
                      onChange={(e) => setExpectedCompletionDate(e.target.value)}
                      className="w-full px-2 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 5. Repeatable Work Line Items */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Work Line Items ({lineItems.length})
                </p>
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="px-3 py-1.5 rounded-lg bg-[#ACC9F8] hover:brightness-95 text-slate-900 text-xs font-bold inline-flex items-center gap-1 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Work Item Row</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <tr>
                      <th className="px-2.5 py-2.5 w-12">Sr.</th>
                      <th className="px-2.5 py-2.5 min-w-[220px]">Activity / Item Description *</th>
                      <th className="px-2.5 py-2.5 w-28">Unit</th>
                      <th className="px-2.5 py-2.5 w-24 text-right">Qty *</th>
                      <th className="px-2.5 py-2.5 w-28 text-right">Rate (₹)</th>
                      <th className="px-2.5 py-2.5 w-28 text-right">Base Amount</th>
                      <th className="px-2.5 py-2.5 w-24">GST %</th>
                      <th className="px-2.5 py-2.5 w-24 text-right">GST Amt</th>
                      <th className="px-2.5 py-2.5 w-32 text-right">Total Line (₹)</th>
                      <th className="px-2.5 py-2.5 w-12 text-center">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lineItems.map((line, idx) => (
                      <tr key={line.id} className="hover:bg-slate-50/70">
                        <td className="px-2.5 py-2 font-semibold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            required
                            value={line.description}
                            onChange={(e) =>
                              handleLineChange(idx, { description: e.target.value })
                            }
                            placeholder="Activity or BOQ item description..."
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={line.unit}
                            onChange={(e) =>
                              handleLineChange(idx, {
                                unit: e.target.value as WorkOrderUnit,
                              })
                            }
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            {WO_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            step="any"
                            min="0.0001"
                            required
                            value={line.quantity}
                            onChange={(e) =>
                              handleLineChange(idx, {
                                quantity: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-right bg-white"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={line.rate}
                            onChange={(e) =>
                              handleLineChange(idx, {
                                rate: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-right bg-white"
                          />
                        </td>
                        <td className="px-2.5 py-2 text-right font-semibold text-slate-700">
                          {formatCurrencyINR(line.baseAmount)}
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={line.gstPct}
                            onChange={(e) =>
                              handleLineChange(idx, {
                                gstPct: Number(e.target.value) as OrderGstRate,
                              })
                            }
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            {GST_RATES.map((g) => (
                              <option key={g} value={g}>
                                {g}%
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2.5 py-2 text-right text-slate-600">
                          {formatCurrencyINR(line.gstAmount)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-bold text-slate-900">
                          {formatCurrencyINR(line.totalLineAmount)}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            disabled={lineItems.length <= 1}
                            onClick={() => handleRemoveLine(idx)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-30"
                            title="Remove row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 6. Auto-Calculated Summary & Remarks */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Retention % (on Gross)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={retentionPct}
                    onChange={(e) => setRetentionPct(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    TDS % (on Base Amount)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={tdsPct}
                    onChange={(e) => setTdsPct(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Billed / Paid Amount to Date (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={billedPaidAmount}
                    onChange={(e) => setBilledPaidAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Terms / Remarks
                  </label>
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Measurement, payment milestones, or special terms..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Sub-Total Base Amount</span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrencyINR(summary.subTotalBaseAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Total GST Amount</span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrencyINR(summary.totalGstAmount)}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-indigo-200">
                  <span className="font-bold text-slate-800">Gross Work Order Value</span>
                  <span className="font-bold text-slate-900">
                    {formatCurrencyINR(summary.grossWorkOrderValue)}
                  </span>
                </div>
                <div className="flex justify-between text-amber-800">
                  <span>Retention ({summary.retentionPct}%)</span>
                  <span>- {formatCurrencyINR(summary.retentionAmount)}</span>
                </div>
                <div className="flex justify-between text-amber-800">
                  <span>TDS ({summary.tdsPct}%)</span>
                  <span>- {formatCurrencyINR(summary.tdsAmount)}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-indigo-200 text-sm">
                  <span className="font-bold text-indigo-950">Net Payable Ceiling</span>
                  <span className="font-extrabold text-indigo-800">
                    {formatCurrencyINR(summary.netPayableCeiling)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Billed / Paid to Date</span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrencyINR(summary.billedPaidAmount)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-indigo-200">
                  <span className="font-bold text-emerald-900">Remaining WO Balance</span>
                  <span
                    className={`font-extrabold ${
                      summary.remainingBalance < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatCurrencyINR(summary.remainingBalance)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              {editingRecord && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  Cancel Edit
                </button>
              )}
              <button
                type="submit"
                disabled={submitting || !canEdit}
                className="px-5 py-2.5 rounded-xl bg-[#ACC9F8] hover:brightness-95 disabled:opacity-50 text-slate-900 text-xs font-bold inline-flex items-center gap-2 shadow-sm transition"
              >
                <Save className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Saving Work Order...'
                    : editingRecord
                      ? 'Update Work Order'
                      : 'Issue & Save Work Order'}
                </span>
                {orderStatus === 'Cancelled' &&
                  (!editingRecord || editingRecord.orderStatus !== 'Cancelled') && (
                    <CaptchaLockIndicator />
                  )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* REGISTER VIEW */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Work Order Register ({filteredRecords.length})
              </h3>
              <p className="text-xs text-slate-500">
                Track issued contracts, cost centre allocation, net payable ceilings &amp; remaining balances
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                className="px-3 py-1.5 rounded-lg bg-[#ACC9F8] hover:brightness-95 text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export Excel</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onExportCSV(buildExportRows(), `Work_Order_Register_${todayYmd()}.csv`)
                }
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-4 bg-slate-50/50 border-b border-slate-200">
            <div className="p-3 rounded-xl bg-white border border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500">Gross WO Value</p>
              <p className="text-base font-extrabold text-slate-900 mt-0.5">
                {formatCurrencyINR(registerTotals.gross)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white border border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500">Net Payable Ceiling</p>
              <p className="text-base font-extrabold text-indigo-800 mt-0.5">
                {formatCurrencyINR(registerTotals.net)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white border border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500">Billed / Paid to Date</p>
              <p className="text-base font-extrabold text-amber-700 mt-0.5">
                {formatCurrencyINR(registerTotals.billed)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white border border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500">Remaining Balance</p>
              <p className="text-base font-extrabold text-emerald-700 mt-0.5">
                {formatCurrencyINR(registerTotals.balance)}
              </p>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="p-4 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search WO No., Work Title, Vendor, Office, Village..."
                  className="w-full pl-3 pr-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                />
              </div>
            </div>

            <select
              value={locationScopeFilter}
              onChange={(e) => setLocationScopeFilter(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="ALL">All Location Scopes</option>
              <option value="Project Village">Project Village</option>
              <option value="Office Level">All Office Levels</option>
              {OFFICE_LEVEL_TYPES.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>

            <select
              value={fyFilter}
              onChange={(e) => setFyFilter(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="ALL">All Financial Years</option>
              {filterOptions.fys.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="ALL">All Order Statuses</option>
              {WO_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="ALL">All Projects</option>
              {filterOptions.projs.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>

            <select
              value={costCategoryFilter}
              onChange={(e) => {
                setCostCategoryFilter(e.target.value);
                setCostCentreFilter('ALL');
              }}
              className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="ALL">All Cost Categories</option>
              {filterOptions.cats.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>

            <select
              value={costCentreFilter}
              onChange={(e) => setCostCentreFilter(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white"
            >
              <option value="ALL">All Cost Centres</option>
              {filterOptions.centres.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                value={vendorFilter}
                onChange={(e) => setVendorFilter(e.target.value)}
                className="flex-1 px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white"
              >
                <option value="ALL">All Vendors</option>
                {filterOptions.vnds.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={godownFilter}
                onChange={(e) => setGodownFilter(e.target.value)}
                className="flex-1 px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white"
              >
                <option value="ALL">All Godowns</option>
                {filterOptions.gds.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                <tr>
                  <th className="px-3 py-3">Work Order</th>
                  <th className="px-3 py-3">Work Title &amp; Location Scope</th>
                  <th className="px-3 py-3">Contractor / Vendor</th>
                  <th className="px-3 py-3">Cost Allocation &amp; Godown</th>
                  <th className="px-3 py-3 text-right">Gross / Net Ceiling</th>
                  <th className="px-3 py-3 text-right">Billed / Balance</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      No Work Orders found matching the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-indigo-800">{r.workOrderNo}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{r.workOrderDate}</div>
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-700">
                          FY {r.financialYear}
                        </span>
                      </td>
                      <td className="px-3 py-3 max-w-[270px]">
                        <div className="font-semibold text-slate-900">{r.workTitle}</div>
                        {r.siteReference && (
                          <div className="text-[11px] text-slate-500">Site: {r.siteReference}</div>
                        )}
                        <div className="mt-1">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                              r.locationScopeType === 'Office Level'
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {formatWoLocationLabel(r)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {r.locationScopeType === 'Office Level'
                            ? [r.officeAddress, r.blockName, r.districtName, r.stateName]
                                .filter(Boolean)
                                .join(', ')
                            : [r.village, r.gramPanchayat, r.blockName, r.districtName]
                                .filter(Boolean)
                                .join(', ')}
                        </div>
                        <div className="text-[10px] text-indigo-700 font-medium">
                          {r.projectName}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-900">{r.vendorName}</div>
                        {r.vendorGstin && (
                          <div className="text-[11px] font-mono text-slate-500">
                            GSTIN: {r.vendorGstin}
                          </div>
                        )}
                        {r.vendorMobile && (
                          <div className="text-[11px] font-mono text-slate-500">
                            Mob: {r.vendorMobile}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800">{r.costCategoryName}</div>
                        <div className="text-[11px] text-slate-500">{r.costCentreName}</div>
                        {r.linkedGodownName && (
                          <div className="inline-flex items-center gap-1 mt-1 text-[11px] text-teal-700 font-medium">
                            <Warehouse className="w-3 h-3" />
                            <span>{r.linkedGodownName}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {formatCurrencyINR(r.grossWorkOrderValue)}
                        </div>
                        <div className="text-[11px] text-indigo-700 font-semibold">
                          Net: {formatCurrencyINR(r.netPayableCeiling)}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="text-amber-800 font-medium">
                          {formatCurrencyINR(r.billedPaidAmount)}
                        </div>
                        <div className="text-[11px] font-bold text-emerald-700">
                          Bal: {formatCurrencyINR(r.remainingBalance)}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold ${woStatusBadgeClass(
                            r.orderStatus
                          )}`}
                        >
                          {r.orderStatus}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPrintPreviewRecord(r)}
                            className="p-1.5 rounded-lg bg-[#ACC9F8] hover:brightness-95 text-slate-900"
                            title="Print / PDF Work Order"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleLoadForEdit(r)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                              title="Edit Work Order"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canEdit && r.orderStatus !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => setCaptchaAction({ kind: 'cancel', record: r })}
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 inline-flex items-center gap-0.5"
                              title="Cancel Work Order (CAPTCHA Protected)"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <CaptchaLockIndicator size="xs" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setCaptchaAction({ kind: 'delete', record: r })}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center gap-0.5"
                              title="Delete Work Order (CAPTCHA Protected)"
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
        </div>
      )}

      {/* Print / PDF Work Order Modal */}
      {printPreviewRecord && (
        <div
          id="order-print-modal-root"
          className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-[1px] flex items-start justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden my-6">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 no-print">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Printer className="w-4 h-4 text-indigo-600" />
                <span>Print / Save as PDF — {printPreviewRecord.workOrderNo}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-lg bg-[#ACC9F8] hover:brightness-95 text-slate-900 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewRecord(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div id="order-print-sheet" className="p-8 space-y-6 text-slate-900 text-xs">
              <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-extrabold uppercase tracking-wide">
                    <Building2 className="w-4 h-4" />
                    <span>{printPreviewRecord.organizationName || 'Organization'}</span>
                  </div>
                  <p className="text-slate-600 mt-1">
                    Project: <span className="font-semibold">{printPreviewRecord.projectName}</span>
                    {' | '}
                    Scope: <span className="font-semibold">{formatWoLocationLabel(printPreviewRecord)}</span>
                  </p>
                  <p className="text-slate-600">
                    Location:{' '}
                    {(printPreviewRecord.locationScopeType === 'Office Level'
                      ? [
                          printPreviewRecord.officeAddress,
                          printPreviewRecord.blockName,
                          printPreviewRecord.tehsilName,
                          printPreviewRecord.districtName,
                          printPreviewRecord.stateName,
                        ]
                      : [
                          printPreviewRecord.village,
                          printPreviewRecord.gramPanchayat,
                          printPreviewRecord.blockName,
                          printPreviewRecord.districtName,
                          printPreviewRecord.stateName,
                        ]
                    )
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
                <div className="text-right">
                  <h1 className="text-xl font-black uppercase tracking-wider text-slate-900">
                    WORK ORDER
                  </h1>
                  <p className="font-mono font-bold text-sm mt-1">
                    {printPreviewRecord.workOrderNo}
                  </p>
                  <p className="text-slate-600">
                    Date: <span className="font-semibold">{printPreviewRecord.workOrderDate}</span> |
                    FY {printPreviewRecord.financialYear}
                  </p>
                  <p className="text-slate-600">
                    Status: <span className="font-bold">{printPreviewRecord.orderStatus}</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-3 rounded-lg border border-slate-300 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    Contractor / Vendor Details
                  </p>
                  <p className="font-bold text-sm">{printPreviewRecord.vendorName}</p>
                  <p>GSTIN: {printPreviewRecord.vendorGstin || 'N/A'}</p>
                  <p>PAN: {printPreviewRecord.vendorPan || 'N/A'}</p>
                  <p>Mobile: {printPreviewRecord.vendorMobile || 'N/A'}</p>
                </div>
                <div className="p-3 rounded-lg border border-slate-300 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    Work &amp; Cost Allocation Details
                  </p>
                  <p className="font-bold">{printPreviewRecord.workTitle}</p>
                  {printPreviewRecord.siteReference && (
                    <p>Site Ref: {printPreviewRecord.siteReference}</p>
                  )}
                  <p>
                    Cost Category / Centre: {printPreviewRecord.costCategoryName} →{' '}
                    {printPreviewRecord.costCentreName}
                  </p>
                  <p>
                    Schedule: {printPreviewRecord.workStartDate || '—'} to{' '}
                    {printPreviewRecord.expectedCompletionDate || '—'}
                  </p>
                  {printPreviewRecord.linkedGodownName && (
                    <p>Linked Godown: {printPreviewRecord.linkedGodownName}</p>
                  )}
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2 py-2 text-left">Sr.</th>
                    <th className="border border-slate-300 px-2 py-2 text-left">
                      Activity / Item Description
                    </th>
                    <th className="border border-slate-300 px-2 py-2">Unit</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">Qty</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">Rate</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">Base Amt</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">GST</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(printPreviewRecord.lineItems || []).map((l, i) => (
                    <tr key={l.id || i}>
                      <td className="border border-slate-300 px-2 py-1.5">{l.srNo || i + 1}</td>
                      <td className="border border-slate-300 px-2 py-1.5">{l.description}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">{l.unit}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">{l.quantity}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">
                        {formatCurrencyINR(l.rate)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">
                        {formatCurrencyINR(l.baseAmount)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">
                        {l.gstPct}% ({formatCurrencyINR(l.gstAmount)})
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-semibold">
                        {formatCurrencyINR(l.totalLineAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-72 border border-slate-300 rounded-lg p-3 space-y-1.5">
                  <div className="flex justify-between">
                    <span>Sub-Total Base:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.subTotalBaseAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total GST:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.totalGstAmount)}</span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-slate-300 pt-1">
                    <span>Gross Work Order Value:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.grossWorkOrderValue)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Retention ({printPreviewRecord.retentionPct}%):</span>
                    <span>- {formatCurrencyINR(printPreviewRecord.retentionAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TDS ({printPreviewRecord.tdsPct}%):</span>
                    <span>- {formatCurrencyINR(printPreviewRecord.tdsAmount)}</span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-slate-300 pt-1">
                    <span>Net Payable Ceiling:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.netPayableCeiling)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Billed / Paid to Date:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.billedPaidAmount)}</span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-slate-300 pt-1">
                    <span>Remaining Balance:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.remainingBalance)}</span>
                  </div>
                </div>
              </div>

              {printPreviewRecord.remarks && (
                <div className="border-t border-slate-200 pt-3">
                  <span className="font-bold">Remarks / Terms: </span>
                  <span>{printPreviewRecord.remarks}</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-8 pt-10 text-center">
                <div className="border-t border-slate-400 pt-1">Prepared By</div>
                <div className="border-t border-slate-400 pt-1">Contractor Acceptance</div>
                <div className="border-t border-slate-400 pt-1">Authorized Signatory</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Arithmetic CAPTCHA Modal for Delete & Cancel */}
      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(captchaAction)}
        title={
          captchaAction?.kind === 'cancel'
            ? 'Confirm Work Order Cancellation'
            : 'Delete Work Order Permanently'
        }
        itemLabel={
          captchaAction
            ? `${captchaAction.record.workOrderNo} — ${captchaAction.record.workTitle}`
            : ''
        }
        itemSublabel={
          captchaAction
            ? `Vendor: ${captchaAction.record.vendorName} | Gross: ${formatCurrencyINR(
                captchaAction.record.grossWorkOrderValue
              )}`
            : ''
        }
        warningMessage={
          captchaAction?.kind === 'cancel'
            ? 'Cancelling this Work Order marks it as Cancelled in the register.'
            : 'This will permanently delete the Work Order and its line items.'
        }
        confirmButtonLabel={
          captchaAction?.kind === 'cancel' ? 'Confirm Cancellation' : 'Delete Permanently'
        }
        onCancel={() => setCaptchaAction(null)}
        onConfirm={async () => {
          if (!captchaAction) return;
          if (captchaAction.kind === 'delete') {
            await onDelete(captchaAction.record.id);
            if (editingRecord?.id === captchaAction.record.id) {
              resetForm();
            }
          } else {
            const payload: FinanceWorkOrderRecord = captchaAction.pendingUpdatePayload
              ? { ...captchaAction.pendingUpdatePayload, orderStatus: 'Cancelled' }
              : { ...captchaAction.record, orderStatus: 'Cancelled' };
            await onUpdate(payload);
            setSuccessNote(`Work Order ${payload.workOrderNo} marked as Cancelled.`);
            if (editingRecord?.id === payload.id) {
              resetForm();
            }
          }
          setCaptchaAction(null);
        }}
      />
    </div>
  );
}
