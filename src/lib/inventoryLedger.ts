/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as XLSX from 'xlsx';
import type {
  AssetCondition,
  InventoryAllocationRecord,
  InventoryGodownRecord,
  InventoryItemCategory,
  InventoryItemRecord,
  InventoryStockEntryRecord,
  InventoryTransferRecord,
  InventoryUnit,
} from '../types';

export interface GodownItemBalance {
  key: string;
  godownId: string;
  godownName: string;
  godownCode: string;
  godownType: string;
  projectId: string;
  projectName: string;
  locationScopeType: string;
  officeLevelType: string;
  officeId: string;
  officeName: string;
  officeAddress: string;
  village: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  itemCategory: InventoryItemCategory;
  subCategory: string;
  unit: InventoryUnit;
  assetTagSerialNo: string;
  reorderLevel: number;
  openingQty: number;
  inwardQty: number;
  transferInQty: number;
  transferOutQty: number;
  allocatedQty: number;
  availableQty: number;
  totalInwardValue: number;
  avgUnitRate: number;
  stockValue: number;
  isLowStock: boolean;
}

export interface FixedAssetRegisterRow {
  item: InventoryItemRecord;
  itemId: string;
  itemCode: string;
  itemName: string;
  subCategory: string;
  assetTagSerialNo: string;
  purchaseDate: string;
  purchaseValue: number;
  assetCondition: AssetCondition;
  assignedCustodian: string;
  currentLocationType: 'Godown' | 'Allocated' | 'Unassigned';
  currentProjectId: string;
  currentProjectName: string;
  currentGodownId: string;
  currentGodownName: string;
  currentLocationLabel: string;
  locationScopeType: string;
  officeLevelType: string;
  officeId: string;
  officeName: string;
  officeAddress: string;
  currentVillage: string;
  allocatedRecipientType: string;
  allocatedRecipientName: string;
  lastMovementDate: string;
  lastMovementType: string;
  lastMovementRef: string;
  sourceOrderType: string;
  sourceOrderNo: string;
  movementCount: number;
  costCategoryId: string;
  costCategoryName: string;
  costCentreId: string;
  costCentreName: string;
}

export interface StockMovementRow {
  id: string;
  sourceModule: 'stockEntry' | 'transfer' | 'allocation';
  date: string;
  createdAt: string;
  movementType:
    | 'Opening Stock'
    | 'Purchase / Inward'
    | 'Stock Transfer'
    | 'Village / Beneficiary Allocation';
  movementSubType: string;
  refNo: string;
  sourceOrderType: string;
  sourceOrderNo: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  itemCategory: InventoryItemCategory;
  assetTagSerialNo: string;
  unit: InventoryUnit;
  quantity: number;
  signedDisplay: string;
  valueRs: number;
  fromLocation: string;
  toLocation: string;
  projectId: string;
  projectName: string;
  toProjectId: string;
  toProjectName: string;
  godownId: string;
  godownName: string;
  toGodownId: string;
  toGodownName: string;
  locationScopeType: string;
  officeLevelType: string;
  officeId: string;
  officeName: string;
  officeAddress: string;
  village: string;
  costCategoryId: string;
  costCategoryName: string;
  costCentreId: string;
  costCentreName: string;
  remarks: string;
}

export function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

export function formatQty(value: number): string {
  const rounded = roundQty(value);
  return rounded.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 3,
  });
}

export function formatCurrencyINR(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function computeInventoryBalances(params: {
  godowns: InventoryGodownRecord[];
  items: InventoryItemRecord[];
  stockEntries: InventoryStockEntryRecord[];
  transfers: InventoryTransferRecord[];
  allocations: InventoryAllocationRecord[];
  exclude?: { kind: 'stockEntry' | 'transfer' | 'allocation'; id: string };
}): {
  balances: GodownItemBalance[];
  balanceMap: Map<string, GodownItemBalance>;
  godownTotals: Map<string, { skuCount: number; totalUnits: number; totalValue: number }>;
  itemTotals: Map<string, { totalAvailableQty: number; totalValue: number; godownCount: number }>;
} {
  const { godowns, items, stockEntries, transfers, allocations, exclude } = params;

  const godownById = new Map<string, InventoryGodownRecord>();
  godowns.forEach((g) => godownById.set(g.id, g));

  const itemById = new Map<string, InventoryItemRecord>();
  items.forEach((it) => itemById.set(it.id, it));

  const accMap = new Map<
    string,
    {
      godownId: string;
      godownName: string;
      projectId: string;
      projectName: string;
      locationScopeType: string;
      officeLevelType: string;
      officeId: string;
      officeName: string;
      officeAddress: string;
      village: string;
      itemId: string;
      itemCode: string;
      itemName: string;
      itemCategory: InventoryItemCategory;
      unit: InventoryUnit;
      assetTagSerialNo: string;
      openingQty: number;
      inwardQty: number;
      transferInQty: number;
      transferOutQty: number;
      allocatedQty: number;
      totalInwardValue: number;
      inwardCostUnits: number;
    }
  >();

  const ensureAcc = (
    godownId: string,
    itemId: string,
    hints?: {
      godownName?: string;
      projectId?: string;
      projectName?: string;
      locationScopeType?: string;
      officeLevelType?: string;
      officeId?: string;
      officeName?: string;
      officeAddress?: string;
      village?: string;
      itemCode?: string;
      itemName?: string;
      itemCategory?: InventoryItemCategory;
      unit?: InventoryUnit;
      assetTagSerialNo?: string;
    }
  ) => {
    const key = `${godownId}::${itemId}`;
    let acc = accMap.get(key);
    if (!acc) {
      const g = godownById.get(godownId);
      const it = itemById.get(itemId);
      acc = {
        godownId,
        godownName: g?.name || hints?.godownName || godownId,
        projectId: g?.projectId || hints?.projectId || '',
        projectName: g?.projectName || hints?.projectName || '',
        locationScopeType: g?.locationScopeType || hints?.locationScopeType || 'Project Village',
        officeLevelType: g?.officeLevelType || hints?.officeLevelType || '',
        officeId: g?.officeId || hints?.officeId || '',
        officeName: g?.officeName || hints?.officeName || '',
        officeAddress: g?.officeAddress || hints?.officeAddress || '',
        village: g?.village || g?.villageName || hints?.village || '',
        itemId,
        itemCode: it?.itemCode || hints?.itemCode || '',
        itemName: it?.itemName || hints?.itemName || itemId,
        itemCategory: it?.itemCategory || hints?.itemCategory || 'Consumable Material',
        unit: it?.unit || hints?.unit || 'Piece',
        assetTagSerialNo: it?.assetTagSerialNo || hints?.assetTagSerialNo || '',
        openingQty: 0,
        inwardQty: 0,
        transferInQty: 0,
        transferOutQty: 0,
        allocatedQty: 0,
        totalInwardValue: 0,
        inwardCostUnits: 0,
      };
      accMap.set(key, acc);
    }
    return acc;
  };

  for (const entry of stockEntries) {
    if (exclude?.kind === 'stockEntry' && entry.id === exclude.id) continue;
    if (!entry.godownId || !entry.itemId) continue;
    const qty = Number(entry.quantity) || 0;
    const totalVal =
      Number(entry.totalValue) || qty * (Number(entry.unitRate) || 0);
    const acc = ensureAcc(entry.godownId, entry.itemId, {
      godownName: entry.godownName,
      projectId: entry.projectId,
      projectName: entry.projectName,
      locationScopeType: entry.locationScopeType,
      officeLevelType: entry.officeLevelType,
      officeId: entry.officeId,
      officeName: entry.officeName,
      officeAddress: entry.officeAddress,
      village: entry.village,
      itemCode: entry.itemCode,
      itemName: entry.itemName,
      itemCategory: entry.itemCategory,
      unit: entry.unit,
      assetTagSerialNo: entry.assetTagSerialNo,
    });
    if (entry.entryType === 'Opening Stock') {
      acc.openingQty += qty;
    } else {
      acc.inwardQty += qty;
    }
    acc.totalInwardValue += totalVal;
    acc.inwardCostUnits += qty;
  }

  for (const tr of transfers) {
    if (exclude?.kind === 'transfer' && tr.id === exclude.id) continue;
    const qty = Number(tr.quantity) || 0;
    if (tr.fromGodownId && tr.itemId) {
      const fromAcc = ensureAcc(tr.fromGodownId, tr.itemId, {
        godownName: tr.fromGodownName,
        projectId: tr.fromProjectId || tr.projectId,
        projectName: tr.fromProjectName || tr.projectName,
        village: tr.village,
        itemCode: tr.itemCode,
        itemName: tr.itemName,
        itemCategory: tr.itemCategory,
        unit: tr.unit,
        assetTagSerialNo: tr.assetTagSerialNo,
      });
      fromAcc.transferOutQty += qty;
    }
    if (tr.toGodownId && tr.itemId) {
      const toAcc = ensureAcc(tr.toGodownId, tr.itemId, {
        godownName: tr.toGodownName,
        projectId: tr.toProjectId,
        projectName: tr.toProjectName,
        village: tr.toVillage || tr.village,
        itemCode: tr.itemCode,
        itemName: tr.itemName,
        itemCategory: tr.itemCategory,
        unit: tr.unit,
        assetTagSerialNo: tr.assetTagSerialNo,
      });
      toAcc.transferInQty += qty;
    }
  }

  for (const al of allocations) {
    if (exclude?.kind === 'allocation' && al.id === exclude.id) continue;
    if (!al.godownId || !al.itemId) continue;
    const qty = Number(al.quantity) || 0;
    const acc = ensureAcc(al.godownId, al.itemId, {
      godownName: al.godownName,
      projectId: al.projectId,
      projectName: al.projectName,
      village: al.village,
      itemCode: al.itemCode,
      itemName: al.itemName,
      itemCategory: al.itemCategory,
      unit: al.unit,
      assetTagSerialNo: al.assetTagSerialNo,
    });
    acc.allocatedQty += qty;
  }

  // Compute global item average rate across inward entries for valuation after transfers
  const itemCostTotals = new Map<string, { totalVal: number; totalUnits: number }>();
  for (const acc of accMap.values()) {
    if (acc.inwardCostUnits > 0 && acc.totalInwardValue > 0) {
      const prev = itemCostTotals.get(acc.itemId) || { totalVal: 0, totalUnits: 0 };
      prev.totalVal += acc.totalInwardValue;
      prev.totalUnits += acc.inwardCostUnits;
      itemCostTotals.set(acc.itemId, prev);
    }
  }

  const balanceMap = new Map<string, GodownItemBalance>();
  const balances: GodownItemBalance[] = [];
  const godownTotals = new Map<string, { skuCount: number; totalUnits: number; totalValue: number }>();
  const itemTotals = new Map<string, { totalAvailableQty: number; totalValue: number; godownCount: number }>();

  for (const [key, acc] of accMap.entries()) {
    const g = godownById.get(acc.godownId);
    const it = itemById.get(acc.itemId);
    const availableQty = roundQty(
      acc.openingQty +
        acc.inwardQty +
        acc.transferInQty -
        acc.transferOutQty -
        acc.allocatedQty
    );

    const localRate =
      acc.inwardCostUnits > 0 && acc.totalInwardValue > 0
        ? acc.totalInwardValue / acc.inwardCostUnits
        : 0;
    const globalCost = itemCostTotals.get(acc.itemId);
    const globalRate =
      globalCost && globalCost.totalUnits > 0
        ? globalCost.totalVal / globalCost.totalUnits
        : 0;
    const avgUnitRate =
      localRate || globalRate || (Number(it?.purchaseValue) || 0);
    const stockValue = Math.max(0, availableQty) * avgUnitRate;
    const reorderLevel = Number(it?.reorderLevel) || 0;
    const isLowStock =
      (it?.itemCategory || acc.itemCategory) === 'Consumable Material' &&
      reorderLevel > 0 &&
      availableQty <= reorderLevel;

    const row: GodownItemBalance = {
      key,
      godownId: acc.godownId,
      godownName: g?.name || acc.godownName,
      godownCode: g?.code || '',
      godownType: g?.godownType || '',
      projectId: g?.projectId || acc.projectId,
      projectName: g?.projectName || acc.projectName,
      locationScopeType: g?.locationScopeType || acc.locationScopeType || 'Project Village',
      officeLevelType: g?.officeLevelType || acc.officeLevelType || '',
      officeId: g?.officeId || acc.officeId || '',
      officeName: g?.officeName || acc.officeName || '',
      officeAddress: g?.officeAddress || acc.officeAddress || '',
      village: g?.village || g?.villageName || acc.village,
      itemId: acc.itemId,
      itemCode: it?.itemCode || acc.itemCode,
      itemName: it?.itemName || acc.itemName,
      itemCategory: it?.itemCategory || acc.itemCategory,
      subCategory: it?.subCategory || '',
      unit: it?.unit || acc.unit,
      assetTagSerialNo: it?.assetTagSerialNo || acc.assetTagSerialNo,
      reorderLevel,
      openingQty: roundQty(acc.openingQty),
      inwardQty: roundQty(acc.inwardQty),
      transferInQty: roundQty(acc.transferInQty),
      transferOutQty: roundQty(acc.transferOutQty),
      allocatedQty: roundQty(acc.allocatedQty),
      availableQty,
      totalInwardValue: Math.round(acc.totalInwardValue * 100) / 100,
      avgUnitRate: Math.round(avgUnitRate * 100) / 100,
      stockValue: Math.round(stockValue * 100) / 100,
      isLowStock,
    };

    balanceMap.set(key, row);
    balances.push(row);

    if (availableQty > 0) {
      const gStat = godownTotals.get(row.godownId) || {
        skuCount: 0,
        totalUnits: 0,
        totalValue: 0,
      };
      gStat.skuCount += 1;
      gStat.totalUnits = roundQty(gStat.totalUnits + availableQty);
      gStat.totalValue = Math.round((gStat.totalValue + row.stockValue) * 100) / 100;
      godownTotals.set(row.godownId, gStat);

      const iStat = itemTotals.get(row.itemId) || {
        totalAvailableQty: 0,
        totalValue: 0,
        godownCount: 0,
      };
      iStat.totalAvailableQty = roundQty(iStat.totalAvailableQty + availableQty);
      iStat.totalValue = Math.round((iStat.totalValue + row.stockValue) * 100) / 100;
      iStat.godownCount += 1;
      itemTotals.set(row.itemId, iStat);
    }
  }

  balances.sort(
    (a, b) =>
      a.godownName.localeCompare(b.godownName) ||
      a.itemName.localeCompare(b.itemName)
  );

  return { balances, balanceMap, godownTotals, itemTotals };
}

export function getGodownItemAvailableQty(
  balanceMap: Map<string, GodownItemBalance>,
  godownId: string,
  itemId: string
): number {
  if (!godownId || !itemId) return 0;
  return balanceMap.get(`${godownId}::${itemId}`)?.availableQty || 0;
}

export function buildFixedAssetRegisterRows(params: {
  godowns: InventoryGodownRecord[];
  items: InventoryItemRecord[];
  stockEntries: InventoryStockEntryRecord[];
  transfers: InventoryTransferRecord[];
  allocations: InventoryAllocationRecord[];
}): FixedAssetRegisterRow[] {
  const { godowns, items, stockEntries, transfers, allocations } = params;
  const godownById = new Map<string, InventoryGodownRecord>();
  godowns.forEach((g) => godownById.set(g.id, g));

  const fixedAssets = items.filter((it) => it.itemCategory === 'Fixed Asset');

  return fixedAssets
    .map((item) => {
      type AssetEvent = {
        sortKey: string;
        date: string;
        type: string;
        refNo: string;
        sourceOrderType: string;
        sourceOrderNo: string;
        locationType: 'Godown' | 'Allocated';
        projectId: string;
        projectName: string;
        godownId: string;
        godownName: string;
        locationScopeType: string;
        officeLevelType: string;
        officeId: string;
        officeName: string;
        officeAddress: string;
        village: string;
        custodian: string;
        condition: AssetCondition;
        recipientType: string;
        recipientName: string;
        costCategoryId: string;
        costCategoryName: string;
        costCentreId: string;
        costCentreName: string;
      };

      const events: AssetEvent[] = [];

      stockEntries
        .filter((e) => e.itemId === item.id)
        .forEach((e) => {
          const g = godownById.get(e.godownId);
          events.push({
            sortKey: `${e.entryDate || ''}::1::${e.createdAt || ''}`,
            date: e.entryDate || '',
            type: e.entryType,
            refNo: e.voucherInvoiceNo || '',
            sourceOrderType: e.sourceOrderType || '',
            sourceOrderNo: e.sourceOrderNo || '',
            locationType: 'Godown',
            projectId: g?.projectId || e.projectId || '',
            projectName: g?.projectName || e.projectName || '',
            godownId: e.godownId,
            godownName: g?.name || e.godownName || '',
            locationScopeType: g?.locationScopeType || e.locationScopeType || 'Project Village',
            officeLevelType: g?.officeLevelType || e.officeLevelType || '',
            officeId: g?.officeId || e.officeId || '',
            officeName: g?.officeName || e.officeName || '',
            officeAddress: g?.officeAddress || e.officeAddress || '',
            village: g?.village || g?.villageName || e.village || '',
            custodian: item.assignedCustodian || g?.storeInchargeName || '',
            condition: item.assetCondition || 'Working',
            recipientType: '',
            recipientName: '',
            costCategoryId: e.costCategoryId || '',
            costCategoryName: e.costCategoryName || '',
            costCentreId: e.costCentreId || '',
            costCentreName: e.costCentreName || '',
          });
        });

      transfers
        .filter((t) => t.itemId === item.id)
        .forEach((t) => {
          const toG = godownById.get(t.toGodownId);
          events.push({
            sortKey: `${t.transferDate || ''}::2::${t.createdAt || ''}`,
            date: t.transferDate || '',
            type: t.transferType || 'Transfer',
            refNo: t.challanRefNo || '',
            sourceOrderType: '',
            sourceOrderNo: '',
            locationType: 'Godown',
            projectId: toG?.projectId || t.toProjectId || '',
            projectName: toG?.projectName || t.toProjectName || '',
            godownId: t.toGodownId,
            godownName: toG?.name || t.toGodownName || '',
            locationScopeType: toG?.locationScopeType || t.locationScopeType || 'Project Village',
            officeLevelType: toG?.officeLevelType || t.officeLevelType || '',
            officeId: toG?.officeId || t.officeId || '',
            officeName: toG?.officeName || t.officeName || '',
            officeAddress: toG?.officeAddress || t.officeAddress || '',
            village: t.toVillage || toG?.village || toG?.villageName || t.village || '',
            custodian: t.newCustodian || item.assignedCustodian || toG?.storeInchargeName || '',
            condition: t.assetCondition || item.assetCondition || 'Working',
            recipientType: '',
            recipientName: '',
            costCategoryId: t.costCategoryId || '',
            costCategoryName: t.costCategoryName || '',
            costCentreId: t.costCentreId || '',
            costCentreName: t.costCentreName || '',
          });
        });

      allocations
        .filter((a) => a.itemId === item.id)
        .forEach((a) => {
          const recipient =
            a.recipientName ||
            a.vdcShgName ||
            a.village ||
            a.officeName ||
            a.beneficiaryUniqueId ||
            'Beneficiary / Village';
          events.push({
            sortKey: `${a.handoverDate || ''}::3::${a.createdAt || ''}`,
            date: a.handoverDate || '',
            type: `Allocated (${a.recipientType})`,
            refNo: a.allocationRefNo || '',
            sourceOrderType: '',
            sourceOrderNo: '',
            locationType: 'Allocated',
            projectId: a.projectId || '',
            projectName: a.projectName || '',
            godownId: '',
            godownName: '',
            locationScopeType: a.locationScopeType || 'Project Village',
            officeLevelType: a.officeLevelType || '',
            officeId: a.officeId || '',
            officeName: a.officeName || '',
            officeAddress: a.officeAddress || '',
            village: a.village || a.villageName || '',
            custodian: recipient,
            condition: item.assetCondition || 'Working',
            recipientType: a.recipientType,
            recipientName: recipient,
            costCategoryId: a.costCategoryId || '',
            costCategoryName: a.costCategoryName || '',
            costCentreId: a.costCentreId || '',
            costCentreName: a.costCentreName || '',
          });
        });

      events.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
      const latest = events.length > 0 ? events[events.length - 1] : null;
      const itemGodown = item.currentGodownId
        ? godownById.get(item.currentGodownId)
        : undefined;

      const currentLocationType: 'Godown' | 'Allocated' | 'Unassigned' = latest
        ? latest.locationType
        : item.currentGodownId
          ? 'Godown'
          : 'Unassigned';

      const currentGodownId = latest
        ? latest.godownId
        : item.currentGodownId || '';
      const currentGodownName = latest
        ? latest.godownName
        : itemGodown?.name || item.currentGodownName || '';
      const currentProjectId = latest
        ? latest.projectId
        : item.currentProjectId || item.projectId || '';
      const currentProjectName = latest
        ? latest.projectName
        : item.currentProjectName || item.projectName || '';
      const locationScopeType = latest
        ? latest.locationScopeType
        : itemGodown?.locationScopeType || item.locationScopeType || 'Project Village';
      const officeLevelType = latest
        ? latest.officeLevelType
        : itemGodown?.officeLevelType || item.officeLevelType || '';
      const officeId = latest
        ? latest.officeId
        : itemGodown?.officeId || item.officeId || '';
      const officeName = latest
        ? latest.officeName
        : itemGodown?.officeName || item.officeName || '';
      const officeAddress = latest
        ? latest.officeAddress
        : itemGodown?.officeAddress || item.officeAddress || '';
      const currentVillage = latest
        ? latest.village
        : itemGodown?.village || item.village || item.villageName || '';

      const currentLocationLabel =
        currentLocationType === 'Allocated'
          ? `Allocated → ${latest?.recipientName || currentVillage || officeName || 'Recipient'}`
          : currentLocationType === 'Godown'
            ? currentGodownName || 'Store / Godown'
            : 'Not Placed in Godown Yet';

      return {
        item,
        itemId: item.id,
        itemCode: item.itemCode,
        itemName: item.itemName,
        subCategory: item.subCategory || '',
        assetTagSerialNo: item.assetTagSerialNo || '—',
        purchaseDate: item.purchaseDate || '',
        purchaseValue: Number(item.purchaseValue) || 0,
        assetCondition: latest?.condition || item.assetCondition || 'Working',
        assignedCustodian:
          item.assignedCustodian || latest?.custodian || 'Unassigned',
        currentLocationType,
        currentProjectId,
        currentProjectName,
        currentGodownId,
        currentGodownName,
        currentLocationLabel,
        locationScopeType,
        officeLevelType,
        officeId,
        officeName,
        officeAddress,
        currentVillage,
        allocatedRecipientType: latest?.recipientType || '',
        allocatedRecipientName: latest?.recipientName || '',
        lastMovementDate: latest?.date || item.purchaseDate || '',
        lastMovementType: latest?.type || 'Catalog Only',
        lastMovementRef: latest?.refNo || '',
        sourceOrderType: latest?.sourceOrderType || '',
        sourceOrderNo: latest?.sourceOrderNo || '',
        movementCount: events.length,
        costCategoryId: latest?.costCategoryId || '',
        costCategoryName: latest?.costCategoryName || '',
        costCentreId: latest?.costCentreId || '',
        costCentreName: latest?.costCentreName || '',
      };
    })
    .sort((a, b) => a.itemName.localeCompare(b.itemName));
}

export function buildStockMovementLedger(params: {
  godowns: InventoryGodownRecord[];
  items: InventoryItemRecord[];
  stockEntries: InventoryStockEntryRecord[];
  transfers: InventoryTransferRecord[];
  allocations: InventoryAllocationRecord[];
}): StockMovementRow[] {
  const { godowns, items, stockEntries, transfers, allocations } = params;
  const godownById = new Map<string, InventoryGodownRecord>();
  godowns.forEach((g) => godownById.set(g.id, g));
  const itemById = new Map<string, InventoryItemRecord>();
  items.forEach((it) => itemById.set(it.id, it));

  const rows: StockMovementRow[] = [];

  for (const e of stockEntries) {
    const g = godownById.get(e.godownId);
    const it = itemById.get(e.itemId);
    const qty = Number(e.quantity) || 0;
    const unit = it?.unit || e.unit || 'Piece';
    rows.push({
      id: `inward_${e.id}`,
      sourceModule: 'stockEntry',
      date: e.entryDate || '',
      createdAt: e.createdAt || '',
      movementType: e.entryType,
      movementSubType: e.entryType,
      refNo: e.voucherInvoiceNo || '—',
      sourceOrderType: e.sourceOrderType || '',
      sourceOrderNo: e.sourceOrderNo || '',
      itemId: e.itemId,
      itemCode: it?.itemCode || e.itemCode || '',
      itemName: it?.itemName || e.itemName || '',
      itemCategory: it?.itemCategory || e.itemCategory || 'Consumable Material',
      assetTagSerialNo: it?.assetTagSerialNo || e.assetTagSerialNo || '',
      unit,
      quantity: qty,
      signedDisplay: `+${formatQty(qty)} ${unit}`,
      valueRs: Number(e.totalValue) || qty * (Number(e.unitRate) || 0),
      fromLocation:
        e.entryType === 'Opening Stock'
          ? 'Opening Balance'
          : e.vendorName || 'Purchase / Supplier',
      toLocation: g?.name || e.godownName || 'Godown',
      projectId: g?.projectId || e.projectId || '',
      projectName: g?.projectName || e.projectName || '',
      toProjectId: g?.projectId || e.projectId || '',
      toProjectName: g?.projectName || e.projectName || '',
      godownId: e.godownId,
      godownName: g?.name || e.godownName || '',
      toGodownId: e.godownId,
      toGodownName: g?.name || e.godownName || '',
      locationScopeType: g?.locationScopeType || e.locationScopeType || 'Project Village',
      officeLevelType: g?.officeLevelType || e.officeLevelType || '',
      officeId: g?.officeId || e.officeId || '',
      officeName: g?.officeName || e.officeName || '',
      officeAddress: g?.officeAddress || e.officeAddress || '',
      village: g?.village || g?.villageName || e.village || '',
      costCategoryId: e.costCategoryId || '',
      costCategoryName: e.costCategoryName || '',
      costCentreId: e.costCentreId || '',
      costCentreName: e.costCentreName || '',
      remarks: e.remarks || '',
    });
  }

  for (const t of transfers) {
    const fromG = godownById.get(t.fromGodownId);
    const toG = godownById.get(t.toGodownId);
    const it = itemById.get(t.itemId);
    const qty = Number(t.quantity) || 0;
    const unit = it?.unit || t.unit || 'Piece';
    const estRate = Number(it?.purchaseValue) || 0;
    rows.push({
      id: `transfer_${t.id}`,
      sourceModule: 'transfer',
      date: t.transferDate || '',
      createdAt: t.createdAt || '',
      movementType: 'Stock Transfer',
      movementSubType: t.transferType || 'Store to Store',
      refNo: t.challanRefNo || '—',
      sourceOrderType: '',
      sourceOrderNo: '',
      itemId: t.itemId,
      itemCode: it?.itemCode || t.itemCode || '',
      itemName: it?.itemName || t.itemName || '',
      itemCategory: it?.itemCategory || t.itemCategory || 'Consumable Material',
      assetTagSerialNo: it?.assetTagSerialNo || t.assetTagSerialNo || '',
      unit,
      quantity: qty,
      signedDisplay: `⇄ ${formatQty(qty)} ${unit}`,
      valueRs: qty * estRate,
      fromLocation: [t.fromProjectName || fromG?.projectName, fromG?.name || t.fromGodownName]
        .filter(Boolean)
        .join(' · '),
      toLocation: [t.toProjectName || toG?.projectName, toG?.name || t.toGodownName]
        .filter(Boolean)
        .join(' · '),
      projectId: t.fromProjectId || t.projectId || '',
      projectName: t.fromProjectName || t.projectName || '',
      toProjectId: t.toProjectId || '',
      toProjectName: t.toProjectName || '',
      godownId: t.fromGodownId,
      godownName: fromG?.name || t.fromGodownName || '',
      toGodownId: t.toGodownId,
      toGodownName: toG?.name || t.toGodownName || '',
      locationScopeType: toG?.locationScopeType || t.locationScopeType || 'Project Village',
      officeLevelType: toG?.officeLevelType || t.officeLevelType || '',
      officeId: toG?.officeId || t.officeId || '',
      officeName: toG?.officeName || t.officeName || '',
      officeAddress: toG?.officeAddress || t.officeAddress || '',
      village:
        t.toVillage ||
        toG?.village ||
        toG?.villageName ||
        fromG?.village ||
        t.village ||
        '',
      costCategoryId: t.costCategoryId || '',
      costCategoryName: t.costCategoryName || '',
      costCentreId: t.costCentreId || '',
      costCentreName: t.costCentreName || '',
      remarks: t.remarks || '',
    });
  }

  for (const a of allocations) {
    const g = godownById.get(a.godownId);
    const it = itemById.get(a.itemId);
    const qty = Number(a.quantity) || 0;
    const unit = it?.unit || a.unit || 'Piece';
    const recipient =
      a.recipientType === 'Beneficiary'
        ? `${a.recipientName || 'Beneficiary'}${a.beneficiaryUniqueId ? ` (${a.beneficiaryUniqueId})` : ''}`
        : a.recipientType === 'VDC / SHG'
          ? `VDC/SHG: ${a.vdcShgName || a.recipientName || a.village}`
          : a.locationScopeType === 'Office Level'
            ? `Office: ${a.officeName || a.recipientName}`
            : `Village: ${a.village || a.recipientName}`;
    rows.push({
      id: `alloc_${a.id}`,
      sourceModule: 'allocation',
      date: a.handoverDate || '',
      createdAt: a.createdAt || '',
      movementType: 'Village / Beneficiary Allocation',
      movementSubType: a.recipientType,
      refNo: a.allocationRefNo || '—',
      sourceOrderType: '',
      sourceOrderNo: '',
      itemId: a.itemId,
      itemCode: it?.itemCode || a.itemCode || '',
      itemName: it?.itemName || a.itemName || '',
      itemCategory: it?.itemCategory || a.itemCategory || 'Consumable Material',
      assetTagSerialNo: it?.assetTagSerialNo || a.assetTagSerialNo || '',
      unit,
      quantity: qty,
      signedDisplay: `-${formatQty(qty)} ${unit}`,
      valueRs: qty * (Number(it?.purchaseValue) || 0),
      fromLocation: g?.name || a.godownName || 'Godown',
      toLocation: recipient,
      projectId: g?.projectId || a.projectId || '',
      projectName: g?.projectName || a.projectName || '',
      toProjectId: a.projectId || '',
      toProjectName: a.projectName || '',
      godownId: a.godownId,
      godownName: g?.name || a.godownName || '',
      toGodownId: '',
      toGodownName: '',
      locationScopeType: a.locationScopeType || g?.locationScopeType || 'Project Village',
      officeLevelType: a.officeLevelType || g?.officeLevelType || '',
      officeId: a.officeId || g?.officeId || '',
      officeName: a.officeName || g?.officeName || '',
      officeAddress: a.officeAddress || g?.officeAddress || '',
      village: a.village || a.villageName || g?.village || '',
      costCategoryId: a.costCategoryId || '',
      costCategoryName: a.costCategoryName || '',
      costCentreId: a.costCentreId || '',
      costCentreName: a.costCentreName || '',
      remarks: a.remarks || '',
    });
  }

  rows.sort(
    (a, b) =>
      (b.date || '').localeCompare(a.date || '') ||
      (b.createdAt || '').localeCompare(a.createdAt || '')
  );

  return rows;
}

const EXCEL_TEXT_HEADER_RE =
  /(code|tag|serial|phone|mobile|challan|voucher|invoice|ref|beneficiary\s*id|unique\s*id|gstin|pan|work\s*order|po\s*number|po\s*\/\s*wo|hsn)/i;

export function exportInventoryToExcel(
  sheets: Array<{ name: string; rows: Record<string, unknown>[] }>,
  filename: string
) {
  const wb = XLSX.utils.book_new();

  sheets.forEach((sheet, idx) => {
    const safeRows =
      sheet.rows.length > 0 ? sheet.rows : [{ Message: 'No records matched active filters' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    const headers = Object.keys(safeRows[0] || {});

    if (ws['!ref']) {
      const range = XLSX.utils.decode_range(ws['!ref']);
      for (let C = range.s.c; C <= range.e.c; C++) {
        const header = headers[C] || '';
        const forceTextCol = EXCEL_TEXT_HEADER_RE.test(header);
        for (let R = range.s.r + 1; R <= range.e.r; R++) {
          const addr = XLSX.utils.encode_cell({ r: R, c: C });
          const cell = ws[addr];
          if (!cell) continue;
          const raw = String(cell.v ?? '');
          if (
            forceTextCol ||
            /^0\d+$/.test(raw) ||
            /^\d{10,}$/.test(raw)
          ) {
            cell.t = 's';
            cell.v = raw;
            cell.z = '@';
          }
        }
      }
    }

    ws['!cols'] = headers.map((h) => {
      const maxLen = safeRows.reduce((max, row) => {
        const len = String(row?.[h] ?? '').length;
        return len > max ? len : max;
      }, h.length);
      return { wch: Math.min(42, Math.max(12, maxLen + 3)) };
    });

    const cleanSheetName =
      (sheet.name || `Sheet${idx + 1}`).replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) ||
      `Sheet${idx + 1}`;
    XLSX.utils.book_append_sheet(wb, ws, cleanSheetName);
  });

  const safeName = filename.toLowerCase().endsWith('.xlsx')
    ? filename
    : `${filename.replace(/\.csv$/i, '')}.xlsx`;
  XLSX.writeFile(wb, safeName);
}
