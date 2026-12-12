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
import { sanitizeDocId } from './index';
import type { SecurityRole } from '../lib/roles';
import type {
  CustomForm,
  CustomFormField,
  CustomFormSubmission,
} from '../types';

const VALID_FIELD_TYPES = new Set([
  'text',
  'number',
  'mobile',
  'email',
  'date',
  'datetime',
  'select',
  'multiselect',
  'amount',
  'area_hectare',
  'area_acre',
  'unique_id',
  'textarea',
  'checkbox',
  'latlong',
  'photo',
  'document',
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
      (type === 'select' || type === 'multiselect') && Array.isArray(raw.options)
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

export async function listCustomFormsWithCounts(
  includeInactive: boolean,
  onlySubmittedByUid?: string,
  organizationId?: string | string[] | null,
  assignedProjectIds?: string[] | null,
  ownerAdminUid?: string | null
): Promise<CustomForm[]> {
  const cleanOrgIds = Array.isArray(organizationId)
    ? organizationId.filter(Boolean)
    : organizationId
      ? [organizationId]
      : [];
  const cleanProjectIds = Array.isArray(assignedProjectIds)
    ? assignedProjectIds.filter(Boolean)
    : [];
  const cleanTenantUid =
    ownerAdminUid && ownerAdminUid.trim() ? sanitizeDocId(ownerAdminUid) : null;

  if (cleanProjectIds.length === 0 && cleanOrgIds.length === 0 && !cleanTenantUid) {
    return [];
  }

  const query = new URLSearchParams();
  query.set('includeInactive', includeInactive ? 'true' : 'false');
  if (onlySubmittedByUid) query.set('onlySubmittedByUid', onlySubmittedByUid);

  const res = await apiRequestJson<{ forms: CustomForm[] }>(
    `${API_ENDPOINTS.customForms}?${query.toString()}`,
    { method: 'GET' },
    { errorFallback: 'Failed to load temporary forms.' }
  );
  return Array.isArray(res.forms) ? res.forms : [];
}

export function subscribeCustomForms(
  includeInactive: boolean,
  onData: (forms: CustomForm[]) => void,
  onError?: (error: unknown) => void,
  organizationId?: string | string[] | null,
  assignedProjectIds?: string[] | null,
  ownerAdminUid?: string | null
): Unsubscribe {
  const cleanOrgIds = Array.isArray(organizationId)
    ? organizationId.filter(Boolean)
    : organizationId
      ? [organizationId]
      : [];
  const cleanProjectIds = Array.isArray(assignedProjectIds)
    ? assignedProjectIds.filter(Boolean)
    : [];
  const cleanTenantUid =
    ownerAdminUid && ownerAdminUid.trim() ? sanitizeDocId(ownerAdminUid) : null;

  if (cleanProjectIds.length === 0 && cleanOrgIds.length === 0 && !cleanTenantUid) {
    onData([]);
    return () => {};
  }

  let settled = false;
  const refresh = async () => {
    try {
      const list = await listCustomFormsWithCounts(
        includeInactive,
        undefined,
        organizationId,
        assignedProjectIds,
        ownerAdminUid
      );
      if (!settled) onData(list);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubForms = subscribePortalTopic('custom_forms', () => {
    void refresh();
  });
  const unsubSubs = subscribePortalTopic('custom_form_submissions', () => {
    void refresh();
  });
  const timer = setInterval(() => {
    void refresh();
  }, 30000);

  return () => {
    settled = true;
    unsubForms();
    unsubSubs();
    clearInterval(timer);
  };
}

export async function getCustomFormById(id: string): Promise<CustomForm | null> {
  const res = await apiRequestJson<{ form: CustomForm | null }>(
    API_ENDPOINTS.customFormById(id),
    { method: 'GET' },
    { errorFallback: 'Failed to load temporary form.' }
  );
  return res.form ?? null;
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

  const res = await apiRequestJson<{ form: CustomForm }>(
    API_ENDPOINTS.customForms,
    {
      method: 'POST',
      body: JSON.stringify({
        ...params,
        projectId: cleanProjectId,
        fields: cleanFields,
      }),
    },
    { jsonBody: true, errorFallback: 'Failed to create temporary form.' }
  );
  notifyPortalTopic('custom_forms');
  return res.form;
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
  const nextUpdates =
    updates.fields !== undefined
      ? { ...updates, fields: sanitizeFormFields(updates.fields) }
      : updates;
  if (nextUpdates.fields && nextUpdates.fields.length === 0) {
    throw new Error('Form must have at least one field.');
  }
  const res = await apiRequestJson<{ form: CustomForm | null }>(
    API_ENDPOINTS.customFormById(id),
    {
      method: 'PUT',
      body: JSON.stringify(nextUpdates),
    },
    { jsonBody: true, errorFallback: 'Failed to update temporary form.' }
  );
  notifyPortalTopic('custom_forms');
  return res.form ?? null;
}

export async function archiveCustomFormRecord(
  id: string,
  _actor: { uid: string; email: string }
): Promise<CustomForm | null> {
  const res = await apiRequestJson<{ form: CustomForm | null }>(
    API_ENDPOINTS.customFormArchive(id),
    { method: 'POST', body: JSON.stringify({}) },
    { jsonBody: true, errorFallback: 'Failed to archive temporary form.' }
  );
  notifyPortalTopic('custom_forms');
  return res.form ?? null;
}

export async function restoreCustomFormRecord(
  id: string,
  reopenActive = true
): Promise<CustomForm | null> {
  const res = await apiRequestJson<{ form: CustomForm | null }>(
    API_ENDPOINTS.customFormRestore(id),
    { method: 'POST', body: JSON.stringify({ reopenActive }) },
    { jsonBody: true, errorFallback: 'Failed to restore temporary form.' }
  );
  notifyPortalTopic('custom_forms');
  return res.form ?? null;
}

export async function deleteCustomFormRecord(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.customFormById(id),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete temporary form.' }
  );
  notifyPortalTopic('custom_forms');
  notifyPortalTopic('custom_form_submissions');
  return Boolean(res.deleted);
}

export async function listCustomFormSubmissions(
  formId: string,
  onlySubmittedByUid?: string
): Promise<CustomFormSubmission[]> {
  const qs = onlySubmittedByUid
    ? `?onlySubmittedByUid=${encodeURIComponent(onlySubmittedByUid)}`
    : '';
  const res = await apiRequestJson<{ submissions: CustomFormSubmission[] }>(
    `${API_ENDPOINTS.customFormSubmissions(formId)}${qs}`,
    { method: 'GET' },
    { errorFallback: 'Failed to load form submissions.' }
  );
  return Array.isArray(res.submissions) ? res.submissions : [];
}

export function subscribeCustomFormSubmissions(
  formId: string,
  onlySubmittedByUid: string | undefined,
  onData: (submissions: CustomFormSubmission[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  if (!formId) {
    onData([]);
    return () => {};
  }

  let settled = false;
  const refresh = async () => {
    try {
      const list = await listCustomFormSubmissions(formId, onlySubmittedByUid);
      if (!settled) onData(list);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('custom_form_submissions', () => {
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

export async function createCustomFormSubmissionRecord(params: {
  formId: string;
  organizationId?: string | null;
  organizationName?: string | null;
  projectId: string | null;
  projectName?: string | null;
  village: string;
  responses: Record<string, string | number | boolean>;
  submittedByUid: string;
  submittedByEmail: string;
  submittedByRole: SecurityRole;
  stateName?: string;
  districtName?: string;
  tehsilName?: string;
  blockName?: string;
  clusterName?: string;
  gramPanchayat?: string;
  assignedVillages?: string[];
}): Promise<CustomFormSubmission> {
  const res = await apiRequestJson<{ submission: CustomFormSubmission }>(
    API_ENDPOINTS.customFormSubmissions(params.formId),
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to submit form response.' }
  );
  notifyPortalTopic('custom_form_submissions');
  notifyPortalTopic('custom_forms');
  return res.submission;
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
  const res = await apiRequestJson<{ imported: number }>(
    API_ENDPOINTS.customFormSubmissionsBulk(params.formId),
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to import form submissions.' }
  );
  notifyPortalTopic('custom_form_submissions');
  notifyPortalTopic('custom_forms');
  return Number(res.imported || 0);
}

export async function deleteCustomFormSubmissionRecord(
  formId: string,
  submissionId: string
): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.customFormSubmissionById(formId, submissionId),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete submission.' }
  );
  notifyPortalTopic('custom_form_submissions');
  notifyPortalTopic('custom_forms');
  return Boolean(res.deleted);
}
