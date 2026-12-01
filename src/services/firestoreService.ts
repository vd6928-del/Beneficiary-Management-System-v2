/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type DocumentData,
  type QueryConstraint,
  type WhereFilterOp,
} from 'firebase/firestore';
import {
  db,
  formatFirestoreUserMessage,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  sanitizeFirestorePayload,
  subscribeFormDocuments,
} from './firestoreForms';

export interface FirestoreQueryFilter {
  field: string;
  op: WhereFilterOp;
  value: unknown;
}

export interface FetchCollectionOptions {
  filters?: FirestoreQueryFilter[];
  orderByField?: string;
  orderDirection?: 'asc' | 'desc';
  maxResults?: number;
}

export interface StoredDocument<T extends DocumentData = DocumentData> {
  id: string;
  data: T;
}

function resolvePathSegments(collectionPath: string): [string, ...string[]] {
  const segments = collectionPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length === 0) {
    throw new Error('Invalid Firestore collection path.');
  }
  return segments as [string, ...string[]];
}

function getCollectionRef(collectionPath: string) {
  const [first, ...rest] = resolvePathSegments(collectionPath);
  return collection(db, first, ...rest);
}

function getDocRef(collectionPath: string, docId: string) {
  const [first, ...rest] = resolvePathSegments(collectionPath);
  return doc(db, first, ...rest, docId);
}

function extractSortableTimestamp(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'object' && 'toMillis' in val && typeof (val as any).toMillis === 'function') {
    try {
      return Number((val as any).toMillis()) || 0;
    } catch {
      return 0;
    }
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Fetch documents from a Firestore collection directly via the Firebase JS SDK.
 * Uses query(..., orderBy(...)) for unfiltered collections, and safely applies
 * client-side ordering when equality/in filters are present to avoid requiring
 * manual composite indexes.
 */
export async function fetchFirestoreDocuments<T extends DocumentData = DocumentData>(
  collectionPath: string,
  options: FetchCollectionOptions = {}
): Promise<StoredDocument<T>[]> {
  const {
    filters = [],
    orderByField = 'createdAt',
    orderDirection = 'desc',
    maxResults,
  } = options;

  const colRef = getCollectionRef(collectionPath);
  const constraints: QueryConstraint[] = [];

  for (const f of filters) {
    constraints.push(where(f.field, f.op, f.value));
  }

  const canUseServerOrderBy = filters.length === 0 && Boolean(orderByField);
  if (canUseServerOrderBy && orderByField) {
    constraints.push(orderBy(orderByField, orderDirection));
  }

  if (typeof maxResults === 'number' && maxResults > 0) {
    constraints.push(limit(maxResults));
  }

  try {
    const q = constraints.length > 0 ? query(colRef, ...constraints) : colRef;
    const snapshot = await getDocs(q);
    const docs = snapshot.docs.map((d) => ({
      id: d.id,
      data: d.data() as T,
    }));

    if (!canUseServerOrderBy && orderByField) {
      docs.sort((a, b) => {
        const aTime = extractSortableTimestamp(a.data[orderByField]);
        const bTime = extractSortableTimestamp(b.data[orderByField]);
        return orderDirection === 'desc' ? bTime - aTime : aTime - bTime;
      });
    }

    return docs;
  } catch (error: any) {
    // Graceful fallback if orderBy requires an index or hits legacy docs without createdAt
    if (
      canUseServerOrderBy &&
      (error?.code === 'failed-precondition' ||
        String(error?.message || '').toLowerCase().includes('requires an index'))
    ) {
      try {
        const fallbackSnap = await getDocs(
          typeof maxResults === 'number' && maxResults > 0
            ? query(colRef, limit(maxResults))
            : colRef
        );
        const docs = fallbackSnap.docs.map((d) => ({
          id: d.id,
          data: d.data() as T,
        }));
        if (orderByField) {
          docs.sort((a, b) => {
            const aTime = extractSortableTimestamp(a.data[orderByField]);
            const bTime = extractSortableTimestamp(b.data[orderByField]);
            return orderDirection === 'desc' ? bTime - aTime : aTime - bTime;
          });
        }
        return docs;
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, collectionPath);
      }
    }
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }
}

/**
 * Add a new document to a Firestore collection using addDoc() and serverTimestamp().
 */
export async function addFirestoreDocument<T extends DocumentData = DocumentData>(
  collectionPath: string,
  data: Record<string, unknown>,
  options: { includeUpdatedAt?: boolean } = {}
): Promise<StoredDocument<T>> {
  const { includeUpdatedAt = true } = options;
  const colRef = getCollectionRef(collectionPath);

  const payload: Record<string, unknown> = {
    ...sanitizeFirestorePayload(data),
    createdAt: serverTimestamp(),
    ...(includeUpdatedAt ? { updatedAt: serverTimestamp() } : {}),
  };

  try {
    const docRef = await addDoc(colRef, payload);
    const savedSnap = await getDoc(docRef);
    return {
      id: docRef.id,
      data: (savedSnap.exists() ? savedSnap.data() : payload) as T,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, collectionPath);
  }
}

/**
 * Fetch a single document by ID from a Firestore collection.
 */
export async function getFirestoreDocumentById<T extends DocumentData = DocumentData>(
  collectionPath: string,
  docId: string
): Promise<StoredDocument<T> | null> {
  const ref = getDocRef(collectionPath, docId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return { id: snap.id, data: snap.data() as T };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${collectionPath}/${docId}`);
  }
}

/**
 * Update an existing Firestore document by ID with automatic updatedAt serverTimestamp().
 */
export async function updateFirestoreDocument<T extends DocumentData = DocumentData>(
  collectionPath: string,
  docId: string,
  updates: Record<string, unknown>
): Promise<StoredDocument<T>> {
  const ref = getDocRef(collectionPath, docId);
  const payload = {
    ...sanitizeFirestorePayload(updates),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(ref, payload);
    const refreshed = await getDoc(ref);
    return {
      id: docId,
      data: (refreshed.exists() ? refreshed.data() : payload) as T,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${collectionPath}/${docId}`);
  }
}

export { subscribeFormDocuments as subscribeFirestoreDocuments };

/**
 * Delete a Firestore document by ID.
 */
export async function deleteFirestoreDocument(
  collectionPath: string,
  docId: string
): Promise<boolean> {
  const ref = getDocRef(collectionPath, docId);
  try {
    await deleteDoc(ref);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionPath}/${docId}`);
  }
}

export { db, serverTimestamp, formatFirestoreUserMessage };
