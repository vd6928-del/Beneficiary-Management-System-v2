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
  VILLAGES,
  type DropdownOptionRecord,
  type LocationDirectoryEntry,
  type OrganizationRecord,
  type ProjectLocation,
  type ProjectRecord,
} from '../types';
import { subscribeOrganizations } from '../db/organizations';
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

const LOCAL_DROPDOWN_FALLBACK_KEY = 'cra_portal_custom_dropdown_options_v1';
const ACTIVE_ORG_STORAGE_KEY = 'cra_active_organization_id_v1';
const ACTIVE_PROJECT_STORAGE_KEY = 'cra_active_project_id_v1';
const STALE_CLUSTER_CLEANUP_KEY = 'cra_cleanup_cluster_indore_ratlam_v1';
const STALE_CLUSTER_VALUES = new Set(['indore', 'ratlam']);

function loadStoredActiveOrgId(): string {
  try {
    const val = localStorage.getItem(ACTIVE_ORG_STORAGE_KEY);
    return val && val.trim() ? val.trim() : 'ALL';
  } catch {
    return 'ALL';
  }
}

function saveStoredActiveOrgId(orgId: string): void {
  try {
    localStorage.setItem(ACTIVE_ORG_STORAGE_KEY, orgId);
  } catch {
    // Ignore storage errors
  }
}

function loadStoredActiveProjectId(): string {
  try {
    const val = localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY);
    return val && val.trim() ? val.trim() : 'ALL';
  } catch {
    return 'ALL';
  }
}

function saveStoredActiveProjectId(projectId: string): void {
  try {
    localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, projectId);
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
  projects: ProjectRecord[];
  projectLocations: ProjectLocation[];
  scopedProjects: ProjectRecord[];
  scopedProjectLocations: ProjectLocation[];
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

function loadLocalDropdownFallback(): DropdownOptionRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_DROPDOWN_FALLBACK_KEY);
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

function saveLocalDropdownFallback(list: DropdownOptionRecord[]) {
  try {
    localStorage.setItem(LOCAL_DROPDOWN_FALLBACK_KEY, JSON.stringify(list));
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
  const [rawOrganizations, setRawOrganizations] = useState<OrganizationRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [projectLocations, setProjectLocations] = useState<ProjectLocation[]>([]);
  const [locationDirectory, setLocationDirectory] = useState<LocationDirectoryEntry[]>([]);
  const [dropdownOptions, setDropdownOptions] = useState<DropdownOptionRecord[]>(() =>
    loadLocalDropdownFallback()
  );
  const [selectedOrgIdState, setSelectedOrgIdState] = useState<string>(() =>
    loadStoredActiveOrgId()
  );
  const [selectedProjectIdState, setSelectedProjectIdState] = useState<string>(() =>
    loadStoredActiveProjectId()
  );

  const lockedOrganizationId = useMemo(() => {
    if (!profile || profile.role === 'admin') return null;
    const assigned = typeof profile.organizationId === 'string' ? profile.organizationId.trim() : '';
    return assigned.length > 0 ? assigned : null;
  }, [profile]);

  const userAssignedProjectIds = useMemo(() => {
    if (!profile || profile.role === 'admin') return null;
    const ids = Array.isArray(profile.assignedProjectIds)
      ? profile.assignedProjectIds.filter((id) => typeof id === 'string' && id.trim().length > 0)
      : [];
    return ids.length > 0 ? ids : null;
  }, [profile]);

  const isOrganizationLocked = Boolean(lockedOrganizationId);

  const organizations = useMemo(() => {
    if (!lockedOrganizationId) return rawOrganizations;
    return rawOrganizations.filter((o) => o.id === lockedOrganizationId);
  }, [rawOrganizations, lockedOrganizationId]);

  const activeOrganizationId = useMemo(() => {
    if (lockedOrganizationId) return lockedOrganizationId;
    if (selectedOrgIdState === 'ALL') return 'ALL';
    if (rawOrganizations.length > 0 && !rawOrganizations.some((o) => o.id === selectedOrgIdState)) {
      return 'ALL';
    }
    return selectedOrgIdState;
  }, [lockedOrganizationId, selectedOrgIdState, rawOrganizations]);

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
            stateName: profile.stateName || 'Madhya Pradesh',
            districtName: profile.districtName || 'Mandla',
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
      saveStoredActiveOrgId(clean);
      // Reset project selection when switching organizations so records never bleed across orgs
      setSelectedProjectIdState('ALL');
      saveStoredActiveProjectId('ALL');
    },
    [lockedOrganizationId]
  );

  const scopedProjects = useMemo(() => {
    let list = projects;
    if (userAssignedProjectIds) {
      const allowedSet = new Set(userAssignedProjectIds);
      list = list.filter((p) => allowedSet.has(p.id));
    }
    if (activeOrganizationId !== 'ALL') {
      list = list.filter((p) => p.organizationId === activeOrganizationId);
    }
    return list;
  }, [projects, activeOrganizationId, userAssignedProjectIds]);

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
      saveStoredActiveProjectId(clean);
    },
    [lockedSingleProjectId]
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

  const canManageDropdowns = Boolean(
    profile &&
      (profile.role === 'admin' ||
        profile.role === 'project_manager' ||
        profile.role === 'state_incharge')
  );

  const refreshConfig = useCallback(async () => {
    if (!profile) {
      setRawOrganizations([]);
      setProjects([]);
      setProjectLocations([]);
      setLocationDirectory([]);
      return;
    }
    try {
      const bundle = await listProjectsBundle(
        false,
        lockedOrganizationId,
        userAssignedProjectIds
      );
      setProjects(Array.isArray(bundle.projects) ? bundle.projects : []);
      setProjectLocations(Array.isArray(bundle.locations) ? bundle.locations : []);
    } catch {
      // Non-blocking refresh
    }
  }, [profile, lockedOrganizationId, userAssignedProjectIds]);

  useEffect(() => {
    if (!profile) {
      setRawOrganizations([]);
      setProjects([]);
      setProjectLocations([]);
      setLocationDirectory([]);
      return;
    }

    void refreshConfig();

    const unsubOrgs = subscribeOrganizations(
      (orgs) => setRawOrganizations(orgs),
      () => {
        // Non-blocking if organizations collection rules not yet updated on default DB
      }
    );

    const unsubProjects = subscribeProjects(
      (projs) => {
        setProjects(projs);
        // Also refresh locations when project list updates
        void listProjectsBundle(false, lockedOrganizationId, userAssignedProjectIds)
          .then((b) => setProjectLocations(Array.isArray(b.locations) ? b.locations : []))
          .catch(() => {});
      },
      () => {},
      lockedOrganizationId,
      userAssignedProjectIds
    );

    const unsubDropdowns = subscribeDropdownOptions(
      (opts) => {
        if (!isStaleClusterCleanupDone()) {
          const stale = opts.filter(isStaleClusterOption);
          const cleaned = opts.filter((o) => !isStaleClusterOption(o));
          setDropdownOptions(cleaned);
          saveLocalDropdownFallback(cleaned);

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
        saveLocalDropdownFallback(opts);
      },
      () => {
        // Keep local fallback options available if Firestore rules are pending deployment
      }
    );

    const unsubLocationDirectory = subscribeLocationDirectory(
      (entries) => setLocationDirectory(entries),
      () => {
        // Non-blocking if location_directory rules are pending deployment
      }
    );

    return () => {
      unsubOrgs();
      unsubProjects();
      unsubDropdowns();
      unsubLocationDirectory();
    };
  }, [profile, canManageDropdowns, refreshConfig, lockedOrganizationId, userAssignedProjectIds]);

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
      if (!profile || !canManageDropdowns) return false;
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
          saveLocalDropdownFallback(next);
          return next;
        });
        return true;
      } catch {
        // Graceful local fallback if rules deployment on (default) DB is pending
        const localRecord: DropdownOptionRecord = {
          id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          fieldKey,
          value: clean,
          createdByUid: profile.uid,
          createdByEmail: profile.email,
          createdByRole: profile.role,
          createdAt: new Date().toISOString(),
        };
        setDropdownOptions((prev) => {
          const next = [...prev, localRecord];
          saveLocalDropdownFallback(next);
          return next;
        });
        return true;
      }
    },
    [profile, canManageDropdowns, dropdownOptions]
  );

  const removeDropdownOption = useCallback(
    async (id: string): Promise<boolean> => {
      if (!profile || !canManageDropdowns) return false;
      try {
        if (!id.startsWith('local_')) {
          await deleteDropdownOptionRecord(id);
        }
      } catch {
        // Proceed with local cleanup
      }
      setDropdownOptions((prev) => {
        const next = prev.filter((o) => o.id !== id);
        saveLocalDropdownFallback(next);
        return next;
      });
      return true;
    },
    [profile, canManageDropdowns]
  );

  const allStates = useMemo(
    () =>
      dedupeStrings([
        'Madhya Pradesh',
        ...organizations.map((o) => o.stateName),
        ...projects.map((p) => p.stateName),
        ...locationDirectory.map((l) => l.stateName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'state_name')
          .map((d) => d.value),
      ]),
    [organizations, projects, locationDirectory, dropdownOptions]
  );

  const allDistricts = useMemo(
    () =>
      dedupeStrings([
        'Mandla',
        ...organizations.map((o) => o.districtName),
        ...projects.map((p) => p.districtName),
        ...locationDirectory.map((l) => l.districtName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'district_name')
          .map((d) => d.value),
      ]),
    [organizations, projects, locationDirectory, dropdownOptions]
  );

  const allTehsils = useMemo(
    () =>
      dedupeStrings([
        'Ghughri',
        'Mandla',
        'Bichhiya',
        'Niwas',
        'Nainpur',
        ...projects.map((p) => p.tehsil),
        ...projectLocations.map((l) => l.tehsil),
        ...locationDirectory.map((l) => l.tehsilName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'tehsil_name')
          .map((d) => d.value),
      ]),
    [projects, projectLocations, locationDirectory, dropdownOptions]
  );

  const allBlocks = useMemo(
    () =>
      dedupeStrings([
        'Ghughri',
        'Mandla',
        'Bichhiya',
        'Mawai',
        'Narayanganj',
        ...projects.map((p) => p.blockName),
        ...projectLocations.map((l) => l.block),
        ...locationDirectory.map((l) => l.blockName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'block_name')
          .map((d) => d.value),
      ]),
    [projects, projectLocations, locationDirectory, dropdownOptions]
  );

  const allClusters = useMemo(
    () =>
      dedupeStrings([
        'Cluster-A',
        'Cluster-B',
        'Cluster-C',
        ...projects.map((p) => p.clusterName),
        ...projectLocations.map((l) => l.cluster),
        ...locationDirectory.map((l) => l.clusterName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'cluster_name')
          .map((d) => d.value),
      ]),
    [projects, projectLocations, locationDirectory, dropdownOptions]
  );

  const allVillages = useMemo(
    () =>
      dedupeStrings([
        ...VILLAGES,
        ...projectLocations.map((l) => l.village),
        ...locationDirectory.map((l) => l.villageName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'village_name')
          .map((d) => d.value),
      ]),
    [projectLocations, locationDirectory, dropdownOptions]
  );

  const allGramPanchayats = useMemo(
    () =>
      dedupeStrings([
        ...projectLocations.map((l) => l.gramPanchayat),
        ...locationDirectory.map((l) => l.gramPanchayat),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'gram_panchayat')
          .map((d) => d.value),
      ]),
    [projectLocations, locationDirectory, dropdownOptions]
  );

  const value: PortalConfigContextValue = {
    organizations,
    projects,
    projectLocations,
    scopedProjects,
    scopedProjectLocations,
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
