/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  resolveCraSubFormKey,
  type FilteredAnalyticsResult,
  type FormSelectionKey,
  type GeoProjectFilters,
} from '../utils/analytics';
import {
  Database,
  ExternalLink,
  FileText,
  IndianRupee,
  LandPlot,
  MapPin,
  RotateCcw,
  Sparkles,
  Table2,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface DashboardOverviewProps {
  analytics: FilteredAnalyticsResult;
  filters: GeoProjectFilters;
  onResetFilters: () => void;
  onOpenFormTab: (tabId: string) => void;
  onViewFormTable: (formKey: FormSelectionKey) => void;
  onLoadSeedData: () => void;
  canSeedOrReset?: boolean;
  roleLabel?: string;
  hideFilterStrip?: boolean;
  filteredVillages?: string[];
}

const fmtNum = (n: number, decimals = 2) =>
  n.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const fmtRs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export default function DashboardOverview({
  analytics,
  filters,
  onResetFilters,
  onOpenFormTab,
  onViewFormTable,
  onLoadSeedData,
  canSeedOrReset = false,
  roleLabel,
  hideFilterStrip = false,
  filteredVillages,
}: DashboardOverviewProps) {
  const { activeOrganization, isOrganizationLocked, isProjectLocked, allVillages } =
    usePortalConfig();
  const { filtered, totals, formSummaries } = analytics;

  const hasActiveFilters =
    (!isOrganizationLocked && filters.organization !== 'ALL') ||
    (!isProjectLocked && filters.project !== 'ALL') ||
    filters.state !== 'ALL' ||
    filters.district !== 'ALL' ||
    filters.block !== 'ALL' ||
    filters.cluster !== 'ALL' ||
    filters.gramPanchayat !== 'ALL' ||
    filters.village !== 'ALL';

  const hasUpperScopeFilter =
    filters.organization !== 'ALL' ||
    filters.project !== 'ALL' ||
    filters.state !== 'ALL' ||
    filters.district !== 'ALL' ||
    filters.block !== 'ALL' ||
    filters.cluster !== 'ALL' ||
    filters.gramPanchayat !== 'ALL';

  const activeScopeParts = [
    filters.organization !== 'ALL'
      ? `Organization: ${activeOrganization?.name || 'Selected Organization'}`
      : null,
    filters.project !== 'ALL' ? 'Project Filter Active' : null,
    filters.state !== 'ALL' ? `State: ${filters.state}` : null,
    filters.district !== 'ALL' ? `District: ${filters.district}` : null,
    filters.block !== 'ALL' ? `Block: ${filters.block}` : null,
    filters.cluster !== 'ALL' ? `Cluster: ${filters.cluster}` : null,
    filters.gramPanchayat !== 'ALL' ? `GP: ${filters.gramPanchayat}` : null,
    filters.village !== 'ALL' ? `Village: ${filters.village}` : null,
  ].filter(Boolean);

  // Village-wise chart covering Master Catalog + ALL 10 Pre-defined Forms
  const villageData = useMemo(() => {
    const scopedPool = hasUpperScopeFilter
      ? filteredVillages ?? totals.activeVillagesList
      : allVillages;
    const villageNames = Array.from(
      new Set<string>([
        ...(filters.village !== 'ALL' ? [filters.village] : scopedPool),
        ...totals.activeVillagesList,
      ])
    ).filter((v) =>
      filters.village === 'ALL'
        ? Boolean(String(v ?? '').trim())
        : String(v ?? '').trim().toLowerCase() === String(filters.village ?? '').trim().toLowerCase()
    );

    const sameVillage = (val: string | undefined, target: string) =>
      String(val ?? '').trim().toLowerCase() === String(target ?? '').trim().toLowerCase();

    return villageNames.map((v) => {
      const benCount = filtered.beneficiaries.filter((b) => sameVillage(b.village, v)).length;
      const formCount =
        filtered.landRecords.filter((r) => sameVillage(r.village, v)).length +
        filtered.activities.filter((r) => sameVillage(r.village, v)).length +
        filtered.trainings.filter((r) => sameVillage(r.village, v)).length +
        filtered.nutritionLogs.filter((r) => sameVillage(r.village, v)).length +
        filtered.convergences.filter((r) => sameVillage(r.village, v)).length +
        filtered.sprinklers.filter((r) => sameVillage(r.village, v)).length +
        filtered.cropDemoRecords.filter((r) => sameVillage(r.village, v)).length +
        filtered.waterBudgets.filter((r) => sameVillage(r.village, v)).length +
        filtered.netPlans.filter((r) => sameVillage(r.village, v)).length +
        filtered.rainfallLogs.filter((r) => sameVillage(r.village, v)).length +
        filtered.dugwellLogs.filter((r) => sameVillage(r.village, v)).length +
        filtered.waterStorageStructures.filter((r) => sameVillage(r.village, v)).length +
        filtered.swcWorks.filter((r) => sameVillage(r.village, v)).length +
        filtered.cropCuttingLogs.filter((r) => sameVillage(r.village, v)).length +
        filtered.kharifCropSurveys.filter((r) => sameVillage(r.village, v)).length +
        filtered.rabiCropSurveys.filter((r) => sameVillage(r.village, v)).length +
        filtered.zaidCropSurveys.filter((r) => sameVillage(r.village, v)).length +
        filtered.financeGrants.filter((r) => sameVillage(r.village, v)).length +
        filtered.financeBudgets.filter((r) => sameVillage(r.village, v)).length +
        filtered.financeExpenses.filter((r) => sameVillage(r.village, v)).length +
        filtered.financeBeneficiaryAccounts.filter((r) => sameVillage(r.village, v)).length +
        filtered.financeVendorAccounts.filter((r) => sameVillage(r.village, v)).length +
        filtered.financeWorkOrders.filter((r) => sameVillage(r.village, v)).length +
        filtered.financePurchaseOrders.filter((r) => sameVillage(r.village, v)).length +
        filtered.inventoryGodowns.filter((r) => sameVillage(r.village, v)).length +
        filtered.inventoryItems.filter((r) => sameVillage(r.village, v)).length +
        filtered.inventoryStockEntries.filter((r) => sameVillage(r.village, v)).length +
        filtered.inventoryTransfers.filter((r) => sameVillage(r.village, v)).length +
        filtered.inventoryAllocations.filter((r) => sameVillage(r.village, v)).length;

      return {
        name: v,
        Beneficiaries: benCount,
        'Form Entries': formCount,
      };
    });
  }, [
    filtered,
    filters.village,
    hasUpperScopeFilter,
    filteredVillages,
    allVillages,
    totals.activeVillagesList,
  ]);

  // Gender Distribution
  const maleCount = filtered.beneficiaries.filter((b) => b.gender === 'Male').length;
  const femaleCount = filtered.beneficiaries.filter((b) => b.gender === 'Female').length;
  const otherCount = filtered.beneficiaries.filter((b) => b.gender === 'Other').length;

  const genderData = [
    { name: 'Male', value: maleCount, color: '#2563eb' },
    { name: 'Female', value: femaleCount, color: '#0d9488' },
    { name: 'Other', value: otherCount, color: '#64748b' },
  ].filter((g) => g.value > 0);

  // Direct vs Indirect split
  const totalCategorized = totals.directBeneficiariesCount + totals.indirectBeneficiariesCount;
  const directPercentage =
    totalCategorized > 0
      ? Math.round((totals.directBeneficiariesCount / totalCategorized) * 100)
      : 0;
  const indirectPercentage =
    totalCategorized > 0 ? 100 - directPercentage : 0;

  // Recent Activity Feed across Pre-defined Forms
  const recentActivities = useMemo(() => {
    const items = [
      ...filtered.landRecords.map((lr) => ({
        formKey: 'landRecords' as FormSelectionKey,
        code: 'Baseline',
        type: 'Land Records Detail',
        name: lr.farmerName || `Khasra ${lr.khasraNumber || '—'}`,
        detail: `Khasra ${lr.khasraNumber || '—'} · ${Number(lr.cultivableAreaHa || 0).toFixed(2)} Ha`,
        village: lr.village,
        date: lr.createdAt,
      })),
      ...filtered.activities.map((a) => {
        const subKey = resolveCraSubFormKey(a);
        return {
          formKey: `cra:${subKey}` as FormSelectionKey,
          code: 'CRA',
          type: a.activityName || 'CRA Activity',
          name: a.nameOfFarmer,
          detail: a.activityName,
          village: a.village,
          date: a.createdAt,
        };
      }),
      ...filtered.trainings.map((t) => ({
        formKey: 'trainings' as FormSelectionKey,
        code: 'Form 2',
        type: 'Training / Meeting',
        name: t.nameOfParticipant,
        detail: t.activityName || t.agenda,
        village: t.village,
        date: t.createdAt,
      })),
      ...filtered.nutritionLogs.map((n) => ({
        formKey: 'nutritionLogs' as FormSelectionKey,
        code: 'Form 3',
        type: 'Health & Nutrition',
        name: n.nameOfFarmer,
        detail: n.activityName,
        village: n.village,
        date: n.createdAt,
      })),
      ...filtered.convergences.map((c) => ({
        formKey: 'convergences' as FormSelectionKey,
        code: 'Form 4',
        type: 'Convergence',
        name: c.nameOfBeneficiary,
        detail: `${c.activityName} (${c.workStatus})`,
        village: c.village,
        date: c.createdAt,
      })),
      ...filtered.sprinklers.map((s) => ({
        formKey: 'sprinklers' as FormSelectionKey,
        code: 'Form 5',
        type: 'Beneficiary Cash Contribution Register',
        name: s.nameOfFarmer,
        detail: s.activity,
        village: s.village,
        date: s.createdAt,
      })),
      ...filtered.cropDemoRecords.map((cd) => ({
        formKey: 'cropDemoRecords' as FormSelectionKey,
        code: 'Form 8',
        type: 'Crop Demo Sheet',
        name: cd.nameOfFarmer,
        detail: `${cd.mainCrop} → ${cd.demoCrop} (${cd.demoAreaHa || 0} Ha)`,
        village: cd.village,
        date: cd.createdAt,
      })),
      ...filtered.waterBudgets.map((wb) => ({
        formKey: 'waterBudgets' as FormSelectionKey,
        code: 'Form 9',
        type: 'Water Budget',
        name: `${wb.village} (${wb.monthYear})`,
        detail: `Balance ${Number(wb.finalWaterBalance || 0).toFixed(2)} Cr.L · ${wb.status}`,
        village: wb.village,
        date: wb.createdAt,
      })),
      ...filtered.netPlans.map((np) => ({
        formKey: 'netPlans' as FormSelectionKey,
        code: 'Form 10',
        type: 'भूमि नियोजन पत्रिका',
        name: np.farmerName,
        detail: `Khasra ${np.khasraNo || '—'} · ${Number(np.totalAreaHa || 0).toFixed(2)} Ha`,
        village: np.village,
        date: np.createdAt,
      })),
      ...filtered.rainfallLogs.map((r) => ({
        formKey: 'rainfallLogs' as FormSelectionKey,
        code: 'Form 11',
        type: 'Daily Rainfall Log',
        name: `${r.village} (${r.monthYear || r.month || ''})`,
        detail: `${Number(r.totalMonthlyRainfallMm || 0).toFixed(1)} mm · ${r.totalRainyDays || 0} rainy days`,
        village: r.village,
        date: r.createdAt,
      })),
      ...filtered.dugwellLogs.map((d) => ({
        formKey: 'dugwellLogs' as FormSelectionKey,
        code: 'Form 12',
        type: 'Dugwell Monitoring',
        name: `${d.village} (${d.hydrologicalYear || ''})`,
        detail: `${d.totalObservationWells || 0} wells · ${d.totalMeasurementsLogged || 0} readings`,
        village: d.village,
        date: d.createdAt,
      })),
      ...filtered.waterStorageStructures.map((w) => ({
        formKey: 'waterStorageStructures' as FormSelectionKey,
        code: 'WHS',
        type: 'Water Storage Structure (WHS)',
        name: w.beneficiaryName || w.ownership || w.structureType,
        detail: `${w.structureType} · ${Number(w.storageCapacityTcm || 0).toFixed(3)} TCM`,
        village: w.village,
        date: w.createdAt,
      })),
      ...filtered.swcWorks.map((s) => ({
        formKey: 'swcWorks' as FormSelectionKey,
        code: 'SWC',
        type: 'Soil & Water Conservation (SWC) Works',
        name: s.beneficiaryName || s.ownership || s.activityWork || s.swcWorkCategory,
        detail: `${s.activityWork || s.swcWorkCategory} · ${Number(s.earthworkCum || 0).toFixed(2)} m³ · ${Number(s.areaTreatedHa || 0).toFixed(2)} ha`,
        village: s.village,
        date: s.createdAt,
      })),
      ...filtered.cropCuttingLogs.map((cc) => ({
        formKey: 'cropCuttingLogs' as FormSelectionKey,
        code: 'Form 13',
        type: 'Crop Cutting Data',
        name: `${cc.village} (${cc.crop || 'Sheet'})`,
        detail: `${cc.totalFarmerRows || 0} farmer plots · ${cc.season || ''}`,
        village: cc.village,
        date: cc.createdAt,
      })),
      ...filtered.kharifCropSurveys.map((k) => ({
        formKey: 'kharifCropSurveys' as FormSelectionKey,
        code: 'Survey',
        type: 'Kharif Crop Survey',
        name: k.farmerName,
        detail: `Khasra ${k.khasraNumber || '—'} · ${Number(k.totalAreaSownHa || 0).toFixed(2)} Ha`,
        village: k.village,
        date: k.createdAt,
      })),
      ...filtered.rabiCropSurveys.map((r) => ({
        formKey: 'rabiCropSurveys' as FormSelectionKey,
        code: 'Survey',
        type: 'Rabi Crop Survey',
        name: r.farmerName,
        detail: `Khasra ${r.khasraNumber || '—'} · ${Number(r.totalAreaSownHa || 0).toFixed(2)} Ha`,
        village: r.village,
        date: r.createdAt,
      })),
      ...filtered.zaidCropSurveys.map((z) => ({
        formKey: 'zaidCropSurveys' as FormSelectionKey,
        code: 'Survey',
        type: 'Zaid Crop Survey',
        name: z.farmerName,
        detail: `Khasra ${z.khasraNumber || '—'} · ${Number(z.totalAreaSownHa || 0).toFixed(2)} Ha`,
        village: z.village,
        date: z.createdAt,
      })),
      ...filtered.financeGrants.map((g) => ({
        formKey: 'financeGrants' as FormSelectionKey,
        code: 'Finance',
        type: 'Grants & Receipts',
        name: g.grantTitle || g.donorName,
        detail: `${g.status} · ${fmtRs(Number(g.sanctionedAmount || 0))}`,
        village: g.village || g.districtName || '—',
        date: g.createdAt,
      })),
      ...filtered.financeExpenses.map((e) => ({
        formKey: 'financeExpenses' as FormSelectionKey,
        code: 'Finance',
        type: 'Expense Entry',
        name: e.vendorPayeeName || e.voucherNo,
        detail: `${e.approvalStatus} · ${fmtRs(Number(e.netAmount || e.grossAmount || 0))}`,
        village: e.village || e.districtName || '—',
        date: e.createdAt,
      })),
      ...filtered.financeWorkOrders.map((w) => ({
        formKey: 'financeWorkOrders' as FormSelectionKey,
        code: 'Finance',
        type: 'Work Order',
        name: w.workTitle || w.workOrderNo,
        detail: `${w.orderStatus} · ${fmtRs(Number(w.grossWorkOrderValue || 0))}`,
        village: w.village || w.districtName || '—',
        date: w.createdAt,
      })),
      ...filtered.financePurchaseOrders.map((p) => ({
        formKey: 'financePurchaseOrders' as FormSelectionKey,
        code: 'Finance',
        type: 'Purchase Order',
        name: p.poNumber || p.vendorName,
        detail: `${p.poStatus} · ${fmtRs(Number(p.grandTotalPoValue || 0))}`,
        village: p.village || p.districtName || '—',
        date: p.createdAt,
      })),
      ...filtered.inventoryStockEntries.map((s) => ({
        formKey: 'inventoryStockEntries' as FormSelectionKey,
        code: 'Inventory',
        type: 'Stock Inward',
        name: s.itemName,
        detail: `${s.quantity} ${s.unit} · ${fmtRs(Number(s.totalValue || 0))}`,
        village: s.village || s.godownName || '—',
        date: s.createdAt,
      })),
      ...filtered.inventoryAllocations.map((a) => ({
        formKey: 'inventoryAllocations' as FormSelectionKey,
        code: 'Inventory',
        type: 'Allocation',
        name: `${a.itemName} → ${a.recipientName}`,
        detail: `${a.quantity} ${a.unit} (${a.recipientType})`,
        village: a.village || '—',
        date: a.createdAt,
      })),
    ];

    return items
      .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
      .slice(0, 10);
  }, [filtered]);

  return (
    <div className="space-y-3">
      {/* Consolidated Executive Overview Header & KPI Strip */}
      <div className="rounded-xl border border-[#a8c2f8] bg-white overflow-hidden">
        <div className="bg-[#C6D9FC] px-3.5 py-2.5 border-b border-[#a8c2f8] flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 leading-tight">
                All Forms Summary & Field Monitoring Dashboard
              </h1>
              <span className="text-[11px] font-semibold text-slate-700">
                Rural Development & CRA Monitoring
                {activeOrganization ? ` · ${activeOrganization.name}` : ''}
                {roleLabel ? ` · ${roleLabel}` : ''}
                {` · ${totals.totalFormsConfigured} Forms`}
              </span>
            </div>
            <p className="text-[11px] text-slate-700 leading-snug mt-0.5 truncate" title="Live overview of Master Catalog, Baseline, CRA sub-forms, Pre-defined Forms, WHS, Surveys, Finance, Inventory, and Temporary Forms. Filter by Organization, Project, State, District, Block, Working Cluster, Gram Panchayat, or Working Village above.">
              Live overview of Master Catalog, Baseline, CRA, Pre-defined, WHS, Surveys, Finance, Inventory & Temp Forms — use the filters above to narrow results.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {canSeedOrReset && totals.totalBeneficiaries === 0 && !hasActiveFilters && (
              <button
                type="button"
                onClick={onLoadSeedData}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[11px] font-semibold transition inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                <span>Populate Demo Data</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onViewFormTable('all')}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>View All Records Table</span>
            </button>
          </div>
        </div>

        {/* Compact Consolidated 4 KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 xl:divide-x divide-slate-200 bg-white">
          <div className="px-3.5 py-2.5 sm:border-r sm:border-b xl:border-b-0 xl:border-r-0 border-slate-200">
            <div className="flex items-center justify-between gap-2 text-slate-500">
              <span className="text-[11px] font-semibold truncate">Unique Farms / Farmers</span>
              <Users className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums leading-tight">
                {totals.uniqueFarmsCount.toLocaleString('en-IN')}
              </div>
              <div className="text-[10.5px] text-slate-500 truncate text-right" title={`${totals.totalBeneficiaries} in Master Catalog · ${totals.activeVillagesCount} active villages`}>
                {totals.totalBeneficiaries} Master · {totals.activeVillagesCount} villages
              </div>
            </div>
          </div>

          <div className="px-3.5 py-2.5 sm:border-b xl:border-b-0 border-slate-200">
            <div className="flex items-center justify-between gap-2 text-slate-500">
              <span className="text-[11px] font-semibold truncate">Total Form Entries</span>
              <Database className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums leading-tight">
                {totals.totalFormEntries.toLocaleString('en-IN')}
              </div>
              <div className="text-[10.5px] text-slate-500 truncate text-right" title={`${totals.formsWithEntriesCount}/${totals.predefinedFormCount} pre-defined active · ${totals.temporaryFormCount} temp forms`}>
                {totals.formsWithEntriesCount}/{totals.predefinedFormCount} active · {totals.temporaryFormCount} temp
              </div>
            </div>
          </div>

          <div className="px-3.5 py-2.5 sm:border-r xl:border-r-0 border-slate-200">
            <div className="flex items-center justify-between gap-2 text-slate-500">
              <span className="text-[11px] font-semibold truncate">Farm & Treated Area</span>
              <LandPlot className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums leading-tight">
                {fmtNum(totals.combinedFarmAreaHa)} Ha
              </div>
              <div className="text-[10.5px] text-slate-500 truncate text-right" title={`${fmtNum(totals.totalTreatedInterventionAreaHa)} Ha treated (Sprinkler, Demo, Conv.)`}>
                {fmtNum(totals.totalTreatedInterventionAreaHa)} Ha treated
              </div>
            </div>
          </div>

          <div className="px-3.5 py-2.5">
            <div className="flex items-center justify-between gap-2 text-slate-500">
              <span className="text-[11px] font-semibold truncate">Program Funding & Profit</span>
              <IndianRupee className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            </div>
            <div className="flex items-baseline justify-between gap-2 mt-0.5">
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums leading-tight">
                {fmtRs(totals.totalProgramFunding)}
              </div>
              <div className="text-[10.5px] text-slate-500 truncate text-right" title={`Crop Demo Net Profit: ${fmtRs(totals.cropDemoNetProfit)}`}>
                Profit: {fmtRs(totals.cropDemoNetProfit)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Active Filter Strip */}
      {!hideFilterStrip && hasActiveFilters && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="text-blue-900 font-medium">
            Showing filtered summary for:{' '}
            <span className="font-bold">{activeScopeParts.join(' · ')}</span>
          </div>
          <button
            type="button"
            onClick={onResetFilters}
            className="text-blue-700 hover:text-blue-900 font-semibold inline-flex items-center gap-1 transition whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Filters</span>
          </button>
        </div>
      )}

      {/* Complete All-Forms Summary Matrix */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              All Forms Summary Breakdown
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Complete record counts, village reach, and calculated indicators across all modules — Master, CRA sub-forms, Pre-defined Forms, WHS, Surveys, Finance, Inventory, and Temporary Forms.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onViewFormTable('all')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 inline-flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Open Combined Table</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Form</th>
                <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Entries</th>
                <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Villages</th>
                <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Key Calculation</th>
                <th className="px-4 py-3 text-left font-semibold whitespace-nowrap">Additional Details</th>
                <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {formSummaries.map((item) => (
                <tr key={item.key} className="hover:bg-slate-50/70 transition-colors">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="text-[11px] text-slate-500">{item.code}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                    {item.count.toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                    {item.villagesCount}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {item.primaryMetricValue}
                    </span>
                    <span className="text-slate-500 ml-1.5">· {item.primaryMetricLabel}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                    {item.secondaryMetricText}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => onViewFormTable(item.key)}
                        className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold transition inline-flex items-center gap-1"
                      >
                        <Table2 className="w-3 h-3" />
                        <span>Table</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenFormTab(item.tabId)}
                        className="px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold transition inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {/* Temporary Forms Summary Row */}
              <tr className="bg-slate-50/40 hover:bg-slate-50 transition-colors">
                <td className="px-4 py-3 whitespace-nowrap">
                  <div className="font-semibold text-slate-900">Create Own Forms</div>
                  <div className="text-[11px] text-slate-500">Dynamic Builder</div>
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                  {filtered.customForms.reduce((acc, cf) => acc + (cf.submissionCount || 0), 0)}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                  —
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {filtered.customForms.length}
                  </span>
                  <span className="text-slate-500 ml-1.5">· Custom Forms</span>
                </td>
                <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                  {filtered.customForms.filter((f) => f.isActive).length} active forms available in dropdown
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <div className="inline-flex items-center justify-end gap-2">
                    {filtered.customForms.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onViewFormTable(`custom:${filtered.customForms[0].id}`)}
                        className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold transition inline-flex items-center gap-1"
                      >
                        <Table2 className="w-3 h-3" />
                        <span>Table</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenFormTab('tempForms')}
                      className="px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold transition inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Manage</span>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
            <tfoot className="bg-slate-100 border-t border-slate-300 font-bold text-slate-900">
              <tr>
                <td className="px-4 py-3">Grand Total (All Forms &amp; Catalog)</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {totals.totalAllRecordsIncludingCatalog.toLocaleString('en-IN')}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {totals.activeVillagesCount}
                </td>
                <td className="px-4 py-3 font-mono tabular-nums" colSpan={3}>
                  {totals.uniqueFarmsCount} Unique Farms · {fmtNum(totals.combinedFarmAreaHa)} Ha Farm Area ·{' '}
                  {fmtRs(totals.totalProgramFunding)} Program Fund
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Main Graph & Demographics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Village Wise Performance across ALL 10 Forms */}
        <div className="lg:col-span-8 bg-white p-6 rounded-xl border border-slate-200">
          <div className="mb-4">
            <h3 className="text-base font-bold text-slate-900">
              Village-Wise Distribution (All Forms)
            </h3>
            <p className="text-xs text-slate-500">
              Registered beneficiaries and combined submissions across all modules per village.
            </p>
          </div>

          <div className="h-72 w-full text-xs">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={villageData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 11 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Beneficiaries" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Form Entries" fill="#0f172a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Gender Distribution Donut */}
        <div className="lg:col-span-4 bg-white p-6 rounded-xl border border-slate-200 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Farmer Demographics</h3>
            <p className="text-xs text-slate-500">
              Gender breakdown from filtered Master Catalog records.
            </p>
          </div>

          <div className="h-52 w-full flex items-center justify-center relative my-3">
            {filtered.beneficiaries.length === 0 ? (
              <div className="text-center text-slate-400">
                <Users className="w-10 h-10 mx-auto mb-1 text-slate-300" />
                <span className="text-xs">No catalog entries in current filter</span>
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={genderData}
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={76}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {genderData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                    {filtered.beneficiaries.length}
                  </span>
                  <span className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">
                    Farmers
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-3 border-t border-slate-100">
            <div>
              <span className="block text-[11px] text-slate-500 font-medium">Male</span>
              <span className="text-base font-bold text-blue-700 font-mono tabular-nums">
                {maleCount}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 font-medium">Female</span>
              <span className="text-base font-bold text-teal-700 font-mono tabular-nums">
                {femaleCount}
              </span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500 font-medium">Other</span>
              <span className="text-base font-bold text-slate-700 font-mono tabular-nums">
                {otherCount}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Beneficiary Split + Conservation Snapshot & Recent Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white p-6 rounded-xl border border-slate-200 flex flex-col justify-between space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Beneficiary Reach & Conservation
            </h3>
            <p className="text-xs text-slate-500">
              Direct vs. indirect reach and natural resource planning metrics.
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-slate-700">Direct Beneficiaries</span>
                <span className="font-bold font-mono tabular-nums text-slate-900">
                  {totals.directBeneficiariesCount} ({directPercentage}%)
                </span>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-blue-600 h-full transition-all"
                  style={{ width: `${directPercentage}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-slate-700">Indirect Beneficiaries</span>
                <span className="font-bold font-mono tabular-nums text-slate-900">
                  {totals.indirectBeneficiariesCount} ({indirectPercentage}%)
                </span>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-slate-600 h-full transition-all"
                  style={{ width: `${indirectPercentage}%` }}
                />
              </div>
            </div>
          </div>

          <dl className="pt-4 border-t border-slate-100 divide-y divide-slate-100 text-xs">
            <div className="py-1.5 flex items-center justify-between">
              <dt className="text-slate-600">Water Budget Status</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">
                {totals.waterBudgetSafeCount} Safe · {totals.waterBudgetUnsafeCount} Unsafe
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between">
              <dt className="text-slate-600">Net Plan Earthwork</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">
                {fmtNum(totals.netPlanTotalEarthworkCum, 1)} m³
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between">
              <dt className="text-slate-600">Proposed Plantation</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">
                {totals.netPlanProposedPlants.toLocaleString('en-IN')} plants
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between">
              <dt className="text-slate-600">Crop Demo Production</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">
                {fmtNum(totals.cropDemoProductionKg, 0)} kg
              </dd>
            </div>
          </dl>
        </div>

        {/* Recent Submissions Log across ALL 10 Forms */}
        <div className="lg:col-span-8 bg-white p-6 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Recent Submissions Across All Forms
              </h3>
              <p className="text-xs text-slate-500">
                Latest entries recorded across all forms and modules within the current filter scope.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onViewFormTable('all')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 whitespace-nowrap transition"
            >
              View All →
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {recentActivities.length === 0 ? (
              <div className="text-center py-12 border border-dashed border-slate-200 rounded-lg">
                <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-500">
                  No submissions found in this filter scope. Log an entry in any form to track progress.
                </p>
              </div>
            ) : (
              recentActivities.map((act, index) => (
                <button
                  key={index}
                  type="button"
                  onClick={() => onViewFormTable(act.formKey)}
                  className="w-full py-3 px-2 -mx-2 rounded-lg hover:bg-slate-50 transition flex items-center justify-between gap-4 text-left"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-blue-700">
                      {act.code} · {act.type}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                      {act.name}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{act.detail}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex items-center gap-1 text-xs text-slate-600">
                      <MapPin className="w-3 h-3 text-slate-400" />
                      <span>{act.village}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                      {act.date ? new Date(act.date).toLocaleDateString() : '—'}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
