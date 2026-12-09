/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { auth } from '../lib/firebase';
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
    const res = await fetch('/api/health', {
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

async function getBearerHeaders(includeJsonContentType = true): Promise<HeadersInit> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Authentication required. Please sign in again.');
  }
  const token = await currentUser.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    if (body?.error && typeof body.error === 'string') {
      return body.error;
    }
  } catch {
    // Ignore non-JSON error body
  }
  return fallback;
}

export async function syncBackendAuth(): Promise<boolean> {
  const caps = await getBackendCapabilities();
  if (!caps.sqlConnected) return false;
  if (!auth.currentUser) return false;

  const res = await fetch('/api/auth/sync', {
    method: 'POST',
    headers: await getBearerHeaders(true),
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to sync user profile with server.'));
  }
  return true;
}

export async function fetchBeneficiariesFromApi(): Promise<Beneficiary[]> {
  const res = await fetch('/api/beneficiaries', {
    method: 'GET',
    headers: await getBearerHeaders(false),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to load beneficiaries.'));
  }
  const payload = (await res.json()) as { beneficiaries?: Beneficiary[] };
  return Array.isArray(payload.beneficiaries) ? payload.beneficiaries : [];
}

export async function createBeneficiaryViaApi(record: Beneficiary): Promise<Beneficiary> {
  const res = await fetch('/api/beneficiaries', {
    method: 'POST',
    headers: await getBearerHeaders(true),
    body: JSON.stringify(record),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to save beneficiary.'));
  }
  const payload = (await res.json()) as { beneficiary: Beneficiary };
  return payload.beneficiary;
}

export async function updateBeneficiaryViaApi(record: Beneficiary): Promise<Beneficiary> {
  const res = await fetch(`/api/beneficiaries/${encodeURIComponent(record.id)}`, {
    method: 'PUT',
    headers: await getBearerHeaders(true),
    body: JSON.stringify(record),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to update beneficiary.'));
  }
  const payload = (await res.json()) as { beneficiary: Beneficiary };
  return payload.beneficiary;
}

export async function deleteBeneficiaryViaApi(id: string): Promise<void> {
  const res = await fetch(`/api/beneficiaries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: await getBearerHeaders(false),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to delete beneficiary.'));
  }
}

export async function listBeneficiaryDocumentsViaApi(
  beneficiaryId: string
): Promise<{ documents: BeneficiaryDocumentRecord[]; storageConfigured: boolean }> {
  const res = await fetch(
    `/api/beneficiaries/${encodeURIComponent(beneficiaryId)}/documents`,
    {
      method: 'GET',
      headers: await getBearerHeaders(false),
    }
  );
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
  const res = await fetch(
    `/api/beneficiaries/${encodeURIComponent(beneficiaryId)}/documents`,
    {
      method: 'POST',
      headers: await getBearerHeaders(true),
      body: JSON.stringify({
        documentType: params.documentType,
        originalFilename: params.file.name,
        contentType: params.file.type,
        contentBase64,
      }),
    }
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
  const res = await fetch(
    `/api/beneficiaries/${encodeURIComponent(beneficiaryId)}/documents/${encodeURIComponent(doc.id)}/download`,
    {
      method: 'GET',
      headers: await getBearerHeaders(false),
    }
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
  const res = await fetch(
    `/api/beneficiaries/${encodeURIComponent(beneficiaryId)}/documents/${encodeURIComponent(docId)}`,
    {
      method: 'DELETE',
      headers: await getBearerHeaders(false),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to delete document.'));
  }
}
