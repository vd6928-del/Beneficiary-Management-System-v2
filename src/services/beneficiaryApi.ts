/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_ENDPOINTS, apiUrl } from '../config/api';
import { auth } from '../lib/firebase';
import { authorizedFetch, parseErrorMessage } from './apiClient';
import type { Beneficiary } from '../types';

export type BeneficiaryDocumentType =
  | 'aadhaar_card'
  | 'category_certificate'
  | 'farmer_photo'
  | 'supporting_document';

export interface BeneficiaryDocumentRecord {
  id: string;
  beneficiaryId: string;
  ownerUid: string;
  uploadedByUid: string;
  uploadedByEmail: string;
  uploadedByRole: string;
  village: string;
  documentType: BeneficiaryDocumentType | string;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

export interface BackendCapabilities {
  sqlConnected: boolean;
  storageConfigured: boolean;
}

export interface BeneficiaryQueryFilters {
  village?: string;
  projectId?: string;
  familyUniqueId?: string;
  search?: string;
}

let cachedCapabilities: { data: BackendCapabilities; fetchedAt: number } | null = null;
const CAPABILITIES_TTL_MS = 30_000;

export async function getBackendCapabilities(forceRefresh = false): Promise<BackendCapabilities> {
  if (
    !forceRefresh &&
    cachedCapabilities &&
    Date.now() - cachedCapabilities.fetchedAt < CAPABILITIES_TTL_MS
  ) {
    return cachedCapabilities.data;
  }

  try {
    const res = await fetch(apiUrl(API_ENDPOINTS.health), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { sqlConnected: false, storageConfigured: false };
    }
    const payload = (await res.json()) as {
      database?: string;
      storageConfigured?: boolean;
    };
    const data: BackendCapabilities = {
      sqlConnected: payload.database === 'connected',
      storageConfigured: Boolean(payload.storageConfigured),
    };
    cachedCapabilities = { data, fetchedAt: Date.now() };
    return data;
  } catch {
    return { sqlConnected: false, storageConfigured: false };
  }
}

export async function syncBackendAuth(): Promise<boolean> {
  if (!auth.currentUser && typeof auth.authStateReady === 'function') {
    await auth.authStateReady();
  }
  if (!auth.currentUser) return false;

  const res = await authorizedFetch(
    API_ENDPOINTS.authSync,
    {
      method: 'POST',
      body: JSON.stringify({}),
    },
    { jsonBody: true }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to sync user profile with server.'));
  }
  return true;
}

export async function fetchBeneficiariesFromApi(
  filters?: BeneficiaryQueryFilters
): Promise<Beneficiary[]> {
  const params = new URLSearchParams();
  if (filters?.village) params.set('village', filters.village);
  if (filters?.projectId) params.set('projectId', filters.projectId);
  if (filters?.familyUniqueId) params.set('familyUniqueId', filters.familyUniqueId);
  if (filters?.search) params.set('search', filters.search);
  const query = params.toString();
  const path = query ? `${API_ENDPOINTS.beneficiaries}?${query}` : API_ENDPOINTS.beneficiaries;

  const res = await authorizedFetch(path, { method: 'GET' });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to load beneficiaries.'));
  }
  const payload = (await res.json()) as { beneficiaries?: Beneficiary[] };
  return Array.isArray(payload.beneficiaries) ? payload.beneficiaries : [];
}

export async function getBeneficiaryByIdViaApi(id: string): Promise<Beneficiary> {
  const res = await authorizedFetch(API_ENDPOINTS.beneficiaryById(id), {
    method: 'GET',
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to load beneficiary details.'));
  }
  const payload = (await res.json()) as { beneficiary: Beneficiary };
  return payload.beneficiary;
}

export async function createBeneficiaryViaApi(record: Beneficiary): Promise<Beneficiary> {
  const res = await authorizedFetch(
    API_ENDPOINTS.beneficiaries,
    {
      method: 'POST',
      body: JSON.stringify(record),
    },
    { jsonBody: true }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to save beneficiary.'));
  }
  const payload = (await res.json()) as { beneficiary: Beneficiary };
  return payload.beneficiary;
}

export async function createBeneficiaryFamilyBatchViaApi(
  records: Beneficiary[]
): Promise<Beneficiary[]> {
  const res = await authorizedFetch(
    API_ENDPOINTS.beneficiaryFamilyBatch,
    {
      method: 'POST',
      body: JSON.stringify({ members: records }),
    },
    { jsonBody: true }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to save family members.'));
  }
  const payload = (await res.json()) as { beneficiaries?: Beneficiary[] };
  return Array.isArray(payload.beneficiaries) ? payload.beneficiaries : [];
}

export async function updateBeneficiaryViaApi(record: Beneficiary): Promise<Beneficiary> {
  const res = await authorizedFetch(
    API_ENDPOINTS.beneficiaryById(record.id),
    {
      method: 'PUT',
      body: JSON.stringify(record),
    },
    { jsonBody: true }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to update beneficiary.'));
  }
  const payload = (await res.json()) as { beneficiary: Beneficiary };
  return payload.beneficiary;
}

export async function deleteBeneficiaryViaApi(id: string): Promise<void> {
  const res = await authorizedFetch(API_ENDPOINTS.beneficiaryById(id), {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to delete beneficiary.'));
  }
}

export async function listBeneficiaryDocumentsViaApi(
  beneficiaryId: string
): Promise<{ documents: BeneficiaryDocumentRecord[]; storageConfigured: boolean }> {
  const res = await authorizedFetch(API_ENDPOINTS.beneficiaryDocuments(beneficiaryId), {
    method: 'GET',
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to load beneficiary documents.'));
  }
  const payload = (await res.json()) as {
    documents?: BeneficiaryDocumentRecord[];
    storageConfigured?: boolean;
  };
  return {
    documents: Array.isArray(payload.documents) ? payload.documents : [],
    storageConfigured: Boolean(payload.storageConfigured),
  };
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Unable to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadBeneficiaryDocumentViaApi(
  beneficiaryId: string,
  params: { documentType: BeneficiaryDocumentType; file: File }
): Promise<BeneficiaryDocumentRecord> {
  const contentBase64 = await readFileAsBase64(params.file);
  const res = await authorizedFetch(
    API_ENDPOINTS.beneficiaryDocuments(beneficiaryId),
    {
      method: 'POST',
      body: JSON.stringify({
        documentType: params.documentType,
        originalFilename: params.file.name,
        contentType: params.file.type,
        contentBase64,
      }),
    },
    { jsonBody: true }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to upload document.'));
  }
  const payload = (await res.json()) as { document: BeneficiaryDocumentRecord };
  return payload.document;
}

export async function downloadBeneficiaryDocumentViaApi(
  beneficiaryId: string,
  doc: BeneficiaryDocumentRecord
): Promise<void> {
  const res = await authorizedFetch(
    API_ENDPOINTS.beneficiaryDocumentDownload(beneficiaryId, doc.id),
    { method: 'GET' },
    { accept: '*/*' }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to download document.'));
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = doc.originalFilename || 'document';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export async function deleteBeneficiaryDocumentViaApi(
  beneficiaryId: string,
  docId: string
): Promise<void> {
  const res = await authorizedFetch(API_ENDPOINTS.beneficiaryDocumentById(beneficiaryId, docId), {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to delete document.'));
  }
}
