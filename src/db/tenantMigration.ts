/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, sanitizeDocId } from './index';
import { FORM_COLLECTIONS } from '../services/firestoreForms';
import type { DbUser } from './users';

const BACKFILL_STORAGE_PREFIX = 'cra_tenant_backfill_v1_';

const CREATED_BY_COLLECTIONS: string[] = [
  'organizations',
  'projects',
  'location_directory',
  'dropdown_options',
  'custom_forms',
  ...Object.values(FORM_COLLECTIONS),
];

/**
 * One-time silent migration for existing Admin users:
 * finds any legacy documents created by this Admin prior to multi-tenant isolation
 * (missing `ownerAdminUid`) and stamps `ownerAdminUid: actor.uid` onto them so
 * existing organizations, projects, locations, and records stay visible exclusively
 * inside their own Admin workspace.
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

  async function backfillCollection(colName: string, creatorField: 'createdByUid' | 'invitedByUid') {
    try {
      const q = query(collection(db, colName), where(creatorField, '==', adminUid));
      const snap = await getDocs(q);
      const missing = snap.docs.filter((d) => {
        const data = d.data();
        return !data.ownerAdminUid || typeof data.ownerAdminUid !== 'string' || !data.ownerAdminUid.trim();
      });

      if (missing.length === 0) return;

      const CHUNK_SIZE = 400;
      for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
        const chunk = missing.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const docSnap of chunk) {
          batch.update(docSnap.ref, {
            ownerAdminUid: adminUid,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        updatedCount += chunk.length;
      }
    } catch {
      // Non-blocking: ignore any individual collection error so sign-in is never disrupted
    }
  }

  await Promise.all([
    ...CREATED_BY_COLLECTIONS.map((col) => backfillCollection(col, 'createdByUid')),
    backfillCollection('role_invitations', 'invitedByUid'),
  ]);

  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(storageKey, 'done');
    }
  } catch {
    // Ignore storage write restrictions
  }

  return updatedCount > 0;
}
