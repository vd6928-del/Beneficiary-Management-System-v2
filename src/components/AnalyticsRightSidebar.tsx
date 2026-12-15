/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  EMPTY_GEO_PROJECT_FILTERS,
  type FilteredAnalyticsResult,
  type FilterOptions,
  type FormSelectionKey,
  type GeoProjectFilters,
} from '../utils/analytics';
import {
  Calculator,
  Filter,
  RotateCcw,
  Table2,
  X,
} from 'lucide-react';
import { usePortalConfig } from '../contexts/PortalConfigContext';

interface AnalyticsRightSidebarProps {
  filters: GeoProjectFilters;
  filterOptions: FilterOptions;
  analytics: FilteredAnalyticsResult;
  onChangeFilters: (next: GeoProjectFilters) => void;
  onSelectFormTable: (formKey: FormSelectionKey) => void;
  onClose?: () => void;
}

const fmtNum = (n: number, decimals = 2) =>
  n.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const fmtCurrency = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

export default function AnalyticsRightSidebar({
  filters,
  filterOptions,
  analytics,
  onChangeFilters,
  onSelectFormTable,
  onClose,
}: AnalyticsRightSidebarProps) {
  const {
    isOrganizationLocked,
    activeOrganizationId,
    setActiveOrganizationId,
    isProjectLocked,
    activeProjectId,
    setActiveProjectId,
  } = usePortalConfig();
  const { totals, formSummaries } = analytics;

  const hasActiveFilters =
    (!isOrganizationLocked && filters.organization !== 'ALL') ||
    (!isProjectLocked && filters.project !== 'ALL') ||
    filters.state !== 'ALL' ||
    filters.district !== 'ALL' ||
    filters.block !== 'ALL' ||
    filters.cluster !== 'ALL' ||
    filters.gramPanchayat !== 'ALL' ||
    filters.village !== 'ALL';

  const handleOrgChange = (organization: string) => {
    if (isOrganizationLocked) return;
    setActiveOrganizationId(organization);
    const nextProject = isProjectLocked ? activeProjectId : 'ALL';
    if (!isProjectLocked) setActiveProjectId('ALL');
    onChangeFilters({
      ...EMPTY_GEO_PROJECT_FILTERS,
      organization,
      project: nextProject,
    });
  };

  const handleProjectChange = (project: string) => {
    if (isProjectLocked) return;
    setActiveProjectId(project);
    onChangeFilters({
      ...EMPTY_GEO_PROJECT_FILTERS,
      organization: filters.organization,
      project,
    });
  };

  const handleStateChange = (state: string) => {
    onChangeFilters({
      ...filters,
      state,
      district: 'ALL',
      block: 'ALL',
      cluster: 'ALL',
      gramPanchayat: 'ALL',
      village: 'ALL',
    });
  };

  const handleDistrictChange = (district: string) => {
    onChangeFilters({
      ...filters,
      district,
      block: 'ALL',
      cluster: 'ALL',
      gramPanchayat: 'ALL',
      village: 'ALL',
    });
  };

  const handleBlockChange = (block: string) => {
    onChangeFilters({
      ...filters,
      block,
      cluster: 'ALL',
      gramPanchayat: 'ALL',
      village: 'ALL',
    });
  };

  const handleClusterChange = (cluster: string) => {
    onChangeFilters({
      ...filters,
      cluster,
      gramPanchayat: 'ALL',
      village: 'ALL',
    });
  };

  const handleGramPanchayatChange = (gramPanchayat: string) => {
    onChangeFilters({
      ...filters,
      gramPanchayat,
      village: 'ALL',
    });
  };

  const handleVillageChange = (village: string) => {
    onChangeFilters({
      ...filters,
      village,
    });
  };

  const handleReset = () => {
    const nextOrg = isOrganizationLocked ? activeOrganizationId : 'ALL';
    const nextProject = isProjectLocked ? activeProjectId : 'ALL';
    if (!isOrganizationLocked) setActiveOrganizationId('ALL');
    if (!isProjectLocked) setActiveProjectId('ALL');
    onChangeFilters({
      ...EMPTY_GEO_PROJECT_FILTERS,
      organization: nextOrg,
      project: nextProject,
    });
  };

  return (
    <aside className="w-80 shrink-0 h-full bg-[#99B1FF] text-slate-900 border-l border-[#7894F2] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#7894F2] flex items-center justify-between gap-2 shrink-0 bg-[#99B1FF]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-blue-800 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 truncate">
              Farms &amp; Forms Analytics
            </h2>
          </div>
          <p className="text-[11px] text-slate-700 mt-0.5 truncate">
            Live calculations across filtered entries
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-700 hover:text-slate-950 hover:bg-blue-900/10 transition"
            title="Hide analytics sidebar"
            aria-label="Hide analytics sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#7894F2]">
        {/* 1. Geographic & Project Filters */}
        <section className="p-4 space-y-3 bg-white/40">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <Filter className="w-3.5 h-3.5 text-blue-800" />
              <span>Scope Filters</span>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleReset}
                className="text-[11px] font-semibold text-blue-800 hover:text-blue-950 underline underline-offset-2 flex items-center gap-1 transition"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {filterOptions.organizations.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                  Organization
                </label>
                <select
                  value={filters.organization}
                  onChange={(e) => handleOrgChange(e.target.value)}
                  disabled={isOrganizationLocked}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#7894F2] bg-white text-xs text-slate-900 focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 outline-none disabled:bg-slate-100 disabled:text-slate-700"
                >
                  {!isOrganizationLocked && (
                    <option value="ALL">
                      All Organizations ({filterOptions.organizations.length})
                    </option>
                  )}
                  {filterOptions.organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name} ({org.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Project
              </label>
              <select
                value={filters.project}
                onChange={(e) => handleProjectChange(e.target.value)}
                disabled={isProjectLocked}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#7894F2] bg-white text-xs text-slate-900 focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 outline-none disabled:bg-slate-100 disabled:text-slate-700"
              >
                {!isProjectLocked && (
                  <option value="ALL">
                    All Projects ({filterOptions.projects.length})
                  </option>
                )}
                {filterOptions.projects.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                State
              </label>
              <select
                value={filters.state}
                onChange={(e) => handleStateChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#7894F2] bg-white text-xs text-slate-900 focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 outline-none"
              >
                <option value="ALL">All States ({filterOptions.states.length})</option>
                {filterOptions.states.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                District
              </label>
              <select
                value={filters.district}
                onChange={(e) => handleDistrictChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#7894F2] bg-white text-xs text-slate-900 focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 outline-none"
              >
                <option value="ALL">All Districts ({filterOptions.districts.length})</option>
                {filterOptions.districts.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Block
              </label>
              <select
                value={filters.block}
                onChange={(e) => handleBlockChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#7894F2] bg-white text-xs text-slate-900 focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 outline-none"
              >
                <option value="ALL">All Blocks ({filterOptions.blocks.length})</option>
                {filterOptions.blocks.map((blk) => (
                  <option key={blk} value={blk}>
                    {blk}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Working Clusters
              </label>
              <select
                value={filters.cluster}
                onChange={(e) => handleClusterChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#7894F2] bg-white text-xs text-slate-900 focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 outline-none"
              >
                <option value="ALL">All Clusters ({filterOptions.clusters.length})</option>
                {filterOptions.clusters.map((cl) => (
                  <option key={cl} value={cl}>
                    {cl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Gram Panchayat
              </label>
              <select
                value={filters.gramPanchayat}
                onChange={(e) => handleGramPanchayatChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#7894F2] bg-white text-xs text-slate-900 focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 outline-none"
              >
                <option value="ALL">
                  All Gram Panchayats ({filterOptions.gramPanchayats.length})
                </option>
                {filterOptions.gramPanchayats.map((gp) => (
                  <option key={gp} value={gp}>
                    {gp}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-800 mb-1">
                Working Villages
              </label>
              <select
                value={filters.village}
                onChange={(e) => handleVillageChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#7894F2] bg-white text-xs text-slate-900 focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 outline-none"
              >
                <option value="ALL">All Villages ({filterOptions.villages.length})</option>
                {filterOptions.villages.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* 2. Total Farms & Forms Core Counters */}
        <section className="p-4 space-y-3">
          <h3 className="text-xs font-bold text-slate-900">
            Total Farms &amp; Form Counts
          </h3>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-lg border border-[#7894F2] bg-white/65">
              <div className="text-[11px] text-slate-700 font-medium">Total Farms / Farmers</div>
              <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                {totals.uniqueFarmsCount.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-slate-600 mt-0.5">
                Unique across catalog &amp; forms
              </div>
            </div>

            <div className="p-3 rounded-lg border border-[#7894F2] bg-white/65">
              <div className="text-[11px] text-slate-700 font-medium">Total Form Entries</div>
              <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                {totals.totalFormEntries.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-slate-600 mt-0.5">
                {totals.formsWithEntriesCount} of {totals.predefinedFormCount} forms active
              </div>
            </div>

            <div className="p-3 rounded-lg border border-[#7894F2] bg-white/65">
              <div className="text-[11px] text-slate-700 font-medium">Configured Forms</div>
              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                {totals.totalFormsConfigured}
              </div>
              <div className="text-[10px] text-slate-600 mt-0.5">
                {totals.predefinedFormCount} Pre-defined · {totals.temporaryFormCount} Temp
              </div>
            </div>

            <div className="p-3 rounded-lg border border-[#7894F2] bg-white/65">
              <div className="text-[11px] text-slate-700 font-medium">Active Villages</div>
              <div className="text-lg font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                {totals.activeVillagesCount}
              </div>
              <div className="text-[10px] text-slate-600 mt-0.5">
                {totals.totalBeneficiaries} Master catalog
              </div>
            </div>
          </div>
        </section>

        {/* 3. Land & Farm Area Calculations */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-bold text-slate-900">
              Land &amp; Farm Area Calculations
            </h3>
            <span className="text-[10px] text-slate-600 font-mono">Hectares (Ha)</span>
          </div>

          <dl className="divide-y divide-[#7894F2] text-xs">
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Total Farm Area (F8 + F10)</dt>
              <dd className="font-bold text-slate-900 font-mono tabular-nums">
                {fmtNum(totals.combinedFarmAreaHa)} Ha
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Net Plan Irrigated / Unirrig.</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtNum(totals.netPlanIrrigatedHa, 1)} / {fmtNum(totals.netPlanUnirrigatedHa, 1)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Net Plan Wasteland</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtNum(totals.netPlanWastelandHa)} Ha
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Crop Demo Area (Form 8)</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtNum(totals.cropDemoDemoAreaHa)} Ha
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Beneficiary Cash Contrib. Area (CRA-05)</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtNum(totals.sprinklerAreaHa)} Ha
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Convergence Planned / Done</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtNum(totals.convergencePlannedHa, 1)} / {fmtNum(totals.convergenceCoveredHa, 1)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Nutrition Area (Form 3)</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtNum(totals.nutritionAreaHa)} Ha
              </dd>
            </div>
          </dl>
        </section>

        {/* 4. Financial, Yield, Water & Conservation Calculations */}
        <section className="p-4 space-y-2.5">
          <h3 className="text-xs font-bold text-slate-900">
            Financial, Yield &amp; Conservation
          </h3>

          <dl className="divide-y divide-[#7894F2] text-xs">
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Convergence Est. Fund</dt>
              <dd className="font-bold text-slate-900 font-mono tabular-nums">
                {fmtCurrency(totals.convergenceEstimatedAmount)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Convergence Actual Spend</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtCurrency(totals.convergenceActualExpenses)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Beneficiary Cash Contribution</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtCurrency(totals.sprinklerContributionAmount)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Crop Demo Net Profit</dt>
              <dd
                className={`font-bold font-mono tabular-nums ${
                  totals.cropDemoNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {fmtCurrency(totals.cropDemoNetProfit)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Crop Demo Total Yield</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtNum(totals.cropDemoProductionKg, 0)} kg
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Water Budget Net Balance</dt>
              <dd
                className={`font-bold font-mono tabular-nums ${
                  totals.waterBudgetNetBalanceCrL >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {fmtNum(totals.waterBudgetNetBalanceCrL)} Cr.L
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-700">Nala Earthwork / Plants</dt>
              <dd className="font-semibold text-slate-900 font-mono tabular-nums">
                {fmtNum(totals.netPlanTotalEarthworkCum, 1)} m³ · {totals.netPlanProposedPlants}
              </dd>
            </div>
          </dl>
        </section>

        {/* 5. Per-Form Entries Quick Breakdown */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900">
              Entries by Form
            </h3>
            <button
              type="button"
              onClick={() => onSelectFormTable('all')}
              className="text-[11px] font-semibold text-blue-800 hover:text-blue-950 underline underline-offset-2 inline-flex items-center gap-1 transition"
            >
              <Table2 className="w-3 h-3" />
              <span>All Tables</span>
            </button>
          </div>

          <div className="divide-y divide-[#7894F2]">
            {formSummaries.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectFormTable(item.key)}
                className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-white/60 px-1.5 -mx-1.5 rounded transition"
                title={`View ${item.name} in tabular view`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-900 truncate">
                    {item.code}: {item.shortName}
                  </div>
                  <div className="text-[10px] text-slate-600 truncate">
                    {item.primaryMetricLabel}: {item.primaryMetricValue}
                  </div>
                </div>
                <span className="text-xs font-bold font-mono tabular-nums text-slate-900 shrink-0">
                  {item.count}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </aside>
  );
}
