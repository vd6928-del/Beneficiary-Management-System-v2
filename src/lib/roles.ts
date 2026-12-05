/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DEFAULT_FORM_CATEGORY_MAP,
  FORM_CATEGORIES,
  type FormCategoryId,
} from '../data/formCategories';

export type SecurityRole =
  | 'admin'
  | 'state_incharge'
  | 'project_manager'
  | 'field_worker';

export type AccessMode = 'edit' | 'view_only';

export const SECURITY_ROLES: SecurityRole[] = [
  'admin',
  'state_incharge',
  'project_manager',
  'field_worker',
];

export interface AssignableFormOption {
  key: string;
  label: string;
  shortLabel: string;
  categoryId: FormCategoryId | null;
}

export const ASSIGNABLE_FORMS: readonly AssignableFormOption[] = [
  { key: 'directory', label: 'Farmer Catalog (Master Directory)', shortLabel: 'Farmer Catalog', categoryId: 'master_governance' },
  { key: 'locationDirectory', label: 'Location Directory', shortLabel: 'Location Directory', categoryId: 'master_governance' },
  { key: 'cra', label: 'Form 1: CRA Activities', shortLabel: 'Form 1: CRA', categoryId: 'sustainable_agriculture' },
  { key: 'trainings', label: 'Form 2: Trainings & Meetings', shortLabel: 'Form 2: Trainings', categoryId: 'trainings_capacity_building' },
  { key: 'nutrition', label: 'Form 3: Health & Nutrition', shortLabel: 'Form 3: Nutrition', categoryId: 'healthcare_nutrition' },
  { key: 'convergence', label: 'Form 4: Convergence', shortLabel: 'Form 4: Convergence', categoryId: 'convergence_govt_schemes' },
  { key: 'sprinkler', label: 'Form 5: Sprinklers', shortLabel: 'Form 5: Sprinklers', categoryId: 'sustainable_agriculture' },
  { key: 'ffs', label: 'Form 6: FFS Training', shortLabel: 'Form 6: FFS', categoryId: 'trainings_capacity_building' },
  { key: 'vdc', label: 'Form 7: VDC Meetings', shortLabel: 'Form 7: VDC', categoryId: 'social_development' },
  { key: 'cropDemo', label: 'Form 8: Crop Demo Sheet', shortLabel: 'Form 8: Crop Demo', categoryId: 'sustainable_agriculture' },
  { key: 'waterBudget', label: 'Form 9: Water Budget', shortLabel: 'Form 9: Water Budget', categoryId: 'watershed_development' },
  { key: 'netPlan', label: 'Form 10: भूमि नियोजन पत्रिका (Net Plan)', shortLabel: 'Form 10: Net Plan', categoryId: 'watershed_development' },
  { key: 'rainfall', label: 'Form 11: Daily Rainfall Log', shortLabel: 'Form 11: Rainfall', categoryId: 'watershed_development' },
  { key: 'dugwell', label: 'Form 12: Dugwell Water Level', shortLabel: 'Form 12: Dugwell', categoryId: 'watershed_development' },
  { key: 'cropCutting', label: 'Form 13: Crop Cutting Data', shortLabel: 'Form 13: Crop Cutting', categoryId: 'sustainable_agriculture' },
  { key: 'tempForms', label: 'Temporary Data Collection Forms', shortLabel: 'Temporary Forms', categoryId: null },
] as const;

export const MODULE_TO_FORM_KEY: Record<string, string> = {
  beneficiaries: 'directory',
  activities: 'cra',
  trainings: 'trainings',
  nutritionLogs: 'nutrition',
  convergences: 'convergence',
  sprinklers: 'sprinkler',
  ffsLogs: 'ffs',
  vdcMeetings: 'vdc',
  cropDemoRecords: 'cropDemo',
  waterBudgets: 'waterBudget',
  netPlans: 'netPlan',
  rainfallLogs: 'rainfall',
  dugwellLogs: 'dugwell',
  cropCuttingLogs: 'cropCutting',
};

export interface RoleMetadata {
  role: SecurityRole;
  level: 1 | 2 | 3 | 4;
  label: string;
  shortLabel: string;
  badgeColor: string;
  description: string;
  scopeSummary: string;
  permissions: RolePermissions;
}

export interface RolePermissions {
  canViewAllVillages: boolean;
  canCreateRecords: boolean;
  canEditAnyRecord: boolean;
  canEditOwnRecords: boolean;
  canDeleteRecords: boolean;
  canExportData: boolean;
  canBackupDatabase: boolean;
  canManageUsers: boolean;
  canManageFieldWorkers: boolean;
  canViewUsers: boolean;
  canViewAuditLogs: boolean;
  canSeedOrReset: boolean;
  canManageOrganizations: boolean;
  canManageProjects: boolean;
  canDesignTempForms: boolean;
}

export const ROLE_HIERARCHY: Record<SecurityRole, RoleMetadata> = {
  admin: {
    role: 'admin',
    level: 4,
    label: 'Admin',
    shortLabel: 'L4 · Admin',
    badgeColor: 'bg-rose-100 text-rose-800 border-rose-200',
    description:
      'Full system administrator with complete control to create multiple organizations, create and assign multiple projects to Project Managers, create team members with custom roles, forms, themes, and edit/view-only permissions, backups, and audit logs.',
    scopeSummary: 'All Organizations, Multi-Project Control & Security Admin',
    permissions: {
      canViewAllVillages: true,
      canCreateRecords: true,
      canEditAnyRecord: true,
      canEditOwnRecords: true,
      canDeleteRecords: true,
      canExportData: true,
      canBackupDatabase: true,
      canManageUsers: true,
      canManageFieldWorkers: true,
      canViewUsers: true,
      canViewAuditLogs: true,
      canSeedOrReset: true,
      canManageOrganizations: true,
      canManageProjects: true,
      canDesignTempForms: true,
    },
  },
  state_incharge: {
    role: 'state_incharge',
    level: 3,
    label: 'State Incharge',
    shortLabel: 'L3 · State Incharge',
    badgeColor: 'bg-purple-100 text-purple-800 border-purple-200',
    description:
      'State-level supervisory authority able to create team members, assign State Incharge / Project Manager / Field Worker roles with form, theme, and edit or view-only access, manage state projects & locations, export reports, and view audit logs.',
    scopeSummary: 'State-Wide Projects, Team Creation & Role Assignment',
    permissions: {
      canViewAllVillages: true,
      canCreateRecords: true,
      canEditAnyRecord: true,
      canEditOwnRecords: true,
      canDeleteRecords: true,
      canExportData: true,
      canBackupDatabase: true,
      canManageUsers: false,
      canManageFieldWorkers: true,
      canViewUsers: true,
      canViewAuditLogs: true,
      canSeedOrReset: false,
      canManageOrganizations: false,
      canManageProjects: true,
      canDesignTempForms: false,
    },
  },
  project_manager: {
    role: 'project_manager',
    level: 2,
    label: 'Project Manager',
    shortLabel: 'L2 · Project Manager',
    badgeColor: 'bg-blue-100 text-blue-800 border-blue-200',
    description:
      'Project manager able to manage one or more assigned projects separately, create team members and Field Workers with form, theme, village, and edit or view-only access, design project temporary forms, and export CSV reports.',
    scopeSummary: 'Assigned Projects · Team Creation (Forms, Themes, Edit/View-Only)',
    permissions: {
      canViewAllVillages: true,
      canCreateRecords: true,
      canEditAnyRecord: true,
      canEditOwnRecords: true,
      canDeleteRecords: true,
      canExportData: true,
      canBackupDatabase: false,
      canManageUsers: false,
      canManageFieldWorkers: true,
      canViewUsers: true,
      canViewAuditLogs: false,
      canSeedOrReset: false,
      canManageOrganizations: false,
      canManageProjects: true,
      canDesignTempForms: true,
    },
  },
  field_worker: {
    role: 'field_worker',
    level: 1,
    label: 'Field Worker',
    shortLabel: 'L1 · Field Worker',
    badgeColor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    description:
      'Ground-level enumerator who can view records across all villages of their assigned project(s), and can create or edit forms only for their own assigned village(s), forms, and themes (unless set to View Only).',
    scopeSummary: 'View All Project Villages · Edit Own Assigned Village(s) & Forms',
    permissions: {
      canViewAllVillages: false,
      canCreateRecords: true,
      canEditAnyRecord: false,
      canEditOwnRecords: true,
      canDeleteRecords: false,
      canExportData: false,
      canBackupDatabase: false,
      canManageUsers: false,
      canManageFieldWorkers: false,
      canViewUsers: false,
      canViewAuditLogs: false,
      canSeedOrReset: false,
      canManageOrganizations: false,
      canManageProjects: false,
      canDesignTempForms: false,
    },
  },
};

export function isValidSecurityRole(value: unknown): value is SecurityRole {
  return (
    typeof value === 'string' &&
    SECURITY_ROLES.includes(value as SecurityRole)
  );
}

export function isValidAccessMode(value: unknown): value is AccessMode {
  return value === 'edit' || value === 'view_only';
}

export function getRoleMetadata(role: SecurityRole): RoleMetadata {
  return ROLE_HIERARCHY[role] || ROLE_HIERARCHY.field_worker;
}

/**
 * Returns the security roles an actor is authorized to create/assign.
 * - Admin: all 4 roles
 * - State Incharge: State Incharge, Project Manager, Field Worker
 * - Project Manager: Field Worker
 */
export function getAssignableRoles(actorRole: SecurityRole): SecurityRole[] {
  if (actorRole === 'admin') {
    return ['admin', 'state_incharge', 'project_manager', 'field_worker'];
  }
  if (actorRole === 'state_incharge') {
    return ['state_incharge', 'project_manager', 'field_worker'];
  }
  if (actorRole === 'project_manager') {
    return ['field_worker'];
  }
  return [];
}

export function canManageTargetRole(
  actorRole: SecurityRole,
  targetRole: SecurityRole
): boolean {
  return getAssignableRoles(actorRole).includes(targetRole);
}

export function getEffectivePermissions(
  profile:
    | {
        role: SecurityRole;
        accessMode?: AccessMode | null;
      }
    | null
    | undefined
): RolePermissions {
  const base = getRoleMetadata(profile?.role || 'field_worker').permissions;
  if (!profile) return base;
  if (profile.role !== 'admin' && profile.accessMode === 'view_only') {
    return {
      ...base,
      canCreateRecords: false,
      canEditAnyRecord: false,
      canEditOwnRecords: false,
      canDeleteRecords: false,
      canDesignTempForms: false,
      canSeedOrReset: false,
      canManageOrganizations: false,
    };
  }
  return base;
}

export function isViewOnlyProfile(
  profile:
    | {
        role: SecurityRole;
        accessMode?: AccessMode | null;
      }
    | null
    | undefined
): boolean {
  return Boolean(profile && profile.role !== 'admin' && profile.accessMode === 'view_only');
}

export function canAccessThemeCategory(
  profile:
    | {
        role: SecurityRole;
        assignedThemes?: string[] | null;
      }
    | null
    | undefined,
  categoryId: string,
  categoryLabel?: string
): boolean {
  if (!profile || profile.role === 'admin') return true;
  const assigned = Array.isArray(profile.assignedThemes)
    ? profile.assignedThemes.map((t) => t.trim().toLowerCase()).filter(Boolean)
    : [];
  if (assigned.length === 0) return true;
  const idLower = categoryId.trim().toLowerCase();
  const labelLower = (categoryLabel || '').trim().toLowerCase();
  return assigned.includes(idLower) || (Boolean(labelLower) && assigned.includes(labelLower));
}

export function canAccessForm(
  profile:
    | {
        role: SecurityRole;
        assignedForms?: string[] | null;
        assignedThemes?: string[] | null;
      }
    | null
    | undefined,
  formKey: string,
  customCategoryOverrides?: Record<string, FormCategoryId>
): boolean {
  if (!profile || profile.role === 'admin') return true;
  const assignedForms = Array.isArray(profile.assignedForms)
    ? profile.assignedForms.map((f) => f.trim()).filter(Boolean)
    : [];
  const assignedThemes = Array.isArray(profile.assignedThemes)
    ? profile.assignedThemes.map((t) => t.trim().toLowerCase()).filter(Boolean)
    : [];

  if (assignedForms.length === 0 && assignedThemes.length === 0) {
    return true;
  }

  // When specific forms are explicitly assigned, check explicit form list
  if (assignedForms.length > 0) {
    return assignedForms.includes(formKey);
  }

  // Otherwise, scope forms by assigned thematic categories
  if (formKey === 'tempForms') return true;
  const catId = customCategoryOverrides?.[formKey] || DEFAULT_FORM_CATEGORY_MAP[formKey];
  if (!catId) return true;
  const catDef = FORM_CATEGORIES.find((c) => c.id === catId);
  return canAccessThemeCategory(profile, catId, catDef?.label);
}

export function isVillageInList(
  assignedVillages: string[] | undefined | null,
  village: string | undefined | null
): boolean {
  if (!assignedVillages || assignedVillages.length === 0) return false;
  const target = String(village || '').trim().toLowerCase();
  if (!target) return false;
  return assignedVillages.some((v) => String(v || '').trim().toLowerCase() === target);
}

export function canAccessProject(
  role: SecurityRole,
  assignedProjectIds: string[] | undefined | null,
  projectId?: string | null
): boolean {
  if (role === 'admin') return true;
  if (!assignedProjectIds || assignedProjectIds.length === 0) return true;
  if (!projectId) return false;
  return assignedProjectIds.includes(projectId);
}

/**
 * Checks whether the role is authorized to create or edit records in the given village.
 * Admin, State Incharge, and Project Manager can operate across all villages in their org/project scope.
 * Field Workers can write/edit ONLY in their own assigned village(s) (or any if none explicitly restricted).
 */
export function canAccessVillage(
  role: SecurityRole,
  assignedVillages: string[],
  village: string
): boolean {
  const perms = getRoleMetadata(role).permissions;
  if (perms.canViewAllVillages) return true;
  if (!assignedVillages || assignedVillages.length === 0) return true;
  return isVillageInList(assignedVillages, village);
}

export function canModifyRecord(
  role: SecurityRole,
  userUid: string,
  assignedVillages: string[],
  recordVillage: string,
  recordCreatedByUid?: string | null,
  assignedProjectIds?: string[] | null,
  recordProjectId?: string | null,
  accessMode?: AccessMode | null
): boolean {
  if (role !== 'admin' && accessMode === 'view_only') {
    return false;
  }
  if (!canAccessProject(role, assignedProjectIds, recordProjectId)) {
    return false;
  }
  const perms = getRoleMetadata(role).permissions;
  if (perms.canEditAnyRecord) {
    return true;
  }
  // Field Worker: can edit forms in their own assigned village(s);
  // if no villages are explicitly assigned (legacy fallback), allow editing own created records only.
  if (role === 'field_worker') {
    if (assignedVillages && assignedVillages.length > 0) {
      return isVillageInList(assignedVillages, recordVillage);
    }
    return Boolean(recordCreatedByUid && recordCreatedByUid === userUid);
  }
  if (perms.canEditOwnRecords && recordCreatedByUid && recordCreatedByUid === userUid) {
    return canAccessVillage(role, assignedVillages, recordVillage);
  }
  return false;
}

export function canEditRecordForProfile(
  profile: {
    role: SecurityRole;
    uid: string;
    assignedVillages: string[];
    assignedProjectIds?: string[];
    accessMode?: AccessMode | null;
    assignedForms?: string[] | null;
    assignedThemes?: string[] | null;
  } | null | undefined,
  record: {
    village?: string | null;
    createdByUid?: string | null;
    projectId?: string | null;
  } | null | undefined,
  formKey?: string
): boolean {
  if (!profile || !record) return false;
  if (isViewOnlyProfile(profile)) return false;
  if (formKey && !canAccessForm(profile, formKey)) return false;
  return canModifyRecord(
    profile.role,
    profile.uid,
    profile.assignedVillages || [],
    String(record.village || ''),
    record.createdByUid,
    profile.assignedProjectIds,
    record.projectId,
    profile.accessMode
  );
}
