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
} from 'lucide-react';
import {
  ROLE_HIERARCHY,
  SECURITY_ROLES,
  canManageTargetRole,
  getAssignableRoles,
  getRoleMetadata,
  type AccessMode,
  type SecurityRole,
} from '../lib/roles';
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
import { formatFirestoreUserMessage } from '../services/firestoreService';
import {
  TeamPermissionBadges,
  TeamPermissionsFields,
} from './TeamPermissionsFields';

export default function SecurityAccessPanel() {
  const { profile, permissions, refreshProfile } = useAuth();
  const {
    organizations,
    projects,
    scopedProjects,
    projectLocations,
    scopedProjectLocations,
    allVillages,
  } = usePortalConfig();

  const canManageUsers = Boolean(permissions?.canManageUsers);
  const canManageFieldWorkers = Boolean(permissions?.canManageFieldWorkers);
  const isPmScopedMode = profile?.role === 'project_manager';
  const isStateInchargeMode = profile?.role === 'state_incharge';
  const isActorOrgLocked = Boolean(
    profile && profile.role !== 'admin' && profile.organizationId
  );
  const assignableRoles = useMemo<SecurityRole[]>(
    () => (profile ? getAssignableRoles(profile.role) : []),
    [profile]
  );
  const canAssignMembers = (canManageUsers || canManageFieldWorkers) && assignableRoles.length > 0;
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
  const [subTab, setSubTab] = useState<'team' | 'matrix' | 'audit'>('team');

  // Invite / Pre-assign Role Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<SecurityRole>('field_worker');
  const [inviteAccessMode, setInviteAccessMode] = useState<AccessMode>('edit');
  const [inviteAssignedForms, setInviteAssignedForms] = useState<string[]>([]);
  const [inviteAssignedThemes, setInviteAssignedThemes] = useState<string[]>([]);
  const [inviteOrgId, setInviteOrgId] = useState<string>(
    isActorOrgLocked ? profile?.organizationId || '' : ''
  );
  const [inviteProjectIds, setInviteProjectIds] = useState<string[]>([]);
  const [inviteState, setInviteState] = useState('');
  const [inviteDistrict, setInviteDistrict] = useState('');
  const [inviteVillages, setInviteVillages] = useState<string[]>([]);
  const [inviteCustomVillage, setInviteCustomVillage] = useState('');
  const [savingInvite, setSavingInvite] = useState(false);

  // Editing existing user's role, permissions, project, village & organization scope
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<SecurityRole>('field_worker');
  const [editAccessMode, setEditAccessMode] = useState<AccessMode>('edit');
  const [editAssignedForms, setEditAssignedForms] = useState<string[]>([]);
  const [editAssignedThemes, setEditAssignedThemes] = useState<string[]>([]);
  const [editOrgId, setEditOrgId] = useState<string>('');
  const [editProjectIds, setEditProjectIds] = useState<string[]>([]);
  const [editState, setEditState] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editVillages, setEditVillages] = useState<string[]>([]);
  const [editCustomVillage, setEditCustomVillage] = useState('');
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  useEffect(() => {
    if (isPmScopedMode) {
      setInviteRole('field_worker');
    } else if (assignableRoles.length > 0 && !assignableRoles.includes(inviteRole)) {
      setInviteRole(assignableRoles[assignableRoles.length - 1]);
    }
    if (isActorOrgLocked) {
      setInviteOrgId(profile?.organizationId || '');
    }
  }, [isPmScopedMode, isActorOrgLocked, profile?.organizationId, assignableRoles, inviteRole]);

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

  // Available projects for Invite & Edit forms (filtered by selected Org, or PM's assigned projects)
  const inviteAvailableProjects = useMemo(() => {
    if (isPmScopedMode) return scopedProjects;
    if (!inviteOrgId) return projects;
    return projects.filter((p) => p.organizationId === inviteOrgId);
  }, [isPmScopedMode, scopedProjects, projects, inviteOrgId]);

  const editAvailableProjects = useMemo(() => {
    if (isPmScopedMode) return scopedProjects;
    if (!editOrgId) return projects;
    return projects.filter((p) => p.organizationId === editOrgId);
  }, [isPmScopedMode, scopedProjects, projects, editOrgId]);

  // Dynamic Village list from selected projects' locations + portal villages
  const buildVillageOptions = useCallback(
    (selectedProjIds: string[]) => {
      const sourceLocs = isPmScopedMode ? scopedProjectLocations : projectLocations;
      const filteredLocs =
        selectedProjIds.length > 0
          ? sourceLocs.filter((l) => selectedProjIds.includes(l.projectId))
          : sourceLocs;
      const seen = new Set<string>();
      const out: string[] = [];
      for (const v of [
        ...filteredLocs.map((l) => l.village),
        ...(selectedProjIds.length === 0 ? allVillages : []),
        ...VILLAGES,
      ]) {
        const trimmed = v.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(trimmed);
        }
      }
      return out;
    },
    [isPmScopedMode, scopedProjectLocations, projectLocations, allVillages]
  );

  const inviteVillageOptions = useMemo(
    () => buildVillageOptions(inviteProjectIds),
    [buildVillageOptions, inviteProjectIds]
  );
  const editVillageOptions = useMemo(
    () => buildVillageOptions(editProjectIds),
    [buildVillageOptions, editProjectIds]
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

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !profile) return;
    setSavingInvite(true);
    setStatusMessage(null);

    try {
      const normalizedEmail = inviteEmail.trim().toLowerCase();
      const effectiveRole: SecurityRole = isPmScopedMode ? 'field_worker' : inviteRole;
      if (!canManageTargetRole(profile.role, effectiveRole)) {
        setStatusMessage({
          type: 'error',
          text: `Your role cannot assign ${getRoleMetadata(effectiveRole).label} access.`,
        });
        setSavingInvite(false);
        return;
      }
      const effectiveOrgId = isActorOrgLocked
        ? profile.organizationId || ''
        : effectiveRole === 'admin'
          ? ''
          : inviteOrgId;
      const selectedInviteOrg = effectiveOrgId
        ? organizations.find((o) => o.id === effectiveOrgId) || null
        : null;
      const effectiveProjectIds =
        effectiveRole === 'admin' || effectiveRole === 'state_incharge'
          ? []
          : isPmScopedMode && inviteProjectIds.length === 0
            ? scopedProjects.map((p) => p.id)
            : inviteProjectIds;

      const result = await inviteOrUpdateUserRole({
        email: normalizedEmail,
        displayName: inviteName.trim(),
        role: effectiveRole,
        accessMode: effectiveRole === 'admin' ? 'edit' : inviteAccessMode,
        assignedForms: effectiveRole === 'admin' ? [] : inviteAssignedForms,
        assignedThemes: effectiveRole === 'admin' ? [] : inviteAssignedThemes,
        organizationId: selectedInviteOrg
          ? selectedInviteOrg.id
          : isActorOrgLocked
            ? profile.organizationId || null
            : null,
        organizationName: selectedInviteOrg
          ? selectedInviteOrg.name
          : isActorOrgLocked
            ? profile.organizationName || null
            : null,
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

      const accessSummary =
        effectiveRole === 'admin'
          ? 'Full Access'
          : `${inviteAccessMode === 'view_only' ? 'View Only' : 'Data Edit'}${
              inviteAssignedForms.length > 0 ? ` · ${inviteAssignedForms.length} Form(s)` : ''
            }${
              inviteAssignedThemes.length > 0 ? ` · ${inviteAssignedThemes.length} Theme(s)` : ''
            }`;

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        ownerAdminUid: tenantAdminUid,
        action: 'INVITE_USER',
        resourceType: 'user_security',
        resourceId: normalizedEmail,
        summary: `Assigned ${getRoleMetadata(effectiveRole).label} (${accessSummary}) to ${normalizedEmail}${
          selectedInviteOrg ? ` (${selectedInviteOrg.name})` : ''
        }${
          effectiveProjectIds.length > 0 ? ` · ${effectiveProjectIds.length} Project(s)` : ''
        }`,
      });

      setStatusMessage({
        type: 'success',
        text:
          result.kind === 'user_updated'
            ? `Updated team access for ${normalizedEmail} (${accessSummary}).`
            : `Created Team Member ${normalizedEmail} as ${getRoleMetadata(effectiveRole).label} (${accessSummary}).`,
      });
      setInviteEmail('');
      setInviteName('');
      setInviteRole('field_worker');
      setInviteAccessMode('edit');
      setInviteAssignedForms([]);
      setInviteAssignedThemes([]);
      if (!isActorOrgLocked) setInviteOrgId('');
      setInviteProjectIds([]);
      setInviteState('');
      setInviteDistrict('');
      setInviteVillages([]);
      setInviteCustomVillage('');
      await fetchSecurityData();
      await refreshProfile();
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
    setEditOrgId(u.organizationId || '');
    setEditProjectIds(u.assignedProjectIds || []);
    setEditState(u.stateName || '');
    setEditDistrict(u.districtName || '');
    setEditVillages(u.assignedVillages || []);
    setEditCustomVillage('');
  };

  const handleSaveUserEdit = async (targetUser: UserProfile) => {
    if (!profile) return;
    setSavingUserId(targetUser.id);
    setStatusMessage(null);
    try {
      const effectiveRole: SecurityRole = isPmScopedMode ? targetUser.role : editRole;
      if (!canManageTargetRole(profile.role, effectiveRole)) {
        setStatusMessage({
          type: 'error',
          text: `Your role cannot assign ${getRoleMetadata(effectiveRole).label} access.`,
        });
        setSavingUserId(null);
        return;
      }
      const effectiveOrgId = isActorOrgLocked
        ? profile.organizationId || targetUser.organizationId || ''
        : effectiveRole === 'admin'
          ? ''
          : editOrgId;
      const selectedEditOrg = effectiveOrgId
        ? organizations.find((o) => o.id === effectiveOrgId) || null
        : null;
      const effectiveProjectIds =
        effectiveRole === 'admin' || effectiveRole === 'state_incharge' ? [] : editProjectIds;

      const updated = await updateUserSecurityProfile(targetUser.id, {
        ...(isPmScopedMode ? {} : { role: effectiveRole }),
        accessMode: effectiveRole === 'admin' ? 'edit' : editAccessMode,
        assignedForms: effectiveRole === 'admin' ? [] : editAssignedForms,
        assignedThemes: effectiveRole === 'admin' ? [] : editAssignedThemes,
        organizationId: selectedEditOrg
          ? selectedEditOrg.id
          : isActorOrgLocked
            ? profile.organizationId || null
            : null,
        organizationName: selectedEditOrg
          ? selectedEditOrg.name
          : isActorOrgLocked
            ? profile.organizationName || null
            : null,
        assignedProjectIds: effectiveProjectIds,
        stateName: editState,
        districtName: editDistrict,
        assignedVillages:
          effectiveRole === 'admin' || effectiveRole === 'state_incharge' ? [] : editVillages,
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
        summary: `Updated ${updated.email} → ${getRoleMetadata(updated.role).label} · ${
          updated.accessMode === 'view_only' ? 'View Only' : 'Data Edit'
        } (${updated.isActive ? 'Active' : 'Suspended'})`,
      });

      setEditingUserId(null);
      setStatusMessage({
        type: 'success',
        text: `Updated ${targetUser.email} (${getRoleMetadata(effectiveRole).label} · ${
          updated.accessMode === 'view_only' ? 'View Only' : 'Data Edit'
        }).`,
      });
      await fetchSecurityData();
      await refreshProfile();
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
              {isPmScopedMode
                ? 'Team Members & Field Workers Management'
                : isStateInchargeMode
                  ? 'State Team Members & Role Assignment'
                  : 'Security Levels, Team Members & Access Control'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isPmScopedMode
                ? 'Create Team Members & Field Workers for your assigned project(s) with Data Edit or View Only access, assigned Forms, Themes, and multiple editable villages.'
                : isStateInchargeMode
                  ? 'Create Team Members and assign State Incharge, Project Manager, or Field Worker roles with Data Edit or View Only permissions, assigned Forms, and Themes.'
                  : 'Create Team Members and assign roles across Admin, State Incharge, Project Manager, and Field Worker with Data Edit / View Only permissions, assigned Forms, Themes, and Organization/Project isolation.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={fetchSecurityData}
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
          {isPmScopedMode ? `Field Workers (${users.length})` : `Team & Role Assignments (${users.length})`}
        </button>
        <button
          onClick={() => setSubTab('matrix')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
            subTab === 'matrix'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <Lock className="w-3.5 h-3.5" />
          4-Level Permission Matrix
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
          {/* Assign / Pre-Authorize Form (Admin + Project Manager) */}
          {canAssignMembers && (
            <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center gap-2.5 mb-5">
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isPmScopedMode ? 'Create Team Member / Field Worker' : 'Create Team Member & Assign Role'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isPmScopedMode
                      ? 'Create a Field Worker / Team Member with Forms, Themes, Data Edit or View Only access, and villages.'
                      : 'Create a new Team Member or update an existing account with Role, Forms, Themes, and Edit / View-Only access.'}
                  </p>
                </div>
              </div>

              <form onSubmit={handleInviteSubmit} className="space-y-4">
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
                    value={isPmScopedMode ? 'field_worker' : inviteRole}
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

                {(isPmScopedMode || inviteRole !== 'admin') && (
                  <TeamPermissionsFields
                    accessMode={inviteAccessMode}
                    onChangeAccessMode={setInviteAccessMode}
                    assignedForms={inviteAssignedForms}
                    onChangeAssignedForms={setInviteAssignedForms}
                    assignedThemes={inviteAssignedThemes}
                    onChangeAssignedThemes={setInviteAssignedThemes}
                  />
                )}

                {!isActorOrgLocked && inviteRole !== 'admin' && organizations.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Assigned Organization (Data Isolation)</span>
                    </label>
                    <select
                      value={inviteOrgId}
                      onChange={(e) => {
                        setInviteOrgId(e.target.value);
                        setInviteProjectIds([]);
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="">All Organizations (Unrestricted)</option>
                      {organizations.map((org) => (
                        <option key={org.id} value={org.id}>
                          {org.name} ({org.code})
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Assigning an organization locks this user strictly to that organization&apos;s records, projects, and forms.
                    </p>
                  </div>
                )}

                {(isPmScopedMode ||
                  inviteRole === 'project_manager' ||
                  inviteRole === 'field_worker') &&
                  inviteAvailableProjects.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1">
                        <FolderKanban className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          Assigned Projects ({inviteProjectIds.length} selected — multi-project supported)
                        </span>
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {inviteAvailableProjects.map((p) => {
                          const selected = inviteProjectIds.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() =>
                                toggleSelection(inviteProjectIds, setInviteProjectIds, p.id)
                              }
                              className={`px-2.5 py-1 rounded text-[11px] font-medium border transition inline-flex items-center gap-1 ${
                                selected
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {selected && <Check className="w-3 h-3" />}
                              <span>{p.name}</span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">
                        Select one or more projects. Each project&apos;s records remain strictly separated.
                      </p>
                    </div>
                  )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      State
                    </label>
                    <input
                      type="text"
                      value={inviteState}
                      onChange={(e) => setInviteState(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      District
                    </label>
                    <input
                      type="text"
                      value={inviteDistrict}
                      onChange={(e) => setInviteDistrict(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {(isPmScopedMode ||
                  inviteRole === 'project_manager' ||
                  inviteRole === 'field_worker') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {isPmScopedMode || inviteRole === 'field_worker'
                        ? `Assigned Editable Villages (${inviteVillages.length} selected)`
                        : 'Assigned Villages (leave empty for all villages)'}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {Array.from(new Set([...inviteVillageOptions, ...inviteVillages])).map((v) => {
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
                            className={`px-2.5 py-1 rounded text-[11px] font-medium border transition ${
                              selected
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {v}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      <input
                        type="text"
                        value={inviteCustomVillage}
                        onChange={(e) => setInviteCustomVillage(e.target.value)}
                        placeholder="Add another village..."
                        className="flex-1 px-2.5 py-1 border border-slate-200 rounded text-xs"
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
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-semibold"
                      >
                        + Add
                      </button>
                    </div>
                    {(isPmScopedMode || inviteRole === 'field_worker') && (
                      <p className="text-[10px] text-slate-500 mt-1">
                        Field Workers can view records across all villages of their assigned project(s), but can edit forms only for their assigned village(s).
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingInvite}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  {savingInvite
                    ? 'Saving Assignment...'
                    : isPmScopedMode
                      ? 'Save Field Worker Access'
                      : 'Save Security Assignment'}
                </button>
              </form>
            </div>
          )}

          {/* Active Users + Pending Invitations */}
          <div
            className={`${
              canAssignMembers ? 'lg:col-span-7' : 'lg:col-span-12'
            } space-y-6`}
          >
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isPmScopedMode
                      ? `Registered Field Workers (${users.length})`
                      : `Registered Accounts (${users.length})`}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {canManageUsers
                      ? 'Update any account role, Data Edit / View Only access, assigned Forms, Themes, projects, or villages.'
                      : isStateInchargeMode
                        ? 'Create and manage State Incharge, Project Manager, and Field Worker team members with custom forms, themes, and access mode.'
                        : 'Manage Field Workers & Team Members assigned to your organization and project(s).'}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {users.map((u) => {
                  const meta = getRoleMetadata(u.role);
                  const isEditing = editingUserId === u.id;
                  const isSelf = profile?.uid === u.uid;
                  const canEditThisUser = Boolean(
                    profile &&
                      canManageTargetRole(profile.role, u.role) &&
                      !(isStateInchargeMode && isSelf)
                  );
                  const assignedProjNames = (u.assignedProjectIds || [])
                    .map((pid) => projectNameMap.get(pid) || pid)
                    .filter(Boolean);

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
                            <span>
                              {u.districtName}, {u.stateName}
                            </span>
                            {u.organizationId && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                                <Building2 className="w-3 h-3 text-indigo-600" />
                                {u.organizationName ||
                                  organizations.find((o) => o.id === u.organizationId)?.name ||
                                  'Assigned Org'}
                              </span>
                            )}
                            {assignedProjNames.map((pName) => (
                              <span
                                key={pName}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold"
                              >
                                <FolderKanban className="w-3 h-3 text-emerald-600" />
                                {pName}
                              </span>
                            ))}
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
                          <div className="pt-1">
                            <TeamPermissionBadges
                              role={u.role}
                              accessMode={u.accessMode}
                              assignedForms={u.assignedForms}
                              assignedThemes={u.assignedThemes}
                            />
                          </div>
                        </div>

                        {canEditThisUser && !isEditing && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => startEditingUser(u)}
                              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition"
                            >
                              Edit Access
                            </button>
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
                          </div>
                        )}
                      </div>

                      {canEditThisUser && isEditing && (
                        <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Assign Role / Security Level
                              </label>
                              <select
                                value={isPmScopedMode ? u.role : editRole}
                                disabled={assignableRoles.length <= 1}
                                onChange={(e) => setEditRole(e.target.value as SecurityRole)}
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
                              <input
                                type="text"
                                value={editState}
                                onChange={(e) => setEditState(e.target.value)}
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                District
                              </label>
                              <input
                                type="text"
                                value={editDistrict}
                                onChange={(e) => setEditDistrict(e.target.value)}
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                              />
                            </div>
                          </div>

                          {(isPmScopedMode || editRole !== 'admin') && (
                            <TeamPermissionsFields
                              compact
                              accessMode={editAccessMode}
                              onChangeAccessMode={setEditAccessMode}
                              assignedForms={editAssignedForms}
                              onChangeAssignedForms={setEditAssignedForms}
                              assignedThemes={editAssignedThemes}
                              onChangeAssignedThemes={setEditAssignedThemes}
                            />
                          )}

                          {!isActorOrgLocked && editRole !== 'admin' && organizations.length > 0 && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                                <Building2 className="w-3 h-3 text-indigo-600" />
                                <span>Assigned Organization (Data Isolation)</span>
                              </label>
                              <select
                                value={editOrgId}
                                onChange={(e) => {
                                  setEditOrgId(e.target.value);
                                  setEditProjectIds([]);
                                }}
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                              >
                                <option value="">All Organizations (Unrestricted)</option>
                                {organizations.map((org) => (
                                  <option key={org.id} value={org.id}>
                                    {org.name} ({org.code})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {(isPmScopedMode ||
                            editRole === 'project_manager' ||
                            editRole === 'field_worker') &&
                            editAvailableProjects.length > 0 && (
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 flex items-center gap-1">
                                  <FolderKanban className="w-3 h-3 text-emerald-600" />
                                  <span>
                                    Assigned Projects ({editProjectIds.length} selected)
                                  </span>
                                </label>
                                <div className="flex flex-wrap gap-1.5">
                                  {editAvailableProjects.map((p) => {
                                    const selected = editProjectIds.includes(p.id);
                                    return (
                                      <button
                                        key={p.id}
                                        type="button"
                                        onClick={() =>
                                          toggleSelection(
                                            editProjectIds,
                                            setEditProjectIds,
                                            p.id
                                          )
                                        }
                                        className={`px-2 py-1 rounded text-[11px] font-medium border transition ${
                                          selected
                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                        }`}
                                      >
                                        {p.name}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                          {(isPmScopedMode ||
                            editRole === 'project_manager' ||
                            editRole === 'field_worker') && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                                {isPmScopedMode || editRole === 'field_worker'
                                  ? `Assigned Editable Villages (${editVillages.length} selected)`
                                  : 'Assigned Villages (empty = all villages)'}
                              </label>
                              <div className="flex flex-wrap gap-1.5">
                                {Array.from(new Set([...editVillageOptions, ...editVillages])).map(
                                  (v) => {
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
                                        className={`px-2 py-1 rounded text-[11px] font-medium border transition ${
                                          selected
                                            ? 'bg-blue-600 text-white border-blue-600'
                                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                        }`}
                                      >
                                        {v}
                                      </button>
                                    );
                                  }
                                )}
                              </div>
                              <div className="flex items-center gap-2 mt-2">
                                <input
                                  type="text"
                                  value={editCustomVillage}
                                  onChange={(e) => setEditCustomVillage(e.target.value)}
                                  placeholder="Add another village..."
                                  className="flex-1 px-2 py-1 border border-slate-200 rounded text-xs"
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
                                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-xs font-semibold"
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
                              Save Changes
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pending Pre-Authorized Invitations */}
            {invitations.length > 0 && (
              <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 mb-1">
                  Pre-Authorized Role Invitations ({invitations.length})
                </h3>
                <p className="text-[11px] text-slate-500 mb-4">
                  Automatically applied the moment these users sign in with Google.
                </p>
                <div className="space-y-2.5">
                  {invitations.map((inv) => {
                    const meta = getRoleMetadata(inv.role);
                    const invProjNames = (inv.assignedProjectIds || [])
                      .map((pid) => projectNameMap.get(pid) || pid)
                      .filter(Boolean);
                    return (
                      <div
                        key={inv.id}
                        className="p-3.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-800">
                              {inv.email}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeColor}`}
                            >
                              {meta.shortLabel}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {inv.displayName ? `${inv.displayName} · ` : ''}
                            {inv.organizationId
                              ? `Org: ${
                                  inv.organizationName ||
                                  organizations.find((o) => o.id === inv.organizationId)?.name ||
                                  inv.organizationId
                                } · `
                              : ''}
                            {invProjNames.length > 0
                              ? `Projects: ${invProjNames.join(', ')} · `
                              : ''}
                            Villages:{' '}
                            {inv.assignedVillages.length === 0
                              ? 'All Villages'
                              : inv.assignedVillages.join(', ')}
                          </p>
                          <div className="pt-1.5">
                            <TeamPermissionBadges
                              role={inv.role}
                              accessMode={inv.accessMode}
                              assignedForms={inv.assignedForms}
                              assignedThemes={inv.assignedThemes}
                            />
                          </div>
                        </div>
                        {profile && canManageTargetRole(profile.role, inv.role) && (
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

      {/* SUB-TAB 2: 4-LEVEL PERMISSION MATRIX */}
      {subTab === 'matrix' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="p-5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">
              4-Tier Security Capability Matrix
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Every permission below is enforced directly by Firebase Cloud Firestore Security Rules.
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
                  },
                  {
                    label: 'View Records Across All Villages in Assigned Project(s)',
                    key: 'canViewAllVillages' as const,
                  },
                  {
                    label: 'Register Beneficiaries & Submit Forms (Own Assigned Villages for FW)',
                    key: 'canCreateRecords' as const,
                  },
                  {
                    label: 'Edit Forms for Assigned Village(s) / Own Records',
                    key: 'canEditOwnRecords' as const,
                  },
                  {
                    label: 'Edit Any Record Across All Villages in Project Scope',
                    key: 'canEditAnyRecord' as const,
                  },
                  {
                    label: 'Delete Erroneous Records',
                    key: 'canDeleteRecords' as const,
                  },
                  {
                    label: 'Manage Multiple Projects & Tehsil/Block/Cluster/Village Setup',
                    key: 'canManageProjects' as const,
                  },
                  {
                    label: 'Create Team Members & Field Workers (Multi-Village Assignment)',
                    key: 'canManageFieldWorkers' as const,
                  },
                  {
                    label: 'Design, Archive & Manage Project-Specific Temporary Forms',
                    key: 'canDesignTempForms' as const,
                  },
                  {
                    label: 'Export Module CSV Reports',
                    key: 'canExportData' as const,
                  },
                  {
                    label: 'Download Master Database Backup',
                    key: 'canBackupDatabase' as const,
                  },
                  {
                    label: 'View Audit Logs & Full Team Directory',
                    key: 'canViewAuditLogs' as const,
                  },
                  {
                    label: 'Assign Project Managers & Modify Any User Security Level',
                    key: 'canManageUsers' as const,
                  },
                  {
                    label: 'Populate Initial Demo Data',
                    key: 'canSeedOrReset' as const,
                  },
                ].map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-800">{row.label}</td>
                    {SECURITY_ROLES.map((r) => {
                      const allowed = ROLE_HIERARCHY[r].permissions[row.key];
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

      {/* SUB-TAB 3: SECURITY AUDIT LOGS */}
      {subTab === 'audit' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="p-5 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Recent Security & Data Audit Trail</h3>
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
                    <th className="py-2.5 px-4 font-bold">User & Role</th>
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
                            {meta.label}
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
