/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
  LocationDirectoryEntry,
  OrganizationRecord,
  ProjectLocation,
  ProjectRecord,
} from '../types';

/**
 * Unified 8-level linked geographic node:
 * Organization -> Project -> (State ->) District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
 */
export interface LinkedGeoNode {
  organizationId: string;
  organizationName: string;
  projectId: string;
  projectName: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  villageName: string;
  createdAt?: string;
}

export interface GeoHierarchyState {
  organizationId: string;
  organizationName: string;
  projectId: string;
  projectName: string;
  stateName: string;
  districtName: string;
  tehsilName: string;
  blockName: string;
  clusterName: string;
  gramPanchayat: string;
  villageName: string;
}

export type GeoHierarchyField =
  | 'organizationId'
  | 'projectId'
  | 'stateName'
  | 'districtName'
  | 'tehsilName'
  | 'blockName'
  | 'clusterName'
  | 'gramPanchayat'
  | 'villageName';

export interface CascadedGeoOptions {
  projects: ProjectRecord[];
  states: string[];
  districts: string[];
  tehsils: string[];
  blocks: string[];
  clusters: string[];
  gramPanchayats: string[];
  villages: string[];
}

export function normGeo(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function sameGeo(a: string | undefined | null, b: string | undefined | null): boolean {
  return normGeo(a) === normGeo(b);
}

/**
 * Deduplicates non-empty strings while strictly preserving entry (insertion) order.
 */
export function dedupeInEntryOrder(
  values: Array<string | undefined | null>,
  includeCurrent?: string
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const clean = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  const cur = String(includeCurrent || '').trim().replace(/\s+/g, ' ');
  if (cur && !seen.has(cur.toLowerCase())) {
    out.push(cur);
  }
  return out;
}

/**
 * Orders records chronologically (oldest first = exact entry order).
 * Firestore subscriptions typically return newest-first (`desc`), so sorting ascending by
 * `createdAt` guarantees dropdowns appear in the exact order entries were made.
 */
export function sortByEntryOrder<T extends { createdAt?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    if (Number.isNaN(ta) || Number.isNaN(tb) || ta === tb) return 0;
    return ta - tb;
  });
}

/**
 * Builds the authoritative linked hierarchy nodes connecting:
 * Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
 * Strictly preserving entry order.
 */
export function buildLinkedGeoNodes(params: {
  organizations: OrganizationRecord[];
  projects: ProjectRecord[];
  projectLocations: ProjectLocation[];
  locationDirectory: LocationDirectoryEntry[];
  allowedVillages?: string[] | null;
}): LinkedGeoNode[] {
  const orderedOrgs = sortByEntryOrder(params.organizations);
  const orderedProjects = sortByEntryOrder(params.projects);
  const orderedProjectLocs = sortByEntryOrder(params.projectLocations);
  const orderedDirectory = sortByEntryOrder(params.locationDirectory);

  const orgMap = new Map<string, OrganizationRecord>();
  for (const o of orderedOrgs) orgMap.set(o.id, o);

  const allowedVillageSet =
    params.allowedVillages && params.allowedVillages.length > 0
      ? new Set(params.allowedVillages.map((v) => normGeo(v)).filter(Boolean))
      : null;

  const isVillageAllowed = (village: string): boolean => {
    if (!allowedVillageSet || !village.trim()) return true;
    return allowedVillageSet.has(normGeo(village));
  };

  // Index Location Directory entries by normalized village for enriching legacy ProjectLocations
  const dirByVillage = new Map<string, LocationDirectoryEntry[]>();
  for (const entry of orderedDirectory) {
    const vk = normGeo(entry.villageName);
    if (!vk) continue;
    const list = dirByVillage.get(vk) || [];
    list.push(entry);
    dirByVillage.set(vk, list);
  }

  const nodes: LinkedGeoNode[] = [];
  const locsByProject = new Map<string, ProjectLocation[]>();
  for (const loc of orderedProjectLocs) {
    const list = locsByProject.get(loc.projectId) || [];
    list.push(loc);
    locsByProject.set(loc.projectId, list);
  }

  for (const proj of orderedProjects) {
    const org = proj.organizationId ? orgMap.get(proj.organizationId) : undefined;
    const orgId = proj.organizationId || org?.id || '';
    const orgName = proj.organizationName || org?.name || '';
    const projLocs = locsByProject.get(proj.id) || [];

    if (projLocs.length > 0) {
      for (const loc of projLocs) {
        if (!isVillageAllowed(loc.village)) continue;
        const dirCandidates = dirByVillage.get(normGeo(loc.village)) || [];
        const matchedDir =
          dirCandidates.find(
            (d) =>
              (!loc.tehsil || sameGeo(d.tehsilName, loc.tehsil)) &&
              (!loc.block || sameGeo(d.blockName, loc.block)) &&
              (!loc.cluster || sameGeo(d.clusterName, loc.cluster))
          ) || dirCandidates[0];

        nodes.push({
          organizationId: orgId,
          organizationName: orgName,
          projectId: proj.id,
          projectName: proj.name,
          stateName:
            loc.stateName?.trim() ||
            matchedDir?.stateName ||
            proj.stateName ||
            org?.stateName ||
            '',
          districtName:
            loc.districtName?.trim() ||
            matchedDir?.districtName ||
            proj.districtName ||
            org?.districtName ||
            '',
          tehsilName: loc.tehsil || matchedDir?.tehsilName || proj.tehsil || '',
          blockName: loc.block || matchedDir?.blockName || proj.blockName || '',
          clusterName: loc.cluster || matchedDir?.clusterName || proj.clusterName || '',
          gramPanchayat: loc.gramPanchayat || matchedDir?.gramPanchayat || '',
          villageName: loc.village || '',
          createdAt: loc.createdAt || proj.createdAt,
        });
      }
    } else {
      // Project has no explicit assigned villages yet -> link matching Location Directory entries
      // for that Project's District/State (and Tehsil/Block/Cluster if configured on the project)
      const matchingDir = orderedDirectory.filter((d) => {
        if (!isVillageAllowed(d.villageName)) return false;
        if (proj.stateName && d.stateName && !sameGeo(d.stateName, proj.stateName)) {
          return false;
        }
        if (proj.districtName && d.districtName && !sameGeo(d.districtName, proj.districtName)) {
          return false;
        }
        if (proj.tehsil && d.tehsilName && !sameGeo(d.tehsilName, proj.tehsil)) {
          return false;
        }
        if (proj.blockName && d.blockName && !sameGeo(d.blockName, proj.blockName)) {
          return false;
        }
        if (proj.clusterName && d.clusterName && !sameGeo(d.clusterName, proj.clusterName)) {
          return false;
        }
        return true;
      });

      if (matchingDir.length > 0) {
        for (const d of matchingDir) {
          nodes.push({
            organizationId: orgId,
            organizationName: orgName,
            projectId: proj.id,
            projectName: proj.name,
            stateName: d.stateName || proj.stateName || org?.stateName || '',
            districtName: d.districtName || proj.districtName || org?.districtName || '',
            tehsilName: d.tehsilName || proj.tehsil || '',
            blockName: d.blockName || proj.blockName || '',
            clusterName: d.clusterName || proj.clusterName || '',
            gramPanchayat: d.gramPanchayat || '',
            villageName: d.villageName || '',
            createdAt: d.createdAt || proj.createdAt,
          });
        }
      } else {
        // Still expose the Project's own linked State/District/Tehsil/Block/Cluster
        nodes.push({
          organizationId: orgId,
          organizationName: orgName,
          projectId: proj.id,
          projectName: proj.name,
          stateName: proj.stateName || org?.stateName || '',
          districtName: proj.districtName || org?.districtName || '',
          tehsilName: proj.tehsil || '',
          blockName: proj.blockName || '',
          clusterName: proj.clusterName || '',
          gramPanchayat: '',
          villageName: '',
          createdAt: proj.createdAt,
        });
      }
    }
  }

  // If no projects exist yet (or to support browsing Location Directory when no project is picked),
  // append Location Directory entries not already covered when projectId is empty
  if (nodes.length === 0) {
    for (const d of orderedDirectory) {
      if (!isVillageAllowed(d.villageName)) continue;
      nodes.push({
        organizationId: '',
        organizationName: '',
        projectId: '',
        projectName: '',
        stateName: d.stateName || '',
        districtName: d.districtName || '',
        tehsilName: d.tehsilName || '',
        blockName: d.blockName || '',
        clusterName: d.clusterName || '',
        gramPanchayat: d.gramPanchayat || '',
        villageName: d.villageName || '',
        createdAt: d.createdAt,
      });
    }
  }

  return nodes;
}

/**
 * Computes strictly cascaded dropdown lists at every level of the 8-level chain:
 * Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
 */
export function getCascadedGeoOptions(params: {
  nodes: LinkedGeoNode[];
  projects: ProjectRecord[];
  locationDirectory: LocationDirectoryEntry[];
  selection: Partial<GeoHierarchyState>;
  allowedVillages?: string[] | null;
}): CascadedGeoOptions {
  const orderedProjects = sortByEntryOrder(params.projects);
  const sel = params.selection;

  const filteredProjects = sel.organizationId
    ? orderedProjects.filter((p) => p.organizationId === sel.organizationId)
    : orderedProjects;

  const byOrg = sel.organizationId
    ? params.nodes.filter((n) => !n.organizationId || n.organizationId === sel.organizationId)
    : params.nodes;

  const byProject = sel.projectId
    ? byOrg.filter((n) => n.projectId === sel.projectId)
    : byOrg;

  // If a project is chosen and has nodes, strictly scope all lower levels to that project.
  // If no project/org nodes exist at all, gracefully fall back to Location Directory in entry order.
  const directoryNodesFallback: LinkedGeoNode[] =
    byProject.length > 0 || sel.projectId
      ? byProject
      : sortByEntryOrder(params.locationDirectory).map((d) => ({
          organizationId: '',
          organizationName: '',
          projectId: '',
          projectName: '',
          stateName: d.stateName,
          districtName: d.districtName,
          tehsilName: d.tehsilName,
          blockName: d.blockName,
          clusterName: d.clusterName,
          gramPanchayat: d.gramPanchayat,
          villageName: d.villageName,
          createdAt: d.createdAt,
        }));

  const states = dedupeInEntryOrder(
    directoryNodesFallback.map((n) => n.stateName),
    sel.stateName
  );

  const byState = sel.stateName
    ? directoryNodesFallback.filter(
        (n) => !n.stateName || sameGeo(n.stateName, sel.stateName)
      )
    : directoryNodesFallback;

  const districts = dedupeInEntryOrder(
    byState.map((n) => n.districtName),
    sel.districtName
  );

  const byDistrict = sel.districtName
    ? byState.filter((n) => sameGeo(n.districtName, sel.districtName))
    : byState;

  const tehsils = dedupeInEntryOrder(
    byDistrict.map((n) => n.tehsilName),
    sel.tehsilName
  );

  const byTehsil = sel.tehsilName
    ? byDistrict.filter((n) => sameGeo(n.tehsilName, sel.tehsilName))
    : byDistrict;

  const blocks = dedupeInEntryOrder(
    byTehsil.map((n) => n.blockName),
    sel.blockName
  );

  const byBlock = sel.blockName
    ? byTehsil.filter((n) => sameGeo(n.blockName, sel.blockName))
    : byTehsil;

  const clusters = dedupeInEntryOrder(
    byBlock.map((n) => n.clusterName),
    sel.clusterName
  );

  const byCluster = sel.clusterName
    ? byBlock.filter((n) => sameGeo(n.clusterName, sel.clusterName))
    : byBlock;

  const gramPanchayats = dedupeInEntryOrder(
    byCluster.map((n) => n.gramPanchayat),
    sel.gramPanchayat
  );

  const byGP = sel.gramPanchayat
    ? byCluster.filter((n) => sameGeo(n.gramPanchayat, sel.gramPanchayat))
    : byCluster;

  const allowedSet =
    params.allowedVillages && params.allowedVillages.length > 0
      ? new Set(params.allowedVillages.map((v) => normGeo(v)).filter(Boolean))
      : null;

  const rawVillages = byGP
    .map((n) => n.villageName)
    .filter((v) => !allowedSet || !v || allowedSet.has(normGeo(v)));

  const villages = dedupeInEntryOrder(rawVillages, sel.villageName);

  return {
    projects: filteredProjects,
    states,
    districts,
    tehsils,
    blocks,
    clusters,
    gramPanchayats,
    villages,
  };
}

/**
 * Applies a change at any level of the 8-level chain:
 * - Forward cascade: clears downstream selections that are no longer valid under the new parent,
 *   and auto-populates unambiguous single-match child values where helpful (e.g., Project -> State & District).
 * - Reverse auto-fill: picking a lower level (Village, GP, Cluster, Block, Tehsil, District)
 *   automatically fills its unambiguous parent(s) up the chain.
 */
export function applyGeoSelectionChange(params: {
  nodes: LinkedGeoNode[];
  organizations: OrganizationRecord[];
  projects: ProjectRecord[];
  locationDirectory: LocationDirectoryEntry[];
  current: GeoHierarchyState;
  field: GeoHierarchyField;
  nextValue: string;
  allowedVillages?: string[] | null;
}): GeoHierarchyState {
  const { nodes, organizations, projects, locationDirectory, current, field, nextValue, allowedVillages } =
    params;

  const next: GeoHierarchyState = { ...current };

  const pickSingle = (arr: string[]): string => (arr.length === 1 ? arr[0] : '');

  if (field === 'organizationId') {
    const org = organizations.find((o) => o.id === nextValue);
    next.organizationId = nextValue;
    next.organizationName = org?.name || '';

    const validProjects = nextValue
      ? projects.filter((p) => p.organizationId === nextValue)
      : projects;
    const keepsProj =
      next.projectId && validProjects.some((p) => p.id === next.projectId);
    if (!keepsProj) {
      if (validProjects.length === 1) {
        const onlyProj = validProjects[0];
        next.projectId = onlyProj.id;
        next.projectName = onlyProj.name;
      } else {
        next.projectId = '';
        next.projectName = '';
      }
    }
    next.stateName = org?.stateName || '';
    next.districtName = '';
    next.tehsilName = '';
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';

    const opts = getCascadedGeoOptions({
      nodes,
      projects,
      locationDirectory,
      selection: next,
      allowedVillages,
    });
    if (!next.stateName) next.stateName = pickSingle(opts.states);
    next.districtName = pickSingle(opts.districts);
    return next;
  }

  if (field === 'projectId') {
    const proj = projects.find((p) => p.id === nextValue);
    next.projectId = nextValue;
    next.projectName = proj?.name || '';
    if (proj?.organizationId) {
      const org = organizations.find((o) => o.id === proj.organizationId);
      next.organizationId = proj.organizationId;
      next.organizationName = proj.organizationName || org?.name || next.organizationName;
    }

    next.stateName = proj?.stateName || '';
    next.districtName = '';
    next.tehsilName = '';
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';

    const opts = getCascadedGeoOptions({
      nodes,
      projects,
      locationDirectory,
      selection: next,
      allowedVillages,
    });
    if (!next.stateName) next.stateName = pickSingle(opts.states);
    const singleDistrict = pickSingle(opts.districts);
    if (singleDistrict) {
      next.districtName = singleDistrict;
    } else if (
      proj?.districtName &&
      opts.districts.some((d) => sameGeo(d, proj.districtName))
    ) {
      next.districtName = proj.districtName;
    }

    // If the project has a single linked tehsil/block/cluster/GP/village, gently narrow down
    const afterDistOpts = getCascadedGeoOptions({
      nodes,
      projects,
      locationDirectory,
      selection: next,
      allowedVillages,
    });
    if (afterDistOpts.tehsils.length === 1) next.tehsilName = afterDistOpts.tehsils[0];
    return next;
  }

  if (field === 'stateName') {
    next.stateName = nextValue;
    next.districtName = '';
    next.tehsilName = '';
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';
    const opts = getCascadedGeoOptions({
      nodes,
      projects,
      locationDirectory,
      selection: next,
      allowedVillages,
    });
    next.districtName = pickSingle(opts.districts);
    return next;
  }

  if (field === 'districtName') {
    next.districtName = nextValue;
    next.tehsilName = '';
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';

    if (nextValue) {
      const matched = nodes.filter(
        (n) =>
          (!next.organizationId || !n.organizationId || n.organizationId === next.organizationId) &&
          (!next.projectId || n.projectId === next.projectId) &&
          sameGeo(n.districtName, nextValue)
      );
      if (!next.stateName) {
        const st = dedupeInEntryOrder(matched.map((m) => m.stateName));
        if (st.length === 1) next.stateName = st[0];
      }
      if (!next.projectId) {
        const pIds = dedupeInEntryOrder(matched.map((m) => m.projectId));
        if (pIds.length === 1) {
          const p = projects.find((x) => x.id === pIds[0]);
          if (p) {
            next.projectId = p.id;
            next.projectName = p.name;
            if (!next.organizationId && p.organizationId) {
              next.organizationId = p.organizationId;
              next.organizationName = p.organizationName || '';
            }
          }
        }
      }
    }
    return next;
  }

  if (field === 'tehsilName') {
    next.tehsilName = nextValue;
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';

    if (nextValue) {
      const matched = nodes.filter(
        (n) =>
          (!next.organizationId || !n.organizationId || n.organizationId === next.organizationId) &&
          (!next.projectId || n.projectId === next.projectId) &&
          (!next.districtName || sameGeo(n.districtName, next.districtName)) &&
          sameGeo(n.tehsilName, nextValue)
      );
      if (!next.districtName) {
        const d = dedupeInEntryOrder(matched.map((m) => m.districtName));
        if (d.length === 1) next.districtName = d[0];
      }
      if (!next.stateName) {
        const s = dedupeInEntryOrder(matched.map((m) => m.stateName));
        if (s.length === 1) next.stateName = s[0];
      }
      const b = dedupeInEntryOrder(matched.map((m) => m.blockName));
      if (b.length === 1) next.blockName = b[0];
    }
    return next;
  }

  if (field === 'blockName') {
    next.blockName = nextValue;
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';

    if (nextValue) {
      const matched = nodes.filter(
        (n) =>
          (!next.organizationId || !n.organizationId || n.organizationId === next.organizationId) &&
          (!next.projectId || n.projectId === next.projectId) &&
          (!next.districtName || sameGeo(n.districtName, next.districtName)) &&
          (!next.tehsilName || sameGeo(n.tehsilName, next.tehsilName)) &&
          sameGeo(n.blockName, nextValue)
      );
      if (!next.tehsilName) {
        const t = dedupeInEntryOrder(matched.map((m) => m.tehsilName));
        if (t.length === 1) next.tehsilName = t[0];
      }
      if (!next.districtName) {
        const d = dedupeInEntryOrder(matched.map((m) => m.districtName));
        if (d.length === 1) next.districtName = d[0];
      }
      if (!next.stateName) {
        const s = dedupeInEntryOrder(matched.map((m) => m.stateName));
        if (s.length === 1) next.stateName = s[0];
      }
      const c = dedupeInEntryOrder(matched.map((m) => m.clusterName));
      if (c.length === 1) next.clusterName = c[0];
    }
    return next;
  }

  if (field === 'clusterName') {
    next.clusterName = nextValue;
    next.gramPanchayat = '';
    next.villageName = '';

    if (nextValue) {
      const matched = nodes.filter(
        (n) =>
          (!next.organizationId || !n.organizationId || n.organizationId === next.organizationId) &&
          (!next.projectId || n.projectId === next.projectId) &&
          (!next.districtName || sameGeo(n.districtName, next.districtName)) &&
          (!next.tehsilName || sameGeo(n.tehsilName, next.tehsilName)) &&
          (!next.blockName || sameGeo(n.blockName, next.blockName)) &&
          sameGeo(n.clusterName, nextValue)
      );
      if (!next.blockName) {
        const b = dedupeInEntryOrder(matched.map((m) => m.blockName));
        if (b.length === 1) next.blockName = b[0];
      }
      if (!next.tehsilName) {
        const t = dedupeInEntryOrder(matched.map((m) => m.tehsilName));
        if (t.length === 1) next.tehsilName = t[0];
      }
      if (!next.districtName) {
        const d = dedupeInEntryOrder(matched.map((m) => m.districtName));
        if (d.length === 1) next.districtName = d[0];
      }
      if (!next.stateName) {
        const s = dedupeInEntryOrder(matched.map((m) => m.stateName));
        if (s.length === 1) next.stateName = s[0];
      }
      const gps = dedupeInEntryOrder(matched.map((m) => m.gramPanchayat));
      if (gps.length === 1) next.gramPanchayat = gps[0];
    }
    return next;
  }

  if (field === 'gramPanchayat') {
    next.gramPanchayat = nextValue;
    next.villageName = '';

    if (nextValue) {
      const matched = nodes.filter(
        (n) =>
          (!next.organizationId || !n.organizationId || n.organizationId === next.organizationId) &&
          (!next.projectId || n.projectId === next.projectId) &&
          (!next.districtName || sameGeo(n.districtName, next.districtName)) &&
          (!next.tehsilName || sameGeo(n.tehsilName, next.tehsilName)) &&
          (!next.blockName || sameGeo(n.blockName, next.blockName)) &&
          (!next.clusterName || sameGeo(n.clusterName, next.clusterName)) &&
          sameGeo(n.gramPanchayat, nextValue)
      );
      if (!next.clusterName) {
        const c = dedupeInEntryOrder(matched.map((m) => m.clusterName));
        if (c.length === 1) next.clusterName = c[0];
      }
      if (!next.blockName) {
        const b = dedupeInEntryOrder(matched.map((m) => m.blockName));
        if (b.length === 1) next.blockName = b[0];
      }
      if (!next.tehsilName) {
        const t = dedupeInEntryOrder(matched.map((m) => m.tehsilName));
        if (t.length === 1) next.tehsilName = t[0];
      }
      if (!next.districtName) {
        const d = dedupeInEntryOrder(matched.map((m) => m.districtName));
        if (d.length === 1) next.districtName = d[0];
      }
      if (!next.stateName) {
        const s = dedupeInEntryOrder(matched.map((m) => m.stateName));
        if (s.length === 1) next.stateName = s[0];
      }
      const vills = dedupeInEntryOrder(matched.map((m) => m.villageName));
      if (vills.length === 1) next.villageName = vills[0];
    }
    return next;
  }

  // field === 'villageName': auto-fill entire parent chain Village -> GP -> Cluster -> Block -> Tehsil -> District -> State -> Project -> Organization
  next.villageName = nextValue;
  if (nextValue) {
    const exact =
      nodes.find(
        (n) =>
          (!next.organizationId || !n.organizationId || n.organizationId === next.organizationId) &&
          (!next.projectId || n.projectId === next.projectId) &&
          (!next.districtName || sameGeo(n.districtName, next.districtName)) &&
          (!next.tehsilName || sameGeo(n.tehsilName, next.tehsilName)) &&
          (!next.blockName || sameGeo(n.blockName, next.blockName)) &&
          (!next.clusterName || sameGeo(n.clusterName, next.clusterName)) &&
          (!next.gramPanchayat || sameGeo(n.gramPanchayat, next.gramPanchayat)) &&
          sameGeo(n.villageName, nextValue)
      ) ||
      nodes.find(
        (n) =>
          (!next.projectId || n.projectId === next.projectId) &&
          sameGeo(n.villageName, nextValue)
      ) ||
      nodes.find((n) => sameGeo(n.villageName, nextValue));

    if (exact) {
      if (!next.organizationId && exact.organizationId) {
        next.organizationId = exact.organizationId;
        next.organizationName = exact.organizationName;
      }
      if (!next.projectId && exact.projectId) {
        next.projectId = exact.projectId;
        next.projectName = exact.projectName;
      }
      if (exact.stateName) next.stateName = exact.stateName;
      if (exact.districtName) next.districtName = exact.districtName;
      if (exact.tehsilName) next.tehsilName = exact.tehsilName;
      if (exact.blockName) next.blockName = exact.blockName;
      if (exact.clusterName) next.clusterName = exact.clusterName;
      if (exact.gramPanchayat) next.gramPanchayat = exact.gramPanchayat;
      next.villageName = exact.villageName;
    }
  }
  return next;
}
