/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { ScopedRoleAssignment, TeamWorkAssignmentRow } from '../lib/roles.ts';
import type {
  CustomFormField,
  PurchaseOrderLineItem,
  TrainingParticipant,
  WorkOrderLineItem,
} from '../types.ts';

// Pre-existing integer SERIAL sequences owned by legacy tables in public schema
export const auditLogsIdSeq = pgSequence('audit_logs_id_seq', { maxValue: 2147483647 });
export const customFormSubmissionsIdSeq = pgSequence('custom_form_submissions_id_seq', {
  maxValue: 2147483647,
});
export const customFormsIdSeq = pgSequence('custom_forms_id_seq', { maxValue: 2147483647 });
export const projectLocationsIdSeq = pgSequence('project_locations_id_seq', {
  maxValue: 2147483647,
});
export const projectTeamMembersIdSeq = pgSequence('project_team_members_id_seq', {
  maxValue: 2147483647,
});
export const projectsIdSeq = pgSequence('projects_id_seq', { maxValue: 2147483647 });

const formAuditGeoColumns = () => ({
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
  month: text('month'),
  entryDate: text('entry_date'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

const costAllocationColumns = () => ({
  costCategoryId: text('cost_category_id').notNull().default(''),
  costCategoryName: text('cost_category_name').notNull().default(''),
  costCentreId: text('cost_centre_id').notNull().default(''),
  costCentreName: text('cost_centre_name').notNull().default(''),
});

const officeLocationColumns = () => ({
  locationScopeType: text('location_scope_type').notNull().default('Project Village'),
  officeLevelType: text('office_level_type').notNull().default(''),
  officeId: text('office_id').notNull().default(''),
  officeName: text('office_name').notNull().default(''),
  officeAddress: text('office_address').notNull().default(''),
});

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
    assignedThemes: jsonb('assigned_themes').$type<string[]>().notNull().default([]),
    viewForms: jsonb('view_forms').$type<string[]>().notNull().default([]),
    editForms: jsonb('edit_forms').$type<string[]>().notNull().default([]),
    hiddenForms: jsonb('hidden_forms').$type<string[]>().notNull().default([]),
    canCreateTempForms: boolean('can_create_temp_forms').notNull().default(false),
    canCreateFieldWorkers: boolean('can_create_field_workers').notNull().default(false),
    canAssignVillagesToFieldWorkers: boolean('can_assign_villages_to_field_workers')
      .notNull()
      .default(false),
    workAssignmentRows: jsonb('work_assignment_rows')
      .$type<TeamWorkAssignmentRow[]>()
      .notNull()
      .default([]),
    scopedRoleAssignments: jsonb('scoped_role_assignments')
      .$type<ScopedRoleAssignment[]>()
      .notNull()
      .default([]),
    hasOwnAdminAccount: boolean('has_own_admin_account').notNull().default(false),
    activeAccountMode: text('active_account_mode').notNull().default('assigned_role'),
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at').notNull().defaultNow(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_users_owner_uid').on(table.ownerUid),
    index('idx_users_email').on(table.email),
  ]
);

export const roleInvitations = pgTable(
  'role_invitations',
  {
    id: serial('id').primaryKey(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull().default(''),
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
    assignedThemes: jsonb('assigned_themes').$type<string[]>().notNull().default([]),
    viewForms: jsonb('view_forms').$type<string[]>().notNull().default([]),
    editForms: jsonb('edit_forms').$type<string[]>().notNull().default([]),
    hiddenForms: jsonb('hidden_forms').$type<string[]>().notNull().default([]),
    canCreateTempForms: boolean('can_create_temp_forms').notNull().default(false),
    canCreateFieldWorkers: boolean('can_create_field_workers').notNull().default(false),
    canAssignVillagesToFieldWorkers: boolean('can_assign_villages_to_field_workers')
      .notNull()
      .default(false),
    workAssignmentRows: jsonb('work_assignment_rows')
      .$type<TeamWorkAssignmentRow[]>()
      .notNull()
      .default([]),
    scopedRoleAssignments: jsonb('scoped_role_assignments')
      .$type<ScopedRoleAssignment[]>()
      .notNull()
      .default([]),
    invitedByUid: text('invited_by_uid').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_role_invitations_owner_uid').on(table.ownerUid),
    index('idx_role_invitations_email').on(table.email),
  ]
);

export const organizations = pgTable(
  'organizations',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    description: text('description').notNull().default(''),
    stateName: text('state_name').notNull().default('Madhya Pradesh'),
    districtName: text('district_name').notNull().default('Mandla'),
    contactPerson: text('contact_person').notNull().default(''),
    contactEmail: text('contact_email').notNull().default(''),
    contactPhone: text('contact_phone').notNull().default(''),
    status: text('status').notNull().default('Active'),
    createdByUid: text('created_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [index('idx_organizations_owner_uid').on(table.ownerUid)]
);

export const organizationOffices = pgTable(
  'organization_offices',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    organizationId: text('organization_id').notNull().default(''),
    organizationName: text('organization_name').notNull().default(''),
    projectId: text('project_id').notNull().default('ALL_PROJECTS'),
    projectName: text('project_name').notNull().default('All Projects'),
    officeLevelType: text('office_level_type').notNull().default('Project Office'),
    officeCode: text('office_code').notNull().default(''),
    officeName: text('office_name').notNull(),
    stateName: text('state_name').notNull().default(''),
    districtName: text('district_name').notNull().default(''),
    tehsilName: text('tehsil_name').notNull().default(''),
    blockName: text('block_name').notNull().default(''),
    address: text('address').notNull().default(''),
    inchargeName: text('incharge_name').notNull().default(''),
    inchargePhone: text('incharge_phone').notNull().default(''),
    status: text('status').notNull().default('Active'),
    createdByUid: text('created_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_org_offices_owner_uid').on(table.ownerUid),
    index('idx_org_offices_org_id').on(table.organizationId),
    index('idx_org_offices_project_id').on(table.projectId),
    index('idx_org_offices_level_type').on(table.officeLevelType),
  ]
);

export const portalProjects = pgTable(
  'portal_projects',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    organizationId: text('organization_id').notNull().default(''),
    organizationName: text('organization_name').notNull().default(''),
    name: text('name').notNull(),
    code: text('code').notNull(),
    stateName: text('state_name').notNull().default('Madhya Pradesh'),
    districtName: text('district_name').notNull().default('Mandla'),
    tehsil: text('tehsil').notNull().default(''),
    blockName: text('block_name').notNull().default(''),
    clusterName: text('cluster_name').notNull().default(''),
    villageName: text('village_name').notNull().default(''),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('Active'),
    createdByUid: text('created_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_portal_projects_owner_uid').on(table.ownerUid),
    index('idx_portal_projects_org_id').on(table.organizationId),
  ]
);

export const portalProjectLocations = pgTable(
  'portal_project_locations',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    projectId: text('project_id')
      .notNull()
      .references(() => portalProjects.id, { onDelete: 'cascade' }),
    stateName: text('state_name').notNull().default('Madhya Pradesh'),
    districtName: text('district_name').notNull().default('Mandla'),
    tehsil: text('tehsil').notNull().default(''),
    block: text('block').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    village: text('village').notNull(),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    createdByUid: text('created_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull().default(''),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_portal_project_locations_project_id').on(table.projectId),
    index('idx_portal_project_locations_owner_uid').on(table.ownerUid),
  ]
);

export const portalProjectTeamMembers = pgTable(
  'portal_project_team_members',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    projectId: text('project_id')
      .notNull()
      .references(() => portalProjects.id, { onDelete: 'cascade' }),
    memberName: text('member_name').notNull(),
    memberEmail: text('member_email').notNull(),
    role: text('role').notNull().default('field_worker'),
    accessMode: text('access_mode').notNull().default('edit'),
    assignedForms: jsonb('assigned_forms').$type<string[]>().notNull().default([]),
    assignedThemes: jsonb('assigned_themes').$type<string[]>().notNull().default([]),
    viewForms: jsonb('view_forms').$type<string[]>().notNull().default([]),
    editForms: jsonb('edit_forms').$type<string[]>().notNull().default([]),
    hiddenForms: jsonb('hidden_forms').$type<string[]>().notNull().default([]),
    canCreateTempForms: boolean('can_create_temp_forms').notNull().default(false),
    canCreateFieldWorkers: boolean('can_create_field_workers').notNull().default(false),
    canAssignVillagesToFieldWorkers: boolean('can_assign_villages_to_field_workers')
      .notNull()
      .default(false),
    workAssignmentRows: jsonb('work_assignment_rows')
      .$type<TeamWorkAssignmentRow[]>()
      .notNull()
      .default([]),
    assignedTehsil: text('assigned_tehsil').notNull().default(''),
    assignedBlock: text('assigned_block').notNull().default(''),
    assignedCluster: text('assigned_cluster').notNull().default(''),
    assignedVillage: text('assigned_village').notNull().default(''),
    assignedVillages: jsonb('assigned_villages').$type<string[]>().notNull().default([]),
    assignedByUid: text('assigned_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull().default(''),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_portal_project_team_project_id').on(table.projectId),
    index('idx_portal_project_team_email').on(table.memberEmail),
    index('idx_portal_project_team_owner_uid').on(table.ownerUid),
  ]
);

export const locationDirectory = pgTable(
  'location_directory',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    stateName: text('state_name').notNull(),
    districtName: text('district_name').notNull(),
    tehsilName: text('tehsil_name').notNull().default(''),
    blockName: text('block_name').notNull(),
    clusterName: text('cluster_name').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    villageName: text('village_name').notNull(),
    createdByUid: text('created_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [index('idx_location_directory_owner_uid').on(table.ownerUid)]
);

export const orgOfficeLocationDirectory = pgTable(
  'org_office_location_directory',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    stateName: text('state_name').notNull(),
    districtName: text('district_name').notNull(),
    tehsilName: text('tehsil_name').notNull().default(''),
    blockName: text('block_name').notNull().default(''),
    cityTownName: text('city_town_name').notNull().default(''),
    createdByUid: text('created_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [index('idx_org_office_loc_dir_owner_uid').on(table.ownerUid)]
);

export const dropdownOptions = pgTable(
  'dropdown_options',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    fieldKey: text('field_key').notNull(),
    value: text('value').notNull(),
    createdByUid: text('created_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    createdByRole: text('created_by_role').notNull().default('admin'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_dropdown_options_owner_uid').on(table.ownerUid),
    index('idx_dropdown_options_field_key').on(table.fieldKey),
  ]
);

export const portalCustomForms = pgTable(
  'portal_custom_forms',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    organizationId: text('organization_id'),
    organizationName: text('organization_name'),
    projectId: text('project_id'),
    projectName: text('project_name'),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    fields: jsonb('fields').$type<CustomFormField[]>().notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    isArchived: boolean('is_archived').notNull().default(false),
    archivedAt: text('archived_at'),
    archivedByUid: text('archived_by_uid'),
    archivedByEmail: text('archived_by_email'),
    expiresAt: text('expires_at'),
    stateName: text('state_name').notNull().default('Madhya Pradesh'),
    districtName: text('district_name').notNull().default('Mandla'),
    blockName: text('block_name').notNull().default(''),
    villageName: text('village_name').notNull().default(''),
    createdByUid: text('created_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    createdByRole: text('created_by_role').notNull().default('project_manager'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_portal_custom_forms_owner_uid').on(table.ownerUid),
    index('idx_portal_custom_forms_project_id').on(table.projectId),
  ]
);

export const portalCustomFormSubmissions = pgTable(
  'portal_custom_form_submissions',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    formId: text('form_id')
      .notNull()
      .references(() => portalCustomForms.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id'),
    organizationName: text('organization_name'),
    projectId: text('project_id'),
    village: text('village').notNull().default(''),
    stateName: text('state_name').notNull().default('Madhya Pradesh'),
    districtName: text('district_name').notNull().default('Mandla'),
    blockName: text('block_name').notNull().default(''),
    responses: jsonb('responses').$type<Record<string, string | number | boolean>>().notNull().default({}),
    submittedByUid: text('submitted_by_uid').notNull(),
    submittedByEmail: text('submitted_by_email').notNull(),
    submittedByRole: text('submitted_by_role').notNull().default('field_worker'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_portal_custom_sub_form_id').on(table.formId),
    index('idx_portal_custom_sub_owner_uid').on(table.ownerUid),
  ]
);

export const portalAuditLogs = pgTable(
  'portal_audit_logs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    actorUid: text('actor_uid').notNull(),
    actorEmail: text('actor_email').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    projectId: text('project_id'),
    village: text('village'),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_portal_audit_logs_owner_uid').on(table.ownerUid),
    index('idx_portal_audit_logs_project_id').on(table.projectId),
    index('idx_portal_audit_logs_created_at').on(table.createdAt),
  ]
);

export const beneficiaries = pgTable(
  'beneficiaries',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    uniqueId: text('unique_id').notNull().unique(),
    familyUniqueId: text('family_unique_id'),
    memberUniqueId: text('member_unique_id'),
    relationWithHead: text('relation_with_head'),
    isHeadOfFamily: boolean('is_head_of_family').notNull().default(false),
    isPrimaryBeneficiary: boolean('is_primary_beneficiary').notNull().default(true),
    name: text('name').notNull(),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull(),
    dob: text('dob'),
    age: text('age'),
    education: text('education'),
    occupation: text('occupation'),
    pinCode: text('pin_code'),
    village: text('village').notNull(),
    cluster: text('cluster').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    samagraId: text('samagra_id'),
    aadhaarNo: text('aadhaar_no'),
    mobileNo: text('mobile_no'),
    hamletTola: text('hamlet_tola'),
    headOfHh: text('head_of_hh'),
    category: text('category'),
  },
  (table) => [
    index('idx_beneficiaries_owner_uid').on(table.ownerUid),
    index('idx_beneficiaries_owner_village').on(table.ownerUid, table.village),
    index('idx_beneficiaries_family_unique_id').on(table.familyUniqueId),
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

// Form 1: CRA Activities
export const craActivities = pgTable(
  'cra_activities',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    cluster: text('cluster').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    village: text('village').notNull(),
    uniqueId: text('unique_id').notNull(),
    nameOfFarmer: text('name_of_farmer').notNull(),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull(),
    beneficiaryType: text('beneficiary_type').notNull(),
    year: text('year').notNull(),
    season: text('season').notNull(),
    theme: text('theme').notNull(),
    activityName: text('activity_name').notNull(),
    unit1Name: text('unit1_name').notNull(),
    unit1Value: doublePrecision('unit1_value').notNull(),
    unit2Name: text('unit2_name'),
    unit2Value: doublePrecision('unit2_value'),
    unit3Name: text('unit3_name'),
    unit3Value: doublePrecision('unit3_value'),
    remark: text('remark'),
    ...costAllocationColumns(),
    formData: jsonb('form_data').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index('idx_cra_activities_owner_uid').on(table.ownerUid),
    index('idx_cra_activities_project_id').on(table.projectId),
  ]
);

// Form 2: Trainings & Meetings
export const trainingsMeetings = pgTable(
  'trainings_meetings',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    meetingId: text('meeting_id').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    village: text('village').notNull(),
    uniqueId: text('unique_id').notNull(),
    nameOfParticipant: text('name_of_participant').notNull(),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull(),
    aadhaarNo: text('aadhaar_no').notNull().default(''),
    mobileNo: text('mobile_no').notNull().default(''),
    participants: jsonb('participants').$type<TrainingParticipant[]>().notNull().default([]),
    theme: text('theme').notNull(),
    activityName: text('activity_name').notNull(),
    dateOfTrainingMeeting: text('date_of_training_meeting').notNull(),
    year: text('year').notNull(),
    beneficiaryType: text('beneficiary_type').notNull(),
    agenda: text('agenda').notNull().default(''),
    remarks: text('remarks'),
    ...costAllocationColumns(),
  },
  (table) => [
    index('idx_trainings_meetings_owner_uid').on(table.ownerUid),
    index('idx_trainings_meetings_project_id').on(table.projectId),
  ]
);

// Form 3: Health & Nutrition
export const healthNutrition = pgTable(
  'health_nutrition',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    cluster: text('cluster').notNull().default(''),
    village: text('village').notNull(),
    uniqueId: text('unique_id').notNull(),
    nameOfFarmer: text('name_of_farmer').notNull(),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull(),
    beneficiaryType: text('beneficiary_type').notNull(),
    year: text('year').notNull(),
    season: text('season').notNull(),
    theme: text('theme').notNull(),
    activityName: text('activity_name').notNull(),
    areaHa: doublePrecision('area_ha').notNull(),
    remark: text('remark'),
    ...costAllocationColumns(),
  },
  (table) => [
    index('idx_health_nutrition_owner_uid').on(table.ownerUid),
    index('idx_health_nutrition_project_id').on(table.projectId),
  ]
);

// Form 4: Convergence
export const convergences = pgTable(
  'convergences',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    cluster: text('cluster').notNull().default(''),
    village: text('village').notNull(),
    samagraId: text('samagra_id').notNull().default(''),
    nameOfBeneficiary: text('name_of_beneficiary').notNull(),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull(),
    beneficiaryType: text('beneficiary_type').notNull(),
    theme: text('theme').notNull(),
    khasraNo: text('khasra_no').notNull().default(''),
    areaPlannedHa: doublePrecision('area_planned_ha').notNull().default(0),
    nameOfDepartment: text('name_of_department').notNull().default(''),
    typesOfActivitiesWork: text('types_of_activities_work').notNull().default(''),
    activityName: text('activity_name').notNull(),
    length: doublePrecision('length'),
    width: doublePrecision('width'),
    height: doublePrecision('height'),
    volumeCum: doublePrecision('volume_cum'),
    capacityCrLiter: doublePrecision('capacity_cr_liter'),
    lat: doublePrecision('lat'),
    long: doublePrecision('long'),
    implementationBy: text('implementation_by').notNull().default(''),
    scheme: text('scheme').notNull().default(''),
    estimatedAmount: doublePrecision('estimated_amount').notNull().default(0),
    planSubmittedDate: text('plan_submitted_date'),
    sanctionDate: text('sanction_date'),
    tsAs: text('ts_as'),
    areaCoveredHa: doublePrecision('area_covered_ha'),
    workStatus: text('work_status').notNull().default('Planned'),
    workStartingDate: text('work_starting_date'),
    workCompletionDate: text('work_completion_date'),
    completionYear: text('completion_year'),
    actualExpenses: doublePrecision('actual_expenses'),
    evidencePhoto: text('evidence_photo'),
    evidenceProceedings: text('evidence_proceedings'),
    evidenceLetter: text('evidence_letter'),
    ...costAllocationColumns(),
  },
  (table) => [
    index('idx_convergences_owner_uid').on(table.ownerUid),
    index('idx_convergences_project_id').on(table.projectId),
  ]
);

// Form 5: Sprinklers
export const sprinklers = pgTable(
  'sprinklers',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    cluster: text('cluster').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    village: text('village').notNull(),
    year: text('year').notNull(),
    nameOfFarmer: text('name_of_farmer').notNull(),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull(),
    theme: text('theme').notNull(),
    activity: text('activity').notNull(),
    beneficiaryType: text('beneficiary_type').notNull(),
    khasraNo: text('khasra_no').notNull().default(''),
    contributionAmount: doublePrecision('contribution_amount').notNull().default(0),
    receiptNo: text('receipt_no').notNull().default(''),
    uniqueId: text('unique_id').notNull(),
    mobileNo: text('mobile_no').notNull().default(''),
    areaCoveredHac: doublePrecision('area_covered_hac').notNull().default(0),
    photo1: text('photo1'),
    photo2: text('photo2'),
    relatedDocuments: text('related_documents'),
    ...costAllocationColumns(),
  },
  (table) => [
    index('idx_sprinklers_owner_uid').on(table.ownerUid),
    index('idx_sprinklers_project_id').on(table.projectId),
  ]
);

// Form 6: FFS Training Logs
export const ffsLogs = pgTable(
  'ffs_logs',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    nameOfProject: text('name_of_project').notNull().default(''),
    dist: text('dist').notNull().default(''),
    block: text('block').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    village: text('village').notNull(),
    theme: text('theme').notNull(),
    activityName: text('activity_name').notNull(),
    year: text('year').notNull(),
    season: text('season').notNull(),
    dateOfFFS: text('date_of_ffs').notNull(),
    nameOfFarmer: text('name_of_farmer').notNull(),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull(),
    uniqueId: text('unique_id').notNull(),
    beneficiaryType: text('beneficiary_type').notNull(),
    mobileNo: text('mobile_no').notNull().default(''),
    totalPresenceIncludingPrevious: integer('total_presence_including_previous')
      .notNull()
      .default(0),
    totalPresenceInExposureVisit: integer('total_presence_in_exposure_visit')
      .notNull()
      .default(0),
    nameOfCrop: text('name_of_crop').notNull().default(''),
    topicOfFFS: text('topic_of_ffs').notNull().default(''),
  },
  (table) => [
    index('idx_ffs_logs_owner_uid').on(table.ownerUid),
    index('idx_ffs_logs_project_id').on(table.projectId),
  ]
);

// Form 7: VDC Meetings
export const vdcMeetings = pgTable(
  'vdc_meetings',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    placeOfMeeting: text('place_of_meeting').notNull().default(''),
    year: text('year').notNull(),
    date: text('date').notNull(),
    nameOfParticipant: text('name_of_participant').notNull(),
    headOfHH: text('head_of_hh').notNull().default('Yes'),
    hamletTola: text('hamlet_tola').notNull().default(''),
    samagraIdNo: text('samagra_id_no').notNull().default(''),
    mobileNo: text('mobile_no').notNull().default(''),
    meetingsAttended: integer('meetings_attended').notNull().default(1),
    agenda: text('agenda').notNull().default(''),
    decisionTaken: text('decision_taken').notNull().default(''),
    activityImplementation: text('activity_implementation').notNull().default(''),
  },
  (table) => [
    index('idx_vdc_meetings_owner_uid').on(table.ownerUid),
    index('idx_vdc_meetings_project_id').on(table.projectId),
  ]
);

// Form 8: Crop Demo Sheet
export const cropDemoRecords = pgTable(
  'crop_demo_records',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    sn: text('sn'),
    nameOfProject: text('name_of_project').notNull().default(''),
    dist: text('dist').notNull().default(''),
    block: text('block').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    village: text('village').notNull(),
    theme: text('theme').notNull().default(''),
    activityName: text('activity_name').notNull().default(''),
    year: text('year').notNull().default(''),
    season: text('season').notNull().default(''),
    farmerIdSamagra: text('farmer_id_samagra').notNull().default(''),
    nameOfFarmer: text('name_of_farmer').notNull(),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull().default('Male'),
    beneficiaryType: text('beneficiary_type').notNull().default('Direct'),
    totalAreaHa: doublePrecision('total_area_ha'),
    cultivableLandHa: doublePrecision('cultivable_land_ha'),
    fallowLandHa: doublePrecision('fallow_land_ha'),
    areaInKharifHa: doublePrecision('area_in_kharif_ha'),
    areaInRabiHa: doublePrecision('area_in_rabi_ha'),
    demoAreaHa: doublePrecision('demo_area_ha'),
    isSriSciDemoFarmer: text('is_sri_sci_demo_farmer').notNull().default('No'),
    farmPreciseAppUser: text('farm_precise_app_user').notNull().default('No'),
    mobileNo: text('mobile_no').notNull().default(''),
    mainCrop: text('main_crop').notNull().default(''),
    demoCrop: text('demo_crop').notNull().default(''),
    sowingTransplantingDate: text('sowing_transplanting_date'),
    nameOfIntercrop: text('name_of_intercrop'),
    plantSpaceDetails: text('plant_space_details'),
    soilTesting: text('soil_testing').notNull().default('No'),
    cropRotationHa: doublePrecision('crop_rotation_ha'),
    mixedCroppingHa: doublePrecision('mixed_cropping_ha'),
    interCroppingHa: doublePrecision('inter_cropping_ha'),
    dashparniArkLiter: doublePrecision('dashparni_ark_liter'),
    nskeNeemarkLiter: doublePrecision('nske_neemark_liter'),
    neemastraLiter: doublePrecision('neemastra_liter'),
    trapCropName: text('trap_crop_name'),
    birdPerchesNo: integer('bird_perches_no'),
    pheromoneTrapNo: integer('pheromone_trap_no'),
    lightTrapNo: integer('light_trap_no'),
    yellowTrapNo: integer('yellow_trap_no'),
    greenManureCultivationHa: doublePrecision('green_manure_cultivation_ha'),
    useOfFym: text('use_of_fym').notNull().default('No'),
    compostingPitsFym: text('composting_pits_fym').notNull().default('No'),
    tetraVermiBed: text('tetra_vermi_bed').notNull().default('No'),
    lowCostVermiBed: text('low_cost_vermi_bed').notNull().default('No'),
    nadep: text('nadep').notNull().default('No'),
    amrutKhadPits: text('amrut_khad_pits').notNull().default('No'),
    seedRootTreatment: text('seed_root_treatment').notNull().default('No'),
    useOfWasteDecomposer: text('use_of_waste_decomposer').notNull().default('No'),
    jeevamrutLitre: doublePrecision('jeevamrut_litre'),
    amrutPaniLitre: doublePrecision('amrut_pani_litre'),
    vermiWashLitre: doublePrecision('vermi_wash_litre'),
    cropResidueMulching: text('crop_residue_mulching').notNull().default('No'),
    bbfAreaHa: doublePrecision('bbf_area_ha'),
    dripAreaHa: doublePrecision('drip_area_ha'),
    sprinklerAreaHa: doublePrecision('sprinkler_area_ha'),
    waterBudgetingExercise: text('water_budgeting_exercise'),
    livestockHealthCampGp: text('livestock_health_camp_gp'),
    goatRearing: text('goat_rearing'),
    backyardPoultry: text('backyard_poultry'),
    cattleSheepPenning: text('cattle_sheep_penning'),
    promotionOfFodderCrop: text('promotion_of_fodder_crop'),
    silage: text('silage'),
    kitchenGardeningAreaHa: doublePrecision('kitchen_gardening_area_ha'),
    multiLayerFarmingAreaHa: doublePrecision('multi_layer_farming_area_ha'),
    cultivationOfMilletsAreaHa: doublePrecision('cultivation_of_millets_area_ha'),
    beneficiaryFarmersExposure: text('beneficiary_farmers_exposure').notNull().default('No'),
    beneficiaryFfs: text('beneficiary_ffs').notNull().default('No'),
    beneficiaryAgroMetAdvisory: text('beneficiary_agro_met_advisory').notNull().default('No'),
    beneficiaryBrc: text('beneficiary_brc').notNull().default('No'),
    expOnSeed: doublePrecision('exp_on_seed'),
    expOnSowing: doublePrecision('exp_on_sowing'),
    expOnFertilizer: doublePrecision('exp_on_fertilizer'),
    expOnWeeding: doublePrecision('exp_on_weeding'),
    expOnIrrigation: doublePrecision('exp_on_irrigation'),
    expOnTools: doublePrecision('exp_on_tools'),
    expOnIpm: doublePrecision('exp_on_ipm'),
    expOnNpm: doublePrecision('exp_on_npm'),
    otherExp: doublePrecision('other_exp'),
    totalExp: doublePrecision('total_exp'),
    totalProductionKg: doublePrecision('total_production_kg'),
    sellValue: doublePrecision('sell_value'),
    netProfit: doublePrecision('net_profit'),
    photo1: text('photo1'),
    photo2: text('photo2'),
    relatedDocuments: text('related_documents'),
    ...costAllocationColumns(),
  },
  (table) => [
    index('idx_crop_demo_records_owner_uid').on(table.ownerUid),
    index('idx_crop_demo_records_project_id').on(table.projectId),
  ]
);

// Form 9: Water Budget
export const waterBudgets = pgTable(
  'water_budgets',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    monthYear: text('month_year').notNull().default(''),
    villageAreaHa: doublePrecision('village_area_ha').notNull().default(0),
    rainfallMm: doublePrecision('rainfall_mm').notNull().default(0),
    totalRainfallWater: doublePrecision('total_rainfall_water').notNull().default(0),
    totalNaturalWater: doublePrecision('total_natural_water').notNull().default(0),
    structuresWater: doublePrecision('structures_water').notNull().default(0),
    importedWater: doublePrecision('imported_water').notNull().default(0),
    totalAvailableWater: doublePrecision('total_available_water').notNull().default(0),
    drinkingWaterNeed: doublePrecision('drinking_water_need').notNull().default(0),
    nonAgriEtLoss: doublePrecision('non_agri_et_loss').notNull().default(0),
    waterLeftForCrops: doublePrecision('water_left_for_crops').notNull().default(0),
    kharifTotalWater: doublePrecision('kharif_total_water').notNull().default(0),
    kharifWaterIndex: doublePrecision('kharif_water_index').notNull().default(0),
    remainingAfterKharif: doublePrecision('remaining_after_kharif').notNull().default(0),
    rabiSummerTotalWater: doublePrecision('rabi_summer_total_water').notNull().default(0),
    finalWaterBalance: doublePrecision('final_water_balance').notNull().default(0),
    rabiWaterIndex: doublePrecision('rabi_water_index').notNull().default(0),
    status: text('status').notNull().default('Safe'),
    budgetData: jsonb('budget_data').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index('idx_water_budgets_owner_uid').on(table.ownerUid),
    index('idx_water_budgets_project_id').on(table.projectId),
  ]
);

// Form 10: भूमि नियोजन पत्रिका (Net Plans)
export const netPlans = pgTable(
  'net_plans',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    farmerName: text('farmer_name').notNull(),
    uniqueId: text('unique_id').notNull().default(''),
    khasraNo: text('khasra_no').notNull().default(''),
    planDate: text('plan_date').notNull().default(''),
    totalAreaHa: doublePrecision('total_area_ha').notNull().default(0),
    irrigatedLandHa: doublePrecision('irrigated_land_ha').notNull().default(0),
    unirrigatedLandHa: doublePrecision('unirrigated_land_ha').notNull().default(0),
    wastelandHa: doublePrecision('wasteland_ha').notNull().default(0),
    netPlanData: jsonb('net_plan_data').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index('idx_net_plans_owner_uid').on(table.ownerUid),
    index('idx_net_plans_project_id').on(table.projectId),
  ]
);

// Form 11: Daily Rainfall Logs
export const rainfallLogs = pgTable(
  'rainfall_logs',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    villageCode: text('village_code').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    stationId: text('station_id').notNull().default(''),
    gaugeType: text('gauge_type').notNull().default('Manual / Ordinary'),
    gpsCoordinates: text('gps_coordinates').notNull().default(''),
    year: text('year').notNull(),
    monthNumber: integer('month_number').notNull().default(1),
    monthYear: text('month_year').notNull().default(''),
    observerName: text('observer_name').notNull().default(''),
    observerMobile: text('observer_mobile').notNull().default(''),
    standardObservationTime: text('standard_observation_time').notNull().default('08:30 AM IST'),
    totalMonthlyRainfallMm: doublePrecision('total_monthly_rainfall_mm').notNull().default(0),
    normalRainfallMm: doublePrecision('normal_rainfall_mm'),
    totalRainyDays: integer('total_rainy_days').notNull().default(0),
    totalDryDays: integer('total_dry_days').notNull().default(0),
    highest24HrRainfallMm: doublePrecision('highest_24hr_rainfall_mm').notNull().default(0),
    highest24HrDate: text('highest_24hr_date').notNull().default(''),
    departureFromNormalPct: doublePrecision('departure_from_normal_pct'),
    observerSignatureDate: text('observer_signature_date').notNull().default(''),
    verifiedByDate: text('verified_by_date').notNull().default(''),
    rainfallData: jsonb('rainfall_data').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index('idx_rainfall_logs_owner_uid').on(table.ownerUid),
    index('idx_rainfall_logs_project_id').on(table.projectId),
  ]
);

// Form 11: One-Time Rain Gauge Station & Observer Setup
export const rainfallStationSetups = pgTable(
  'rainfall_station_setups',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    villageCode: text('village_code').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    stationId: text('station_id').notNull(),
    gaugeType: text('gauge_type').notNull().default('Manual / Ordinary'),
    gpsCoordinates: text('gps_coordinates').notNull().default(''),
    observerName: text('observer_name').notNull(),
    observerMobile: text('observer_mobile').notNull().default(''),
    standardObservationTime: text('standard_observation_time').notNull().default('08:30 AM IST'),
  },
  (table) => [
    index('idx_rainfall_station_setups_owner_uid').on(table.ownerUid),
    index('idx_rainfall_station_setups_org_id').on(table.organizationId),
    index('idx_rainfall_station_setups_project_id').on(table.projectId),
  ]
);

// Form 12: Dugwell Groundwater Monitoring Logs
export const dugwellLogs = pgTable(
  'dugwell_logs',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    villageCode: text('village_code').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    watershedName: text('watershed_name').notNull().default(''),
    hydrologicalYear: text('hydrological_year').notNull().default(''),
    monitoringFrequency: text('monitoring_frequency').notNull().default('Monthly'),
    observerName: text('observer_name').notNull().default(''),
    totalObservationWells: integer('total_observation_wells').notNull().default(0),
    totalMeasurementsLogged: integer('total_measurements_logged').notNull().default(0),
    preMonsoonAvgBglM: doublePrecision('pre_monsoon_avg_bgl_m'),
    postMonsoonAvgBglM: doublePrecision('post_monsoon_avg_bgl_m'),
    netSeasonalRiseM: doublePrecision('net_seasonal_rise_m'),
    totalDrySiltedWells: integer('total_dry_silted_wells').notNull().default(0),
    observerSignature: text('observer_signature').notNull().default(''),
    verifiedBy: text('verified_by').notNull().default(''),
    dugwellData: jsonb('dugwell_data').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index('idx_dugwell_logs_owner_uid').on(table.ownerUid),
    index('idx_dugwell_logs_project_id').on(table.projectId),
  ]
);

// Watershed Development: Water Storage Structure (WHS) Details
export const waterStorageStructures = pgTable(
  'water_storage_structures',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    ownership: text('ownership').notNull().default('Individual'),
    ownershipOtherName: text('ownership_other_name').notNull().default(''),
    familyUniqueId: text('family_unique_id').notNull().default(''),
    memberUniqueId: text('member_unique_id').notNull().default(''),
    beneficiaryName: text('beneficiary_name').notNull().default(''),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull().default(''),
    aadhaarNumber: text('aadhaar_number').notNull().default(''),
    mobileNumber: text('mobile_number').notNull().default(''),
    khasraNumber: text('khasra_number').notNull().default(''),
    totalAreaHa: doublePrecision('total_area_ha').notNull().default(0),
    structureType: text('structure_type').notNull().default('Farm Pond'),
    workYear: text('work_year').notNull().default(''),
    workMonth: text('work_month').notNull().default(''),
    workStartingDate: text('work_starting_date').notNull().default(''),
    workEndDate: text('work_end_date').notNull().default(''),
    workStatus: text('work_status').notNull().default('Planned'),
    typeOfWork: text('type_of_work').notNull().default('New'),
    gpsCoordinates: text('gps_coordinates').notNull().default(''),
    estimatedCost: doublePrecision('estimated_cost').notNull().default(0),
    totalActualExpenses: doublePrecision('total_actual_expenses').notNull().default(0),
    cashContribution: doublePrecision('cash_contribution').notNull().default(0),
    kindShramdanContribution: doublePrecision('kind_shramdan_contribution').notNull().default(0),
    totalContribution: doublePrecision('total_contribution').notNull().default(0),
    avgWidthM: doublePrecision('avg_width_m').notNull().default(0),
    avgHeightDepthM: doublePrecision('avg_height_depth_m').notNull().default(0),
    avgLengthOrBackwaterM: doublePrecision('avg_length_or_backwater_m').notNull().default(0),
    volumeM3: doublePrecision('volume_m3').notNull().default(0),
    storageCapacityTcm: doublePrecision('storage_capacity_tcm').notNull().default(0),
    beforeWorkPhoto: text('before_work_photo').notNull().default(''),
    beforeWorkPhotoGps: text('before_work_photo_gps').notNull().default(''),
    beforeWorkPhotoCapturedAt: text('before_work_photo_captured_at').notNull().default(''),
    duringWorkPhoto: text('during_work_photo').notNull().default(''),
    duringWorkPhotoGps: text('during_work_photo_gps').notNull().default(''),
    duringWorkPhotoCapturedAt: text('during_work_photo_captured_at').notNull().default(''),
    afterWorkPhoto: text('after_work_photo').notNull().default(''),
    afterWorkPhotoGps: text('after_work_photo_gps').notNull().default(''),
    afterWorkPhotoCapturedAt: text('after_work_photo_captured_at').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
  },
  (table) => [
    index('idx_water_storage_structures_owner_uid').on(table.ownerUid),
    index('idx_water_storage_structures_project_id').on(table.projectId),
  ]
);

// Watershed Development: Soil & Water Conservation (SWC) Works
export const swcWorks = pgTable(
  'swc_works',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    ownership: text('ownership').notNull().default('Individual'),
    ownershipOtherName: text('ownership_other_name').notNull().default(''),
    familyUniqueId: text('family_unique_id').notNull().default(''),
    memberUniqueId: text('member_unique_id').notNull().default(''),
    beneficiaryName: text('beneficiary_name').notNull().default(''),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull().default(''),
    aadhaarNumber: text('aadhaar_number').notNull().default(''),
    mobileNumber: text('mobile_number').notNull().default(''),
    khasraNumber: text('khasra_number').notNull().default(''),
    totalAreaHa: doublePrecision('total_area_ha').notNull().default(0),
    swcWorkCategory: text('swc_work_category').notNull().default('Area Treatment'),
    activityWork: text('activity_work').notNull().default(''),
    typeOfWork: text('type_of_work').notNull().default('New'),
    workStatus: text('work_status').notNull().default('Planned'),
    workYear: text('work_year').notNull().default(''),
    workMonth: text('work_month').notNull().default(''),
    workStartingDate: text('work_starting_date').notNull().default(''),
    workEndDate: text('work_end_date').notNull().default(''),
    gpsCoordinates: text('gps_coordinates').notNull().default(''),
    estimatedCost: doublePrecision('estimated_cost').notNull().default(0),
    totalActualExpenses: doublePrecision('total_actual_expenses').notNull().default(0),
    cashContribution: doublePrecision('cash_contribution').notNull().default(0),
    kindShramdanContribution: doublePrecision('kind_shramdan_contribution').notNull().default(0),
    totalContribution: doublePrecision('total_contribution').notNull().default(0),
    hasDimensions: text('has_dimensions').notNull().default('Yes'),
    numUnits: doublePrecision('num_units').notNull().default(0),
    avgWidthM: doublePrecision('avg_width_m').notNull().default(0),
    avgHeightDepthM: doublePrecision('avg_height_depth_m').notNull().default(0),
    avgLengthM: doublePrecision('avg_length_m').notNull().default(0),
    earthworkCum: doublePrecision('earthwork_cum').notNull().default(0),
    saplingsSlipsCount: integer('saplings_slips_count').notNull().default(0),
    areaTreatedHa: doublePrecision('area_treated_ha').notNull().default(0),
    beforeWorkPhoto: text('before_work_photo').notNull().default(''),
    beforeWorkPhotoGps: text('before_work_photo_gps').notNull().default(''),
    beforeWorkPhotoCapturedAt: text('before_work_photo_captured_at').notNull().default(''),
    duringWorkPhoto: text('during_work_photo').notNull().default(''),
    duringWorkPhotoGps: text('during_work_photo_gps').notNull().default(''),
    duringWorkPhotoCapturedAt: text('during_work_photo_captured_at').notNull().default(''),
    afterWorkPhoto: text('after_work_photo').notNull().default(''),
    afterWorkPhotoGps: text('after_work_photo_gps').notNull().default(''),
    afterWorkPhotoCapturedAt: text('after_work_photo_captured_at').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
  },
  (table) => [
    index('idx_swc_works_owner_uid').on(table.ownerUid),
    index('idx_swc_works_project_id').on(table.projectId),
  ]
);

// Form 13: Crop Cutting Data
export const cropCuttingLogs = pgTable(
  'crop_cutting_logs',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    year: text('year').notNull(),
    season: text('season').notNull(),
    crop: text('crop').notNull(),
    totalFarmerRows: integer('total_farmer_rows').notNull().default(0),
    avgDemoProductivityKgHa: doublePrecision('avg_demo_productivity_kg_ha'),
    avgControlProductivityKgHa: doublePrecision('avg_control_productivity_kg_ha'),
    productivityGainPct: doublePrecision('productivity_gain_pct'),
    observerName: text('observer_name').notNull().default(''),
    cropCuttingData: jsonb('crop_cutting_data').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [
    index('idx_crop_cutting_logs_owner_uid').on(table.ownerUid),
    index('idx_crop_cutting_logs_project_id').on(table.projectId),
  ]
);

// Baseline & Household Data: Land Records Detail
export const landRecords = pgTable(
  'land_records',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    farmerName: text('farmer_name').notNull().default(''),
    familyUniqueId: text('family_unique_id').notNull().default(''),
    uniqueId: text('unique_id').notNull().default(''),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    gender: text('gender').notNull().default(''),
    category: text('category').notNull().default(''),
    ownershipType: text('ownership_type').notNull().default('Self-owned Land'),
    khasraNumber: text('khasra_number').notNull().default(''),
    landType: text('land_type').notNull().default('Irrigated'),
    soilTypes: jsonb('soil_types').$type<string[]>().notNull().default([]),
    totalLandHoldingHa: doublePrecision('total_land_holding_ha').notNull().default(0),
    cultivableAreaHa: doublePrecision('cultivable_area_ha').notNull().default(0),
    netSownAreaHa: doublePrecision('net_sown_area_ha').notNull().default(0),
    kharifSownAreaHa: doublePrecision('kharif_sown_area_ha').notNull().default(0),
    kharifFallowLandHa: doublePrecision('kharif_fallow_land_ha').notNull().default(0),
    rabiSownAreaHa: doublePrecision('rabi_sown_area_ha').notNull().default(0),
    rabiFallowLandHa: doublePrecision('rabi_fallow_land_ha').notNull().default(0),
    zayadSownAreaHa: doublePrecision('zayad_sown_area_ha').notNull().default(0),
    zayadFallowLandHa: doublePrecision('zayad_fallow_land_ha').notNull().default(0),
    irrigationSources: jsonb('irrigation_sources').$type<string[]>().notNull().default([]),
    irrigationSourceAreas: jsonb('irrigation_source_areas').$type<Record<string, number>>().notNull().default({}),
    irrigationStatus: text('irrigation_status').notNull().default('Fully Irrigated'),
    majorKharifCrops: jsonb('major_kharif_crops').$type<string[]>().notNull().default([]),
    majorRabiCrops: jsonb('major_rabi_crops').$type<string[]>().notNull().default([]),
    horticulturePlantationAreaHa: doublePrecision('horticulture_plantation_area_ha').notNull().default(0),
    majorZayadiCrops: jsonb('major_zayadi_crops').$type<string[]>().notNull().default([]),
    microIrrigationSystems: jsonb('micro_irrigation_systems').$type<string[]>().notNull().default([]),
    irrigationMethodAreas: jsonb('irrigation_method_areas').$type<Record<string, number>>().notNull().default({}),
    landSlope: text('land_slope').notNull().default('Flat'),
    forestRevenueLandType: text('forest_revenue_land_type').notNull().default('Private Revenue Land'),
    existingTreesCount: integer('existing_trees_count').notNull().default(0),
    fodderPastureAreaHa: doublePrecision('fodder_pasture_area_ha').notNull().default(0),
    barrenWastelandNonAgriAreaHa: doublePrecision('barren_wasteland_non_agri_area_ha').notNull().default(0),
    bushesScrubLandAreaHa: doublePrecision('bushes_scrub_land_area_ha').notNull().default(0),
    stonyLandAreaHa: doublePrecision('stony_land_area_ha').notNull().default(0),
    cultivableWastelandAreaHa: doublePrecision('cultivable_wasteland_area_ha').notNull().default(0),
    organicFarmingAreaHa: doublePrecision('organic_farming_area_ha').notNull().default(0),
    gpsCoordinates: text('gps_coordinates').notNull().default(''),
  },
  (table) => [
    index('idx_land_records_owner_uid').on(table.ownerUid),
    index('idx_land_records_project_id').on(table.projectId),
    index('idx_land_records_family_unique_id').on(table.familyUniqueId),
  ]
);

// Finance Management: Grants & Fund Receipts
export const financeGrants = pgTable(
  'finance_grants',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    financialYear: text('financial_year').notNull().default(''),
    receiptDate: text('receipt_date').notNull().default(''),
    grantCode: text('grant_code').notNull().default(''),
    donorName: text('donor_name').notNull().default(''),
    grantTitle: text('grant_title').notNull().default(''),
    trancheNo: text('tranche_no').notNull().default(''),
    sanctionedAmount: doublePrecision('sanctioned_amount').notNull().default(0),
    receivedAmount: doublePrecision('received_amount').notNull().default(0),
    paymentMode: text('payment_mode').notNull().default('NEFT / RTGS'),
    referenceNo: text('reference_no').notNull().default(''),
    bankAccount: text('bank_account').notNull().default(''),
    utilizationDeadline: text('utilization_deadline').notNull().default(''),
    status: text('status').notNull().default('Sanctioned'),
    remarks: text('remarks').notNull().default(''),
    ...costAllocationColumns(),
  },
  (table) => [
    index('idx_finance_grants_owner_uid').on(table.ownerUid),
    index('idx_finance_grants_project_id').on(table.projectId),
  ]
);

// Finance Management: Budget Master
export const financeBudgets = pgTable(
  'finance_budgets',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    financialYear: text('financial_year').notNull().default(''),
    budgetCode: text('budget_code').notNull().default(''),
    budgetHead: text('budget_head').notNull().default(''),
    subHead: text('sub_head').notNull().default(''),
    linkedGrantId: text('linked_grant_id').notNull().default(''),
    linkedGrantTitle: text('linked_grant_title').notNull().default(''),
    allocatedAmount: doublePrecision('allocated_amount').notNull().default(0),
    revisedAmount: doublePrecision('revised_amount').notNull().default(0),
    q1Allocation: doublePrecision('q1_allocation').notNull().default(0),
    q2Allocation: doublePrecision('q2_allocation').notNull().default(0),
    q3Allocation: doublePrecision('q3_allocation').notNull().default(0),
    q4Allocation: doublePrecision('q4_allocation').notNull().default(0),
    status: text('status').notNull().default('Approved'),
    remarks: text('remarks').notNull().default(''),
    ...costAllocationColumns(),
  },
  (table) => [
    index('idx_finance_budgets_owner_uid').on(table.ownerUid),
    index('idx_finance_budgets_project_id').on(table.projectId),
  ]
);

// Finance Management: Expense Entry
export const financeExpenses = pgTable(
  'finance_expenses',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    financialYear: text('financial_year').notNull().default(''),
    expenseDate: text('expense_date').notNull().default(''),
    voucherNo: text('voucher_no').notNull().default(''),
    linkedBudgetId: text('linked_budget_id').notNull().default(''),
    budgetHead: text('budget_head').notNull().default(''),
    subHead: text('sub_head').notNull().default(''),
    linkedGrantId: text('linked_grant_id').notNull().default(''),
    linkedGrantTitle: text('linked_grant_title').notNull().default(''),
    activityTheme: text('activity_theme').notNull().default(''),
    payeeType: text('payee_type').notNull().default('other'),
    payeeAccountId: text('payee_account_id').notNull().default(''),
    payeeUniqueId: text('payee_unique_id').notNull().default(''),
    payeeDetails: jsonb('payee_details').$type<Record<string, unknown>>().notNull().default({}),
    vendorPayeeName: text('vendor_payee_name').notNull().default(''),
    paymentMode: text('payment_mode').notNull().default('NEFT / RTGS'),
    referenceNo: text('reference_no').notNull().default(''),
    grossAmount: doublePrecision('gross_amount').notNull().default(0),
    tdsDeduction: doublePrecision('tds_deduction').notNull().default(0),
    netAmount: doublePrecision('net_amount').notNull().default(0),
    billInvoiceNo: text('bill_invoice_no').notNull().default(''),
    approvalStatus: text('approval_status').notNull().default('Pending'),
    description: text('description').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    ...costAllocationColumns(),
  },
  (table) => [
    index('idx_finance_expenses_owner_uid').on(table.ownerUid),
    index('idx_finance_expenses_project_id').on(table.projectId),
    index('idx_finance_expenses_payee_type').on(table.payeeType),
  ]
);

// Finance Management: Budget Head, Sub-Head & Activity Master
export const financeMasters = pgTable(
  'finance_masters',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    itemType: text('item_type').notNull().default('budget_head'),
    code: text('code').notNull().default(''),
    name: text('name').notNull().default(''),
    categoryType: text('category_type').notNull().default('Program Cost'),
    parentHeadId: text('parent_head_id').notNull().default(''),
    parentHeadName: text('parent_head_name').notNull().default(''),
    parentSubHeadId: text('parent_sub_head_id').notNull().default(''),
    parentSubHeadName: text('parent_sub_head_name').notNull().default(''),
    unitOfMeasure: text('unit_of_measure').notNull().default(''),
    status: text('status').notNull().default('Active'),
    remarks: text('remarks').notNull().default(''),
  },
  (table) => [
    index('idx_finance_masters_owner_uid').on(table.ownerUid),
    index('idx_finance_masters_project_id').on(table.projectId),
    index('idx_finance_masters_item_type').on(table.itemType),
  ]
);

// Finance Management: Beneficiary Account (PAN & Bank Details)
export const financeBeneficiaryAccounts = pgTable(
  'finance_beneficiary_accounts',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    beneficiaryId: text('beneficiary_id').notNull().default(''),
    beneficiaryUniqueId: text('beneficiary_unique_id').notNull().default(''),
    beneficiaryName: text('beneficiary_name').notNull().default(''),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    aadhaarNo: text('aadhaar_no').notNull().default(''),
    mobileNo: text('mobile_no').notNull().default(''),
    panNumber: text('pan_number').notNull().default(''),
    panVerificationStatus: jsonb('pan_verification_status')
      .$type<string[]>()
      .notNull()
      .default([]),
    bankName: text('bank_name').notNull().default(''),
    branchName: text('branch_name').notNull().default(''),
    ifscCode: text('ifsc_code').notNull().default(''),
    accountNumber: text('account_number').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    aadhaarAttachment: text('aadhaar_attachment').notNull().default(''),
    panAttachment: text('pan_attachment').notNull().default(''),
    bankPassbookAttachment: text('bank_passbook_attachment').notNull().default(''),
  },
  (table) => [
    index('idx_finance_ben_acc_owner_uid').on(table.ownerUid),
    index('idx_finance_ben_acc_project_id').on(table.projectId),
    index('idx_finance_ben_acc_pan').on(table.panNumber),
  ]
);

// Finance Management: Vendor Accounts (All numbers & identifiers strictly stored as TEXT)
export const financeVendorAccounts = pgTable(
  'finance_vendor_accounts',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    uniqueId: text('unique_id').notNull().default(''),
    vendorType: text('vendor_type').notNull().default('Supplier'),
    constitutionType: text('constitution_type').notNull().default('Proprietorship'),
    contactPersonName: text('contact_person_name').notNull().default(''),
    legalName: text('legal_name').notNull().default(''),
    tradeName: text('trade_name').notNull().default(''),
    vendorState: text('vendor_state').notNull().default(''),
    vendorDistrict: text('vendor_district').notNull().default(''),
    city: text('city').notNull().default(''),
    pinCode: text('pin_code').notNull().default(''),
    fullAddress: text('full_address').notNull().default(''),
    tdsApplicable: text('tds_applicable').notNull().default('No'),
    lowerNilTdsCertNo: text('lower_nil_tds_cert_no').notNull().default(''),
    tdsSectionRate: text('tds_section_rate').notNull().default(''),
    gstRegistrationStatus: text('gst_registration_status').notNull().default('Unregistered'),
    gstinUin: text('gstin_uin').notNull().default(''),
    mobileNo: text('mobile_no').notNull().default(''),
    alternateMobileNo: text('alternate_mobile_no').notNull().default(''),
    emailId: text('email_id').notNull().default(''),
    aadhaarNo: text('aadhaar_no').notNull().default(''),
    panNumber: text('pan_number').notNull().default(''),
    msmeUdyamNo: text('msme_udyam_no').notNull().default(''),
    msmeEnterpriseType: text('msme_enterprise_type').notNull().default('Not Applicable'),
    msmeMajorActivity: text('msme_major_activity').notNull().default('Not Applicable'),
    accountType: text('account_type').notNull().default('Current'),
    accountHolderName: text('account_holder_name').notNull().default(''),
    bankName: text('bank_name').notNull().default(''),
    branchName: text('branch_name').notNull().default(''),
    bankAccountNumber: text('bank_account_number').notNull().default(''),
    ifscCode: text('ifsc_code').notNull().default(''),
    status: text('status').notNull().default('Active'),
    remarks: text('remarks').notNull().default(''),
    bankProofAttachment: text('bank_proof_attachment').notNull().default(''),
  },
  (table) => [
    index('idx_finance_vnd_acc_owner_uid').on(table.ownerUid),
    index('idx_finance_vnd_acc_project_id').on(table.projectId),
    index('idx_finance_vnd_acc_unique_id').on(table.uniqueId),
    index('idx_finance_vnd_acc_pan').on(table.panNumber),
  ]
);

// Finance Management: Work Order Book
export const financeWorkOrders = pgTable(
  'finance_work_orders',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    workOrderNo: text('work_order_no').notNull().default(''),
    workOrderDate: text('work_order_date').notNull().default(''),
    financialYear: text('financial_year').notNull().default(''),
    vendorId: text('vendor_id').notNull().default(''),
    vendorName: text('vendor_name').notNull().default(''),
    vendorGstin: text('vendor_gstin').notNull().default(''),
    vendorPan: text('vendor_pan').notNull().default(''),
    vendorMobile: text('vendor_mobile').notNull().default(''),
    workTitle: text('work_title').notNull().default(''),
    siteReference: text('site_reference').notNull().default(''),
    workStartDate: text('work_start_date').notNull().default(''),
    expectedCompletionDate: text('expected_completion_date').notNull().default(''),
    linkedGodownId: text('linked_godown_id').notNull().default(''),
    linkedGodownName: text('linked_godown_name').notNull().default(''),
    orderStatus: text('order_status').notNull().default('Draft'),
    lineItems: jsonb('line_items').$type<WorkOrderLineItem[]>().notNull().default([]),
    subTotalBaseAmount: doublePrecision('sub_total_base_amount').notNull().default(0),
    totalGstAmount: doublePrecision('total_gst_amount').notNull().default(0),
    grossWorkOrderValue: doublePrecision('gross_work_order_value').notNull().default(0),
    retentionPct: doublePrecision('retention_pct').notNull().default(0),
    retentionAmount: doublePrecision('retention_amount').notNull().default(0),
    tdsPct: doublePrecision('tds_pct').notNull().default(0),
    tdsAmount: doublePrecision('tds_amount').notNull().default(0),
    netPayableCeiling: doublePrecision('net_payable_ceiling').notNull().default(0),
    billedPaidAmount: doublePrecision('billed_paid_amount').notNull().default(0),
    remainingBalance: doublePrecision('remaining_balance').notNull().default(0),
    remarks: text('remarks').notNull().default(''),
    ...costAllocationColumns(),
    ...officeLocationColumns(),
  },
  (table) => [
    index('idx_fin_wo_owner_uid').on(table.ownerUid),
    index('idx_fin_wo_project_id').on(table.projectId),
    index('idx_fin_wo_fy').on(table.financialYear),
    index('idx_fin_wo_vendor_id').on(table.vendorId),
  ]
);

// Finance Management: Purchase Order Book
export const financePurchaseOrders = pgTable(
  'finance_purchase_orders',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    poNumber: text('po_number').notNull().default(''),
    poDate: text('po_date').notNull().default(''),
    financialYear: text('financial_year').notNull().default(''),
    vendorId: text('vendor_id').notNull().default(''),
    vendorName: text('vendor_name').notNull().default(''),
    vendorGstin: text('vendor_gstin').notNull().default(''),
    vendorPan: text('vendor_pan').notNull().default(''),
    vendorMobile: text('vendor_mobile').notNull().default(''),
    deliveryGodownId: text('delivery_godown_id').notNull().default(''),
    deliveryGodownName: text('delivery_godown_name').notNull().default(''),
    godownLocationAddress: text('godown_location_address').notNull().default(''),
    godownInchargeName: text('godown_incharge_name').notNull().default(''),
    godownInchargePhone: text('godown_incharge_phone').notNull().default(''),
    expectedDeliveryDate: text('expected_delivery_date').notNull().default(''),
    poStatus: text('po_status').notNull().default('Draft'),
    lineItems: jsonb('line_items').$type<PurchaseOrderLineItem[]>().notNull().default([]),
    totalTaxableAmount: doublePrecision('total_taxable_amount').notNull().default(0),
    totalGstAmount: doublePrecision('total_gst_amount').notNull().default(0),
    freightLoadingCharges: doublePrecision('freight_loading_charges').notNull().default(0),
    grandTotalPoValue: doublePrecision('grand_total_po_value').notNull().default(0),
    invoicedPaidAmount: doublePrecision('invoiced_paid_amount').notNull().default(0),
    pendingPayableBalance: doublePrecision('pending_payable_balance').notNull().default(0),
    remarks: text('remarks').notNull().default(''),
    ...costAllocationColumns(),
    ...officeLocationColumns(),
  },
  (table) => [
    index('idx_fin_po_owner_uid').on(table.ownerUid),
    index('idx_fin_po_project_id').on(table.projectId),
    index('idx_fin_po_fy').on(table.financialYear),
    index('idx_fin_po_vendor_id').on(table.vendorId),
    index('idx_fin_po_godown_id').on(table.deliveryGodownId),
  ]
);

// Self-Service My Dashboard Configs, Saved Report Templates & Filter Presets
export const dashboardConfigs = pgTable(
  'dashboard_configs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').notNull(),
    scopeType: text('scope_type').notNull().default('user_layout'),
    visibility: text('visibility').notNull().default('private'),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    createdByUid: text('created_by_uid').notNull(),
    createdByEmail: text('created_by_email').notNull(),
    createdByRole: text('created_by_role').notNull().default('field_worker'),
    targetRole: text('target_role').notNull().default('all'),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_dashboard_configs_owner_uid').on(table.ownerUid),
    index('idx_dashboard_configs_owner_scope').on(table.ownerUid, table.scopeType),
    index('idx_dashboard_configs_created_by').on(table.createdByUid),
  ]
);

// Tally-style Cost Category Master
export const costCategories = pgTable(
  'cost_categories',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    code: text('code').notNull().default(''),
    name: text('name').notNull().default(''),
    allocationScope: text('allocation_scope').notNull().default('All Modules'),
    allowRevenueItems: boolean('allow_revenue_items').notNull().default(true),
    allowNonRevenueItems: boolean('allow_non_revenue_items').notNull().default(false),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('Active'),
    remarks: text('remarks').notNull().default(''),
    ...officeLocationColumns(),
  },
  (table) => [
    index('idx_cost_categories_owner_uid').on(table.ownerUid),
    index('idx_cost_categories_org_id').on(table.organizationId),
  ]
);

// Tally-style Cost Centre Master (linked to 1 Cost Category)
export const costCentres = pgTable(
  'cost_centres',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    costCategoryId: text('cost_category_id').notNull().default(''),
    costCategoryName: text('cost_category_name').notNull().default(''),
    code: text('code').notNull().default(''),
    name: text('name').notNull().default(''),
    centreType: text('centre_type').notNull().default('Project'),
    linkedProjectId: text('linked_project_id').notNull().default(''),
    linkedProjectName: text('linked_project_name').notNull().default(''),
    description: text('description').notNull().default(''),
    status: text('status').notNull().default('Active'),
    remarks: text('remarks').notNull().default(''),
    ...officeLocationColumns(),
  },
  (table) => [
    index('idx_cost_centres_owner_uid').on(table.ownerUid),
    index('idx_cost_centres_org_id').on(table.organizationId),
    index('idx_cost_centres_category_id').on(table.costCategoryId),
  ]
);

// Inventory & Assets: 1. Godown & Store Master
export const inventoryGodowns = pgTable(
  'inventory_godowns',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    code: text('code').notNull().default(''),
    name: text('name').notNull().default(''),
    godownType: text('godown_type').notNull().default('Project Office Main Store'),
    locationAddress: text('location_address').notNull().default(''),
    storeInchargeName: text('store_incharge_name').notNull().default(''),
    storeInchargePhone: text('store_incharge_phone').notNull().default(''),
    capacityNote: text('capacity_note').notNull().default(''),
    status: text('status').notNull().default('Active'),
    remarks: text('remarks').notNull().default(''),
    ...officeLocationColumns(),
  },
  (table) => [
    index('idx_inv_godowns_owner_uid').on(table.ownerUid),
    index('idx_inv_godowns_org_id').on(table.organizationId),
    index('idx_inv_godowns_project_id').on(table.projectId),
  ]
);

// Inventory & Assets: 2A. Item & Fixed Asset Catalog Master
export const inventoryItems = pgTable(
  'inventory_items',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    itemCode: text('item_code').notNull().default(''),
    itemName: text('item_name').notNull().default(''),
    itemCategory: text('item_category').notNull().default('Consumable Material'),
    subCategory: text('sub_category').notNull().default(''),
    unit: text('unit').notNull().default('Piece'),
    assetTagSerialNo: text('asset_tag_serial_no').notNull().default(''),
    purchaseValue: doublePrecision('purchase_value').notNull().default(0),
    purchaseDate: text('purchase_date').notNull().default(''),
    assetCondition: text('asset_condition').notNull().default('Working'),
    assignedCustodian: text('assigned_custodian').notNull().default(''),
    currentProjectId: text('current_project_id').notNull().default(''),
    currentProjectName: text('current_project_name').notNull().default(''),
    currentGodownId: text('current_godown_id').notNull().default(''),
    currentGodownName: text('current_godown_name').notNull().default(''),
    reorderLevel: doublePrecision('reorder_level').notNull().default(0),
    status: text('status').notNull().default('Active'),
    description: text('description').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    ...officeLocationColumns(),
  },
  (table) => [
    index('idx_inv_items_owner_uid').on(table.ownerUid),
    index('idx_inv_items_org_id').on(table.organizationId),
    index('idx_inv_items_project_id').on(table.projectId),
    index('idx_inv_items_asset_tag').on(table.assetTagSerialNo),
  ]
);

// Inventory & Assets: 2B. Opening Stock & Purchase Inward Entries
export const inventoryStockEntries = pgTable(
  'inventory_stock_entries',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    entryType: text('entry_type').notNull().default('Purchase / Inward'),
    entryDate: text('entry_date').notNull().default(''),
    voucherInvoiceNo: text('voucher_invoice_no').notNull().default(''),
    godownId: text('godown_id').notNull().default(''),
    godownName: text('godown_name').notNull().default(''),
    itemId: text('item_id').notNull().default(''),
    itemCode: text('item_code').notNull().default(''),
    itemName: text('item_name').notNull().default(''),
    itemCategory: text('item_category').notNull().default('Consumable Material'),
    unit: text('unit').notNull().default('Piece'),
    assetTagSerialNo: text('asset_tag_serial_no').notNull().default(''),
    quantity: doublePrecision('quantity').notNull().default(0),
    unitRate: doublePrecision('unit_rate').notNull().default(0),
    totalValue: doublePrecision('total_value').notNull().default(0),
    vendorId: text('vendor_id').notNull().default(''),
    vendorName: text('vendor_name').notNull().default(''),
    sourceOrderType: text('source_order_type').notNull().default(''),
    sourceOrderId: text('source_order_id').notNull().default(''),
    sourceOrderNo: text('source_order_no').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    ...costAllocationColumns(),
    ...officeLocationColumns(),
  },
  (table) => [
    index('idx_inv_stock_owner_uid').on(table.ownerUid),
    index('idx_inv_stock_godown_item').on(table.godownId, table.itemId),
    index('idx_inv_stock_project_id').on(table.projectId),
  ]
);

// Inventory & Assets: 3. Stock & Asset Transfers / Shifting
export const inventoryTransfers = pgTable(
  'inventory_transfers',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    transferDate: text('transfer_date').notNull().default(''),
    challanRefNo: text('challan_ref_no').notNull().default(''),
    transferType: text('transfer_type').notNull().default('Office to Village / Store'),
    fromProjectId: text('from_project_id').notNull().default(''),
    fromProjectName: text('from_project_name').notNull().default(''),
    fromGodownId: text('from_godown_id').notNull().default(''),
    fromGodownName: text('from_godown_name').notNull().default(''),
    toProjectId: text('to_project_id').notNull().default(''),
    toProjectName: text('to_project_name').notNull().default(''),
    toGodownId: text('to_godown_id').notNull().default(''),
    toGodownName: text('to_godown_name').notNull().default(''),
    toVillage: text('to_village').notNull().default(''),
    itemId: text('item_id').notNull().default(''),
    itemCode: text('item_code').notNull().default(''),
    itemName: text('item_name').notNull().default(''),
    itemCategory: text('item_category').notNull().default('Consumable Material'),
    unit: text('unit').notNull().default('Piece'),
    assetTagSerialNo: text('asset_tag_serial_no').notNull().default(''),
    quantity: doublePrecision('quantity').notNull().default(0),
    newCustodian: text('new_custodian').notNull().default(''),
    assetCondition: text('asset_condition').notNull().default('Working'),
    remarks: text('remarks').notNull().default(''),
    ...costAllocationColumns(),
    ...officeLocationColumns(),
  },
  (table) => [
    index('idx_inv_transfers_owner_uid').on(table.ownerUid),
    index('idx_inv_transfers_from_godown').on(table.fromGodownId, table.itemId),
    index('idx_inv_transfers_to_godown').on(table.toGodownId, table.itemId),
    index('idx_inv_transfers_project_id').on(table.projectId),
  ]
);

// Inventory & Assets: 4. Village, VDC/SHG & Beneficiary Allocations
export const inventoryAllocations = pgTable(
  'inventory_allocations',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull().default(''),
    handoverDate: text('handover_date').notNull().default(''),
    allocationRefNo: text('allocation_ref_no').notNull().default(''),
    godownId: text('godown_id').notNull().default(''),
    godownName: text('godown_name').notNull().default(''),
    itemId: text('item_id').notNull().default(''),
    itemCode: text('item_code').notNull().default(''),
    itemName: text('item_name').notNull().default(''),
    itemCategory: text('item_category').notNull().default('Consumable Material'),
    unit: text('unit').notNull().default('Piece'),
    assetTagSerialNo: text('asset_tag_serial_no').notNull().default(''),
    quantity: doublePrecision('quantity').notNull().default(0),
    recipientType: text('recipient_type').notNull().default('Beneficiary'),
    beneficiaryId: text('beneficiary_id').notNull().default(''),
    beneficiaryUniqueId: text('beneficiary_unique_id').notNull().default(''),
    recipientName: text('recipient_name').notNull().default(''),
    vdcShgName: text('vdc_shg_name').notNull().default(''),
    handoverBy: text('handover_by').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    ...costAllocationColumns(),
    ...officeLocationColumns(),
  },
  (table) => [
    index('idx_inv_alloc_owner_uid').on(table.ownerUid),
    index('idx_inv_alloc_godown_item').on(table.godownId, table.itemId),
    index('idx_inv_alloc_project_id').on(table.projectId),
    index('idx_inv_alloc_beneficiary_id').on(table.beneficiaryId),
  ]
);

// Surveys: Kharif Crop & Area Survey (No Godown, Cost Category, or Inventory)
export const kharifCropSurveys = pgTable(
  'kharif_crop_surveys',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    uniqueId: text('unique_id').notNull().default(''),
    farmerName: text('farmer_name').notNull().default(''),
    gender: text('gender').notNull().default(''),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    category: text('category').notNull().default(''),
    aadhaarNo: text('aadhaar_no').notNull().default(''),
    mobileNo: text('mobile_no').notNull().default(''),
    surveySeason: text('survey_season').notNull().default('Kharif'),
    surveyYear: text('survey_year').notNull().default(''),
    landRecordId: text('land_record_id').notNull().default(''),
    landOwnership: text('land_ownership').notNull().default(''),
    khasraNumber: text('khasra_number').notNull().default(''),
    soilType: text('soil_type').notNull().default(''),
    totalAreaHa: doublePrecision('total_area_ha').notNull().default(0),
    totalAreaSownHa: doublePrecision('total_area_sown_ha').notNull().default(0),
    otherUseTypes: jsonb('other_use_types').$type<string[]>().notNull().default([]),
    otherUseAreaBreakdown: jsonb('other_use_area_breakdown')
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    totalAreaInOtherUseHa: doublePrecision('total_area_in_other_use_ha').notNull().default(0),
    fallowAreaHa: doublePrecision('fallow_area_ha').notNull().default(0),
    numberOfCropsSown: integer('number_of_crops_sown').notNull().default(0),
    cropEntries: jsonb('crop_entries')
      .$type<Array<{ cropName: string; otherCropName?: string; areaHa?: number }>>()
      .notNull()
      .default([]),
    cropNamesSummary: text('crop_names_summary').notNull().default(''),
    totalProductionQuintal: doublePrecision('total_production_quintal').notNull().default(0),
    grossValueOfProduce: doublePrecision('gross_value_of_produce').notNull().default(0),
    costOfCultivation: doublePrecision('cost_of_cultivation').notNull().default(0),
    netIncome: doublePrecision('net_income').notNull().default(0),
  },
  (table) => [
    index('idx_kharif_crop_surveys_owner_uid').on(table.ownerUid),
    index('idx_kharif_crop_surveys_project_id').on(table.projectId),
    index('idx_kharif_crop_surveys_unique_id').on(table.uniqueId),
  ]
);

// Surveys: Rabi Crop & Area Survey
export const rabiCropSurveys = pgTable(
  'rabi_crop_surveys',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    uniqueId: text('unique_id').notNull().default(''),
    farmerName: text('farmer_name').notNull().default(''),
    gender: text('gender').notNull().default(''),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    category: text('category').notNull().default(''),
    aadhaarNo: text('aadhaar_no').notNull().default(''),
    mobileNo: text('mobile_no').notNull().default(''),
    surveySeason: text('survey_season').notNull().default('Rabi'),
    surveyYear: text('survey_year').notNull().default(''),
    landRecordId: text('land_record_id').notNull().default(''),
    landOwnership: text('land_ownership').notNull().default(''),
    khasraNumber: text('khasra_number').notNull().default(''),
    soilType: text('soil_type').notNull().default(''),
    totalAreaHa: doublePrecision('total_area_ha').notNull().default(0),
    totalAreaSownHa: doublePrecision('total_area_sown_ha').notNull().default(0),
    otherUseTypes: jsonb('other_use_types').$type<string[]>().notNull().default([]),
    otherUseAreaBreakdown: jsonb('other_use_area_breakdown')
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    totalAreaInOtherUseHa: doublePrecision('total_area_in_other_use_ha').notNull().default(0),
    fallowAreaHa: doublePrecision('fallow_area_ha').notNull().default(0),
    numberOfCropsSown: integer('number_of_crops_sown').notNull().default(0),
    cropEntries: jsonb('crop_entries')
      .$type<Array<{ cropName: string; otherCropName?: string; areaHa?: number }>>()
      .notNull()
      .default([]),
    cropNamesSummary: text('crop_names_summary').notNull().default(''),
    irrigationSystem: text('irrigation_system').notNull().default(''),
    irrigationSources: jsonb('irrigation_sources').$type<string[]>().notNull().default([]),
    otherIrrigationSourceName: text('other_irrigation_source_name').notNull().default(''),
    irrigatedSprinklerHa: doublePrecision('irrigated_sprinkler_ha').notNull().default(0),
    irrigatedDripHa: doublePrecision('irrigated_drip_ha').notNull().default(0),
    irrigatedRaingunHa: doublePrecision('irrigated_raingun_ha').notNull().default(0),
    irrigatedSurfaceFloodHa: doublePrecision('irrigated_surface_flood_ha').notNull().default(0),
    totalIrrigatedAreaHa: doublePrecision('total_irrigated_area_ha').notNull().default(0),
    sourceDugWellHa: doublePrecision('source_dug_well_ha').notNull().default(0),
    sourceTubewellHa: doublePrecision('source_tubewell_ha').notNull().default(0),
    sourceRiverHa: doublePrecision('source_river_ha').notNull().default(0),
    sourceFarmPondHa: doublePrecision('source_farm_pond_ha').notNull().default(0),
    sourceCheckDamHa: doublePrecision('source_check_dam_ha').notNull().default(0),
    sourceEarthenCheckDamHa: doublePrecision('source_earthen_check_dam_ha').notNull().default(0),
    sourceOtherStructureHa: doublePrecision('source_other_structure_ha').notNull().default(0),
    sourceWiseTotalIrrigatedAreaHa: doublePrecision('source_wise_total_irrigated_area_ha')
      .notNull()
      .default(0),
    irrigationSupportedBy: text('irrigation_supported_by').notNull().default(''),
    totalProductionQuintal: doublePrecision('total_production_quintal').notNull().default(0),
    grossValueOfProduce: doublePrecision('gross_value_of_produce').notNull().default(0),
    costOfCultivation: doublePrecision('cost_of_cultivation').notNull().default(0),
    netIncome: doublePrecision('net_income').notNull().default(0),
  },
  (table) => [
    index('idx_rabi_crop_surveys_owner_uid').on(table.ownerUid),
    index('idx_rabi_crop_surveys_project_id').on(table.projectId),
    index('idx_rabi_crop_surveys_unique_id').on(table.uniqueId),
  ]
);

export const zaidCropSurveys = pgTable(
  'zaid_crop_surveys',
  {
    id: text('id').primaryKey(),
    ...formAuditGeoColumns(),
    village: text('village').notNull(),
    gramPanchayat: text('gram_panchayat').notNull().default(''),
    cluster: text('cluster').notNull().default(''),
    uniqueId: text('unique_id').notNull().default(''),
    farmerName: text('farmer_name').notNull().default(''),
    gender: text('gender').notNull().default(''),
    fatherHusbandName: text('father_husband_name').notNull().default(''),
    category: text('category').notNull().default(''),
    aadhaarNo: text('aadhaar_no').notNull().default(''),
    mobileNo: text('mobile_no').notNull().default(''),
    surveySeason: text('survey_season').notNull().default('Zaid'),
    surveyYear: text('survey_year').notNull().default(''),
    landRecordId: text('land_record_id').notNull().default(''),
    landOwnership: text('land_ownership').notNull().default(''),
    khasraNumber: text('khasra_number').notNull().default(''),
    soilType: text('soil_type').notNull().default(''),
    totalAreaHa: doublePrecision('total_area_ha').notNull().default(0),
    totalAreaSownHa: doublePrecision('total_area_sown_ha').notNull().default(0),
    otherUseTypes: jsonb('other_use_types').$type<string[]>().notNull().default([]),
    otherUseAreaBreakdown: jsonb('other_use_area_breakdown')
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    totalAreaInOtherUseHa: doublePrecision('total_area_in_other_use_ha').notNull().default(0),
    fallowAreaHa: doublePrecision('fallow_area_ha').notNull().default(0),
    numberOfCropsSown: integer('number_of_crops_sown').notNull().default(0),
    cropEntries: jsonb('crop_entries')
      .$type<Array<{ cropName: string; otherCropName?: string; areaHa?: number }>>()
      .notNull()
      .default([]),
    cropNamesSummary: text('crop_names_summary').notNull().default(''),
    irrigationSystem: text('irrigation_system').notNull().default(''),
    irrigationSources: jsonb('irrigation_sources').$type<string[]>().notNull().default([]),
    otherIrrigationSourceName: text('other_irrigation_source_name').notNull().default(''),
    irrigatedSprinklerHa: doublePrecision('irrigated_sprinkler_ha').notNull().default(0),
    irrigatedDripHa: doublePrecision('irrigated_drip_ha').notNull().default(0),
    irrigatedRaingunHa: doublePrecision('irrigated_raingun_ha').notNull().default(0),
    irrigatedSurfaceFloodHa: doublePrecision('irrigated_surface_flood_ha').notNull().default(0),
    totalIrrigatedAreaHa: doublePrecision('total_irrigated_area_ha').notNull().default(0),
    sourceDugWellHa: doublePrecision('source_dug_well_ha').notNull().default(0),
    sourceTubewellHa: doublePrecision('source_tubewell_ha').notNull().default(0),
    sourceRiverHa: doublePrecision('source_river_ha').notNull().default(0),
    sourceFarmPondHa: doublePrecision('source_farm_pond_ha').notNull().default(0),
    sourceCheckDamHa: doublePrecision('source_check_dam_ha').notNull().default(0),
    sourceEarthenCheckDamHa: doublePrecision('source_earthen_check_dam_ha').notNull().default(0),
    sourceOtherStructureHa: doublePrecision('source_other_structure_ha').notNull().default(0),
    sourceWiseTotalIrrigatedAreaHa: doublePrecision('source_wise_total_irrigated_area_ha')
      .notNull()
      .default(0),
    irrigationSupportedBy: text('irrigation_supported_by').notNull().default(''),
    totalProductionQuintal: doublePrecision('total_production_quintal').notNull().default(0),
    grossValueOfProduce: doublePrecision('gross_value_of_produce').notNull().default(0),
    costOfCultivation: doublePrecision('cost_of_cultivation').notNull().default(0),
    netIncome: doublePrecision('net_income').notNull().default(0),
  },
  (table) => [
    index('idx_zaid_crop_surveys_owner_uid').on(table.ownerUid),
    index('idx_zaid_crop_surveys_project_id').on(table.projectId),
    index('idx_zaid_crop_surveys_unique_id').on(table.uniqueId),
  ]
);

export const portalLoginHistory = pgTable(
  'portal_login_history',
  {
    id: text('id').primaryKey(),
    userUid: text('user_uid'),
    email: text('email').notNull(),
    displayName: text('display_name').notNull().default(''),
    role: text('role').notNull().default(''),
    ownerUid: text('owner_uid'),
    organizationId: text('organization_id'),
    organizationName: text('organization_name').notNull().default(''),
    status: text('status').notNull().default('Success'),
    authMethod: text('auth_method').notNull().default('password'),
    failureReason: text('failure_reason').notNull().default(''),
    ipAddress: text('ip_address').notNull().default(''),
    userAgent: text('user_agent').notNull().default(''),
    deviceSummary: text('device_summary').notNull().default(''),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_portal_login_history_created_at').on(table.createdAt),
    index('idx_portal_login_history_email').on(table.email),
    index('idx_portal_login_history_org_id').on(table.organizationId),
    index('idx_portal_login_history_status').on(table.status),
  ]
);

// Owner-Only Dynamic UI & Form Control Configuration (single PostgreSQL configuration table)
export const platformUiConfig = pgTable('platform_ui_config', {
  id: text('id').primaryKey().default('default'),
  version: integer('version').notNull().default(1),
  colorsConfig: jsonb('colors_config')
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  layoutTypographyConfig: jsonb('layout_typography_config')
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  formVisibilityConfig: jsonb('form_visibility_config')
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  fieldValidationConfig: jsonb('field_validation_config')
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  updatedByUid: text('updated_by_uid').notNull().default(''),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const schemaVersion = pgTable('schema_version', {
  id: text('id').primaryKey().notNull(),
  schemaVersion: integer('schema_version').notNull().default(1),
  appVersion: text('app_version').notNull().default('1.0.0'),
  buildId: text('build_id').notNull().default(''),
  lastChangeKind: text('last_change_kind').notNull().default('init'),
  lastChangeSummary: text('last_change_summary').notNull().default(''),
  changedTopics: jsonb('changed_topics').$type<string[]>().notNull().default([]),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export type SqlUserRow = typeof users.$inferSelect;
export type SqlRoleInvitationRow = typeof roleInvitations.$inferSelect;
export type SqlOrganizationRow = typeof organizations.$inferSelect;
export type SqlOrganizationOfficeRow = typeof organizationOffices.$inferSelect;
export type SqlPortalProjectRow = typeof portalProjects.$inferSelect;
export type SqlPortalProjectLocationRow = typeof portalProjectLocations.$inferSelect;
export type SqlPortalProjectTeamMemberRow = typeof portalProjectTeamMembers.$inferSelect;
export type SqlLocationDirectoryRow = typeof locationDirectory.$inferSelect;
export type SqlOrgOfficeLocationDirectoryRow = typeof orgOfficeLocationDirectory.$inferSelect;
export type SqlDropdownOptionRow = typeof dropdownOptions.$inferSelect;
export type SqlPortalCustomFormRow = typeof portalCustomForms.$inferSelect;
export type SqlPortalCustomFormSubmissionRow = typeof portalCustomFormSubmissions.$inferSelect;
export type SqlPortalAuditLogRow = typeof portalAuditLogs.$inferSelect;
export type SqlPortalLoginHistoryRow = typeof portalLoginHistory.$inferSelect;
export type SqlBeneficiaryRow = typeof beneficiaries.$inferSelect;
export type SqlBeneficiaryDocumentRow = typeof beneficiaryDocuments.$inferSelect;
export type SqlDashboardConfigRow = typeof dashboardConfigs.$inferSelect;
export type SqlPlatformUiConfigRow = typeof platformUiConfig.$inferSelect;
export type SqlRainfallStationSetupRow = typeof rainfallStationSetups.$inferSelect;
export type SqlSchemaVersionRow = typeof schemaVersion.$inferSelect;

