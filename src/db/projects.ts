/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_ENDPOINTS } from '../config/api';
import {
  apiRequestJson,
  notifyPortalTopic,
  subscribePortalTopic,
  type Unsubscribe,
} from '../services/apiClient';
import { sanitizeDocId } from './index';
import type { AccessMode, ScopedRoleAssignment, SecurityRole, TeamWorkAssignmentRow } from '../lib/roles';
import type {
  ProjectLocation,
  ProjectRecord,
  ProjectTeamMember,
} from '../types';

function normalizeOrgFilterList(
  organizationIds?: string | string[] | null
): string[] | null {
  if (!organizationIds) return null;
  const list = (Array.isArray(organizationIds) ? organizationIds : [organizationIds])
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    .map((id) => id.trim());
  const deduped = Array.from(new Set(list)).slice(0, 30);
  return deduped.length > 0 ? deduped : null;
}

export async function listProjectsBundle(
  includeTeam: boolean,
  organizationId?: string | string[] | null,
  assignedProjectIds?: string[] | null,
  ownerAdminUid?: string | null
): Promise<{
  projects: ProjectRecord[];
  locations: ProjectLocation[];
  teamMembers: ProjectTeamMember[];
}> {
  const cleanOrgIds = normalizeOrgFilterList(organizationId);
  const cleanTenantUid =
    ownerAdminUid && ownerAdminUid.trim() ? sanitizeDocId(ownerAdminUid) : null;
  const cleanProjectIds =
    Array.isArray(assignedProjectIds) && assignedProjectIds.length > 0
      ? assignedProjectIds.filter(Boolean).slice(0, 30)
      : null;

  if (!cleanOrgIds && !cleanTenantUid) {
    return { projects: [], locations: [], teamMembers: [] };
  }

  const query = new URLSearchParams();
  query.set('includeTeam', includeTeam ? 'true' : 'false');
  if (cleanOrgIds) query.set('organizationIds', cleanOrgIds.join(','));
  if (cleanProjectIds) query.set('projectIds', cleanProjectIds.join(','));

  return apiRequestJson<{
    projects: ProjectRecord[];
    locations: ProjectLocation[];
    teamMembers: ProjectTeamMember[];
  }>(
    `${API_ENDPOINTS.projectsBundle}?${query.toString()}`,
    { method: 'GET' },
    { errorFallback: 'Failed to load projects bundle.' }
  );
}

export function subscribeProjects(
  onData: (projects: ProjectRecord[]) => void,
  onError?: (error: unknown) => void,
  organizationId?: string | string[] | null,
  assignedProjectIds?: string[] | null,
  ownerAdminUid?: string | null
): Unsubscribe {
  const cleanOrgIds = normalizeOrgFilterList(organizationId);
  const cleanTenantUid =
    ownerAdminUid && ownerAdminUid.trim() ? sanitizeDocId(ownerAdminUid) : null;

  if (!cleanOrgIds && !cleanTenantUid) {
    onData([]);
    return () => {};
  }

  let settled = false;
  const refresh = async () => {
    try {
      const bundle = await listProjectsBundle(
        false,
        organizationId,
        assignedProjectIds,
        ownerAdminUid
      );
      if (!settled) onData(bundle.projects || []);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('projects', () => {
    void refresh();
  });
  const timer = setInterval(() => {
    void refresh();
  }, 30000);

  return () => {
    settled = true;
    unsubTopic();
    clearInterval(timer);
  };
}

export function subscribeProjectLocations(
  projectId: string,
  onData: (locations: ProjectLocation[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  if (!projectId) {
    onData([]);
    return () => {};
  }

  let settled = false;
  const refresh = async () => {
    try {
      const res = await apiRequestJson<{ locations: ProjectLocation[] }>(
        API_ENDPOINTS.projectLocations(projectId),
        { method: 'GET' },
        { errorFallback: 'Failed to load project locations.' }
      );
      if (!settled) onData(Array.isArray(res.locations) ? res.locations : []);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('project_locations', () => {
    void refresh();
  });
  const timer = setInterval(() => {
    void refresh();
  }, 30000);

  return () => {
    settled = true;
    unsubTopic();
    clearInterval(timer);
  };
}

export function subscribeProjectTeam(
  projectId: string,
  onData: (team: ProjectTeamMember[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  if (!projectId) {
    onData([]);
    return () => {};
  }

  let settled = false;
  const refresh = async () => {
    try {
      const res = await apiRequestJson<{ teamMembers: ProjectTeamMember[] }>(
        API_ENDPOINTS.projectTeam(projectId),
        { method: 'GET' },
        { errorFallback: 'Failed to load project team.' }
      );
      if (!settled) onData(Array.isArray(res.teamMembers) ? res.teamMembers : []);
    } catch (err) {
      if (!settled) onError?.(err);
    }
  };

  void refresh();
  const unsubTopic = subscribePortalTopic('project_team', () => {
    void refresh();
  });
  const timer = setInterval(() => {
    void refresh();
  }, 30000);

  return () => {
    settled = true;
    unsubTopic();
    clearInterval(timer);
  };
}

export async function createProjectRecord(params: {
  ownerAdminUid?: string;
  organizationId?: string;
  organizationName?: string;
  name: string;
  code: string;
  stateName: string;
  districtName: string;
  tehsil?: string;
  blockName?: string;
  clusterName?: string;
  villageName?: string;
  description: string;
  status: 'Active' | 'Completed' | 'On Hold';
  createdByUid: string;
  createdByEmail: string;
}): Promise<ProjectRecord> {
  const res = await apiRequestJson<{ project: ProjectRecord }>(
    API_ENDPOINTS.projects,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to create project.' }
  );
  notifyPortalTopic('projects');
  return res.project;
}

export async function updateProjectRecord(
  id: string,
  updates: {
    organizationId?: string;
    organizationName?: string;
    name?: string;
    code?: string;
    stateName?: string;
    districtName?: string;
    tehsil?: string;
    blockName?: string;
    clusterName?: string;
    description?: string;
    status?: 'Active' | 'Completed' | 'On Hold';
  }
): Promise<ProjectRecord | null> {
  const res = await apiRequestJson<{ project: ProjectRecord | null }>(
    API_ENDPOINTS.projectById(id),
    {
      method: 'PUT',
      body: JSON.stringify(updates),
    },
    { jsonBody: true, errorFallback: 'Failed to update project.' }
  );
  notifyPortalTopic('projects');
  return res.project ?? null;
}

export async function deleteProjectRecord(id: string): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.projectById(id),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete project.' }
  );
  notifyPortalTopic('projects');
  notifyPortalTopic('project_locations');
  notifyPortalTopic('project_team');
  return Boolean(res.deleted);
}

export async function addProjectLocationRecord(params: {
  projectId: string;
  tehsil: string;
  block: string;
  cluster: string;
  village: string;
  gramPanchayat: string;
  createdByUid: string;
  createdByEmail?: string;
  stateName?: string;
  districtName?: string;
}): Promise<ProjectLocation> {
  const res = await apiRequestJson<{ location: ProjectLocation }>(
    API_ENDPOINTS.projectLocations(params.projectId),
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to add project location.' }
  );
  notifyPortalTopic('project_locations');
  notifyPortalTopic('projects');
  return res.location;
}

export interface CreateProjectLocationInput {
  tehsil: string;
  block: string;
  cluster: string;
  village: string;
  gramPanchayat: string;
  stateName?: string;
  districtName?: string;
}

export async function addProjectLocationsBatch(params: {
  projectId: string;
  rows: CreateProjectLocationInput[];
  createdByUid: string;
  createdByEmail?: string;
  defaultStateName?: string;
  defaultDistrictName?: string;
}): Promise<ProjectLocation[]> {
  if (params.rows.length === 0) return [];
  const res = await apiRequestJson<{ locations: ProjectLocation[] }>(
    API_ENDPOINTS.projectLocationsBatch(params.projectId),
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to assign project locations.' }
  );
  notifyPortalTopic('project_locations');
  notifyPortalTopic('projects');
  return Array.isArray(res.locations) ? res.locations : [];
}

export async function updateProjectLocationRecord(
  projectId: string,
  locationId: string,
  updates: {
    tehsil?: string;
    block?: string;
    cluster?: string;
    village?: string;
    gramPanchayat?: string;
  }
): Promise<ProjectLocation | null> {
  const res = await apiRequestJson<{ location: ProjectLocation | null }>(
    API_ENDPOINTS.projectLocationById(projectId, locationId),
    {
      method: 'PUT',
      body: JSON.stringify(updates),
    },
    { jsonBody: true, errorFallback: 'Failed to update project location.' }
  );
  notifyPortalTopic('project_locations');
  return res.location ?? null;
}

export async function deleteProjectLocationRecord(
  projectId: string,
  locationId: string
): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.projectLocationById(projectId, locationId),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete project location.' }
  );
  notifyPortalTopic('project_locations');
  return Boolean(res.deleted);
}

export async function addProjectTeamMemberRecord(params: {
  projectId: string;
  memberName: string;
  memberEmail: string;
  role: SecurityRole;
  accessMode?: AccessMode;
  assignedForms?: string[];
  assignedThemes?: string[];
  viewForms?: string[];
  editForms?: string[];
  hiddenForms?: string[];
  canCreateTempForms?: boolean;
  canCreateFieldWorkers?: boolean;
  canAssignVillagesToFieldWorkers?: boolean;
  workAssignmentRows?: TeamWorkAssignmentRow[];
  assignedTehsil: string;
  assignedBlock: string;
  assignedCluster: string;
  assignedVillage: string;
  assignedVillages?: string[];
  assignedByUid: string;
  createdByEmail?: string;
  districtName?: string;
}): Promise<ProjectTeamMember> {
  const res = await apiRequestJson<{ teamMember: ProjectTeamMember }>(
    API_ENDPOINTS.projectTeam(params.projectId),
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to add project team member.' }
  );
  notifyPortalTopic('project_team');
  return res.teamMember;
}

export async function updateProjectTeamMemberRecord(
  projectId: string,
  memberId: string,
  updates: {
    role?: SecurityRole;
    accessMode?: AccessMode;
    assignedForms?: string[];
    assignedThemes?: string[];
    viewForms?: string[];
    editForms?: string[];
    hiddenForms?: string[];
    canCreateTempForms?: boolean;
    canCreateFieldWorkers?: boolean;
    canAssignVillagesToFieldWorkers?: boolean;
    workAssignmentRows?: TeamWorkAssignmentRow[];
    assignedTehsil?: string;
    assignedBlock?: string;
    assignedCluster?: string;
    assignedVillage?: string;
    assignedVillages?: string[];
    onlyVillagesUpdate?: boolean;
  }
): Promise<ProjectTeamMember | null> {
  const res = await apiRequestJson<{ teamMember: ProjectTeamMember | null }>(
    API_ENDPOINTS.projectTeamMemberById(projectId, memberId),
    {
      method: 'PUT',
      body: JSON.stringify(updates),
    },
    { jsonBody: true, errorFallback: 'Failed to update project team member.' }
  );
  notifyPortalTopic('project_team');
  return res.teamMember ?? null;
}

export async function deleteProjectTeamMemberRecord(
  projectId: string,
  memberId: string
): Promise<boolean> {
  const res = await apiRequestJson<{ deleted: boolean }>(
    API_ENDPOINTS.projectTeamMemberById(projectId, memberId),
    { method: 'DELETE' },
    { errorFallback: 'Failed to delete project team member.' }
  );
  notifyPortalTopic('project_team');
  return Boolean(res.deleted);
}

export async function syncUserAssignmentToProjectTeams(params: {
  memberEmail: string;
  memberName: string;
  role: SecurityRole;
  accessMode?: AccessMode;
  assignedForms?: string[];
  assignedThemes?: string[];
  viewForms?: string[];
  editForms?: string[];
  hiddenForms?: string[];
  canCreateTempForms?: boolean;
  canCreateFieldWorkers?: boolean;
  canAssignVillagesToFieldWorkers?: boolean;
  workAssignmentRows?: TeamWorkAssignmentRow[];
  scopedRoleAssignments?: ScopedRoleAssignment[];
  projectOrgMap?: Record<string, string>;
  assignedProjectIds: string[];
  previousProjectIds?: string[];
  assignedTehsil?: string;
  assignedBlock?: string;
  assignedCluster?: string;
  assignedVillages?: string[];
  districtName?: string;
  actorUid: string;
  actorEmail?: string;
  onlyVillagesUpdate?: boolean;
  canRemoveFromUnassignedProjects?: boolean;
}): Promise<{
  syncedProjectIds: string[];
  removedProjectIds: string[];
  skippedProjectIds: string[];
}> {
  const res = await apiRequestJson<{
    syncedProjectIds: string[];
    removedProjectIds: string[];
    skippedProjectIds: string[];
  }>(
    API_ENDPOINTS.projectsSyncUserTeams,
    {
      method: 'POST',
      body: JSON.stringify(params),
    },
    { jsonBody: true, errorFallback: 'Failed to sync project team assignments.' }
  );
  notifyPortalTopic('project_team');
  notifyPortalTopic('projects');
  return res;
}
