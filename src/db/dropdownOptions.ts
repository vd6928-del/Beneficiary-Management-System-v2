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
import type { SecurityRole } from '../lib/roles';
import type { DropdownOptionRecord } from '../types';

export async function listDropdownOptions(
  ownerAdminUid: string
): Promise<DropdownOptionRecord[]> {
  const cleanTenantUid = ownerAdminUid?.trim() ? sanitizeDocId(ownerAdminUid) : '';
  if (!cleanTenantUid) return [];
  const res = await apiRequestJson<{ options: DropdownOptionRecord[] }>(
    API_ENDPOINTS.dropdownOptions,
    { method: 'GET' },
    { errorFallback: 'Failed to load dropdown options.' }
  );
  return Array.isArray(res.options) ? res.options : [];
}

export function subscribeDropdownOptions(
  ownerAdminUid: string,
  onData: (options: DropdownOptionRecord[]) => void,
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
      const list = await listDropdownOptions(cleanTenantUid);
      if (!settled) onData(list);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('dropdown_options', () => {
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

export async function addDropdownOptionRecord(params: {
  ownerAdminUid?: string;
  fieldKey: string;
  value: string;
  createdByUid: string;
  createdByEmail: string;
  createdByRole: SecurityRole;
}): Promise<DropdownOptionRecord> {
  const res = await apiRequestJson<{ option: DropdownOptionRecord }>(
    API_ENDPOINTS.dropdownOptions,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to save dropdown option.' }
  );
  notifyPortalTopic('dropdown_options');
  return res.option;
}

export async function deleteDropdownOptionRecord(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.dropdownOptionById(id),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete dropdown option.' }
  );
  notifyPortalTopic('dropdown_options');
  return Boolean(res.deleted);
}
