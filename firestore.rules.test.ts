/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Security Rules Verification Spec for the "Dirty Dozen" payloads.
 * Run against Firebase Emulator Suite with @firebase/rules-unit-testing if available.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  path: string;
  actor: {
    uid: string;
    email: string;
    email_verified: boolean;
    role?: 'admin' | 'state_incharge' | 'project_manager' | 'field_worker';
  };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Role Escalation on Registration',
    operation: 'create',
    path: 'users/attacker_uid',
    actor: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: { uid: 'attacker_uid', email: 'attacker@example.com', role: 'admin', isActive: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-Role Escalation on Update',
    operation: 'update',
    path: 'users/fw_uid',
    actor: { uid: 'fw_uid', email: 'fw@example.com', email_verified: true, role: 'field_worker' },
    payload: { role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Beneficiary',
    operation: 'create',
    path: 'beneficiaries/ben_shadow_1',
    actor: { uid: 'fw_uid', email: 'fw@example.com', email_verified: true, role: 'field_worker' },
    payload: { uniqueId: 'U1', name: 'Test', village: 'Sukhram', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Email Admin Spoof',
    operation: 'create',
    path: 'users/spoof_uid',
    actor: { uid: 'spoof_uid', email: 'vd6928@gmail.com', email_verified: false },
    payload: { uid: 'spoof_uid', email: 'vd6928@gmail.com', role: 'admin', isActive: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Activity Create',
    operation: 'create',
    path: 'cra_activities/act_spoof_1',
    actor: { uid: 'fw_uid', email: 'fw@example.com', email_verified: true, role: 'field_worker' },
    payload: { village: 'Sukhram', nameOfFarmer: 'A', activityName: 'B', createdByUid: 'other_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Field Worker Cross-User Record Edit',
    operation: 'update',
    path: 'beneficiaries/ben_owned_by_other',
    actor: { uid: 'fw_uid', email: 'fw@example.com', email_verified: true, role: 'field_worker' },
    payload: { name: 'Tampered' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Field Worker Delete Attempt',
    operation: 'delete',
    path: 'water_budgets/wb_1',
    actor: { uid: 'fw_uid', email: 'fw@example.com', email_verified: true, role: 'field_worker' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned Project Location Create',
    operation: 'create',
    path: 'projects/nonexistent_project/locations/loc_1',
    actor: { uid: 'pm_uid', email: 'pm@example.com', email_verified: true, role: 'project_manager' },
    payload: { projectId: 'nonexistent_project', tehsil: 'T', block: 'B', cluster: 'C', village: 'V' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Closed Temporary Form Submission',
    operation: 'create',
    path: 'custom_forms/closed_form_1/submissions/sub_1',
    actor: { uid: 'fw_uid', email: 'fw@example.com', email_verified: true, role: 'field_worker' },
    payload: { formId: 'closed_form_1', village: 'Sukhram', responses: {} },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Path ID Poisoning',
    operation: 'create',
    path: 'beneficiaries/invalid$id*with!chars',
    actor: { uid: 'fw_uid', email: 'fw@example.com', email_verified: true, role: 'field_worker' },
    payload: { uniqueId: 'U2', name: 'Test', village: 'Sukhram' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Backdated Audit Timestamp Forgery',
    operation: 'create',
    path: 'audit_logs/log_fake_time',
    actor: { uid: 'fw_uid', email: 'fw@example.com', email_verified: true, role: 'field_worker' },
    payload: { actorUid: 'fw_uid', action: 'FAKE', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Audit Log Deletion Attempt',
    operation: 'delete',
    path: 'audit_logs/log_1',
    actor: { uid: 'admin_uid', email: 'vd6928@gmail.com', email_verified: true, role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Organization-Wide Temporary Form Create Without Project',
    operation: 'create',
    path: 'custom_forms/org_wide_form_1',
    actor: { uid: 'pm_uid', email: 'pm@example.com', email_verified: true, role: 'project_manager' },
    payload: {
      projectId: null,
      title: 'Org Wide Form',
      description: 'Should be rejected',
      fields: [{ id: 'f1', label: 'Name', type: 'text', required: true }],
      isActive: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Archived Temporary Form Active State Bypass',
    operation: 'update',
    path: 'custom_forms/project_form_1',
    actor: { uid: 'pm_uid', email: 'pm@example.com', email_verified: true, role: 'project_manager' },
    payload: { isArchived: true, isActive: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Beneficiary Invalid Non-12-Digit Aadhaar',
    operation: 'create',
    path: 'beneficiaries/ben_bad_aadhaar_1',
    actor: { uid: 'fw_uid', email: 'fw@example.com', email_verified: true, role: 'field_worker' },
    payload: {
      uniqueId: 'MP-MAN-BIC-SUK-0001',
      name: 'Test Farmer',
      fatherHusbandName: 'Test Father',
      gender: 'Male',
      village: 'Sukhram',
      cluster: 'Cluster-A',
      gramPanchayat: 'Sukhram GP',
      aadhaarNo: '12345',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Beneficiary Oversized Category Field',
    operation: 'update',
    path: 'beneficiaries/ben_oversized_cat_1',
    actor: { uid: 'pm_uid', email: 'pm@example.com', email_verified: true, role: 'project_manager' },
    payload: {
      category: 'C'.repeat(121),
    },
    expected: 'PERMISSION_DENIED',
  },
];
