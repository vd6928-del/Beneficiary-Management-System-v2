/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeDocId, toIsoString } from './index';
import {
  addFirestoreDocument,
  deleteFirestoreDocument,
  fetchFirestoreDocuments,
  getFirestoreDocumentById,
  subscribeFirestoreDocuments,
  updateFirestoreDocument,
} from '../services/firestoreService';
import type { LocationDirectoryEntry } from '../types';

const COLLECTION_NAME = 'location_directory';

function serializeLocationEntry(
  id: string,
  row: Record<string, any>
): LocationDirectoryEntry {
  return {
    id,
    stateName: String(row.stateName || ''),
    districtName: String(row.districtName || ''),
    tehsilName: String(row.tehsilName || ''),
    blockName: String(row.blockName || ''),
    clusterName: String(row.clusterName || ''),
    gramPanchayat: String(row.gramPanchayat || ''),
    villageName: String(row.villageName || ''),
    createdByUid: String(row.createdByUid || ''),
    createdByEmail: String(row.createdByEmail || ''),
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  };
}

export async function listLocationDirectory(): Promise<LocationDirectoryEntry[]> {
  const docs = await fetchFirestoreDocuments(COLLECTION_NAME, {
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  return docs.map((d) => serializeLocationEntry(d.id, d.data));
}

export function subscribeLocationDirectory(
  onData: (entries: LocationDirectoryEntry[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  return subscribeFirestoreDocuments(
    COLLECTION_NAME,
    {
      orderByField: 'createdAt',
      orderDirection: 'desc',
    },
    (docs) => onData(docs.map((d) => serializeLocationEntry(d.id, d.data))),
    onError
  );
}

export interface CreateLocationDirectoryInput {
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
  const saved = await addFirestoreDocument(COLLECTION_NAME, {
    stateName: params.stateName.trim().slice(0, 120),
    districtName: params.districtName.trim().slice(0, 120),
    tehsilName: params.tehsilName.trim().slice(0, 120),
    blockName: params.blockName.trim().slice(0, 120),
    clusterName: params.clusterName.trim().slice(0, 120),
    gramPanchayat: params.gramPanchayat.trim().slice(0, 120),
    villageName: params.villageName.trim().slice(0, 120),
    createdByUid: sanitizeDocId(params.createdByUid),
    createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 200),
  });
  return serializeLocationEntry(saved.id, saved.data);
}

/**
 * Atomically saves multiple Location Directory rows using Firestore writeBatch
 * (chunked safely under the 500-write batch limit).
 */
export async function createLocationDirectoryEntriesBatch(
  entries: CreateLocationDirectoryInput[]
): Promise<LocationDirectoryEntry[]> {
  if (entries.length === 0) return [];
  const colRef = collection(db, COLLECTION_NAME);
  const created: LocationDirectoryEntry[] = [];
  const nowIso = new Date().toISOString();
  const CHUNK_SIZE = 450;

  try {
    for (let i = 0; i < entries.length; i += CHUNK_SIZE) {
      const slice = entries.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const item of slice) {
        const docRef = doc(colRef);
        const sanitized = {
          stateName: item.stateName.trim().slice(0, 120),
          districtName: item.districtName.trim().slice(0, 120),
          tehsilName: item.tehsilName.trim().slice(0, 120),
          blockName: item.blockName.trim().slice(0, 120),
          clusterName: item.clusterName.trim().slice(0, 120),
          gramPanchayat: item.gramPanchayat.trim().slice(0, 120),
          villageName: item.villageName.trim().slice(0, 120),
          createdByUid: sanitizeDocId(item.createdByUid),
          createdByEmail: item.createdByEmail.trim().toLowerCase().slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(docRef, sanitized);
        created.push({
          id: docRef.id,
          stateName: sanitized.stateName,
          districtName: sanitized.districtName,
          tehsilName: sanitized.tehsilName,
          blockName: sanitized.blockName,
          clusterName: sanitized.clusterName,
          gramPanchayat: sanitized.gramPanchayat,
          villageName: sanitized.villageName,
          createdByUid: sanitized.createdByUid,
          createdByEmail: sanitized.createdByEmail,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
      await batch.commit();
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, COLLECTION_NAME);
    throw error;
  }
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
  const existing = await getFirestoreDocumentById(COLLECTION_NAME, id);
  if (!existing) return null;
  const current = serializeLocationEntry(existing.id, existing.data);

  const refreshed = await updateFirestoreDocument(COLLECTION_NAME, id, {
    stateName:
      updates.stateName !== undefined
        ? updates.stateName.trim().slice(0, 120)
        : current.stateName,
    districtName:
      updates.districtName !== undefined
        ? updates.districtName.trim().slice(0, 120)
        : current.districtName,
    tehsilName:
      updates.tehsilName !== undefined
        ? updates.tehsilName.trim().slice(0, 120)
        : current.tehsilName,
    blockName:
      updates.blockName !== undefined
        ? updates.blockName.trim().slice(0, 120)
        : current.blockName,
    clusterName:
      updates.clusterName !== undefined
        ? updates.clusterName.trim().slice(0, 120)
        : current.clusterName,
    gramPanchayat:
      updates.gramPanchayat !== undefined
        ? updates.gramPanchayat.trim().slice(0, 120)
        : current.gramPanchayat,
    villageName:
      updates.villageName !== undefined
        ? updates.villageName.trim().slice(0, 120)
        : current.villageName,
  });
  return serializeLocationEntry(refreshed.id, refreshed.data);
}

export async function deleteLocationDirectoryEntry(id: string): Promise<boolean> {
  return deleteFirestoreDocument(COLLECTION_NAME, id);
}
