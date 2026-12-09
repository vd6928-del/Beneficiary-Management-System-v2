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
        stateName: (d.stateName || '').trim(),
        districtName: (d.districtName || '').trim(),
        tehsilName: (d.tehsilName || '').trim(),
        blockName: (d.blockName || '').trim(),
        clusterName: (d.clusterName || '').trim(),
        gramPanchayat: (d.gramPanchayat || '').trim(),
        villageName: (d.villageName || '').trim(),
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
  fallbackDropdowns?: FallbackGeoDropdowns;
}): CascadedGeoOptions {
  const orderedProjects = sortByEntryOrder(params.projects);
  const sel = params.selection;
  const fb = params.fallbackDropdowns;

  const filteredProjects = sel.organizationId
    ? orderedProjects.filter((p) => p.organizationId === sel.organizationId)
    : orderedProjects;

  const byOrg = sel.organizationId
    ? params.nodes.filter((n) => n.organizationId === sel.organizationId)
    : params.nodes;

  const byProject = sel.projectId
    ? byOrg.filter((n) => n.projectId === sel.projectId)
    : byOrg;

  // Scope strictly to the selected Organization / Project when either is chosen.
  // Only fall back to unlinked Location Directory rows when no org/project nodes exist at all.
  const directoryNodesFallback: LinkedGeoNode[] =
    byProject.length > 0 || sel.projectId || sel.organizationId
      ? byProject
      : params.nodes.length > 0
        ? params.nodes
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

  const linkedStates = dedupeInEntryOrder(directoryNodesFallback.map((n) => n.stateName));
  const states = dedupeInEntryOrder(
    [
      ...(linkedStates.length > 0 ? linkedStates : fb?.states || []),
      ...(fb?.customStates || []),
    ],
    sel.stateName
  );

  const byState = sel.stateName
    ? directoryNodesFallback.filter(
        (n) => !n.stateName || sameGeo(n.stateName, sel.stateName)
      )
    : directoryNodesFallback;

  const linkedDistricts = dedupeInEntryOrder(byState.map((n) => n.districtName));
  const districts = dedupeInEntryOrder(
    [
      ...(linkedDistricts.length > 0 ? linkedDistricts : fb?.districts || []),
      ...(fb?.customDistricts || []),
    ],
    sel.districtName
  );

  const byDistrict = sel.districtName
    ? byState.filter((n) => !n.districtName || sameGeo(n.districtName, sel.districtName))
    : byState;

  const linkedTehsils = dedupeInEntryOrder(byDistrict.map((n) => n.tehsilName));
  const tehsils = dedupeInEntryOrder(
    [
      ...(linkedTehsils.length > 0 ? linkedTehsils : fb?.tehsils || []),
      ...(fb?.customTehsils || []),
    ],
    sel.tehsilName
  );

  const byTehsil = sel.tehsilName
    ? byDistrict.filter((n) => !n.tehsilName || sameGeo(n.tehsilName, sel.tehsilName))
    : byDistrict;

  const linkedBlocks = dedupeInEntryOrder(byTehsil.map((n) => n.blockName));
  const blocks = dedupeInEntryOrder(
    [
      ...(linkedBlocks.length > 0 ? linkedBlocks : fb?.blocks || []),
      ...(fb?.customBlocks || []),
    ],
    sel.blockName
  );

  const byBlock = sel.blockName
    ? byTehsil.filter((n) => !n.blockName || sameGeo(n.blockName, sel.blockName))
    : byTehsil;

  const linkedClusters = dedupeInEntryOrder(byBlock.map((n) => n.clusterName));
  const clusters = dedupeInEntryOrder(
    [
      ...(linkedClusters.length > 0 ? linkedClusters : fb?.clusters || []),
      ...(fb?.customClusters || []),
    ],
    sel.clusterName
  );

  const byCluster = sel.clusterName
    ? byBlock.filter((n) => !n.clusterName || sameGeo(n.clusterName, sel.clusterName))
    : byBlock;

  const linkedGramPanchayats = dedupeInEntryOrder(byCluster.map((n) => n.gramPanchayat));
  const gramPanchayats = dedupeInEntryOrder(
    [
      ...(linkedGramPanchayats.length > 0 ? linkedGramPanchayats : fb?.gramPanchayats || []),
      ...(fb?.customGramPanchayats || []),
    ],
    sel.gramPanchayat
  );

  const byGP = sel.gramPanchayat
    ? byCluster.filter(
        (n) => !n.gramPanchayat || sameGeo(n.gramPanchayat, sel.gramPanchayat)
      )
    : byCluster;

  const allowedSet =
    params.allowedVillages && params.allowedVillages.length > 0
      ? new Set(params.allowedVillages.map((v) => normGeo(v)).filter(Boolean))
      : null;

  const linkedVillages = dedupeInEntryOrder(
    byGP
      .map((n) => n.villageName)
      .filter((v) => !allowedSet || !v || allowedSet.has(normGeo(v)))
  );

  const fallbackVillagesFiltered = (
    linkedVillages.length > 0 ? linkedVillages : fb?.villages || []
  ).filter((v) => !allowedSet || !v || allowedSet.has(normGeo(v)));

  const customVillagesFiltered = (fb?.customVillages || []).filter(
    (v) => !allowedSet || !v || allowedSet.has(normGeo(v))
  );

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
  fallbackDropdowns?: FallbackGeoDropdowns;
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
  } = params;

  const next: GeoHierarchyState = { ...current };

  const pickSingle = (arr: string[]): string => (arr.length === 1 ? arr[0] : '');

  const cascadeForward = (
    draft: GeoHierarchyState,
    startAfter: GeoHierarchyField
  ): GeoHierarchyState => {
    const order: GeoHierarchyField[] = [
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
    const startIdx = order.indexOf(startAfter);
    const out: GeoHierarchyState = { ...draft };

    for (let i = startIdx + 1; i < order.length; i++) {
      const f = order[i];
      if (f === 'projectId') continue;
      const opts = getCascadedGeoOptions({
        nodes,
        projects,
        locationDirectory,
        selection: out,
        allowedVillages,
        fallbackDropdowns,
      });
      if (f === 'stateName' && !out.stateName) out.stateName = pickSingle(opts.states);
      else if (f === 'districtName' && !out.districtName) out.districtName = pickSingle(opts.districts);
      else if (f === 'tehsilName' && !out.tehsilName) out.tehsilName = pickSingle(opts.tehsils);
      else if (f === 'blockName' && !out.blockName) out.blockName = pickSingle(opts.blocks);
      else if (f === 'clusterName' && !out.clusterName) out.clusterName = pickSingle(opts.clusters);
      else if (f === 'gramPanchayat' && !out.gramPanchayat)
        out.gramPanchayat = pickSingle(opts.gramPanchayats);
      else if (f === 'villageName' && !out.villageName)
        out.villageName = pickSingle(opts.villages);
    }
    return out;
  };

  const reverseFillOrgAndProject = (
    draft: GeoHierarchyState,
    matched: LinkedGeoNode[]
  ): void => {
    if (!draft.projectId) {
      const pIds = dedupeInEntryOrder(matched.map((m) => m.projectId));
      if (pIds.length === 1) {
        const p = projects.find((x) => x.id === pIds[0]);
        if (p) {
          draft.projectId = p.id;
          draft.projectName = p.name;
          if (!draft.organizationId && p.organizationId) {
            const org = organizations.find((o) => o.id === p.organizationId);
            draft.organizationId = p.organizationId;
            draft.organizationName = p.organizationName || org?.name || '';
          }
        }
      }
    }
    if (!draft.organizationId) {
      const oIds = dedupeInEntryOrder(matched.map((m) => m.organizationId));
      if (oIds.length === 1) {
        const org = organizations.find((o) => o.id === oIds[0]);
        draft.organizationId = oIds[0];
        draft.organizationName =
          org?.name || matched.find((m) => m.organizationId === oIds[0])?.organizationName || '';
      }
    }
  };

  const keepIfCompatible = (
    draft: GeoHierarchyState,
    prev: GeoHierarchyState,
    fromField: GeoHierarchyField
  ): GeoHierarchyState => {
    const order: GeoHierarchyField[] = [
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
    const startIdx = order.indexOf(fromField);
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
    for (let i = startIdx + 1; i < order.length; i++) {
      const f = order[i];
      if (f === 'projectId') continue;
      const prevVal = String((prev as unknown as Record<string, string>)[f] || '').trim();
      if (!prevVal) continue;
      const underDraft = nodes.filter(matchesUnderDraft);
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
    const org = organizations.find((o) => o.id === nextValue);
    next.organizationId = nextValue;
    next.organizationName = org?.name || '';

    const validProjects = nextValue
      ? projects.filter((p) => p.organizationId === nextValue)
      : projects;
    const keepsProj =
      next.projectId && validProjects.some((p) => p.id === next.projectId);
    if (!keepsProj) {
      if (nextValue && validProjects.length === 1) {
        const onlyProj = validProjects[0];
        next.projectId = onlyProj.id;
        next.projectName = onlyProj.name;
      } else {
        next.projectId = '';
        next.projectName = '';
      }
    }

    const activeProj = next.projectId
      ? validProjects.find((p) => p.id === next.projectId)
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

    if (!nextValue) return next;

    const opts = getCascadedGeoOptions({
      nodes,
      projects,
      locationDirectory,
      selection: next,
      allowedVillages,
      fallbackDropdowns,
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

    const preserved = keepIfCompatible(next, current, 'projectId');
    Object.assign(next, preserved);

    if (!nextValue) return next;

    const opts = getCascadedGeoOptions({
      nodes,
      projects,
      locationDirectory,
      selection: next,
      allowedVillages,
      fallbackDropdowns,
    });
    if (!next.stateName) next.stateName = pickSingle(opts.states);
    if (!next.districtName) {
      const singleDistrict = pickSingle(opts.districts);
      if (singleDistrict) {
        next.districtName = singleDistrict;
      } else if (
        proj?.districtName &&
        opts.districts.some((d) => sameGeo(d, proj.districtName))
      ) {
        next.districtName = proj.districtName;
      }
    }

    return cascadeForward(next, 'projectId');
  }

  if (field === 'stateName') {
    next.stateName = nextValue;
    next.districtName = '';
    next.tehsilName = '';
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';
    Object.assign(next, keepIfCompatible(next, current, 'stateName'));
    if (!nextValue) return next;

    const matched = nodes.filter(
      (n) =>
        (!next.organizationId || n.organizationId === next.organizationId) &&
        (!next.projectId || n.projectId === next.projectId) &&
        sameGeo(n.stateName, nextValue)
    );
    reverseFillOrgAndProject(next, matched);
    return cascadeForward(next, 'stateName');
  }

  if (field === 'districtName') {
    next.districtName = nextValue;
    next.tehsilName = '';
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';
    Object.assign(next, keepIfCompatible(next, current, 'districtName'));

    if (!nextValue) return next;

    const matched = nodes.filter(
      (n) =>
        (!next.organizationId || n.organizationId === next.organizationId) &&
        (!next.projectId || n.projectId === next.projectId) &&
        sameGeo(n.districtName, nextValue)
    );
    if (!next.stateName) {
      const st = dedupeInEntryOrder(matched.map((m) => m.stateName));
      if (st.length === 1) next.stateName = st[0];
    }
    reverseFillOrgAndProject(next, matched);
    return cascadeForward(next, 'districtName');
  }

  if (field === 'tehsilName') {
    next.tehsilName = nextValue;
    next.blockName = '';
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';
    Object.assign(next, keepIfCompatible(next, current, 'tehsilName'));

    if (!nextValue) return next;

    const matched = nodes.filter(
      (n) =>
        (!next.organizationId || n.organizationId === next.organizationId) &&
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
    reverseFillOrgAndProject(next, matched);
    return cascadeForward(next, 'tehsilName');
  }

  if (field === 'blockName') {
    next.blockName = nextValue;
    next.clusterName = '';
    next.gramPanchayat = '';
    next.villageName = '';
    Object.assign(next, keepIfCompatible(next, current, 'blockName'));

    if (!nextValue) return next;

    const matched = nodes.filter(
      (n) =>
        (!next.organizationId || n.organizationId === next.organizationId) &&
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
    reverseFillOrgAndProject(next, matched);
    return cascadeForward(next, 'blockName');
  }

  if (field === 'clusterName') {
    next.clusterName = nextValue;
    next.gramPanchayat = '';
    next.villageName = '';
    Object.assign(next, keepIfCompatible(next, current, 'clusterName'));

    if (!nextValue) return next;

    const matched = nodes.filter(
      (n) =>
        (!next.organizationId || n.organizationId === next.organizationId) &&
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
    reverseFillOrgAndProject(next, matched);
    return cascadeForward(next, 'clusterName');
  }

  if (field === 'gramPanchayat') {
    next.gramPanchayat = nextValue;
    next.villageName = '';
    Object.assign(next, keepIfCompatible(next, current, 'gramPanchayat'));

    if (!nextValue) return next;

    const matched = nodes.filter(
      (n) =>
        (!next.organizationId || n.organizationId === next.organizationId) &&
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
    reverseFillOrgAndProject(next, matched);
    return cascadeForward(next, 'gramPanchayat');
  }

  // field === 'villageName': auto-fill entire parent chain Village -> GP -> Cluster -> Block -> Tehsil -> District -> State -> Project -> Organization
  next.villageName = nextValue;
  if (nextValue) {
    const contextMatched = nodes.filter(
      (n) =>
        (!next.organizationId || n.organizationId === next.organizationId) &&
        (!next.projectId || n.projectId === next.projectId) &&
        (!next.stateName || sameGeo(n.stateName, next.stateName)) &&
        (!next.districtName || sameGeo(n.districtName, next.districtName)) &&
        (!next.tehsilName || sameGeo(n.tehsilName, next.tehsilName)) &&
        (!next.blockName || sameGeo(n.blockName, next.blockName)) &&
        (!next.clusterName || sameGeo(n.clusterName, next.clusterName)) &&
        (!next.gramPanchayat || sameGeo(n.gramPanchayat, next.gramPanchayat)) &&
        sameGeo(n.villageName, nextValue)
    );

    const matched =
      contextMatched.length > 0
        ? contextMatched
        : nodes.filter(
            (n) =>
              (!next.organizationId || n.organizationId === next.organizationId) &&
              (!next.projectId || n.projectId === next.projectId) &&
              sameGeo(n.villageName, nextValue)
          );

    if (matched.length > 0) {
      reverseFillOrgAndProject(next, matched);
      const exact = matched[0];
      const states = dedupeInEntryOrder(matched.map((m) => m.stateName));
      const districts = dedupeInEntryOrder(matched.map((m) => m.districtName));
      const tehsils = dedupeInEntryOrder(matched.map((m) => m.tehsilName));
      const blocks = dedupeInEntryOrder(matched.map((m) => m.blockName));
      const clusters = dedupeInEntryOrder(matched.map((m) => m.clusterName));
      const gps = dedupeInEntryOrder(matched.map((m) => m.gramPanchayat));

      if (!next.stateName && states.length === 1) next.stateName = states[0];
      if (!next.districtName && districts.length === 1) next.districtName = districts[0];
      if (!next.tehsilName && tehsils.length === 1) next.tehsilName = tehsils[0];
      if (!next.blockName && blocks.length === 1) next.blockName = blocks[0];
      if (!next.clusterName && clusters.length === 1) next.clusterName = clusters[0];
      if (!next.gramPanchayat && gps.length === 1) next.gramPanchayat = gps[0];
      if (exact.villageName) next.villageName = exact.villageName;
    }

    // If State or District is still empty (e.g. village came from fallback/dropdownOptions),
    // auto-fill when there is a single unambiguous State / District in the active workspace.
    if (!next.stateName || !next.districtName) {
      const opts = getCascadedGeoOptions({
        nodes,
        projects,
        locationDirectory,
        selection: next,
        allowedVillages,
        fallbackDropdowns,
      });
      if (!next.stateName) next.stateName = pickSingle(opts.states);
      if (!next.districtName) {
        const afterStateOpts = getCascadedGeoOptions({
          nodes,
          projects,
          locationDirectory,
          selection: next,
          allowedVillages,
          fallbackDropdowns,
        });
        next.districtName = pickSingle(afterStateOpts.districts);
      }
    }
  }
  return next;
}
