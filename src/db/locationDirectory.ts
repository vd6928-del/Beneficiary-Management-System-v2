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
import type { LocationDirectoryEntry } from '../types';

export async function listLocationDirectory(
  ownerAdminUid: string
): Promise<LocationDirectoryEntry[]> {
  const cleanTenantUid = ownerAdminUid?.trim() ? sanitizeDocId(ownerAdminUid) : '';
  if (!cleanTenantUid) return [];
  const res = await apiRequestJson<{ entries: LocationDirectoryEntry[] }>(
    API_ENDPOINTS.locationDirectory,
    { method: 'GET' },
    { errorFallback: 'Failed to load location directory.' }
  );
  return Array.isArray(res.entries) ? res.entries : [];
}

export function subscribeLocationDirectory(
  ownerAdminUid: string,
  onData: (entries: LocationDirectoryEntry[]) => void,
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
      const entries = await listLocationDirectory(cleanTenantUid);
      if (!settled) onData(entries);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('location_directory', () => {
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

export interface CreateLocationDirectoryInput {
  ownerAdminUid?: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  villageName: string;
  createdByUid: string;
  createdByEmail: string;
}

export async function createLocationDirectoryEntry(
  params: CreateLocationDirectoryInput
): Promise<LocationDirectoryEntry> {
  const res = await apiRequestJson<{ entry: LocationDirectoryEntry }>(
    API_ENDPOINTS.locationDirectory,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to create location directory entry.' }
  );
  notifyPortalTopic('location_directory');
  return res.entry;
}

export async function createLocationDirectoryEntriesBatch(
  entries: CreateLocationDirectoryInput[]
): Promise<LocationDirectoryEntry[]> {
  if (entries.length === 0) return [];
  const res = await apiRequestJson<{ entries: LocationDirectoryEntry[] }>(
    API_ENDPOINTS.locationDirectoryBatch,
    {
      method: 'POST',
      body: JSON.stringify({ entries }),
    },
    { jsonBody: true, errorFallback: 'Failed to import location directory entries.' }
  );
  notifyPortalTopic('location_directory');
  return Array.isArray(res.entries) ? res.entries : [];
}

export async function updateLocationDirectoryEntry(
  id: string,
  updates: {
    stateName?: string;
    districtName?: string;
    tehsilName?: string;
    blockName?: string;
    clusterName?: string;
    gramPanchayat?: string;
    villageName?: string;
  }
): Promise<LocationDirectoryEntry | null> {
  const res = await apiRequestJson<{ entry: LocationDirectoryEntry | null }>(
    API_ENDPOINTS.locationDirectoryById(id),
    {
      method: 'PUT',
      body: JSON.stringify(updates),
    },
    { jsonBody: true, errorFallback: 'Failed to update location directory entry.' }
  );
  notifyPortalTopic('location_directory');
  return res.entry ?? null;
}

export async function deleteLocationDirectoryEntry(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.locationDirectoryById(id),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete location directory entry.' }
  );
  notifyPortalTopic('location_directory');
  return Boolean(res.deleted);
}
