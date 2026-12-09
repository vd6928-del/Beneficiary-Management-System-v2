/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_ENDPOINTS } from '../config/api';
import {
  apiRequestJson,
  notifyPortalTopic,
  subscribePortalTopic,
  type Unsubscribe,
} from '../services/apiClient';
import { sanitizeDocId } from './index';
import type { OrganizationRecord } from '../types';

export async function listOrganizations(
  ownerAdminUid: string
): Promise<OrganizationRecord[]> {
  const cleanTenantUid = ownerAdminUid?.trim() ? sanitizeDocId(ownerAdminUid) : '';
  if (!cleanTenantUid) return [];
  const res = await apiRequestJson<{ organizations: OrganizationRecord[] }>(
    API_ENDPOINTS.organizations,
    { method: 'GET' },
    { errorFallback: 'Failed to load organizations.' }
  );
  return Array.isArray(res.organizations) ? res.organizations : [];
}

export function subscribeOrganizations(
  ownerAdminUid: string,
  onData: (orgs: OrganizationRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const cleanTenantUid = ownerAdminUid?.trim() ? sanitizeDocId(ownerAdminUid) : '';
  if (!cleanTenantUid) {
    onData([]);
    return () => {};
  }

  let settled = false;
  const refresh = async () => {
    try {
      const list = await listOrganizations(cleanTenantUid);
      if (!settled) onData(list);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('organizations', () => {
    void refresh();
  });
  const timer = setInterval(() => {
    void refresh();
  }, 30000);

  return () => {
    settled = true;
    unsubTopic();
    clearInterval(timer);
  };
}

export async function createOrganizationRecord(params: {
  ownerAdminUid?: string;
  name: string;
  code: string;
  stateName: string;
  districtName: string;
  description: string;
  contactPerson?: string;
  contactEmail?: string;
  contactPhone?: string;
  status: 'Active' | 'Inactive';
  createdByUid: string;
  createdByEmail: string;
}): Promise<OrganizationRecord> {
  const res = await apiRequestJson<{ organization: OrganizationRecord }>(
    API_ENDPOINTS.organizations,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to create organization.' }
  );
  notifyPortalTopic('organizations');
  return res.organization;
}

export async function updateOrganizationRecord(
  id: string,
  updates: {
    name?: string;
    code?: string;
    stateName?: string;
    districtName?: string;
    description?: string;
    contactPerson?: string;
    contactEmail?: string;
    contactPhone?: string;
    status?: 'Active' | 'Inactive';
  }
): Promise<OrganizationRecord | null> {
  const res = await apiRequestJson<{ organization: OrganizationRecord | null }>(
    API_ENDPOINTS.organizationById(id),
    {
      method: 'PUT',
      body: JSON.stringify(updates),
    },
    { jsonBody: true, errorFallback: 'Failed to update organization.' }
  );
  notifyPortalTopic('organizations');
  return res.organization ?? null;
}

export async function deleteOrganizationRecord(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.organizationById(id),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete organization.' }
  );
  notifyPortalTopic('organizations');
  return Boolean(res.deleted);
}
