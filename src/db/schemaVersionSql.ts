/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { eq, sql } from 'drizzle-orm';
import {
  broadcastSystemVersionEvent,
  type SystemChangeKind,
  type SystemVersionPayload,
} from '../services/versionBroadcast.ts';
import { schemaVersion, type SqlSchemaVersionRow } from './schema.ts';
import {
  ensureSchemaVersionSchemaOnDemand,
  extractSqlErrorCode,
  isSqlConfigured,
  sqlDb,
} from './sqlPool.ts';

const GLOBAL_ROW_ID = 'global';
const CACHE_TTL_MS = 2500;
const FALLBACK_APP_VERSION = '1.0.0';

let cachedVersion: { value: SystemVersionPayload; expiresAt: number } | null = null;
let fallbackInMemoryVersion: SystemVersionPayload = {
  schemaVersion: 1,
  appVersion: readLocalBundleMeta().appVersion,
  buildId: readLocalBundleMeta().buildId,
  lastChangeKind: 'init',
  lastChangeSummary: 'Initial schema version',
  changedTopics: [],
  updatedAt: new Date().toISOString(),
};

function readLocalBundleMeta(): { buildId: string; appVersion: string } {
  const envBuildId = (process.env.APP_BUILD_ID || process.env.K_REVISION || '').trim();
  const envAppVersion = (process.env.APP_VERSION || '').trim();

  const candidatePaths = [
    path.resolve(process.cwd(), 'dist', 'version.json'),
    path.resolve(process.cwd(), 'version.json'),
  ];

  for (const filePath of candidatePaths) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as { buildId?: unknown; appVersion?: unknown };
      const buildId =
        typeof parsed.buildId === 'string' && parsed.buildId.trim()
          ? parsed.buildId.trim()
          : envBuildId;
      const appVersion =
        typeof parsed.appVersion === 'string' && parsed.appVersion.trim()
          ? parsed.appVersion.trim()
          : envAppVersion || FALLBACK_APP_VERSION;
      return { buildId, appVersion };
    } catch {
      // Ignore unreadable version file
    }
  }

  return {
    buildId: envBuildId,
    appVersion: envAppVersion || FALLBACK_APP_VERSION,
  };
}

function rowToPayload(row: SqlSchemaVersionRow): SystemVersionPayload {
  const localMeta = readLocalBundleMeta();
  const validKinds: SystemChangeKind[] = [
    'init',
    'schema',
    'column',
    'dropdown',
    'location',
    'custom_form',
    'deploy',
  ];
  const rawKind = row.lastChangeKind as SystemChangeKind;
  const lastChangeKind: SystemChangeKind = validKinds.includes(rawKind) ? rawKind : 'schema';
  return {
    schemaVersion: Number.isFinite(row.schemaVersion) ? Number(row.schemaVersion) : 1,
    appVersion: (row.appVersion || localMeta.appVersion || FALLBACK_APP_VERSION).trim(),
    buildId: (localMeta.buildId || row.buildId || '').trim(),
    lastChangeKind,
    lastChangeSummary: (row.lastChangeSummary || '').trim(),
    changedTopics: Array.isArray(row.changedTopics)
      ? row.changedTopics.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [],
    updatedAt:
      row.updatedAt instanceof Date
        ? row.updatedAt.toISOString()
        : new Date(row.updatedAt || Date.now()).toISOString(),
  };
}

async function withSchemaVersionRecovery<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    const code = extractSqlErrorCode(err);
    if (code === '42P01' || code === '42703') {
      const healed = await ensureSchemaVersionSchemaOnDemand();
      if (healed) {
        return await operation();
      }
    }
    throw err;
  }
}

export function invalidateSchemaVersionCache(): void {
  cachedVersion = null;
}

export async function getSystemVersionSql(): Promise<SystemVersionPayload> {
  if (cachedVersion && cachedVersion.expiresAt > Date.now()) {
    return cachedVersion.value;
  }

  if (!isSqlConfigured()) {
    return fallbackInMemoryVersion;
  }

  try {
    const rows = await withSchemaVersionRecovery(() =>
      sqlDb
        .select()
        .from(schemaVersion)
        .where(eq(schemaVersion.id, GLOBAL_ROW_ID))
        .limit(1)
    );

    if (rows[0]) {
      const payload = rowToPayload(rows[0]);
      cachedVersion = { value: payload, expiresAt: Date.now() + CACHE_TTL_MS };
      fallbackInMemoryVersion = payload;
      return payload;
    }

    const localMeta = readLocalBundleMeta();
    const now = new Date();
    const [inserted] = await withSchemaVersionRecovery(() =>
      sqlDb
        .insert(schemaVersion)
        .values({
          id: GLOBAL_ROW_ID,
          schemaVersion: 1,
          appVersion: localMeta.appVersion,
          buildId: localMeta.buildId,
          lastChangeKind: 'init',
          lastChangeSummary: 'Initial schema version initialized.',
          changedTopics: [],
          updatedByEmail: 'system',
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning()
    );

    if (inserted) {
      const payload = rowToPayload(inserted);
      cachedVersion = { value: payload, expiresAt: Date.now() + CACHE_TTL_MS };
      fallbackInMemoryVersion = payload;
      return payload;
    }

    const reread = await sqlDb
      .select()
      .from(schemaVersion)
      .where(eq(schemaVersion.id, GLOBAL_ROW_ID))
      .limit(1);
    if (reread[0]) {
      const payload = rowToPayload(reread[0]);
      cachedVersion = { value: payload, expiresAt: Date.now() + CACHE_TTL_MS };
      fallbackInMemoryVersion = payload;
      return payload;
    }
  } catch (err) {
    console.warn('Could not read schema_version from PostgreSQL; using cached fallback:', err);
  }

  return cachedVersion?.value || fallbackInMemoryVersion;
}

export interface BumpSchemaVersionInput {
  kind: SystemChangeKind;
  summary: string;
  topics?: string[];
  updatedByEmail?: string;
  appVersion?: string;
  buildId?: string;
}

export async function bumpSchemaVersionSql(
  input: BumpSchemaVersionInput
): Promise<SystemVersionPayload> {
  const localMeta = readLocalBundleMeta();
  const cleanKind: SystemChangeKind = input.kind || 'schema';
  const cleanSummary = (input.summary || 'Database schema or configuration updated.')
    .trim()
    .slice(0, 260);
  const cleanTopics = Array.from(
    new Set(
      (input.topics || [])
        .map((t) => t.trim())
        .filter((t) => t.length > 0 && t.length <= 64)
    )
  );
  const cleanEmail = (input.updatedByEmail || 'system').trim().slice(0, 180);
  const nextAppVersion = (input.appVersion || localMeta.appVersion || FALLBACK_APP_VERSION)
    .trim()
    .slice(0, 64);
  const nextBuildId = (input.buildId !== undefined ? input.buildId : localMeta.buildId)
    .trim()
    .slice(0, 128);
  const now = new Date();

  if (!isSqlConfigured()) {
    fallbackInMemoryVersion = {
      schemaVersion: fallbackInMemoryVersion.schemaVersion + 1,
      appVersion: nextAppVersion,
      buildId: nextBuildId,
      lastChangeKind: cleanKind,
      lastChangeSummary: cleanSummary,
      changedTopics: cleanTopics,
      updatedAt: now.toISOString(),
    };
    invalidateSchemaVersionCache();
    broadcastSystemVersionEvent(fallbackInMemoryVersion);
    return fallbackInMemoryVersion;
  }

  try {
    const [saved] = await withSchemaVersionRecovery(() =>
      sqlDb
        .insert(schemaVersion)
        .values({
          id: GLOBAL_ROW_ID,
          schemaVersion: 2,
          appVersion: nextAppVersion,
          buildId: nextBuildId,
          lastChangeKind: cleanKind,
          lastChangeSummary: cleanSummary,
          changedTopics: cleanTopics,
          updatedByEmail: cleanEmail,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: schemaVersion.id,
          set: {
            schemaVersion: sql`${schemaVersion.schemaVersion} + 1`,
            appVersion: nextAppVersion,
            buildId: nextBuildId,
            lastChangeKind: cleanKind,
            lastChangeSummary: cleanSummary,
            changedTopics: cleanTopics,
            updatedByEmail: cleanEmail,
            updatedAt: now,
          },
        })
        .returning()
    );

    const payload = rowToPayload(saved);
    cachedVersion = { value: payload, expiresAt: Date.now() + CACHE_TTL_MS };
    fallbackInMemoryVersion = payload;
    broadcastSystemVersionEvent(payload);
    return payload;
  } catch (err) {
    console.warn('Failed to bump schema_version in PostgreSQL:', err);
    fallbackInMemoryVersion = {
      schemaVersion: fallbackInMemoryVersion.schemaVersion + 1,
      appVersion: nextAppVersion,
      buildId: nextBuildId,
      lastChangeKind: cleanKind,
      lastChangeSummary: cleanSummary,
      changedTopics: cleanTopics,
      updatedAt: now.toISOString(),
    };
    broadcastSystemVersionEvent(fallbackInMemoryVersion);
    return fallbackInMemoryVersion;
  }
}

export async function safeBumpSchemaVersion(input: BumpSchemaVersionInput): Promise<void> {
  try {
    await bumpSchemaVersionSql(input);
  } catch {
    // Non-fatal: mutation already persisted to PostgreSQL
  }
}

export async function syncServerBuildVersionOnStartup(): Promise<void> {
  if (!isSqlConfigured()) return;
  const localMeta = readLocalBundleMeta();
  if (!localMeta.buildId) return;

  try {
    const current = await withSchemaVersionRecovery(() =>
      sqlDb
        .select()
        .from(schemaVersion)
        .where(eq(schemaVersion.id, GLOBAL_ROW_ID))
        .limit(1)
    );
    const existingRow = current[0];
    if (!existingRow) {
      await getSystemVersionSql();
      return;
    }
    if ((existingRow.buildId || '').trim() !== localMeta.buildId) {
      await bumpSchemaVersionSql({
        kind: 'deploy',
        summary: `New application bundle deployed (${localMeta.buildId}).`,
        topics: [],
        updatedByEmail: 'system-deploy',
        appVersion: localMeta.appVersion,
        buildId: localMeta.buildId,
      });
    }
  } catch (err) {
    console.warn('Startup schema_version build sync skipped:', err);
  }
}
