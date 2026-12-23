/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit2,
  HandHeart,
  MapPin,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  OFFICE_LEVEL_TYPES,
  type Beneficiary,
  type CostAllocationSelection,
  type CostCategoryRecord,
  type CostCentreRecord,
  type InventoryAllocationRecord,
  type InventoryAllocationTargetType,
  type InventoryGodownRecord,
  type InventoryItemRecord,
  type InventoryStockEntryRecord,
  type InventoryTransferRecord,
} from '../../types';
import { generateId } from '../../utils';
import { useAuth } from '../../contexts/AuthContext';
import { usePortalConfig } from '../../contexts/PortalConfigContext';
import {
  ALL_PROJECTS_SCOPE_ID,
  ALL_PROJECTS_SCOPE_LABEL,
  EMPTY_PROJECT_GEO,
  ProjectGeoLinkSelector,
  ProjectGeoSelection,
  useGeoSelectionResolver,
} from '../FormFieldControls';
import CostAllocationFields, { EMPTY_COST_ALLOCATION } from '../CostAllocationFields';
import ArithmeticCaptchaDeleteModal from '../ArithmeticCaptchaDeleteModal';
import CaptchaLockIndicator from '../CaptchaLockIndicator';
import {
  computeInventoryBalances,
  exportInventoryToExcel,
  formatQty,
  getGodownItemAvailableQty,
} from '../../lib/inventoryLedger';

interface InventoryAllocationFormProps {
  allocations: InventoryAllocationRecord[];
  godowns: InventoryGodownRecord[];
  items: InventoryItemRecord[];
  stockEntries: InventoryStockEntryRecord[];
  transfers: InventoryTransferRecord[];
  beneficiaries: Beneficiary[];
  costCategories: CostCategoryRecord[];
  costCentres: CostCentreRecord[];
  onAdd: (record: InventoryAllocationRecord) => void | Promise<void>;
  onUpdate: (record: InventoryAllocationRecord) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

const RECIPIENT_TYPES: InventoryAllocationTargetType[] = [
  'Beneficiary',
  'VDC / SHG',
  'Village',
];

function nextAllocationRef(count: number): string {
  return `ALC-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;
}

function formatAllocationGodownScope(g?: {
  locationScopeType?: string;
  officeLevelType?: string;
  officeName?: string;
  godownType?: string;
  village?: string;
  villageName?: string;
}): string {
  if (!g) return '';
  if (g.locationScopeType === 'Office Level') {
    const off = [g.officeLevelType, g.officeName].filter(Boolean).join(': ');
    return off || 'Office Level';
  }
  return g.villageName || g.village || g.godownType || 'Project Village';
}

export default function InventoryAllocationForm({
  allocations,
  godowns,
  items,
  stockEntries,
  transfers,
  beneficiaries,
  costCategories,
  costCentres,
  onAdd,
  onUpdate,
  onDelete,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: InventoryAllocationFormProps) {
  const { permissions } = useAuth();
  const { activeProject } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();
  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );
  const [editingRecord, setEditingRecord] = useState<InventoryAllocationRecord | null>(null);

  const [handoverDate, setHandoverDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [allocationRefNo, setAllocationRefNo] = useState('');
  const [godownId, setGodownId] = useState('');
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');

  const [recipientType, setRecipientType] =
    useState<InventoryAllocationTargetType>('Beneficiary');
  const [beneficiarySearch, setBeneficiarySearch] = useState('');
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [vdcShgName, setVdcShgName] = useState('');
  const [handoverBy, setHandoverBy] = useState('');
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);
  const [remarks, setRemarks] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterLocationScope, setFilterLocationScope] = useState<string>('ALL');
  const [filterRecipientType, setFilterRecipientType] = useState<
    'ALL' | InventoryAllocationTargetType
  >('ALL');
  const [filterGodownId, setFilterGodownId] = useState('ALL');
  const [deleteTarget, setDeleteTarget] = useState<InventoryAllocationRecord | null>(null);

  useEffect(() => {
    if (!editingRecord) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeProject?.id, editingRecord, resolveGeoSelection]);

  const godownById = useMemo(() => {
    const map = new Map<string, InventoryGodownRecord>();
    godowns.forEach((g) => map.set(g.id, g));
    return map;
  }, [godowns]);

  const itemById = useMemo(() => {
    const map = new Map<string, InventoryItemRecord>();
    items.forEach((it) => map.set(it.id, it));
    return map;
  }, [items]);

  const { balanceMap } = useMemo(
    () =>
      computeInventoryBalances({
        godowns,
        items,
        stockEntries,
        transfers,
        allocations,
        exclude: editingRecord
          ? { kind: 'allocation', id: editingRecord.id }
          : undefined,
      }),
    [godowns, items, stockEntries, transfers, allocations, editingRecord]
  );

  const activeGodowns = useMemo(
    () =>
      godowns
        .filter((g) => g.status !== 'Inactive' || g.id === godownId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [godowns, godownId]
  );

  const itemsInGodown = useMemo(() => {
    return items
      .map((it) => ({
        item: it,
        available: godownId ? getGodownItemAvailableQty(balanceMap, godownId, it.id) : 0,
      }))
      .filter(({ item: it, available }) => {
        if (it.id === itemId) return true;
        if (it.status === 'Inactive') return false;
        return !godownId || available > 0;
      })
      .sort((a, b) => b.available - a.available || a.item.itemName.localeCompare(b.item.itemName));
  }, [items, godownId, balanceMap, itemId]);

  const selectedGodown = godownId ? godownById.get(godownId) : undefined;
  const selectedItem = itemId ? itemById.get(itemId) : undefined;
  const isFixedAsset = selectedItem?.itemCategory === 'Fixed Asset';
  const availableQty =
    godownId && itemId ? getGodownItemAvailableQty(balanceMap, godownId, itemId) : 0;

  useEffect(() => {
    if (isFixedAsset) {
      setQuantity('1');
    }
  }, [isFixedAsset]);

  // Filtered beneficiaries for searchable dropdown
  const matchingBeneficiaries = useMemo(() => {
    const q = beneficiarySearch.trim().toLowerCase();
    const targetVillage = (geo.villageName || '').trim().toLowerCase();
    return beneficiaries
      .filter((b) => {
        if (b.id === selectedBeneficiaryId) return true;
        if (targetVillage && (b.village || '').trim().toLowerCase() !== targetVillage) {
          // If search query is provided, allow searching across all scoped beneficiaries
          if (!q) return false;
        }
        if (!q) return true;
        return [b.uniqueId, b.name, b.fatherHusbandName, b.village, b.mobileNo, b.samagraId]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 120);
  }, [beneficiaries, beneficiarySearch, geo.villageName, selectedBeneficiaryId]);

  const handleGeoChange = (nextGeo: ProjectGeoSelection) => {
    setGeo(nextGeo);
    if (!editingRecord && nextGeo.locationScopeType === 'Office Level' && nextGeo.officeId) {
      const match = activeGodowns.find(
        (g) => g.locationScopeType === 'Office Level' && g.officeId === nextGeo.officeId
      );
      if (match) {
        setGodownId(match.id);
      }
    }
  };

  const handleSelectBeneficiary = (bId: string) => {
    setSelectedBeneficiaryId(bId);
    const matched = beneficiaries.find((b) => b.id === bId);
    if (!matched) {
      setRecipientName('');
      return;
    }
    setRecipientName(matched.name);
    setGeo((prev) =>
      resolveGeoSelection({
        ...prev,
        locationScopeType: 'Project Village',
        officeLevelType: '',
        officeId: '',
        officeName: '',
        officeAddress: '',
        organizationId: matched.organizationId || prev.organizationId,
        projectId: matched.projectId || prev.projectId,
        projectName: matched.projectName || prev.projectName,
        stateName: matched.stateName || prev.stateName,
        districtName: matched.districtName || prev.districtName,
        blockName: matched.blockName || prev.blockName,
        clusterName: matched.clusterName || matched.cluster || prev.clusterName,
        gramPanchayat: matched.gramPanchayat || prev.gramPanchayat,
        villageName: matched.village || matched.villageName || prev.villageName,
      })
    );
  };

  const resetForm = () => {
    setEditingRecord(null);
    setHandoverDate(new Date().toISOString().slice(0, 10));
    setAllocationRefNo('');
    setGodownId('');
    setItemId('');
    setQuantity('1');
    setRecipientType('Beneficiary');
    setBeneficiarySearch('');
    setSelectedBeneficiaryId('');
    setRecipientName('');
    setVdcShgName('');
    setHandoverBy('');
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setRemarks('');
    setFormError(null);
  };

  const handleEdit = (al: InventoryAllocationRecord) => {
    setEditingRecord(al);
    setHandoverDate(al.handoverDate || new Date().toISOString().slice(0, 10));
    setAllocationRefNo(al.allocationRefNo || '');
    setGodownId(al.godownId || '');
    setItemId(al.itemId || '');
    setQuantity(String(al.quantity || 1));
    setRecipientType(al.recipientType || 'Beneficiary');
    setSelectedBeneficiaryId(al.beneficiaryId || '');
    setRecipientName(al.recipientName || '');
    setVdcShgName(al.vdcShgName || '');
    setHandoverBy(al.handoverBy || '');
    setCostAllocation({
      costCategoryId: al.costCategoryId || '',
      costCategoryName: al.costCategoryName || '',
      costCentreId: al.costCentreId || '',
      costCentreName: al.costCentreName || '',
    });
    setRemarks(al.remarks || '');
    setGeo(
      resolveGeoSelection({
        organizationId: al.organizationId || '',
        organizationName: al.organizationName || '',
        projectId: al.projectId || '',
        projectName: al.projectName || '',
        locationScopeType: al.locationScopeType === 'Office Level' ? 'Office Level' : 'Project Village',
        officeLevelType: al.officeLevelType || '',
        officeId: al.officeId || '',
        officeName: al.officeName || '',
        officeAddress: al.officeAddress || '',
        stateName: al.stateName || '',
        districtName: al.districtName || '',
        tehsilName: al.tehsilName || '',
        blockName: al.blockName || '',
        clusterName: al.clusterName || '',
        gramPanchayat: al.gramPanchayat || '',
        villageName: al.villageName || al.village || '',
      })
    );
    setFormError(null);
    setSuccessNote(null);
    onShowEntryForm?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNote(null);

    if (!selectedGodown) {
      setFormError('Please select a Source Godown / Store.');
      return;
    }
    if (!selectedItem) {
      setFormError('Please select an Item or Fixed Asset to distribute.');
      return;
    }
    if (!handoverDate) {
      setFormError('Handover Date is required.');
      return;
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Allocation Quantity must be greater than zero.');
      return;
    }
    if (selectedItem.itemCategory === 'Fixed Asset' && qty !== 1) {
      setFormError('Fixed Asset allocation quantity must be 1.');
      return;
    }
    if (qty > availableQty) {
      setFormError(
        `Insufficient stock in "${selectedGodown.name}" for "${selectedItem.itemName}". Available: ${formatQty(availableQty)} ${selectedItem.unit}, Requested: ${formatQty(qty)} ${selectedItem.unit}.`
      );
      return;
    }

    const isOfficeMode = geo.locationScopeType === 'Office Level';
    if (isOfficeMode && (!geo.officeLevelType || !geo.officeId)) {
      setFormError('Please select both Office Level Type and Office Name for Office Level allocation.');
      return;
    }

    const matchedBeneficiary = selectedBeneficiaryId
      ? beneficiaries.find((b) => b.id === selectedBeneficiaryId)
      : undefined;
    const targetVillage = isOfficeMode
      ? ''
      : geo.villageName || matchedBeneficiary?.village || selectedGodown.village || '';

    if (recipientType === 'Beneficiary' && !matchedBeneficiary && !recipientName.trim()) {
      setFormError('Please select or enter the Beneficiary recipient.');
      return;
    }
    if (recipientType === 'VDC / SHG' && !vdcShgName.trim()) {
      setFormError('Please enter the VDC / SHG Group Name.');
      return;
    }
    if (recipientType === 'Village' && !isOfficeMode && !targetVillage && !recipientName.trim()) {
      setFormError('Please select the target Village.');
      return;
    }

    const resolvedRecipientName =
      recipientType === 'Beneficiary'
        ? matchedBeneficiary?.name || recipientName.trim()
        : recipientType === 'VDC / SHG'
          ? vdcShgName.trim()
          : targetVillage || geo.officeName || recipientName.trim();

    setSubmitting(true);
    try {
      const godownIsOffice = selectedGodown.locationScopeType === 'Office Level';
      const payload: InventoryAllocationRecord = {
        ...(editingRecord || {}),
        id: editingRecord?.id || generateId(),
        createdAt: editingRecord?.createdAt || new Date().toISOString(),
        organizationId: selectedGodown.organizationId || geo.organizationId || undefined,
        organizationName: selectedGodown.organizationName || geo.organizationName || undefined,
        projectId:
          selectedGodown.projectId ||
          geo.projectId ||
          (activeProject?.id ? activeProject.id : ALL_PROJECTS_SCOPE_ID),
        projectName:
          selectedGodown.projectName ||
          geo.projectName ||
          (activeProject?.name ? activeProject.name : ALL_PROJECTS_SCOPE_LABEL),
        locationScopeType: isOfficeMode ? 'Office Level' : 'Project Village',
        officeLevelType: isOfficeMode
          ? geo.officeLevelType || ''
          : godownIsOffice
            ? selectedGodown.officeLevelType || ''
            : '',
        officeId: isOfficeMode
          ? geo.officeId || ''
          : godownIsOffice
            ? selectedGodown.officeId || ''
            : '',
        officeName: isOfficeMode
          ? geo.officeName || ''
          : godownIsOffice
            ? selectedGodown.officeName || ''
            : '',
        officeAddress: isOfficeMode
          ? geo.officeAddress || ''
          : godownIsOffice
            ? selectedGodown.officeAddress || ''
            : '',
        stateName: geo.stateName || selectedGodown.stateName || undefined,
        districtName: geo.districtName || selectedGodown.districtName || undefined,
        tehsilName: geo.tehsilName || selectedGodown.tehsilName || undefined,
        blockName: geo.blockName || selectedGodown.blockName || undefined,
        clusterName: isOfficeMode ? undefined : geo.clusterName || selectedGodown.clusterName || undefined,
        gramPanchayat: isOfficeMode ? undefined : geo.gramPanchayat || undefined,
        villageName: isOfficeMode ? undefined : targetVillage || undefined,
        village: isOfficeMode ? '' : targetVillage,
        handoverDate,
        allocationRefNo: (
          allocationRefNo.trim() ||
          editingRecord?.allocationRefNo ||
          nextAllocationRef(allocations.length)
        ).toUpperCase(),
        godownId: selectedGodown.id,
        godownName: selectedGodown.name,
        itemId: selectedItem.id,
        itemCode: selectedItem.itemCode,
        itemName: selectedItem.itemName,
        itemCategory: selectedItem.itemCategory,
        unit: selectedItem.unit,
        assetTagSerialNo: selectedItem.assetTagSerialNo || '',
        quantity: qty,
        recipientType,
        beneficiaryId:
          recipientType === 'Beneficiary' ? matchedBeneficiary?.id || '' : '',
        beneficiaryUniqueId:
          recipientType === 'Beneficiary' ? matchedBeneficiary?.uniqueId || '' : '',
        recipientName: resolvedRecipientName,
        vdcShgName: recipientType === 'VDC / SHG' ? vdcShgName.trim() : '',
        handoverBy: handoverBy.trim() || selectedGodown.storeInchargeName || '',
        remarks: remarks.trim(),
        costCategoryId: costAllocation.costCategoryId || undefined,
        costCategoryName: costAllocation.costCategoryName || undefined,
        costCentreId: costAllocation.costCentreId || undefined,
        costCentreName: costAllocation.costCentreName || undefined,
      };

      if (editingRecord) {
        await onUpdate(payload);
        setSuccessNote(
          `Updated allocation "${payload.allocationRefNo}" (${payload.recipientName}).`
        );
      } else {
        await onAdd(payload);
        setSuccessNote(
          `Allocated ${formatQty(payload.quantity)} ${payload.unit} of "${payload.itemName}" to ${payload.recipientType}: ${payload.recipientName}.`
        );
      }
      resetForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Village / Beneficiary Allocation.');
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

  const filteredAllocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...allocations]
      .filter((al) => {
        if (filterRecipientType !== 'ALL' && al.recipientType !== filterRecipientType) {
          return false;
        }
        if (filterGodownId !== 'ALL' && al.godownId !== filterGodownId) return false;
        const g = al.godownId ? godownById.get(al.godownId) : undefined;
        const scopeType = al.locationScopeType || g?.locationScopeType || 'Project Village';
        const officeLvl = al.officeLevelType || g?.officeLevelType || '';
        if (filterLocationScope === 'Project Village' && scopeType === 'Office Level') return false;
        if (filterLocationScope === 'Office Level' && scopeType !== 'Office Level') return false;
        if (
          filterLocationScope !== 'ALL' &&
          filterLocationScope !== 'Project Village' &&
          filterLocationScope !== 'Office Level' &&
          (scopeType !== 'Office Level' || officeLvl !== filterLocationScope)
        ) {
          return false;
        }
        if (!q) return true;
        return [
          al.allocationRefNo,
          al.godownName,
          al.officeLevelType,
          al.officeName,
          g?.officeLevelType,
          g?.officeName,
          al.itemCode,
          al.itemName,
          al.assetTagSerialNo,
          al.recipientName,
          al.beneficiaryUniqueId,
          al.vdcShgName,
          al.village,
          al.costCentreName,
          al.handoverBy,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.handoverDate || '').localeCompare(a.handoverDate || ''));
  }, [allocations, filterRecipientType, filterGodownId, filterLocationScope, godownById, searchQuery]);

  const buildExportRows = () =>
    filteredAllocations.map((al, idx) => {
      const g = al.godownId ? godownById.get(al.godownId) : undefined;
      const isOffice = al.locationScopeType === 'Office Level';
      return {
        'S.No': idx + 1,
        'Handover Date': al.handoverDate,
        'Allocation Ref No.': al.allocationRefNo || '—',
        'Source Godown': al.godownName,
        'Source Godown Scope': g ? formatAllocationGodownScope(g) : '—',
        Project: al.projectName || '—',
        'Location Scope': isOffice
          ? `${al.officeLevelType || 'Office Level'}: ${al.officeName || '—'}`
          : al.village || al.villageName
            ? `Village: ${al.village || al.villageName}`
            : 'Project Village',
        Village: al.village || al.villageName || '—',
        'Recipient Type': al.recipientType,
        'Recipient / Group Name': al.recipientName || al.vdcShgName || '—',
        'Beneficiary ID': al.beneficiaryUniqueId || '—',
        'Item Code': al.itemCode || '—',
        'Item / Asset': al.itemName,
        Category: al.itemCategory,
        'Asset Tag': al.assetTagSerialNo || '—',
        Quantity: al.quantity,
        Unit: al.unit,
        'Handover By': al.handoverBy || '—',
        'Cost Category': al.costCategoryName || '—',
        'Cost Centre': al.costCentreName || '—',
        Remarks: al.remarks || '',
      };
    });

  const qtyNum = Number(quantity) || 0;
  const exceedsStock = Boolean(godownId && itemId && qtyNum > availableQty);
  const remainingAfterAlloc =
    godownId && itemId ? Math.max(0, availableQty - qtyNum) : 0;

  return (
    <div className="space-y-5">
      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Allocations / Distributions</span>
            <HandHeart className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
            {allocations.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Recorded field material &amp; asset handovers
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Beneficiary Handovers</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-blue-700 tabular-nums font-mono">
            {allocations.filter((a) => a.recipientType === 'Beneficiary').length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Individual farmer / household allocations
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Village &amp; VDC / SHG Issues</span>
            <MapPin className="w-4 h-4 text-teal-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-teal-700 tabular-nums font-mono">
            {allocations.filter((a) => a.recipientType !== 'Beneficiary').length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Community, SHG &amp; village institution support
          </div>
        </div>
      </div>

      {/* ALLOCATION ENTRY FORM */}
      {!hideEntryForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#8AAEF7] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <HandHeart className="w-5 h-5 text-blue-950" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingRecord
                    ? `Edit Village / Beneficiary Allocation — ${editingRecord.allocationRefNo}`
                    : 'Village, VDC/SHG & Beneficiary Material Allocation'}
                </h3>
                <p className="text-[11px] text-slate-700">
                  Issue seeds, inputs, equipment, or assets from a Godown directly to a Village, VDC/SHG, or registered Beneficiary with Cost Centre linkage.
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
            <ProjectGeoLinkSelector
              value={geo}
              onChange={handleGeoChange}
              compact={true}
              allowScopeAllOptions={true}
              enableOfficeScope={true}
              allowAllProjectsInOfficeMode={true}
              requiredFields={{
                stateName: false,
                districtName: false,
                blockName: false,
                villageName:
                  geo.locationScopeType !== 'Office Level' && recipientType === 'Village',
              }}
            />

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

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Handover Date *
                </label>
                <input
                  type="date"
                  required
                  value={handoverDate}
                  onChange={(e) => setHandoverDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Allocation / Slip Ref No.
                </label>
                <input
                  type="text"
                  value={allocationRefNo}
                  onChange={(e) => setAllocationRefNo(e.target.value)}
                  placeholder={nextAllocationRef(allocations.length)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Issue From Godown *
                </label>
                <select
                  required
                  value={godownId}
                  onChange={(e) => setGodownId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select Source Godown --</option>
                  {activeGodowns.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.code ? `${g.code} — ` : ''}
                      {g.name} ({formatAllocationGodownScope(g)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Allocate To (Recipient Type) *
                </label>
                <select
                  value={recipientType}
                  onChange={(e) =>
                    setRecipientType(e.target.value as InventoryAllocationTargetType)
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {RECIPIENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 items-start">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Material / Asset to Allocate *
                </label>
                <select
                  required
                  value={itemId}
                  onChange={(e) => setItemId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">
                    {godownId
                      ? '-- Select Stocked Item / Asset --'
                      : '-- Select Source Godown first --'}
                  </option>
                  {itemsInGodown.map(({ item: it, available }) => (
                    <option key={it.id} value={it.id}>
                      {it.itemCode ? `${it.itemCode} — ` : ''}
                      {it.itemName}
                      {it.assetTagSerialNo ? ` [${it.assetTagSerialNo}]` : ''}
                      {godownId ? ` · Avail: ${formatQty(available)} ${it.unit}` : ''}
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
                {godownId && itemId && (
                  <p
                    className={`mt-1 text-[11px] font-semibold font-mono ${
                      exceedsStock ? 'text-rose-600' : 'text-emerald-700'
                    }`}
                  >
                    {exceedsStock
                      ? `Exceeds Godown Balance (${formatQty(availableQty)} ${selectedItem?.unit || ''})`
                      : `Avail: ${formatQty(availableQty)} → After: ${formatQty(remainingAfterAlloc)} ${selectedItem?.unit || ''}`}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Handover By (Staff Name)
                </label>
                <input
                  type="text"
                  value={handoverBy}
                  onChange={(e) => setHandoverBy(e.target.value)}
                  placeholder={selectedGodown?.storeInchargeName || 'Field Coordinator / Store Lead'}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* RECIPIENT PICKER */}
            {recipientType === 'Beneficiary' && (
              <div className="p-3.5 rounded-xl bg-blue-50/40 border border-blue-200 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-blue-950 mb-1">
                      Search Registered Beneficiary
                    </label>
                    <input
                      type="text"
                      value={beneficiarySearch}
                      onChange={(e) => setBeneficiarySearch(e.target.value)}
                      placeholder="Type name, BEN-ID, mobile, or village..."
                      className="w-full px-3 py-2 border border-blue-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-blue-950 mb-1">
                      Select Beneficiary *
                    </label>
                    <select
                      value={selectedBeneficiaryId}
                      onChange={(e) => handleSelectBeneficiary(e.target.value)}
                      className="w-full px-3 py-2 border border-blue-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">-- Pick Beneficiary (or enter manually) --</option>
                      {matchingBeneficiaries.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.uniqueId}) — {b.village}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-blue-950 mb-1">
                      Recipient Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={recipientName}
                      onChange={(e) => setRecipientName(e.target.value)}
                      placeholder="Auto-filled or manual farmer name..."
                      className="w-full px-3 py-2 border border-blue-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            )}

            {recipientType === 'VDC / SHG' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 p-3.5 rounded-xl bg-teal-50/40 border border-teal-200">
                <div>
                  <label className="block text-xs font-semibold text-teal-950 mb-1">
                    VDC / SHG / FPO Group Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={vdcShgName}
                    onChange={(e) => setVdcShgName(e.target.value)}
                    placeholder="e.g. Maa Narmada SHG / Sukhram VDC"
                    className="w-full px-3 py-2 border border-teal-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-teal-950 mb-1">
                    Group Representative / Contact
                  </label>
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="President / Secretary name..."
                    className="w-full px-3 py-2 border border-teal-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Distribution Remarks / Purpose
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Season/scheme note, acknowledgement signed, demo plot reference..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <CostAllocationFields
              value={costAllocation}
              onChange={setCostAllocation}
              costCategories={costCategories}
              costCentres={costCentres}
              organizationId={selectedGodown?.organizationId || geo.organizationId}
              projectId={selectedGodown?.projectId || geo.projectId}
              officeId={selectedGodown?.officeId || geo.officeId}
              moduleScope={['All Modules', 'Beneficiary & Inputs', 'Projects & Activities', 'Finance Only']}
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
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? 'Saving Allocation...'
                    : editingRecord
                      ? 'Update Allocation'
                      : 'Record Allocation'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ALLOCATION REGISTER TABLE */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <HandHeart className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-800">
                Village &amp; Beneficiary Allocation Register ({filteredAllocations.length})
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
                    placeholder="Search recipient, village, item, ref..."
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
                value={filterRecipientType}
                onChange={(e) =>
                  setFilterRecipientType(
                    e.target.value as 'ALL' | InventoryAllocationTargetType
                  )
                }
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">All Recipient Types</option>
                {RECIPIENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={filterGodownId}
                onChange={(e) => setFilterGodownId(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">All Godowns</option>
                {godowns.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => onExportCSV(buildExportRows(), 'Inventory_Village_Beneficiary_Allocations.csv')}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-blue-600" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  exportInventoryToExcel(
                    [{ name: 'Allocations Register', rows: buildExportRows() }],
                    'Inventory_Village_Beneficiary_Allocations.xlsx'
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
                  <th className="px-4 py-3">Date &amp; Ref No.</th>
                  <th className="px-4 py-3">Source Godown</th>
                  <th className="px-4 py-3">Recipient &amp; Village</th>
                  <th className="px-4 py-3">Item / Asset</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3">Cost Allocation</th>
                  <th className="px-4 py-3">Handover By</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredAllocations.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                      No village or beneficiary allocations recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredAllocations.map((al) => {
                    const srcG = al.godownId ? godownById.get(al.godownId) : undefined;
                    const isOfficeRec = al.locationScopeType === 'Office Level';
                    return (
                    <tr key={al.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {al.handoverDate}
                        </div>
                        <div className="font-mono text-[11px] text-emerald-700">
                          {al.allocationRefNo || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{al.godownName}</div>
                        <div className="text-[11px] text-slate-500">
                          {al.projectName || '—'}
                        </div>
                        {srcG?.locationScopeType === 'Office Level' && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">
                            {formatAllocationGodownScope(srcG)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold">
                            {al.recipientType}
                          </span>
                          <span className="font-semibold text-slate-900">
                            {al.recipientType === 'VDC / SHG'
                              ? al.vdcShgName || al.recipientName
                              : al.recipientName || al.village}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {al.beneficiaryUniqueId ? `${al.beneficiaryUniqueId} · ` : ''}
                          {isOfficeRec
                            ? [al.officeLevelType, al.officeName].filter(Boolean).join(': ')
                            : al.village || al.villageName || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{al.itemName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {al.itemCode}
                          {al.assetTagSerialNo ? ` · Tag: ${al.assetTagSerialNo}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-bold text-rose-700">
                        -{formatQty(al.quantity)} {al.unit}
                      </td>
                      <td className="px-4 py-3">
                        {al.costCentreName ? (
                          <div>
                            <div className="font-medium text-indigo-800">
                              {al.costCentreName}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {al.costCategoryName}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {al.handoverBy || '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!hideEntryForm && (
                            <button
                              type="button"
                              onClick={() => handleEdit(al)}
                              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition"
                              title="Edit Allocation"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(al)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-0.5 transition"
                              title="Delete Allocation (Arithmetic CAPTCHA Protected)"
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
        title="Delete Village / Beneficiary Allocation"
        itemLabel={
          deleteTarget
            ? `${deleteTarget.allocationRefNo || 'Allocation'} — ${deleteTarget.itemName}`
            : ''
        }
        itemSublabel={
          deleteTarget
            ? `${deleteTarget.recipientType}: ${deleteTarget.recipientName} · Qty: ${formatQty(deleteTarget.quantity)} ${deleteTarget.unit}`
            : ''
        }
        warningMessage="Deleting this allocation will restore the issued quantity back into the Source Godown stock."
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
