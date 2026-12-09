/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_ENDPOINTS } from '../config/api';
import { apiRequestJson } from '../services/apiClient';
import { sanitizeDocId } from './index';
import type { DbUser } from './users';

const BACKFILL_STORAGE_PREFIX = 'cra_tenant_backfill_v1_';

/**
 * One-time silent migration for existing Admin users:
 * stamps `owner_uid` onto any legacy rows created by this Admin in Cloud SQL.
 */
export async function backfillLegacyTenantOwnership(actor: DbUser): Promise<boolean> {
  if (!actor || !actor.uid) return false;
  if (actor.role !== 'admin' || actor.activeAccountMode === 'assigned_role') {
    return false;
  }

  const adminUid = sanitizeDocId(actor.uid);
  const storageKey = `${BACKFILL_STORAGE_PREFIX}${adminUid}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(storageKey) === 'done') {
      return false;
    }
  } catch {
    // Ignore storage read restrictions
  }

  let updatedCount = 0;
  try {
    const res = await apiRequestJson<{ updated: number }>(
      API_ENDPOINTS.authBackfillLegacy,
      { method: 'POST', body: JSON.stringify({}) },
      { jsonBody: true }
    );
    updatedCount = Number(res.updated || 0);
  } catch {
    // Non-blocking: ignore errors so sign-in is never disrupted
  }

  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(storageKey, 'done');
    }
  } catch {
    // Ignore storage write restrictions
  }

  return updatedCount > 0;
}
