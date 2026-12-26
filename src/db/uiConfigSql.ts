/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { Client } from 'pg';
import {
  DEFAULT_DISABLED_FORM_MESSAGE,
  DEFAULT_PLATFORM_UI_CONFIG,
  getFieldsForFormKey,
  isLockedRequiredField,
  isValidHexColor,
  sanitizePlatformUiConfig,
  sanitizeScopeKey,
  type PlatformUiConfig,
} from '../data/uiControlCatalog.ts';
import { getAppOwnerEmail, type BackendActor } from '../middleware/auth.ts';
import { platformUiConfig, portalAuditLogs } from './schema.ts';
import {
  buildPgPoolConfig,
  ensurePlatformUiConfigSchemaOnDemand,
  extractSqlErrorCode,
  sqlDb,
} from './sqlPool.ts';
import { HttpStatusError } from './beneficiariesSql.ts';
import { safeBumpSchemaVersion } from './schemaVersionSql.ts';

const CONFIG_ROW_ID = 'default';
const CACHE_TTL_MS = 5000;

let cachedConfig: { value: PlatformUiConfig; expiresAt: number } | null = null;

export function invalidatePlatformUiConfigCache(): void {
  cachedConfig = null;
}

async function ensurePlatformUiConfigAccess(): Promise<boolean> {
  const ok = await ensurePlatformUiConfigSchemaOnDemand();
  const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
  const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
  const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
  if (adminUser && adminPassword && appUser) {
    const baseConfig = buildPgPoolConfig(1);
    const adminClient = new Client({
      ...baseConfig,
      user: adminUser,
      password: adminPassword,
    });
    try {
      await adminClient.connect();
      await adminClient.query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "platform_ui_config" TO "${appUser}";`
      );
      return true;
    } catch (err) {
      console.warn('Unable to grant privileges on platform_ui_config:', err);
    } finally {
      await adminClient.end().catch(() => undefined);
    }
  }
  return ok;
}

async function withPlatformUiConfigRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703' || code === '42501') {
      const recovered = await ensurePlatformUiConfigAccess();
      if (recovered) {
        return await fn();
      }
    }
    throw err;
  }
}

function rowToPlatformUiConfig(row: typeof platformUiConfig.$inferSelect | undefined): PlatformUiConfig {
  if (!row) {
    return sanitizePlatformUiConfig(DEFAULT_PLATFORM_UI_CONFIG);
  }
  return sanitizePlatformUiConfig({
    id: row.id,
    version: row.version,
    colorsConfig: row.colorsConfig,
    layoutTypographyConfig: row.layoutTypographyConfig,
    formVisibilityConfig: row.formVisibilityConfig,
    fieldValidationConfig: row.fieldValidationConfig,
    updatedByEmail: row.updatedByEmail || '',
    updatedAt:
      row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt || ''),
  });
}

export async function getPlatformUiConfigSql(): Promise<PlatformUiConfig> {
  const now = Date.now();
  if (cachedConfig && cachedConfig.expiresAt > now) {
    return cachedConfig.value;
  }

  try {
    const rows = await withPlatformUiConfigRetry(() =>
      sqlDb
        .select()
        .from(platformUiConfig)
        .where(eq(platformUiConfig.id, CONFIG_ROW_ID))
        .limit(1)
    );
    const config = rowToPlatformUiConfig(rows[0]);
    cachedConfig = { value: config, expiresAt: now + CACHE_TTL_MS };
    return config;
  } catch (err) {
    console.warn('Falling back to default Platform UI Config due to read error:', err);
    return sanitizePlatformUiConfig(DEFAULT_PLATFORM_UI_CONFIG);
  }
}

function assertOwnerActor(actor: BackendActor): void {
  const ownerEmail = getAppOwnerEmail();
  const actorEmail = (actor.email || '').trim().toLowerCase();
  if (!actor.isPlatformOwner || !ownerEmail || actorEmail !== ownerEmail) {
    throw new HttpStatusError(
      403,
      'Forbidden: Only the Platform Owner (SUPER_ADMIN) can modify UI & form controls.'
    );
  }
}

function validateRawHexColorObject(
  obj: unknown,
  contextLabel: string
): void {
  if (!obj || typeof obj !== 'object') return;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v === undefined || v === null || v === '') continue;
    if (typeof v === 'string') {
      if (!isValidHexColor(v)) {
        throw new HttpStatusError(
          400,
          `Invalid hex color "${v}" for ${contextLabel}.${k}. Use format #RRGGBB or #RGB.`
        );
      }
    } else if (typeof v === 'object') {
      validateRawHexColorObject(v, `${contextLabel}.${k}`);
    }
  }
}

function validateFieldValidationLocks(rawValidation: unknown): void {
  if (!rawValidation || typeof rawValidation !== 'object') return;
  for (const [rawFormKey, fieldMap] of Object.entries(
    rawValidation as Record<string, unknown>
  )) {
    const formKey = sanitizeScopeKey(rawFormKey);
    if (!formKey || !fieldMap || typeof fieldMap !== 'object') continue;
    for (const [rawFieldKey, mode] of Object.entries(
      fieldMap as Record<string, unknown>
    )) {
      const fieldKey = sanitizeScopeKey(rawFieldKey);
      if (mode === 'optional' && isLockedRequiredField(formKey, fieldKey)) {
        throw new HttpStatusError(
          400,
          `Field "${fieldKey}" on "${formKey}" is a core integrity/primary key and cannot be marked Optional.`
        );
      }
      if (mode !== undefined && mode !== null && mode !== 'required' && mode !== 'optional') {
        throw new HttpStatusError(
          400,
          `Invalid validation rule "${String(mode)}" for ${formKey}.${fieldKey}.`
        );
      }
    }
  }
}

export async function updatePlatformUiConfigSql(
  actor: BackendActor,
  body: Record<string, unknown>
): Promise<PlatformUiConfig> {
  assertOwnerActor(actor);

  const current = await getPlatformUiConfigSql();

  if (body.colorsConfig !== undefined) {
    validateRawHexColorObject(body.colorsConfig, 'colorsConfig');
  }
  if (body.fieldValidationConfig !== undefined) {
    validateFieldValidationLocks(body.fieldValidationConfig);
  }

  const incomingColors =
    body.colorsConfig && typeof body.colorsConfig === 'object'
      ? (body.colorsConfig as Record<string, unknown>)
      : null;
  const mergedColors = incomingColors
    ? {
        sidebar: {
          ...current.colorsConfig.sidebar,
          ...(incomingColors.sidebar && typeof incomingColors.sidebar === 'object'
            ? (incomingColors.sidebar as Record<string, unknown>)
            : {}),
        },
        header: {
          ...current.colorsConfig.header,
          ...(incomingColors.header && typeof incomingColors.header === 'object'
            ? (incomingColors.header as Record<string, unknown>)
            : {}),
        },
        field: {
          ...current.colorsConfig.field,
          ...(incomingColors.field && typeof incomingColors.field === 'object'
            ? (incomingColors.field as Record<string, unknown>)
            : {}),
        },
        headerByForm:
          incomingColors.headerByForm !== undefined
            ? incomingColors.headerByForm
            : current.colorsConfig.headerByForm,
        fieldByForm:
          incomingColors.fieldByForm !== undefined
            ? incomingColors.fieldByForm
            : current.colorsConfig.fieldByForm,
        fieldByTarget:
          incomingColors.fieldByTarget !== undefined
            ? incomingColors.fieldByTarget
            : current.colorsConfig.fieldByTarget,
      }
    : current.colorsConfig;

  const incomingLayout =
    body.layoutTypographyConfig && typeof body.layoutTypographyConfig === 'object'
      ? (body.layoutTypographyConfig as Record<string, unknown>)
      : null;
  const mergedLayout = incomingLayout
    ? {
        global: {
          ...current.layoutTypographyConfig.global,
          ...(incomingLayout.global && typeof incomingLayout.global === 'object'
            ? (incomingLayout.global as Record<string, unknown>)
            : {}),
        },
        scopeOverrides:
          incomingLayout.scopeOverrides !== undefined
            ? incomingLayout.scopeOverrides
            : current.layoutTypographyConfig.scopeOverrides,
      }
    : current.layoutTypographyConfig;

  const mergedVisibility =
    body.formVisibilityConfig !== undefined
      ? body.formVisibilityConfig
      : current.formVisibilityConfig;

  const mergedValidation =
    body.fieldValidationConfig !== undefined
      ? body.fieldValidationConfig
      : current.fieldValidationConfig;

  const nextVersion = (current.version || 1) + 1;
  const sanitized = sanitizePlatformUiConfig({
    id: CONFIG_ROW_ID,
    version: nextVersion,
    colorsConfig: mergedColors,
    layoutTypographyConfig: mergedLayout,
    formVisibilityConfig: mergedVisibility,
    fieldValidationConfig: mergedValidation,
    updatedByEmail: actor.email,
    updatedAt: new Date().toISOString(),
  });

  const now = new Date();
  const [savedRow] = await withPlatformUiConfigRetry(() =>
    sqlDb
      .insert(platformUiConfig)
      .values({
        id: CONFIG_ROW_ID,
        version: sanitized.version,
        colorsConfig: sanitized.colorsConfig as unknown as Record<string, unknown>,
        layoutTypographyConfig:
          sanitized.layoutTypographyConfig as unknown as Record<string, unknown>,
        formVisibilityConfig:
          sanitized.formVisibilityConfig as unknown as Record<string, unknown>,
        fieldValidationConfig:
          sanitized.fieldValidationConfig as unknown as Record<string, unknown>,
        updatedByUid: actor.uid,
        updatedByEmail: actor.email,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: platformUiConfig.id,
        set: {
          version: sanitized.version,
          colorsConfig: sanitized.colorsConfig as unknown as Record<string, unknown>,
          layoutTypographyConfig:
            sanitized.layoutTypographyConfig as unknown as Record<string, unknown>,
          formVisibilityConfig:
            sanitized.formVisibilityConfig as unknown as Record<string, unknown>,
          fieldValidationConfig:
            sanitized.fieldValidationConfig as unknown as Record<string, unknown>,
          updatedByUid: actor.uid,
          updatedByEmail: actor.email,
          updatedAt: now,
        },
      })
      .returning()
  );

  const changeSummary =
    typeof body.changeSummary === 'string' && body.changeSummary.trim()
      ? body.changeSummary.trim().slice(0, 220)
      : `Updated dynamic UI & form controls (v${sanitized.version}).`;

  try {
    await sqlDb.insert(portalAuditLogs).values({
      id: `audit_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`,
      ownerUid: actor.ownerUid || actor.uid,
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: 'SUPER_ADMIN',
      action: 'OWNER_UPDATE_UI_CONFIG',
      resourceType: 'platform_ui_config',
      resourceId: CONFIG_ROW_ID,
      projectId: null,
      village: null,
      summary: `Platform Owner updated UI & Form Controls: ${changeSummary}`,
      createdAt: now,
    });
  } catch (auditErr) {
    console.warn('Audit log write skipped for OWNER_UPDATE_UI_CONFIG:', auditErr);
  }

  invalidatePlatformUiConfigCache();
  const result = rowToPlatformUiConfig(savedRow);
  cachedConfig = { value: result, expiresAt: Date.now() + CACHE_TTL_MS };
  void safeBumpSchemaVersion({
    kind: 'schema',
    summary: changeSummary,
    topics: ['ui_config'],
    updatedByEmail: actor.email,
  });
  return result;
}

export async function resetPlatformUiConfigSql(
  actor: BackendActor,
  body: Record<string, unknown>
): Promise<PlatformUiConfig> {
  assertOwnerActor(actor);

  const scope =
    typeof body.scope === 'string' ? body.scope.trim() : 'all';
  const formKey =
    typeof body.formKey === 'string' ? sanitizeScopeKey(body.formKey) : '';

  const current = await getPlatformUiConfigSql();
  const defaults = sanitizePlatformUiConfig(DEFAULT_PLATFORM_UI_CONFIG);

  let nextColors = { ...current.colorsConfig };
  let nextLayout = { ...current.layoutTypographyConfig };
  let nextVisibility = { ...current.formVisibilityConfig };
  let nextValidation = { ...current.fieldValidationConfig };
  let summary = 'Reset all UI & Form Controls to factory defaults.';

  if (scope === 'colors') {
    nextColors = defaults.colorsConfig;
    summary = 'Reset all Sidebar, Header, and Field colors to defaults.';
  } else if (scope === 'layout') {
    nextLayout = defaults.layoutTypographyConfig;
    summary = 'Reset all Typography, Padding, and Spacing settings to defaults.';
  } else if (scope === 'visibility') {
    nextVisibility = {};
    summary = 'Reset all Form Show/Hide and Enable/Disable rules to defaults.';
  } else if (scope === 'validation') {
    nextValidation = {};
    summary = 'Reset all Dynamic Field Required/Optional overrides to defaults.';
  } else if (scope === 'form' && formKey) {
    const headerByForm = { ...nextColors.headerByForm };
    const fieldByForm = { ...nextColors.fieldByForm };
    const fieldByTarget = { ...nextColors.fieldByTarget };
    delete headerByForm[formKey];
    delete fieldByForm[formKey];
    for (const key of Object.keys(fieldByTarget)) {
      if (key.startsWith(`${formKey}::`)) {
        delete fieldByTarget[key];
      }
    }
    nextColors = { ...nextColors, headerByForm, fieldByForm, fieldByTarget };

    const scopeOverrides = { ...nextLayout.scopeOverrides };
    delete scopeOverrides[formKey];
    for (const key of Object.keys(scopeOverrides)) {
      if (key.startsWith(`${formKey}::`)) {
        delete scopeOverrides[key];
      }
    }
    nextLayout = { ...nextLayout, scopeOverrides };

    delete nextVisibility[formKey];
    delete nextValidation[formKey];
    summary = `Reset UI & Form overrides for "${formKey}" to defaults.`;
  } else {
    nextColors = defaults.colorsConfig;
    nextLayout = defaults.layoutTypographyConfig;
    nextVisibility = {};
    nextValidation = {};
  }

  return updatePlatformUiConfigSql(actor, {
    colorsConfig: nextColors,
    layoutTypographyConfig: nextLayout,
    formVisibilityConfig: nextVisibility,
    fieldValidationConfig: nextValidation,
    changeSummary: summary,
  });
}

function isEmptyPayloadValue(val: unknown): boolean {
  if (val === undefined || val === null) return true;
  if (typeof val === 'string') return val.trim().length === 0;
  if (typeof val === 'number') return !Number.isFinite(val);
  if (Array.isArray(val)) return val.length === 0;
  return false;
}

function resolvePayloadFieldValue(
  payload: Record<string, unknown>,
  fieldKey: string,
  aliases: string[] = []
): { present: boolean; value: unknown } {
  const candidates = [fieldKey, ...aliases];
  for (const k of candidates) {
    if (Object.prototype.hasOwnProperty.call(payload, k)) {
      return { present: true, value: payload[k] };
    }
  }
  const responses =
    payload.responses && typeof payload.responses === 'object'
      ? (payload.responses as Record<string, unknown>)
      : null;
  if (responses) {
    for (const k of candidates) {
      if (Object.prototype.hasOwnProperty.call(responses, k)) {
        return { present: true, value: responses[k] };
      }
    }
  }
  return { present: false, value: undefined };
}

export async function enforceFormAccessAndValidationSql(params: {
  actor: BackendActor;
  formKey?: string | null;
  payload?: Record<string, unknown>;
  isPartialUpdate?: boolean;
  skipFields?: string[];
}): Promise<void> {
  const formKey = params.formKey ? sanitizeScopeKey(params.formKey) : '';
  if (!formKey) return;

  const config = await getPlatformUiConfigSql();

  // 1. Form visibility & lock check for all non-owner accounts
  if (!params.actor.isPlatformOwner) {
    const candidateKeys =
      formKey.startsWith('cra:') ? [formKey, 'cra'] : [formKey];
    for (const key of candidateKeys) {
      const rule = config.formVisibilityConfig[key];
      if (!rule) continue;
      if (rule.hidden) {
        throw new HttpStatusError(
          403,
          'This form is currently hidden by the Platform Administrator.'
        );
      }
      if (rule.disabled) {
        throw new HttpStatusError(
          403,
          rule.disabledMessage || DEFAULT_DISABLED_FORM_MESSAGE
        );
      }
    }
  }

  // 2. Dynamic Field Validation rules (Required <-> Optional overrides)
  if (!params.payload) return;

  const overrides = config.fieldValidationConfig[formKey];
  if (!overrides || Object.keys(overrides).length === 0) return;

  const catalogFields = getFieldsForFormKey(formKey);
  const catalogByKey = new Map(catalogFields.map((f) => [f.key, f]));
  const skipSet = new Set(params.skipFields || []);

  const missingLabels: string[] = [];
  for (const [fieldKey, mode] of Object.entries(overrides)) {
    if (mode !== 'required') continue;
    if (skipSet.has(fieldKey)) continue;

    const meta = catalogByKey.get(fieldKey);
    const { present, value } = resolvePayloadFieldValue(
      params.payload,
      fieldKey,
      meta?.aliases || []
    );

    if (params.isPartialUpdate && !present) {
      continue;
    }

    if (isEmptyPayloadValue(value)) {
      missingLabels.push(meta?.label || fieldKey);
    }
  }

  if (missingLabels.length > 0) {
    throw new HttpStatusError(
      400,
      `Required field(s) missing per Administrator form rules: ${missingLabels.join(', ')}.`
    );
  }
}
