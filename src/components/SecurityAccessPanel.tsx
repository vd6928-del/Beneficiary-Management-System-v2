/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Shield,
  UserPlus,
  Users,
  Activity,
  Check,
  X,
  Trash2,
  MapPin,
  AlertCircle,
  Lock,
  RefreshCw,
  Building2,
  FolderKanban,
  ClipboardList,
  Edit2,
  Search,
  ExternalLink,
  GitBranch,
} from 'lucide-react';
import {
  ASSIGNABLE_FORMS,
  ROLE_HIERARCHY,
  SECURITY_ROLES,
  buildWorkAssignmentFromProfile,
  canManageTargetRole,
  compileWorkAssignmentPayload,
  createEmptyWorkAssignmentRow,
  getAssignableRoles,
  getEffectiveAssignedOrgIds,
  getRoleMetadata,
  type AccessMode,
  type SecurityRole,
  type TeamWorkAssignmentRow,
  type TeamWorkCapabilities,
} from '../lib/roles';
import { FORM_CATEGORIES } from '../data/formCategories';
import { dedupeInEntryOrder, sortByEntryOrder } from '../lib/geoHierarchy';
import {
  VILLAGES,
  type AuditLogEntry,
  type RoleInvitation,
  type UserProfile,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  deleteRoleInvitationById,
  inviteOrUpdateUserRole,
  listAuditLogs,
  listInvitationsForActor,
  listUsersForActor,
  recordAuditLog,
  resolveTenantAdminUid,
  updateUserSecurityProfile,
} from '../db/users';
import { syncUserAssignmentToProjectTeams } from '../db/projects';
import { formatFirestoreUserMessage } from '../services/firestoreService';
import {
  TeamPermissionBadges,
  TeamPermissionsFields,
} from './TeamPermissionsFields';
import { TeamWorkAssignmentTable } from './TeamWorkAssignmentTable';

const EMPTY_CAPABILITIES: TeamWorkCapabilities = {
  canCreateTempForms: false,
  canCreateFieldWorkers: false,
  canAssignVillagesToFieldWorkers: false,
};

const FORM_SHORT_LABELS = new Map<string, string>(
  ASSIGNABLE_FORMS.map((f) => [f.key, f.shortLabel])
);
const THEME_LABELS = new Map<string, string>(
  FORM_CATEGORIES.map((c) => [c.id, c.label])
);

function uniqueHierarchyValues(values: Array<string | undefined | null>, includeCurrent?: string): string[] {
  const out = dedupeInEntryOrder(
    values.map((v) => String(v || '').trim()).filter(Boolean)
  );
  const cur = includeCurrent?.trim();
  if (cur && !out.some((v) => v.toLowerCase() === cur.toLowerCase())) {
    out.unshift(cur);
  }
  return out;
}

export interface SecurityAccessPanelProps {
  initialOrgFilter?: string;
  initialProjectFilter?: string;
  onNavigateToProjects?: (orgId?: string, projectId?: string) => void;
}

export default function SecurityAccessPanel({
  initialOrgFilter,
  initialProjectFilter,
  onNavigateToProjects,
}: SecurityAccessPanelProps = {}) {
  const { profile, permissions, refreshProfile } = useAuth();
  const {
    organizations,
    projects,
    scopedProjects,
    projectLocations,
    scopedProjectLocations,
    locationDirectory,
    allStates,
    allDistricts,
    allVillages,
    refreshConfig,
  } = usePortalConfig();

  const canManageUsers = Boolean(permissions?.canManageUsers);
  const canManageFieldWorkers = Boolean(permissions?.canManageFieldWorkers);
  const isPmScopedMode = profile?.role === 'project_manager';
  const isStateInchargeMode = profile?.role === 'state_incharge';
  const isTeamMemberDelegatedMode = Boolean(
    profile?.role === 'team_member' &&
      (profile.canCreateFieldWorkers || profile.canAssignVillagesToFieldWorkers)
  );
  const isTeamMemberVillagesOnlyMode = Boolean(
    profile?.role === 'team_member' &&
      !profile.canCreateFieldWorkers &&
      profile.canAssignVillagesToFieldWorkers
  );
  const isProjectScopedActor = isPmScopedMode || isTeamMemberDelegatedMode;
  const actorOrgIds = useMemo(
    () => (profile ? getEffectiveAssignedOrgIds(profile) : []),
    [profile]
  );
  const isActorSingleOrgLocked = Boolean(
    profile && profile.role !== 'admin' && actorOrgIds.length === 1
  );
  const assignableRoles = useMemo<SecurityRole[]>(
    () => (profile ? getAssignableRoles(profile.role, profile) : []),
    [profile]
  );
  const canAssignMembers =
    (canManageUsers || canManageFieldWorkers) && assignableRoles.length > 0;
  const canManageWorkAssignmentTab = Boolean(
    profile &&
      (profile.role === 'admin' ||
        profile.role === 'state_incharge' ||
        profile.role === 'project_manager')
  );
  const canViewAuditLogs = Boolean(permissions?.canViewAuditLogs);
  const tenantAdminUid = profile ? resolveTenantAdminUid(profile) : '';

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invitations, setInvitations] = useState<RoleInvitation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Sub-tab inside Security Panel
  const [subTab, setSubTab] = useState<'team' | 'work_assignment' | 'matrix' | 'audit'>(
    'team'
  );

  // Directory filters linked with Organizations, Projects & Geographic Hierarchy
  const [filterOrgId, setFilterOrgId] = useState<string>(initialOrgFilter || 'ALL');
  const [filterProjectId, setFilterProjectId] = useState<string>(initialProjectFilter || 'ALL');
  const [filterSearch, setFilterSearch] = useState<string>('');

  useEffect(() => {
    if (initialOrgFilter) {
      setFilterOrgId(initialOrgFilter);
    }
    if (initialProjectFilter) {
      setFilterProjectId(initialProjectFilter);
    }
  }, [initialOrgFilter, initialProjectFilter]);

  // Invite / Pre-assign Role Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<SecurityRole>(
    isPmScopedMode ? 'team_member' : 'field_worker'
  );
  const [inviteAccessMode, setInviteAccessMode] = useState<AccessMode>('edit');
  const [inviteAssignedForms, setInviteAssignedForms] = useState<string[]>([]);
  const [inviteAssignedThemes, setInviteAssignedThemes] = useState<string[]>([]);
  const [inviteWorkRows, setInviteWorkRows] = useState<TeamWorkAssignmentRow[]>(() => [
    createEmptyWorkAssignmentRow(0),
  ]);
  const [inviteWorkCaps, setInviteWorkCaps] =
    useState<TeamWorkCapabilities>(EMPTY_CAPABILITIES);
  const [inviteOrgIds, setInviteOrgIds] = useState<string[]>(
    isActorSingleOrgLocked ? actorOrgIds : []
  );
  const [inviteProjectIds, setInviteProjectIds] = useState<string[]>([]);
  const [inviteState, setInviteState] = useState('');
  const [inviteDistrict, setInviteDistrict] = useState('');
  const [inviteTehsil, setInviteTehsil] = useState('');
  const [inviteBlock, setInviteBlock] = useState('');
  const [inviteCluster, setInviteCluster] = useState('');
  const [inviteGramPanchayat, setInviteGramPanchayat] = useState('');
  const [inviteVillages, setInviteVillages] = useState<string[]>([]);
  const [inviteCustomVillage, setInviteCustomVillage] = useState('');
  const [savingInvite, setSavingInvite] = useState(false);

  // Editing existing user's role, permissions, project, village & organization scope
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<SecurityRole>('field_worker');
  const [editAccessMode, setEditAccessMode] = useState<AccessMode>('edit');
  const [editAssignedForms, setEditAssignedForms] = useState<string[]>([]);
  const [editAssignedThemes, setEditAssignedThemes] = useState<string[]>([]);
  const [editWorkRows, setEditWorkRows] = useState<TeamWorkAssignmentRow[]>(() => [
    createEmptyWorkAssignmentRow(0),
  ]);
  const [editWorkCaps, setEditWorkCaps] =
    useState<TeamWorkCapabilities>(EMPTY_CAPABILITIES);
  const [editOrgIds, setEditOrgIds] = useState<string[]>([]);
  const [editProjectIds, setEditProjectIds] = useState<string[]>([]);
  const [editState, setEditState] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editTehsil, setEditTehsil] = useState('');
  const [editBlock, setEditBlock] = useState('');
  const [editCluster, setEditCluster] = useState('');
  const [editGramPanchayat, setEditGramPanchayat] = useState('');
  const [editVillages, setEditVillages] = useState<string[]>([]);
  const [editCustomVillage, setEditCustomVillage] = useState('');
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  // Inline editor inside dedicated Level 2.1 Work Assignment Tab
  const [waEditingKey, setWaEditingKey] = useState<string | null>(null);
  const [waRows, setWaRows] = useState<TeamWorkAssignmentRow[]>(() => [
    createEmptyWorkAssignmentRow(0),
  ]);
  const [waCaps, setWaCaps] = useState<TeamWorkCapabilities>(EMPTY_CAPABILITIES);
  const [waSavingKey, setWaSavingKey] = useState<string | null>(null);

  useEffect(() => {
    if (assignableRoles.length > 0 && !assignableRoles.includes(inviteRole)) {
      setInviteRole(assignableRoles[0]);
    }
    if (isActorSingleOrgLocked) {
      setInviteOrgIds(actorOrgIds);
    }
  }, [isActorSingleOrgLocked, actorOrgIds, assignableRoles, inviteRole]);

  const fetchSecurityData = useCallback(async () => {
    if (!profile || !tenantAdminUid) return;
    setLoading(true);
    try {
      const [userList, invitationList, logsList] = await Promise.all([
        listUsersForActor(profile),
        listInvitationsForActor(profile),
        canViewAuditLogs
          ? listAuditLogs(tenantAdminUid, 100)
          : Promise.resolve([] as AuditLogEntry[]),
      ]);
      setUsers(userList);
      setInvitations(invitationList);
      setAuditLogs(logsList);
    } catch (err: unknown) {
      console.error('Failed to load security data:', err);
      setStatusMessage({
        type: 'error',
        text: formatFirestoreUserMessage(
          err,
          'Unable to load security directory right now.'
        ),
      });
    } finally {
      setLoading(false);
    }
  }, [profile, tenantAdminUid, canViewAuditLogs]);

  useEffect(() => {
    fetchSecurityData();
  }, [fetchSecurityData]);

  // Available projects for Invite & Edit forms (filtered across ALL selected Organizations, or PM/L2.1 assigned projects)
  const accessibleProjects = useMemo(
    () => (isProjectScopedActor ? scopedProjects : projects),
    [isProjectScopedActor, scopedProjects, projects]
  );

  const accessibleLocations = useMemo(
    () => sortByEntryOrder(isProjectScopedActor ? scopedProjectLocations : projectLocations),
    [isProjectScopedActor, scopedProjectLocations, projectLocations]
  );

  const orderedLocationDirectory = useMemo(
    () => sortByEntryOrder(locationDirectory),
    [locationDirectory]
  );

  const inviteAvailableProjects = useMemo(() => {
    if (inviteOrgIds.length === 0) return accessibleProjects;
    const allowedOrgs = new Set(inviteOrgIds);
    return accessibleProjects.filter(
      (p) => p.organizationId && allowedOrgs.has(p.organizationId)
    );
  }, [accessibleProjects, inviteOrgIds]);

  const editAvailableProjects = useMemo(() => {
    if (editOrgIds.length === 0) return accessibleProjects;
    const allowedOrgs = new Set(editOrgIds);
    return accessibleProjects.filter(
      (p) => p.organizationId && allowedOrgs.has(p.organizationId)
    );
  }, [accessibleProjects, editOrgIds]);

  const filterAvailableProjects = useMemo(() => {
    if (filterOrgId === 'ALL') return accessibleProjects;
    return accessibleProjects.filter((p) => p.organizationId === filterOrgId);
  }, [accessibleProjects, filterOrgId]);

  const orgNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of organizations) {
      map.set(o.id, o.name);
    }
    return map;
  }, [organizations]);

  const projectById = useMemo(() => {
    const map = new Map<string, (typeof projects)[number]>();
    for (const p of projects) map.set(p.id, p);
    for (const p of scopedProjects) map.set(p.id, p);
    return map;
  }, [projects, scopedProjects]);

  const locationCountByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of accessibleLocations) {
      map.set(l.projectId, (map.get(l.projectId) || 0) + 1);
    }
    return map;
  }, [accessibleLocations]);

  // Strict cascading Geographic Hierarchy builder linked to Organizations -> Projects -> Locations -> Location Directory
  const buildGeoHierarchyScope = useCallback(
    (params: {
      orgIds: string[];
      projectIds: string[];
      state: string;
      district: string;
      tehsil: string;
      block: string;
      cluster: string;
      gramPanchayat: string;
    }) => {
      const selectedProjs =
        params.projectIds.length > 0
          ? accessibleProjects.filter((p) => params.projectIds.includes(p.id))
          : params.orgIds.length > 0
            ? accessibleProjects.filter(
                (p) => p.organizationId && params.orgIds.includes(p.organizationId)
              )
            : accessibleProjects;

      const selectedOrgs =
        params.orgIds.length > 0
          ? organizations.filter((o) => params.orgIds.includes(o.id))
          : organizations;

      const scopedProjIds = new Set(selectedProjs.map((p) => p.id));
      const matchedProjectLocs =
        params.projectIds.length > 0
          ? accessibleLocations.filter((l) => params.projectIds.includes(l.projectId))
          : params.orgIds.length > 0
            ? accessibleLocations.filter((l) => scopedProjIds.has(l.projectId))
            : accessibleLocations;

      const eq = (a?: string, b?: string) =>
        !b || String(a || '').trim().toLowerCase() === b.trim().toLowerCase();

      const useProjectLocs = matchedProjectLocs.length > 0;

      const states = uniqueHierarchyValues(
        [
          ...selectedProjs.map((p) => p.stateName),
          ...matchedProjectLocs.map((l) => l.stateName),
          ...selectedOrgs.map((o) => o.stateName),
          ...(useProjectLocs ? [] : orderedLocationDirectory.map((d) => d.stateName)),
          ...(!useProjectLocs && orderedLocationDirectory.length === 0 ? allStates : []),
        ],
        params.state
      );

      const districts = uniqueHierarchyValues(
        [
          ...selectedProjs
            .filter((p) => eq(p.stateName, params.state))
            .map((p) => p.districtName),
          ...matchedProjectLocs
            .filter((l) => eq(l.stateName, params.state))
            .map((l) => l.districtName),
          ...selectedOrgs
            .filter((o) => eq(o.stateName, params.state))
            .map((o) => o.districtName),
          ...(useProjectLocs
            ? []
            : orderedLocationDirectory
                .filter((d) => eq(d.stateName, params.state))
                .map((d) => d.districtName)),
          ...(!useProjectLocs && orderedLocationDirectory.length === 0 ? allDistricts : []),
        ],
        params.district
      );

      const hierarchyRows = useProjectLocs
        ? matchedProjectLocs.map((l) => {
            const parentProj = projectById.get(l.projectId);
            return {
              state: l.stateName || parentProj?.stateName || '',
              district: l.districtName || parentProj?.districtName || '',
              tehsil: l.tehsil || '',
              block: l.block || '',
              cluster: l.cluster || '',
              gramPanchayat: l.gramPanchayat || '',
              village: l.village || '',
            };
          })
        : orderedLocationDirectory.map((d) => ({
            state: d.stateName || '',
            district: d.districtName || '',
            tehsil: d.tehsilName || '',
            block: d.blockName || '',
            cluster: d.clusterName || '',
            gramPanchayat: d.gramPanchayat || '',
            village: d.villageName || '',
          }));

      const byStateDistrict = hierarchyRows.filter(
        (r) => eq(r.state, params.state) && eq(r.district, params.district)
      );
      const baseRows = byStateDistrict.length > 0 ? byStateDistrict : hierarchyRows;

      const tehsils = uniqueHierarchyValues(
        [
          ...baseRows.map((r) => r.tehsil),
          ...selectedProjs
            .filter((p) => eq(p.stateName, params.state) && eq(p.districtName, params.district))
            .map((p) => p.tehsil),
        ],
        params.tehsil
      );

      const blocks = uniqueHierarchyValues(
        [
          ...baseRows.filter((r) => eq(r.tehsil, params.tehsil)).map((r) => r.block),
          ...selectedProjs
            .filter(
              (p) =>
                eq(p.stateName, params.state) &&
                eq(p.districtName, params.district) &&
                eq(p.tehsil, params.tehsil)
            )
            .map((p) => p.blockName),
        ],
        params.block
      );

      const clusters = uniqueHierarchyValues(
        [
          ...baseRows
            .filter((r) => eq(r.tehsil, params.tehsil) && eq(r.block, params.block))
            .map((r) => r.cluster),
          ...selectedProjs
            .filter(
              (p) =>
                eq(p.stateName, params.state) &&
                eq(p.districtName, params.district) &&
                eq(p.tehsil, params.tehsil) &&
                eq(p.blockName, params.block)
            )
            .map((p) => p.clusterName),
        ],
        params.cluster
      );

      const gramPanchayats = uniqueHierarchyValues(
        baseRows
          .filter(
            (r) =>
              eq(r.tehsil, params.tehsil) &&
              eq(r.block, params.block) &&
              eq(r.cluster, params.cluster)
          )
          .map((r) => r.gramPanchayat),
        params.gramPanchayat
      );

      const filteredVillages = baseRows
        .filter(
          (r) =>
            eq(r.tehsil, params.tehsil) &&
            eq(r.block, params.block) &&
            eq(r.cluster, params.cluster) &&
            eq(r.gramPanchayat, params.gramPanchayat)
        )
        .map((r) => r.village);

      const hasSubFilter = Boolean(
        params.tehsil || params.block || params.cluster || params.gramPanchayat
      );
      const villages = uniqueHierarchyValues(
        filteredVillages.length > 0 || hasSubFilter || params.projectIds.length > 0
          ? filteredVillages
          : [...allVillages, ...VILLAGES]
      );

      return {
        states,
        districts,
        tehsils,
        blocks,
        clusters,
        gramPanchayats,
        villages,
        matchedLocationCount: matchedProjectLocs.length,
        sourceLabel:
          params.projectIds.length > 0
            ? `${params.projectIds.length} Selected Project${params.projectIds.length === 1 ? '' : 's'} Hierarchy (${matchedProjectLocs.length} locations)`
            : params.orgIds.length > 0
              ? `Selected Organization Hierarchy (${matchedProjectLocs.length} project locations)`
              : matchedProjectLocs.length > 0
                ? `Project Locations & Directory (${matchedProjectLocs.length} project locations)`
                : 'Location Directory',
      };
    },
    [
      accessibleProjects,
      accessibleLocations,
      organizations,
      orderedLocationDirectory,
      projectById,
      allStates,
      allDistricts,
      allVillages,
    ]
  );

  const inviteGeo = useMemo(
    () =>
      buildGeoHierarchyScope({
        orgIds: inviteOrgIds,
        projectIds: inviteProjectIds,
        state: inviteState,
        district: inviteDistrict,
        tehsil: inviteTehsil,
        block: inviteBlock,
        cluster: inviteCluster,
        gramPanchayat: inviteGramPanchayat,
      }),
    [
      buildGeoHierarchyScope,
      inviteOrgIds,
      inviteProjectIds,
      inviteState,
      inviteDistrict,
      inviteTehsil,
      inviteBlock,
      inviteCluster,
      inviteGramPanchayat,
    ]
  );

  const editGeo = useMemo(
    () =>
      buildGeoHierarchyScope({
        orgIds: editOrgIds,
        projectIds: editProjectIds,
        state: editState,
        district: editDistrict,
        tehsil: editTehsil,
        block: editBlock,
        cluster: editCluster,
        gramPanchayat: editGramPanchayat,
      }),
    [
      buildGeoHierarchyScope,
      editOrgIds,
      editProjectIds,
      editState,
      editDistrict,
      editTehsil,
      editBlock,
      editCluster,
      editGramPanchayat,
    ]
  );

  const projectNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      map.set(p.id, p.name);
    }
    for (const p of scopedProjects) {
      map.set(p.id, p.name);
    }
    return map;
  }, [projects, scopedProjects]);

  const summarizeMemberHierarchy = useCallback(
    (assignedProjIds: string[], assignedVillagesList: string[]) => {
      if (assignedVillagesList.length === 0) return '';
      const vSet = new Set(assignedVillagesList.map((v) => v.trim().toLowerCase()));
      const locs = accessibleLocations.filter(
        (l) =>
          (assignedProjIds.length === 0 || assignedProjIds.includes(l.projectId)) &&
          vSet.has(l.village.trim().toLowerCase())
      );
      if (locs.length === 0) return '';
      const tehsils = dedupeInEntryOrder(locs.map((l) => l.tehsil));
      const blocks = dedupeInEntryOrder(locs.map((l) => l.block));
      const clusters = dedupeInEntryOrder(locs.map((l) => l.cluster));
      return [
        tehsils.length > 0 ? `Tehsil: ${tehsils.slice(0, 2).join(', ')}${tehsils.length > 2 ? ` +${tehsils.length - 2}` : ''}` : '',
        blocks.length > 0 ? `Block: ${blocks.slice(0, 2).join(', ')}${blocks.length > 2 ? ` +${blocks.length - 2}` : ''}` : '',
        clusters.length > 0 ? `Cluster: ${clusters.slice(0, 2).join(', ')}${clusters.length > 2 ? ` +${clusters.length - 2}` : ''}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    },
    [accessibleLocations]
  );

  const teamMemberEntries = useMemo(() => {
    const activeUsers = users
      .filter((u) => u.role === 'team_member')
      .map((u) => ({
        key: `user:${u.id}`,
        kind: 'user' as const,
        user: u,
        invitation: null as RoleInvitation | null,
        name: u.displayName || u.email,
        email: u.email,
        isActive: u.isActive,
        assignedOrganizationIds: getEffectiveAssignedOrgIds(u),
        assignedProjectIds: u.assignedProjectIds || [],
        assignedThemes: u.assignedThemes || [],
        assignedForms: u.assignedForms || [],
        viewForms: u.viewForms || [],
        editForms: u.editForms || [],
        hiddenForms: u.hiddenForms || [],
        canCreateTempForms: Boolean(u.canCreateTempForms),
        canCreateFieldWorkers: Boolean(u.canCreateFieldWorkers),
        canAssignVillagesToFieldWorkers: Boolean(u.canAssignVillagesToFieldWorkers),
        workAssignmentRows: u.workAssignmentRows || [],
        accessMode: u.accessMode,
      }));
    const pendingInvs = invitations
      .filter((inv) => inv.role === 'team_member')
      .map((inv) => ({
        key: `inv:${inv.id}`,
        kind: 'invitation' as const,
        user: null as UserProfile | null,
        invitation: inv,
        name: inv.displayName || inv.email,
        email: inv.email,
        isActive: true,
        assignedOrganizationIds: getEffectiveAssignedOrgIds(inv),
        assignedProjectIds: inv.assignedProjectIds || [],
        assignedThemes: inv.assignedThemes || [],
        assignedForms: inv.assignedForms || [],
        viewForms: inv.viewForms || [],
        editForms: inv.editForms || [],
        hiddenForms: inv.hiddenForms || [],
        canCreateTempForms: Boolean(inv.canCreateTempForms),
        canCreateFieldWorkers: Boolean(inv.canCreateFieldWorkers),
        canAssignVillagesToFieldWorkers: Boolean(inv.canAssignVillagesToFieldWorkers),
        workAssignmentRows: inv.workAssignmentRows || [],
        accessMode: inv.accessMode,
      }));
    return [...activeUsers, ...pendingInvs];
  }, [users, invitations]);

  const matchesDirectoryFilter = useCallback(
    (item: {
      displayName?: string;
      name?: string;
      email: string;
      role?: SecurityRole;
      stateName?: string;
      districtName?: string;
      assignedVillages?: string[];
      assignedProjectIds?: string[];
      organizationId?: string | null;
      assignedOrganizationIds?: string[];
    }) => {
      if (filterOrgId !== 'ALL') {
        const orgIds = getEffectiveAssignedOrgIds(item);
        const projOrgMatch = (item.assignedProjectIds || []).some(
          (pid) => projectById.get(pid)?.organizationId === filterOrgId
        );
        if (!orgIds.includes(filterOrgId) && !projOrgMatch) {
          return false;
        }
      }
      if (filterProjectId !== 'ALL') {
        if (!(item.assignedProjectIds || []).includes(filterProjectId)) {
          return false;
        }
      }
      const q = filterSearch.trim().toLowerCase();
      if (q) {
        const haystack = [
          item.displayName || item.name || '',
          item.email,
          item.stateName || '',
          item.districtName || '',
          ...(item.assignedVillages || []),
          ...(item.assignedProjectIds || []).map((pid) => projectNameMap.get(pid) || ''),
          ...getEffectiveAssignedOrgIds(item).map((oid) => orgNameMap.get(oid) || ''),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    },
    [filterOrgId, filterProjectId, filterSearch, projectById, projectNameMap, orgNameMap]
  );

  const filteredUsers = useMemo(
    () => users.filter((u) => matchesDirectoryFilter(u)),
    [users, matchesDirectoryFilter]
  );

  const filteredInvitations = useMemo(
    () => invitations.filter((inv) => matchesDirectoryFilter(inv)),
    [invitations, matchesDirectoryFilter]
  );

  const filteredTeamMemberEntries = useMemo(
    () => teamMemberEntries.filter((entry) => matchesDirectoryFilter(entry)),
    [teamMemberEntries, matchesDirectoryFilter]
  );

  const hasActiveDirectoryFilter =
    filterOrgId !== 'ALL' || filterProjectId !== 'ALL' || filterSearch.trim().length > 0;

  const toggleSelection = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    value: string,
    caseInsensitive = false
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const exists = caseInsensitive
      ? list.some((v) => v.toLowerCase() === trimmed.toLowerCase())
      : list.includes(trimmed);
    if (exists) {
      setter(
        list.filter((v) =>
          caseInsensitive ? v.toLowerCase() !== trimmed.toLowerCase() : v !== trimmed
        )
      );
    } else {
      setter([...list, trimmed]);
    }
  };

  const toggleOrgSelection = (
    currentOrgIds: string[],
    setOrgIds: React.Dispatch<React.SetStateAction<string[]>>,
    currentProjectIds: string[],
    setProjectIds: React.Dispatch<React.SetStateAction<string[]>>,
    orgId: string,
    onAutoGeo?: (stateName: string, districtName: string) => void
  ) => {
    const isAdding = !currentOrgIds.includes(orgId);
    const nextOrgIds = isAdding
      ? [...currentOrgIds, orgId]
      : currentOrgIds.filter((id) => id !== orgId);
    setOrgIds(nextOrgIds);
    if (isAdding && onAutoGeo) {
      const org = organizations.find((o) => o.id === orgId);
      if (org) onAutoGeo(org.stateName || '', org.districtName || '');
    }
    if (nextOrgIds.length > 0 && currentProjectIds.length > 0) {
      const allowedOrgs = new Set(nextOrgIds);
      setProjectIds(
        currentProjectIds.filter((pid) => {
          const proj = projectById.get(pid);
          return !proj || !proj.organizationId || allowedOrgs.has(proj.organizationId);
        })
      );
    }
  };

  const toggleProjectSelection = (
    currentProjectIds: string[],
    setProjectIds: React.Dispatch<React.SetStateAction<string[]>>,
    projectId: string,
    options?: {
      currentOrgIds: string[];
      setOrgIds: React.Dispatch<React.SetStateAction<string[]>>;
      currentState: string;
      setState: React.Dispatch<React.SetStateAction<string>>;
      currentDistrict: string;
      setDistrict: React.Dispatch<React.SetStateAction<string>>;
      resetSubGeo: () => void;
    }
  ) => {
    const isAdding = !currentProjectIds.includes(projectId);
    const nextProjectIds = isAdding
      ? [...currentProjectIds, projectId]
      : currentProjectIds.filter((id) => id !== projectId);
    setProjectIds(nextProjectIds);
    if (options) {
      options.resetSubGeo();
      if (isAdding) {
        const proj = projectById.get(projectId);
        if (proj) {
          if (!options.currentState && proj.stateName) {
            options.setState(proj.stateName);
          }
          if (!options.currentDistrict && proj.districtName) {
            options.setDistrict(proj.districtName);
          }
          if (
            !isActorSingleOrgLocked &&
            proj.organizationId &&
            options.currentOrgIds.length > 0 &&
            !options.currentOrgIds.includes(proj.organizationId)
          ) {
            options.setOrgIds([...options.currentOrgIds, proj.organizationId]);
          }
        }
      }
    }
  };

  const resolveEffectiveOrgAssignment = (
    selectedOrgIds: string[],
    targetRole: SecurityRole
  ): {
    assignedOrganizationIds: string[];
    organizationId: string | null;
    organizationName: string | null;
    orgLabels: string[];
  } => {
    if (targetRole === 'admin') {
      return {
        assignedOrganizationIds: [],
        organizationId: null,
        organizationName: null,
        orgLabels: [],
      };
    }
    let resolvedIds: string[];
    if (isActorSingleOrgLocked) {
      resolvedIds = actorOrgIds;
    } else if (selectedOrgIds.length > 0) {
      resolvedIds =
        actorOrgIds.length > 0
          ? selectedOrgIds.filter((id) => actorOrgIds.includes(id))
          : selectedOrgIds;
      if (resolvedIds.length === 0 && actorOrgIds.length > 0) {
        resolvedIds = actorOrgIds;
      }
    } else {
      resolvedIds = actorOrgIds.length > 0 ? actorOrgIds : [];
    }
    const primaryId = resolvedIds[0] || null;
    const primaryName = primaryId
      ? orgNameMap.get(primaryId) ||
        (primaryId === profile?.organizationId ? profile?.organizationName || null : null)
      : null;
    const orgLabels = resolvedIds.map((id) => orgNameMap.get(id) || id);
    return {
      assignedOrganizationIds: resolvedIds,
      organizationId: primaryId,
      organizationName: primaryName,
      orgLabels,
    };
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !profile) return;
    setSavingInvite(true);
    setStatusMessage(null);

    try {
      const normalizedEmail = inviteEmail.trim().toLowerCase();
      const effectiveRole: SecurityRole = inviteRole;
      if (!canManageTargetRole(profile.role, effectiveRole, profile)) {
        setStatusMessage({
          type: 'error',
          text: `Your role cannot assign ${getRoleMetadata(effectiveRole).label} access.`,
        });
        setSavingInvite(false);
        return;
      }
      const orgAssignment = resolveEffectiveOrgAssignment(inviteOrgIds, effectiveRole);
      const effectiveProjectIds =
        effectiveRole === 'admin' || effectiveRole === 'state_incharge'
          ? []
          : isProjectScopedActor && inviteProjectIds.length === 0
            ? scopedProjects
                .filter(
                  (p) =>
                    orgAssignment.assignedOrganizationIds.length === 0 ||
                    !p.organizationId ||
                    orgAssignment.assignedOrganizationIds.includes(p.organizationId)
                )
                .map((p) => p.id)
            : inviteProjectIds;

      const compiledL21 =
        effectiveRole === 'team_member'
          ? compileWorkAssignmentPayload(inviteWorkRows, inviteWorkCaps)
          : null;

      const result = await inviteOrUpdateUserRole({
        email: normalizedEmail,
        displayName: inviteName.trim(),
        role: effectiveRole,
        accessMode:
          effectiveRole === 'admin'
            ? 'edit'
            : compiledL21
              ? compiledL21.accessMode
              : inviteAccessMode,
        assignedForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedForms
              : inviteAssignedForms,
        assignedThemes:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedThemes
              : inviteAssignedThemes,
        viewForms: compiledL21 ? compiledL21.viewForms : [],
        editForms: compiledL21 ? compiledL21.editForms : [],
        hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
        canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
        canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
        canAssignVillagesToFieldWorkers: compiledL21
          ? compiledL21.canAssignVillagesToFieldWorkers
          : false,
        workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
        organizationId: orgAssignment.organizationId,
        organizationName: orgAssignment.organizationName,
        assignedOrganizationIds: orgAssignment.assignedOrganizationIds,
        assignedProjectIds: effectiveProjectIds,
        stateName: inviteState.trim(),
        districtName: inviteDistrict.trim(),
        assignedVillages:
          effectiveRole === 'admin' || effectiveRole === 'state_incharge'
            ? []
            : inviteVillages,
        invitedByUid: profile.uid,
        ownerAdminUid: tenantAdminUid,
      });

      // Bidirectional sync into assigned projects' Team roster (projects/{projectId}/team)
      let syncedProjectCount = 0;
      if (effectiveRole !== 'admin' && effectiveProjectIds.length > 0) {
        const syncRes = await syncUserAssignmentToProjectTeams({
          memberEmail: normalizedEmail,
          memberName: inviteName.trim() || normalizedEmail.split('@')[0],
          role: effectiveRole,
          accessMode: compiledL21 ? compiledL21.accessMode : inviteAccessMode,
          assignedForms: compiledL21 ? compiledL21.assignedForms : inviteAssignedForms,
          assignedThemes: compiledL21 ? compiledL21.assignedThemes : inviteAssignedThemes,
          viewForms: compiledL21 ? compiledL21.viewForms : [],
          editForms: compiledL21 ? compiledL21.editForms : [],
          hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
          canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
          canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
          canAssignVillagesToFieldWorkers: compiledL21
            ? compiledL21.canAssignVillagesToFieldWorkers
            : false,
          workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
          assignedProjectIds: effectiveProjectIds,
          assignedTehsil: inviteTehsil,
          assignedBlock: inviteBlock,
          assignedCluster: inviteCluster,
          assignedVillages:
            effectiveRole === 'state_incharge' ? [] : inviteVillages,
          districtName: inviteDistrict.trim() || profile.districtName,
          actorUid: profile.uid,
          actorEmail: profile.email,
        });
        syncedProjectCount = syncRes.syncedProjectIds.length;
      }

      const accessSummary =
        effectiveRole === 'admin'
          ? 'Full Access'
          : compiledL21
            ? `L2.1 Work Assignment (${compiledL21.editForms.length} Edit, ${compiledL21.viewForms.length} View, ${compiledL21.hiddenForms.length} Hidden)`
            : `${inviteAccessMode === 'view_only' ? 'View Only' : 'Data Edit'}${
                inviteAssignedForms.length > 0
                  ? ` · ${inviteAssignedForms.length} Form(s)`
                  : ''
              }${
                inviteAssignedThemes.length > 0
                  ? ` · ${inviteAssignedThemes.length} Theme(s)`
                  : ''
              }`;

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'INVITE_USER',
        resourceType: 'user_security',
        resourceId: normalizedEmail,
        summary: `Assigned ${getRoleMetadata(effectiveRole).shortLabel} (${accessSummary}) to ${normalizedEmail}${
          orgAssignment.orgLabels.length > 0
            ? ` (${orgAssignment.orgLabels.join(', ')})`
            : ''
        }${
          effectiveProjectIds.length > 0
            ? ` · ${effectiveProjectIds.length} Project(s)`
            : ''
        }`,
      });

      setStatusMessage({
        type: 'success',
        text:
          result.kind === 'user_updated'
            ? `Updated team access for ${normalizedEmail} (${accessSummary})${
                syncedProjectCount > 0 ? ` and synced to ${syncedProjectCount} project team(s).` : '.'
              }`
            : `Created ${getRoleMetadata(effectiveRole).shortLabel} for ${normalizedEmail} (${accessSummary})${
                syncedProjectCount > 0 ? ` and linked to ${syncedProjectCount} project team(s).` : '.'
              }`,
      });
      setInviteEmail('');
      setInviteName('');
      setInviteAccessMode('edit');
      setInviteAssignedForms([]);
      setInviteAssignedThemes([]);
      setInviteWorkRows([createEmptyWorkAssignmentRow(0)]);
      setInviteWorkCaps(EMPTY_CAPABILITIES);
      if (!isActorSingleOrgLocked) setInviteOrgIds([]);
      setInviteProjectIds([]);
      setInviteState('');
      setInviteDistrict('');
      setInviteTehsil('');
      setInviteBlock('');
      setInviteCluster('');
      setInviteGramPanchayat('');
      setInviteVillages([]);
      setInviteCustomVillage('');
      await Promise.all([fetchSecurityData(), refreshProfile(), refreshConfig()]);
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text:
          err?.message === 'LAST_ADMIN_GUARD'
            ? 'At least one active Admin must remain in the system.'
            : formatFirestoreUserMessage(err, 'Failed to save team member assignment.'),
      });
    } finally {
      setSavingInvite(false);
    }
  };

  const startEditingUser = (u: UserProfile) => {
    setEditingUserId(u.id);
    setEditRole(u.role);
    setEditAccessMode(u.accessMode === 'view_only' ? 'view_only' : 'edit');
    setEditAssignedForms(u.assignedForms || []);
    setEditAssignedThemes(u.assignedThemes || []);
    const built = buildWorkAssignmentFromProfile(u);
    setEditWorkRows(built.rows);
    setEditWorkCaps(built.capabilities);
    setEditOrgIds(getEffectiveAssignedOrgIds(u));
    setEditProjectIds(u.assignedProjectIds || []);
    setEditState(u.stateName || '');
    setEditDistrict(u.districtName || '');
    setEditTehsil('');
    setEditBlock('');
    setEditCluster('');
    setEditGramPanchayat('');
    setEditVillages(u.assignedVillages || []);
    setEditCustomVillage('');
  };

  const handleSaveUserEdit = async (targetUser: UserProfile) => {
    if (!profile) return;
    setSavingUserId(targetUser.id);
    setStatusMessage(null);
    try {
      // Delegated Level 2.1 Team Member who ONLY has "Assign Village to Field Worker"
      if (isTeamMemberVillagesOnlyMode) {
        if (targetUser.role !== 'field_worker') {
          setStatusMessage({
            type: 'error',
            text: 'You can only assign villages to Field Workers.',
          });
          setSavingUserId(null);
          return;
        }
        const updated = await updateUserSecurityProfile(targetUser.id, {
          assignedVillages: editVillages,
          onlyVillagesUpdate: true,
        });
        if (!updated) {
          setStatusMessage({ type: 'error', text: 'User not found.' });
          return;
        }
        if ((targetUser.assignedProjectIds || []).length > 0) {
          await syncUserAssignmentToProjectTeams({
            memberEmail: targetUser.email,
            memberName: targetUser.displayName || targetUser.email.split('@')[0],
            role: 'field_worker',
            assignedProjectIds: targetUser.assignedProjectIds || [],
            assignedTehsil: editTehsil || undefined,
            assignedBlock: editBlock || undefined,
            assignedCluster: editCluster || undefined,
            assignedVillages: editVillages,
            actorUid: profile.uid,
            actorEmail: profile.email,
            onlyVillagesUpdate: true,
          });
        }
        setEditingUserId(null);
        setStatusMessage({
          type: 'success',
          text: `Updated assigned villages for Field Worker ${targetUser.email} and synced project team rosters.`,
        });
        await fetchSecurityData();
        return;
      }

      const effectiveRole: SecurityRole = editRole;
      if (!canManageTargetRole(profile.role, effectiveRole, profile)) {
        setStatusMessage({
          type: 'error',
          text: `Your role cannot assign ${getRoleMetadata(effectiveRole).label} access.`,
        });
        setSavingUserId(null);
        return;
      }
      const orgAssignment = resolveEffectiveOrgAssignment(editOrgIds, effectiveRole);
      const effectiveProjectIds =
        effectiveRole === 'admin' || effectiveRole === 'state_incharge'
          ? []
          : editProjectIds;

      const compiledL21 =
        effectiveRole === 'team_member'
          ? compileWorkAssignmentPayload(editWorkRows, editWorkCaps)
          : null;

      const updated = await updateUserSecurityProfile(targetUser.id, {
        role: effectiveRole,
        accessMode:
          effectiveRole === 'admin'
            ? 'edit'
            : compiledL21
              ? compiledL21.accessMode
              : editAccessMode,
        assignedForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedForms
              : editAssignedForms,
        assignedThemes:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedThemes
              : editAssignedThemes,
        viewForms: compiledL21 ? compiledL21.viewForms : [],
        editForms: compiledL21 ? compiledL21.editForms : [],
        hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
        canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
        canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
        canAssignVillagesToFieldWorkers: compiledL21
          ? compiledL21.canAssignVillagesToFieldWorkers
          : false,
        workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
        organizationId: orgAssignment.organizationId,
        organizationName: orgAssignment.organizationName,
        assignedOrganizationIds: orgAssignment.assignedOrganizationIds,
        assignedProjectIds: effectiveProjectIds,
        stateName: editState,
        districtName: editDistrict,
        assignedVillages:
          effectiveRole === 'admin' || effectiveRole === 'state_incharge'
            ? []
            : editVillages,
      });
      if (!updated) {
        setStatusMessage({ type: 'error', text: 'User not found.' });
        return;
      }

      // Bidirectional sync with assigned & previously assigned projects' Team subcollections
      const syncRes = await syncUserAssignmentToProjectTeams({
        memberEmail: updated.email,
        memberName: updated.displayName || updated.email.split('@')[0],
        role: effectiveRole,
        accessMode:
          effectiveRole === 'admin'
            ? 'edit'
            : compiledL21
              ? compiledL21.accessMode
              : editAccessMode,
        assignedForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedForms
              : editAssignedForms,
        assignedThemes:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedThemes
              : editAssignedThemes,
        viewForms: compiledL21 ? compiledL21.viewForms : [],
        editForms: compiledL21 ? compiledL21.editForms : [],
        hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
        canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
        canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
        canAssignVillagesToFieldWorkers: compiledL21
          ? compiledL21.canAssignVillagesToFieldWorkers
          : false,
        workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
        assignedProjectIds: effectiveProjectIds,
        previousProjectIds: targetUser.assignedProjectIds || [],
        assignedTehsil: editTehsil || undefined,
        assignedBlock: editBlock || undefined,
        assignedCluster: editCluster || undefined,
        assignedVillages:
          effectiveRole === 'admin' || effectiveRole === 'state_incharge'
            ? []
            : editVillages,
        districtName: editDistrict.trim() || updated.districtName || profile.districtName,
        actorUid: profile.uid,
        actorEmail: profile.email,
        canRemoveFromUnassignedProjects: !isTeamMemberDelegatedMode,
      });

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'ROLE_CHANGE',
        resourceType: 'user_security',
        resourceId: updated.id,
        summary: `Updated ${updated.email} → ${getRoleMetadata(updated.role).shortLabel} · ${
          updated.accessMode === 'view_only' ? 'View Only' : 'Data Edit'
        } (${updated.isActive ? 'Active' : 'Suspended'})`,
      });

      setEditingUserId(null);
      setStatusMessage({
        type: 'success',
        text: `Updated ${targetUser.email} (${getRoleMetadata(effectiveRole).shortLabel})${
          syncRes.syncedProjectIds.length > 0 || syncRes.removedProjectIds.length > 0
            ? ` and synced ${syncRes.syncedProjectIds.length} project team(s).`
            : '.'
        }`,
      });
      await Promise.all([fetchSecurityData(), refreshProfile(), refreshConfig()]);
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text:
          err?.message === 'LAST_ADMIN_GUARD'
            ? 'At least one active Admin must remain in the system.'
            : formatFirestoreUserMessage(err, 'Failed to update user.'),
      });
    } finally {
      setSavingUserId(null);
    }
  };

  const handleSaveWorkAssignmentEntry = async (
    entry: (typeof teamMemberEntries)[number]
  ) => {
    if (!profile) return;
    setWaSavingKey(entry.key);
    setStatusMessage(null);
    try {
      const compiled = compileWorkAssignmentPayload(waRows, waCaps);
      if (entry.kind === 'user' && entry.user) {
        await updateUserSecurityProfile(entry.user.id, {
          role: 'team_member',
          accessMode: compiled.accessMode,
          assignedThemes: compiled.assignedThemes,
          assignedForms: compiled.assignedForms,
          viewForms: compiled.viewForms,
          editForms: compiled.editForms,
          hiddenForms: compiled.hiddenForms,
          canCreateTempForms: compiled.canCreateTempForms,
          canCreateFieldWorkers: compiled.canCreateFieldWorkers,
          canAssignVillagesToFieldWorkers: compiled.canAssignVillagesToFieldWorkers,
          workAssignmentRows: compiled.workAssignmentRows,
        });
      } else if (entry.kind === 'invitation' && entry.invitation) {
        await inviteOrUpdateUserRole({
          email: entry.invitation.email,
          displayName: entry.invitation.displayName,
          role: 'team_member',
          accessMode: compiled.accessMode,
          assignedThemes: compiled.assignedThemes,
          assignedForms: compiled.assignedForms,
          viewForms: compiled.viewForms,
          editForms: compiled.editForms,
          hiddenForms: compiled.hiddenForms,
          canCreateTempForms: compiled.canCreateTempForms,
          canCreateFieldWorkers: compiled.canCreateFieldWorkers,
          canAssignVillagesToFieldWorkers: compiled.canAssignVillagesToFieldWorkers,
          workAssignmentRows: compiled.workAssignmentRows,
          organizationId: entry.invitation.organizationId || profile.organizationId || null,
          organizationName:
            entry.invitation.organizationName || profile.organizationName || null,
          assignedOrganizationIds:
            entry.assignedOrganizationIds.length > 0
              ? entry.assignedOrganizationIds
              : actorOrgIds,
          assignedProjectIds: entry.invitation.assignedProjectIds || [],
          stateName: entry.invitation.stateName || '',
          districtName: entry.invitation.districtName || '',
          assignedVillages: entry.invitation.assignedVillages || [],
          invitedByUid: profile.uid,
          ownerAdminUid: tenantAdminUid,
        });
      }

      if (entry.assignedProjectIds.length > 0) {
        await syncUserAssignmentToProjectTeams({
          memberEmail: entry.email,
          memberName: entry.name,
          role: 'team_member',
          accessMode: compiled.accessMode,
          assignedThemes: compiled.assignedThemes,
          assignedForms: compiled.assignedForms,
          viewForms: compiled.viewForms,
          editForms: compiled.editForms,
          hiddenForms: compiled.hiddenForms,
          canCreateTempForms: compiled.canCreateTempForms,
          canCreateFieldWorkers: compiled.canCreateFieldWorkers,
          canAssignVillagesToFieldWorkers: compiled.canAssignVillagesToFieldWorkers,
          workAssignmentRows: compiled.workAssignmentRows,
          assignedProjectIds: entry.assignedProjectIds,
          assignedVillages:
            entry.user?.assignedVillages || entry.invitation?.assignedVillages || [],
          districtName:
            entry.user?.districtName || entry.invitation?.districtName || profile.districtName,
          actorUid: profile.uid,
          actorEmail: profile.email,
        });
      }

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'ROLE_CHANGE',
        resourceType: 'user_security',
        resourceId: entry.email,
        summary: `Updated Level 2.1 work assignment for ${entry.email} (${compiled.editForms.length} Edit, ${compiled.viewForms.length} View, ${compiled.hiddenForms.length} Hidden)`,
      });

      setWaEditingKey(null);
      setStatusMessage({
        type: 'success',
        text: `Saved Level 2.1 work assignment for ${entry.name}${
          entry.assignedProjectIds.length > 0 ? ' and synced to assigned project team(s).' : '.'
        }`,
      });
      await Promise.all([fetchSecurityData(), refreshProfile(), refreshConfig()]);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to save work assignment.'),
      });
    } finally {
      setWaSavingKey(null);
    }
  };

  const handleToggleActive = async (targetUser: UserProfile) => {
    if (!profile) return;
    setSavingUserId(targetUser.id);
    setStatusMessage(null);
    try {
      const updated = await updateUserSecurityProfile(targetUser.id, {
        isActive: !targetUser.isActive,
      });
      if (!updated) {
        setStatusMessage({ type: 'error', text: 'User not found.' });
        return;
      }

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'ROLE_CHANGE',
        resourceType: 'user_security',
        resourceId: updated.id,
        summary: `Updated ${updated.email} → ${updated.isActive ? 'Active' : 'Suspended'}`,
      });

      setStatusMessage({
        type: 'success',
        text: `${targetUser.email} is now ${!targetUser.isActive ? 'Active' : 'Suspended'}.`,
      });
      await fetchSecurityData();
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text:
          err?.message === 'LAST_ADMIN_GUARD'
            ? 'At least one active Admin must remain in the system.'
            : formatFirestoreUserMessage(err, 'Failed to update account status.'),
      });
    } finally {
      setSavingUserId(null);
    }
  };

  const handleDeleteInvitation = async (id: string) => {
    setStatusMessage(null);
    try {
      await deleteRoleInvitationById(id);
      setStatusMessage({ type: 'success', text: 'Pending role invitation removed.' });
      await fetchSecurityData();
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to remove invitation.'),
      });
    }
  };

  const inviteFormFullWidth = canAssignMembers && inviteRole === 'team_member';

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {isTeamMemberDelegatedMode
                ? 'Field Worker Management (Delegated L2.1 Access)'
                : isPmScopedMode
                  ? 'Team Members (Level 2.1) & Field Workers Management'
                  : isStateInchargeMode
                    ? 'State Team Members & Role Assignment'
                    : 'Security Levels, Team Members (L2.1) & Access Control'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isTeamMemberDelegatedMode
                ? isTeamMemberVillagesOnlyMode
                  ? 'Your Project Manager has delegated village assignment rights for Field Workers in your assigned project(s).'
                  : 'Create Field Workers and assign editable villages for your assigned project(s) under delegated Level 2.1 permissions.'
                : isPmScopedMode
                  ? 'Create Team Members (Level 2.1) with granular theme/form View, Edit/Fill, Hide, Temp Form & Field Worker delegation checkboxes, or create Field Workers with multi-village scope.'
                  : isStateInchargeMode
                    ? 'Create Team Members and assign State Incharge, Project Manager, Team Member (Level 2.1), or Field Worker roles with custom forms, themes, and access controls.'
                    : 'Create Team Members and assign roles across Admin (L4), State Incharge (L3), Project Manager (L2), Team Member (L2.1), and Field Worker (L1) with Organization/Project isolation.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {permissions?.canManageProjects && onNavigateToProjects && (
            <button
              type="button"
              onClick={() =>
                onNavigateToProjects(
                  filterOrgId !== 'ALL' ? filterOrgId : undefined,
                  filterProjectId !== 'ALL' ? filterProjectId : undefined
                )
              }
              className="px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition flex items-center gap-1.5"
            >
              <Building2 className="w-3.5 h-3.5" />
              Organizations &amp; Projects
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
          <button
            onClick={() => void Promise.all([fetchSecurityData(), refreshConfig()])}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Status Alert */}
      {statusMessage && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.type === 'success' ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-slate-500 hover:text-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setSubTab('team')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
            subTab === 'team'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          {isTeamMemberDelegatedMode
            ? `Field Workers (${users.length})`
            : isPmScopedMode
              ? `Team Members & Field Workers (${users.length})`
              : `Team & Role Assignments (${users.length})`}
        </button>

        {canManageWorkAssignmentTab && (
          <button
            onClick={() => setSubTab('work_assignment')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
              subTab === 'work_assignment'
                ? 'bg-cyan-700 text-white'
                : 'bg-cyan-50 text-cyan-800 hover:bg-cyan-100 border border-cyan-200'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            L2.1 Work Assignment Table ({teamMemberEntries.length})
          </button>
        )}

        <button
          onClick={() => setSubTab('matrix')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
            subTab === 'matrix'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          5-Level Permission Matrix
        </button>

        {canViewAuditLogs && (
          <button
            onClick={() => setSubTab('audit')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
              subTab === 'audit'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Security Audit Logs ({auditLogs.length})
          </button>
        )}
      </div>

      {/* SUB-TAB 1: TEAM & ROLE ASSIGNMENTS */}
      {subTab === 'team' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Assign / Pre-Authorize Form */}
          {canAssignMembers && (
            <div
              className={`${
                inviteFormFullWidth ? 'lg:col-span-12' : 'lg:col-span-5'
              } bg-white rounded-xl border border-slate-200 p-6 shadow-sm`}
            >
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isTeamMemberDelegatedMode
                      ? 'Create Field Worker'
                      : isPmScopedMode
                        ? 'Create Team Member (Level 2.1) or Field Worker'
                        : 'Create Team Member & Assign Role'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {inviteRole === 'team_member'
                      ? 'Use the Level 2.1 Work Assignment Table below to assign Themes, Theme-filtered Forms, View/Edit/Hide checkboxes, and delegated permissions.'
                      : 'Create a new account or update an existing member with Role, Forms, Themes, and Village access.'}
                  </p>
                </div>
              </div>

              <form onSubmit={handleInviteSubmit} className="space-y-4">
                <div
                  className={
                    inviteFormFullWidth
                      ? 'grid grid-cols-1 md:grid-cols-3 gap-4'
                      : 'space-y-4'
                  }
                >
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Google Email Address <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="member@gmail.com"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      placeholder="e.g., Rajesh Verma"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Assign Role / Security Level <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={inviteRole}
                      disabled={assignableRoles.length <= 1}
                      onChange={(e) => setInviteRole(e.target.value as SecurityRole)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-600"
                    >
                      {assignableRoles.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_HIERARCHY[r].shortLabel} — {ROLE_HIERARCHY[r].scopeSummary}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Role-specific permission selector */}
                {inviteRole === 'team_member' ? (
                  <TeamWorkAssignmentTable
                    rows={inviteWorkRows}
                    onChangeRows={setInviteWorkRows}
                    capabilities={inviteWorkCaps}
                    onChangeCapabilities={setInviteWorkCaps}
                  />
                ) : (
                  inviteRole !== 'admin' && (
                    <TeamPermissionsFields
                      accessMode={inviteAccessMode}
                      onChangeAccessMode={setInviteAccessMode}
                      assignedForms={inviteAssignedForms}
                      onChangeAssignedForms={setInviteAssignedForms}
                      assignedThemes={inviteAssignedThemes}
                      onChangeAssignedThemes={setInviteAssignedThemes}
                    />
                  )
                )}

                {!isActorSingleOrgLocked &&
                  inviteRole !== 'admin' &&
                  organizations.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                          <span>
                            Assigned Organizations (
                            {inviteOrgIds.length > 0
                              ? `${inviteOrgIds.length} selected`
                              : actorOrgIds.length > 0
                                ? `All ${organizations.length} assigned`
                                : 'All Organizations'}
                            {' — '}multi-org supported)
                          </span>
                        </label>
                        {organizations.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setInviteOrgIds(
                                inviteOrgIds.length === organizations.length
                                  ? []
                                  : organizations.map((o) => o.id)
                              )
                            }
                            className="text-[10px] font-semibold text-indigo-600 hover:text-indigo-800"
                          >
                            {inviteOrgIds.length === organizations.length
                              ? 'Clear'
                              : 'Select All'}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {actorOrgIds.length === 0 && (
                          <button
                            type="button"
                            onClick={() => setInviteOrgIds([])}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                              inviteOrgIds.length === 0
                                ? 'bg-slate-800 text-white border-slate-800'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {inviteOrgIds.length === 0 && <Check className="w-3 h-3" />}
                            <span>All Organizations (Unrestricted)</span>
                          </button>
                        )}
                        {organizations.map((org) => {
                          const selected = inviteOrgIds.includes(org.id);
                          return (
                            <button
                              key={org.id}
                              type="button"
                              onClick={() =>
                                toggleOrgSelection(
                                  inviteOrgIds,
                                  setInviteOrgIds,
                                  inviteProjectIds,
                                  setInviteProjectIds,
                                  org.id,
                                  (orgState, orgDist) => {
                                    if (!inviteState && orgState) setInviteState(orgState);
                                    if (!inviteDistrict && orgDist) setInviteDistrict(orgDist);
                                  }
                                )
                              }
                              className={`px-2.5 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                                selected
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {selected && <Check className="w-3 h-3" />}
                              <span>
                                {org.name} ({org.code})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">
                        Select one or more organizations. Assigned projects and Geographic Hierarchy below automatically cascade from the selected organization(s).
                      </p>
                    </div>
                  )}

                {(isProjectScopedActor ||
                  inviteRole === 'project_manager' ||
                  inviteRole === 'team_member' ||
                  inviteRole === 'field_worker') &&
                  inviteAvailableProjects.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                          <FolderKanban className="w-3.5 h-3.5 text-emerald-600" />
                          <span>
                            Assigned Projects ({inviteProjectIds.length} selected — synced with Project Team)
                          </span>
                        </label>
                        {inviteAvailableProjects.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setInviteProjectIds(
                                inviteProjectIds.length === inviteAvailableProjects.length
                                  ? []
                                  : inviteAvailableProjects.map((p) => p.id)
                              );
                              setInviteTehsil('');
                              setInviteBlock('');
                              setInviteCluster('');
                              setInviteGramPanchayat('');
                            }}
                            className="text-[10px] font-semibold text-emerald-700 hover:text-emerald-900"
                          >
                            {inviteProjectIds.length === inviteAvailableProjects.length
                              ? 'Clear'
                              : 'Select All'}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {inviteAvailableProjects.map((p) => {
                          const selected = inviteProjectIds.includes(p.id);
                          const orgTag =
                            organizations.length > 1 && p.organizationId
                              ? orgNameMap.get(p.organizationId) || p.organizationName
                              : '';
                          const locCount = locationCountByProject.get(p.id) || 0;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() =>
                                toggleProjectSelection(
                                  inviteProjectIds,
                                  setInviteProjectIds,
                                  p.id,
                                  {
                                    currentOrgIds: inviteOrgIds,
                                    setOrgIds: setInviteOrgIds,
                                    currentState: inviteState,
                                    setState: setInviteState,
                                    currentDistrict: inviteDistrict,
                                    setDistrict: setInviteDistrict,
                                    resetSubGeo: () => {
                                      setInviteTehsil('');
                                      setInviteBlock('');
                                      setInviteCluster('');
                                      setInviteGramPanchayat('');
                                    },
                                  }
                                )
                              }
                              className={`px-2.5 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                                selected
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {selected && <Check className="w-3 h-3" />}
                              <span>
                                {p.name}
                                {orgTag ? ` · ${orgTag}` : ''}
                                {locCount > 0 ? ` (${locCount} loc)` : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">
                        Saving automatically syncs this member into each selected project&apos;s Team &amp; Role Assignment tab and scopes the Geographic Hierarchy below.
                      </p>
                    </div>
                  )}

                {/* Linked Cascading Geographic Hierarchy */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <GitBranch className="w-3.5 h-3.5 text-blue-600" />
                      <span>Linked Geographic Hierarchy</span>
                    </div>
                    <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                      {inviteGeo.sourceLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        State
                      </label>
                      <select
                        value={inviteState}
                        onChange={(e) => {
                          setInviteState(e.target.value);
                          setInviteDistrict('');
                          setInviteTehsil('');
                          setInviteBlock('');
                          setInviteCluster('');
                          setInviteGramPanchayat('');
                        }}
                        className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">All States</option>
                        {inviteGeo.states.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        District
                      </label>
                      <select
                        value={inviteDistrict}
                        onChange={(e) => {
                          setInviteDistrict(e.target.value);
                          setInviteTehsil('');
                          setInviteBlock('');
                          setInviteCluster('');
                          setInviteGramPanchayat('');
                        }}
                        className="w-full px-2.5 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">All Districts</option>
                        {inviteGeo.districts.map((dist) => (
                          <option key={dist} value={dist}>
                            {dist}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {(isProjectScopedActor ||
                    inviteRole === 'project_manager' ||
                    inviteRole === 'team_member' ||
                    inviteRole === 'field_worker') && (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Tehsil Filter
                          </label>
                          <select
                            value={inviteTehsil}
                            onChange={(e) => {
                              setInviteTehsil(e.target.value);
                              setInviteBlock('');
                              setInviteCluster('');
                              setInviteGramPanchayat('');
                            }}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            <option value="">All Tehsils</option>
                            {inviteGeo.tehsils.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Block Filter
                          </label>
                          <select
                            value={inviteBlock}
                            onChange={(e) => {
                              setInviteBlock(e.target.value);
                              setInviteCluster('');
                              setInviteGramPanchayat('');
                            }}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            <option value="">All Blocks</option>
                            {inviteGeo.blocks.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Cluster Filter
                          </label>
                          <select
                            value={inviteCluster}
                            onChange={(e) => {
                              setInviteCluster(e.target.value);
                              setInviteGramPanchayat('');
                            }}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            <option value="">All Clusters</option>
                            {inviteGeo.clusters.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Gram Panchayat
                          </label>
                          <select
                            value={inviteGramPanchayat}
                            onChange={(e) => setInviteGramPanchayat(e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            <option value="">All GPs</option>
                            {inviteGeo.gramPanchayats.map((gp) => (
                              <option key={gp} value={gp}>
                                {gp}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                          <label className="text-xs font-semibold text-slate-700">
                            {inviteRole === 'field_worker'
                              ? `Assigned Editable Villages (${inviteVillages.length} selected)`
                              : `Assigned Villages (${inviteVillages.length} selected — empty = all project villages)`}
                          </label>
                          <div className="flex items-center gap-2 text-[11px]">
                            {inviteGeo.villages.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setInviteVillages((prev) =>
                                    uniqueHierarchyValues([...prev, ...inviteGeo.villages])
                                  )
                                }
                                className="text-blue-600 hover:underline font-semibold"
                              >
                                Select Filtered ({inviteGeo.villages.length})
                              </button>
                            )}
                            {inviteVillages.length > 0 && (
                              <>
                                <span className="text-slate-300">|</span>
                                <button
                                  type="button"
                                  onClick={() => setInviteVillages([])}
                                  className="text-slate-500 hover:underline font-semibold"
                                >
                                  Clear
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {Array.from(new Set([...inviteGeo.villages, ...inviteVillages])).map(
                            (v) => {
                              const selected = inviteVillages.some(
                                (item) => item.toLowerCase() === v.toLowerCase()
                              );
                              return (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() =>
                                    toggleSelection(inviteVillages, setInviteVillages, v, true)
                                  }
                                  className={`px-2.5 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                                    selected
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {selected && <Check className="w-3 h-3" />}
                                  {v}
                                </button>
                              );
                            }
                          )}
                          {inviteGeo.villages.length === 0 && inviteVillages.length === 0 && (
                            <span className="text-[11px] text-slate-400">
                              No villages match the selected Tehsil/Block/Cluster filter.
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <input
                            type="text"
                            value={inviteCustomVillage}
                            onChange={(e) => setInviteCustomVillage(e.target.value)}
                            placeholder="Add another village..."
                            className="flex-1 px-2.5 py-1 border border-slate-200 rounded text-xs bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!inviteCustomVillage.trim()) return;
                              toggleSelection(
                                inviteVillages,
                                setInviteVillages,
                                inviteCustomVillage.trim(),
                                true
                              );
                              setInviteCustomVillage('');
                            }}
                            className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-xs font-semibold"
                          >
                            + Add
                          </button>
                        </div>
                        {inviteRole === 'field_worker' && (
                          <p className="text-[10px] text-slate-500 mt-1">
                            Field Workers can view records across all villages of their assigned project(s), but can edit forms only for their assigned village(s).
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={savingInvite}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  {savingInvite
                    ? 'Saving Assignment...'
                    : inviteRole === 'team_member'
                      ? 'Save Level 2.1 Team Member & Work Assignment'
                      : inviteRole === 'field_worker'
                        ? 'Save Field Worker Access'
                        : 'Save Security Assignment'}
                </button>
              </form>
            </div>
          )}

          {/* Active Users + Pending Invitations */}
          <div
            className={`${
              canAssignMembers && !inviteFormFullWidth
                ? 'lg:col-span-7'
                : 'lg:col-span-12'
            } space-y-6`}
          >
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isTeamMemberDelegatedMode
                      ? `Registered Field Workers (${filteredUsers.length}${hasActiveDirectoryFilter ? ` / ${users.length}` : ''})`
                      : isPmScopedMode
                        ? `Registered Team Members (L2.1) & Field Workers (${filteredUsers.length}${hasActiveDirectoryFilter ? ` / ${users.length}` : ''})`
                        : `Registered Accounts (${filteredUsers.length}${hasActiveDirectoryFilter ? ` / ${users.length}` : ''})`}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isTeamMemberVillagesOnlyMode
                      ? 'Click "Assign Villages" on any Field Worker to update their editable village assignments.'
                      : canManageUsers
                        ? 'Filter by Organization, Project, or Village. Click any Organization or Project badge to open its Geographic Hierarchy.'
                        : isStateInchargeMode
                          ? 'Manage State Incharge, Project Manager, Team Member (L2.1), and Field Worker accounts linked to your Organizations & Projects.'
                          : 'Manage Team Members (Level 2.1) and Field Workers assigned to your project(s).'}
                  </p>
                </div>
              </div>

              {/* Linked Organization, Project & Hierarchy Filter Bar */}
              <div className="mb-4 p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                {organizations.length > 0 && (
                  <div className="sm:col-span-4">
                    <select
                      value={filterOrgId}
                      onChange={(e) => {
                        setFilterOrgId(e.target.value);
                        setFilterProjectId('ALL');
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="ALL">All Organizations ({organizations.length})</option>
                      {organizations.map((org) => (
                        <option key={org.id} value={org.id}>
                          Org: {org.name} ({org.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {accessibleProjects.length > 0 && (
                  <div className="sm:col-span-4">
                    <select
                      value={filterProjectId}
                      onChange={(e) => setFilterProjectId(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="ALL">
                        All Projects ({filterAvailableProjects.length})
                      </option>
                      {filterAvailableProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          Project: {p.name} ({p.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div
                  className={
                    organizations.length > 0 && accessibleProjects.length > 0
                      ? 'sm:col-span-4 flex items-center gap-1.5'
                      : 'sm:col-span-12 flex items-center gap-1.5'
                  }
                >
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={filterSearch}
                      onChange={(e) => setFilterSearch(e.target.value)}
                      placeholder="Search name, email, village..."
                      className="w-full pl-8 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  {hasActiveDirectoryFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilterOrgId('ALL');
                        setFilterProjectId('ALL');
                        setFilterSearch('');
                      }}
                      className="px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg shrink-0"
                      title="Clear filters"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                {filteredUsers.length === 0 ? (
                  <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                    No registered accounts match the selected Organization / Project filter.
                  </div>
                ) : (
                  filteredUsers.map((u) => {
                  const meta = getRoleMetadata(u.role);
                  const isEditing = editingUserId === u.id;
                  const isSelf = profile?.uid === u.uid;
                  const canEditThisUser = Boolean(
                    profile &&
                      canManageTargetRole(profile.role, u.role, profile) &&
                      !(isStateInchargeMode && isSelf) &&
                      !isSelf
                  );
                  const canToggleActiveUser =
                    canEditThisUser && !isTeamMemberDelegatedMode;
                  const assignedProjItems = (u.assignedProjectIds || []).map((pid) => ({
                    id: pid,
                    name: projectNameMap.get(pid) || pid,
                    orgId: projectById.get(pid)?.organizationId || undefined,
                  }));
                  const memberGeoSummary = summarizeMemberHierarchy(
                    u.assignedProjectIds || [],
                    u.assignedVillages || []
                  );

                  return (
                    <div
                      key={u.id}
                      className={`p-4 rounded-xl border transition ${
                        u.isActive
                          ? 'border-slate-200 bg-white'
                          : 'border-rose-200 bg-rose-50/40'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900">
                              {u.displayName || u.email}
                            </span>
                            {isSelf && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                You
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeColor}`}
                            >
                              {meta.shortLabel}
                            </span>
                            {!u.isActive && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-700">
                                Suspended
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500">{u.email}</p>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 pt-0.5">
                            {(u.districtName || u.stateName) && (
                              <span>
                                {[u.districtName, u.stateName].filter(Boolean).join(', ')}
                              </span>
                            )}
                            {getEffectiveAssignedOrgIds(u).map((oid, idx) =>
                              permissions?.canManageProjects && onNavigateToProjects ? (
                                <button
                                  key={oid}
                                  type="button"
                                  onClick={() => onNavigateToProjects(oid, undefined)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-semibold transition"
                                  title="Open Organization in Organizations & Projects"
                                >
                                  <Building2 className="w-3 h-3 text-indigo-600" />
                                  {orgNameMap.get(oid) ||
                                    (idx === 0 && u.organizationName ? u.organizationName : 'Assigned Org')}
                                </button>
                              ) : (
                                <span
                                  key={oid}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold"
                                >
                                  <Building2 className="w-3 h-3 text-indigo-600" />
                                  {orgNameMap.get(oid) ||
                                    (idx === 0 && u.organizationName ? u.organizationName : 'Assigned Org')}
                                </span>
                              )
                            )}
                            {assignedProjItems.map((projItem) =>
                              permissions?.canManageProjects && onNavigateToProjects ? (
                                <button
                                  key={projItem.id}
                                  type="button"
                                  onClick={() =>
                                    onNavigateToProjects(projItem.orgId, projItem.id)
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold transition"
                                  title="Open Project & Geographic Hierarchy"
                                >
                                  <FolderKanban className="w-3 h-3 text-emerald-600" />
                                  {projItem.name}
                                </button>
                              ) : (
                                <span
                                  key={projItem.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold"
                                >
                                  <FolderKanban className="w-3 h-3 text-emerald-600" />
                                  {projItem.name}
                                </span>
                              )
                            )}
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-blue-500" />
                              {u.role === 'field_worker' && u.assignedVillages.length > 0
                                ? `Edit: ${u.assignedVillages.join(', ')}`
                                : meta.permissions.canViewAllVillages ||
                                    u.assignedVillages.length === 0
                                  ? 'All Villages'
                                  : u.assignedVillages.join(', ')}
                            </span>
                          </div>
                          {memberGeoSummary && (
                            <p className="text-[10px] text-slate-500 flex items-center gap-1">
                              <GitBranch className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{memberGeoSummary}</span>
                            </p>
                          )}
                          <div className="pt-1">
                            <TeamPermissionBadges
                              role={u.role}
                              accessMode={u.accessMode}
                              assignedForms={u.assignedForms}
                              assignedThemes={u.assignedThemes}
                              viewForms={u.viewForms}
                              editForms={u.editForms}
                              hiddenForms={u.hiddenForms}
                              canCreateTempForms={u.canCreateTempForms}
                              canCreateFieldWorkers={u.canCreateFieldWorkers}
                              canAssignVillagesToFieldWorkers={
                                u.canAssignVillagesToFieldWorkers
                              }
                            />
                          </div>
                        </div>

                        {canEditThisUser && !isEditing && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => startEditingUser(u)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition"
                            >
                              {isTeamMemberVillagesOnlyMode
                                ? 'Assign Villages'
                                : 'Edit Access'}
                            </button>
                            {canToggleActiveUser && (
                              <button
                                onClick={() => handleToggleActive(u)}
                                disabled={savingUserId === u.id}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                                  u.isActive
                                    ? 'bg-rose-50 hover:bg-rose-100 text-rose-700'
                                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {u.isActive ? 'Suspend' : 'Activate'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {canEditThisUser && isEditing && (
                        <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                          {!isTeamMemberVillagesOnlyMode && (
                            <>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    Assign Role / Security Level
                                  </label>
                                  <select
                                    value={editRole}
                                    disabled={assignableRoles.length <= 1}
                                    onChange={(e) =>
                                      setEditRole(e.target.value as SecurityRole)
                                    }
                                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white disabled:bg-slate-100"
                                  >
                                    {assignableRoles.map((r) => (
                                      <option key={r} value={r}>
                                        {ROLE_HIERARCHY[r].shortLabel}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    State
                                  </label>
                                  <select
                                    value={editState}
                                    onChange={(e) => {
                                      setEditState(e.target.value);
                                      setEditDistrict('');
                                      setEditTehsil('');
                                      setEditBlock('');
                                      setEditCluster('');
                                      setEditGramPanchayat('');
                                    }}
                                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                                  >
                                    <option value="">All States</option>
                                    {editGeo.states.map((st) => (
                                      <option key={st} value={st}>
                                        {st}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                    District
                                  </label>
                                  <select
                                    value={editDistrict}
                                    onChange={(e) => {
                                      setEditDistrict(e.target.value);
                                      setEditTehsil('');
                                      setEditBlock('');
                                      setEditCluster('');
                                      setEditGramPanchayat('');
                                    }}
                                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                                  >
                                    <option value="">All Districts</option>
                                    {editGeo.districts.map((dist) => (
                                      <option key={dist} value={dist}>
                                        {dist}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              {editRole === 'team_member' ? (
                                <TeamWorkAssignmentTable
                                  compact
                                  rows={editWorkRows}
                                  onChangeRows={setEditWorkRows}
                                  capabilities={editWorkCaps}
                                  onChangeCapabilities={setEditWorkCaps}
                                />
                              ) : (
                                editRole !== 'admin' && (
                                  <TeamPermissionsFields
                                    compact
                                    accessMode={editAccessMode}
                                    onChangeAccessMode={setEditAccessMode}
                                    assignedForms={editAssignedForms}
                                    onChangeAssignedForms={setEditAssignedForms}
                                    assignedThemes={editAssignedThemes}
                                    onChangeAssignedThemes={setEditAssignedThemes}
                                  />
                                )
                              )}

                              {!isActorSingleOrgLocked &&
                                editRole !== 'admin' &&
                                organizations.length > 0 && (
                                  <div>
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                      <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                                        <Building2 className="w-3 h-3 text-indigo-600" />
                                        <span>
                                          Assigned Organizations (
                                          {editOrgIds.length > 0
                                            ? `${editOrgIds.length} selected`
                                            : actorOrgIds.length > 0
                                              ? `All ${organizations.length} assigned`
                                              : 'All Organizations'}
                                          )
                                        </span>
                                      </label>
                                      {organizations.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEditOrgIds(
                                              editOrgIds.length === organizations.length
                                                ? []
                                                : organizations.map((o) => o.id)
                                            )
                                          }
                                          className="text-[10px] font-semibold text-indigo-600 hover:text-indigo-800"
                                        >
                                          {editOrgIds.length === organizations.length
                                            ? 'Clear'
                                            : 'Select All'}
                                        </button>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {actorOrgIds.length === 0 && (
                                        <button
                                          type="button"
                                          onClick={() => setEditOrgIds([])}
                                          className={`px-2 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                                            editOrgIds.length === 0
                                              ? 'bg-slate-800 text-white border-slate-800'
                                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                          }`}
                                        >
                                          {editOrgIds.length === 0 && <Check className="w-3 h-3" />}
                                          <span>All Organizations</span>
                                        </button>
                                      )}
                                      {organizations.map((org) => {
                                        const selected = editOrgIds.includes(org.id);
                                        return (
                                          <button
                                            key={org.id}
                                            type="button"
                                            onClick={() =>
                                              toggleOrgSelection(
                                                editOrgIds,
                                                setEditOrgIds,
                                                editProjectIds,
                                                setEditProjectIds,
                                                org.id,
                                                (orgState, orgDist) => {
                                                  if (!editState && orgState) setEditState(orgState);
                                                  if (!editDistrict && orgDist) setEditDistrict(orgDist);
                                                }
                                              )
                                            }
                                            className={`px-2 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                                              selected
                                                ? 'bg-indigo-600 text-white border-indigo-600'
                                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                            }`}
                                          >
                                            {selected && <Check className="w-3 h-3" />}
                                            <span>
                                              {org.name} ({org.code})
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                              {(isProjectScopedActor ||
                                editRole === 'project_manager' ||
                                editRole === 'team_member' ||
                                editRole === 'field_worker') &&
                                editAvailableProjects.length > 0 && (
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 flex items-center gap-1">
                                      <FolderKanban className="w-3 h-3 text-emerald-600" />
                                      <span>
                                        Assigned Projects ({editProjectIds.length} selected — synced with Project Team)
                                      </span>
                                    </label>
                                    <div className="flex flex-wrap gap-1.5">
                                      {editAvailableProjects.map((p) => {
                                        const selected = editProjectIds.includes(p.id);
                                        const orgTag =
                                          organizations.length > 1 && p.organizationId
                                            ? orgNameMap.get(p.organizationId) || p.organizationName
                                            : '';
                                        const locCount = locationCountByProject.get(p.id) || 0;
                                        return (
                                          <button
                                            key={p.id}
                                            type="button"
                                            onClick={() =>
                                              toggleProjectSelection(
                                                editProjectIds,
                                                setEditProjectIds,
                                                p.id,
                                                {
                                                  currentOrgIds: editOrgIds,
                                                  setOrgIds: setEditOrgIds,
                                                  currentState: editState,
                                                  setState: setEditState,
                                                  currentDistrict: editDistrict,
                                                  setDistrict: setEditDistrict,
                                                  resetSubGeo: () => {
                                                    setEditTehsil('');
                                                    setEditBlock('');
                                                    setEditCluster('');
                                                    setEditGramPanchayat('');
                                                  },
                                                }
                                              )
                                            }
                                            className={`px-2 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                                              selected
                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                            }`}
                                          >
                                            {selected && <Check className="w-3 h-3" />}
                                            {p.name}
                                            {orgTag ? ` · ${orgTag}` : ''}
                                            {locCount > 0 ? ` (${locCount} loc)` : ''}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                            </>
                          )}

                          {(isProjectScopedActor ||
                            editRole === 'project_manager' ||
                            editRole === 'team_member' ||
                            editRole === 'field_worker') && (
                            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                                  <GitBranch className="w-3 h-3 text-blue-600" />
                                  {editRole === 'field_worker'
                                    ? `Geographic Hierarchy & Assigned Editable Villages (${editVillages.length} selected)`
                                    : `Geographic Hierarchy & Assigned Villages (${editVillages.length} selected)`}
                                </span>
                                <div className="flex items-center gap-2 text-[11px]">
                                  {editGeo.villages.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditVillages((prev) =>
                                          uniqueHierarchyValues([...prev, ...editGeo.villages])
                                        )
                                      }
                                      className="text-blue-600 hover:underline font-semibold"
                                    >
                                      Select Filtered ({editGeo.villages.length})
                                    </button>
                                  )}
                                  {editVillages.length > 0 && (
                                    <>
                                      <span className="text-slate-300">|</span>
                                      <button
                                        type="button"
                                        onClick={() => setEditVillages([])}
                                        className="text-slate-500 hover:underline font-semibold"
                                      >
                                        Clear
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <select
                                  value={editTehsil}
                                  onChange={(e) => {
                                    setEditTehsil(e.target.value);
                                    setEditBlock('');
                                    setEditCluster('');
                                    setEditGramPanchayat('');
                                  }}
                                  className="px-2 py-1 border border-slate-200 rounded text-[11px] bg-white"
                                >
                                  <option value="">All Tehsils</option>
                                  {editGeo.tehsils.map((t) => (
                                    <option key={t} value={t}>
                                      {t}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={editBlock}
                                  onChange={(e) => {
                                    setEditBlock(e.target.value);
                                    setEditCluster('');
                                    setEditGramPanchayat('');
                                  }}
                                  className="px-2 py-1 border border-slate-200 rounded text-[11px] bg-white"
                                >
                                  <option value="">All Blocks</option>
                                  {editGeo.blocks.map((b) => (
                                    <option key={b} value={b}>
                                      {b}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={editCluster}
                                  onChange={(e) => {
                                    setEditCluster(e.target.value);
                                    setEditGramPanchayat('');
                                  }}
                                  className="px-2 py-1 border border-slate-200 rounded text-[11px] bg-white"
                                >
                                  <option value="">All Clusters</option>
                                  {editGeo.clusters.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  value={editGramPanchayat}
                                  onChange={(e) => setEditGramPanchayat(e.target.value)}
                                  className="px-2 py-1 border border-slate-200 rounded text-[11px] bg-white"
                                >
                                  <option value="">All GPs</option>
                                  {editGeo.gramPanchayats.map((gp) => (
                                    <option key={gp} value={gp}>
                                      {gp}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                {Array.from(
                                  new Set([...editGeo.villages, ...editVillages])
                                ).map((v) => {
                                  const selected = editVillages.some(
                                    (item) => item.toLowerCase() === v.toLowerCase()
                                  );
                                  return (
                                    <button
                                      key={v}
                                      type="button"
                                      onClick={() =>
                                        toggleSelection(editVillages, setEditVillages, v, true)
                                      }
                                      className={`px-2 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                                        selected
                                          ? 'bg-blue-600 text-white border-blue-600'
                                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                      }`}
                                    >
                                      {selected && <Check className="w-3 h-3" />}
                                      {v}
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="flex items-center gap-2 mt-2">
                                <input
                                  type="text"
                                  value={editCustomVillage}
                                  onChange={(e) => setEditCustomVillage(e.target.value)}
                                  placeholder="Add another village..."
                                  className="flex-1 px-2 py-1 border border-slate-200 rounded text-xs bg-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!editCustomVillage.trim()) return;
                                    toggleSelection(
                                      editVillages,
                                      setEditVillages,
                                      editCustomVillage.trim(),
                                      true
                                    );
                                    setEditCustomVillage('');
                                  }}
                                  className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-xs font-semibold"
                                >
                                  + Add
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setEditingUserId(null)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={savingUserId === u.id}
                              onClick={() => handleSaveUserEdit(u)}
                              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {isTeamMemberVillagesOnlyMode
                                ? 'Save Assigned Villages'
                                : 'Save Changes'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
                )}
              </div>
            </div>

            {/* Pending Pre-Authorized Invitations */}
            {filteredInvitations.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 mb-1">
                  Pre-Authorized Role Invitations ({filteredInvitations.length}
                  {hasActiveDirectoryFilter ? ` / ${invitations.length}` : ''})
                </h3>
                <p className="text-[11px] text-slate-500 mb-4">
                  Automatically applied the moment these users sign in and synced with their assigned Project Team(s).
                </p>
                <div className="space-y-2.5">
                  {filteredInvitations.map((inv) => {
                    const meta = getRoleMetadata(inv.role);
                    const invOrgIds = getEffectiveAssignedOrgIds(inv);
                    const invProjItems = (inv.assignedProjectIds || []).map((pid) => ({
                      id: pid,
                      name: projectNameMap.get(pid) || pid,
                      orgId: projectById.get(pid)?.organizationId || undefined,
                    }));
                    const invGeoSummary = summarizeMemberHierarchy(
                      inv.assignedProjectIds || [],
                      inv.assignedVillages || []
                    );
                    return (
                      <div
                        key={inv.id}
                        className="p-3.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-800">
                              {inv.email}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeColor}`}
                            >
                              {meta.shortLabel}
                            </span>
                            {inv.displayName && (
                              <span className="text-[11px] text-slate-500">
                                {inv.displayName}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            {(inv.districtName || inv.stateName) && (
                              <span>
                                {[inv.districtName, inv.stateName].filter(Boolean).join(', ')}
                              </span>
                            )}
                            {invOrgIds.map((oid, idx) =>
                              permissions?.canManageProjects && onNavigateToProjects ? (
                                <button
                                  key={oid}
                                  type="button"
                                  onClick={() => onNavigateToProjects(oid, undefined)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-semibold text-[10px] transition"
                                >
                                  <Building2 className="w-2.5 h-2.5" />
                                  {orgNameMap.get(oid) ||
                                    (idx === 0 && inv.organizationName ? inv.organizationName : oid)}
                                </button>
                              ) : (
                                <span
                                  key={oid}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold text-[10px]"
                                >
                                  <Building2 className="w-2.5 h-2.5" />
                                  {orgNameMap.get(oid) ||
                                    (idx === 0 && inv.organizationName ? inv.organizationName : oid)}
                                </span>
                              )
                            )}
                            {invProjItems.map((projItem) =>
                              permissions?.canManageProjects && onNavigateToProjects ? (
                                <button
                                  key={projItem.id}
                                  type="button"
                                  onClick={() =>
                                    onNavigateToProjects(projItem.orgId, projItem.id)
                                  }
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-semibold text-[10px] transition"
                                >
                                  <FolderKanban className="w-2.5 h-2.5" />
                                  {projItem.name}
                                </button>
                              ) : (
                                <span
                                  key={projItem.id}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-[10px]"
                                >
                                  <FolderKanban className="w-2.5 h-2.5" />
                                  {projItem.name}
                                </span>
                              )
                            )}
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-blue-500" />
                              {inv.assignedVillages.length === 0
                                ? 'All Villages'
                                : inv.assignedVillages.join(', ')}
                            </span>
                          </div>
                          {invGeoSummary && (
                            <p className="text-[10px] text-slate-500 flex items-center gap-1">
                              <GitBranch className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{invGeoSummary}</span>
                            </p>
                          )}
                          <div className="pt-1">
                            <TeamPermissionBadges
                              role={inv.role}
                              accessMode={inv.accessMode}
                              assignedForms={inv.assignedForms}
                              assignedThemes={inv.assignedThemes}
                              viewForms={inv.viewForms}
                              editForms={inv.editForms}
                              hiddenForms={inv.hiddenForms}
                              canCreateTempForms={inv.canCreateTempForms}
                              canCreateFieldWorkers={inv.canCreateFieldWorkers}
                              canAssignVillagesToFieldWorkers={
                                inv.canAssignVillagesToFieldWorkers
                              }
                            />
                          </div>
                        </div>
                        {profile &&
                          canManageTargetRole(profile.role, inv.role, profile) &&
                          !isTeamMemberVillagesOnlyMode && (
                            <button
                              onClick={() => handleDeleteInvitation(inv.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition shrink-0"
                              title="Remove invitation"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: DEDICATED LEVEL 2.1 TEAM MEMBER WORK ASSIGNMENT TABLE */}
      {subTab === 'work_assignment' && canManageWorkAssignmentTab && (
        <div className="bg-white rounded-xl border border-cyan-200 overflow-hidden shadow-sm">
          <div className="p-5 border-b border-cyan-100 bg-gradient-to-r from-cyan-50/80 to-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-cyan-100 text-cyan-800 border border-cyan-200 text-[10px] font-bold">
                  Level 2.1
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  Team Member Work Assignment Overview
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Assign multiple Themes and Theme-filtered Forms with checkboxes for Form View, Form Edit/Fill, Form Hide, Create Temporary Form, Create Field Worker, and Assign Village to Field Worker.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setInviteRole('team_member');
                setSubTab('team');
              }}
              className="px-3.5 py-2 bg-cyan-700 hover:bg-cyan-800 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              + Add Team Member (L2.1)
            </button>
          </div>

          {filteredTeamMemberEntries.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <ClipboardList className="w-8 h-8 text-cyan-500 mx-auto" />
              <p className="text-xs font-semibold text-slate-700">
                {hasActiveDirectoryFilter
                  ? 'No Level 2.1 Team Members match the current Organization / Project filter.'
                  : 'No Level 2.1 Team Members assigned yet.'}
              </p>
              <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                Click &quot;+ Add Team Member (L2.1)&quot; above to create a Team Member and configure their Theme, Form, View/Edit/Hide, and delegated permissions.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[1040px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-700">
                    <th className="py-3 px-3 font-bold">Team Member (L2.1)</th>
                    <th className="py-3 px-3 font-bold">Assigned Theme</th>
                    <th className="py-3 px-3 font-bold">Assigned Form</th>
                    <th className="py-3 px-2 font-bold text-center">Form View</th>
                    <th className="py-3 px-2 font-bold text-center">Form Edit / Fill</th>
                    <th className="py-3 px-2 font-bold text-center">Form Hide</th>
                    <th className="py-3 px-2 font-bold text-center">Create Temp Form</th>
                    <th className="py-3 px-2 font-bold text-center">Create Field Worker</th>
                    <th className="py-3 px-2 font-bold text-center">Assign Village to FW</th>
                    <th className="py-3 px-3 font-bold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTeamMemberEntries.map((entry) => {
                    const isEditing = waEditingKey === entry.key;
                    const themeNames = entry.assignedThemes.map(
                      (id) => THEME_LABELS.get(id) || id
                    );
                    const formNames = entry.assignedForms.map(
                      (k) => FORM_SHORT_LABELS.get(k) || k
                    );
                    return (
                      <React.Fragment key={entry.key}>
                        <tr className="hover:bg-slate-50/80 align-top">
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-900">{entry.name}</div>
                            <div className="text-[11px] text-slate-500">{entry.email}</div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {entry.kind === 'invitation' && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-bold">
                                  Pending Invite
                                </span>
                              )}
                              {entry.assignedOrganizationIds.map((oid) =>
                                permissions?.canManageProjects && onNavigateToProjects ? (
                                  <button
                                    key={oid}
                                    type="button"
                                    onClick={() => onNavigateToProjects(oid, undefined)}
                                    className="px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[9px] font-semibold transition"
                                  >
                                    {orgNameMap.get(oid) || oid}
                                  </button>
                                ) : (
                                  <span
                                    key={oid}
                                    className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-semibold"
                                  >
                                    {orgNameMap.get(oid) || oid}
                                  </span>
                                )
                              )}
                              {entry.assignedProjectIds.map((pid) =>
                                permissions?.canManageProjects && onNavigateToProjects ? (
                                  <button
                                    key={pid}
                                    type="button"
                                    onClick={() =>
                                      onNavigateToProjects(
                                        projectById.get(pid)?.organizationId || undefined,
                                        pid
                                      )
                                    }
                                    className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[9px] font-semibold transition"
                                  >
                                    {projectNameMap.get(pid) || pid}
                                  </button>
                                ) : (
                                  <span
                                    key={pid}
                                    className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-semibold"
                                  >
                                    {projectNameMap.get(pid) || pid}
                                  </span>
                                )
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 max-w-[180px]">
                            {themeNames.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {themeNames.map((t) => (
                                  <span
                                    key={t}
                                    className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-medium"
                                  >
                                    {t}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">All Themes</span>
                            )}
                          </td>
                          <td className="py-3 px-3 max-w-[200px]">
                            {formNames.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {formNames.slice(0, 4).map((f) => (
                                  <span
                                    key={f}
                                    className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-medium"
                                  >
                                    {f}
                                  </span>
                                ))}
                                {formNames.length > 4 && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                    +{formNames.length - 4} more
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">All Forms</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center">
                            {entry.viewForms.length > 0 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
                                {entry.viewForms.length}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center">
                            {entry.editForms.length > 0 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                {entry.editForms.length}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center">
                            {entry.hiddenForms.length > 0 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                                {entry.hiddenForms.length}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center">
                            {entry.canCreateTempForms ? (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-50 text-emerald-600">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-400">
                                <X className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center">
                            {entry.canCreateFieldWorkers ? (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-50 text-emerald-600">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-400">
                                <X className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center">
                            {entry.canAssignVillagesToFieldWorkers ? (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-50 text-emerald-600">
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-400">
                                <X className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) {
                                  setWaEditingKey(null);
                                } else {
                                  const built = buildWorkAssignmentFromProfile(entry);
                                  setWaRows(built.rows);
                                  setWaCaps(built.capabilities);
                                  setWaEditingKey(entry.key);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 text-[11px] font-semibold inline-flex items-center gap-1 transition"
                            >
                              <Edit2 className="w-3 h-3" />
                              {isEditing ? 'Close' : 'Assign Work'}
                            </button>
                          </td>
                        </tr>
                        {isEditing && (
                          <tr className="bg-cyan-50/40">
                            <td colSpan={10} className="p-4">
                              <div className="space-y-3">
                                <TeamWorkAssignmentTable
                                  rows={waRows}
                                  onChangeRows={setWaRows}
                                  capabilities={waCaps}
                                  onChangeCapabilities={setWaCaps}
                                />
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setWaEditingKey(null)}
                                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={waSavingKey === entry.key}
                                    onClick={() => void handleSaveWorkAssignmentEntry(entry)}
                                    className="px-4 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-800 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    {waSavingKey === entry.key
                                      ? 'Saving...'
                                      : 'Save Work Assignment'}
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: 5-LEVEL PERMISSION MATRIX */}
      {subTab === 'matrix' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="p-5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">
              5-Tier Security Capability Matrix (Including Level 2.1 Team Member)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Every permission below is enforced directly by Firebase Cloud Firestore Security Rules. Level 2.1 Team Member capabilities marked &quot;By Table&quot; are controlled per member via the Project Manager&apos;s Work Assignment Table.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-bold">Capability</th>
                  {SECURITY_ROLES.map((r) => (
                    <th key={r} className="py-3 px-4 font-bold text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[10px] ${ROLE_HIERARCHY[r].badgeColor}`}
                      >
                        {ROLE_HIERARCHY[r].shortLabel}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  {
                    label: 'Create & Manage Multiple Organizations (Isolated Records)',
                    key: 'canManageOrganizations' as const,
                    l21Configurable: false,
                  },
                  {
                    label: 'View Records Across All Villages in Assigned Project(s)',
                    key: 'canViewAllVillages' as const,
                    l21Configurable: false,
                  },
                  {
                    label: 'Register Beneficiaries & Submit Forms (Per-Form Edit/View/Hide for L2.1)',
                    key: 'canCreateRecords' as const,
                    l21Configurable: true,
                  },
                  {
                    label: 'Edit Forms for Assigned Village(s) / Assigned Forms',
                    key: 'canEditOwnRecords' as const,
                    l21Configurable: true,
                  },
                  {
                    label: 'Edit Any Record Across All Villages in Project Scope',
                    key: 'canEditAnyRecord' as const,
                    l21Configurable: true,
                  },
                  {
                    label: 'Delete Erroneous Records',
                    key: 'canDeleteRecords' as const,
                    l21Configurable: false,
                  },
                  {
                    label: 'Manage Multiple Projects & Tehsil/Block/Cluster/Village Setup',
                    key: 'canManageProjects' as const,
                    l21Configurable: false,
                  },
                  {
                    label: 'Create Team Members (L2.1) & Manage Project Team',
                    key: 'canManageFieldWorkers' as const,
                    l21Configurable: true,
                  },
                  {
                    label: 'Create Field Worker',
                    key: 'canCreateFieldWorker' as const,
                    l21Configurable: true,
                  },
                  {
                    label: 'Assign Village to Field Worker',
                    key: 'canAssignVillageToFieldWorker' as const,
                    l21Configurable: true,
                  },
                  {
                    label: 'Design, Archive & Manage Project-Specific Temporary Forms',
                    key: 'canDesignTempForms' as const,
                    l21Configurable: true,
                  },
                  {
                    label: 'Export Module CSV Reports',
                    key: 'canExportData' as const,
                    l21Configurable: false,
                  },
                  {
                    label: 'Download Master Database Backup',
                    key: 'canBackupDatabase' as const,
                    l21Configurable: false,
                  },
                  {
                    label: 'View Audit Logs & Full Team Directory',
                    key: 'canViewAuditLogs' as const,
                    l21Configurable: false,
                  },
                  {
                    label: 'Assign Project Managers & Modify Any User Security Level',
                    key: 'canManageUsers' as const,
                    l21Configurable: false,
                  },
                  {
                    label: 'Populate Initial Demo Data',
                    key: 'canSeedOrReset' as const,
                    l21Configurable: false,
                  },
                ].map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-800">{row.label}</td>
                    {SECURITY_ROLES.map((r) => {
                      const allowed = ROLE_HIERARCHY[r].permissions[row.key];
                      if (r === 'team_member' && row.l21Configurable) {
                        return (
                          <td key={r} className="py-3 px-4 text-center">
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-cyan-50 text-cyan-800 border border-cyan-200 text-[10px] font-bold">
                              By Table
                            </span>
                          </td>
                        );
                      }
                      return (
                        <td key={r} className="py-3 px-4 text-center">
                          {allowed ? (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-50 text-emerald-600">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-400">
                              <X className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: SECURITY AUDIT LOGS */}
      {subTab === 'audit' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="p-5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">
              Recent Security &amp; Data Audit Trail
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable Cloud Firestore audit record of data changes and security level updates.
            </p>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400">
              No audit entries recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-4 font-bold">Time</th>
                    <th className="py-2.5 px-4 font-bold">User &amp; Role</th>
                    <th className="py-2.5 px-4 font-bold">Action</th>
                    <th className="py-2.5 px-4 font-bold">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => {
                    const meta = getRoleMetadata(log.actorRole);
                    return (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-800">{log.actorEmail}</div>
                          <span
                            className={`inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded border ${meta.badgeColor}`}
                          >
                            {meta.shortLabel}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                            {log.action}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">{log.summary}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
