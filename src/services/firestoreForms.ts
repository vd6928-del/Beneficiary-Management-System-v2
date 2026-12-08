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
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type DocumentData,
  type QueryConstraint,
  type Unsubscribe,
  type WhereFilterOp,
} from 'firebase/firestore';
import {
  db,
  formatFirestoreUserMessage,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { sanitizeDocId } from '../db/index';
import type { ModuleKey, SecurityRole } from '../types';

export const DEFAULT_STATE_NAME = 'Madhya Pradesh';
export const DEFAULT_DISTRICT_NAME = 'Mandla';

export const FORM_COLLECTIONS: Record<ModuleKey, string> = {
  beneficiaries: 'beneficiaries',
  activities: 'cra_activities',
  trainings: 'trainings_meetings',
  nutritionLogs: 'health_nutrition',
  convergences: 'convergences',
  sprinklers: 'sprinklers',
  ffsLogs: 'ffs_logs',
  vdcMeetings: 'vdc_meetings',
  cropDemoRecords: 'crop_demo_records',
  waterBudgets: 'water_budgets',
  netPlans: 'net_plans',
  rainfallLogs: 'rainfall_logs',
  dugwellLogs: 'dugwell_logs',
  cropCuttingLogs: 'crop_cutting_logs',
};

export interface AuditGeoActor {
  uid: string;
  email: string;
  role: SecurityRole;
  ownerAdminUid?: string | null;
  organizationId?: string | null;
  organizationName?: string | null;
  assignedOrganizationIds?: string[] | null;
  stateName?: string | null;
  districtName?: string | null;
  assignedVillages?: string[] | null;
}

export interface RecordAuditGeoPayload {
  ownerAdminUid: string;
  createdByUid: string;
  createdByEmail: string;
  role: SecurityRole;
  organizationId?: string;
  organizationName?: string;
  projectId?: string;
  projectName?: string;
  stateName: string;
  districtName: string;
  tehsilName?: string;
  blockName: string;
  clusterName?: string;
  villageName: string;
  month?: string;
  entryDate?: string;
  assignedVillages: string[];
}

export interface FormQueryFilter {
  field: string;
  op: WhereFilterOp;
  value: unknown;
}

export interface FetchFormOptions {
  filters?: FormQueryFilter[];
  orderByField?: string;
  orderDirection?: 'asc' | 'desc';
  maxResults?: number;
}

export interface FirestoreFormRecord<T extends DocumentData = DocumentData> {
  id: string;
  data: T;
}

function cleanString(value: unknown, fallback = '', maxLen = 120): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim().slice(0, maxLen);
  }
  return fallback.slice(0, maxLen);
}

function resolveSegments(collectionPath: string): [string, ...string[]] {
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
  const [first, ...rest] = resolveSegments(collectionPath);
  return collection(db, first, ...rest);
}

function getDocRef(collectionPath: string, docId: string) {
  const [first, ...rest] = resolveSegments(collectionPath);
  return doc(db, first, ...rest, docId);
}

function toSortableMillis(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    try {
      return Number((val as { toMillis: () => number }).toMillis()) || 0;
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

function resolveActorOrgIds(actor: AuditGeoActor): string[] {
  if (actor.role === 'admin') return [];
  const out: string[] = [];
  if (Array.isArray(actor.assignedOrganizationIds)) {
    for (const raw of actor.assignedOrganizationIds) {
      const cleaned = cleanString(raw, '', 128);
      if (cleaned && !out.includes(cleaned)) out.push(cleaned);
    }
  }
  const primary = cleanString(actor.organizationId, '', 128);
  if (primary && !out.includes(primary)) out.unshift(primary);
  return out.slice(0, 30);
}

function resolveEffectiveOrgForPayload(
  actor: AuditGeoActor,
  body: Record<string, unknown>
): { organizationId: string; organizationName: string } {
  const actorOrgIds = resolveActorOrgIds(actor);
  const bodyOrgId = cleanString(body.organizationId, '', 128);
  const bodyOrgName = cleanString(body.organizationName, '', 200);
  const primaryOrgId = cleanString(actor.organizationId, '', 128);
  const primaryOrgName = cleanString(actor.organizationName, '', 200);

  if (actor.role !== 'admin' && actorOrgIds.length === 1) {
    return {
      organizationId: actorOrgIds[0],
      organizationName: primaryOrgName || bodyOrgName,
    };
  }
  if (actor.role !== 'admin' && actorOrgIds.length > 1) {
    if (bodyOrgId && actorOrgIds.includes(bodyOrgId)) {
      return {
        organizationId: bodyOrgId,
        organizationName:
          bodyOrgName || (bodyOrgId === primaryOrgId ? primaryOrgName : ''),
      };
    }
    return {
      organizationId: actorOrgIds[0],
      organizationName:
        actorOrgIds[0] === primaryOrgId ? primaryOrgName || bodyOrgName : bodyOrgName,
    };
  }
  return {
    organizationId: bodyOrgId || primaryOrgId,
    organizationName: bodyOrgName || primaryOrgName,
  };
}

/**
 * Builds consistent audit and geographic metadata attached to every new record
 * saved through Firestore forms.
 */
export function buildAuditGeoMetadata(
  actor: AuditGeoActor,
  body: Record<string, unknown> = {}
): RecordAuditGeoPayload {
  const stateName = cleanString(
    body.stateName ?? actor.stateName,
    DEFAULT_STATE_NAME,
    120
  );
  const districtName = cleanString(
    body.districtName ?? body.dist ?? actor.districtName,
    DEFAULT_DISTRICT_NAME,
    120
  );
  const tehsilName = cleanString(body.tehsilName ?? body.tehsil, '', 120);
  const blockName = cleanString(body.blockName ?? body.block, '', 120);
  const clusterName = cleanString(body.clusterName ?? body.cluster, '', 120);
  const villageName = cleanString(body.villageName ?? body.village, '', 120);
  const { organizationId, organizationName } = resolveEffectiveOrgForPayload(actor, body);
  const projectId = cleanString(body.projectId, '', 128);
  const projectName = cleanString(body.projectName ?? body.nameOfProject, '', 200);
  const month = cleanString(body.month, '', 40);
  const entryDate = cleanString(body.entryDate, '', 40);

  const assignedVillages = Array.isArray(actor.assignedVillages)
    ? actor.assignedVillages
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim().slice(0, 120))
        .slice(0, 20)
    : [];

  const ownerAdminUid = sanitizeDocId(
    typeof actor.ownerAdminUid === 'string' && actor.ownerAdminUid.trim()
      ? actor.ownerAdminUid.trim()
      : actor.uid
  );

  return {
    ownerAdminUid,
    createdByUid: sanitizeDocId(actor.uid),
    createdByEmail: actor.email.trim().toLowerCase().slice(0, 200),
    role: actor.role,
    ...(organizationId ? { organizationId } : {}),
    ...(organizationName ? { organizationName } : {}),
    ...(projectId ? { projectId } : {}),
    ...(projectName ? { projectName } : {}),
    stateName,
    districtName,
    ...(tehsilName ? { tehsilName } : {}),
    blockName,
    ...(clusterName ? { clusterName } : {}),
    villageName,
    ...(month ? { month } : {}),
    ...(entryDate ? { entryDate } : {}),
    assignedVillages,
  };
}

/**
 * Builds updatable geographic metadata for record edits while preserving
 * immutable creator/role audit fields.
 */
export function buildGeoUpdateMetadata(
  actor: AuditGeoActor,
  body: Record<string, unknown> = {}
): Record<string, string> {
  const tehsilName = cleanString(body.tehsilName ?? body.tehsil, '', 120);
  const clusterName = cleanString(body.clusterName ?? body.cluster, '', 120);
  const { organizationId, organizationName } = resolveEffectiveOrgForPayload(actor, body);
  const projectId = cleanString(body.projectId, '', 128);
  const projectName = cleanString(body.projectName ?? body.nameOfProject, '', 200);
  const month = cleanString(body.month, '', 40);
  const entryDate = cleanString(body.entryDate, '', 40);

  return {
    ...(organizationId ? { organizationId } : {}),
    ...(organizationName ? { organizationName } : {}),
    ...(projectId ? { projectId } : {}),
    ...(projectName ? { projectName } : {}),
    stateName: cleanString(
      body.stateName ?? actor.stateName,
      DEFAULT_STATE_NAME,
      120
    ),
    districtName: cleanString(
      body.districtName ?? body.dist ?? actor.districtName,
      DEFAULT_DISTRICT_NAME,
      120
    ),
    ...(tehsilName ? { tehsilName } : {}),
    blockName: cleanString(body.blockName ?? body.block, '', 120),
    ...(clusterName ? { clusterName } : {}),
    villageName: cleanString(body.villageName ?? body.village, '', 120),
    ...(month ? { month } : {}),
    ...(entryDate ? { entryDate } : {}),
  };
}

function isFirestoreSpecialObject(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (value instanceof Date) return true;
  if ('toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return true;
  }
  if ('_methodName' in value) {
    // Firestore FieldValue sentinel (e.g., serverTimestamp())
    return true;
  }
  const proto = Object.getPrototypeOf(value);
  return proto !== null && proto !== Object.prototype;
}

/**
 * Recursively sanitizes any payload before writing to Cloud Firestore so that
 * `undefined` values (top-level or nested inside objects/arrays) are converted
 * to `null`, preventing Firestore SDK rejection errors while preserving
 * `serverTimestamp()`, `Timestamp`, and `Date` instances.
 */
export function sanitizeFirestoreValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'object') return value;
  if (isFirestoreSpecialObject(value)) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeFirestoreValue(item));
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = sanitizeFirestoreValue(val);
  }
  return out;
}

export function sanitizeFirestorePayload(
  payload: object
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(payload as Record<string, unknown>)) {
    out[key] = sanitizeFirestoreValue(val);
  }
  return out;
}

/**
 * Creates a document in Firestore via addDoc() — collections and documents are
 * created automatically on first submission without manual Firestore Console setup.
 */
export async function createFormDocument<T extends DocumentData = DocumentData>(
  collectionPath: string,
  data: Record<string, unknown>,
  actor?: AuditGeoActor,
  options: {
    rawBody?: Record<string, unknown>;
    includeAuditGeo?: boolean;
    includeUpdatedAt?: boolean;
  } = {}
): Promise<FirestoreFormRecord<T>> {
  const {
    rawBody,
    includeAuditGeo = true,
    includeUpdatedAt = true,
  } = options;

  const colRef = getCollectionRef(collectionPath);
  const auditGeo =
    actor && includeAuditGeo
      ? buildAuditGeoMetadata(actor, rawBody ?? data)
      : {};

  const payload: Record<string, unknown> = {
    ...sanitizeFirestorePayload(data),
    ...sanitizeFirestorePayload(auditGeo),
    createdAt: serverTimestamp(),
    ...(includeUpdatedAt ? { updatedAt: serverTimestamp() } : {}),
  };

  try {
    const docRef = await addDoc(colRef, payload);
    try {
      const savedSnap = await getDoc(docRef);
      return {
        id: docRef.id,
        data: (savedSnap.exists() ? savedSnap.data() : payload) as T,
      };
    } catch {
      return {
        id: docRef.id,
        data: payload as unknown as T,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, collectionPath);
  }
}

/**
 * Fetches documents from a Firestore collection directly via getDocs + query.
 * Uses server-side orderBy('createdAt', 'desc') when unfiltered, and applies
 * safe client-side timestamp sorting when combined with where() filters to
 * avoid composite-index runtime failures.
 */
export async function fetchFormDocuments<T extends DocumentData = DocumentData>(
  collectionPath: string,
  options: FetchFormOptions = {}
): Promise<FirestoreFormRecord<T>[]> {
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

  const useServerOrder = filters.length === 0 && Boolean(orderByField);
  if (useServerOrder && orderByField) {
    constraints.push(orderBy(orderByField, orderDirection));
  }

  if (typeof maxResults === 'number' && maxResults > 0) {
    constraints.push(limit(maxResults));
  }

  try {
    const q = constraints.length > 0 ? query(colRef, ...constraints) : colRef;
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => ({
      id: d.id,
      data: d.data() as T,
    }));

    if (!useServerOrder && orderByField) {
      rows.sort((a, b) => {
        const aTime = toSortableMillis(a.data[orderByField]);
        const bTime = toSortableMillis(b.data[orderByField]);
        return orderDirection === 'desc' ? bTime - aTime : aTime - bTime;
      });
    }

    return rows;
  } catch (error: any) {
    if (
      useServerOrder &&
      (error?.code === 'failed-precondition' ||
        String(error?.message || '').toLowerCase().includes('requires an index'))
    ) {
      try {
        const fallbackSnap = await getDocs(
          typeof maxResults === 'number' && maxResults > 0
            ? query(colRef, limit(maxResults))
            : colRef
        );
        const rows = fallbackSnap.docs.map((d) => ({
          id: d.id,
          data: d.data() as T,
        }));
        if (orderByField) {
          rows.sort((a, b) => {
            const aTime = toSortableMillis(a.data[orderByField]);
            const bTime = toSortableMillis(b.data[orderByField]);
            return orderDirection === 'desc' ? bTime - aTime : aTime - bTime;
          });
        }
        return rows;
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, collectionPath);
      }
    }
    handleFirestoreError(error, OperationType.LIST, collectionPath);
  }
}

/**
 * Fetches a single Firestore document by ID.
 */
export async function getFormDocumentById<T extends DocumentData = DocumentData>(
  collectionPath: string,
  docId: string
): Promise<FirestoreFormRecord<T> | null> {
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
 * Updates a Firestore document by ID and refreshes updatedAt via serverTimestamp().
 */
export async function updateFormDocument<T extends DocumentData = DocumentData>(
  collectionPath: string,
  docId: string,
  updates: Record<string, unknown>
): Promise<FirestoreFormRecord<T>> {
  const ref = getDocRef(collectionPath, docId);
  const payload = {
    ...sanitizeFirestorePayload(updates),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(ref, payload);
    try {
      const refreshed = await getDoc(ref);
      return {
        id: docId,
        data: (refreshed.exists() ? refreshed.data() : payload) as T,
      };
    } catch {
      return {
        id: docId,
        data: payload as unknown as T,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${collectionPath}/${docId}`);
  }
}

/**
 * Deletes a Firestore document by ID.
 */
export async function deleteFormDocument(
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

/**
 * Subscribes to live Firestore updates for a form collection via onSnapshot().
 * Automatically falls back to an unordered listener with client-side timestamp
 * sorting if an index is missing.
 */
export function subscribeFormDocuments<T extends DocumentData = DocumentData>(
  collectionPath: string,
  options: FetchFormOptions,
  onData: (records: FirestoreFormRecord<T>[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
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

  const useServerOrder = filters.length === 0 && Boolean(orderByField);
  if (useServerOrder && orderByField) {
    constraints.push(orderBy(orderByField, orderDirection));
  }

  if (typeof maxResults === 'number' && maxResults > 0) {
    constraints.push(limit(maxResults));
  }

  let activeUnsub: Unsubscribe | null = null;
  let disposed = false;

  const attachListener = (q: ReturnType<typeof query> | typeof colRef, sortClientSide: boolean) => {
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (disposed) return;
        const rows = snap.docs.map((d) => ({
          id: d.id,
          data: d.data({ serverTimestamps: 'estimate' }) as T,
        }));
        if (sortClientSide && orderByField) {
          rows.sort((a, b) => {
            const aTime = toSortableMillis(a.data[orderByField]);
            const bTime = toSortableMillis(b.data[orderByField]);
            return orderDirection === 'desc' ? bTime - aTime : aTime - bTime;
          });
        }
        onData(rows);
      },
      (error: any) => {
        if (disposed) return;
        if (
          !sortClientSide &&
          useServerOrder &&
          (error?.code === 'failed-precondition' ||
            String(error?.message || '').toLowerCase().includes('requires an index'))
        ) {
          if (activeUnsub) activeUnsub();
          const fallbackQuery =
            typeof maxResults === 'number' && maxResults > 0
              ? query(colRef, limit(maxResults))
              : colRef;
          attachListener(fallbackQuery, true);
          return;
        }
        if (onError) {
          onError(error);
        } else {
          try {
            handleFirestoreError(error, OperationType.LIST, collectionPath);
          } catch {
            // Already logged by handleFirestoreError
          }
        }
      }
    );
  };

  const initialQuery = constraints.length > 0 ? query(colRef, ...constraints) : colRef;
  attachListener(initialQuery, !useServerOrder);

  return () => {
    disposed = true;
    if (activeUnsub) {
      activeUnsub();
      activeUnsub = null;
    }
  };
}

export { db, serverTimestamp, formatFirestoreUserMessage };
