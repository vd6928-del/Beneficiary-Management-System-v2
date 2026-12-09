/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  boolean,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// Pre-existing integer SERIAL sequences owned by legacy tables in public schema
export const auditLogsIdSeq = pgSequence('audit_logs_id_seq', { maxValue: 2147483647 });
export const customFormSubmissionsIdSeq = pgSequence('custom_form_submissions_id_seq', { maxValue: 2147483647 });
export const customFormsIdSeq = pgSequence('custom_forms_id_seq', { maxValue: 2147483647 });
export const projectLocationsIdSeq = pgSequence('project_locations_id_seq', { maxValue: 2147483647 });
export const projectTeamMembersIdSeq = pgSequence('project_team_members_id_seq', { maxValue: 2147483647 });
export const projectsIdSeq = pgSequence('projects_id_seq', { maxValue: 2147483647 });

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull().default(''),
    photoUrl: text('photo_url'),
    mobileNo: text('mobile_no'),
    role: text('role').notNull().default('field_worker'),
    accessMode: text('access_mode').notNull().default('edit'),
    ownerUid: text('owner_uid'),
    organizationId: text('organization_id'),
    organizationName: text('organization_name'),
    assignedOrganizationIds: jsonb('assigned_organization_ids').$type<string[]>().notNull().default([]),
    assignedProjectIds: jsonb('assigned_project_ids').$type<string[]>().notNull().default([]),
    stateName: text('state_name').notNull().default('Madhya Pradesh'),
    districtName: text('district_name').notNull().default('Mandla'),
    assignedVillages: jsonb('assigned_villages').$type<string[]>().notNull().default([]),
    assignedForms: jsonb('assigned_forms').$type<string[]>().notNull().default([]),
    viewForms: jsonb('view_forms').$type<string[]>().notNull().default([]),
    editForms: jsonb('edit_forms').$type<string[]>().notNull().default([]),
    hiddenForms: jsonb('hidden_forms').$type<string[]>().notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at').notNull().defaultNow(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [index('idx_users_owner_uid').on(table.ownerUid)]
);

export const roleInvitations = pgTable(
  'role_invitations',
  {
    id: serial('id').primaryKey(),
    email: text('email').notNull().unique(),
    displayName: text('display_name').notNull().default(''),
    role: text('role').notNull().default('field_worker'),
    accessMode: text('access_mode').notNull().default('edit'),
    ownerUid: text('owner_uid'),
    organizationId: text('organization_id'),
    assignedOrganizationIds: jsonb('assigned_organization_ids').$type<string[]>().notNull().default([]),
    assignedProjectIds: jsonb('assigned_project_ids').$type<string[]>().notNull().default([]),
    stateName: text('state_name').notNull().default('Madhya Pradesh'),
    districtName: text('district_name').notNull().default('Mandla'),
    assignedVillages: jsonb('assigned_villages').$type<string[]>().notNull().default([]),
    assignedForms: jsonb('assigned_forms').$type<string[]>().notNull().default([]),
    viewForms: jsonb('view_forms').$type<string[]>().notNull().default([]),
    editForms: jsonb('edit_forms').$type<string[]>().notNull().default([]),
    hiddenForms: jsonb('hidden_forms').$type<string[]>().notNull().default([]),
    invitedByUid: text('invited_by_uid').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [index('idx_role_invitations_owner_uid').on(table.ownerUid)]
);

export const beneficiaries = pgTable(
  'beneficiaries',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid'),
    createdByUid: text('created_by_uid'),
    createdByEmail: text('created_by_email'),
    role: text('role').default('field_worker'),
    organizationId: text('organization_id'),
    organizationName: text('organization_name'),
    projectId: text('project_id'),
    projectName: text('project_name'),
    stateName: text('state_name'),
    districtName: text('district_name'),
    tehsilName: text('tehsil_name'),
    blockName: text('block_name'),
    clusterName: text('cluster_name'),
    villageName: text('village_name'),
    uniqueId: text('unique_id').notNull().unique(),
    name: text('name').notNull(),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull(),
    village: text('village').notNull(),
    cluster: text('cluster').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    samagraId: text('samagra_id'),
    aadhaarNo: text('aadhaar_no'),
    mobileNo: text('mobile_no'),
    hamletTola: text('hamlet_tola'),
    headOfHh: text('head_of_hh'),
    category: text('category'),
    month: text('month'),
    entryDate: text('entry_date'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_beneficiaries_owner_uid').on(table.ownerUid),
    index('idx_beneficiaries_owner_village').on(table.ownerUid, table.village),
    index('idx_beneficiaries_aadhaar_no').on(table.aadhaarNo),
    index('idx_beneficiaries_created_at').on(table.createdAt),
  ]
);

export const beneficiaryDocuments = pgTable(
  'beneficiary_documents',
  {
    id: text('id').primaryKey(),
    beneficiaryId: text('beneficiary_id')
      .notNull()
      .references(() => beneficiaries.id, { onDelete: 'cascade' }),
    ownerUid: text('owner_uid').notNull(),
    uploadedByUid: text('uploaded_by_uid').notNull(),
    uploadedByEmail: text('uploaded_by_email').notNull(),
    uploadedByRole: text('uploaded_by_role').notNull().default('field_worker'),
    village: text('village').notNull(),
    documentType: text('document_type').notNull().default('supporting_document'),
    originalFilename: text('original_filename').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    gcsBucket: text('gcs_bucket').notNull(),
    gcsObjectPath: text('gcs_object_path').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_beneficiary_documents_beneficiary_id').on(table.beneficiaryId),
    index('idx_beneficiary_documents_owner_uid').on(table.ownerUid),
    index('idx_beneficiary_documents_owner_village').on(table.ownerUid, table.village),
    index('idx_beneficiary_documents_gcs_path').on(table.gcsBucket, table.gcsObjectPath),
  ]
);

export type SqlUserRow = typeof users.$inferSelect;
export type SqlBeneficiaryRow = typeof beneficiaries.$inferSelect;
export type SqlBeneficiaryDocumentRow = typeof beneficiaryDocuments.$inferSelect;
