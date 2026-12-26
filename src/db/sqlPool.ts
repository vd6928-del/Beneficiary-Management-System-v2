/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Client, Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function detectMountedCloudSqlSocket(): string {
  const candidates = ['/app/cloudsql', '/cloudsql'];
  for (const baseDir of candidates) {
    try {
      if (!fs.existsSync(baseDir)) continue;
      const entries = fs.readdirSync(baseDir, { withFileTypes: true });
      const instanceDirs = entries
        .filter((entry) => entry.isDirectory() && entry.name.includes(':'))
        .map((entry) => path.posix.join(baseDir, entry.name));
      if (instanceDirs.length > 0) {
        const preferred = instanceDirs.find((dir) =>
          dir.endsWith(':sustainableagriculture-2-instance')
        );
        return preferred || instanceDirs[0];
      }
    } catch {
      // Ignore unreadable socket paths
    }
  }
  return '';
}

function resolveSqlConfig() {
  const host = (process.env.SQL_HOST || detectMountedCloudSqlSocket()).trim();
  const user = (process.env.SQL_USER || '').trim();
  const password = (process.env.SQL_PASSWORD || '').trim();
  const database = (process.env.SQL_DB_NAME || '').trim();
  const rawPort = (process.env.SQL_PORT || '').trim();
  const parsedPort = rawPort ? Number(rawPort) : NaN;
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : undefined;

  return { host, port, user, password, database };
}

export function buildPgPoolConfig(maxConnections = 10): PoolConfig {
  const resolved = resolveSqlConfig();
  const isUnixSocket = resolved.host.startsWith('/');
  const sslConfig =
    process.env.SQL_SSL === 'true' && !isUnixSocket
      ? { rejectUnauthorized: false }
      : undefined;

  return {
    host: resolved.host || undefined,
    ...(resolved.port ? { port: resolved.port } : {}),
    user: resolved.user || undefined,
    password: resolved.password || undefined,
    database: resolved.database || undefined,
    max: maxConnections,
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 5000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 5000,
    allowExitOnIdle: false,
    ...(sslConfig ? { ssl: sslConfig } : { ssl: false }),
  };
}

const TRANSIENT_SQL_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
]);

const TRANSIENT_SQL_MESSAGE_FRAGMENTS = [
  'connection terminated unexpectedly',
  'connection terminated',
  'client has encountered a connection error',
  'terminating connection due to administrator command',
  'server closed the connection unexpectedly',
  'connection ended unexpectedly',
  'socket hang up',
  'the database system is starting up',
  'the database system is shutting down',
  'connection timeout',
  'timeout expired',
];

function extractErrorChain(error: unknown): Array<{ code: string; message: string }> {
  const out: Array<{ code: string; message: string }> = [];
  let curr: any = error;
  for (let depth = 0; depth < 6 && curr; depth++) {
    const code = typeof curr?.code === 'string' ? curr.code.trim() : '';
    const message = typeof curr?.message === 'string' ? curr.message.trim().toLowerCase() : '';
    out.push({ code, message });
    curr = curr?.cause;
  }
  return out;
}

export function extractSqlErrorCode(error: unknown): string {
  for (const { code } of extractErrorChain(error)) {
    if (code) return code;
  }
  return '';
}

export function isTransientSqlError(error: unknown): boolean {
  for (const { code, message } of extractErrorChain(error)) {
    if (code && TRANSIENT_SQL_ERROR_CODES.has(code)) {
      return true;
    }
    if (message && TRANSIENT_SQL_MESSAGE_FRAGMENTS.some((frag) => message.includes(frag))) {
      return true;
    }
  }
  return false;
}

export function isSqlConfigured(): boolean {
  const resolved = resolveSqlConfig();
  return Boolean(
    resolved.host &&
      resolved.user &&
      resolved.password &&
      resolved.database
  );
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPgPoolConfig(10));
    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const sqlDb = drizzle(pool, { schema });

const LAND_RECORDS_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "land_records" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "village" text NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "cluster" text DEFAULT '' NOT NULL,
  "farmer_name" text DEFAULT '' NOT NULL,
  "family_unique_id" text DEFAULT '' NOT NULL,
  "unique_id" text DEFAULT '' NOT NULL,
  "father_husband_name" text DEFAULT '' NOT NULL,
  "gender" text DEFAULT '' NOT NULL,
  "category" text DEFAULT '' NOT NULL,
  "ownership_type" text DEFAULT 'Self-owned Land' NOT NULL,
  "khasra_number" text DEFAULT '' NOT NULL,
  "land_type" text DEFAULT 'Irrigated' NOT NULL,
  "soil_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "total_land_holding_ha" double precision DEFAULT 0 NOT NULL,
  "cultivable_area_ha" double precision DEFAULT 0 NOT NULL,
  "net_sown_area_ha" double precision DEFAULT 0 NOT NULL,
  "kharif_sown_area_ha" double precision DEFAULT 0 NOT NULL,
  "kharif_fallow_land_ha" double precision DEFAULT 0 NOT NULL,
  "rabi_sown_area_ha" double precision DEFAULT 0 NOT NULL,
  "rabi_fallow_land_ha" double precision DEFAULT 0 NOT NULL,
  "zayad_sown_area_ha" double precision DEFAULT 0 NOT NULL,
  "zayad_fallow_land_ha" double precision DEFAULT 0 NOT NULL,
  "irrigation_sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "irrigation_source_areas" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "irrigation_status" text DEFAULT 'Fully Irrigated' NOT NULL,
  "major_kharif_crops" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "major_rabi_crops" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "horticulture_plantation_area_ha" double precision DEFAULT 0 NOT NULL,
  "major_zayadi_crops" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "micro_irrigation_systems" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "irrigation_method_areas" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "land_slope" text DEFAULT 'Flat' NOT NULL,
  "forest_revenue_land_type" text DEFAULT 'Private Revenue Land' NOT NULL,
  "existing_trees_count" integer DEFAULT 0 NOT NULL,
  "fodder_pasture_area_ha" double precision DEFAULT 0 NOT NULL,
  "barren_wasteland_non_agri_area_ha" double precision DEFAULT 0 NOT NULL,
  "bushes_scrub_land_area_ha" double precision DEFAULT 0 NOT NULL,
  "stony_land_area_ha" double precision DEFAULT 0 NOT NULL,
  "cultivable_wasteland_area_ha" double precision DEFAULT 0 NOT NULL,
  "organic_farming_area_ha" double precision DEFAULT 0 NOT NULL,
  "gps_coordinates" text DEFAULT '' NOT NULL
);
ALTER TABLE "land_records" ADD COLUMN IF NOT EXISTS "gender" text DEFAULT '' NOT NULL;
ALTER TABLE "land_records" ADD COLUMN IF NOT EXISTS "category" text DEFAULT '' NOT NULL;
ALTER TABLE "land_records" ADD COLUMN IF NOT EXISTS "barren_wasteland_non_agri_area_ha" double precision DEFAULT 0 NOT NULL;
ALTER TABLE "land_records" ADD COLUMN IF NOT EXISTS "bushes_scrub_land_area_ha" double precision DEFAULT 0 NOT NULL;
ALTER TABLE "land_records" ADD COLUMN IF NOT EXISTS "stony_land_area_ha" double precision DEFAULT 0 NOT NULL;
ALTER TABLE "land_records" ADD COLUMN IF NOT EXISTS "cultivable_wasteland_area_ha" double precision DEFAULT 0 NOT NULL;
ALTER TABLE "land_records" ADD COLUMN IF NOT EXISTS "irrigation_source_areas" jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE "land_records" ADD COLUMN IF NOT EXISTS "irrigation_method_areas" jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE "land_records" ADD COLUMN IF NOT EXISTS "family_unique_id" text DEFAULT '' NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_land_records_owner_uid" ON "land_records" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_land_records_project_id" ON "land_records" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_land_records_family_unique_id" ON "land_records" ("family_unique_id");
`;

let landRecordsSchemaEnsureInFlight: Promise<boolean> | null = null;

/**
 * On-demand only (never called at startup or on healthy databases):
 * Creates/aligns land_records if a query actually hits 42P01 (missing table) or 42703 (missing column),
 * e.g. on a production/published database where drizzle-kit push was not run manually.
 */
export async function ensureLandRecordsSchemaOnDemand(): Promise<boolean> {
  if (landRecordsSchemaEnsureInFlight) {
    return landRecordsSchemaEnsureInFlight;
  }

  landRecordsSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(LAND_RECORDS_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(LAND_RECORDS_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "land_records" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand land_records admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand land_records schema ensure failed:', err);
      return false;
    } finally {
      landRecordsSchemaEnsureInFlight = null;
    }
  })();

  return landRecordsSchemaEnsureInFlight;
}

const WATER_STORAGE_STRUCTURES_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "water_storage_structures" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "village" text NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "cluster" text DEFAULT '' NOT NULL,
  "ownership" text DEFAULT 'Individual' NOT NULL,
  "ownership_other_name" text DEFAULT '' NOT NULL,
  "family_unique_id" text DEFAULT '' NOT NULL,
  "member_unique_id" text DEFAULT '' NOT NULL,
  "beneficiary_name" text DEFAULT '' NOT NULL,
  "father_husband_name" text DEFAULT '' NOT NULL,
  "gender" text DEFAULT '' NOT NULL,
  "aadhaar_number" text DEFAULT '' NOT NULL,
  "mobile_number" text DEFAULT '' NOT NULL,
  "khasra_number" text DEFAULT '' NOT NULL,
  "total_area_ha" double precision DEFAULT 0 NOT NULL,
  "structure_type" text DEFAULT 'Farm Pond' NOT NULL,
  "work_year" text DEFAULT '' NOT NULL,
  "work_month" text DEFAULT '' NOT NULL,
  "work_starting_date" text DEFAULT '' NOT NULL,
  "work_end_date" text DEFAULT '' NOT NULL,
  "work_status" text DEFAULT 'Planned' NOT NULL,
  "type_of_work" text DEFAULT 'New' NOT NULL,
  "gps_coordinates" text DEFAULT '' NOT NULL,
  "estimated_cost" double precision DEFAULT 0 NOT NULL,
  "total_actual_expenses" double precision DEFAULT 0 NOT NULL,
  "cash_contribution" double precision DEFAULT 0 NOT NULL,
  "kind_shramdan_contribution" double precision DEFAULT 0 NOT NULL,
  "total_contribution" double precision DEFAULT 0 NOT NULL,
  "avg_width_m" double precision DEFAULT 0 NOT NULL,
  "avg_height_depth_m" double precision DEFAULT 0 NOT NULL,
  "avg_length_or_backwater_m" double precision DEFAULT 0 NOT NULL,
  "volume_m3" double precision DEFAULT 0 NOT NULL,
  "storage_capacity_tcm" double precision DEFAULT 0 NOT NULL,
  "before_work_photo" text DEFAULT '' NOT NULL,
  "before_work_photo_gps" text DEFAULT '' NOT NULL,
  "before_work_photo_captured_at" text DEFAULT '' NOT NULL,
  "during_work_photo" text DEFAULT '' NOT NULL,
  "during_work_photo_gps" text DEFAULT '' NOT NULL,
  "during_work_photo_captured_at" text DEFAULT '' NOT NULL,
  "after_work_photo" text DEFAULT '' NOT NULL,
  "after_work_photo_gps" text DEFAULT '' NOT NULL,
  "after_work_photo_captured_at" text DEFAULT '' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_water_storage_structures_owner_uid" ON "water_storage_structures" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_water_storage_structures_project_id" ON "water_storage_structures" ("project_id");
`;

let waterStorageStructuresSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureWaterStorageStructuresSchemaOnDemand(): Promise<boolean> {
  if (waterStorageStructuresSchemaEnsureInFlight) {
    return waterStorageStructuresSchemaEnsureInFlight;
  }

  waterStorageStructuresSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(WATER_STORAGE_STRUCTURES_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(WATER_STORAGE_STRUCTURES_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "water_storage_structures" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand water_storage_structures admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand water_storage_structures schema ensure failed:', err);
      return false;
    } finally {
      waterStorageStructuresSchemaEnsureInFlight = null;
    }
  })();

  return waterStorageStructuresSchemaEnsureInFlight;
}

const SWC_WORKS_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "swc_works" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "village" text NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "cluster" text DEFAULT '' NOT NULL,
  "ownership" text DEFAULT 'Individual' NOT NULL,
  "ownership_other_name" text DEFAULT '' NOT NULL,
  "family_unique_id" text DEFAULT '' NOT NULL,
  "member_unique_id" text DEFAULT '' NOT NULL,
  "beneficiary_name" text DEFAULT '' NOT NULL,
  "father_husband_name" text DEFAULT '' NOT NULL,
  "gender" text DEFAULT '' NOT NULL,
  "aadhaar_number" text DEFAULT '' NOT NULL,
  "mobile_number" text DEFAULT '' NOT NULL,
  "khasra_number" text DEFAULT '' NOT NULL,
  "total_area_ha" double precision DEFAULT 0 NOT NULL,
  "swc_work_category" text DEFAULT 'Area Treatment' NOT NULL,
  "activity_work" text DEFAULT '' NOT NULL,
  "type_of_work" text DEFAULT 'New' NOT NULL,
  "work_status" text DEFAULT 'Planned' NOT NULL,
  "work_year" text DEFAULT '' NOT NULL,
  "work_month" text DEFAULT '' NOT NULL,
  "work_starting_date" text DEFAULT '' NOT NULL,
  "work_end_date" text DEFAULT '' NOT NULL,
  "gps_coordinates" text DEFAULT '' NOT NULL,
  "estimated_cost" double precision DEFAULT 0 NOT NULL,
  "total_actual_expenses" double precision DEFAULT 0 NOT NULL,
  "cash_contribution" double precision DEFAULT 0 NOT NULL,
  "kind_shramdan_contribution" double precision DEFAULT 0 NOT NULL,
  "total_contribution" double precision DEFAULT 0 NOT NULL,
  "has_dimensions" text DEFAULT 'Yes' NOT NULL,
  "num_units" double precision DEFAULT 0 NOT NULL,
  "avg_width_m" double precision DEFAULT 0 NOT NULL,
  "avg_height_depth_m" double precision DEFAULT 0 NOT NULL,
  "avg_length_m" double precision DEFAULT 0 NOT NULL,
  "earthwork_cum" double precision DEFAULT 0 NOT NULL,
  "saplings_slips_count" integer DEFAULT 0 NOT NULL,
  "area_treated_ha" double precision DEFAULT 0 NOT NULL,
  "before_work_photo" text DEFAULT '' NOT NULL,
  "before_work_photo_gps" text DEFAULT '' NOT NULL,
  "before_work_photo_captured_at" text DEFAULT '' NOT NULL,
  "during_work_photo" text DEFAULT '' NOT NULL,
  "during_work_photo_gps" text DEFAULT '' NOT NULL,
  "during_work_photo_captured_at" text DEFAULT '' NOT NULL,
  "after_work_photo" text DEFAULT '' NOT NULL,
  "after_work_photo_gps" text DEFAULT '' NOT NULL,
  "after_work_photo_captured_at" text DEFAULT '' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_swc_works_owner_uid" ON "swc_works" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_swc_works_project_id" ON "swc_works" ("project_id");
`;

let swcWorksSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureSwcWorksSchemaOnDemand(): Promise<boolean> {
  if (swcWorksSchemaEnsureInFlight) {
    return swcWorksSchemaEnsureInFlight;
  }

  swcWorksSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(SWC_WORKS_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(SWC_WORKS_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "swc_works" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand swc_works admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand swc_works schema ensure failed:', err);
      return false;
    } finally {
      swcWorksSchemaEnsureInFlight = null;
    }
  })();

  return swcWorksSchemaEnsureInFlight;
}

const TRAININGS_MEETINGS_ON_DEMAND_DDL = `
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "meeting_id" text DEFAULT '' NOT NULL;
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "aadhaar_no" text DEFAULT '' NOT NULL;
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "participants" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;
`;

let trainingsMeetingsSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureTrainingsMeetingsSchemaOnDemand(): Promise<boolean> {
  if (trainingsMeetingsSchemaEnsureInFlight) {
    return trainingsMeetingsSchemaEnsureInFlight;
  }

  trainingsMeetingsSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(TRAININGS_MEETINGS_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(TRAININGS_MEETINGS_ON_DEMAND_DDL);
          return true;
        } catch (adminErr) {
          console.error('On-demand trainings_meetings admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand trainings_meetings schema ensure failed:', err);
      return false;
    } finally {
      trainingsMeetingsSchemaEnsureInFlight = null;
    }
  })();

  return trainingsMeetingsSchemaEnsureInFlight;
}

const CRA_ACTIVITIES_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "cra_activities" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "cluster" text DEFAULT '' NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "village" text NOT NULL,
  "unique_id" text NOT NULL,
  "name_of_farmer" text NOT NULL,
  "father_husband_name" text DEFAULT '' NOT NULL,
  "gender" text NOT NULL,
  "beneficiary_type" text NOT NULL,
  "year" text NOT NULL,
  "season" text NOT NULL,
  "theme" text NOT NULL,
  "activity_name" text NOT NULL,
  "unit1_name" text NOT NULL,
  "unit1_value" double precision NOT NULL,
  "unit2_name" text,
  "unit2_value" double precision,
  "unit3_name" text,
  "unit3_value" double precision,
  "remark" text,
  "form_data" jsonb DEFAULT '{}'::jsonb NOT NULL
);
ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "gram_panchayat" text DEFAULT '' NOT NULL;
ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "form_data" jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_cra_activities_owner_uid" ON "cra_activities" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_cra_activities_project_id" ON "cra_activities" ("project_id");
`;

let craActivitiesSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureCraActivitiesSchemaOnDemand(): Promise<boolean> {
  if (craActivitiesSchemaEnsureInFlight) {
    return craActivitiesSchemaEnsureInFlight;
  }

  craActivitiesSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(CRA_ACTIVITIES_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(CRA_ACTIVITIES_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "cra_activities" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand cra_activities admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand cra_activities schema ensure failed:', err);
      return false;
    } finally {
      craActivitiesSchemaEnsureInFlight = null;
    }
  })();

  return craActivitiesSchemaEnsureInFlight;
}

const FINANCE_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "finance_grants" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text,
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "financial_year" text DEFAULT '' NOT NULL,
  "receipt_date" text DEFAULT '' NOT NULL,
  "grant_code" text DEFAULT '' NOT NULL,
  "donor_name" text DEFAULT '' NOT NULL,
  "grant_title" text DEFAULT '' NOT NULL,
  "tranche_no" text DEFAULT '' NOT NULL,
  "sanctioned_amount" double precision DEFAULT 0 NOT NULL,
  "received_amount" double precision DEFAULT 0 NOT NULL,
  "payment_mode" text DEFAULT 'NEFT / RTGS' NOT NULL,
  "reference_no" text DEFAULT '' NOT NULL,
  "bank_account" text DEFAULT '' NOT NULL,
  "utilization_deadline" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'Sanctioned' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_finance_grants_owner_uid" ON "finance_grants" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_finance_grants_project_id" ON "finance_grants" ("project_id");

CREATE TABLE IF NOT EXISTS "finance_budgets" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text,
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "financial_year" text DEFAULT '' NOT NULL,
  "budget_code" text DEFAULT '' NOT NULL,
  "budget_head" text DEFAULT '' NOT NULL,
  "sub_head" text DEFAULT '' NOT NULL,
  "linked_grant_id" text DEFAULT '' NOT NULL,
  "linked_grant_title" text DEFAULT '' NOT NULL,
  "allocated_amount" double precision DEFAULT 0 NOT NULL,
  "revised_amount" double precision DEFAULT 0 NOT NULL,
  "q1_allocation" double precision DEFAULT 0 NOT NULL,
  "q2_allocation" double precision DEFAULT 0 NOT NULL,
  "q3_allocation" double precision DEFAULT 0 NOT NULL,
  "q4_allocation" double precision DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'Approved' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_finance_budgets_owner_uid" ON "finance_budgets" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_finance_budgets_project_id" ON "finance_budgets" ("project_id");

CREATE TABLE IF NOT EXISTS "finance_expenses" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text,
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "financial_year" text DEFAULT '' NOT NULL,
  "expense_date" text DEFAULT '' NOT NULL,
  "voucher_no" text DEFAULT '' NOT NULL,
  "linked_budget_id" text DEFAULT '' NOT NULL,
  "budget_head" text DEFAULT '' NOT NULL,
  "sub_head" text DEFAULT '' NOT NULL,
  "linked_grant_id" text DEFAULT '' NOT NULL,
  "linked_grant_title" text DEFAULT '' NOT NULL,
  "activity_theme" text DEFAULT '' NOT NULL,
  "payee_type" text DEFAULT 'other' NOT NULL,
  "payee_account_id" text DEFAULT '' NOT NULL,
  "payee_unique_id" text DEFAULT '' NOT NULL,
  "payee_details" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "vendor_payee_name" text DEFAULT '' NOT NULL,
  "payment_mode" text DEFAULT 'NEFT / RTGS' NOT NULL,
  "reference_no" text DEFAULT '' NOT NULL,
  "gross_amount" double precision DEFAULT 0 NOT NULL,
  "tds_deduction" double precision DEFAULT 0 NOT NULL,
  "net_amount" double precision DEFAULT 0 NOT NULL,
  "bill_invoice_no" text DEFAULT '' NOT NULL,
  "approval_status" text DEFAULT 'Pending' NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "payee_type" text DEFAULT 'other' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "payee_account_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "payee_unique_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "payee_details" jsonb DEFAULT '{}'::jsonb NOT NULL;
ALTER TABLE "finance_grants" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_grants" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_grants" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_grants" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_budgets" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_budgets" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_budgets" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_budgets" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_finance_expenses_owner_uid" ON "finance_expenses" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_finance_expenses_project_id" ON "finance_expenses" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_finance_expenses_payee_type" ON "finance_expenses" ("payee_type");

CREATE TABLE IF NOT EXISTS "finance_masters" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text,
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "item_type" text DEFAULT 'budget_head' NOT NULL,
  "code" text DEFAULT '' NOT NULL,
  "name" text DEFAULT '' NOT NULL,
  "category_type" text DEFAULT 'Program Cost' NOT NULL,
  "parent_head_id" text DEFAULT '' NOT NULL,
  "parent_head_name" text DEFAULT '' NOT NULL,
  "parent_sub_head_id" text DEFAULT '' NOT NULL,
  "parent_sub_head_name" text DEFAULT '' NOT NULL,
  "unit_of_measure" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'Active' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_finance_masters_owner_uid" ON "finance_masters" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_finance_masters_project_id" ON "finance_masters" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_finance_masters_item_type" ON "finance_masters" ("item_type");

CREATE TABLE IF NOT EXISTS "finance_beneficiary_accounts" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text,
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "beneficiary_id" text DEFAULT '' NOT NULL,
  "beneficiary_unique_id" text DEFAULT '' NOT NULL,
  "beneficiary_name" text DEFAULT '' NOT NULL,
  "father_husband_name" text DEFAULT '' NOT NULL,
  "aadhaar_no" text DEFAULT '' NOT NULL,
  "mobile_no" text DEFAULT '' NOT NULL,
  "pan_number" text DEFAULT '' NOT NULL,
  "pan_verification_status" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "bank_name" text DEFAULT '' NOT NULL,
  "branch_name" text DEFAULT '' NOT NULL,
  "ifsc_code" text DEFAULT '' NOT NULL,
  "account_number" text DEFAULT '' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL,
  "aadhaar_attachment" text DEFAULT '' NOT NULL,
  "pan_attachment" text DEFAULT '' NOT NULL,
  "bank_passbook_attachment" text DEFAULT '' NOT NULL
);
ALTER TABLE "finance_beneficiary_accounts" ADD COLUMN IF NOT EXISTS "gram_panchayat" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_beneficiary_accounts" ADD COLUMN IF NOT EXISTS "father_husband_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_beneficiary_accounts" ADD COLUMN IF NOT EXISTS "aadhaar_no" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_beneficiary_accounts" ADD COLUMN IF NOT EXISTS "mobile_no" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_beneficiary_accounts" ADD COLUMN IF NOT EXISTS "aadhaar_attachment" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_beneficiary_accounts" ADD COLUMN IF NOT EXISTS "pan_attachment" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_beneficiary_accounts" ADD COLUMN IF NOT EXISTS "bank_passbook_attachment" text DEFAULT '' NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_finance_ben_acc_owner_uid" ON "finance_beneficiary_accounts" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_finance_ben_acc_project_id" ON "finance_beneficiary_accounts" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_finance_ben_acc_pan" ON "finance_beneficiary_accounts" ("pan_number");

CREATE TABLE IF NOT EXISTS "finance_vendor_accounts" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text,
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "unique_id" text DEFAULT '' NOT NULL,
  "vendor_type" text DEFAULT 'Supplier' NOT NULL,
  "constitution_type" text DEFAULT 'Proprietorship' NOT NULL,
  "contact_person_name" text DEFAULT '' NOT NULL,
  "legal_name" text DEFAULT '' NOT NULL,
  "trade_name" text DEFAULT '' NOT NULL,
  "vendor_state" text DEFAULT '' NOT NULL,
  "vendor_district" text DEFAULT '' NOT NULL,
  "city" text DEFAULT '' NOT NULL,
  "pin_code" text DEFAULT '' NOT NULL,
  "full_address" text DEFAULT '' NOT NULL,
  "tds_applicable" text DEFAULT 'No' NOT NULL,
  "lower_nil_tds_cert_no" text DEFAULT '' NOT NULL,
  "tds_section_rate" text DEFAULT '' NOT NULL,
  "gst_registration_status" text DEFAULT 'Unregistered' NOT NULL,
  "gstin_uin" text DEFAULT '' NOT NULL,
  "mobile_no" text DEFAULT '' NOT NULL,
  "alternate_mobile_no" text DEFAULT '' NOT NULL,
  "email_id" text DEFAULT '' NOT NULL,
  "aadhaar_no" text DEFAULT '' NOT NULL,
  "pan_number" text DEFAULT '' NOT NULL,
  "msme_udyam_no" text DEFAULT '' NOT NULL,
  "msme_enterprise_type" text DEFAULT 'Not Applicable' NOT NULL,
  "msme_major_activity" text DEFAULT 'Not Applicable' NOT NULL,
  "account_type" text DEFAULT 'Current' NOT NULL,
  "account_holder_name" text DEFAULT '' NOT NULL,
  "bank_name" text DEFAULT '' NOT NULL,
  "branch_name" text DEFAULT '' NOT NULL,
  "bank_account_number" text DEFAULT '' NOT NULL,
  "ifsc_code" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'Active' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL,
  "bank_proof_attachment" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_finance_vnd_acc_owner_uid" ON "finance_vendor_accounts" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_finance_vnd_acc_project_id" ON "finance_vendor_accounts" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_finance_vnd_acc_unique_id" ON "finance_vendor_accounts" ("unique_id");
CREATE INDEX IF NOT EXISTS "idx_finance_vnd_acc_pan" ON "finance_vendor_accounts" ("pan_number");

CREATE TABLE IF NOT EXISTS "finance_work_orders" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text,
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "work_order_no" text DEFAULT '' NOT NULL,
  "work_order_date" text DEFAULT '' NOT NULL,
  "financial_year" text DEFAULT '' NOT NULL,
  "vendor_id" text DEFAULT '' NOT NULL,
  "vendor_name" text DEFAULT '' NOT NULL,
  "vendor_gstin" text DEFAULT '' NOT NULL,
  "vendor_pan" text DEFAULT '' NOT NULL,
  "vendor_mobile" text DEFAULT '' NOT NULL,
  "work_title" text DEFAULT '' NOT NULL,
  "site_reference" text DEFAULT '' NOT NULL,
  "work_start_date" text DEFAULT '' NOT NULL,
  "expected_completion_date" text DEFAULT '' NOT NULL,
  "linked_godown_id" text DEFAULT '' NOT NULL,
  "linked_godown_name" text DEFAULT '' NOT NULL,
  "order_status" text DEFAULT 'Draft' NOT NULL,
  "line_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "sub_total_base_amount" double precision DEFAULT 0 NOT NULL,
  "total_gst_amount" double precision DEFAULT 0 NOT NULL,
  "gross_work_order_value" double precision DEFAULT 0 NOT NULL,
  "retention_pct" double precision DEFAULT 0 NOT NULL,
  "retention_amount" double precision DEFAULT 0 NOT NULL,
  "tds_pct" double precision DEFAULT 0 NOT NULL,
  "tds_amount" double precision DEFAULT 0 NOT NULL,
  "net_payable_ceiling" double precision DEFAULT 0 NOT NULL,
  "billed_paid_amount" double precision DEFAULT 0 NOT NULL,
  "remaining_balance" double precision DEFAULT 0 NOT NULL,
  "remarks" text DEFAULT '' NOT NULL,
  "cost_category_id" text DEFAULT '' NOT NULL,
  "cost_category_name" text DEFAULT '' NOT NULL,
  "cost_centre_id" text DEFAULT '' NOT NULL,
  "cost_centre_name" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_fin_wo_owner_uid" ON "finance_work_orders" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_fin_wo_project_id" ON "finance_work_orders" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_fin_wo_fy" ON "finance_work_orders" ("financial_year");
CREATE INDEX IF NOT EXISTS "idx_fin_wo_vendor_id" ON "finance_work_orders" ("vendor_id");

CREATE TABLE IF NOT EXISTS "finance_purchase_orders" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text,
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "po_number" text DEFAULT '' NOT NULL,
  "po_date" text DEFAULT '' NOT NULL,
  "financial_year" text DEFAULT '' NOT NULL,
  "vendor_id" text DEFAULT '' NOT NULL,
  "vendor_name" text DEFAULT '' NOT NULL,
  "vendor_gstin" text DEFAULT '' NOT NULL,
  "vendor_pan" text DEFAULT '' NOT NULL,
  "vendor_mobile" text DEFAULT '' NOT NULL,
  "delivery_godown_id" text DEFAULT '' NOT NULL,
  "delivery_godown_name" text DEFAULT '' NOT NULL,
  "godown_location_address" text DEFAULT '' NOT NULL,
  "godown_incharge_name" text DEFAULT '' NOT NULL,
  "godown_incharge_phone" text DEFAULT '' NOT NULL,
  "expected_delivery_date" text DEFAULT '' NOT NULL,
  "po_status" text DEFAULT 'Draft' NOT NULL,
  "line_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "total_taxable_amount" double precision DEFAULT 0 NOT NULL,
  "total_gst_amount" double precision DEFAULT 0 NOT NULL,
  "freight_loading_charges" double precision DEFAULT 0 NOT NULL,
  "grand_total_po_value" double precision DEFAULT 0 NOT NULL,
  "invoiced_paid_amount" double precision DEFAULT 0 NOT NULL,
  "pending_payable_balance" double precision DEFAULT 0 NOT NULL,
  "remarks" text DEFAULT '' NOT NULL,
  "cost_category_id" text DEFAULT '' NOT NULL,
  "cost_category_name" text DEFAULT '' NOT NULL,
  "cost_centre_id" text DEFAULT '' NOT NULL,
  "cost_centre_name" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_fin_po_owner_uid" ON "finance_purchase_orders" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_fin_po_project_id" ON "finance_purchase_orders" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_fin_po_fy" ON "finance_purchase_orders" ("financial_year");
CREATE INDEX IF NOT EXISTS "idx_fin_po_vendor_id" ON "finance_purchase_orders" ("vendor_id");
CREATE INDEX IF NOT EXISTS "idx_fin_po_godown_id" ON "finance_purchase_orders" ("delivery_godown_id");

ALTER TABLE "finance_work_orders" ADD COLUMN IF NOT EXISTS "location_scope_type" text DEFAULT 'Project Village' NOT NULL;
ALTER TABLE "finance_work_orders" ADD COLUMN IF NOT EXISTS "office_level_type" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_work_orders" ADD COLUMN IF NOT EXISTS "office_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_work_orders" ADD COLUMN IF NOT EXISTS "office_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_work_orders" ADD COLUMN IF NOT EXISTS "office_address" text DEFAULT '' NOT NULL;

ALTER TABLE "finance_purchase_orders" ADD COLUMN IF NOT EXISTS "location_scope_type" text DEFAULT 'Project Village' NOT NULL;
ALTER TABLE "finance_purchase_orders" ADD COLUMN IF NOT EXISTS "office_level_type" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_purchase_orders" ADD COLUMN IF NOT EXISTS "office_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_purchase_orders" ADD COLUMN IF NOT EXISTS "office_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_purchase_orders" ADD COLUMN IF NOT EXISTS "office_address" text DEFAULT '' NOT NULL;
`;

let financeSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureFinanceSchemaOnDemand(): Promise<boolean> {
  if (financeSchemaEnsureInFlight) {
    return financeSchemaEnsureInFlight;
  }

  financeSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(FINANCE_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(FINANCE_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "finance_grants", "finance_budgets", "finance_expenses", "finance_masters", "finance_beneficiary_accounts", "finance_vendor_accounts", "finance_work_orders", "finance_purchase_orders" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand finance admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand finance schema ensure failed:', err);
      return false;
    } finally {
      financeSchemaEnsureInFlight = null;
    }
  })();

  return financeSchemaEnsureInFlight;
}

const DASHBOARD_CONFIGS_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "dashboard_configs" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text NOT NULL,
  "scope_type" text DEFAULT 'user_layout' NOT NULL,
  "visibility" text DEFAULT 'private' NOT NULL,
  "name" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "created_by_uid" text NOT NULL,
  "created_by_email" text NOT NULL,
  "created_by_role" text DEFAULT 'field_worker' NOT NULL,
  "target_role" text DEFAULT 'all' NOT NULL,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_dashboard_configs_owner_uid" ON "dashboard_configs" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_dashboard_configs_owner_scope" ON "dashboard_configs" ("owner_uid", "scope_type");
CREATE INDEX IF NOT EXISTS "idx_dashboard_configs_created_by" ON "dashboard_configs" ("created_by_uid");
`;

let dashboardConfigsSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureDashboardConfigsSchemaOnDemand(): Promise<boolean> {
  if (dashboardConfigsSchemaEnsureInFlight) {
    return dashboardConfigsSchemaEnsureInFlight;
  }

  dashboardConfigsSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(DASHBOARD_CONFIGS_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(DASHBOARD_CONFIGS_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "dashboard_configs" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand dashboard_configs admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand dashboard_configs schema ensure failed:', err);
      return false;
    } finally {
      dashboardConfigsSchemaEnsureInFlight = null;
    }
  })();

  return dashboardConfigsSchemaEnsureInFlight;
}

const COST_MASTERS_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "cost_categories" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "code" text DEFAULT '' NOT NULL,
  "name" text DEFAULT '' NOT NULL,
  "allocation_scope" text DEFAULT 'All Modules' NOT NULL,
  "allow_revenue_items" boolean DEFAULT true NOT NULL,
  "allow_non_revenue_items" boolean DEFAULT false NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'Active' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_cost_categories_owner_uid" ON "cost_categories" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_cost_categories_org_id" ON "cost_categories" ("organization_id");

CREATE TABLE IF NOT EXISTS "cost_centres" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "cost_category_id" text DEFAULT '' NOT NULL,
  "cost_category_name" text DEFAULT '' NOT NULL,
  "code" text DEFAULT '' NOT NULL,
  "name" text DEFAULT '' NOT NULL,
  "centre_type" text DEFAULT 'Project' NOT NULL,
  "linked_project_id" text DEFAULT '' NOT NULL,
  "linked_project_name" text DEFAULT '' NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'Active' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_cost_centres_owner_uid" ON "cost_centres" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_cost_centres_org_id" ON "cost_centres" ("organization_id");
CREATE INDEX IF NOT EXISTS "idx_cost_centres_category_id" ON "cost_centres" ("cost_category_id");

ALTER TABLE "finance_grants" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_grants" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_grants" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_grants" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;

ALTER TABLE "finance_budgets" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_budgets" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_budgets" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_budgets" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;

ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "finance_expenses" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;

ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "cra_activities" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;

ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "trainings_meetings" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;

ALTER TABLE "health_nutrition" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "health_nutrition" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "health_nutrition" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "health_nutrition" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;

ALTER TABLE "convergences" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "convergences" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "convergences" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "convergences" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;

ALTER TABLE "sprinklers" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "sprinklers" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "sprinklers" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "sprinklers" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;

ALTER TABLE "crop_demo_records" ADD COLUMN IF NOT EXISTS "cost_category_id" text DEFAULT '' NOT NULL;
ALTER TABLE "crop_demo_records" ADD COLUMN IF NOT EXISTS "cost_category_name" text DEFAULT '' NOT NULL;
ALTER TABLE "crop_demo_records" ADD COLUMN IF NOT EXISTS "cost_centre_id" text DEFAULT '' NOT NULL;
ALTER TABLE "crop_demo_records" ADD COLUMN IF NOT EXISTS "cost_centre_name" text DEFAULT '' NOT NULL;

ALTER TABLE "cost_categories" ADD COLUMN IF NOT EXISTS "location_scope_type" text DEFAULT 'Project Village' NOT NULL;
ALTER TABLE "cost_categories" ADD COLUMN IF NOT EXISTS "office_level_type" text DEFAULT '' NOT NULL;
ALTER TABLE "cost_categories" ADD COLUMN IF NOT EXISTS "office_id" text DEFAULT '' NOT NULL;
ALTER TABLE "cost_categories" ADD COLUMN IF NOT EXISTS "office_name" text DEFAULT '' NOT NULL;
ALTER TABLE "cost_categories" ADD COLUMN IF NOT EXISTS "office_address" text DEFAULT '' NOT NULL;

ALTER TABLE "cost_centres" ADD COLUMN IF NOT EXISTS "location_scope_type" text DEFAULT 'Project Village' NOT NULL;
ALTER TABLE "cost_centres" ADD COLUMN IF NOT EXISTS "office_level_type" text DEFAULT '' NOT NULL;
ALTER TABLE "cost_centres" ADD COLUMN IF NOT EXISTS "office_id" text DEFAULT '' NOT NULL;
ALTER TABLE "cost_centres" ADD COLUMN IF NOT EXISTS "office_name" text DEFAULT '' NOT NULL;
ALTER TABLE "cost_centres" ADD COLUMN IF NOT EXISTS "office_address" text DEFAULT '' NOT NULL;
`;

let costAllocationSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureCostAllocationSchemaOnDemand(): Promise<boolean> {
  if (costAllocationSchemaEnsureInFlight) {
    return costAllocationSchemaEnsureInFlight;
  }

  costAllocationSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(COST_MASTERS_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(COST_MASTERS_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "cost_categories", "cost_centres" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand cost allocation admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand cost allocation schema ensure failed:', err);
      return false;
    } finally {
      costAllocationSchemaEnsureInFlight = null;
    }
  })();

  return costAllocationSchemaEnsureInFlight;
}

const INVENTORY_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "inventory_godowns" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "code" text DEFAULT '' NOT NULL,
  "name" text DEFAULT '' NOT NULL,
  "godown_type" text DEFAULT 'Project Office Main Store' NOT NULL,
  "location_address" text DEFAULT '' NOT NULL,
  "store_incharge_name" text DEFAULT '' NOT NULL,
  "store_incharge_phone" text DEFAULT '' NOT NULL,
  "capacity_note" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'Active' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_inv_godowns_owner_uid" ON "inventory_godowns" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_inv_godowns_org_id" ON "inventory_godowns" ("organization_id");
CREATE INDEX IF NOT EXISTS "idx_inv_godowns_project_id" ON "inventory_godowns" ("project_id");

CREATE TABLE IF NOT EXISTS "inventory_items" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "item_code" text DEFAULT '' NOT NULL,
  "item_name" text DEFAULT '' NOT NULL,
  "item_category" text DEFAULT 'Consumable Material' NOT NULL,
  "sub_category" text DEFAULT '' NOT NULL,
  "unit" text DEFAULT 'Piece' NOT NULL,
  "asset_tag_serial_no" text DEFAULT '' NOT NULL,
  "purchase_value" double precision DEFAULT 0 NOT NULL,
  "purchase_date" text DEFAULT '' NOT NULL,
  "asset_condition" text DEFAULT 'Working' NOT NULL,
  "assigned_custodian" text DEFAULT '' NOT NULL,
  "current_project_id" text DEFAULT '' NOT NULL,
  "current_project_name" text DEFAULT '' NOT NULL,
  "current_godown_id" text DEFAULT '' NOT NULL,
  "current_godown_name" text DEFAULT '' NOT NULL,
  "reorder_level" double precision DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'Active' NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_inv_items_owner_uid" ON "inventory_items" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_inv_items_org_id" ON "inventory_items" ("organization_id");
CREATE INDEX IF NOT EXISTS "idx_inv_items_project_id" ON "inventory_items" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_inv_items_asset_tag" ON "inventory_items" ("asset_tag_serial_no");

CREATE TABLE IF NOT EXISTS "inventory_stock_entries" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "entry_type" text DEFAULT 'Purchase / Inward' NOT NULL,
  "voucher_invoice_no" text DEFAULT '' NOT NULL,
  "godown_id" text DEFAULT '' NOT NULL,
  "godown_name" text DEFAULT '' NOT NULL,
  "item_id" text DEFAULT '' NOT NULL,
  "item_code" text DEFAULT '' NOT NULL,
  "item_name" text DEFAULT '' NOT NULL,
  "item_category" text DEFAULT 'Consumable Material' NOT NULL,
  "unit" text DEFAULT 'Piece' NOT NULL,
  "asset_tag_serial_no" text DEFAULT '' NOT NULL,
  "quantity" double precision DEFAULT 0 NOT NULL,
  "unit_rate" double precision DEFAULT 0 NOT NULL,
  "total_value" double precision DEFAULT 0 NOT NULL,
  "vendor_id" text DEFAULT '' NOT NULL,
  "vendor_name" text DEFAULT '' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL,
  "cost_category_id" text DEFAULT '' NOT NULL,
  "cost_category_name" text DEFAULT '' NOT NULL,
  "cost_centre_id" text DEFAULT '' NOT NULL,
  "cost_centre_name" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_inv_stock_owner_uid" ON "inventory_stock_entries" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_inv_stock_godown_item" ON "inventory_stock_entries" ("godown_id", "item_id");
CREATE INDEX IF NOT EXISTS "idx_inv_stock_project_id" ON "inventory_stock_entries" ("project_id");

CREATE TABLE IF NOT EXISTS "inventory_transfers" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "transfer_date" text DEFAULT '' NOT NULL,
  "challan_ref_no" text DEFAULT '' NOT NULL,
  "transfer_type" text DEFAULT 'Office to Village / Store' NOT NULL,
  "from_project_id" text DEFAULT '' NOT NULL,
  "from_project_name" text DEFAULT '' NOT NULL,
  "from_godown_id" text DEFAULT '' NOT NULL,
  "from_godown_name" text DEFAULT '' NOT NULL,
  "to_project_id" text DEFAULT '' NOT NULL,
  "to_project_name" text DEFAULT '' NOT NULL,
  "to_godown_id" text DEFAULT '' NOT NULL,
  "to_godown_name" text DEFAULT '' NOT NULL,
  "to_village" text DEFAULT '' NOT NULL,
  "item_id" text DEFAULT '' NOT NULL,
  "item_code" text DEFAULT '' NOT NULL,
  "item_name" text DEFAULT '' NOT NULL,
  "item_category" text DEFAULT 'Consumable Material' NOT NULL,
  "unit" text DEFAULT 'Piece' NOT NULL,
  "asset_tag_serial_no" text DEFAULT '' NOT NULL,
  "quantity" double precision DEFAULT 0 NOT NULL,
  "new_custodian" text DEFAULT '' NOT NULL,
  "asset_condition" text DEFAULT 'Working' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL,
  "cost_category_id" text DEFAULT '' NOT NULL,
  "cost_category_name" text DEFAULT '' NOT NULL,
  "cost_centre_id" text DEFAULT '' NOT NULL,
  "cost_centre_name" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_inv_transfers_owner_uid" ON "inventory_transfers" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_inv_transfers_from_godown" ON "inventory_transfers" ("from_godown_id", "item_id");
CREATE INDEX IF NOT EXISTS "idx_inv_transfers_to_godown" ON "inventory_transfers" ("to_godown_id", "item_id");
CREATE INDEX IF NOT EXISTS "idx_inv_transfers_project_id" ON "inventory_transfers" ("project_id");

CREATE TABLE IF NOT EXISTS "inventory_allocations" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "village" text DEFAULT '' NOT NULL,
  "handover_date" text DEFAULT '' NOT NULL,
  "allocation_ref_no" text DEFAULT '' NOT NULL,
  "godown_id" text DEFAULT '' NOT NULL,
  "godown_name" text DEFAULT '' NOT NULL,
  "item_id" text DEFAULT '' NOT NULL,
  "item_code" text DEFAULT '' NOT NULL,
  "item_name" text DEFAULT '' NOT NULL,
  "item_category" text DEFAULT 'Consumable Material' NOT NULL,
  "unit" text DEFAULT 'Piece' NOT NULL,
  "asset_tag_serial_no" text DEFAULT '' NOT NULL,
  "quantity" double precision DEFAULT 0 NOT NULL,
  "recipient_type" text DEFAULT 'Beneficiary' NOT NULL,
  "beneficiary_id" text DEFAULT '' NOT NULL,
  "beneficiary_unique_id" text DEFAULT '' NOT NULL,
  "recipient_name" text DEFAULT '' NOT NULL,
  "vdc_shg_name" text DEFAULT '' NOT NULL,
  "handover_by" text DEFAULT '' NOT NULL,
  "remarks" text DEFAULT '' NOT NULL,
  "cost_category_id" text DEFAULT '' NOT NULL,
  "cost_category_name" text DEFAULT '' NOT NULL,
  "cost_centre_id" text DEFAULT '' NOT NULL,
  "cost_centre_name" text DEFAULT '' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_inv_alloc_owner_uid" ON "inventory_allocations" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_inv_alloc_godown_item" ON "inventory_allocations" ("godown_id", "item_id");
CREATE INDEX IF NOT EXISTS "idx_inv_alloc_project_id" ON "inventory_allocations" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_inv_alloc_beneficiary_id" ON "inventory_allocations" ("beneficiary_id");

ALTER TABLE "inventory_godowns" ADD COLUMN IF NOT EXISTS "location_scope_type" text DEFAULT 'Project Village' NOT NULL;
ALTER TABLE "inventory_godowns" ADD COLUMN IF NOT EXISTS "office_level_type" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_godowns" ADD COLUMN IF NOT EXISTS "office_id" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_godowns" ADD COLUMN IF NOT EXISTS "office_name" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_godowns" ADD COLUMN IF NOT EXISTS "office_address" text DEFAULT '' NOT NULL;

ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "location_scope_type" text DEFAULT 'Project Village' NOT NULL;
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "office_level_type" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "office_id" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "office_name" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_items" ADD COLUMN IF NOT EXISTS "office_address" text DEFAULT '' NOT NULL;

ALTER TABLE "inventory_stock_entries" ADD COLUMN IF NOT EXISTS "source_order_type" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_stock_entries" ADD COLUMN IF NOT EXISTS "source_order_id" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_stock_entries" ADD COLUMN IF NOT EXISTS "source_order_no" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_stock_entries" ADD COLUMN IF NOT EXISTS "location_scope_type" text DEFAULT 'Project Village' NOT NULL;
ALTER TABLE "inventory_stock_entries" ADD COLUMN IF NOT EXISTS "office_level_type" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_stock_entries" ADD COLUMN IF NOT EXISTS "office_id" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_stock_entries" ADD COLUMN IF NOT EXISTS "office_name" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_stock_entries" ADD COLUMN IF NOT EXISTS "office_address" text DEFAULT '' NOT NULL;

ALTER TABLE "inventory_transfers" ADD COLUMN IF NOT EXISTS "location_scope_type" text DEFAULT 'Project Village' NOT NULL;
ALTER TABLE "inventory_transfers" ADD COLUMN IF NOT EXISTS "office_level_type" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_transfers" ADD COLUMN IF NOT EXISTS "office_id" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_transfers" ADD COLUMN IF NOT EXISTS "office_name" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_transfers" ADD COLUMN IF NOT EXISTS "office_address" text DEFAULT '' NOT NULL;

ALTER TABLE "inventory_allocations" ADD COLUMN IF NOT EXISTS "location_scope_type" text DEFAULT 'Project Village' NOT NULL;
ALTER TABLE "inventory_allocations" ADD COLUMN IF NOT EXISTS "office_level_type" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_allocations" ADD COLUMN IF NOT EXISTS "office_id" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_allocations" ADD COLUMN IF NOT EXISTS "office_name" text DEFAULT '' NOT NULL;
ALTER TABLE "inventory_allocations" ADD COLUMN IF NOT EXISTS "office_address" text DEFAULT '' NOT NULL;
`;

let inventorySchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureInventorySchemaOnDemand(): Promise<boolean> {
  if (inventorySchemaEnsureInFlight) {
    return inventorySchemaEnsureInFlight;
  }

  inventorySchemaEnsureInFlight = (async () => {
    try {
      await pool.query(INVENTORY_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(INVENTORY_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "inventory_godowns", "inventory_items", "inventory_stock_entries", "inventory_transfers", "inventory_allocations" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand inventory admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand inventory schema ensure failed:', err);
      return false;
    } finally {
      inventorySchemaEnsureInFlight = null;
    }
  })();

  return inventorySchemaEnsureInFlight;
}

const PORTAL_LOGIN_HISTORY_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "portal_login_history" (
  "id" text PRIMARY KEY NOT NULL,
  "user_uid" text,
  "email" text NOT NULL,
  "display_name" text DEFAULT '' NOT NULL,
  "role" text DEFAULT '' NOT NULL,
  "owner_uid" text,
  "organization_id" text,
  "organization_name" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'Success' NOT NULL,
  "auth_method" text DEFAULT 'password' NOT NULL,
  "failure_reason" text DEFAULT '' NOT NULL,
  "ip_address" text DEFAULT '' NOT NULL,
  "user_agent" text DEFAULT '' NOT NULL,
  "device_summary" text DEFAULT '' NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_portal_login_history_created_at" ON "portal_login_history" ("created_at");
CREATE INDEX IF NOT EXISTS "idx_portal_login_history_email" ON "portal_login_history" ("email");
CREATE INDEX IF NOT EXISTS "idx_portal_login_history_org_id" ON "portal_login_history" ("organization_id");
CREATE INDEX IF NOT EXISTS "idx_portal_login_history_status" ON "portal_login_history" ("status");
`;

let portalLoginHistorySchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensurePortalLoginHistorySchemaOnDemand(): Promise<boolean> {
  if (portalLoginHistorySchemaEnsureInFlight) {
    return portalLoginHistorySchemaEnsureInFlight;
  }

  portalLoginHistorySchemaEnsureInFlight = (async () => {
    try {
      await pool.query(PORTAL_LOGIN_HISTORY_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(PORTAL_LOGIN_HISTORY_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "portal_login_history" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand portal_login_history admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand portal_login_history schema ensure failed:', err);
      return false;
    } finally {
      portalLoginHistorySchemaEnsureInFlight = null;
    }
  })();

  return portalLoginHistorySchemaEnsureInFlight;
}

const KHARIF_CROP_SURVEYS_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "kharif_crop_surveys" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "village" text NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "cluster" text DEFAULT '' NOT NULL,
  "unique_id" text DEFAULT '' NOT NULL,
  "farmer_name" text DEFAULT '' NOT NULL,
  "gender" text DEFAULT '' NOT NULL,
  "father_husband_name" text DEFAULT '' NOT NULL,
  "category" text DEFAULT '' NOT NULL,
  "aadhaar_no" text DEFAULT '' NOT NULL,
  "mobile_no" text DEFAULT '' NOT NULL,
  "survey_season" text DEFAULT 'Kharif' NOT NULL,
  "survey_year" text DEFAULT '' NOT NULL,
  "land_record_id" text DEFAULT '' NOT NULL,
  "land_ownership" text DEFAULT '' NOT NULL,
  "khasra_number" text DEFAULT '' NOT NULL,
  "soil_type" text DEFAULT '' NOT NULL,
  "total_area_ha" double precision DEFAULT 0 NOT NULL,
  "total_area_sown_ha" double precision DEFAULT 0 NOT NULL,
  "other_use_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "other_use_area_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "total_area_in_other_use_ha" double precision DEFAULT 0 NOT NULL,
  "fallow_area_ha" double precision DEFAULT 0 NOT NULL,
  "number_of_crops_sown" integer DEFAULT 0 NOT NULL,
  "crop_entries" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "crop_names_summary" text DEFAULT '' NOT NULL,
  "total_production_quintal" double precision DEFAULT 0 NOT NULL,
  "gross_value_of_produce" double precision DEFAULT 0 NOT NULL,
  "cost_of_cultivation" double precision DEFAULT 0 NOT NULL,
  "net_income" double precision DEFAULT 0 NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_kharif_crop_surveys_owner_uid" ON "kharif_crop_surveys" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_kharif_crop_surveys_project_id" ON "kharif_crop_surveys" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_kharif_crop_surveys_unique_id" ON "kharif_crop_surveys" ("unique_id");
`;

let kharifCropSurveysSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureKharifCropSurveysSchemaOnDemand(): Promise<boolean> {
  if (kharifCropSurveysSchemaEnsureInFlight) {
    return kharifCropSurveysSchemaEnsureInFlight;
  }

  kharifCropSurveysSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(KHARIF_CROP_SURVEYS_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(KHARIF_CROP_SURVEYS_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "kharif_crop_surveys" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand kharif_crop_surveys admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand kharif_crop_surveys schema ensure failed:', err);
      return false;
    } finally {
      kharifCropSurveysSchemaEnsureInFlight = null;
    }
  })();

  return kharifCropSurveysSchemaEnsureInFlight;
}

const RABI_CROP_SURVEYS_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "rabi_crop_surveys" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "village" text NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "cluster" text DEFAULT '' NOT NULL,
  "unique_id" text DEFAULT '' NOT NULL,
  "farmer_name" text DEFAULT '' NOT NULL,
  "gender" text DEFAULT '' NOT NULL,
  "father_husband_name" text DEFAULT '' NOT NULL,
  "category" text DEFAULT '' NOT NULL,
  "aadhaar_no" text DEFAULT '' NOT NULL,
  "mobile_no" text DEFAULT '' NOT NULL,
  "survey_season" text DEFAULT 'Rabi' NOT NULL,
  "survey_year" text DEFAULT '' NOT NULL,
  "land_record_id" text DEFAULT '' NOT NULL,
  "land_ownership" text DEFAULT '' NOT NULL,
  "khasra_number" text DEFAULT '' NOT NULL,
  "soil_type" text DEFAULT '' NOT NULL,
  "total_area_ha" double precision DEFAULT 0 NOT NULL,
  "total_area_sown_ha" double precision DEFAULT 0 NOT NULL,
  "other_use_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "other_use_area_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "total_area_in_other_use_ha" double precision DEFAULT 0 NOT NULL,
  "fallow_area_ha" double precision DEFAULT 0 NOT NULL,
  "number_of_crops_sown" integer DEFAULT 0 NOT NULL,
  "crop_entries" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "crop_names_summary" text DEFAULT '' NOT NULL,
  "irrigation_system" text DEFAULT '' NOT NULL,
  "irrigation_sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "other_irrigation_source_name" text DEFAULT '' NOT NULL,
  "irrigated_sprinkler_ha" double precision DEFAULT 0 NOT NULL,
  "irrigated_drip_ha" double precision DEFAULT 0 NOT NULL,
  "irrigated_raingun_ha" double precision DEFAULT 0 NOT NULL,
  "irrigated_surface_flood_ha" double precision DEFAULT 0 NOT NULL,
  "total_irrigated_area_ha" double precision DEFAULT 0 NOT NULL,
  "source_dug_well_ha" double precision DEFAULT 0 NOT NULL,
  "source_tubewell_ha" double precision DEFAULT 0 NOT NULL,
  "source_river_ha" double precision DEFAULT 0 NOT NULL,
  "source_farm_pond_ha" double precision DEFAULT 0 NOT NULL,
  "source_check_dam_ha" double precision DEFAULT 0 NOT NULL,
  "source_earthen_check_dam_ha" double precision DEFAULT 0 NOT NULL,
  "source_other_structure_ha" double precision DEFAULT 0 NOT NULL,
  "source_wise_total_irrigated_area_ha" double precision DEFAULT 0 NOT NULL,
  "irrigation_supported_by" text DEFAULT '' NOT NULL,
  "total_production_quintal" double precision DEFAULT 0 NOT NULL,
  "gross_value_of_produce" double precision DEFAULT 0 NOT NULL,
  "cost_of_cultivation" double precision DEFAULT 0 NOT NULL,
  "net_income" double precision DEFAULT 0 NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_rabi_crop_surveys_owner_uid" ON "rabi_crop_surveys" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_rabi_crop_surveys_project_id" ON "rabi_crop_surveys" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_rabi_crop_surveys_unique_id" ON "rabi_crop_surveys" ("unique_id");
`;

let rabiCropSurveysSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureRabiCropSurveysSchemaOnDemand(): Promise<boolean> {
  if (rabiCropSurveysSchemaEnsureInFlight) {
    return rabiCropSurveysSchemaEnsureInFlight;
  }

  rabiCropSurveysSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(RABI_CROP_SURVEYS_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(RABI_CROP_SURVEYS_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "rabi_crop_surveys" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand rabi_crop_surveys admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand rabi_crop_surveys schema ensure failed:', err);
      return false;
    } finally {
      rabiCropSurveysSchemaEnsureInFlight = null;
    }
  })();

  return rabiCropSurveysSchemaEnsureInFlight;
}

const ZAID_CROP_SURVEYS_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "zaid_crop_surveys" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "village" text NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "cluster" text DEFAULT '' NOT NULL,
  "unique_id" text DEFAULT '' NOT NULL,
  "farmer_name" text DEFAULT '' NOT NULL,
  "gender" text DEFAULT '' NOT NULL,
  "father_husband_name" text DEFAULT '' NOT NULL,
  "category" text DEFAULT '' NOT NULL,
  "aadhaar_no" text DEFAULT '' NOT NULL,
  "mobile_no" text DEFAULT '' NOT NULL,
  "survey_season" text DEFAULT 'Zaid' NOT NULL,
  "survey_year" text DEFAULT '' NOT NULL,
  "land_record_id" text DEFAULT '' NOT NULL,
  "land_ownership" text DEFAULT '' NOT NULL,
  "khasra_number" text DEFAULT '' NOT NULL,
  "soil_type" text DEFAULT '' NOT NULL,
  "total_area_ha" double precision DEFAULT 0 NOT NULL,
  "total_area_sown_ha" double precision DEFAULT 0 NOT NULL,
  "other_use_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "other_use_area_breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "total_area_in_other_use_ha" double precision DEFAULT 0 NOT NULL,
  "fallow_area_ha" double precision DEFAULT 0 NOT NULL,
  "number_of_crops_sown" integer DEFAULT 0 NOT NULL,
  "crop_entries" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "crop_names_summary" text DEFAULT '' NOT NULL,
  "irrigation_system" text DEFAULT '' NOT NULL,
  "irrigation_sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "other_irrigation_source_name" text DEFAULT '' NOT NULL,
  "irrigated_sprinkler_ha" double precision DEFAULT 0 NOT NULL,
  "irrigated_drip_ha" double precision DEFAULT 0 NOT NULL,
  "irrigated_raingun_ha" double precision DEFAULT 0 NOT NULL,
  "irrigated_surface_flood_ha" double precision DEFAULT 0 NOT NULL,
  "total_irrigated_area_ha" double precision DEFAULT 0 NOT NULL,
  "source_dug_well_ha" double precision DEFAULT 0 NOT NULL,
  "source_tubewell_ha" double precision DEFAULT 0 NOT NULL,
  "source_river_ha" double precision DEFAULT 0 NOT NULL,
  "source_farm_pond_ha" double precision DEFAULT 0 NOT NULL,
  "source_check_dam_ha" double precision DEFAULT 0 NOT NULL,
  "source_earthen_check_dam_ha" double precision DEFAULT 0 NOT NULL,
  "source_other_structure_ha" double precision DEFAULT 0 NOT NULL,
  "source_wise_total_irrigated_area_ha" double precision DEFAULT 0 NOT NULL,
  "irrigation_supported_by" text DEFAULT '' NOT NULL,
  "total_production_quintal" double precision DEFAULT 0 NOT NULL,
  "gross_value_of_produce" double precision DEFAULT 0 NOT NULL,
  "cost_of_cultivation" double precision DEFAULT 0 NOT NULL,
  "net_income" double precision DEFAULT 0 NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_zaid_crop_surveys_owner_uid" ON "zaid_crop_surveys" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_zaid_crop_surveys_project_id" ON "zaid_crop_surveys" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_zaid_crop_surveys_unique_id" ON "zaid_crop_surveys" ("unique_id");
`;

let zaidCropSurveysSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureZaidCropSurveysSchemaOnDemand(): Promise<boolean> {
  if (zaidCropSurveysSchemaEnsureInFlight) {
    return zaidCropSurveysSchemaEnsureInFlight;
  }

  zaidCropSurveysSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(ZAID_CROP_SURVEYS_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(ZAID_CROP_SURVEYS_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "zaid_crop_surveys" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand zaid_crop_surveys admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand zaid_crop_surveys schema ensure failed:', err);
      return false;
    } finally {
      zaidCropSurveysSchemaEnsureInFlight = null;
    }
  })();

  return zaidCropSurveysSchemaEnsureInFlight;
}

const PORTAL_OFFICES_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "organization_offices" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text NOT NULL,
  "organization_id" text DEFAULT '' NOT NULL,
  "organization_name" text DEFAULT '' NOT NULL,
  "project_id" text DEFAULT 'ALL_PROJECTS' NOT NULL,
  "project_name" text DEFAULT 'All Projects' NOT NULL,
  "office_level_type" text DEFAULT 'Project Office' NOT NULL,
  "office_code" text DEFAULT '' NOT NULL,
  "office_name" text NOT NULL,
  "state_name" text DEFAULT '' NOT NULL,
  "district_name" text DEFAULT '' NOT NULL,
  "tehsil_name" text DEFAULT '' NOT NULL,
  "block_name" text DEFAULT '' NOT NULL,
  "address" text DEFAULT '' NOT NULL,
  "incharge_name" text DEFAULT '' NOT NULL,
  "incharge_phone" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'Active' NOT NULL,
  "created_by_uid" text NOT NULL,
  "created_by_email" text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_org_offices_owner_uid" ON "organization_offices" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_org_offices_org_id" ON "organization_offices" ("organization_id");
CREATE INDEX IF NOT EXISTS "idx_org_offices_project_id" ON "organization_offices" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_org_offices_level_type" ON "organization_offices" ("office_level_type");
`;

let portalOfficesSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureOrganizationOfficesSchemaOnDemand(): Promise<boolean> {
  if (portalOfficesSchemaEnsureInFlight) {
    return portalOfficesSchemaEnsureInFlight;
  }

  portalOfficesSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(PORTAL_OFFICES_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(PORTAL_OFFICES_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "organization_offices" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand organization_offices admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand organization_offices schema ensure failed:', err);
      return false;
    } finally {
      portalOfficesSchemaEnsureInFlight = null;
    }
  })();

  return portalOfficesSchemaEnsureInFlight;
}

const BENEFICIARIES_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "beneficiaries" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "unique_id" text NOT NULL UNIQUE,
  "family_unique_id" text,
  "member_unique_id" text,
  "relation_with_head" text,
  "is_head_of_family" boolean DEFAULT false NOT NULL,
  "is_primary_beneficiary" boolean DEFAULT true NOT NULL,
  "name" text NOT NULL,
  "father_husband_name" text DEFAULT '' NOT NULL,
  "gender" text NOT NULL,
  "dob" text,
  "age" text,
  "education" text,
  "occupation" text,
  "pin_code" text,
  "village" text NOT NULL,
  "cluster" text DEFAULT '' NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "samagra_id" text,
  "aadhaar_no" text,
  "mobile_no" text,
  "hamlet_tola" text,
  "head_of_hh" text,
  "category" text
);
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "owner_uid" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "created_by_uid" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "created_by_email" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "role" text DEFAULT 'field_worker';
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "organization_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "organization_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "project_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "project_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "state_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "district_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "tehsil_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "block_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "cluster_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "village_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "month" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "entry_date" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "family_unique_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "member_unique_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "relation_with_head" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "is_head_of_family" boolean DEFAULT false NOT NULL;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "is_primary_beneficiary" boolean DEFAULT true NOT NULL;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "dob" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "age" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "education" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "occupation" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "pin_code" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "samagra_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "aadhaar_no" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "mobile_no" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "hamlet_tola" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "head_of_hh" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "category" text;
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_owner_uid" ON "beneficiaries" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_owner_village" ON "beneficiaries" ("owner_uid", "village");
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_family_unique_id" ON "beneficiaries" ("family_unique_id");
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_aadhaar_no" ON "beneficiaries" ("aadhaar_no");
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_created_at" ON "beneficiaries" ("created_at");

CREATE TABLE IF NOT EXISTS "beneficiary_documents" (
  "id" text PRIMARY KEY NOT NULL,
  "beneficiary_id" text NOT NULL REFERENCES "beneficiaries"("id") ON DELETE CASCADE,
  "owner_uid" text NOT NULL,
  "uploaded_by_uid" text NOT NULL,
  "uploaded_by_email" text NOT NULL,
  "uploaded_by_role" text DEFAULT 'field_worker' NOT NULL,
  "village" text NOT NULL,
  "document_type" text DEFAULT 'supporting_document' NOT NULL,
  "original_filename" text NOT NULL,
  "content_type" text NOT NULL,
  "size_bytes" integer NOT NULL,
  "gcs_bucket" text NOT NULL,
  "gcs_object_path" text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_beneficiary_documents_beneficiary_id" ON "beneficiary_documents" ("beneficiary_id");
CREATE INDEX IF NOT EXISTS "idx_beneficiary_documents_owner_uid" ON "beneficiary_documents" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_beneficiary_documents_owner_village" ON "beneficiary_documents" ("owner_uid", "village");
CREATE INDEX IF NOT EXISTS "idx_beneficiary_documents_gcs_path" ON "beneficiary_documents" ("gcs_bucket", "gcs_object_path");
`;

const BENEFICIARIES_ALTER_DDL = `
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "owner_uid" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "created_by_uid" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "created_by_email" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "role" text DEFAULT 'field_worker';
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "organization_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "organization_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "project_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "project_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "state_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "district_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "tehsil_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "block_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "cluster_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "village_name" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "month" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "entry_date" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "family_unique_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "member_unique_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "relation_with_head" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "is_head_of_family" boolean DEFAULT false NOT NULL;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "is_primary_beneficiary" boolean DEFAULT true NOT NULL;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "dob" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "age" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "education" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "occupation" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "pin_code" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "samagra_id" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "aadhaar_no" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "mobile_no" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "hamlet_tola" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "head_of_hh" text;
ALTER TABLE "beneficiaries" ADD COLUMN IF NOT EXISTS "category" text;
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_owner_uid" ON "beneficiaries" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_owner_village" ON "beneficiaries" ("owner_uid", "village");
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_family_unique_id" ON "beneficiaries" ("family_unique_id");
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_aadhaar_no" ON "beneficiaries" ("aadhaar_no");
CREATE INDEX IF NOT EXISTS "idx_beneficiaries_created_at" ON "beneficiaries" ("created_at");
`;

let beneficiariesSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureBeneficiariesSchemaOnDemand(): Promise<boolean> {
  if (beneficiariesSchemaEnsureInFlight) {
    return beneficiariesSchemaEnsureInFlight;
  }

  beneficiariesSchemaEnsureInFlight = (async () => {
    try {
      const { rows } = await pool.query<{ exists: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM information_schema.tables
           WHERE table_schema = 'public' AND table_name = 'beneficiaries'
         ) AS exists`
      );
      const tableExists = Boolean(rows[0]?.exists);
      await pool.query(tableExists ? BENEFICIARIES_ALTER_DDL : BENEFICIARIES_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(BENEFICIARIES_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "beneficiaries", "beneficiary_documents" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand beneficiaries admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand beneficiaries schema ensure failed:', err);
      return false;
    } finally {
      beneficiariesSchemaEnsureInFlight = null;
    }
  })();

  return beneficiariesSchemaEnsureInFlight;
}

const ORG_OFFICE_LOCATIONS_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "org_office_location_directory" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text NOT NULL,
  "state_name" text NOT NULL,
  "district_name" text NOT NULL,
  "tehsil_name" text DEFAULT '' NOT NULL,
  "block_name" text DEFAULT '' NOT NULL,
  "city_town_name" text DEFAULT '' NOT NULL,
  "created_by_uid" text NOT NULL,
  "created_by_email" text NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL
);
ALTER TABLE "org_office_location_directory" ADD COLUMN IF NOT EXISTS "tehsil_name" text DEFAULT '' NOT NULL;
ALTER TABLE "org_office_location_directory" ADD COLUMN IF NOT EXISTS "block_name" text DEFAULT '' NOT NULL;
ALTER TABLE "org_office_location_directory" ADD COLUMN IF NOT EXISTS "city_town_name" text DEFAULT '' NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_org_office_loc_dir_owner_uid" ON "org_office_location_directory" ("owner_uid");
`;

const ORG_OFFICE_LOCATIONS_ALTER_DDL = `
ALTER TABLE "org_office_location_directory" ADD COLUMN IF NOT EXISTS "tehsil_name" text DEFAULT '' NOT NULL;
ALTER TABLE "org_office_location_directory" ADD COLUMN IF NOT EXISTS "block_name" text DEFAULT '' NOT NULL;
ALTER TABLE "org_office_location_directory" ADD COLUMN IF NOT EXISTS "city_town_name" text DEFAULT '' NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_org_office_loc_dir_owner_uid" ON "org_office_location_directory" ("owner_uid");
`;

let orgOfficeLocationsSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureOrgOfficeLocationsSchemaOnDemand(): Promise<boolean> {
  if (orgOfficeLocationsSchemaEnsureInFlight) {
    return orgOfficeLocationsSchemaEnsureInFlight;
  }

  orgOfficeLocationsSchemaEnsureInFlight = (async () => {
    try {
      const { rows } = await pool.query<{ column_name: string }>(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'org_office_location_directory'`
      );
      const existingCols = new Set(rows.map((r) => r.column_name));
      const requiredCols = [
        'id',
        'owner_uid',
        'state_name',
        'district_name',
        'tehsil_name',
        'block_name',
        'city_town_name',
        'created_by_uid',
        'created_by_email',
        'created_at',
        'updated_at',
      ];
      if (requiredCols.every((c) => existingCols.has(c))) {
        return true;
      }
      await pool.query(
        existingCols.size > 0 ? ORG_OFFICE_LOCATIONS_ALTER_DDL : ORG_OFFICE_LOCATIONS_ON_DEMAND_DDL
      );
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(ORG_OFFICE_LOCATIONS_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "org_office_location_directory" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand org_office_location_directory admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand org_office_location_directory schema ensure failed:', err);
      return false;
    } finally {
      orgOfficeLocationsSchemaEnsureInFlight = null;
    }
  })();

  return orgOfficeLocationsSchemaEnsureInFlight;
}

const PLATFORM_UI_CONFIG_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "platform_ui_config" (
  "id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "colors_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "layout_typography_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "form_visibility_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "field_validation_config" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_by_uid" text DEFAULT '' NOT NULL,
  "updated_by_email" text DEFAULT '' NOT NULL,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL
);
`;

let platformUiConfigSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensurePlatformUiConfigSchemaOnDemand(): Promise<boolean> {
  if (platformUiConfigSchemaEnsureInFlight) {
    return platformUiConfigSchemaEnsureInFlight;
  }

  platformUiConfigSchemaEnsureInFlight = (async () => {
    try {
      const { rows } = await pool.query<{ column_name: string }>(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'platform_ui_config'`
      );
      const existingCols = new Set(rows.map((r) => r.column_name));
      const requiredCols = [
        'id',
        'version',
        'colors_config',
        'layout_typography_config',
        'form_visibility_config',
        'field_validation_config',
        'updated_by_uid',
        'updated_by_email',
        'created_at',
        'updated_at',
      ];
      if (requiredCols.every((c) => existingCols.has(c))) {
        return true;
      }
      await pool.query(PLATFORM_UI_CONFIG_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(PLATFORM_UI_CONFIG_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "platform_ui_config" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand platform_ui_config admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand platform_ui_config schema ensure failed:', err);
      return false;
    } finally {
      platformUiConfigSchemaEnsureInFlight = null;
    }
  })();

  return platformUiConfigSchemaEnsureInFlight;
}

const RAINFALL_STATION_SETUPS_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "rainfall_station_setups" (
  "id" text PRIMARY KEY NOT NULL,
  "owner_uid" text,
  "created_by_uid" text,
  "created_by_email" text,
  "role" text DEFAULT 'field_worker',
  "organization_id" text,
  "organization_name" text,
  "project_id" text,
  "project_name" text,
  "state_name" text,
  "district_name" text,
  "tehsil_name" text,
  "block_name" text,
  "cluster_name" text,
  "village_name" text,
  "month" text,
  "entry_date" text,
  "created_at" timestamp without time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL,
  "village" text NOT NULL,
  "village_code" text DEFAULT '' NOT NULL,
  "gram_panchayat" text DEFAULT '' NOT NULL,
  "cluster" text DEFAULT '' NOT NULL,
  "station_id" text NOT NULL,
  "gauge_type" text DEFAULT 'Manual / Ordinary' NOT NULL,
  "gps_coordinates" text DEFAULT '' NOT NULL,
  "observer_name" text NOT NULL,
  "observer_mobile" text DEFAULT '' NOT NULL,
  "standard_observation_time" text DEFAULT '08:30 AM IST' NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_rainfall_station_setups_owner_uid" ON "rainfall_station_setups" ("owner_uid");
CREATE INDEX IF NOT EXISTS "idx_rainfall_station_setups_org_id" ON "rainfall_station_setups" ("organization_id");
CREATE INDEX IF NOT EXISTS "idx_rainfall_station_setups_project_id" ON "rainfall_station_setups" ("project_id");
`;

let rainfallStationSetupsSchemaEnsureInFlight: Promise<boolean> | null = null;

export async function ensureRainfallStationSetupsSchemaOnDemand(): Promise<boolean> {
  if (rainfallStationSetupsSchemaEnsureInFlight) {
    return rainfallStationSetupsSchemaEnsureInFlight;
  }

  rainfallStationSetupsSchemaEnsureInFlight = (async () => {
    try {
      await pool.query(RAINFALL_STATION_SETUPS_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(RAINFALL_STATION_SETUPS_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "rainfall_station_setups" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand rainfall_station_setups admin schema ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand rainfall_station_setups schema ensure failed:', err);
      return false;
    } finally {
      rainfallStationSetupsSchemaEnsureInFlight = null;
    }
  })();

  return rainfallStationSetupsSchemaEnsureInFlight;
}

const SCHEMA_VERSION_ON_DEMAND_DDL = `
CREATE TABLE IF NOT EXISTS "schema_version" (
  "id" text PRIMARY KEY NOT NULL,
  "schema_version" integer DEFAULT 1 NOT NULL,
  "app_version" text DEFAULT '1.0.0' NOT NULL,
  "build_id" text DEFAULT '' NOT NULL,
  "last_change_kind" text DEFAULT 'init' NOT NULL,
  "last_change_summary" text DEFAULT '' NOT NULL,
  "changed_topics" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "updated_by_email" text DEFAULT '' NOT NULL,
  "updated_at" timestamp without time zone DEFAULT now() NOT NULL
);
`;

let schemaVersionEnsureInFlight: Promise<boolean> | null = null;

export async function ensureSchemaVersionSchemaOnDemand(): Promise<boolean> {
  if (schemaVersionEnsureInFlight) {
    return schemaVersionEnsureInFlight;
  }

  schemaVersionEnsureInFlight = (async () => {
    try {
      await pool.query(SCHEMA_VERSION_ON_DEMAND_DDL);
      return true;
    } catch (err) {
      const code = extractSqlErrorCode(err);
      const adminUser = (process.env.SQL_ADMIN_USER || '').trim();
      const adminPassword = (process.env.SQL_ADMIN_PASSWORD || '').trim();
      if (code === '42501' && adminUser && adminPassword) {
        const baseConfig = buildPgPoolConfig(1);
        const appUser = (process.env.SQL_USER || '').trim().replace(/"/g, '""');
        const adminClient = new Client({
          ...baseConfig,
          user: adminUser,
          password: adminPassword,
        });
        try {
          await adminClient.connect();
          await adminClient.query(SCHEMA_VERSION_ON_DEMAND_DDL);
          if (appUser) {
            await adminClient.query(
              `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "schema_version" TO "${appUser}";`
            );
          }
          return true;
        } catch (adminErr) {
          console.error('On-demand schema_version admin ensure failed:', adminErr);
          return false;
        } finally {
          await adminClient.end().catch(() => undefined);
        }
      }
      console.error('On-demand schema_version ensure failed:', err);
      return false;
    } finally {
      schemaVersionEnsureInFlight = null;
    }
  })();

  return schemaVersionEnsureInFlight;
}

export async function closeDatabasePool(): Promise<void> {
  if (global._postgresPool) {
    const p = global._postgresPool;
    global._postgresPool = undefined;
    await p.end();
  }
}
