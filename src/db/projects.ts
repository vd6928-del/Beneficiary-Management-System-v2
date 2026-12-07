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
  serverTimestamp,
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
import {
  isValidAccessMode,
  isValidSecurityRole,
  resolveScopedAssignmentForContext,
  sanitizeWorkAssignmentRows,
  type AccessMode,
  type ScopedRoleAssignment,
  type SecurityRole,
  type TeamWorkAssignmentRow,
} from '../lib/roles';
import {
  sanitizeAccessMode,
  sanitizeFormsList,
  sanitizeThemesList,
} from './users';
import type {
  ProjectLocation,
  ProjectRecord,
  ProjectTeamMember,
} from '../types';

function serializeProject(id: string, row: Record<string, any>): ProjectRecord {
  return {
    id,
    ownerAdminUid: row.ownerAdminUid ? String(row.ownerAdminUid) : '',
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
    stateName: row.stateName ? String(row.stateName) : '',
    districtName: row.districtName ? String(row.districtName) : '',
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
  const rawSummary = String(row.assignedVillage || '');
  const parsedVillages: string[] = Array.isArray(row.assignedVillages)
    ? row.assignedVillages
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.trim())
    : rawSummary
      ? rawSummary
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
      : [];
  const safeRole: SecurityRole = isValidSecurityRole(row.role) ? row.role : 'field_worker';
  return {
    id,
    projectId: String(row.projectId || ''),
    memberName: String(row.memberName || ''),
    memberEmail: String(row.memberEmail || ''),
    role: safeRole,
    accessMode: safeRole === 'admin' ? 'edit' : isValidAccessMode(row.accessMode) ? row.accessMode : 'edit',
    assignedForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(row.assignedForms)
          ? sanitizeFormsList(row.assignedForms)
          : [],
    assignedThemes:
      safeRole === 'admin'
        ? []
        : Array.isArray(row.assignedThemes)
          ? sanitizeThemesList(row.assignedThemes)
          : [],
    viewForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(row.viewForms)
          ? sanitizeFormsList(row.viewForms)
          : [],
    editForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(row.editForms)
          ? sanitizeFormsList(row.editForms)
          : [],
    hiddenForms:
      safeRole === 'admin'
        ? []
        : Array.isArray(row.hiddenForms)
          ? sanitizeFormsList(row.hiddenForms)
          : [],
    canCreateTempForms:
      safeRole === 'team_member' ? Boolean(row.canCreateTempForms) : false,
    canCreateFieldWorkers:
      safeRole === 'team_member' ? Boolean(row.canCreateFieldWorkers) : false,
    canAssignVillagesToFieldWorkers:
      safeRole === 'team_member'
        ? Boolean(row.canAssignVillagesToFieldWorkers)
        : false,
    workAssignmentRows:
      safeRole === 'team_member' && Array.isArray(row.workAssignmentRows)
        ? sanitizeWorkAssignmentRows(row.workAssignmentRows)
        : [],
    assignedTehsil: String(row.assignedTehsil || ''),
    assignedBlock: String(row.assignedBlock || ''),
    assignedCluster: String(row.assignedCluster || ''),
    assignedVillage: rawSummary || parsedVillages.join(', '),
    assignedVillages: parsedVillages,
    assignedByUid: String(row.assignedByUid || ''),
    createdAt: toIsoString(row.createdAt),
  };
}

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
  const allowedOrgSet = cleanOrgIds ? new Set(cleanOrgIds) : null;
  const cleanTenantUid =
    ownerAdminUid && ownerAdminUid.trim() ? sanitizeDocId(ownerAdminUid) : null;
  const allowedProjectSet =
    Array.isArray(assignedProjectIds) && assignedProjectIds.length > 0
      ? new Set(assignedProjectIds.filter(Boolean))
      : null;

  if (!cleanOrgIds && !cleanTenantUid) {
    return { projects: [], locations: [], teamMembers: [] };
  }

  const projectDocs = await fetchFirestoreDocuments('projects', {
    filters: cleanOrgIds
      ? cleanOrgIds.length === 1
        ? [{ field: 'organizationId', op: '==', value: cleanOrgIds[0] }]
        : [{ field: 'organizationId', op: 'in', value: cleanOrgIds }]
      : [{ field: 'ownerAdminUid', op: '==', value: cleanTenantUid! }],
    orderByField: 'createdAt',
    orderDirection: 'desc',
  });
  const allProjects = projectDocs.map((d) => serializeProject(d.id, d.data));
  const projects = allProjects.filter((p) => {
    if (cleanTenantUid && p.ownerAdminUid && p.ownerAdminUid !== cleanTenantUid) {
      return false;
    }
    if (allowedOrgSet && p.organizationId && !allowedOrgSet.has(p.organizationId)) {
      return false;
    }
    if (allowedProjectSet && !allowedProjectSet.has(p.id)) {
      return false;
    }
    return true;
  });

  const [locationArrays, teamArrays] = await Promise.all([
    Promise.all(
      projects.map(async (p) => {
        try {
          const docs = await fetchFirestoreDocuments(`projects/${p.id}/locations`, {
            filters: [{ field: 'projectId', op: '==', value: p.id }],
            orderByField: 'createdAt',
            orderDirection: 'desc',
          });
          return docs.map((d) => serializeLocation(d.id, d.data));
        } catch {
          return [] as ProjectLocation[];
        }
      })
    ),
    includeTeam
      ? Promise.all(
          projects.map(async (p) => {
            try {
              const docs = await fetchFirestoreDocuments(`projects/${p.id}/team`, {
                filters: [{ field: 'projectId', op: '==', value: p.id }],
                orderByField: 'createdAt',
                orderDirection: 'desc',
              });
              return docs.map((d) => serializeTeamMember(d.id, d.data));
            } catch {
              return [] as ProjectTeamMember[];
            }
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
  onError?: (error: unknown) => void,
  organizationId?: string | string[] | null,
  assignedProjectIds?: string[] | null,
  ownerAdminUid?: string | null
): Unsubscribe {
  const cleanOrgIds = normalizeOrgFilterList(organizationId);
  const allowedOrgSet = cleanOrgIds ? new Set(cleanOrgIds) : null;
  const cleanTenantUid =
    ownerAdminUid && ownerAdminUid.trim() ? sanitizeDocId(ownerAdminUid) : null;
  const allowedProjectSet =
    Array.isArray(assignedProjectIds) && assignedProjectIds.length > 0
      ? new Set(assignedProjectIds.filter(Boolean))
      : null;

  if (!cleanOrgIds && !cleanTenantUid) {
    onData([]);
    return () => {};
  }

  return subscribeFirestoreDocuments(
    'projects',
    {
      filters: cleanOrgIds
        ? cleanOrgIds.length === 1
          ? [{ field: 'organizationId', op: '==', value: cleanOrgIds[0] }]
          : [{ field: 'organizationId', op: 'in', value: cleanOrgIds }]
        : [{ field: 'ownerAdminUid', op: '==', value: cleanTenantUid! }],
      orderByField: 'createdAt',
      orderDirection: 'desc',
    },
    (docs) => {
      const serialized = docs
        .map((d) => serializeProject(d.id, d.data))
        .filter((p) => {
          if (cleanTenantUid && p.ownerAdminUid && p.ownerAdminUid !== cleanTenantUid) {
            return false;
          }
          if (allowedOrgSet && p.organizationId && !allowedOrgSet.has(p.organizationId)) {
            return false;
          }
          if (allowedProjectSet && !allowedProjectSet.has(p.id)) {
            return false;
          }
          return true;
        });
      onData(serialized);
    },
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
  const cleanCode = (
    params.code.trim() || `PRJ-${Math.random().toString(36).slice(2, 7)}`
  )
    .toUpperCase()
    .slice(0, 60);

  const saved = await addFirestoreDocument('projects', {
    ownerAdminUid: sanitizeDocId(params.ownerAdminUid || params.createdByUid),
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

export interface CreateProjectLocationInput {
  tehsil: string;
  block: string;
  cluster: string;
  village: string;
  gramPanchayat: string;
  stateName?: string;
  districtName?: string;
}

/**
 * Atomically assigns multiple village locations from Location Directory to a project
 * using Firestore writeBatch (chunked under 500 ops).
 */
export async function addProjectLocationsBatch(params: {
  projectId: string;
  rows: CreateProjectLocationInput[];
  createdByUid: string;
  createdByEmail?: string;
  defaultStateName?: string;
  defaultDistrictName?: string;
}): Promise<ProjectLocation[]> {
  if (params.rows.length === 0) return [];
  const path = `projects/${params.projectId}/locations`;
  const created: ProjectLocation[] = [];
  const nowIso = new Date().toISOString();
  const colRef = collection(db, path);
  const cleanUid = sanitizeDocId(params.createdByUid);
  const cleanEmail = (params.createdByEmail?.trim().toLowerCase() || '').slice(0, 200);
  const fallbackState = (params.defaultStateName?.trim() || 'Madhya Pradesh').slice(0, 120);
  const fallbackDistrict = (params.defaultDistrictName?.trim() || 'Mandla').slice(0, 120);

  const CHUNK_SIZE = 450;
  try {
    for (let i = 0; i < params.rows.length; i += CHUNK_SIZE) {
      const chunk = params.rows.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const row of chunk) {
        const ref = doc(colRef);
        const cleanBlock = row.block.trim().slice(0, 120);
        const cleanVillage = row.village.trim().slice(0, 120);
        const payload = {
          projectId: params.projectId,
          tehsil: row.tehsil.trim().slice(0, 120),
          block: cleanBlock,
          blockName: cleanBlock,
          cluster: row.cluster.trim().slice(0, 120),
          village: cleanVillage,
          villageName: cleanVillage,
          gramPanchayat: row.gramPanchayat.trim().slice(0, 120),
          stateName: (row.stateName?.trim() || fallbackState).slice(0, 120),
          districtName: (row.districtName?.trim() || fallbackDistrict).slice(0, 120),
          createdByUid: cleanUid,
          createdByEmail: cleanEmail,
        };
        batch.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created.push(
          serializeLocation(ref.id, {
            ...payload,
            createdAt: nowIso,
            updatedAt: nowIso,
          })
        );
      }
      await batch.commit();
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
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
  const cleanBlock = params.assignedBlock.trim().slice(0, 120);
  const cleanVillages = Array.from(
    new Set(
      (params.assignedVillages && params.assignedVillages.length > 0
        ? params.assignedVillages
        : params.assignedVillage
          ? params.assignedVillage.split(',')
          : []
      )
        .map((v) => v.trim().slice(0, 120))
        .filter(Boolean)
    )
  ).slice(0, 50);
  const cleanVillageSummary = (
    cleanVillages.length > 0 ? cleanVillages.join(', ') : params.assignedVillage.trim()
  ).slice(0, 500);
  const cleanAccessMode: AccessMode =
    params.role === 'admin' ? 'edit' : sanitizeAccessMode(params.accessMode);
  const cleanForms =
    params.role === 'admin' ? [] : sanitizeFormsList(params.assignedForms ?? []);
  const cleanThemes =
    params.role === 'admin' ? [] : sanitizeThemesList(params.assignedThemes ?? []);
  const cleanViewForms =
    params.role === 'admin' ? [] : sanitizeFormsList(params.viewForms ?? []);
  const cleanEditForms =
    params.role === 'admin' ? [] : sanitizeFormsList(params.editForms ?? []);
  const cleanHiddenForms =
    params.role === 'admin' ? [] : sanitizeFormsList(params.hiddenForms ?? []);
  const cleanCanCreateTempForms =
    params.role === 'team_member' ? Boolean(params.canCreateTempForms) : false;
  const cleanCanCreateFieldWorkers =
    params.role === 'team_member' ? Boolean(params.canCreateFieldWorkers) : false;
  const cleanCanAssignVillagesToFieldWorkers =
    params.role === 'team_member'
      ? Boolean(params.canAssignVillagesToFieldWorkers)
      : false;
  const cleanWorkAssignmentRows =
    params.role === 'team_member'
      ? sanitizeWorkAssignmentRows(params.workAssignmentRows ?? [])
      : [];
  const cleanUid = sanitizeDocId(params.assignedByUid);
  const saved = await addFirestoreDocument(
    `projects/${params.projectId}/team`,
    {
      projectId: params.projectId,
      memberName: params.memberName.trim().slice(0, 160),
      memberEmail: params.memberEmail.trim().toLowerCase().slice(0, 200),
      role: params.role,
      accessMode: cleanAccessMode,
      assignedForms: cleanForms,
      assignedThemes: cleanThemes,
      viewForms: cleanViewForms,
      editForms: cleanEditForms,
      hiddenForms: cleanHiddenForms,
      canCreateTempForms: cleanCanCreateTempForms,
      canCreateFieldWorkers: cleanCanCreateFieldWorkers,
      canAssignVillagesToFieldWorkers: cleanCanAssignVillagesToFieldWorkers,
      workAssignmentRows: cleanWorkAssignmentRows,
      assignedTehsil: params.assignedTehsil.trim().slice(0, 120),
      assignedBlock: cleanBlock,
      assignedCluster: params.assignedCluster.trim().slice(0, 120),
      assignedVillage: cleanVillageSummary,
      assignedVillages: cleanVillages,
      districtName: (params.districtName?.trim() || 'Mandla').slice(0, 120),
      blockName: cleanBlock,
      villageName: (cleanVillages[0] || cleanVillageSummary).slice(0, 120),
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
  const existing = await getFirestoreDocumentById(
    `projects/${projectId}/team`,
    memberId
  );
  if (!existing) return null;
  const current = serializeTeamMember(existing.id, existing.data);
  const nextRole = updates.role ?? current.role;

  const nextVillages =
    updates.assignedVillages !== undefined
      ? Array.from(
          new Set(
            updates.assignedVillages
              .map((v) => v.trim().slice(0, 120))
              .filter(Boolean)
          )
        ).slice(0, 50)
      : updates.assignedVillage !== undefined
        ? updates.assignedVillage
            .split(',')
            .map((v) => v.trim().slice(0, 120))
            .filter(Boolean)
            .slice(0, 50)
        : current.assignedVillages || [];

  const nextVillageSummary = (
    nextVillages.length > 0
      ? nextVillages.join(', ')
      : updates.assignedVillage !== undefined
        ? updates.assignedVillage.trim()
        : current.assignedVillage
  ).slice(0, 500);

  if (updates.onlyVillagesUpdate) {
    const refreshed = await updateFirestoreDocument(
      `projects/${projectId}/team`,
      memberId,
      {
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
        assignedVillage: nextVillageSummary,
        assignedVillages: nextVillages,
      }
    );
    return serializeTeamMember(refreshed.id, refreshed.data);
  }

  const nextAccessMode: AccessMode =
    nextRole === 'admin'
      ? 'edit'
      : updates.accessMode !== undefined
        ? sanitizeAccessMode(updates.accessMode)
        : sanitizeAccessMode(current.accessMode);
  const nextForms =
    nextRole === 'admin'
      ? []
      : updates.assignedForms !== undefined
        ? sanitizeFormsList(updates.assignedForms)
        : current.assignedForms ?? [];
  const nextThemes =
    nextRole === 'admin'
      ? []
      : updates.assignedThemes !== undefined
        ? sanitizeThemesList(updates.assignedThemes)
        : current.assignedThemes ?? [];
  const nextViewForms =
    nextRole === 'admin'
      ? []
      : updates.viewForms !== undefined
        ? sanitizeFormsList(updates.viewForms)
        : current.viewForms ?? [];
  const nextEditForms =
    nextRole === 'admin'
      ? []
      : updates.editForms !== undefined
        ? sanitizeFormsList(updates.editForms)
        : current.editForms ?? [];
  const nextHiddenForms =
    nextRole === 'admin'
      ? []
      : updates.hiddenForms !== undefined
        ? sanitizeFormsList(updates.hiddenForms)
        : current.hiddenForms ?? [];
  const nextCanCreateTempForms =
    nextRole === 'team_member'
      ? updates.canCreateTempForms !== undefined
        ? Boolean(updates.canCreateTempForms)
        : Boolean(current.canCreateTempForms)
      : false;
  const nextCanCreateFieldWorkers =
    nextRole === 'team_member'
      ? updates.canCreateFieldWorkers !== undefined
        ? Boolean(updates.canCreateFieldWorkers)
        : Boolean(current.canCreateFieldWorkers)
      : false;
  const nextCanAssignVillagesToFieldWorkers =
    nextRole === 'team_member'
      ? updates.canAssignVillagesToFieldWorkers !== undefined
        ? Boolean(updates.canAssignVillagesToFieldWorkers)
        : Boolean(current.canAssignVillagesToFieldWorkers)
      : false;
  const nextWorkAssignmentRows =
    nextRole === 'team_member'
      ? updates.workAssignmentRows !== undefined
        ? sanitizeWorkAssignmentRows(updates.workAssignmentRows)
        : current.workAssignmentRows ?? []
      : [];

  const refreshed = await updateFirestoreDocument(
    `projects/${projectId}/team`,
    memberId,
    {
      role: nextRole,
      accessMode: nextAccessMode,
      assignedForms: nextForms,
      assignedThemes: nextThemes,
      viewForms: nextViewForms,
      editForms: nextEditForms,
      hiddenForms: nextHiddenForms,
      canCreateTempForms: nextCanCreateTempForms,
      canCreateFieldWorkers: nextCanCreateFieldWorkers,
      canAssignVillagesToFieldWorkers: nextCanAssignVillagesToFieldWorkers,
      workAssignmentRows: nextWorkAssignmentRows,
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
      assignedVillage: nextVillageSummary,
      assignedVillages: nextVillages,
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

/**
 * Bidirectional sync: mirrors a user's or invitation's Security & Team Access assignment
 * into each assigned project's `projects/{projectId}/team` subcollection, and removes
 * stale memberships from previously assigned projects that were deselected.
 */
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
  const normalizedEmail = params.memberEmail.trim().toLowerCase();
  if (!normalizedEmail) {
    return { syncedProjectIds: [], removedProjectIds: [], skippedProjectIds: [] };
  }
  const safeName = (
    params.memberName.trim() ||
    normalizedEmail.split('@')[0] ||
    'Team Member'
  ).slice(0, 160);
  const nextProjectIds = Array.from(
    new Set(
      (params.assignedProjectIds || [])
        .map((id) => id.trim())
        .filter(Boolean)
    )
  );
  const prevProjectIds = Array.from(
    new Set(
      (params.previousProjectIds || [])
        .map((id) => id.trim())
        .filter(Boolean)
    )
  );
  const nextSet = new Set(nextProjectIds);
  const removedCandidates = params.canRemoveFromUnassignedProjects
    ? prevProjectIds.filter((pid) => !nextSet.has(pid))
    : [];

  const syncedProjectIds: string[] = [];
  const removedProjectIds: string[] = [];
  const skippedProjectIds: string[] = [];

  const cleanVillages = Array.from(
    new Set(
      (params.assignedVillages || [])
        .map((v) => v.trim().slice(0, 120))
        .filter(Boolean)
    )
  ).slice(0, 50);

  // Upsert membership in each currently assigned project
  for (const projectId of nextProjectIds) {
    try {
      const projectOrgId = params.projectOrgMap?.[projectId] || '';
      const scopedMatch = resolveScopedAssignmentForContext(
        params.scopedRoleAssignments,
        projectOrgId,
        projectId
      );
      const effectiveProjectRole: SecurityRole = scopedMatch?.role || params.role;
      const effectiveProjectAccessMode: AccessMode | undefined =
        effectiveProjectRole === 'admin'
          ? 'edit'
          : scopedMatch?.accessMode || params.accessMode;

      const existingDocs = await fetchFirestoreDocuments(`projects/${projectId}/team`, {
        filters: [{ field: 'projectId', op: '==', value: projectId }],
      });
      const matching = existingDocs
        .map((d) => serializeTeamMember(d.id, d.data))
        .find((m) => m.memberEmail.trim().toLowerCase() === normalizedEmail);

      if (matching) {
        if (params.onlyVillagesUpdate) {
          await updateProjectTeamMemberRecord(projectId, matching.id, {
            assignedTehsil:
              params.assignedTehsil !== undefined
                ? params.assignedTehsil
                : matching.assignedTehsil,
            assignedBlock:
              params.assignedBlock !== undefined
                ? params.assignedBlock
                : matching.assignedBlock,
            assignedCluster:
              params.assignedCluster !== undefined
                ? params.assignedCluster
                : matching.assignedCluster,
            assignedVillages: cleanVillages,
            assignedVillage: cleanVillages.join(', '),
            onlyVillagesUpdate: true,
          });
        } else {
          await updateProjectTeamMemberRecord(projectId, matching.id, {
            role: effectiveProjectRole,
            accessMode: effectiveProjectAccessMode,
            assignedForms: params.assignedForms,
            assignedThemes: params.assignedThemes,
            viewForms: params.viewForms,
            editForms: params.editForms,
            hiddenForms: params.hiddenForms,
            canCreateTempForms: params.canCreateTempForms,
            canCreateFieldWorkers: params.canCreateFieldWorkers,
            canAssignVillagesToFieldWorkers: params.canAssignVillagesToFieldWorkers,
            workAssignmentRows: params.workAssignmentRows,
            assignedTehsil:
              params.assignedTehsil !== undefined
                ? params.assignedTehsil
                : matching.assignedTehsil,
            assignedBlock:
              params.assignedBlock !== undefined
                ? params.assignedBlock
                : matching.assignedBlock,
            assignedCluster:
              params.assignedCluster !== undefined
                ? params.assignedCluster
                : matching.assignedCluster,
            assignedVillages: cleanVillages,
            assignedVillage: cleanVillages.join(', '),
          });
        }
      } else if (!params.onlyVillagesUpdate) {
        await addProjectTeamMemberRecord({
          projectId,
          memberName: safeName,
          memberEmail: normalizedEmail,
          role: effectiveProjectRole,
          accessMode: effectiveProjectAccessMode,
          assignedForms: params.assignedForms,
          assignedThemes: params.assignedThemes,
          viewForms: params.viewForms,
          editForms: params.editForms,
          hiddenForms: params.hiddenForms,
          canCreateTempForms: params.canCreateTempForms,
          canCreateFieldWorkers: params.canCreateFieldWorkers,
          canAssignVillagesToFieldWorkers: params.canAssignVillagesToFieldWorkers,
          workAssignmentRows: params.workAssignmentRows,
          assignedTehsil: params.assignedTehsil || '',
          assignedBlock: params.assignedBlock || '',
          assignedCluster: params.assignedCluster || '',
          assignedVillage: cleanVillages.join(', '),
          assignedVillages: cleanVillages,
          assignedByUid: params.actorUid,
          createdByEmail: params.actorEmail,
          districtName: params.districtName,
        });
      }
      syncedProjectIds.push(projectId);
    } catch (err) {
      console.warn(`Skipped syncing team assignment for project ${projectId}:`, err);
      skippedProjectIds.push(projectId);
    }
  }

  // Remove stale memberships from unassigned projects
  for (const oldProjectId of removedCandidates) {
    try {
      const existingDocs = await fetchFirestoreDocuments(`projects/${oldProjectId}/team`, {
        filters: [{ field: 'projectId', op: '==', value: oldProjectId }],
      });
      const matches = existingDocs
        .map((d) => serializeTeamMember(d.id, d.data))
        .filter((m) => m.memberEmail.trim().toLowerCase() === normalizedEmail);
      for (const m of matches) {
        await deleteProjectTeamMemberRecord(oldProjectId, m.id);
      }
      if (matches.length > 0) {
        removedProjectIds.push(oldProjectId);
      }
    } catch (err) {
      console.warn(`Skipped removing stale team assignment from project ${oldProjectId}:`, err);
      skippedProjectIds.push(oldProjectId);
    }
  }

  return { syncedProjectIds, removedProjectIds, skippedProjectIds };
}

