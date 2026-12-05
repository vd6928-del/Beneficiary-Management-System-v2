/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type SecurityRole =
  | 'admin'
  | 'state_incharge'
  | 'project_manager'
  | 'field_worker';

export const SECURITY_ROLES: SecurityRole[] = [
  'admin',
  'state_incharge',
  'project_manager',
  'field_worker',
];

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
      'Full system administrator with complete control to create multiple organizations, create and assign multiple projects to Project Managers, manage all users, temporary forms, backups, and audit logs.',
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
      'State-level supervisory authority with state-wide project, team, and location management, reporting exports, and audit log monitoring.',
    scopeSummary: 'State-Wide Projects, Locations & Monitoring',
    permissions: {
      canViewAllVillages: true,
      canCreateRecords: true,
      canEditAnyRecord: true,
      canEditOwnRecords: true,
      canDeleteRecords: true,
      canExportData: true,
      canBackupDatabase: true,
      canManageUsers: false,
      canManageFieldWorkers: false,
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
      'Project manager able to manage one or more assigned projects separately, manage Tehsil/Block/Cluster/Village hierarchies, create team members and Field Workers with multi-village assignments, design project temporary forms, and export CSV reports.',
    scopeSummary: 'Assigned Projects (Multi-Project) · Team & Field Workers · Temp Forms',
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
      'Ground-level enumerator who can view records across all villages of their assigned project(s), and can create or edit forms only for their own assigned village(s).',
    scopeSummary: 'View All Project Villages · Edit Own Assigned Village(s) Only',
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

export function getRoleMetadata(role: SecurityRole): RoleMetadata {
  return ROLE_HIERARCHY[role] || ROLE_HIERARCHY.field_worker;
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
  recordProjectId?: string | null
): boolean {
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
  } | null | undefined,
  record: {
    village?: string | null;
    createdByUid?: string | null;
    projectId?: string | null;
  } | null | undefined
): boolean {
  if (!profile || !record) return false;
  return canModifyRecord(
    profile.role,
    profile.uid,
    profile.assignedVillages || [],
    String(record.village || ''),
    record.createdByUid,
    profile.assignedProjectIds,
    record.projectId
  );
}
