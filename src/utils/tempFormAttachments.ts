/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface TempFormAttachmentPayload {
  __attachment: true;
  kind: 'photo' | 'document';
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

export const ALLOWED_PHOTO_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
  'application/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_DOCUMENT_EXT_RE = /\.(pdf|doc|docx|xls|xlsx|csv|txt|jpg|jpeg|png|webp)$/i;
const ALLOWED_PHOTO_EXT_RE = /\.(jpg|jpeg|png|webp|gif)$/i;

export const MAX_PHOTO_RAW_BYTES = 10 * 1024 * 1024; // 10 MB before client optimization
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB max document attachment

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function sanitizeAttachmentFileName(raw: string, fallback = 'attachment'): string {
  const cleaned = String(raw || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .trim()
    .slice(0, 140);
  return cleaned || fallback;
}

function isSafeDataUrl(dataUrl: string, kind: 'photo' | 'document'): boolean {
  if (typeof dataUrl !== 'string') return false;
  const match = dataUrl.match(/^data:([a-zA-Z0-9.+/-]+);base64,/);
  if (!match) return false;
  const mime = match[1].toLowerCase();
  if (kind === 'photo') {
    return ALLOWED_PHOTO_MIME_TYPES.has(mime);
  }
  return ALLOWED_DOCUMENT_MIME_TYPES.has(mime) || mime === 'application/octet-stream';
}

export function serializeTempFormAttachment(att: TempFormAttachmentPayload): string {
  return JSON.stringify({
    __attachment: true,
    kind: att.kind,
    name: sanitizeAttachmentFileName(att.name),
    mimeType: att.mimeType,
    size: att.size,
    dataUrl: att.dataUrl,
  });
}

export function parseTempFormAttachment(value: unknown): TempFormAttachmentPayload | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') || !trimmed.includes('"__attachment"')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<TempFormAttachmentPayload>;
    if (
      parsed &&
      parsed.__attachment === true &&
      (parsed.kind === 'photo' || parsed.kind === 'document') &&
      typeof parsed.name === 'string' &&
      typeof parsed.dataUrl === 'string' &&
      isSafeDataUrl(parsed.dataUrl, parsed.kind)
    ) {
      return {
        __attachment: true,
        kind: parsed.kind,
        name: sanitizeAttachmentFileName(parsed.name, parsed.kind === 'photo' ? 'photo.jpg' : 'document'),
        mimeType: typeof parsed.mimeType === 'string' ? parsed.mimeType : 'application/octet-stream',
        size: typeof parsed.size === 'number' && Number.isFinite(parsed.size) ? parsed.size : 0,
        dataUrl: parsed.dataUrl,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function formatAttachmentDisplayName(value: unknown): string {
  const att = parseTempFormAttachment(value);
  if (att) {
    return att.size > 0 ? `${att.name} (${formatFileSize(att.size)})` : att.name;
  }
  if (value === undefined || value === null) return '';
  return String(value);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const base64Len = dataUrl.length - commaIdx - 1;
  return Math.max(0, Math.floor((base64Len * 3) / 4));
}

function compressImageDataUrl(rawDataUrl: string, mimeType: string): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve) => {
    if (mimeType === 'image/gif') {
      resolve({ dataUrl: rawDataUrl, mimeType });
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 1400;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: rawDataUrl, mimeType });
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const targetMime = mimeType === 'image/png' && estimateBase64Bytes(rawDataUrl) < 250 * 1024
          ? 'image/png'
          : 'image/jpeg';
        const compressed = canvas.toDataURL(targetMime, 0.78);
        if (compressed.length < rawDataUrl.length || width !== img.width || height !== img.height) {
          resolve({ dataUrl: compressed, mimeType: targetMime });
        } else {
          resolve({ dataUrl: rawDataUrl, mimeType });
        }
      } catch {
        resolve({ dataUrl: rawDataUrl, mimeType });
      }
    };
    img.onerror = () => resolve({ dataUrl: rawDataUrl, mimeType });
    img.src = rawDataUrl;
  });
}

export async function readAndOptimizePhotoFile(file: File): Promise<TempFormAttachmentPayload> {
  const mime = (file.type || '').toLowerCase();
  const validMime = ALLOWED_PHOTO_MIME_TYPES.has(mime);
  const validExt = ALLOWED_PHOTO_EXT_RE.test(file.name);
  if (!validMime && !validExt) {
    throw new Error('Only JPG, PNG, WEBP, or GIF photos are supported.');
  }
  if (file.size > MAX_PHOTO_RAW_BYTES) {
    throw new Error('Photo file is too large (max 10 MB allowed).');
  }
  const rawDataUrl = await readFileAsDataUrl(file);
  const resolvedMime = validMime ? mime : 'image/jpeg';
  const optimized = await compressImageDataUrl(rawDataUrl, resolvedMime);
  const finalSize = estimateBase64Bytes(optimized.dataUrl);
  if (finalSize > 4 * 1024 * 1024) {
    throw new Error('Optimized photo is still larger than 4 MB. Please choose a smaller photo.');
  }
  return {
    __attachment: true,
    kind: 'photo',
    name: sanitizeAttachmentFileName(file.name, 'photo.jpg'),
    mimeType: optimized.mimeType,
    size: finalSize,
    dataUrl: optimized.dataUrl,
  };
}

export async function readDocumentAttachmentFile(file: File): Promise<TempFormAttachmentPayload> {
  const mime = (file.type || '').toLowerCase();
  const validMime = mime ? ALLOWED_DOCUMENT_MIME_TYPES.has(mime) : false;
  const validExt = ALLOWED_DOCUMENT_EXT_RE.test(file.name);
  if (!validMime && !validExt) {
    throw new Error('Supported documents: PDF, DOC, DOCX, XLS, XLSX, CSV, TXT, or JPG/PNG/WEBP.');
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error('Document exceeds maximum 5 MB limit.');
  }
  if (file.size === 0) {
    throw new Error('Selected document file is empty.');
  }
  let dataUrl = await readFileAsDataUrl(file);
  let resolvedMime = mime || 'application/octet-stream';
  if (ALLOWED_PHOTO_MIME_TYPES.has(resolvedMime)) {
    const optimized = await compressImageDataUrl(dataUrl, resolvedMime);
    dataUrl = optimized.dataUrl;
    resolvedMime = optimized.mimeType;
  }
  return {
    __attachment: true,
    kind: 'document',
    name: sanitizeAttachmentFileName(file.name, 'document'),
    mimeType: resolvedMime,
    size: estimateBase64Bytes(dataUrl) || file.size,
    dataUrl,
  };
}

export function downloadTempFormAttachment(att: TempFormAttachmentPayload): void {
  try {
    const [header, base64Body] = att.dataUrl.split(',');
    const mimeMatch = header?.match(/data:([^;]+);base64/);
    const mimeType = mimeMatch?.[1] || att.mimeType || 'application/octet-stream';
    const binaryString = atob(base64Body || '');
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = sanitizeAttachmentFileName(att.name, att.kind === 'photo' ? 'photo.jpg' : 'document');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch (err) {
    console.error('Attachment download failed:', err);
  }
}
