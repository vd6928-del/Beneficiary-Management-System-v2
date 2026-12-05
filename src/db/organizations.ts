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
import type { OrganizationRecord } from '../types';

function serializeOrganization(id: string, row: Record<string, any>): OrganizationRecord {
  return {
    id,
    ownerAdminUid: row.ownerAdminUid ? String(row.ownerAdminUid) : '',
    name: String(row.name || ''),
    code: String(row.code || ''),
    description: String(row.description || ''),
    stateName: String(row.stateName || 'Madhya Pradesh'),
    districtName: String(row.districtName || 'Mandla'),
    contactPerson: row.contactPerson ? String(row.contactPerson) : '',
    contactEmail: row.contactEmail ? String(row.contactEmail) : '',
    contactPhone: row.contactPhone ? String(row.contactPhone) : '',
    status: row.status === 'Inactive' ? 'Inactive' : 'Active',
    createdByUid: String(row.createdByUid || ''),
    createdByEmail: String(row.createdByEmail || ''),
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  };
}

export async function listOrganizations(
  ownerAdminUid: string
): Promise<OrganizationRecord[]> {
  const cleanTenantUid = ownerAdminUid?.trim() ? sanitizeDocId(ownerAdminUid) : '';
  if (!cleanTenantUid) return [];
  const docs = await fetchFirestoreDocuments('organizations', {
    filters: [{ field: 'ownerAdminUid', op: '==', value: cleanTenantUid }],
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  return docs.map((d) => serializeOrganization(d.id, d.data));
}

export function subscribeOrganizations(
  ownerAdminUid: string,
  onData: (orgs: OrganizationRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  const cleanTenantUid = ownerAdminUid?.trim() ? sanitizeDocId(ownerAdminUid) : '';
  if (!cleanTenantUid) {
    onData([]);
    return () => {};
  }
  return subscribeFirestoreDocuments(
    'organizations',
    {
      filters: [{ field: 'ownerAdminUid', op: '==', value: cleanTenantUid }],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    },
    (docs) => onData(docs.map((d) => serializeOrganization(d.id, d.data))),
    onError
  );
}

export async function createOrganizationRecord(params: {
  ownerAdminUid?: string;
  name: string;
  code: string;
  stateName: string;
  districtName: string;
  description: string;
  contactPerson?: string;
  contactEmail?: string;
  contactPhone?: string;
  status: 'Active' | 'Inactive';
  createdByUid: string;
  createdByEmail: string;
}): Promise<OrganizationRecord> {
  const cleanCode = (
    params.code.trim() || `ORG-${Math.random().toString(36).slice(2, 7)}`
  )
    .toUpperCase()
    .slice(0, 60);

  const saved = await addFirestoreDocument('organizations', {
    ownerAdminUid: sanitizeDocId(params.ownerAdminUid || params.createdByUid),
    name: params.name.trim().slice(0, 200),
    code: cleanCode,
    stateName: (params.stateName.trim() || 'Madhya Pradesh').slice(0, 120),
    districtName: (params.districtName.trim() || 'Mandla').slice(0, 120),
    description: params.description.trim().slice(0, 1500),
    contactPerson: (params.contactPerson?.trim() || '').slice(0, 160),
    contactEmail: (params.contactEmail?.trim().toLowerCase() || '').slice(0, 200),
    contactPhone: (params.contactPhone?.trim() || '').slice(0, 30),
    status: params.status,
    createdByUid: sanitizeDocId(params.createdByUid),
    createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 200),
  });
  return serializeOrganization(saved.id, saved.data);
}

export async function updateOrganizationRecord(
  id: string,
  updates: {
    name?: string;
    code?: string;
    stateName?: string;
    districtName?: string;
    description?: string;
    contactPerson?: string;
    contactEmail?: string;
    contactPhone?: string;
    status?: 'Active' | 'Inactive';
  }
): Promise<OrganizationRecord | null> {
  const existing = await getFirestoreDocumentById('organizations', id);
  if (!existing) return null;
  const current = serializeOrganization(existing.id, existing.data);

  const refreshed = await updateFirestoreDocument('organizations', id, {
    name: updates.name !== undefined ? updates.name.trim().slice(0, 200) : current.name,
    code:
      updates.code !== undefined && updates.code.trim()
        ? updates.code.trim().toUpperCase().slice(0, 60)
        : current.code,
    stateName:
      updates.stateName !== undefined
        ? updates.stateName.trim().slice(0, 120)
        : current.stateName,
    districtName:
      updates.districtName !== undefined
        ? updates.districtName.trim().slice(0, 120)
        : current.districtName,
    description:
      updates.description !== undefined
        ? updates.description.trim().slice(0, 1500)
        : current.description,
    contactPerson:
      updates.contactPerson !== undefined
        ? updates.contactPerson.trim().slice(0, 160)
        : current.contactPerson || '',
    contactEmail:
      updates.contactEmail !== undefined
        ? updates.contactEmail.trim().toLowerCase().slice(0, 200)
        : current.contactEmail || '',
    contactPhone:
      updates.contactPhone !== undefined
        ? updates.contactPhone.trim().slice(0, 30)
        : current.contactPhone || '',
    status: updates.status !== undefined ? updates.status : current.status,
  });
  return serializeOrganization(refreshed.id, refreshed.data);
}

export async function deleteOrganizationRecord(id: string): Promise<boolean> {
  return deleteFirestoreDocument('organizations', id);
}
