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
  Download,
  Edit2,
  FileSpreadsheet,
  PackageCheck,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShoppingCart,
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
  type FinancePurchaseOrderRecord,
  type FinanceVendorAccountRecord,
  type InventoryGodownRecord,
  type InventoryItemRecord,
  type OrderGstRate,
  type PurchaseOrderLineItem,
  type PurchaseOrderStatus,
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
import type { ReceivePoGrnPayload } from '../db/records';
import { exportInventoryToExcel, formatCurrencyINR, formatQty } from '../lib/inventoryLedger';

interface FinancePurchaseOrderBookProps {
  records: FinancePurchaseOrderRecord[];
  vendors: FinanceVendorAccountRecord[];
  godowns: InventoryGodownRecord[];
  items: InventoryItemRecord[];
  costCategories: CostCategoryRecord[];
  costCentres: CostCentreRecord[];
  onAdd: (record: FinancePurchaseOrderRecord) => void | Promise<void>;
  onUpdate: (record: FinancePurchaseOrderRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onReceiveGrn: (poId: string, payload: ReceivePoGrnPayload) => Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

const GST_RATES: OrderGstRate[] = [0, 5, 12, 18, 28];

const PO_STATUSES: PurchaseOrderStatus[] = [
  'Draft',
  'Approved',
  'Issued to Vendor',
  'Partially Received',
  'Fully Received',
  'Closed',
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

function round4(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 10000) / 10000;
}

function createEmptyPoLine(srNo: number): PurchaseOrderLineItem {
  return {
    id: generateId(),
    srNo,
    itemId: '',
    itemCode: '',
    itemName: '',
    itemCategory: '',
    subCategory: '',
    hsnSacCode: '',
    uom: 'Piece',
    orderedQty: 1,
    unitPrice: 0,
    discountAmount: 0,
    taxableAmount: 0,
    gstPct: 0,
    gstAmount: 0,
    lineTotal: 0,
    receivedQty: 0,
    pendingQty: 1,
  };
}

function recalculatePoLine(
  item: PurchaseOrderLineItem,
  srNo: number
): PurchaseOrderLineItem {
  const orderedQty = round4(Math.max(0, Number(item.orderedQty) || 0));
  const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
  const gross = round2(orderedQty * unitPrice);
  const discountAmount = round2(Math.max(0, Math.min(gross, Number(item.discountAmount) || 0)));
  const taxableAmount = round2(Math.max(0, gross - discountAmount));
  const gstPct = GST_RATES.includes(item.gstPct) ? item.gstPct : 0;
  const gstAmount = round2((taxableAmount * gstPct) / 100);
  const lineTotal = round2(taxableAmount + gstAmount);
  const receivedQty = round4(Math.max(0, Number(item.receivedQty) || 0));
  const pendingQty = round4(Math.max(0, orderedQty - receivedQty));
  return {
    ...item,
    srNo,
    orderedQty,
    unitPrice,
    discountAmount,
    taxableAmount,
    gstPct,
    gstAmount,
    lineTotal,
    receivedQty,
    pendingQty,
  };
}

function poStatusBadgeClass(status: string): string {
  switch (status) {
    case 'Approved':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'Issued to Vendor':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'Partially Received':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Fully Received':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Closed':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'Cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function computeNextPoPreview(records: FinancePurchaseOrderRecord[], fy: string): string {
  if (!fy) return 'PO/YYYY-YY/0001';
  const escaped = fy.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^PO/${escaped}/(\\d+)$`, 'i');
  let maxSeq = 0;
  for (const r of records) {
    const match = String(r.poNumber || '').trim().match(regex);
    if (match) {
      const seq = Number(match[1]);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `PO/${fy}/${String(maxSeq + 1).padStart(4, '0')}`;
}

function formatPoLocationLabel(rec: {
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

export default function FinancePurchaseOrderBook({
  records,
  vendors,
  godowns,
  items,
  costCategories,
  costCentres,
  onAdd,
  onUpdate,
  onDelete,
  onReceiveGrn,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: FinancePurchaseOrderBookProps) {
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
  const [editingRecord, setEditingRecord] = useState<FinancePurchaseOrderRecord | null>(null);
  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [poDate, setPoDate] = useState<string>(todayYmd);
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);
  const [vendorId, setVendorId] = useState<string>('');
  const [deliveryGodownId, setDeliveryGodownId] = useState<string>('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState<string>('');
  const [poStatus, setPoStatus] = useState<PurchaseOrderStatus>('Draft');
  const [lineItems, setLineItems] = useState<PurchaseOrderLineItem[]>([
    createEmptyPoLine(1),
  ]);
  const [freightLoadingCharges, setFreightLoadingCharges] = useState<string>('0');
  const [invoicedPaidAmount, setInvoicedPaidAmount] = useState<string>('0');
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

  // Protected Action Modals
  const [captchaAction, setCaptchaAction] = useState<
    | { kind: 'delete'; record: FinancePurchaseOrderRecord }
    | {
        kind: 'cancel';
        record: FinancePurchaseOrderRecord;
        pendingUpdatePayload?: FinancePurchaseOrderRecord;
      }
    | null
  >(null);
  const [printPreviewRecord, setPrintPreviewRecord] =
    useState<FinancePurchaseOrderRecord | null>(null);

  // GRN Modal State
  const [grnPo, setGrnPo] = useState<FinancePurchaseOrderRecord | null>(null);
  const [grnDate, setGrnDate] = useState<string>(todayYmd);
  const [grnChallanNo, setGrnChallanNo] = useState<string>('');
  const [grnRemarks, setGrnRemarks] = useState<string>('');
  const [grnQtyMap, setGrnQtyMap] = useState<Record<string, string>>({});
  const [grnSubmitting, setGrnSubmitting] = useState(false);
  const [grnError, setGrnError] = useState<string | null>(null);

  useEffect(() => {
    if (!editingRecord) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingRecord, resolveGeoSelection]);

  const derivedFinancialYear = useMemo(() => deriveFinancialYear(poDate), [poDate]);

  const displayPoNumber = useMemo(() => {
    if (editingRecord) return editingRecord.poNumber;
    return computeNextPoPreview(records, derivedFinancialYear);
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
        const isCurrent = Boolean(deliveryGodownId && g.id === deliveryGodownId);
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
    deliveryGodownId,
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
      if (!candidates.some((c) => c.id === deliveryGodownId)) {
        setDeliveryGodownId(candidates[0].id);
      }
    } else if (
      (isOffice && nextGeo.officeId !== geo.officeId) ||
      nextGeo.locationScopeType !== geo.locationScopeType
    ) {
      setDeliveryGodownId('');
    }
  };

  const selectedGodown = useMemo(
    () => godowns.find((g) => g.id === deliveryGodownId) || null,
    [godowns, deliveryGodownId]
  );

  const selectableItems = useMemo(() => {
    const orgId = String(geo.organizationId || '').trim();
    const usedIds = new Set(lineItems.map((l) => l.itemId).filter(Boolean));
    return items
      .filter((it) => {
        const isCurrent = usedIds.has(it.id);
        if (!isCurrent && it.status === 'Inactive') return false;
        if (!isCurrent && orgId && it.organizationId && it.organizationId !== orgId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.itemName.localeCompare(b.itemName));
  }, [items, lineItems, geo.organizationId]);

  const itemById = useMemo(() => {
    const m = new Map<string, InventoryItemRecord>();
    items.forEach((it) => m.set(it.id, it));
    return m;
  }, [items]);

  const summary = useMemo(() => {
    const totalTaxableAmount = round2(
      lineItems.reduce((s, l) => s + (Number(l.taxableAmount) || 0), 0)
    );
    const totalGstAmount = round2(
      lineItems.reduce((s, l) => s + (Number(l.gstAmount) || 0), 0)
    );
    const freight = round2(Math.max(0, Number(freightLoadingCharges) || 0));
    const grandTotalPoValue = round2(totalTaxableAmount + totalGstAmount + freight);
    const paid = round2(Math.max(0, Number(invoicedPaidAmount) || 0));
    const pendingPayableBalance = round2(grandTotalPoValue - paid);
    return {
      totalTaxableAmount,
      totalGstAmount,
      freightLoadingCharges: freight,
      grandTotalPoValue,
      invoicedPaidAmount: paid,
      pendingPayableBalance,
    };
  }, [lineItems, freightLoadingCharges, invoicedPaidAmount]);

  const resetForm = () => {
    setEditingRecord(null);
    setGeo(resolveGeoSelection(EMPTY_PROJECT_GEO));
    setPoDate(todayYmd());
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setVendorId('');
    setDeliveryGodownId('');
    setExpectedDeliveryDate('');
    setPoStatus('Draft');
    setLineItems([createEmptyPoLine(1)]);
    setFreightLoadingCharges('0');
    setInvoicedPaidAmount('0');
    setRemarks('');
    setFormError(null);
  };

  const handleLoadForEdit = (rec: FinancePurchaseOrderRecord) => {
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
    setPoDate(rec.poDate || todayYmd());
    setCostAllocation({
      costCategoryId: rec.costCategoryId || '',
      costCategoryName: rec.costCategoryName || '',
      costCentreId: rec.costCentreId || '',
      costCentreName: rec.costCentreName || '',
    });
    setVendorId(rec.vendorId || '');
    setDeliveryGodownId(rec.deliveryGodownId || '');
    setExpectedDeliveryDate(rec.expectedDeliveryDate || '');
    setPoStatus(rec.poStatus || 'Draft');
    const loadedLines =
      Array.isArray(rec.lineItems) && rec.lineItems.length > 0
        ? rec.lineItems.map((l, idx) => recalculatePoLine(l, idx + 1))
        : [createEmptyPoLine(1)];
    setLineItems(loadedLines);
    setFreightLoadingCharges(String(rec.freightLoadingCharges ?? 0));
    setInvoicedPaidAmount(String(rec.invoicedPaidAmount ?? 0));
    setRemarks(rec.remarks || '');
    setFormError(null);
    setSuccessNote(null);
    if (hideEntryForm && onShowEntryForm) {
      onShowEntryForm();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleItemSelect = (idx: number, nextItemId: string) => {
    const matched = itemById.get(nextItemId);
    setLineItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (!matched) {
          return recalculatePoLine(
            {
              ...row,
              itemId: '',
              itemCode: '',
              itemName: '',
              itemCategory: '',
              subCategory: '',
              uom: 'Piece',
            },
            i + 1
          );
        }
        return recalculatePoLine(
          {
            ...row,
            itemId: matched.id,
            itemCode: matched.itemCode || '',
            itemName: matched.itemName,
            itemCategory: matched.itemCategory,
            subCategory: matched.subCategory || '',
            uom: matched.unit || 'Piece',
            unitPrice:
              Number(row.unitPrice) > 0
                ? Number(row.unitPrice)
                : Number(matched.purchaseValue) || 0,
          },
          i + 1
        );
      })
    );
  };

  const handleLineChange = (idx: number, patch: Partial<PurchaseOrderLineItem>) => {
    setLineItems((prev) =>
      prev.map((row, i) =>
        i === idx ? recalculatePoLine({ ...row, ...patch }, i + 1) : row
      )
    );
  };

  const handleAddLine = () => {
    setLineItems((prev) => [...prev, createEmptyPoLine(prev.length + 1)]);
  };

  const handleRemoveLine = (idx: number) => {
    setLineItems((prev) => {
      if (prev.length <= 1) return prev;
      if ((prev[idx]?.receivedQty || 0) > 0) return prev;
      return prev
        .filter((_, i) => i !== idx)
        .map((row, i) => recalculatePoLine(row, i + 1));
    });
  };

  const buildPayloadFromForm = (): FinancePurchaseOrderRecord => {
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
      entryDate: poDate,
      month: poDate.slice(0, 7),
      poNumber: editingRecord?.poNumber || displayPoNumber,
      poDate,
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
      deliveryGodownId,
      deliveryGodownName:
        selectedGodown?.name || editingRecord?.deliveryGodownName || '',
      godownLocationAddress:
        selectedGodown?.locationAddress || editingRecord?.godownLocationAddress || '',
      godownInchargeName:
        selectedGodown?.storeInchargeName || editingRecord?.godownInchargeName || '',
      godownInchargePhone:
        selectedGodown?.storeInchargePhone || editingRecord?.godownInchargePhone || '',
      expectedDeliveryDate,
      poStatus,
      lineItems: lineItems.map((l, idx) => recalculatePoLine(l, idx + 1)),
      totalTaxableAmount: summary.totalTaxableAmount,
      totalGstAmount: summary.totalGstAmount,
      freightLoadingCharges: summary.freightLoadingCharges,
      grandTotalPoValue: summary.grandTotalPoValue,
      invoicedPaidAmount: summary.invoicedPaidAmount,
      pendingPayableBalance: round2(Math.max(0, summary.pendingPayableBalance)),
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
    if (!poDate || !derivedFinancialYear) {
      setFormError('Please enter a valid PO Date.');
      return;
    }
    if (!vendorId) {
      setFormError('Please select a Supplier / Vendor.');
      return;
    }
    if (!deliveryGodownId) {
      setFormError('Delivery Godown is compulsory.');
      return;
    }
    if (expectedDeliveryDate && expectedDeliveryDate < poDate) {
      setFormError('Expected Delivery Date cannot be before PO Date.');
      return;
    }
    if (lineItems.length === 0) {
      setFormError('Add at least one Purchase Order Item row.');
      return;
    }
    for (let i = 0; i < lineItems.length; i++) {
      const l = lineItems[i];
      if (!l.itemId) {
        setFormError(`Row #${i + 1}: Please select an Item from Inventory Item Master.`);
        return;
      }
      if ((Number(l.orderedQty) || 0) <= 0) {
        setFormError(`Row #${i + 1}: Ordered Quantity must be greater than zero.`);
        return;
      }
      if ((Number(l.orderedQty) || 0) + 0.0001 < (Number(l.receivedQty) || 0)) {
        setFormError(
          `Row #${i + 1} (${l.itemName}): Ordered Quantity cannot be reduced below received quantity (${l.receivedQty}).`
        );
        return;
      }
    }
    if (summary.invoicedPaidAmount > summary.grandTotalPoValue + 0.01) {
      setFormError('Invoiced / Paid Amount cannot exceed Grand Total PO Value.');
      return;
    }

    const payload = buildPayloadFromForm();

    if (
      poStatus === 'Cancelled' &&
      (!editingRecord || editingRecord.poStatus !== 'Cancelled')
    ) {
      if ((editingRecord?.lineItems || []).some((l) => (l.receivedQty || 0) > 0)) {
        setFormError(
          'Cannot cancel a Purchase Order that already has stock received via GRN. Use "Closed" status instead.'
        );
        return;
      }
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
        setSuccessNote(`Purchase Order ${payload.poNumber} updated successfully.`);
      } else {
        await onAdd(payload);
        setSuccessNote(`Purchase Order created successfully for FY ${payload.financialYear}.`);
      }
      resetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Purchase Order.');
    } finally {
      setSubmitting(false);
    }
  };

  // GRN Handlers
  const openGrnModal = (po: FinancePurchaseOrderRecord) => {
    setGrnPo(po);
    setGrnDate(todayYmd());
    setGrnChallanNo('');
    setGrnRemarks('');
    setGrnError(null);
    const initialMap: Record<string, string> = {};
    (po.lineItems || []).forEach((l) => {
      const pending = round4(Math.max(0, (l.orderedQty || 0) - (l.receivedQty || 0)));
      if (pending > 0) {
        initialMap[l.id] =
          l.itemCategory === 'Fixed Asset' ? '1' : String(pending);
      } else {
        initialMap[l.id] = '0';
      }
    });
    setGrnQtyMap(initialMap);
  };

  const handleGrnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grnPo) return;
    setGrnError(null);
    if (!grnDate) {
      setGrnError('GRN Date is required.');
      return;
    }

    const grnItemsPayload: Array<{ id: string; itemId: string; receiveQty: number }> = [];
    for (const line of grnPo.lineItems || []) {
      const raw = Number(grnQtyMap[line.id] || 0);
      if (!Number.isFinite(raw) || raw <= 0) continue;
      const qty = round4(raw);
      const pending = round4(Math.max(0, (line.orderedQty || 0) - (line.receivedQty || 0)));
      if (qty > pending + 0.0001) {
        setGrnError(
          `Receive Qty (${qty}) exceeds Pending Qty (${pending}) for "${line.itemName}".`
        );
        return;
      }
      if (line.itemCategory === 'Fixed Asset' && qty !== 1) {
        setGrnError(
          `Fixed Asset "${line.itemName}" inward quantity must be exactly 1.`
        );
        return;
      }
      grnItemsPayload.push({
        id: line.id,
        itemId: line.itemId,
        receiveQty: qty,
      });
    }

    if (grnItemsPayload.length === 0) {
      setGrnError('Enter a positive Receive Qty for at least one pending item.');
      return;
    }

    setGrnSubmitting(true);
    try {
      await onReceiveGrn(grnPo.id, {
        grnDate,
        challanInvoiceNo: grnChallanNo.trim(),
        remarks: grnRemarks.trim(),
        items: grnItemsPayload,
      });
      setSuccessNote(
        `Stock received into "${grnPo.deliveryGodownName}" against PO ${grnPo.poNumber}.`
      );
      setGrnPo(null);
    } catch (err: any) {
      setGrnError(err?.message || 'Failed to receive stock into godown.');
    } finally {
      setGrnSubmitting(false);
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
          .filter((r) => r.deliveryGodownId)
          .map((r) => [r.deliveryGodownId, r.deliveryGodownName || r.deliveryGodownId])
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
      if (godownFilter !== 'ALL' && r.deliveryGodownId !== godownFilter) return false;
      if (statusFilter !== 'ALL' && r.poStatus !== statusFilter) return false;
      if (q) {
        const hay = [
          r.poNumber,
          r.vendorName,
          r.vendorGstin,
          r.vendorPan,
          r.deliveryGodownName,
          r.godownInchargeName,
          r.village,
          r.officeLevelType,
          r.officeName,
          r.officeAddress,
          r.costCategoryName,
          r.costCentreName,
          ...(r.lineItems || []).map((l) => l.itemName),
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
        acc.taxable += Number(r.totalTaxableAmount) || 0;
        acc.gst += Number(r.totalGstAmount) || 0;
        acc.grand += Number(r.grandTotalPoValue) || 0;
        acc.paid += Number(r.invoicedPaidAmount) || 0;
        acc.pending += Number(r.pendingPayableBalance) || 0;
        return acc;
      },
      { taxable: 0, gst: 0, grand: 0, paid: 0, pending: 0 }
    );
  }, [filteredRecords]);

  const buildExportRows = () =>
    filteredRecords.map((r) => ({
      'PO Number': r.poNumber,
      'PO Date': r.poDate,
      'Financial Year': r.financialYear,
      'PO Status': r.poStatus,
      Organization: r.organizationName || '',
      Project: r.projectName || '',
      'Location Scope': formatPoLocationLabel(r),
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
      'Supplier / Vendor': r.vendorName,
      'Vendor GSTIN': r.vendorGstin || '',
      'Vendor PAN': r.vendorPan || '',
      'Vendor Mobile': r.vendorMobile || '',
      'Delivery Godown': r.deliveryGodownName,
      'Godown In-Charge': r.godownInchargeName || '',
      'In-Charge Phone': r.godownInchargePhone || '',
      'Expected Delivery Date': r.expectedDeliveryDate || '',
      'Total Taxable (₹)': r.totalTaxableAmount,
      'Total GST (₹)': r.totalGstAmount,
      'Freight / Loading (₹)': r.freightLoadingCharges,
      'Grand Total PO (₹)': r.grandTotalPoValue,
      'Invoiced / Paid (₹)': r.invoicedPaidAmount,
      'Pending Payable (₹)': r.pendingPayableBalance,
      Remarks: r.remarks || '',
    }));

  const handleExportExcel = () => {
    const lineRows = filteredRecords.flatMap((r) =>
      (r.lineItems || []).map((l) => ({
        'PO Number': r.poNumber,
        'PO Date': r.poDate,
        'Supplier / Vendor': r.vendorName,
        'Delivery Godown': r.deliveryGodownName,
        'Sr. No.': l.srNo,
        'Item Code': l.itemCode,
        'Item Name': l.itemName,
        Category: l.itemCategory,
        'HSN / SAC': l.hsnSacCode || '',
        UoM: l.uom,
        'Ordered Qty': l.orderedQty,
        'Unit Price (₹)': l.unitPrice,
        'Discount (₹)': l.discountAmount,
        'Taxable Amount (₹)': l.taxableAmount,
        'GST %': l.gstPct,
        'GST Amount (₹)': l.gstAmount,
        'Line Total (₹)': l.lineTotal,
        'Received Qty': l.receivedQty,
        'Pending Qty': l.pendingQty,
      }))
    );
    exportInventoryToExcel(
      [
        { name: 'Purchase Order Register', rows: buildExportRows() },
        { name: 'PO Item Lines', rows: lineRows },
      ],
      `Purchase_Order_Book_${todayYmd()}.xlsx`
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
                <ShoppingCart className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editingRecord
                    ? `Edit Purchase Order — ${editingRecord.poNumber}`
                    : 'Create Purchase Order (PO Book)'}
                </h2>
                <p className="text-xs text-slate-500">
                  Integrated with Inventory Item Master, Delivery Godowns, Cost Centres &amp; Vendor Master
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-mono font-bold text-indigo-800">
                {displayPoNumber}
              </span>
              {editingRecord && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>New PO</span>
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

            {/* 2. PO Header & Dates */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PO Number (Auto)
                </label>
                <input
                  type="text"
                  readOnly
                  value={displayPoNumber}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono font-bold bg-slate-100 text-slate-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PO Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={poDate}
                  onChange={(e) => setPoDate(e.target.value)}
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
                  Expected Delivery Date
                </label>
                <input
                  type="date"
                  min={poDate}
                  value={expectedDeliveryDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PO Status <span className="text-red-500">*</span>
                </label>
                <select
                  value={poStatus}
                  onChange={(e) => setPoStatus(e.target.value as PurchaseOrderStatus)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {PO_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Compulsory Cost Category & Cost Centre */}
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

            {/* 4. Supplier / Vendor & Delivery Godown Auto-Fetch */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Vendor Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Supplier / Vendor (Vendor Master) <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={vendorId}
                    onChange={(e) => setVendorId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Select Supplier / Vendor --</option>
                    {selectableVendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.tradeName || v.legalName} ({v.uniqueId})
                        {v.status !== 'Active' ? ` [${v.status}]` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                      Vendor Name (Auto)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={
                        selectedVendor
                          ? selectedVendor.tradeName || selectedVendor.legalName
                          : editingRecord?.vendorName || ''
                      }
                      placeholder="Select supplier..."
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                      GSTIN (Auto)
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
                    <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                      PAN (Auto)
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
                    <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                      Mobile Number (Auto)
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
              </div>

              {/* Delivery Godown Card */}
              <div className="rounded-xl border border-teal-200/80 bg-teal-50/30 p-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                    <Warehouse className="w-3.5 h-3.5 text-teal-700" />
                    <span>
                      Delivery Godown (Godown Master
                      {geo.locationScopeType === 'Office Level' && geo.officeName
                        ? ` · ${geo.officeName}`
                        : ''}
                      )
                    </span>
                    <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={deliveryGodownId}
                    onChange={(e) => setDeliveryGodownId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <option value="">-- Select Delivery Godown * --</option>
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
                              {g.status === 'Inactive' ? ' (Inactive)' : ''}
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
                              {g.status === 'Inactive' ? ' (Inactive)' : ''}
                            </option>
                          );
                        })}
                      </optgroup>
                    )}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                      Godown Location / Address (Auto)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={
                        selectedGodown?.locationAddress ||
                        editingRecord?.godownLocationAddress ||
                        ''
                      }
                      placeholder="Select godown..."
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                      Store In-Charge Name (Auto)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={
                        selectedGodown?.storeInchargeName ||
                        editingRecord?.godownInchargeName ||
                        ''
                      }
                      placeholder="—"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold bg-white text-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-0.5">
                      In-Charge Phone (Auto)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={
                        selectedGodown?.storeInchargePhone ||
                        editingRecord?.godownInchargePhone ||
                        ''
                      }
                      placeholder="—"
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-mono bg-white text-slate-700"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 5. Repeatable PO Item Rows */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Purchase Order Item Rows ({lineItems.length})
                </p>
                <button
                  type="button"
                  onClick={handleAddLine}
                  className="px-3 py-1.5 rounded-lg bg-[#ACC9F8] hover:brightness-95 text-slate-900 text-xs font-bold inline-flex items-center gap-1 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item Row</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <tr>
                      <th className="px-2 py-2.5 w-10">Sr.</th>
                      <th className="px-2 py-2.5 min-w-[200px]">Item (Inventory Master) *</th>
                      <th className="px-2 py-2.5 min-w-[140px]">Category &amp; HSN</th>
                      <th className="px-2 py-2.5 w-20">UoM</th>
                      <th className="px-2 py-2.5 w-22 text-right">Order Qty *</th>
                      <th className="px-2 py-2.5 w-24 text-right">Unit Price</th>
                      <th className="px-2 py-2.5 w-22 text-right">Discount</th>
                      <th className="px-2 py-2.5 w-24 text-right">Taxable</th>
                      <th className="px-2 py-2.5 w-20">GST %</th>
                      <th className="px-2 py-2.5 w-22 text-right">GST Amt</th>
                      <th className="px-2 py-2.5 w-26 text-right">Line Total</th>
                      <th className="px-2 py-2.5 w-24 text-right">Recd / Pend</th>
                      <th className="px-2 py-2.5 w-10 text-center">Del</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lineItems.map((line, idx) => (
                      <tr key={line.id} className="hover:bg-slate-50/70 align-top">
                        <td className="px-2 py-2 font-semibold text-slate-500 pt-3">
                          {idx + 1}
                        </td>
                        <td className="px-2 py-2">
                          <select
                            required
                            disabled={(line.receivedQty || 0) > 0}
                            value={line.itemId}
                            onChange={(e) => handleItemSelect(idx, e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white disabled:bg-slate-100"
                          >
                            <option value="">-- Select Item --</option>
                            {selectableItems.map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.itemCode ? `${it.itemCode} — ${it.itemName}` : it.itemName}
                                {it.itemCategory === 'Fixed Asset' ? ' [Fixed Asset]' : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2 space-y-1">
                          <div className="text-[11px] font-semibold text-slate-700 truncate max-w-[160px]">
                            {[line.itemCategory, line.subCategory].filter(Boolean).join(' · ') || '—'}
                          </div>
                          <input
                            type="text"
                            value={line.hsnSacCode || ''}
                            onChange={(e) =>
                              handleLineChange(idx, { hsnSacCode: e.target.value })
                            }
                            placeholder="HSN / SAC"
                            className="w-full px-2 py-1 border border-slate-200 rounded text-[11px] font-mono bg-white"
                          />
                        </td>
                        <td className="px-2 py-2 pt-3 font-semibold text-slate-700">
                          {line.uom || '—'}
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            step="any"
                            min={Math.max(0.0001, line.receivedQty || 0)}
                            required
                            value={line.orderedQty}
                            onChange={(e) =>
                              handleLineChange(idx, { orderedQty: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-right bg-white"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={line.unitPrice}
                            onChange={(e) =>
                              handleLineChange(idx, { unitPrice: Number(e.target.value) })
                            }
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-right bg-white"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={line.discountAmount}
                            onChange={(e) =>
                              handleLineChange(idx, {
                                discountAmount: Number(e.target.value),
                              })
                            }
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-right bg-white"
                          />
                        </td>
                        <td className="px-2 py-2 pt-3 text-right font-semibold text-slate-700 whitespace-nowrap">
                          {formatCurrencyINR(line.taxableAmount)}
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={line.gstPct}
                            onChange={(e) =>
                              handleLineChange(idx, {
                                gstPct: Number(e.target.value) as OrderGstRate,
                              })
                            }
                            className="w-full px-1.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            {GST_RATES.map((g) => (
                              <option key={g} value={g}>
                                {g}%
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-2 pt-3 text-right text-slate-600 whitespace-nowrap">
                          {formatCurrencyINR(line.gstAmount)}
                        </td>
                        <td className="px-2 py-2 pt-3 text-right font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrencyINR(line.lineTotal)}
                        </td>
                        <td className="px-2 py-2 pt-2.5 text-right whitespace-nowrap">
                          <div className="text-[11px] font-semibold text-emerald-700">
                            R: {formatQty(line.receivedQty)}
                          </div>
                          <div className="text-[11px] font-semibold text-amber-700">
                            P: {formatQty(line.pendingQty)}
                          </div>
                        </td>
                        <td className="px-2 py-2 pt-2 text-center">
                          <button
                            type="button"
                            disabled={lineItems.length <= 1 || (line.receivedQty || 0) > 0}
                            onClick={() => handleRemoveLine(idx)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg disabled:opacity-30"
                            title={
                              (line.receivedQty || 0) > 0
                                ? 'Cannot remove row with received stock'
                                : 'Remove item row'
                            }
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

            {/* 6. Summary & Remarks */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Freight / Loading Charges (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={freightLoadingCharges}
                    onChange={(e) => setFreightLoadingCharges(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Invoiced / Paid Amount (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={invoicedPaidAmount}
                    onChange={(e) => setInvoicedPaidAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Delivery Instructions / Terms / Remarks
                  </label>
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Packaging, delivery schedule, inspection or billing instructions..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Total Taxable Amount</span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrencyINR(summary.totalTaxableAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Total GST Amount</span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrencyINR(summary.totalGstAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Freight / Loading Charges</span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrencyINR(summary.freightLoadingCharges)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-indigo-200 text-sm">
                  <span className="font-bold text-indigo-950">Grand Total PO Value</span>
                  <span className="font-extrabold text-indigo-800">
                    {formatCurrencyINR(summary.grandTotalPoValue)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Invoiced / Paid Amount</span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrencyINR(summary.invoicedPaidAmount)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-indigo-200">
                  <span className="font-bold text-emerald-900">Pending Payable Balance</span>
                  <span
                    className={`font-extrabold ${
                      summary.pendingPayableBalance < 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {formatCurrencyINR(summary.pendingPayableBalance)}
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
                    ? 'Saving Purchase Order...'
                    : editingRecord
                      ? 'Update Purchase Order'
                      : 'Create & Save Purchase Order'}
                </span>
                {poStatus === 'Cancelled' &&
                  (!editingRecord || editingRecord.poStatus !== 'Cancelled') && (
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
                Purchase Order Register ({filteredRecords.length})
              </h3>
              <p className="text-xs text-slate-500">
                Manage purchase orders, receive stock into Delivery Godown (GRN) &amp; track pending payables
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
                  onExportCSV(buildExportRows(), `Purchase_Order_Register_${todayYmd()}.csv`)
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
              <p className="text-[11px] font-semibold text-slate-500">Taxable + GST</p>
              <p className="text-base font-extrabold text-slate-900 mt-0.5">
                {formatCurrencyINR(registerTotals.taxable + registerTotals.gst)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white border border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500">Grand Total PO Value</p>
              <p className="text-base font-extrabold text-indigo-800 mt-0.5">
                {formatCurrencyINR(registerTotals.grand)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white border border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500">Invoiced / Paid</p>
              <p className="text-base font-extrabold text-amber-700 mt-0.5">
                {formatCurrencyINR(registerTotals.paid)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white border border-slate-200">
              <p className="text-[11px] font-semibold text-slate-500">Pending Payable</p>
              <p className="text-base font-extrabold text-emerald-700 mt-0.5">
                {formatCurrencyINR(registerTotals.pending)}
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
                  placeholder="Search PO No., Vendor, Item, Godown, Office, Village..."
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
              <option value="ALL">All PO Statuses</option>
              {PO_STATUSES.map((st) => (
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
                  <th className="px-3 py-3">PO Number</th>
                  <th className="px-3 py-3">Supplier / Vendor</th>
                  <th className="px-3 py-3">Delivery Godown &amp; Location Scope</th>
                  <th className="px-3 py-3">Items &amp; Cost Centre</th>
                  <th className="px-3 py-3 text-right">Grand Total / Paid</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No Purchase Orders found matching the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((r) => {
                    const totalOrd = (r.lineItems || []).reduce(
                      (s, l) => s + (Number(l.orderedQty) || 0),
                      0
                    );
                    const totalRec = (r.lineItems || []).reduce(
                      (s, l) => s + (Number(l.receivedQty) || 0),
                      0
                    );
                    const hasPending = (r.lineItems || []).some(
                      (l) => (Number(l.orderedQty) || 0) - (Number(l.receivedQty) || 0) > 0.0001
                    );
                    const canReceiveGrn =
                      canEdit &&
                      hasPending &&
                      (r.poStatus === 'Approved' ||
                        r.poStatus === 'Issued to Vendor' ||
                        r.poStatus === 'Partially Received');
                    const hasAnyReceived = totalRec > 0;
                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70 align-top">
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-mono font-bold text-indigo-800">{r.poNumber}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{r.poDate}</div>
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-700">
                            FY {r.financialYear}
                          </span>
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
                        <td className="px-3 py-3 max-w-[260px]">
                          <div className="inline-flex items-center gap-1 font-semibold text-teal-800">
                            <Warehouse className="w-3.5 h-3.5 shrink-0" />
                            <span>{r.deliveryGodownName}</span>
                          </div>
                          {r.godownInchargeName && (
                            <div className="text-[11px] text-slate-500">
                              In-Charge: {r.godownInchargeName}
                              {r.godownInchargePhone ? ` (${r.godownInchargePhone})` : ''}
                            </div>
                          )}
                          <div className="mt-1">
                            <span
                              className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                r.locationScopeType === 'Office Level'
                                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {formatPoLocationLabel(r)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {r.locationScopeType === 'Office Level'
                              ? [r.officeAddress, r.blockName, r.districtName, r.stateName]
                                  .filter(Boolean)
                                  .join(', ')
                              : [r.village, r.gramPanchayat, r.blockName]
                                  .filter(Boolean)
                                  .join(', ')}
                          </div>
                          <div className="text-[10px] text-indigo-700 font-medium">
                            {r.projectName}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-slate-800">
                            {(r.lineItems || []).length} Item(s) · Recd {formatQty(totalRec)} /{' '}
                            {formatQty(totalOrd)}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {r.costCategoryName} → {r.costCentreName}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <div className="font-bold text-slate-900">
                            {formatCurrencyINR(r.grandTotalPoValue)}
                          </div>
                          <div className="text-[11px] text-amber-800">
                            Paid: {formatCurrencyINR(r.invoicedPaidAmount)}
                          </div>
                          <div className="text-[11px] font-bold text-emerald-700">
                            Bal: {formatCurrencyINR(r.pendingPayableBalance)}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full border text-[11px] font-semibold ${poStatusBadgeClass(
                              r.poStatus
                            )}`}
                          >
                            {r.poStatus}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {canReceiveGrn && (
                              <button
                                type="button"
                                onClick={() => openGrnModal(r)}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                                title="Receive Stock into Godown (GRN)"
                              >
                                <PackageCheck className="w-3.5 h-3.5" />
                                <span>Receive GRN</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPrintPreviewRecord(r)}
                              className="p-1.5 rounded-lg bg-[#ACC9F8] hover:brightness-95 text-slate-900"
                              title="Print / PDF Purchase Order"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => handleLoadForEdit(r)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                                title="Edit Purchase Order"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canEdit &&
                              !hasAnyReceived &&
                              r.poStatus !== 'Cancelled' &&
                              r.poStatus !== 'Closed' && (
                                <button
                                  type="button"
                                  onClick={() => setCaptchaAction({ kind: 'cancel', record: r })}
                                  className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 inline-flex items-center gap-0.5"
                                  title="Cancel Purchase Order (CAPTCHA Protected)"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <CaptchaLockIndicator size="xs" />
                                </button>
                              )}
                            {canDelete && (
                              <button
                                type="button"
                                disabled={hasAnyReceived}
                                onClick={() => setCaptchaAction({ kind: 'delete', record: r })}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 disabled:opacity-35 text-rose-700 inline-flex items-center gap-0.5"
                                title={
                                  hasAnyReceived
                                    ? 'Cannot delete PO with stock already received via GRN'
                                    : 'Delete Purchase Order (CAPTCHA Protected)'
                                }
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                {!hasAnyReceived && <CaptchaLockIndicator size="xs" />}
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
        </div>
      )}

      {/* Receive Stock into Godown (GRN) Modal */}
      {grnPo && (
        <div className="fixed inset-0 z-[65] bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden my-6">
            <div className="px-5 py-3.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-950 font-bold text-sm">
                <PackageCheck className="w-4 h-4 text-emerald-700" />
                <span>Receive Stock into Godown (GRN) — {grnPo.poNumber}</span>
              </div>
              <button
                type="button"
                disabled={grnSubmitting}
                onClick={() => setGrnPo(null)}
                className="p-1 rounded-lg hover:bg-emerald-100 text-emerald-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleGrnSubmit} className="p-5 space-y-4">
              {grnError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{grnError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                <div>
                  <span className="text-slate-500">Supplier: </span>
                  <span className="font-bold text-slate-900">{grnPo.vendorName}</span>
                </div>
                <div>
                  <span className="text-slate-500">Delivery Godown: </span>
                  <span className="font-bold text-teal-800">{grnPo.deliveryGodownName}</span>
                </div>
                <div>
                  <span className="text-slate-500">Cost Allocation: </span>
                  <span className="font-semibold text-slate-800">
                    {grnPo.costCategoryName} → {grnPo.costCentreName}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Project / Scope: </span>
                  <span className="font-semibold text-slate-800">
                    {grnPo.projectName} ({formatPoLocationLabel(grnPo)})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    GRN Receipt Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={grnDate}
                    onChange={(e) => setGrnDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Challan / Invoice No.
                  </label>
                  <input
                    type="text"
                    value={grnChallanNo}
                    onChange={(e) => setGrnChallanNo(e.target.value)}
                    placeholder="Optional supplier bill/challan"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    GRN Remarks
                  </label>
                  <input
                    type="text"
                    value={grnRemarks}
                    onChange={(e) => setGrnRemarks(e.target.value)}
                    placeholder="Condition / inspection note"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                  />
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                    <tr>
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2 text-right">Ordered</th>
                      <th className="px-3 py-2 text-right">Received</th>
                      <th className="px-3 py-2 text-right">Pending</th>
                      <th className="px-3 py-2 text-right w-36">Receive Qty Now</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(grnPo.lineItems || []).map((l) => {
                      const pending = round4(
                        Math.max(0, (l.orderedQty || 0) - (l.receivedQty || 0))
                      );
                      return (
                        <tr key={l.id}>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900">{l.itemName}</div>
                            <div className="text-[11px] text-slate-500">
                              {l.itemCategory} · {l.uom}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right">{formatQty(l.orderedQty)}</td>
                          <td className="px-3 py-2 text-right text-emerald-700 font-semibold">
                            {formatQty(l.receivedQty)}
                          </td>
                          <td className="px-3 py-2 text-right text-amber-700 font-bold">
                            {formatQty(pending)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              step={l.itemCategory === 'Fixed Asset' ? '1' : 'any'}
                              min="0"
                              max={pending}
                              disabled={pending <= 0}
                              value={grnQtyMap[l.id] ?? '0'}
                              onChange={(e) =>
                                setGrnQtyMap((prev) => ({
                                  ...prev,
                                  [l.id]: e.target.value,
                                }))
                              }
                              className="w-28 px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-right bg-white disabled:bg-slate-100"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={grnSubmitting}
                  onClick={() => setGrnPo(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={grnSubmitting}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <PackageCheck className="w-4 h-4" />
                  <span>
                    {grnSubmitting ? 'Posting Stock Inward...' : 'Confirm & Post Stock Inward'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print / PDF Purchase Order Modal */}
      {printPreviewRecord && (
        <div
          id="order-print-modal-root"
          className="fixed inset-0 z-[70] bg-slate-900/60 backdrop-blur-[1px] flex items-start justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden my-6">
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 no-print">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Printer className="w-4 h-4 text-indigo-600" />
                <span>Print / Save as PDF — {printPreviewRecord.poNumber}</span>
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
                    Scope: <span className="font-semibold">{formatPoLocationLabel(printPreviewRecord)}</span>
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
                    PURCHASE ORDER
                  </h1>
                  <p className="font-mono font-bold text-sm mt-1">
                    {printPreviewRecord.poNumber}
                  </p>
                  <p className="text-slate-600">
                    Date: <span className="font-semibold">{printPreviewRecord.poDate}</span> | FY{' '}
                    {printPreviewRecord.financialYear}
                  </p>
                  <p className="text-slate-600">
                    Status: <span className="font-bold">{printPreviewRecord.poStatus}</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-3 rounded-lg border border-slate-300 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    Supplier / Vendor Details
                  </p>
                  <p className="font-bold text-sm">{printPreviewRecord.vendorName}</p>
                  <p>GSTIN: {printPreviewRecord.vendorGstin || 'N/A'}</p>
                  <p>PAN: {printPreviewRecord.vendorPan || 'N/A'}</p>
                  <p>Mobile: {printPreviewRecord.vendorMobile || 'N/A'}</p>
                </div>
                <div className="p-3 rounded-lg border border-slate-300 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    Deliver To (Godown / Store)
                  </p>
                  <p className="font-bold text-sm">{printPreviewRecord.deliveryGodownName}</p>
                  <p>{printPreviewRecord.godownLocationAddress || 'N/A'}</p>
                  <p>
                    In-Charge: {printPreviewRecord.godownInchargeName || 'N/A'}{' '}
                    {printPreviewRecord.godownInchargePhone
                      ? `(${printPreviewRecord.godownInchargePhone})`
                      : ''}
                  </p>
                  <p>
                    Expected Delivery: {printPreviewRecord.expectedDeliveryDate || '—'} | Cost:{' '}
                    {printPreviewRecord.costCategoryName} → {printPreviewRecord.costCentreName}
                  </p>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2 py-2 text-left">Sr.</th>
                    <th className="border border-slate-300 px-2 py-2 text-left">Item &amp; HSN</th>
                    <th className="border border-slate-300 px-2 py-2">UoM</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">Qty</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">Rate</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">Discount</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">Taxable</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">GST</th>
                    <th className="border border-slate-300 px-2 py-2 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(printPreviewRecord.lineItems || []).map((l, i) => (
                    <tr key={l.id || i}>
                      <td className="border border-slate-300 px-2 py-1.5">{l.srNo || i + 1}</td>
                      <td className="border border-slate-300 px-2 py-1.5">
                        <div className="font-semibold">{l.itemName}</div>
                        <div className="text-[10px] text-slate-600">
                          {[l.itemCategory, l.hsnSacCode ? `HSN: ${l.hsnSacCode}` : '']
                            .filter(Boolean)
                            .join(' | ')}
                        </div>
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center">{l.uom}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">
                        {formatQty(l.orderedQty)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">
                        {formatCurrencyINR(l.unitPrice)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">
                        {formatCurrencyINR(l.discountAmount)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">
                        {formatCurrencyINR(l.taxableAmount)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right">
                        {l.gstPct}% ({formatCurrencyINR(l.gstAmount)})
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-semibold">
                        {formatCurrencyINR(l.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-72 border border-slate-300 rounded-lg p-3 space-y-1.5">
                  <div className="flex justify-between">
                    <span>Total Taxable Amount:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.totalTaxableAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Total GST Amount:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.totalGstAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Freight / Loading Charges:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.freightLoadingCharges)}</span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-slate-300 pt-1">
                    <span>Grand Total PO Value:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.grandTotalPoValue)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Invoiced / Paid Amount:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.invoicedPaidAmount)}</span>
                  </div>
                  <div className="flex justify-between font-bold border-t border-slate-300 pt-1">
                    <span>Pending Payable Balance:</span>
                    <span>{formatCurrencyINR(printPreviewRecord.pendingPayableBalance)}</span>
                  </div>
                </div>
              </div>

              {printPreviewRecord.remarks && (
                <div className="border-t border-slate-200 pt-3">
                  <span className="font-bold">Remarks / Delivery Instructions: </span>
                  <span>{printPreviewRecord.remarks}</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-8 pt-10 text-center">
                <div className="border-t border-slate-400 pt-1">Prepared By</div>
                <div className="border-t border-slate-400 pt-1">Store / Procurement Lead</div>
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
            ? 'Confirm Purchase Order Cancellation'
            : 'Delete Purchase Order Permanently'
        }
        itemLabel={
          captchaAction
            ? `${captchaAction.record.poNumber} — ${captchaAction.record.vendorName}`
            : ''
        }
        itemSublabel={
          captchaAction
            ? `Delivery Godown: ${captchaAction.record.deliveryGodownName} | Total: ${formatCurrencyINR(
                captchaAction.record.grandTotalPoValue
              )}`
            : ''
        }
        warningMessage={
          captchaAction?.kind === 'cancel'
            ? 'Cancelling this Purchase Order marks it as Cancelled in the register.'
            : 'This will permanently delete the Purchase Order and its line items.'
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
            const payload: FinancePurchaseOrderRecord = captchaAction.pendingUpdatePayload
              ? { ...captchaAction.pendingUpdatePayload, poStatus: 'Cancelled' }
              : { ...captchaAction.record, poStatus: 'Cancelled' };
            await onUpdate(payload);
            setSuccessNote(`Purchase Order ${payload.poNumber} marked as Cancelled.`);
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
