/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Download,
  Edit2,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import {
  OFFICE_LEVEL_TYPES,
  type AssetCondition,
  type CostAllocationSelection,
  type CostCategoryRecord,
  type CostCentreRecord,
  type InventoryAllocationRecord,
  type InventoryGodownRecord,
  type InventoryItemRecord,
  type InventoryStockEntryRecord,
  type InventoryTransferRecord,
  type InventoryTransferType,
} from '../../types';
import { generateId } from '../../utils';
import { useAuth } from '../../contexts/AuthContext';
import { usePortalConfig } from '../../contexts/PortalConfigContext';
import CostAllocationFields, { EMPTY_COST_ALLOCATION } from '../CostAllocationFields';
import ArithmeticCaptchaDeleteModal from '../ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from '../CaptchaLockIndicator';
import {
  computeInventoryBalances,
  exportInventoryToExcel,
  formatQty,
  getGodownItemAvailableQty,
} from '../../lib/inventoryLedger';

interface InventoryTransferShiftingProps {
  transfers: InventoryTransferRecord[];
  godowns: InventoryGodownRecord[];
  orgGodowns: InventoryGodownRecord[];
  items: InventoryItemRecord[];
  stockEntries: InventoryStockEntryRecord[];
  allocations: InventoryAllocationRecord[];
  costCategories: CostCategoryRecord[];
  costCentres: CostCentreRecord[];
  onAdd: (record: InventoryTransferRecord) => void | Promise<void>;
  onUpdate: (record: InventoryTransferRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

const TRANSFER_TYPES: InventoryTransferType[] = [
  'Office to Village / Store',
  'Project to Project',
  'Store to Store',
];

const ASSET_CONDITIONS: AssetCondition[] = ['Working', 'Under Repair', 'Damaged'];

function nextChallanNo(count: number): string {
  return `TRN-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;
}

function formatTransferGodownScope(g?: {
  locationScopeType?: string;
  officeLevelType?: string;
  officeName?: string;
  projectName?: string;
  godownType?: string;
  village?: string;
  villageName?: string;
}): string {
  if (!g) return '';
  if (g.locationScopeType === 'Office Level') {
    const off = [g.officeLevelType, g.officeName].filter(Boolean).join(': ');
    return off || 'Office Level';
  }
  return g.villageName || g.village || g.projectName || g.godownType || 'Project Village';
}

export default function InventoryTransferShifting({
  transfers,
  godowns,
  orgGodowns,
  items,
  stockEntries,
  allocations,
  costCategories,
  costCentres,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: InventoryTransferShiftingProps) {
  const { permissions } = useAuth();
  const { activeOrganization, projects } = usePortalConfig();
  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [editingRecord, setEditingRecord] = useState<InventoryTransferRecord | null>(null);
  const [transferType, setTransferType] =
    useState<InventoryTransferType>('Office to Village / Store');
  const [transferDate, setTransferDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [challanRefNo, setChallanRefNo] = useState('');

  const [fromProjectFilter, setFromProjectFilter] = useState('');
  const [fromGodownId, setFromGodownId] = useState('');
  const [toProjectFilter, setToProjectFilter] = useState('');
  const [toGodownId, setToGodownId] = useState('');

  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [newCustodian, setNewCustodian] = useState('');
  const [assetCondition, setAssetCondition] = useState<AssetCondition>('Working');
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);
  const [remarks, setRemarks] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | InventoryTransferType>('ALL');
  const [filterLocationScope, setFilterLocationScope] = useState<string>('ALL');
  const [deleteTarget, setDeleteTarget] = useState<InventoryTransferRecord | null>(null);

  // Use org-wide godown pool combined with workspace godowns so Project-to-Project shifting works cleanly
  const allKnownGodowns = useMemo(() => {
    const map = new Map<string, InventoryGodownRecord>();
    orgGodowns.forEach((g) => map.set(g.id, g));
    godowns.forEach((g) => map.set(g.id, g));
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [orgGodowns, godowns]);

  const godownById = useMemo(() => {
    const map = new Map<string, InventoryGodownRecord>();
    allKnownGodowns.forEach((g) => map.set(g.id, g));
    return map;
  }, [allKnownGodowns]);

  const itemById = useMemo(() => {
    const map = new Map<string, InventoryItemRecord>();
    items.forEach((it) => map.set(it.id, it));
    return map;
  }, [items]);

  const { balanceMap } = useMemo(
    () =>
      computeInventoryBalances({
        godowns: allKnownGodowns,
        items,
        stockEntries,
        transfers,
        allocations,
        exclude: editingRecord
          ? { kind: 'transfer', id: editingRecord.id }
          : undefined,
      }),
    [allKnownGodowns, items, stockEntries, transfers, allocations, editingRecord]
  );

  const sourceGodownOptions = useMemo(() => {
    const base = godowns.length > 0 ? godowns : allKnownGodowns;
    return base
      .filter((g) => {
        if (g.status === 'Inactive' && g.id !== fromGodownId) return false;
        if (fromProjectFilter && g.projectId !== fromProjectFilter && g.id !== fromGodownId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [godowns, allKnownGodowns, fromGodownId, fromProjectFilter]);

  const destGodownOptions = useMemo(() => {
    return allKnownGodowns
      .filter((g) => {
        if (g.id === fromGodownId) return false;
        if (g.status === 'Inactive' && g.id !== toGodownId) return false;
        if (toProjectFilter && g.projectId !== toProjectFilter && g.id !== toGodownId) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allKnownGodowns, fromGodownId, toGodownId, toProjectFilter]);

  const sourceProjectsList = useMemo(() => {
    const seen = new Map<string, string>();
    (godowns.length > 0 ? godowns : allKnownGodowns).forEach((g) => {
      if (g.projectId) seen.set(g.projectId, g.projectName || g.projectId);
    });
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [godowns, allKnownGodowns]);

  const destProjectsList = useMemo(() => {
    const seen = new Map<string, string>();
    projects.forEach((p) => seen.set(p.id, p.name));
    allKnownGodowns.forEach((g) => {
      if (g.projectId && !seen.has(g.projectId)) {
        seen.set(g.projectId, g.projectName || g.projectId);
      }
    });
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [projects, allKnownGodowns]);

  // Items available in selected From Godown (or full item list if editing)
  const itemsWithSourceBalance = useMemo(() => {
    return items
      .map((it) => {
        const available = fromGodownId
          ? getGodownItemAvailableQty(balanceMap, fromGodownId, it.id)
          : 0;
        return { item: it, available };
      })
      .filter(({ item: it, available }) => {
        if (it.id === itemId) return true;
        if (it.status === 'Inactive') return false;
        return !fromGodownId || available > 0;
      })
      .sort((a, b) => b.available - a.available || a.item.itemName.localeCompare(b.item.itemName));
  }, [items, fromGodownId, balanceMap, itemId]);

  const selectedFromGodown = fromGodownId ? godownById.get(fromGodownId) : undefined;
  const selectedToGodown = toGodownId ? godownById.get(toGodownId) : undefined;
  const selectedItem = itemId ? itemById.get(itemId) : undefined;
  const isFixedAsset = selectedItem?.itemCategory === 'Fixed Asset';

  const availableInSource =
    fromGodownId && itemId
      ? getGodownItemAvailableQty(balanceMap, fromGodownId, itemId)
      : 0;

  useEffect(() => {
    if (isFixedAsset) {
      setQuantity('1');
      if (!editingRecord && selectedItem) {
        setAssetCondition(selectedItem.assetCondition || 'Working');
        if (!newCustodian) {
          setNewCustodian(selectedToGodown?.storeInchargeName || selectedItem.assignedCustodian || '');
        }
      }
    }
  }, [isFixedAsset, selectedItem, selectedToGodown, editingRecord, newCustodian]);

  // Auto-suggest Transfer Type when godowns change
  useEffect(() => {
    if (editingRecord || !selectedFromGodown || !selectedToGodown) return;
    if (
      selectedFromGodown.projectId &&
      selectedToGodown.projectId &&
      selectedFromGodown.projectId !== selectedToGodown.projectId
    ) {
      setTransferType('Project to Project');
    } else if (
      (selectedFromGodown.locationScopeType === 'Office Level' &&
        selectedToGodown.locationScopeType !== 'Office Level') ||
      ((selectedFromGodown.godownType === 'Project Office Main Store' ||
        selectedFromGodown.godownType === 'Block Store') &&
        (selectedToGodown.godownType === 'Cluster Sub-Store' ||
          selectedToGodown.godownType === 'Village Storage Point'))
    ) {
      setTransferType('Office to Village / Store');
    } else {
      setTransferType('Store to Store');
    }
  }, [editingRecord, selectedFromGodown, selectedToGodown]);

  const resetForm = () => {
    setEditingRecord(null);
    setTransferType('Office to Village / Store');
    setTransferDate(new Date().toISOString().slice(0, 10));
    setChallanRefNo('');
    setFromProjectFilter('');
    setFromGodownId('');
    setToProjectFilter('');
    setToGodownId('');
    setItemId('');
    setQuantity('1');
    setNewCustodian('');
    setAssetCondition('Working');
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setRemarks('');
    setFormError(null);
  };

  const handleEdit = (tr: InventoryTransferRecord) => {
    setEditingRecord(tr);
    setTransferType(tr.transferType || 'Office to Village / Store');
    setTransferDate(tr.transferDate || new Date().toISOString().slice(0, 10));
    setChallanRefNo(tr.challanRefNo || '');
    setFromProjectFilter('');
    setFromGodownId(tr.fromGodownId || '');
    setToProjectFilter('');
    setToGodownId(tr.toGodownId || '');
    setItemId(tr.itemId || '');
    setQuantity(String(tr.quantity || 1));
    setNewCustodian(tr.newCustodian || '');
    setAssetCondition(tr.assetCondition || 'Working');
    setCostAllocation({
      costCategoryId: tr.costCategoryId || '',
      costCategoryName: tr.costCategoryName || '',
      costCentreId: tr.costCentreId || '',
      costCentreName: tr.costCentreName || '',
    });
    setRemarks(tr.remarks || '');
    setFormError(null);
    setSuccessNote(null);
    onShowEntryForm?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNote(null);

    if (!selectedFromGodown || !selectedToGodown) {
      setFormError('Please select both Source Godown and Destination Godown.');
      return;
    }
    if (selectedFromGodown.id === selectedToGodown.id) {
      setFormError('Source Godown and Destination Godown cannot be the same.');
      return;
    }
    if (!selectedItem) {
      setFormError('Please select an Item or Fixed Asset to transfer.');
      return;
    }
    if (!transferDate) {
      setFormError('Transfer Date is required.');
      return;
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Transfer Quantity must be greater than zero.');
      return;
    }
    if (selectedItem.itemCategory === 'Fixed Asset' && qty !== 1) {
      setFormError('Fixed Asset transfer quantity must be 1.');
      return;
    }
    if (qty > availableInSource) {
      setFormError(
        `Insufficient stock in "${selectedFromGodown.name}" for "${selectedItem.itemName}". Available: ${formatQty(availableInSource)} ${selectedItem.unit}, Requested: ${formatQty(qty)} ${selectedItem.unit}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const destIsOffice = selectedToGodown.locationScopeType === 'Office Level';
      const payload: InventoryTransferRecord = {
        ...(editingRecord || {}),
        id: editingRecord?.id || generateId(),
        createdAt: editingRecord?.createdAt || new Date().toISOString(),
        organizationId:
          selectedFromGodown.organizationId ||
          selectedToGodown.organizationId ||
          activeOrganization?.id ||
          undefined,
        organizationName:
          selectedFromGodown.organizationName ||
          selectedToGodown.organizationName ||
          activeOrganization?.name ||
          undefined,
        projectId: selectedFromGodown.projectId || '',
        projectName: selectedFromGodown.projectName || '',
        locationScopeType: destIsOffice ? 'Office Level' : 'Project Village',
        officeLevelType: destIsOffice ? selectedToGodown.officeLevelType || '' : '',
        officeId: destIsOffice ? selectedToGodown.officeId || '' : '',
        officeName: destIsOffice ? selectedToGodown.officeName || '' : '',
        officeAddress: destIsOffice ? selectedToGodown.officeAddress || '' : '',
        stateName: selectedToGodown.stateName || selectedFromGodown.stateName || undefined,
        districtName:
          selectedToGodown.districtName || selectedFromGodown.districtName || undefined,
        tehsilName: selectedToGodown.tehsilName || selectedFromGodown.tehsilName || undefined,
        blockName: selectedToGodown.blockName || selectedFromGodown.blockName || undefined,
        clusterName: destIsOffice
          ? undefined
          : selectedToGodown.clusterName || selectedFromGodown.clusterName || undefined,
        villageName: destIsOffice
          ? undefined
          : selectedToGodown.villageName ||
            selectedToGodown.village ||
            selectedFromGodown.villageName ||
            undefined,
        village: destIsOffice
          ? ''
          : selectedToGodown.village ||
            selectedToGodown.villageName ||
            selectedFromGodown.village ||
            '',
        transferDate,
        challanRefNo: (
          challanRefNo.trim() ||
          editingRecord?.challanRefNo ||
          nextChallanNo(transfers.length)
        ).toUpperCase(),
        transferType,
        fromProjectId: selectedFromGodown.projectId || '',
        fromProjectName: selectedFromGodown.projectName || '',
        fromGodownId: selectedFromGodown.id,
        fromGodownName: selectedFromGodown.name,
        toProjectId: selectedToGodown.projectId || '',
        toProjectName: selectedToGodown.projectName || '',
        toGodownId: selectedToGodown.id,
        toGodownName: selectedToGodown.name,
        toVillage: selectedToGodown.village || selectedToGodown.villageName || '',
        itemId: selectedItem.id,
        itemCode: selectedItem.itemCode,
        itemName: selectedItem.itemName,
        itemCategory: selectedItem.itemCategory,
        unit: selectedItem.unit,
        assetTagSerialNo: selectedItem.assetTagSerialNo || '',
        quantity: qty,
        newCustodian: isFixedAsset
          ? newCustodian.trim() || selectedToGodown.storeInchargeName || ''
          : '',
        assetCondition: isFixedAsset ? assetCondition : 'Working',
        remarks: remarks.trim(),
        costCategoryId: costAllocation.costCategoryId || undefined,
        costCategoryName: costAllocation.costCategoryName || undefined,
        costCentreId: costAllocation.costCentreId || undefined,
        costCentreName: costAllocation.costCentreName || undefined,
      };

      if (editingRecord) {
        await onUpdate(payload);
        setSuccessNote(
          `Updated transfer "${payload.challanRefNo}" (${payload.fromGodownName} → ${payload.toGodownName}).`
        );
      } else {
        await onAdd(payload);
        setSuccessNote(
          `Shifted ${formatQty(payload.quantity)} ${payload.unit} of "${payload.itemName}" from "${payload.fromGodownName}" to "${payload.toGodownName}" (Challan: ${payload.challanRefNo}).`
        );
      }
      resetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to complete stock/asset transfer.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await onDelete(deleteTarget.id);
    if (editingRecord?.id === deleteTarget.id) resetForm();
    setDeleteTarget(null);
  };

  const filteredTransfers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...transfers]
      .filter((tr) => {
        if (filterType !== 'ALL' && tr.transferType !== filterType) return false;
        const fromG = tr.fromGodownId ? godownById.get(tr.fromGodownId) : undefined;
        const toG = tr.toGodownId ? godownById.get(tr.toGodownId) : undefined;
        const destScope = tr.locationScopeType || toG?.locationScopeType || 'Project Village';
        const destLvl = tr.officeLevelType || toG?.officeLevelType || '';
        const srcScope = fromG?.locationScopeType || 'Project Village';
        const srcLvl = fromG?.officeLevelType || '';
        if (filterLocationScope === 'Project Village') {
          if (destScope === 'Office Level' && srcScope === 'Office Level') return false;
        } else if (filterLocationScope === 'Office Level') {
          if (destScope !== 'Office Level' && srcScope !== 'Office Level') return false;
        } else if (filterLocationScope !== 'ALL') {
          if (
            !(destScope === 'Office Level' && destLvl === filterLocationScope) &&
            !(srcScope === 'Office Level' && srcLvl === filterLocationScope)
          ) {
            return false;
          }
        }
        if (!q) return true;
        return [
          tr.challanRefNo,
          tr.fromProjectName,
          tr.fromGodownName,
          tr.toProjectName,
          tr.toGodownName,
          tr.toVillage,
          tr.officeLevelType,
          tr.officeName,
          fromG?.officeLevelType,
          fromG?.officeName,
          toG?.officeLevelType,
          toG?.officeName,
          tr.itemCode,
          tr.itemName,
          tr.assetTagSerialNo,
          tr.newCustodian,
          tr.costCentreName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.transferDate || '').localeCompare(a.transferDate || ''));
  }, [transfers, filterType, filterLocationScope, godownById, searchQuery]);

  const buildExportRows = () =>
    filteredTransfers.map((tr, idx) => {
      const fromG = tr.fromGodownId ? godownById.get(tr.fromGodownId) : undefined;
      const toG = tr.toGodownId ? godownById.get(tr.toGodownId) : undefined;
      return {
        'S.No': idx + 1,
        'Transfer Date': tr.transferDate,
        'Challan / Ref No.': tr.challanRefNo || '—',
        'Transfer Type': tr.transferType,
        'From Project': tr.fromProjectName || '—',
        'From Godown': tr.fromGodownName,
        'From Location Scope': fromG ? formatTransferGodownScope(fromG) : '—',
        'To Project': tr.toProjectName || '—',
        'To Godown': tr.toGodownName,
        'To Location Scope':
          tr.locationScopeType === 'Office Level'
            ? `${tr.officeLevelType || 'Office Level'}: ${tr.officeName || '—'}`
            : toG
              ? formatTransferGodownScope(toG)
              : tr.toVillage || '—',
        'To Village': tr.toVillage || '—',
        'Item Code': tr.itemCode || '—',
        'Item / Asset': tr.itemName,
        Category: tr.itemCategory,
        'Asset Tag': tr.assetTagSerialNo || '—',
        Quantity: tr.quantity,
        Unit: tr.unit,
        'New Custodian': tr.newCustodian || '—',
        'Asset Condition': tr.itemCategory === 'Fixed Asset' ? tr.assetCondition : '—',
        'Cost Category': tr.costCategoryName || '—',
        'Cost Centre': tr.costCentreName || '—',
        Remarks: tr.remarks || '',
      };
    });

  const qtyNum = Number(quantity) || 0;
  const remainingAfterTransfer =
    fromGodownId && itemId ? Math.max(0, availableInSource - qtyNum) : 0;
  const exceedsStock = Boolean(fromGodownId && itemId && qtyNum > availableInSource);

  return (
    <div className="space-y-5">
      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Stock &amp; Asset Transfers</span>
            <ArrowLeftRight className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
            {transfers.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Challan-tracked godown shifting
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Office → Village / Store Shifts</span>
            <Warehouse className="w-4 h-4 text-teal-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-teal-700 tabular-nums font-mono">
            {transfers.filter((t) => t.transferType === 'Office to Village / Store').length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Main store dispatches to cluster/village stores
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Project-to-Project Shifts</span>
            <ArrowRight className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums font-mono">
            {transfers.filter((t) => t.transferType === 'Project to Project').length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Cross-project material &amp; fixed asset transfers
          </div>
        </div>
      </div>

      {/* TRANSFER FORM */}
      {!hideEntryForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#8AAEF7] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ArrowLeftRight className="w-5 h-5 text-blue-950" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingRecord
                    ? `Edit Stock / Asset Transfer — ${editingRecord.challanRefNo}`
                    : 'Stock & Fixed Asset Transfer (Office ↔ Village Store / Project ↔ Project)'}
                </h3>
                <p className="text-[11px] text-slate-700">
                  Source Godown stock deducts and Destination Godown stock increases automatically upon save. Transfers exceeding available balance are blocked.
                </p>
              </div>
            </div>

            {editingRecord && (
              <button
                type="button"
                onClick={resetForm}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4">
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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Transfer Type *
                </label>
                <select
                  value={transferType}
                  onChange={(e) => setTransferType(e.target.value as InventoryTransferType)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {TRANSFER_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Transfer Date *
                </label>
                <input
                  type="date"
                  required
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Challan / Gate Pass Ref No.
                </label>
                <input
                  type="text"
                  value={challanRefNo}
                  onChange={(e) => setChallanRefNo(e.target.value)}
                  placeholder={nextChallanNo(transfers.length)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* SOURCE -> DESTINATION PANEL */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="text-xs font-bold text-slate-800 flex items-center justify-between gap-2">
                  <span>1. Source (From Project &amp; Godown)</span>
                  {selectedFromGodown && (
                    <span className="text-[11px] font-medium text-slate-600 truncate">
                      {formatTransferGodownScope(selectedFromGodown)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Filter From Project
                    </label>
                    <select
                      value={fromProjectFilter}
                      onChange={(e) => {
                        setFromProjectFilter(e.target.value);
                        setFromGodownId('');
                      }}
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">All Accessible Projects</option>
                      {sourceProjectsList.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      From Godown / Store *
                    </label>
                    <select
                      required
                      value={fromGodownId}
                      onChange={(e) => {
                        setFromGodownId(e.target.value);
                        if (e.target.value === toGodownId) setToGodownId('');
                      }}
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">-- Select Source Godown --</option>
                      {sourceGodownOptions.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.code ? `${g.code} — ` : ''}
                          {g.name} ({formatTransferGodownScope(g)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/40 space-y-3">
                <div className="text-xs font-bold text-blue-950 flex items-center justify-between gap-2">
                  <span>2. Destination (To Project &amp; Godown)</span>
                  {selectedToGodown && (
                    <span className="text-[11px] font-medium text-blue-700 truncate">
                      {formatTransferGodownScope(selectedToGodown)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Filter To Project
                    </label>
                    <select
                      value={toProjectFilter}
                      onChange={(e) => {
                        setToProjectFilter(e.target.value);
                        setToGodownId('');
                      }}
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">All Projects in Organization</option>
                      {destProjectsList.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      To Godown / Store *
                    </label>
                    <select
                      required
                      value={toGodownId}
                      onChange={(e) => setToGodownId(e.target.value)}
                      className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">-- Select Destination Godown --</option>
                      {destGodownOptions.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.code ? `${g.code} — ` : ''}
                          {g.name} ({formatTransferGodownScope(g)}
                          {g.projectName ? ` · ${g.projectName}` : ''})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* ITEM & QUANTITY */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 items-start">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Item / Fixed Asset to Transfer *
                </label>
                <select
                  required
                  value={itemId}
                  onChange={(e) => setItemId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">
                    {fromGodownId
                      ? '-- Select Stocked Item / Asset --'
                      : '-- Select Source Godown first --'}
                  </option>
                  {itemsWithSourceBalance.map(({ item: it, available }) => (
                    <option key={it.id} value={it.id}>
                      {it.itemCode ? `${it.itemCode} — ` : ''}
                      {it.itemName}
                      {it.assetTagSerialNo ? ` [${it.assetTagSerialNo}]` : ''}
                      {fromGodownId ? ` · Avail: ${formatQty(available)} ${it.unit}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantity ({selectedItem?.unit || 'Unit'}) *
                </label>
                <input
                  type="number"
                  step={isFixedAsset ? '1' : '0.001'}
                  min={isFixedAsset ? '1' : '0.001'}
                  max={isFixedAsset ? '1' : undefined}
                  disabled={isFixedAsset}
                  required
                  value={isFixedAsset ? '1' : quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 disabled:bg-slate-100 ${
                    exceedsStock
                      ? 'border-rose-400 focus:ring-rose-500 bg-rose-50'
                      : 'border-slate-200 focus:ring-blue-500'
                  }`}
                />
                {fromGodownId && itemId && (
                  <p
                    className={`mt-1 text-[11px] font-semibold font-mono ${
                      exceedsStock ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {exceedsStock
                      ? `Exceeds Source Balance (${formatQty(availableInSource)} ${selectedItem?.unit || ''})`
                      : `Avail: ${formatQty(availableInSource)} → After: ${formatQty(remainingAfterTransfer)} ${selectedItem?.unit || ''}`}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Remarks / Vehicle / Handover Note
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Purpose of shifting, carrier details..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {isFixedAsset && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200">
                <div>
                  <label className="block text-xs font-semibold text-indigo-950 mb-1">
                    New Assigned Custodian at Destination
                  </label>
                  <input
                    type="text"
                    value={newCustodian}
                    onChange={(e) => setNewCustodian(e.target.value)}
                    placeholder="Staff / Store In-charge taking custody..."
                    className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-indigo-950 mb-1">
                    Asset Condition at Transfer
                  </label>
                  <select
                    value={assetCondition}
                    onChange={(e) => setAssetCondition(e.target.value as AssetCondition)}
                    className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {ASSET_CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <CostAllocationFields
              value={costAllocation}
              onChange={setCostAllocation}
              costCategories={costCategories}
              costCentres={costCentres}
              organizationId={
                selectedToGodown?.organizationId ||
                selectedFromGodown?.organizationId ||
                activeOrganization?.id
              }
              projectId={selectedToGodown?.projectId || selectedFromGodown?.projectId}
              officeId={selectedToGodown?.officeId || selectedFromGodown?.officeId}
              moduleScope={['All Modules', 'Projects & Activities', 'Finance Only', 'Beneficiary & Inputs']}
              compact={true}
            />

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={resetForm}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="submit"
                disabled={submitting || exceedsStock}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? 'Processing Transfer...'
                    : editingRecord
                      ? 'Update Stock Transfer'
                      : 'Confirm & Shift Stock'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TRANSFER HISTORY TABLE */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-800">
                Stock &amp; Asset Shifting History ({filteredTransfers.length})
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search challan, godown, item, tag..."
                    className="pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 w-56"
                  />
                </div>
              </div>

              <select
                value={filterLocationScope}
                onChange={(e) => setFilterLocationScope(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'ALL' | InventoryTransferType)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">All Transfer Types</option>
                {TRANSFER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => onExportCSV(buildExportRows(), 'Inventory_Transfers_Shifting.csv')}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-blue-600" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  exportInventoryToExcel(
                    [{ name: 'Transfers & Shifting', rows: buildExportRows() }],
                    'Inventory_Transfers_Shifting.xlsx'
                  )
                }
                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700" />
                <span>Excel</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Date &amp; Challan</th>
                  <th className="px-4 py-3">Shift Mode</th>
                  <th className="px-4 py-3">From (Source)</th>
                  <th className="px-4 py-3">To (Destination)</th>
                  <th className="px-4 py-3">Item / Fixed Asset</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3">Cost Allocation</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTransfers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      No stock or asset transfers recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredTransfers.map((tr) => {
                    const fromG = tr.fromGodownId ? godownById.get(tr.fromGodownId) : undefined;
                    const toG = tr.toGodownId ? godownById.get(tr.toGodownId) : undefined;
                    return (
                    <tr key={tr.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {tr.transferDate}
                        </div>
                        <div className="font-mono text-[11px] text-blue-700">
                          {tr.challanRefNo || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-medium">
                          {tr.transferType}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{tr.fromGodownName}</div>
                        <div className="text-[11px] text-slate-500">
                          {tr.fromProjectName || '—'}
                        </div>
                        {fromG?.locationScopeType === 'Office Level' && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">
                            {formatTransferGodownScope(fromG)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-teal-800">{tr.toGodownName}</div>
                        <div className="text-[11px] text-slate-500">
                          {[tr.toProjectName, tr.toVillage].filter(Boolean).join(' · ') || '—'}
                        </div>
                        {(tr.locationScopeType === 'Office Level' ||
                          toG?.locationScopeType === 'Office Level') && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">
                            {tr.officeLevelType || toG?.officeLevelType}:{' '}
                            {tr.officeName || toG?.officeName || '—'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{tr.itemName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {tr.itemCode}
                          {tr.assetTagSerialNo ? ` · Tag: ${tr.assetTagSerialNo}` : ''}
                        </div>
                        {tr.newCustodian && (
                          <div className="text-[10px] text-indigo-700">
                            Custodian: {tr.newCustodian} ({tr.assetCondition})
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-bold text-slate-900">
                        {formatQty(tr.quantity)} {tr.unit}
                      </td>
                      <td className="px-4 py-3">
                        {tr.costCentreName ? (
                          <div>
                            <div className="font-medium text-indigo-800">
                              {tr.costCentreName}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {tr.costCategoryName}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!hideEntryForm && (
                            <button
                              type="button"
                              onClick={() => handleEdit(tr)}
                              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition"
                              title="Edit Transfer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(tr)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-0.5 transition"
                              title="Reverse / Delete Transfer (Arithmetic CAPTCHA Protected)"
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
        </div>
      )}

      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Stock / Asset Transfer"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.challanRefNo || 'Transfer'} — ${deleteTarget.itemName}`
            : ''
        }
        itemSublabel={
          deleteTarget
            ? `${deleteTarget.fromGodownName} → ${deleteTarget.toGodownName} (${formatQty(deleteTarget.quantity)} ${deleteTarget.unit})`
            : ''
        }
        warningMessage="Deleting this transfer will return stock back to the Source Godown and deduct from Destination Godown (blocked if Destination Godown has already consumed/transferred it)."
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
