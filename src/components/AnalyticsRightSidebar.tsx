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
    filters.state !== 'ALL' ||
    filters.district !== 'ALL' ||
    (!isProjectLocked && filters.project !== 'ALL') ||
    filters.village !== 'ALL';

  const handleOrgChange = (organization: string) => {
    if (isOrganizationLocked) return;
    setActiveOrganizationId(organization);
    const nextProject = isProjectLocked ? activeProjectId : 'ALL';
    if (!isProjectLocked) setActiveProjectId('ALL');
    onChangeFilters({
      organization,
      state: 'ALL',
      district: 'ALL',
      project: nextProject,
      village: 'ALL',
    });
  };

  const handleStateChange = (state: string) => {
    const nextProject = isProjectLocked ? activeProjectId : 'ALL';
    if (!isProjectLocked) setActiveProjectId('ALL');
    onChangeFilters({
      ...filters,
      state,
      district: 'ALL',
      project: nextProject,
      village: 'ALL',
    });
  };

  const handleDistrictChange = (district: string) => {
    const nextProject = isProjectLocked ? activeProjectId : 'ALL';
    if (!isProjectLocked) setActiveProjectId('ALL');
    onChangeFilters({
      ...filters,
      district,
      project: nextProject,
      village: 'ALL',
    });
  };

  const handleProjectChange = (project: string) => {
    if (isProjectLocked) return;
    setActiveProjectId(project);
    onChangeFilters({
      ...filters,
      project,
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
    <aside className="w-80 shrink-0 h-full bg-[#0f172a] text-white border-l border-slate-800 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-[#0f172a]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-sky-400 shrink-0" />
            <h2 className="text-sm font-bold text-white truncate">
              Farms &amp; Forms Analytics
            </h2>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 truncate">
            Live calculations across filtered entries
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
            title="Hide analytics sidebar"
            aria-label="Hide analytics sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800">
        {/* 1. Geographic & Project Filters */}
        <section className="p-4 space-y-3 bg-slate-900/60">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Filter className="w-3.5 h-3.5 text-slate-300" />
              <span>Scope Filters</span>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleReset}
                className="text-[11px] font-semibold text-sky-300 hover:text-sky-200 underline underline-offset-2 flex items-center gap-1 transition"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {filterOptions.organizations.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Organization
                </label>
                <select
                  value={filters.organization}
                  onChange={(e) => handleOrgChange(e.target.value)}
                  disabled={isOrganizationLocked}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-white text-xs text-slate-900 focus:ring-2 focus:ring-sky-400 focus:border-sky-400 outline-none disabled:bg-slate-100 disabled:text-slate-700"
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
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                State
              </label>
              <select
                value={filters.state}
                onChange={(e) => handleStateChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-white text-xs text-slate-900 focus:ring-2 focus:ring-sky-400 focus:border-sky-400 outline-none"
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
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                District
              </label>
              <select
                value={filters.district}
                onChange={(e) => handleDistrictChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-white text-xs text-slate-900 focus:ring-2 focus:ring-sky-400 focus:border-sky-400 outline-none"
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
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Project
              </label>
              <select
                value={filters.project}
                onChange={(e) => handleProjectChange(e.target.value)}
                disabled={isProjectLocked}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-white text-xs text-slate-900 focus:ring-2 focus:ring-sky-400 focus:border-sky-400 outline-none disabled:bg-slate-100 disabled:text-slate-700"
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
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Village
              </label>
              <select
                value={filters.village}
                onChange={(e) => handleVillageChange(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-white text-xs text-slate-900 focus:ring-2 focus:ring-sky-400 focus:border-sky-400 outline-none"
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
          <h3 className="text-xs font-bold text-white">
            Total Farms &amp; Form Counts
          </h3>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="p-3 rounded-lg border border-slate-800 bg-slate-800/70">
              <div className="text-[11px] text-slate-300 font-medium">Total Farms / Farmers</div>
              <div className="text-xl font-bold text-white font-mono tabular-nums mt-0.5">
                {totals.uniqueFarmsCount.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Unique across catalog &amp; forms
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-800 bg-slate-800/70">
              <div className="text-[11px] text-slate-300 font-medium">Total Form Entries</div>
              <div className="text-xl font-bold text-white font-mono tabular-nums mt-0.5">
                {totals.totalFormEntries.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {totals.formsWithEntriesCount} of {totals.predefinedFormCount} forms active
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-800 bg-slate-800/70">
              <div className="text-[11px] text-slate-300 font-medium">Configured Forms</div>
              <div className="text-lg font-bold text-white font-mono tabular-nums mt-0.5">
                {totals.totalFormsConfigured}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {totals.predefinedFormCount} Pre-defined · {totals.temporaryFormCount} Temp
              </div>
            </div>

            <div className="p-3 rounded-lg border border-slate-800 bg-slate-800/70">
              <div className="text-[11px] text-slate-300 font-medium">Active Villages</div>
              <div className="text-lg font-bold text-emerald-300 font-mono tabular-nums mt-0.5">
                {totals.activeVillagesCount}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {totals.totalBeneficiaries} Master catalog
              </div>
            </div>
          </div>
        </section>

        {/* 3. Land & Farm Area Calculations */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-xs font-bold text-white">
              Land &amp; Farm Area Calculations
            </h3>
            <span className="text-[10px] text-slate-400 font-mono">Hectares (Ha)</span>
          </div>

          <dl className="divide-y divide-slate-800 text-xs">
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Total Farm Area (F8 + F10)</dt>
              <dd className="font-bold text-white font-mono tabular-nums">
                {fmtNum(totals.combinedFarmAreaHa)} Ha
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Net Plan Irrigated / Unirrig.</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtNum(totals.netPlanIrrigatedHa, 1)} / {fmtNum(totals.netPlanUnirrigatedHa, 1)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Net Plan Wasteland</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtNum(totals.netPlanWastelandHa)} Ha
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Crop Demo Area (Form 8)</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtNum(totals.cropDemoDemoAreaHa)} Ha
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Sprinkler Covered (Form 5)</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtNum(totals.sprinklerAreaHa)} Ha
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Convergence Planned / Done</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtNum(totals.convergencePlannedHa, 1)} / {fmtNum(totals.convergenceCoveredHa, 1)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Nutrition Area (Form 3)</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtNum(totals.nutritionAreaHa)} Ha
              </dd>
            </div>
          </dl>
        </section>

        {/* 4. Financial, Yield, Water & Conservation Calculations */}
        <section className="p-4 space-y-2.5">
          <h3 className="text-xs font-bold text-white">
            Financial, Yield &amp; Conservation
          </h3>

          <dl className="divide-y divide-slate-800 text-xs">
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Convergence Est. Fund</dt>
              <dd className="font-bold text-white font-mono tabular-nums">
                {fmtCurrency(totals.convergenceEstimatedAmount)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Convergence Actual Spend</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtCurrency(totals.convergenceActualExpenses)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Sprinkler Farmer Share</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtCurrency(totals.sprinklerContributionAmount)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Crop Demo Net Profit</dt>
              <dd
                className={`font-bold font-mono tabular-nums ${
                  totals.cropDemoNetProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {fmtCurrency(totals.cropDemoNetProfit)}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Crop Demo Total Yield</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtNum(totals.cropDemoProductionKg, 0)} kg
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Water Budget Net Balance</dt>
              <dd
                className={`font-bold font-mono tabular-nums ${
                  totals.waterBudgetNetBalanceCrL >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {fmtNum(totals.waterBudgetNetBalanceCrL)} Cr.L
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">Nala Earthwork / Plants</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {fmtNum(totals.netPlanTotalEarthworkCum, 1)} m³ · {totals.netPlanProposedPlants}
              </dd>
            </div>
            <div className="py-1.5 flex items-center justify-between gap-2">
              <dt className="text-slate-300">FFS + VDC Attendance</dt>
              <dd className="font-semibold text-white font-mono tabular-nums">
                {totals.ffsTotalAttendance} · {totals.vdcMeetingsAttendedTotal}
              </dd>
            </div>
          </dl>
        </section>

        {/* 5. Per-Form Entries Quick Breakdown */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white">
              Entries by Form
            </h3>
            <button
              type="button"
              onClick={() => onSelectFormTable('all')}
              className="text-[11px] font-semibold text-sky-300 hover:text-sky-200 underline underline-offset-2 inline-flex items-center gap-1 transition"
            >
              <Table2 className="w-3 h-3" />
              <span>All Tables</span>
            </button>
          </div>

          <div className="divide-y divide-slate-800">
            {formSummaries.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectFormTable(item.key)}
                className="w-full py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-800/80 px-1.5 -mx-1.5 rounded transition"
                title={`View ${item.name} in tabular view`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white truncate">
                    {item.code}: {item.shortName}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {item.primaryMetricLabel}: {item.primaryMetricValue}
                  </div>
                </div>
                <span className="text-xs font-bold font-mono tabular-nums text-white shrink-0">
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
