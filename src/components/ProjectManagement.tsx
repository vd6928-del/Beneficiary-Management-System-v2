/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FolderKanban,
  Plus,
  MapPin,
  Users,
  Trash2,
  Edit2,
  Check,
  X,
  RefreshCw,
  AlertCircle,
  Building2,
  UserPlus,
  Shield,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  ROLE_HIERARCHY,
  buildWorkAssignmentFromProfile,
  canManageTargetRole,
  compileWorkAssignmentPayload,
  createEmptyWorkAssignmentRow,
  getAssignableRoles,
  getEffectiveAssignedOrgIds,
  getRoleMetadata,
  hasOverlappingOrgScope,
  type AccessMode,
  type SecurityRole,
  type TeamWorkAssignmentRow,
  type TeamWorkCapabilities,
} from '../lib/roles';
import {
  VILLAGES,
  type OrganizationRecord,
  type ProjectLocation,
  type ProjectRecord,
  type ProjectTeamMember,
} from '../types';
import {
  createOrganizationRecord,
  deleteOrganizationRecord,
  listOrganizations,
  subscribeOrganizations,
  updateOrganizationRecord,
} from '../db/organizations';
import {
  addProjectLocationsBatch,
  addProjectTeamMemberRecord,
  createProjectRecord,
  deleteProjectLocationRecord,
  deleteProjectRecord,
  deleteProjectTeamMemberRecord,
  listProjectsBundle,
  subscribeProjectLocations,
  subscribeProjects,
  subscribeProjectTeam,
  updateProjectLocationRecord,
  updateProjectRecord,
  updateProjectTeamMemberRecord,
} from '../db/projects';
import {
  listInvitationsForActor,
  listUsersForActor,
  recordAuditLog,
  removeProjectFromUserAssignment,
  resolveTenantAdminUid,
  syncProjectAssignmentToUser,
} from '../db/users';
import { formatFirestoreUserMessage } from '../services/firestoreService';
import ProjectLocationTableForm, {
  createEmptyProjectLocationRow,
  createInitialProjectLocationRows,
  evaluateProjectLocationRows,
  type ProjectLocationDraftRow,
} from './ProjectLocationTableForm';

import { dedupeInEntryOrder, sortByEntryOrder } from '../lib/geoHierarchy';
import {
  TeamPermissionBadges,
  TeamPermissionsFields,
} from './TeamPermissionsFields';
import { TeamWorkAssignmentTable } from './TeamWorkAssignmentTable';

interface StaffSuggestion {
  displayName: string;
  email: string;
  role: SecurityRole;
  accountStatus: 'active' | 'suspended' | 'invited';
  organizationId: string | null;
  assignedOrganizationIds: string[];
  assignedProjectIds: string[];
  assignedVillages: string[];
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
}

function uniqueSortedStrings(values: string[], includeCurrent?: string): string[] {
  const out = dedupeInEntryOrder(values);
  const cur = includeCurrent?.trim();
  if (cur && !out.some((v) => v.toLowerCase() === cur.toLowerCase())) {
    out.unshift(cur);
  }
  return out;
}

export interface ProjectManagementProps {
  initialOrgId?: string;
  initialProjectId?: string;
  onNavigateToSecurity?: (orgId?: string, projectId?: string) => void;
}

export default function ProjectManagement({
  initialOrgId,
  initialProjectId,
  onNavigateToSecurity,
}: ProjectManagementProps = {}) {
  const { profile, permissions } = useAuth();
  const {
    userAssignedOrganizationIds,
    activeOrganizationId,
    isOrganizationLocked,
    setActiveOrganizationId,
    userAssignedProjectIds,
    locationDirectory,
    allStates,
    allDistricts,
    refreshConfig,
  } = usePortalConfig();
  const canManageOrgs = Boolean(permissions?.canManageOrganizations);
  const canCreateOrDeleteProject =
    profile?.role === 'admin' || profile?.role === 'state_incharge';
  const isPmOnly = profile?.role === 'project_manager';
  const isTeamMemberDelegated = Boolean(
    profile?.role === 'team_member' &&
      (profile.canCreateFieldWorkers || profile.canAssignVillagesToFieldWorkers)
  );
  const isTeamMemberVillagesOnly = Boolean(
    profile?.role === 'team_member' &&
      !profile.canCreateFieldWorkers &&
      profile.canAssignVillagesToFieldWorkers
  );
  const canManageProjectDetailsAndLocations = !isTeamMemberDelegated;
  const singleLockedOrgId =
    userAssignedOrganizationIds && userAssignedOrganizationIds.length === 1
      ? userAssignedOrganizationIds[0]
      : null;
  const tenantAdminUid = profile ? resolveTenantAdminUid(profile) : '';

  const assignableRoles = useMemo<SecurityRole[]>(
    () => (profile ? getAssignableRoles(profile.role, profile) : []),
    [profile]
  );

  // Organizations & Projects state
  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string>(
    singleLockedOrgId || activeOrganizationId || 'ALL'
  );
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [locations, setLocations] = useState<ProjectLocation[]>([]);
  const [teamMembers, setTeamMembers] = useState<ProjectTeamMember[]>([]);
  const [staffList, setStaffList] = useState<StaffSuggestion[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'locations' | 'team'>(
    isTeamMemberDelegated ? 'team' : 'locations'
  );

  // Keep selectedOrgId synchronized with top-header active organization workspace & deep-link props
  useEffect(() => {
    if (initialOrgId && !singleLockedOrgId) {
      setSelectedOrgId(initialOrgId);
      return;
    }
    const target = singleLockedOrgId || activeOrganizationId || 'ALL';
    setSelectedOrgId(target);
  }, [singleLockedOrgId, activeOrganizationId, initialOrgId]);

  useEffect(() => {
    if (initialProjectId) {
      setSelectedProjectId(initialProjectId);
    }
  }, [initialProjectId]);

  const handleSelectOrg = useCallback(
    (orgId: string) => {
      if (isOrganizationLocked && singleLockedOrgId) {
        setSelectedOrgId(singleLockedOrgId);
        return;
      }
      setSelectedOrgId(orgId);
      setActiveOrganizationId(orgId);
    },
    [isOrganizationLocked, singleLockedOrgId, setActiveOrganizationId]
  );

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit Organization Form State
  const [showOrgForm, setShowOrgForm] = useState(false);
  const [editingOrgId, setEditingOrgId] = useState<string | null>(null);
  const [orgName, setOrgName] = useState('');
  const [orgCode, setOrgCode] = useState('');
  const [orgState, setOrgState] = useState('');
  const [orgDistrict, setOrgDistrict] = useState('');
  const [orgContactPerson, setOrgContactPerson] = useState('');
  const [orgContactEmail, setOrgContactEmail] = useState('');
  const [orgContactPhone, setOrgContactPhone] = useState('');
  const [orgStatus, setOrgStatus] = useState<'Active' | 'Inactive'>('Active');
  const [orgDesc, setOrgDesc] = useState('');
  const [savingOrg, setSavingOrg] = useState(false);

  // Create / Edit Project Form State (Organization -> Project Name, State, District, Tehsil, Block, Cluster)
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projOrgId, setProjOrgId] = useState('');
  const [projName, setProjName] = useState('');
  const [projCode, setProjCode] = useState('');
  const [projState, setProjState] = useState('');
  const [projDistrict, setProjDistrict] = useState('');
  const [projTehsil, setProjTehsil] = useState('');
  const [projBlock, setProjBlock] = useState('');
  const [projCluster, setProjCluster] = useState('');
  const [projStatus, setProjStatus] = useState<'Active' | 'Completed' | 'On Hold'>('Active');
  const [projDesc, setProjDesc] = useState('');
  const [projManagerEmails, setProjManagerEmails] = useState<string[]>([]);
  const [quickPmName, setQuickPmName] = useState('');
  const [quickPmEmail, setQuickPmEmail] = useState('');
  const [projVillageRows, setProjVillageRows] = useState<ProjectLocationDraftRow[]>(() =>
    createInitialProjectLocationRows(3)
  );
  const [savingProject, setSavingProject] = useState(false);

  // Add / Edit Project Villages Table Form State (Location Directory integrated)
  const [editingLocationId, setEditingLocationId] = useState<string | null>(null);
  const [locDraftRows, setLocDraftRows] = useState<ProjectLocationDraftRow[]>(() =>
    createInitialProjectLocationRows(3)
  );
  const [savingLocation, setSavingLocation] = useState(false);

  // Add Team Member / Field Worker Form State (supports multiple villages, forms, themes, edit/view-only & L2.1 work assignment table)
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<SecurityRole>(
    isPmOnly ? 'team_member' : 'field_worker'
  );
  const [memberAccessMode, setMemberAccessMode] = useState<AccessMode>('edit');
  const [memberAssignedForms, setMemberAssignedForms] = useState<string[]>([]);
  const [memberAssignedThemes, setMemberAssignedThemes] = useState<string[]>([]);
  const [memberViewForms, setMemberViewForms] = useState<string[]>([]);
  const [memberEditForms, setMemberEditForms] = useState<string[]>([]);
  const [memberWorkRows, setMemberWorkRows] = useState<TeamWorkAssignmentRow[]>(() => [
    createEmptyWorkAssignmentRow(0),
  ]);
  const [memberWorkCaps, setMemberWorkCaps] = useState<TeamWorkCapabilities>({
    canCreateTempForms: false,
    canCreateFieldWorkers: false,
    canAssignVillagesToFieldWorkers: false,
  });
  const [assignedTehsil, setAssignedTehsil] = useState('');
  const [assignedBlock, setAssignedBlock] = useState('');
  const [assignedCluster, setAssignedCluster] = useState('');
  const [assignedGramPanchayat, setAssignedGramPanchayat] = useState('');
  const [assignedVillages, setAssignedVillages] = useState<string[]>([]);
  const [customVillageInput, setCustomVillageInput] = useState('');
  const [savingTeam, setSavingTeam] = useState(false);

  // Inline multi-village & permission editor for existing team members
  const [editingTeamMemberId, setEditingTeamMemberId] = useState<string | null>(null);
  const [editMemberVillages, setEditMemberVillages] = useState<string[]>([]);
  const [editMemberAccessMode, setEditMemberAccessMode] = useState<AccessMode>('edit');
  const [editMemberAssignedForms, setEditMemberAssignedForms] = useState<string[]>([]);
  const [editMemberAssignedThemes, setEditMemberAssignedThemes] = useState<string[]>([]);
  const [editMemberViewForms, setEditMemberViewForms] = useState<string[]>([]);
  const [editMemberEditForms, setEditMemberEditForms] = useState<string[]>([]);
  const [editMemberWorkRows, setEditMemberWorkRows] = useState<TeamWorkAssignmentRow[]>(
    () => [createEmptyWorkAssignmentRow(0)]
  );
  const [editMemberWorkCaps, setEditMemberWorkCaps] = useState<TeamWorkCapabilities>({
    canCreateTempForms: false,
    canCreateFieldWorkers: false,
    canAssignVillagesToFieldWorkers: false,
  });
  const [editCustomVillage, setEditCustomVillage] = useState('');
  const [savingMemberVillages, setSavingMemberVillages] = useState(false);

  useEffect(() => {
    if (assignableRoles.length > 0 && !assignableRoles.includes(memberRole)) {
      setMemberRole(assignableRoles[0]);
    }
  }, [assignableRoles, memberRole]);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'organization' | 'project' | 'location' | 'team';
    id: string;
    projectId?: string;
    memberEmail?: string;
    label: string;
  } | null>(null);
  const [syncingSecurityTeam, setSyncingSecurityTeam] = useState(false);

  const loadData = useCallback(async () => {
    if (!profile || !tenantAdminUid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [orgsList, bundle, actorUsers, actorInvitations] = await Promise.all([
        listOrganizations(tenantAdminUid).catch(() => [] as OrganizationRecord[]),
        listProjectsBundle(true, userAssignedOrganizationIds, userAssignedProjectIds, tenantAdminUid),
        profile ? listUsersForActor(profile).catch(() => []) : Promise.resolve([]),
        profile ? listInvitationsForActor(profile).catch(() => []) : Promise.resolve([]),
      ]);
      const allowedOrgSet = userAssignedOrganizationIds
        ? new Set(userAssignedOrganizationIds)
        : null;
      const scopedOrgs = allowedOrgSet
        ? orgsList.filter((o) => allowedOrgSet.has(o.id))
        : orgsList;
      setOrganizations(scopedOrgs);
      const nextProjects: ProjectRecord[] = bundle.projects || [];
      setProjects(nextProjects);
      setLocations(bundle.locations || []);
      setTeamMembers(bundle.teamMembers || []);
      setSelectedProjectId((prev) => {
        if (initialProjectId && nextProjects.some((p) => p.id === initialProjectId)) {
          return initialProjectId;
        }
        if (prev && nextProjects.some((p) => p.id === prev)) return prev;
        return nextProjects[0]?.id ?? null;
      });

      const mergedStaff: StaffSuggestion[] = [];
      const seenEmails = new Set<string>();
      for (const u of actorUsers) {
        if (
          userAssignedOrganizationIds &&
          !hasOverlappingOrgScope(userAssignedOrganizationIds, getEffectiveAssignedOrgIds(u))
        ) {
          continue;
        }
        const normEmail = u.email.trim().toLowerCase();
        if (!normEmail || seenEmails.has(normEmail)) continue;
        seenEmails.add(normEmail);
        mergedStaff.push({
          displayName: u.displayName || normEmail.split('@')[0],
          email: normEmail,
          role: u.role,
          accountStatus: u.isActive ? 'active' : 'suspended',
          organizationId: u.organizationId || null,
          assignedOrganizationIds: getEffectiveAssignedOrgIds(u),
          assignedProjectIds: u.assignedProjectIds || [],
          assignedVillages: u.assignedVillages || [],
          accessMode: u.accessMode,
          assignedForms: u.assignedForms || [],
          assignedThemes: u.assignedThemes || [],
          viewForms: u.viewForms || [],
          editForms: u.editForms || [],
          hiddenForms: u.hiddenForms || [],
          canCreateTempForms: Boolean(u.canCreateTempForms),
          canCreateFieldWorkers: Boolean(u.canCreateFieldWorkers),
          canAssignVillagesToFieldWorkers: Boolean(u.canAssignVillagesToFieldWorkers),
          workAssignmentRows: u.workAssignmentRows || [],
        });
      }
      for (const inv of actorInvitations) {
        if (
          userAssignedOrganizationIds &&
          !hasOverlappingOrgScope(userAssignedOrganizationIds, getEffectiveAssignedOrgIds(inv))
        ) {
          continue;
        }
        const normEmail = inv.email.trim().toLowerCase();
        if (!normEmail || seenEmails.has(normEmail)) continue;
        seenEmails.add(normEmail);
        mergedStaff.push({
          displayName: inv.displayName || normEmail.split('@')[0],
          email: normEmail,
          role: inv.role,
          accountStatus: 'invited',
          organizationId: inv.organizationId || null,
          assignedOrganizationIds: getEffectiveAssignedOrgIds(inv),
          assignedProjectIds: inv.assignedProjectIds || [],
          assignedVillages: inv.assignedVillages || [],
          accessMode: inv.accessMode,
          assignedForms: inv.assignedForms || [],
          assignedThemes: inv.assignedThemes || [],
          viewForms: inv.viewForms || [],
          editForms: inv.editForms || [],
          hiddenForms: inv.hiddenForms || [],
          canCreateTempForms: Boolean(inv.canCreateTempForms),
          canCreateFieldWorkers: Boolean(inv.canCreateFieldWorkers),
          canAssignVillagesToFieldWorkers: Boolean(inv.canAssignVillagesToFieldWorkers),
          workAssignmentRows: inv.workAssignmentRows || [],
        });
      }
      setStaffList(mergedStaff);
    } catch (err: unknown) {
      console.error('Failed to load organization & project workspace:', err);
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Unable to load organizations & projects right now.'),
      });
    } finally {
      setLoading(false);
    }
  }, [userAssignedOrganizationIds, userAssignedProjectIds, profile, tenantAdminUid, initialProjectId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Real-time Firestore onSnapshot sync for Organizations & Projects
  useEffect(() => {
    if (!profile || !tenantAdminUid) return;
    const allowedOrgSet = userAssignedOrganizationIds
      ? new Set(userAssignedOrganizationIds)
      : null;
    const unsubOrgs = subscribeOrganizations(
      tenantAdminUid,
      (liveOrgs) =>
        setOrganizations(
          allowedOrgSet ? liveOrgs.filter((o) => allowedOrgSet.has(o.id)) : liveOrgs
        ),
      () => {}
    );
    const unsubProjects = subscribeProjects(
      (liveProjects) => {
        setProjects(liveProjects);
        setSelectedProjectId((prev) => {
          if (prev && liveProjects.some((p) => p.id === prev)) return prev;
          return liveProjects[0]?.id ?? null;
        });
      },
      (err) => {
        console.error('Live projects subscription error:', err);
      },
      userAssignedOrganizationIds,
      userAssignedProjectIds,
      tenantAdminUid
    );
    return () => {
      unsubOrgs();
      unsubProjects();
    };
  }, [profile, tenantAdminUid, userAssignedOrganizationIds, userAssignedProjectIds]);

  // Real-time Firestore onSnapshot sync for selected project's Locations & Team
  useEffect(() => {
    if (!profile || !selectedProjectId) return;
    const unsubLocs = subscribeProjectLocations(
      selectedProjectId,
      (liveLocs) => {
        setLocations((prev) => [
          ...liveLocs,
          ...prev.filter((l) => l.projectId !== selectedProjectId),
        ]);
      },
      (err) => {
        console.error('Live project locations subscription error:', err);
      }
    );
    const unsubTeam = subscribeProjectTeam(
      selectedProjectId,
      (liveTeam) => {
        setTeamMembers((prev) => [
          ...liveTeam,
          ...prev.filter((t) => t.projectId !== selectedProjectId),
        ]);
      },
      (err) => {
        console.error('Live project team subscription error:', err);
      }
    );
    return () => {
      unsubLocs();
      unsubTeam();
    };
  }, [profile, selectedProjectId]);

  const visibleProjects = useMemo(() => {
    if (selectedOrgId === 'ALL') return projects;
    return projects.filter((p) => p.organizationId === selectedOrgId);
  }, [projects, selectedOrgId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const selectedOrganization = useMemo(
    () => organizations.find((o) => o.id === selectedOrgId) || null,
    [organizations, selectedOrgId]
  );

  const projectLocations = useMemo(
    () => locations.filter((l) => l.projectId === selectedProjectId),
    [locations, selectedProjectId]
  );

  // Reset Tab A village table form whenever selected project switches
  useEffect(() => {
    setEditingLocationId(null);
    setLocDraftRows(
      createInitialProjectLocationRows(3, {
        stateName: selectedProject?.stateName || '',
        districtName: selectedProject?.districtName || '',
        tehsil: selectedProject?.tehsil || '',
        block: selectedProject?.blockName || '',
        cluster: selectedProject?.clusterName || '',
      })
    );
  }, [selectedProjectId, selectedProject?.stateName, selectedProject?.districtName, selectedProject?.tehsil, selectedProject?.blockName, selectedProject?.clusterName]);

  // Location Directory in exact chronological entry order for Organization & Project creation (no "+ Add Option")
  const orderedLocationDirectory = useMemo(
    () => sortByEntryOrder(locationDirectory),
    [locationDirectory]
  );

  const dirStateOptions = useMemo(() => {
    const fromDir = orderedLocationDirectory.map((e) => e.stateName);
    return uniqueSortedStrings(fromDir.length > 0 ? fromDir : allStates);
  }, [orderedLocationDirectory, allStates]);

  const orgStateOptions = useMemo(
    () => uniqueSortedStrings(dirStateOptions, orgState),
    [dirStateOptions, orgState]
  );

  const orgDistrictOptions = useMemo(() => {
    const matched = orderedLocationDirectory.filter(
      (e) => !orgState || e.stateName.trim().toLowerCase() === orgState.trim().toLowerCase()
    );
    const source =
      matched.length > 0
        ? matched.map((e) => e.districtName)
        : orderedLocationDirectory.length > 0
          ? orderedLocationDirectory.map((e) => e.districtName)
          : allDistricts;
    return uniqueSortedStrings(source, orgDistrict);
  }, [orderedLocationDirectory, orgState, orgDistrict, allDistricts]);

  const projStateOptions = useMemo(
    () => uniqueSortedStrings(dirStateOptions, projState),
    [dirStateOptions, projState]
  );

  const projDistrictOptions = useMemo(() => {
    const matched = orderedLocationDirectory.filter(
      (e) => !projState || e.stateName.trim().toLowerCase() === projState.trim().toLowerCase()
    );
    const source =
      matched.length > 0
        ? matched.map((e) => e.districtName)
        : orderedLocationDirectory.length > 0
          ? orderedLocationDirectory.map((e) => e.districtName)
          : allDistricts;
    return uniqueSortedStrings(source, projDistrict);
  }, [orderedLocationDirectory, projState, projDistrict, allDistricts]);

  const projTehsilOptions = useMemo(() => {
    const matched = orderedLocationDirectory.filter(
      (e) =>
        (!projState || e.stateName.trim().toLowerCase() === projState.trim().toLowerCase()) &&
        (!projDistrict ||
          e.districtName.trim().toLowerCase() === projDistrict.trim().toLowerCase())
    );
    const source =
      matched.length > 0
        ? matched.map((e) => e.tehsilName)
        : orderedLocationDirectory.map((e) => e.tehsilName);
    return uniqueSortedStrings(source, projTehsil);
  }, [orderedLocationDirectory, projState, projDistrict, projTehsil]);

  const projBlockOptions = useMemo(() => {
    const matched = orderedLocationDirectory.filter(
      (e) =>
        (!projState || e.stateName.trim().toLowerCase() === projState.trim().toLowerCase()) &&
        (!projDistrict ||
          e.districtName.trim().toLowerCase() === projDistrict.trim().toLowerCase()) &&
        (!projTehsil ||
          e.tehsilName.trim().toLowerCase() === projTehsil.trim().toLowerCase())
    );
    const source =
      matched.length > 0
        ? matched.map((e) => e.blockName)
        : orderedLocationDirectory.map((e) => e.blockName);
    return uniqueSortedStrings(source, projBlock);
  }, [orderedLocationDirectory, projState, projDistrict, projTehsil, projBlock]);

  const projClusterOptions = useMemo(() => {
    const matched = orderedLocationDirectory.filter(
      (e) =>
        (!projState || e.stateName.trim().toLowerCase() === projState.trim().toLowerCase()) &&
        (!projDistrict ||
          e.districtName.trim().toLowerCase() === projDistrict.trim().toLowerCase()) &&
        (!projTehsil ||
          e.tehsilName.trim().toLowerCase() === projTehsil.trim().toLowerCase()) &&
        (!projBlock ||
          e.blockName.trim().toLowerCase() === projBlock.trim().toLowerCase())
    );
    const source =
      matched.length > 0
        ? matched.map((e) => e.clusterName)
        : orderedLocationDirectory.map((e) => e.clusterName);
    return uniqueSortedStrings(source, projCluster);
  }, [orderedLocationDirectory, projState, projDistrict, projTehsil, projBlock, projCluster]);

  const editingProjectExistingVillages = useMemo(
    () =>
      editingProjectId
        ? locations.filter((l) => l.projectId === editingProjectId).map((l) => l.village)
        : [],
    [editingProjectId, locations]
  );

  const tabExistingVillages = useMemo(
    () =>
      projectLocations
        .filter((l) => l.id !== editingLocationId)
        .map((l) => l.village),
    [projectLocations, editingLocationId]
  );

  const projVillageEvaluation = useMemo(
    () => evaluateProjectLocationRows(projVillageRows, editingProjectExistingVillages),
    [projVillageRows, editingProjectExistingVillages]
  );

  const tabLocationEvaluation = useMemo(
    () => evaluateProjectLocationRows(locDraftRows, tabExistingVillages),
    [locDraftRows, tabExistingVillages]
  );

  const projectTeam = useMemo(
    () => teamMembers.filter((t) => t.projectId === selectedProjectId),
    [teamMembers, selectedProjectId]
  );

  // Strictly linked hierarchy values in chronological entry order from current project locations:
  // Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
  const orderedProjectLocations = useMemo(
    () => sortByEntryOrder(projectLocations),
    [projectLocations]
  );

  const uniqueTehsils = useMemo(
    () => dedupeInEntryOrder(orderedProjectLocations.map((l) => l.tehsil)),
    [orderedProjectLocations]
  );
  const uniqueBlocks = useMemo(
    () =>
      dedupeInEntryOrder(
        orderedProjectLocations
          .filter((l) => !assignedTehsil || l.tehsil === assignedTehsil)
          .map((l) => l.block)
      ),
    [orderedProjectLocations, assignedTehsil]
  );
  const uniqueClusters = useMemo(
    () =>
      dedupeInEntryOrder(
        orderedProjectLocations
          .filter(
            (l) =>
              (!assignedTehsil || l.tehsil === assignedTehsil) &&
              (!assignedBlock || l.block === assignedBlock)
          )
          .map((l) => l.cluster)
      ),
    [orderedProjectLocations, assignedTehsil, assignedBlock]
  );
  const uniqueGramPanchayats = useMemo(
    () =>
      dedupeInEntryOrder(
        orderedProjectLocations
          .filter(
            (l) =>
              (!assignedTehsil || l.tehsil === assignedTehsil) &&
              (!assignedBlock || l.block === assignedBlock) &&
              (!assignedCluster || l.cluster === assignedCluster)
          )
          .map((l) => l.gramPanchayat)
      ),
    [orderedProjectLocations, assignedTehsil, assignedBlock, assignedCluster]
  );
  const uniqueVillages = useMemo(() => {
    const filteredLocVillages = orderedProjectLocations
      .filter(
        (l) =>
          (!assignedTehsil || l.tehsil === assignedTehsil) &&
          (!assignedBlock || l.block === assignedBlock) &&
          (!assignedCluster || l.cluster === assignedCluster) &&
          (!assignedGramPanchayat || l.gramPanchayat === assignedGramPanchayat)
      )
      .map((l) => l.village.trim())
      .filter(Boolean);
    const combined =
      orderedProjectLocations.length === 0 &&
      !assignedTehsil &&
      !assignedBlock &&
      !assignedCluster &&
      !assignedGramPanchayat
        ? [...VILLAGES]
        : filteredLocVillages;
    return dedupeInEntryOrder(combined);
  }, [
    orderedProjectLocations,
    assignedTehsil,
    assignedBlock,
    assignedCluster,
    assignedGramPanchayat,
  ]);

  const allProjectVillageOptions = useMemo(() => {
    const source =
      orderedProjectLocations.length > 0
        ? orderedProjectLocations.map((l) => l.village)
        : [...VILLAGES];
    return dedupeInEntryOrder(source);
  }, [orderedProjectLocations]);

  const eligibleProjectManagers = useMemo(() => {
    const effectiveOrg = singleLockedOrgId || projOrgId;
    return staffList.filter(
      (s) =>
        s.accountStatus !== 'suspended' &&
        s.role === 'project_manager' &&
        (!effectiveOrg ||
          s.assignedOrganizationIds.length === 0 ||
          s.assignedOrganizationIds.includes(effectiveOrg))
    );
  }, [staffList, singleLockedOrgId, projOrgId]);

  const securityStaffByEmail = useMemo(() => {
    const map = new Map<string, StaffSuggestion>();
    for (const s of staffList) {
      map.set(s.email.trim().toLowerCase(), s);
    }
    return map;
  }, [staffList]);

  // Users/Invitations assigned to this project in Security & Team Access that are not yet mirrored in projects/{id}/team
  const unsyncedSecurityMembersForProject = useMemo(() => {
    if (!selectedProjectId) return [];
    const teamEmailSet = new Set(
      projectTeam.map((m) => m.memberEmail.trim().toLowerCase())
    );
    return staffList.filter(
      (s) =>
        s.assignedProjectIds.includes(selectedProjectId) &&
        !teamEmailSet.has(s.email.trim().toLowerCase())
    );
  }, [selectedProjectId, projectTeam, staffList]);

  const handleSyncSecurityMembersToProject = async () => {
    if (!selectedProjectId || !profile || unsyncedSecurityMembersForProject.length === 0) {
      return;
    }
    setSyncingSecurityTeam(true);
    setNotice(null);
    let syncedCount = 0;
    try {
      for (const s of unsyncedSecurityMembersForProject) {
        if (!canManageTargetRole(profile.role, s.role, profile)) continue;
        try {
          await addProjectTeamMemberRecord({
            projectId: selectedProjectId,
            memberName: s.displayName || s.email.split('@')[0],
            memberEmail: s.email,
            role: s.role,
            accessMode: s.accessMode,
            assignedForms: s.assignedForms,
            assignedThemes: s.assignedThemes,
            viewForms: s.viewForms,
            editForms: s.editForms,
            hiddenForms: s.hiddenForms,
            canCreateTempForms: s.canCreateTempForms,
            canCreateFieldWorkers: s.canCreateFieldWorkers,
            canAssignVillagesToFieldWorkers: s.canAssignVillagesToFieldWorkers,
            workAssignmentRows: s.workAssignmentRows,
            assignedTehsil: selectedProject?.tehsil || '',
            assignedBlock: selectedProject?.blockName || '',
            assignedCluster: selectedProject?.clusterName || '',
            assignedVillage: s.assignedVillages.join(', '),
            assignedVillages: s.assignedVillages,
            assignedByUid: profile.uid,
            createdByEmail: profile.email,
            districtName: selectedProject?.districtName || profile.districtName,
          });
          syncedCount += 1;
        } catch (err) {
          console.warn(`Could not mirror ${s.email} into project team:`, err);
        }
      }
      if (syncedCount > 0) {
        setNotice({
          type: 'success',
          text: `Synced ${syncedCount} member(s) from Security & Team Access into ${selectedProject?.name || 'project'}.`,
        });
        await loadData();
      }
    } finally {
      setSyncingSecurityTeam(false);
    }
  };

  const toggleVillageSelection = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    villageName: string
  ) => {
    const trimmed = villageName.trim();
    if (!trimmed) return;
    const exists = list.some((v) => v.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      setter(list.filter((v) => v.toLowerCase() !== trimmed.toLowerCase()));
    } else {
      setter([...list, trimmed]);
    }
  };

  // Organization Form Helpers
  const resetOrgForm = () => {
    setEditingOrgId(null);
    setOrgName('');
    setOrgCode('');
    setOrgState('');
    setOrgDistrict('');
    setOrgContactPerson('');
    setOrgContactEmail('');
    setOrgContactPhone('');
    setOrgStatus('Active');
    setOrgDesc('');
    setShowOrgForm(false);
  };

  const openEditOrg = (org: OrganizationRecord) => {
    setEditingOrgId(org.id);
    setOrgName(org.name);
    setOrgCode(org.code);
    setOrgState(org.stateName);
    setOrgDistrict(org.districtName);
    setOrgContactPerson(org.contactPerson || '');
    setOrgContactEmail(org.contactEmail || '');
    setOrgContactPhone(org.contactPhone || '');
    setOrgStatus(org.status);
    setOrgDesc(org.description);
    setShowProjectForm(false);
    setShowOrgForm(true);
  };

  const handleSaveOrganization = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim() || !profile) return;
    if (!canManageOrgs) {
      setNotice({
        type: 'error',
        text: 'Only Administrators can create or modify organizations.',
      });
      return;
    }
    setSavingOrg(true);
    setNotice(null);
    try {
      const saved = editingOrgId
        ? await updateOrganizationRecord(editingOrgId, {
            name: orgName.trim(),
            code: orgCode.trim() || undefined,
            stateName: orgState.trim(),
            districtName: orgDistrict.trim(),
            contactPerson: orgContactPerson.trim(),
            contactEmail: orgContactEmail.trim(),
            contactPhone: orgContactPhone.trim(),
            status: orgStatus,
            description: orgDesc.trim(),
          })
        : await createOrganizationRecord({
            ownerAdminUid: tenantAdminUid,
            name: orgName.trim(),
            code: orgCode.trim(),
            stateName: orgState.trim(),
            districtName: orgDistrict.trim(),
            contactPerson: orgContactPerson.trim(),
            contactEmail: orgContactEmail.trim(),
            contactPhone: orgContactPhone.trim(),
            status: orgStatus,
            description: orgDesc.trim(),
            createdByUid: profile.uid,
            createdByEmail: profile.email,
          });

      if (!saved) {
        setNotice({ type: 'error', text: 'Organization not found.' });
        return;
      }

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: editingOrgId ? 'UPDATE_ORGANIZATION' : 'CREATE_ORGANIZATION',
        resourceType: 'organization',
        resourceId: saved.id,
        summary: `${editingOrgId ? 'Updated' : 'Created'} organization "${saved.name}" (${saved.code})`,
      });

      setNotice({
        type: 'success',
        text: editingOrgId
          ? `Organization "${saved.name}" updated.`
          : `Organization "${saved.name}" created. You can now add projects under it.`,
      });
      resetOrgForm();
      handleSelectOrg(saved.id);
      await loadData();
      await refreshConfig();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to save organization.'),
      });
    } finally {
      setSavingOrg(false);
    }
  };

  // Project Form Helpers
  const resetProjectForm = () => {
    setEditingProjectId(null);
    setProjOrgId(singleLockedOrgId || (selectedOrgId !== 'ALL' ? selectedOrgId : ''));
    setProjName('');
    setProjCode('');
    setProjState('');
    setProjDistrict('');
    setProjTehsil('');
    setProjBlock('');
    setProjCluster('');
    setProjStatus('Active');
    setProjDesc('');
    setProjManagerEmails([]);
    setQuickPmName('');
    setQuickPmEmail('');
    setProjVillageRows(createInitialProjectLocationRows(3));
    setShowProjectForm(false);
  };

  const openCreateProject = () => {
    if (!canCreateOrDeleteProject) {
      setNotice({
        type: 'error',
        text: 'Only Administrators or State Incharge can create new projects.',
      });
      return;
    }
    resetProjectForm();
    setShowOrgForm(false);
    setShowProjectForm(true);
  };

  const openEditProject = (p: ProjectRecord) => {
    setEditingProjectId(p.id);
    setProjOrgId(singleLockedOrgId || p.organizationId || '');
    setProjName(p.name);
    setProjCode(p.code);
    setProjState(p.stateName);
    setProjDistrict(p.districtName);
    setProjTehsil(p.tehsil || '');
    setProjBlock(p.blockName || '');
    setProjCluster(p.clusterName || '');
    setProjStatus(p.status);
    setProjDesc(p.description);
    const existingPms = new Set<string>();
    for (const m of teamMembers) {
      if (m.projectId === p.id && m.role === 'project_manager') {
        existingPms.add(m.memberEmail.trim().toLowerCase());
      }
    }
    for (const s of staffList) {
      if (s.role === 'project_manager' && s.assignedProjectIds.includes(p.id)) {
        existingPms.add(s.email.trim().toLowerCase());
      }
    }
    setProjManagerEmails(Array.from(existingPms));
    setQuickPmName('');
    setQuickPmEmail('');
    setProjVillageRows(
      createInitialProjectLocationRows(2, {
        stateName: p.stateName,
        districtName: p.districtName,
        tehsil: p.tehsil || '',
        block: p.blockName || '',
        cluster: p.clusterName || '',
      })
    );
    setShowOrgForm(false);
    setShowProjectForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !profile) return;
    if (!editingProjectId && !canCreateOrDeleteProject) {
      setNotice({
        type: 'error',
        text: 'Only Administrators or State Incharge can create new projects.',
      });
      return;
    }
    const effectiveOrgId = singleLockedOrgId || projOrgId;
    if (organizations.length > 0 && !effectiveOrgId) {
      setNotice({
        type: 'error',
        text: 'Please select an Organization so every project and its records stay strictly separated.',
      });
      return;
    }

    // Strict duplicate-village & completeness validation on assigned village rows
    const villageEval = evaluateProjectLocationRows(
      projVillageRows,
      editingProjectExistingVillages
    );
    if (villageEval.hasErrors) {
      const reasons: string[] = [];
      if (villageEval.duplicateInFormCount > 0) {
        reasons.push(
          `${villageEval.duplicateInFormCount} duplicate village row(s) in this form (same village cannot be entered twice)`
        );
      }
      if (villageEval.duplicateInProjectCount > 0) {
        reasons.push(
          `${villageEval.duplicateInProjectCount} village(s) already assigned to this project`
        );
      }
      if (villageEval.incompleteCount > 0) {
        reasons.push(
          `${villageEval.incompleteCount} incomplete village row(s) missing Tehsil, Block, Cluster, or Village`
        );
      }
      setNotice({
        type: 'error',
        text: `Fix village assignment rows before saving: ${reasons.join('; ')}.`,
      });
      return;
    }

    setSavingProject(true);
    setNotice(null);

    const linkedOrg = organizations.find((o) => o.id === effectiveOrgId);

    try {
      const saved = editingProjectId
        ? await updateProjectRecord(editingProjectId, {
            organizationId: effectiveOrgId,
            organizationName: linkedOrg?.name || '',
            name: projName.trim(),
            code: projCode.trim() || undefined,
            stateName: projState.trim(),
            districtName: projDistrict.trim(),
            tehsil: projTehsil.trim(),
            blockName: projBlock.trim(),
            clusterName: projCluster.trim(),
            status: projStatus,
            description: projDesc.trim(),
          })
        : await createProjectRecord({
            ownerAdminUid: tenantAdminUid,
            organizationId: effectiveOrgId,
            organizationName: linkedOrg?.name || '',
            name: projName.trim(),
            code: projCode.trim(),
            stateName: projState.trim(),
            districtName: projDistrict.trim(),
            tehsil: projTehsil.trim(),
            blockName: projBlock.trim(),
            clusterName: projCluster.trim(),
            status: projStatus,
            description: projDesc.trim(),
            createdByUid: profile.uid,
            createdByEmail: profile.email,
          });

      if (!saved) {
        setNotice({ type: 'error', text: 'Project not found.' });
        return;
      }

      // Sync assigned Project Manager(s) into both users/invitations (merging assignedProjectIds) and project team
      let assignedPmCount = 0;
      if (canCreateOrDeleteProject) {
        const pmQueue: Array<{ email: string; displayName: string }> = [];
        const seenPm = new Set<string>();
        for (const em of projManagerEmails) {
          const norm = em.trim().toLowerCase();
          if (!norm || seenPm.has(norm)) continue;
          seenPm.add(norm);
          const found = staffList.find((s) => s.email.toLowerCase() === norm);
          pmQueue.push({
            email: norm,
            displayName: found?.displayName || norm.split('@')[0],
          });
        }
        const quickNorm = quickPmEmail.trim().toLowerCase();
        if (quickNorm && !seenPm.has(quickNorm)) {
          seenPm.add(quickNorm);
          pmQueue.push({
            email: quickNorm,
            displayName: quickPmName.trim() || quickNorm.split('@')[0],
          });
        }

        for (const pm of pmQueue) {
          try {
            await syncProjectAssignmentToUser({
              email: pm.email,
              displayName: pm.displayName,
              role: 'project_manager',
              organizationId: saved.organizationId || undefined,
              organizationName: saved.organizationName || undefined,
              projectId: saved.id,
              stateName: saved.stateName || profile.stateName,
              districtName: saved.districtName || profile.districtName,
              assignedByUid: profile.uid,
              ownerAdminUid: tenantAdminUid,
            });
            const alreadyInTeam = teamMembers.some(
              (m) =>
                m.projectId === saved.id &&
                m.memberEmail.trim().toLowerCase() === pm.email
            );
            if (!alreadyInTeam) {
              await addProjectTeamMemberRecord({
                projectId: saved.id,
                memberName: pm.displayName,
                memberEmail: pm.email,
                role: 'project_manager',
                assignedTehsil: saved.tehsil || '',
                assignedBlock: saved.blockName || '',
                assignedCluster: saved.clusterName || '',
                assignedVillage: '',
                assignedVillages: [],
                assignedByUid: profile.uid,
                createdByEmail: profile.email,
                districtName: saved.districtName || profile.districtName,
              });
            }
            assignedPmCount += 1;
          } catch (pmErr) {
            console.warn(`Could not sync project manager ${pm.email}:`, pmErr);
          }
        }
      }

      // Batch-assign villages selected from Location Directory table inside Project form
      let assignedVillageCount = 0;
      if (villageEval.readyRows.length > 0) {
        const createdLocs = await addProjectLocationsBatch({
          projectId: saved.id,
          rows: villageEval.readyRows.map((row) => ({
            tehsil: row.tehsil,
            block: row.block,
            cluster: row.cluster,
            village: row.village,
            gramPanchayat: row.gramPanchayat,
            stateName: row.stateName || saved.stateName || profile.stateName,
            districtName: row.districtName || saved.districtName || profile.districtName,
          })),
          createdByUid: profile.uid,
          createdByEmail: profile.email,
          defaultStateName: saved.stateName || profile.stateName,
          defaultDistrictName: saved.districtName || profile.districtName,
        });
        assignedVillageCount = createdLocs.length;
        setLocations((prev) => [...createdLocs, ...prev]);
      }

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: editingProjectId ? 'UPDATE_PROJECT' : 'CREATE_PROJECT',
        resourceType: 'project',
        resourceId: saved.id,
        summary: `${editingProjectId ? 'Updated' : 'Created'} project "${saved.name}" (${saved.code})${
          assignedPmCount > 0 ? ` with ${assignedPmCount} Project Manager(s)` : ''
        }${assignedVillageCount > 0 ? ` and ${assignedVillageCount} village(s)` : ''}`,
      });

      const detailsParts: string[] = [];
      if (assignedPmCount > 0) {
        detailsParts.push(`${assignedPmCount} Project Manager(s)`);
      }
      if (assignedVillageCount > 0) {
        detailsParts.push(`${assignedVillageCount} village(s) from Location Directory`);
      }
      setNotice({
        type: 'success',
        text: `${editingProjectId ? 'Updated' : 'Created'} project "${saved.name}"${
          detailsParts.length > 0 ? ` with ${detailsParts.join(' and ')}` : ''
        }.`,
      });
      resetProjectForm();
      await loadData();
      await refreshConfig();
      setSelectedProjectId(saved.id);
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to save project.'),
      });
    } finally {
      setSavingProject(false);
    }
  };

  // Location Bulk Table Add / Single Row Edit
  const resetLocationForm = () => {
    setEditingLocationId(null);
    setLocDraftRows(
      createInitialProjectLocationRows(3, {
        stateName: selectedProject?.stateName || '',
        districtName: selectedProject?.districtName || '',
        tehsil: selectedProject?.tehsil || '',
        block: selectedProject?.blockName || '',
        cluster: selectedProject?.clusterName || '',
      })
    );
  };

  const openEditLocation = (loc: ProjectLocation) => {
    setEditingLocationId(loc.id);
    setLocDraftRows([
      createEmptyProjectLocationRow({
        stateName: selectedProject?.stateName || '',
        districtName: selectedProject?.districtName || '',
        tehsil: loc.tehsil,
        block: loc.block,
        cluster: loc.cluster,
        gramPanchayat: loc.gramPanchayat,
        village: loc.village,
      }),
    ]);
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !profile) return;

    const evalResult = evaluateProjectLocationRows(locDraftRows, tabExistingVillages);
    if (evalResult.hasErrors) {
      const reasons: string[] = [];
      if (evalResult.duplicateInFormCount > 0) {
        reasons.push(
          `${evalResult.duplicateInFormCount} duplicate village row(s) in this form`
        );
      }
      if (evalResult.duplicateInProjectCount > 0) {
        reasons.push(
          `${evalResult.duplicateInProjectCount} village(s) already assigned to this project`
        );
      }
      if (evalResult.incompleteCount > 0) {
        reasons.push(
          `${evalResult.incompleteCount} incomplete row(s) missing Tehsil, Block, Cluster, or Village`
        );
      }
      setNotice({
        type: 'error',
        text: `Cannot save: ${reasons.join('; ')}.`,
      });
      return;
    }

    if (evalResult.readyRows.length === 0) {
      setNotice({
        type: 'error',
        text: 'Select at least one village from Location Directory before saving.',
      });
      return;
    }

    setSavingLocation(true);
    setNotice(null);
    try {
      if (editingLocationId) {
        const targetRow = evalResult.readyRows[0];
        const updated = await updateProjectLocationRecord(
          selectedProjectId,
          editingLocationId,
          {
            tehsil: targetRow.tehsil.trim(),
            block: targetRow.block.trim(),
            cluster: targetRow.cluster.trim(),
            village: targetRow.village.trim(),
            gramPanchayat: targetRow.gramPanchayat.trim(),
          }
        );
        if (updated) {
          setLocations((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
          setNotice({
            type: 'success',
            text: `Updated location ${updated.village} (${updated.cluster} / ${updated.block} / ${updated.tehsil}).`,
          });
        }
        resetLocationForm();
      } else {
        const createdList = await addProjectLocationsBatch({
          projectId: selectedProjectId,
          rows: evalResult.readyRows.map((row) => ({
            tehsil: row.tehsil,
            block: row.block,
            cluster: row.cluster,
            village: row.village,
            gramPanchayat: row.gramPanchayat,
            stateName: row.stateName || selectedProject?.stateName || profile.stateName,
            districtName: row.districtName || selectedProject?.districtName || profile.districtName,
          })),
          createdByUid: profile.uid,
          createdByEmail: profile.email,
          defaultStateName: selectedProject?.stateName || profile.stateName,
          defaultDistrictName: selectedProject?.districtName || profile.districtName,
        });

        void recordAuditLog({
          actorUid: profile.uid,
          actorEmail: profile.email,
          actorRole: profile.role,
          ownerAdminUid: tenantAdminUid,
          action: 'ADD_PROJECT_LOCATION',
          resourceType: 'project_location',
          resourceId: selectedProjectId,
          village: createdList.map((c) => c.village).join(', ').slice(0, 120),
          summary: `Assigned ${createdList.length} village(s) from Location Directory to ${selectedProject?.name || selectedProjectId}: ${createdList
            .map((c) => c.village)
            .slice(0, 6)
            .join(', ')}`,
        });

        setLocations((prev) => [...createdList, ...prev]);
        resetLocationForm();
        setNotice({
          type: 'success',
          text:
            createdList.length === 1
              ? `Assigned ${createdList[0].village} (${createdList[0].cluster} / ${createdList[0].block} / ${createdList[0].tehsil}).`
              : `Assigned ${createdList.length} villages from Location Directory to ${selectedProject?.name || 'project'}.`,
        });
      }
      await refreshConfig();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to save location entries.'),
      });
    } finally {
      setSavingLocation(false);
    }
  };

  const handleAssignTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !profile) return;
    const effectiveRole: SecurityRole = memberRole;
    if (!assignableRoles.includes(effectiveRole)) {
      setNotice({
        type: 'error',
        text: `Your security level cannot assign the ${getRoleMetadata(effectiveRole).label} role.`,
      });
      return;
    }
    setSavingTeam(true);
    setNotice(null);
    try {
      const normalizedVillages =
        effectiveRole === 'field_worker' ||
        effectiveRole === 'team_member' ||
        effectiveRole === 'project_manager'
          ? assignedVillages
          : [];
      const compiledL21 =
        effectiveRole === 'team_member'
          ? compileWorkAssignmentPayload(memberWorkRows, memberWorkCaps)
          : null;

      const created = await addProjectTeamMemberRecord({
        projectId: selectedProjectId,
        memberName: memberName.trim(),
        memberEmail: memberEmail.trim(),
        role: effectiveRole,
        accessMode:
          effectiveRole === 'admin'
            ? 'edit'
            : compiledL21
              ? compiledL21.accessMode
              : memberAccessMode,
        assignedForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedForms
              : memberAssignedForms,
        assignedThemes:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedThemes
              : memberAssignedThemes,
        viewForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.viewForms
              : memberViewForms,
        editForms:
          effectiveRole === 'admin'
            ? []
            : compiledL21
              ? compiledL21.editForms
              : memberEditForms,
        hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
        canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
        canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
        canAssignVillagesToFieldWorkers: compiledL21
          ? compiledL21.canAssignVillagesToFieldWorkers
          : false,
        workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
        assignedTehsil,
        assignedBlock,
        assignedCluster,
        assignedVillage: normalizedVillages.join(', '),
        assignedVillages: normalizedVillages,
        assignedByUid: profile.uid,
        createdByEmail: profile.email,
        districtName: selectedProject?.districtName || profile.districtName,
      });

      // Sync the member's project, permissions & multi-village scope onto their user profile / role invitation
      try {
        await syncProjectAssignmentToUser({
          email: memberEmail.trim(),
          displayName: memberName.trim(),
          role: effectiveRole,
          accessMode:
            effectiveRole === 'admin'
              ? 'edit'
              : compiledL21
                ? compiledL21.accessMode
                : memberAccessMode,
          assignedForms:
            effectiveRole === 'admin'
              ? []
              : compiledL21
                ? compiledL21.assignedForms
                : memberAssignedForms,
          assignedThemes:
            effectiveRole === 'admin'
              ? []
              : compiledL21
                ? compiledL21.assignedThemes
                : memberAssignedThemes,
          viewForms:
            effectiveRole === 'admin'
              ? []
              : compiledL21
                ? compiledL21.viewForms
                : memberViewForms,
          editForms:
            effectiveRole === 'admin'
              ? []
              : compiledL21
                ? compiledL21.editForms
                : memberEditForms,
          hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
          canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
          canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
          canAssignVillagesToFieldWorkers: compiledL21
            ? compiledL21.canAssignVillagesToFieldWorkers
            : false,
          workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
          organizationId: selectedProject?.organizationId || profile.organizationId || undefined,
          organizationName:
            selectedProject?.organizationName || profile.organizationName || undefined,
          projectId: selectedProjectId,
          assignedVillages: normalizedVillages,
          stateName: selectedProject?.stateName || profile.stateName,
          districtName: selectedProject?.districtName || profile.districtName,
          assignedByUid: profile.uid,
          ownerAdminUid: tenantAdminUid,
        });
      } catch (syncErr) {
        console.warn('User security profile sync warning:', syncErr);
      }

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'ASSIGN_PROJECT_TEAM',
        resourceType: 'project_team',
        resourceId: created.id,
        village: normalizedVillages.join(', ') || null,
        summary: `Assigned ${created.memberName} (${getRoleMetadata(created.role).shortLabel} · ${
          created.accessMode === 'view_only' ? 'View Only' : 'Data Edit'
        })${
          normalizedVillages.length > 0 ? ` — Villages: ${normalizedVillages.join(', ')}` : ''
        }`,
      });

      setTeamMembers((prev) => [created, ...prev]);
      setMemberName('');
      setMemberEmail('');
      setMemberAccessMode('edit');
      setMemberAssignedForms([]);
      setMemberAssignedThemes([]);
      setMemberViewForms([]);
      setMemberEditForms([]);
      setMemberWorkRows([createEmptyWorkAssignmentRow(0)]);
      setMemberWorkCaps({
        canCreateTempForms: false,
        canCreateFieldWorkers: false,
        canAssignVillagesToFieldWorkers: false,
      });
      setAssignedTehsil('');
      setAssignedBlock('');
      setAssignedCluster('');
      setAssignedGramPanchayat('');
      setAssignedVillages([]);
      setCustomVillageInput('');
      setNotice({
        type: 'success',
        text: `Assigned ${created.memberName} as ${getRoleMetadata(created.role).shortLabel}${
          normalizedVillages.length > 0
            ? ` with access to ${normalizedVillages.length} village(s)`
            : ''
        } and synced portal login permissions.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to assign team member.'),
      });
    } finally {
      setSavingTeam(false);
    }
  };

  const handleUpdateMemberRole = async (
    member: ProjectTeamMember,
    nextRole: SecurityRole
  ) => {
    if (!profile) return;
    if (!assignableRoles.includes(nextRole)) {
      setNotice({
        type: 'error',
        text: `Your security level cannot assign the ${getRoleMetadata(nextRole).label} role.`,
      });
      return;
    }
    setNotice(null);
    try {
      const updated = await updateProjectTeamMemberRecord(member.projectId, member.id, {
        role: nextRole,
      });
      if (!updated) {
        setNotice({ type: 'error', text: 'Team assignment not found.' });
        return;
      }

      // Sync role update back to Security & Team Access (users / role_invitations)
      try {
        await syncProjectAssignmentToUser({
          email: member.memberEmail,
          displayName: member.memberName,
          role: nextRole,
          organizationId: selectedProject?.organizationId || profile.organizationId || undefined,
          organizationName:
            selectedProject?.organizationName || profile.organizationName || undefined,
          projectId: member.projectId,
          assignedVillages: member.assignedVillages || [],
          stateName: selectedProject?.stateName || profile.stateName,
          districtName: selectedProject?.districtName || profile.districtName,
          assignedByUid: profile.uid,
          ownerAdminUid: tenantAdminUid,
        });
      } catch (syncErr) {
        console.warn('Could not sync updated role to Security profile:', syncErr);
      }

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'UPDATE_PROJECT_TEAM',
        resourceType: 'project_team',
        resourceId: updated.id,
        summary: `Updated team assignment for ${updated.memberEmail} → ${getRoleMetadata(updated.role).shortLabel}`,
      });

      setTeamMembers((prev) => prev.map((m) => (m.id === member.id ? updated : m)));
      setNotice({
        type: 'success',
        text: `Updated ${member.memberName}'s project role to ${getRoleMetadata(nextRole).shortLabel} and synced with Security & Team Access.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to update role.'),
      });
    }
  };

  const startEditingMemberVillages = (member: ProjectTeamMember) => {
    setEditingTeamMemberId(member.id);
    const currentList =
      Array.isArray(member.assignedVillages) && member.assignedVillages.length > 0
        ? member.assignedVillages
        : member.assignedVillage
          ? member.assignedVillage
              .split(',')
              .map((v) => v.trim())
              .filter(Boolean)
          : [];
    setEditMemberVillages(currentList);
    const existingMode: AccessMode =
      member.accessMode === 'view_only' ? 'view_only' : 'edit';
    const existingAssignedForms = member.assignedForms || [];
    const existingViewForms = member.viewForms || [];
    const existingEditForms = member.editForms || [];
    const hasExplicitSplit = existingViewForms.length > 0 || existingEditForms.length > 0;
    setEditMemberAccessMode(existingMode);
    setEditMemberAssignedForms(existingAssignedForms);
    setEditMemberAssignedThemes(member.assignedThemes || []);
    setEditMemberViewForms(
      hasExplicitSplit
        ? existingViewForms
        : existingMode === 'view_only'
          ? existingAssignedForms
          : []
    );
    setEditMemberEditForms(
      hasExplicitSplit
        ? existingEditForms
        : existingMode === 'edit'
          ? existingAssignedForms
          : []
    );
    const built = buildWorkAssignmentFromProfile(member);
    setEditMemberWorkRows(built.rows);
    setEditMemberWorkCaps(built.capabilities);
    setEditCustomVillage('');
  };

  const handleSaveMemberVillages = async (member: ProjectTeamMember) => {
    if (!profile) return;
    setSavingMemberVillages(true);
    setNotice(null);
    try {
      if (isTeamMemberVillagesOnly) {
        const updated = await updateProjectTeamMemberRecord(member.projectId, member.id, {
          assignedVillages: editMemberVillages,
          assignedVillage: editMemberVillages.join(', '),
          onlyVillagesUpdate: true,
        });
        if (!updated) {
          setNotice({ type: 'error', text: 'Team assignment not found.' });
          return;
        }
        try {
          await syncProjectAssignmentToUser({
            email: member.memberEmail,
            displayName: member.memberName,
            role: member.role,
            projectId: member.projectId,
            assignedVillages: editMemberVillages,
            replaceVillages: true,
            onlyVillagesUpdate: true,
            assignedByUid: profile.uid,
            ownerAdminUid: tenantAdminUid,
          });
        } catch (syncErr) {
          console.warn('Could not sync updated villages to user profile:', syncErr);
        }
        setTeamMembers((prev) => prev.map((m) => (m.id === member.id ? updated : m)));
        setEditingTeamMemberId(null);
        setNotice({
          type: 'success',
          text: `Updated assigned villages for Field Worker ${member.memberName}.`,
        });
        return;
      }

      const compiledL21 =
        member.role === 'team_member'
          ? compileWorkAssignmentPayload(editMemberWorkRows, editMemberWorkCaps)
          : null;

      const updated = await updateProjectTeamMemberRecord(member.projectId, member.id, {
        accessMode:
          member.role === 'admin'
            ? 'edit'
            : compiledL21
              ? compiledL21.accessMode
              : editMemberAccessMode,
        assignedForms:
          member.role === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedForms
              : editMemberAssignedForms,
        assignedThemes:
          member.role === 'admin'
            ? []
            : compiledL21
              ? compiledL21.assignedThemes
              : editMemberAssignedThemes,
        viewForms:
          member.role === 'admin'
            ? []
            : compiledL21
              ? compiledL21.viewForms
              : editMemberViewForms,
        editForms:
          member.role === 'admin'
            ? []
            : compiledL21
              ? compiledL21.editForms
              : editMemberEditForms,
        hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
        canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
        canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
        canAssignVillagesToFieldWorkers: compiledL21
          ? compiledL21.canAssignVillagesToFieldWorkers
          : false,
        workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
        assignedVillages: editMemberVillages,
        assignedVillage: editMemberVillages.join(', '),
      });
      if (!updated) {
        setNotice({ type: 'error', text: 'Team assignment not found.' });
        return;
      }

      try {
        await syncProjectAssignmentToUser({
          email: member.memberEmail,
          displayName: member.memberName,
          role: member.role,
          accessMode:
            member.role === 'admin'
              ? 'edit'
              : compiledL21
                ? compiledL21.accessMode
                : editMemberAccessMode,
          assignedForms:
            member.role === 'admin'
              ? []
              : compiledL21
                ? compiledL21.assignedForms
                : editMemberAssignedForms,
          assignedThemes:
            member.role === 'admin'
              ? []
              : compiledL21
                ? compiledL21.assignedThemes
                : editMemberAssignedThemes,
          viewForms:
            member.role === 'admin'
              ? []
              : compiledL21
                ? compiledL21.viewForms
                : editMemberViewForms,
          editForms:
            member.role === 'admin'
              ? []
              : compiledL21
                ? compiledL21.editForms
                : editMemberEditForms,
          hiddenForms: compiledL21 ? compiledL21.hiddenForms : [],
          canCreateTempForms: compiledL21 ? compiledL21.canCreateTempForms : false,
          canCreateFieldWorkers: compiledL21 ? compiledL21.canCreateFieldWorkers : false,
          canAssignVillagesToFieldWorkers: compiledL21
            ? compiledL21.canAssignVillagesToFieldWorkers
            : false,
          workAssignmentRows: compiledL21 ? compiledL21.workAssignmentRows : [],
          organizationId: selectedProject?.organizationId || profile.organizationId || undefined,
          organizationName:
            selectedProject?.organizationName || profile.organizationName || undefined,
          projectId: member.projectId,
          assignedVillages: editMemberVillages,
          replaceVillages: true,
          stateName: selectedProject?.stateName || profile.stateName,
          districtName: selectedProject?.districtName || profile.districtName,
          assignedByUid: profile.uid,
          ownerAdminUid: tenantAdminUid,
        });
      } catch (syncErr) {
        console.warn('Could not sync updated permissions to user profile:', syncErr);
      }

      setTeamMembers((prev) => prev.map((m) => (m.id === member.id ? updated : m)));
      setEditingTeamMemberId(null);
      setNotice({
        type: 'success',
        text: `Updated access & villages for ${member.memberName}.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to update team member permissions.'),
      });
    } finally {
      setSavingMemberVillages(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !profile) return;
    setNotice(null);
    try {
      if (deleteTarget.type === 'organization') {
        await deleteOrganizationRecord(deleteTarget.id);
        void recordAuditLog({
          actorUid: profile.uid,
          actorEmail: profile.email,
          actorRole: profile.role,
          ownerAdminUid: tenantAdminUid,
          action: 'DELETE_ORGANIZATION',
          resourceType: 'organization',
          resourceId: deleteTarget.id,
          summary: `Deleted organization "${deleteTarget.label}"`,
        });
        if (selectedOrgId === deleteTarget.id) handleSelectOrg('ALL');
        await loadData();
        await refreshConfig();
      } else if (deleteTarget.type === 'project') {
        await deleteProjectRecord(deleteTarget.id);
        void recordAuditLog({
          actorUid: profile.uid,
          actorEmail: profile.email,
          actorRole: profile.role,
          ownerAdminUid: tenantAdminUid,
          action: 'DELETE_PROJECT',
          resourceType: 'project',
          resourceId: deleteTarget.id,
          summary: `Deleted project "${deleteTarget.label}"`,
        });
        await loadData();
        await refreshConfig();
      } else if (deleteTarget.type === 'location') {
        const pid = deleteTarget.projectId || selectedProjectId;
        if (pid) {
          await deleteProjectLocationRecord(pid, deleteTarget.id);
        }
        setLocations((prev) => prev.filter((l) => l.id !== deleteTarget.id));
        await refreshConfig();
      } else {
        const pid = deleteTarget.projectId || selectedProjectId;
        if (pid) {
          await deleteProjectTeamMemberRecord(pid, deleteTarget.id);
          if (deleteTarget.memberEmail) {
            await removeProjectFromUserAssignment({
              email: deleteTarget.memberEmail,
              projectId: pid,
              ownerAdminUid: tenantAdminUid,
              allowEmptyProjectIds:
                profile.role === 'admin' || profile.role === 'state_incharge',
            });
          }
        }
        setTeamMembers((prev) => prev.filter((t) => t.id !== deleteTarget.id));
      }
      setNotice({ type: 'success', text: `Removed "${deleteTarget.label}".` });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Delete request failed.'),
      });
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Organizations, Projects &amp; Geographic Hierarchy
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Create <strong>Organizations</strong>, create &amp; update{' '}
              <strong>Projects (Project Name, State, District, Tehsil, Block, Cluster)</strong>, and
              sync all options directly into every data entry form.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {permissions?.canViewUsers && onNavigateToSecurity && (
            <button
              type="button"
              onClick={() =>
                onNavigateToSecurity(
                  selectedOrgId !== 'ALL' ? selectedOrgId : selectedProject?.organizationId || undefined,
                  selectedProject?.id || undefined
                )
              }
              className="px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition flex items-center gap-1.5"
            >
              <Shield className="w-3.5 h-3.5 text-indigo-600" />
              Security &amp; Team Access
              <ExternalLink className="w-3 h-3 text-slate-500" />
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canManageOrgs && (
            <button
              type="button"
              onClick={() => {
                resetOrgForm();
                setShowProjectForm(false);
                setShowOrgForm(true);
              }}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition flex items-center gap-1.5 shadow-sm"
            >
              <Building2 className="w-4 h-4" />
              New Organization
            </button>
          )}
          {canCreateOrDeleteProject && (
            <button
              type="button"
              onClick={openCreateProject}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Project
            </button>
          )}
        </div>
      </div>

      {/* Notice Banner */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600" />
            )}
            <span>{notice.text}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-slate-500 hover:text-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Organizations Strip */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {isOrganizationLocked
              ? 'Your Assigned Organization (Isolated Workspace)'
              : `Registered Organizations (${organizations.length})`}
          </h3>
          {selectedOrganization && (
            <div className="flex flex-wrap items-center gap-1.5">
              {permissions?.canViewUsers && onNavigateToSecurity && (
                <button
                  type="button"
                  onClick={() => onNavigateToSecurity(selectedOrganization.id, undefined)}
                  className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Shield className="w-3 h-3" />
                  Org Security Access
                </button>
              )}
              {canManageOrgs && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditOrg(selectedOrganization)}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Edit2 className="w-3 h-3" />
                    Edit Organization
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({
                        type: 'organization',
                        id: selectedOrganization.id,
                        label: selectedOrganization.name,
                      })
                    }
                    className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Delete
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {!isOrganizationLocked && (
            <button
              type="button"
              onClick={() => handleSelectOrg('ALL')}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                selectedOrgId === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              All Organizations ({projects.length} Projects)
            </button>
          )}
          {organizations.map((org) => {
            const count = projects.filter((p) => p.organizationId === org.id).length;
            const active = selectedOrgId === org.id;
            return (
              <button
                key={org.id}
                type="button"
                onClick={() => handleSelectOrg(org.id)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition inline-flex items-center gap-2 ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>{org.name}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    active ? 'bg-indigo-700 text-indigo-100' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Create / Edit Organization Drawer */}
      {showOrgForm && (
        <div className="bg-white rounded-xl border border-indigo-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              {editingOrgId ? 'Update Organization Details' : 'Create New Organization'}
            </h3>
            <button onClick={resetOrgForm} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleSaveOrganization} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Organization Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="e.g., Foundation for Ecological Security / Sustainable Agro Trust"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Organization Code (Auto if blank)
                </label>
                <input
                  type="text"
                  value={orgCode}
                  onChange={(e) => setOrgCode(e.target.value)}
                  placeholder="e.g., ORG-MP-01"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Headquarters State
                </label>
                <select
                  value={orgState}
                  onChange={(e) => {
                    const nextState = e.target.value;
                    setOrgState(nextState);
                    if (
                      orgDistrict &&
                      locationDirectory.length > 0 &&
                      !locationDirectory.some(
                        (entry) =>
                          entry.stateName.trim().toLowerCase() ===
                            nextState.trim().toLowerCase() &&
                          entry.districtName.trim().toLowerCase() ===
                            orgDistrict.trim().toLowerCase()
                      )
                    ) {
                      setOrgDistrict('');
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Select State --</option>
                  {orgStateOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Headquarters District
                </label>
                <select
                  value={orgDistrict}
                  onChange={(e) => setOrgDistrict(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Select District --</option>
                  {orgDistrictOptions.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={orgStatus}
                  onChange={(e) => setOrgStatus(e.target.value as 'Active' | 'Inactive')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  value={orgContactPerson}
                  onChange={(e) => setOrgContactPerson(e.target.value)}
                  placeholder="Director / Nodal Officer"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={orgContactEmail}
                  onChange={(e) => setOrgContactEmail(e.target.value)}
                  placeholder="contact@organization.org"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contact Phone
                </label>
                <input
                  type="tel"
                  value={orgContactPhone}
                  onChange={(e) => setOrgContactPhone(e.target.value)}
                  placeholder="Phone / Mobile"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Organization Description
              </label>
              <textarea
                rows={2}
                value={orgDesc}
                onChange={(e) => setOrgDesc(e.target.value)}
                placeholder="Mission, operational area, and donor affiliations..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetOrgForm}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingOrg}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {savingOrg
                  ? 'Saving...'
                  : editingOrgId
                    ? 'Update Organization'
                    : 'Create Organization'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New / Update Project Form Drawer */}
      {showProjectForm && (
        <div className="bg-white rounded-xl border border-blue-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              {editingProjectId
                ? 'Update Project Details (Name, State, District, Tehsil, Block & Cluster)'
                : 'Create New Project Inside Organization'}
            </h3>
            <button onClick={resetProjectForm} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleSaveProject} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Organization {organizations.length > 0 && <span className="text-rose-500">*</span>}
                </label>
                <select
                  value={singleLockedOrgId || projOrgId}
                  required={organizations.length > 0}
                  disabled={isOrganizationLocked}
                  onChange={(e) => setProjOrgId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-600"
                >
                  {!isOrganizationLocked && (
                    <option value="">-- Select Organization --</option>
                  )}
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name} ({org.code})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Project Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="e.g., Climate Resilient Watershed Phase II"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Project Code (Auto if blank)
                </label>
                <input
                  type="text"
                  value={projCode}
                  onChange={(e) => setProjCode(e.target.value)}
                  placeholder="e.g., PRJ-MP-2026"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  State <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={projState}
                  onChange={(e) => {
                    const nextState = e.target.value;
                    setProjState(nextState);
                    if (
                      projDistrict &&
                      locationDirectory.length > 0 &&
                      !locationDirectory.some(
                        (entry) =>
                          entry.stateName.trim().toLowerCase() ===
                            nextState.trim().toLowerCase() &&
                          entry.districtName.trim().toLowerCase() ===
                            projDistrict.trim().toLowerCase()
                      )
                    ) {
                      setProjDistrict('');
                      setProjTehsil('');
                      setProjBlock('');
                      setProjCluster('');
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select State --</option>
                  {projStateOptions.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  District <span className="text-rose-500">*</span>
                </label>
                <select
                  required
                  value={projDistrict}
                  onChange={(e) => {
                    setProjDistrict(e.target.value);
                    setProjTehsil('');
                    setProjBlock('');
                    setProjCluster('');
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select District --</option>
                  {projDistrictOptions.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Primary Tehsil (Location Directory)
                </label>
                <select
                  value={projTehsil}
                  onChange={(e) => {
                    setProjTehsil(e.target.value);
                    setProjBlock('');
                    setProjCluster('');
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select Tehsil --</option>
                  {projTehsilOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Primary Block (Location Directory)
                </label>
                <select
                  value={projBlock}
                  onChange={(e) => {
                    setProjBlock(e.target.value);
                    setProjCluster('');
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select Block --</option>
                  {projBlockOptions.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Primary Cluster (Location Directory)
                </label>
                <select
                  value={projCluster}
                  onChange={(e) => setProjCluster(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Select Cluster --</option>
                  {projClusterOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                <select
                  value={projStatus}
                  onChange={(e) =>
                    setProjStatus(e.target.value as 'Active' | 'Completed' | 'On Hold')
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="Active">Active</option>
                  <option value="On Hold">On Hold</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Project Description / Scope
              </label>
              <textarea
                rows={2}
                value={projDesc}
                onChange={(e) => setProjDesc(e.target.value)}
                placeholder="Objectives, donor/program details, or target geography..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Integrated Location Directory Village Assignment Table Form (No "+ Add Option") */}
            <ProjectLocationTableForm
              locationDirectory={locationDirectory}
              rows={projVillageRows}
              onChangeRows={setProjVillageRows}
              existingProjectVillages={editingProjectExistingVillages}
              projectState={projState}
              projectDistrict={projDistrict}
              compact
              title={
                editingProjectId
                  ? 'Assign Additional Villages from Location Directory (Optional)'
                  : 'Assign Project Villages from Location Directory'
              }
              subtitle="Add multiple rows to assign several villages to this project in one save. Options come strictly from Location Directory and duplicate villages are prevented."
            />

            {canCreateOrDeleteProject && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800">
                    Assign Project Manager(s)
                  </label>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Select one or more Project Managers (a Project Manager can manage multiple projects with strictly separated records).
                  </p>
                </div>

                {eligibleProjectManagers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {eligibleProjectManagers.map((pm) => {
                      const norm = pm.email.toLowerCase();
                      const selected = projManagerEmails.includes(norm);
                      return (
                        <button
                          key={norm}
                          type="button"
                          onClick={() =>
                            setProjManagerEmails((prev) =>
                              prev.includes(norm)
                                ? prev.filter((em) => em !== norm)
                                : [...prev, norm]
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition inline-flex items-center gap-1.5 ${
                            selected
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                          <span>{pm.displayName}</span>
                          <span className={selected ? 'text-blue-100' : 'text-slate-400'}>
                            ({pm.email})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Or Assign New Project Manager by Email (Optional)
                    </label>
                    <input
                      type="email"
                      value={quickPmEmail}
                      onChange={(e) => setQuickPmEmail(e.target.value)}
                      placeholder="pm@gmail.com"
                      className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Project Manager Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={quickPmName}
                      onChange={(e) => setQuickPmName(e.target.value)}
                      placeholder="e.g., Suresh Patel"
                      className="w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetProjectForm}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProject || projVillageEvaluation.hasErrors}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {savingProject
                  ? 'Saving...'
                  : editingProjectId
                    ? projVillageEvaluation.readyRows.length > 0
                      ? `Update Project & Save ${projVillageEvaluation.readyRows.length} Village${projVillageEvaluation.readyRows.length === 1 ? '' : 's'}`
                      : 'Update Project Details'
                    : projVillageEvaluation.readyRows.length > 0
                      ? `Create Project & Assign ${projVillageEvaluation.readyRows.length} Village${projVillageEvaluation.readyRows.length === 1 ? '' : 's'}`
                      : 'Create Project'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Projects List */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {selectedOrganization
                ? `${selectedOrganization.name} Projects (${visibleProjects.length})`
                : `All Projects (${visibleProjects.length})`}
            </h3>
          </div>

          {visibleProjects.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
              <FolderKanban className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">No projects created yet</p>
              <p className="text-[11px] text-slate-400">
                Click "New Project" above to create a project with State, District, Tehsil, Block,
                and Cluster details.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {visibleProjects.map((p) => {
                const isSelected = p.id === selectedProjectId;
                const locCount = locations.filter((l) => l.projectId === p.id).length;
                const teamCount = teamMembers.filter((t) => t.projectId === p.id).length;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProjectId(p.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition ${
                      isSelected
                        ? 'bg-blue-50/70 border-blue-400 shadow-sm'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {p.code}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          p.status === 'Active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : p.status === 'Completed'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 mt-1.5 truncate">{p.name}</h4>
                    {p.organizationName && (
                      <p className="text-[10px] font-semibold text-indigo-700 truncate">
                        Org: {p.organizationName}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {[p.districtName, p.stateName].filter(Boolean).join(', ')}
                    </p>
                    {(p.tehsil || p.blockName || p.clusterName) && (
                      <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {[
                          p.tehsil ? `Tehsil: ${p.tehsil}` : null,
                          p.blockName ? `Block: ${p.blockName}` : null,
                          p.clusterName ? `Cluster: ${p.clusterName}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                    <div className="flex items-center gap-3 mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-blue-500" />
                        {locCount} Locations
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-emerald-600" />
                        {teamCount} Team
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Selected Project Details, Locations & Team */}
        <div className="lg:col-span-8 space-y-6">
          {!selectedProject ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-sm">
              <FolderKanban className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-700">Select or Create a Project</h3>
              <p className="text-xs text-slate-400 mt-1">
                Choose a project from the left list to update Project Name, State, District,
                Tehsil, Block, Cluster, Villages, and Team assignments.
              </p>
            </div>
          ) : (
            <>
              {/* Selected Project Overview Header */}
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100">
                        {selectedProject.code}
                      </span>
                      {selectedProject.organizationName && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {selectedProject.organizationName}
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 mt-1.5">
                      {selectedProject.name}
                    </h3>
                    <div className="flex flex-wrap gap-2 mt-2 text-xs">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        <strong>State:</strong> {selectedProject.stateName || '—'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        <strong>District:</strong> {selectedProject.districtName || '—'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        <strong>Tehsil:</strong> {selectedProject.tehsil || '—'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        <strong>Block:</strong> {selectedProject.blockName || '—'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        <strong>Cluster:</strong> {selectedProject.clusterName || '—'}
                      </span>
                    </div>
                    {selectedProject.description && (
                      <p className="text-xs text-slate-600 mt-2">{selectedProject.description}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {permissions?.canViewUsers && onNavigateToSecurity && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigateToSecurity(
                            selectedProject.organizationId || undefined,
                            selectedProject.id
                          )
                        }
                        className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold flex items-center gap-1"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        Security &amp; Access
                      </button>
                    )}
                    {canManageProjectDetailsAndLocations && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditProject(selectedProject)}
                          className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold flex items-center gap-1"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          Update Project Details
                        </button>
                        {canCreateOrDeleteProject && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                type: 'project',
                                id: selectedProject.id,
                                label: selectedProject.name,
                              })
                            }
                            className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-xs font-semibold flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Inner Tabs */}
                <div className="flex gap-2 mt-5 pt-4 border-t border-slate-100">
                  {canManageProjectDetailsAndLocations && (
                    <button
                      type="button"
                      onClick={() => setDetailTab('locations')}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
                        detailTab === 'locations'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      Tehsil, Block, Cluster &amp; Village ({projectLocations.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailTab('team')}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
                      detailTab === 'team'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    Team &amp; Role Assignment ({projectTeam.length})
                  </button>
                </div>
              </div>

              {/* TAB A: TEHSIL, BLOCK, CLUSTER, VILLAGE ENTRY */}
              {detailTab === 'locations' && canManageProjectDetailsAndLocations && (
                <div className="space-y-5">
                  <form onSubmit={handleSaveLocation} className="space-y-3">
                    <ProjectLocationTableForm
                      locationDirectory={locationDirectory}
                      rows={locDraftRows}
                      onChangeRows={setLocDraftRows}
                      existingProjectVillages={tabExistingVillages}
                      projectState={selectedProject.stateName}
                      projectDistrict={selectedProject.districtName}
                      isEditingSingle={Boolean(editingLocationId)}
                      title={
                        editingLocationId
                          ? 'Update Assigned Village (Location Directory)'
                          : `Assign Villages to ${selectedProject.name}`
                      }
                      subtitle={
                        editingLocationId
                          ? 'Select the updated Tehsil, Block, Cluster, Gram Panchayat, and Village from Location Directory. Duplicate villages in this project are blocked.'
                          : 'Select villages from Location Directory across multiple rows and save them all together. Duplicate villages within this form or already assigned to this project are automatically blocked.'
                      }
                    />
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {editingLocationId ? (
                        <button
                          type="button"
                          onClick={resetLocationForm}
                          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                        >
                          Cancel Edit
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={resetLocationForm}
                          className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
                        >
                          Clear Rows
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={
                          savingLocation ||
                          locationDirectory.length === 0 ||
                          tabLocationEvaluation.hasErrors ||
                          tabLocationEvaluation.readyRows.length === 0
                        }
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {editingLocationId ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                        {savingLocation
                          ? 'Saving...'
                          : editingLocationId
                            ? 'Update Village Assignment'
                            : tabLocationEvaluation.readyRows.length > 0
                              ? `Save ${tabLocationEvaluation.readyRows.length} Village${tabLocationEvaluation.readyRows.length === 1 ? '' : 's'} to Project`
                              : 'Save Villages to Project'}
                      </button>
                    </div>
                  </form>

                  {/* Locations Table */}
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                        Registered Geographic Hierarchy
                      </h4>
                      <span className="text-xs text-slate-400">
                        {projectLocations.length} entries
                      </span>
                    </div>
                    {projectLocations.length === 0 ? (
                      <div className="p-10 text-center text-xs text-slate-400">
                        No Tehsil/Block/Cluster/Village entries added to this project yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <th className="py-2.5 px-4 font-bold">Tehsil</th>
                              <th className="py-2.5 px-4 font-bold">Block</th>
                              <th className="py-2.5 px-4 font-bold">Cluster</th>
                              <th className="py-2.5 px-4 font-bold">Village</th>
                              <th className="py-2.5 px-4 font-bold">Gram Panchayat</th>
                              <th className="py-2.5 px-4 font-bold text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {projectLocations.map((loc) => (
                              <tr key={loc.id} className="hover:bg-slate-50">
                                <td className="py-2.5 px-4 font-semibold text-slate-800">
                                  {loc.tehsil}
                                </td>
                                <td className="py-2.5 px-4 text-slate-700">{loc.block}</td>
                                <td className="py-2.5 px-4 text-slate-700">{loc.cluster}</td>
                                <td className="py-2.5 px-4 font-semibold text-blue-700">
                                  {loc.village}
                                </td>
                                <td className="py-2.5 px-4 text-slate-500">
                                  {loc.gramPanchayat || '—'}
                                </td>
                                <td className="py-2.5 px-4 text-right space-x-1 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => openEditLocation(loc)}
                                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                                    title="Edit location"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTarget({
                                        type: 'location',
                                        id: loc.id,
                                        projectId: loc.projectId,
                                        label: `${loc.village} (${loc.tehsil})`,
                                      })
                                    }
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                    title="Remove location"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB B: PROJECT TEAM & FIELD WORKER ASSIGNMENT */}
              {detailTab === 'team' && (
                <div className="space-y-5">
                  {assignableRoles.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                      <div className="flex items-center gap-2 mb-1">
                        <UserPlus className="w-4 h-4 text-blue-600" />
                        <h4 className="text-sm font-bold text-slate-900">
                          {isTeamMemberDelegated
                            ? 'Create / Assign Field Worker'
                            : isPmOnly
                              ? 'Create Team Member (Level 2.1) or Field Worker'
                              : 'Assign Team Member (L2.1), Project Manager or Field Worker'}
                        </h4>
                      </div>
                      <p className="text-[11px] text-slate-500 mb-4">
                        Add members to <strong>{selectedProject.name}</strong>. Choose{' '}
                        <strong>L2.1 · Team Member</strong> to configure Theme/Form View, Edit/Fill, Hide &amp; Field Worker delegation checkboxes, or choose{' '}
                        <strong>L1 · Field Worker</strong> to assign one or multiple editable villages.
                      </p>

                      <form onSubmit={handleAssignTeamMember} className="space-y-3">
                        {staffList.length > 0 && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                              Quick Fill from Registered Portal Users (Optional)
                            </label>
                            <select
                              value=""
                              onChange={(e) => {
                                const found = staffList.find((s) => s.email === e.target.value);
                                if (found) {
                                  setMemberName(found.displayName);
                                  setMemberEmail(found.email);
                                  if (assignableRoles.includes(found.role)) {
                                    setMemberRole(found.role);
                                  } else if (assignableRoles.length > 0) {
                                    setMemberRole(assignableRoles[0]);
                                  }
                                  if (found.assignedVillages.length > 0) {
                                    setAssignedVillages(found.assignedVillages);
                                  }
                                }
                              }}
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="">-- Pick an existing registered user --</option>
                              {staffList
                                .filter((s) => assignableRoles.includes(s.role))
                                .map((s) => (
                                  <option key={s.email} value={s.email}>
                                    {s.displayName} ({s.email}) — {getRoleMetadata(s.role).shortLabel}
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Member Name <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="text"
                              required
                              value={memberName}
                              onChange={(e) => setMemberName(e.target.value)}
                              placeholder="Full Name"
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Google Email <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="email"
                              required
                              value={memberEmail}
                              onChange={(e) => setMemberEmail(e.target.value)}
                              placeholder="member@gmail.com"
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              Project Role
                            </label>
                            <select
                              value={memberRole}
                              disabled={assignableRoles.length <= 1}
                              onChange={(e) => setMemberRole(e.target.value as SecurityRole)}
                              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-600"
                            >
                              {assignableRoles.map((r) => (
                                <option key={r} value={r}>
                                  {getRoleMetadata(r).shortLabel}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Tehsil (Optional Filter)
                          </label>
                          <select
                            value={assignedTehsil}
                            onChange={(e) => {
                              setAssignedTehsil(e.target.value);
                              setAssignedBlock('');
                              setAssignedCluster('');
                              setAssignedGramPanchayat('');
                            }}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            <option value="">All Tehsils</option>
                            {uniqueTehsils.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Block (Optional Filter)
                          </label>
                          <select
                            value={assignedBlock}
                            onChange={(e) => {
                              setAssignedBlock(e.target.value);
                              setAssignedCluster('');
                              setAssignedGramPanchayat('');
                            }}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            <option value="">All Blocks</option>
                            {uniqueBlocks.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Cluster (Optional Filter)
                          </label>
                          <select
                            value={assignedCluster}
                            onChange={(e) => {
                              setAssignedCluster(e.target.value);
                              setAssignedGramPanchayat('');
                            }}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            <option value="">All Clusters</option>
                            {uniqueClusters.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Gram Panchayat (Optional Filter)
                          </label>
                          <select
                            value={assignedGramPanchayat}
                            onChange={(e) => setAssignedGramPanchayat(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            <option value="">All Gram Panchayats</option>
                            {uniqueGramPanchayats.map((gp) => (
                              <option key={gp} value={gp}>
                                {gp}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Multi-Village Assignment Picker */}
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-bold text-slate-700">
                            Assigned Editable Villages ({assignedVillages.length} selected)
                          </label>
                          <div className="flex items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setAssignedVillages(uniqueVillages)}
                              className="text-blue-600 hover:underline font-semibold"
                            >
                              Select All
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={() => setAssignedVillages([])}
                              className="text-slate-500 hover:underline font-semibold"
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {Array.from(new Set([...uniqueVillages, ...assignedVillages])).map((v) => {
                            const selected = assignedVillages.some(
                              (item) => item.toLowerCase() === v.toLowerCase()
                            );
                            return (
                              <button
                                key={v}
                                type="button"
                                onClick={() =>
                                  toggleVillageSelection(assignedVillages, setAssignedVillages, v)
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
                          })}
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={customVillageInput}
                            onChange={(e) => setCustomVillageInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && customVillageInput.trim()) {
                                e.preventDefault();
                                toggleVillageSelection(
                                  assignedVillages,
                                  setAssignedVillages,
                                  customVillageInput.trim()
                                );
                                setCustomVillageInput('');
                              }
                            }}
                            placeholder="Add another village name..."
                            className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!customVillageInput.trim()) return;
                              toggleVillageSelection(
                                assignedVillages,
                                setAssignedVillages,
                                customVillageInput.trim()
                              );
                              setCustomVillageInput('');
                            }}
                            className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-lg text-xs font-semibold"
                          >
                            + Add Village
                          </button>
                        </div>
                      </div>

                      {memberRole === 'team_member' ? (
                        <TeamWorkAssignmentTable
                          rows={memberWorkRows}
                          onChangeRows={setMemberWorkRows}
                          capabilities={memberWorkCaps}
                          onChangeCapabilities={setMemberWorkCaps}
                        />
                      ) : (
                        memberRole !== 'admin' && (
                          <TeamPermissionsFields
                            accessMode={memberAccessMode}
                            onChangeAccessMode={setMemberAccessMode}
                            assignedForms={memberAssignedForms}
                            onChangeAssignedForms={setMemberAssignedForms}
                            assignedThemes={memberAssignedThemes}
                            onChangeAssignedThemes={setMemberAssignedThemes}
                            viewForms={memberViewForms}
                            onChangeViewForms={setMemberViewForms}
                            editForms={memberEditForms}
                            onChangeEditForms={setMemberEditForms}
                          />
                        )
                      )}

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingTeam}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          {savingTeam
                            ? 'Saving & Syncing...'
                            : memberRole === 'team_member'
                              ? 'Save Level 2.1 Team Member & Work Assignment'
                              : memberRole === 'field_worker'
                                ? 'Create / Assign Field Worker'
                                : 'Assign to Project'}
                        </button>
                      </div>
                    </form>
                  </div>
                  )}

                  {/* Unsynced Security & Team Access Members Notice */}
                  {unsyncedSecurityMembersForProject.length > 0 && (
                    <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                          <Shield className="w-4 h-4 text-indigo-600" />
                          <span>
                            {unsyncedSecurityMembersForProject.length} Member
                            {unsyncedSecurityMembersForProject.length === 1 ? '' : 's'} Linked in Security &amp; Team Access
                          </span>
                        </div>
                        <p className="text-[11px] text-indigo-700">
                          {unsyncedSecurityMembersForProject
                            .map((s) => `${s.displayName} (${getRoleMetadata(s.role).shortLabel})`)
                            .join(', ')}{' '}
                          already have project access in Security &amp; Team Access. Sync them into this project&apos;s team roster so both views stay unified.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={syncingSecurityTeam}
                        onClick={() => void handleSyncSecurityMembersToProject()}
                        className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingSecurityTeam ? 'animate-spin' : ''}`}
                        />
                        {syncingSecurityTeam ? 'Syncing...' : 'Sync into Project Team'}
                      </button>
                    </div>
                  )}

                  {/* Team Table */}
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                    <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                          Project Team Members &amp; Field Workers (Linked with Security &amp; Access)
                        </h4>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Changes to roles, Level 2.1 permissions, or villages sync automatically with Security &amp; Team Access.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-400">{projectTeam.length} assigned</span>
                        {permissions?.canViewUsers && onNavigateToSecurity && (
                          <button
                            type="button"
                            onClick={() =>
                              onNavigateToSecurity(
                                selectedProject.organizationId || undefined,
                                selectedProject.id
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Shield className="w-3 h-3 text-indigo-600" />
                            Manage in Security
                          </button>
                        )}
                      </div>
                    </div>
                    {projectTeam.length === 0 ? (
                      <div className="p-10 text-center text-xs text-slate-400">
                        No team members assigned to this project yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <th className="py-2.5 px-4 font-bold">Member &amp; Security Status</th>
                              <th className="py-2.5 px-4 font-bold">Role</th>
                              <th className="py-2.5 px-4 font-bold">Assigned Villages &amp; Area</th>
                              <th className="py-2.5 px-4 font-bold text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {projectTeam.map((m) => {
                              const memberVillageList =
                                Array.isArray(m.assignedVillages) && m.assignedVillages.length > 0
                                  ? m.assignedVillages
                                  : m.assignedVillage
                                    ? m.assignedVillage
                                        .split(',')
                                        .map((v) => v.trim())
                                        .filter(Boolean)
                                    : [];
                              const isEditingVillages = editingTeamMemberId === m.id;
                              const canEditRow = Boolean(
                                profile && canManageTargetRole(profile.role, m.role, profile)
                              );
                              const canChangeRowRole =
                                canEditRow &&
                                !isTeamMemberDelegated &&
                                assignableRoles.includes(m.role) &&
                                assignableRoles.length > 1;
                              const canDeleteRow = canEditRow && !isTeamMemberDelegated;
                              const securityInfo = securityStaffByEmail.get(
                                m.memberEmail.trim().toLowerCase()
                              );

                              return (
                                <React.Fragment key={m.id}>
                                  <tr className="hover:bg-slate-50">
                                    <td className="py-2.5 px-4">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-semibold text-slate-800">
                                          {m.memberName}
                                        </span>
                                        {securityInfo ? (
                                          <span
                                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                                              securityInfo.accountStatus === 'active'
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : securityInfo.accountStatus === 'invited'
                                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                                            }`}
                                          >
                                            {securityInfo.accountStatus === 'active'
                                              ? 'Active Account'
                                              : securityInfo.accountStatus === 'invited'
                                                ? 'Pending Invite'
                                                : 'Suspended'}
                                          </span>
                                        ) : (
                                          <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                                            Project Only
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-400">
                                        {m.memberEmail}
                                      </div>
                                      {securityInfo &&
                                        (securityInfo.assignedOrganizationIds.length > 1 ||
                                          securityInfo.assignedProjectIds.length > 1) && (
                                          <div className="text-[10px] text-indigo-600 font-medium mt-0.5">
                                            {[
                                              securityInfo.assignedOrganizationIds.length > 1
                                                ? `${securityInfo.assignedOrganizationIds.length} Orgs`
                                                : '',
                                              securityInfo.assignedProjectIds.length > 1
                                                ? `${securityInfo.assignedProjectIds.length} Projects`
                                                : '',
                                            ]
                                              .filter(Boolean)
                                              .join(' · ')}
                                          </div>
                                        )}
                                    </td>
                                    <td className="py-2.5 px-4">
                                      <div className="space-y-1.5">
                                        {canChangeRowRole ? (
                                          <select
                                            value={m.role}
                                            onChange={(e) =>
                                              void handleUpdateMemberRole(
                                                m,
                                                e.target.value as SecurityRole
                                              )
                                            }
                                            className="px-2 py-1 border border-slate-200 rounded text-xs bg-white"
                                          >
                                            {assignableRoles.map((r) => (
                                              <option key={r} value={r}>
                                                {getRoleMetadata(r).shortLabel}
                                              </option>
                                            ))}
                                          </select>
                                        ) : (
                                          <span
                                            className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border ${
                                              getRoleMetadata(m.role).badgeColor
                                            }`}
                                          >
                                            {getRoleMetadata(m.role).shortLabel}
                                          </span>
                                        )}
                                        <TeamPermissionBadges
                                          role={m.role}
                                          accessMode={m.accessMode}
                                          assignedForms={m.assignedForms}
                                          assignedThemes={m.assignedThemes}
                                          viewForms={m.viewForms}
                                          editForms={m.editForms}
                                          hiddenForms={m.hiddenForms}
                                          canCreateTempForms={m.canCreateTempForms}
                                          canCreateFieldWorkers={m.canCreateFieldWorkers}
                                          canAssignVillagesToFieldWorkers={
                                            m.canAssignVillagesToFieldWorkers
                                          }
                                        />
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-4 text-slate-600">
                                      <div className="flex flex-wrap items-center gap-1">
                                        {memberVillageList.length > 0 ? (
                                          memberVillageList.map((v) => (
                                            <span
                                              key={v}
                                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold"
                                            >
                                              <MapPin className="w-2.5 h-2.5" />
                                              {v}
                                            </span>
                                          ))
                                        ) : (
                                          <span className="text-[11px] text-slate-500">
                                            {[
                                              m.assignedTehsil,
                                              m.assignedBlock,
                                              m.assignedCluster,
                                            ]
                                              .filter(Boolean)
                                              .join(' → ') || 'All Project Villages'}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                                      {canEditRow && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            isEditingVillages
                                              ? setEditingTeamMemberId(null)
                                              : startEditingMemberVillages(m)
                                          }
                                          className="px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded transition"
                                          title={
                                            isTeamMemberVillagesOnly
                                              ? 'Assign editable villages to this Field Worker'
                                              : 'Edit permissions, forms, themes & villages'
                                          }
                                        >
                                          {isEditingVillages
                                            ? 'Close'
                                            : isTeamMemberVillagesOnly
                                              ? 'Assign Villages'
                                              : 'Edit Access'}
                                        </button>
                                      )}
                                      {canDeleteRow && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDeleteTarget({
                                              type: 'team',
                                              id: m.id,
                                              projectId: m.projectId,
                                              memberEmail: m.memberEmail,
                                              label: m.memberName,
                                            })
                                          }
                                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                          title="Remove team member"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                  {isEditingVillages && (
                                    <tr className="bg-blue-50/40">
                                      <td colSpan={4} className="p-4">
                                        <div className="space-y-3">
                                          {!isTeamMemberVillagesOnly &&
                                            (m.role === 'team_member' ? (
                                              <TeamWorkAssignmentTable
                                                compact
                                                rows={editMemberWorkRows}
                                                onChangeRows={setEditMemberWorkRows}
                                                capabilities={editMemberWorkCaps}
                                                onChangeCapabilities={setEditMemberWorkCaps}
                                              />
                                            ) : (
                                              m.role !== 'admin' && (
                                                <TeamPermissionsFields
                                                  compact
                                                  accessMode={editMemberAccessMode}
                                                  onChangeAccessMode={setEditMemberAccessMode}
                                                  assignedForms={editMemberAssignedForms}
                                                  onChangeAssignedForms={
                                                    setEditMemberAssignedForms
                                                  }
                                                  assignedThemes={editMemberAssignedThemes}
                                                  onChangeAssignedThemes={
                                                    setEditMemberAssignedThemes
                                                  }
                                                  viewForms={editMemberViewForms}
                                                  onChangeViewForms={setEditMemberViewForms}
                                                  editForms={editMemberEditForms}
                                                  onChangeEditForms={setEditMemberEditForms}
                                                />
                                              )
                                            ))}

                                          <div className="flex items-center justify-between">
                                            <span className="text-xs font-bold text-slate-800">
                                              Assign Multiple Villages for {m.memberName} ({editMemberVillages.length} selected)
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => setEditMemberVillages([])}
                                              className="text-[11px] text-slate-500 hover:underline font-semibold"
                                            >
                                              Clear All
                                            </button>
                                          </div>
                                          <div className="flex flex-wrap gap-1.5">
                                            {Array.from(
                                              new Set([
                                                ...allProjectVillageOptions,
                                                ...editMemberVillages,
                                              ])
                                            ).map((v) => {
                                              const selected = editMemberVillages.some(
                                                (item) => item.toLowerCase() === v.toLowerCase()
                                              );
                                              return (
                                                <button
                                                  key={v}
                                                  type="button"
                                                  onClick={() =>
                                                    toggleVillageSelection(
                                                      editMemberVillages,
                                                      setEditMemberVillages,
                                                      v
                                                    )
                                                  }
                                                  className={`px-2 py-1 rounded text-[11px] font-medium border transition ${
                                                    selected
                                                      ? 'bg-blue-600 text-white border-blue-600'
                                                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                                  }`}
                                                >
                                                  {v}
                                                </button>
                                              );
                                            })}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-2 pt-1">
                                            <input
                                              type="text"
                                              value={editCustomVillage}
                                              onChange={(e) => setEditCustomVillage(e.target.value)}
                                              placeholder="Add custom village..."
                                              className="px-2.5 py-1 border border-slate-200 rounded text-xs bg-white"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => {
                                                if (!editCustomVillage.trim()) return;
                                                toggleVillageSelection(
                                                  editMemberVillages,
                                                  setEditMemberVillages,
                                                  editCustomVillage.trim()
                                                );
                                                setEditCustomVillage('');
                                              }}
                                              className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded text-xs font-semibold"
                                            >
                                              + Add
                                            </button>
                                            <div className="ml-auto flex items-center gap-2">
                                              <button
                                                type="button"
                                                onClick={() => setEditingTeamMemberId(null)}
                                                className="px-3 py-1 bg-white border border-slate-200 text-slate-600 rounded text-xs font-semibold"
                                              >
                                                Cancel
                                              </button>
                                              <button
                                                type="button"
                                                disabled={savingMemberVillages}
                                                onClick={() => void handleSaveMemberVillages(m)}
                                                className="px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded text-xs font-semibold"
                                              >
                                                {savingMemberVillages
                                                  ? 'Saving...'
                                                  : 'Save Access & Villages'}
                                              </button>
                                            </div>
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
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <h4 className="text-sm font-bold text-slate-900">Confirm Deletion</h4>
            <p className="text-xs text-slate-600">
              Are you sure you want to remove <strong>{deleteTarget.label}</strong>? This action
              cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
