/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bookmark,
  CheckSquare,
  Clock,
  CopyCheck,
  ExternalLink,
  Filter,
  FolderKanban,
  Pin,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { useToast } from '../contexts/ToastContext';
import {
  deleteMyDashboardConfig,
  fetchMyDashboardInsights,
  fetchMyDashboardOverview,
  listMyDashboardConfigs,
  saveMyDashboardConfig,
} from '../services/myDashboardApi';
import MyDashboardCharts from './MyDashboardCharts';
import MyDashboardExplorer from './MyDashboardExplorer';
import {
  EMPTY_MY_DASHBOARD_FILTERS,
  type DashboardGeoBarItem,
  type DashboardInsightsResponse,
  type DashboardLayoutMode,
  type DashboardOverviewResponse,
  type DashboardSavedConfig,
  type DashboardScopeFilters,
  type DashboardWidgetId,
  type PinnedShortcut,
  type SavedLayoutPayload,
} from '../types/myDashboard';

interface MyDashboardProps {
  onOpenFormTab: (tabId: string) => void;
  roleLabel?: string;
}

const ALL_WIDGET_META: Array<{
  id: DashboardWidgetId;
  label: string;
  audience: 'all' | 'manager' | 'field';
}> = [
  { id: 'kpi_strip', label: 'Top KPI Summary', audience: 'all' },
  { id: 'comparison_strip', label: 'Period-over-Period Strip', audience: 'all' },
  { id: 'pinned_shortcuts', label: 'Pinned Shortcuts', audience: 'all' },
  { id: 'tasks_panel', label: 'My Tasks & Pending Items', audience: 'all' },
  { id: 'budget_alerts', label: 'Budget & Grant Utilisation Alerts', audience: 'manager' },
  { id: 'kyc_gst_flags', label: 'Missing Bank / KYC / GST Flags', audience: 'all' },
  { id: 'duplicate_checks', label: 'Duplicate & Incomplete Checks', audience: 'all' },
  { id: 'geo_chart', label: 'Geographic Scope Chart', audience: 'all' },
  { id: 'module_share_chart', label: 'Module Distribution Chart', audience: 'all' },
  { id: 'trend_chart', label: 'Monthly Trend Chart', audience: 'all' },
  { id: 'project_village_snapshot', label: 'Project & Village Progress', audience: 'all' },
  { id: 'audit_log', label: 'Recent Activity / Audit Log', audience: 'all' },
  { id: 'big_table_explorer', label: 'Big Table & Report Builder', audience: 'all' },
];

const DEFAULT_WIDGETS_BY_ROLE = (isManagerOrAdmin: boolean): DashboardWidgetId[] =>
  isManagerOrAdmin
    ? [
        'kpi_strip',
        'comparison_strip',
        'pinned_shortcuts',
        'tasks_panel',
        'budget_alerts',
        'kyc_gst_flags',
        'duplicate_checks',
        'geo_chart',
        'module_share_chart',
        'trend_chart',
        'project_village_snapshot',
        'audit_log',
        'big_table_explorer',
      ]
    : [
        'kpi_strip',
        'pinned_shortcuts',
        'tasks_panel',
        'kyc_gst_flags',
        'duplicate_checks',
        'comparison_strip',
        'geo_chart',
        'trend_chart',
        'project_village_snapshot',
        'audit_log',
        'big_table_explorer',
      ];

const fmtRs = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const fmtHa = (n: number) =>
  `${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Ha`;

export default function MyDashboard({ onOpenFormTab, roleLabel }: MyDashboardProps) {
  const { profile } = useAuth();
  const {
    isOrganizationLocked,
    activeOrganizationId,
    isProjectLocked,
    activeProjectId,
  } = usePortalConfig();
  const { showToast } = useToast();

  // Filters synchronized cleanly with locked Org / Project scope
  const [filters, setFilters] = useState<DashboardScopeFilters>(() => ({
    ...EMPTY_MY_DASHBOARD_FILTERS,
    organizationId:
      activeOrganizationId && activeOrganizationId !== 'ALL' ? activeOrganizationId : 'ALL',
    projectId: activeProjectId && activeProjectId !== 'ALL' ? activeProjectId : 'ALL',
  }));
  const [searchDraft, setSearchDraft] = useState<string>('');

  // Keep locked Org/Project synced if portal scope changes
  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      organizationId:
        isOrganizationLocked && activeOrganizationId
          ? activeOrganizationId
          : activeOrganizationId && activeOrganizationId !== 'ALL'
            ? activeOrganizationId
            : prev.organizationId,
      projectId:
        isProjectLocked && activeProjectId
          ? activeProjectId
          : activeProjectId && activeProjectId !== 'ALL'
            ? activeProjectId
            : prev.projectId,
    }));
  }, [isOrganizationLocked, activeOrganizationId, isProjectLocked, activeProjectId]);

  // Progressive Data States: Fast Overview + Lazy Insights + Saved Configs
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [insights, setInsights] = useState<DashboardInsightsResponse | null>(null);
  const [insightsLoading, setInsightsLoading] = useState<boolean>(true);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const [savedConfigs, setSavedConfigs] = useState<DashboardSavedConfig[]>([]);
  const [configsLoaded, setConfigsLoaded] = useState<boolean>(false);

  // Layout & UI Customization State
  const [layoutMode, setLayoutMode] = useState<DashboardLayoutMode>('card_grid');
  const [activeSubTab, setActiveSubTab] = useState<
    'overview' | 'tasks_alerts' | 'charts' | 'explorer' | 'progress_audit'
  >('overview');
  const [visibleWidgets, setVisibleWidgets] = useState<DashboardWidgetId[]>(
    ALL_WIDGET_META.map((w) => w.id)
  );
  const [pinnedShortcuts, setPinnedShortcuts] = useState<PinnedShortcut[]>([]);
  const [customizerOpen, setCustomizerOpen] = useState<boolean>(false);
  const [saveLayoutName, setSaveLayoutName] = useState<string>('');
  const [saveLayoutVisibility, setSaveLayoutVisibility] = useState<'private' | 'workspace'>(
    'private'
  );
  const [savingConfig, setSavingConfig] = useState<boolean>(false);

  // Filter Preset Save Drawer
  const [presetSaveOpen, setPresetSaveOpen] = useState<boolean>(false);
  const [presetName, setPresetName] = useState<string>('');

  // Pinned Shortcut Add Picker
  const [shortcutPickerOpen, setShortcutPickerOpen] = useState<boolean>(false);

  // Shareable Snapshot Modal
  const [snapshotOpen, setSnapshotOpen] = useState<boolean>(false);

  // Drill-down target for Explorer
  const [explorerDataset, setExplorerDataset] = useState<string>('all_forms');
  const [explorerGroupBy, setExplorerGroupBy] = useState<string>('');
  const explorerRef = useRef<HTMLDivElement | null>(null);

  // Active Task Sub-panel
  const [activeTaskBucket, setActiveTaskBucket] = useState<
    'incomplete' | 'pending' | 'drafts'
  >('incomplete');

  const isManagerOrAdmin = Boolean(overview?.roleCapabilities.isManagerOrAdmin);

  // Apply role-based widget & shortcut defaults once overview arrives if no saved user layout applied yet
  const [appliedInitialLayout, setAppliedInitialLayout] = useState<boolean>(false);

  const loadSavedConfigs = useCallback(async () => {
    try {
      const list = await listMyDashboardConfigs();
      setSavedConfigs(list);
      setConfigsLoaded(true);
    } catch {
      setConfigsLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadSavedConfigs();
  }, [loadSavedConfigs]);

  useEffect(() => {
    if (appliedInitialLayout || !overview || !configsLoaded) return;

    const userLayouts = savedConfigs.filter((c) => c.scopeType === 'user_layout');
    const preferred =
      userLayouts.find((c) => c.visibility === 'private' && c.createdByUid === profile?.uid) ||
      userLayouts.find((c) => c.visibility === 'workspace');

    if (preferred) {
      const payload = preferred.payload as Partial<SavedLayoutPayload>;
      if (payload.layoutMode) setLayoutMode(payload.layoutMode);
      if (Array.isArray(payload.visibleWidgets) && payload.visibleWidgets.length > 0) {
        setVisibleWidgets(payload.visibleWidgets);
      }
      if (Array.isArray(payload.pinnedShortcuts)) {
        setPinnedShortcuts(payload.pinnedShortcuts);
      }
    } else {
      setVisibleWidgets(DEFAULT_WIDGETS_BY_ROLE(overview.roleCapabilities.isManagerOrAdmin));
      const defaultPins: PinnedShortcut[] = overview.permittedModules
        .slice(0, 6)
        .map((m) => ({
          id: `pin_${m.key}`,
          label: m.label,
          tabId: m.tabId,
          explorerDataset: m.key,
        }));
      setPinnedShortcuts(defaultPins);
    }
    setAppliedInitialLayout(true);
  }, [appliedInitialLayout, overview, configsLoaded, savedConfigs, profile?.uid]);

  // Fast Overview Fetch
  const loadOverviewAndLazyInsights = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    setInsightsLoading(true);
    setInsightsError(null);

    try {
      const ov = await fetchMyDashboardOverview(filters);
      setOverview(ov);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Unable to load dashboard KPIs.');
    } finally {
      setOverviewLoading(false);
    }

    // Lazy async fetch for heavy charts, quality flags, progress snapshots & audit log
    try {
      const ins = await fetchMyDashboardInsights(filters);
      setInsights(ins);
    } catch (err) {
      setInsightsError(
        err instanceof Error ? err.message : 'Unable to load detailed analytics.'
      );
    } finally {
      setInsightsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void loadOverviewAndLazyInsights();
  }, [loadOverviewAndLazyInsights]);

  // Debounced search filter update
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters((prev) => (prev.search === searchDraft ? prev : { ...prev, search: searchDraft }));
    }, 320);
    return () => clearTimeout(t);
  }, [searchDraft]);

  const savedLayouts = useMemo(
    () => savedConfigs.filter((c) => c.scopeType === 'user_layout'),
    [savedConfigs]
  );
  const savedFilterPresets = useMemo(
    () => savedConfigs.filter((c) => c.scopeType === 'filter_preset'),
    [savedConfigs]
  );
  const savedReportTemplates = useMemo(
    () => savedConfigs.filter((c) => c.scopeType === 'report_template'),
    [savedConfigs]
  );

  const isWidgetVisible = useCallback(
    (id: DashboardWidgetId): boolean => {
      if (!visibleWidgets.includes(id)) return false;
      if (id === 'budget_alerts' && overview && !overview.roleCapabilities.canViewFinance) {
        return false;
      }
      if (layoutMode === 'role_focus' && overview) {
        // Role-Focused Mode keeps high-priority widgets for the user's role crisp and uncluttered
        if (!overview.roleCapabilities.isManagerOrAdmin) {
          if (id === 'budget_alerts' || id === 'module_share_chart') return false;
        }
      }
      return true;
    },
    [visibleWidgets, overview, layoutMode]
  );

  const toggleWidget = (id: DashboardWidgetId) => {
    setVisibleWidgets((prev) =>
      prev.includes(id) ? prev.filter((w) => w !== id) : [...prev, id]
    );
  };

  const drillToExplorer = useCallback(
    (opts: {
      dataset?: string;
      groupBy?: string;
      patchFilters?: Partial<DashboardScopeFilters>;
    }) => {
      if (opts.dataset) setExplorerDataset(opts.dataset);
      if (opts.groupBy !== undefined) setExplorerGroupBy(opts.groupBy);
      if (opts.patchFilters) {
        setFilters((prev) => ({ ...prev, ...opts.patchFilters }));
      }
      if (layoutMode === 'tab_subview') {
        setActiveSubTab('explorer');
      } else {
        setTimeout(() => {
          explorerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      }
    },
    [layoutMode]
  );

  const handleDrillDownGeo = useCallback(
    (item: DashboardGeoBarItem) => {
      if (item.filterType === 'block') {
        drillToExplorer({
          dataset: 'all_forms',
          groupBy: 'village',
          patchFilters: { blockName: item.label },
        });
      } else {
        drillToExplorer({
          dataset: 'all_forms',
          groupBy: '',
          patchFilters: { village: item.label },
        });
      }
      showToast('success', `Filtered dashboard & explorer to ${item.label}.`);
    },
    [drillToExplorer, showToast]
  );

  const handleDrillDownMonth = useCallback(
    (monthKey: string) => {
      const [yStr, mStr] = monthKey.split('-');
      const year = Number(yStr);
      const month = Number(mStr);
      if (!year || !month) return;
      const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
      drillToExplorer({
        dataset: 'all_forms',
        patchFilters: {
          dateFrom: `${monthKey}-01`,
          dateTo: lastDay,
        },
      });
      showToast('success', `Drilled into records for ${monthKey}.`);
    },
    [drillToExplorer, showToast]
  );

  const handleDrillDownModule = useCallback(
    (moduleKey: string) => {
      drillToExplorer({ dataset: moduleKey, groupBy: '' });
    },
    [drillToExplorer]
  );

  const handleResetFilters = () => {
    setSearchDraft('');
    setFilters({
      ...EMPTY_MY_DASHBOARD_FILTERS,
      organizationId: isOrganizationLocked && activeOrganizationId ? activeOrganizationId : 'ALL',
      projectId: isProjectLocked && activeProjectId ? activeProjectId : 'ALL',
    });
  };

  const handleSaveLayoutConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveLayoutName.trim()) {
      showToast('error', 'Please enter a layout name.');
      return;
    }
    setSavingConfig(true);
    try {
      const payload: SavedLayoutPayload = {
        layoutMode,
        visibleWidgets,
        pinnedShortcuts,
      };
      await saveMyDashboardConfig({
        scopeType: 'user_layout',
        visibility: saveLayoutVisibility,
        name: saveLayoutName.trim(),
        description: `${layoutMode} · ${visibleWidgets.length} widgets`,
        payload: payload as unknown as Record<string, unknown>,
      });
      setSaveLayoutName('');
      setCustomizerOpen(false);
      await loadSavedConfigs();
      showToast('success', 'Dashboard layout configuration saved to PostgreSQL JSON.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to save layout.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApplySavedLayout = (cfg: DashboardSavedConfig) => {
    const p = cfg.payload as Partial<SavedLayoutPayload>;
    if (p.layoutMode) setLayoutMode(p.layoutMode);
    if (Array.isArray(p.visibleWidgets)) setVisibleWidgets(p.visibleWidgets);
    if (Array.isArray(p.pinnedShortcuts)) setPinnedShortcuts(p.pinnedShortcuts);
    showToast('success', `Applied layout "${cfg.name}".`);
  };

  const handleSaveFilterPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    setSavingConfig(true);
    try {
      await saveMyDashboardConfig({
        scopeType: 'filter_preset',
        visibility: 'private',
        name: presetName.trim(),
        payload: filters as unknown as Record<string, unknown>,
      });
      setPresetName('');
      setPresetSaveOpen(false);
      await loadSavedConfigs();
      showToast('success', 'Saved filter preset.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to save preset.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApplyFilterPreset = (cfg: DashboardSavedConfig) => {
    const p = cfg.payload as Partial<DashboardScopeFilters>;
    const nextSearch = typeof p.search === 'string' ? p.search : '';
    setSearchDraft(nextSearch);
    setFilters({
      ...EMPTY_MY_DASHBOARD_FILTERS,
      ...p,
      organizationId:
        isOrganizationLocked && activeOrganizationId
          ? activeOrganizationId
          : p.organizationId || 'ALL',
      projectId:
        isProjectLocked && activeProjectId ? activeProjectId : p.projectId || 'ALL',
    });
    showToast('success', `Applied filter view "${cfg.name}".`);
  };

  const handleDeleteConfig = async (id: string, name: string) => {
    try {
      await deleteMyDashboardConfig(id);
      await loadSavedConfigs();
      showToast('success', `Removed "${name}".`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to remove configuration.');
    }
  };

  const handleTogglePinShortcut = (mod: { key: string; label: string; tabId: string }) => {
    setPinnedShortcuts((prev) => {
      const exists = prev.some((p) => p.tabId === mod.tabId && p.explorerDataset === mod.key);
      if (exists) {
        return prev.filter((p) => !(p.tabId === mod.tabId && p.explorerDataset === mod.key));
      }
      return [
        ...prev,
        {
          id: `pin_${mod.key}`,
          label: mod.label,
          tabId: mod.tabId,
          explorerDataset: mod.key,
        },
      ];
    });
  };

  const handleExportSnapshotWorkbook = () => {
    if (!overview) return;
    const wb = XLSX.utils.book_new();
    const kpiRows = [
      ['Metric', 'Value'],
      ['Role Scope', roleLabel || profile?.role || 'User'],
      ['Snapshot Generated At', new Date().toISOString()],
      ['Total Beneficiaries', overview.kpis.totalBeneficiaries],
      ['Land Records', overview.kpis.totalLandRecords],
      ['Cultivable Area (Ha)', overview.kpis.totalCultivableHa],
      ['Total Form Entries', overview.kpis.totalFormSubmissions],
      ['Active Projects', overview.kpis.activeProjectsCount],
      ['Active Villages', overview.kpis.activeVillagesCount],
      ['Pending Approvals / Tasks', overview.kpis.pendingApprovalsCount],
      ['Incomplete Records', overview.kpis.incompleteRecordsCount],
      ...(overview.roleCapabilities.canViewFinance
        ? [
            ['Grants Sanctioned (₹)', overview.kpis.financeGrantsSanctioned],
            ['Budget Allocated (₹)', overview.kpis.financeBudgetAllocated],
            ['Expenses Net (₹)', overview.kpis.financeExpenseNet],
            ['Utilisation (%)', overview.kpis.financeUtilizationPct],
          ]
        : []),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(kpiRows), 'KPI Summary');

    if (insights?.charts.geographicBreakdown.length) {
      const geoAoa = [
        ['Area', 'Type', 'Beneficiaries', 'Form Submissions', 'Area (Ha)', 'Expense (₹)'],
        ...insights.charts.geographicBreakdown.map((g) => [
          g.label,
          g.filterType,
          g.beneficiaries,
          g.submissions,
          g.areaHa,
          g.expenseNet,
        ]),
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(geoAoa), 'Geographic Breakdown');
    }

    if (insights?.progressSnapshots.projects.length) {
      const projAoa = [
        ['Project', 'Organization', 'Status', 'Beneficiaries', 'Submissions', 'Area (Ha)', 'Villages'],
        ...insights.progressSnapshots.projects.map((p) => [
          p.name,
          p.organizationName,
          p.status,
          p.beneficiariesCount,
          p.submissionsCount,
          p.areaHa,
          p.villagesCount,
        ]),
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(projAoa), 'Project Progress');
    }

    XLSX.writeFile(wb, `MyDashboard_Snapshot_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('success', 'Downloaded dashboard snapshot workbook (.xlsx).');
  };

  const handleDownloadJsonSnapshot = () => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      role: overview?.roleCapabilities.role || profile?.role,
      layoutMode,
      visibleWidgets,
      pinnedShortcuts,
      filters,
      overview,
      insights,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MyDashboard_Snapshot_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('success', 'Exported shareable JSON snapshot.');
  };

  const compact = layoutMode === 'compact_mis';
  const showAllSections = layoutMode !== 'tab_subview';

  const hasActiveFilters =
    (!isOrganizationLocked && filters.organizationId !== 'ALL') ||
    (!isProjectLocked && filters.projectId !== 'ALL') ||
    filters.districtName !== 'ALL' ||
    filters.blockName !== 'ALL' ||
    filters.village !== 'ALL' ||
    filters.status !== 'ALL' ||
    filters.category !== 'ALL' ||
    filters.costCategory !== 'ALL' ||
    filters.costCentre !== 'ALL' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    Boolean(filters.search);

  const visibleProjectsForDropdown = useMemo(() => {
    const all = overview?.filterOptions.projects || [];
    if (filters.organizationId === 'ALL') return all;
    return all.filter((p) => p.organizationId === filters.organizationId);
  }, [overview?.filterOptions.projects, filters.organizationId]);

  const visibleCostCentresForDropdown = useMemo(() => {
    const allCentres = overview?.filterOptions.costCentres || [];
    const mapped =
      filters.costCategory === 'ALL'
        ? allCentres
        : overview?.filterOptions.costCategoryCentres?.[filters.costCategory] || [];
    if (filters.costCentre !== 'ALL' && !mapped.includes(filters.costCentre)) {
      return [...mapped, filters.costCentre].sort();
    }
    return mapped;
  }, [
    overview?.filterOptions.costCentres,
    overview?.filterOptions.costCategoryCentres,
    filters.costCategory,
    filters.costCentre,
  ]);

  const totalQualityFlags =
    (insights?.alerts.missingKycGstFlags.length || 0) +
    (insights?.alerts.duplicateChecks.length || 0);

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      {/* Top Executive Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-slate-700">Self-Service MIS &amp; Analytics</span>
            <span>·</span>
            <span>{roleLabel || (isManagerOrAdmin ? 'Admin / Manager Workspace' : 'Field Workspace')}</span>
            {overview?.lastSyncAt && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Clock className="w-3 h-3 text-slate-400" />
                  Last Entry: {new Date(overview.lastSyncAt).toLocaleString('en-IN')}
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Dashboard
          </h1>
          {overview?.lastEntrySummary && (
            <p className="text-xs text-slate-500 truncate">
              Latest activity: {overview.lastEntrySummary}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* 4 Layout Style Switcher */}
          <div className="inline-flex items-center border border-slate-200 rounded-lg overflow-hidden bg-slate-50 text-xs">
            {(
              [
                { id: 'card_grid', label: 'Card / Grid' },
                { id: 'tab_subview', label: 'Tab View' },
                { id: 'compact_mis', label: 'Compact MIS' },
                { id: 'role_focus', label: 'Role Focus' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setLayoutMode(mode.id)}
                className={`px-2.5 py-1.5 font-semibold transition whitespace-nowrap ${
                  layoutMode === mode.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-white'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setCustomizerOpen((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Customize Widgets</span>
          </button>

          <button
            type="button"
            onClick={() => setSnapshotOpen(true)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share / Snapshot</span>
          </button>

          <button
            type="button"
            onClick={() => void loadOverviewAndLazyInsights()}
            disabled={overviewLoading || insightsLoading}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${overviewLoading || insightsLoading ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Widget Layout Customizer & Saved JSON Layout Templates */}
      {customizerOpen && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Customize Widget Visibility &amp; Save Layout JSON
              </h3>
              <p className="text-xs text-slate-500">
                Add or remove dashboard cards and save your configuration as a personal view or shared workspace template.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCustomizerOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {ALL_WIDGET_META.map((w) => (
              <label
                key={w.id}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs text-slate-800 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={visibleWidgets.includes(w.id)}
                  onChange={() => toggleWidget(w.id)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span className="truncate font-medium">{w.label}</span>
              </label>
            ))}
          </div>

          {savedLayouts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="font-semibold text-slate-600">Saved Layouts:</span>
              {savedLayouts.map((cfg) => (
                <div
                  key={cfg.id}
                  className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => handleApplySavedLayout(cfg)}
                    className="px-2.5 py-1 hover:bg-white font-medium text-slate-800 transition"
                  >
                    {cfg.name}
                    <span className="text-[10px] text-slate-500 ml-1">
                      · {cfg.visibility === 'workspace' ? 'Workspace' : 'My View'}
                    </span>
                  </button>
                  {(cfg.visibility === 'private' ||
                    overview?.roleCapabilities.canPublishWorkspaceTemplates) && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteConfig(cfg.id, cfg.name)}
                      className="px-1.5 py-1 border-l border-slate-200 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={handleSaveLayoutConfig}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100 items-end"
          >
            <div className="md:col-span-5">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Layout Template Name *
              </label>
              <input
                type="text"
                value={saveLayoutName}
                onChange={(e) => setSaveLayoutName(e.target.value)}
                placeholder="e.g. Manager Weekly Review Layout"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Save Scope
              </label>
              <select
                value={saveLayoutVisibility}
                onChange={(e) => setSaveLayoutVisibility(e.target.value as 'private' | 'workspace')}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              >
                <option value="private">Personal (Only Me)</option>
                {overview?.roleCapabilities.canPublishWorkspaceTemplates && (
                  <option value="workspace">Shared Workspace Template</option>
                )}
              </select>
            </div>
            <div className="md:col-span-3 flex items-center gap-2">
              <button
                type="submit"
                disabled={savingConfig}
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingConfig ? 'Saving...' : 'Save Layout JSON'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setVisibleWidgets(
                    DEFAULT_WIDGETS_BY_ROLE(Boolean(overview?.roleCapabilities.isManagerOrAdmin))
                  )
                }
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
              >
                Default
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pinned / Favorite Shortcuts Strip */}
      {isWidgetVisible('pinned_shortcuts') && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600 inline-flex items-center gap-1.5 mr-1">
              <Pin className="w-3.5 h-3.5 text-blue-600" />
              <span>Pinned Shortcuts:</span>
            </span>
            {pinnedShortcuts.length === 0 ? (
              <span className="text-slate-400">No pinned shortcuts yet.</span>
            ) : (
              pinnedShortcuts.map((pin) => (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => onOpenFormTab(pin.tabId)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-slate-800 hover:text-blue-800 font-medium inline-flex items-center gap-1.5 transition"
                >
                  <span>{pin.label}</span>
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </button>
              ))
            )}
          </div>
          <div className="relative">
            <button
              type="button"
              onClick={() => setShortcutPickerOpen((prev) => !prev)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
            >
              + Pin Forms
            </button>
            {shortcutPickerOpen && overview && (
              <div className="absolute right-0 mt-1.5 z-30 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-3 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 text-xs font-bold text-slate-900">
                  <span>Pin / Unpin Permitted Modules</span>
                  <button
                    type="button"
                    onClick={() => setShortcutPickerOpen(false)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="max-h-60 overflow-y-auto space-y-1">
                  {overview.permittedModules.map((mod) => {
                    const pinned = pinnedShortcuts.some(
                      (p) => p.tabId === mod.tabId && p.explorerDataset === mod.key
                    );
                    return (
                      <label
                        key={mod.key}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-slate-50 text-xs cursor-pointer"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <input
                            type="checkbox"
                            checked={pinned}
                            onChange={() => handleTogglePinShortcut(mod)}
                            className="rounded border-slate-300 text-blue-600"
                          />
                          <span className="truncate text-slate-800">{mod.label}</span>
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">{mod.count}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Multi-Filter Bar + Filter Preset / Saved View Chips */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-semibold text-slate-600 inline-flex items-center gap-1 mr-1">
              <Bookmark className="w-3.5 h-3.5 text-slate-500" />
              <span>View Presets:</span>
            </span>
            {([7, 30, 90] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, periodDays: days }))}
                className={`px-2.5 py-1 rounded-lg border font-medium transition ${
                  filters.periodDays === days
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Last {days}d
              </button>
            ))}
            {savedFilterPresets.map((preset) => (
              <div
                key={preset.id}
                className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => handleApplyFilterPreset(preset)}
                  className="px-2.5 py-1 hover:bg-white text-slate-800 font-medium transition"
                >
                  {preset.name}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteConfig(preset.id, preset.name)}
                  className="px-1.5 py-1 border-l border-slate-200 text-slate-400 hover:text-rose-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setPresetSaveOpen((prev) => !prev)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-700"
            >
              + Save View Preset
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 font-semibold text-blue-800 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        </div>

        {presetSaveOpen && (
          <form
            onSubmit={handleSaveFilterPreset}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100"
          >
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Preset name (e.g. Kharif Pending Mandla)"
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              required
            />
            <button
              type="submit"
              disabled={savingConfig}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              Save Preset
            </button>
            <button
              type="button"
              onClick={() => setPresetSaveOpen(false)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600"
            >
              Cancel
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          <select
            value={filters.organizationId}
            disabled={isOrganizationLocked}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                organizationId: e.target.value,
                projectId: isProjectLocked ? prev.projectId : 'ALL',
              }))
            }
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg disabled:bg-slate-100"
            title="Organization Scope"
          >
            <option value="ALL">All Organizations</option>
            {(overview?.filterOptions.organizations || []).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          <select
            value={filters.projectId}
            disabled={isProjectLocked}
            onChange={(e) => setFilters((prev) => ({ ...prev, projectId: e.target.value }))}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg disabled:bg-slate-100"
            title="Project Scope"
          >
            <option value="ALL">All Projects</option>
            {visibleProjectsForDropdown.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={filters.districtName}
            onChange={(e) => setFilters((prev) => ({ ...prev, districtName: e.target.value }))}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
          >
            <option value="ALL">All Districts</option>
            {(overview?.filterOptions.districts || []).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={filters.blockName}
            onChange={(e) => setFilters((prev) => ({ ...prev, blockName: e.target.value }))}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
          >
            <option value="ALL">All Blocks</option>
            {(overview?.filterOptions.blocks || []).map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            value={filters.village}
            onChange={(e) => setFilters((prev) => ({ ...prev, village: e.target.value }))}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
          >
            <option value="ALL">All Villages</option>
            {(overview?.filterOptions.villages || []).map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>

          <select
            value={filters.category}
            onChange={(e) => setFilters((prev) => ({ ...prev, category: e.target.value }))}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
          >
            <option value="ALL">All Categories</option>
            {(overview?.filterOptions.categories || []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) => setFilters((prev) => ({ ...prev, status: e.target.value }))}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
          >
            <option value="ALL">All Statuses</option>
            {(overview?.filterOptions.statuses || []).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={filters.costCategory}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                costCategory: e.target.value,
                costCentre: 'ALL',
              }))
            }
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg"
            title="Cost Category (Tally-style Allocation)"
          >
            <option value="ALL">All Cost Categories</option>
            {(overview?.filterOptions.costCategories || []).map((cc) => (
              <option key={cc} value={cc}>
                {cc}
              </option>
            ))}
          </select>

          <select
            value={filters.costCentre}
            disabled={
              filters.costCategory !== 'ALL' && visibleCostCentresForDropdown.length === 0
            }
            onChange={(e) => setFilters((prev) => ({ ...prev, costCentre: e.target.value }))}
            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg disabled:bg-slate-100"
            title="Cost Centre (Dependent on Cost Category)"
          >
            <option value="ALL">
              {filters.costCategory !== 'ALL'
                ? 'All Centres in Category'
                : 'All Cost Centres'}
            </option>
            {visibleCostCentresForDropdown.map((ctr) => (
              <option key={ctr} value={ctr}>
                {ctr}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 col-span-2 sm:col-span-3 lg:col-span-3">
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))}
              className="w-1/2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-mono text-[11px]"
              title="From Date"
            />
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters((prev) => ({ ...prev, dateTo: e.target.value }))}
              className="w-1/2 px-2 py-1.5 bg-white border border-slate-200 rounded-lg font-mono text-[11px]"
              title="To Date"
            />
          </div>

          <div className="col-span-full relative">
            <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Instant search by Farmer, Unique ID, Khasra, Voucher, PAN, Village, Activity, or Cost Category/Centre..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-50 focus:bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Tab / Sub-View Mode Bar */}
      {layoutMode === 'tab_subview' && (
        <div className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap gap-1 text-xs">
          {(
            [
              { id: 'overview', label: 'Overview & Comparison' },
              {
                id: 'tasks_alerts',
                label: `Tasks & Alerts (${
                  (overview?.kpis.incompleteRecordsCount || 0) +
                  (overview?.kpis.pendingApprovalsCount || 0)
                })`,
              },
              { id: 'charts', label: 'Visual Charts & Breakdowns' },
              { id: 'explorer', label: 'Big Table & Report Builder' },
              { id: 'progress_audit', label: 'Progress & Audit Log' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveSubTab(t.id)}
              className={`px-3.5 py-2 rounded-lg font-semibold transition ${
                activeSubTab === t.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {overviewError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{overviewError}</span>
          <button
            type="button"
            onClick={() => void loadOverviewAndLazyInsights()}
            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {/* SECTION 1: TOP KPIs + COMPARISON STRIP (Fast Load) */}
      {(showAllSections || activeSubTab === 'overview') && (
        <>
          {isWidgetVisible('kpi_strip') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              {overviewLoading && !overview ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-2"
                  >
                    <div className="h-3 bg-slate-100 rounded w-24" />
                    <div className="h-7 bg-slate-100 rounded w-20" />
                    <div className="h-3 bg-slate-100 rounded w-32" />
                  </div>
                ))
              ) : overview ? (
                <>
                  <button
                    type="button"
                    onClick={() => drillToExplorer({ dataset: 'beneficiaries', groupBy: '' })}
                    className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 text-left transition space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-slate-500">Beneficiaries</div>
                    <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                      {overview.kpis.totalBeneficiaries.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] text-blue-600 font-medium">
                      {overview.kpis.activeVillagesCount} active villages · Drill down →
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => drillToExplorer({ dataset: 'landRecords', groupBy: '' })}
                    className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 text-left transition space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-slate-500">Cultivable Land</div>
                    <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                      {fmtHa(overview.kpis.totalCultivableHa)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {overview.kpis.totalLandRecords.toLocaleString('en-IN')} land records
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => drillToExplorer({ dataset: 'all_forms', groupBy: 'moduleLabel' })}
                    className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 text-left transition space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-slate-500">Total Entries</div>
                    <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                      {overview.kpis.totalFormSubmissions.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {overview.kpis.activeProjectsCount} projects in scope
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTaskBucket('incomplete');
                      if (layoutMode === 'tab_subview') setActiveSubTab('tasks_alerts');
                    }}
                    className="bg-white border border-slate-200 hover:border-amber-300 rounded-xl p-4 text-left transition space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-slate-500">Incomplete Info</div>
                    <div
                      className={`text-2xl font-bold font-mono tabular-nums ${
                        overview.kpis.incompleteRecordsCount > 0
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                      }`}
                    >
                      {overview.kpis.incompleteRecordsCount.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Missing KYC / Khasra / Docs
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTaskBucket('pending');
                      if (layoutMode === 'tab_subview') setActiveSubTab('tasks_alerts');
                    }}
                    className="bg-white border border-slate-200 hover:border-amber-300 rounded-xl p-4 text-left transition space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-slate-500">Pending Actions</div>
                    <div
                      className={`text-2xl font-bold font-mono tabular-nums ${
                        overview.kpis.pendingApprovalsCount > 0
                          ? 'text-amber-600'
                          : 'text-slate-900'
                      }`}
                    >
                      {overview.kpis.pendingApprovalsCount.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Approvals / Lab Reports
                    </div>
                  </button>

                  {overview.roleCapabilities.canViewFinance ? (
                    <button
                      type="button"
                      onClick={() => drillToExplorer({ dataset: 'financeExpenses', groupBy: '' })}
                      className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 text-left transition space-y-1.5"
                    >
                      <div className="text-xs font-semibold text-slate-500">Finance Spend</div>
                      <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                        {fmtRs(overview.kpis.financeExpenseNet)}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {overview.kpis.financeUtilizationPct}% of{' '}
                        {fmtRs(
                          overview.kpis.financeBudgetAllocated ||
                            overview.kpis.financeGrantsSanctioned
                        )}
                      </div>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => drillToExplorer({ dataset: 'activities', groupBy: '' })}
                      className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 text-left transition space-y-1.5"
                    >
                      <div className="text-xs font-semibold text-slate-500">Permitted Modules</div>
                      <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                        {overview.permittedModules.length}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Role-assigned active forms
                      </div>
                    </button>
                  )}
                </>
              ) : null}
            </div>
          )}

          {/* Period-over-Period Comparison Strip */}
          {isWidgetVisible('comparison_strip') && overview && (
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 text-xs">
                <span className="font-bold text-slate-800">
                  Period-over-Period Comparison ({overview.comparison.currentLabel} vs{' '}
                  {overview.comparison.previousLabel})
                </span>
                <span className="text-slate-500">
                  Scoped to active workspace &amp; permissions
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                {overview.comparison.metrics.map((m, idx) => {
                  const isUp = m.delta >= 0;
                  return (
                    <div key={m.id} className={idx > 0 ? 'sm:pl-4 pt-2 sm:pt-0' : ''}>
                      <div className="text-[11px] text-slate-500 font-medium">{m.label}</div>
                      <div className="flex items-baseline justify-between gap-2 mt-1">
                        <span className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                          {m.format === 'currency'
                            ? fmtRs(m.current)
                            : m.format === 'area'
                              ? fmtHa(m.current)
                              : m.current.toLocaleString('en-IN')}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 text-xs font-mono tabular-nums font-semibold ${
                            isUp ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isUp ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          )}
                          {m.delta >= 0 ? '+' : ''}
                          {m.format === 'currency'
                            ? fmtRs(m.delta)
                            : m.delta.toLocaleString('en-IN')}
                          {m.deltaPct !== null ? ` (${m.deltaPct}%)` : ''}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                        Prior: {m.format === 'currency' ? fmtRs(m.previous) : m.previous.toLocaleString('en-IN')}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* SECTION 2: ACTIONABLE TASKS + BUDGET / KYC / DUPLICATE ALERTS (Lazy Loaded) */}
      {(showAllSections || activeSubTab === 'tasks_alerts') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {isWidgetVisible('tasks_panel') && (
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                    <CheckSquare className="w-4 h-4 text-blue-600" />
                    <span>My Tasks &amp; Pending Items</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Click any item to open the corresponding module or fix missing records.
                  </p>
                </div>
                <div className="inline-flex border border-slate-200 rounded-lg overflow-hidden text-[11px]">
                  <button
                    type="button"
                    onClick={() => setActiveTaskBucket('incomplete')}
                    className={`px-2.5 py-1 font-semibold ${
                      activeTaskBucket === 'incomplete'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Incomplete ({insights?.tasks.incompleteRecords.length ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTaskBucket('pending')}
                    className={`px-2.5 py-1 font-semibold ${
                      activeTaskBucket === 'pending'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Approvals ({insights?.tasks.pendingApprovalsPayments.length ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTaskBucket('drafts')}
                    className={`px-2.5 py-1 font-semibold ${
                      activeTaskBucket === 'drafts'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Temp &amp; Planned ({insights?.tasks.recentDraftsAndTempForms.length ?? 0})
                  </button>
                </div>
              </div>

              {insightsLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-11 bg-slate-100 rounded-lg" />
                  ))}
                </div>
              ) : insightsError ? (
                <div className="text-xs text-rose-700 py-4">{insightsError}</div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto pr-1">
                  {activeTaskBucket === 'incomplete' &&
                    (insights?.tasks.incompleteRecords.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500">
                        All scoped records have required fields filled.
                      </div>
                    ) : (
                      insights?.tasks.incompleteRecords.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onOpenFormTab(item.tabId)}
                          className="w-full py-2.5 px-2 hover:bg-slate-50 rounded-lg text-left flex items-center justify-between gap-3 transition"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {item.subtitle} · {item.village}
                            </div>
                          </div>
                          <div className="text-right shrink-0 text-[11px] font-medium text-amber-700">
                            Missing: {item.missingFields.join(', ')}
                          </div>
                        </button>
                      ))
                    ))}

                  {activeTaskBucket === 'pending' &&
                    (insights?.tasks.pendingApprovalsPayments.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500">
                        No pending approvals, payments, or lab reports in this scope.
                      </div>
                    ) : (
                      insights?.tasks.pendingApprovalsPayments.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onOpenFormTab(item.tabId)}
                          className="w-full py-2.5 px-2 hover:bg-slate-50 rounded-lg text-left flex items-center justify-between gap-3 transition"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {item.subtitle} · {item.village}
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono tabular-nums">
                            {item.amountRs !== undefined && (
                              <div className="text-xs font-bold text-slate-900">
                                {fmtRs(item.amountRs)}
                              </div>
                            )}
                            <div className="text-[11px] text-amber-700 font-semibold">
                              {item.status}
                            </div>
                          </div>
                        </button>
                      ))
                    ))}

                  {activeTaskBucket === 'drafts' &&
                    (insights?.tasks.recentDraftsAndTempForms.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500">
                        No active temporary forms or planned works found.
                      </div>
                    ) : (
                      insights?.tasks.recentDraftsAndTempForms.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onOpenFormTab(item.tabId)}
                          className="w-full py-2.5 px-2 hover:bg-slate-50 rounded-lg text-left flex items-center justify-between gap-3 transition"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {item.subtitle}
                            </div>
                          </div>
                          <div className="text-right shrink-0 text-[11px] font-mono tabular-nums text-blue-700 font-semibold">
                            {item.countOrStatus}
                            {item.dueDate ? ` · Due ${item.dueDate}` : ''}
                          </div>
                        </button>
                      ))
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Budget Utilisation + KYC/GST + Duplicate Checks Panel */}
          {(isWidgetVisible('budget_alerts') ||
            isWidgetVisible('kyc_gst_flags') ||
            isWidgetVisible('duplicate_checks')) && (
            <div
              className={`${
                isWidgetVisible('tasks_panel') ? 'lg:col-span-6' : 'lg:col-span-12'
              } bg-white border border-slate-200 rounded-xl p-5 space-y-4`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-600" />
                    <span>Compliance, Budget &amp; Data Quality Flags</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Budget/grant thresholds, missing Bank/KYC/GST attachments, and duplicate IDs.
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums font-bold text-slate-700">
                  {totalQualityFlags} flags
                </span>
              </div>

              {insightsLoading ? (
                <div className="space-y-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-10 bg-slate-100 rounded-lg" />
                  ))}
                </div>
              ) : (
                <div className="space-y-4 max-h-80 overflow-y-auto pr-1">
                  {isWidgetVisible('budget_alerts') &&
                    (insights?.alerts.budgetUtilisationAlerts.length ?? 0) > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Budget &amp; Grant Utilisation Alerts
                        </div>
                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                          {insights?.alerts.budgetUtilisationAlerts.map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() =>
                                onOpenFormTab(
                                  b.kind === 'grant' ? 'financeGrants' : 'financeBudgets'
                                )
                              }
                              className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 truncate">
                                  {b.title}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {b.subtitle}
                                  {b.deadline ? ` · Deadline ${b.deadline}` : ''}
                                </div>
                              </div>
                              <div className="text-right shrink-0 font-mono tabular-nums">
                                <div
                                  className={`text-xs font-bold ${
                                    b.severity === 'critical'
                                      ? 'text-rose-600'
                                      : 'text-amber-600'
                                  }`}
                                >
                                  {b.utilizationPct}% utilized
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {fmtRs(b.utilized)} / {fmtRs(b.allocatedOrSanctioned)}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                  {isWidgetVisible('kyc_gst_flags') && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Missing Bank / KYC / GST Flags (
                        {insights?.alerts.missingKycGstFlags.length ?? 0})
                      </div>
                      {(insights?.alerts.missingKycGstFlags.length ?? 0) === 0 ? (
                        <div className="text-xs text-slate-500 py-1">
                          No missing KYC, Bank, or GST flags detected.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                          {insights?.alerts.missingKycGstFlags.slice(0, 6).map((flag) => (
                            <button
                              key={flag.id}
                              type="button"
                              onClick={() => onOpenFormTab(flag.tabId)}
                              className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 truncate">
                                  {flag.entityName}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono truncate">
                                  {flag.uniqueId} · {flag.village}
                                </div>
                              </div>
                              <div className="text-[11px] font-semibold text-amber-700 shrink-0">
                                Missing: {flag.missingItems.join(', ')}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {isWidgetVisible('duplicate_checks') && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Duplicate Entry Check ({insights?.alerts.duplicateChecks.length ?? 0})
                      </div>
                      {(insights?.alerts.duplicateChecks.length ?? 0) === 0 ? (
                        <div className="text-xs text-slate-500 py-1 inline-flex items-center gap-1.5">
                          <CopyCheck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>No duplicate Aadhaar, PAN, or Bank Accounts found.</span>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100 border border-rose-200 rounded-lg bg-rose-50/30">
                          {insights?.alerts.duplicateChecks.map((dup) => (
                            <button
                              key={dup.id}
                              type="button"
                              onClick={() =>
                                drillToExplorer({
                                  dataset: dup.moduleKey,
                                  patchFilters: { search: dup.duplicateValue },
                                })
                              }
                              className="w-full px-3 py-2 text-left hover:bg-rose-50 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-rose-900 truncate inline-flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                  <span>
                                    Duplicate {dup.fieldLabel}: {dup.duplicateValue}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600 truncate">
                                  {dup.affectedNames.join(', ')}
                                </div>
                              </div>
                              <span className="text-xs font-mono tabular-nums font-bold text-rose-700 shrink-0">
                                {dup.count} records →
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: VISUAL CHARTS & BREAKDOWNS (Lazy Loaded) */}
      {(showAllSections || activeSubTab === 'charts') && (
        <MyDashboardCharts
          loading={insightsLoading}
          compact={compact}
          showGeoChart={isWidgetVisible('geo_chart')}
          showTrendChart={isWidgetVisible('trend_chart')}
          showModuleShareChart={isWidgetVisible('module_share_chart')}
          geographicBreakdown={insights?.charts.geographicBreakdown || []}
          trendOverTime={insights?.charts.trendOverTime || []}
          moduleShare={insights?.charts.moduleShare || []}
          onDrillDownGeo={handleDrillDownGeo}
          onDrillDownMonth={handleDrillDownMonth}
          onDrillDownModule={handleDrillDownModule}
        />
      )}

      {/* SECTION 4: PROJECT / VILLAGE PROGRESS SNAPSHOT + RECENT AUDIT LOG (Lazy Loaded) */}
      {(showAllSections || activeSubTab === 'progress_audit') &&
        (isWidgetVisible('project_village_snapshot') || isWidgetVisible('audit_log')) && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {isWidgetVisible('project_village_snapshot') && (
              <div
                className={`${
                  isWidgetVisible('audit_log') ? 'lg:col-span-7' : 'lg:col-span-12'
                } bg-white border border-slate-200 rounded-xl overflow-hidden`}
              >
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
                      <FolderKanban className="w-4 h-4 text-blue-600" />
                      <span>Project &amp; Village Progress Snapshot</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Click any village row to drill directly into its Big Table records.
                    </p>
                  </div>
                </div>

                {insightsLoading ? (
                  <div className="p-5 space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-8 bg-slate-100 rounded" />
                    ))}
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-80">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                        <tr>
                          <th className="px-4 py-2.5 text-left font-semibold">Village</th>
                          <th className="px-4 py-2.5 text-left font-semibold">Block</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Beneficiaries</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Entries</th>
                          <th className="px-4 py-2.5 text-right font-semibold">Area (Ha)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(insights?.progressSnapshots.villages.length ?? 0) === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                              No village progress data in current scope.
                            </td>
                          </tr>
                        ) : (
                          insights?.progressSnapshots.villages.map((v) => (
                            <tr
                              key={v.village}
                              onClick={() =>
                                drillToExplorer({
                                  dataset: 'all_forms',
                                  patchFilters: { village: v.village },
                                })
                              }
                              className="hover:bg-slate-50 cursor-pointer transition"
                            >
                              <td className="px-4 py-2.5 font-semibold text-blue-700">
                                {v.village}
                              </td>
                              <td className="px-4 py-2.5 text-slate-600">{v.blockName}</td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                                {v.beneficiariesCount.toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                {v.submissionsCount.toLocaleString('en-IN')}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                                {v.areaHa.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {isWidgetVisible('audit_log') && (
              <div
                className={`${
                  isWidgetVisible('project_village_snapshot') ? 'lg:col-span-5' : 'lg:col-span-12'
                } bg-white border border-slate-200 rounded-xl overflow-hidden`}
              >
                <div className="px-5 py-3.5 border-b border-slate-200">
                  <h3 className="text-sm font-bold text-slate-900">
                    Recent Activity &amp; Audit Log
                  </h3>
                  <p className="text-xs text-slate-500">
                    Scoped strictly to your role &amp; project permissions.
                  </p>
                </div>

                {insightsLoading ? (
                  <div className="p-5 space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <div key={i} className="h-10 bg-slate-100 rounded" />
                    ))}
                  </div>
                ) : (insights?.recentAuditLogs.length ?? 0) === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No recent activity recorded in this scope.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto px-5">
                    {insights?.recentAuditLogs.map((log) => (
                      <div key={log.id} className="py-2.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-slate-800">
                            {log.action} · {log.resourceType}
                          </span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {log.createdAt
                              ? new Date(log.createdAt).toLocaleDateString('en-IN')
                              : '—'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-700 truncate">{log.summary}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {log.actorEmail}
                          {log.village ? ` · ${log.village}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

      {/* SECTION 5: BIG TABLE + CUSTOM REPORT BUILDER */}
      {(showAllSections || activeSubTab === 'explorer') &&
        isWidgetVisible('big_table_explorer') && (
          <div ref={explorerRef}>
            <MyDashboardExplorer
              filters={filters}
              initialDataset={explorerDataset}
              initialGroupBy={explorerGroupBy}
              compact={compact}
              canExportData={Boolean(overview?.roleCapabilities.canExportData)}
              canPublishWorkspaceTemplates={Boolean(
                overview?.roleCapabilities.canPublishWorkspaceTemplates
              )}
              savedTemplates={savedReportTemplates}
              onTemplatesChanged={() => void loadSavedConfigs()}
              onOpenModuleTab={onOpenFormTab}
              onNotify={(type, msg) => showToast(type, msg)}
            />
          </div>
        )}

      {/* Shareable Snapshot Modal */}
      {snapshotOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Export &amp; Shareable Dashboard Snapshot
                </h3>
                <p className="text-xs text-slate-500">
                  Download a structured snapshot of the current filtered KPIs, progress, and layout configuration.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSnapshotOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {overview && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1.5 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Beneficiaries:</span>
                  <span className="font-bold text-slate-900">
                    {overview.kpis.totalBeneficiaries.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Form Submissions:</span>
                  <span className="font-bold text-slate-900">
                    {overview.kpis.totalFormSubmissions.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Cultivable Area:</span>
                  <span className="font-bold text-slate-900">
                    {fmtHa(overview.kpis.totalCultivableHa)}
                  </span>
                </div>
                {overview.roleCapabilities.canViewFinance && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Expenses Net:</span>
                    <span className="font-bold text-slate-900">
                      {fmtRs(overview.kpis.financeExpenseNet)} (
                      {overview.kpis.financeUtilizationPct}%)
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <button
                type="button"
                onClick={handleExportSnapshotWorkbook}
                className="px-3 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Excel Snapshot</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadJsonSnapshot}
                className="px-3 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                <span>JSON Snapshot</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
