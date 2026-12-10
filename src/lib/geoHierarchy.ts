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
 * Unified 9-level linked geographic node:
 * Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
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

export interface GeoLockedFields {
  organizationId?: boolean;
  projectId?: boolean;
}

export interface FallbackGeoDropdowns {
  states?: string[];
  districts?: string[];
  tehsils?: string[];
  blocks?: string[];
  clusters?: string[];
  gramPanchayats?: string[];
  villages?: string[];
  customStates?: string[];
  customDistricts?: string[];
  customTehsils?: string[];
  customBlocks?: string[];
  customClusters?: string[];
  customGramPanchayats?: string[];
  customVillages?: string[];
}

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

const HIERARCHY_ORDER: GeoHierarchyField[] = [
  'organizationId',
  'projectId',
  'stateName',
  'districtName',
  'tehsilName',
  'blockName',
  'clusterName',
  'gramPanchayat',
  'villageName',
];

const GEO_ONLY_FIELDS: Array<
  Exclude<GeoHierarchyField, 'organizationId' | 'projectId'>
> = [
  'stateName',
  'districtName',
  'tehsilName',
  'blockName',
  'clusterName',
  'gramPanchayat',
  'villageName',
];

export function normGeo(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function sameGeo(
  a: string | undefined | null,
  b: string | undefined | null
): boolean {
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
 * API/Firestore feeds typically return newest-first (`desc`), so sorting ascending by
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

function geoTupleKey(n: {
  stateName?: string;
  districtName?: string;
  tehsilName?: string;
  blockName?: string;
  clusterName?: string;
  gramPanchayat?: string;
  villageName?: string;
}): string {
  return [
    normGeo(n.stateName),
    normGeo(n.districtName),
    normGeo(n.tehsilName),
    normGeo(n.blockName),
    normGeo(n.clusterName),
    normGeo(n.gramPanchayat),
    normGeo(n.villageName),
  ].join('|');
}

function directoryToNode(d: LocationDirectoryEntry): LinkedGeoNode {
  return {
    organizationId: '',
    organizationName: '',
    projectId: '',
    projectName: '',
    stateName: (d.stateName || '').trim(),
    districtName: (d.districtName || '').trim(),
    tehsilName: (d.tehsilName || '').trim(),
    blockName: (d.blockName || '').trim(),
    clusterName: (d.clusterName || '').trim(),
    gramPanchayat: (d.gramPanchayat || '').trim(),
    villageName: (d.villageName || '').trim(),
    createdAt: d.createdAt,
  };
}

/**
 * Builds the authoritative linked hierarchy nodes connecting:
 * Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
 * Strictly preserving entry order, and ensuring Location Directory entries remain linked & reachable
 * even before projects are assigned or when browsing across states/districts.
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
              (!loc.stateName || sameGeo(d.stateName, loc.stateName)) &&
              (!loc.districtName || sameGeo(d.districtName, loc.districtName)) &&
              (!loc.tehsil || sameGeo(d.tehsilName, loc.tehsil)) &&
              (!loc.block || sameGeo(d.blockName, loc.block)) &&
              (!loc.cluster || sameGeo(d.clusterName, loc.cluster)) &&
              (!loc.gramPanchayat || sameGeo(d.gramPanchayat, loc.gramPanchayat))
          ) ||
          dirCandidates.find(
            (d) =>
              (!loc.tehsil || sameGeo(d.tehsilName, loc.tehsil)) &&
              (!loc.block || sameGeo(d.blockName, loc.block)) &&
              (!loc.cluster || sameGeo(d.clusterName, loc.cluster))
          ) ||
          dirCandidates[0];

        nodes.push({
          organizationId: orgId,
          organizationName: orgName,
          projectId: proj.id,
          projectName: proj.name,
          stateName: (
            loc.stateName?.trim() ||
            matchedDir?.stateName ||
            proj.stateName ||
            org?.stateName ||
            ''
          ).trim(),
          districtName: (
            loc.districtName?.trim() ||
            matchedDir?.districtName ||
            proj.districtName ||
            org?.districtName ||
            ''
          ).trim(),
          tehsilName: (loc.tehsil || matchedDir?.tehsilName || proj.tehsil || '').trim(),
          blockName: (loc.block || matchedDir?.blockName || proj.blockName || '').trim(),
          clusterName: (loc.cluster || matchedDir?.clusterName || proj.clusterName || '').trim(),
          gramPanchayat: (loc.gramPanchayat || matchedDir?.gramPanchayat || '').trim(),
          villageName: (loc.village || '').trim(),
          createdAt: loc.createdAt || proj.createdAt,
        });
      }
    } else {
      // Project has no explicit assigned villages yet -> link matching Location Directory entries
      // for that Project's State/District/Tehsil/Block/Cluster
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
            stateName: (d.stateName || proj.stateName || org?.stateName || '').trim(),
            districtName: (d.districtName || proj.districtName || org?.districtName || '').trim(),
            tehsilName: (d.tehsilName || proj.tehsil || '').trim(),
            blockName: (d.blockName || proj.blockName || '').trim(),
            clusterName: (d.clusterName || proj.clusterName || '').trim(),
            gramPanchayat: (d.gramPanchayat || '').trim(),
            villageName: (d.villageName || '').trim(),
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
          stateName: (proj.stateName || org?.stateName || '').trim(),
          districtName: (proj.districtName || org?.districtName || '').trim(),
          tehsilName: (proj.tehsil || '').trim(),
          blockName: (proj.blockName || '').trim(),
          clusterName: (proj.clusterName || '').trim(),
          gramPanchayat: '',
          villageName: '',
          createdAt: proj.createdAt,
        });
      }
    }
  }

  // Always include any Location Directory entries not yet covered by project-linked nodes,
  // so selecting from State/District/Village without picking a Project first never drops directory entries.
  const seenKeys = new Set<string>(
    nodes
      .filter((n) => Boolean(n.villageName || n.districtName || n.stateName))
      .map((n) => geoTupleKey(n))
  );
  for (const d of orderedDirectory) {
    if (!isVillageAllowed(d.villageName)) continue;
    const node = directoryToNode(d);
    const key = geoTupleKey(node);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      nodes.push(node);
    }
  }

  return nodes;
}

/**
 * Computes strictly one-sided (top-down) cascaded dropdown lists across the 9-level chain:
 * Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
 * Selecting any upstream level strictly narrows all downstream levels without leaking options from
 * unrelated organizations, projects, states, or global fallback lists.
 */
export function getCascadedGeoOptions(params: {
  nodes: LinkedGeoNode[];
  projects: ProjectRecord[];
  locationDirectory: LocationDirectoryEntry[];
  selection: Partial<GeoHierarchyState>;
  allowedVillages?: string[] | null;
  fallbackDropdowns?: FallbackGeoDropdowns;
  lockedFields?: GeoLockedFields;
}): CascadedGeoOptions {
  const orderedProjects = sortByEntryOrder(params.projects);
  const orderedDirectory = sortByEntryOrder(params.locationDirectory);
  const sel = params.selection;
  const fb = params.fallbackDropdowns;
  const locked = params.lockedFields;

  const allowedSet =
    params.allowedVillages && params.allowedVillages.length > 0
      ? new Set(params.allowedVillages.map((v) => normGeo(v)).filter(Boolean))
      : null;

  const filterAllowedVillage = (v: string | undefined | null): boolean => {
    const clean = normGeo(v);
    return !allowedSet || !clean || allowedSet.has(clean);
  };

  const directoryFallbackNodes: LinkedGeoNode[] = orderedDirectory
    .filter((d) => filterAllowedVillage(d.villageName))
    .map(directoryToNode);

  const hasMasterGeo = params.nodes.length > 0 || directoryFallbackNodes.length > 0;

  // 1. Organization -> Project (strictly org-scoped when Organization is selected)
  const filteredProjects = sel.organizationId
    ? orderedProjects.filter(
        (p) =>
          p.organizationId === sel.organizationId ||
          (locked?.projectId && p.id === sel.projectId)
      )
    : orderedProjects;

  // 2. Scope nodes strictly top-down by Organization -> Project
  const byOrg = sel.organizationId
    ? params.nodes.filter((n) => n.organizationId === sel.organizationId)
    : params.nodes.length > 0
      ? params.nodes
      : directoryFallbackNodes;

  const byProject = sel.projectId
    ? byOrg.filter((n) => n.projectId === sel.projectId)
    : byOrg;

  const allowGlobalFallback =
    !hasMasterGeo && !sel.organizationId && !sel.projectId;

  // Helper: strictly narrows downstream pool by selected upstream value (never leaks mismatched rows)
  const stepFilter = (
    pool: LinkedGeoNode[],
    selectedVal: string | undefined,
    getter: (n: LinkedGeoNode) => string
  ): LinkedGeoNode[] => {
    if (!selectedVal) return pool;
    const exact = pool.filter((n) => sameGeo(getter(n), selectedVal));
    if (exact.length > 0) return exact;
    // If no row in current pool specifies this field at all (e.g. legacy rows with blank GP/Tehsil),
    // preserve the pool only when that column is completely unpopulated in this branch.
    const hasAnyValueInPool = pool.some((n) => Boolean(getter(n)));
    return hasAnyValueInPool ? [] : pool;
  };

  // 3. State
  const linkedStates = dedupeInEntryOrder(byProject.map((n) => n.stateName));
  const states = dedupeInEntryOrder(
    allowGlobalFallback
      ? [...(linkedStates.length > 0 ? linkedStates : fb?.states || []), ...(fb?.customStates || [])]
      : linkedStates,
    sel.stateName
  );

  const byState = stepFilter(byProject, sel.stateName, (n) => n.stateName);

  // 4. District
  const linkedDistricts = dedupeInEntryOrder(byState.map((n) => n.districtName));
  const districts = dedupeInEntryOrder(
    allowGlobalFallback && !sel.stateName
      ? [
          ...(linkedDistricts.length > 0 ? linkedDistricts : fb?.districts || []),
          ...(fb?.customDistricts || []),
        ]
      : linkedDistricts,
    sel.districtName
  );

  const byDistrict = stepFilter(byState, sel.districtName, (n) => n.districtName);

  // 5. Tehsil
  const linkedTehsils = dedupeInEntryOrder(byDistrict.map((n) => n.tehsilName));
  const tehsils = dedupeInEntryOrder(
    allowGlobalFallback && !sel.stateName && !sel.districtName
      ? [
          ...(linkedTehsils.length > 0 ? linkedTehsils : fb?.tehsils || []),
          ...(fb?.customTehsils || []),
        ]
      : linkedTehsils,
    sel.tehsilName
  );

  const byTehsil = stepFilter(byDistrict, sel.tehsilName, (n) => n.tehsilName);

  // 6. Block
  const linkedBlocks = dedupeInEntryOrder(byTehsil.map((n) => n.blockName));
  const blocks = dedupeInEntryOrder(
    allowGlobalFallback && !sel.stateName && !sel.districtName && !sel.tehsilName
      ? [
          ...(linkedBlocks.length > 0 ? linkedBlocks : fb?.blocks || []),
          ...(fb?.customBlocks || []),
        ]
      : linkedBlocks,
    sel.blockName
  );

  const byBlock = stepFilter(byTehsil, sel.blockName, (n) => n.blockName);

  // 7. Cluster
  const linkedClusters = dedupeInEntryOrder(byBlock.map((n) => n.clusterName));
  const clusters = dedupeInEntryOrder(
    allowGlobalFallback &&
      !sel.stateName &&
      !sel.districtName &&
      !sel.tehsilName &&
      !sel.blockName
      ? [
          ...(linkedClusters.length > 0 ? linkedClusters : fb?.clusters || []),
          ...(fb?.customClusters || []),
        ]
      : linkedClusters,
    sel.clusterName
  );

  const byCluster = stepFilter(byBlock, sel.clusterName, (n) => n.clusterName);

  // 8. Gram Panchayat
  const linkedGramPanchayats = dedupeInEntryOrder(byCluster.map((n) => n.gramPanchayat));
  const gramPanchayats = dedupeInEntryOrder(
    allowGlobalFallback &&
      !sel.stateName &&
      !sel.districtName &&
      !sel.tehsilName &&
      !sel.blockName &&
      !sel.clusterName
      ? [
          ...(linkedGramPanchayats.length > 0 ? linkedGramPanchayats : fb?.gramPanchayats || []),
          ...(fb?.customGramPanchayats || []),
        ]
      : linkedGramPanchayats,
    sel.gramPanchayat
  );

  const byGP = stepFilter(byCluster, sel.gramPanchayat, (n) => n.gramPanchayat);

  // 9. Village
  const linkedVillages = dedupeInEntryOrder(
    byGP.map((n) => n.villageName).filter(filterAllowedVillage)
  );

  const fallbackVillagesFiltered = (
    allowGlobalFallback &&
    !sel.stateName &&
    !sel.districtName &&
    !sel.tehsilName &&
    !sel.blockName &&
    !sel.clusterName &&
    !sel.gramPanchayat
      ? [
          ...(linkedVillages.length > 0 ? linkedVillages : fb?.villages || []),
          ...(fb?.customVillages || []),
        ]
      : linkedVillages
  ).filter(filterAllowedVillage);

  const villages = dedupeInEntryOrder(fallbackVillagesFiltered, sel.villageName);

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
 * Applies a strictly one-sided (top-down) selection change along the 9-level chain:
 * Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
 * - Changing any parent clears all downstream children and auto-fills only unambiguous single-child values below it.
 * - Changing a child level (State..Village) NEVER alters or overwrites parent levels above it.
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
  fallbackDropdowns?: FallbackGeoDropdowns;
  lockedFields?: GeoLockedFields;
  allowParentReconcile?: boolean;
}): GeoHierarchyState {
  const {
    nodes,
    organizations,
    projects,
    locationDirectory,
    current,
    field,
    nextValue,
    allowedVillages,
    fallbackDropdowns,
    lockedFields,
    allowParentReconcile = false,
  } = params;

  const orderedDirectory = sortByEntryOrder(locationDirectory);
  const allowedSet =
    allowedVillages && allowedVillages.length > 0
      ? new Set(allowedVillages.map((v) => normGeo(v)).filter(Boolean))
      : null;

  const effectiveNodes: LinkedGeoNode[] = (() => {
    if (nodes.length > 0) return nodes;
    return orderedDirectory
      .filter((d) => !allowedSet || !d.villageName || allowedSet.has(normGeo(d.villageName)))
      .map(directoryToNode);
  })();

  const next: GeoHierarchyState = { ...current };
  const cleanNextValue = String(nextValue || '').trim();
  const orgLocked = Boolean(lockedFields?.organizationId);
  const projLocked = Boolean(lockedFields?.projectId);

  const pickSingle = (arr: string[]): string => (arr.length === 1 ? arr[0] : '');

  const cascadeForward = (
    draft: GeoHierarchyState,
    startAfter: GeoHierarchyField
  ): GeoHierarchyState => {
    const startIdx = HIERARCHY_ORDER.indexOf(startAfter);
    const out: GeoHierarchyState = { ...draft };

    for (let i = startIdx + 1; i < HIERARCHY_ORDER.length; i++) {
      const f = HIERARCHY_ORDER[i];
      if (f === 'projectId') continue;
      const opts = getCascadedGeoOptions({
        nodes: effectiveNodes,
        projects,
        locationDirectory,
        selection: out,
        allowedVillages,
        fallbackDropdowns,
        lockedFields,
      });
      if (f === 'stateName' && !out.stateName) out.stateName = pickSingle(opts.states);
      else if (f === 'districtName' && !out.districtName) out.districtName = pickSingle(opts.districts);
      else if (f === 'tehsilName' && !out.tehsilName) out.tehsilName = pickSingle(opts.tehsils);
      else if (f === 'blockName' && !out.blockName) out.blockName = pickSingle(opts.blocks);
      else if (f === 'clusterName' && !out.clusterName) out.clusterName = pickSingle(opts.clusters);
      else if (f === 'gramPanchayat' && !out.gramPanchayat) {
        out.gramPanchayat = pickSingle(opts.gramPanchayats);
      } else if (f === 'villageName' && !out.villageName) {
        out.villageName = pickSingle(opts.villages);
      }
    }
    return out;
  };

  if (field === 'organizationId') {
    if (orgLocked) return next;
    const org = organizations.find((o) => o.id === cleanNextValue);
    next.organizationId = cleanNextValue;
    next.organizationName = org?.name || '';

    const validProjects = cleanNextValue
      ? projects.filter((p) => p.organizationId === cleanNextValue)
      : projects;

    if (!projLocked) {
      if (cleanNextValue && validProjects.length === 1) {
        const onlyProj = validProjects[0];
        next.projectId = onlyProj.id;
        next.projectName = onlyProj.name;
      } else {
        next.projectId = '';
        next.projectName = '';
      }
    }

    // Strict top-down reset of all geographic children when Organization changes
    next.stateName = '';
    next.districtName = '';
    next.tehsilName = '';
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';

    if (!cleanNextValue) return next;

    const activeProj = next.projectId
      ? validProjects.find((p) => p.id === next.projectId) ||
        projects.find((p) => p.id === next.projectId)
      : undefined;

    const opts = getCascadedGeoOptions({
      nodes: effectiveNodes,
      projects,
      locationDirectory,
      selection: next,
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
    });
    const singleState = pickSingle(opts.states);
    if (singleState) {
      next.stateName = singleState;
    } else if (
      activeProj?.stateName &&
      opts.states.some((s) => sameGeo(s, activeProj.stateName))
    ) {
      next.stateName = activeProj.stateName;
    } else if (org?.stateName && opts.states.some((s) => sameGeo(s, org.stateName))) {
      next.stateName = org.stateName;
    }

    return cascadeForward(next, 'projectId');
  }

  if (field === 'projectId') {
    if (projLocked) return next;
    const proj = projects.find((p) => p.id === cleanNextValue);
    next.projectId = cleanNextValue;
    next.projectName = proj?.name || '';
    if (proj?.organizationId && !orgLocked && !next.organizationId) {
      const org = organizations.find((o) => o.id === proj.organizationId);
      next.organizationId = proj.organizationId;
      next.organizationName = proj.organizationName || org?.name || next.organizationName;
    }

    // Strict top-down reset of all geographic children when Project changes
    next.stateName = '';
    next.districtName = '';
    next.tehsilName = '';
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';

    if (!cleanNextValue) return next;

    const opts = getCascadedGeoOptions({
      nodes: effectiveNodes,
      projects,
      locationDirectory,
      selection: next,
      allowedVillages,
      fallbackDropdowns,
      lockedFields,
    });
    const singleState = pickSingle(opts.states);
    if (singleState) {
      next.stateName = singleState;
    } else if (proj?.stateName && opts.states.some((s) => sameGeo(s, proj.stateName))) {
      next.stateName = proj.stateName;
    }

    return cascadeForward(next, 'projectId');
  }

  // Handle all 7 geo fields ('stateName' -> ... -> 'villageName'):
  // Strict top-down one-sided cascade: clear only children strictly below `field`, never alter parents above it.
  const geoIdx = GEO_ONLY_FIELDS.indexOf(field);
  for (let i = geoIdx + 1; i < GEO_ONLY_FIELDS.length; i++) {
    next[GEO_ONLY_FIELDS[i]] = '';
  }
  next[field] = cleanNextValue;

  if (!cleanNextValue) {
    return next;
  }

  // Optional parent reconciliation ONLY when explicitly requested (e.g. hydrating a saved record or beneficiary autofill)
  if (allowParentReconcile) {
    const parentGeoFields = GEO_ONLY_FIELDS.slice(0, geoIdx);
    const searchPool: LinkedGeoNode[] = (() => {
      const keys = new Set(effectiveNodes.map((n) => geoTupleKey(n)));
      const extra = orderedDirectory
        .filter((d) => !allowedSet || !d.villageName || allowedSet.has(normGeo(d.villageName)))
        .map(directoryToNode)
        .filter((dn) => !keys.has(geoTupleKey(dn)));
      return extra.length > 0 ? [...effectiveNodes, ...extra] : effectiveNodes;
    })();
    const lockedPool = searchPool.filter(
      (n) =>
        (!orgLocked || !next.organizationId || !n.organizationId || n.organizationId === next.organizationId) &&
        (!projLocked || !next.projectId || !n.projectId || n.projectId === next.projectId)
    );
    const exactCandidates = lockedPool.filter((n) => sameGeo(n[field], cleanNextValue));
    const matched = exactCandidates.length > 0 ? exactCandidates : searchPool.filter((n) => sameGeo(n[field], cleanNextValue));
    if (matched.length > 0) {
      for (const pf of parentGeoFields) {
        const vals = dedupeInEntryOrder(matched.map((m) => m[pf]));
        const curVal = current[pf];
        const compatibleCur = curVal ? vals.find((v) => sameGeo(v, curVal)) : undefined;
        if (compatibleCur) {
          next[pf] = compatibleCur;
        } else if (vals.length === 1 && !curVal) {
          next[pf] = vals[0];
        }
      }
      if (!projLocked && !next.projectId) {
        const matchedProjIds = dedupeInEntryOrder(matched.map((m) => m.projectId));
        if (matchedProjIds.length === 1) {
          const p = projects.find((x) => x.id === matchedProjIds[0]);
          if (p) {
            next.projectId = p.id;
            next.projectName = p.name;
          }
        }
      }
      if (!orgLocked && !next.organizationId) {
        const activeProj = next.projectId ? projects.find((p) => p.id === next.projectId) : undefined;
        if (activeProj?.organizationId) {
          const org = organizations.find((o) => o.id === activeProj.organizationId);
          next.organizationId = activeProj.organizationId;
          next.organizationName = activeProj.organizationName || org?.name || '';
        }
      }
    }
  }

  return cascadeForward(next, field);
}

/**
 * Resolves and enriches a partial GeoHierarchyState (e.g. when selecting a Beneficiary
 * or loading an edited record) so State, Project, Organization, and all Geo levels stay linked.
 */
export function resolveRecordGeoSelection(params: {
  nodes: LinkedGeoNode[];
  organizations: OrganizationRecord[];
  projects: ProjectRecord[];
  locationDirectory: LocationDirectoryEntry[];
  seed: Partial<GeoHierarchyState>;
  allowedVillages?: string[] | null;
  fallbackDropdowns?: FallbackGeoDropdowns;
  lockedFields?: GeoLockedFields;
}): GeoHierarchyState {
  const base: GeoHierarchyState = {
    organizationId: (params.seed.organizationId || '').trim(),
    organizationName: (params.seed.organizationName || '').trim(),
    projectId: (params.seed.projectId || '').trim(),
    projectName: (params.seed.projectName || '').trim(),
    stateName: (params.seed.stateName || '').trim(),
    districtName: (params.seed.districtName || '').trim(),
    tehsilName: (params.seed.tehsilName || '').trim(),
    blockName: (params.seed.blockName || '').trim(),
    clusterName: (params.seed.clusterName || '').trim(),
    gramPanchayat: (params.seed.gramPanchayat || '').trim(),
    villageName: (params.seed.villageName || '').trim(),
  };

  // Resolve Project name / Org from projectId if partially provided
  if (base.projectId && !base.projectName) {
    const p = params.projects.find((x) => x.id === base.projectId);
    if (p) {
      base.projectName = p.name;
      if (!base.organizationId && p.organizationId) {
        base.organizationId = p.organizationId;
        base.organizationName = p.organizationName || '';
      }
    }
  } else if (!base.projectId && base.projectName) {
    const p = params.projects.find((x) => sameGeo(x.name, base.projectName));
    if (p) {
      base.projectId = p.id;
      base.projectName = p.name;
      if (!base.organizationId && p.organizationId) {
        base.organizationId = p.organizationId;
        base.organizationName = p.organizationName || '';
      }
    }
  }

  if (base.organizationId && !base.organizationName) {
    const org = params.organizations.find((o) => o.id === base.organizationId);
    if (org) base.organizationName = org.name;
  }

  // Pick deepest populated geo field to resolve missing parents/children cleanly
  const anchorOrder: GeoHierarchyField[] = [
    'villageName',
    'gramPanchayat',
    'clusterName',
    'blockName',
    'tehsilName',
    'districtName',
    'stateName',
    'projectId',
  ];
  const anchor = anchorOrder.find((f) => Boolean(base[f]));
  if (!anchor) return base;

  const resolved = applyGeoSelectionChange({
    nodes: params.nodes,
    organizations: params.organizations,
    projects: params.projects,
    locationDirectory: params.locationDirectory,
    current: base,
    field: anchor,
    nextValue: base[anchor],
    allowedVillages: params.allowedVillages,
    fallbackDropdowns: params.fallbackDropdowns,
    lockedFields: params.lockedFields,
    allowParentReconcile: true,
  });

  return {
    ...resolved,
    organizationId: resolved.organizationId || base.organizationId,
    organizationName: resolved.organizationName || base.organizationName,
    projectId: resolved.projectId || base.projectId,
    projectName: resolved.projectName || base.projectName,
    stateName: resolved.stateName || base.stateName,
    districtName: resolved.districtName || base.districtName,
    tehsilName: resolved.tehsilName || base.tehsilName,
    blockName: resolved.blockName || base.blockName,
    clusterName: resolved.clusterName || base.clusterName,
    gramPanchayat: resolved.gramPanchayat || base.gramPanchayat,
    villageName: resolved.villageName || base.villageName,
  };
}
