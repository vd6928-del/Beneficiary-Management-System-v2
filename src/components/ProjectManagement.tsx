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
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  ROLE_HIERARCHY,
  SECURITY_ROLES,
  getRoleMetadata,
  type SecurityRole,
} from '../lib/roles';
import type {
  OrganizationRecord,
  ProjectLocation,
  ProjectRecord,
  ProjectTeamMember,
} from '../types';
import {
  createOrganizationRecord,
  deleteOrganizationRecord,
  listOrganizations,
  subscribeOrganizations,
  updateOrganizationRecord,
} from '../db/organizations';
import {
  addProjectLocationRecord,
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
import { listAllUsers, recordAuditLog } from '../db/users';
import { formatFirestoreUserMessage } from '../services/firestoreService';
import { ManagedDropdown } from './FormFieldControls';

interface StaffSuggestion {
  displayName: string;
  email: string;
  role: SecurityRole;
}

export default function ProjectManagement() {
  const { profile } = useAuth();
  const {
    allStates,
    allDistricts,
    allTehsils,
    allBlocks,
    allClusters,
    refreshConfig,
  } = usePortalConfig();
  const actorLevel = profile ? ROLE_HIERARCHY[profile.role].level : 1;

  const assignableRoles = useMemo(
    () => SECURITY_ROLES.filter((r) => ROLE_HIERARCHY[r].level <= actorLevel),
    [actorLevel]
  );

  // Organizations & Projects state
  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string>('ALL');
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [locations, setLocations] = useState<ProjectLocation[]>([]);
  const [teamMembers, setTeamMembers] = useState<ProjectTeamMember[]>([]);
  const [staffList, setStaffList] = useState<StaffSuggestion[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'locations' | 'team'>('locations');

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create / Edit Organization Form State
  const [showOrgForm, setShowOrgForm] = useState(false);
  const [editingOrgId, setEditingOrgId] = useState<string | null>(null);
  const [orgName, setOrgName] = useState('');
  const [orgCode, setOrgCode] = useState('');
  const [orgState, setOrgState] = useState(profile?.stateName || 'Madhya Pradesh');
  const [orgDistrict, setOrgDistrict] = useState(profile?.districtName || 'Mandla');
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
  const [projState, setProjState] = useState(profile?.stateName || 'Madhya Pradesh');
  const [projDistrict, setProjDistrict] = useState(profile?.districtName || 'Mandla');
  const [projTehsil, setProjTehsil] = useState('');
  const [projBlock, setProjBlock] = useState('');
  const [projCluster, setProjCluster] = useState('');
  const [projStatus, setProjStatus] = useState<'Active' | 'Completed' | 'On Hold'>('Active');
  const [projDesc, setProjDesc] = useState('');
  const [savingProject, setSavingProject] = useState(false);

  // Add / Edit Location Form State (Tehsil -> Block -> Cluster -> Village)
  const [editingLocationId, setEditingLocationId] = useState<string | null>(null);
  const [tehsil, setTehsil] = useState('');
  const [block, setBlock] = useState('');
  const [cluster, setCluster] = useState('');
  const [village, setVillage] = useState('');
  const [gramPanchayat, setGramPanchayat] = useState('');
  const [savingLocation, setSavingLocation] = useState(false);

  // Add Team Member Form State
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<SecurityRole>('field_worker');
  const [assignedTehsil, setAssignedTehsil] = useState('');
  const [assignedBlock, setAssignedBlock] = useState('');
  const [assignedCluster, setAssignedCluster] = useState('');
  const [assignedVillage, setAssignedVillage] = useState('');
  const [savingTeam, setSavingTeam] = useState(false);

  // Delete Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'organization' | 'project' | 'location' | 'team';
    id: string;
    projectId?: string;
    label: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [orgsList, bundle, allUsers] = await Promise.all([
        listOrganizations().catch(() => [] as OrganizationRecord[]),
        listProjectsBundle(true),
        listAllUsers().catch(() => []),
      ]);
      setOrganizations(orgsList);
      const nextProjects: ProjectRecord[] = bundle.projects || [];
      setProjects(nextProjects);
      setLocations(bundle.locations || []);
      setTeamMembers(bundle.teamMembers || []);
      setSelectedProjectId((prev) => {
        if (prev && nextProjects.some((p) => p.id === prev)) return prev;
        return nextProjects[0]?.id ?? null;
      });
      setStaffList(
        allUsers
          .filter((u) => u.isActive)
          .map((u) => ({
            displayName: u.displayName,
            email: u.email,
            role: u.role,
          }))
      );
    } catch (err: unknown) {
      console.error('Failed to load organization & project workspace:', err);
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Unable to load organizations & projects right now.'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Real-time Firestore onSnapshot sync for Organizations & Projects
  useEffect(() => {
    if (!profile) return;
    const unsubOrgs = subscribeOrganizations(
      (liveOrgs) => setOrganizations(liveOrgs),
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
      }
    );
    return () => {
      unsubOrgs();
      unsubProjects();
    };
  }, [profile]);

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

  const projectTeam = useMemo(
    () => teamMembers.filter((t) => t.projectId === selectedProjectId),
    [teamMembers, selectedProjectId]
  );

  // Unique hierarchy values from current project locations for quick dropdowns
  const uniqueTehsils = useMemo(
    () => Array.from(new Set(projectLocations.map((l) => l.tehsil))),
    [projectLocations]
  );
  const uniqueBlocks = useMemo(
    () =>
      Array.from(
        new Set(
          projectLocations
            .filter((l) => !assignedTehsil || l.tehsil === assignedTehsil)
            .map((l) => l.block)
        )
      ),
    [projectLocations, assignedTehsil]
  );
  const uniqueClusters = useMemo(
    () =>
      Array.from(
        new Set(
          projectLocations
            .filter(
              (l) =>
                (!assignedTehsil || l.tehsil === assignedTehsil) &&
                (!assignedBlock || l.block === assignedBlock)
            )
            .map((l) => l.cluster)
        )
      ),
    [projectLocations, assignedTehsil, assignedBlock]
  );
  const uniqueVillages = useMemo(
    () =>
      Array.from(
        new Set(
          projectLocations
            .filter(
              (l) =>
                (!assignedTehsil || l.tehsil === assignedTehsil) &&
                (!assignedBlock || l.block === assignedBlock) &&
                (!assignedCluster || l.cluster === assignedCluster)
            )
            .map((l) => l.village)
        )
      ),
    [projectLocations, assignedTehsil, assignedBlock, assignedCluster]
  );

  // Organization Form Helpers
  const resetOrgForm = () => {
    setEditingOrgId(null);
    setOrgName('');
    setOrgCode('');
    setOrgState(profile?.stateName || 'Madhya Pradesh');
    setOrgDistrict(profile?.districtName || 'Mandla');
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
      setSelectedOrgId(saved.id);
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
    setProjOrgId(selectedOrgId !== 'ALL' ? selectedOrgId : organizations[0]?.id || '');
    setProjName('');
    setProjCode('');
    setProjState(selectedOrganization?.stateName || profile?.stateName || 'Madhya Pradesh');
    setProjDistrict(selectedOrganization?.districtName || profile?.districtName || 'Mandla');
    setProjTehsil('');
    setProjBlock('');
    setProjCluster('');
    setProjStatus('Active');
    setProjDesc('');
    setShowProjectForm(false);
  };

  const openCreateProject = () => {
    resetProjectForm();
    setShowOrgForm(false);
    setShowProjectForm(true);
  };

  const openEditProject = (p: ProjectRecord) => {
    setEditingProjectId(p.id);
    setProjOrgId(p.organizationId || '');
    setProjName(p.name);
    setProjCode(p.code);
    setProjState(p.stateName);
    setProjDistrict(p.districtName);
    setProjTehsil(p.tehsil || '');
    setProjBlock(p.blockName || '');
    setProjCluster(p.clusterName || '');
    setProjStatus(p.status);
    setProjDesc(p.description);
    setShowOrgForm(false);
    setShowProjectForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !profile) return;
    setSavingProject(true);
    setNotice(null);

    const linkedOrg = organizations.find((o) => o.id === projOrgId);

    try {
      const saved = editingProjectId
        ? await updateProjectRecord(editingProjectId, {
            organizationId: projOrgId,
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
            organizationId: projOrgId,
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

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: editingProjectId ? 'UPDATE_PROJECT' : 'CREATE_PROJECT',
        resourceType: 'project',
        resourceId: saved.id,
        summary: `${editingProjectId ? 'Updated' : 'Created'} project "${saved.name}" (${saved.code})`,
      });

      setNotice({
        type: 'success',
        text: editingProjectId
          ? `Project "${saved.name}" details updated and synced to all forms.`
          : `Project "${saved.name}" created and linked to all forms.`,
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

  // Location Add / Update
  const resetLocationForm = () => {
    setEditingLocationId(null);
    setTehsil(selectedProject?.tehsil || '');
    setBlock(selectedProject?.blockName || '');
    setCluster(selectedProject?.clusterName || '');
    setVillage('');
    setGramPanchayat('');
  };

  const openEditLocation = (loc: ProjectLocation) => {
    setEditingLocationId(loc.id);
    setTehsil(loc.tehsil);
    setBlock(loc.block);
    setCluster(loc.cluster);
    setVillage(loc.village);
    setGramPanchayat(loc.gramPanchayat);
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !profile) return;
    setSavingLocation(true);
    setNotice(null);
    try {
      if (editingLocationId) {
        const updated = await updateProjectLocationRecord(
          selectedProjectId,
          editingLocationId,
          {
            tehsil: tehsil.trim(),
            block: block.trim(),
            cluster: cluster.trim(),
            village: village.trim(),
            gramPanchayat: gramPanchayat.trim(),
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
        const created = await addProjectLocationRecord({
          projectId: selectedProjectId,
          tehsil: tehsil.trim(),
          block: block.trim(),
          cluster: cluster.trim(),
          village: village.trim(),
          gramPanchayat: gramPanchayat.trim(),
          createdByUid: profile.uid,
          createdByEmail: profile.email,
          stateName: selectedProject?.stateName || profile.stateName,
          districtName: selectedProject?.districtName || profile.districtName,
        });

        void recordAuditLog({
          actorUid: profile.uid,
          actorEmail: profile.email,
          actorRole: profile.role,
          action: 'ADD_PROJECT_LOCATION',
          resourceType: 'project_location',
          resourceId: created.id,
          village: created.village,
          summary: `Added ${created.tehsil} → ${created.block} → ${created.cluster} → ${created.village}`,
        });

        setLocations((prev) => [created, ...prev]);
        setVillage('');
        setGramPanchayat('');
        setNotice({
          type: 'success',
          text: `Added ${created.village} (${created.cluster} / ${created.block} / ${created.tehsil}).`,
        });
      }
      await refreshConfig();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to save location entry.'),
      });
    } finally {
      setSavingLocation(false);
    }
  };

  const handleAssignTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId || !profile) return;
    if (ROLE_HIERARCHY[memberRole].level > actorLevel) {
      setNotice({
        type: 'error',
        text: `Your security level cannot assign the ${getRoleMetadata(memberRole).label} role.`,
      });
      return;
    }
    setSavingTeam(true);
    setNotice(null);
    try {
      const created = await addProjectTeamMemberRecord({
        projectId: selectedProjectId,
        memberName: memberName.trim(),
        memberEmail: memberEmail.trim(),
        role: memberRole,
        assignedTehsil,
        assignedBlock,
        assignedCluster,
        assignedVillage,
        assignedByUid: profile.uid,
        createdByEmail: profile.email,
        districtName: selectedProject?.districtName || profile.districtName,
      });

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: 'ASSIGN_PROJECT_TEAM',
        resourceType: 'project_team',
        resourceId: created.id,
        village: created.assignedVillage || null,
        summary: `Assigned ${created.memberName} (${getRoleMetadata(created.role).label})`,
      });

      setTeamMembers((prev) => [created, ...prev]);
      setMemberName('');
      setMemberEmail('');
      setMemberRole('field_worker');
      setAssignedTehsil('');
      setAssignedBlock('');
      setAssignedCluster('');
      setAssignedVillage('');
      setNotice({
        type: 'success',
        text: `Assigned ${created.memberName} as ${getRoleMetadata(created.role).label}.`,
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

  const handleUpdateMemberRole = async (member: ProjectTeamMember, nextRole: SecurityRole) => {
    if (!profile) return;
    if (ROLE_HIERARCHY[nextRole].level > actorLevel) {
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

      void recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: 'UPDATE_PROJECT_TEAM',
        resourceType: 'project_team',
        resourceId: updated.id,
        summary: `Updated team assignment for ${updated.memberEmail} → ${getRoleMetadata(updated.role).label}`,
      });

      setTeamMembers((prev) => prev.map((m) => (m.id === member.id ? updated : m)));
      setNotice({
        type: 'success',
        text: `Updated ${member.memberName}'s project role to ${getRoleMetadata(nextRole).label}.`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserMessage(err, 'Failed to update role.'),
      });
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
          action: 'DELETE_ORGANIZATION',
          resourceType: 'organization',
          resourceId: deleteTarget.id,
          summary: `Deleted organization "${deleteTarget.label}"`,
        });
        if (selectedOrgId === deleteTarget.id) setSelectedOrgId('ALL');
        await loadData();
        await refreshConfig();
      } else if (deleteTarget.type === 'project') {
        await deleteProjectRecord(deleteTarget.id);
        void recordAuditLog({
          actorUid: profile.uid,
          actorEmail: profile.email,
          actorRole: profile.role,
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
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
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
          <button
            type="button"
            onClick={openCreateProject}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition flex items-center gap-1.5 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            New Project
          </button>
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
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Registered Organizations ({organizations.length})
          </h3>
          {selectedOrganization && (
            <div className="flex items-center gap-1.5">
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
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedOrgId('ALL')}
            className={`px-3 py-2 rounded-lg text-xs font-semibold border transition ${
              selectedOrgId === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            All Organizations ({projects.length} Projects)
          </button>
          {organizations.map((org) => {
            const count = projects.filter((p) => p.organizationId === org.id).length;
            const active = selectedOrgId === org.id;
            return (
              <button
                key={org.id}
                type="button"
                onClick={() => setSelectedOrgId(org.id)}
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
              <ManagedDropdown
                fieldKey="state_name"
                label="Headquarters State"
                value={orgState}
                onChange={setOrgState}
                defaultOptions={allStates}
              />
              <ManagedDropdown
                fieldKey="district_name"
                label="Headquarters District"
                value={orgDistrict}
                onChange={setOrgDistrict}
                defaultOptions={allDistricts}
              />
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
                  Organization
                </label>
                <select
                  value={projOrgId}
                  onChange={(e) => setProjOrgId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">-- Independent / Select Organization --</option>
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
              <ManagedDropdown
                fieldKey="state_name"
                label="State"
                value={projState}
                onChange={setProjState}
                defaultOptions={allStates}
                required
              />
              <ManagedDropdown
                fieldKey="district_name"
                label="District"
                value={projDistrict}
                onChange={setProjDistrict}
                defaultOptions={allDistricts}
                required
              />
              <ManagedDropdown
                fieldKey="tehsil_name"
                label="Tehsil"
                value={projTehsil}
                onChange={setProjTehsil}
                defaultOptions={allTehsils}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <ManagedDropdown
                fieldKey="block_name"
                label="Block"
                value={projBlock}
                onChange={setProjBlock}
                defaultOptions={allBlocks}
              />
              <ManagedDropdown
                fieldKey="cluster_name"
                label="Cluster"
                value={projCluster}
                onChange={setProjCluster}
                defaultOptions={allClusters}
              />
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
                disabled={savingProject}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {savingProject
                  ? 'Saving...'
                  : editingProjectId
                    ? 'Update Project Details'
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
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditProject(selectedProject)}
                      className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold flex items-center gap-1"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Update Project Details
                    </button>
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
                  </div>
                </div>

                {/* Inner Tabs */}
                <div className="flex gap-2 mt-5 pt-4 border-t border-slate-100">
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
              {detailTab === 'locations' && (
                <div className="space-y-5">
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="text-sm font-bold text-slate-900">
                        {editingLocationId
                          ? 'Update Location Hierarchy Entry'
                          : 'Add Location Hierarchy Entry'}
                      </h4>
                      {editingLocationId && (
                        <button
                          type="button"
                          onClick={resetLocationForm}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                        >
                          Cancel Edit
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mb-4">
                      Register Tehsil, Block, Cluster, Gram Panchayat, and Village under{' '}
                      <strong>{selectedProject.name}</strong>. All entries automatically appear as
                      selectable options in every form.
                    </p>
                    <form onSubmit={handleSaveLocation} className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Tehsil <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={tehsil}
                            onChange={(e) => setTehsil(e.target.value)}
                            placeholder="e.g., Ghughri"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Block <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={block}
                            onChange={(e) => setBlock(e.target.value)}
                            placeholder="e.g., Ghughri Block"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Cluster <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={cluster}
                            onChange={(e) => setCluster(e.target.value)}
                            placeholder="e.g., Cluster-A"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Village <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={village}
                            onChange={(e) => setVillage(e.target.value)}
                            placeholder="e.g., Sukhram"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Gram Panchayat (Optional)
                          </label>
                          <input
                            type="text"
                            value={gramPanchayat}
                            onChange={(e) => setGramPanchayat(e.target.value)}
                            placeholder="e.g., Sukhram GP"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div className="flex items-end">
                          <button
                            type="submit"
                            disabled={savingLocation}
                            className="w-full py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5"
                          >
                            {editingLocationId ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Plus className="w-3.5 h-3.5" />
                            )}
                            {savingLocation
                              ? 'Saving...'
                              : editingLocationId
                                ? 'Update Location'
                                : 'Add Location'}
                          </button>
                        </div>
                      </div>
                    </form>
                  </div>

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

              {/* TAB B: PROJECT TEAM & ROLE ASSIGNMENT */}
              {detailTab === 'team' && (
                <div className="space-y-5">
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
                    <div className="flex items-center gap-2 mb-1">
                      <UserPlus className="w-4 h-4 text-blue-600" />
                      <h4 className="text-sm font-bold text-slate-900">
                        Assign Team Member &amp; Role
                      </h4>
                    </div>
                    <p className="text-[11px] text-slate-500 mb-4">
                      Assign staff to <strong>{selectedProject.name}</strong> with their role and
                      optional Tehsil/Block/Cluster/Village responsibility.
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
                                if (ROLE_HIERARCHY[found.role].level <= actorLevel) {
                                  setMemberRole(found.role);
                                }
                              }
                            }}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            <option value="">-- Pick an existing registered user --</option>
                            {staffList.map((s) => (
                              <option key={s.email} value={s.email}>
                                {s.displayName} ({s.email}) — {getRoleMetadata(s.role).label}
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
                            Email <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="email"
                            required
                            value={memberEmail}
                            onChange={(e) => setMemberEmail(e.target.value)}
                            placeholder="staff@example.com"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Project Role
                          </label>
                          <select
                            value={memberRole}
                            onChange={(e) => setMemberRole(e.target.value as SecurityRole)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          >
                            {assignableRoles.map((r) => (
                              <option key={r} value={r}>
                                {getRoleMetadata(r).label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Tehsil
                          </label>
                          <select
                            value={assignedTehsil}
                            onChange={(e) => {
                              setAssignedTehsil(e.target.value);
                              setAssignedBlock('');
                              setAssignedCluster('');
                              setAssignedVillage('');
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
                            Block
                          </label>
                          <select
                            value={assignedBlock}
                            onChange={(e) => {
                              setAssignedBlock(e.target.value);
                              setAssignedCluster('');
                              setAssignedVillage('');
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
                            Cluster
                          </label>
                          <select
                            value={assignedCluster}
                            onChange={(e) => {
                              setAssignedCluster(e.target.value);
                              setAssignedVillage('');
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
                            Village
                          </label>
                          <select
                            value={assignedVillage}
                            onChange={(e) => setAssignedVillage(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white"
                          >
                            <option value="">All Villages</option>
                            {uniqueVillages.map((v) => (
                              <option key={v} value={v}>
                                {v}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingTeam}
                          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          {savingTeam ? 'Assigning...' : 'Assign to Project'}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Team Table */}
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                        Project Team Members
                      </h4>
                      <span className="text-xs text-slate-400">{projectTeam.length} assigned</span>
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
                              <th className="py-2.5 px-4 font-bold">Member</th>
                              <th className="py-2.5 px-4 font-bold">Role</th>
                              <th className="py-2.5 px-4 font-bold">Assigned Area</th>
                              <th className="py-2.5 px-4 font-bold text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {projectTeam.map((m) => (
                              <tr key={m.id} className="hover:bg-slate-50">
                                <td className="py-2.5 px-4">
                                  <div className="font-semibold text-slate-800">{m.memberName}</div>
                                  <div className="text-[11px] text-slate-400">{m.memberEmail}</div>
                                </td>
                                <td className="py-2.5 px-4">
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
                                        {getRoleMetadata(r).label}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-2.5 px-4 text-slate-600">
                                  {[
                                    m.assignedTehsil,
                                    m.assignedBlock,
                                    m.assignedCluster,
                                    m.assignedVillage,
                                  ]
                                    .filter(Boolean)
                                    .join(' → ') || 'All Project Areas'}
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTarget({
                                        type: 'team',
                                        id: m.id,
                                        projectId: m.projectId,
                                        label: m.memberName,
                                      })
                                    }
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition"
                                    title="Remove team member"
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
