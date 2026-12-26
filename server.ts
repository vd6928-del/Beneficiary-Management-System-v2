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
  extractSqlErrorCode,
  isSqlConfigured,
  isTransientSqlError,
  pool,
} from './src/db/sqlPool.ts';
import {
  canModifyBeneficiaryRow,
  createBeneficiaryDocumentRecord,
  createBeneficiaryFamilyBatchForActor,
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
import {
  activateAssignedRoleSql,
  activateOwnAdminSql,
  backfillLegacyTenantOwnershipSql,
  deleteRoleInvitationSql,
  getAuthSessionSql,
  inviteOrUpdateUserRoleSql,
  listAuditLogsForActorSql,
  listInvitationsForActorSql,
  listUsersForActorSql,
  recordAuditLogSql,
  removeProjectFromUserAssignmentSql,
  syncProjectAssignmentToUserSql,
  touchUserLoginSql,
  updateTeamMemberAccessControlsSql,
  updateUserSecurityProfileSql,
} from './src/db/adminSql.ts';
import {
  addDropdownOptionSql,
  addProjectLocationsBatchSql,
  addProjectLocationSql,
  addProjectTeamMemberSql,
  archiveCustomFormSql,
  bulkCreateCustomFormSubmissionsSql,
  createCustomFormSql,
  createCustomFormSubmissionSql,
  createLocationDirectoryBatchSql,
  createLocationDirectorySql,
  createOfficeSql,
  createOrgOfficeLocationsBatchSql,
  createOrgOfficeLocationSql,
  createOrganizationSql,
  createProjectSql,
  deleteCustomFormSql,
  deleteCustomFormSubmissionSql,
  deleteDropdownOptionSql,
  deleteLocationDirectorySql,
  deleteOfficeSql,
  deleteOrgOfficeLocationSql,
  deleteOrganizationSql,
  deleteProjectLocationSql,
  deleteProjectSql,
  deleteProjectTeamMemberSql,
  getCustomFormByIdSql,
  listCustomFormsWithCountsSql,
  listCustomFormSubmissionsSql,
  listDropdownOptionsSql,
  listLocationDirectorySql,
  listOfficesSql,
  listOrgOfficeLocationsSql,
  listOrganizationsSql,
  listProjectLocationsSql,
  listProjectsBundleSql,
  listProjectTeamSql,
  restoreCustomFormSql,
  syncUserAssignmentToProjectTeamsSql,
  updateCustomFormSql,
  updateLocationDirectorySql,
  updateOfficeSql,
  updateOrgOfficeLocationSql,
  updateOrganizationSql,
  updateProjectLocationSql,
  updateProjectSql,
  updateProjectTeamMemberSql,
} from './src/db/portalSql.ts';
import {
  createModuleRecordSql,
  deleteModuleRecordSql,
  isValidAnyModule,
  listAllModulesForActorSql,
  listModuleRecordsSql,
  receivePurchaseOrderGrnSql,
  seedAllModulesSql,
  updateModuleRecordSql,
} from './src/db/formsSql.ts';
import {
  createDashboardConfigSql,
  deleteDashboardConfigSql,
  getMyDashboardInsightsSql,
  getMyDashboardOverviewSql,
  listDashboardConfigsSql,
  runMyDashboardExplorerSql,
  updateDashboardConfigSql,
} from './src/db/dashboardSql.ts';
import {
  deleteRainfallStationSetupSql,
  listRainfallStationSetupsSql,
  updateRainfallStationSetupSql,
  upsertRainfallStationSetupSql,
} from './src/db/rainfallStationsSql.ts';
import {
  generateOwnerPasswordResetSql,
  getOwnerOverviewSql,
  listOwnerLoginHistoryAndAuditSql,
  listOwnerUsersSql,
  recordLoginEventSql,
  setOwnerOrganizationStatusSql,
  setOwnerUserStatusSql,
} from './src/db/ownerSql.ts';
import {
  getPlatformUiConfigSql,
  resetPlatformUiConfigSql,
  updatePlatformUiConfigSql,
} from './src/db/uiConfigSql.ts';
import {
  bumpSchemaVersionSql,
  getSystemVersionSql,
  syncServerBuildVersionOnStartup,
} from './src/db/schemaVersionSql.ts';
import {
  registerSseClient,
  writeSseVersionEvent,
  type SystemChangeKind,
} from './src/services/versionBroadcast.ts';
import {
  requireAuth,
  requireFirebaseUser,
  requireSuperAdmin,
  type AuthRequest,
} from './src/middleware/auth.ts';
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
import type { ModuleKey } from './src/types.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_DOCUMENT_TYPES = new Set([
  'aadhaar_card',
  'category_certificate',
  'farmer_photo',
  'supporting_document',
]);

const DEFAULT_ALLOWED_ORIGINS = [
  'https://beneficiary-management-system-v2-git-33141225126.asia-southeast1.run.app',
  'https://sustainableagriculture.web.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

const AISTUDIO_ORIGIN_PATTERN =
  /^https:\/\/ais-(dev|pre)-[a-z0-9-]+(\.[a-z0-9-]+)+\.run\.app$/i;

function buildConfiguredOriginsSet(): Set<string> {
  const out = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  const envLists = [
    process.env.CORS_ALLOWED_ORIGINS,
    process.env.CORS_ALLOWED_ORIGIN,
    process.env.APP_URL,
  ];
  for (const rawList of envLists) {
    if (!rawList) continue;
    for (const entry of rawList.split(',')) {
      const clean = entry.trim().replace(/\/+$/, '');
      if (!clean || clean === '*') continue;
      if (/^https?:\/\//i.test(clean)) {
        out.add(clean);
      }
    }
  }
  return out;
}

const CONFIGURED_ALLOWED_ORIGINS = buildConfiguredOriginsSet();

function resolveAllowedOrigin(req: Request): string | null {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string') {
    return null;
  }
  const normalized = originHeader.trim().replace(/\/+$/, '');
  if (CONFIGURED_ALLOWED_ORIGINS.has(normalized)) {
    return normalized;
  }
  if (AISTUDIO_ORIGIN_PATTERN.test(normalized)) {
    return normalized;
  }
  const host = req.get('x-forwarded-host') || req.get('host');
  if (host) {
    const cleanHost = host.split(',')[0].trim();
    if (normalized === `https://${cleanHost}` || normalized === `http://${cleanHost}`) {
      return normalized;
    }
  }
  return null;
}

function getBodyObject(req: Request): Record<string, unknown> {
  return req.body && typeof req.body === 'object' && !Array.isArray(req.body)
    ? (req.body as Record<string, unknown>)
    : {};
}

function parseCsvQuery(val: unknown): string[] | null {
  if (typeof val !== 'string' || !val.trim()) return null;
  const list = val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : null;
}

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use('/api', (req, res, next) => {
  res.setHeader('Vary', 'Origin');
  const allowedOrigin = resolveAllowedOrigin(req);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') {
    if (req.headers.origin && !allowedOrigin) {
      res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
      return;
    }
    res.status(204).end();
    return;
  }
  next();
});

app.use(express.json({ limit: '25mb' }));

// Handle malformed JSON or oversized upload bodies cleanly
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (err?.type === 'entity.too.large') {
    res
      .status(413)
      .json({ error: 'Request payload exceeds maximum allowed size (25 MB total limit).' });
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
  const code = extractSqlErrorCode(error);
  console.error(fallbackMessage, error);
  if (code === '42P01' || code === '42703') {
    res.status(503).json({
      error:
        'Cloud SQL database tables or columns are not initialized yet. Grant CREATE/ALTER permissions on schema public (or run schema setup) and retry.',
    });
    return;
  }
  if (code === '42501') {
    res.status(503).json({
      error:
        'Cloud SQL permission denied: database user lacks required SELECT/INSERT/UPDATE/CREATE privileges on public schema.',
    });
    return;
  }
  if (
    code === '28P01' ||
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    isTransientSqlError(error)
  ) {
    res.status(503).json({
      error:
        'Cloud SQL connection was temporarily interrupted. Please retry in a moment.',
    });
    return;
  }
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
  const versionInfo = await getSystemVersionSql().catch(() => null);
  res.json({
    status: 'ok',
    backend: 'cloudsql-postgres-gcs',
    database,
    storageConfigured: isGcsConfigured(),
    schemaVersion: versionInfo?.schemaVersion ?? 1,
    appVersion: versionInfo?.appVersion ?? '1.0.0',
  });
});

// Public non-sensitive schema & deploy version metadata for real-time live refresh
app.get('/api/system/version', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const version = await getSystemVersionSql();
    res.json(version);
  } catch {
    res.status(503).json({ error: 'Version metadata unavailable.' });
  }
});

// Server-Sent Events stream for real-time schema/dropdown/deploy notifications (no reload needed)
app.get('/api/system/events', async (_req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  registerSseClient(res);

  try {
    const snapshot = await getSystemVersionSql();
    writeSseVersionEvent(res, snapshot);
  } catch {
    res.write(': init\n\n');
  }
});

// Protected endpoint for Platform Owner / deploy scripts to bump schema_version & notify browsers
app.post(
  '/api/owner/schema-version/bump',
  requireSuperAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const body = getBodyObject(req);
      const allowedKinds: SystemChangeKind[] = [
        'schema',
        'column',
        'dropdown',
        'location',
        'custom_form',
        'deploy',
      ];
      const requestedKind = typeof body.kind === 'string' ? body.kind.trim() : 'schema';
      const kind: SystemChangeKind = allowedKinds.includes(requestedKind as SystemChangeKind)
        ? (requestedKind as SystemChangeKind)
        : 'schema';
      const summary =
        typeof body.summary === 'string' && body.summary.trim()
          ? body.summary.trim()
          : `Platform ${kind} update applied.`;
      const topics = Array.isArray(body.topics)
        ? body.topics.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        : kind === 'dropdown'
          ? ['dropdown_options']
          : kind === 'location'
            ? ['location_directory']
            : kind === 'custom_form'
              ? ['custom_forms']
              : ['dropdown_options', 'ui_config'];
      const appVersion =
        typeof body.appVersion === 'string' && body.appVersion.trim()
          ? body.appVersion.trim()
          : undefined;
      const buildId =
        typeof body.buildId === 'string' && body.buildId.trim()
          ? body.buildId.trim()
          : undefined;

      const updated = await bumpSchemaVersionSql({
        kind,
        summary,
        topics,
        updatedByEmail: req.actor?.email || 'owner',
        appVersion,
        buildId,
      });
      res.json(updated);
    } catch (error) {
      handleRouteError(res, error, 'Failed to bump schema version.');
    }
  }
);

// ======================= AUTH & SESSION ROUTES =======================

app.get('/api/auth/session', requireFirebaseUser, async (req: AuthRequest, res: Response) => {
  try {
    const preferredOwnerUid =
      typeof req.query.ownerAdminUid === 'string' ? req.query.ownerAdminUid : undefined;
    const session = await getAuthSessionSql(req.user!, preferredOwnerUid);
    res.json(session);
  } catch (error) {
    handleRouteError(res, error, 'Failed to check user session.');
  }
});

app.post('/api/auth/sync', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ actor: req.actor });
});

function extractClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 100);
  }
  return (req.ip || req.socket?.remoteAddress || '').slice(0, 100);
}

const failureLogRateBucket = new Map<string, { count: number; resetAt: number }>();
function checkFailureLogRateLimit(ip: string): boolean {
  const key = ip || 'unknown';
  const now = Date.now();
  const entry = failureLogRateBucket.get(key);
  if (!entry || now > entry.resetAt) {
    failureLogRateBucket.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 25) return false;
  entry.count += 1;
  return true;
}

app.post('/api/auth/touch-login', requireFirebaseUser, async (req: AuthRequest, res: Response) => {
  try {
    const body = getBodyObject(req);
    const profile = await touchUserLoginSql(req.user!, body);
    const signInProvider = req.user?.firebase?.sign_in_provider;
    const authMethod =
      signInProvider === 'google.com'
        ? 'google'
        : body.authMethod === 'session'
          ? 'session'
          : 'password';
    void recordLoginEventSql({
      userUid: profile.uid,
      email: profile.email,
      displayName: profile.displayName,
      role: profile.role,
      ownerUid: profile.ownerAdminUid || profile.uid,
      organizationId: profile.organizationId || null,
      organizationName: profile.organizationName || '',
      status: 'Success',
      authMethod,
      ipAddress: extractClientIp(req),
      userAgent: String(req.headers['user-agent'] || ''),
    });
    res.json({ profile });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update login session.');
  }
});

app.post(
  '/api/auth/activate-own-admin',
  requireFirebaseUser,
  async (req: AuthRequest, res: Response) => {
    try {
      const profile = await activateOwnAdminSql(req.user!, getBodyObject(req));
      const signInProvider = req.user?.firebase?.sign_in_provider;
      void recordLoginEventSql({
        userUid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        role: profile.role,
        ownerUid: profile.ownerAdminUid || profile.uid,
        organizationId: profile.organizationId || null,
        organizationName: profile.organizationName || '',
        status: 'Success',
        authMethod: signInProvider === 'google.com' ? 'google' : 'password',
        ipAddress: extractClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Failed to activate own Admin account.');
    }
  }
);

app.post(
  '/api/auth/activate-assigned-role',
  requireFirebaseUser,
  async (req: AuthRequest, res: Response) => {
    try {
      const profile = await activateAssignedRoleSql(req.user!, getBodyObject(req));
      const signInProvider = req.user?.firebase?.sign_in_provider;
      void recordLoginEventSql({
        userUid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        role: profile.role,
        ownerUid: profile.ownerAdminUid || profile.uid,
        organizationId: profile.organizationId || null,
        organizationName: profile.organizationName || '',
        status: 'Success',
        authMethod: signInProvider === 'google.com' ? 'google' : 'password',
        ipAddress: extractClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
      });
      res.json({ profile });
    } catch (error) {
      handleRouteError(res, error, 'Failed to activate assigned role.');
    }
  }
);

app.post('/api/auth/login-event', requireFirebaseUser, async (req: AuthRequest, res: Response) => {
  try {
    const body = getBodyObject(req);
    const email = (req.user?.email || '').trim().toLowerCase();
    const status = body.status === 'Failed' ? 'Failed' : 'Success';
    const authMethod =
      body.authMethod === 'google' || body.authMethod === 'session' ? body.authMethod : 'password';
    await recordLoginEventSql({
      userUid: req.user?.uid || null,
      email,
      displayName: typeof req.user?.name === 'string' ? req.user.name : '',
      status,
      authMethod,
      failureReason: typeof body.failureReason === 'string' ? body.failureReason : '',
      ipAddress: extractClientIp(req),
      userAgent: String(req.headers['user-agent'] || ''),
    });
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, error, 'Failed to record login event.');
  }
});

// Rate-limited endpoint to record failed sign-in attempts (never accepts or stores passwords)
app.post('/api/auth/login-failure', async (req: Request, res: Response) => {
  try {
    const ip = extractClientIp(req);
    if (!checkFailureLogRateLimit(ip)) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const body = getBodyObject(req);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '';
    if (!email || !email.includes('@')) {
      res.status(200).json({ ok: true });
      return;
    }
    const authMethod = body.authMethod === 'google' ? 'google' : 'password';
    const reason =
      typeof body.failureReason === 'string'
        ? body.failureReason.trim().slice(0, 180)
        : 'Invalid credentials';
    await recordLoginEventSql({
      email,
      status: 'Failed',
      authMethod,
      failureReason: reason,
      ipAddress: ip,
      userAgent: String(req.headers['user-agent'] || ''),
    });
    res.json({ ok: true });
  } catch {
    res.status(200).json({ ok: false });
  }
});

app.post('/api/auth/backfill-legacy', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const updated = await backfillLegacyTenantOwnershipSql(req.actor!);
    res.json({ updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to migrate legacy tenant records.');
  }
});

// ======================= USERS, INVITATIONS & AUDIT LOGS =======================

app.get('/api/users', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const usersList = await listUsersForActorSql(req.actor!);
    res.json({ users: usersList });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load users.');
  }
});

app.patch('/api/users/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const updated = await updateUserSecurityProfileSql(
      req.actor!,
      req.params.id,
      getBodyObject(req)
    );
    res.json({ user: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update user permissions.');
  }
});

app.patch(
  '/api/users/:id/access-controls',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateTeamMemberAccessControlsSql(
        req.actor!,
        req.params.id,
        getBodyObject(req)
      );
      res.json({ user: updated });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update team member access controls.');
    }
  }
);

app.post('/api/users/sync-project', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await syncProjectAssignmentToUserSql(req.actor!, getBodyObject(req));
    res.json(result);
  } catch (error) {
    handleRouteError(res, error, 'Failed to sync project assignment to user.');
  }
});

app.post('/api/users/remove-project', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const changed = await removeProjectFromUserAssignmentSql(req.actor!, getBodyObject(req));
    res.json({ changed });
  } catch (error) {
    handleRouteError(res, error, 'Failed to remove project from user assignment.');
  }
});

app.get('/api/invitations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const invitations = await listInvitationsForActorSql(req.actor!);
    res.json({ invitations });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load role invitations.');
  }
});

app.post('/api/invitations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await inviteOrUpdateUserRoleSql(req.actor!, getBodyObject(req));
    res.status(result.kind === 'invitation_saved' ? 201 : 200).json(result);
  } catch (error) {
    handleRouteError(res, error, 'Failed to save user role invitation.');
  }
});

app.delete('/api/invitations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteRoleInvitationSql(req.actor!, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete role invitation.');
  }
});

app.get('/api/audit-logs', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const limitParam = req.query.limit ? Number(req.query.limit) : 120;
    const logs = await listAuditLogsForActorSql(
      req.actor!,
      Number.isFinite(limitParam) ? limitParam : 120
    );
    res.json({ logs });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load audit logs.');
  }
});

app.post('/api/audit-logs', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const entry = await recordAuditLogSql(req.actor!, getBodyObject(req));
    res.status(201).json({ log: entry });
  } catch (error) {
    handleRouteError(res, error, 'Failed to record audit entry.');
  }
});

// ======================= ORGANIZATIONS =======================

app.get('/api/organizations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const list = await listOrganizationsSql(req.actor!);
    res.json({ organizations: list });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load organizations.');
  }
});

app.post('/api/organizations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const created = await createOrganizationSql(req.actor!, getBodyObject(req));
    res.status(201).json({ organization: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create organization.');
  }
});

app.put('/api/organizations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const updated = await updateOrganizationSql(req.actor!, req.params.id, getBodyObject(req));
    res.json({ organization: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update organization.');
  }
});

app.delete('/api/organizations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteOrganizationSql(req.actor!, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete organization.');
  }
});

// ======================= ORGANIZATION & PROJECT OFFICES =======================

app.get('/api/offices', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const list = await listOfficesSql(req.actor!);
    res.json({ offices: list });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load offices.');
  }
});

app.post('/api/offices', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const created = await createOfficeSql(req.actor!, getBodyObject(req));
    res.status(201).json({ office: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create office.');
  }
});

app.put('/api/offices/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const updated = await updateOfficeSql(req.actor!, req.params.id, getBodyObject(req));
    res.json({ office: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update office.');
  }
});

app.delete('/api/offices/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteOfficeSql(req.actor!, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete office.');
  }
});

// ======================= PROJECTS, LOCATIONS & TEAM =======================

app.get('/api/projects/bundle', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const includeTeam = req.query.includeTeam === 'true' || req.query.includeTeam === '1';
    const organizationIds = parseCsvQuery(req.query.organizationIds);
    const projectIds = parseCsvQuery(req.query.projectIds);
    const bundle = await listProjectsBundleSql(req.actor!, {
      includeTeam,
      organizationIds,
      projectIds,
    });
    res.json(bundle);
  } catch (error) {
    handleRouteError(res, error, 'Failed to load projects bundle.');
  }
});

app.get('/api/projects', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const bundle = await listProjectsBundleSql(req.actor!, { includeTeam: false });
    res.json({ projects: bundle.projects });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load projects.');
  }
});

app.post('/api/projects', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const created = await createProjectSql(req.actor!, getBodyObject(req));
    res.status(201).json({ project: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create project.');
  }
});

app.put('/api/projects/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const updated = await updateProjectSql(req.actor!, req.params.id, getBodyObject(req));
    res.json({ project: updated });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update project.');
  }
});

app.delete('/api/projects/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteProjectSql(req.actor!, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete project.');
  }
});

app.post(
  '/api/projects/sync-user-teams',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await syncUserAssignmentToProjectTeamsSql(req.actor!, getBodyObject(req));
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to sync project team assignments.');
    }
  }
);

app.get('/api/projects/:projectId/locations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const locations = await listProjectLocationsSql(req.actor!, req.params.projectId);
    res.json({ locations });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load project locations.');
  }
});

app.post(
  '/api/projects/:projectId/locations',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const location = await addProjectLocationSql(
        req.actor!,
        req.params.projectId,
        getBodyObject(req)
      );
      res.status(201).json({ location });
    } catch (error) {
      handleRouteError(res, error, 'Failed to add project location.');
    }
  }
);

app.post(
  '/api/projects/:projectId/locations/batch',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const locations = await addProjectLocationsBatchSql(
        req.actor!,
        req.params.projectId,
        getBodyObject(req)
      );
      res.status(201).json({ locations });
    } catch (error) {
      handleRouteError(res, error, 'Failed to add project locations batch.');
    }
  }
);

app.put(
  '/api/projects/:projectId/locations/:locationId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const location = await updateProjectLocationSql(
        req.actor!,
        req.params.projectId,
        req.params.locationId,
        getBodyObject(req)
      );
      res.json({ location });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update project location.');
    }
  }
);

app.delete(
  '/api/projects/:projectId/locations/:locationId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const deleted = await deleteProjectLocationSql(
        req.actor!,
        req.params.projectId,
        req.params.locationId
      );
      res.json({ deleted });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete project location.');
    }
  }
);

app.get('/api/projects/:projectId/team', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const teamMembers = await listProjectTeamSql(req.actor!, req.params.projectId);
    res.json({ teamMembers });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load project team.');
  }
});

app.post('/api/projects/:projectId/team', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const teamMember = await addProjectTeamMemberSql(
      req.actor!,
      req.params.projectId,
      getBodyObject(req)
    );
    res.status(201).json({ teamMember });
  } catch (error) {
    handleRouteError(res, error, 'Failed to add project team member.');
  }
});

app.put(
  '/api/projects/:projectId/team/:memberId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const teamMember = await updateProjectTeamMemberSql(
        req.actor!,
        req.params.projectId,
        req.params.memberId,
        getBodyObject(req)
      );
      res.json({ teamMember });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update project team member.');
    }
  }
);

app.delete(
  '/api/projects/:projectId/team/:memberId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const deleted = await deleteProjectTeamMemberSql(
        req.actor!,
        req.params.projectId,
        req.params.memberId
      );
      res.json({ deleted });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete project team member.');
    }
  }
);

// ======================= LOCATION DIRECTORY =======================

app.get('/api/location-directory', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const entries = await listLocationDirectorySql(req.actor!);
    res.json({ entries });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load location directory.');
  }
});

app.post('/api/location-directory', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const entry = await createLocationDirectorySql(req.actor!, getBodyObject(req));
    res.status(201).json({ entry });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create location directory entry.');
  }
});

app.post(
  '/api/location-directory/batch',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const entries = await createLocationDirectoryBatchSql(req.actor!, getBodyObject(req));
      res.status(201).json({ entries });
    } catch (error) {
      handleRouteError(res, error, 'Failed to import location directory entries.');
    }
  }
);

app.put('/api/location-directory/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const entry = await updateLocationDirectorySql(
      req.actor!,
      req.params.id,
      getBodyObject(req)
    );
    res.json({ entry });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update location directory entry.');
  }
});

app.delete('/api/location-directory/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteLocationDirectorySql(req.actor!, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete location directory entry.');
  }
});

// ======================= ORG & OFFICE LOCATIONS DIRECTORY =======================

app.get('/api/org-office-locations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const entries = await listOrgOfficeLocationsSql(req.actor!);
    res.json({ entries });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load Organizations & Office locations.');
  }
});

app.post('/api/org-office-locations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const entry = await createOrgOfficeLocationSql(req.actor!, getBodyObject(req));
    res.status(201).json({ entry });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create Organization / Office location.');
  }
});

app.post(
  '/api/org-office-locations/batch',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const entries = await createOrgOfficeLocationsBatchSql(req.actor!, getBodyObject(req));
      res.status(201).json({ entries });
    } catch (error) {
      handleRouteError(res, error, 'Failed to import Organizations & Office locations.');
    }
  }
);

app.put('/api/org-office-locations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const entry = await updateOrgOfficeLocationSql(
      req.actor!,
      req.params.id,
      getBodyObject(req)
    );
    res.json({ entry });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update Organization / Office location.');
  }
});

app.delete(
  '/api/org-office-locations/:id',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const deleted = await deleteOrgOfficeLocationSql(req.actor!, req.params.id);
      res.json({ deleted });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete Organization / Office location.');
    }
  }
);

// ======================= DROPDOWN OPTIONS =======================

app.get('/api/dropdown-options', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const options = await listDropdownOptionsSql(req.actor!);
    res.json({ options });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load dropdown options.');
  }
});

app.post('/api/dropdown-options', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const option = await addDropdownOptionSql(req.actor!, getBodyObject(req));
    res.status(201).json({ option });
  } catch (error) {
    handleRouteError(res, error, 'Failed to save dropdown option.');
  }
});

app.delete('/api/dropdown-options/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteDropdownOptionSql(req.actor!, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete dropdown option.');
  }
});

// ======================= CUSTOM TEMPORARY FORMS =======================

app.get('/api/custom-forms', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const includeInactive =
      req.query.includeInactive === 'true' || req.query.includeInactive === '1';
    const onlySubmittedByUid =
      typeof req.query.onlySubmittedByUid === 'string' && req.query.onlySubmittedByUid.trim()
        ? req.query.onlySubmittedByUid.trim()
        : undefined;
    const forms = await listCustomFormsWithCountsSql(req.actor!, {
      includeInactive,
      onlySubmittedByUid,
    });
    res.json({ forms });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load temporary forms.');
  }
});

app.post('/api/custom-forms', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const form = await createCustomFormSql(req.actor!, getBodyObject(req));
    res.status(201).json({ form });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create temporary form.');
  }
});

app.get('/api/custom-forms/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const form = await getCustomFormByIdSql(req.actor!, req.params.id);
    res.json({ form });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load temporary form.');
  }
});

app.put('/api/custom-forms/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const form = await updateCustomFormSql(req.actor!, req.params.id, getBodyObject(req));
    res.json({ form });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update temporary form.');
  }
});

app.post('/api/custom-forms/:id/archive', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const form = await archiveCustomFormSql(req.actor!, req.params.id);
    res.json({ form });
  } catch (error) {
    handleRouteError(res, error, 'Failed to archive temporary form.');
  }
});

app.post('/api/custom-forms/:id/restore', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const body = getBodyObject(req);
    const reopenActive = body.reopenActive !== undefined ? Boolean(body.reopenActive) : true;
    const form = await restoreCustomFormSql(req.actor!, req.params.id, reopenActive);
    res.json({ form });
  } catch (error) {
    handleRouteError(res, error, 'Failed to restore temporary form.');
  }
});

app.delete('/api/custom-forms/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteCustomFormSql(req.actor!, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete temporary form.');
  }
});

app.get('/api/custom-forms/:id/submissions', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const onlySubmittedByUid =
      typeof req.query.onlySubmittedByUid === 'string' && req.query.onlySubmittedByUid.trim()
        ? req.query.onlySubmittedByUid.trim()
        : undefined;
    const submissions = await listCustomFormSubmissionsSql(
      req.actor!,
      req.params.id,
      onlySubmittedByUid
    );
    res.json({ submissions });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load form submissions.');
  }
});

app.post(
  '/api/custom-forms/:id/submissions',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const submission = await createCustomFormSubmissionSql(
        req.actor!,
        req.params.id,
        getBodyObject(req)
      );
      res.status(201).json({ submission });
    } catch (error) {
      handleRouteError(res, error, 'Failed to submit form response.');
    }
  }
);

app.post(
  '/api/custom-forms/:id/submissions/bulk',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const imported = await bulkCreateCustomFormSubmissionsSql(
        req.actor!,
        req.params.id,
        getBodyObject(req)
      );
      res.status(201).json({ imported });
    } catch (error) {
      handleRouteError(res, error, 'Failed to import form submissions.');
    }
  }
);

app.delete(
  '/api/custom-forms/:id/submissions/:subId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const deleted = await deleteCustomFormSubmissionSql(
        req.actor!,
        req.params.id,
        req.params.subId
      );
      res.json({ deleted });
    } catch (error) {
      handleRouteError(res, error, 'Failed to delete submission.');
    }
  }
);

// ======================= FORMS 1-13 & RECORD MODULES =======================

app.get('/api/records', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rawExclude = parseCsvQuery(req.query.exclude) || [];
    const excludeModules = rawExclude.filter((m): m is ModuleKey => isValidAnyModule(m));
    const data = await listAllModulesForActorSql(req.actor!, excludeModules);
    res.json(data);
  } catch (error) {
    handleRouteError(res, error, 'Failed to load portal records.');
  }
});

app.get('/api/records/:module', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const mod = req.params.module;
    if (!isValidAnyModule(mod)) {
      throw new HttpStatusError(400, `Unsupported record module: ${mod}`);
    }
    const records = await listModuleRecordsSql(req.actor!, mod);
    res.json({ records });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load module records.');
  }
});

app.post('/api/records/:module', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const mod = req.params.module;
    if (!isValidAnyModule(mod)) {
      throw new HttpStatusError(400, `Unsupported record module: ${mod}`);
    }
    const record = await createModuleRecordSql(req.actor!, mod, getBodyObject(req));
    res.status(201).json({ record });
  } catch (error) {
    handleRouteError(res, error, 'Failed to save module record.');
  }
});

app.put('/api/records/:module/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const mod = req.params.module;
    if (!isValidAnyModule(mod)) {
      throw new HttpStatusError(400, `Unsupported record module: ${mod}`);
    }
    const record = await updateModuleRecordSql(req.actor!, mod, req.params.id, getBodyObject(req));
    res.json({ record });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update module record.');
  }
});

app.delete('/api/records/:module/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const mod = req.params.module;
    if (!isValidAnyModule(mod)) {
      throw new HttpStatusError(400, `Unsupported record module: ${mod}`);
    }
    const deleted = await deleteModuleRecordSql(req.actor!, mod, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete module record.');
  }
});

app.post(
  '/api/finance/purchase-orders/:id/receive-grn',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await receivePurchaseOrderGrnSql(
        req.actor!,
        req.params.id,
        getBodyObject(req)
      );
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to receive purchase order stock into godown.');
    }
  }
);

// ======================= FORM 11: RAINFALL STATION & OBSERVER SETUP =======================

app.get('/api/rainfall-station-setups', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const records = await listRainfallStationSetupsSql(req.actor!);
    res.json({ records });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load rainfall station setups.');
  }
});

app.post('/api/rainfall-station-setups', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await upsertRainfallStationSetupSql(req.actor!, getBodyObject(req));
    res.status(result.updated ? 200 : 201).json(result);
  } catch (error) {
    handleRouteError(res, error, 'Failed to save rainfall station setup.');
  }
});

app.put('/api/rainfall-station-setups/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const record = await updateRainfallStationSetupSql(
      req.actor!,
      req.params.id,
      getBodyObject(req)
    );
    res.json({ record });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update rainfall station setup.');
  }
});

app.delete('/api/rainfall-station-setups/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteRainfallStationSetupSql(req.actor!, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete rainfall station setup.');
  }
});

app.post('/api/seed', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const body = getBodyObject(req);
    const seedData =
      body.seedData && typeof body.seedData === 'object'
        ? (body.seedData as Partial<Record<ModuleKey, any[]>>)
        : {};
    const excludeModules = Array.isArray(body.excludeModules)
      ? body.excludeModules.filter(
          (m): m is ModuleKey => typeof m === 'string' && isValidAnyModule(m)
        )
      : [];
    const result = await seedAllModulesSql(req.actor!, seedData, excludeModules);
    res.status(201).json(result);
  } catch (error) {
    handleRouteError(res, error, 'Failed to populate sample data.');
  }
});

// ======================= BENEFICIARIES & PRIVATE GCS DOCUMENTS =======================

// Beneficiary Directory routes backed by Cloud SQL PostgreSQL with owner_uid / role / village enforcement
app.get('/api/beneficiaries', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const village = typeof req.query.village === 'string' ? req.query.village : undefined;
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    const familyUniqueId =
      typeof req.query.familyUniqueId === 'string' ? req.query.familyUniqueId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const records = await listBeneficiariesForActor(req.actor!, {
      village,
      projectId,
      familyUniqueId,
      search,
    });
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

app.post('/api/beneficiaries/family-batch', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const body = getBodyObject(req);
    const members = Array.isArray(body.members)
      ? (body.members.filter((m) => m && typeof m === 'object') as Record<string, unknown>[])
      : [];
    const created = await createBeneficiaryFamilyBatchForActor(req.actor!, members);
    res.status(201).json({ beneficiaries: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create beneficiary family.');
  }
});

app.post('/api/beneficiaries', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const created = await createBeneficiaryForActor(req.actor!, getBodyObject(req));
    res.status(201).json({ beneficiary: created });
  } catch (error) {
    handleRouteError(res, error, 'Failed to create beneficiary.');
  }
});

app.put('/api/beneficiaries/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const updated = await updateBeneficiaryForActor(
      req.actor!,
      req.params.id,
      getBodyObject(req)
    );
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

app.post(
  '/api/beneficiaries/:id/documents',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const beneficiary = await getBeneficiaryForActor(req.actor!, req.params.id);
      if (!canModifyBeneficiaryRow(req.actor!, beneficiary)) {
        throw new HttpStatusError(
          403,
          'Access denied: You cannot upload documents for this beneficiary.'
        );
      }

      if (!isGcsConfigured()) {
        throw new HttpStatusError(
          503,
          'Private Cloud Storage bucket (GCS_BUCKET_NAME) is not configured on the server.'
        );
      }

      const body = getBodyObject(req);
      const rawDocType =
        typeof body.documentType === 'string' ? body.documentType.trim() : 'supporting_document';
      const documentType = ALLOWED_DOCUMENT_TYPES.has(rawDocType)
        ? rawDocType
        : 'supporting_document';
      const rawFilename =
        typeof body.originalFilename === 'string' ? body.originalFilename : 'document';
      const rawMime = typeof body.contentType === 'string' ? body.contentType : '';
      const normalizedMime = normalizeMimeType(rawMime);

      if (!isAllowedDocumentMimeType(normalizedMime)) {
        throw new HttpStatusError(
          400,
          'Unsupported file type. Allowed types: PDF, JPG, PNG, WEBP.'
        );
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
  }
);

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
        throw new HttpStatusError(
          403,
          'Access denied: You cannot delete documents for this beneficiary.'
        );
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

// ======================= MY DASHBOARD & REPORT BUILDER =======================

app.get('/api/my-dashboard/overview', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const overview = await getMyDashboardOverviewSql(
      req.actor!,
      req.query as Record<string, unknown>
    );
    res.json(overview);
  } catch (error) {
    handleRouteError(res, error, 'Failed to load My Dashboard overview.');
  }
});

app.get('/api/my-dashboard/insights', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const insights = await getMyDashboardInsightsSql(
      req.actor!,
      req.query as Record<string, unknown>
    );
    res.json(insights);
  } catch (error) {
    handleRouteError(res, error, 'Failed to load My Dashboard charts & actionable insights.');
  }
});

app.post('/api/my-dashboard/explorer', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const result = await runMyDashboardExplorerSql(req.actor!, getBodyObject(req));
    res.json(result);
  } catch (error) {
    handleRouteError(res, error, 'Failed to run Big Table Explorer query.');
  }
});

app.get('/api/my-dashboard/configs', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const configs = await listDashboardConfigsSql(req.actor!);
    res.json({ configs });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load saved dashboard configurations.');
  }
});

app.post('/api/my-dashboard/configs', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const config = await createDashboardConfigSql(req.actor!, getBodyObject(req));
    res.status(201).json({ config });
  } catch (error) {
    handleRouteError(res, error, 'Failed to save dashboard configuration.');
  }
});

app.put('/api/my-dashboard/configs/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const config = await updateDashboardConfigSql(
      req.actor!,
      req.params.id,
      getBodyObject(req)
    );
    res.json({ config });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update dashboard configuration.');
  }
});

app.delete('/api/my-dashboard/configs/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await deleteDashboardConfigSql(req.actor!, req.params.id);
    res.json({ deleted });
  } catch (error) {
    handleRouteError(res, error, 'Failed to delete dashboard configuration.');
  }
});

// ======================= PLATFORM OWNER (SUPER_ADMIN ONLY) ROUTES =======================

app.get('/api/owner/overview', requireSuperAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const overview = await getOwnerOverviewSql();
    res.json(overview);
  } catch (error) {
    handleRouteError(res, error, 'Failed to load Platform Owner overview.');
  }
});

app.get('/api/owner/users', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const organizationId =
      typeof req.query.organizationId === 'string' ? req.query.organizationId : 'ALL';
    const role = typeof req.query.role === 'string' ? req.query.role : 'ALL';
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'ALL';
    const status =
      rawStatus === 'Active' || rawStatus === 'Inactive' ? rawStatus : 'ALL';
    const result = await listOwnerUsersSql({ search, organizationId, role, status });
    res.json(result);
  } catch (error) {
    handleRouteError(res, error, 'Failed to load Platform Owner users directory.');
  }
});

app.patch(
  '/api/owner/users/:uid/status',
  requireSuperAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const body = getBodyObject(req);
      if (typeof body.isActive !== 'boolean') {
        res.status(400).json({ error: 'isActive boolean field is required.' });
        return;
      }
      const updated = await setOwnerUserStatusSql(req.actor!, req.params.uid, body.isActive);
      res.json({ user: updated });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update user account status.');
    }
  }
);

app.post(
  '/api/owner/users/:uid/password-reset',
  requireSuperAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await generateOwnerPasswordResetSql(req.actor!, req.params.uid);
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Failed to initiate password reset.');
    }
  }
);

app.patch(
  '/api/owner/organizations/:id/status',
  requireSuperAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const body = getBodyObject(req);
      const status = body.status === 'Inactive' ? 'Inactive' : body.status === 'Active' ? 'Active' : null;
      if (!status) {
        res.status(400).json({ error: 'status must be "Active" or "Inactive".' });
        return;
      }
      const updated = await setOwnerOrganizationStatusSql(req.actor!, req.params.id, status);
      res.json({ organization: updated });
    } catch (error) {
      handleRouteError(res, error, 'Failed to update organization status.');
    }
  }
);

app.get('/api/owner/login-history', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const organizationId =
      typeof req.query.organizationId === 'string' ? req.query.organizationId : 'ALL';
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'ALL';
    const status =
      rawStatus === 'Success' || rawStatus === 'Failed' ? rawStatus : 'ALL';
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom : '';
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo : '';
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 200;
    const data = await listOwnerLoginHistoryAndAuditSql({
      search,
      organizationId,
      status,
      dateFrom,
      dateTo,
      limit,
    });
    res.json(data);
  } catch (error) {
    handleRouteError(res, error, 'Failed to load login history and audit logs.');
  }
});

// ======================= DYNAMIC UI & FORM CONTROL CONFIG =======================

app.get('/api/ui-config', requireAuth, async (_req: AuthRequest, res: Response) => {
  try {
    const config = await getPlatformUiConfigSql();
    res.json({ config });
  } catch (error) {
    handleRouteError(res, error, 'Failed to load platform UI configuration.');
  }
});

app.put('/api/owner/ui-config', requireSuperAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const config = await updatePlatformUiConfigSql(req.actor!, getBodyObject(req));
    res.json({ config });
  } catch (error) {
    handleRouteError(res, error, 'Failed to update platform UI configuration.');
  }
});

app.post(
  '/api/owner/ui-config/reset',
  requireSuperAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const config = await resetPlatformUiConfigSql(req.actor!, getBodyObject(req));
      res.json({ config });
    } catch (error) {
      handleRouteError(res, error, 'Failed to reset platform UI configuration.');
    }
  }
);

// Guard any unknown /api/* route so it returns JSON 404 instead of index.html
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/version.json') ||
            normalized.endsWith('/sw.js')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portal server running on http://0.0.0.0:${PORT}`);
    void syncServerBuildVersionOnStartup();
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
