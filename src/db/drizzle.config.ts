/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER;
const password = process.env.SQL_ADMIN_PASSWORD;

if (!sqlHost) {
  throw new Error('SQL_HOST must be set in environment variables.');
}
if (!sqlDbName) {
  throw new Error('SQL_DB_NAME must be set in environment variables.');
}
if (!user) {
  throw new Error('SQL_ADMIN_USER must be set in environment variables.');
}
if (!password) {
  throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  tablesFilter: [
    'users',
    'role_invitations',
    'organizations',
    'organization_offices',
    'portal_projects',
    'portal_project_locations',
    'portal_project_team_members',
    'location_directory',
    'org_office_location_directory',
    'dropdown_options',
    'portal_custom_forms',
    'portal_custom_form_submissions',
    'portal_audit_logs',
    'beneficiaries',
    'beneficiary_documents',
    'land_records',
    'cra_activities',
    'trainings_meetings',
    'health_nutrition',
    'convergences',
    'sprinklers',
    'ffs_logs',
    'vdc_meetings',
    'crop_demo_records',
    'water_budgets',
    'net_plans',
    'rainfall_logs',
    'rainfall_station_setups',
    'dugwell_logs',
    'water_storage_structures',
    'swc_works',
    'crop_cutting_logs',
    'finance_grants',
    'finance_budgets',
    'finance_expenses',
    'finance_masters',
    'finance_beneficiary_accounts',
    'finance_vendor_accounts',
    'finance_work_orders',
    'finance_purchase_orders',
    'dashboard_configs',
    'cost_categories',
    'cost_centres',
    'inventory_godowns',
    'inventory_items',
    'inventory_stock_entries',
    'inventory_transfers',
    'inventory_allocations',
    'kharif_crop_surveys',
    'rabi_crop_surveys',
    'zaid_crop_surveys',
    'portal_login_history',
    'platform_ui_config',
  ],
  dbCredentials: {
    host: sqlHost,
    user,
    password,
    database: sqlDbName,
    ssl: false,
  },
  verbose: true,
});
