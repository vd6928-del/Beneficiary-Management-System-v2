/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  deleteBeneficiaryDocumentViaApi,
  downloadBeneficiaryDocumentViaApi,
  getBackendCapabilities,
  listBeneficiaryDocumentsViaApi,
  uploadBeneficiaryDocumentViaApi,
  type BeneficiaryDocumentRecord,
  type BeneficiaryDocumentType,
} from '../services/beneficiaryApi';
import { Download, FileText, Trash2, UploadCloud } from 'lucide-react';

interface BeneficiaryDocumentsPanelProps {
  beneficiaryId: string;
  canModify: boolean;
}

const DOC_TYPE_LABELS: Record<BeneficiaryDocumentType, string> = {
  aadhaar_card: 'Aadhaar Card',
  category_certificate: 'Category Certificate',
  farmer_photo: 'Farmer Photo',
  supporting_document: 'Supporting Document',
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function BeneficiaryDocumentsPanel({
  beneficiaryId,
  canModify,
}: BeneficiaryDocumentsPanelProps) {
  const [sqlAvailable, setSqlAvailable] = useState<boolean | null>(null);
  const [storageConfigured, setStorageConfigured] = useState(false);
  const [documents, setDocuments] = useState<BeneficiaryDocumentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [docType, setDocType] = useState<BeneficiaryDocumentType>('aadhaar_card');
  const [error, setError] = useState<string | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const caps = await getBackendCapabilities();
      setSqlAvailable(caps.sqlConnected);
      setStorageConfigured(caps.storageConfigured);
      if (!caps.sqlConnected) {
        setDocuments([]);
        return;
      }
      const res = await listBeneficiaryDocumentsViaApi(beneficiaryId);
      setDocuments(res.documents);
      setStorageConfigured(res.storageConfigured);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load documents.');
    } finally {
      setLoading(false);
    }
  }, [beneficiaryId]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  if (sqlAvailable === false) {
    return null;
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setError('Document exceeds the 10 MB maximum file size limit.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const uploaded = await uploadBeneficiaryDocumentViaApi(beneficiaryId, {
        documentType: docType,
        file,
      });
      setDocuments((prev) => [uploaded, ...prev]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to upload document.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (doc: BeneficiaryDocumentRecord) => {
    setDownloadingId(doc.id);
    setError(null);
    try {
      await downloadBeneficiaryDocumentViaApi(beneficiaryId, doc);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to download document.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (doc: BeneficiaryDocumentRecord) => {
    if (!window.confirm(`Delete "${doc.originalFilename}"?`)) return;
    setError(null);
    try {
      await deleteBeneficiaryDocumentViaApi(beneficiaryId, doc.id);
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    }
  };

  return (
    <div className="mt-5 pt-5 border-t border-slate-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-emerald-600" />
            <span>Beneficiary Documents</span>
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Private access-controlled document vault (PDF, JPG, PNG, WEBP up to 10 MB).
          </p>
        </div>

        {canModify && storageConfigured && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as BeneficiaryDocumentType)}
              className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700"
              disabled={uploading}
            >
              {(Object.keys(DOC_TYPE_LABELS) as BeneficiaryDocumentType[]).map((key) => (
                <option key={key} value={key}>
                  {DOC_TYPE_LABELS[key]}
                </option>
              ))}
            </select>
            <label className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition">
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={uploading}
                onChange={handleFileChange}
              />
            </label>
          </div>
        )}
      </div>

      {!storageConfigured && sqlAvailable && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Private document storage is not configured on this server yet.
        </p>
      )}

      {error && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 font-medium">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-xs text-slate-400">Loading documents...</p>
      ) : documents.length === 0 ? (
        <p className="text-xs text-slate-400 italic">No documents uploaded for this beneficiary.</p>
      ) : (
        <div className="space-y-2">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-slate-800 truncate">
                    {doc.originalFilename}
                  </span>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                    {DOC_TYPE_LABELS[doc.documentType as BeneficiaryDocumentType] || doc.documentType}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {formatFileSize(doc.sizeBytes)} · Uploaded by {doc.uploadedByEmail}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownload(doc)}
                  disabled={downloadingId === doc.id || !storageConfigured}
                  className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-slate-200 text-slate-700 hover:text-blue-700 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingId === doc.id ? 'Downloading...' : 'Download'}</span>
                </button>
                {canModify && (
                  <button
                    type="button"
                    onClick={() => handleDelete(doc)}
                    className="p-1.5 bg-white hover:bg-rose-50 border border-slate-200 text-slate-500 hover:text-rose-700 rounded-lg transition"
                    title="Delete Document"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
