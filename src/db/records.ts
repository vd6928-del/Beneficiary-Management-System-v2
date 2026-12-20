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
import { validateBeneficiaryCombinationUniqueId } from '../lib/beneficiaryId';
import type { ModuleKey } from '../types';
import type { DbUser } from './users';

const ALL_MODULES: ModuleKey[] = [
  'beneficiaries',
  'landRecords',
  'activities',
  'trainings',
  'nutritionLogs',
  'convergences',
  'sprinklers',
  'cropDemoRecords',
  'waterBudgets',
  'netPlans',
  'rainfallLogs',
  'dugwellLogs',
  'waterStorageStructures',
  'swcWorks',
  'cropCuttingLogs',
  'financeGrants',
  'financeBudgets',
  'financeExpenses',
  'financeMasters',
  'financeBeneficiaryAccounts',
  'financeVendorAccounts',
  'costCategories',
  'costCentres',
  'financeWorkOrders',
  'financePurchaseOrders',
  'inventoryGodowns',
  'inventoryItems',
  'inventoryStockEntries',
  'inventoryTransfers',
  'inventoryAllocations',
  'kharifCropSurveys',
  'rabiCropSurveys',
  'zaidCropSurveys',
];

export function isValidModuleKey(value: string): value is ModuleKey {
  return ALL_MODULES.includes(value as ModuleKey);
}

export async function fetchModuleRecords(module: ModuleKey, _user?: DbUser) {
  const res = await apiRequestJson<{ records: any[] }>(
    API_ENDPOINTS.recordsByModule(module),
    { method: 'GET' },
    { errorFallback: `Unable to load ${module} records from Cloud SQL.` }
  );
  return Array.isArray(res.records) ? res.records : [];
}

export async function getAllModuleDataForUser(
  _user: DbUser,
  options: { excludeModules?: ModuleKey[] } = {}
) {
  const exclude = (options.excludeModules || []).filter(isValidModuleKey);
  const qs = exclude.length > 0 ? `?exclude=${encodeURIComponent(exclude.join(','))}` : '';
  return apiRequestJson<Record<ModuleKey, any[]> & { _errors?: Partial<Record<ModuleKey, unknown>> }>(
    `${API_ENDPOINTS.records}${qs}`,
    { method: 'GET' },
    { errorFallback: 'Unable to load portal records from Cloud SQL.' }
  );
}

export function subscribeModuleRecords(
  module: ModuleKey,
  user: DbUser,
  onData: (records: any[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  let settled = false;
  const refresh = async () => {
    try {
      const rows = await fetchModuleRecords(module, user);
      if (!settled) onData(rows);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('records', () => {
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

/**
 * Syncs all domain form modules (Forms 1–13) via the Cloud Run PostgreSQL API
 * using a single batched initial request and reactive local pub/sub + periodic refresh.
 */
export function subscribeAllModuleDataForUser(
  user: DbUser,
  onModuleUpdate: (module: ModuleKey, records: any[]) => void,
  options: {
    excludeModules?: ModuleKey[];
    onInitialSyncComplete?: () => void;
    onError?: (module: ModuleKey, error: unknown) => void;
  } = {}
): Unsubscribe {
  const excluded = new Set<ModuleKey>(options.excludeModules || []);
  const targetModules = ALL_MODULES.filter((mod) => !excluded.has(mod));

  if (targetModules.length === 0) {
    queueMicrotask(() => options.onInitialSyncComplete?.());
    return () => undefined;
  }

  let settled = false;
  let initialNotified = false;
  let inFlight = false;
  let consecutiveBgFailures = 0;

  const markInitialComplete = () => {
    if (!initialNotified && !settled) {
      initialNotified = true;
      options.onInitialSyncComplete?.();
    }
  };

  const refresh = async (source: 'initial' | 'topic' | 'interval' | 'resume') => {
    if (settled || inFlight) return;
    if (
      source === 'interval' &&
      ((typeof document !== 'undefined' && document.visibilityState === 'hidden') ||
        (typeof navigator !== 'undefined' && navigator.onLine === false))
    ) {
      return;
    }

    inFlight = true;
    try {
      const payload = await getAllModuleDataForUser(user, {
        excludeModules: options.excludeModules,
      });
      if (settled) return;

      consecutiveBgFailures = 0;
      for (const mod of targetModules) {
        const modErr = payload._errors?.[mod];
        if (modErr) {
          options.onError?.(
            mod,
            modErr instanceof Error ? modErr : new Error(String(modErr))
          );
        } else {
          onModuleUpdate(mod, Array.isArray(payload[mod]) ? payload[mod] : []);
        }
      }
      markInitialComplete();
    } catch (err) {
      if (settled) return;
      consecutiveBgFailures += 1;
      const shouldReport =
        !initialNotified || source === 'topic' || consecutiveBgFailures >= 2;
      if (shouldReport) {
        for (const mod of targetModules) {
          options.onError?.(mod, err);
        }
      }
      markInitialComplete();
    } finally {
      inFlight = false;
    }
  };

  void refresh('initial');
  const unsubTopic = subscribePortalTopic('records', () => {
    void refresh('topic');
  });
  const timer = setInterval(() => {
    void refresh('interval');
  }, 30000);

  const onOnlineOrVisible = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (consecutiveBgFailures > 0) {
      void refresh('resume');
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnlineOrVisible);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onOnlineOrVisible);
  }

  return () => {
    settled = true;
    unsubTopic();
    clearInterval(timer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnlineOrVisible);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onOnlineOrVisible);
    }
  };
}

export async function createModuleRecord(
  module: ModuleKey,
  body: Record<string, unknown>,
  _actor?: DbUser
) {
  const isOfficeScopedOrder =
    (module === 'financeWorkOrders' || module === 'financePurchaseOrders') &&
    body.locationScopeType === 'Office Level';
  const isVillageOptionalModule =
    module === 'financeGrants' ||
    module === 'financeBudgets' ||
    module === 'financeExpenses' ||
    module === 'financeMasters' ||
    module === 'financeBeneficiaryAccounts' ||
    module === 'financeVendorAccounts' ||
    module === 'costCategories' ||
    module === 'costCentres' ||
    module === 'inventoryGodowns' ||
    module === 'inventoryItems' ||
    module === 'inventoryStockEntries' ||
    module === 'inventoryTransfers' ||
    module === 'inventoryAllocations' ||
    isOfficeScopedOrder;
  const village = typeof body.village === 'string' ? body.village.trim() : '';
  if (!isVillageOptionalModule && !village) {
    throw new Error('A valid village must be selected.');
  }

  if (module === 'beneficiaries') {
    const comboErr = validateBeneficiaryCombinationUniqueId(
      String(body.uniqueId || ''),
      {
        stateName: typeof body.stateName === 'string' ? body.stateName : '',
        districtName: typeof body.districtName === 'string' ? body.districtName : '',
        blockName: typeof body.blockName === 'string' ? body.blockName : '',
        villageName: village,
      }
    );
    if (comboErr) {
      throw new Error(comboErr);
    }
  }

  const res = await apiRequestJson<{ record: any }>(
    API_ENDPOINTS.recordsByModule(module),
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    { jsonBody: true, errorFallback: 'Could not save record to Cloud SQL.' }
  );
  notifyPortalTopic('records');
  return res.record;
}

export async function updateModuleRecord(
  module: ModuleKey,
  id: string,
  body: Record<string, unknown>,
  _actor?: DbUser
) {
  const res = await apiRequestJson<{ record: any }>(
    API_ENDPOINTS.recordById(module, id),
    {
      method: 'PUT',
      body: JSON.stringify(body),
    },
    { jsonBody: true, errorFallback: 'Could not update record in Cloud SQL.' }
  );
  notifyPortalTopic('records');
  return res.record;
}

export async function deleteModuleRecord(
  module: ModuleKey,
  id: string,
  _actor?: DbUser
): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.recordById(module, id),
    { method: 'DELETE' },
    { errorFallback: 'Could not delete record from Cloud SQL.' }
  );
  notifyPortalTopic('records');
  return Boolean(res.deleted);
}

export async function seedAllModuleData(
  seedData: Partial<Record<ModuleKey, any[]>>,
  _actor: DbUser,
  options: { excludeModules?: ModuleKey[] } = {}
) {
  const res = await apiRequestJson<{ inserted?: number }>(
    API_ENDPOINTS.seed,
    {
      method: 'POST',
      body: JSON.stringify({
        seedData,
        excludeModules: options.excludeModules || [],
      }),
    },
    { jsonBody: true, errorFallback: 'Failed to populate demo data.' }
  );
  notifyPortalTopic('records');
  return res;
}

export interface ReceivePoGrnLineInput {
  id: string;
  itemId: string;
  receiveQty: number;
  assetTagSerialNo?: string;
}

export interface ReceivePoGrnPayload {
  grnDate: string;
  challanInvoiceNo?: string;
  remarks?: string;
  items: ReceivePoGrnLineInput[];
}

export async function receivePurchaseOrderGrn(
  poId: string,
  payload: ReceivePoGrnPayload
): Promise<{
  record: any;
  stockEntries: any[];
}> {
  const res = await apiRequestJson<{ record: any; stockEntries: any[] }>(
    API_ENDPOINTS.financePoReceiveGrn(poId),
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { jsonBody: true, errorFallback: 'Could not receive stock into godown.' }
  );
  notifyPortalTopic('records');
  return res;
}

