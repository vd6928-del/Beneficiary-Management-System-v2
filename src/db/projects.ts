/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
  toIsoString,
} from './index';
import { isValidSecurityRole, type SecurityRole } from '../lib/roles';
import type {
  ProjectLocation,
  ProjectRecord,
  ProjectTeamMember,
} from '../types';

function serializeProject(id: string, row: Record<string, any>): ProjectRecord {
  return {
    id,
    name: String(row.name || ''),
    code: String(row.code || ''),
    stateName: String(row.stateName || 'Madhya Pradesh'),
    districtName: String(row.districtName || 'Mandla'),
    description: String(row.description || ''),
    status:
      row.status === 'Completed' || row.status === 'On Hold' ? row.status : 'Active',
    createdByUid: String(row.createdByUid || ''),
    createdByEmail: String(row.createdByEmail || ''),
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  };
}

function serializeLocation(id: string, row: Record<string, any>): ProjectLocation {
  return {
    id,
    projectId: String(row.projectId || ''),
    tehsil: String(row.tehsil || ''),
    block: String(row.block || ''),
    cluster: String(row.cluster || ''),
    village: String(row.village || ''),
    gramPanchayat: String(row.gramPanchayat || ''),
    createdByUid: String(row.createdByUid || ''),
    createdAt: toIsoString(row.createdAt),
  };
}

function serializeTeamMember(id: string, row: Record<string, any>): ProjectTeamMember {
  return {
    id,
    projectId: String(row.projectId || ''),
    memberName: String(row.memberName || ''),
    memberEmail: String(row.memberEmail || ''),
    role: (isValidSecurityRole(row.role) ? row.role : 'field_worker') as SecurityRole,
    assignedTehsil: String(row.assignedTehsil || ''),
    assignedBlock: String(row.assignedBlock || ''),
    assignedCluster: String(row.assignedCluster || ''),
    assignedVillage: String(row.assignedVillage || ''),
    assignedByUid: String(row.assignedByUid || ''),
    createdAt: toIsoString(row.createdAt),
  };
}

export async function listProjectsBundle(includeTeam: boolean): Promise<{
  projects: ProjectRecord[];
  locations: ProjectLocation[];
  teamMembers: ProjectTeamMember[];
}> {
  try {
    const projectSnap = await getDocs(
      query(
        collection(db, 'projects'),
        where('status', 'in', ['Active', 'Completed', 'On Hold'])
      )
    );
    const projects = projectSnap.docs
      .map((d) => serializeProject(d.id, d.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const [locationArrays, teamArrays] = await Promise.all([
      Promise.all(
        projects.map(async (p) => {
          const snap = await getDocs(
            query(
              collection(db, 'projects', p.id, 'locations'),
              where('projectId', '==', p.id)
            )
          );
          return snap.docs.map((d) => serializeLocation(d.id, d.data()));
        })
      ),
      includeTeam
        ? Promise.all(
            projects.map(async (p) => {
              const snap = await getDocs(
                query(
                  collection(db, 'projects', p.id, 'team'),
                  where('projectId', '==', p.id)
                )
              );
              return snap.docs.map((d) => serializeTeamMember(d.id, d.data()));
            })
          )
        : Promise.resolve([] as ProjectTeamMember[][]),
    ]);

    const locations = locationArrays
      .flat()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const teamMembers = teamArrays
      .flat()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return { projects, locations, teamMembers };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }
}

export async function createProjectRecord(params: {
  name: string;
  code: string;
  stateName: string;
  districtName: string;
  description: string;
  status: 'Active' | 'Completed' | 'On Hold';
  createdByUid: string;
  createdByEmail: string;
}): Promise<ProjectRecord> {
  const id = sanitizeDocId();
  const projectRef = doc(db, 'projects', id);
  const cleanCode = (
    params.code.trim() || `PRJ-${Math.random().toString(36).slice(2, 7)}`
  )
    .toUpperCase()
    .slice(0, 60);

  try {
    await setDoc(projectRef, {
      name: params.name.trim().slice(0, 200),
      code: cleanCode,
      stateName: (params.stateName.trim() || 'Madhya Pradesh').slice(0, 120),
      districtName: (params.districtName.trim() || 'Mandla').slice(0, 120),
      description: params.description.trim().slice(0, 1500),
      status: params.status,
      createdByUid: sanitizeDocId(params.createdByUid),
      createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(projectRef);
    return serializeProject(snap.id, snap.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `projects/${id}`);
  }
}

export async function updateProjectRecord(
  id: string,
  updates: {
    name?: string;
    code?: string;
    stateName?: string;
    districtName?: string;
    description?: string;
    status?: 'Active' | 'Completed' | 'On Hold';
  }
): Promise<ProjectRecord | null> {
  const projectRef = doc(db, 'projects', id);
  try {
    const existing = await getDoc(projectRef);
    if (!existing.exists()) return null;
    const current = serializeProject(existing.id, existing.data());

    await updateDoc(projectRef, {
      name:
        updates.name !== undefined ? updates.name.trim().slice(0, 200) : current.name,
      code:
        updates.code !== undefined && updates.code.trim()
          ? updates.code.trim().toUpperCase().slice(0, 60)
          : current.code,
      stateName:
        updates.stateName !== undefined
          ? updates.stateName.trim().slice(0, 120)
          : current.stateName,
      districtName:
        updates.districtName !== undefined
          ? updates.districtName.trim().slice(0, 120)
          : current.districtName,
      description:
        updates.description !== undefined
          ? updates.description.trim().slice(0, 1500)
          : current.description,
      status: updates.status !== undefined ? updates.status : current.status,
      updatedAt: serverTimestamp(),
    });

    const refreshed = await getDoc(projectRef);
    return serializeProject(refreshed.id, refreshed.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `projects/${id}`);
  }
}

export async function deleteProjectRecord(id: string): Promise<boolean> {
  try {
    // Delete subcollection locations & team members first
    const [locSnap, teamSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'projects', id, 'locations'),
          where('projectId', '==', id)
        )
      ),
      getDocs(
        query(
          collection(db, 'projects', id, 'team'),
          where('projectId', '==', id)
        )
      ),
    ]);

    const refs = [...locSnap.docs.map((d) => d.ref), ...teamSnap.docs.map((d) => d.ref)];
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }

    await deleteDoc(doc(db, 'projects', id));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${id}`);
  }
}

export async function addProjectLocationRecord(params: {
  projectId: string;
  tehsil: string;
  block: string;
  cluster: string;
  village: string;
  gramPanchayat: string;
  createdByUid: string;
}): Promise<ProjectLocation> {
  const locationId = sanitizeDocId();
  const locRef = doc(db, 'projects', params.projectId, 'locations', locationId);
  try {
    await setDoc(locRef, {
      projectId: params.projectId,
      tehsil: params.tehsil.trim().slice(0, 120),
      block: params.block.trim().slice(0, 120),
      cluster: params.cluster.trim().slice(0, 120),
      village: params.village.trim().slice(0, 120),
      gramPanchayat: params.gramPanchayat.trim().slice(0, 120),
      createdByUid: sanitizeDocId(params.createdByUid),
      createdAt: serverTimestamp(),
    });
    const snap = await getDoc(locRef);
    return serializeLocation(snap.id, snap.data() || {});
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `projects/${params.projectId}/locations/${locationId}`
    );
  }
}

export async function deleteProjectLocationRecord(
  projectId: string,
  locationId: string
): Promise<boolean> {
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'locations', locationId));
    return true;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `projects/${projectId}/locations/${locationId}`
    );
  }
}

export async function addProjectTeamMemberRecord(params: {
  projectId: string;
  memberName: string;
  memberEmail: string;
  role: SecurityRole;
  assignedTehsil: string;
  assignedBlock: string;
  assignedCluster: string;
  assignedVillage: string;
  assignedByUid: string;
}): Promise<ProjectTeamMember> {
  const memberId = sanitizeDocId();
  const memberRef = doc(db, 'projects', params.projectId, 'team', memberId);
  try {
    await setDoc(memberRef, {
      projectId: params.projectId,
      memberName: params.memberName.trim().slice(0, 160),
      memberEmail: params.memberEmail.trim().toLowerCase().slice(0, 200),
      role: params.role,
      assignedTehsil: params.assignedTehsil.trim().slice(0, 120),
      assignedBlock: params.assignedBlock.trim().slice(0, 120),
      assignedCluster: params.assignedCluster.trim().slice(0, 120),
      assignedVillage: params.assignedVillage.trim().slice(0, 120),
      assignedByUid: sanitizeDocId(params.assignedByUid),
      createdAt: serverTimestamp(),
    });
    const snap = await getDoc(memberRef);
    return serializeTeamMember(snap.id, snap.data() || {});
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `projects/${params.projectId}/team/${memberId}`
    );
  }
}

export async function updateProjectTeamMemberRecord(
  projectId: string,
  memberId: string,
  updates: {
    role?: SecurityRole;
    assignedTehsil?: string;
    assignedBlock?: string;
    assignedCluster?: string;
    assignedVillage?: string;
  }
): Promise<ProjectTeamMember | null> {
  const memberRef = doc(db, 'projects', projectId, 'team', memberId);
  try {
    const existing = await getDoc(memberRef);
    if (!existing.exists()) return null;
    const current = serializeTeamMember(existing.id, existing.data());

    await updateDoc(memberRef, {
      role: updates.role ?? current.role,
      assignedTehsil:
        updates.assignedTehsil !== undefined
          ? updates.assignedTehsil.trim().slice(0, 120)
          : current.assignedTehsil,
      assignedBlock:
        updates.assignedBlock !== undefined
          ? updates.assignedBlock.trim().slice(0, 120)
          : current.assignedBlock,
      assignedCluster:
        updates.assignedCluster !== undefined
          ? updates.assignedCluster.trim().slice(0, 120)
          : current.assignedCluster,
      assignedVillage:
        updates.assignedVillage !== undefined
          ? updates.assignedVillage.trim().slice(0, 120)
          : current.assignedVillage,
      updatedAt: serverTimestamp(),
    });

    const refreshed = await getDoc(memberRef);
    return serializeTeamMember(refreshed.id, refreshed.data() || {});
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `projects/${projectId}/team/${memberId}`
    );
  }
}

export async function deleteProjectTeamMemberRecord(
  projectId: string,
  memberId: string
): Promise<boolean> {
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'team', memberId));
    return true;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `projects/${projectId}/team/${memberId}`
    );
  }
}
