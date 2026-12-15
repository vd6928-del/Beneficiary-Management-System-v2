/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Filter,
  LayoutDashboard,
  Lock,
  RotateCcw,
  Table2,
  X,
} from 'lucide-react';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  EMPTY_GEO_PROJECT_FILTERS,
  type FilteredAnalyticsResult,
  type FilterOptions,
  type GeoProjectFilters,
} from '../utils/analytics';

interface CoreSystemsFilterAndToggleBarProps {
  activeView: 'dashboard' | 'allRecords';
  onChangeView: (view: 'dashboard' | 'allRecords') => void;
  filters: GeoProjectFilters;
  filterOptions: FilterOptions;
  analytics: FilteredAnalyticsResult;
  onChangeFilters: (next: GeoProjectFilters) => void;
  onResetFilters: () => void;
}

interface ActiveChip {
  key: keyof GeoProjectFilters;
  label: string;
  value: string;
  locked?: boolean;
}

export default function CoreSystemsFilterAndToggleBar({
  activeView,
  onChangeView,
  filters,
  filterOptions,
  analytics,
  onChangeFilters,
  onResetFilters,
}: CoreSystemsFilterAndToggleBarProps) {
  const {
    organizations,
    isOrganizationLocked,
    activeOrganizationId,
    setActiveOrganizationId,
    isProjectLocked,
    activeProjectId,
    setActiveProjectId,
  } = usePortalConfig();

  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(true);
  const { totals } = analytics;

  const selectedOrgLabel = useMemo(() => {
    if (filters.organization === 'ALL') return '';
    const match =
      filterOptions.organizations.find((o) => o.id === filters.organization) ||
      organizations.find((o) => o.id === filters.organization);
    return match ? match.name : filters.organization;
  }, [filters.organization, filterOptions.organizations, organizations]);

  const selectedProjectLabel = useMemo(() => {
    if (filters.project === 'ALL') return '';
    const match = filterOptions.projects.find((p) => p.value === filters.project);
    if (match) return match.label;
    if (filters.project.startsWith('name:')) return filters.project.slice(5);
    return filters.project;
  }, [filters.project, filterOptions.projects]);

  const activeChips = useMemo<ActiveChip[]>(() => {
    const chips: ActiveChip[] = [];
    if (filters.organization !== 'ALL' && (!isOrganizationLocked || selectedOrgLabel)) {
      chips.push({
        key: 'organization',
        label: 'Organization',
        value: selectedOrgLabel || filters.organization,
        locked: isOrganizationLocked,
      });
    }
    if (filters.project !== 'ALL' && (!isProjectLocked || selectedProjectLabel)) {
      chips.push({
        key: 'project',
        label: 'Project',
        value: selectedProjectLabel || filters.project,
        locked: isProjectLocked,
      });
    }
    if (filters.state !== 'ALL') {
      chips.push({ key: 'state', label: 'State', value: filters.state });
    }
    if (filters.district !== 'ALL') {
      chips.push({ key: 'district', label: 'District', value: filters.district });
    }
    if (filters.block !== 'ALL') {
      chips.push({ key: 'block', label: 'Block', value: filters.block });
    }
    if (filters.cluster !== 'ALL') {
      chips.push({ key: 'cluster', label: 'Working Cluster', value: filters.cluster });
    }
    if (filters.gramPanchayat !== 'ALL') {
      chips.push({
        key: 'gramPanchayat',
        label: 'Gram Panchayat',
        value: filters.gramPanchayat,
      });
    }
    if (filters.village !== 'ALL') {
      chips.push({ key: 'village', label: 'Working Village', value: filters.village });
    }
    return chips;
  }, [
    filters,
    isOrganizationLocked,
    isProjectLocked,
    selectedOrgLabel,
    selectedProjectLabel,
  ]);

  const hasClearableFilters =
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
    if (!project.startsWith('name:')) {
      setActiveProjectId(project);
    } else {
      setActiveProjectId('ALL');
    }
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

  const handleRemoveChip = (key: keyof GeoProjectFilters) => {
    switch (key) {
      case 'organization':
        handleOrgChange('ALL');
        break;
      case 'project':
        handleProjectChange('ALL');
        break;
      case 'state':
        handleStateChange('ALL');
        break;
      case 'district':
        handleDistrictChange('ALL');
        break;
      case 'block':
        handleBlockChange('ALL');
        break;
      case 'cluster':
        handleClusterChange('ALL');
        break;
      case 'gramPanchayat':
        handleGramPanchayatChange('ALL');
        break;
      case 'village':
        handleVillageChange('ALL');
        break;
    }
  };

  return (
    <div className="bg-[#DCE5FC] rounded-xl border border-[#c0d0f8] shadow-xs overflow-hidden mb-5">
      {/* Row 1: Segmented View Switch + Filter Drawer Toggle */}
      <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-[#DCE5FC]">
        {/* Clean Toggle Button Group */}
        <div
          role="tablist"
          aria-label="Core Systems View Switch"
          className="inline-flex flex-wrap sm:flex-nowrap items-center p-1 rounded-xl bg-white/80 border border-[#c0d0f8] gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'dashboard'}
            onClick={() => onChangeView('dashboard')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-2 ${
              activeView === 'dashboard'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-700 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
            <span>All Forms Summary &amp; Field Monitoring Dashboard</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'allRecords'}
            onClick={() => onChangeView('allRecords')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-2 ${
              activeView === 'allRecords'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-700 hover:text-slate-900 hover:bg-white/70'
            }`}
          >
            <Table2 className="w-3.5 h-3.5 shrink-0" />
            <span>All Forms Tabular Records</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                activeView === 'allRecords'
                  ? 'bg-blue-700 text-blue-50'
                  : 'bg-slate-300/70 text-slate-700'
              }`}
            >
              {totals.totalFormEntries.toLocaleString('en-IN')}
            </span>
          </button>
        </div>

        {/* Right Controls: Live Filtered Scope Totals + Collapse/Expand + Reset */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono tabular-nums">
            <span>
              <strong className="text-slate-900">{totals.uniqueFarmsCount.toLocaleString('en-IN')}</strong>{' '}
              Farms
            </span>
            <span className="text-slate-300">|</span>
            <span>
              <strong className="text-slate-900">{totals.totalFormEntries.toLocaleString('en-IN')}</strong>{' '}
              Entries
            </span>
            <span className="text-slate-300">|</span>
            <span>
              <strong className="text-emerald-700">{totals.activeVillagesCount}</strong> Villages
            </span>
          </div>

          <button
            type="button"
            onClick={() => setFiltersExpanded((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <Filter className="w-3.5 h-3.5 text-blue-600" />
            <span>Hierarchy Filters</span>
            {activeChips.length > 0 && (
              <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-700 text-[10px] font-mono tabular-nums">
                {activeChips.length}
              </span>
            )}
            {filtersExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {hasClearableFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold inline-flex items-center gap-1 transition"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Cascading 8-Level Organizations, Projects & Geographic Hierarchy Filters */}
      {filtersExpanded && (
        <div className="px-4 py-3 border-t border-[#c0d0f8] grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5 bg-[#DCE5FC]">
          {/* 1. Organization */}
          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1 truncate">
              <span>Organization</span>
              {isOrganizationLocked && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
            </label>
            <select
              value={filters.organization}
              onChange={(e) => handleOrgChange(e.target.value)}
              disabled={isOrganizationLocked}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none disabled:bg-slate-100 disabled:text-slate-600"
            >
              {!isOrganizationLocked && (
                <option value="ALL">
                  All Orgs ({filterOptions.organizations.length})
                </option>
              )}
              {filterOptions.organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.code})
                </option>
              ))}
            </select>
          </div>

          {/* 2. Project */}
          <div>
            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1 truncate">
              <span>Project</span>
              {isProjectLocked && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
            </label>
            <select
              value={filters.project}
              onChange={(e) => handleProjectChange(e.target.value)}
              disabled={isProjectLocked}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none disabled:bg-slate-100 disabled:text-slate-600"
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

          {/* 3. State */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
              State
            </label>
            <select
              value={filters.state}
              onChange={(e) => handleStateChange(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none"
            >
              <option value="ALL">All States ({filterOptions.states.length})</option>
              {filterOptions.states.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* 4. District */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
              District
            </label>
            <select
              value={filters.district}
              onChange={(e) => handleDistrictChange(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none"
            >
              <option value="ALL">All Districts ({filterOptions.districts.length})</option>
              {filterOptions.districts.map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
            </select>
          </div>

          {/* 5. Block */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
              Block
            </label>
            <select
              value={filters.block}
              onChange={(e) => handleBlockChange(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none"
            >
              <option value="ALL">All Blocks ({filterOptions.blocks.length})</option>
              {filterOptions.blocks.map((blk) => (
                <option key={blk} value={blk}>
                  {blk}
                </option>
              ))}
            </select>
          </div>

          {/* 6. Working Clusters */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
              Working Clusters
            </label>
            <select
              value={filters.cluster}
              onChange={(e) => handleClusterChange(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none"
            >
              <option value="ALL">All Clusters ({filterOptions.clusters.length})</option>
              {filterOptions.clusters.map((cl) => (
                <option key={cl} value={cl}>
                  {cl}
                </option>
              ))}
            </select>
          </div>

          {/* 7. Gram Panchayat */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
              Gram Panchayat
            </label>
            <select
              value={filters.gramPanchayat}
              onChange={(e) => handleGramPanchayatChange(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none"
            >
              <option value="ALL">
                All GPs ({filterOptions.gramPanchayats.length})
              </option>
              {filterOptions.gramPanchayats.map((gp) => (
                <option key={gp} value={gp}>
                  {gp}
                </option>
              ))}
            </select>
          </div>

          {/* 8. Working Villages */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1 truncate">
              Working Villages
            </label>
            <select
              value={filters.village}
              onChange={(e) => handleVillageChange(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 outline-none"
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
      )}

      {/* Row 3: Active Filter Chips & Summary */}
      {activeChips.length > 0 && (
        <div className="px-4 py-2 border-t border-[#c0d0f8] bg-[#DCE5FC] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-blue-900 mr-1">
              Active Filters:
            </span>
            {activeChips.map((chip) => (
              <span
                key={chip.key}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-blue-200 text-blue-900 text-[11px] font-medium"
              >
                <span className="text-slate-500">{chip.label}:</span>
                <span className="font-semibold">{chip.value}</span>
                {!chip.locked ? (
                  <button
                    type="button"
                    onClick={() => handleRemoveChip(chip.key)}
                    className="ml-0.5 text-slate-400 hover:text-blue-800 transition"
                    title={`Clear ${chip.label} filter`}
                    aria-label={`Clear ${chip.label} filter`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                ) : (
                  <Lock className="w-2.5 h-2.5 text-slate-400 ml-0.5" />
                )}
              </span>
            ))}
          </div>

          {hasClearableFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 whitespace-nowrap transition"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset All</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
