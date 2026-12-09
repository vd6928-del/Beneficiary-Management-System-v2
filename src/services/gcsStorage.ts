/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Storage } from '@google-cloud/storage';
import crypto from 'crypto';
import path from 'path';

const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

let storageClient: Storage | null = null;

function getStorageClient(): Storage {
  if (!storageClient) {
    storageClient = new Storage();
  }
  return storageClient;
}

export function getPrivateBucketName(): string | null {
  const raw = (process.env.GCS_BUCKET_NAME || '').trim();
  return raw.length > 0 ? raw : null;
}

export function isGcsConfigured(): boolean {
  return getPrivateBucketName() !== null;
}

function sanitizePathSegment(value: string, fallback = 'unknown'): string {
  const cleaned = value.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || fallback;
}

export function sanitizeUploadFilename(rawFilename: string): string {
  const base = path.posix.basename(String(rawFilename || '').replace(/\\/g, '/'));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '').slice(0, 140);
  return cleaned || `document_${Date.now()}`;
}

export function normalizeMimeType(rawMime: string): string {
  const lower = String(rawMime || '').trim().toLowerCase().split(';')[0].trim();
  if (lower === 'image/jpg') return 'image/jpeg';
  return lower;
}

export function isAllowedDocumentMimeType(mimeType: string): boolean {
  return ALLOWED_DOCUMENT_MIME_TYPES.has(normalizeMimeType(mimeType));
}

export function buildPrivateObjectPath(params: {
  ownerUid: string;
  beneficiaryId: string;
  docId: string;
  originalFilename: string;
}): string {
  const safeOwner = sanitizePathSegment(params.ownerUid, 'tenant');
  const safeBen = sanitizePathSegment(params.beneficiaryId, 'beneficiary');
  const safeDocId = sanitizePathSegment(params.docId, crypto.randomUUID());
  const safeFilename = sanitizeUploadFilename(params.originalFilename);
  const expectedPrefix = `tenants/${safeOwner}/beneficiaries/${safeBen}/`;
  const objectPath = `${expectedPrefix}${safeDocId}_${safeFilename}`;

  if (!objectPath.startsWith(expectedPrefix) || objectPath.includes('..')) {
    throw new Error('Invalid document storage path.');
  }
  return objectPath;
}

export async function uploadPrivateDocumentObject(params: {
  ownerUid: string;
  beneficiaryId: string;
  docId: string;
  originalFilename: string;
  contentType: string;
  buffer: Buffer;
}): Promise<{ bucketName: string; objectPath: string; contentType: string; sizeBytes: number; safeFilename: string }> {
  const bucketName = getPrivateBucketName();
  if (!bucketName) {
    throw new Error('Private Cloud Storage bucket (GCS_BUCKET_NAME) is not configured.');
  }

  const normalizedMime = normalizeMimeType(params.contentType);
  if (!isAllowedDocumentMimeType(normalizedMime)) {
    throw new Error('Unsupported file type. Allowed types: PDF, JPG, PNG, WEBP.');
  }

  if (!Buffer.isBuffer(params.buffer) || params.buffer.length === 0) {
    throw new Error('Document payload cannot be empty.');
  }
  if (params.buffer.length > MAX_DOCUMENT_BYTES) {
    throw new Error('Document exceeds the maximum allowed size of 10 MB.');
  }

  const safeFilename = sanitizeUploadFilename(params.originalFilename);
  const objectPath = buildPrivateObjectPath({
    ownerUid: params.ownerUid,
    beneficiaryId: params.beneficiaryId,
    docId: params.docId,
    originalFilename: safeFilename,
  });

  const bucket = getStorageClient().bucket(bucketName);
  const file = bucket.file(objectPath);

  try {
    // Strictly private object save (no public ACL, private bucket enforced)
    await file.save(params.buffer, {
      resumable: false,
      contentType: normalizedMime,
      metadata: {
        cacheControl: 'private, no-store, max-age=0',
        metadata: {
          ownerUid: params.ownerUid,
          beneficiaryId: params.beneficiaryId,
          docId: params.docId,
        },
      },
    });
  } catch (error) {
    console.error('Failed to upload document to Cloud Storage:', error);
    throw new Error('Failed to store document in private Cloud Storage.', { cause: error });
  }

  return {
    bucketName,
    objectPath,
    contentType: normalizedMime,
    sizeBytes: params.buffer.length,
    safeFilename,
  };
}

export async function openPrivateDocumentStream(params: {
  bucketName: string;
  objectPath: string;
}) {
  const configuredBucket = getPrivateBucketName();
  const bucketName = params.bucketName || configuredBucket;
  if (!bucketName) {
    throw new Error('Private Cloud Storage bucket (GCS_BUCKET_NAME) is not configured.');
  }
  if (configuredBucket && bucketName !== configuredBucket) {
    throw new Error('Storage bucket mismatch.');
  }
  if (!params.objectPath || params.objectPath.includes('..') || !params.objectPath.startsWith('tenants/')) {
    throw new Error('Invalid object path.');
  }

  const file = getStorageClient().bucket(bucketName).file(params.objectPath);
  try {
    const [exists] = await file.exists();
    if (!exists) {
      return null;
    }
    return file.createReadStream();
  } catch (error) {
    console.error('Failed to read document from Cloud Storage:', error);
    throw new Error('Unable to read document from private Cloud Storage.', { cause: error });
  }
}

export async function deletePrivateDocumentObject(params: {
  bucketName: string;
  objectPath: string;
}): Promise<void> {
  const configuredBucket = getPrivateBucketName();
  const bucketName = params.bucketName || configuredBucket;
  if (!bucketName || !params.objectPath || params.objectPath.includes('..') || !params.objectPath.startsWith('tenants/')) {
    return;
  }

  const file = getStorageClient().bucket(bucketName).file(params.objectPath);
  try {
    await file.delete({ ignoreNotFound: true });
  } catch (error) {
    console.error('Failed to delete document from Cloud Storage:', error);
    throw new Error('Failed to delete document from private Cloud Storage.', { cause: error });
  }
}
