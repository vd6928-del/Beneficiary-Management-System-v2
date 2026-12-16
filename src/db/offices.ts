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
import type { OfficeLevelType, OrganizationOfficeRecord } from '../types';

export async function listOffices(
  ownerAdminUid: string
): Promise<OrganizationOfficeRecord[]> {
  const cleanTenantUid = ownerAdminUid?.trim() ? sanitizeDocId(ownerAdminUid) : '';
  if (!cleanTenantUid) return [];
  const res = await apiRequestJson<{ offices: OrganizationOfficeRecord[] }>(
    API_ENDPOINTS.offices,
    { method: 'GET' },
    { errorFallback: 'Failed to load offices.' }
  );
  return Array.isArray(res.offices) ? res.offices : [];
}

export function subscribeOffices(
  ownerAdminUid: string,
  onData: (offices: OrganizationOfficeRecord[]) => void,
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
      const list = await listOffices(cleanTenantUid);
      if (!settled) onData(list);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('offices', () => {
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

export async function createOfficeRecord(params: {
  organizationId: string;
  organizationName: string;
  projectId: string;
  projectName: string;
  officeLevelType: OfficeLevelType;
  officeCode: string;
  officeName: string;
  stateName: string;
  districtName: string;
  tehsilName?: string;
  blockName?: string;
  address: string;
  inchargeName?: string;
  inchargePhone?: string;
  status: 'Active' | 'Inactive';
}): Promise<OrganizationOfficeRecord> {
  const res = await apiRequestJson<{ office: OrganizationOfficeRecord }>(
    API_ENDPOINTS.offices,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to create office.' }
  );
  notifyPortalTopic('offices');
  return res.office;
}

export async function updateOfficeRecord(
  id: string,
  updates: Partial<{
    organizationId: string;
    organizationName: string;
    projectId: string;
    projectName: string;
    officeLevelType: OfficeLevelType;
    officeCode: string;
    officeName: string;
    stateName: string;
    districtName: string;
    tehsilName: string;
    blockName: string;
    address: string;
    inchargeName: string;
    inchargePhone: string;
    status: 'Active' | 'Inactive';
  }>
): Promise<OrganizationOfficeRecord | null> {
  const res = await apiRequestJson<{ office: OrganizationOfficeRecord | null }>(
    API_ENDPOINTS.officeById(id),
    {
      method: 'PUT',
      body: JSON.stringify(updates),
    },
    { jsonBody: true, errorFallback: 'Failed to update office.' }
  );
  notifyPortalTopic('offices');
  return res.office ?? null;
}

export async function deleteOfficeRecord(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.officeById(id),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete office.' }
  );
  notifyPortalTopic('offices');
  return Boolean(res.deleted);
}
