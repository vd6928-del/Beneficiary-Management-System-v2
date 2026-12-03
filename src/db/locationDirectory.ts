/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Unsubscribe } from 'firebase/firestore';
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

export async function createLocationDirectoryEntry(params: {
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  villageName: string;
  createdByUid: string;
  createdByEmail: string;
}): Promise<LocationDirectoryEntry> {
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
