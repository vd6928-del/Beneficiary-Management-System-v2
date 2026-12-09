/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import {
  closeDatabasePool,
  initDatabase,
  isSqlConfigured,
  pool,
} from './src/db/sqlPool.ts';
import {
  canModifyBeneficiaryRow,
  createBeneficiaryDocumentRecord,
  createBeneficiaryForActor,
  deleteBeneficiaryDocumentRecord,
  deleteBeneficiaryForActor,
  getBeneficiaryDocumentForActor,
  getBeneficiaryForActor,
  HttpStatusError,
  listBeneficiariesForActor,
  listBeneficiaryDocumentsForActor,
  serializeBeneficiaryRow,
  updateBeneficiaryForActor,
} from './src/db/beneficiariesSql.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  deletePrivateDocumentObject,
  isAllowedDocumentMimeType,
  isGcsConfigured,
  MAX_DOCUMENT_BYTES,
  normalizeMimeType,
  openPrivateDocumentStream,
  sanitizeUploadFilename,
  uploadPrivateDocumentObject,
} from './src/services/gcsStorage.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_DOCUMENT_TYPES = new Set([
  'aadhaar_card',
  'category_certificate',
  'farmer_photo',
  'supporting_document',
]);

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '16mb' }));

// Handle malformed JSON or oversized upload bodies cleanly
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Request payload exceeds maximum allowed size (10 MB file limit).' });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  next(err);
});

function handleRouteError(res: Response, error: unknown, fallbackMessage: string): void {
  if (error instanceof HttpStatusError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error(fallbackMessage, error);
  res.status(500).json({ error: fallbackMessage });
}

function decodeBase64DocumentPayload(raw: unknown): Buffer {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new HttpStatusError(400, 'Document file payload is required.');
  }
  const stripped = raw.trim().replace(/^data:[^;]+;base64,/i, '');
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(stripped)) {
    throw new HttpStatusError(400, 'Invalid base64 document payload.');
  }
  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    throw new HttpStatusError(400, 'Uploaded document cannot be empty.');
  }
  if (buffer.length > MAX_DOCUMENT_BYTES) {
    throw new HttpStatusError(413, 'Document exceeds the maximum allowed size of 10 MB.');
  }
  return buffer;
}

function matchesExpectedMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

// Public health check for Cloud Run / container probes (never exposes DB secrets or host)
app.get('/api/health', async (_req, res) => {
  let database: 'connected' | 'not_configured' | 'unavailable' = 'not_configured';
  if (isSqlConfigured()) {
    try {
      await pool.query('SELECT 1');
      database = 'connected';
    } catch {
      database = 'unavailable';
    }
  }
  res.json({
    status: 'ok',
    backend: 'cloudsql-postgres-gcs',
    database,
    storageConfigured: isGcsConfigured(),
  });
});

// Sync verified Firebase user profile & permissions in Cloud SQL users table
app.post('/api/auth/sync', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ actor: req.actor });
});

// Beneficiary Directory routes backed by Cloud SQL PostgreSQL with owner_uid / role / village enforcement
app.get('/api/beneficiaries', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const village = typeof req.query.village === 'string' ? req.query.village : undefined;
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const records = await listBeneficiariesForActor(req.actor!, { village, projectId, search });
    res.json({ beneficiaries: records });
  } catch (error) {
    handleRouteError(res, error, 'Failed to list beneficiaries.');
  }
});

app.get('/api/beneficiaries/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const row = await getBeneficiaryForActor(req.actor!, req.params.id);
    res.json({ beneficiary: serializeBeneficiaryRow(row) });
  } catch (error) {
    handleRouteError(res, error, 'Failed to retrieve beneficiary.');
  }
});

app.post('/api/beneficiaries', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const created = await createBeneficiaryForActor(req.actor!, body);
    res.status(201).json({ beneficiary: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create beneficiary.');
  }
});

app.put('/api/beneficiaries/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const updated = await updateBeneficiaryForActor(req.actor!, req.params.id, body);
    res.json({ beneficiary: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update beneficiary.');
  }
});

app.delete('/api/beneficiaries/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { deletedDocs } = await deleteBeneficiaryForActor(req.actor!, req.params.id);
    // Best-effort cleanup of private Cloud Storage document objects tied to deleted beneficiary
    await Promise.allSettled(
      deletedDocs.map((doc) =>
        deletePrivateDocumentObject({
          bucketName: doc.gcsBucket,
          objectPath: doc.gcsObjectPath,
        })
      )
    );
    res.json({ deleted: true, id: req.params.id });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete beneficiary.');
  }
});

// Private-bucket Cloud Storage document routes (never return public URLs; stream only after auth + scope checks)
app.get('/api/beneficiaries/:id/documents', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const documents = await listBeneficiaryDocumentsForActor(req.actor!, req.params.id);
    res.json({ documents, storageConfigured: isGcsConfigured() });
  } catch (error) {
    handleRouteError(res, error, 'Failed to list beneficiary documents.');
  }
});

app.post('/api/beneficiaries/:id/documents', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const beneficiary = await getBeneficiaryForActor(req.actor!, req.params.id);
    if (!canModifyBeneficiaryRow(req.actor!, beneficiary)) {
      throw new HttpStatusError(403, 'Access denied: You cannot upload documents for this beneficiary.');
    }

    if (!isGcsConfigured()) {
      throw new HttpStatusError(
        503,
        'Private Cloud Storage bucket (GCS_BUCKET_NAME) is not configured on the server.'
      );
    }

    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const rawDocType = typeof body.documentType === 'string' ? body.documentType.trim() : 'supporting_document';
    const documentType = ALLOWED_DOCUMENT_TYPES.has(rawDocType) ? rawDocType : 'supporting_document';
    const rawFilename = typeof body.originalFilename === 'string' ? body.originalFilename : 'document';
    const rawMime = typeof body.contentType === 'string' ? body.contentType : '';
    const normalizedMime = normalizeMimeType(rawMime);

    if (!isAllowedDocumentMimeType(normalizedMime)) {
      throw new HttpStatusError(400, 'Unsupported file type. Allowed types: PDF, JPG, PNG, WEBP.');
    }

    const buffer = decodeBase64DocumentPayload(body.contentBase64);
    if (!matchesExpectedMagicBytes(buffer, normalizedMime)) {
      throw new HttpStatusError(
        400,
        'File contents do not match the declared document type.'
      );
    }

    const docId = crypto.randomUUID();
    const ownerUid = beneficiary.ownerUid?.trim() || req.actor!.ownerUid;

    const uploaded = await uploadPrivateDocumentObject({
      ownerUid,
      beneficiaryId: beneficiary.id,
      docId,
      originalFilename: rawFilename,
      contentType: normalizedMime,
      buffer,
    });

    try {
      const record = await createBeneficiaryDocumentRecord({
        id: docId,
        beneficiaryId: beneficiary.id,
        ownerUid,
        uploadedByUid: req.actor!.uid,
        uploadedByEmail: req.actor!.email,
        uploadedByRole: req.actor!.role,
        village: beneficiary.village,
        documentType,
        originalFilename: uploaded.safeFilename,
        contentType: uploaded.contentType,
        sizeBytes: uploaded.sizeBytes,
        gcsBucket: uploaded.bucketName,
        gcsObjectPath: uploaded.objectPath,
      });

      res.status(201).json({ document: record });
    } catch (dbErr) {
      await deletePrivateDocumentObject({
        bucketName: uploaded.bucketName,
        objectPath: uploaded.objectPath,
      }).catch(() => undefined);
      throw dbErr;
    }
  } catch (error) {
    handleRouteError(res, error, 'Failed to upload beneficiary document.');
  }
});

app.get(
  '/api/beneficiaries/:id/documents/:docId/download',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const { document } = await getBeneficiaryDocumentForActor(
        req.actor!,
        req.params.id,
        req.params.docId
      );

      if (!isGcsConfigured()) {
        throw new HttpStatusError(
          503,
          'Private Cloud Storage bucket (GCS_BUCKET_NAME) is not configured on the server.'
        );
      }

      const stream = await openPrivateDocumentStream({
        bucketName: document.gcsBucket,
        objectPath: document.gcsObjectPath,
      });

      if (!stream) {
        throw new HttpStatusError(404, 'Document binary was not found in private Cloud Storage.');
      }

      const downloadName = sanitizeUploadFilename(document.originalFilename);
      res.setHeader('Content-Type', document.contentType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      stream.on('error', (streamErr) => {
        console.error('Private GCS document stream failed:', streamErr);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to stream document from Cloud Storage.' });
        } else {
          res.destroy(streamErr);
        }
      });

      stream.pipe(res);
    } catch (error) {
      handleRouteError(res, error, 'Failed to download beneficiary document.');
    }
  }
);

app.delete(
  '/api/beneficiaries/:id/documents/:docId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const { beneficiary, document } = await getBeneficiaryDocumentForActor(
        req.actor!,
        req.params.id,
        req.params.docId
      );

      if (!canModifyBeneficiaryRow(req.actor!, beneficiary)) {
        throw new HttpStatusError(403, 'Access denied: You cannot delete documents for this beneficiary.');
      }

      await deletePrivateDocumentObject({
        bucketName: document.gcsBucket,
        objectPath: document.gcsObjectPath,
      });
      await deleteBeneficiaryDocumentRecord(document.id);

      res.json({ deleted: true, id: document.id });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete beneficiary document.');
    }
  }
);

// Guard any unknown /api/* route so it returns JSON 404 instead of index.html
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (isSqlConfigured()) {
    await initDatabase();
  }

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath, { maxAge: '1h', index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portal server running on http://0.0.0.0:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      void closeDatabasePool()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((error) => {
  console.error('Fatal server startup error:', error);
  process.exit(1);
});
