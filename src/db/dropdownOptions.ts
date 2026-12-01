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
  subscribeFirestoreDocuments,
} from '../services/firestoreService';
import { isValidSecurityRole, type SecurityRole } from '../lib/roles';
import type { DropdownOptionRecord } from '../types';

function serializeDropdownOption(
  id: string,
  row: Record<string, any>
): DropdownOptionRecord {
  return {
    id,
    fieldKey: String(row.fieldKey || ''),
    value: String(row.value || ''),
    createdByUid: String(row.createdByUid || ''),
    createdByEmail: String(row.createdByEmail || ''),
    createdByRole: (isValidSecurityRole(row.createdByRole)
      ? row.createdByRole
      : 'admin') as SecurityRole,
    createdAt: toIsoString(row.createdAt),
  };
}

export async function listDropdownOptions(): Promise<DropdownOptionRecord[]> {
  const docs = await fetchFirestoreDocuments('dropdown_options', {
    filters: [{ field: 'fieldKey', op: '!=', value: '' }],
    orderByField: 'createdAt',
    orderDirection: 'asc',
  });
  return docs.map((d) => serializeDropdownOption(d.id, d.data));
}

export function subscribeDropdownOptions(
  onData: (options: DropdownOptionRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  return subscribeFirestoreDocuments(
    'dropdown_options',
    {
      filters: [{ field: 'fieldKey', op: '!=', value: '' }],
      orderByField: 'createdAt',
      orderDirection: 'asc',
    },
    (docs) => onData(docs.map((d) => serializeDropdownOption(d.id, d.data))),
    onError
  );
}

export async function addDropdownOptionRecord(params: {
  fieldKey: string;
  value: string;
  createdByUid: string;
  createdByEmail: string;
  createdByRole: SecurityRole;
}): Promise<DropdownOptionRecord> {
  const saved = await addFirestoreDocument('dropdown_options', {
    fieldKey: params.fieldKey.trim().slice(0, 120),
    value: params.value.trim().slice(0, 200),
    createdByUid: sanitizeDocId(params.createdByUid),
    createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 200),
    createdByRole: params.createdByRole,
  });
  return serializeDropdownOption(saved.id, saved.data);
}

export async function deleteDropdownOptionRecord(id: string): Promise<boolean> {
  return deleteFirestoreDocument('dropdown_options', id);
}
