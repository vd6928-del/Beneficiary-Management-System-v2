/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeDocId,
  toIsoString,
} from './index';
import {
  addFirestoreDocument,
  deleteFirestoreDocument,
  fetchFirestoreDocuments,
  getFirestoreDocumentById,
  subscribeFirestoreDocuments,
  updateFirestoreDocument,
} from '../services/firestoreService';
import { isValidSecurityRole, type SecurityRole } from '../lib/roles';
import type {
  ProjectLocation,
  ProjectRecord,
  ProjectTeamMember,
} from '../types';

function serializeProject(id: string, row: Record<string, any>): ProjectRecord {
  return {
    id,
    organizationId: row.organizationId ? String(row.organizationId) : '',
    organizationName: row.organizationName ? String(row.organizationName) : '',
    name: String(row.name || ''),
    code: String(row.code || ''),
    stateName: String(row.stateName || 'Madhya Pradesh'),
    districtName: String(row.districtName || 'Mandla'),
    tehsil: row.tehsil ? String(row.tehsil) : '',
    blockName: row.blockName ? String(row.blockName) : '',
    clusterName: row.clusterName ? String(row.clusterName) : '',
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
  const projectDocs = await fetchFirestoreDocuments('projects', {
    filters: [{ field: 'status', op: 'in', value: ['Active', 'Completed', 'On Hold'] }],
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  const projects = projectDocs.map((d) => serializeProject(d.id, d.data));

  const [locationArrays, teamArrays] = await Promise.all([
    Promise.all(
      projects.map(async (p) => {
        const docs = await fetchFirestoreDocuments(`projects/${p.id}/locations`, {
          filters: [{ field: 'projectId', op: '==', value: p.id }],
          orderByField: 'createdAt',
          orderDirection: 'desc',
        });
        return docs.map((d) => serializeLocation(d.id, d.data));
      })
    ),
    includeTeam
      ? Promise.all(
          projects.map(async (p) => {
            const docs = await fetchFirestoreDocuments(`projects/${p.id}/team`, {
              filters: [{ field: 'projectId', op: '==', value: p.id }],
              orderByField: 'createdAt',
              orderDirection: 'desc',
            });
            return docs.map((d) => serializeTeamMember(d.id, d.data));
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
}

export function subscribeProjects(
  onData: (projects: ProjectRecord[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  return subscribeFirestoreDocuments(
    'projects',
    {
      filters: [{ field: 'status', op: 'in', value: ['Active', 'Completed', 'On Hold'] }],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    },
    (docs) => onData(docs.map((d) => serializeProject(d.id, d.data))),
    onError
  );
}

export function subscribeProjectLocations(
  projectId: string,
  onData: (locations: ProjectLocation[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  return subscribeFirestoreDocuments(
    `projects/${projectId}/locations`,
    {
      filters: [{ field: 'projectId', op: '==', value: projectId }],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    },
    (docs) => onData(docs.map((d) => serializeLocation(d.id, d.data))),
    onError
  );
}

export function subscribeProjectTeam(
  projectId: string,
  onData: (team: ProjectTeamMember[]) => void,
  onError?: (error: unknown) => void
): Unsubscribe {
  return subscribeFirestoreDocuments(
    `projects/${projectId}/team`,
    {
      filters: [{ field: 'projectId', op: '==', value: projectId }],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    },
    (docs) => onData(docs.map((d) => serializeTeamMember(d.id, d.data))),
    onError
  );
}

export async function createProjectRecord(params: {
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
  const cleanCode = (
    params.code.trim() || `PRJ-${Math.random().toString(36).slice(2, 7)}`
  )
    .toUpperCase()
    .slice(0, 60);

  const saved = await addFirestoreDocument('projects', {
    organizationId: (params.organizationId?.trim() || '').slice(0, 128),
    organizationName: (params.organizationName?.trim() || '').slice(0, 200),
    name: params.name.trim().slice(0, 200),
    code: cleanCode,
    stateName: (params.stateName.trim() || 'Madhya Pradesh').slice(0, 120),
    districtName: (params.districtName.trim() || 'Mandla').slice(0, 120),
    tehsil: (params.tehsil?.trim() || '').slice(0, 120),
    blockName: (params.blockName?.trim() || '').slice(0, 120),
    clusterName: (params.clusterName?.trim() || '').slice(0, 120),
    villageName: (params.villageName?.trim() || '').slice(0, 120),
    description: params.description.trim().slice(0, 1500),
    status: params.status,
    createdByUid: sanitizeDocId(params.createdByUid),
    createdByEmail: params.createdByEmail.trim().toLowerCase().slice(0, 200),
  });
  return serializeProject(saved.id, saved.data);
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
  const existing = await getFirestoreDocumentById('projects', id);
  if (!existing) return null;
  const current = serializeProject(existing.id, existing.data);

  const refreshed = await updateFirestoreDocument('projects', id, {
    organizationId:
      updates.organizationId !== undefined
        ? updates.organizationId.trim().slice(0, 128)
        : current.organizationId || '',
    organizationName:
      updates.organizationName !== undefined
        ? updates.organizationName.trim().slice(0, 200)
        : current.organizationName || '',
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
    tehsil:
      updates.tehsil !== undefined
        ? updates.tehsil.trim().slice(0, 120)
        : current.tehsil || '',
    blockName:
      updates.blockName !== undefined
        ? updates.blockName.trim().slice(0, 120)
        : current.blockName || '',
    clusterName:
      updates.clusterName !== undefined
        ? updates.clusterName.trim().slice(0, 120)
        : current.clusterName || '',
    description:
      updates.description !== undefined
        ? updates.description.trim().slice(0, 1500)
        : current.description,
    status: updates.status !== undefined ? updates.status : current.status,
  });
  return serializeProject(refreshed.id, refreshed.data);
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
  createdByEmail?: string;
  stateName?: string;
  districtName?: string;
}): Promise<ProjectLocation> {
  const cleanBlock = params.block.trim().slice(0, 120);
  const cleanVillage = params.village.trim().slice(0, 120);
  const saved = await addFirestoreDocument(
    `projects/${params.projectId}/locations`,
    {
      projectId: params.projectId,
      tehsil: params.tehsil.trim().slice(0, 120),
      block: cleanBlock,
      blockName: cleanBlock,
      cluster: params.cluster.trim().slice(0, 120),
      village: cleanVillage,
      villageName: cleanVillage,
      gramPanchayat: params.gramPanchayat.trim().slice(0, 120),
      stateName: (params.stateName?.trim() || 'Madhya Pradesh').slice(0, 120),
      districtName: (params.districtName?.trim() || 'Mandla').slice(0, 120),
      createdByUid: sanitizeDocId(params.createdByUid),
      createdByEmail: (params.createdByEmail?.trim().toLowerCase() || '').slice(0, 200),
    },
    { includeUpdatedAt: true }
  );
  return serializeLocation(saved.id, saved.data);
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
  const existing = await getFirestoreDocumentById(
    `projects/${projectId}/locations`,
    locationId
  );
  if (!existing) return null;
  const current = serializeLocation(existing.id, existing.data);
  const cleanBlock = (
    updates.block !== undefined ? updates.block : current.block
  )
    .trim()
    .slice(0, 120);
  const cleanVillage = (
    updates.village !== undefined ? updates.village : current.village
  )
    .trim()
    .slice(0, 120);

  const refreshed = await updateFirestoreDocument(
    `projects/${projectId}/locations`,
    locationId,
    {
      tehsil: (updates.tehsil !== undefined ? updates.tehsil : current.tehsil)
        .trim()
        .slice(0, 120),
      block: cleanBlock,
      blockName: cleanBlock,
      cluster: (updates.cluster !== undefined ? updates.cluster : current.cluster)
        .trim()
        .slice(0, 120),
      village: cleanVillage,
      villageName: cleanVillage,
      gramPanchayat: (
        updates.gramPanchayat !== undefined
          ? updates.gramPanchayat
          : current.gramPanchayat
      )
        .trim()
        .slice(0, 120),
    }
  );
  return serializeLocation(refreshed.id, refreshed.data);
}

export async function deleteProjectLocationRecord(
  projectId: string,
  locationId: string
): Promise<boolean> {
  return deleteFirestoreDocument(`projects/${projectId}/locations`, locationId);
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
  createdByEmail?: string;
  districtName?: string;
}): Promise<ProjectTeamMember> {
  const cleanBlock = params.assignedBlock.trim().slice(0, 120);
  const cleanVillage = params.assignedVillage.trim().slice(0, 120);
  const cleanUid = sanitizeDocId(params.assignedByUid);
  const saved = await addFirestoreDocument(
    `projects/${params.projectId}/team`,
    {
      projectId: params.projectId,
      memberName: params.memberName.trim().slice(0, 160),
      memberEmail: params.memberEmail.trim().toLowerCase().slice(0, 200),
      role: params.role,
      assignedTehsil: params.assignedTehsil.trim().slice(0, 120),
      assignedBlock: cleanBlock,
      assignedCluster: params.assignedCluster.trim().slice(0, 120),
      assignedVillage: cleanVillage,
      districtName: (params.districtName?.trim() || 'Mandla').slice(0, 120),
      blockName: cleanBlock,
      villageName: cleanVillage,
      createdByUid: cleanUid,
      createdByEmail: (params.createdByEmail?.trim().toLowerCase() || '').slice(0, 200),
      assignedByUid: cleanUid,
    },
    { includeUpdatedAt: true }
  );
  return serializeTeamMember(saved.id, saved.data);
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
  const existing = await getFirestoreDocumentById(
    `projects/${projectId}/team`,
    memberId
  );
  if (!existing) return null;
  const current = serializeTeamMember(existing.id, existing.data);

  const refreshed = await updateFirestoreDocument(
    `projects/${projectId}/team`,
    memberId,
    {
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
    }
  );
  return serializeTeamMember(refreshed.id, refreshed.data);
}

export async function deleteProjectTeamMemberRecord(
  projectId: string,
  memberId: string
): Promise<boolean> {
  return deleteFirestoreDocument(`projects/${projectId}/team`, memberId);
}
