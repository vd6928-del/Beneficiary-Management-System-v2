/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { apiRequestJson } from './apiClient';
import type {
  DashboardConfigScopeType,
  DashboardConfigVisibility,
  DashboardInsightsResponse,
  DashboardOverviewResponse,
  DashboardSavedConfig,
  DashboardScopeFilters,
  ExplorerRequest,
  ExplorerResponse,
} from '../types/myDashboard';

function buildFilterQuery(filters: Partial<DashboardScopeFilters>): string {
  const params = new URLSearchParams();
  if (filters.organizationId && filters.organizationId !== 'ALL') {
    params.set('organizationId', filters.organizationId);
  }
  if (filters.projectId && filters.projectId !== 'ALL') {
    params.set('projectId', filters.projectId);
  }
  if (filters.districtName && filters.districtName !== 'ALL') {
    params.set('districtName', filters.districtName);
  }
  if (filters.blockName && filters.blockName !== 'ALL') {
    params.set('blockName', filters.blockName);
  }
  if (filters.village && filters.village !== 'ALL') {
    params.set('village', filters.village);
  }
  if (filters.status && filters.status !== 'ALL') {
    params.set('status', filters.status);
  }
  if (filters.category && filters.category !== 'ALL') {
    params.set('category', filters.category);
  }
  if (filters.costCategory && filters.costCategory !== 'ALL') {
    params.set('costCategory', filters.costCategory);
  }
  if (filters.costCentre && filters.costCentre !== 'ALL') {
    params.set('costCentre', filters.costCentre);
  }
  if (filters.dateFrom) {
    params.set('dateFrom', filters.dateFrom);
  }
  if (filters.dateTo) {
    params.set('dateTo', filters.dateTo);
  }
  if (filters.periodDays) {
    params.set('periodDays', String(filters.periodDays));
  }
  if (filters.search && filters.search.trim()) {
    params.set('search', filters.search.trim());
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function fetchMyDashboardOverview(
  filters: Partial<DashboardScopeFilters>
): Promise<DashboardOverviewResponse> {
  return apiRequestJson<DashboardOverviewResponse>(
    `/api/my-dashboard/overview${buildFilterQuery(filters)}`,
    { method: 'GET' },
    { errorFallback: 'Failed to load My Dashboard overview.' }
  );
}

export async function fetchMyDashboardInsights(
  filters: Partial<DashboardScopeFilters>
): Promise<DashboardInsightsResponse> {
  return apiRequestJson<DashboardInsightsResponse>(
    `/api/my-dashboard/insights${buildFilterQuery(filters)}`,
    { method: 'GET' },
    { errorFallback: 'Failed to load dashboard charts and tasks.' }
  );
}

export async function queryMyDashboardExplorer(
  request: ExplorerRequest
): Promise<ExplorerResponse> {
  return apiRequestJson<ExplorerResponse>(
    '/api/my-dashboard/explorer',
    {
      method: 'POST',
      body: JSON.stringify(request),
    },
    { jsonBody: true, errorFallback: 'Failed to load explorer data.' }
  );
}

export async function listMyDashboardConfigs(): Promise<DashboardSavedConfig[]> {
  const res = await apiRequestJson<{ configs: DashboardSavedConfig[] }>(
    '/api/my-dashboard/configs',
    { method: 'GET' },
    { errorFallback: 'Failed to load saved dashboard configurations.' }
  );
  return Array.isArray(res.configs) ? res.configs : [];
}

export async function saveMyDashboardConfig(input: {
  id?: string;
  scopeType: DashboardConfigScopeType;
  visibility: DashboardConfigVisibility;
  name: string;
  description?: string;
  targetRole?: string;
  payload: Record<string, unknown>;
}): Promise<DashboardSavedConfig> {
  if (input.id) {
    const res = await apiRequestJson<{ config: DashboardSavedConfig }>(
      `/api/my-dashboard/configs/${encodeURIComponent(input.id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(input),
      },
      { jsonBody: true, errorFallback: 'Failed to update saved configuration.' }
    );
    return res.config;
  }

  const res = await apiRequestJson<{ config: DashboardSavedConfig }>(
    '/api/my-dashboard/configs',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
    { jsonBody: true, errorFallback: 'Failed to save configuration.' }
  );
  return res.config;
}

export async function deleteMyDashboardConfig(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    `/api/my-dashboard/configs/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete configuration.' }
  );
  return Boolean(res.deleted);
}
