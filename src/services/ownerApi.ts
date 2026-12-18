/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_ENDPOINTS, apiUrl } from '../config/api';
import type { PlatformUiConfig } from '../data/uiControlCatalog';
import { apiRequestJson, notifyPortalTopic } from './apiClient';

export interface OwnerGeoVillageNode {
  name: string;
}
export interface OwnerGeoGpNode {
  name: string;
  villages: OwnerGeoVillageNode[];
}
export interface OwnerGeoClusterNode {
  name: string;
  gramPanchayats: OwnerGeoGpNode[];
}
export interface OwnerGeoBlockNode {
  name: string;
  clusters: OwnerGeoClusterNode[];
}
export interface OwnerGeoDistrictNode {
  name: string;
  blocks: OwnerGeoBlockNode[];
}
export interface OwnerGeoStateNode {
  name: string;
  districts: OwnerGeoDistrictNode[];
}

export interface OwnerGeoCounts {
  states: number;
  districts: number;
  blocks: number;
  clusters: number;
  gramPanchayats: number;
  villages: number;
}

export interface OwnerProjectItem {
  id: string;
  name: string;
  code: string;
  status: string;
  stateName: string;
  districtName: string;
  blockName: string;
  clusterName: string;
  villageName: string;
  locationsCount: number;
  geoCounts: OwnerGeoCounts;
  createdAt: string;
}

export interface OwnerOrganizationSummary {
  id: string;
  name: string;
  code: string;
  status: string;
  description: string;
  stateName: string;
  districtName: string;
  contactPerson: string;
  contactEmail: string;
  contactPhoneMasked: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  createdAt: string;
  projectsCount: number;
  projects: OwnerProjectItem[];
  usersCount: number;
  adminsCount: number;
  activeUsersCount: number;
  inactiveUsersCount: number;
  invitationsCount: number;
  totalRecordsCount: number;
  recordsBreakdown: {
    beneficiaries: number;
    landRecords: number;
    predefinedForms: number;
    surveys: number;
    customForms: number;
    financeInventory: number;
    total: number;
  };
  geoCounts: OwnerGeoCounts;
  geoTree: OwnerGeoStateNode[];
}

export interface OwnerOverviewResponse {
  platformOwnerEmail: string;
  summary: {
    totalOrganizations: number;
    activeOrganizations: number;
    inactiveOrganizations: number;
    totalProjects: number;
    totalUsers: number;
    totalAdmins: number;
    activeUsers: number;
    inactiveUsers: number;
    pendingInvitations: number;
    totalRecords: number;
    unassignedWorkspaceRecords: number;
    logins24hSuccess: number;
    logins24hFailed: number;
    geoCoverage: OwnerGeoCounts;
  };
  organizations: OwnerOrganizationSummary[];
}

export interface OwnerDirectoryUser {
  uid: string;
  displayName: string;
  email: string;
  mobileNoMasked: string;
  role: string;
  roleLabel: string;
  isPlatformOwner: boolean;
  accessMode: string;
  organizationId: string | null;
  organizationName: string;
  organizationIds: string[];
  organizationNames: string[];
  ownerUid: string;
  ownerEmail: string;
  stateName: string;
  districtName: string;
  projectsCount: number;
  villagesCount: number;
  isActive: boolean;
  status: 'Active' | 'Inactive';
  createdAt: string;
  lastLoginAt: string;
}

export interface OwnerUsersResponse {
  users: OwnerDirectoryUser[];
  totalCount: number;
  pendingInvitationsCount: number;
  organizations: Array<{ id: string; name: string; code: string; status: string }>;
}

export interface OwnerLoginHistoryEntry {
  id: string;
  userUid: string | null;
  displayName: string;
  email: string;
  role: string;
  organizationId: string | null;
  organizationName: string;
  status: 'Success' | 'Failed';
  authMethod: string;
  failureReason: string;
  ipAddress: string;
  deviceSummary: string;
  createdAt: string;
}

export interface OwnerAuditLogEntry {
  id: string;
  ownerUid: string;
  organizationId: string | null;
  organizationName: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  village: string | null;
  summary: string;
  createdAt: string;
}

export interface OwnerLogsResponse {
  loginHistory: OwnerLoginHistoryEntry[];
  auditLogs: OwnerAuditLogEntry[];
  organizations: Array<{ id: string; name: string; code: string }>;
}

export interface OwnerPasswordResetResponse {
  uid: string;
  email: string;
  deliveryMode: 'admin_link' | 'firebase_email_fallback';
  resetLink: string | null;
}

export async function fetchOwnerOverview(): Promise<OwnerOverviewResponse> {
  return apiRequestJson<OwnerOverviewResponse>(API_ENDPOINTS.ownerOverview, { method: 'GET' });
}

export async function fetchOwnerUsers(params?: {
  search?: string;
  organizationId?: string;
  role?: string;
  status?: 'ALL' | 'Active' | 'Inactive';
}): Promise<OwnerUsersResponse> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.organizationId && params.organizationId !== 'ALL') {
    qs.set('organizationId', params.organizationId);
  }
  if (params?.role && params.role !== 'ALL') qs.set('role', params.role);
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  const queryStr = qs.toString();
  return apiRequestJson<OwnerUsersResponse>(
    queryStr ? `${API_ENDPOINTS.ownerUsers}?${queryStr}` : API_ENDPOINTS.ownerUsers,
    { method: 'GET' }
  );
}

export async function updateOwnerUserStatus(
  uid: string,
  isActive: boolean
): Promise<{ user: { uid: string; isActive: boolean; status: 'Active' | 'Inactive' } }> {
  return apiRequestJson(API_ENDPOINTS.ownerUserStatus(uid), {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

export async function triggerOwnerPasswordReset(uid: string): Promise<OwnerPasswordResetResponse> {
  return apiRequestJson<OwnerPasswordResetResponse>(API_ENDPOINTS.ownerUserPasswordReset(uid), {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function updateOwnerOrganizationStatus(
  orgId: string,
  status: 'Active' | 'Inactive'
): Promise<{ organization: { id: string; status: string } }> {
  return apiRequestJson(API_ENDPOINTS.ownerOrganizationStatus(orgId), {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function fetchOwnerLoginHistoryAndAudit(params?: {
  search?: string;
  organizationId?: string;
  status?: 'ALL' | 'Success' | 'Failed';
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}): Promise<OwnerLogsResponse> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set('search', params.search);
  if (params?.organizationId && params.organizationId !== 'ALL') {
    qs.set('organizationId', params.organizationId);
  }
  if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params?.dateFrom) qs.set('dateFrom', params.dateFrom);
  if (params?.dateTo) qs.set('dateTo', params.dateTo);
  if (params?.limit) qs.set('limit', String(params.limit));
  const queryStr = qs.toString();
  return apiRequestJson<OwnerLogsResponse>(
    queryStr
      ? `${API_ENDPOINTS.ownerLoginHistory}?${queryStr}`
      : API_ENDPOINTS.ownerLoginHistory,
    { method: 'GET' }
  );
}

/**
 * Fire-and-forget logger for failed sign-in attempts (never transmits passwords).
 */
export function recordFailedLoginAttempt(
  email: string,
  authMethod: 'password' | 'google',
  failureReason: string
): void {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) return;
  void fetch(apiUrl(API_ENDPOINTS.authLoginFailure), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: cleanEmail,
      authMethod,
      failureReason: failureReason.slice(0, 180),
    }),
  }).catch(() => undefined);
}

export function recordAuthenticatedLoginEvent(
  status: 'Success' | 'Failed',
  authMethod: 'password' | 'google' | 'session',
  failureReason?: string
): void {
  void apiRequestJson(API_ENDPOINTS.authLoginEvent, {
    method: 'POST',
    body: JSON.stringify({ status, authMethod, failureReason: failureReason || '' }),
  }).catch(() => undefined);
}

export async function fetchPlatformUiConfig(): Promise<PlatformUiConfig> {
  const res = await apiRequestJson<{ config: PlatformUiConfig }>(API_ENDPOINTS.uiConfig, {
    method: 'GET',
  });
  return res.config;
}

export async function updateOwnerUiConfig(
  payload: Partial<
    Pick<
      PlatformUiConfig,
      'colorsConfig' | 'layoutTypographyConfig' | 'formVisibilityConfig' | 'fieldValidationConfig'
    >
  > & { changeSummary?: string }
): Promise<PlatformUiConfig> {
  const res = await apiRequestJson<{ config: PlatformUiConfig }>(
    API_ENDPOINTS.ownerUiConfig,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
  notifyPortalTopic('ui_config');
  return res.config;
}

export async function resetOwnerUiConfig(
  scope: 'all' | 'colors' | 'layout' | 'visibility' | 'validation' | 'form' = 'all',
  formKey?: string
): Promise<PlatformUiConfig> {
  const res = await apiRequestJson<{ config: PlatformUiConfig }>(
    API_ENDPOINTS.ownerUiConfigReset,
    {
      method: 'POST',
      body: JSON.stringify({ scope, formKey }),
    }
  );
  notifyPortalTopic('ui_config');
  return res.config;
}
