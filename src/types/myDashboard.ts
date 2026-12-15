/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SecurityRole } from '../lib/roles';

export type DashboardLayoutMode =
  | 'card_grid'
  | 'tab_subview'
  | 'compact_mis'
  | 'role_focus';

export type DashboardWidgetId =
  | 'kpi_strip'
  | 'comparison_strip'
  | 'tasks_panel'
  | 'budget_alerts'
  | 'kyc_gst_flags'
  | 'duplicate_checks'
  | 'geo_chart'
  | 'trend_chart'
  | 'module_share_chart'
  | 'project_village_snapshot'
  | 'audit_log'
  | 'big_table_explorer';

export interface DashboardScopeFilters {
  organizationId: string;
  projectId: string;
  districtName: string;
  blockName: string;
  village: string;
  status: string;
  category: string;
  costCategory: string;
  costCentre: string;
  dateFrom: string;
  dateTo: string;
  periodDays: 7 | 30 | 90;
  search: string;
}

export const EMPTY_MY_DASHBOARD_FILTERS: DashboardScopeFilters = {
  organizationId: 'ALL',
  projectId: 'ALL',
  districtName: 'ALL',
  blockName: 'ALL',
  village: 'ALL',
  status: 'ALL',
  category: 'ALL',
  costCategory: 'ALL',
  costCentre: 'ALL',
  dateFrom: '',
  dateTo: '',
  periodDays: 30,
  search: '',
};

export interface DashboardComparisonMetric {
  id: string;
  label: string;
  current: number;
  previous: number;
  delta: number;
  deltaPct: number | null;
  format: 'number' | 'currency' | 'area';
}

export interface DashboardPermittedModule {
  key: string;
  label: string;
  tabId: string;
  count: number;
  category: string;
}

export interface DashboardFilterOptions {
  organizations: Array<{ id: string; name: string }>;
  projects: Array<{ id: string; name: string; organizationId: string }>;
  districts: string[];
  blocks: string[];
  villages: string[];
  statuses: string[];
  categories: string[];
  costCategories: string[];
  costCentres: string[];
  costCategoryCentres: Record<string, string[]>;
}

export interface DashboardOverviewResponse {
  kpis: {
    totalBeneficiaries: number;
    totalLandRecords: number;
    totalCultivableHa: number;
    totalFormSubmissions: number;
    activeProjectsCount: number;
    activeVillagesCount: number;
    financeGrantsSanctioned: number;
    financeBudgetAllocated: number;
    financeExpenseNet: number;
    financeUtilizationPct: number;
    pendingApprovalsCount: number;
    incompleteRecordsCount: number;
  };
  comparison: {
    periodDays: 7 | 30 | 90;
    currentLabel: string;
    previousLabel: string;
    metrics: DashboardComparisonMetric[];
  };
  lastSyncAt: string | null;
  lastEntrySummary: string | null;
  permittedModules: DashboardPermittedModule[];
  filterOptions: DashboardFilterOptions;
  roleCapabilities: {
    role: SecurityRole;
    isManagerOrAdmin: boolean;
    canViewFinance: boolean;
    canExportData: boolean;
    canPublishWorkspaceTemplates: boolean;
    canViewAuditLogs: boolean;
  };
}

export interface DashboardTaskIncompleteItem {
  id: string;
  moduleKey: string;
  tabId: string;
  title: string;
  subtitle: string;
  missingFields: string[];
  village: string;
  date: string;
}

export interface DashboardTaskPendingItem {
  id: string;
  moduleKey: string;
  tabId: string;
  title: string;
  subtitle: string;
  amountRs?: number;
  status: string;
  village: string;
  date: string;
}

export interface DashboardTaskDraftItem {
  id: string;
  kind: 'temp_form' | 'planned_work';
  tabId: string;
  formId?: string;
  title: string;
  subtitle: string;
  countOrStatus: string;
  dueDate?: string;
}

export interface DashboardBudgetAlertItem {
  id: string;
  kind: 'budget' | 'grant';
  title: string;
  subtitle: string;
  allocatedOrSanctioned: number;
  utilized: number;
  utilizationPct: number;
  severity: 'warning' | 'critical';
  deadline?: string;
}

export interface DashboardKycGstFlagItem {
  id: string;
  moduleKey: string;
  tabId: string;
  entityName: string;
  uniqueId: string;
  village: string;
  missingItems: string[];
}

export interface DashboardDuplicateFlagItem {
  id: string;
  moduleKey: string;
  tabId: string;
  fieldLabel: string;
  duplicateValue: string;
  count: number;
  affectedNames: string[];
}

export interface DashboardGeoBarItem {
  label: string;
  filterType: 'block' | 'village';
  beneficiaries: number;
  submissions: number;
  areaHa: number;
  expenseNet: number;
}

export interface DashboardTrendPoint {
  monthKey: string;
  label: string;
  beneficiaries: number;
  submissions: number;
  expenseNet: number;
}

export interface DashboardModuleShareItem {
  moduleKey: string;
  label: string;
  tabId: string;
  count: number;
}

export interface DashboardProjectSnapshotItem {
  id: string;
  name: string;
  organizationName: string;
  status: string;
  beneficiariesCount: number;
  submissionsCount: number;
  areaHa: number;
  villagesCount: number;
  lastEntryAt: string | null;
}

export interface DashboardVillageSnapshotItem {
  village: string;
  blockName: string;
  districtName: string;
  beneficiariesCount: number;
  submissionsCount: number;
  areaHa: number;
  lastEntryAt: string | null;
}

export interface DashboardAuditLogItem {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  village: string | null;
  summary: string;
  createdAt: string;
}

export interface DashboardInsightsResponse {
  tasks: {
    incompleteRecords: DashboardTaskIncompleteItem[];
    pendingApprovalsPayments: DashboardTaskPendingItem[];
    recentDraftsAndTempForms: DashboardTaskDraftItem[];
  };
  alerts: {
    budgetUtilisationAlerts: DashboardBudgetAlertItem[];
    missingKycGstFlags: DashboardKycGstFlagItem[];
    duplicateChecks: DashboardDuplicateFlagItem[];
  };
  charts: {
    geographicBreakdown: DashboardGeoBarItem[];
    trendOverTime: DashboardTrendPoint[];
    moduleShare: DashboardModuleShareItem[];
  };
  progressSnapshots: {
    projects: DashboardProjectSnapshotItem[];
    villages: DashboardVillageSnapshotItem[];
  };
  recentAuditLogs: DashboardAuditLogItem[];
}

export type ExplorerAggregationOp = 'SUM' | 'COUNT' | 'AVG' | 'DISTINCT_COUNT';

export interface ExplorerColumnDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'currency' | 'date' | 'sensitive_id';
  aggregatable?: boolean;
  defaultVisible?: boolean;
}

export interface ExplorerMetricSpec {
  field: string;
  op: ExplorerAggregationOp;
  label?: string;
}

export interface ExplorerRequest {
  dataset: string;
  filters: Partial<DashboardScopeFilters>;
  groupBy?: string;
  metrics?: ExplorerMetricSpec[];
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
  exportAll?: boolean;
}

export interface ExplorerResponse {
  dataset: string;
  datasetLabel: string;
  availableDatasets: Array<{ key: string; label: string; category: string }>;
  columns: ExplorerColumnDef[];
  rows: Array<Record<string, unknown>>;
  groupedRows: Array<Record<string, unknown>>;
  summaryTotals: Record<string, number>;
  totalCount: number;
  page: number;
  pageSize: number;
}

export type DashboardConfigScopeType =
  | 'user_layout'
  | 'report_template'
  | 'filter_preset'
  | 'favorite_forms';

export type DashboardConfigVisibility = 'private' | 'workspace';

export interface FavoriteFormsPayload {
  favoriteKeys: string[];
  updatedAt?: string;
}

export interface PinnedShortcut {
  id: string;
  label: string;
  tabId: string;
  explorerDataset?: string;
  note?: string;
}

export interface SavedReportTemplatePayload {
  dataset: string;
  visibleColumns: string[];
  filters: Partial<DashboardScopeFilters>;
  groupBy: string;
  metrics: ExplorerMetricSpec[];
  chartType: 'bar' | 'line' | 'pie' | 'table_only';
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
}

export interface SavedLayoutPayload {
  layoutMode: DashboardLayoutMode;
  visibleWidgets: DashboardWidgetId[];
  pinnedShortcuts?: PinnedShortcut[];
  defaultChartType?: 'bar' | 'line' | 'pie';
}

export interface DashboardSavedConfig {
  id: string;
  ownerAdminUid: string;
  scopeType: DashboardConfigScopeType;
  visibility: DashboardConfigVisibility;
  name: string;
  description: string;
  createdByUid: string;
  createdByEmail: string;
  createdByRole: SecurityRole;
  targetRole: string;
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}
