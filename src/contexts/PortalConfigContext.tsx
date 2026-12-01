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

const LOCAL_DROPDOWN_FALLBACK_KEY = 'cra_portal_custom_dropdown_options_v1';

interface PortalConfigContextValue {
  organizations: OrganizationRecord[];
  projects: ProjectRecord[];
  projectLocations: ProjectLocation[];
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
    return Array.isArray(parsed) ? parsed : [];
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
  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [projectLocations, setProjectLocations] = useState<ProjectLocation[]>([]);
  const [dropdownOptions, setDropdownOptions] = useState<DropdownOptionRecord[]>(() =>
    loadLocalDropdownFallback()
  );

  const canManageDropdowns = Boolean(
    profile &&
      (profile.role === 'admin' ||
        profile.role === 'project_manager' ||
        profile.role === 'state_incharge')
  );

  const refreshConfig = useCallback(async () => {
    if (!profile) {
      setOrganizations([]);
      setProjects([]);
      setProjectLocations([]);
      return;
    }
    try {
      const bundle = await listProjectsBundle(false);
      setProjects(Array.isArray(bundle.projects) ? bundle.projects : []);
      setProjectLocations(Array.isArray(bundle.locations) ? bundle.locations : []);
    } catch {
      // Non-blocking refresh
    }
  }, [profile]);

  useEffect(() => {
    if (!profile) {
      setOrganizations([]);
      setProjects([]);
      setProjectLocations([]);
      return;
    }

    void refreshConfig();

    const unsubOrgs = subscribeOrganizations(
      (orgs) => setOrganizations(orgs),
      () => {
        // Non-blocking if organizations collection rules not yet updated on default DB
      }
    );

    const unsubProjects = subscribeProjects(
      (projs) => {
        setProjects(projs);
        // Also refresh locations when project list updates
        void listProjectsBundle(false)
          .then((b) => setProjectLocations(Array.isArray(b.locations) ? b.locations : []))
          .catch(() => {});
      },
      () => {}
    );

    const unsubDropdowns = subscribeDropdownOptions(
      (opts) => {
        setDropdownOptions(opts);
        saveLocalDropdownFallback(opts);
      },
      () => {
        // Keep local fallback options available if Firestore rules are pending deployment
      }
    );

    return () => {
      unsubOrgs();
      unsubProjects();
      unsubDropdowns();
    };
  }, [profile, refreshConfig]);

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
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'state_name')
          .map((d) => d.value),
      ]),
    [organizations, projects, dropdownOptions]
  );

  const allDistricts = useMemo(
    () =>
      dedupeStrings([
        'Mandla',
        ...organizations.map((o) => o.districtName),
        ...projects.map((p) => p.districtName),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'district_name')
          .map((d) => d.value),
      ]),
    [organizations, projects, dropdownOptions]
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
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'tehsil_name')
          .map((d) => d.value),
      ]),
    [projects, projectLocations, dropdownOptions]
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
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'block_name')
          .map((d) => d.value),
      ]),
    [projects, projectLocations, dropdownOptions]
  );

  const allClusters = useMemo(
    () =>
      dedupeStrings([
        'Cluster-A',
        'Cluster-B',
        'Cluster-C',
        ...projects.map((p) => p.clusterName),
        ...projectLocations.map((l) => l.cluster),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'cluster_name')
          .map((d) => d.value),
      ]),
    [projects, projectLocations, dropdownOptions]
  );

  const allVillages = useMemo(
    () =>
      dedupeStrings([
        ...VILLAGES,
        ...projectLocations.map((l) => l.village),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'village_name')
          .map((d) => d.value),
      ]),
    [projectLocations, dropdownOptions]
  );

  const allGramPanchayats = useMemo(
    () =>
      dedupeStrings([
        ...projectLocations.map((l) => l.gramPanchayat),
        ...dropdownOptions
          .filter((d) => d.fieldKey === 'gram_panchayat')
          .map((d) => d.value),
      ]),
    [projectLocations, dropdownOptions]
  );

  const value: PortalConfigContextValue = {
    organizations,
    projects,
    projectLocations,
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
