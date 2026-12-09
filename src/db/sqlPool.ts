/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function firstNonEmpty(...values: Array<string | undefined>): string {
  for (const val of values) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function formatCloudSqlSocketPath(rawName: string): string {
  const clean = rawName.trim();
  if (!clean) return '';
  return clean.startsWith('/') ? clean : path.posix.join('/cloudsql', clean);
}

function detectMountedCloudSqlSocket(): string {
  try {
    const baseDir = '/cloudsql';
    if (!fs.existsSync(baseDir)) return '';
    const entries = fs.readdirSync(baseDir, { withFileTypes: true });
    const instanceDirs = entries
      .filter((entry) => entry.isDirectory() && entry.name.includes(':'))
      .map((entry) => path.posix.join(baseDir, entry.name));
    if (instanceDirs.length === 0) return '';
    const preferred = instanceDirs.find((dir) =>
      dir.endsWith(':sustainableagriculture-2-instance')
    );
    return preferred || instanceDirs[0];
  } catch {
    return '';
  }
}

interface ResolvedSqlConfig {
  connectionString: string;
  host: string;
  port?: number;
  user: string;
  password: string;
  database: string;
}

function resolveSqlConfig(): ResolvedSqlConfig {
  const connectionString = firstNonEmpty(
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.CLOUD_SQL_URL
  );
  const connectionName = firstNonEmpty(
    process.env.CLOUD_SQL_CONNECTION_NAME,
    process.env.SQL_INSTANCE_CONNECTION_NAME,
    process.env.INSTANCE_CONNECTION_NAME
  );
  const host = firstNonEmpty(
    process.env.SQL_HOST,
    process.env.INSTANCE_UNIX_SOCKET,
    formatCloudSqlSocketPath(connectionName),
    process.env.DB_HOST,
    process.env.PGHOST,
    detectMountedCloudSqlSocket()
  );
  const user = firstNonEmpty(
    process.env.SQL_USER,
    process.env.DB_USER,
    process.env.PGUSER
  );
  const password = firstNonEmpty(
    process.env.SQL_PASSWORD,
    process.env.DB_PASSWORD,
    process.env.PGPASSWORD
  );
  const database = firstNonEmpty(
    process.env.SQL_DB_NAME,
    process.env.SQL_DATABASE,
    process.env.DB_NAME,
    process.env.PGDATABASE
  );
  const rawPort = firstNonEmpty(
    process.env.SQL_PORT,
    process.env.DB_PORT,
    process.env.PGPORT
  );
  const parsedPort = rawPort ? Number(rawPort) : NaN;
  let port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : undefined;

  let resolvedHost = host;
  let resolvedDatabase = database;
  if (connectionString && (!resolvedHost || !resolvedDatabase)) {
    try {
      const parsedUrl = new URL(connectionString);
      if (!resolvedHost) {
        resolvedHost =
          parsedUrl.searchParams.get('host') || parsedUrl.hostname || detectMountedCloudSqlSocket();
      }
      if (!resolvedDatabase) {
        resolvedDatabase = parsedUrl.pathname.replace(/^\/+/, '');
      }
      if (!port && parsedUrl.port) {
        const urlPort = Number(parsedUrl.port);
        if (Number.isFinite(urlPort) && urlPort > 0) port = urlPort;
      }
    } catch {
      // Ignore malformed connectionString when checking fallback fields
    }
  }

  return {
    connectionString,
    host: resolvedHost,
    port,
    user,
    password,
    database: resolvedDatabase,
  };
}

function buildPgPoolConfig(maxConnections: number, overrideAuth?: { user: string; password: string }): PoolConfig {
  const resolved = resolveSqlConfig();
  const isUnixSocket =
    resolved.host.startsWith('/') ||
    resolved.connectionString.includes('/cloudsql/') ||
    resolved.connectionString.includes('/app/cloudsql/');
  const sslConfig =
    process.env.SQL_SSL === 'true' && !isUnixSocket
      ? { rejectUnauthorized: false }
      : undefined;

  if (resolved.connectionString && !overrideAuth) {
    return {
      connectionString: resolved.connectionString,
      max: maxConnections,
      connectionTimeoutMillis: 15000,
      ...(sslConfig ? { ssl: sslConfig } : {}),
    };
  }

  return {
    host: resolved.host || undefined,
    ...(resolved.port ? { port: resolved.port } : {}),
    user: overrideAuth?.user ?? (resolved.user || undefined),
    password: overrideAuth?.password ?? (resolved.password || undefined),
    database: resolved.database || undefined,
    max: maxConnections,
    connectionTimeoutMillis: 15000,
    ...(sslConfig ? { ssl: sslConfig } : {}),
  };
}

export function isSqlConfigured(): boolean {
  const resolved = resolveSqlConfig();
  if (resolved.connectionString) {
    return true;
  }
  return Boolean(
    resolved.host &&
      resolved.user &&
      resolved.password &&
      resolved.database
  );
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPgPoolConfig(15));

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
    'assigned_themes',
    'view_forms',
    'edit_forms',
    'hidden_forms',
    'scoped_role_assignments',
    'has_own_admin_account',
    'active_account_mode',
  ],
  role_invitations: [
    'id',
    'email',
    'owner_uid',
    'organization_name',
    'assigned_themes',
    'scoped_role_assignments',
    'updated_at',
  ],
  organizations: ['id', 'owner_uid', 'name', 'code', 'status'],
  portal_projects: ['id', 'owner_uid', 'organization_id', 'name', 'code'],
  portal_project_locations: ['id', 'owner_uid', 'project_id', 'village'],
  portal_project_team_members: ['id', 'owner_uid', 'project_id', 'member_email'],
  location_directory: ['id', 'owner_uid', 'state_name', 'district_name', 'block_name', 'village_name'],
  dropdown_options: ['id', 'owner_uid', 'field_key', 'value'],
  portal_custom_forms: ['id', 'owner_uid', 'project_id', 'title', 'fields'],
  portal_custom_form_submissions: ['id', 'owner_uid', 'form_id', 'responses'],
  portal_audit_logs: ['id', 'owner_uid', 'actor_uid', 'action', 'summary'],
  beneficiaries: ['id', 'owner_uid', 'unique_id', 'aadhaar_no', 'category'],
  beneficiary_documents: ['id', 'beneficiary_id', 'owner_uid', 'gcs_bucket', 'gcs_object_path'],
  cra_activities: ['id', 'owner_uid', 'project_id', 'village', 'unique_id'],
  trainings_meetings: ['id', 'owner_uid', 'project_id', 'village', 'unique_id'],
  health_nutrition: ['id', 'owner_uid', 'project_id', 'village', 'unique_id'],
  convergences: ['id', 'owner_uid', 'project_id', 'village', 'activity_name'],
  sprinklers: ['id', 'owner_uid', 'project_id', 'village', 'unique_id'],
  ffs_logs: ['id', 'owner_uid', 'project_id', 'village', 'unique_id'],
  vdc_meetings: ['id', 'owner_uid', 'project_id', 'village', 'name_of_participant'],
  crop_demo_records: ['id', 'owner_uid', 'project_id', 'village', 'name_of_farmer'],
  water_budgets: ['id', 'owner_uid', 'project_id', 'village', 'budget_data'],
  net_plans: ['id', 'owner_uid', 'project_id', 'village', 'net_plan_data'],
  rainfall_logs: ['id', 'owner_uid', 'project_id', 'village', 'rainfall_data'],
  dugwell_logs: ['id', 'owner_uid', 'project_id', 'village', 'dugwell_data'],
  crop_cutting_logs: ['id', 'owner_uid', 'project_id', 'village', 'crop_cutting_data'],
};

const FORM_GEO_AUDIT_DDL = (tableName: string) => `
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS owner_uid TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS created_by_uid TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS created_by_email TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'field_worker';
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS organization_id TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS organization_name TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS project_id TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS project_name TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS state_name TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS district_name TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS tehsil_name TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS block_name TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS cluster_name TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS village_name TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS month TEXT;
  ALTER TABLE ${tableName} ADD COLUMN IF NOT EXISTS entry_date TEXT;
  CREATE INDEX IF NOT EXISTS idx_${tableName}_owner_uid ON ${tableName} (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_${tableName}_project_id ON ${tableName} (project_id);
`;

const IDEMPOTENT_SCHEMA_DDL = `
  ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile_no TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS access_mode TEXT NOT NULL DEFAULT 'edit';
  ALTER TABLE users ADD COLUMN IF NOT EXISTS owner_uid TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_id TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_name TEXT;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_organization_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_project_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS assigned_themes JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS view_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS edit_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS hidden_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS can_create_temp_forms BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS can_create_field_workers BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS can_assign_villages_to_field_workers BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS work_assignment_rows JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS scoped_role_assignments JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS has_own_admin_account BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE users ADD COLUMN IF NOT EXISTS active_account_mode TEXT NOT NULL DEFAULT 'assigned_role';
  CREATE INDEX IF NOT EXISTS idx_users_owner_uid ON users (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

  ALTER TABLE role_invitations DROP CONSTRAINT IF EXISTS role_invitations_email_key;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS access_mode TEXT NOT NULL DEFAULT 'edit';
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS owner_uid TEXT;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS organization_id TEXT;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS organization_name TEXT;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS assigned_organization_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS assigned_project_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS assigned_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS assigned_themes JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS view_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS edit_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS hidden_forms JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS can_create_temp_forms BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS can_create_field_workers BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS can_assign_villages_to_field_workers BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS work_assignment_rows JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS scoped_role_assignments JSONB NOT NULL DEFAULT '[]'::jsonb;
  ALTER TABLE role_invitations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW();
  CREATE INDEX IF NOT EXISTS idx_role_invitations_owner_uid ON role_invitations (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_role_invitations_email ON role_invitations (email);

  CREATE TABLE IF NOT EXISTS organizations (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    state_name TEXT NOT NULL DEFAULT 'Madhya Pradesh',
    district_name TEXT NOT NULL DEFAULT 'Mandla',
    contact_person TEXT NOT NULL DEFAULT '',
    contact_email TEXT NOT NULL DEFAULT '',
    contact_phone TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    created_by_uid TEXT NOT NULL,
    created_by_email TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_organizations_owner_uid ON organizations (owner_uid);

  CREATE TABLE IF NOT EXISTS portal_projects (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    organization_id TEXT NOT NULL DEFAULT '',
    organization_name TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    state_name TEXT NOT NULL DEFAULT 'Madhya Pradesh',
    district_name TEXT NOT NULL DEFAULT 'Mandla',
    tehsil TEXT NOT NULL DEFAULT '',
    block_name TEXT NOT NULL DEFAULT '',
    cluster_name TEXT NOT NULL DEFAULT '',
    village_name TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    created_by_uid TEXT NOT NULL,
    created_by_email TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_portal_projects_owner_uid ON portal_projects (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_portal_projects_org_id ON portal_projects (organization_id);

  CREATE TABLE IF NOT EXISTS portal_project_locations (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    project_id TEXT NOT NULL REFERENCES portal_projects(id) ON DELETE CASCADE,
    state_name TEXT NOT NULL DEFAULT 'Madhya Pradesh',
    district_name TEXT NOT NULL DEFAULT 'Mandla',
    tehsil TEXT NOT NULL DEFAULT '',
    block TEXT NOT NULL DEFAULT '',
    cluster TEXT NOT NULL DEFAULT '',
    village TEXT NOT NULL,
    gram_panchayat TEXT NOT NULL DEFAULT '',
    created_by_uid TEXT NOT NULL,
    created_by_email TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_portal_project_locations_project_id ON portal_project_locations (project_id);
  CREATE INDEX IF NOT EXISTS idx_portal_project_locations_owner_uid ON portal_project_locations (owner_uid);

  CREATE TABLE IF NOT EXISTS portal_project_team_members (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    project_id TEXT NOT NULL REFERENCES portal_projects(id) ON DELETE CASCADE,
    member_name TEXT NOT NULL,
    member_email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'field_worker',
    access_mode TEXT NOT NULL DEFAULT 'edit',
    assigned_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    assigned_themes JSONB NOT NULL DEFAULT '[]'::jsonb,
    view_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    edit_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    hidden_forms JSONB NOT NULL DEFAULT '[]'::jsonb,
    can_create_temp_forms BOOLEAN NOT NULL DEFAULT false,
    can_create_field_workers BOOLEAN NOT NULL DEFAULT false,
    can_assign_villages_to_field_workers BOOLEAN NOT NULL DEFAULT false,
    work_assignment_rows JSONB NOT NULL DEFAULT '[]'::jsonb,
    assigned_tehsil TEXT NOT NULL DEFAULT '',
    assigned_block TEXT NOT NULL DEFAULT '',
    assigned_cluster TEXT NOT NULL DEFAULT '',
    assigned_village TEXT NOT NULL DEFAULT '',
    assigned_villages JSONB NOT NULL DEFAULT '[]'::jsonb,
    assigned_by_uid TEXT NOT NULL,
    created_by_email TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_portal_project_team_project_id ON portal_project_team_members (project_id);
  CREATE INDEX IF NOT EXISTS idx_portal_project_team_email ON portal_project_team_members (member_email);
  CREATE INDEX IF NOT EXISTS idx_portal_project_team_owner_uid ON portal_project_team_members (owner_uid);

  CREATE TABLE IF NOT EXISTS location_directory (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    state_name TEXT NOT NULL,
    district_name TEXT NOT NULL,
    tehsil_name TEXT NOT NULL DEFAULT '',
    block_name TEXT NOT NULL,
    cluster_name TEXT NOT NULL DEFAULT '',
    gram_panchayat TEXT NOT NULL DEFAULT '',
    village_name TEXT NOT NULL,
    created_by_uid TEXT NOT NULL,
    created_by_email TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_location_directory_owner_uid ON location_directory (owner_uid);

  CREATE TABLE IF NOT EXISTS dropdown_options (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    field_key TEXT NOT NULL,
    value TEXT NOT NULL,
    created_by_uid TEXT NOT NULL,
    created_by_email TEXT NOT NULL,
    created_by_role TEXT NOT NULL DEFAULT 'admin',
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_dropdown_options_owner_uid ON dropdown_options (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_dropdown_options_field_key ON dropdown_options (field_key);

  CREATE TABLE IF NOT EXISTS portal_custom_forms (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    organization_id TEXT,
    organization_name TEXT,
    project_id TEXT,
    project_name TEXT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    fields JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT true,
    is_archived BOOLEAN NOT NULL DEFAULT false,
    archived_at TEXT,
    archived_by_uid TEXT,
    archived_by_email TEXT,
    expires_at TEXT,
    state_name TEXT NOT NULL DEFAULT 'Madhya Pradesh',
    district_name TEXT NOT NULL DEFAULT 'Mandla',
    block_name TEXT NOT NULL DEFAULT '',
    village_name TEXT NOT NULL DEFAULT '',
    created_by_uid TEXT NOT NULL,
    created_by_email TEXT NOT NULL,
    created_by_role TEXT NOT NULL DEFAULT 'project_manager',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_portal_custom_forms_owner_uid ON portal_custom_forms (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_portal_custom_forms_project_id ON portal_custom_forms (project_id);

  CREATE TABLE IF NOT EXISTS portal_custom_form_submissions (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    form_id TEXT NOT NULL REFERENCES portal_custom_forms(id) ON DELETE CASCADE,
    organization_id TEXT,
    organization_name TEXT,
    project_id TEXT,
    village TEXT NOT NULL DEFAULT '',
    state_name TEXT NOT NULL DEFAULT 'Madhya Pradesh',
    district_name TEXT NOT NULL DEFAULT 'Mandla',
    block_name TEXT NOT NULL DEFAULT '',
    responses JSONB NOT NULL DEFAULT '{}'::jsonb,
    submitted_by_uid TEXT NOT NULL,
    submitted_by_email TEXT NOT NULL,
    submitted_by_role TEXT NOT NULL DEFAULT 'field_worker',
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_portal_custom_sub_form_id ON portal_custom_form_submissions (form_id);
  CREATE INDEX IF NOT EXISTS idx_portal_custom_sub_owner_uid ON portal_custom_form_submissions (owner_uid);

  CREATE TABLE IF NOT EXISTS portal_audit_logs (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    actor_uid TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    project_id TEXT,
    village TEXT,
    summary TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_portal_audit_logs_owner_uid ON portal_audit_logs (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_portal_audit_logs_project_id ON portal_audit_logs (project_id);
  CREATE INDEX IF NOT EXISTS idx_portal_audit_logs_created_at ON portal_audit_logs (created_at);

  ${FORM_GEO_AUDIT_DDL('beneficiaries')}
  ${FORM_GEO_AUDIT_DDL('cra_activities')}
  ${FORM_GEO_AUDIT_DDL('trainings_meetings')}
  ${FORM_GEO_AUDIT_DDL('health_nutrition')}
  ${FORM_GEO_AUDIT_DDL('convergences')}
  ${FORM_GEO_AUDIT_DDL('sprinklers')}
  ${FORM_GEO_AUDIT_DDL('ffs_logs')}
  ${FORM_GEO_AUDIT_DDL('vdc_meetings')}
  ${FORM_GEO_AUDIT_DDL('crop_demo_records')}
  ${FORM_GEO_AUDIT_DDL('water_budgets')}

  CREATE TABLE IF NOT EXISTS net_plans (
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
    month TEXT,
    entry_date TEXT,
    village TEXT NOT NULL,
    farmer_name TEXT NOT NULL,
    unique_id TEXT NOT NULL DEFAULT '',
    khasra_no TEXT NOT NULL DEFAULT '',
    plan_date TEXT NOT NULL DEFAULT '',
    total_area_ha DOUBLE PRECISION NOT NULL DEFAULT 0,
    irrigated_land_ha DOUBLE PRECISION NOT NULL DEFAULT 0,
    unirrigated_land_ha DOUBLE PRECISION NOT NULL DEFAULT 0,
    wasteland_ha DOUBLE PRECISION NOT NULL DEFAULT 0,
    net_plan_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_net_plans_owner_uid ON net_plans (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_net_plans_project_id ON net_plans (project_id);

  CREATE TABLE IF NOT EXISTS rainfall_logs (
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
    month TEXT,
    entry_date TEXT,
    village TEXT NOT NULL,
    village_code TEXT NOT NULL DEFAULT '',
    gram_panchayat TEXT NOT NULL DEFAULT '',
    cluster TEXT NOT NULL DEFAULT '',
    station_id TEXT NOT NULL DEFAULT '',
    gauge_type TEXT NOT NULL DEFAULT 'Manual / Ordinary',
    gps_coordinates TEXT NOT NULL DEFAULT '',
    year TEXT NOT NULL,
    month_number INTEGER NOT NULL DEFAULT 1,
    month_year TEXT NOT NULL DEFAULT '',
    observer_name TEXT NOT NULL DEFAULT '',
    observer_mobile TEXT NOT NULL DEFAULT '',
    standard_observation_time TEXT NOT NULL DEFAULT '08:30 AM IST',
    total_monthly_rainfall_mm DOUBLE PRECISION NOT NULL DEFAULT 0,
    normal_rainfall_mm DOUBLE PRECISION,
    total_rainy_days INTEGER NOT NULL DEFAULT 0,
    total_dry_days INTEGER NOT NULL DEFAULT 0,
    highest_24hr_rainfall_mm DOUBLE PRECISION NOT NULL DEFAULT 0,
    highest_24hr_date TEXT NOT NULL DEFAULT '',
    departure_from_normal_pct DOUBLE PRECISION,
    observer_signature_date TEXT NOT NULL DEFAULT '',
    verified_by_date TEXT NOT NULL DEFAULT '',
    rainfall_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_rainfall_logs_owner_uid ON rainfall_logs (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_rainfall_logs_project_id ON rainfall_logs (project_id);

  CREATE TABLE IF NOT EXISTS dugwell_logs (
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
    month TEXT,
    entry_date TEXT,
    village TEXT NOT NULL,
    village_code TEXT NOT NULL DEFAULT '',
    gram_panchayat TEXT NOT NULL DEFAULT '',
    cluster TEXT NOT NULL DEFAULT '',
    watershed_name TEXT NOT NULL DEFAULT '',
    hydrological_year TEXT NOT NULL DEFAULT '',
    monitoring_frequency TEXT NOT NULL DEFAULT 'Monthly',
    observer_name TEXT NOT NULL DEFAULT '',
    total_observation_wells INTEGER NOT NULL DEFAULT 0,
    total_measurements_logged INTEGER NOT NULL DEFAULT 0,
    pre_monsoon_avg_bgl_m DOUBLE PRECISION,
    post_monsoon_avg_bgl_m DOUBLE PRECISION,
    net_seasonal_rise_m DOUBLE PRECISION,
    total_dry_silted_wells INTEGER NOT NULL DEFAULT 0,
    observer_signature TEXT NOT NULL DEFAULT '',
    verified_by TEXT NOT NULL DEFAULT '',
    dugwell_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_dugwell_logs_owner_uid ON dugwell_logs (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_dugwell_logs_project_id ON dugwell_logs (project_id);

  CREATE TABLE IF NOT EXISTS crop_cutting_logs (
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
    month TEXT,
    entry_date TEXT,
    village TEXT NOT NULL,
    gram_panchayat TEXT NOT NULL DEFAULT '',
    cluster TEXT NOT NULL DEFAULT '',
    year TEXT NOT NULL,
    season TEXT NOT NULL,
    crop TEXT NOT NULL,
    total_farmer_rows INTEGER NOT NULL DEFAULT 0,
    avg_demo_productivity_kg_ha DOUBLE PRECISION,
    avg_control_productivity_kg_ha DOUBLE PRECISION,
    productivity_gain_pct DOUBLE PRECISION,
    observer_name TEXT NOT NULL DEFAULT '',
    crop_cutting_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_crop_cutting_logs_owner_uid ON crop_cutting_logs (owner_uid);
  CREATE INDEX IF NOT EXISTS idx_crop_cutting_logs_project_id ON crop_cutting_logs (project_id);
`;

async function schemaReadyInPublic(): Promise<boolean> {
  const tableNames = Object.keys(REQUIRED_SCHEMA_COLUMNS);
  const { rows } = await pool.query<{ table_name: string; column_name: string }>(
    `
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])
    `,
    [tableNames]
  );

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
 * Checks read-only metadata first so least-privilege SQL_USER connections
 * skip DDL cleanly once Cloud SQL schema is up to date.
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
        const adminPool = new Pool(
          buildPgPoolConfig(2, {
            user: process.env.SQL_ADMIN_USER,
            password: process.env.SQL_ADMIN_PASSWORD,
          })
        );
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
