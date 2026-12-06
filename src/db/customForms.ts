/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
  toIsoString,
} from './index';
import {
  addFirestoreDocument,
  deleteFirestoreDocument,
  fetchFirestoreDocuments,
  getFirestoreDocumentById,
  subscribeFirestoreDocuments,
  updateFirestoreDocument,
} from '../services/firestoreService';
import { isValidSecurityRole, type SecurityRole } from '../lib/roles';
import type {
  CustomForm,
  CustomFormField,
  CustomFormSubmission,
} from '../types';

const VALID_FIELD_TYPES = new Set([
  'text',
  'number',
  'date',
  'select',
  'textarea',
  'checkbox',
]);

export function sanitizeFormFields(input: unknown): CustomFormField[] {
  if (!Array.isArray(input)) return [];
  const result: CustomFormField[] = [];
  for (let i = 0; i < input.length && i < 60; i++) {
    const raw = input[i] as Record<string, unknown>;
    if (!raw || typeof raw !== 'object') continue;
    const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 160) : '';
    if (!label) continue;
    const type =
      typeof raw.type === 'string' && VALID_FIELD_TYPES.has(raw.type)
        ? (raw.type as CustomFormField['type'])
        : 'text';
    const id =
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim().slice(0, 64)
        : `field_${i + 1}_${Math.random().toString(36).slice(2, 7)}`;
    const required = Boolean(raw.required);
    const placeholder =
      typeof raw.placeholder === 'string' && raw.placeholder.trim()
        ? raw.placeholder.trim().slice(0, 160)
        : undefined;
    const options =
      type === 'select' && Array.isArray(raw.options)
        ? raw.options
            .map((o) => (typeof o === 'string' ? o.trim().slice(0, 100) : ''))
            .filter(Boolean)
            .slice(0, 50)
        : undefined;

    result.push({
      id,
      label,
      type,
      required,
      ...(placeholder ? { placeholder } : {}),
      ...(options ? { options } : {}),
    });
  }
  return result;
}

function serializeForm(
  id: string,
  row: Record<string, any>,
  submissionCount = 0
): CustomForm {
  return {
    id,
    ownerAdminUid: row.ownerAdminUid ? String(row.ownerAdminUid) : '',
    organizationId:
      typeof row.organizationId === 'string' && row.organizationId ? row.organizationId : null,
    organizationName:
      typeof row.organizationName === 'string' && row.organizationName ? row.organizationName : null,
    projectId: typeof row.projectId === 'string' && row.projectId ? row.projectId : null,
    projectName: typeof row.projectName === 'string' && row.projectName ? row.projectName : null,
    title: String(row.title || ''),
    description: String(row.description || ''),
    fields: Array.isArray(row.fields) ? row.fields : [],
    isActive: row.isActive !== false && row.isArchived !== true,
    isArchived: row.isArchived === true,
    archivedAt: typeof row.archivedAt === 'string' && row.archivedAt ? row.archivedAt : null,
    archivedByUid:
      typeof row.archivedByUid === 'string' && row.archivedByUid ? row.archivedByUid : null,
    archivedByEmail:
      typeof row.archivedByEmail === 'string' && row.archivedByEmail ? row.archivedByEmail : null,
    expiresAt: typeof row.expiresAt === 'string' && row.expiresAt ? row.expiresAt : null,
    createdByUid: String(row.createdByUid || ''),
    createdByEmail: String(row.createdByEmail || ''),
    createdByRole: (isValidSecurityRole(row.createdByRole)
      ? row.createdByRole
      : 'project_manager') as SecurityRole,
    submissionCount,
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  };
}

function serializeSubmission(
  id: string,
  row: Record<string, any>
): CustomFormSubmission {
  return {
    id,
    formId: String(row.formId || ''),
    organizationId:
      typeof row.organizationId === 'string' && row.organizationId ? row.organizationId : null,
    organizationName:
      typeof row.organizationName === 'string' && row.organizationName ? row.organizationName : null,
    projectId: typeof row.projectId === 'string' && row.projectId ? row.projectId : null,
    village: String(row.village || ''),
    responses:
      row.responses && typeof row.responses === 'object' ? row.responses : {},
    submittedByUid: String(row.submittedByUid || ''),
    submittedByEmail: String(row.submittedByEmail || ''),
    submittedByRole: (isValidSecurityRole(row.submittedByRole)
      ? row.submittedByRole
      : 'field_worker') as SecurityRole,
    createdAt: toIsoString(row.createdAt),
  };
}

function normalizeCustomFormOrgIds(
  organizationId?: string | string[] | null
): string[] | null {
  if (!organizationId) return null;
  const list = (Array.isArray(organizationId) ? organizationId : [organizationId])
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    .map((id) => id.trim());
  const deduped = Array.from(new Set(list)).slice(0, 30);
  return deduped.length > 0 ? deduped : null;
}

export async function listCustomFormsWithCounts(
  includeInactive: boolean,
  onlySubmittedByUid?: string,
  organizationId?: string | string[] | null,
  assignedProjectIds?: string[] | null,
  ownerAdminUid?: string | null
): Promise<CustomForm[]> {
  const cleanOrgIds = normalizeCustomFormOrgIds(organizationId);
  const allowedOrgSet = cleanOrgIds ? new Set(cleanOrgIds) : null;
  const cleanTenantUid =
    ownerAdminUid && ownerAdminUid.trim() ? sanitizeDocId(ownerAdminUid) : null;
  const cleanProjectIds =
    Array.isArray(assignedProjectIds) && assignedProjectIds.length > 0
      ? assignedProjectIds.filter(Boolean).slice(0, 30)
      : null;

  if (!cleanProjectIds && !cleanOrgIds && !cleanTenantUid) {
    return [];
  }

  const formDocs = await fetchFirestoreDocuments('custom_forms', {
    filters: cleanProjectIds
      ? [{ field: 'projectId', op: 'in', value: cleanProjectIds }]
      : cleanOrgIds
        ? cleanOrgIds.length === 1
          ? [{ field: 'organizationId', op: '==', value: cleanOrgIds[0] }]
          : [{ field: 'organizationId', op: 'in', value: cleanOrgIds }]
        : [{ field: 'ownerAdminUid', op: '==', value: cleanTenantUid! }],
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });

  const filteredDocs = formDocs.filter((d) => {
    if (cleanTenantUid && d.data.ownerAdminUid && String(d.data.ownerAdminUid) !== cleanTenantUid) {
      return false;
    }
    if (allowedOrgSet && d.data.organizationId && !allowedOrgSet.has(String(d.data.organizationId))) {
      return false;
    }
    if (!includeInactive && (d.data.isActive === false || d.data.isArchived === true)) {
      return false;
    }
    return true;
  });

  const formsWithCounts = await Promise.all(
    filteredDocs.map(async (d) => {
      let countVal = 0;
      try {
        const subFilters = [
          { field: 'formId', op: '==' as const, value: d.id },
          ...(onlySubmittedByUid
            ? [{ field: 'submittedByUid', op: '==' as const, value: onlySubmittedByUid }]
            : []),
        ];
        const subs = await fetchFirestoreDocuments(
          `custom_forms/${d.id}/submissions`,
          { filters: subFilters, orderByField: 'createdAt', orderDirection: 'desc' }
        );
        countVal = subs.length;
      } catch {
        countVal = 0;
      }
      return serializeForm(d.id, d.data, countVal);
    })
  );

  return formsWithCounts;
}

export function subscribeCustomForms(
  includeInactive: boolean,
  onData: (forms: CustomForm[]) => void,
  onError?: (error: unknown) => void,
  organizationId?: string | string[] | null,
  assignedProjectIds?: string[] | null,
  ownerAdminUid?: string | null
): Unsubscribe {
  const cleanOrgIds = normalizeCustomFormOrgIds(organizationId);
  const allowedOrgSet = cleanOrgIds ? new Set(cleanOrgIds) : null;
  const cleanTenantUid =
    ownerAdminUid && ownerAdminUid.trim() ? sanitizeDocId(ownerAdminUid) : null;
  const cleanProjectIds =
    Array.isArray(assignedProjectIds) && assignedProjectIds.length > 0
      ? assignedProjectIds.filter(Boolean).slice(0, 30)
      : null;

  if (!cleanProjectIds && !cleanOrgIds && !cleanTenantUid) {
    onData([]);
    return () => {};
  }

  return subscribeFirestoreDocuments(
    'custom_forms',
    {
      filters: cleanProjectIds
        ? [{ field: 'projectId', op: 'in', value: cleanProjectIds }]
        : cleanOrgIds
          ? cleanOrgIds.length === 1
            ? [{ field: 'organizationId', op: '==', value: cleanOrgIds[0] }]
            : [{ field: 'organizationId', op: 'in', value: cleanOrgIds }]
          : [{ field: 'ownerAdminUid', op: '==', value: cleanTenantUid! }],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    },
    (docs) => {
      const visible = docs.filter((d) => {
        if (cleanTenantUid && d.data.ownerAdminUid && String(d.data.ownerAdminUid) !== cleanTenantUid) {
          return false;
        }
        if (allowedOrgSet && d.data.organizationId && !allowedOrgSet.has(String(d.data.organizationId))) {
          return false;
        }
        if (!includeInactive && (d.data.isActive === false || d.data.isArchived === true)) {
          return false;
        }
        return true;
      });
      onData(visible.map((d) => serializeForm(d.id, d.data, 0)));
    },
    onError
  );
}

export async function getCustomFormById(id: string): Promise<CustomForm | null> {
  const found = await getFirestoreDocumentById('custom_forms', id);
  return found ? serializeForm(found.id, found.data) : null;
}

export async function createCustomFormRecord(params: {
  ownerAdminUid?: string;
  organizationId?: string | null;
  organizationName?: string | null;
  projectId: string;
  projectName?: string | null;
  title: string;
  description: string;
  fields: CustomFormField[];
  isActive: boolean;
  expiresAt: string | null;
  createdByUid: string;
  createdByEmail: string;
  createdByRole: SecurityRole;
  stateName?: string;
  districtName?: string;
  blockName?: string;
  villageName?: string;
}): Promise<CustomForm> {
  const cleanProjectId = params.projectId ? String(params.projectId).trim().slice(0, 128) : '';
  if (!cleanProjectId) {
    throw new Error(
      'Please select a respective project. Temporary forms can only be created for a specific project, not organization-wide.'
    );
  }

  const cleanFields = sanitizeFormFields(params.fields);
  if (cleanFields.length === 0) {
    throw new Error('Add at least one field to the temporary form.');
  }

  const saved = await addFirestoreDocument('custom_forms', {
    ownerAdminUid: sanitizeDocId(params.ownerAdminUid || params.createdByUid),
    organizationId:
      params.organizationId && params.organizationId.trim()
        ? params.organizationId.trim().slice(0, 128)
        : null,
    organizationName:
      params.organizationName && params.organizationName.trim()
        ? params.organizationName.trim().slice(0, 200)
        : null,
    projectId: cleanProjectId,
    projectName: params.projectName ? params.projectName.trim().slice(0, 200) : null,
    title: params.title.trim().slice(0, 200),
    description: params.description.trim().slice(0, 1500),
    fields: cleanFields,
    isActive: params.isActive,
    isArchived: false,
    archivedAt: null,
    archivedByUid: null,
    archivedByEmail: null,
    expiresAt: params.expiresAt ? params.expiresAt.trim().slice(0, 40) : null,
    stateName: (params.stateName?.trim() || 'Madhya Pradesh').slice(0, 120),
    districtName: (params.districtName?.trim() || 'Mandla').slice(0, 120),
    blockName: (params.blockName?.trim() || '').slice(0, 120),
    villageName: (params.villageName?.trim() || '').slice(0, 120),
    createdByUid: sanitizeDocId(params.createdByUid),
    createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 200),
    createdByRole: params.createdByRole,
  });
  return serializeForm(saved.id, saved.data, 0);
}

export async function updateCustomFormRecord(
  id: string,
  updates: {
    organizationId?: string | null;
    organizationName?: string | null;
    projectId?: string | null;
    projectName?: string | null;
    title?: string;
    description?: string;
    fields?: CustomFormField[];
    isActive?: boolean;
    expiresAt?: string | null;
  }
): Promise<CustomForm | null> {
  const existing = await getFirestoreDocumentById('custom_forms', id);
  if (!existing) return null;
  const current = serializeForm(existing.id, existing.data);

  if (current.isArchived) {
    throw new Error('Restore this archived temporary form before modifying its fields or settings.');
  }

  const nextFields =
    updates.fields !== undefined ? sanitizeFormFields(updates.fields) : current.fields;
  if (nextFields.length === 0) {
    throw new Error('Form must have at least one field.');
  }

  // Project binding is immutable once assigned so temporary forms never detach to org-wide scope
  const nextProjectId = current.projectId
    ? current.projectId
    : updates.projectId !== undefined
      ? updates.projectId
        ? String(updates.projectId).trim().slice(0, 128)
        : null
      : current.projectId;

  const nextProjectName =
    updates.projectName !== undefined
      ? updates.projectName
        ? updates.projectName.trim().slice(0, 200)
        : null
      : current.projectName ?? null;

  const nextOrganizationId =
    updates.organizationId !== undefined
      ? updates.organizationId && updates.organizationId.trim()
        ? updates.organizationId.trim().slice(0, 128)
        : null
      : current.organizationId ?? null;

  const nextOrganizationName =
    updates.organizationName !== undefined
      ? updates.organizationName && updates.organizationName.trim()
        ? updates.organizationName.trim().slice(0, 200)
        : null
      : current.organizationName ?? null;

  const refreshed = await updateFirestoreDocument('custom_forms', id, {
    organizationId: nextOrganizationId,
    organizationName: nextOrganizationName,
    projectId: nextProjectId,
    projectName: nextProjectName,
    title:
      updates.title !== undefined && updates.title.trim()
        ? updates.title.trim().slice(0, 200)
        : current.title,
    description:
      updates.description !== undefined
        ? updates.description.trim().slice(0, 1500)
        : current.description,
    fields: nextFields,
    isActive: updates.isActive !== undefined ? updates.isActive : current.isActive,
    expiresAt:
      updates.expiresAt !== undefined
        ? updates.expiresAt && updates.expiresAt.trim()
          ? updates.expiresAt.trim().slice(0, 40)
          : null
        : current.expiresAt ?? null,
  });
  return serializeForm(refreshed.id, refreshed.data);
}

export async function archiveCustomFormRecord(
  id: string,
  actor: { uid: string; email: string }
): Promise<CustomForm | null> {
  const existing = await getFirestoreDocumentById('custom_forms', id);
  if (!existing) return null;

  const refreshed = await updateFirestoreDocument('custom_forms', id, {
    isArchived: true,
    isActive: false,
    archivedAt: new Date().toISOString().slice(0, 40),
    archivedByUid: sanitizeDocId(actor.uid),
    archivedByEmail: actor.email.trim().toLowerCase().slice(0, 200),
  });
  return serializeForm(refreshed.id, refreshed.data);
}

export async function restoreCustomFormRecord(
  id: string,
  reopenActive = true
): Promise<CustomForm | null> {
  const existing = await getFirestoreDocumentById('custom_forms', id);
  if (!existing) return null;

  const refreshed = await updateFirestoreDocument('custom_forms', id, {
    isArchived: false,
    isActive: reopenActive,
    archivedAt: null,
    archivedByUid: null,
    archivedByEmail: null,
  });
  return serializeForm(refreshed.id, refreshed.data);
}

export async function deleteCustomFormRecord(id: string): Promise<boolean> {
  try {
    const subSnap = await getDocs(
      query(
        collection(db, 'custom_forms', id, 'submissions'),
        where('formId', '==', id)
      )
    );
    for (let i = 0; i < subSnap.docs.length; i += 400) {
      const batch = writeBatch(db);
      subSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'custom_forms', id));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `custom_forms/${id}`);
  }
}

export async function listCustomFormSubmissions(
  formId: string,
  onlySubmittedByUid?: string
): Promise<CustomFormSubmission[]> {
  const docs = await fetchFirestoreDocuments(`custom_forms/${formId}/submissions`, {
    filters: [
      { field: 'formId', op: '==', value: formId },
      ...(onlySubmittedByUid
        ? [{ field: 'submittedByUid', op: '==' as const, value: onlySubmittedByUid }]
        : []),
    ],
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  return docs.map((d) => serializeSubmission(d.id, d.data));
}

export function subscribeCustomFormSubmissions(
  formId: string,
  onlySubmittedByUid: string | undefined,
  onData: (submissions: CustomFormSubmission[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  return subscribeFirestoreDocuments(
    `custom_forms/${formId}/submissions`,
    {
      filters: [
        { field: 'formId', op: '==', value: formId },
        ...(onlySubmittedByUid
          ? [{ field: 'submittedByUid', op: '==' as const, value: onlySubmittedByUid }]
          : []),
      ],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    },
    (docs) => onData(docs.map((d) => serializeSubmission(d.id, d.data))),
    onError
  );
}

export async function createCustomFormSubmissionRecord(params: {
  formId: string;
  organizationId?: string | null;
  organizationName?: string | null;
  projectId: string | null;
  village: string;
  responses: Record<string, string | number | boolean>;
  submittedByUid: string;
  submittedByEmail: string;
  submittedByRole: SecurityRole;
  stateName?: string;
  districtName?: string;
  blockName?: string;
  assignedVillages?: string[];
}): Promise<CustomFormSubmission> {
  const cleanVillage = params.village.trim().slice(0, 120);
  const cleanUid = sanitizeDocId(params.submittedByUid);
  const cleanEmail = params.submittedByEmail.trim().toLowerCase().slice(0, 200);
  const saved = await addFirestoreDocument(
    `custom_forms/${params.formId}/submissions`,
    {
      formId: params.formId,
      organizationId:
        params.organizationId && params.organizationId.trim()
          ? params.organizationId.trim().slice(0, 128)
          : null,
      organizationName:
        params.organizationName && params.organizationName.trim()
          ? params.organizationName.trim().slice(0, 200)
          : null,
      projectId: params.projectId ? String(params.projectId).slice(0, 128) : null,
      village: cleanVillage,
      villageName: cleanVillage,
      stateName: (params.stateName?.trim() || 'Madhya Pradesh').slice(0, 120),
      districtName: (params.districtName?.trim() || 'Mandla').slice(0, 120),
      blockName: (params.blockName?.trim() || '').slice(0, 120),
      role: params.submittedByRole,
      assignedVillages: Array.isArray(params.assignedVillages)
        ? params.assignedVillages.slice(0, 50)
        : [],
      responses: params.responses,
      createdByUid: cleanUid,
      createdByEmail: cleanEmail,
      submittedByUid: cleanUid,
      submittedByEmail: cleanEmail,
      submittedByRole: params.submittedByRole,
    },
    { includeUpdatedAt: true }
  );
  return serializeSubmission(saved.id, saved.data);
}

export async function bulkCreateCustomFormSubmissionRecords(params: {
  formId: string;
  organizationId?: string | null;
  organizationName?: string | null;
  projectId: string | null;
  fields: CustomFormField[];
  rows: Array<{
    village: string;
    responses: Record<string, unknown>;
  }>;
  submittedByUid: string;
  submittedByEmail: string;
  submittedByRole: SecurityRole;
  stateName?: string;
  districtName?: string;
  blockName?: string;
  assignedVillages?: string[];
}): Promise<number> {
  if (!params.rows.length) return 0;
  const limitedRows = params.rows.slice(0, 500);

  const sanitizedBatch: Array<{
    village: string;
    responses: Record<string, string | number | boolean>;
  }> = [];

  for (const rawRow of limitedRows) {
    if (!rawRow || typeof rawRow !== 'object') continue;
    const village =
      typeof rawRow.village === 'string' ? rawRow.village.trim().slice(0, 120) : '';
    const rawResponses =
      rawRow.responses && typeof rawRow.responses === 'object' ? rawRow.responses : {};

    const sanitizedResponses: Record<string, string | number | boolean> = {};
    let hasAnyValue = Boolean(village);

    for (const field of params.fields) {
      const val = rawResponses[field.id];
      if (field.type === 'checkbox') {
        const lower = String(val ?? '').trim().toLowerCase();
        const boolVal =
          typeof val === 'boolean'
            ? val
            : ['yes', 'true', '1', 'y', 'haan', 'ha'].includes(lower);
        sanitizedResponses[field.id] = boolVal;
        if (val !== undefined && val !== null && val !== '') hasAnyValue = true;
      } else if (field.type === 'number') {
        if (val === undefined || val === null || String(val).trim() === '') {
          sanitizedResponses[field.id] = '';
        } else {
          const num = Number(String(val).replace(/,/g, '').trim());
          if (Number.isFinite(num)) {
            sanitizedResponses[field.id] = num;
            hasAnyValue = true;
          } else {
            sanitizedResponses[field.id] = '';
          }
        }
      } else {
        const strVal =
          val !== undefined && val !== null ? String(val).trim().slice(0, 2000) : '';
        sanitizedResponses[field.id] = strVal;
        if (strVal) hasAnyValue = true;
      }
    }

    if (hasAnyValue) {
      sanitizedBatch.push({ village, responses: sanitizedResponses });
    }
  }

  try {
    let insertedCount = 0;
    for (let i = 0; i < sanitizedBatch.length; i += 400) {
      const chunk = sanitizedBatch.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const submissionId = sanitizeDocId();
        const subRef = doc(
          db,
          'custom_forms',
          params.formId,
          'submissions',
          submissionId
        );
        const cleanUid = sanitizeDocId(params.submittedByUid);
        const cleanEmail = params.submittedByEmail.trim().toLowerCase().slice(0, 200);
        batch.set(subRef, {
          formId: params.formId,
          organizationId:
            params.organizationId && params.organizationId.trim()
              ? params.organizationId.trim().slice(0, 128)
              : null,
          organizationName:
            params.organizationName && params.organizationName.trim()
              ? params.organizationName.trim().slice(0, 200)
              : null,
          projectId: params.projectId ? String(params.projectId).slice(0, 128) : null,
          village: row.village,
          villageName: row.village,
          stateName: (params.stateName?.trim() || 'Madhya Pradesh').slice(0, 120),
          districtName: (params.districtName?.trim() || 'Mandla').slice(0, 120),
          blockName: (params.blockName?.trim() || '').slice(0, 120),
          role: params.submittedByRole,
          assignedVillages: Array.isArray(params.assignedVillages)
            ? params.assignedVillages.slice(0, 20)
            : [],
          responses: row.responses,
          createdByUid: cleanUid,
          createdByEmail: cleanEmail,
          submittedByUid: cleanUid,
          submittedByEmail: cleanEmail,
          submittedByRole: params.submittedByRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      insertedCount += chunk.length;
    }
    return insertedCount;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `custom_forms/${params.formId}/submissions`
    );
  }
}

export async function deleteCustomFormSubmissionRecord(
  formId: string,
  submissionId: string
): Promise<boolean> {
  return deleteFirestoreDocument(`custom_forms/${formId}/submissions`, submissionId);
}
