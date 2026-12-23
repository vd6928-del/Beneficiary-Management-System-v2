/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Box,
  CheckCircle2,
  Download,
  Edit2,
  Laptop,
  Package,
  PlusCircle,
  Power,
  RotateCcw,
  Save,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import CaptchaLockIndicator from '../CaptchaLockIndicator';
import {
  OFFICE_LEVEL_TYPES,
  type AssetCondition,
  type CostAllocationSelection,
  type CostCategoryRecord,
  type CostCentreRecord,
  type FinancePurchaseOrderRecord,
  type FinanceVendorAccountRecord,
  type FinanceWorkOrderRecord,
  type InventoryAllocationRecord,
  type InventoryGodownRecord,
  type InventoryItemCategory,
  type InventoryItemRecord,
  type InventoryStockEntryRecord,
  type InventoryStockEntryType,
  type InventoryTransferRecord,
  type InventoryUnit,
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
import {
  computeInventoryBalances,
  exportInventoryToExcel,
  formatCurrencyINR,
  formatQty,
} from '../../lib/inventoryLedger';

interface InventoryItemStockInwardProps {
  items: InventoryItemRecord[];
  stockEntries: InventoryStockEntryRecord[];
  godowns: InventoryGodownRecord[];
  transfers: InventoryTransferRecord[];
  allocations: InventoryAllocationRecord[];
  vendors: FinanceVendorAccountRecord[];
  costCategories: CostCategoryRecord[];
  costCentres: CostCentreRecord[];
  workOrders?: FinanceWorkOrderRecord[];
  purchaseOrders?: FinancePurchaseOrderRecord[];
  onAddItem: (record: InventoryItemRecord) => void | Promise<void>;
  onUpdateItem: (record: InventoryItemRecord) => void | Promise<void>;
  onDeleteItem: (id: string) => void | Promise<void>;
  onAddStockEntry: (record: InventoryStockEntryRecord) => void | Promise<void>;
  onUpdateStockEntry: (record: InventoryStockEntryRecord) => void | Promise<void>;
  onDeleteStockEntry: (id: string) => void | Promise<void>;
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
  hideEntryForm?: boolean;
  hideSummaryTable?: boolean;
  onShowEntryForm?: () => void;
}

type CatalogSubTab = 'catalog' | 'inward';

const ITEM_UNITS: InventoryUnit[] = ['Kg', 'Litre', 'Piece', 'Packet', 'Set', 'Meter'];
const ASSET_CONDITIONS: AssetCondition[] = ['Working', 'Under Repair', 'Damaged'];
const ENTRY_TYPES: InventoryStockEntryType[] = ['Purchase / Inward', 'Opening Stock'];

function nextItemCode(count: number, cat: InventoryItemCategory): string {
  const prefix = cat === 'Fixed Asset' ? 'FA' : 'MAT';
  return `${prefix}-${String(count + 1).padStart(4, '0')}`;
}

function formatGodownOptionLabel(g: InventoryGodownRecord): string {
  const base = g.code ? `${g.code} — ${g.name}` : g.name;
  if (g.locationScopeType === 'Office Level') {
    const off = [g.officeLevelType, g.officeName].filter(Boolean).join(': ');
    return `${base} [${off || 'Office Level'}]`;
  }
  const geoPart = g.villageName || g.village || g.projectName || g.godownType;
  return `${base} [${g.godownType}${geoPart ? ` · ${geoPart}` : ''}]`;
}

export default function InventoryItemStockInward({
  items,
  stockEntries,
  godowns,
  transfers,
  allocations,
  vendors,
  costCategories,
  costCentres,
  workOrders = [],
  purchaseOrders = [],
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onAddStockEntry,
  onUpdateStockEntry,
  onDeleteStockEntry,
  onExportCSV,
  hideEntryForm = false,
  hideSummaryTable = false,
  onShowEntryForm,
}: InventoryItemStockInwardProps) {
  const { permissions } = useAuth();
  const { activeOrganization, activeProject } = usePortalConfig();
  const resolveGeoSelection = useGeoSelectionResolver();

  const canDelete = Boolean(permissions?.canDeleteRecords);

  const [activeTab, setActiveTab] = useState<CatalogSubTab>('catalog');
  const [geo, setGeo] = useState<ProjectGeoSelection>(() =>
    resolveGeoSelection(EMPTY_PROJECT_GEO)
  );

  // Catalog Item / Fixed Asset State
  const [editingItem, setEditingItem] = useState<InventoryItemRecord | null>(null);
  const [itemCategory, setItemCategory] = useState<InventoryItemCategory>('Consumable Material');
  const [itemCode, setItemCode] = useState('');
  const [itemName, setItemName] = useState('');
  const [subCategory, setSubCategory] = useState('');
  const [unit, setUnit] = useState<InventoryUnit>('Piece');
  const [assetTagSerialNo, setAssetTagSerialNo] = useState('');
  const [purchaseValue, setPurchaseValue] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [assetCondition, setAssetCondition] = useState<AssetCondition>('Working');
  const [assignedCustodian, setAssignedCustodian] = useState('');
  const [reorderLevel, setReorderLevel] = useState('0');
  const [itemStatus, setItemStatus] = useState<'Active' | 'Inactive'>('Active');
  const [itemDescription, setItemDescription] = useState('');
  const [itemRemarks, setItemRemarks] = useState('');

  // Stock Inward / Opening Stock State
  const [editingEntry, setEditingEntry] = useState<InventoryStockEntryRecord | null>(null);
  const [entryType, setEntryType] = useState<InventoryStockEntryType>('Purchase / Inward');
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [voucherInvoiceNo, setVoucherInvoiceNo] = useState('');
  const [selectedGodownId, setSelectedGodownId] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitRate, setUnitRate] = useState('0');
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [manualVendorName, setManualVendorName] = useState('');
  const [sourceOrderType, setSourceOrderType] = useState<'' | 'PO' | 'WO'>('');
  const [sourceOrderId, setSourceOrderId] = useState('');
  const [sourceOrderNo, setSourceOrderNo] = useState('');
  const [costAllocation, setCostAllocation] =
    useState<CostAllocationSelection>(EMPTY_COST_ALLOCATION);
  const [entryRemarks, setEntryRemarks] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterLocationScope, setFilterLocationScope] = useState<string>('ALL');
  const [filterItemCategory, setFilterItemCategory] = useState<'ALL' | InventoryItemCategory>('ALL');
  const [filterGodownId, setFilterGodownId] = useState('ALL');
  const [filterEntryType, setFilterEntryType] = useState<'ALL' | InventoryStockEntryType>('ALL');

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'item'; record: InventoryItemRecord }
    | { kind: 'entry'; record: InventoryStockEntryRecord }
    | null
  >(null);

  useEffect(() => {
    if (!editingItem && !editingEntry) {
      setGeo((prev) => resolveGeoSelection(prev));
    }
  }, [activeOrganization?.id, activeProject?.id, editingItem, editingEntry, resolveGeoSelection]);

  const { itemTotals } = useMemo(
    () =>
      computeInventoryBalances({
        godowns,
        items,
        stockEntries,
        transfers,
        allocations,
      }),
    [godowns, items, stockEntries, transfers, allocations]
  );

  const activeGodowns = useMemo(
    () =>
      godowns
        .filter((g) => g.status !== 'Inactive' || g.id === selectedGodownId)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [godowns, selectedGodownId]
  );

  const activeItems = useMemo(
    () =>
      items
        .filter((it) => it.status !== 'Inactive' || it.id === selectedItemId)
        .sort((a, b) => a.itemName.localeCompare(b.itemName)),
    [items, selectedItemId]
  );

  const activeVendors = useMemo(
    () =>
      vendors
        .filter((v) => v.status !== 'Blacklisted' && v.status !== 'Inactive')
        .sort((a, b) => (a.tradeName || a.legalName).localeCompare(b.tradeName || b.legalName)),
    [vendors]
  );

  const godownById = useMemo(() => {
    const map = new Map<string, InventoryGodownRecord>();
    godowns.forEach((g) => map.set(g.id, g));
    return map;
  }, [godowns]);

  const { matchingGodowns, otherGodowns } = useMemo(() => {
    const matching: InventoryGodownRecord[] = [];
    const others: InventoryGodownRecord[] = [];
    for (const g of activeGodowns) {
      if (geo.organizationId && g.organizationId && g.organizationId !== geo.organizationId) {
        if (g.id === selectedGodownId) matching.push(g);
        continue;
      }
      const isOfficeMatch =
        geo.locationScopeType === 'Office Level'
          ? Boolean(
              g.locationScopeType === 'Office Level' &&
                (!geo.officeId || g.officeId === geo.officeId) &&
                (!geo.officeLevelType || g.officeLevelType === geo.officeLevelType)
            )
          : Boolean(
              (g.locationScopeType || 'Project Village') !== 'Office Level' &&
                (!geo.projectId ||
                  geo.projectId === ALL_PROJECTS_SCOPE_ID ||
                  g.projectId === geo.projectId ||
                  g.projectId === ALL_PROJECTS_SCOPE_ID)
            );
      if (isOfficeMatch) matching.push(g);
      else others.push(g);
    }
    return { matchingGodowns: matching, otherGodowns: others };
  }, [activeGodowns, geo, selectedGodownId]);

  const scopedPurchaseOrders = useMemo(
    () =>
      purchaseOrders
        .filter((po) => {
          if (po.poStatus === 'Cancelled' && po.id !== sourceOrderId) return false;
          if (geo.organizationId && po.organizationId && po.organizationId !== geo.organizationId) {
            return po.id === sourceOrderId;
          }
          if (
            geo.projectId &&
            geo.projectId !== ALL_PROJECTS_SCOPE_ID &&
            po.projectId &&
            po.projectId !== ALL_PROJECTS_SCOPE_ID &&
            po.projectId !== geo.projectId
          ) {
            return po.id === sourceOrderId;
          }
          return true;
        })
        .sort((a, b) => (b.poDate || '').localeCompare(a.poDate || '')),
    [purchaseOrders, geo.organizationId, geo.projectId, sourceOrderId]
  );

  const scopedWorkOrders = useMemo(
    () =>
      workOrders
        .filter((wo) => {
          if (wo.orderStatus === 'Cancelled' && wo.id !== sourceOrderId) return false;
          if (geo.organizationId && wo.organizationId && wo.organizationId !== geo.organizationId) {
            return wo.id === sourceOrderId;
          }
          if (
            geo.projectId &&
            geo.projectId !== ALL_PROJECTS_SCOPE_ID &&
            wo.projectId &&
            wo.projectId !== ALL_PROJECTS_SCOPE_ID &&
            wo.projectId !== geo.projectId
          ) {
            return wo.id === sourceOrderId;
          }
          return true;
        })
        .sort((a, b) => (b.workOrderDate || '').localeCompare(a.workOrderDate || '')),
    [workOrders, geo.organizationId, geo.projectId, sourceOrderId]
  );

  const itemById = useMemo(() => {
    const map = new Map<string, InventoryItemRecord>();
    items.forEach((it) => map.set(it.id, it));
    return map;
  }, [items]);

  const selectedGodownObj = selectedGodownId ? godownById.get(selectedGodownId) : undefined;
  const selectedItemObj = selectedItemId ? itemById.get(selectedItemId) : undefined;
  const isFixedAssetSelected = selectedItemObj?.itemCategory === 'Fixed Asset';

  useEffect(() => {
    if (isFixedAssetSelected && !editingEntry) {
      setQuantity('1');
      if (selectedItemObj?.purchaseValue && (!unitRate || Number(unitRate) === 0)) {
        setUnitRate(String(selectedItemObj.purchaseValue));
      }
    }
  }, [isFixedAssetSelected, selectedItemObj, editingEntry, unitRate]);

  const computedTotalValue = useMemo(() => {
    const q = Number(quantity) || 0;
    const r = Number(unitRate) || 0;
    return Math.round(q * r * 100) / 100;
  }, [quantity, unitRate]);

  const resetItemForm = () => {
    setEditingItem(null);
    setItemCategory('Consumable Material');
    setItemCode('');
    setItemName('');
    setSubCategory('');
    setUnit('Piece');
    setAssetTagSerialNo('');
    setPurchaseValue('');
    setPurchaseDate('');
    setAssetCondition('Working');
    setAssignedCustodian('');
    setReorderLevel('0');
    setItemStatus('Active');
    setItemDescription('');
    setItemRemarks('');
    setFormError(null);
  };

  const handleGeoChange = (nextGeo: ProjectGeoSelection) => {
    setGeo(nextGeo);
    if (activeTab === 'inward' && !editingEntry) {
      if (nextGeo.locationScopeType === 'Office Level' && nextGeo.officeId) {
        const match = activeGodowns.find(
          (g) => g.locationScopeType === 'Office Level' && g.officeId === nextGeo.officeId
        );
        if (match) {
          setSelectedGodownId(match.id);
        }
      } else if (nextGeo.locationScopeType === 'Project Village' && !selectedGodownId) {
        const match = activeGodowns.find(
          (g) =>
            (g.locationScopeType || 'Project Village') !== 'Office Level' &&
            (!nextGeo.villageName ||
              (g.villageName || g.village || '').toLowerCase() ===
                nextGeo.villageName.toLowerCase()) &&
            (!nextGeo.projectId ||
              nextGeo.projectId === ALL_PROJECTS_SCOPE_ID ||
              g.projectId === nextGeo.projectId)
        );
        if (match) {
          setSelectedGodownId(match.id);
        }
      }
    }
  };

  const handleSelectSourceOrder = (nextId: string) => {
    setSourceOrderId(nextId);
    if (!nextId) {
      setSourceOrderNo('');
      return;
    }
    if (sourceOrderType === 'PO') {
      const po = purchaseOrders.find((p) => p.id === nextId);
      if (po) {
        setSourceOrderNo(po.poNumber || '');
        if (!selectedVendorId && po.vendorId) setSelectedVendorId(po.vendorId);
        if (!selectedGodownId && po.deliveryGodownId) setSelectedGodownId(po.deliveryGodownId);
        if (!costAllocation.costCategoryId && po.costCategoryId) {
          setCostAllocation({
            costCategoryId: po.costCategoryId || '',
            costCategoryName: po.costCategoryName || '',
            costCentreId: po.costCentreId || '',
            costCentreName: po.costCentreName || '',
          });
        }
      }
    } else if (sourceOrderType === 'WO') {
      const wo = workOrders.find((w) => w.id === nextId);
      if (wo) {
        setSourceOrderNo(wo.workOrderNo || '');
        if (!selectedVendorId && wo.vendorId) setSelectedVendorId(wo.vendorId);
        if (!selectedGodownId && wo.linkedGodownId) setSelectedGodownId(wo.linkedGodownId);
        if (!costAllocation.costCategoryId && wo.costCategoryId) {
          setCostAllocation({
            costCategoryId: wo.costCategoryId || '',
            costCategoryName: wo.costCategoryName || '',
            costCentreId: wo.costCentreId || '',
            costCentreName: wo.costCentreName || '',
          });
        }
      }
    }
  };

  const resetEntryForm = () => {
    setEditingEntry(null);
    setEntryType('Purchase / Inward');
    setEntryDate(new Date().toISOString().slice(0, 10));
    setVoucherInvoiceNo('');
    setSelectedGodownId('');
    setSelectedItemId('');
    setQuantity('1');
    setUnitRate('0');
    setSelectedVendorId('');
    setManualVendorName('');
    setSourceOrderType('');
    setSourceOrderId('');
    setSourceOrderNo('');
    setCostAllocation(EMPTY_COST_ALLOCATION);
    setEntryRemarks('');
    setFormError(null);
  };

  const handleEditItem = (it: InventoryItemRecord) => {
    setActiveTab('catalog');
    setEditingItem(it);
    setItemCategory(it.itemCategory || 'Consumable Material');
    setItemCode(it.itemCode || '');
    setItemName(it.itemName || '');
    setSubCategory(it.subCategory || '');
    setUnit(it.unit || 'Piece');
    setAssetTagSerialNo(it.assetTagSerialNo || '');
    setPurchaseValue(it.purchaseValue ? String(it.purchaseValue) : '');
    setPurchaseDate(it.purchaseDate || '');
    setAssetCondition(it.assetCondition || 'Working');
    setAssignedCustodian(it.assignedCustodian || '');
    setReorderLevel(String(it.reorderLevel ?? 0));
    setItemStatus(it.status === 'Inactive' ? 'Inactive' : 'Active');
    setItemDescription(it.description || '');
    setItemRemarks(it.remarks || '');
    setGeo(
      resolveGeoSelection({
        organizationId: it.organizationId || '',
        organizationName: it.organizationName || '',
        projectId: it.projectId || '',
        projectName: it.projectName || '',
        locationScopeType: it.locationScopeType === 'Office Level' ? 'Office Level' : 'Project Village',
        officeLevelType: it.officeLevelType || '',
        officeId: it.officeId || '',
        officeName: it.officeName || '',
        officeAddress: it.officeAddress || '',
        stateName: it.stateName || '',
        districtName: it.districtName || '',
        tehsilName: it.tehsilName || '',
        blockName: it.blockName || '',
        villageName: it.villageName || it.village || '',
      })
    );
    setFormError(null);
    setSuccessNote(null);
    onShowEntryForm?.();
  };

  const handleEditEntry = (entry: InventoryStockEntryRecord) => {
    setActiveTab('inward');
    setEditingEntry(entry);
    setEntryType(entry.entryType || 'Purchase / Inward');
    setEntryDate(entry.entryDate || new Date().toISOString().slice(0, 10));
    setVoucherInvoiceNo(entry.voucherInvoiceNo || '');
    setSelectedGodownId(entry.godownId || '');
    setSelectedItemId(entry.itemId || '');
    setQuantity(String(entry.quantity || 1));
    setUnitRate(String(entry.unitRate || 0));
    setSelectedVendorId(entry.vendorId || '');
    setManualVendorName(entry.vendorId ? '' : entry.vendorName || '');
    setSourceOrderType(entry.sourceOrderType === 'PO' || entry.sourceOrderType === 'WO' ? entry.sourceOrderType : '');
    setSourceOrderId(entry.sourceOrderId || '');
    setSourceOrderNo(entry.sourceOrderNo || '');
    setCostAllocation({
      costCategoryId: entry.costCategoryId || '',
      costCategoryName: entry.costCategoryName || '',
      costCentreId: entry.costCentreId || '',
      costCentreName: entry.costCentreName || '',
    });
    setEntryRemarks(entry.remarks || '');
    setGeo(
      resolveGeoSelection({
        organizationId: entry.organizationId || '',
        organizationName: entry.organizationName || '',
        projectId: entry.projectId || '',
        projectName: entry.projectName || '',
        locationScopeType: entry.locationScopeType === 'Office Level' ? 'Office Level' : 'Project Village',
        officeLevelType: entry.officeLevelType || '',
        officeId: entry.officeId || '',
        officeName: entry.officeName || '',
        officeAddress: entry.officeAddress || '',
        stateName: entry.stateName || '',
        districtName: entry.districtName || '',
        tehsilName: entry.tehsilName || '',
        blockName: entry.blockName || '',
        villageName: entry.villageName || entry.village || '',
      })
    );
    setFormError(null);
    setSuccessNote(null);
    onShowEntryForm?.();
  };

  const handleSubmitItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNote(null);

    const isOfficeMode = geo.locationScopeType === 'Office Level';
    if (isOfficeMode && (!geo.officeLevelType || !geo.officeId)) {
      setFormError('Please select both Office Level Type and Office Name for Office Level item.');
      return;
    }

    const cleanName = itemName.trim();
    if (!cleanName) {
      setFormError('Item / Fixed Asset Name is required.');
      return;
    }

    const cleanTag = assetTagSerialNo.trim().toUpperCase();
    if (itemCategory === 'Fixed Asset' && !cleanTag) {
      setFormError('Asset Tag / Serial No. is required for Fixed Assets.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: InventoryItemRecord = {
        ...(editingItem || {}),
        id: editingItem?.id || generateId(),
        createdAt: editingItem?.createdAt || new Date().toISOString(),
        organizationId: geo.organizationId || undefined,
        organizationName: geo.organizationName || undefined,
        projectId:
          geo.projectId ||
          (activeProject?.id ? activeProject.id : ALL_PROJECTS_SCOPE_ID),
        projectName:
          geo.projectName ||
          (activeProject?.name ? activeProject.name : ALL_PROJECTS_SCOPE_LABEL),
        locationScopeType: isOfficeMode ? 'Office Level' : 'Project Village',
        officeLevelType: isOfficeMode ? geo.officeLevelType || '' : '',
        officeId: isOfficeMode ? geo.officeId || '' : '',
        officeName: isOfficeMode ? geo.officeName || '' : '',
        officeAddress: isOfficeMode ? geo.officeAddress || '' : '',
        stateName: geo.stateName || undefined,
        districtName: geo.districtName || undefined,
        tehsilName: geo.tehsilName || undefined,
        blockName: geo.blockName || undefined,
        villageName: isOfficeMode ? undefined : geo.villageName || undefined,
        village: isOfficeMode ? '' : geo.villageName || '',
        itemCode: (
          itemCode.trim() ||
          editingItem?.itemCode ||
          nextItemCode(items.length, itemCategory)
        ).toUpperCase(),
        itemName: cleanName,
        itemCategory,
        subCategory: subCategory.trim(),
        unit: itemCategory === 'Fixed Asset' ? 'Piece' : unit,
        assetTagSerialNo: itemCategory === 'Fixed Asset' ? cleanTag : '',
        purchaseValue: Math.max(0, Number(purchaseValue) || 0),
        purchaseDate: purchaseDate || '',
        assetCondition: itemCategory === 'Fixed Asset' ? assetCondition : 'Working',
        assignedCustodian: itemCategory === 'Fixed Asset' ? assignedCustodian.trim() : '',
        currentProjectId: editingItem?.currentProjectId || geo.projectId || '',
        currentProjectName: editingItem?.currentProjectName || geo.projectName || '',
        currentGodownId: editingItem?.currentGodownId || '',
        currentGodownName: editingItem?.currentGodownName || '',
        reorderLevel:
          itemCategory === 'Consumable Material'
            ? Math.max(0, Number(reorderLevel) || 0)
            : 0,
        status: itemStatus,
        description: itemDescription.trim(),
        remarks: itemRemarks.trim(),
      };

      if (editingItem) {
        await onUpdateItem(payload);
        setSuccessNote(`Updated ${payload.itemCategory} "${payload.itemName}".`);
      } else {
        await onAddItem(payload);
        setSuccessNote(`Added ${payload.itemCategory} "${payload.itemName}" (${payload.itemCode}).`);
      }
      resetItemForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Item / Fixed Asset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessNote(null);

    const godown = godownById.get(selectedGodownId);
    if (!godown) {
      setFormError('Please select a target Godown / Store.');
      return;
    }
    const item = itemById.get(selectedItemId);
    if (!item) {
      setFormError('Please select an Item or Fixed Asset.');
      return;
    }
    if (!entryDate) {
      setFormError('Inward / Opening Stock Date is required.');
      return;
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Quantity must be greater than zero.');
      return;
    }
    if (item.itemCategory === 'Fixed Asset' && qty !== 1) {
      setFormError('Fixed Asset inward quantity must be 1 per unique Asset Tag / Serial No.');
      return;
    }

    if (entryType === 'Purchase / Inward' && (!costAllocation.costCategoryId || !costAllocation.costCentreId)) {
      setFormError('Cost Category and Cost Centre are compulsory for Purchase / Inward entries.');
      return;
    }

    const godownIsOffice = godown.locationScopeType === 'Office Level';
    const geoIsOffice = geo.locationScopeType === 'Office Level';
    if (!godownIsOffice && geoIsOffice && (!geo.officeLevelType || !geo.officeId)) {
      setFormError('Please select both Office Level Type and Office Name for Office Level stock entry.');
      return;
    }

    const resolvedIsOffice = godownIsOffice || geoIsOffice;
    const resolvedOfficeLevelType = godownIsOffice
      ? godown.officeLevelType || ''
      : geoIsOffice
        ? geo.officeLevelType || ''
        : '';
    const resolvedOfficeId = godownIsOffice
      ? godown.officeId || ''
      : geoIsOffice
        ? geo.officeId || ''
        : '';
    const resolvedOfficeName = godownIsOffice
      ? godown.officeName || ''
      : geoIsOffice
        ? geo.officeName || ''
        : '';
    const resolvedOfficeAddress = godownIsOffice
      ? godown.officeAddress || ''
      : geoIsOffice
        ? geo.officeAddress || ''
        : '';

    const matchedVendor = selectedVendorId
      ? vendors.find((v) => v.id === selectedVendorId)
      : undefined;
    const vendorDisplayName = matchedVendor
      ? matchedVendor.tradeName || matchedVendor.legalName
      : manualVendorName.trim();

    setSubmitting(true);
    try {
      const rate = Math.max(0, Number(unitRate) || 0);
      const payload: InventoryStockEntryRecord = {
        ...(editingEntry || {}),
        id: editingEntry?.id || generateId(),
        createdAt: editingEntry?.createdAt || new Date().toISOString(),
        organizationId: godown.organizationId || geo.organizationId || undefined,
        organizationName: godown.organizationName || geo.organizationName || undefined,
        projectId:
          godown.projectId ||
          geo.projectId ||
          (activeProject?.id ? activeProject.id : ALL_PROJECTS_SCOPE_ID),
        projectName:
          godown.projectName ||
          geo.projectName ||
          (activeProject?.name ? activeProject.name : ALL_PROJECTS_SCOPE_LABEL),
        locationScopeType: resolvedIsOffice ? 'Office Level' : 'Project Village',
        officeLevelType: resolvedOfficeLevelType,
        officeId: resolvedOfficeId,
        officeName: resolvedOfficeName,
        officeAddress: resolvedOfficeAddress,
        stateName: godown.stateName || geo.stateName || undefined,
        districtName: godown.districtName || geo.districtName || undefined,
        tehsilName: godown.tehsilName || geo.tehsilName || undefined,
        blockName: godown.blockName || geo.blockName || undefined,
        clusterName: resolvedIsOffice ? undefined : godown.clusterName || geo.clusterName || undefined,
        villageName: resolvedIsOffice ? undefined : godown.villageName || geo.villageName || undefined,
        village: resolvedIsOffice ? '' : godown.village || godown.villageName || geo.villageName || '',
        entryType,
        entryDate,
        voucherInvoiceNo: voucherInvoiceNo.trim(),
        godownId: godown.id,
        godownName: godown.name,
        itemId: item.id,
        itemCode: item.itemCode,
        itemName: item.itemName,
        itemCategory: item.itemCategory,
        unit: item.unit,
        assetTagSerialNo: item.assetTagSerialNo || '',
        quantity: qty,
        unitRate: rate,
        totalValue: Math.round(qty * rate * 100) / 100,
        vendorId: matchedVendor?.id || '',
        vendorName: entryType === 'Opening Stock' ? vendorDisplayName || 'Opening Balance' : vendorDisplayName,
        sourceOrderType: sourceOrderType || '',
        sourceOrderId: sourceOrderType ? sourceOrderId : '',
        sourceOrderNo: sourceOrderType ? sourceOrderNo.trim() : '',
        remarks: entryRemarks.trim(),
        costCategoryId: costAllocation.costCategoryId || undefined,
        costCategoryName: costAllocation.costCategoryName || undefined,
        costCentreId: costAllocation.costCentreId || undefined,
        costCentreName: costAllocation.costCentreName || undefined,
      };

      if (editingEntry) {
        await onUpdateStockEntry(payload);
        setSuccessNote(`Updated ${payload.entryType} for "${payload.itemName}".`);
      } else {
        await onAddStockEntry(payload);
        setSuccessNote(
          `Recorded ${payload.entryType}: +${formatQty(payload.quantity)} ${payload.unit} of "${payload.itemName}" in "${payload.godownName}".`
        );
      }
      resetEntryForm();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to save Stock Inward entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleItemStatus = async (it: InventoryItemRecord) => {
    const nextStatus = it.status === 'Inactive' ? 'Active' : 'Inactive';
    try {
      await onUpdateItem({ ...it, status: nextStatus });
      setSuccessNote(`"${it.itemName}" marked as ${nextStatus}.`);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update item status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'item') {
      await onDeleteItem(deleteTarget.record.id);
      if (editingItem?.id === deleteTarget.record.id) resetItemForm();
    } else {
      await onDeleteStockEntry(deleteTarget.record.id);
      if (editingEntry?.id === deleteTarget.record.id) resetEntryForm();
    }
    setDeleteTarget(null);
  };

  const matchesScopeFilter = (rec: {
    locationScopeType?: string;
    officeLevelType?: string;
  }) => {
    const scopeType = rec.locationScopeType || 'Project Village';
    if (filterLocationScope === 'Project Village') return scopeType !== 'Office Level';
    if (filterLocationScope === 'Office Level') return scopeType === 'Office Level';
    if (filterLocationScope !== 'ALL') {
      return scopeType === 'Office Level' && rec.officeLevelType === filterLocationScope;
    }
    return true;
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...items]
      .filter((it) => {
        if (filterItemCategory !== 'ALL' && it.itemCategory !== filterItemCategory) return false;
        const currGodown = it.currentGodownId ? godownById.get(it.currentGodownId) : undefined;
        const scopeSrc = currGodown?.locationScopeType ? currGodown : it;
        if (!matchesScopeFilter(scopeSrc)) return false;
        if (!q) return true;
        return [
          it.itemCode,
          it.itemName,
          it.subCategory,
          it.assetTagSerialNo,
          it.assignedCustodian,
          it.currentGodownName,
          it.currentProjectName,
          it.officeLevelType,
          it.officeName,
          currGodown?.officeLevelType,
          currGodown?.officeName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => a.itemName.localeCompare(b.itemName));
  }, [items, filterItemCategory, filterLocationScope, godownById, searchQuery]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...stockEntries]
      .filter((e) => {
        if (filterItemCategory !== 'ALL' && e.itemCategory !== filterItemCategory) return false;
        if (filterGodownId !== 'ALL' && e.godownId !== filterGodownId) return false;
        if (filterEntryType !== 'ALL' && e.entryType !== filterEntryType) return false;
        const g = e.godownId ? godownById.get(e.godownId) : undefined;
        const resolvedScope = e.locationScopeType
          ? { locationScopeType: e.locationScopeType, officeLevelType: e.officeLevelType }
          : g || {};
        if (!matchesScopeFilter(resolvedScope)) return false;
        if (!q) return true;
        return [
          e.voucherInvoiceNo,
          e.sourceOrderNo,
          e.sourceOrderType,
          e.godownName,
          e.itemCode,
          e.itemName,
          e.assetTagSerialNo,
          e.vendorName,
          e.costCentreName,
          e.projectName,
          e.officeLevelType,
          e.officeName,
          g?.officeLevelType,
          g?.officeName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.entryDate || '').localeCompare(a.entryDate || ''));
  }, [
    stockEntries,
    filterItemCategory,
    filterGodownId,
    filterEntryType,
    filterLocationScope,
    godownById,
    searchQuery,
  ]);

  const consumableCount = useMemo(
    () => items.filter((i) => i.itemCategory === 'Consumable Material').length,
    [items]
  );
  const fixedAssetCount = useMemo(
    () => items.filter((i) => i.itemCategory === 'Fixed Asset').length,
    [items]
  );
  const totalInwardValue = useMemo(
    () => stockEntries.reduce((sum, e) => sum + (Number(e.totalValue) || 0), 0),
    [stockEntries]
  );

  const buildExportRows = () => {
    if (activeTab === 'catalog') {
      return filteredItems.map((it, idx) => {
        const stat = itemTotals.get(it.id);
        const currGodown = it.currentGodownId ? godownById.get(it.currentGodownId) : undefined;
        const isOffice =
          (currGodown?.locationScopeType || it.locationScopeType) === 'Office Level';
        const officeLvl = currGodown?.officeLevelType || it.officeLevelType || '';
        const officeNm = currGodown?.officeName || it.officeName || '';
        return {
          'S.No': idx + 1,
          'Item Code': it.itemCode || '—',
          'Item / Asset Name': it.itemName,
          Category: it.itemCategory,
          'Sub-Category': it.subCategory || '—',
          Unit: it.unit,
          'Asset Tag / Serial No.': it.assetTagSerialNo || '—',
          'Purchase Date': it.purchaseDate || '—',
          'Purchase / Base Value': Number(it.purchaseValue || 0).toFixed(2),
          Condition: it.itemCategory === 'Fixed Asset' ? it.assetCondition : '—',
          'Current Custodian': it.assignedCustodian || '—',
          'Current Godown': it.currentGodownName || '—',
          'Location Scope': isOffice ? `${officeLvl || 'Office Level'}: ${officeNm || '—'}` : 'Project Village',
          'Available Qty': stat?.totalAvailableQty || 0,
          Status: it.status,
        };
      });
    }
    return filteredEntries.map((e, idx) => {
      const g = e.godownId ? godownById.get(e.godownId) : undefined;
      const isOffice = (e.locationScopeType || g?.locationScopeType) === 'Office Level';
      const officeLvl = e.officeLevelType || g?.officeLevelType || '';
      const officeNm = e.officeName || g?.officeName || '';
      return {
        'S.No': idx + 1,
        'Entry Type': e.entryType,
        Date: e.entryDate,
        'Voucher / Invoice No.': e.voucherInvoiceNo || '—',
        'PO / WO Number': e.sourceOrderNo
          ? `${e.sourceOrderType ? `${e.sourceOrderType}: ` : ''}${e.sourceOrderNo}`
          : '—',
        Project: e.projectName || '—',
        'Location Scope': isOffice
          ? `${officeLvl || 'Office Level'}: ${officeNm || '—'}`
          : e.village
            ? `Village: ${e.village}`
            : 'Project Village',
        'Office Level': isOffice ? officeLvl || '—' : '—',
        'Office Name': isOffice ? officeNm || '—' : '—',
        Godown: e.godownName,
        'Item Code': e.itemCode || '—',
        'Item / Asset': e.itemName,
        Category: e.itemCategory,
        'Asset Tag': e.assetTagSerialNo || '—',
        Quantity: e.quantity,
        Unit: e.unit,
        'Unit Rate (INR)': Number(e.unitRate || 0).toFixed(2),
        'Total Value (INR)': Number(e.totalValue || 0).toFixed(2),
        Vendor: e.vendorName || '—',
        'Cost Category': e.costCategoryName || '—',
        'Cost Centre': e.costCentreName || '—',
        Remarks: e.remarks || '',
      };
    });
  };

  return (
    <div className="space-y-5">
      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeTab === 'catalog'
              ? 'border-blue-500 ring-2 ring-blue-100'
              : 'border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Consumable Materials</span>
            <Box className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
            {consumableCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Kg, Litre, Piece, Packet, Set, Meter
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          className="text-left bg-white rounded-xl border border-slate-200 hover:border-indigo-300 p-4 shadow-2xs transition"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Fixed Assets Registered</span>
            <Laptop className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums font-mono">
            {fixedAssetCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Unique Asset Tag / Serial tracked
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('inward')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeTab === 'inward'
              ? 'border-emerald-500 ring-2 ring-emerald-100'
              : 'border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Stock Inward / Opening</span>
            <ArrowDownToLine className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums font-mono">
            {stockEntries.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Vouchers &amp; opening balances
          </div>
        </button>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Inward Valuation</span>
            <Package className="w-4 h-4 text-teal-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-teal-700 tabular-nums font-mono">
            {formatCurrencyINR(totalInwardValue)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Cumulative inward &amp; opening stock
          </div>
        </div>
      </div>

      {/* SUB-TAB SWITCHER */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap gap-1.5 shadow-2xs">
        <button
          type="button"
          onClick={() => {
            setActiveTab('catalog');
            setFormError(null);
            setSuccessNote(null);
          }}
          className={`flex-1 min-w-[200px] px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap ${
            activeTab === 'catalog'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          <span>1. Item &amp; Fixed Asset Catalog</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeTab === 'catalog'
                ? 'bg-blue-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {items.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('inward');
            setFormError(null);
            setSuccessNote(null);
          }}
          className={`flex-1 min-w-[200px] px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap ${
            activeTab === 'inward'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>2. Opening Stock &amp; Purchase Inward</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeTab === 'inward'
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {stockEntries.length}
          </span>
        </button>
      </div>

      {/* ENTRY FORM */}
      {!hideEntryForm && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#8AAEF7] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {activeTab === 'catalog' ? (
                <Tag className="w-5 h-5 text-blue-950" />
              ) : (
                <ArrowDownToLine className="w-5 h-5 text-emerald-900" />
              )}
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {activeTab === 'catalog'
                    ? editingItem
                      ? `Edit Catalog Item — ${editingItem.itemName}`
                      : 'Register New Consumable Material or Fixed Asset'
                    : editingEntry
                      ? `Edit Stock Inward — ${editingEntry.itemName}`
                      : 'Record Opening Stock or Purchase / Inward Entry'}
                </h3>
                <p className="text-[11px] text-slate-700">
                  {activeTab === 'catalog'
                    ? 'Create Consumable Materials (with Units) or Fixed Assets (with Asset Tag / Serial No., Purchase Value, Condition, and Custodian).'
                    : 'Receive opening balance or vendor purchases directly into a Project Godown with optional Cost Category / Cost Centre tagging.'}
                </p>
              </div>
            </div>

            {(editingItem || editingEntry) && (
              <button
                type="button"
                onClick={activeTab === 'catalog' ? resetItemForm : resetEntryForm}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel Edit</span>
              </button>
            )}
          </div>

          <form
            onSubmit={activeTab === 'catalog' ? handleSubmitItem : handleSubmitEntry}
            className="p-5 space-y-4"
          >
            <ProjectGeoLinkSelector
              value={geo}
              onChange={handleGeoChange}
              compact={true}
              allowScopeAllOptions={true}
              enableOfficeScope={true}
              allowAllProjectsInOfficeMode={true}
              showTehsil={false}
              showBlock={false}
              showCluster={false}
              showGramPanchayat={false}
              showVillage={false}
              requiredFields={{
                stateName: false,
                districtName: false,
                blockName: false,
                villageName: false,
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

            {activeTab === 'catalog' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Item Category *
                    </label>
                    <select
                      value={itemCategory}
                      disabled={Boolean(editingItem)}
                      onChange={(e) => {
                        const next = e.target.value as InventoryItemCategory;
                        setItemCategory(next);
                        if (next === 'Fixed Asset') setUnit('Piece');
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
                    >
                      <option value="Consumable Material">Consumable Material</option>
                      <option value="Fixed Asset">Fixed Asset</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Item / Asset Code
                    </label>
                    <input
                      type="text"
                      value={itemCode}
                      onChange={(e) => setItemCode(e.target.value)}
                      placeholder={nextItemCode(items.length, itemCategory)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {itemCategory === 'Fixed Asset'
                        ? 'Fixed Asset Name / Model *'
                        : 'Consumable Material Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder={
                        itemCategory === 'Fixed Asset'
                          ? 'e.g. Dell Latitude Laptop, Soil Testing Digital Kit, Honda Water Pump'
                          : 'e.g. Soybean Foundation Seed, HDPE Sprinkler Pipe, Bio-Fertilizer'
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {itemCategory === 'Consumable Material' ? (
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Sub-Category / Group
                      </label>
                      <input
                        type="text"
                        value={subCategory}
                        onChange={(e) => setSubCategory(e.target.value)}
                        placeholder="e.g. Seeds, Agri Input, Construction"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Unit of Measure *
                      </label>
                      <select
                        value={unit}
                        onChange={(e) => setUnit(e.target.value as InventoryUnit)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {ITEM_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Standard / Reference Rate (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={purchaseValue}
                        onChange={(e) => setPurchaseValue(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Low-Stock Alert Threshold
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={reorderLevel}
                        onChange={(e) => setReorderLevel(e.target.value)}
                        placeholder="0"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-5 gap-3.5 p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-200/80">
                    <div>
                      <label className="block text-xs font-semibold text-indigo-950 mb-1">
                        Asset Tag / Serial No. *
                      </label>
                      <input
                        type="text"
                        required
                        value={assetTagSerialNo}
                        onChange={(e) => setAssetTagSerialNo(e.target.value)}
                        placeholder="e.g. WOTR-LAP-2026-01"
                        className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm uppercase font-mono bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-indigo-950 mb-1">
                        Purchase Value (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={purchaseValue}
                        onChange={(e) => setPurchaseValue(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm font-mono bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-indigo-950 mb-1">
                        Purchase Date
                      </label>
                      <input
                        type="date"
                        value={purchaseDate}
                        onChange={(e) => setPurchaseDate(e.target.value)}
                        className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-indigo-950 mb-1">
                        Condition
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

                    <div>
                      <label className="block text-xs font-semibold text-indigo-950 mb-1">
                        Assigned Custodian
                      </label>
                      <input
                        type="text"
                        value={assignedCustodian}
                        onChange={(e) => setAssignedCustodian(e.target.value)}
                        placeholder="Staff / Office Lead"
                        className="w-full px-3 py-2 border border-indigo-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Specification / Description
                    </label>
                    <input
                      type="text"
                      value={itemDescription}
                      onChange={(e) => setItemDescription(e.target.value)}
                      placeholder="Brand, batch, technical specification..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Status
                    </label>
                    <select
                      value={itemStatus}
                      onChange={(e) =>
                        setItemStatus(e.target.value === 'Inactive' ? 'Inactive' : 'Active')
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Remarks
                    </label>
                    <input
                      type="text"
                      value={itemRemarks}
                      onChange={(e) => setItemRemarks(e.target.value)}
                      placeholder="Optional notes..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {activeGodowns.length === 0 || activeItems.length === 0 ? (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      {activeGodowns.length === 0
                        ? 'Please create at least one Active Godown / Store under "Godown & Store Master" before entering stock.'
                        : 'Please register at least one Active Item or Fixed Asset in "Item & Fixed Asset Catalog" first.'}
                    </span>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Entry Type *
                    </label>
                    <select
                      value={entryType}
                      onChange={(e) => setEntryType(e.target.value as InventoryStockEntryType)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      {ENTRY_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Entry Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Voucher / Invoice No.
                    </label>
                    <input
                      type="text"
                      value={voucherInvoiceNo}
                      onChange={(e) => setVoucherInvoiceNo(e.target.value)}
                      placeholder="e.g. INV-2026-041 or OP-BAL"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Target Godown / Store *
                    </label>
                    <select
                      required
                      value={selectedGodownId}
                      onChange={(e) => setSelectedGodownId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">-- Select Godown / Store --</option>
                      {matchingGodowns.length > 0 && (
                        <optgroup
                          label={
                            geo.locationScopeType === 'Office Level'
                              ? 'Matching Office Godowns'
                              : 'Matching Project / Village Godowns'
                          }
                        >
                          {matchingGodowns.map((g) => (
                            <option key={g.id} value={g.id}>
                              {formatGodownOptionLabel(g)}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherGodowns.length > 0 && (
                        <optgroup label="Other Organization Godowns">
                          {otherGodowns.map((g) => (
                            <option key={g.id} value={g.id}>
                              {formatGodownOptionLabel(g)}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-5 gap-3.5">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Item / Fixed Asset *
                    </label>
                    <select
                      required
                      value={selectedItemId}
                      onChange={(e) => setSelectedItemId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">-- Select Item / Fixed Asset --</option>
                      {activeItems.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.itemCode ? `${it.itemCode} — ` : ''}
                          {it.itemName} ({it.itemCategory === 'Fixed Asset' ? `Tag: ${it.assetTagSerialNo}` : it.unit})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Quantity ({selectedItemObj?.unit || 'Unit'}) *
                    </label>
                    <input
                      type="number"
                      step={isFixedAssetSelected ? '1' : '0.001'}
                      min={isFixedAssetSelected ? '1' : '0.001'}
                      max={isFixedAssetSelected ? '1' : undefined}
                      disabled={isFixedAssetSelected}
                      required
                      value={isFixedAssetSelected ? '1' : quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Unit Rate (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={unitRate}
                      onChange={(e) => setUnitRate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Total Value (₹)
                    </label>
                    <div className="px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono font-bold text-emerald-700 bg-emerald-50/50">
                      {formatCurrencyINR(computedTotalValue)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Vendor Account (from Finance Vendors)
                    </label>
                    <select
                      value={selectedVendorId}
                      onChange={(e) => setSelectedVendorId(e.target.value)}
                      disabled={entryType === 'Opening Stock'}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                    >
                      <option value="">
                        {entryType === 'Opening Stock'
                          ? '-- Opening Stock (No Vendor) --'
                          : '-- Select Registered Vendor (Optional) --'}
                      </option>
                      {activeVendors.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.tradeName || v.legalName}
                          {v.uniqueId ? ` (${v.uniqueId})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!selectedVendorId && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Supplier / Source Name (Manual)
                      </label>
                      <input
                        type="text"
                        value={manualVendorName}
                        onChange={(e) => setManualVendorName(e.target.value)}
                        placeholder={
                          entryType === 'Opening Stock'
                            ? 'Opening Balance / Physical Audit'
                            : 'Supplier / Dealer Name...'
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  )}

                  <div className={selectedVendorId ? 'md:col-span-2' : ''}>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Remarks / Batch Details
                    </label>
                    <input
                      type="text"
                      value={entryRemarks}
                      onChange={(e) => setEntryRemarks(e.target.value)}
                      placeholder="GRN number, quality check, warranty or batch details..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* LINKED PO / WO TAGGING FOR STOCK MOVEMENT */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tag Purchase Order / Work Order (Optional)
                    </label>
                    <select
                      value={sourceOrderType}
                      onChange={(e) => {
                        const next = e.target.value as '' | 'PO' | 'WO';
                        setSourceOrderType(next);
                        setSourceOrderId('');
                        setSourceOrderNo('');
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">-- Direct / No PO-WO Link --</option>
                      <option value="PO">Purchase Order (PO)</option>
                      <option value="WO">Work Order (WO)</option>
                    </select>
                  </div>

                  {sourceOrderType && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Select {sourceOrderType === 'PO' ? 'Purchase Order' : 'Work Order'}
                        </label>
                        <select
                          value={sourceOrderId}
                          onChange={(e) => handleSelectSourceOrder(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          <option value="">
                            -- Pick {sourceOrderType === 'PO' ? 'PO Number' : 'WO Number'} --
                          </option>
                          {sourceOrderType === 'PO'
                            ? scopedPurchaseOrders.map((po) => (
                                <option key={po.id} value={po.id}>
                                  {po.poNumber} · {po.vendorName || 'Vendor'} ({po.poStatus})
                                </option>
                              ))
                            : scopedWorkOrders.map((wo) => (
                                <option key={wo.id} value={wo.id}>
                                  {wo.workOrderNo} · {wo.workTitle || wo.vendorName} ({wo.orderStatus})
                                </option>
                              ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tagged {sourceOrderType} Number
                        </label>
                        <input
                          type="text"
                          value={sourceOrderNo}
                          onChange={(e) => setSourceOrderNo(e.target.value)}
                          placeholder={sourceOrderType === 'PO' ? 'PO/2026-27/0001' : 'WO/2026-27/0001'}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono uppercase bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </>
                  )}
                </div>

                <CostAllocationFields
                  value={costAllocation}
                  onChange={setCostAllocation}
                  costCategories={costCategories}
                  costCentres={costCentres}
                  organizationId={selectedGodownObj?.organizationId || geo.organizationId}
                  projectId={selectedGodownObj?.projectId || geo.projectId}
                  officeId={selectedGodownObj?.officeId || geo.officeId}
                  required={entryType === 'Purchase / Inward'}
                  moduleScope={['All Modules', 'Finance Only', 'Projects & Activities', 'Beneficiary & Inputs']}
                  compact={true}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={activeTab === 'catalog' ? resetItemForm : resetEntryForm}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={`px-4 py-2 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition whitespace-nowrap disabled:opacity-50 ${
                  activeTab === 'catalog'
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? 'Saving...'
                    : activeTab === 'catalog'
                      ? editingItem
                        ? 'Update Catalog Item'
                        : 'Save Catalog Item'
                      : editingEntry
                        ? 'Update Stock Entry'
                        : 'Save Stock Inward'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SUMMARY TABLE */}
      {!hideSummaryTable && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {activeTab === 'catalog' ? (
                <Tag className="w-4 h-4 text-blue-600" />
              ) : (
                <ArrowDownToLine className="w-4 h-4 text-emerald-600" />
              )}
              <h3 className="text-sm font-bold text-slate-800">
                {activeTab === 'catalog'
                  ? `Item & Fixed Asset Catalog (${filteredItems.length})`
                  : `Opening Stock & Purchase Inward Register (${filteredEntries.length})`}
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
                    placeholder="Search item, tag, vendor, voucher..."
                    className="pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 w-52"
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
                value={filterItemCategory}
                onChange={(e) =>
                  setFilterItemCategory(e.target.value as 'ALL' | InventoryItemCategory)
                }
                className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">All Categories</option>
                <option value="Consumable Material">Consumable Material</option>
                <option value="Fixed Asset">Fixed Asset</option>
              </select>

              {activeTab === 'inward' && (
                <>
                  <select
                    value={filterGodownId}
                    onChange={(e) => setFilterGodownId(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="ALL">All Godowns</option>
                    {godowns.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={filterEntryType}
                    onChange={(e) =>
                      setFilterEntryType(e.target.value as 'ALL' | InventoryStockEntryType)
                    }
                    className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="ALL">All Entry Types</option>
                    {ENTRY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <button
                type="button"
                onClick={() =>
                  onExportCSV(
                    buildExportRows(),
                    activeTab === 'catalog'
                      ? 'Inventory_Item_Asset_Catalog.csv'
                      : 'Inventory_Stock_Inward_Entries.csv'
                  )
                }
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-blue-600" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  exportInventoryToExcel(
                    [
                      {
                        name: activeTab === 'catalog' ? 'Item & Asset Catalog' : 'Stock Inward',
                        rows: buildExportRows(),
                      },
                    ],
                    activeTab === 'catalog'
                      ? 'Inventory_Item_Asset_Catalog.xlsx'
                      : 'Inventory_Stock_Inward_Entries.xlsx'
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
            {activeTab === 'catalog' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Item / Fixed Asset Name</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Unit / Asset Tag</th>
                    <th className="px-4 py-3">Current Location / Custodian</th>
                    <th className="px-4 py-3 text-right">On-Hand Stock</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        No catalog items found. Register a Consumable Material or Fixed Asset above.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((it) => {
                      const stat = itemTotals.get(it.id);
                      return (
                        <tr key={it.id} className="hover:bg-slate-50/80 transition">
                          <td className="px-4 py-3 font-mono font-semibold text-blue-700 whitespace-nowrap">
                            {it.itemCode || '—'}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{it.itemName}</div>
                            {it.subCategory && (
                              <div className="text-[11px] text-slate-500">{it.subCategory}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                it.itemCategory === 'Fixed Asset'
                                  ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                  : 'bg-sky-50 text-sky-800 border-sky-200'
                              }`}
                            >
                              {it.itemCategory}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {it.itemCategory === 'Fixed Asset' ? (
                              <div>
                                <div className="font-mono font-semibold text-indigo-700">
                                  {it.assetTagSerialNo || '—'}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Cond: {it.assetCondition || 'Working'}
                                  {it.purchaseValue
                                    ? ` · ${formatCurrencyINR(it.purchaseValue)}`
                                    : ''}
                                </div>
                              </div>
                            ) : (
                              <span className="font-medium text-slate-700">{it.unit}</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {it.itemCategory === 'Fixed Asset' ? (
                              <div>
                                <div className="font-medium text-slate-800">
                                  {it.currentGodownName || 'Not Placed Yet'}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Custodian: {it.assignedCustodian || '—'}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-600">
                                {stat?.godownCount
                                  ? `${stat.godownCount} Godown(s)`
                                  : 'No Stock Yet'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums">
                            <div className="font-bold text-slate-900">
                              {formatQty(stat?.totalAvailableQty || 0)} {it.unit}
                            </div>
                            {stat?.totalValue ? (
                              <div className="text-[10px] text-emerald-700">
                                {formatCurrencyINR(stat.totalValue)}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                it.status === 'Inactive'
                                  ? 'bg-slate-100 text-slate-600 border-slate-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {it.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {!hideEntryForm && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleItemStatus(it)}
                                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
                                    title="Toggle Active / Inactive"
                                  >
                                    <Power className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleEditItem(it)}
                                    className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition"
                                    title="Edit Item"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget({ kind: 'item', record: it })}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-0.5 transition"
                                  title="Delete Item (Arithmetic CAPTCHA Protected)"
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
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Date &amp; Type</th>
                    <th className="px-4 py-3">Voucher / Ref</th>
                    <th className="px-4 py-3">Project &amp; Godown</th>
                    <th className="px-4 py-3">Item / Asset</th>
                    <th className="px-4 py-3 text-right">Qty &amp; Value</th>
                    <th className="px-4 py-3">Vendor / Supplier</th>
                    <th className="px-4 py-3">Cost Allocation</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredEntries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                        No Opening Stock or Purchase Inward entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredEntries.map((entry) => {
                    const entryGodown = entry.godownId ? godownById.get(entry.godownId) : undefined;
                    const entryIsOffice =
                      (entry.locationScopeType || entryGodown?.locationScopeType) === 'Office Level';
                    const entryOfficeLabel = [
                      entry.officeLevelType || entryGodown?.officeLevelType,
                      entry.officeName || entryGodown?.officeName,
                    ]
                      .filter(Boolean)
                      .join(': ');
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/80 transition">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-800">
                            {entry.entryDate || '—'}
                          </div>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              entry.entryType === 'Opening Stock'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {entry.entryType}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                          <div>{entry.voucherInvoiceNo || '—'}</div>
                          {entry.sourceOrderNo && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold">
                              {entry.sourceOrderType ? `${entry.sourceOrderType}: ` : ''}
                              {entry.sourceOrderNo}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{entry.godownName}</div>
                          <div className="text-[11px] text-slate-500">
                            {entry.projectName || '—'}
                          </div>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                              entryIsOffice
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-teal-50 text-teal-800 border-teal-200'
                            }`}
                          >
                            {entryIsOffice
                              ? entryOfficeLabel || 'Office Level'
                              : entry.village
                                ? `Village: ${entry.village}`
                                : 'Project Village'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{entry.itemName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {entry.itemCode}
                            {entry.assetTagSerialNo ? ` · Tag: ${entry.assetTagSerialNo}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap font-mono tabular-nums">
                          <div className="font-bold text-emerald-700">
                            +{formatQty(entry.quantity)} {entry.unit}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {formatCurrencyINR(entry.totalValue)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {entry.vendorName || '—'}
                        </td>
                        <td className="px-4 py-3">
                          {entry.costCentreName ? (
                            <div>
                              <div className="font-medium text-indigo-800">
                                {entry.costCentreName}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {entry.costCategoryName}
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
                                onClick={() => handleEditEntry(entry)}
                                className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition"
                                title="Edit Entry"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: 'entry', record: entry })}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 inline-flex items-center gap-0.5 transition"
                                title="Delete Entry (Arithmetic CAPTCHA Protected)"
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
            )}
          </div>
        </div>
      )}

      <ArithmeticCaptchaDeleteModal
        isOpen={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === 'item'
            ? 'Delete Catalog Item / Fixed Asset'
            : 'Delete Stock Inward Entry'
        }
        itemLabel={
          deleteTarget?.kind === 'item'
            ? `${deleteTarget.record.itemCode} — ${deleteTarget.record.itemName}`
            : deleteTarget
              ? `${deleteTarget.record.entryType}: ${deleteTarget.record.itemName}`
              : ''
        }
        itemSublabel={
          deleteTarget?.kind === 'item'
            ? deleteTarget.record.itemCategory
            : deleteTarget
              ? `${deleteTarget.record.godownName} · Qty: ${deleteTarget.record.quantity} ${deleteTarget.record.unit}`
              : ''
        }
        warningMessage={
          deleteTarget?.kind === 'entry'
            ? 'Deleting this inward entry will reduce available stock in the linked godown (blocked automatically if stock has already been transferred or allocated).'
            : 'Deletion is blocked automatically if stock inwards, transfers, or allocations exist for this item.'
        }
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
