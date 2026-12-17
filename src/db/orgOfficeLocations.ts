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
import type { OrgOfficeLocationEntry } from '../types';

export async function listOrgOfficeLocations(
  ownerAdminUid: string
): Promise<OrgOfficeLocationEntry[]> {
  const cleanTenantUid = ownerAdminUid?.trim() ? sanitizeDocId(ownerAdminUid) : '';
  if (!cleanTenantUid) return [];
  const res = await apiRequestJson<{ entries: OrgOfficeLocationEntry[] }>(
    API_ENDPOINTS.orgOfficeLocations,
    { method: 'GET' },
    { errorFallback: 'Failed to load Organizations & Office locations.' }
  );
  return Array.isArray(res.entries) ? res.entries : [];
}

export function subscribeOrgOfficeLocations(
  ownerAdminUid: string,
  onData: (entries: OrgOfficeLocationEntry[]) => void,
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
      const entries = await listOrgOfficeLocations(cleanTenantUid);
      if (!settled) onData(entries);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('org_office_locations', () => {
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

export interface CreateOrgOfficeLocationInput {
  ownerAdminUid?: string;
  stateName: string;
  districtName: string;
  tehsilName?: string;
  blockName?: string;
  cityTownName?: string;
  createdByUid: string;
  createdByEmail: string;
}

export async function createOrgOfficeLocationEntry(
  params: CreateOrgOfficeLocationInput
): Promise<OrgOfficeLocationEntry> {
  const res = await apiRequestJson<{ entry: OrgOfficeLocationEntry }>(
    API_ENDPOINTS.orgOfficeLocations,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to create Organization / Office location.' }
  );
  notifyPortalTopic('org_office_locations');
  return res.entry;
}

export async function createOrgOfficeLocationEntriesBatch(
  entries: CreateOrgOfficeLocationInput[]
): Promise<OrgOfficeLocationEntry[]> {
  if (entries.length === 0) return [];
  const res = await apiRequestJson<{ entries: OrgOfficeLocationEntry[] }>(
    API_ENDPOINTS.orgOfficeLocationsBatch,
    {
      method: 'POST',
      body: JSON.stringify({ entries }),
    },
    { jsonBody: true, errorFallback: 'Failed to save Organization / Office locations.' }
  );
  notifyPortalTopic('org_office_locations');
  return Array.isArray(res.entries) ? res.entries : [];
}

export async function updateOrgOfficeLocationEntry(
  id: string,
  updates: {
    stateName?: string;
    districtName?: string;
    tehsilName?: string;
    blockName?: string;
    cityTownName?: string;
  }
): Promise<OrgOfficeLocationEntry | null> {
  const res = await apiRequestJson<{ entry: OrgOfficeLocationEntry | null }>(
    API_ENDPOINTS.orgOfficeLocationById(id),
    {
      method: 'PUT',
      body: JSON.stringify(updates),
    },
    { jsonBody: true, errorFallback: 'Failed to update Organization / Office location.' }
  );
  notifyPortalTopic('org_office_locations');
  return res.entry ?? null;
}

export async function deleteOrgOfficeLocationEntry(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.orgOfficeLocationById(id),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete Organization / Office location.' }
  );
  notifyPortalTopic('org_office_locations');
  return Boolean(res.deleted);
}
