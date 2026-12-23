/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Filter,
  Laptop,
  RotateCcw,
  Search,
  Warehouse,
} from 'lucide-react';
import {
  OFFICE_LEVEL_TYPES,
  type AssetCondition,
  type CostCategoryRecord,
  type CostCentreRecord,
  type InventoryAllocationRecord,
  type InventoryGodownRecord,
  type InventoryItemCategory,
  type InventoryItemRecord,
  type InventoryStockEntryRecord,
  type InventoryTransferRecord,
} from '../../types';
import {
  buildFixedAssetRegisterRows,
  buildStockMovementLedger,
  computeInventoryBalances,
  exportInventoryToExcel,
  formatCurrencyINR,
  formatQty,
} from '../../lib/inventoryLedger';

interface InventoryLedgerReportsProps {
  godowns: InventoryGodownRecord[];
  orgGodowns: InventoryGodownRecord[];
  items: InventoryItemRecord[];
  stockEntries: InventoryStockEntryRecord[];
  transfers: InventoryTransferRecord[];
  allocations: InventoryAllocationRecord[];
  costCategories: CostCategoryRecord[];
  costCentres: CostCentreRecord[];
  onExportCSV: (rows: Record<string, any>[], filename: string) => void;
}

type ReportSubTab = 'stock_summary' | 'fixed_assets' | 'movement_history';

export default function InventoryLedgerReports({
  godowns,
  orgGodowns,
  items,
  stockEntries,
  transfers,
  allocations,
  costCategories,
  costCentres,
  onExportCSV,
}: InventoryLedgerReportsProps) {
  const [activeReport, setActiveReport] = useState<ReportSubTab>('stock_summary');

  // Shared Ledger Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterProjectId, setFilterProjectId] = useState('ALL');
  const [filterLocationScope, setFilterLocationScope] = useState<string>('ALL');
  const [filterGodownId, setFilterGodownId] = useState('ALL');
  const [filterVillage, setFilterVillage] = useState('ALL');
  const [filterCostCategoryId, setFilterCostCategoryId] = useState('ALL');
  const [filterCostCentreId, setFilterCostCentreId] = useState('ALL');
  const [filterItemCategory, setFilterItemCategory] = useState<'ALL' | InventoryItemCategory>('ALL');
  const [filterCondition, setFilterCondition] = useState<'ALL' | AssetCondition>('ALL');
  const [includeZeroStock, setIncludeZeroStock] = useState(false);

  const matchesLocationScope = (rec: {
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

  const allKnownGodowns = useMemo(() => {
    const map = new Map<string, InventoryGodownRecord>();
    orgGodowns.forEach((g) => map.set(g.id, g));
    godowns.forEach((g) => map.set(g.id, g));
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [orgGodowns, godowns]);

  const { balances } = useMemo(
    () =>
      computeInventoryBalances({
        godowns: allKnownGodowns,
        items,
        stockEntries,
        transfers,
        allocations,
      }),
    [allKnownGodowns, items, stockEntries, transfers, allocations]
  );

  const fixedAssetRows = useMemo(
    () =>
      buildFixedAssetRegisterRows({
        godowns: allKnownGodowns,
        items,
        stockEntries,
        transfers,
        allocations,
      }),
    [allKnownGodowns, items, stockEntries, transfers, allocations]
  );

  const movementRows = useMemo(
    () =>
      buildStockMovementLedger({
        godowns: allKnownGodowns,
        items,
        stockEntries,
        transfers,
        allocations,
      }),
    [allKnownGodowns, items, stockEntries, transfers, allocations]
  );

  // Filter Dropdown Options
  const projectOptions = useMemo(() => {
    const map = new Map<string, string>();
    allKnownGodowns.forEach((g) => {
      if (g.projectId) map.set(g.projectId, g.projectName || g.projectId);
    });
    items.forEach((i) => {
      if (i.currentProjectId) map.set(i.currentProjectId, i.currentProjectName || i.currentProjectId);
    });
    movementRows.forEach((m) => {
      if (m.projectId) map.set(m.projectId, m.projectName || m.projectId);
      if (m.toProjectId) map.set(m.toProjectId, m.toProjectName || m.toProjectId);
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allKnownGodowns, items, movementRows]);

  const villageOptions = useMemo(() => {
    const set = new Set<string>();
    allKnownGodowns.forEach((g) => {
      if (g.village || g.villageName) set.add((g.village || g.villageName || '').trim());
    });
    allocations.forEach((a) => {
      if (a.village || a.villageName) set.add((a.village || a.villageName || '').trim());
    });
    transfers.forEach((t) => {
      if (t.toVillage || t.village) set.add((t.toVillage || t.village || '').trim());
    });
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }, [allKnownGodowns, allocations, transfers]);

  const filteredCostCentresDropdown = useMemo(() => {
    return costCentres
      .filter(
        (cc) =>
          filterCostCategoryId === 'ALL' || cc.costCategoryId === filterCostCategoryId
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [costCentres, filterCostCategoryId]);

  // Set of (godownId::itemId) and itemIds touched by selected Cost Category / Cost Centre
  const costFilteredKeys = useMemo(() => {
    if (filterCostCategoryId === 'ALL' && filterCostCentreId === 'ALL') return null;
    const godownItemKeys = new Set<string>();
    const itemIds = new Set<string>();
    movementRows.forEach((m) => {
      if (filterCostCategoryId !== 'ALL' && m.costCategoryId !== filterCostCategoryId) {
        return;
      }
      if (filterCostCentreId !== 'ALL' && m.costCentreId !== filterCostCentreId) {
        return;
      }
      if (m.godownId && m.itemId) godownItemKeys.add(`${m.godownId}::${m.itemId}`);
      if (m.toGodownId && m.itemId) godownItemKeys.add(`${m.toGodownId}::${m.itemId}`);
      if (m.itemId) itemIds.add(m.itemId);
    });
    return { godownItemKeys, itemIds };
  }, [movementRows, filterCostCategoryId, filterCostCentreId]);

  const filteredStockSummary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return balances.filter((b) => {
      if (!includeZeroStock && b.availableQty <= 0) return false;
      if (filterProjectId !== 'ALL' && b.projectId !== filterProjectId) return false;
      if (!matchesLocationScope(b)) return false;
      if (filterGodownId !== 'ALL' && b.godownId !== filterGodownId) return false;
      if (filterVillage !== 'ALL' && b.village !== filterVillage) return false;
      if (filterItemCategory !== 'ALL' && b.itemCategory !== filterItemCategory) return false;
      if (costFilteredKeys && !costFilteredKeys.godownItemKeys.has(b.key)) return false;
      if (!q) return true;
      return [
        b.godownCode,
        b.godownName,
        b.projectName,
        b.locationScopeType,
        b.officeLevelType,
        b.officeName,
        b.village,
        b.itemCode,
        b.itemName,
        b.assetTagSerialNo,
        b.subCategory,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    balances,
    includeZeroStock,
    filterProjectId,
    filterLocationScope,
    filterGodownId,
    filterVillage,
    filterItemCategory,
    costFilteredKeys,
    searchQuery,
  ]);

  const filteredFixedAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fixedAssetRows.filter((row) => {
      if (filterProjectId !== 'ALL' && row.currentProjectId !== filterProjectId) {
        return false;
      }
      if (!matchesLocationScope(row)) return false;
      if (filterGodownId !== 'ALL' && row.currentGodownId !== filterGodownId) {
        return false;
      }
      if (filterVillage !== 'ALL' && row.currentVillage !== filterVillage) return false;
      if (filterCondition !== 'ALL' && row.assetCondition !== filterCondition) return false;
      if (
        costFilteredKeys &&
        !costFilteredKeys.itemIds.has(row.itemId) &&
        row.costCentreId !== filterCostCentreId
      ) {
        return false;
      }
      if (!q) return true;
      return [
        row.itemCode,
        row.itemName,
        row.assetTagSerialNo,
        row.assignedCustodian,
        row.currentProjectName,
        row.currentLocationLabel,
        row.officeLevelType,
        row.officeName,
        row.sourceOrderNo,
        row.currentVillage,
        row.costCentreName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    fixedAssetRows,
    filterProjectId,
    filterLocationScope,
    filterGodownId,
    filterVillage,
    filterCondition,
    costFilteredKeys,
    filterCostCentreId,
    searchQuery,
  ]);

  const filteredMovements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return movementRows.filter((m) => {
      if (
        filterProjectId !== 'ALL' &&
        m.projectId !== filterProjectId &&
        m.toProjectId !== filterProjectId
      ) {
        return false;
      }
      if (!matchesLocationScope(m)) return false;
      if (
        filterGodownId !== 'ALL' &&
        m.godownId !== filterGodownId &&
        m.toGodownId !== filterGodownId
      ) {
        return false;
      }
      if (filterVillage !== 'ALL' && m.village !== filterVillage) return false;
      if (filterItemCategory !== 'ALL' && m.itemCategory !== filterItemCategory) return false;
      if (filterCostCategoryId !== 'ALL' && m.costCategoryId !== filterCostCategoryId) {
        return false;
      }
      if (filterCostCentreId !== 'ALL' && m.costCentreId !== filterCostCentreId) {
        return false;
      }
      if (!q) return true;
      return [
        m.refNo,
        m.sourceOrderNo,
        m.sourceOrderType,
        m.movementType,
        m.movementSubType,
        m.fromLocation,
        m.toLocation,
        m.officeLevelType,
        m.officeName,
        m.itemCode,
        m.itemName,
        m.assetTagSerialNo,
        m.village,
        m.costCategoryName,
        m.costCentreName,
        m.remarks,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [
    movementRows,
    filterProjectId,
    filterLocationScope,
    filterGodownId,
    filterVillage,
    filterItemCategory,
    filterCostCategoryId,
    filterCostCentreId,
    searchQuery,
  ]);

  const totalFilteredStockValue = useMemo(
    () => filteredStockSummary.reduce((sum, b) => sum + b.stockValue, 0),
    [filteredStockSummary]
  );

  const totalFilteredFixedAssetValue = useMemo(
    () => filteredFixedAssets.reduce((sum, r) => sum + r.purchaseValue, 0),
    [filteredFixedAssets]
  );

  const lowStockCount = useMemo(
    () => filteredStockSummary.filter((b) => b.isLowStock).length,
    [filteredStockSummary]
  );

  const handleResetFilters = () => {
    setSearchQuery('');
    setFilterProjectId('ALL');
    setFilterLocationScope('ALL');
    setFilterGodownId('ALL');
    setFilterVillage('ALL');
    setFilterCostCategoryId('ALL');
    setFilterCostCentreId('ALL');
    setFilterItemCategory('ALL');
    setFilterCondition('ALL');
  };

  // Export formatters
  const stockSummaryExportRows = () =>
    filteredStockSummary.map((b, idx) => {
      const isOffice = b.locationScopeType === 'Office Level';
      return {
        'S.No': idx + 1,
        'Godown Code': b.godownCode || '—',
        'Godown / Store': b.godownName,
        'Store Type': b.godownType || '—',
        'Location Scope': isOffice
          ? `${b.officeLevelType || 'Office Level'}: ${b.officeName || '—'}`
          : b.village
            ? `Village: ${b.village}`
            : 'Project Village',
        'Office Level': isOffice ? b.officeLevelType || '—' : '—',
        'Office Name': isOffice ? b.officeName || '—' : '—',
        Project: b.projectName || '—',
        Village: isOffice ? '—' : b.village || '—',
        'Item Code': b.itemCode || '—',
        'Item / Asset Name': b.itemName,
        Category: b.itemCategory,
        'Asset Tag': b.assetTagSerialNo || '—',
        Unit: b.unit,
        'Opening Qty': b.openingQty,
        'Purchase Inward': b.inwardQty,
        'Transfer In': b.transferInQty,
        'Transfer Out': b.transferOutQty,
        'Allocated Out': b.allocatedQty,
        'Available Balance': b.availableQty,
        'Avg Rate (INR)': b.avgUnitRate.toFixed(2),
        'Stock Value (INR)': b.stockValue.toFixed(2),
      };
    });

  const fixedAssetExportRows = () =>
    filteredFixedAssets.map((r, idx) => {
      const isOffice = r.locationScopeType === 'Office Level';
      return {
        'S.No': idx + 1,
        'Asset Code': r.itemCode || '—',
        'Asset Tag / Serial No.': r.assetTagSerialNo || '—',
        'Fixed Asset Name': r.itemName,
        'Purchase Date': r.purchaseDate || '—',
        'Purchase Value (INR)': r.purchaseValue.toFixed(2),
        Condition: r.assetCondition,
        'Assigned Custodian': r.assignedCustodian,
        'Current Project': r.currentProjectName || '—',
        'Location Scope': isOffice
          ? `${r.officeLevelType || 'Office Level'}: ${r.officeName || '—'}`
          : r.currentVillage
            ? `Village: ${r.currentVillage}`
            : 'Project Village',
        'Office Level': isOffice ? r.officeLevelType || '—' : '—',
        'Office Name': isOffice ? r.officeName || '—' : '—',
        'Current Location / Godown': r.currentLocationLabel,
        Village: isOffice ? '—' : r.currentVillage || '—',
        'Last Movement Date': r.lastMovementDate || '—',
        'Last Movement Type': r.lastMovementType,
        'Last Ref No.': r.lastMovementRef || '—',
        'PO / WO Number': r.sourceOrderNo
          ? `${r.sourceOrderType ? `${r.sourceOrderType}: ` : ''}${r.sourceOrderNo}`
          : '—',
        'Cost Centre': r.costCentreName || '—',
      };
    });

  const movementExportRows = () =>
    filteredMovements.map((m, idx) => {
      const isOffice = m.locationScopeType === 'Office Level';
      return {
        'S.No': idx + 1,
        Date: m.date,
        'Movement Type': m.movementType,
        'Sub-Type': m.movementSubType,
        'Voucher / Challan / Ref No.': m.refNo || '—',
        'PO / WO Number': m.sourceOrderNo
          ? `${m.sourceOrderType ? `${m.sourceOrderType}: ` : ''}${m.sourceOrderNo}`
          : '—',
        'From Location / Source': m.fromLocation,
        'To Location / Recipient': m.toLocation,
        'Location Scope': isOffice
          ? `${m.officeLevelType || 'Office Level'}: ${m.officeName || '—'}`
          : m.village
            ? `Village: ${m.village}`
            : 'Project Village',
        'Office Level': isOffice ? m.officeLevelType || '—' : '—',
        'Office Name': isOffice ? m.officeName || '—' : '—',
        Project: m.projectName || '—',
        Village: isOffice ? '—' : m.village || '—',
        'Item Code': m.itemCode || '—',
        'Item / Asset': m.itemName,
        Category: m.itemCategory,
        'Asset Tag': m.assetTagSerialNo || '—',
        Quantity: m.quantity,
        Unit: m.unit,
        'Display Movement': m.signedDisplay,
        'Value (INR)': m.valueRs.toFixed(2),
        'Cost Category': m.costCategoryName || '—',
        'Cost Centre': m.costCentreName || '—',
        Remarks: m.remarks || '',
      };
    });

  const handleExportActiveCSV = () => {
    if (activeReport === 'stock_summary') {
      onExportCSV(stockSummaryExportRows(), 'Godown_Current_Stock_Summary.csv');
    } else if (activeReport === 'fixed_assets') {
      onExportCSV(fixedAssetExportRows(), 'Project_Fixed_Asset_Register.csv');
    } else {
      onExportCSV(movementExportRows(), 'Stock_Movement_Transfer_History.csv');
    }
  };

  const handleExportActiveExcel = () => {
    if (activeReport === 'stock_summary') {
      exportInventoryToExcel(
        [{ name: 'Godown Stock Summary', rows: stockSummaryExportRows() }],
        'Godown_Current_Stock_Summary.xlsx'
      );
    } else if (activeReport === 'fixed_assets') {
      exportInventoryToExcel(
        [{ name: 'Fixed Asset Register', rows: fixedAssetExportRows() }],
        'Project_Fixed_Asset_Register.xlsx'
      );
    } else {
      exportInventoryToExcel(
        [{ name: 'Stock Movement Ledger', rows: movementExportRows() }],
        'Stock_Movement_Transfer_History.xlsx'
      );
    }
  };

  const handleExportAllWorkbook = () => {
    exportInventoryToExcel(
      [
        { name: 'Godown Stock Summary', rows: stockSummaryExportRows() },
        { name: 'Fixed Asset Register', rows: fixedAssetExportRows() },
        { name: 'Stock Movement History', rows: movementExportRows() },
      ],
      `Inventory_Complete_Ledger_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setActiveReport('stock_summary')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeReport === 'stock_summary'
              ? 'border-blue-500 ring-2 ring-blue-100'
              : 'border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Stock Valuation (Filtered)</span>
            <Warehouse className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums font-mono">
            {formatCurrencyINR(totalFilteredStockValue)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {filteredStockSummary.length} godown-item balances
            {lowStockCount > 0 ? ` · ${lowStockCount} low stock` : ''}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveReport('fixed_assets')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeReport === 'fixed_assets'
              ? 'border-indigo-500 ring-2 ring-indigo-100'
              : 'border-slate-200 hover:border-indigo-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Fixed Asset Register</span>
            <Laptop className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-indigo-700 tabular-nums font-mono">
            {filteredFixedAssets.length} Assets
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
            Value: {formatCurrencyINR(totalFilteredFixedAssetValue)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveReport('movement_history')}
          className={`text-left bg-white rounded-xl border p-4 shadow-2xs transition ${
            activeReport === 'movement_history'
              ? 'border-teal-500 ring-2 ring-teal-100'
              : 'border-slate-200 hover:border-teal-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Stock Movement Ledger</span>
            <ArrowLeftRight className="w-4 h-4 text-teal-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-teal-700 tabular-nums font-mono">
            {filteredMovements.length}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Inwards, transfers &amp; village issues
          </div>
        </button>

        <button
          type="button"
          onClick={handleExportAllWorkbook}
          className="text-left bg-white rounded-xl border border-emerald-200 hover:border-emerald-400 p-4 shadow-2xs transition"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
            <span>Complete MIS Excel Pack</span>
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-base font-bold text-emerald-900">
            Export All 3 Sheets (.xlsx)
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Stock + Asset Register + Ledger History
          </div>
        </button>
      </div>

      {/* REPORT SUB-TABS */}
      <div className="bg-white rounded-xl border border-slate-200 p-1.5 flex flex-wrap gap-1.5 shadow-2xs">
        <button
          type="button"
          onClick={() => setActiveReport('stock_summary')}
          className={`flex-1 min-w-[200px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap ${
            activeReport === 'stock_summary'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Warehouse className="w-3.5 h-3.5" />
          <span>1. Godown-wise Current Stock</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeReport === 'stock_summary'
                ? 'bg-blue-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {filteredStockSummary.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveReport('fixed_assets')}
          className={`flex-1 min-w-[200px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap ${
            activeReport === 'fixed_assets'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Laptop className="w-3.5 h-3.5" />
          <span>2. Project-wise Fixed Asset Register</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeReport === 'fixed_assets'
                ? 'bg-indigo-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {filteredFixedAssets.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveReport('movement_history')}
          className={`flex-1 min-w-[200px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap ${
            activeReport === 'movement_history'
              ? 'bg-teal-600 text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          <span>3. Stock Movement &amp; Transfer History</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
              activeReport === 'movement_history'
                ? 'bg-teal-700 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {filteredMovements.length}
          </span>
        </button>
      </div>

      {/* UNIFIED MULTI-FILTER BAR */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <Filter className="w-3.5 h-3.5 text-blue-600" />
            <span>Ledger Filters (Project, Godown, Village &amp; Cost Centre)</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeReport === 'stock_summary' && (
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer mr-1">
                <input
                  type="checkbox"
                  checked={includeZeroStock}
                  onChange={(e) => setIncludeZeroStock(e.target.checked)}
                  className="w-3.5 h-3.5 accent-blue-600 rounded"
                />
                <span>Show Zero Balances</span>
              </label>
            )}

            <button
              type="button"
              onClick={handleResetFilters}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={handleExportActiveCSV}
              className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportActiveExcel}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-2.5">
          <div className="sm:col-span-2 lg:col-span-1 flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item, tag, ref, office..."
                className="w-full pl-3 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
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
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Projects</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={filterGodownId}
            onChange={(e) => setFilterGodownId(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Godowns / Stores</option>
            {allKnownGodowns.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>

          <select
            value={filterVillage}
            onChange={(e) => setFilterVillage(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Villages</option>
            {villageOptions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          <select
            value={filterCostCategoryId}
            onChange={(e) => {
              setFilterCostCategoryId(e.target.value);
              setFilterCostCentreId('ALL');
            }}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Cost Categories</option>
            {costCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={filterCostCentreId}
            onChange={(e) => setFilterCostCentreId(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Cost Centres</option>
            {filteredCostCentresDropdown.map((cc) => (
              <option key={cc.id} value={cc.id}>
                {cc.name}
              </option>
            ))}
          </select>

          {activeReport === 'fixed_assets' ? (
            <select
              value={filterCondition}
              onChange={(e) => setFilterCondition(e.target.value as 'ALL' | AssetCondition)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ALL">All Conditions</option>
              <option value="Working">Working</option>
              <option value="Under Repair">Under Repair</option>
              <option value="Damaged">Damaged</option>
            </select>
          ) : (
            <select
              value={filterItemCategory}
              onChange={(e) =>
                setFilterItemCategory(e.target.value as 'ALL' | InventoryItemCategory)
              }
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All Item Categories</option>
              <option value="Consumable Material">Consumable Material</option>
              <option value="Fixed Asset">Fixed Asset</option>
            </select>
          )}
        </div>
      </div>

      {/* REPORT TABLE */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          {activeReport === 'stock_summary' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Godown / Store</th>
                  <th className="px-4 py-3">Location Scope &amp; Project</th>
                  <th className="px-4 py-3">Item / Fixed Asset</th>
                  <th className="px-4 py-3 text-right">Opening</th>
                  <th className="px-4 py-3 text-right">Inward</th>
                  <th className="px-4 py-3 text-right">Trans. In</th>
                  <th className="px-4 py-3 text-right">Trans. Out</th>
                  <th className="px-4 py-3 text-right">Allocated</th>
                  <th className="px-4 py-3 text-right">Available Stock</th>
                  <th className="px-4 py-3 text-right">Value (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredStockSummary.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                      No godown stock records match your current filters.
                    </td>
                  </tr>
                ) : (
                  filteredStockSummary.map((b) => {
                    const isOffice = b.locationScopeType === 'Office Level';
                    return (
                    <tr key={b.key} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{b.godownName}</div>
                        <div className="text-[11px] text-slate-500">
                          {b.godownCode ? `${b.godownCode} · ` : ''}
                          {b.godownType || 'Store'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            isOffice
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : 'bg-teal-50 text-teal-800 border-teal-200'
                          }`}
                        >
                          {isOffice
                            ? `${b.officeLevelType || 'Office Level'}: ${b.officeName || '—'}`
                            : b.village
                              ? `Village: ${b.village}`
                              : 'Project Village'}
                        </span>
                        <div className="font-medium text-slate-800 mt-0.5">
                          {b.projectName || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{b.itemName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {b.itemCode}
                          {b.assetTagSerialNo ? ` · Tag: ${b.assetTagSerialNo}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatQty(b.openingQty)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                        +{formatQty(b.inwardQty)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-blue-700">
                        +{formatQty(b.transferInQty)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">
                        -{formatQty(b.transferOutQty)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-700">
                        -{formatQty(b.allocatedQty)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            b.isLowStock
                              ? 'text-amber-700'
                              : b.availableQty > 0
                                ? 'text-slate-900'
                                : 'text-slate-400'
                          }`}
                        >
                          {formatQty(b.availableQty)} {b.unit}
                        </span>
                        {b.isLowStock && (
                          <div className="text-[10px] text-amber-700 font-semibold">
                            Low (Min: {formatQty(b.reorderLevel)})
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrencyINR(b.stockValue)}
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {activeReport === 'fixed_assets' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Asset Tag / Code</th>
                  <th className="px-4 py-3">Fixed Asset Name</th>
                  <th className="px-4 py-3">Purchase Details</th>
                  <th className="px-4 py-3">Current Project &amp; Location</th>
                  <th className="px-4 py-3">Assigned Custodian</th>
                  <th className="px-4 py-3">Condition</th>
                  <th className="px-4 py-3">Last Movement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredFixedAssets.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                      No Fixed Assets match your current filters.
                    </td>
                  </tr>
                ) : (
                  filteredFixedAssets.map((r) => (
                    <tr key={r.itemId} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-indigo-700">
                          {r.assetTagSerialNo}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {r.itemCode || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{r.itemName}</div>
                        {r.costCentreName && (
                          <div className="text-[10px] text-indigo-700">
                            Cost Centre: {r.costCentreName}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {formatCurrencyINR(r.purchaseValue)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.purchaseDate || 'Date N/A'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">
                          {r.currentLocationLabel}
                        </div>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            r.locationScopeType === 'Office Level'
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : 'bg-teal-50 text-teal-800 border-teal-200'
                          }`}
                        >
                          {r.locationScopeType === 'Office Level'
                            ? `${r.officeLevelType || 'Office Level'}: ${r.officeName || '—'}`
                            : r.currentVillage
                              ? `Village: ${r.currentVillage}`
                              : 'Project Village'}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {r.currentProjectName || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {r.assignedCustodian}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                            r.assetCondition === 'Working'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : r.assetCondition === 'Under Repair'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {r.assetCondition}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-slate-800 font-medium">{r.lastMovementType}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {[r.lastMovementDate, r.lastMovementRef].filter(Boolean).join(' · ') ||
                            '—'}
                        </div>
                        {r.sourceOrderNo && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold font-mono">
                            {r.sourceOrderType ? `${r.sourceOrderType}: ` : ''}
                            {r.sourceOrderNo}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeReport === 'movement_history' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Date &amp; Ref</th>
                  <th className="px-4 py-3">Movement Type</th>
                  <th className="px-4 py-3">From (Source)</th>
                  <th className="px-4 py-3">To (Destination / Recipient)</th>
                  <th className="px-4 py-3">Item / Asset</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3">Cost Centre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                      No stock movement transactions match your current filters.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {m.date || '—'}
                        </div>
                        <div className="font-mono text-[11px] text-blue-700">
                          {m.refNo}
                        </div>
                        {m.sourceOrderNo && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-semibold font-mono">
                            {m.sourceOrderType ? `${m.sourceOrderType}: ` : ''}
                            {m.sourceOrderNo}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                            m.movementType === 'Opening Stock' ||
                            m.movementType === 'Purchase / Inward'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : m.movementType === 'Stock Transfer'
                                ? 'bg-blue-50 text-blue-800 border-blue-200'
                                : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {m.movementType}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{m.fromLocation}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{m.toLocation}</div>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                            m.locationScopeType === 'Office Level'
                              ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                              : 'bg-teal-50 text-teal-800 border-teal-200'
                          }`}
                        >
                          {m.locationScopeType === 'Office Level'
                            ? `${m.officeLevelType || 'Office Level'}: ${m.officeName || '—'}`
                            : m.village
                              ? `Village: ${m.village}`
                              : 'Project Village'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{m.itemName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {m.itemCode}
                          {m.assetTagSerialNo ? ` · Tag: ${m.assetTagSerialNo}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap font-mono font-bold text-slate-900">
                        {m.signedDisplay}
                      </td>
                      <td className="px-4 py-3">
                        {m.costCentreName ? (
                          <div>
                            <div className="font-medium text-indigo-800">
                              {m.costCentreName}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {m.costCategoryName}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
