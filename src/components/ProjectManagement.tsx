/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Search,
} from 'lucide-react';
import CaptchaLockIndicator from './CaptchaLockIndicator';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import { useToast } from '../contexts/ToastContext';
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
import { formatApiUserMessage } from '../lib/firebase';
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
import OfficeHierarchySection from './OfficeHierarchySection';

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

interface InlineNewVillageRow {
  rowId: string;
  projectId: string;
  tehsil: string;
  block: string;
  cluster: string;
  gramPanchayat: string;
  village: string;
}

interface InlineEditVillageRow {
  id: string;
  projectId: string;
  tehsil: string;
  block: string;
  cluster: string;
  gramPanchayat: string;
  village: string;
}

function normGeo(value?: string): string {
  return (value || '').trim().toLowerCase();
}

function generateDeleteMathCaptcha(): { expression: string; answer: number } {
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
}

export default function ProjectManagement({
  initialOrgId,
  initialProjectId,
}: ProjectManagementProps = {}) {
  const { profile, permissions } = useAuth();
  const {
    userAssignedOrganizationIds,
    activeOrganizationId,
    isOrganizationLocked,
    setActiveOrganizationId,
    userAssignedProjectIds,
    offices,
    locationDirectory,
    orgOfficeLocations,
    dropdownOptions,
    canManageDropdowns,
    addDropdownOption,
    removeDropdownOption,
    allVillages,
    refreshConfig,
  } = usePortalConfig();
  const canManageOrgs = Boolean(permissions?.canManageOrganizations);
  const canCreateOrDeleteProject =
    profile?.role === 'admin' || profile?.role === 'state_incharge';
  const canManageOffices = Boolean(
    permissions?.canManageProjects || permissions?.canManageOrganizations
  );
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
  const [viewSection, setViewSection] = useState<
    'all' | 'organizations' | 'projects' | 'offices' | 'hierarchy'
  >('all');
  const [officeCreateTrigger, setOfficeCreateTrigger] = useState(0);
  const [hierarchyProjectFilter, setHierarchyProjectFilter] = useState<string>(
    initialProjectId || 'ALL'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [inlineNewVillageRows, setInlineNewVillageRows] = useState<InlineNewVillageRow[]>([]);
  const [inlineEditRow, setInlineEditRow] = useState<InlineEditVillageRow | null>(null);
  const [savingInlineRowId, setSavingInlineRowId] = useState<string | null>(null);
  const [savingAllInlineRows, setSavingAllInlineRows] = useState(false);
  const inlineRowCounterRef = useRef(0);
  const skipNextLocResetRef = useRef(false);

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
      setHierarchyProjectFilter(initialProjectId);
    }
  }, [initialProjectId]);

  const handleSelectOrg = useCallback(
    (orgId: string) => {
      if (isOrganizationLocked && singleLockedOrgId) {
        setSelectedOrgId(singleLockedOrgId);
        return;
      }
      setSelectedOrgId(orgId);
      setHierarchyProjectFilter('ALL');
      setActiveOrganizationId(orgId);
    },
    [isOrganizationLocked, singleLockedOrgId, setActiveOrganizationId]
  );

  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();
  const [notice, setInlineNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const setNotice = useCallback(
    (next: { type: 'success' | 'error'; text: string } | null) => {
      if (next && next.type === 'success') {
        setInlineNotice(null);
        showToast('success', next.text);
        return;
      }
      setInlineNotice(next);
    },
    [showToast]
  );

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
  const [addingHqDistrict, setAddingHqDistrict] = useState(false);
  const [newHqDistrictInput, setNewHqDistrictInput] = useState('');
  const [savingHqDistrict, setSavingHqDistrict] = useState(false);
  const [hqDistrictError, setHqDistrictError] = useState<string | null>(null);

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

  // Delete Confirmation Modal (Protected with Math CAPTCHA)
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'organization' | 'project' | 'location' | 'team';
    id: string;
    projectId?: string;
    memberEmail?: string;
    label: string;
  } | null>(null);
  const [deleteCaptcha, setDeleteCaptcha] = useState<{ expression: string; answer: number }>(() =>
    generateDeleteMathCaptcha()
  );
  const [deleteCaptchaInput, setDeleteCaptchaInput] = useState('');
  const [deleteCaptchaError, setDeleteCaptchaError] = useState<string | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [syncingSecurityTeam, setSyncingSecurityTeam] = useState(false);

  useEffect(() => {
    if (deleteTarget) {
      setDeleteCaptcha(generateDeleteMathCaptcha());
      setDeleteCaptchaInput('');
      setDeleteCaptchaError(null);
    }
  }, [deleteTarget]);

  const isDeleteCaptchaSolved =
    deleteCaptchaInput.trim() !== '' &&
    /^-?\d+$/.test(deleteCaptchaInput.trim()) &&
    Number(deleteCaptchaInput.trim()) === deleteCaptcha.answer;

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
        text: formatApiUserMessage(err, 'Unable to load organizations & projects right now.'),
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

  const orgById = useMemo(() => {
    const map = new Map<string, OrganizationRecord>();
    for (const org of organizations) map.set(org.id, org);
    return map;
  }, [organizations]);

  const projectById = useMemo(() => {
    const map = new Map<string, ProjectRecord>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredOrganizations = useMemo(() => {
    const base =
      selectedOrgId === 'ALL'
        ? organizations
        : organizations.filter((o) => o.id === selectedOrgId);
    if (!normalizedSearch) return base;
    return base.filter((org) =>
      [
        org.name,
        org.code,
        org.stateName,
        org.districtName,
        org.contactPerson,
        org.contactEmail,
        org.contactPhone,
        org.description,
        org.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(normalizedSearch)
    );
  }, [organizations, selectedOrgId, normalizedSearch]);

  const filteredProjects = useMemo(() => {
    const base =
      hierarchyProjectFilter === 'ALL'
        ? visibleProjects
        : visibleProjects.filter((p) => p.id === hierarchyProjectFilter);
    if (!normalizedSearch) return base;
    return base.filter((p) =>
      [
        p.name,
        p.code,
        p.organizationName || orgById.get(p.organizationId || '')?.name || '',
        p.stateName,
        p.districtName,
        p.tehsil,
        p.blockName,
        p.clusterName,
        p.description,
        p.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(normalizedSearch)
    );
  }, [visibleProjects, hierarchyProjectFilter, normalizedSearch, orgById]);

  const filteredGeographicLocations = useMemo(() => {
    const allowedProjectIds = new Set(
      (hierarchyProjectFilter === 'ALL'
        ? visibleProjects
        : visibleProjects.filter((p) => p.id === hierarchyProjectFilter)
      ).map((p) => p.id)
    );
    const scoped = locations.filter((l) => allowedProjectIds.has(l.projectId));
    if (!normalizedSearch) return scoped;
    return scoped.filter((loc) => {
      const proj = projectById.get(loc.projectId);
      const orgName =
        proj?.organizationName ||
        (proj?.organizationId ? orgById.get(proj.organizationId)?.name : '') ||
        '';
      return [
        orgName,
        proj?.name,
        proj?.code,
        proj?.stateName,
        proj?.districtName,
        loc.tehsil,
        loc.block,
        loc.cluster,
        loc.gramPanchayat,
        loc.village,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(normalizedSearch);
    });
  }, [locations, visibleProjects, hierarchyProjectFilter, normalizedSearch, projectById, orgById]);

  const scopedOfficeCount = useMemo(() => {
    return offices.filter((o) => {
      if (selectedOrgId !== 'ALL' && o.organizationId !== selectedOrgId) return false;
      if (
        hierarchyProjectFilter !== 'ALL' &&
        o.projectId !== 'ALL_PROJECTS' &&
        o.projectId !== hierarchyProjectFilter
      ) {
        return false;
      }
      return true;
    }).length;
  }, [offices, selectedOrgId, hierarchyProjectFilter]);

  const hasActiveFilters = Boolean(
    (!isOrganizationLocked && selectedOrgId !== 'ALL') ||
      hierarchyProjectFilter !== 'ALL' ||
      normalizedSearch
  );

  // Reset village table form whenever selected project switches (unless opening a cross-project edit)
  useEffect(() => {
    if (skipNextLocResetRef.current) {
      skipNextLocResetRef.current = false;
      return;
    }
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

  // Project Creation is linked STRICTLY to Location Directory — Bulk Table Entry Form (locationDirectory)
  const orderedLocationDirectory = useMemo(
    () => sortByEntryOrder(locationDirectory),
    [locationDirectory]
  );

  // Organization Creation is linked STRICTLY to Location Directory — Organizations & Office Locations tab
  const orderedOrgOfficeLocations = useMemo(
    () => sortByEntryOrder(orgOfficeLocations),
    [orgOfficeLocations]
  );

  const orgStateOptions = useMemo(() => {
    const fromOrgOffice = orderedOrgOfficeLocations.map((e) => e.stateName);
    const customStates = dropdownOptions
      .filter((opt) => opt.fieldKey === 'org_office_state_name')
      .map((opt) => opt.value);
    return uniqueSortedStrings([...fromOrgOffice, ...customStates], orgState);
  }, [orderedOrgOfficeLocations, dropdownOptions, orgState]);

  const hqDistrictFieldKey = useMemo(() => {
    const cleanState = orgState.trim().toLowerCase();
    return cleanState ? `hq_district_name::${cleanState}` : 'hq_district_name';
  }, [orgState]);

  const customHqDistrictOptions = useMemo(() => {
    const cleanState = orgState.trim().toLowerCase();
    return dropdownOptions.filter((opt) => {
      if (opt.fieldKey === 'hq_district_name') return true;
      if (opt.fieldKey.startsWith('hq_district_name::')) {
        const optState = opt.fieldKey.slice('hq_district_name::'.length).trim().toLowerCase();
        return !cleanState || optState === cleanState;
      }
      if (opt.fieldKey === 'org_office_district_name') return true;
      return false;
    });
  }, [dropdownOptions, orgState]);

  const orgDistrictOptions = useMemo(() => {
    const cleanState = orgState.trim().toLowerCase();
    const matchedDir = orderedOrgOfficeLocations.filter(
      (e) => !cleanState || e.stateName.trim().toLowerCase() === cleanState
    );
    const source = [
      ...matchedDir.map((e) => e.districtName),
      ...customHqDistrictOptions.map((o) => o.value),
    ];
    return uniqueSortedStrings(source, orgDistrict);
  }, [orderedOrgOfficeLocations, customHqDistrictOptions, orgState, orgDistrict]);

  const projStateOptions = useMemo(
    () =>
      uniqueSortedStrings(
        orderedLocationDirectory.map((e) => e.stateName),
        projState
      ),
    [orderedLocationDirectory, projState]
  );

  const projDistrictOptions = useMemo(() => {
    const matched = orderedLocationDirectory.filter(
      (e) => !projState || e.stateName.trim().toLowerCase() === projState.trim().toLowerCase()
    );
    const source =
      matched.length > 0
        ? matched.map((e) => e.districtName)
        : orderedLocationDirectory.map((e) => e.districtName);
    return uniqueSortedStrings(source, projDistrict);
  }, [orderedLocationDirectory, projState, projDistrict]);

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
      .map((l) => String(l.village ?? '').trim())
      .filter(Boolean);
    const combined =
      orderedProjectLocations.length === 0 &&
      !assignedTehsil &&
      !assignedBlock &&
      !assignedCluster &&
      !assignedGramPanchayat
        ? allVillages
        : filteredLocVillages;
    return dedupeInEntryOrder(combined);
  }, [
    orderedProjectLocations,
    assignedTehsil,
    assignedBlock,
    assignedCluster,
    assignedGramPanchayat,
    allVillages,
  ]);

  const allProjectVillageOptions = useMemo(() => {
    const source =
      orderedProjectLocations.length > 0
        ? orderedProjectLocations.map((l) => l.village)
        : allVillages;
    return dedupeInEntryOrder(source);
  }, [orderedProjectLocations, allVillages]);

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
      map.set(String(s.email ?? '').trim().toLowerCase(), s);
    }
    return map;
  }, [staffList]);

  // Users/Invitations assigned to this project in Security & Team Access that are not yet mirrored in projects/{id}/team
  const unsyncedSecurityMembersForProject = useMemo(() => {
    if (!selectedProjectId) return [];
    const teamEmailSet = new Set(
      projectTeam.map((m) => String(m.memberEmail ?? '').trim().toLowerCase())
    );
    return staffList.filter(
      (s) =>
        s.assignedProjectIds.includes(selectedProjectId) &&
        !teamEmailSet.has(String(s.email ?? '').trim().toLowerCase())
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
    setAddingHqDistrict(false);
    setNewHqDistrictInput('');
    setHqDistrictError(null);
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
    setAddingHqDistrict(false);
    setNewHqDistrictInput('');
    setHqDistrictError(null);
    setShowProjectForm(false);
    setShowOrgForm(true);
  };

  const handleAddHqDistrictOption = async () => {
    const clean = newHqDistrictInput.trim();
    if (!clean) {
      setHqDistrictError('Please enter a Headquarters District name.');
      return;
    }
    const existingMatch = orgDistrictOptions.find(
      (opt) => opt.trim().toLowerCase() === clean.toLowerCase()
    );
    if (existingMatch) {
      setOrgDistrict(existingMatch);
      setNewHqDistrictInput('');
      setHqDistrictError(null);
      setAddingHqDistrict(false);
      return;
    }
    setSavingHqDistrict(true);
    setHqDistrictError(null);
    try {
      const ok = await addDropdownOption(hqDistrictFieldKey, clean);
      if (ok) {
        setOrgDistrict(clean);
        setNewHqDistrictInput('');
        setAddingHqDistrict(false);
      } else {
        setHqDistrictError('Unable to save Headquarters District option.');
      }
    } finally {
      setSavingHqDistrict(false);
    }
  };

  const handleRemoveHqDistrictOption = async (id: string, value: string) => {
    await removeDropdownOption(id);
    if (orgDistrict.trim().toLowerCase() === value.trim().toLowerCase()) {
      setOrgDistrict('');
    }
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
        text: formatApiUserMessage(err, 'Failed to save organization.'),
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
        projectId: saved.id,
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
        text: formatApiUserMessage(err, 'Failed to save project.'),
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

  const getGeoDirectoryForProject = useCallback(
    (project: ProjectRecord | undefined) => {
      const st = normGeo(project?.stateName);
      const dist = normGeo(project?.districtName);
      if (!st && !dist) return orderedLocationDirectory;
      const matched = orderedLocationDirectory.filter(
        (entry) =>
          (!st || normGeo(entry.stateName) === st) &&
          (!dist || normGeo(entry.districtName) === dist)
      );
      return matched.length > 0 ? matched : orderedLocationDirectory;
    },
    [orderedLocationDirectory]
  );

  const applyCascadeGeoField = useCallback(
    <T extends { tehsil: string; block: string; cluster: string; gramPanchayat: string; village: string }>(
      project: ProjectRecord | undefined,
      current: T,
      field: 'tehsil' | 'block' | 'cluster' | 'gramPanchayat' | 'village',
      value: string
    ): T => {
      const dir = getGeoDirectoryForProject(project);
      const next: T = { ...current, [field]: value };

      if (field === 'tehsil') {
        const matched = dir.filter((e) => !value || normGeo(e.tehsilName) === normGeo(value));
        if (next.block && !matched.some((e) => normGeo(e.blockName) === normGeo(next.block))) {
          next.block = '';
          next.cluster = '';
          next.gramPanchayat = '';
          next.village = '';
        }
        if (
          next.cluster &&
          !matched.some(
            (e) =>
              (!next.block || normGeo(e.blockName) === normGeo(next.block)) &&
              normGeo(e.clusterName) === normGeo(next.cluster)
          )
        ) {
          next.cluster = '';
          next.gramPanchayat = '';
          next.village = '';
        }
        if (
          next.village &&
          !matched.some(
            (e) =>
              (!next.block || normGeo(e.blockName) === normGeo(next.block)) &&
              (!next.cluster || normGeo(e.clusterName) === normGeo(next.cluster)) &&
              normGeo(e.villageName) === normGeo(next.village)
          )
        ) {
          next.gramPanchayat = '';
          next.village = '';
        }
      } else if (field === 'block') {
        const matched = dir.filter(
          (e) =>
            (!next.tehsil || normGeo(e.tehsilName) === normGeo(next.tehsil)) &&
            (!value || normGeo(e.blockName) === normGeo(value))
        );
        if (value && !next.tehsil) {
          const tehsils = dedupeInEntryOrder(matched.map((e) => e.tehsilName));
          if (tehsils.length === 1) next.tehsil = tehsils[0];
        }
        if (next.cluster && !matched.some((e) => normGeo(e.clusterName) === normGeo(next.cluster))) {
          next.cluster = '';
          next.gramPanchayat = '';
          next.village = '';
        }
        if (
          next.village &&
          !matched.some(
            (e) =>
              (!next.cluster || normGeo(e.clusterName) === normGeo(next.cluster)) &&
              normGeo(e.villageName) === normGeo(next.village)
          )
        ) {
          next.gramPanchayat = '';
          next.village = '';
        }
      } else if (field === 'cluster') {
        const matched = dir.filter(
          (e) =>
            (!next.tehsil || normGeo(e.tehsilName) === normGeo(next.tehsil)) &&
            (!next.block || normGeo(e.blockName) === normGeo(next.block)) &&
            (!value || normGeo(e.clusterName) === normGeo(value))
        );
        if (value) {
          if (!next.tehsil) {
            const tehsils = dedupeInEntryOrder(matched.map((e) => e.tehsilName));
            if (tehsils.length === 1) next.tehsil = tehsils[0];
          }
          if (!next.block) {
            const blocks = dedupeInEntryOrder(matched.map((e) => e.blockName));
            if (blocks.length === 1) next.block = blocks[0];
          }
        }
        if (
          next.gramPanchayat &&
          !matched.some((e) => normGeo(e.gramPanchayat) === normGeo(next.gramPanchayat))
        ) {
          next.gramPanchayat = '';
        }
        if (next.village && !matched.some((e) => normGeo(e.villageName) === normGeo(next.village))) {
          next.village = '';
        }
      } else if (field === 'gramPanchayat') {
        const matched = dir.filter(
          (e) =>
            (!next.tehsil || normGeo(e.tehsilName) === normGeo(next.tehsil)) &&
            (!next.block || normGeo(e.blockName) === normGeo(next.block)) &&
            (!next.cluster || normGeo(e.clusterName) === normGeo(next.cluster)) &&
            (!value || normGeo(e.gramPanchayat) === normGeo(value))
        );
        if (value) {
          if (!next.tehsil) {
            const tehsils = dedupeInEntryOrder(matched.map((e) => e.tehsilName));
            if (tehsils.length === 1) next.tehsil = tehsils[0];
          }
          if (!next.block) {
            const blocks = dedupeInEntryOrder(matched.map((e) => e.blockName));
            if (blocks.length === 1) next.block = blocks[0];
          }
          if (!next.cluster) {
            const clusters = dedupeInEntryOrder(matched.map((e) => e.clusterName));
            if (clusters.length === 1) next.cluster = clusters[0];
          }
        }
        if (next.village && !matched.some((e) => normGeo(e.villageName) === normGeo(next.village))) {
          next.village = '';
        }
      } else if (field === 'village' && value) {
        const match =
          dir.find(
            (e) =>
              (!next.tehsil || normGeo(e.tehsilName) === normGeo(next.tehsil)) &&
              (!next.block || normGeo(e.blockName) === normGeo(next.block)) &&
              (!next.cluster || normGeo(e.clusterName) === normGeo(next.cluster)) &&
              (!next.gramPanchayat || normGeo(e.gramPanchayat) === normGeo(next.gramPanchayat)) &&
              normGeo(e.villageName) === normGeo(value)
          ) || dir.find((e) => normGeo(e.villageName) === normGeo(value));
        if (match) {
          next.tehsil = match.tehsilName || next.tehsil;
          next.block = match.blockName || next.block;
          next.cluster = match.clusterName || next.cluster;
          next.gramPanchayat = match.gramPanchayat || next.gramPanchayat;
        }
      }

      return next;
    },
    [getGeoDirectoryForProject]
  );

  const handleInsertNewVillageRow = useCallback(
    (seedProjectId?: string) => {
      const lastRow = inlineNewVillageRows[inlineNewVillageRows.length - 1];
      const defaultProjectId =
        seedProjectId ||
        lastRow?.projectId ||
        (hierarchyProjectFilter !== 'ALL' ? hierarchyProjectFilter : '') ||
        selectedProjectId ||
        visibleProjects[0]?.id ||
        '';
      const targetProj = projectById.get(defaultProjectId);
      inlineRowCounterRef.current += 1;
      const inheritFromLast = Boolean(lastRow && lastRow.projectId === defaultProjectId);
      const newRow: InlineNewVillageRow = {
        rowId: `inline-v-${Date.now()}-${inlineRowCounterRef.current}`,
        projectId: defaultProjectId,
        tehsil: inheritFromLast ? lastRow.tehsil : targetProj?.tehsil || '',
        block: inheritFromLast ? lastRow.block : targetProj?.blockName || '',
        cluster: inheritFromLast ? lastRow.cluster : targetProj?.clusterName || '',
        gramPanchayat: '',
        village: '',
      };
      setInlineNewVillageRows((prev) => [...prev, newRow]);
    },
    [inlineNewVillageRows, hierarchyProjectFilter, selectedProjectId, visibleProjects, projectById]
  );

  const updateInlineNewVillageRow = useCallback(
    (
      rowId: string,
      field: 'projectId' | 'tehsil' | 'block' | 'cluster' | 'gramPanchayat' | 'village',
      value: string
    ) => {
      setInlineNewVillageRows((prev) =>
        prev.map((row) => {
          if (row.rowId !== rowId) return row;
          if (field === 'projectId') {
            const nextProj = projectById.get(value);
            return {
              ...row,
              projectId: value,
              tehsil: nextProj?.tehsil || '',
              block: nextProj?.blockName || '',
              cluster: nextProj?.clusterName || '',
              gramPanchayat: '',
              village: '',
            };
          }
          const targetProj = projectById.get(row.projectId);
          return applyCascadeGeoField(targetProj, row, field, value);
        })
      );
    },
    [projectById, applyCascadeGeoField]
  );

  const removeInlineNewVillageRow = useCallback((rowId: string) => {
    setInlineNewVillageRows((prev) => prev.filter((r) => r.rowId !== rowId));
  }, []);

  const getInlineRowDiagnostic = useCallback(
    (row: InlineNewVillageRow, rowIndex: number): { status: 'blank' | 'incomplete' | 'duplicate_project' | 'duplicate_draft' | 'ready'; message?: string } => {
      if (!row.projectId) {
        return { status: 'incomplete', message: 'Select a project' };
      }
      const vKey = normGeo(row.village);
      if (!vKey) {
        return { status: 'blank' };
      }
      if (!row.tehsil.trim() || !row.block.trim() || !row.cluster.trim()) {
        return { status: 'incomplete', message: 'Tehsil, Block & Cluster required' };
      }
      const existsInProject = locations.some(
        (l) => l.projectId === row.projectId && normGeo(l.village) === vKey
      );
      if (existsInProject) {
        return { status: 'duplicate_project', message: 'Already added to this project' };
      }
      const earlierIdx = inlineNewVillageRows.findIndex(
        (other, idx) =>
          idx < rowIndex && other.projectId === row.projectId && normGeo(other.village) === vKey
      );
      if (earlierIdx !== -1) {
        return { status: 'duplicate_draft', message: 'Duplicate new row' };
      }
      return { status: 'ready' };
    },
    [locations, inlineNewVillageRows]
  );

  const handleSaveSingleInlineVillage = async (row: InlineNewVillageRow, rowIndex: number) => {
    if (!profile) return;
    const diag = getInlineRowDiagnostic(row, rowIndex);
    if (diag.status !== 'ready') {
      setNotice({
        type: 'error',
        text: diag.message || 'Select Project, Tehsil, Block, Cluster, and Village before saving.',
      });
      return;
    }
    const targetProj = projectById.get(row.projectId);
    setSavingInlineRowId(row.rowId);
    setNotice(null);
    try {
      const createdList = await addProjectLocationsBatch({
        projectId: row.projectId,
        rows: [
          {
            tehsil: row.tehsil.trim(),
            block: row.block.trim(),
            cluster: row.cluster.trim(),
            gramPanchayat: row.gramPanchayat.trim(),
            village: row.village.trim(),
            stateName: targetProj?.stateName || profile.stateName,
            districtName: targetProj?.districtName || profile.districtName,
          },
        ],
        createdByUid: profile.uid,
        createdByEmail: profile.email,
        defaultStateName: targetProj?.stateName || profile.stateName,
        defaultDistrictName: targetProj?.districtName || profile.districtName,
      });

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        projectId: row.projectId,
        action: 'ADD_PROJECT_LOCATION',
        resourceType: 'project_location',
        resourceId: row.projectId,
        village: row.village.trim(),
        summary: `Added village ${row.village.trim()} (${row.cluster} / ${row.block} / ${row.tehsil}) to ${targetProj?.name || row.projectId}`,
      });

      setLocations((prev) => [...createdList, ...prev]);
      setInlineNewVillageRows((prev) => prev.filter((r) => r.rowId !== row.rowId));
      setNotice({
        type: 'success',
        text: `Added village ${row.village.trim()} to ${targetProj?.name || 'project'}.`,
      });
      await refreshConfig();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to save new village.'),
      });
    } finally {
      setSavingInlineRowId(null);
    }
  };

  const handleSaveAllInlineVillages = async () => {
    if (!profile) return;
    const readyByProject = new Map<string, InlineNewVillageRow[]>();
    let errorMsg: string | null = null;

    inlineNewVillageRows.forEach((row, idx) => {
      const diag = getInlineRowDiagnostic(row, idx);
      if (diag.status === 'ready') {
        const list = readyByProject.get(row.projectId) || [];
        list.push(row);
        readyByProject.set(row.projectId, list);
      } else if (diag.status !== 'blank' && !errorMsg) {
        errorMsg = diag.message || 'Fix highlighted village rows before saving.';
      }
    });

    if (errorMsg) {
      setNotice({ type: 'error', text: errorMsg });
      return;
    }
    if (readyByProject.size === 0) {
      setNotice({
        type: 'error',
        text: 'Select at least one village before saving.',
      });
      return;
    }

    setSavingAllInlineRows(true);
    setNotice(null);
    try {
      const allCreated: ProjectLocation[] = [];
      const savedRowIds = new Set<string>();

      for (const [projId, rowsForProj] of readyByProject.entries()) {
        const targetProj = projectById.get(projId);
        const createdList = await addProjectLocationsBatch({
          projectId: projId,
          rows: rowsForProj.map((r) => ({
            tehsil: r.tehsil.trim(),
            block: r.block.trim(),
            cluster: r.cluster.trim(),
            gramPanchayat: r.gramPanchayat.trim(),
            village: r.village.trim(),
            stateName: targetProj?.stateName || profile.stateName,
            districtName: targetProj?.districtName || profile.districtName,
          })),
          createdByUid: profile.uid,
          createdByEmail: profile.email,
          defaultStateName: targetProj?.stateName || profile.stateName,
          defaultDistrictName: targetProj?.districtName || profile.districtName,
        });

        allCreated.push(...createdList);
        rowsForProj.forEach((r) => savedRowIds.add(r.rowId));

        void recordAuditLog({
          actorUid: profile.uid,
          actorEmail: profile.email,
          actorRole: profile.role,
          ownerAdminUid: tenantAdminUid,
          projectId: projId,
          action: 'ADD_PROJECT_LOCATION',
          resourceType: 'project_location',
          resourceId: projId,
          village: createdList.map((c) => c.village).join(', ').slice(0, 120),
          summary: `Added ${createdList.length} village(s) to ${targetProj?.name || projId}: ${createdList
            .map((c) => c.village)
            .slice(0, 6)
            .join(', ')}`,
        });
      }

      setLocations((prev) => [...allCreated, ...prev]);
      setInlineNewVillageRows((prev) => prev.filter((r) => !savedRowIds.has(r.rowId)));
      setNotice({
        type: 'success',
        text: `Saved ${allCreated.length} new village${allCreated.length === 1 ? '' : 's'} to Registered Geographic Hierarchy.`,
      });
      await refreshConfig();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to save villages.'),
      });
    } finally {
      setSavingAllInlineRows(false);
    }
  };

  const openEditLocation = (loc: ProjectLocation) => {
    setInlineEditRow({
      id: loc.id,
      projectId: loc.projectId,
      tehsil: loc.tehsil,
      block: loc.block,
      cluster: loc.cluster,
      gramPanchayat: loc.gramPanchayat || '',
      village: loc.village,
    });
  };

  const handleSaveInlineEdit = async () => {
    if (!inlineEditRow || !profile) return;
    const { id, projectId, tehsil, block, cluster, gramPanchayat, village } = inlineEditRow;
    if (!tehsil.trim() || !block.trim() || !cluster.trim() || !village.trim()) {
      setNotice({
        type: 'error',
        text: 'Tehsil, Block, Cluster, and Village are required.',
      });
      return;
    }
    const isDup = locations.some(
      (l) =>
        l.projectId === projectId &&
        l.id !== id &&
        normGeo(l.village) === normGeo(village)
    );
    if (isDup) {
      setNotice({
        type: 'error',
        text: `"${village.trim()}" is already assigned to this project.`,
      });
      return;
    }

    setSavingInlineRowId(id);
    setNotice(null);
    try {
      const updated = await updateProjectLocationRecord(projectId, id, {
        tehsil: tehsil.trim(),
        block: block.trim(),
        cluster: cluster.trim(),
        gramPanchayat: gramPanchayat.trim(),
        village: village.trim(),
      });
      if (updated) {
        setLocations((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
        setNotice({
          type: 'success',
          text: `Updated location ${updated.village} (${updated.cluster} / ${updated.block} / ${updated.tehsil}).`,
        });
      }
      setInlineEditRow(null);
      await refreshConfig();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatApiUserMessage(err, 'Failed to update location.'),
      });
    } finally {
      setSavingInlineRowId(null);
    }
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
          projectId: selectedProjectId,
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
        text: formatApiUserMessage(err, 'Failed to save location entries.'),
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
        projectId: selectedProjectId,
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
        text: formatApiUserMessage(err, 'Failed to assign team member.'),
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
        projectId: updated.projectId,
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
        text: formatApiUserMessage(err, 'Failed to update role.'),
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
        text: formatApiUserMessage(err, 'Failed to update team member permissions.'),
      });
    } finally {
      setSavingMemberVillages(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !profile) return;
    if (!isDeleteCaptchaSolved) {
      setDeleteCaptchaError(
        'Incorrect Math CAPTCHA answer. Please solve the equation correctly to confirm deletion.'
      );
      return;
    }
    setDeletingTarget(true);
    setDeleteCaptchaError(null);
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
          projectId: deleteTarget.id,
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
        text: formatApiUserMessage(err, 'Delete request failed.'),
      });
    } finally {
      setDeletingTarget(false);
      setDeleteTarget(null);
      setDeleteCaptchaInput('');
      setDeleteCaptchaError(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-[#B8CDFA] rounded-xl border border-[#98b3f2] p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-white/90 text-blue-700 flex items-center justify-center shrink-0 shadow-xs">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Organizations, Projects &amp; Geographic Hierarchy
            </h2>
            <p className="text-xs text-slate-700 mt-1">
              Manage <strong>Organizations</strong>, <strong>Projects</strong>, and{' '}
              <strong>Geographic Hierarchy (State, District, Tehsil, Block, Cluster, Gram Panchayat, Village)</strong> in tabular format.
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-800 mt-2 font-mono tabular-nums">
              <span>
                Organizations: <strong className="text-slate-950">{organizations.length}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>
                Projects: <strong className="text-blue-900">{visibleProjects.length}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>
                Geographic Entries: <strong className="text-emerald-900">{filteredGeographicLocations.length}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>
                Offices: <strong className="text-indigo-900">{scopedOfficeCount}</strong>
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 rounded-lg transition flex items-center gap-1.5 shadow-xs"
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
              className="px-3.5 py-2 text-xs font-semibold text-slate-900 bg-[#66CDAA] hover:bg-[#55b996] border border-[#4da687] rounded-lg transition flex items-center gap-1.5 shadow-sm"
            >
              <Building2 className="w-4 h-4" />
              New Organization
            </button>
          )}
          {canCreateOrDeleteProject && (
            <button
              type="button"
              onClick={openCreateProject}
              className="px-4 py-2 text-xs font-semibold text-slate-900 bg-[#66CDAA] hover:bg-[#55b996] border border-[#4da687] rounded-lg transition flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Project
            </button>
          )}
          {canManageOffices && (
            <button
              type="button"
              onClick={() => {
                setViewSection('offices');
                setOfficeCreateTrigger((c) => c + 1);
              }}
              className="px-3.5 py-2 text-xs font-semibold text-slate-900 bg-[#ACC9F8] hover:bg-[#95baf5] border border-[#7fa8ee] rounded-lg transition flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Office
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

      {/* Unified View Switch & Multi-Facet Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewSection('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                viewSection === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Tables
            </button>
            <button
              type="button"
              onClick={() => setViewSection('organizations')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                viewSection === 'organizations'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Organizations ({filteredOrganizations.length})
            </button>
            <button
              type="button"
              onClick={() => setViewSection('projects')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                viewSection === 'projects'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Projects ({filteredProjects.length})
            </button>
            <button
              type="button"
              onClick={() => setViewSection('offices')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                viewSection === 'offices'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Office Hierarchy ({scopedOfficeCount})
            </button>
            <button
              type="button"
              onClick={() => setViewSection('hierarchy')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap ${
                viewSection === 'hierarchy'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Geographic Hierarchy ({filteredGeographicLocations.length})
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                if (!isOrganizationLocked) {
                  handleSelectOrg('ALL');
                }
                setHierarchyProjectFilter('ALL');
                setSearchQuery('');
              }}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition whitespace-nowrap"
            >
              Reset Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
          <div className="lg:col-span-4">
            <select
              value={selectedOrgId}
              disabled={isOrganizationLocked}
              onChange={(e) => handleSelectOrg(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-600"
            >
              {!isOrganizationLocked && (
                <option value="ALL">All Organizations ({organizations.length})</option>
              )}
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  Org: {org.name} ({org.code})
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-4">
            <select
              value={hierarchyProjectFilter}
              onChange={(e) => {
                const nextId = e.target.value;
                setHierarchyProjectFilter(nextId);
                if (nextId !== 'ALL') {
                  setSelectedProjectId(nextId);
                }
              }}
              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All Projects ({visibleProjects.length})</option>
              {visibleProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  Project: {p.name} ({p.code})
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-4 flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <div className="relative flex-1 min-w-0">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search org, code, project, state, district, tehsil, village..."
                className="w-full pl-3 pr-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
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
                    if (orgDistrict) {
                      const nextLower = nextState.trim().toLowerCase();
                      const distLower = orgDistrict.trim().toLowerCase();
                      const stillValidInOrgDir = orderedOrgOfficeLocations.some(
                        (entry) =>
                          entry.stateName.trim().toLowerCase() === nextLower &&
                          entry.districtName.trim().toLowerCase() === distLower
                      );
                      const stillValidInCustom = dropdownOptions.some(
                        (opt) =>
                          (opt.fieldKey === 'hq_district_name' ||
                            opt.fieldKey === `hq_district_name::${nextLower}` ||
                            opt.fieldKey === 'org_office_district_name') &&
                          opt.value.trim().toLowerCase() === distLower
                      );
                      if (
                        nextLower &&
                        orderedOrgOfficeLocations.length > 0 &&
                        !stillValidInOrgDir &&
                        !stillValidInCustom
                      ) {
                        setOrgDistrict('');
                      }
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
                {orderedOrgOfficeLocations.length === 0 && (
                  <p className="text-[10px] text-indigo-700 mt-1">
                    Linked to Location Directory → Organizations & Office Locations tab.
                  </p>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Headquarters District
                  </label>
                  {(canManageDropdowns || canManageOrgs) && (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingHqDistrict((prev) => !prev);
                        setHqDistrictError(null);
                      }}
                      className="text-[10px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-0.5 shrink-0"
                      title="Add or manage custom Headquarters District options"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{addingHqDistrict ? 'Close' : 'Add Option'}</span>
                    </button>
                  )}
                </div>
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
                {addingHqDistrict && (canManageDropdowns || canManageOrgs) && (
                  <div className="mt-1.5 space-y-2 p-2.5 bg-indigo-50/80 border border-indigo-200 rounded-lg">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newHqDistrictInput}
                        onChange={(e) => {
                          setNewHqDistrictInput(e.target.value);
                          setHqDistrictError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddHqDistrictOption();
                          }
                        }}
                        placeholder={
                          orgState
                            ? `Add district under ${orgState}...`
                            : 'Enter Headquarters District...'
                        }
                        className="flex-1 min-w-0 px-2.5 py-1.5 border border-indigo-200 rounded-md text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <button
                        type="button"
                        disabled={savingHqDistrict}
                        onClick={() => void handleAddHqDistrictOption()}
                        className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-xs font-semibold transition disabled:opacity-50 shrink-0"
                      >
                        {savingHqDistrict ? 'Adding...' : 'Add'}
                      </button>
                    </div>
                    {hqDistrictError && (
                      <p className="text-[11px] font-medium text-rose-600">{hqDistrictError}</p>
                    )}
                    {customHqDistrictOptions.filter(
                      (opt) =>
                        opt.fieldKey === 'hq_district_name' ||
                        opt.fieldKey.startsWith('hq_district_name::')
                    ).length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1 border-t border-indigo-200/70">
                        {customHqDistrictOptions
                          .filter(
                            (opt) =>
                              opt.fieldKey === 'hq_district_name' ||
                              opt.fieldKey.startsWith('hq_district_name::')
                          )
                          .map((opt) => (
                            <span
                              key={opt.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-indigo-200 text-[11px] font-medium text-slate-700"
                            >
                              <span>{opt.value}</span>
                              <button
                                type="button"
                                onClick={() => void handleRemoveHqDistrictOption(opt.id, opt.value)}
                                className="text-slate-400 hover:text-rose-600"
                                title={`Remove ${opt.value}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                      </div>
                    )}
                  </div>
                )}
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
                {orderedLocationDirectory.length === 0 && (
                  <p className="text-[10px] text-blue-700 mt-1">
                    Linked strictly to Location Directory — Bulk Table Entry Form.
                  </p>
                )}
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

      {/* TABLE 1: ORGANIZATIONS */}
      {(viewSection === 'all' || viewSection === 'organizations') && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#98b3f2] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-700 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900">
                {isOrganizationLocked
                  ? 'Assigned Organization'
                  : 'Organizations Directory'}
              </h3>
              <span className="text-xs text-slate-700 font-mono tabular-nums">
                ({filteredOrganizations.length}
                {filteredOrganizations.length !== organizations.length
                  ? ` of ${organizations.length}`
                  : ''}
                )
              </span>
            </div>
          </div>

          {filteredOrganizations.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">
                {organizations.length === 0
                  ? 'No organizations registered yet'
                  : 'No organizations match the active filters'}
              </p>
              <p className="text-[11px] text-slate-400">
                {organizations.length === 0
                  ? 'Click "New Organization" above to register an organization.'
                  : 'Adjust or reset your search/filter criteria.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold w-10">#</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Code</th>
                    <th className="py-2.5 px-3 font-semibold">Organization &amp; Description</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">HQ Location</th>
                    <th className="py-2.5 px-3 font-semibold">Contact Details</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Projects</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Villages</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrganizations.map((org, idx) => {
                    const orgProjects = projects.filter((p) => p.organizationId === org.id);
                    const orgProjectIdSet = new Set(orgProjects.map((p) => p.id));
                    const orgVillageCount = locations.filter((l) =>
                      orgProjectIdSet.has(l.projectId)
                    ).length;
                    const isOrgSelected = selectedOrgId === org.id;
                    const hqLocation = [org.districtName, org.stateName]
                      .filter(Boolean)
                      .join(', ');
                    return (
                      <tr
                        key={org.id}
                        className={`transition-colors ${
                          isOrgSelected ? 'bg-indigo-50/60' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-3 text-slate-400 font-mono tabular-nums align-top">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-slate-700 whitespace-nowrap align-top">
                          {org.code}
                        </td>
                        <td className="py-3 px-3 align-top max-w-xs">
                          <div className="font-semibold text-slate-900">{org.name}</div>
                          {org.description && (
                            <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                              {org.description}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap align-top">
                          {hqLocation || '—'}
                        </td>
                        <td className="py-3 px-3 align-top">
                          {org.contactPerson || org.contactEmail || org.contactPhone ? (
                            <div className="space-y-0.5">
                              {org.contactPerson && (
                                <div className="font-medium text-slate-800">
                                  {org.contactPerson}
                                </div>
                              )}
                              {(org.contactEmail || org.contactPhone) && (
                                <div className="text-[11px] text-slate-500 font-mono">
                                  {[org.contactEmail, org.contactPhone]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 align-top">
                          {orgProjects.length}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 align-top">
                          {orgVillageCount}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap align-top">
                          <span
                            className={`text-xs font-semibold ${
                              org.status === 'Active' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {org.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap align-top">
                          <div className="inline-flex items-center justify-end gap-1">
                            {!isOrganizationLocked && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleSelectOrg(isOrgSelected ? 'ALL' : org.id)
                                }
                                className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
                                  isOrgSelected
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                                title={
                                  isOrgSelected
                                    ? 'Clear organization filter'
                                    : 'Filter projects and locations by this organization'
                                }
                              >
                                {isOrgSelected ? 'Filtered' : 'Filter'}
                              </button>
                            )}
                            {canManageOrgs && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditOrg(org)}
                                  className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                                  title="Edit organization"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: 'organization',
                                      id: org.id,
                                      label: org.name,
                                    })
                                  }
                                  className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded inline-flex items-center gap-0.5 transition"
                                  title="Delete organization (Arithmetic CAPTCHA Protected)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <CaptchaLockIndicator size="xs" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TABLE 2: PROJECTS */}
      {(viewSection === 'all' || viewSection === 'projects') && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#98b3f2] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <FolderKanban className="w-4 h-4 text-blue-700 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900">
                {selectedOrganization
                  ? `${selectedOrganization.name} — Projects`
                  : 'Projects Directory'}
              </h3>
              <span className="text-xs text-slate-700 font-mono tabular-nums">
                ({filteredProjects.length}
                {filteredProjects.length !== visibleProjects.length
                  ? ` of ${visibleProjects.length}`
                  : ''}
                )
              </span>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FolderKanban className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">
                {visibleProjects.length === 0
                  ? 'No projects created yet'
                  : 'No projects match the active filters'}
              </p>
              <p className="text-[11px] text-slate-400">
                {visibleProjects.length === 0
                  ? 'Click "New Project" above to create a project with State, District, Tehsil, Block, and Cluster details.'
                  : 'Adjust or reset your search/filter criteria.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold w-10">#</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Code</th>
                    <th className="py-2.5 px-3 font-semibold">Project Name &amp; Scope</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Organization</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">State &amp; District</th>
                    <th className="py-2.5 px-3 font-semibold">Primary Tehsil / Block / Cluster</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Villages</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProjects.map((p, idx) => {
                    const locCount = locations.filter((l) => l.projectId === p.id).length;
                    const isProjectFiltered = hierarchyProjectFilter === p.id;
                    const orgName =
                      p.organizationName ||
                      (p.organizationId ? orgById.get(p.organizationId)?.name : '') ||
                      '—';
                    const primaryGeo = [p.tehsil, p.blockName, p.clusterName]
                      .filter(Boolean)
                      .join(' / ');
                    return (
                      <tr
                        key={p.id}
                        className={`transition-colors ${
                          isProjectFiltered ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-3 text-slate-400 font-mono tabular-nums align-top">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-slate-700 whitespace-nowrap align-top">
                          {p.code}
                        </td>
                        <td className="py-3 px-3 align-top max-w-xs">
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          {p.description && (
                            <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                              {p.description}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap align-top">
                          {orgName}
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap align-top">
                          {[p.stateName, p.districtName].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="py-3 px-3 text-slate-600 align-top">
                          {primaryGeo || '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-blue-700 align-top">
                          {locCount}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap align-top">
                          <span
                            className={`text-xs font-semibold ${
                              p.status === 'Active'
                                ? 'text-emerald-700'
                                : p.status === 'Completed'
                                  ? 'text-blue-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {p.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap align-top">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const next = isProjectFiltered ? 'ALL' : p.id;
                                setHierarchyProjectFilter(next);
                                setSelectedProjectId(p.id);
                              }}
                              className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
                                isProjectFiltered
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                              title={
                                isProjectFiltered
                                  ? 'Show all projects in Geographic Hierarchy'
                                  : 'Filter Geographic Hierarchy to this project'
                              }
                            >
                              {isProjectFiltered ? 'Filtered' : 'Filter Geo'}
                            </button>
                            {canManageProjectDetailsAndLocations && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedProjectId(p.id);
                                  setHierarchyProjectFilter(p.id);
                                  if (viewSection === 'projects') {
                                    setViewSection('all');
                                  }
                                  handleInsertNewVillageRow(p.id);
                                }}
                                className="px-2 py-1 rounded text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition inline-flex items-center gap-1"
                                title="Insert new village row for this project in Registered Geographic Hierarchy"
                              >
                                <MapPin className="w-3 h-3" />
                                + Villages
                              </button>
                            )}
                            {canManageProjectDetailsAndLocations && (
                              <button
                                type="button"
                                onClick={() => openEditProject(p)}
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                                title="Update project details"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canCreateOrDeleteProject && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDeleteTarget({
                                    type: 'project',
                                    id: p.id,
                                    label: p.name,
                                  })
                                }
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded inline-flex items-center gap-0.5 transition"
                                title="Delete project (Arithmetic CAPTCHA Protected)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <CaptchaLockIndicator size="xs" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TABLE 2B: OFFICE HIERARCHY (State / District / Tehsil / Block / Project Offices) */}
      {(viewSection === 'all' || viewSection === 'offices') && (
        <OfficeHierarchySection
          organizations={organizations}
          projects={projects}
          selectedOrgId={selectedOrgId}
          selectedProjectFilter={hierarchyProjectFilter}
          searchQuery={searchQuery}
          singleLockedOrgId={singleLockedOrgId}
          isOrganizationLocked={isOrganizationLocked}
          canManageOffices={canManageOffices}
          externalCreateTrigger={officeCreateTrigger}
          onNotice={setNotice}
        />
      )}

      {/* TABLE 3: GEOGRAPHIC HIERARCHY */}
      {(viewSection === 'all' || viewSection === 'hierarchy') && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 bg-[#B8CDFA] border-b border-[#98b3f2] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-700 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900">
                Registered Geographic Hierarchy
              </h3>
              <span className="text-xs text-slate-700 font-mono tabular-nums">
                ({filteredGeographicLocations.length} entries)
              </span>
            </div>
          </div>

          {visibleProjects.length === 0 && filteredGeographicLocations.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <MapPin className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">
                No geographic hierarchy entries found
              </p>
              <p className="text-[11px] text-slate-400">
                Create a project first, then add new villages directly inside this table.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold w-10">#</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Organization</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Project</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">State</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">District</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Tehsil</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Block</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Cluster</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Gram Panchayat</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Village</th>
                    {canManageProjectDetailsAndLocations && (
                      <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredGeographicLocations.length === 0 && inlineNewVillageRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={canManageProjectDetailsAndLocations ? 11 : 10}
                        className="py-8 px-4 text-center text-xs text-slate-400"
                      >
                        No villages added yet. Click &quot;+ Add New Village&quot; below to insert a new row.
                      </td>
                    </tr>
                  )}

                  {filteredGeographicLocations.map((loc, idx) => {
                    const proj = projectById.get(loc.projectId);
                    const orgName =
                      proj?.organizationName ||
                      (proj?.organizationId ? orgById.get(proj.organizationId)?.name : '') ||
                      '—';
                    const isEditingThis = inlineEditRow?.id === loc.id;

                    if (isEditingThis && inlineEditRow) {
                      const editDir = getGeoDirectoryForProject(proj);
                      const editTehsilOpts = uniqueSortedStrings(
                        editDir.map((e) => e.tehsilName),
                        inlineEditRow.tehsil
                      );
                      const editBlockOpts = uniqueSortedStrings(
                        editDir
                          .filter(
                            (e) =>
                              !inlineEditRow.tehsil ||
                              normGeo(e.tehsilName) === normGeo(inlineEditRow.tehsil)
                          )
                          .map((e) => e.blockName),
                        inlineEditRow.block
                      );
                      const editClusterOpts = uniqueSortedStrings(
                        editDir
                          .filter(
                            (e) =>
                              (!inlineEditRow.tehsil ||
                                normGeo(e.tehsilName) === normGeo(inlineEditRow.tehsil)) &&
                              (!inlineEditRow.block ||
                                normGeo(e.blockName) === normGeo(inlineEditRow.block))
                          )
                          .map((e) => e.clusterName),
                        inlineEditRow.cluster
                      );
                      const editGpOpts = uniqueSortedStrings(
                        editDir
                          .filter(
                            (e) =>
                              (!inlineEditRow.tehsil ||
                                normGeo(e.tehsilName) === normGeo(inlineEditRow.tehsil)) &&
                              (!inlineEditRow.block ||
                                normGeo(e.blockName) === normGeo(inlineEditRow.block)) &&
                              (!inlineEditRow.cluster ||
                                normGeo(e.clusterName) === normGeo(inlineEditRow.cluster))
                          )
                          .map((e) => e.gramPanchayat),
                        inlineEditRow.gramPanchayat
                      );
                      const editVillageOpts = uniqueSortedStrings(
                        editDir
                          .filter(
                            (e) =>
                              (!inlineEditRow.tehsil ||
                                normGeo(e.tehsilName) === normGeo(inlineEditRow.tehsil)) &&
                              (!inlineEditRow.block ||
                                normGeo(e.blockName) === normGeo(inlineEditRow.block)) &&
                              (!inlineEditRow.cluster ||
                                normGeo(e.clusterName) === normGeo(inlineEditRow.cluster)) &&
                              (!inlineEditRow.gramPanchayat ||
                                normGeo(e.gramPanchayat) === normGeo(inlineEditRow.gramPanchayat))
                          )
                          .map((e) => e.villageName),
                        inlineEditRow.village
                      );

                      return (
                        <tr key={loc.id} className="bg-blue-50/60">
                          <td className="py-2 px-3 text-slate-400 font-mono tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                            {orgName}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-900">
                              {proj?.name || '—'}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                            {proj?.stateName || '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                            {proj?.districtName || '—'}
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={inlineEditRow.tehsil}
                              onChange={(e) =>
                                setInlineEditRow((prev) =>
                                  prev
                                    ? applyCascadeGeoField(proj, prev, 'tehsil', e.target.value)
                                    : null
                                )
                              }
                              className="w-full min-w-[110px] px-2 py-1 border border-blue-300 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="">-- Tehsil --</option>
                              {editTehsilOpts.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={inlineEditRow.block}
                              onChange={(e) =>
                                setInlineEditRow((prev) =>
                                  prev
                                    ? applyCascadeGeoField(proj, prev, 'block', e.target.value)
                                    : null
                                )
                              }
                              className="w-full min-w-[110px] px-2 py-1 border border-blue-300 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="">-- Block --</option>
                              {editBlockOpts.map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={inlineEditRow.cluster}
                              onChange={(e) =>
                                setInlineEditRow((prev) =>
                                  prev
                                    ? applyCascadeGeoField(proj, prev, 'cluster', e.target.value)
                                    : null
                                )
                              }
                              className="w-full min-w-[110px] px-2 py-1 border border-blue-300 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="">-- Cluster --</option>
                              {editClusterOpts.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={inlineEditRow.gramPanchayat}
                              onChange={(e) =>
                                setInlineEditRow((prev) =>
                                  prev
                                    ? applyCascadeGeoField(
                                        proj,
                                        prev,
                                        'gramPanchayat',
                                        e.target.value
                                      )
                                    : null
                                )
                              }
                              className="w-full min-w-[120px] px-2 py-1 border border-blue-300 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="">-- GP --</option>
                              {editGpOpts.map((gp) => (
                                <option key={gp} value={gp}>
                                  {gp}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2">
                            <select
                              value={inlineEditRow.village}
                              onChange={(e) =>
                                setInlineEditRow((prev) =>
                                  prev
                                    ? applyCascadeGeoField(proj, prev, 'village', e.target.value)
                                    : null
                                )
                              }
                              className="w-full min-w-[120px] px-2 py-1 border border-blue-300 rounded text-xs bg-white font-semibold text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <option value="">-- Village --</option>
                              {editVillageOpts.map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={savingInlineRowId === loc.id}
                                onClick={() => void handleSaveInlineEdit()}
                                className="px-2 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" />
                                {savingInlineRowId === loc.id ? 'Saving' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setInlineEditRow(null)}
                                className="px-2 py-1 bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded text-[11px] font-semibold"
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr key={loc.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-3 text-slate-400 font-mono tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {orgName}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">
                            {proj?.name || '—'}
                          </div>
                          {proj?.code && (
                            <div className="text-[10px] font-mono text-slate-400">
                              {proj.code}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {proj?.stateName || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {proj?.districtName || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                          {loc.tehsil || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {loc.block || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                          {loc.cluster || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {loc.gramPanchayat || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-blue-700 whitespace-nowrap">
                          {loc.village}
                        </td>
                        {canManageProjectDetailsAndLocations && (
                          <td className="py-2.5 px-3 text-right space-x-1 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditLocation(loc)}
                              className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition"
                              title="Edit geographic entry"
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
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded inline-flex items-center gap-0.5 transition"
                              title="Remove geographic entry (Arithmetic CAPTCHA Protected)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <CaptchaLockIndicator size="xs" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}

                  {/* INLINE INSERTED NEW VILLAGE ROWS AT BOTTOM OF TABLE */}
                  {canManageProjectDetailsAndLocations &&
                    inlineNewVillageRows.map((row, rowIdx) => {
                      const rowProj = projectById.get(row.projectId);
                      const rowOrgName =
                        rowProj?.organizationName ||
                        (rowProj?.organizationId
                          ? orgById.get(rowProj.organizationId)?.name
                          : '') ||
                        '—';
                      const rowDir = getGeoDirectoryForProject(rowProj);
                      const tehsilOpts = uniqueSortedStrings(
                        rowDir.map((e) => e.tehsilName),
                        row.tehsil
                      );
                      const blockOpts = uniqueSortedStrings(
                        rowDir
                          .filter(
                            (e) =>
                              !row.tehsil || normGeo(e.tehsilName) === normGeo(row.tehsil)
                          )
                          .map((e) => e.blockName),
                        row.block
                      );
                      const clusterOpts = uniqueSortedStrings(
                        rowDir
                          .filter(
                            (e) =>
                              (!row.tehsil ||
                                normGeo(e.tehsilName) === normGeo(row.tehsil)) &&
                              (!row.block || normGeo(e.blockName) === normGeo(row.block))
                          )
                          .map((e) => e.clusterName),
                        row.cluster
                      );
                      const gpOpts = uniqueSortedStrings(
                        rowDir
                          .filter(
                            (e) =>
                              (!row.tehsil ||
                                normGeo(e.tehsilName) === normGeo(row.tehsil)) &&
                              (!row.block || normGeo(e.blockName) === normGeo(row.block)) &&
                              (!row.cluster ||
                                normGeo(e.clusterName) === normGeo(row.cluster))
                          )
                          .map((e) => e.gramPanchayat),
                        row.gramPanchayat
                      );
                      const villageOpts = uniqueSortedStrings(
                        rowDir
                          .filter(
                            (e) =>
                              (!row.tehsil ||
                                normGeo(e.tehsilName) === normGeo(row.tehsil)) &&
                              (!row.block || normGeo(e.blockName) === normGeo(row.block)) &&
                              (!row.cluster ||
                                normGeo(e.clusterName) === normGeo(row.cluster)) &&
                              (!row.gramPanchayat ||
                                normGeo(e.gramPanchayat) === normGeo(row.gramPanchayat))
                          )
                          .map((e) => e.villageName),
                        row.village
                      );
                      const existingProjectVillageSet = new Set(
                        locations
                          .filter((l) => l.projectId === row.projectId)
                          .map((l) => normGeo(l.village))
                      );
                      const diag = getInlineRowDiagnostic(row, rowIdx);
                      const isRowError =
                        diag.status === 'duplicate_project' ||
                        diag.status === 'duplicate_draft' ||
                        diag.status === 'incomplete';

                      return (
                        <tr
                          key={row.rowId}
                          className={
                            isRowError ? 'bg-rose-50/60' : 'bg-emerald-50/40'
                          }
                        >
                          <td className="py-2 px-3 font-mono text-[11px] font-semibold text-emerald-700 align-top">
                            +
                          </td>
                          <td className="py-2 px-3 text-slate-700 whitespace-nowrap align-top">
                            {rowOrgName}
                          </td>
                          <td className="py-2 px-2 align-top">
                            <select
                              value={row.projectId}
                              onChange={(e) =>
                                updateInlineNewVillageRow(
                                  row.rowId,
                                  'projectId',
                                  e.target.value
                                )
                              }
                              className="w-full min-w-[140px] px-2 py-1 border border-slate-300 rounded text-xs bg-white font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            >
                              <option value="">-- Project --</option>
                              {visibleProjects.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.code})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-3 text-slate-700 whitespace-nowrap align-top">
                            {rowProj?.stateName || '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-700 whitespace-nowrap align-top">
                            {rowProj?.districtName || '—'}
                          </td>
                          <td className="py-2 px-2 align-top">
                            <select
                              value={row.tehsil}
                              disabled={!row.projectId || locationDirectory.length === 0}
                              onChange={(e) =>
                                updateInlineNewVillageRow(row.rowId, 'tehsil', e.target.value)
                              }
                              className="w-full min-w-[110px] px-2 py-1 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                            >
                              <option value="">-- Tehsil --</option>
                              {tehsilOpts.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2 align-top">
                            <select
                              value={row.block}
                              disabled={!row.projectId || locationDirectory.length === 0}
                              onChange={(e) =>
                                updateInlineNewVillageRow(row.rowId, 'block', e.target.value)
                              }
                              className="w-full min-w-[110px] px-2 py-1 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                            >
                              <option value="">-- Block --</option>
                              {blockOpts.map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2 align-top">
                            <select
                              value={row.cluster}
                              disabled={!row.projectId || locationDirectory.length === 0}
                              onChange={(e) =>
                                updateInlineNewVillageRow(row.rowId, 'cluster', e.target.value)
                              }
                              className="w-full min-w-[110px] px-2 py-1 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                            >
                              <option value="">-- Cluster --</option>
                              {clusterOpts.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2 align-top">
                            <select
                              value={row.gramPanchayat}
                              disabled={!row.projectId || locationDirectory.length === 0}
                              onChange={(e) =>
                                updateInlineNewVillageRow(
                                  row.rowId,
                                  'gramPanchayat',
                                  e.target.value
                                )
                              }
                              className="w-full min-w-[120px] px-2 py-1 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
                            >
                              <option value="">-- GP --</option>
                              {gpOpts.map((gp) => (
                                <option key={gp} value={gp}>
                                  {gp}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 px-2 align-top">
                            <select
                              value={row.village}
                              disabled={!row.projectId || locationDirectory.length === 0}
                              onChange={(e) =>
                                updateInlineNewVillageRow(row.rowId, 'village', e.target.value)
                              }
                              className={`w-full min-w-[130px] px-2 py-1 border rounded text-xs bg-white font-semibold focus:outline-none focus:ring-2 disabled:bg-slate-100 ${
                                isRowError
                                  ? 'border-rose-400 text-rose-700 focus:ring-rose-500'
                                  : 'border-slate-300 text-blue-700 focus:ring-emerald-500'
                              }`}
                            >
                              <option value="">
                                {locationDirectory.length === 0
                                  ? 'No Directory Villages'
                                  : '-- Select Village --'}
                              </option>
                              {villageOpts.map((v) => {
                                const alreadyAdded = existingProjectVillageSet.has(normGeo(v));
                                return (
                                  <option key={v} value={v} disabled={alreadyAdded}>
                                    {v}
                                    {alreadyAdded ? ' (Already added)' : ''}
                                  </option>
                                );
                              })}
                            </select>
                            {isRowError && diag.message && (
                              <div className="text-[10px] font-semibold text-rose-600 mt-0.5">
                                {diag.message}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap align-top">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                disabled={
                                  diag.status !== 'ready' ||
                                  savingInlineRowId === row.rowId ||
                                  savingAllInlineRows
                                }
                                onClick={() =>
                                  void handleSaveSingleInlineVillage(row, rowIdx)
                                }
                                className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded text-[11px] font-semibold inline-flex items-center gap-1"
                                title="Save this village row"
                              >
                                <Check className="w-3 h-3" />
                                {savingInlineRowId === row.rowId ? 'Saving' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => removeInlineNewVillageRow(row.rowId)}
                                className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                title="Remove inserted row"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>

                {/* BOTTOM INSERT ROW FOOTER */}
                {canManageProjectDetailsAndLocations && visibleProjects.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50/90 border-t border-slate-200">
                      <td colSpan={11} className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleInsertNewVillageRow()}
                            className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-white hover:bg-emerald-50 border border-emerald-300 rounded-lg transition inline-flex items-center gap-1.5 whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add New Village
                          </button>

                          {inlineNewVillageRows.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setInlineNewVillageRows([])}
                                className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition whitespace-nowrap"
                              >
                                Clear New Rows
                              </button>
                              <button
                                type="button"
                                disabled={
                                  savingAllInlineRows ||
                                  inlineNewVillageRows.every(
                                    (r, idx) => getInlineRowDiagnostic(r, idx).status !== 'ready'
                                  )
                                }
                                onClick={() => void handleSaveAllInlineVillages()}
                                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-lg transition inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5" />
                                {savingAllInlineRows
                                  ? 'Saving...'
                                  : `Save All (${
                                      inlineNewVillageRows.filter(
                                        (r, idx) =>
                                          getInlineRowDiagnostic(r, idx).status === 'ready'
                                      ).length
                                    })`}
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>
      )}

      {/* Delete Confirmation Modal with Math CAPTCHA */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleConfirmDelete();
            }}
            className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  Confirm{' '}
                  {deleteTarget.type === 'organization'
                    ? 'Organization'
                    : deleteTarget.type === 'project'
                      ? 'Project'
                      : 'Geographic Hierarchy'}{' '}
                  Deletion
                </h4>
                <p className="text-xs text-slate-600 mt-1">
                  Are you sure you want to permanently remove{' '}
                  <strong className="text-slate-900">{deleteTarget.label}</strong>? This action
                  cannot be undone.
                </p>
              </div>
              <button
                type="button"
                disabled={deletingTarget}
                onClick={() => setDeleteTarget(null)}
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
                  htmlFor="delete-math-captcha-input"
                  className="text-xs font-semibold text-slate-700"
                >
                  Solve Math CAPTCHA to unlock Delete
                </label>
                <button
                  type="button"
                  disabled={deletingTarget}
                  onClick={() => {
                    setDeleteCaptcha(generateDeleteMathCaptcha());
                    setDeleteCaptchaInput('');
                    setDeleteCaptchaError(null);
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
                  {deleteCaptcha.expression} = ?
                </div>
                <input
                  id="delete-math-captcha-input"
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  autoComplete="off"
                  disabled={deletingTarget}
                  value={deleteCaptchaInput}
                  onChange={(e) => {
                    setDeleteCaptchaInput(e.target.value);
                    if (deleteCaptchaError) setDeleteCaptchaError(null);
                  }}
                  placeholder="Enter answer"
                  className={`flex-1 px-3 py-2 border rounded-lg text-sm font-mono tabular-nums bg-white focus:outline-none focus:ring-2 ${
                    deleteCaptchaInput.trim() === ''
                      ? 'border-slate-300 focus:ring-blue-500'
                      : isDeleteCaptchaSolved
                        ? 'border-emerald-400 text-emerald-800 focus:ring-emerald-500'
                        : 'border-rose-300 text-rose-800 focus:ring-rose-500'
                  }`}
                />
              </div>

              {deleteCaptchaInput.trim() !== '' && isDeleteCaptchaSolved && (
                <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  CAPTCHA verified — you can proceed with deletion.
                </p>
              )}
              {deleteCaptchaError && (
                <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {deleteCaptchaError}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingTarget}
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!isDeleteCaptchaSolved || deletingTarget}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingTarget ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
