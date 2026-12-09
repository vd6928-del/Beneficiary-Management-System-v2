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
 * Computes cascaded dropdown lists at every level of the 9-level chain:
 * Organization -> Project -> State -> District -> Tehsil -> Block -> Cluster -> Gram Panchayat -> Village
 * Guarantees dropdowns never break or empty out when selecting/changing from any level.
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

  // Project dropdown stays org-scoped (plus current selected project if any) so user can always switch projects.
  const filteredProjects = sel.organizationId
    ? orderedProjects.filter(
        (p) => !p.organizationId || p.organizationId === sel.organizationId || p.id === sel.projectId
      )
    : orderedProjects;

  const byOrgRaw = sel.organizationId
    ? params.nodes.filter((n) => n.organizationId === sel.organizationId)
    : params.nodes;
  const byOrg =
    byOrgRaw.length > 0
      ? byOrgRaw
      : params.nodes.length > 0
        ? params.nodes
        : directoryFallbackNodes;

  const byProjectRaw = sel.projectId
    ? byOrg.filter((n) => n.projectId === sel.projectId)
    : byOrg;

  // If project filter in nodes yielded nothing (e.g., new project without nodes yet), check full nodes then directory.
  const byProject =
    byProjectRaw.length > 0
      ? byProjectRaw
      : sel.projectId
        ? params.nodes.filter((n) => n.projectId === sel.projectId).length > 0
          ? params.nodes.filter((n) => n.projectId === sel.projectId)
          : directoryFallbackNodes
        : byOrg;

  // Build State choices:
  // - If project is workspace-locked, restrict strictly to that project's states.
  // - If project is selected and State isn't picked yet, prioritize/scope to that project's states.
  // - Once State IS already populated (e.g. auto-filled by Project) and Project is NOT locked,
  //   keep all Org / Portal states available (with Project states first) so user can freely switch State!
  const projectStates = dedupeInEntryOrder(byProject.map((n) => n.stateName));
  const orgStates = dedupeInEntryOrder(byOrg.map((n) => n.stateName));
  const allNodeStates = dedupeInEntryOrder(params.nodes.map((n) => n.stateName));
  const dirStates = dedupeInEntryOrder(directoryFallbackNodes.map((n) => n.stateName));

  let linkedStates: string[];
  if (locked?.projectId) {
    linkedStates =
      projectStates.length > 0
        ? projectStates
        : orgStates.length > 0
          ? orgStates
          : allNodeStates.length > 0
            ? allNodeStates
            : dirStates;
  } else if (sel.projectId && !sel.stateName && projectStates.length > 0) {
    linkedStates = projectStates;
  } else if (sel.projectId && sel.stateName) {
    linkedStates = dedupeInEntryOrder([
      ...projectStates,
      ...orgStates,
      ...allNodeStates,
      ...dirStates,
    ]);
  } else {
    linkedStates =
      orgStates.length > 0
        ? orgStates
        : allNodeStates.length > 0
          ? allNodeStates
          : dirStates;
  }

  const states = dedupeInEntryOrder(
    [
      ...(linkedStates.length > 0 ? linkedStates : fb?.states || []),
      ...(fb?.customStates || []),
    ],
    sel.stateName
  );

  // Resolve base node pool for District -> Village cascade.
  // If selected State doesn't exist under current byProject (and project isn't locked), broaden to matching State nodes.
  let geoPool = byProject;
  if (sel.projectId && !geoPool.some((n) => Boolean(n.villageName || n.gramPanchayat || n.blockName))) {
    // Skeleton project with no village nodes: merge matching directory rows
    const projState = sel.stateName || byProject[0]?.stateName || '';
    const projDist = byProject[0]?.districtName || '';
    const matchingDir = directoryFallbackNodes.filter(
      (n) =>
        (!projState || !n.stateName || sameGeo(n.stateName, projState)) &&
        (!projDist || !n.districtName || sameGeo(n.districtName, projDist))
    );
    if (matchingDir.length > 0) {
      geoPool = [...byProject, ...matchingDir];
    } else if (directoryFallbackNodes.length > 0) {
      geoPool = [...byProject, ...directoryFallbackNodes];
    }
  }

  if (
    sel.stateName &&
    !locked?.projectId &&
    !geoPool.some((n) => sameGeo(n.stateName, sel.stateName))
  ) {
    const stateInOrg = byOrg.filter((n) => sameGeo(n.stateName, sel.stateName));
    const stateInAll = params.nodes.filter((n) => sameGeo(n.stateName, sel.stateName));
    const stateInDir = directoryFallbackNodes.filter((n) => sameGeo(n.stateName, sel.stateName));
    if (stateInOrg.length > 0) geoPool = stateInOrg;
    else if (stateInAll.length > 0) geoPool = stateInAll;
    else if (stateInDir.length > 0) geoPool = stateInDir;
  }

  const stepFilter = (
    pool: LinkedGeoNode[],
    selectedVal: string | undefined,
    getter: (n: LinkedGeoNode) => string
  ): LinkedGeoNode[] => {
    if (!selectedVal) return pool;
    const exact = pool.filter((n) => sameGeo(getter(n), selectedVal));
    if (exact.length > 0) return exact;
    const withBlank = pool.filter((n) => !getter(n));
    if (withBlank.length > 0) return withBlank;
    return pool;
  };

  const byState = stepFilter(geoPool, sel.stateName, (n) => n.stateName);

  const linkedDistricts = dedupeInEntryOrder(byState.map((n) => n.districtName));
  const districts = dedupeInEntryOrder(
    [
      ...(linkedDistricts.length > 0 ? linkedDistricts : fb?.districts || []),
      ...(fb?.customDistricts || []),
    ],
    sel.districtName
  );

  const byDistrict = stepFilter(byState, sel.districtName, (n) => n.districtName);

  const linkedTehsils = dedupeInEntryOrder(byDistrict.map((n) => n.tehsilName));
  const tehsils = dedupeInEntryOrder(
    [
      ...(linkedTehsils.length > 0 ? linkedTehsils : fb?.tehsils || []),
      ...(fb?.customTehsils || []),
    ],
    sel.tehsilName
  );

  const byTehsil = stepFilter(byDistrict, sel.tehsilName, (n) => n.tehsilName);

  const linkedBlocks = dedupeInEntryOrder(byTehsil.map((n) => n.blockName));
  const blocks = dedupeInEntryOrder(
    [
      ...(linkedBlocks.length > 0 ? linkedBlocks : fb?.blocks || []),
      ...(fb?.customBlocks || []),
    ],
    sel.blockName
  );

  const byBlock = stepFilter(byTehsil, sel.blockName, (n) => n.blockName);

  const linkedClusters = dedupeInEntryOrder(byBlock.map((n) => n.clusterName));
  const clusters = dedupeInEntryOrder(
    [
      ...(linkedClusters.length > 0 ? linkedClusters : fb?.clusters || []),
      ...(fb?.customClusters || []),
    ],
    sel.clusterName
  );

  const byCluster = stepFilter(byBlock, sel.clusterName, (n) => n.clusterName);

  const linkedGramPanchayats = dedupeInEntryOrder(byCluster.map((n) => n.gramPanchayat));
  const gramPanchayats = dedupeInEntryOrder(
    [
      ...(linkedGramPanchayats.length > 0 ? linkedGramPanchayats : fb?.gramPanchayats || []),
      ...(fb?.customGramPanchayats || []),
    ],
    sel.gramPanchayat
  );

  const byGP = stepFilter(byCluster, sel.gramPanchayat, (n) => n.gramPanchayat);

  const linkedVillages = dedupeInEntryOrder(
    byGP.map((n) => n.villageName).filter(filterAllowedVillage)
  );

  const fallbackVillagesFiltered = (
    linkedVillages.length > 0 ? linkedVillages : fb?.villages || []
  ).filter(filterAllowedVillage);

  const customVillagesFiltered = (fb?.customVillages || []).filter(filterAllowedVillage);

  const villages = dedupeInEntryOrder(
    [...fallbackVillagesFiltered, ...customVillagesFiltered],
    sel.villageName
  );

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
 * Applies a change at any level of the 9-level chain:
 * - Top-down cascade: narrows & auto-populates unambiguous single child values.
 * - Bottom-up & mid-chain switching: selecting or changing ANY level (State, District, Tehsil,
 *   Block, Cluster, GP, Village) automatically reconciles all parent & child levels without leaving
 *   stale/conflicting parent values or breaking dropdowns, while strictly respecting locked workspace fields.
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
  } = params;

  const orderedDirectory = sortByEntryOrder(locationDirectory);
  const allowedSet =
    allowedVillages && allowedVillages.length > 0
      ? new Set(allowedVillages.map((v) => normGeo(v)).filter(Boolean))
      : null;

  // Augmented lookup pool ensures directory rows are always searchable even if nodes were scoped or empty
  const effectiveNodes: LinkedGeoNode[] = (() => {
    const keys = new Set(nodes.map((n) => geoTupleKey(n)));
    const extra = orderedDirectory
      .filter((d) => !allowedSet || !d.villageName || allowedSet.has(normGeo(d.villageName)))
      .map(directoryToNode)
      .filter((dn) => !keys.has(geoTupleKey(dn)));
    return extra.length > 0 ? [...nodes, ...extra] : nodes;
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

  const keepIfCompatible = (
    draft: GeoHierarchyState,
    prev: GeoHierarchyState,
    fromField: GeoHierarchyField
  ): GeoHierarchyState => {
    const startIdx = HIERARCHY_ORDER.indexOf(fromField);
    const matchesUnderDraft = (n: LinkedGeoNode) =>
      (!draft.organizationId || !n.organizationId || n.organizationId === draft.organizationId) &&
      (!draft.projectId || !n.projectId || n.projectId === draft.projectId) &&
      (!draft.stateName || !n.stateName || sameGeo(n.stateName, draft.stateName)) &&
      (!draft.districtName || !n.districtName || sameGeo(n.districtName, draft.districtName)) &&
      (!draft.tehsilName || !n.tehsilName || sameGeo(n.tehsilName, draft.tehsilName)) &&
      (!draft.blockName || !n.blockName || sameGeo(n.blockName, draft.blockName)) &&
      (!draft.clusterName || !n.clusterName || sameGeo(n.clusterName, draft.clusterName)) &&
      (!draft.gramPanchayat || !n.gramPanchayat || sameGeo(n.gramPanchayat, draft.gramPanchayat));

    const out: GeoHierarchyState = { ...draft };
    for (let i = startIdx + 1; i < HIERARCHY_ORDER.length; i++) {
      const f = HIERARCHY_ORDER[i];
      if (f === 'projectId') continue;
      const prevVal = String((prev as unknown as Record<string, string>)[f] || '').trim();
      if (!prevVal) continue;
      const underDraft = effectiveNodes.filter(matchesUnderDraft);
      const hasLinkedValuesForField = underDraft.some((n) =>
        Boolean(String((n as unknown as Record<string, string>)[f] || '').trim())
      );
      const valid =
        !hasLinkedValuesForField ||
        underDraft.some((n) =>
          sameGeo(String((n as unknown as Record<string, string>)[f] || ''), prevVal)
        );
      if (valid) {
        (out as unknown as Record<string, string>)[f] = prevVal;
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
      const keepsProj =
        next.projectId && validProjects.some((p) => p.id === next.projectId);
      if (!keepsProj) {
        if (cleanNextValue && validProjects.length === 1) {
          const onlyProj = validProjects[0];
          next.projectId = onlyProj.id;
          next.projectName = onlyProj.name;
        } else {
          next.projectId = '';
          next.projectName = '';
        }
      }
    }

    const activeProj = next.projectId
      ? validProjects.find((p) => p.id === next.projectId) ||
        projects.find((p) => p.id === next.projectId)
      : undefined;
    next.stateName = activeProj?.stateName || org?.stateName || '';
    next.districtName = '';
    next.tehsilName = '';
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';

    const preserved = keepIfCompatible(next, current, 'projectId');
    Object.assign(next, preserved);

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
    if (!next.stateName) next.stateName = pickSingle(opts.states);
    if (
      !next.districtName &&
      activeProj?.districtName &&
      opts.districts.some((d) => sameGeo(d, activeProj.districtName))
    ) {
      next.districtName = activeProj.districtName;
    }
    return cascadeForward(next, 'projectId');
  }

  if (field === 'projectId') {
    if (projLocked) return next;
    const proj = projects.find((p) => p.id === cleanNextValue);
    next.projectId = cleanNextValue;
    next.projectName = proj?.name || '';
    if (proj?.organizationId && !orgLocked) {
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

    const preserved = keepIfCompatible(next, current, 'projectId');
    Object.assign(next, preserved);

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
    if (!next.stateName) next.stateName = pickSingle(opts.states);
    if (!next.districtName) {
      const afterStateOpts = getCascadedGeoOptions({
        nodes: effectiveNodes,
        projects,
        locationDirectory,
        selection: next,
        allowedVillages,
        fallbackDropdowns,
        lockedFields,
      });
      const singleDistrict = pickSingle(afterStateOpts.districts);
      if (singleDistrict) {
        next.districtName = singleDistrict;
      } else if (
        proj?.districtName &&
        afterStateOpts.districts.some((d) => sameGeo(d, proj.districtName))
      ) {
        next.districtName = proj.districtName;
      }
    }

    return cascadeForward(next, 'projectId');
  }

  // Handle all 7 geo fields ('stateName' -> ... -> 'villageName') with unified bidirectional reconciliation
  const geoIdx = GEO_ONLY_FIELDS.indexOf(field);
  for (let i = geoIdx + 1; i < GEO_ONLY_FIELDS.length; i++) {
    next[GEO_ONLY_FIELDS[i]] = '';
  }
  next[field] = cleanNextValue;

  // Clearing a level clears its children cleanly while leaving parent levels intact
  if (!cleanNextValue) {
    return next;
  }

  const parentGeoFields = GEO_ONLY_FIELDS.slice(0, geoIdx);

  // Respect locked org/project if set; otherwise allow matching across any org/project
  const lockedPool = effectiveNodes.filter(
    (n) =>
      (!orgLocked || !next.organizationId || !n.organizationId || n.organizationId === next.organizationId) &&
      (!projLocked || !next.projectId || !n.projectId || n.projectId === next.projectId)
  );

  const exactCandidates = lockedPool.filter((n) => sameGeo(n[field], cleanNextValue));
  const fallbackCandidates =
    exactCandidates.length > 0
      ? exactCandidates
      : effectiveNodes.filter((n) => sameGeo(n[field], cleanNextValue));

  // Progressive context narrowing so existing compatible context breaks ties (e.g. duplicate village names),
  // while never yielding [] when user switches to a location in another block/district/state/project.
  const pickBestSubset = (candidates: LinkedGeoNode[]): LinkedGeoNode[] => {
    if (candidates.length <= 1) return candidates;

    const matchesAllParents = (n: LinkedGeoNode) =>
      parentGeoFields.every(
        (pf) => !current[pf] || !n[pf] || sameGeo(n[pf], current[pf])
      );

    const tier1 = candidates.filter(
      (n) =>
        (!current.organizationId || n.organizationId === current.organizationId) &&
        (!current.projectId || n.projectId === current.projectId) &&
        matchesAllParents(n)
    );
    if (tier1.length > 0) return tier1;

    const tier2 = candidates.filter(
      (n) =>
        (!current.organizationId || n.organizationId === current.organizationId) &&
        (!current.projectId || n.projectId === current.projectId) &&
        (!current.stateName || !n.stateName || sameGeo(n.stateName, current.stateName))
    );
    if (tier2.length > 0) return tier2;

    const tier3 = candidates.filter(
      (n) =>
        (!current.organizationId || n.organizationId === current.organizationId) &&
        (!current.projectId || n.projectId === current.projectId)
    );
    if (tier3.length > 0) return tier3;

    const tier4 = candidates.filter((n) => matchesAllParents(n));
    if (tier4.length > 0) return tier4;

    if (current.stateName) {
      const tier5 = candidates.filter(
        (n) => !n.stateName || sameGeo(n.stateName, current.stateName)
      );
      if (tier5.length > 0) return tier5;
    }

    return candidates;
  };

  const matched = pickBestSubset(fallbackCandidates);

  if (matched.length > 0) {
    // Canonicalize chosen field label
    const canonical = dedupeInEntryOrder(matched.map((m) => m[field]));
    if (canonical.length > 0) {
      const exactMatch = canonical.find((v) => sameGeo(v, cleanNextValue));
      if (exactMatch) next[field] = exactMatch;
    }

    // Reconcile every parent geo field strictly above `field`
    // - If current parent is valid within `matched`, keep it (canonicalized).
    // - If current parent is empty OR incompatible with `matched`, update to unique parent or clear it!
    for (const pf of parentGeoFields) {
      const vals = dedupeInEntryOrder(matched.map((m) => m[pf]));
      const curVal = current[pf];
      const compatibleCur = curVal ? vals.find((v) => sameGeo(v, curVal)) : undefined;
      if (compatibleCur) {
        next[pf] = compatibleCur;
      } else if (vals.length === 1) {
        next[pf] = vals[0];
      } else if (vals.length > 1) {
        next[pf] = '';
      } else {
        // matched nodes have blank for this parent level; preserve only if no state conflict
        next[pf] = curVal && field === 'stateName' ? curVal : '';
      }
    }

    // Reconcile Project upward (unless workspace-locked)
    if (!projLocked) {
      const matchedProjIds = dedupeInEntryOrder(matched.map((m) => m.projectId));
      if (next.projectId) {
        let projectStillValid = false;
        if (matchedProjIds.length > 0) {
          projectStillValid = matchedProjIds.includes(next.projectId);
        } else {
          // Matched came from directory rows without projectId: verify against ProjectRecord metadata
          const activeProj = projects.find((p) => p.id === next.projectId);
          projectStillValid = Boolean(
            activeProj &&
              (!activeProj.stateName || !next.stateName || sameGeo(activeProj.stateName, next.stateName)) &&
              (!activeProj.districtName || !next.districtName || sameGeo(activeProj.districtName, next.districtName))
          );
        }
        if (!projectStillValid) {
          if (matchedProjIds.length === 1) {
            const p = projects.find((x) => x.id === matchedProjIds[0]);
            next.projectId = p?.id || matchedProjIds[0];
            next.projectName = p?.name || matched.find((m) => m.projectId === matchedProjIds[0])?.projectName || '';
          } else {
            next.projectId = '';
            next.projectName = '';
          }
        }
      } else if (matchedProjIds.length === 1) {
        const p = projects.find((x) => x.id === matchedProjIds[0]);
        next.projectId = p?.id || matchedProjIds[0];
        next.projectName = p?.name || matched.find((m) => m.projectId === matchedProjIds[0])?.projectName || '';
      }
    }

    // Reconcile Organization upward (unless workspace-locked)
    if (!orgLocked) {
      const activeProj = next.projectId
        ? projects.find((p) => p.id === next.projectId)
        : undefined;
      if (activeProj?.organizationId) {
        const org = organizations.find((o) => o.id === activeProj.organizationId);
        next.organizationId = activeProj.organizationId;
        next.organizationName = activeProj.organizationName || org?.name || '';
      } else {
        const matchedOrgIds = dedupeInEntryOrder(matched.map((m) => m.organizationId));
        if (next.organizationId) {
          let orgStillValid = true;
          if (matchedOrgIds.length > 0) {
            orgStillValid = matchedOrgIds.includes(next.organizationId);
          } else {
            const orgObj = organizations.find((o) => o.id === next.organizationId);
            if (orgObj?.stateName && next.stateName && !sameGeo(orgObj.stateName, next.stateName)) {
              orgStillValid = false;
            }
          }
          if (!orgStillValid) {
            if (matchedOrgIds.length === 1) {
              const org = organizations.find((o) => o.id === matchedOrgIds[0]);
              next.organizationId = matchedOrgIds[0];
              next.organizationName =
                org?.name || matched.find((m) => m.organizationId === matchedOrgIds[0])?.organizationName || '';
            } else {
              next.organizationId = '';
              next.organizationName = '';
            }
          }
        } else if (matchedOrgIds.length === 1) {
          const org = organizations.find((o) => o.id === matchedOrgIds[0]);
          next.organizationId = matchedOrgIds[0];
          next.organizationName =
            org?.name || matched.find((m) => m.organizationId === matchedOrgIds[0])?.organizationName || '';
        }
      }
    }
  } else {
    // Even if custom value has no node match, clear clearly conflicting unlocked project
    if (!projLocked && next.projectId && (field === 'stateName' || field === 'districtName')) {
      const activeProj = projects.find((p) => p.id === next.projectId);
      if (
        activeProj &&
        ((field === 'stateName' && activeProj.stateName && !sameGeo(activeProj.stateName, cleanNextValue)) ||
          (field === 'districtName' && activeProj.districtName && !sameGeo(activeProj.districtName, cleanNextValue)))
      ) {
        next.projectId = '';
        next.projectName = '';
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
