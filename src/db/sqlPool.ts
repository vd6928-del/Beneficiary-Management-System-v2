/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function isSqlConfigured(): boolean {
  return Boolean(
    process.env.SQL_HOST &&
      process.env.SQL_USER &&
      process.env.SQL_PASSWORD &&
      process.env.SQL_DB_NAME
  );
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const sqlDb = drizzle(pool, { schema });

let initPromise: Promise<boolean> | null = null;

const REQUIRED_SCHEMA_COLUMNS: Record<string, string[]> = {
  users: [
    'id',
    'uid',
    'email',
    'owner_uid',
    'access_mode',
    'assigned_organization_ids',
    'assigned_project_ids',
    'assigned_forms',
    'view_forms',
    'edit_forms',
    'hidden_forms',
  ],
  role_invitations: [
    'id',
    'email',
    'owner_uid',
    'access_mode',
    'assigned_organization_ids',
    'assigned_project_ids',
    'assigned_forms',
    'view_forms',
    'edit_forms',
    'hidden_forms',
    'updated_at',
  ],
  beneficiaries: [
    'id',
    'owner_uid',
    'role',
    'organization_id',
    'project_id',
    'state_name',
    'district_name',
    'block_name',
    'village_name',
    'unique_id',
    'name',
    'village',
    'aadhaar_no',
    'category',
  ],
  beneficiary_documents: [
    'id',
    'beneficiary_id',
    'owner_uid',
    'uploaded_by_uid',
    'gcs_bucket',
    'gcs_object_path',
  ],
};

const IDEMPOTENT_SCHEMA_DDL = `
  CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    uid TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL DEFAULT '',
    photo_url TEXT,
    mobile_no TEXT,
    role TEXT NOT NULL DEFAULT 'field_worker',
    access_mode TEXT NOT NULL DEFAULT 'edit',
    owner_uid TEXT,
    organization_id TEXT,
    organization_name TEXT,
    assigned_organization_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    assigned_project_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    state_name TEXT NOT NULL DEFAULT 'Madhya Pradesh',
    district_name TEXT NOT NULL DEFAULT 'Mandla',
    assigned_villages JSONB NOT NULL DEFAULT '[]'::jsonb,
    assigned_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    view_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    edit_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    hidden_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT true,
    last_login_at TIMESTAMP NOT NULL DEFAULT NOW(),
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );

  ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile_no TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS access_mode TEXT NOT NULL DEFAULT 'edit';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS owner_uid TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_name TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_organization_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_project_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS view_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS edit_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS hidden_forms JSONB NOT NULL DEFAULT '[]'::jsonb;

  CREATE INDEX IF NOT EXISTS idx_users_owner_uid ON users (owner_uid);

  CREATE TABLE IF NOT EXISTS role_invitations (
    id SERIAL PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'field_worker',
    access_mode TEXT NOT NULL DEFAULT 'edit',
    owner_uid TEXT,
    organization_id TEXT,
    assigned_organization_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    assigned_project_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    state_name TEXT NOT NULL DEFAULT 'Madhya Pradesh',
    district_name TEXT NOT NULL DEFAULT 'Mandla',
    assigned_villages JSONB NOT NULL DEFAULT '[]'::jsonb,
    assigned_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    view_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    edit_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    hidden_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    invited_by_uid TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );

  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS access_mode TEXT NOT NULL DEFAULT 'edit';
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS owner_uid TEXT;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS organization_id TEXT;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS assigned_organization_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS assigned_project_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS assigned_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS view_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS edit_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS hidden_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW();

  CREATE INDEX IF NOT EXISTS idx_role_invitations_owner_uid ON role_invitations (owner_uid);

  CREATE TABLE IF NOT EXISTS beneficiaries (
    id TEXT PRIMARY KEY,
    owner_uid TEXT,
    created_by_uid TEXT,
    created_by_email TEXT,
    role TEXT DEFAULT 'field_worker',
    organization_id TEXT,
    organization_name TEXT,
    project_id TEXT,
    project_name TEXT,
    state_name TEXT,
    district_name TEXT,
    tehsil_name TEXT,
    block_name TEXT,
    cluster_name TEXT,
    village_name TEXT,
    unique_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    father_husband_name TEXT NOT NULL DEFAULT '',
    gender TEXT NOT NULL,
    village TEXT NOT NULL,
    cluster TEXT NOT NULL DEFAULT '',
    gram_panchayat TEXT NOT NULL DEFAULT '',
    samagra_id TEXT,
    aadhaar_no TEXT,
    mobile_no TEXT,
    hamlet_tola TEXT,
    head_of_hh TEXT,
    category TEXT,
    month TEXT,
    entry_date TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );

  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS owner_uid TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'field_worker';
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS organization_id TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS organization_name TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS project_id TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS project_name TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS state_name TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS district_name TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS tehsil_name TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS block_name TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS cluster_name TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS village_name TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS aadhaar_no TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS category TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS month TEXT;
  ALTER TABLE beneficiaries ADD COLUMN IF NOT EXISTS entry_date TEXT;

  CREATE INDEX IF NOT EXISTS idx_beneficiaries_owner_uid ON beneficiaries (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_beneficiaries_owner_village ON beneficiaries (owner_uid, village);
  CREATE INDEX IF NOT EXISTS idx_beneficiaries_aadhaar_no ON beneficiaries (aadhaar_no);
  CREATE INDEX IF NOT EXISTS idx_beneficiaries_created_at ON beneficiaries (created_at);

  CREATE TABLE IF NOT EXISTS beneficiary_documents (
    id TEXT PRIMARY KEY,
    beneficiary_id TEXT NOT NULL REFERENCES beneficiaries(id) ON DELETE CASCADE,
    owner_uid TEXT NOT NULL,
    uploaded_by_uid TEXT NOT NULL,
    uploaded_by_email TEXT NOT NULL,
    uploaded_by_role TEXT NOT NULL DEFAULT 'field_worker',
    village TEXT NOT NULL,
    document_type TEXT NOT NULL DEFAULT 'supporting_document',
    original_filename TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    gcs_bucket TEXT NOT NULL,
    gcs_object_path TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_beneficiary_documents_beneficiary_id ON beneficiary_documents (beneficiary_id);
  CREATE INDEX IF NOT EXISTS idx_beneficiary_documents_owner_uid ON beneficiary_documents (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_beneficiary_documents_owner_village ON beneficiary_documents (owner_uid, village);
  CREATE INDEX IF NOT EXISTS idx_beneficiary_documents_gcs_path ON beneficiary_documents (gcs_bucket, gcs_object_path);
`;

async function schemaReadyInPublic(): Promise<boolean> {
  const { rows } = await pool.query<{ table_name: string; column_name: string }>(`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('users', 'role_invitations', 'beneficiaries', 'beneficiary_documents')
  `);

  const existingByTable = new Map<string, Set<string>>();
  for (const r of rows) {
    let cols = existingByTable.get(r.table_name);
    if (!cols) {
      cols = new Set<string>();
      existingByTable.set(r.table_name, cols);
    }
    cols.add(r.column_name);
  }

  for (const [table, requiredCols] of Object.entries(REQUIRED_SCHEMA_COLUMNS)) {
    const present = existingByTable.get(table);
    if (!present) return false;
    for (const col of requiredCols) {
      if (!present.has(col)) return false;
    }
  }
  return true;
}

/**
 * Idempotent startup DDL initializer.
 * 1) Checks read-only metadata first so least-privilege SQL_USER connections
 *    never hit "permission denied for schema public" when tables already exist.
 * 2) If any required table/column is missing, runs safe IF NOT EXISTS DDL using
 *    SQL_ADMIN_USER/SQL_ADMIN_PASSWORD (when provided) or SQL_USER only when it
 *    has CREATE privilege on schema public.
 */
export async function initDatabase(): Promise<boolean> {
  if (!isSqlConfigured()) {
    return false;
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = (async () => {
    try {
      if (await schemaReadyInPublic()) {
        return true;
      }

      if (process.env.SQL_ADMIN_USER && process.env.SQL_ADMIN_PASSWORD) {
        const adminPool = new Pool({
          host: process.env.SQL_HOST,
          user: process.env.SQL_ADMIN_USER,
          password: process.env.SQL_ADMIN_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: 2,
          connectionTimeoutMillis: 15000,
        });
        try {
          await adminPool.query(IDEMPOTENT_SCHEMA_DDL);
          return true;
        } finally {
          await adminPool.end().catch(() => undefined);
        }
      }

      const privRes = await pool.query<{ can_create: boolean }>(
        `SELECT has_schema_privilege(current_user, 'public', 'CREATE') AS can_create`
      );
      if (privRes.rows[0]?.can_create) {
        await pool.query(IDEMPOTENT_SCHEMA_DDL);
        return true;
      }

      console.warn(
        'Cloud SQL schema DDL skipped at startup: current SQL_USER does not have CREATE privilege on schema public.'
      );
      return false;
    } catch (error: any) {
      const code = String(error?.code || '');
      if (code === '42501') {
        console.warn('Cloud SQL schema DDL skipped due to schema permission scope.');
      } else {
        console.warn('Database initialization warning (non-fatal):', error?.message || error);
      }
      initPromise = null;
      return false;
    }
  })();

  return initPromise;
}

export async function closeDatabasePool(): Promise<void> {
  if (global._postgresPool) {
    const p = global._postgresPool;
    global._postgresPool = undefined;
    await p.end();
  }
}
