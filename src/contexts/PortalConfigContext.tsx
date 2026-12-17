/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import {
  type DropdownOptionRecord,
  type LocationDirectoryEntry,
  type OrgOfficeLocationEntry,
  type OrganizationOfficeRecord,
  type OrganizationRecord,
  type ProjectLocation,
  type ProjectRecord,
} from '../types';
import { sortByEntryOrder } from '../lib/geoHierarchy';
import { subscribeOrganizations } from '../db/organizations';
import { subscribeOffices } from '../db/offices';
import {
  listProjectsBundle,
  subscribeProjects,
} from '../db/projects';
import {
  addDropdownOptionRecord,
  deleteDropdownOptionRecord,
  subscribeDropdownOptions,
} from '../db/dropdownOptions';
import { subscribeLocationDirectory } from '../db/locationDirectory';
import { subscribeOrgOfficeLocations } from '../db/orgOfficeLocations';
import { resolveTenantAdminUid } from '../db/users';
import { getEffectiveAssignedOrgIds } from '../lib/roles';

const LOCAL_DROPDOWN_FALLBACK_KEY = 'cra_portal_custom_dropdown_options_v1';
const ACTIVE_ORG_STORAGE_KEY = 'cra_active_organization_id_v1';
const ACTIVE_PROJECT_STORAGE_KEY = 'cra_active_project_id_v1';
const STALE_CLUSTER_CLEANUP_KEY = 'cra_cleanup_cluster_indore_ratlam_v1';
const STALE_CLUSTER_VALUES = new Set(['indore', 'ratlam']);

function scopedStorageKey(base: string, tenantAdminUid: string): string {
  return tenantAdminUid ? `${base}_${tenantAdminUid}` : base;
}

function loadStoredActiveOrgId(tenantAdminUid: string): string {
  if (!tenantAdminUid) return 'ALL';
  try {
    const val = localStorage.getItem(scopedStorageKey(ACTIVE_ORG_STORAGE_KEY, tenantAdminUid));
    return val && val.trim() ? val.trim() : 'ALL';
  } catch {
    return 'ALL';
  }
}

function saveStoredActiveOrgId(tenantAdminUid: string, orgId: string): void {
  if (!tenantAdminUid) return;
  try {
    localStorage.setItem(scopedStorageKey(ACTIVE_ORG_STORAGE_KEY, tenantAdminUid), orgId);
  } catch {
    // Ignore storage errors
  }
}

function loadStoredActiveProjectId(tenantAdminUid: string): string {
  if (!tenantAdminUid) return 'ALL';
  try {
    const val = localStorage.getItem(
      scopedStorageKey(ACTIVE_PROJECT_STORAGE_KEY, tenantAdminUid)
    );
    return val && val.trim() ? val.trim() : 'ALL';
  } catch {
    return 'ALL';
  }
}

function saveStoredActiveProjectId(tenantAdminUid: string, projectId: string): void {
  if (!tenantAdminUid) return;
  try {
    localStorage.setItem(
      scopedStorageKey(ACTIVE_PROJECT_STORAGE_KEY, tenantAdminUid),
      projectId
    );
  } catch {
    // Ignore storage errors
  }
}

function isStaleClusterOption(opt: DropdownOptionRecord): boolean {
  return (
    opt.fieldKey === 'cluster_name' &&
    STALE_CLUSTER_VALUES.has(String(opt.value || '').trim().toLowerCase())
  );
}

function isStaleClusterCleanupDone(): boolean {
  try {
    return localStorage.getItem(STALE_CLUSTER_CLEANUP_KEY) === 'done';
  } catch {
    return false;
  }
}

function markStaleClusterCleanupDone(): void {
  try {
    localStorage.setItem(STALE_CLUSTER_CLEANUP_KEY, 'done');
  } catch {
    // Ignore storage errors
  }
}

interface PortalConfigContextValue {
  organizations: OrganizationRecord[];
  offices: OrganizationOfficeRecord[];
  scopedOffices: OrganizationOfficeRecord[];
  projects: ProjectRecord[];
  projectLocations: ProjectLocation[];
  scopedProjects: ProjectRecord[];
  scopedProjectLocations: ProjectLocation[];
  userAssignedOrganizationIds: string[] | null;
  activeOrganizationId: string;
  activeOrganization: OrganizationRecord | null;
  isOrganizationLocked: boolean;
  setActiveOrganizationId: (orgId: string) => void;
  userAssignedProjectIds: string[] | null;
  activeProjectId: string;
  activeProject: ProjectRecord | null;
  isProjectLocked: boolean;
  setActiveProjectId: (projectId: string) => void;
  locationDirectory: LocationDirectoryEntry[];
  orgOfficeLocations: OrgOfficeLocationEntry[];
  dropdownOptions: DropdownOptionRecord[];
  canManageDropdowns: boolean;
  refreshConfig: () => Promise<void>;
  getOptions: (fieldKey: string, defaults?: string[]) => string[];
  getCustomOptionsForField: (fieldKey: string) => DropdownOptionRecord[];
  addDropdownOption: (fieldKey: string, value: string) => Promise<boolean>;
  removeDropdownOption: (id: string) => Promise<boolean>;
  allStates: string[];
  allDistricts: string[];
  allTehsils: string[];
  allBlocks: string[];
  allClusters: string[];
  allVillages: string[];
  allGramPanchayats: string[];
}

const PortalConfigContext = createContext<PortalConfigContextValue | null>(null);

function loadLocalDropdownFallback(tenantAdminUid: string): DropdownOptionRecord[] {
  if (!tenantAdminUid) return [];
  try {
    const raw = localStorage.getItem(
      scopedStorageKey(LOCAL_DROPDOWN_FALLBACK_KEY, tenantAdminUid)
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    if (!isStaleClusterCleanupDone()) {
      return parsed.filter((item) => !isStaleClusterOption(item));
    }
    return parsed;
  } catch {
    return [];
  }
}

function saveLocalDropdownFallback(tenantAdminUid: string, list: DropdownOptionRecord[]) {
  if (!tenantAdminUid) return;
  try {
    localStorage.setItem(
      scopedStorageKey(LOCAL_DROPDOWN_FALLBACK_KEY, tenantAdminUid),
      JSON.stringify(list)
    );
  } catch {
    // Ignore storage errors
  }
}

function dedupeStrings(items: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function PortalConfigProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const tenantAdminUid = useMemo(
    () => (profile ? resolveTenantAdminUid(profile) : ''),
    [profile]
  );
  const [rawOrganizations, setRawOrganizations] = useState<OrganizationRecord[]>([]);
  const [rawOffices, setRawOffices] = useState<OrganizationOfficeRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [projectLocations, setProjectLocations] = useState<ProjectLocation[]>([]);
  const [locationDirectory, setLocationDirectory] = useState<LocationDirectoryEntry[]>([]);
  const [orgOfficeLocations, setOrgOfficeLocations] = useState<OrgOfficeLocationEntry[]>([]);
  const [dropdownOptions, setDropdownOptions] = useState<DropdownOptionRecord[]>([]);
  const [selectedOrgIdState, setSelectedOrgIdState] = useState<string>('ALL');
  const [selectedProjectIdState, setSelectedProjectIdState] = useState<string>('ALL');

  const userAssignedOrganizationIds = useMemo(() => {
    if (!profile || profile.role === 'admin') return null;
    const ids = getEffectiveAssignedOrgIds(profile);
    return ids.length > 0 ? ids : null;
  }, [profile]);

  const lockedOrganizationId = useMemo(() => {
    if (!userAssignedOrganizationIds || userAssignedOrganizationIds.length !== 1) return null;
    return userAssignedOrganizationIds[0];
  }, [userAssignedOrganizationIds]);

  const userAssignedProjectIds = useMemo(() => {
    if (!profile || profile.role === 'admin') return null;
    const ids = Array.isArray(profile.assignedProjectIds)
      ? profile.assignedProjectIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
      : [];
    return ids.length > 0 ? ids : null;
  }, [profile]);

  const isOrganizationLocked = Boolean(lockedOrganizationId);

  const organizations = useMemo(() => {
    if (!userAssignedOrganizationIds) return rawOrganizations;
    const allowed = new Set(userAssignedOrganizationIds);
    return rawOrganizations.filter((o) => allowed.has(o.id));
  }, [rawOrganizations, userAssignedOrganizationIds]);

  const activeOrganizationId = useMemo(() => {
    if (lockedOrganizationId) return lockedOrganizationId;
    if (selectedOrgIdState === 'ALL') return 'ALL';
    if (userAssignedOrganizationIds && !userAssignedOrganizationIds.includes(selectedOrgIdState)) {
      return 'ALL';
    }
    if (organizations.length > 0 && !organizations.some((o) => o.id === selectedOrgIdState)) {
      return 'ALL';
    }
    return selectedOrgIdState;
  }, [lockedOrganizationId, selectedOrgIdState, organizations, userAssignedOrganizationIds]);

  const activeOrganization = useMemo(() => {
    if (activeOrganizationId === 'ALL') return null;
    return (
      organizations.find((o) => o.id === activeOrganizationId) ||
      (lockedOrganizationId && profile?.organizationName
        ? {
            id: lockedOrganizationId,
            name: profile.organizationName,
            code: 'ORG',
            description: '',
            stateName: profile.stateName || '',
            districtName: profile.districtName || '',
            status: 'Active' as const,
            createdByUid: '',
            createdByEmail: '',
            createdAt: '',
            updatedAt: '',
          }
        : null)
    );
  }, [activeOrganizationId, organizations, lockedOrganizationId, profile]);

  const setActiveOrganizationId = useCallback(
    (nextOrgId: string) => {
      if (lockedOrganizationId) {
        setSelectedOrgIdState(lockedOrganizationId);
        return;
      }
      const clean = nextOrgId && nextOrgId.trim() ? nextOrgId.trim() : 'ALL';
      setSelectedOrgIdState(clean);
      saveStoredActiveOrgId(tenantAdminUid, clean);
      // Reset project selection when switching organizations so records never bleed across orgs
      setSelectedProjectIdState('ALL');
      saveStoredActiveProjectId(tenantAdminUid, 'ALL');
    },
    [lockedOrganizationId, tenantAdminUid]
  );

  const scopedProjects = useMemo(() => {
    let list = projects;
    if (userAssignedOrganizationIds && userAssignedOrganizationIds.length > 0) {
      const allowedOrgSet = new Set(userAssignedOrganizationIds);
      list = list.filter((p) => !p.organizationId || allowedOrgSet.has(p.organizationId));
    }
    if (userAssignedProjectIds) {
      const allowedSet = new Set(userAssignedProjectIds);
      list = list.filter((p) => allowedSet.has(p.id));
    }
    if (activeOrganizationId !== 'ALL') {
      list = list.filter((p) => p.organizationId === activeOrganizationId);
    }
    return list;
  }, [projects, activeOrganizationId, userAssignedOrganizationIds, userAssignedProjectIds]);

  const lockedSingleProjectId = useMemo(() => {
    if (!userAssignedProjectIds || userAssignedProjectIds.length !== 1) return null;
    return userAssignedProjectIds[0];
  }, [userAssignedProjectIds]);

  const isProjectLocked = Boolean(lockedSingleProjectId);

  const activeProjectId = useMemo(() => {
    if (lockedSingleProjectId) return lockedSingleProjectId;
    if (selectedProjectIdState === 'ALL') return 'ALL';
    if (scopedProjects.length > 0 && !scopedProjects.some((p) => p.id === selectedProjectIdState)) {
      return 'ALL';
    }
    return selectedProjectIdState;
  }, [lockedSingleProjectId, selectedProjectIdState, scopedProjects]);

  const activeProject = useMemo(() => {
    if (activeProjectId === 'ALL') return null;
    return scopedProjects.find((p) => p.id === activeProjectId) || null;
  }, [activeProjectId, scopedProjects]);

  const setActiveProjectId = useCallback(
    (nextProjectId: string) => {
      if (lockedSingleProjectId) {
        setSelectedProjectIdState(lockedSingleProjectId);
        return;
      }
      const clean = nextProjectId && nextProjectId.trim() ? nextProjectId.trim() : 'ALL';
      setSelectedProjectIdState(clean);
      saveStoredActiveProjectId(tenantAdminUid, clean);
    },
    [lockedSingleProjectId, tenantAdminUid]
  );

  const scopedProjectLocations = useMemo(() => {
    if (activeProjectId !== 'ALL') {
      return projectLocations.filter((l) => l.projectId === activeProjectId);
    }
    if (activeOrganizationId === 'ALL' && !userAssignedProjectIds) {
      return projectLocations;
    }
    const allowedIds = new Set(scopedProjects.map((p) => p.id));
    return projectLocations.filter((l) => allowedIds.has(l.projectId));
  }, [projectLocations, scopedProjects, activeOrganizationId, activeProjectId, userAssignedProjectIds]);

  const offices = useMemo(() => {
    let list = rawOffices;
    if (userAssignedOrganizationIds && userAssignedOrganizationIds.length > 0) {
      const allowedOrgSet = new Set(userAssignedOrganizationIds);
      list = list.filter((o) => !o.organizationId || allowedOrgSet.has(o.organizationId));
    }
    if (userAssignedProjectIds && userAssignedProjectIds.length > 0) {
      const allowedProjSet = new Set(userAssignedProjectIds);
      list = list.filter(
        (o) => !o.projectId || o.projectId === 'ALL_PROJECTS' || allowedProjSet.has(o.projectId)
      );
    }
    return list;
  }, [rawOffices, userAssignedOrganizationIds, userAssignedProjectIds]);

  const scopedOffices = useMemo(() => {
    let list = offices;
    if (activeOrganizationId !== 'ALL') {
      list = list.filter((o) => !o.organizationId || o.organizationId === activeOrganizationId);
    }
    if (activeProjectId !== 'ALL') {
      list = list.filter(
        (o) => !o.projectId || o.projectId === 'ALL_PROJECTS' || o.projectId === activeProjectId
      );
    }
    return list;
  }, [offices, activeOrganizationId, activeProjectId]);

  const canManageDropdowns = Boolean(
    profile &&
      (profile.role === 'admin' ||
        profile.role === 'project_manager' ||
        profile.role === 'state_incharge')
  );

  const refreshConfig = useCallback(async () => {
    if (!profile || !tenantAdminUid) {
      setRawOrganizations([]);
      setProjects([]);
      setProjectLocations([]);
      setLocationDirectory([]);
      setOrgOfficeLocations([]);
      return;
    }
    try {
      const bundle = await listProjectsBundle(
        false,
        userAssignedOrganizationIds,
        userAssignedProjectIds,
        tenantAdminUid
      );
      setProjects(Array.isArray(bundle.projects) ? bundle.projects : []);
      setProjectLocations(Array.isArray(bundle.locations) ? bundle.locations : []);
    } catch {
      // Non-blocking refresh
    }
  }, [profile, tenantAdminUid, userAssignedOrganizationIds, userAssignedProjectIds]);

  useEffect(() => {
    if (!profile || !tenantAdminUid) {
      setRawOrganizations([]);
      setRawOffices([]);
      setProjects([]);
      setProjectLocations([]);
      setLocationDirectory([]);
      setOrgOfficeLocations([]);
      setDropdownOptions([]);
      setSelectedOrgIdState('ALL');
      setSelectedProjectIdState('ALL');
      return;
    }

    // Reset tenant-scoped state immediately on account/tenant switch so no data leaks across Admins
    setRawOrganizations([]);
    setRawOffices([]);
    setProjects([]);
    setProjectLocations([]);
    setLocationDirectory([]);
    setOrgOfficeLocations([]);
    setDropdownOptions(loadLocalDropdownFallback(tenantAdminUid));
    setSelectedOrgIdState(loadStoredActiveOrgId(tenantAdminUid));
    setSelectedProjectIdState(loadStoredActiveProjectId(tenantAdminUid));

    void refreshConfig();

    const unsubOrgs = subscribeOrganizations(
      tenantAdminUid,
      (orgs) => setRawOrganizations(orgs),
      () => {
        // Non-blocking if organizations collection rules not yet updated on default DB
      }
    );

    const unsubOffices = subscribeOffices(
      tenantAdminUid,
      (list) => setRawOffices(list),
      () => {
        // Non-blocking
      }
    );

    const unsubProjects = subscribeProjects(
      (projs) => {
        setProjects(projs);
        // Also refresh locations when project list updates
        void listProjectsBundle(
          false,
          userAssignedOrganizationIds,
          userAssignedProjectIds,
          tenantAdminUid
        )
          .then((b) => setProjectLocations(Array.isArray(b.locations) ? b.locations : []))
          .catch(() => {});
      },
      () => {},
      userAssignedOrganizationIds,
      userAssignedProjectIds,
      tenantAdminUid
    );

    const unsubDropdowns = subscribeDropdownOptions(
      tenantAdminUid,
      (opts) => {
        if (!isStaleClusterCleanupDone()) {
          const stale = opts.filter(isStaleClusterOption);
          const cleaned = opts.filter((o) => !isStaleClusterOption(o));
          setDropdownOptions(cleaned);
          saveLocalDropdownFallback(tenantAdminUid, cleaned);

          if (stale.length === 0) {
            markStaleClusterCleanupDone();
          } else if (canManageDropdowns) {
            void Promise.allSettled(
              stale.map((item) =>
                item.id.startsWith('local_')
                  ? Promise.resolve(true)
                  : deleteDropdownOptionRecord(item.id)
              )
            ).then(() => {
              markStaleClusterCleanupDone();
            });
          }
          return;
        }
        setDropdownOptions(opts);
        saveLocalDropdownFallback(tenantAdminUid, opts);
      },
      () => {
        // Keep local fallback options available if API sync is temporarily unavailable
      }
    );

    const unsubLocationDirectory = subscribeLocationDirectory(
      tenantAdminUid,
      (entries) => setLocationDirectory(entries),
      () => {
        // Non-blocking if location_directory rules are pending deployment
      }
    );

    const unsubOrgOfficeLocations = subscribeOrgOfficeLocations(
      tenantAdminUid,
      (entries) => setOrgOfficeLocations(entries),
      () => {
        // Non-blocking
      }
    );

    return () => {
      unsubOrgs();
      unsubOffices();
      unsubProjects();
      unsubDropdowns();
      unsubLocationDirectory();
      unsubOrgOfficeLocations();
    };
  }, [
    profile,
    tenantAdminUid,
    canManageDropdowns,
    refreshConfig,
    userAssignedOrganizationIds,
    userAssignedProjectIds,
  ]);

  const getCustomOptionsForField = useCallback(
    (fieldKey: string) =>
      dropdownOptions.filter((o) => o.fieldKey === fieldKey),
    [dropdownOptions]
  );

  const getOptions = useCallback(
    (fieldKey: string, defaults: string[] = []): string[] => {
      const custom = dropdownOptions
        .filter((o) => o.fieldKey === fieldKey)
        .map((o) => o.value);
      return dedupeStrings([...defaults, ...custom]);
    },
    [dropdownOptions]
  );

  const addDropdownOption = useCallback(
    async (fieldKey: string, rawValue: string): Promise<boolean> => {
      if (!profile || !tenantAdminUid || !canManageDropdowns) return false;
      const clean = rawValue.trim();
      if (!clean) return false;

      const existsAlready = dropdownOptions.some(
        (o) =>
          o.fieldKey === fieldKey &&
          o.value.trim().toLowerCase() === clean.toLowerCase()
      );
      if (existsAlready) return true;

      try {
        const created = await addDropdownOptionRecord({
          ownerAdminUid: tenantAdminUid,
          fieldKey,
          value: clean,
          createdByUid: profile.uid,
          createdByEmail: profile.email,
          createdByRole: profile.role,
        });
        setDropdownOptions((prev) => {
          const next = prev.some((x) => x.id === created.id)
            ? prev
            : [...prev, created];
          saveLocalDropdownFallback(tenantAdminUid, next);
          return next;
        });
        return true;
      } catch {
        // Graceful local fallback if rules deployment on (default) DB is pending
        const localRecord: DropdownOptionRecord = {
          id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ownerAdminUid: tenantAdminUid,
          fieldKey,
          value: clean,
          createdByUid: profile.uid,
          createdByEmail: profile.email,
          createdByRole: profile.role,
          createdAt: new Date().toISOString(),
        };
        setDropdownOptions((prev) => {
          const next = [...prev, localRecord];
          saveLocalDropdownFallback(tenantAdminUid, next);
          return next;
        });
        return true;
      }
    },
    [profile, tenantAdminUid, canManageDropdowns, dropdownOptions]
  );

  const removeDropdownOption = useCallback(
    async (id: string): Promise<boolean> => {
      if (!profile || !tenantAdminUid || !canManageDropdowns) return false;
      try {
        if (!id.startsWith('local_')) {
          await deleteDropdownOptionRecord(id);
        }
      } catch {
        // Proceed with local cleanup
      }
      setDropdownOptions((prev) => {
        const next = prev.filter((o) => o.id !== id);
        saveLocalDropdownFallback(tenantAdminUid, next);
        return next;
      });
      return true;
    },
    [profile, tenantAdminUid, canManageDropdowns]
  );

  const orderedLocationDirectory = useMemo(
    () => sortByEntryOrder(locationDirectory),
    [locationDirectory]
  );

  const orderedProjectLocations = useMemo(
    () => sortByEntryOrder(projectLocations),
    [projectLocations]
  );

  const orderedProjects = useMemo(() => sortByEntryOrder(projects), [projects]);

  const orderedOrganizations = useMemo(
    () => sortByEntryOrder(organizations),
    [organizations]
  );

  const allStates = useMemo(
    () =>
      dedupeStrings([
        ...orderedLocationDirectory.map((l) => l.stateName),
        ...orderedProjectLocations.map((l) => l.stateName),
        ...orderedProjects.map((p) => p.stateName),
        ...orderedOrganizations.map((o) => o.stateName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'state_name')
          .map((d) => d.value),
      ]),
    [
      orderedLocationDirectory,
      orderedProjectLocations,
      orderedProjects,
      orderedOrganizations,
      dropdownOptions,
    ]
  );

  const allDistricts = useMemo(
    () =>
      dedupeStrings([
        ...orderedLocationDirectory.map((l) => l.districtName),
        ...orderedProjectLocations.map((l) => l.districtName),
        ...orderedProjects.map((p) => p.districtName),
        ...orderedOrganizations.map((o) => o.districtName),
        ...dropdownOptions
          .filter(
            (d) =>
              d.fieldKey === 'district_name' ||
              d.fieldKey.startsWith('district_name::') ||
              d.fieldKey === 'hq_district_name' ||
              d.fieldKey.startsWith('hq_district_name::')
          )
          .map((d) => d.value),
      ]),
    [
      orderedLocationDirectory,
      orderedProjectLocations,
      orderedProjects,
      orderedOrganizations,
      dropdownOptions,
    ]
  );

  const allTehsils = useMemo(
    () =>
      dedupeStrings([
        ...orderedLocationDirectory.map((l) => l.tehsilName),
        ...orderedProjectLocations.map((l) => l.tehsil),
        ...orderedProjects.map((p) => p.tehsil),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'tehsil_name')
          .map((d) => d.value),
      ]),
    [orderedLocationDirectory, orderedProjectLocations, orderedProjects, dropdownOptions]
  );

  const allBlocks = useMemo(
    () =>
      dedupeStrings([
        ...orderedLocationDirectory.map((l) => l.blockName),
        ...orderedProjectLocations.map((l) => l.block),
        ...orderedProjects.map((p) => p.blockName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'block_name')
          .map((d) => d.value),
      ]),
    [orderedLocationDirectory, orderedProjectLocations, orderedProjects, dropdownOptions]
  );

  const allClusters = useMemo(
    () =>
      dedupeStrings([
        ...orderedLocationDirectory.map((l) => l.clusterName),
        ...orderedProjectLocations.map((l) => l.cluster),
        ...orderedProjects.map((p) => p.clusterName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'cluster_name')
          .map((d) => d.value),
      ]),
    [orderedLocationDirectory, orderedProjectLocations, orderedProjects, dropdownOptions]
  );

  const allVillages = useMemo(
    () =>
      dedupeStrings([
        ...orderedLocationDirectory.map((l) => l.villageName),
        ...orderedProjectLocations.map((l) => l.village),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'village_name')
          .map((d) => d.value),
      ]),
    [orderedLocationDirectory, orderedProjectLocations, dropdownOptions]
  );

  const allGramPanchayats = useMemo(
    () =>
      dedupeStrings([
        ...orderedLocationDirectory.map((l) => l.gramPanchayat),
        ...orderedProjectLocations.map((l) => l.gramPanchayat),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'gram_panchayat')
          .map((d) => d.value),
      ]),
    [orderedLocationDirectory, orderedProjectLocations, dropdownOptions]
  );

  const value: PortalConfigContextValue = {
    organizations,
    offices,
    scopedOffices,
    projects,
    projectLocations,
    scopedProjects,
    scopedProjectLocations,
    userAssignedOrganizationIds,
    activeOrganizationId,
    activeOrganization,
    isOrganizationLocked,
    setActiveOrganizationId,
    userAssignedProjectIds,
    activeProjectId,
    activeProject,
    isProjectLocked,
    setActiveProjectId,
    locationDirectory,
    orgOfficeLocations,
    dropdownOptions,
    canManageDropdowns,
    refreshConfig,
    getOptions,
    getCustomOptionsForField,
    addDropdownOption,
    removeDropdownOption,
    allStates,
    allDistricts,
    allTehsils,
    allBlocks,
    allClusters,
    allVillages,
    allGramPanchayats,
  };

  return (
    <PortalConfigContext.Provider value={value}>
      {children}
    </PortalConfigContext.Provider>
  );
}

export function usePortalConfig(): PortalConfigContextValue {
  const ctx = useContext(PortalConfigContext);
  if (!ctx) {
    throw new Error('usePortalConfig must be used inside PortalConfigProvider');
  }
  return ctx;
}
