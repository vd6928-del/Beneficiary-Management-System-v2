/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
  toIsoString,
} from './index';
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
    projectId: typeof row.projectId === 'string' && row.projectId ? row.projectId : null,
    title: String(row.title || ''),
    description: String(row.description || ''),
    fields: Array.isArray(row.fields) ? row.fields : [],
    isActive: row.isActive !== false,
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

export async function listCustomFormsWithCounts(
  includeInactive: boolean,
  onlySubmittedByUid?: string
): Promise<CustomForm[]> {
  try {
    const q = includeInactive
      ? collection(db, 'custom_forms')
      : query(collection(db, 'custom_forms'), where('isActive', '==', true));

    const snap = await getDocs(q);
    const formsWithCounts = await Promise.all(
      snap.docs.map(async (d) => {
        let countVal = 0;
        try {
          const subCol = collection(db, 'custom_forms', d.id, 'submissions');
          const subQ = onlySubmittedByUid
            ? query(
                subCol,
                where('formId', '==', d.id),
                where('submittedByUid', '==', onlySubmittedByUid)
              )
            : query(subCol, where('formId', '==', d.id));
          const subSnap = await getDocs(subQ);
          countVal = subSnap.size;
        } catch {
          countVal = 0;
        }
        return serializeForm(d.id, d.data(), countVal);
      })
    );

    return formsWithCounts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'custom_forms');
  }
}

export async function getCustomFormById(id: string): Promise<CustomForm | null> {
  try {
    const snap = await getDoc(doc(db, 'custom_forms', id));
    return snap.exists() ? serializeForm(snap.id, snap.data()) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `custom_forms/${id}`);
  }
}

export async function createCustomFormRecord(params: {
  projectId: string | null;
  title: string;
  description: string;
  fields: CustomFormField[];
  isActive: boolean;
  expiresAt: string | null;
  createdByUid: string;
  createdByEmail: string;
  createdByRole: SecurityRole;
}): Promise<CustomForm> {
  const id = sanitizeDocId();
  const cleanFields = sanitizeFormFields(params.fields);
  if (cleanFields.length === 0) {
    throw new Error('Add at least one field to the temporary form.');
  }

  const formRef = doc(db, 'custom_forms', id);
  try {
    await setDoc(formRef, {
      projectId: params.projectId ? String(params.projectId).slice(0, 128) : null,
      title: params.title.trim().slice(0, 200),
      description: params.description.trim().slice(0, 1500),
      fields: cleanFields,
      isActive: params.isActive,
      expiresAt: params.expiresAt ? params.expiresAt.trim().slice(0, 40) : null,
      createdByUid: sanitizeDocId(params.createdByUid),
      createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 200),
      createdByRole: params.createdByRole,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(formRef);
    return serializeForm(snap.id, snap.data() || {}, 0);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `custom_forms/${id}`);
  }
}

export async function updateCustomFormRecord(
  id: string,
  updates: {
    projectId?: string | null;
    title?: string;
    description?: string;
    fields?: CustomFormField[];
    isActive?: boolean;
    expiresAt?: string | null;
  }
): Promise<CustomForm | null> {
  const formRef = doc(db, 'custom_forms', id);
  try {
    const existing = await getDoc(formRef);
    if (!existing.exists()) return null;
    const current = serializeForm(existing.id, existing.data());

    const nextFields =
      updates.fields !== undefined ? sanitizeFormFields(updates.fields) : current.fields;
    if (nextFields.length === 0) {
      throw new Error('Form must have at least one field.');
    }

    await updateDoc(formRef, {
      projectId:
        updates.projectId !== undefined
          ? updates.projectId
            ? String(updates.projectId).slice(0, 128)
            : null
          : current.projectId,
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
      updatedAt: serverTimestamp(),
    });

    const refreshed = await getDoc(formRef);
    return serializeForm(refreshed.id, refreshed.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `custom_forms/${id}`);
  }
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
  try {
    const subCol = collection(db, 'custom_forms', formId, 'submissions');
    const q = onlySubmittedByUid
      ? query(
          subCol,
          where('formId', '==', formId),
          where('submittedByUid', '==', onlySubmittedByUid)
        )
      : query(subCol, where('formId', '==', formId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => serializeSubmission(d.id, d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.LIST,
      `custom_forms/${formId}/submissions`
    );
  }
}

export async function createCustomFormSubmissionRecord(params: {
  formId: string;
  projectId: string | null;
  village: string;
  responses: Record<string, string | number | boolean>;
  submittedByUid: string;
  submittedByEmail: string;
  submittedByRole: SecurityRole;
}): Promise<CustomFormSubmission> {
  const submissionId = sanitizeDocId();
  const subRef = doc(db, 'custom_forms', params.formId, 'submissions', submissionId);
  try {
    await setDoc(subRef, {
      formId: params.formId,
      projectId: params.projectId ? String(params.projectId).slice(0, 128) : null,
      village: params.village.trim().slice(0, 120),
      responses: params.responses,
      submittedByUid: sanitizeDocId(params.submittedByUid),
      submittedByEmail: params.submittedByEmail.trim().toLowerCase().slice(0, 200),
      submittedByRole: params.submittedByRole,
      createdAt: serverTimestamp(),
    });
    const snap = await getDoc(subRef);
    return serializeSubmission(snap.id, snap.data() || {});
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `custom_forms/${params.formId}/submissions/${submissionId}`
    );
  }
}

export async function bulkCreateCustomFormSubmissionRecords(params: {
  formId: string;
  projectId: string | null;
  fields: CustomFormField[];
  rows: Array<{
    village: string;
    responses: Record<string, unknown>;
  }>;
  submittedByUid: string;
  submittedByEmail: string;
  submittedByRole: SecurityRole;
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
        batch.set(subRef, {
          formId: params.formId,
          projectId: params.projectId ? String(params.projectId).slice(0, 128) : null,
          village: row.village,
          responses: row.responses,
          submittedByUid: sanitizeDocId(params.submittedByUid),
          submittedByEmail: params.submittedByEmail.trim().toLowerCase().slice(0, 200),
          submittedByRole: params.submittedByRole,
          createdAt: serverTimestamp(),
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
  try {
    await deleteDoc(doc(db, 'custom_forms', formId, 'submissions', submissionId));
    return true;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `custom_forms/${formId}/submissions/${submissionId}`
    );
  }
}
