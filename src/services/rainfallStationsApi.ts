/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_ENDPOINTS } from '../config/api';
import { apiRequestJson } from './apiClient';
import type { RainfallStationSetupRecord } from '../types';

export interface SaveRainfallStationSetupPayload {
  organizationId: string;
  organizationName: string;
  projectId: string;
  projectName: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  village: string;
  villageCode: string;
  stationId: string;
  gaugeType: 'Manual / Ordinary' | 'Automatic (AWS)';
  gpsCoordinates: string;
  observerName: string;
  observerMobile: string;
  standardObservationTime?: string;
}

export async function fetchRainfallStationSetups(): Promise<RainfallStationSetupRecord[]> {
  const res = await apiRequestJson<{ records: RainfallStationSetupRecord[] }>(
    API_ENDPOINTS.rainfallStationSetups,
    { method: 'GET' },
    { errorFallback: 'Unable to load saved rain gauge station setups.' }
  );
  return Array.isArray(res.records) ? res.records : [];
}

export async function saveRainfallStationSetup(
  payload: SaveRainfallStationSetupPayload
): Promise<{ record: RainfallStationSetupRecord; updated: boolean }> {
  return apiRequestJson<{ record: RainfallStationSetupRecord; updated: boolean }>(
    API_ENDPOINTS.rainfallStationSetups,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { jsonBody: true, errorFallback: 'Unable to save rain gauge station setup.' }
  );
}

export async function updateRainfallStationSetup(
  id: string,
  payload: SaveRainfallStationSetupPayload
): Promise<RainfallStationSetupRecord> {
  const res = await apiRequestJson<{ record: RainfallStationSetupRecord }>(
    API_ENDPOINTS.rainfallStationSetupById(id),
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    { jsonBody: true, errorFallback: 'Unable to update rain gauge station setup.' }
  );
  return res.record;
}

export async function deleteRainfallStationSetup(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.rainfallStationSetupById(id),
    { method: 'DELETE' },
    { errorFallback: 'Unable to delete rain gauge station setup.' }
  );
  return Boolean(res.deleted);
}
