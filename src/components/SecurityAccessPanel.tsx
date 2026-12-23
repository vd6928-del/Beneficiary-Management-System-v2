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
  UserX,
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
  Power,
  FileCheck2,
  FileX2,
} from 'lucide-react';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import {
  ASSIGNABLE_FORMS,
  ROLE_HIERARCHY,
  SECURITY_ROLES,
  buildWorkAssignmentFromProfile,
  canControlDataEntryForTarget,
  canControlTeamMemberAccess,
  canManageTargetRole,
  compileWorkAssignmentPayload,
  createEmptyWorkAssignmentRow,
  expandLegacyFormKeys,
  getAssignableRoles,
  getEffectiveAssignedOrgIds,
  getHighestRoleFromAssignments,
  getRoleMetadata,
  hasRoleInProfileOrScopes,
  isSameAccountIdentity,
  sanitizeScopedRoleAssignments,
  type AccessMode,
  type ScopedRoleAssignment,
  type SecurityRole,
  type TeamWorkAssignmentRow,
  type TeamWorkCapabilities,
} from '../lib/roles';
import { FORM_CATEGORIES } from '../data/formCategories';
import { dedupeInEntryOrder, sortByEntryOrder } from '../lib/geoHierarchy';
import {
  type AuditLogEntry,
  type RoleInvitation,
  type UserProfile,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { useToast } from '../contexts/ToastContext';
import {
  APP_OWNER_EMAIL,
  deleteRoleInvitationById,
  inviteOrUpdateUserRole,
  isAppOwnerUser,
  listAuditLogsForActor,
  listInvitationsForActor,
  listUsersForActor,
  recordAuditLog,
  resolveTenantAdminUid,
  updateTeamMemberAccessControls,
  updateUserSecurityProfile,
} from '../db/users';
import { syncUserAssignmentToProjectTeams } from '../db/projects';
import { formatApiUserMessage } from '../lib/firebase';
import {
  TeamPermissionBadges,
  TeamPermissionsFields,
} from './TeamPermissionsFields';
import { TeamWorkAssignmentTable } from './TeamWorkAssignmentTable';
import {
  OrganizationSelectionTable,
  ProjectSelectionTable,
  RoleAssignmentTable,
  ScopedRoleAssignmentsTable,
  VillageAssignmentTable,
  type VillageHierarchyItem,
} from './SecurityAssignmentTables';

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

function generateUnassignMathCaptcha(): { expression: string; answer: number } {
  const opIndex = Math.floor(Math.random() * 3);
  if (opIndex === 0) {
    const a = Math.floor(Math.random() * 15) + 5;
    const b = Math.floor(Math.random() * 12) + 3;
    return { expression: `${a} + ${b}`, answer: a + b };
  }
  if (opIndex === 1) {
    const a = Math.floor(Math.random() * 15) + 12;
    const b = Math.floor(Math.random() * 10) + 2;
    return { expression: `${a} - ${b}`, answer: a - b };
  }
  const a = Math.floor(Math.random() * 8) + 2;
  const b = Math.floor(Math.random() * 7) + 2;
  return { expression: `${a} × ${b}`, answer: a * b };
}

export interface SecurityAccessPanelProps {
  mode?: 'security' | 'directory';
  initialOrgFilter?: string;
  initialProjectFilter?: string;
  onNavigateToProjects?: (orgId?: string, projectId?: string) => void;
  onNavigateToUserDirectory?: (orgId?: string, projectId?: string) => void;
}

export default function SecurityAccessPanel({
  mode = 'security',
  initialOrgFilter,
  initialProjectFilter,
  onNavigateToProjects,
  onNavigateToUserDirectory,
}: SecurityAccessPanelProps = {}) {
  const isDirectoryMode = mode === 'directory';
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
  const isTeamMemberMode = profile?.role === 'team_member';
  const isTeamMemberDelegatedMode = Boolean(
    profile?.role === 'team_member' &&
      (profile.canCreateFieldWorkers || profile.canAssignVillagesToFieldWorkers)
  );
  const isTeamMemberVillagesOnlyMode = Boolean(
    profile?.role === 'team_member' &&
      !profile.canCreateFieldWorkers &&
      profile.canAssignVillagesToFieldWorkers
  );
  const isProjectScopedActor = isPmScopedMode || isTeamMemberMode;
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
  const canViewAuditLogs = Boolean(
    permissions?.canViewAuditLogs || permissions?.canViewProjectAuditAndTeam
  );
  const tenantAdminUid = profile ? resolveTenantAdminUid(profile) : '';

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invitations, setInvitations] = useState<RoleInvitation[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();
  const [statusMessage, setInlineStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const setStatusMessage = useCallback(
    (next: { type: 'success' | 'error'; text: string } | null) => {
      if (next && next.type === 'success') {
        setInlineStatusMessage(null);
        showToast('success', next.text);
        return;
      }
      setInlineStatusMessage(next);
    },
    [showToast]
  );

  // Sub-tab inside Security Panel
  const [subTab, setSubTab] = useState<'team' | 'work_assignment' | 'matrix' | 'audit'>(
    'team'
  );

  // Directory filters linked with Organizations, Projects & Geographic Hierarchy
  const [filterOrgId, setFilterOrgId] = useState<string>(initialOrgFilter || 'ALL');
  const [filterProjectId, setFilterProjectId] = useState<string>(initialProjectFilter || 'ALL');
  const [filterRole, setFilterRole] = useState<'ALL' | SecurityRole>('ALL');
  const [filterSearch, setFilterSearch] = useState<string>('');
  const [directoryViewTab, setDirectoryViewTab] = useState<
    'all' | 'registered' | 'invitations'
  >('all');
  const [unassignTarget, setUnassignTarget] = useState<
    | { type: 'user'; user: UserProfile }
    | { type: 'invitation'; invitation: RoleInvitation }
    | null
  >(null);
  const [unassignCaptcha, setUnassignCaptcha] = useState<{ expression: string; answer: number }>(
    () => generateUnassignMathCaptcha()
  );
  const [unassignCaptchaInput, setUnassignCaptchaInput] = useState('');
  const [unassignCaptchaError, setUnassignCaptchaError] = useState<string | null>(null);
  const [unassigningKey, setUnassigningKey] = useState<string | null>(null);

  useEffect(() => {
    if (unassignTarget) {
      setUnassignCaptcha(generateUnassignMathCaptcha());
      setUnassignCaptchaInput('');
      setUnassignCaptchaError(null);
    }
  }, [unassignTarget]);

  const isUnassignCaptchaSolved =
    unassignCaptchaInput.trim() !== '' &&
    /^-?\d+$/.test(unassignCaptchaInput.trim()) &&
    Number(unassignCaptchaInput.trim()) === unassignCaptcha.answer;

  const [pendingAccessAction, setPendingAccessAction] = useState<
    | { kind: 'portal'; user: UserProfile; nextActive: boolean }
    | { kind: 'data_entry'; user: UserProfile; nextAccessMode: AccessMode }
    | null
  >(null);
  const [accessCaptcha, setAccessCaptcha] = useState<{ expression: string; answer: number }>(
    () => generateUnassignMathCaptcha()
  );
  const [accessCaptchaInput, setAccessCaptchaInput] = useState('');
  const [accessCaptchaError, setAccessCaptchaError] = useState<string | null>(null);

  useEffect(() => {
    if (pendingAccessAction) {
      setAccessCaptcha(generateUnassignMathCaptcha());
      setAccessCaptchaInput('');
      setAccessCaptchaError(null);
    }
  }, [pendingAccessAction]);

  const isAccessCaptchaSolved =
    accessCaptchaInput.trim() !== '' &&
    /^-?\d+$/.test(accessCaptchaInput.trim()) &&
    Number(accessCaptchaInput.trim()) === accessCaptcha.answer;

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
  const [inviteViewForms, setInviteViewForms] = useState<string[]>([]);
  const [inviteEditForms, setInviteEditForms] = useState<string[]>([]);
  const [inviteWorkRows, setInviteWorkRows] = useState<TeamWorkAssignmentRow[]>(() => [
    createEmptyWorkAssignmentRow(0),
  ]);
  const [inviteWorkCaps, setInviteWorkCaps] =
    useState<TeamWorkCapabilities>(EMPTY_CAPABILITIES);
  const [inviteOrgIds, setInviteOrgIds] = useState<string[]>(
    isActorSingleOrgLocked ? actorOrgIds : []
  );
  const [inviteProjectIds, setInviteProjectIds] = useState<string[]>([]);
  const [inviteScopedRoles, setInviteScopedRoles] = useState<ScopedRoleAssignment[]>([]);
  const [inviteState, setInviteState] = useState('');
  const [inviteDistrict, setInviteDistrict] = useState('');
  const [inviteTehsil, setInviteTehsil] = useState('');
  const [inviteBlock, setInviteBlock] = useState('');
  const [inviteCluster, setInviteCluster] = useState('');
  const [inviteGramPanchayat, setInviteGramPanchayat] = useState('');
  const [inviteVillages, setInviteVillages] = useState<string[]>([]);
  const [savingInvite, setSavingInvite] = useState(false);

  // Editing existing user's role, permissions, project, village & organization scope
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<SecurityRole>('field_worker');
  const [editAccessMode, setEditAccessMode] = useState<AccessMode>('edit');
  const [editAssignedForms, setEditAssignedForms] = useState<string[]>([]);
  const [editAssignedThemes, setEditAssignedThemes] = useState<string[]>([]);
  const [editViewForms, setEditViewForms] = useState<string[]>([]);
  const [editEditForms, setEditEditForms] = useState<string[]>([]);
  const [editWorkRows, setEditWorkRows] = useState<TeamWorkAssignmentRow[]>(() => [
    createEmptyWorkAssignmentRow(0),
  ]);
  const [editWorkCaps, setEditWorkCaps] =
    useState<TeamWorkCapabilities>(EMPTY_CAPABILITIES);
  const [editOrgIds, setEditOrgIds] = useState<string[]>([]);
  const [editProjectIds, setEditProjectIds] = useState<string[]>([]);
  const [editScopedRoles, setEditScopedRoles] = useState<ScopedRoleAssignment[]>([]);
  const [editState, setEditState] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editTehsil, setEditTehsil] = useState('');
  const [editBlock, setEditBlock] = useState('');
  const [editCluster, setEditCluster] = useState('');
  const [editGramPanchayat, setEditGramPanchayat] = useState('');
  const [editVillages, setEditVillages] = useState<string[]>([]);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  // Editing pending pre-authorized role invitation (Role, Orgs, Projects & Scoped Org/Project Roles)
  const [editingInvId, setEditingInvId] = useState<string | null>(null);
  const [editInvRole, setEditInvRole] = useState<SecurityRole>('field_worker');
  const [editInvAccessMode, setEditInvAccessMode] = useState<AccessMode>('edit');
  const [editInvOrgIds, setEditInvOrgIds] = useState<string[]>([]);
  const [editInvProjectIds, setEditInvProjectIds] = useState<string[]>([]);
  const [editInvScopedRoles, setEditInvScopedRoles] = useState<ScopedRoleAssignment[]>([]);
  const [savingInvId, setSavingInvId] = useState<string | null>(null);

  // Inline editor inside dedicated Level 2.1 Work Assignment Tab (Role, Theme/Form, and Villages)
  const [waEditingKey, setWaEditingKey] = useState<string | null>(null);
  const [waRole, setWaRole] = useState<SecurityRole>('team_member');
  const [waRows, setWaRows] = useState<TeamWorkAssignmentRow[]>(() => [
    createEmptyWorkAssignmentRow(0),
  ]);
  const [waCaps, setWaCaps] = useState<TeamWorkCapabilities>(EMPTY_CAPABILITIES);
  const [waVillages, setWaVillages] = useState<string[]>([]);
  const [waTehsil, setWaTehsil] = useState('');
  const [waBlock, setWaBlock] = useState('');
  const [waCluster, setWaCluster] = useState('');
  const [waGramPanchayat, setWaGramPanchayat] = useState('');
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
          ? listAuditLogsForActor(profile, tenantAdminUid, 100)
          : Promise.resolve([] as AuditLogEntry[]),
      ]);
      setUsers(userList);
      setInvitations(invitationList);
      setAuditLogs(logsList);
    } catch (err: unknown) {
      console.error('Failed to load security data:', err);
      setStatusMessage({
        type: 'error',
        text: formatApiUserMessage(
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

  const editInvAvailableProjects = useMemo(() => {
    if (editInvOrgIds.length === 0) return accessibleProjects;
    const allowedOrgs = new Set(editInvOrgIds);
    return accessibleProjects.filter(
      (p) => p.organizationId && allowedOrgs.has(p.organizationId)
    );
  }, [accessibleProjects, editInvOrgIds]);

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

      const matchingVillageRows = baseRows.filter(
        (r) =>
          eq(r.tehsil, params.tehsil) &&
          eq(r.block, params.block) &&
          eq(r.cluster, params.cluster) &&
          eq(r.gramPanchayat, params.gramPanchayat)
      );
      const filteredVillages = matchingVillageRows.map((r) => r.village);

      const hasSubFilter = Boolean(
        params.tehsil || params.block || params.cluster || params.gramPanchayat
      );
      const villages = uniqueHierarchyValues(
        filteredVillages.length > 0 || hasSubFilter || params.projectIds.length > 0
          ? filteredVillages
          : allVillages
      );

      const villageItemMap = new Map<string, VillageHierarchyItem>();
      for (const r of matchingVillageRows) {
        const clean = r.village.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (!villageItemMap.has(key)) {
          villageItemMap.set(key, {
            village: clean,
            gramPanchayat: r.gramPanchayat,
            cluster: r.cluster,
            block: r.block,
            tehsil: r.tehsil,
            district: r.district,
            state: r.state,
            source: useProjectLocs ? 'Project' : 'Directory',
          });
        }
      }
      if (villageItemMap.size === 0 && !hasSubFilter && params.projectIds.length === 0) {
        for (const fallbackVillage of villages) {
          const key = fallbackVillage.toLowerCase();
          if (!villageItemMap.has(key)) {
            villageItemMap.set(key, {
              village: fallbackVillage,
              source: 'Directory',
            });
          }
        }
      }
      const villageItems = Array.from(villageItemMap.values());

      return {
        states,
        districts,
        tehsils,
        blocks,
        clusters,
        gramPanchayats,
        villages,
        villageItems,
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
        role: u.role,
        name: u.displayName || u.email,
        email: u.email,
        isActive: u.isActive,
        stateName: u.stateName || '',
        districtName: u.districtName || '',
        assignedOrganizationIds: getEffectiveAssignedOrgIds(u),
        assignedProjectIds: u.assignedProjectIds || [],
        assignedVillages: u.assignedVillages || [],
        assignedThemes: u.assignedThemes || [],
        assignedForms: expandLegacyFormKeys(u.assignedForms || []),
        viewForms: expandLegacyFormKeys(u.viewForms || []),
        editForms: expandLegacyFormKeys(u.editForms || []),
        hiddenForms: expandLegacyFormKeys(u.hiddenForms || []),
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
        role: inv.role,
        name: inv.displayName || inv.email,
        email: inv.email,
        isActive: true,
        stateName: inv.stateName || '',
        districtName: inv.districtName || '',
        assignedOrganizationIds: getEffectiveAssignedOrgIds(inv),
        assignedProjectIds: inv.assignedProjectIds || [],
        assignedVillages: inv.assignedVillages || [],
        assignedThemes: inv.assignedThemes || [],
        assignedForms: expandLegacyFormKeys(inv.assignedForms || []),
        viewForms: expandLegacyFormKeys(inv.viewForms || []),
        editForms: expandLegacyFormKeys(inv.editForms || []),
        hiddenForms: expandLegacyFormKeys(inv.hiddenForms || []),
        canCreateTempForms: Boolean(inv.canCreateTempForms),
        canCreateFieldWorkers: Boolean(inv.canCreateFieldWorkers),
        canAssignVillagesToFieldWorkers: Boolean(inv.canAssignVillagesToFieldWorkers),
        workAssignmentRows: inv.workAssignmentRows || [],
        accessMode: inv.accessMode,
      }));
    return [...activeUsers, ...pendingInvs];
  }, [users, invitations]);

  const activeWaEntry = useMemo(
    () => teamMemberEntries.find((e) => e.key === waEditingKey) || null,
    [teamMemberEntries, waEditingKey]
  );

  const waGeo = useMemo(
    () =>
      buildGeoHierarchyScope({
        orgIds: activeWaEntry?.assignedOrganizationIds || [],
        projectIds: activeWaEntry?.assignedProjectIds || [],
        state: activeWaEntry?.stateName || '',
        district: activeWaEntry?.districtName || '',
        tehsil: waTehsil,
        block: waBlock,
        cluster: waCluster,
        gramPanchayat: waGramPanchayat,
      }),
    [
      buildGeoHierarchyScope,
      activeWaEntry,
      waTehsil,
      waBlock,
      waCluster,
      waGramPanchayat,
    ]
  );

  const matchesDirectoryFilter = useCallback(
    (item: {
      displayName?: string;
      name?: string;
      email: string;
      role?: SecurityRole;
      scopedRoleAssignments?: ScopedRoleAssignment[];
      stateName?: string;
      districtName?: string;
      assignedVillages?: string[];
      assignedProjectIds?: string[];
      organizationId?: string | null;
      assignedOrganizationIds?: string[];
    }) => {
      if (filterRole !== 'ALL' && item.role) {
        const hasMatchingScopedRole = (item.scopedRoleAssignments || []).some(
          (a) => a.role === filterRole
        );
        if (item.role !== filterRole && !hasMatchingScopedRole) {
          return false;
        }
      }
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
          item.role ? getRoleMetadata(item.role).shortLabel : '',
          ...(item.scopedRoleAssignments || []).map((a) =>
            [
              getRoleMetadata(a.role).shortLabel,
              a.organizationId ? orgNameMap.get(a.organizationId) || a.organizationName || '' : '',
              a.projectId ? projectNameMap.get(a.projectId) || a.projectName || '' : '',
            ].join(' ')
          ),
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
    [
      filterRole,
      filterOrgId,
      filterProjectId,
      filterSearch,
      projectById,
      projectNameMap,
      orgNameMap,
    ]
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
    filterOrgId !== 'ALL' ||
    filterProjectId !== 'ALL' ||
    filterRole !== 'ALL' ||
    filterSearch.trim().length > 0;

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

  const projectOrgMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of projects) {
      if (p.organizationId) {
        map[p.id] = p.organizationId;
      }
    }
    return map;
  }, [projects]);

  const compileScopedRoleSave = (
    baseRole: SecurityRole,
    baseAccessMode: AccessMode,
    selectedOrgIds: string[],
    selectedProjectIds: string[],
    rawScopedRoles: ScopedRoleAssignment[]
  ) => {
    const enrichedScoped = sanitizeScopedRoleAssignments(
      rawScopedRoles.map((row) => {
        const proj = row.projectId ? projectById.get(row.projectId) : null;
        const resolvedOrgId = isActorSingleOrgLocked
          ? actorOrgIds[0] || ''
          : row.organizationId || proj?.organizationId || '';
        return {
          ...row,
          organizationId: resolvedOrgId,
          organizationName: resolvedOrgId
            ? orgNameMap.get(resolvedOrgId) || proj?.organizationName || row.organizationName || ''
            : '',
          projectName: row.projectId
            ? projectNameMap.get(row.projectId) || row.projectName || ''
            : '',
        };
      })
    ).filter((row) => !profile || canManageTargetRole(profile.role, row.role, profile));

    const effectiveRole: SecurityRole = getHighestRoleFromAssignments(
      baseRole,
      enrichedScoped,
      assignableRoles.length > 0 ? assignableRoles : undefined
    );

    const mergedSelectedOrgs = Array.from(
      new Set([
        ...selectedOrgIds,
        ...enrichedScoped.map((a) => a.organizationId).filter(Boolean),
        ...selectedProjectIds
          .map((pid) => projectById.get(pid)?.organizationId || '')
          .filter(Boolean),
      ])
    );

    const orgAssignment = resolveEffectiveOrgAssignment(mergedSelectedOrgs, effectiveRole);

    const scopedProjectIds = enrichedScoped.map((a) => a.projectId).filter(Boolean);
    const orgWideScopedOrgIds = enrichedScoped
      .filter((a) => a.organizationId && !a.projectId)
      .map((a) => a.organizationId);

    const rawCombinedProjectIds = Array.from(
      new Set([...selectedProjectIds, ...scopedProjectIds])
    );

    let effectiveProjectIds: string[];
    if (effectiveRole === 'admin') {
      effectiveProjectIds = [];
    } else if (rawCombinedProjectIds.length > 0) {
      // If user also has org-wide scoped roles alongside project-specific roles, expand those orgs' projects
      // so Firestore project-scope rules allow access in both the org-wide org and the specific project(s)
      const expandedFromOrgWide =
        orgWideScopedOrgIds.length > 0
          ? scopedProjects
              .filter(
                (p) => p.organizationId && orgWideScopedOrgIds.includes(p.organizationId)
              )
              .map((p) => p.id)
          : [];
      effectiveProjectIds = Array.from(
        new Set([...rawCombinedProjectIds, ...expandedFromOrgWide])
      );
    } else if (effectiveRole === 'state_incharge') {
      effectiveProjectIds = [];
    } else if (isProjectScopedActor) {
      effectiveProjectIds = scopedProjects
        .filter(
          (p) =>
            orgAssignment.assignedOrganizationIds.length === 0 ||
            !p.organizationId ||
            orgAssignment.assignedOrganizationIds.includes(p.organizationId)
        )
        .map((p) => p.id);
    } else {
      effectiveProjectIds = [];
    }

    const hasTeamMemberScope = hasRoleInProfileOrScopes(
      effectiveRole,
      'team_member',
      enrichedScoped
    );
    const hasVillageScope =
      hasTeamMemberScope ||
      hasRoleInProfileOrScopes(effectiveRole, 'field_worker', enrichedScoped) ||
      hasRoleInProfileOrScopes(effectiveRole, 'project_manager', enrichedScoped);

    const resolvedAccessMode: AccessMode =
      effectiveRole === 'admin'
        ? 'edit'
        : enrichedScoped.some((a) => a.accessMode === 'edit')
          ? 'edit'
          : baseAccessMode;

    return {
      cleanScopedRoles: enrichedScoped,
      effectiveRole,
      orgAssignment,
      effectiveProjectIds,
      hasTeamMemberScope,
      hasVillageScope,
      resolvedAccessMode,
    };
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !profile) return;
    setSavingInvite(true);
    setStatusMessage(null);

    try {
      const normalizedEmail = inviteEmail.trim().toLowerCase();
      const {
        cleanScopedRoles,
        effectiveRole,
        orgAssignment,
        effectiveProjectIds,
        hasTeamMemberScope,
        hasVillageScope,
        resolvedAccessMode,
      } = compileScopedRoleSave(
        inviteRole,
        inviteAccessMode,
        inviteOrgIds,
        inviteProjectIds,
        inviteScopedRoles
      );

      if (!canManageTargetRole(profile.role, effectiveRole, profile)) {
        setStatusMessage({
          type: 'error',
          text: `Your role cannot assign ${getRoleMetadata(effectiveRole).label} access.`,
        });
        setSavingInvite(false);
        return;
      }

      const compiledL21 = hasTeamMemberScope
        ? compileWorkAssignmentPayload(inviteWorkRows, inviteWorkCaps)
        : null;

      const finalAccessMode: AccessMode =
        effectiveRole === 'admin'
          ? 'edit'
          : cleanScopedRoles.some((a) => a.accessMode === 'edit')
            ? 'edit'
            : compiledL21
              ? compiledL21.accessMode
              : resolvedAccessMode;

      const result = await inviteOrUpdateUserRole({
        email: normalizedEmail,
        displayName: inviteName.trim(),
        role: effectiveRole,
        accessMode: finalAccessMode,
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
        viewForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.viewForms
              : inviteViewForms,
        editForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.editForms
              : inviteEditForms,
        hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
        canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
        canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
        canAssignVillagesToFieldWorkers: compiledL21
          ? compiledL21.canAssignVillagesToFieldWorkers
          : false,
        workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
        scopedRoleAssignments: cleanScopedRoles,
        organizationId: orgAssignment.organizationId,
        organizationName: orgAssignment.organizationName,
        assignedOrganizationIds: orgAssignment.assignedOrganizationIds,
        assignedProjectIds: effectiveProjectIds,
        stateName: inviteState.trim(),
        districtName: inviteDistrict.trim(),
        assignedVillages:
          effectiveRole === 'admin' || !hasVillageScope ? [] : inviteVillages,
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
          accessMode: finalAccessMode,
          assignedForms: compiledL21 ? compiledL21.assignedForms : inviteAssignedForms,
          assignedThemes: compiledL21 ? compiledL21.assignedThemes : inviteAssignedThemes,
          viewForms: compiledL21 ? compiledL21.viewForms : inviteViewForms,
          editForms: compiledL21 ? compiledL21.editForms : inviteEditForms,
          hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
          canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
          canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
          canAssignVillagesToFieldWorkers: compiledL21
            ? compiledL21.canAssignVillagesToFieldWorkers
            : false,
          workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
          scopedRoleAssignments: cleanScopedRoles,
          projectOrgMap,
          assignedProjectIds: effectiveProjectIds,
          assignedTehsil: inviteTehsil,
          assignedBlock: inviteBlock,
          assignedCluster: inviteCluster,
          assignedVillages: !hasVillageScope ? [] : inviteVillages,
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
            : `${finalAccessMode === 'view_only' ? 'View Only' : 'Data Edit'}${
                inviteAssignedForms.length > 0
                  ? ` · ${inviteAssignedForms.length} Form(s)`
                  : ''
              }${
                inviteAssignedThemes.length > 0
                  ? ` · ${inviteAssignedThemes.length} Theme(s)`
                  : ''
              }`;
      const scopeSummarySuffix =
        cleanScopedRoles.length > 0
          ? ` · ${cleanScopedRoles.length} Org/Project Role Rule(s)`
          : '';

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: effectiveProjectIds.length === 1 ? effectiveProjectIds[0] : null,
        action: 'INVITE_USER',
        resourceType: 'user_security',
        resourceId: normalizedEmail,
        summary: `Assigned ${getRoleMetadata(effectiveRole).shortLabel} (${accessSummary}${scopeSummarySuffix}) to ${normalizedEmail}${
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
            ? `Updated team access for ${normalizedEmail} (${accessSummary}${scopeSummarySuffix})${
                syncedProjectCount > 0 ? ` and synced to ${syncedProjectCount} project team(s).` : '.'
              }`
            : `Created ${getRoleMetadata(effectiveRole).shortLabel} for ${normalizedEmail} (${accessSummary}${scopeSummarySuffix})${
                syncedProjectCount > 0 ? ` and linked to ${syncedProjectCount} project team(s).` : '.'
              }`,
      });
      setInviteEmail('');
      setInviteName('');
      setInviteAccessMode('edit');
      setInviteAssignedForms([]);
      setInviteAssignedThemes([]);
      setInviteViewForms([]);
      setInviteEditForms([]);
      setInviteWorkRows([createEmptyWorkAssignmentRow(0)]);
      setInviteWorkCaps(EMPTY_CAPABILITIES);
      if (!isActorSingleOrgLocked) setInviteOrgIds([]);
      setInviteProjectIds([]);
      setInviteScopedRoles([]);
      setInviteState('');
      setInviteDistrict('');
      setInviteTehsil('');
      setInviteBlock('');
      setInviteCluster('');
      setInviteGramPanchayat('');
      setInviteVillages([]);
      await Promise.all([fetchSecurityData(), refreshProfile(), refreshConfig()]);
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text:
          err?.message === 'LAST_ADMIN_GUARD'
            ? 'At least one active Admin must remain in the system.'
            : formatApiUserMessage(err, 'Failed to save team member assignment.'),
      });
    } finally {
      setSavingInvite(false);
    }
  };

  const startEditingUser = (u: UserProfile) => {
    setEditingUserId(u.id);
    setEditRole(u.role);
    const existingMode: AccessMode = u.accessMode === 'view_only' ? 'view_only' : 'edit';
    const existingAssignedForms = expandLegacyFormKeys(u.assignedForms || []);
    const existingViewForms = expandLegacyFormKeys(u.viewForms || []);
    const existingEditForms = expandLegacyFormKeys(u.editForms || []);
    const hasExplicitSplit = existingViewForms.length > 0 || existingEditForms.length > 0;
    setEditAccessMode(existingMode);
    setEditAssignedForms(existingAssignedForms);
    setEditAssignedThemes(u.assignedThemes || []);
    setEditViewForms(
      hasExplicitSplit
        ? existingViewForms
        : existingMode === 'view_only'
          ? existingAssignedForms
          : []
    );
    setEditEditForms(
      hasExplicitSplit
        ? existingEditForms
        : existingMode === 'edit'
          ? existingAssignedForms
          : []
    );
    const built = buildWorkAssignmentFromProfile(u);
    setEditWorkRows(built.rows);
    setEditWorkCaps(built.capabilities);
    setEditOrgIds(getEffectiveAssignedOrgIds(u));
    setEditProjectIds(u.assignedProjectIds || []);
    setEditScopedRoles(u.scopedRoleAssignments ? [...u.scopedRoleAssignments] : []);
    setEditState(u.stateName || '');
    setEditDistrict(u.districtName || '');
    setEditTehsil('');
    setEditBlock('');
    setEditCluster('');
    setEditGramPanchayat('');
    setEditVillages(u.assignedVillages || []);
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

      const {
        cleanScopedRoles,
        effectiveRole,
        orgAssignment,
        effectiveProjectIds,
        hasTeamMemberScope,
        hasVillageScope,
        resolvedAccessMode,
      } = compileScopedRoleSave(
        editRole,
        editAccessMode,
        editOrgIds,
        editProjectIds,
        editScopedRoles
      );

      if (!canManageTargetRole(profile.role, effectiveRole, profile)) {
        setStatusMessage({
          type: 'error',
          text: `Your role cannot assign ${getRoleMetadata(effectiveRole).label} access.`,
        });
        setSavingUserId(null);
        return;
      }

      const compiledL21 = hasTeamMemberScope
        ? compileWorkAssignmentPayload(editWorkRows, editWorkCaps)
        : null;

      const finalAccessMode: AccessMode =
        effectiveRole === 'admin'
          ? 'edit'
          : cleanScopedRoles.some((a) => a.accessMode === 'edit')
            ? 'edit'
            : compiledL21
              ? compiledL21.accessMode
              : resolvedAccessMode;

      const updated = await updateUserSecurityProfile(targetUser.id, {
        role: effectiveRole,
        accessMode: finalAccessMode,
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
        viewForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.viewForms
              : editViewForms,
        editForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.editForms
              : editEditForms,
        hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
        canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
        canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
        canAssignVillagesToFieldWorkers: compiledL21
          ? compiledL21.canAssignVillagesToFieldWorkers
          : false,
        workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
        scopedRoleAssignments: cleanScopedRoles,
        organizationId: orgAssignment.organizationId,
        organizationName: orgAssignment.organizationName,
        assignedOrganizationIds: orgAssignment.assignedOrganizationIds,
        assignedProjectIds: effectiveProjectIds,
        stateName: editState,
        districtName: editDistrict,
        assignedVillages:
          effectiveRole === 'admin' || !hasVillageScope ? [] : editVillages,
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
        accessMode: finalAccessMode,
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
        viewForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.viewForms
              : editViewForms,
        editForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.editForms
              : editEditForms,
        hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
        canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
        canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
        canAssignVillagesToFieldWorkers: compiledL21
          ? compiledL21.canAssignVillagesToFieldWorkers
          : false,
        workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
        scopedRoleAssignments: cleanScopedRoles,
        projectOrgMap,
        assignedProjectIds: effectiveProjectIds,
        previousProjectIds: targetUser.assignedProjectIds || [],
        assignedTehsil: editTehsil || undefined,
        assignedBlock: editBlock || undefined,
        assignedCluster: editCluster || undefined,
        assignedVillages:
          effectiveRole === 'admin' || !hasVillageScope ? [] : editVillages,
        districtName: editDistrict.trim() || updated.districtName || profile.districtName,
        actorUid: profile.uid,
        actorEmail: profile.email,
        canRemoveFromUnassignedProjects: !isTeamMemberDelegatedMode,
      });

      const scopeSummarySuffix =
        cleanScopedRoles.length > 0
          ? ` · ${cleanScopedRoles.length} Org/Project Role Rule(s)`
          : '';

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: effectiveProjectIds.length === 1 ? effectiveProjectIds[0] : null,
        action: 'ROLE_CHANGE',
        resourceType: 'user_security',
        resourceId: updated.id,
        summary: `Updated ${updated.email} → ${getRoleMetadata(updated.role).shortLabel}${scopeSummarySuffix} · ${
          updated.accessMode === 'view_only' ? 'View Only' : 'Data Edit'
        } (${updated.isActive ? 'Active' : 'Suspended'})`,
      });

      setEditingUserId(null);
      setStatusMessage({
        type: 'success',
        text: `Updated ${targetUser.email} (${getRoleMetadata(effectiveRole).shortLabel}${scopeSummarySuffix})${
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
            : formatApiUserMessage(err, 'Failed to update user.'),
      });
    } finally {
      setSavingUserId(null);
    }
  };

  const startEditingInvitation = (inv: RoleInvitation) => {
    setEditingInvId(inv.id);
    setEditInvRole(inv.role);
    setEditInvAccessMode(inv.accessMode === 'view_only' ? 'view_only' : 'edit');
    setEditInvOrgIds(getEffectiveAssignedOrgIds(inv));
    setEditInvProjectIds(inv.assignedProjectIds || []);
    setEditInvScopedRoles(inv.scopedRoleAssignments ? [...inv.scopedRoleAssignments] : []);
  };

  const handleSaveInvitationEdit = async (inv: RoleInvitation) => {
    if (!profile) return;
    setSavingInvId(inv.id);
    setStatusMessage(null);
    try {
      const {
        cleanScopedRoles,
        effectiveRole,
        orgAssignment,
        effectiveProjectIds,
        hasVillageScope,
        resolvedAccessMode,
      } = compileScopedRoleSave(
        editInvRole,
        editInvAccessMode,
        editInvOrgIds,
        editInvProjectIds,
        editInvScopedRoles
      );

      if (!canManageTargetRole(profile.role, effectiveRole, profile)) {
        setStatusMessage({
          type: 'error',
          text: `Your role cannot assign ${getRoleMetadata(effectiveRole).label} access.`,
        });
        setSavingInvId(null);
        return;
      }

      await inviteOrUpdateUserRole({
        email: inv.email,
        displayName: inv.displayName,
        role: effectiveRole,
        accessMode: resolvedAccessMode,
        assignedForms: effectiveRole === 'admin' ? [] : inv.assignedForms || [],
        assignedThemes: effectiveRole === 'admin' ? [] : inv.assignedThemes || [],
        viewForms: effectiveRole === 'admin' ? [] : inv.viewForms || [],
        editForms: effectiveRole === 'admin' ? [] : inv.editForms || [],
        hiddenForms: effectiveRole === 'admin' ? [] : inv.hiddenForms || [],
        canCreateTempForms: inv.canCreateTempForms,
        canCreateFieldWorkers: inv.canCreateFieldWorkers,
        canAssignVillagesToFieldWorkers: inv.canAssignVillagesToFieldWorkers,
        workAssignmentRows: inv.workAssignmentRows || [],
        scopedRoleAssignments: cleanScopedRoles,
        organizationId: orgAssignment.organizationId,
        organizationName: orgAssignment.organizationName,
        assignedOrganizationIds: orgAssignment.assignedOrganizationIds,
        assignedProjectIds: effectiveProjectIds,
        stateName: inv.stateName || '',
        districtName: inv.districtName || '',
        assignedVillages:
          effectiveRole === 'admin' || !hasVillageScope ? [] : inv.assignedVillages || [],
        invitedByUid: profile.uid,
        ownerAdminUid: tenantAdminUid,
      });

      const syncRes = await syncUserAssignmentToProjectTeams({
        memberEmail: inv.email,
        memberName: inv.displayName || inv.email.split('@')[0],
        role: effectiveRole,
        accessMode: resolvedAccessMode,
        assignedForms: inv.assignedForms || [],
        assignedThemes: inv.assignedThemes || [],
        viewForms: inv.viewForms || [],
        editForms: inv.editForms || [],
        hiddenForms: inv.hiddenForms || [],
        canCreateTempForms: inv.canCreateTempForms,
        canCreateFieldWorkers: inv.canCreateFieldWorkers,
        canAssignVillagesToFieldWorkers: inv.canAssignVillagesToFieldWorkers,
        workAssignmentRows: inv.workAssignmentRows || [],
        scopedRoleAssignments: cleanScopedRoles,
        projectOrgMap,
        assignedProjectIds: effectiveProjectIds,
        previousProjectIds: inv.assignedProjectIds || [],
        assignedVillages:
          effectiveRole === 'admin' || !hasVillageScope ? [] : inv.assignedVillages || [],
        districtName: inv.districtName || profile.districtName,
        actorUid: profile.uid,
        actorEmail: profile.email,
        canRemoveFromUnassignedProjects: !isTeamMemberDelegatedMode,
      });

      const scopeSummarySuffix =
        cleanScopedRoles.length > 0
          ? ` · ${cleanScopedRoles.length} Org/Project Role Rule(s)`
          : '';

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: effectiveProjectIds.length === 1 ? effectiveProjectIds[0] : null,
        action: 'ROLE_CHANGE',
        resourceType: 'user_security',
        resourceId: inv.email,
        summary: `Updated pre-authorized invitation for ${inv.email} → ${getRoleMetadata(effectiveRole).shortLabel}${scopeSummarySuffix}`,
      });

      setEditingInvId(null);
      setStatusMessage({
        type: 'success',
        text: `Updated pre-authorized access for ${inv.email} (${getRoleMetadata(effectiveRole).shortLabel}${scopeSummarySuffix})${
          syncRes.syncedProjectIds.length > 0
            ? ` and synced ${syncRes.syncedProjectIds.length} project team(s).`
            : '.'
        }`,
      });
      await Promise.all([fetchSecurityData(), refreshConfig()]);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to update pre-authorized invitation.'),
      });
    } finally {
      setSavingInvId(null);
    }
  };

  const handleSaveWorkAssignmentEntry = async (
    entry: (typeof teamMemberEntries)[number]
  ) => {
    if (!profile) return;
    setWaSavingKey(entry.key);
    setStatusMessage(null);
    try {
      const effectiveRole: SecurityRole = canManageTargetRole(profile.role, waRole, profile)
        ? waRole
        : 'team_member';
      const compiled = compileWorkAssignmentPayload(waRows, waCaps);
      const effectiveVillages =
        effectiveRole === 'admin' || effectiveRole === 'state_incharge' ? [] : waVillages;

      if (entry.kind === 'user' && entry.user) {
        await updateUserSecurityProfile(entry.user.id, {
          role: effectiveRole,
          accessMode: effectiveRole === 'admin' ? 'edit' : compiled.accessMode,
          assignedThemes: effectiveRole === 'admin' ? [] : compiled.assignedThemes,
          assignedForms: effectiveRole === 'admin' ? [] : compiled.assignedForms,
          viewForms: effectiveRole === 'team_member' ? compiled.viewForms : [],
          editForms: effectiveRole === 'team_member' ? compiled.editForms : [],
          hiddenForms: effectiveRole === 'team_member' ? compiled.hiddenForms : [],
          canCreateTempForms:
            effectiveRole === 'team_member' ? compiled.canCreateTempForms : false,
          canCreateFieldWorkers:
            effectiveRole === 'team_member' ? compiled.canCreateFieldWorkers : false,
          canAssignVillagesToFieldWorkers:
            effectiveRole === 'team_member'
              ? compiled.canAssignVillagesToFieldWorkers
              : false,
          workAssignmentRows:
            effectiveRole === 'team_member' ? compiled.workAssignmentRows : [],
          assignedVillages: effectiveVillages,
        });
      } else if (entry.kind === 'invitation' && entry.invitation) {
        await inviteOrUpdateUserRole({
          email: entry.invitation.email,
          displayName: entry.invitation.displayName,
          role: effectiveRole,
          accessMode: effectiveRole === 'admin' ? 'edit' : compiled.accessMode,
          assignedThemes: effectiveRole === 'admin' ? [] : compiled.assignedThemes,
          assignedForms: effectiveRole === 'admin' ? [] : compiled.assignedForms,
          viewForms: effectiveRole === 'team_member' ? compiled.viewForms : [],
          editForms: effectiveRole === 'team_member' ? compiled.editForms : [],
          hiddenForms: effectiveRole === 'team_member' ? compiled.hiddenForms : [],
          canCreateTempForms:
            effectiveRole === 'team_member' ? compiled.canCreateTempForms : false,
          canCreateFieldWorkers:
            effectiveRole === 'team_member' ? compiled.canCreateFieldWorkers : false,
          canAssignVillagesToFieldWorkers:
            effectiveRole === 'team_member'
              ? compiled.canAssignVillagesToFieldWorkers
              : false,
          workAssignmentRows:
            effectiveRole === 'team_member' ? compiled.workAssignmentRows : [],
          scopedRoleAssignments: entry.invitation.scopedRoleAssignments || [],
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
          assignedVillages: effectiveVillages,
          invitedByUid: profile.uid,
          ownerAdminUid: tenantAdminUid,
        });
      }

      if (effectiveRole !== 'admin' && entry.assignedProjectIds.length > 0) {
        await syncUserAssignmentToProjectTeams({
          memberEmail: entry.email,
          memberName: entry.name,
          role: effectiveRole,
          accessMode: compiled.accessMode,
          assignedThemes: compiled.assignedThemes,
          assignedForms: compiled.assignedForms,
          viewForms: effectiveRole === 'team_member' ? compiled.viewForms : [],
          editForms: effectiveRole === 'team_member' ? compiled.editForms : [],
          hiddenForms: effectiveRole === 'team_member' ? compiled.hiddenForms : [],
          canCreateTempForms:
            effectiveRole === 'team_member' ? compiled.canCreateTempForms : false,
          canCreateFieldWorkers:
            effectiveRole === 'team_member' ? compiled.canCreateFieldWorkers : false,
          canAssignVillagesToFieldWorkers:
            effectiveRole === 'team_member'
              ? compiled.canAssignVillagesToFieldWorkers
              : false,
          workAssignmentRows:
            effectiveRole === 'team_member' ? compiled.workAssignmentRows : [],
          scopedRoleAssignments:
            entry.user?.scopedRoleAssignments ||
            entry.invitation?.scopedRoleAssignments ||
            [],
          projectOrgMap,
          assignedProjectIds: entry.assignedProjectIds,
          assignedTehsil: waTehsil || undefined,
          assignedBlock: waBlock || undefined,
          assignedCluster: waCluster || undefined,
          assignedVillages: effectiveVillages,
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
        projectId:
          entry.assignedProjectIds.length === 1 ? entry.assignedProjectIds[0] : null,
        action: 'ROLE_CHANGE',
        resourceType: 'user_security',
        resourceId: entry.email,
        summary: `Updated work assignment for ${entry.email} (${getRoleMetadata(effectiveRole).shortLabel} · ${compiled.editForms.length} Edit, ${compiled.viewForms.length} View, ${effectiveVillages.length} Village(s))`,
      });

      setWaEditingKey(null);
      setStatusMessage({
        type: 'success',
        text: `Saved work assignment (Role, Themes, Forms & Villages) for ${entry.name}${
          entry.assignedProjectIds.length > 0 ? ' and synced to assigned project team(s).' : '.'
        }`,
      });
      await Promise.all([fetchSecurityData(), refreshProfile(), refreshConfig()]);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to save work assignment.'),
      });
    } finally {
      setWaSavingKey(null);
    }
  };

  const handleToggleActive = async (targetUser: UserProfile) => {
    if (!profile) return;
    if (isSameAccountIdentity(profile, targetUser) || isAppOwnerUser(targetUser)) {
      setStatusMessage({
        type: 'error',
        text: 'You cannot deactivate your own account or the Super Admin account.',
      });
      return;
    }
    if (
      !canControlTeamMemberAccess(profile, targetUser, {
        appOwnerEmail: APP_OWNER_EMAIL,
      })
    ) {
      setStatusMessage({
        type: 'error',
        text: 'You can only activate or deactivate portal access for your subordinate team.',
      });
      return;
    }

    const nextActive = !targetUser.isActive;
    setSavingUserId(targetUser.id);
    setStatusMessage(null);
    try {
      const updated = await updateTeamMemberAccessControls(targetUser.id, {
        isActive: nextActive,
      });
      if (!updated) {
        setStatusMessage({ type: 'error', text: 'User not found.' });
        return;
      }

      setStatusMessage({
        type: 'success',
        text: `Portal Access ${updated.isActive ? 'Activated' : 'Deactivated'} for ${targetUser.displayName || targetUser.email} (${targetUser.email}).`,
      });
      await fetchSecurityData();
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text:
          err?.message === 'LAST_ADMIN_GUARD'
            ? 'At least one active Admin must remain in the system.'
            : formatApiUserMessage(err, 'Failed to update portal access status.'),
      });
    } finally {
      setSavingUserId(null);
    }
  };

  const handleToggleDataEntry = async (targetUser: UserProfile) => {
    if (!profile) return;
    if (isSameAccountIdentity(profile, targetUser) || isAppOwnerUser(targetUser)) {
      setStatusMessage({
        type: 'error',
        text: 'You cannot modify data entry permission for your own account or the Super Admin account.',
      });
      return;
    }
    if (
      !canControlDataEntryForTarget(profile, targetUser, {
        appOwnerEmail: APP_OWNER_EMAIL,
      })
    ) {
      setStatusMessage({
        type: 'error',
        text: 'You can only activate or deactivate data entry permission for your subordinate team.',
      });
      return;
    }

    const nextMode: AccessMode = targetUser.accessMode === 'view_only' ? 'edit' : 'view_only';
    setSavingUserId(targetUser.id);
    setStatusMessage(null);
    try {
      const updated = await updateTeamMemberAccessControls(targetUser.id, {
        accessMode: nextMode,
      });
      if (!updated) {
        setStatusMessage({ type: 'error', text: 'User not found.' });
        return;
      }

      setStatusMessage({
        type: 'success',
        text: `Data Entry Permission ${updated.accessMode === 'edit' ? 'Activated' : 'Deactivated (View Only)'} for ${targetUser.displayName || targetUser.email} (${targetUser.email}).`,
      });
      await fetchSecurityData();
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to update data entry permission.'),
      });
    } finally {
      setSavingUserId(null);
    }
  };

  const handleUnassignUser = async (targetUser: UserProfile) => {
    if (!profile) return;
    const rowKey = `user:${targetUser.id}`;
    setUnassigningKey(rowKey);
    setStatusMessage(null);
    try {
      if (isTeamMemberVillagesOnlyMode) {
        if (targetUser.role !== 'field_worker') {
          setStatusMessage({
            type: 'error',
            text: 'You can only unassign villages for Field Workers.',
          });
          return;
        }
        await updateUserSecurityProfile(targetUser.id, {
          assignedVillages: [],
          onlyVillagesUpdate: true,
        });
        if ((targetUser.assignedProjectIds || []).length > 0) {
          await syncUserAssignmentToProjectTeams({
            memberEmail: targetUser.email,
            memberName: targetUser.displayName || targetUser.email.split('@')[0],
            role: 'field_worker',
            assignedProjectIds: targetUser.assignedProjectIds || [],
            assignedVillages: [],
            actorUid: profile.uid,
            actorEmail: profile.email,
            onlyVillagesUpdate: true,
          });
        }
        setStatusMessage({
          type: 'success',
          text: `Unassigned all villages for Field Worker ${targetUser.email}.`,
        });
        await Promise.all([fetchSecurityData(), refreshProfile(), refreshConfig()]);
        return;
      }

      if (!canManageTargetRole(profile.role, targetUser.role, profile)) {
        setStatusMessage({
          type: 'error',
          text: `Your role cannot unassign ${getRoleMetadata(targetUser.role).label}.`,
        });
        return;
      }

      const actorHasOrgLock = profile.role !== 'admin' && actorOrgIds.length > 0;
      const actorHasPmProjectLock =
        profile.role === 'project_manager' &&
        Array.isArray(profile.assignedProjectIds) &&
        profile.assignedProjectIds.length > 0;

      const nextOrgIds = actorHasOrgLock ? getEffectiveAssignedOrgIds(targetUser) : [];
      const nextPrimaryOrgId = actorHasOrgLock ? targetUser.organizationId || '' : '';
      const nextPrimaryOrgName = actorHasOrgLock ? targetUser.organizationName || '' : '';
      const nextProjectIds = actorHasPmProjectLock
        ? (targetUser.assignedProjectIds || []).filter((pid) =>
            (profile.assignedProjectIds || []).includes(pid)
          )
        : [];
      const effectiveNextProjectIds =
        actorHasPmProjectLock && nextProjectIds.length === 0
          ? profile.assignedProjectIds || []
          : nextProjectIds;

      const updated = await updateUserSecurityProfile(targetUser.id, {
        role: targetUser.role,
        accessMode: 'view_only',
        assignedForms: [],
        assignedThemes: [],
        viewForms: [],
        editForms: [],
        hiddenForms: [],
        canCreateTempForms: false,
        canCreateFieldWorkers: false,
        canAssignVillagesToFieldWorkers: false,
        workAssignmentRows: [],
        scopedRoleAssignments: [],
        organizationId: nextPrimaryOrgId,
        organizationName: nextPrimaryOrgName,
        assignedOrganizationIds: nextOrgIds,
        assignedProjectIds: effectiveNextProjectIds,
        stateName: actorHasOrgLock ? targetUser.stateName || '' : '',
        districtName: actorHasOrgLock ? targetUser.districtName || '' : '',
        assignedVillages: [],
      });

      if (!updated) {
        setStatusMessage({ type: 'error', text: 'User not found.' });
        return;
      }

      // Remove or clear assignment from all previously linked project team rosters
      const prevProjects = targetUser.assignedProjectIds || [];
      if (prevProjects.length > 0) {
        await syncUserAssignmentToProjectTeams({
          memberEmail: updated.email,
          memberName: updated.displayName || updated.email.split('@')[0],
          role: updated.role,
          accessMode: 'view_only',
          assignedForms: [],
          assignedThemes: [],
          viewForms: [],
          editForms: [],
          hiddenForms: [],
          canCreateTempForms: false,
          canCreateFieldWorkers: false,
          canAssignVillagesToFieldWorkers: false,
          workAssignmentRows: [],
          assignedProjectIds: effectiveNextProjectIds,
          previousProjectIds: prevProjects,
          assignedVillages: [],
          actorUid: profile.uid,
          actorEmail: profile.email,
          canRemoveFromUnassignedProjects: !isTeamMemberDelegatedMode,
        });
      }

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'ROLE_CHANGE',
        resourceType: 'user_security',
        resourceId: updated.id,
        summary: `Unassigned work, projects, themes, forms & villages for ${updated.email}`,
      });

      if (editingUserId === targetUser.id) {
        setEditingUserId(null);
      }
      setStatusMessage({
        type: 'success',
        text: `Unassigned assignments (projects, themes, forms & villages) for ${targetUser.email}.`,
      });
      await Promise.all([fetchSecurityData(), refreshProfile(), refreshConfig()]);
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to unassign user.'),
      });
    } finally {
      setUnassigningKey(null);
    }
  };

  const handleUnassignInvitation = async (inv: RoleInvitation) => {
    if (!profile) return;
    const rowKey = `inv:${inv.id}`;
    setUnassigningKey(rowKey);
    setStatusMessage(null);
    try {
      await deleteRoleInvitationById(inv.id);
      if ((inv.assignedProjectIds || []).length > 0) {
        try {
          await syncUserAssignmentToProjectTeams({
            memberEmail: inv.email,
            memberName: inv.displayName || inv.email.split('@')[0],
            role: inv.role,
            assignedProjectIds: [],
            previousProjectIds: inv.assignedProjectIds || [],
            assignedVillages: [],
            actorUid: profile.uid,
            actorEmail: profile.email,
            canRemoveFromUnassignedProjects: true,
          });
        } catch (syncErr) {
          console.warn('Project team cleanup warning after unassigning invitation:', syncErr);
        }
      }
      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'ROLE_CHANGE',
        resourceType: 'user_security',
        resourceId: inv.id,
        summary: `Unassigned & removed pre-authorized role invitation for ${inv.email}`,
      });
      setStatusMessage({
        type: 'success',
        text: `Unassigned pre-authorized invitation for ${inv.email}.`,
      });
      await Promise.all([fetchSecurityData(), refreshConfig()]);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to unassign role invitation.'),
      });
    } finally {
      setUnassigningKey(null);
    }
  };

  const handleConfirmUnassignWithCaptcha = async () => {
    if (!unassignTarget) return;
    if (!isUnassignCaptchaSolved) {
      setUnassignCaptchaError(
        'Incorrect Math CAPTCHA answer. Please solve the equation correctly to confirm unassign.'
      );
      return;
    }
    setUnassignCaptchaError(null);
    try {
      if (unassignTarget.type === 'user') {
        await handleUnassignUser(unassignTarget.user);
      } else {
        await handleUnassignInvitation(unassignTarget.invitation);
      }
    } finally {
      setUnassignTarget(null);
      setUnassignCaptchaInput('');
      setUnassignCaptchaError(null);
    }
  };

  const requestTogglePortalAccess = (targetUser: UserProfile) => {
    if (!profile) return;
    if (isSameAccountIdentity(profile, targetUser) || isAppOwnerUser(targetUser)) {
      setStatusMessage({
        type: 'error',
        text: 'You cannot deactivate your own account or the Super Admin account.',
      });
      return;
    }
    if (
      !canControlTeamMemberAccess(profile, targetUser, {
        appOwnerEmail: APP_OWNER_EMAIL,
      })
    ) {
      setStatusMessage({
        type: 'error',
        text: 'You can only activate or deactivate portal access for your subordinate team.',
      });
      return;
    }
    setPendingAccessAction({
      kind: 'portal',
      user: targetUser,
      nextActive: !targetUser.isActive,
    });
  };

  const requestToggleDataEntry = (targetUser: UserProfile) => {
    if (!profile) return;
    if (isSameAccountIdentity(profile, targetUser) || isAppOwnerUser(targetUser)) {
      setStatusMessage({
        type: 'error',
        text: 'You cannot modify data entry permission for your own account or the Super Admin account.',
      });
      return;
    }
    if (
      !canControlDataEntryForTarget(profile, targetUser, {
        appOwnerEmail: APP_OWNER_EMAIL,
      })
    ) {
      setStatusMessage({
        type: 'error',
        text: 'You can only activate or deactivate data entry permission for your subordinate team.',
      });
      return;
    }
    setPendingAccessAction({
      kind: 'data_entry',
      user: targetUser,
      nextAccessMode: targetUser.accessMode === 'view_only' ? 'edit' : 'view_only',
    });
  };

  const handleConfirmAccessActionWithCaptcha = async () => {
    if (!pendingAccessAction) return;
    if (!isAccessCaptchaSolved) {
      setAccessCaptchaError(
        'Incorrect Arithmetic CAPTCHA answer. Please solve the equation correctly to confirm.'
      );
      return;
    }
    setAccessCaptchaError(null);
    try {
      if (pendingAccessAction.kind === 'portal') {
        await handleToggleActive(pendingAccessAction.user);
      } else {
        await handleToggleDataEntry(pendingAccessAction.user);
      }
    } finally {
      setPendingAccessAction(null);
      setAccessCaptchaInput('');
      setAccessCaptchaError(null);
    }
  };

  // Tabular assignment forms always span full width so Role, Theme, Form & Village tables remain clear and uncramped
  const inviteFormFullWidth = true;
  const totalDirectoryCount = users.length + invitations.length;
  const activeUsersCount = useMemo(
    () => users.filter((u) => u.isActive).length,
    [users]
  );

  // =========================================================================
  // STANDALONE USER DIRECTORY MODE (Placed above Core Systems in Left Sidebar)
  // =========================================================================
  if (isDirectoryMode) {
    return (
      <div className="space-y-6">
        {/* Top Banner */}
        <div className="bg-[#DCE5FC] rounded-xl border border-[#c0d0f8] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-white text-blue-700 border border-[#c0d0f8] flex items-center justify-center shrink-0 shadow-xs">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">User Directory</h2>
              <p className="text-xs text-slate-700 mt-1">
                Complete tabular record of all Registered Accounts and Pre-Authorized Role Invitations with Organization, Project, Location, Theme/Form permissions, and Unassign controls.
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 mt-2 font-mono tabular-nums">
                <span>
                  Total: <strong className="text-slate-900">{totalDirectoryCount}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span>
                  Registered: <strong className="text-emerald-700">{users.length}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span>
                  Active: <strong className="text-slate-900">{activeUsersCount}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span>
                  Pre-Authorized: <strong className="text-blue-700">{invitations.length}</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void Promise.all([fetchSecurityData(), refreshConfig()])}
              className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-[#c0d0f8] rounded-lg transition inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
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
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-slate-500 hover:text-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Directory View Switch & Multi-Facet Filter Bar */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setDirectoryViewTab('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                  directoryViewTab === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({filteredUsers.length + filteredInvitations.length})
              </button>
              <button
                type="button"
                onClick={() => setDirectoryViewTab('registered')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                  directoryViewTab === 'registered'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Registered Accounts ({filteredUsers.length})
              </button>
              <button
                type="button"
                onClick={() => setDirectoryViewTab('invitations')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                  directoryViewTab === 'invitations'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pre-Authorized Invitations ({filteredInvitations.length})
              </button>
            </div>

            {hasActiveDirectoryFilter && (
              <button
                type="button"
                onClick={() => {
                  setFilterOrgId('ALL');
                  setFilterProjectId('ALL');
                  setFilterRole('ALL');
                  setFilterSearch('');
                }}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition whitespace-nowrap"
              >
                Reset Filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
            {organizations.length > 0 && (
              <div className="lg:col-span-3">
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
              <div className="lg:col-span-3">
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
            <div className="lg:col-span-2">
              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value as 'ALL' | SecurityRole)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="ALL">All Roles</option>
                {SECURITY_ROLES.map((roleKey) => (
                  <option key={roleKey} value={roleKey}>
                    {ROLE_HIERARCHY[roleKey].shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-4 flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  value={filterSearch}
                  onChange={(e) => setFilterSearch(e.target.value)}
                  placeholder="Search name, email, role, org, project, village..."
                  className="w-full pl-3 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* TABLE 1: REGISTERED ACCOUNTS */}
        {directoryViewTab !== 'invitations' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 bg-[#DCE5FC] border-b border-[#c0d0f8] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  {isTeamMemberDelegatedMode
                    ? 'Registered Field Workers'
                    : isPmScopedMode
                      ? 'Registered Team Members (L2.1) & Field Workers'
                      : 'Registered Accounts'}
                </h3>
                <span className="text-xs text-slate-700 font-mono tabular-nums">
                  · {filteredUsers.length}
                  {hasActiveDirectoryFilter ? ` / ${users.length}` : ''} account(s)
                </span>
              </div>
              <span className="text-[11px] text-slate-700">
                {profile && profile.role !== 'field_worker'
                  ? 'Manage subordinate team Portal Access & Data Entry Permission directly below (self & Super Admin accounts are protected)'
                  : 'Assigned project team members (read-only directory)'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] text-slate-600">
                    <th className="py-2.5 px-3 font-semibold text-center w-10">#</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[200px]">User &amp; Email</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[165px]">
                      Portal &amp; Data Entry
                    </th>
                    <th className="py-2.5 px-3 font-semibold min-w-[140px]">Role &amp; Level</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[150px]">Organizations</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[160px]">Projects</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[190px]">Location &amp; Villages</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[210px]">
                      Themes, Forms &amp; Permissions
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right min-w-[290px]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && users.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 px-4 text-center text-xs text-slate-500">
                        Loading registered accounts...
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 px-4 text-center text-xs text-slate-500">
                        No registered accounts match the current filters.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u, idx) => {
                      const meta = getRoleMetadata(u.role);
                      const isEditing = editingUserId === u.id;
                      const isSelf = isSameAccountIdentity(profile, u);
                      const isSuperAdminTarget = isAppOwnerUser(u);
                      const canEditThisUser = Boolean(
                        profile &&
                          !isSelf &&
                          !isSuperAdminTarget &&
                          canManageTargetRole(profile.role, u.role, profile)
                      );
                      const canControlPortalAccess = Boolean(
                        profile &&
                          !isSelf &&
                          !isSuperAdminTarget &&
                          canControlTeamMemberAccess(profile, u, {
                            appOwnerEmail: APP_OWNER_EMAIL,
                          })
                      );
                      const canControlDataEntry = Boolean(
                        profile &&
                          !isSelf &&
                          !isSuperAdminTarget &&
                          canControlDataEntryForTarget(profile, u, {
                            appOwnerEmail: APP_OWNER_EMAIL,
                          })
                      );
                      const isDataEntryActive =
                        u.role === 'admin' ? true : u.accessMode !== 'view_only';
                      const rowUnassignKey = `user:${u.id}`;
                      const isUnassigning = unassigningKey === rowUnassignKey;
                      const isRowBusy = savingUserId === u.id || isUnassigning;
                      const userOrgIds = getEffectiveAssignedOrgIds(u);
                      const assignedProjItems = (u.assignedProjectIds || []).map((pid) => ({
                        id: pid,
                        name: projectNameMap.get(pid) || pid,
                        orgId: projectById.get(pid)?.organizationId || undefined,
                      }));
                      const memberGeoSummary = summarizeMemberHierarchy(
                        u.assignedProjectIds || [],
                        u.assignedVillages || []
                      );
                      const locationHeader = [u.districtName, u.stateName]
                        .filter(Boolean)
                        .join(', ');

                      return (
                        <React.Fragment key={u.id}>
                          <tr
                            className={`align-top transition-colors ${
                              !u.isActive
                                ? 'bg-rose-50/40'
                                : isEditing
                                  ? 'bg-blue-50/40'
                                  : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="py-3 px-3 text-center font-mono tabular-nums text-[11px] text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                <span>{u.displayName || u.email}</span>
                                {isSelf && (
                                  <span className="text-[10px] font-semibold text-slate-500">
                                    (You)
                                  </span>
                                )}
                                {isSuperAdminTarget && (
                                  <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                                    SUPER ADMIN
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 break-all">
                                {u.email}
                              </div>
                              {u.mobileNo && (
                                <div className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
                                  {u.mobileNo}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  <span className="text-slate-500 font-medium">Portal:</span>
                                  <span
                                    className={`font-semibold ${
                                      u.isActive ? 'text-emerald-700' : 'text-rose-700'
                                    }`}
                                  >
                                    {u.isActive ? 'Active' : 'Deactivated'}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  <span className="text-slate-500 font-medium">Data Entry:</span>
                                  <span
                                    className={`font-semibold ${
                                      isDataEntryActive ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {u.role === 'admin'
                                      ? 'Full Access'
                                      : isDataEntryActive
                                        ? 'Active'
                                        : 'Deactivated'}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-semibold text-slate-900">
                                {meta.shortLabel}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                Level {meta.level}
                              </div>
                              {(u.scopedRoleAssignments?.length || 0) > 0 && (
                                <div className="mt-1.5 space-y-1">
                                  {u.scopedRoleAssignments!.map((sc) => {
                                    const scMeta = getRoleMetadata(sc.role);
                                    const orgLabel =
                                      (sc.organizationId &&
                                        orgNameMap.get(sc.organizationId)) ||
                                      sc.organizationName ||
                                      (sc.organizationId ? sc.organizationId : 'All Orgs');
                                    const projLabel =
                                      (sc.projectId && projectNameMap.get(sc.projectId)) ||
                                      sc.projectName ||
                                      '';
                                    return (
                                      <div
                                        key={sc.id}
                                        className="rounded border border-indigo-200 bg-indigo-50/70 px-1.5 py-0.5 text-[10px] leading-tight"
                                      >
                                        <span className="font-semibold text-indigo-800">
                                          {scMeta.shortLabel}
                                        </span>
                                        <span className="text-slate-500"> · </span>
                                        <span className="text-slate-700 font-medium">
                                          {projLabel
                                            ? `${orgLabel} / ${projLabel}`
                                            : `${orgLabel} (All Projects)`}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {userOrgIds.length === 0 ? (
                                <span className="text-[11px] text-slate-400">
                                  {u.role === 'admin' ? 'All Organizations' : 'Unassigned'}
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  {userOrgIds.map((oid, oIdx) => {
                                    const orgLabel =
                                      orgNameMap.get(oid) ||
                                      (oIdx === 0 && u.organizationName
                                        ? u.organizationName
                                        : oid);
                                    return permissions?.canManageProjects &&
                                      onNavigateToProjects ? (
                                      <button
                                        key={oid}
                                        type="button"
                                        onClick={() => onNavigateToProjects(oid, undefined)}
                                        className="block text-left text-[11px] font-medium text-indigo-700 hover:underline"
                                        title="Open Organization in Organizations & Projects"
                                      >
                                        {orgLabel}
                                      </button>
                                    ) : (
                                      <div
                                        key={oid}
                                        className="text-[11px] font-medium text-slate-700"
                                      >
                                        {orgLabel}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {assignedProjItems.length === 0 ? (
                                <span className="text-[11px] text-slate-400">
                                  {u.role === 'admin' ? 'All Projects' : 'Unassigned'}
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  {assignedProjItems.map((projItem) =>
                                    permissions?.canManageProjects && onNavigateToProjects ? (
                                      <button
                                        key={projItem.id}
                                        type="button"
                                        onClick={() =>
                                          onNavigateToProjects(projItem.orgId, projItem.id)
                                        }
                                        className="block text-left text-[11px] font-medium text-emerald-700 hover:underline"
                                        title="Open Project & Geographic Hierarchy"
                                      >
                                        {projItem.name}
                                      </button>
                                    ) : (
                                      <div
                                        key={projItem.id}
                                        className="text-[11px] font-medium text-slate-700"
                                      >
                                        {projItem.name}
                                      </div>
                                    )
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {locationHeader && (
                                <div className="text-[11px] font-medium text-slate-800">
                                  {locationHeader}
                                </div>
                              )}
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                {u.assignedVillages.length > 0 ? (
                                  <span>{u.assignedVillages.join(', ')}</span>
                                ) : meta.permissions.canViewAllVillages ? (
                                  <span className="text-slate-400">All Villages</span>
                                ) : (
                                  <span className="text-slate-400">Unassigned</span>
                                )}
                              </div>
                              {memberGeoSummary && (
                                <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                                  <GitBranch className="w-3 h-3 shrink-0" />
                                  <span className="truncate max-w-[200px]" title={memberGeoSummary}>
                                    {memberGeoSummary}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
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
                            </td>
                            <td className="py-3 px-3 text-right">
                              {!isSelf &&
                              !isSuperAdminTarget &&
                              (canControlPortalAccess || canEditThisUser) ? (
                                <div className="flex flex-col items-end gap-1.5">
                                  {canControlPortalAccess && (
                                    <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => requestTogglePortalAccess(u)}
                                        disabled={isRowBusy}
                                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition inline-flex items-center gap-1 disabled:opacity-50 ${
                                          u.isActive
                                            ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                                            : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                        }`}
                                        title={
                                          u.isActive
                                            ? 'Deactivate Portal Access (blocks login and API access)'
                                            : 'Activate Portal Access (allows portal login)'
                                        }
                                      >
                                        <Power className="w-3 h-3" />
                                        {u.isActive ? 'Deactivate Portal' : 'Activate Portal'}
                                        <CaptchaLockIndicator size="xs" />
                                      </button>
                                      {canControlDataEntry && (
                                        <button
                                          type="button"
                                          onClick={() => requestToggleDataEntry(u)}
                                          disabled={isRowBusy}
                                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition inline-flex items-center gap-1 disabled:opacity-50 ${
                                            isDataEntryActive
                                              ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                              : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                                          }`}
                                          title={
                                            isDataEntryActive
                                              ? 'Deactivate Data Entry Permission (sets user to View Only) · Arithmetic CAPTCHA Protected'
                                              : 'Activate Data Entry Permission (enables form creation & editing) · Arithmetic CAPTCHA Protected'
                                          }
                                        >
                                          {isDataEntryActive ? (
                                            <>
                                              <FileX2 className="w-3 h-3" />
                                              Deactivate Data Entry
                                            </>
                                          ) : (
                                            <>
                                              <FileCheck2 className="w-3 h-3" />
                                              Activate Data Entry
                                            </>
                                          )}
                                          <CaptchaLockIndicator size="xs" />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                  {canEditThisUser && (
                                    <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          isEditing ? setEditingUserId(null) : startEditingUser(u)
                                        }
                                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition inline-flex items-center gap-1 ${
                                          isEditing
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                        }`}
                                      >
                                        <Edit2 className="w-3 h-3" />
                                        {isEditing
                                          ? 'Close'
                                          : isTeamMemberVillagesOnlyMode
                                            ? 'Villages'
                                            : 'Edit'}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isRowBusy}
                                        onClick={() => setUnassignTarget({ type: 'user', user: u })}
                                        className="px-2.5 py-1 bg-slate-50 hover:bg-amber-50 text-slate-700 hover:text-amber-800 border border-slate-200 hover:border-amber-200 rounded-md text-[11px] font-semibold transition inline-flex items-center gap-1 disabled:opacity-50"
                                        title="Unassign projects, themes, forms & villages from this user (Arithmetic CAPTCHA Protected)"
                                      >
                                        <UserX className="w-3 h-3" />
                                        {isUnassigning ? 'Unassigning...' : 'Unassign'}
                                        <CaptchaLockIndicator size="xs" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-medium">
                                  <Lock className="w-3 h-3" />
                                  {isSelf
                                    ? 'Your Account (Protected)'
                                    : isSuperAdminTarget
                                      ? 'Super Admin (Protected)'
                                      : 'Protected'}
                                </span>
                              )}
                            </td>
                          </tr>

                          {/* Expanded Inline Tabular Edit Row */}
                          {canEditThisUser && isEditing && (
                            <tr className="bg-slate-50/70">
                              <td colSpan={9} className="p-4 border-t border-slate-200">
                                <div className="space-y-4">
                                  {!isTeamMemberVillagesOnlyMode && (
                                    <>
                                      <RoleAssignmentTable
                                        compact
                                        assignableRoles={assignableRoles}
                                        selectedRole={editRole}
                                        onSelectRole={setEditRole}
                                        disabled={assignableRoles.length <= 1}
                                        title="Role Assignment Table"
                                      />

                                      {((!isActorSingleOrgLocked &&
                                        editRole !== 'admin' &&
                                        organizations.length > 0) ||
                                        ((isProjectScopedActor ||
                                          editRole === 'project_manager' ||
                                          editRole === 'team_member' ||
                                          editRole === 'field_worker') &&
                                          editAvailableProjects.length > 0)) && (
                                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                                          {!isActorSingleOrgLocked &&
                                            editRole !== 'admin' &&
                                            organizations.length > 0 && (
                                              <OrganizationSelectionTable
                                                organizations={organizations}
                                                selectedOrgIds={editOrgIds}
                                                allowUnrestrictedAll={actorOrgIds.length === 0}
                                                onToggleOrg={(orgId) =>
                                                  toggleOrgSelection(
                                                    editOrgIds,
                                                    setEditOrgIds,
                                                    editProjectIds,
                                                    setEditProjectIds,
                                                    orgId,
                                                    (orgState, orgDist) => {
                                                      if (!editState && orgState)
                                                        setEditState(orgState);
                                                      if (!editDistrict && orgDist)
                                                        setEditDistrict(orgDist);
                                                    }
                                                  )
                                                }
                                                onSelectAll={() =>
                                                  setEditOrgIds(organizations.map((o) => o.id))
                                                }
                                                onClearAll={() => setEditOrgIds([])}
                                              />
                                            )}

                                          {(isProjectScopedActor ||
                                            editRole === 'project_manager' ||
                                            editRole === 'team_member' ||
                                            editRole === 'field_worker') &&
                                            editAvailableProjects.length > 0 && (
                                              <ProjectSelectionTable
                                                projects={editAvailableProjects}
                                                selectedProjectIds={editProjectIds}
                                                orgNameMap={orgNameMap}
                                                locationCountByProject={locationCountByProject}
                                                onToggleProject={(projectId) =>
                                                  toggleProjectSelection(
                                                    editProjectIds,
                                                    setEditProjectIds,
                                                    projectId,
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
                                                onSelectAll={() => {
                                                  setEditProjectIds(
                                                    editAvailableProjects.map((p) => p.id)
                                                  );
                                                  setEditTehsil('');
                                                  setEditBlock('');
                                                  setEditCluster('');
                                                  setEditGramPanchayat('');
                                                }}
                                                onClearAll={() => {
                                                  setEditProjectIds([]);
                                                  setEditTehsil('');
                                                  setEditBlock('');
                                                  setEditCluster('');
                                                  setEditGramPanchayat('');
                                                }}
                                              />
                                            )}
                                        </div>
                                      )}

                                      {assignableRoles.length > 0 &&
                                        (organizations.length > 0 ||
                                          accessibleProjects.length > 0) && (
                                          <ScopedRoleAssignmentsTable
                                            compact
                                            organizations={organizations}
                                            projects={accessibleProjects}
                                            assignableRoles={assignableRoles}
                                            rows={editScopedRoles}
                                            onChangeRows={setEditScopedRoles}
                                            defaultRole={editRole}
                                            defaultAccessMode={editAccessMode}
                                            selectedOrgIds={editOrgIds}
                                            selectedProjectIds={editProjectIds}
                                            allowAllOrganizations={actorOrgIds.length === 0}
                                            lockedOrgId={
                                              isActorSingleOrgLocked
                                                ? actorOrgIds[0] || null
                                                : null
                                            }
                                          />
                                        )}

                                      {hasRoleInProfileOrScopes(
                                        editRole,
                                        'team_member',
                                        editScopedRoles
                                      ) ? (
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
                                            viewForms={editViewForms}
                                            onChangeViewForms={setEditViewForms}
                                            editForms={editEditForms}
                                            onChangeEditForms={setEditEditForms}
                                          />
                                        )
                                      )}
                                    </>
                                  )}

                                  {isProjectScopedActor ||
                                  editRole === 'project_manager' ||
                                  editRole === 'team_member' ||
                                  editRole === 'field_worker' ||
                                  editScopedRoles.some(
                                    (a) =>
                                      a.role === 'project_manager' ||
                                      a.role === 'team_member' ||
                                      a.role === 'field_worker'
                                  ) ? (
                                    <VillageAssignmentTable
                                      compact
                                      availableVillages={editGeo.villageItems}
                                      selectedVillages={editVillages}
                                      onChangeSelectedVillages={setEditVillages}
                                      title={
                                        editRole === 'field_worker'
                                          ? 'Village Assignment Table (Editable Villages)'
                                          : 'Village Assignment Table'
                                      }
                                      geoFilters={{
                                        sourceLabel: editGeo.sourceLabel,
                                        states: editGeo.states,
                                        districts: editGeo.districts,
                                        tehsils: editGeo.tehsils,
                                        blocks: editGeo.blocks,
                                        clusters: editGeo.clusters,
                                        gramPanchayats: editGeo.gramPanchayats,
                                        state: editState,
                                        district: editDistrict,
                                        tehsil: editTehsil,
                                        block: editBlock,
                                        cluster: editCluster,
                                        gramPanchayat: editGramPanchayat,
                                        onChangeState: !isTeamMemberVillagesOnlyMode
                                          ? (val) => {
                                              setEditState(val);
                                              setEditDistrict('');
                                              setEditTehsil('');
                                              setEditBlock('');
                                              setEditCluster('');
                                              setEditGramPanchayat('');
                                            }
                                          : undefined,
                                        onChangeDistrict: !isTeamMemberVillagesOnlyMode
                                          ? (val) => {
                                              setEditDistrict(val);
                                              setEditTehsil('');
                                              setEditBlock('');
                                              setEditCluster('');
                                              setEditGramPanchayat('');
                                            }
                                          : undefined,
                                        onChangeTehsil: (val) => {
                                          setEditTehsil(val);
                                          setEditBlock('');
                                          setEditCluster('');
                                          setEditGramPanchayat('');
                                        },
                                        onChangeBlock: (val) => {
                                          setEditBlock(val);
                                          setEditCluster('');
                                          setEditGramPanchayat('');
                                        },
                                        onChangeCluster: (val) => {
                                          setEditCluster(val);
                                          setEditGramPanchayat('');
                                        },
                                        onChangeGramPanchayat: setEditGramPanchayat,
                                      }}
                                    />
                                  ) : (
                                    !isTeamMemberVillagesOnlyMode && (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-white border border-slate-200">
                                        <div>
                                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                            State Scope
                                          </label>
                                          <select
                                            value={editState}
                                            onChange={(e) => {
                                              setEditState(e.target.value);
                                              setEditDistrict('');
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
                                            District Scope
                                          </label>
                                          <select
                                            value={editDistrict}
                                            onChange={(e) => setEditDistrict(e.target.value)}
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
                                    )
                                  )}

                                  <div className="flex justify-end gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => setEditingUserId(null)}
                                      className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={savingUserId === u.id}
                                      onClick={() => handleSaveUserEdit(u)}
                                      className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      {isTeamMemberVillagesOnlyMode
                                        ? 'Save Assigned Villages'
                                        : 'Save Changes'}
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TABLE 2: PRE-AUTHORIZED ROLE INVITATIONS */}
        {directoryViewTab !== 'registered' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 bg-[#DCE5FC] border-b border-[#c0d0f8] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Pre-Authorized Role Invitations
                </h3>
                <span className="text-xs text-slate-700 font-mono tabular-nums">
                  · {filteredInvitations.length}
                  {hasActiveDirectoryFilter ? ` / ${invitations.length}` : ''} pending
                </span>
              </div>
              <span className="text-[11px] text-slate-700">
                Automatically applied on first sign-in and synced with assigned Project Teams
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] text-slate-600">
                    <th className="py-2.5 px-3 font-semibold text-center w-10">#</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[200px]">
                      Invited User &amp; Email
                    </th>
                    <th className="py-2.5 px-3 font-semibold w-32">Status</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                      Pre-Authorized Role
                    </th>
                    <th className="py-2.5 px-3 font-semibold min-w-[150px]">Organizations</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[160px]">Projects</th>
                    <th className="py-2.5 px-3 font-semibold min-w-[190px]">
                      Location &amp; Villages
                    </th>
                    <th className="py-2.5 px-3 font-semibold min-w-[210px]">
                      Themes, Forms &amp; Permissions
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right min-w-[150px]">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && invitations.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 px-4 text-center text-xs text-slate-500">
                        Loading pre-authorized invitations...
                      </td>
                    </tr>
                  ) : filteredInvitations.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 px-4 text-center text-xs text-slate-500">
                        No pending pre-authorized role invitations.
                      </td>
                    </tr>
                  ) : (
                    filteredInvitations.map((inv, idx) => {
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
                      const locationHeader = [inv.districtName, inv.stateName]
                        .filter(Boolean)
                        .join(', ');
                      const canUnassignInv = Boolean(
                        profile &&
                          canManageTargetRole(profile.role, inv.role, profile) &&
                          !isTeamMemberVillagesOnlyMode
                      );
                      const invKey = `inv:${inv.id}`;
                      const isBusy = unassigningKey === invKey;
                      const isEditingInv = editingInvId === inv.id;
                      const isSavingInv = savingInvId === inv.id;

                      return (
                        <React.Fragment key={inv.id}>
                          <tr className="align-top hover:bg-slate-50/70">
                            <td className="py-3 px-3 text-center font-mono tabular-nums text-[11px] text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-3">
                              {inv.displayName && (
                                <div className="font-semibold text-slate-900">
                                  {inv.displayName}
                                </div>
                              )}
                              <div
                                className={
                                  inv.displayName
                                    ? 'text-[11px] text-slate-500 break-all'
                                    : 'font-semibold text-slate-900 break-all'
                                }
                              >
                                {inv.email}
                              </div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span className="text-[11px] font-semibold text-blue-700">
                                Pending Sign-in
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <div className="font-semibold text-slate-900">
                                {meta.shortLabel}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                Level {meta.level}
                              </div>
                              {(inv.scopedRoleAssignments?.length || 0) > 0 && (
                                <div className="mt-1.5 space-y-1">
                                  {inv.scopedRoleAssignments!.map((sc) => {
                                    const scMeta = getRoleMetadata(sc.role);
                                    const orgLabel =
                                      (sc.organizationId &&
                                        orgNameMap.get(sc.organizationId)) ||
                                      sc.organizationName ||
                                      (sc.organizationId ? sc.organizationId : 'All Orgs');
                                    const projLabel =
                                      (sc.projectId && projectNameMap.get(sc.projectId)) ||
                                      sc.projectName ||
                                      '';
                                    return (
                                      <div
                                        key={sc.id}
                                        className="rounded border border-indigo-200 bg-indigo-50/70 px-1.5 py-0.5 text-[10px] leading-tight"
                                      >
                                        <span className="font-semibold text-indigo-800">
                                          {scMeta.shortLabel}
                                        </span>
                                        <span className="text-slate-500"> · </span>
                                        <span className="text-slate-700 font-medium">
                                          {projLabel
                                            ? `${orgLabel} / ${projLabel}`
                                            : `${orgLabel} (All Projects)`}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {invOrgIds.length === 0 ? (
                                <span className="text-[11px] text-slate-400">
                                  {inv.role === 'admin' ? 'All Organizations' : 'Unassigned'}
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  {invOrgIds.map((oid, oIdx) => {
                                    const orgLabel =
                                      orgNameMap.get(oid) ||
                                      (oIdx === 0 && inv.organizationName
                                        ? inv.organizationName
                                        : oid);
                                    return permissions?.canManageProjects &&
                                      onNavigateToProjects ? (
                                      <button
                                        key={oid}
                                        type="button"
                                        onClick={() => onNavigateToProjects(oid, undefined)}
                                        className="block text-left text-[11px] font-medium text-indigo-700 hover:underline"
                                      >
                                        {orgLabel}
                                      </button>
                                    ) : (
                                      <div
                                        key={oid}
                                        className="text-[11px] font-medium text-slate-700"
                                      >
                                        {orgLabel}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {invProjItems.length === 0 ? (
                                <span className="text-[11px] text-slate-400">
                                  {inv.role === 'admin' ? 'All Projects' : 'Unassigned'}
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  {invProjItems.map((projItem) =>
                                    permissions?.canManageProjects && onNavigateToProjects ? (
                                      <button
                                        key={projItem.id}
                                        type="button"
                                        onClick={() =>
                                          onNavigateToProjects(projItem.orgId, projItem.id)
                                        }
                                        className="block text-left text-[11px] font-medium text-emerald-700 hover:underline"
                                      >
                                        {projItem.name}
                                      </button>
                                    ) : (
                                      <div
                                        key={projItem.id}
                                        className="text-[11px] font-medium text-slate-700"
                                      >
                                        {projItem.name}
                                      </div>
                                    )
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {locationHeader && (
                                <div className="text-[11px] font-medium text-slate-800">
                                  {locationHeader}
                                </div>
                              )}
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                {inv.assignedVillages.length === 0 ? (
                                  <span className="text-slate-400">All Villages</span>
                                ) : (
                                  <span>{inv.assignedVillages.join(', ')}</span>
                                )}
                              </div>
                              {invGeoSummary && (
                                <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-1">
                                  <GitBranch className="w-3 h-3 shrink-0" />
                                  <span className="truncate max-w-[200px]" title={invGeoSummary}>
                                    {invGeoSummary}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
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
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              {canUnassignInv ? (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy || isSavingInv}
                                    onClick={() =>
                                      isEditingInv
                                        ? setEditingInvId(null)
                                        : startEditingInvitation(inv)
                                    }
                                    className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-md text-[11px] font-semibold transition inline-flex items-center gap-1"
                                    title="Edit role & Organization/Project scoped roles"
                                  >
                                    {isEditingInv ? (
                                      <>
                                        <X className="w-3 h-3" />
                                        Close
                                      </>
                                    ) : (
                                      <>
                                        <Edit2 className="w-3 h-3" />
                                        Edit
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy || isSavingInv}
                                    onClick={() =>
                                      setUnassignTarget({ type: 'invitation', invitation: inv })
                                    }
                                    className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-md text-[11px] font-semibold transition inline-flex items-center gap-1"
                                    title="Unassign & remove this pre-authorized role invitation (Arithmetic CAPTCHA Protected)"
                                  >
                                    <UserX className="w-3 h-3" />
                                    {isBusy ? 'Removing...' : 'Unassign'}
                                    <CaptchaLockIndicator size="xs" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400">Read-only</span>
                              )}
                            </td>
                          </tr>

                          {isEditingInv && canUnassignInv && (
                            <tr className="bg-indigo-50/40">
                              <td colSpan={9} className="p-4 border-t border-indigo-200">
                                <div className="space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-indigo-200">
                                    <div className="text-xs font-bold text-slate-900">
                                      Edit Pre-Authorized Role &amp; Multi-Org / Multi-Project Scopes —{' '}
                                      <span className="text-indigo-700">{inv.email}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={isSavingInv}
                                        onClick={() => setEditingInvId(null)}
                                        className="px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-md text-xs font-semibold transition"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isSavingInv}
                                        onClick={() => void handleSaveInvitationEdit(inv)}
                                        className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white rounded-md text-xs font-semibold transition inline-flex items-center gap-1.5"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        {isSavingInv ? 'Saving...' : 'Save Changes'}
                                      </button>
                                    </div>
                                  </div>

                                  <RoleAssignmentTable
                                    compact
                                    assignableRoles={assignableRoles}
                                    selectedRole={editInvRole}
                                    onSelectRole={setEditInvRole}
                                    disabled={assignableRoles.length <= 1}
                                    title="Default / Primary Role"
                                  />

                                  {((!isActorSingleOrgLocked &&
                                    editInvRole !== 'admin' &&
                                    organizations.length > 0) ||
                                    ((isProjectScopedActor ||
                                      editInvRole === 'project_manager' ||
                                      editInvRole === 'team_member' ||
                                      editInvRole === 'field_worker') &&
                                      editInvAvailableProjects.length > 0)) && (
                                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                                      {!isActorSingleOrgLocked &&
                                        editInvRole !== 'admin' &&
                                        organizations.length > 0 && (
                                          <OrganizationSelectionTable
                                            organizations={organizations}
                                            selectedOrgIds={editInvOrgIds}
                                            allowUnrestrictedAll={actorOrgIds.length === 0}
                                            onToggleOrg={(orgId) =>
                                              toggleOrgSelection(
                                                editInvOrgIds,
                                                setEditInvOrgIds,
                                                editInvProjectIds,
                                                setEditInvProjectIds,
                                                orgId
                                              )
                                            }
                                            onSelectAll={() =>
                                              setEditInvOrgIds(organizations.map((o) => o.id))
                                            }
                                            onClearAll={() => setEditInvOrgIds([])}
                                          />
                                        )}

                                      {(isProjectScopedActor ||
                                        editInvRole === 'project_manager' ||
                                        editInvRole === 'team_member' ||
                                        editInvRole === 'field_worker') &&
                                        editInvAvailableProjects.length > 0 && (
                                          <ProjectSelectionTable
                                            projects={editInvAvailableProjects}
                                            selectedProjectIds={editInvProjectIds}
                                            orgNameMap={orgNameMap}
                                            locationCountByProject={locationCountByProject}
                                            onToggleProject={(projectId) =>
                                              toggleProjectSelection(
                                                editInvProjectIds,
                                                setEditInvProjectIds,
                                                projectId
                                              )
                                            }
                                            onSelectAll={() =>
                                              setEditInvProjectIds(
                                                editInvAvailableProjects.map((p) => p.id)
                                              )
                                            }
                                            onClearAll={() => setEditInvProjectIds([])}
                                          />
                                        )}
                                    </div>
                                  )}

                                  {assignableRoles.length > 0 &&
                                    (organizations.length > 0 ||
                                      accessibleProjects.length > 0) && (
                                      <ScopedRoleAssignmentsTable
                                        compact
                                        organizations={organizations}
                                        projects={accessibleProjects}
                                        assignableRoles={assignableRoles}
                                        rows={editInvScopedRoles}
                                        onChangeRows={setEditInvScopedRoles}
                                        defaultRole={editInvRole}
                                        defaultAccessMode={editInvAccessMode}
                                        selectedOrgIds={editInvOrgIds}
                                        selectedProjectIds={editInvProjectIds}
                                        allowAllOrganizations={actorOrgIds.length === 0}
                                        lockedOrgId={
                                          isActorSingleOrgLocked
                                            ? actorOrgIds[0] || null
                                            : null
                                        }
                                      />
                                    )}

                                  {editInvRole !== 'admin' && (
                                    <div className="flex items-center gap-3 pt-1">
                                      <span className="text-[11px] font-semibold text-slate-700">
                                        Default Access Mode:
                                      </span>
                                      <select
                                        value={editInvAccessMode}
                                        onChange={(e) =>
                                          setEditInvAccessMode(e.target.value as AccessMode)
                                        }
                                        className="px-2.5 py-1 bg-white border border-slate-200 rounded-md text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                      >
                                        <option value="edit">Edit Access</option>
                                        <option value="view_only">View Only</option>
                                      </select>
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Unassign Confirmation Modal with Math CAPTCHA */}
        {unassignTarget && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleConfirmUnassignWithCaptcha();
              }}
              className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {unassignTarget.type === 'user'
                      ? 'Confirm Registered Account Unassign'
                      : 'Confirm Pre-Authorized Invitation Unassign'}
                  </h4>
                  <p className="text-xs text-slate-600 mt-1">
                    {unassignTarget.type === 'user' ? (
                      <>
                        Are you sure you want to unassign projects, themes, forms, and villages
                        from{' '}
                        <strong className="text-slate-900">
                          {unassignTarget.user.displayName || unassignTarget.user.email}
                        </strong>{' '}
                        <span className="font-mono text-[11px] text-slate-500">
                          ({unassignTarget.user.email})
                        </span>
                        ?
                      </>
                    ) : (
                      <>
                        Are you sure you want to unassign and remove the pre-authorized role
                        invitation for{' '}
                        <strong className="text-slate-900">
                          {unassignTarget.invitation.displayName ||
                            unassignTarget.invitation.email}
                        </strong>{' '}
                        <span className="font-mono text-[11px] text-slate-500">
                          ({unassignTarget.invitation.email})
                        </span>
                        ?
                      </>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={Boolean(unassigningKey)}
                  onClick={() => setUnassignTarget(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Math CAPTCHA Box */}
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="unassign-math-captcha-input"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Solve Math CAPTCHA to unlock Unassign
                  </label>
                  <button
                    type="button"
                    disabled={Boolean(unassigningKey)}
                    onClick={() => {
                      setUnassignCaptcha(generateUnassignMathCaptcha());
                      setUnassignCaptchaInput('');
                      setUnassignCaptchaError(null);
                    }}
                    className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded inline-flex items-center gap-1 transition"
                    title="Generate a new math question"
                  >
                    <RefreshCw className="w-3 h-3" />
                    New Question
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <div className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-sm font-bold text-slate-900 tracking-wider select-none whitespace-nowrap">
                    {unassignCaptcha.expression} = ?
                  </div>
                  <input
                    id="unassign-math-captcha-input"
                    type="text"
                    inputMode="numeric"
                    autoFocus
                    autoComplete="off"
                    disabled={Boolean(unassigningKey)}
                    value={unassignCaptchaInput}
                    onChange={(e) => {
                      setUnassignCaptchaInput(e.target.value);
                      if (unassignCaptchaError) setUnassignCaptchaError(null);
                    }}
                    placeholder="Enter answer"
                    className={`flex-1 px-3 py-2 border rounded-lg text-sm font-mono tabular-nums bg-white focus:outline-none focus:ring-2 ${
                      unassignCaptchaInput.trim() === ''
                        ? 'border-slate-300 focus:ring-blue-500'
                        : isUnassignCaptchaSolved
                          ? 'border-emerald-400 text-emerald-800 focus:ring-emerald-500'
                          : 'border-rose-300 text-rose-800 focus:ring-rose-500'
                    }`}
                  />
                </div>

                {unassignCaptchaInput.trim() !== '' && isUnassignCaptchaSolved && (
                  <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    CAPTCHA verified — you can proceed with unassign.
                  </p>
                )}
                {unassignCaptchaError && (
                  <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {unassignCaptchaError}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(unassigningKey)}
                  onClick={() => setUnassignTarget(null)}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!isUnassignCaptchaSolved || Boolean(unassigningKey)}
                  className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <UserX className="w-3.5 h-3.5" />
                  {unassigningKey ? 'Unassigning...' : 'Confirm Unassign'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Portal Access & Data Entry Permission Confirmation Modal with Arithmetic CAPTCHA */}
        {pendingAccessAction && (() => {
          const targetUser = pendingAccessAction.user;
          const isBusy = savingUserId === targetUser.id;
          const isPortalAction = pendingAccessAction.kind === 'portal';
          const actionTitle = isPortalAction
            ? pendingAccessAction.nextActive
              ? 'Confirm Activate Portal Access'
              : 'Confirm Deactivate Portal Access'
            : pendingAccessAction.nextAccessMode === 'edit'
              ? 'Confirm Activate Data Entry Permission'
              : 'Confirm Deactivate Data Entry Permission';
          const actionButtonLabel = isPortalAction
            ? pendingAccessAction.nextActive
              ? 'Confirm Activate Portal'
              : 'Confirm Deactivate Portal'
            : pendingAccessAction.nextAccessMode === 'edit'
              ? 'Confirm Activate Data Entry'
              : 'Confirm Deactivate Data Entry';
          const actionButtonStyle = isPortalAction
            ? pendingAccessAction.nextActive
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-rose-600 hover:bg-rose-700'
            : pendingAccessAction.nextAccessMode === 'edit'
              ? 'bg-blue-600 hover:bg-blue-700'
              : 'bg-amber-600 hover:bg-amber-700';

          return (
            <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleConfirmAccessActionWithCaptcha();
                }}
                className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{actionTitle}</h4>
                    <p className="text-xs text-slate-600 mt-1">
                      {isPortalAction ? (
                        pendingAccessAction.nextActive ? (
                          <>
                            Are you sure you want to <strong>activate portal login access</strong>{' '}
                            for{' '}
                          </>
                        ) : (
                          <>
                            Are you sure you want to <strong>deactivate portal login access</strong>{' '}
                            (blocks sign-in and API access) for{' '}
                          </>
                        )
                      ) : pendingAccessAction.nextAccessMode === 'edit' ? (
                        <>
                          Are you sure you want to <strong>activate data entry permission</strong>{' '}
                          (allow creating &amp; editing records) for{' '}
                        </>
                      ) : (
                        <>
                          Are you sure you want to <strong>deactivate data entry permission</strong>{' '}
                          (switch account to View Only) for{' '}
                        </>
                      )}
                      <strong className="text-slate-900">
                        {targetUser.displayName || targetUser.email}
                      </strong>{' '}
                      <span className="font-mono text-[11px] text-slate-500">
                        ({targetUser.email})
                      </span>
                      ?
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setPendingAccessAction(null)}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded"
                    title="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Arithmetic CAPTCHA Box */}
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="access-control-math-captcha-input"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Solve Arithmetic CAPTCHA to confirm
                    </label>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setAccessCaptcha(generateUnassignMathCaptcha());
                        setAccessCaptchaInput('');
                        setAccessCaptchaError(null);
                      }}
                      className="px-2 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 rounded inline-flex items-center gap-1 transition"
                      title="Generate a new arithmetic question"
                    >
                      <RefreshCw className="w-3 h-3" />
                      New Question
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="px-3.5 py-2 bg-white border border-slate-300 rounded-lg font-mono tabular-nums text-sm font-bold text-slate-900 tracking-wider select-none whitespace-nowrap">
                      {accessCaptcha.expression} = ?
                    </div>
                    <input
                      id="access-control-math-captcha-input"
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      autoComplete="off"
                      disabled={isBusy}
                      value={accessCaptchaInput}
                      onChange={(e) => {
                        setAccessCaptchaInput(e.target.value);
                        if (accessCaptchaError) setAccessCaptchaError(null);
                      }}
                      placeholder="Enter answer"
                      className={`flex-1 px-3 py-2 border rounded-lg text-sm font-mono tabular-nums bg-white focus:outline-none focus:ring-2 ${
                        accessCaptchaInput.trim() === ''
                          ? 'border-slate-300 focus:ring-blue-500'
                          : isAccessCaptchaSolved
                            ? 'border-emerald-400 text-emerald-800 focus:ring-emerald-500'
                            : 'border-rose-300 text-rose-800 focus:ring-rose-500'
                      }`}
                    />
                  </div>

                  {accessCaptchaInput.trim() !== '' && isAccessCaptchaSolved && (
                    <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      CAPTCHA verified — you can proceed.
                    </p>
                  )}
                  {accessCaptchaError && (
                    <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {accessCaptchaError}
                    </p>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setPendingAccessAction(null)}
                    className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!isAccessCaptchaSolved || isBusy}
                    className={`px-3.5 py-2 ${actionButtonStyle} disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5`}
                  >
                    {isPortalAction ? (
                      <Power className="w-3.5 h-3.5" />
                    ) : pendingAccessAction.nextAccessMode === 'edit' ? (
                      <FileCheck2 className="w-3.5 h-3.5" />
                    ) : (
                      <FileX2 className="w-3.5 h-3.5" />
                    )}
                    {isBusy ? 'Updating...' : actionButtonLabel}
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-[#B8CDFA] rounded-xl border border-[#98b4ee] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-white/90 text-slate-900 flex items-center justify-center shrink-0 shadow-xs">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {isTeamMemberDelegatedMode
                ? 'Field Worker Management (Delegated L2.1 Access)'
                : isTeamMemberMode
                  ? 'Assigned Project Team & Audit Logs'
                  : isPmScopedMode
                    ? 'Team Members (Level 2.1) & Field Workers Management'
                    : isStateInchargeMode
                      ? 'State Team Members & Role Assignment'
                      : 'Security Levels & Access Control'}
            </h2>
            <p className="text-xs text-slate-800 mt-1">
              {isTeamMemberDelegatedMode
                ? isTeamMemberVillagesOnlyMode
                  ? 'Your Project Manager has delegated village assignment rights for Field Workers in your assigned project(s).'
                  : 'Create Field Workers and assign editable villages for your assigned project(s) under delegated Level 2.1 permissions.'
                : isTeamMemberMode
                  ? 'View your assigned project team directory, security capability matrix, and assigned project audit logs.'
                  : isPmScopedMode
                    ? 'Create Team Members (Level 2.1) with granular theme/form View, Edit/Fill, Hide, Temp Form & Field Worker delegation checkboxes, or create Field Workers with multi-village scope.'
                    : isStateInchargeMode
                      ? 'Create Team Members and assign State Incharge, Project Manager, Team Member (Level 2.1), or Field Worker roles with custom forms, themes, and access controls.'
                      : 'Create Team Members and assign roles across Admin (L4), State Incharge (L3), Project Manager (L2), Team Member (L2.1), and Field Worker (L1) with Organization/Project isolation.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onNavigateToUserDirectory && (
            <button
              type="button"
              onClick={() =>
                onNavigateToUserDirectory(
                  filterOrgId !== 'ALL' ? filterOrgId : undefined,
                  filterProjectId !== 'ALL' ? filterProjectId : undefined
                )
              }
              className="px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
            >
              <Users className="w-3.5 h-3.5" />
              User Directory ({totalDirectoryCount})
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
          {permissions?.canManageProjects && onNavigateToProjects && (
            <button
              type="button"
              onClick={() =>
                onNavigateToProjects(
                  filterOrgId !== 'ALL' ? filterOrgId : undefined,
                  filterProjectId !== 'ALL' ? filterProjectId : undefined
                )
              }
              className="px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition flex items-center gap-1.5 shadow-xs"
            >
              <Building2 className="w-3.5 h-3.5" />
              Organizations &amp; Projects
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
          <button
            onClick={() => void Promise.all([fetchSecurityData(), refreshConfig()])}
            className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 rounded-lg transition flex items-center gap-1.5 shadow-xs"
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
              ? 'bg-[#ACC9F8] text-slate-950 border border-[#6C93EE] shadow-sm ring-2 ring-[#6C93EE]/35'
              : 'bg-[#ACC9F8]/75 text-slate-900 hover:bg-[#ACC9F8] border border-[#8CB1F4]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          {isTeamMemberDelegatedMode
            ? `Field Workers (${users.length})`
            : isTeamMemberMode
              ? `Assigned Project Team (${users.length})`
              : isPmScopedMode
                ? `Team Members & Field Workers (${users.length})`
                : `Team & Role Assignments (${users.length})`}
        </button>

        {canManageWorkAssignmentTab && (
          <button
            onClick={() => setSubTab('work_assignment')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
              subTab === 'work_assignment'
                ? 'bg-[#ACC9F8] text-slate-950 border border-[#6C93EE] shadow-sm ring-2 ring-[#6C93EE]/35'
                : 'bg-[#ACC9F8]/75 text-slate-900 hover:bg-[#ACC9F8] border border-[#8CB1F4]'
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
              ? 'bg-[#ACC9F8] text-slate-950 border border-[#6C93EE] shadow-sm ring-2 ring-[#6C93EE]/35'
              : 'bg-[#ACC9F8]/75 text-slate-900 hover:bg-[#ACC9F8] border border-[#8CB1F4]'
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
                ? 'bg-[#ACC9F8] text-slate-950 border border-[#6C93EE] shadow-sm ring-2 ring-[#6C93EE]/35'
                : 'bg-[#ACC9F8]/75 text-slate-900 hover:bg-[#ACC9F8] border border-[#8CB1F4]'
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
              <div className="flex items-center gap-2.5 -mx-6 -mt-6 px-6 py-4 rounded-t-xl mb-5 bg-[#B8CDFA] border-b border-[#98b4ee]">
                <div className="w-9 h-9 rounded-lg bg-white/90 text-blue-700 flex items-center justify-center shrink-0 shadow-xs">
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
                  <p className="text-[11px] text-slate-800 mt-0.5">
                    {inviteRole === 'team_member'
                      ? 'Use the Level 2.1 Work Assignment Table below to assign Themes, Theme-filtered Forms, View/Edit/Hide checkboxes, and delegated permissions.'
                      : 'Create a new account or update an existing member with Role, Forms, Themes, and Village access.'}
                  </p>
                </div>
              </div>

              <form onSubmit={handleInviteSubmit} className="space-y-5">
                {/* Basic Member Identity */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
                </div>

                {/* 1. Tabular Role Assignment Table (with Checkboxes & Add Row) */}
                <RoleAssignmentTable
                  assignableRoles={assignableRoles}
                  selectedRole={inviteRole}
                  onSelectRole={setInviteRole}
                  disabled={assignableRoles.length === 0}
                  title="Role Assignment Table"
                />

                {/* 2. Tabular Organization & Project Selection */}
                {((!isActorSingleOrgLocked &&
                  inviteRole !== 'admin' &&
                  organizations.length > 0) ||
                  ((isProjectScopedActor ||
                    inviteRole === 'project_manager' ||
                    inviteRole === 'team_member' ||
                    inviteRole === 'field_worker') &&
                    inviteAvailableProjects.length > 0)) && (
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {!isActorSingleOrgLocked &&
                      inviteRole !== 'admin' &&
                      organizations.length > 0 && (
                        <OrganizationSelectionTable
                          organizations={organizations}
                          selectedOrgIds={inviteOrgIds}
                          allowUnrestrictedAll={actorOrgIds.length === 0}
                          onToggleOrg={(orgId) =>
                            toggleOrgSelection(
                              inviteOrgIds,
                              setInviteOrgIds,
                              inviteProjectIds,
                              setInviteProjectIds,
                              orgId,
                              (orgState, orgDist) => {
                                if (!inviteState && orgState) setInviteState(orgState);
                                if (!inviteDistrict && orgDist) setInviteDistrict(orgDist);
                              }
                            )
                          }
                          onSelectAll={() =>
                            setInviteOrgIds(organizations.map((o) => o.id))
                          }
                          onClearAll={() => setInviteOrgIds([])}
                        />
                      )}

                    {(isProjectScopedActor ||
                      inviteRole === 'project_manager' ||
                      inviteRole === 'team_member' ||
                      inviteRole === 'field_worker') &&
                      inviteAvailableProjects.length > 0 && (
                        <ProjectSelectionTable
                          projects={inviteAvailableProjects}
                          selectedProjectIds={inviteProjectIds}
                          orgNameMap={orgNameMap}
                          locationCountByProject={locationCountByProject}
                          onToggleProject={(projectId) =>
                            toggleProjectSelection(
                              inviteProjectIds,
                              setInviteProjectIds,
                              projectId,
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
                          onSelectAll={() => {
                            setInviteProjectIds(inviteAvailableProjects.map((p) => p.id));
                            setInviteTehsil('');
                            setInviteBlock('');
                            setInviteCluster('');
                            setInviteGramPanchayat('');
                          }}
                          onClearAll={() => {
                            setInviteProjectIds([]);
                            setInviteTehsil('');
                            setInviteBlock('');
                            setInviteCluster('');
                            setInviteGramPanchayat('');
                          }}
                        />
                      )}
                  </div>
                )}

                {/* 2b. Multi-Organization / Multi-Project Wise Role Matrix (Same or Different Roles per Scope) */}
                {!isTeamMemberVillagesOnlyMode &&
                  assignableRoles.length > 0 &&
                  (organizations.length > 0 || accessibleProjects.length > 0) && (
                    <ScopedRoleAssignmentsTable
                      organizations={organizations}
                      projects={accessibleProjects}
                      assignableRoles={assignableRoles}
                      rows={inviteScopedRoles}
                      onChangeRows={setInviteScopedRoles}
                      defaultRole={inviteRole}
                      defaultAccessMode={inviteAccessMode}
                      selectedOrgIds={inviteOrgIds}
                      selectedProjectIds={inviteProjectIds}
                      allowAllOrganizations={actorOrgIds.length === 0}
                      lockedOrgId={
                        isActorSingleOrgLocked ? actorOrgIds[0] || null : null
                      }
                    />
                  )}

                {/* 3. Tabular Theme & Form Assignment (with Checkboxes & Add Row) */}
                {hasRoleInProfileOrScopes(
                  inviteRole,
                  'team_member',
                  inviteScopedRoles
                ) ? (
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
                      viewForms={inviteViewForms}
                      onChangeViewForms={setInviteViewForms}
                      editForms={inviteEditForms}
                      onChangeEditForms={setInviteEditForms}
                    />
                  )
                )}

                {/* 4. Tabular Village Assignment & Linked Geographic Hierarchy (with Checkboxes & Add Row) */}
                {isProjectScopedActor ||
                inviteRole === 'project_manager' ||
                inviteRole === 'team_member' ||
                inviteRole === 'field_worker' ||
                inviteScopedRoles.some(
                  (a) =>
                    a.role === 'project_manager' ||
                    a.role === 'team_member' ||
                    a.role === 'field_worker'
                ) ? (
                  <VillageAssignmentTable
                    availableVillages={inviteGeo.villageItems}
                    selectedVillages={inviteVillages}
                    onChangeSelectedVillages={setInviteVillages}
                    title={
                      inviteRole === 'field_worker'
                        ? 'Village Assignment Table (Editable Villages for Field Worker)'
                        : 'Village Assignment Table'
                    }
                    subtitle={
                      inviteRole === 'field_worker'
                        ? 'Field Workers can view all project villages, and edit forms only for checked villages.'
                        : 'Select villages with checkboxes.'
                    }
                    geoFilters={{
                      sourceLabel: inviteGeo.sourceLabel,
                      states: inviteGeo.states,
                      districts: inviteGeo.districts,
                      tehsils: inviteGeo.tehsils,
                      blocks: inviteGeo.blocks,
                      clusters: inviteGeo.clusters,
                      gramPanchayats: inviteGeo.gramPanchayats,
                      state: inviteState,
                      district: inviteDistrict,
                      tehsil: inviteTehsil,
                      block: inviteBlock,
                      cluster: inviteCluster,
                      gramPanchayat: inviteGramPanchayat,
                      onChangeState: (val) => {
                        setInviteState(val);
                        setInviteDistrict('');
                        setInviteTehsil('');
                        setInviteBlock('');
                        setInviteCluster('');
                        setInviteGramPanchayat('');
                      },
                      onChangeDistrict: (val) => {
                        setInviteDistrict(val);
                        setInviteTehsil('');
                        setInviteBlock('');
                        setInviteCluster('');
                        setInviteGramPanchayat('');
                      },
                      onChangeTehsil: (val) => {
                        setInviteTehsil(val);
                        setInviteBlock('');
                        setInviteCluster('');
                        setInviteGramPanchayat('');
                      },
                      onChangeBlock: (val) => {
                        setInviteBlock(val);
                        setInviteCluster('');
                        setInviteGramPanchayat('');
                      },
                      onChangeCluster: (val) => {
                        setInviteCluster(val);
                        setInviteGramPanchayat('');
                      },
                      onChangeGramPanchayat: setInviteGramPanchayat,
                    }}
                  />
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        State Scope
                      </label>
                      <select
                        value={inviteState}
                        onChange={(e) => {
                          setInviteState(e.target.value);
                          setInviteDistrict('');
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
                        District Scope
                      </label>
                      <select
                        value={inviteDistrict}
                        onChange={(e) => setInviteDistrict(e.target.value)}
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
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  <button
                    type="button"
                    disabled={savingInvite}
                    onClick={() => {
                      const defaultRole: SecurityRole = isPmScopedMode
                        ? 'team_member'
                        : 'field_worker';
                      setInviteEmail('');
                      setInviteName('');
                      setInviteRole(
                        assignableRoles.includes(defaultRole)
                          ? defaultRole
                          : assignableRoles[0] || defaultRole
                      );
                      setInviteAccessMode('edit');
                      setInviteAssignedForms([]);
                      setInviteAssignedThemes([]);
                      setInviteViewForms([]);
                      setInviteEditForms([]);
                      setInviteWorkRows([createEmptyWorkAssignmentRow(0)]);
                      setInviteWorkCaps(EMPTY_CAPABILITIES);
                      setInviteOrgIds(isActorSingleOrgLocked ? actorOrgIds : []);
                      setInviteProjectIds([]);
                      setInviteScopedRoles([]);
                      setInviteState('');
                      setInviteDistrict('');
                      setInviteTehsil('');
                      setInviteBlock('');
                      setInviteCluster('');
                      setInviteGramPanchayat('');
                      setInviteVillages([]);
                      setStatusMessage(null);
                    }}
                    className="px-4 py-2.5 bg-[#800000] hover:bg-[#660000] disabled:opacity-60 text-white border border-[#800000] rounded-lg text-xs font-semibold transition inline-flex items-center justify-center gap-2"
                  >
                    <X className="w-4 h-4" />
                    Clear Form
                  </button>
                  <button
                    type="submit"
                    disabled={savingInvite}
                    className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition inline-flex items-center justify-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    {savingInvite
                      ? 'Saving Assignment...'
                      : inviteRole === 'team_member'
                        ? 'Save Level 2.1 Team Member & Work Assignment'
                        : inviteRole === 'field_worker'
                          ? 'Save Access'
                          : 'Save Security Assignment'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Link card directing to User Directory (Registered Accounts & Pre-Authorized Role Invitations) */}
          <div className="lg:col-span-12">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Registered Accounts ({users.length}) &amp; Pre-Authorized Invitations (
                  {invitations.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  View all registered users and pending role invitations in complete tabular format with Edit Access and Unassign controls inside User Directory.
                </p>
              </div>
              {onNavigateToUserDirectory && (
                <button
                  type="button"
                  onClick={() =>
                    onNavigateToUserDirectory(
                      filterOrgId !== 'ALL' ? filterOrgId : undefined,
                      filterProjectId !== 'ALL' ? filterProjectId : undefined
                    )
                  }
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition shrink-0 whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5" />
                  Open User Directory
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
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
              <table className="w-full text-left border-collapse text-xs min-w-[1140px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-700">
                    <th className="py-3 px-3 font-bold">Team Member (L2.1)</th>
                    <th className="py-3 px-3 font-bold">Assigned Theme</th>
                    <th className="py-3 px-3 font-bold">Assigned Form</th>
                    <th className="py-3 px-3 font-bold">Assigned Villages</th>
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
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[10px] text-slate-500">
                              {entry.kind === 'invitation' && (
                                <span className="font-semibold text-amber-700">
                                  Pending Invite
                                </span>
                              )}
                              {entry.assignedOrganizationIds.map((oid) =>
                                permissions?.canManageProjects && onNavigateToProjects ? (
                                  <button
                                    key={oid}
                                    type="button"
                                    onClick={() => onNavigateToProjects(oid, undefined)}
                                    className="font-semibold text-indigo-700 hover:underline transition"
                                  >
                                    {orgNameMap.get(oid) || oid}
                                  </button>
                                ) : (
                                  <span key={oid} className="font-semibold text-indigo-700">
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
                                    className="font-semibold text-emerald-700 hover:underline transition"
                                  >
                                    {projectNameMap.get(pid) || pid}
                                  </button>
                                ) : (
                                  <span key={pid} className="font-semibold text-emerald-700">
                                    {projectNameMap.get(pid) || pid}
                                  </span>
                                )
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 max-w-[175px]">
                            {themeNames.length > 0 ? (
                              <span className="text-[11px] text-slate-700">
                                {themeNames.slice(0, 3).join(' · ')}
                                {themeNames.length > 3 ? ` +${themeNames.length - 3}` : ''}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">All Themes</span>
                            )}
                          </td>
                          <td className="py-3 px-3 max-w-[185px]">
                            {formNames.length > 0 ? (
                              <span className="text-[11px] text-slate-700">
                                {formNames.slice(0, 3).join(' · ')}
                                {formNames.length > 3 ? ` +${formNames.length - 3}` : ''}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">All Forms</span>
                            )}
                          </td>
                          <td className="py-3 px-3 max-w-[165px]">
                            {entry.assignedVillages.length > 0 ? (
                              <span className="text-[11px] text-slate-700">
                                {entry.assignedVillages.slice(0, 3).join(', ')}
                                {entry.assignedVillages.length > 3
                                  ? ` +${entry.assignedVillages.length - 3}`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">All Villages</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center font-mono tabular-nums">
                            {entry.viewForms.length > 0 ? (
                              <span className="font-bold text-sky-700">
                                {entry.viewForms.length}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center font-mono tabular-nums">
                            {entry.editForms.length > 0 ? (
                              <span className="font-bold text-emerald-700">
                                {entry.editForms.length}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center font-mono tabular-nums">
                            {entry.hiddenForms.length > 0 ? (
                              <span className="font-bold text-rose-700">
                                {entry.hiddenForms.length}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center">
                            {entry.canCreateTempForms ? (
                              <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                            ) : (
                              <X className="w-4 h-4 text-slate-300 mx-auto" />
                            )}
                          </td>
                          <td className="py-3 px-2 text-center">
                            {entry.canCreateFieldWorkers ? (
                              <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                            ) : (
                              <X className="w-4 h-4 text-slate-300 mx-auto" />
                            )}
                          </td>
                          <td className="py-3 px-2 text-center">
                            {entry.canAssignVillagesToFieldWorkers ? (
                              <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                            ) : (
                              <X className="w-4 h-4 text-slate-300 mx-auto" />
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
                                  setWaRole(entry.role);
                                  setWaRows(built.rows);
                                  setWaCaps(built.capabilities);
                                  setWaVillages(entry.assignedVillages || []);
                                  setWaTehsil('');
                                  setWaBlock('');
                                  setWaCluster('');
                                  setWaGramPanchayat('');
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
                          <tr className="bg-slate-50/70">
                            <td colSpan={11} className="p-4">
                              <div className="space-y-4">
                                {/* 1. Tabular Role Assignment Table (Checkbox + Add Row) */}
                                <RoleAssignmentTable
                                  compact
                                  assignableRoles={assignableRoles}
                                  selectedRole={waRole}
                                  onSelectRole={setWaRole}
                                  disabled={assignableRoles.length <= 1}
                                  title="Role Assignment Table"
                                />

                                {/* 2. Tabular Theme & Form Work Assignment Table (Checkboxes + Add New Theme + Add Row) */}
                                <TeamWorkAssignmentTable
                                  rows={waRows}
                                  onChangeRows={setWaRows}
                                  capabilities={waCaps}
                                  onChangeCapabilities={setWaCaps}
                                />

                                {/* 3. Tabular Village Assignment Table (Checkboxes + Add Row) */}
                                <VillageAssignmentTable
                                  compact
                                  availableVillages={waGeo.villageItems}
                                  selectedVillages={waVillages}
                                  onChangeSelectedVillages={setWaVillages}
                                  title="Village Assignment Table"
                                  geoFilters={{
                                    sourceLabel: waGeo.sourceLabel,
                                    states: waGeo.states,
                                    districts: waGeo.districts,
                                    tehsils: waGeo.tehsils,
                                    blocks: waGeo.blocks,
                                    clusters: waGeo.clusters,
                                    gramPanchayats: waGeo.gramPanchayats,
                                    state: activeWaEntry?.stateName || '',
                                    district: activeWaEntry?.districtName || '',
                                    tehsil: waTehsil,
                                    block: waBlock,
                                    cluster: waCluster,
                                    gramPanchayat: waGramPanchayat,
                                    onChangeTehsil: (val) => {
                                      setWaTehsil(val);
                                      setWaBlock('');
                                      setWaCluster('');
                                      setWaGramPanchayat('');
                                    },
                                    onChangeBlock: (val) => {
                                      setWaBlock(val);
                                      setWaCluster('');
                                      setWaGramPanchayat('');
                                    },
                                    onChangeCluster: (val) => {
                                      setWaCluster(val);
                                      setWaGramPanchayat('');
                                    },
                                    onChangeGramPanchayat: setWaGramPanchayat,
                                  }}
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
          <div className="p-5 bg-[#808080] border-b border-[#6e6e6e]">
            <h3 className="text-sm font-bold text-white">
              5-Tier Security Capability Matrix
            </h3>
            <p className="text-xs text-white/90 mt-0.5">
              Every permission below is enforced directly on the Cloud SQL server API. Level 2.1 Team Member capabilities marked &quot;By Table&quot; are controlled per member via the Project Manager&apos;s Work Assignment Table.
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
                    label: 'View Assigned Project Audit Logs & Team Directory',
                    key: 'canViewProjectAuditAndTeam' as const,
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
              {isPmScopedMode || isTeamMemberMode
                ? 'Immutable Cloud SQL audit record for your assigned project(s) and actions.'
                : 'Immutable Cloud SQL audit record of data changes and security level updates.'}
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
