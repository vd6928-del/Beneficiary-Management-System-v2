/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CalendarClock,
  Check,
  ChevronDown,
  FolderKanban,
  HelpCircle,
  Layers,
  Lock,
  MapPin,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { usePortalConfig } from '../contexts/PortalConfigContext';
import {
  EMPTY_GEO_PROJECT_FILTERS,
  createOrgMatchContext,
  recordMatchesOrganization,
  type AllDomainData,
  type GeoProjectFilters,
} from '../utils/analytics';
import type { CustomForm } from '../types';
import SidebarCategoryDropdown, {
  type CategorizableFormItem,
} from './SidebarCategoryDropdown';
import HeaderFavoriteFormsDropdown from './HeaderFavoriteFormsDropdown';
import PortalHelpDataFlowModal from './PortalHelpDataFlowModal';

interface PortalTopBannerProps {
  domainData: AllDomainData;
  geoFilters: GeoProjectFilters;
  onChangeGeoFilters: (next: GeoProjectFilters) => void;
  canManageProjects: boolean;
  onOpenProjectsManager: () => void;
  activeTab: string;
  activeTempFormId: string | null;
  tempFormInitialMode: 'list' | 'archived' | 'design' | 'fill' | 'import';
  predefinedItems: CategorizableFormItem[];
  favoriteCandidateItems?: CategorizableFormItem[];
  tempForms: CustomForm[];
  canDesignTempForms: boolean;
  allowedThemes?: string[];
  currentUserUid?: string;
  workspaceOwnerUid?: string;
  onSelectTab: (tabId: string) => void;
  onOpenTempForm: (formId: string) => void;
  onDesignNewTempForm: () => void;
  activeCraSelection?: { theme: string; formKey: string } | null;
  onOpenCraRelatedForm?: (themeLabel: string, formKey: string) => void;
}

type OpenMenu =
  | 'org'
  | 'project'
  | 'clusters'
  | 'villages'
  | 'category'
  | 'favorites'
  | 'clock'
  | null;

const norm = (val: unknown): string => String(val ?? '').trim().toLowerCase();

function getFinancialYearLabel(d: Date): string {
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1-12
  const start = month >= 4 ? year : year - 1;
  return `FY ${start}-${String(start + 1).slice(-2)}`;
}

export default function PortalTopBanner({
  domainData,
  geoFilters,
  onChangeGeoFilters,
  canManageProjects,
  onOpenProjectsManager,
  activeTab,
  activeTempFormId,
  tempFormInitialMode,
  predefinedItems,
  favoriteCandidateItems,
  tempForms,
  canDesignTempForms,
  allowedThemes,
  currentUserUid,
  workspaceOwnerUid,
  onSelectTab,
  onOpenTempForm,
  onDesignNewTempForm,
  activeCraSelection,
  onOpenCraRelatedForm,
}: PortalTopBannerProps) {
  const {
    organizations,
    scopedProjects: portalScopedProjects,
    projectLocations,
    userAssignedOrganizationIds,
    activeOrganizationId,
    isOrganizationLocked,
    setActiveOrganizationId,
    activeProjectId,
    isProjectLocked,
    setActiveProjectId,
  } = usePortalConfig();
  const isMultiAssignedOrgs = Boolean(
    !isOrganizationLocked && userAssignedOrganizationIds && userAssignedOrganizationIds.length > 1
  );

  const selectedOrgId = geoFilters.organization || activeOrganizationId || 'ALL';
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [now, setNow] = useState<Date>(() => new Date());
  const [use24Hour, setUse24Hour] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cra_header_clock_24h') === 'true';
    } catch {
      return false;
    }
  });

  const bannerRef = useRef<HTMLDivElement | null>(null);

  // Live 1-second clock tick
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Close popovers on outside click or Escape key
  useEffect(() => {
    if (!openMenu) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (bannerRef.current && !bannerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  const activeProject = useMemo(() => {
    if (!geoFilters.project || geoFilters.project === 'ALL') return null;
    if (geoFilters.project.startsWith('name:')) {
      const targetName = norm(geoFilters.project.slice(5));
      return portalScopedProjects.find((p) => norm(p.name) === targetName) || null;
    }
    return portalScopedProjects.find((p) => p.id === geoFilters.project) || null;
  }, [geoFilters.project, portalScopedProjects]);

  const effectiveOrg = useMemo(() => {
    if (selectedOrgId !== 'ALL') {
      return organizations.find((o) => o.id === selectedOrgId) || null;
    }
    if (activeProject?.organizationId) {
      return organizations.find((o) => o.id === activeProject.organizationId) || null;
    }
    if (organizations.length === 1) {
      return organizations[0];
    }
    return null;
  }, [selectedOrgId, activeProject, organizations]);

  const scopedProjects = useMemo(() => {
    if (selectedOrgId === 'ALL') return portalScopedProjects;
    return portalScopedProjects.filter((p) => p.organizationId === selectedOrgId);
  }, [portalScopedProjects, selectedOrgId]);

  // Display names for Organization and Project
  const organizationDisplayName = useMemo(() => {
    if (effectiveOrg) return effectiveOrg.name;
    if (activeProject?.organizationName) return activeProject.organizationName;
    if (organizations.length > 1) {
      return isMultiAssignedOrgs
        ? `Assigned Orgs (${organizations.length})`
        : `All Organizations (${organizations.length})`;
    }
    const activeOrg = organizations.find((o) => o.status === 'Active') || organizations[0];
    if (activeOrg) return activeOrg.name;
    return 'Not Configured';
  }, [effectiveOrg, activeProject, organizations, isMultiAssignedOrgs]);

  const projectDisplayName = useMemo(() => {
    if (activeProject) return activeProject.name;
    if (geoFilters.project && geoFilters.project.startsWith('name:')) {
      return geoFilters.project.slice(5);
    }
    if (scopedProjects.length === 1) return scopedProjects[0].name;
    if (scopedProjects.length > 1) return `All Projects (${scopedProjects.length})`;
    return 'All Projects';
  }, [activeProject, geoFilters.project, scopedProjects]);

  // Compute working clusters and working villages strictly scoped to the selected org / project
  const { workingClusters, workingVillages } = useMemo(() => {
    const orgCtx = createOrgMatchContext(selectedOrgId, organizations, portalScopedProjects);
    const allowedProjectIds = new Set<string>();
    const allowedProjectNames = new Set<string>();

    if (activeProject) {
      allowedProjectIds.add(activeProject.id);
      allowedProjectNames.add(norm(activeProject.name));
    } else if (selectedOrgId !== 'ALL') {
      scopedProjects.forEach((p) => {
        allowedProjectIds.add(p.id);
        allowedProjectNames.add(norm(p.name));
      });
    }

    const isScoped = allowedProjectIds.size > 0 || selectedOrgId !== 'ALL';

    const matchesScope = (rec: Record<string, any>): boolean => {
      if (!recordMatchesOrganization(rec, orgCtx)) return false;
      if (!activeProject) return true;
      const recProjId = String(rec.projectId || '').trim();
      if (recProjId) return recProjId === activeProject.id;
      const recProjName = norm(rec.projectName || rec.nameOfProject);
      if (recProjName && allowedProjectNames.has(recProjName)) return true;
      const projVillages = new Set(
        projectLocations
          .filter((l) => l.projectId === activeProject.id)
          .map((l) => norm(l.village))
      );
      if (rec.village && projVillages.has(norm(rec.village))) return true;
      return false;
    };

    const clusterMap = new Map<
      string,
      { name: string; villages: Set<string>; records: number }
    >();
    const villageMap = new Map<
      string,
      { name: string; clusters: Set<string>; records: number }
    >();

    const registerCluster = (rawName: unknown, villageName?: unknown, isRecord = false) => {
      const clean = String(rawName || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!clusterMap.has(key)) {
        clusterMap.set(key, { name: clean, villages: new Set(), records: 0 });
      }
      const entry = clusterMap.get(key)!;
      const cleanVillage = String(villageName || '').trim();
      if (cleanVillage) entry.villages.add(cleanVillage);
      if (isRecord) entry.records += 1;
    };

    const registerVillage = (rawName: unknown, clusterName?: unknown, isRecord = false) => {
      const clean = String(rawName || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!villageMap.has(key)) {
        villageMap.set(key, { name: clean, clusters: new Set(), records: 0 });
      }
      const entry = villageMap.get(key)!;
      const cleanCluster = String(clusterName || '').trim();
      if (cleanCluster) entry.clusters.add(cleanCluster);
      if (isRecord) entry.records += 1;
    };

    // 1. Registered projects & project locations
    const relevantProjects = activeProject
      ? [activeProject]
      : selectedOrgId !== 'ALL'
        ? scopedProjects
        : portalScopedProjects;

    relevantProjects.forEach((p) => {
      if (p.clusterName) registerCluster(p.clusterName);
    });

    const relevantProjectIdSet = new Set(relevantProjects.map((p) => p.id));
    projectLocations.forEach((loc) => {
      if (isScoped && !relevantProjectIdSet.has(loc.projectId)) return;
      if (loc.cluster) registerCluster(loc.cluster, loc.village, false);
      if (loc.village) registerVillage(loc.village, loc.cluster, false);
    });

    // 2. Live records across all forms
    const allRecordArrays: Array<Record<string, any>[]> = [
      domainData.beneficiaries,
      domainData.landRecords || [],
      domainData.activities,
      domainData.trainings,
      domainData.nutritionLogs,
      domainData.convergences,
      domainData.sprinklers,
      domainData.cropDemoRecords,
      domainData.waterBudgets,
      domainData.netPlans,
      domainData.rainfallLogs,
      domainData.dugwellLogs,
      domainData.waterStorageStructures || [],
      domainData.swcWorks || [],
      domainData.cropCuttingLogs,
      domainData.kharifCropSurveys || [],
      domainData.rabiCropSurveys || [],
      domainData.zaidCropSurveys || [],
    ];

    allRecordArrays.forEach((arr) => {
      arr.forEach((rec) => {
        if (!matchesScope(rec)) return;
        const clusterVal = rec.clusterName || rec.cluster;
        const villageVal = rec.village || rec.villageName;
        if (clusterVal) registerCluster(clusterVal, villageVal, true);
        if (villageVal) registerVillage(villageVal, clusterVal, true);
      });
    });

    const sortedClusters = Array.from(clusterMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    const sortedVillages = Array.from(villageMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    return {
      workingClusters: sortedClusters,
      workingVillages: sortedVillages,
    };
  }, [activeProject, selectedOrgId, organizations, scopedProjects, portalScopedProjects, projectLocations, domainData]);

  const handleSelectOrg = (orgId: string) => {
    if (isOrganizationLocked) return;
    setActiveOrganizationId(orgId);
    setOpenMenu(null);
    if (orgId === 'ALL') {
      const nextProj = isProjectLocked ? activeProjectId : 'ALL';
      if (!isProjectLocked) setActiveProjectId('ALL');
      onChangeGeoFilters({
        ...EMPTY_GEO_PROJECT_FILTERS,
        organization: 'ALL',
        project: nextProj,
      });
      return;
    }
    const orgProjects = portalScopedProjects.filter((p) => p.organizationId === orgId);
    const nextProj = isProjectLocked
      ? activeProjectId
      : orgProjects.length === 1
        ? orgProjects[0].id
        : 'ALL';
    if (!isProjectLocked) {
      setActiveProjectId(nextProj);
    }
    onChangeGeoFilters({
      ...EMPTY_GEO_PROJECT_FILTERS,
      organization: orgId,
      project: nextProj,
    });
  };

  const handleSelectProject = (projectId: string) => {
    if (isProjectLocked && projectId !== activeProjectId) return;
    setActiveProjectId(projectId);
    setOpenMenu(null);
    if (projectId === 'ALL') {
      onChangeGeoFilters({
        ...EMPTY_GEO_PROJECT_FILTERS,
        organization: selectedOrgId,
        project: 'ALL',
      });
      return;
    }
    const proj = portalScopedProjects.find((p) => p.id === projectId);
    const nextOrgId =
      proj?.organizationId && !isOrganizationLocked
        ? proj.organizationId
        : selectedOrgId;
    if (proj?.organizationId && !isOrganizationLocked) {
      setActiveOrganizationId(proj.organizationId);
    }
    onChangeGeoFilters({
      ...EMPTY_GEO_PROJECT_FILTERS,
      organization: nextOrgId,
      project: projectId,
      state: proj?.stateName || 'ALL',
      district: proj?.districtName || 'ALL',
    });
  };

  const handleSelectCluster = (clusterName: string) => {
    setOpenMenu(null);
    onChangeGeoFilters({
      ...geoFilters,
      cluster: clusterName,
      gramPanchayat: 'ALL',
      village: 'ALL',
    });
  };

  const handleSelectVillage = (villageName: string) => {
    setOpenMenu(null);
    onChangeGeoFilters({
      ...geoFilters,
      village: villageName,
    });
  };

  const toggleClockFormat = () => {
    setUse24Hour((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('cra_header_clock_24h', String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const formattedDate = useMemo(
    () =>
      now.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    [now]
  );

  const formattedTime = useMemo(
    () =>
      now.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: !use24Hour,
      }),
    [now, use24Hour]
  );

  const hasActiveScopeFilter =
    (!isOrganizationLocked && selectedOrgId !== 'ALL') ||
    (!isProjectLocked && geoFilters.project !== 'ALL') ||
    geoFilters.state !== 'ALL' ||
    geoFilters.district !== 'ALL' ||
    geoFilters.block !== 'ALL' ||
    geoFilters.cluster !== 'ALL' ||
    geoFilters.gramPanchayat !== 'ALL' ||
    geoFilters.village !== 'ALL';

  const handleResetScope = () => {
    const nextOrg = isOrganizationLocked ? activeOrganizationId : 'ALL';
    const nextProj = isProjectLocked ? activeProjectId : 'ALL';
    if (!isOrganizationLocked) {
      setActiveOrganizationId('ALL');
    }
    if (!isProjectLocked) {
      setActiveProjectId('ALL');
    }
    onChangeGeoFilters({
      ...EMPTY_GEO_PROJECT_FILTERS,
      organization: nextOrg,
      project: nextProj,
    });
    setOpenMenu(null);
  };

  return (
    <div
      ref={bannerRef}
      data-ui-header="true"
      role="region"
      aria-label="Organization, Project, Working Coverage and Live Clock"
      className="w-full bg-[#99B1FF] text-slate-900 border-b border-[#7894F2] shrink-0 z-40 relative select-none"
    >
      <div className="px-4 lg:px-6 min-h-[52px] py-1.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-4 gap-y-1.5">
        {/* Left & Center: Organization, Project, Working Clusters, Working Villages */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 sm:gap-2 min-w-0">
          {/* 1. Organization Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'org' ? null : 'org'))}
              className={`group flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700/50 ${
                openMenu === 'org'
                  ? 'bg-blue-900/15 text-slate-950'
                  : 'hover:bg-blue-900/10 text-slate-900'
              }`}
              title="Switch Organization"
            >
              <Building2 className="w-4 h-4 text-blue-800 shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] font-medium text-slate-700 leading-none">
                  Organization
                </div>
                <div className="text-xs font-semibold text-slate-900 truncate max-w-[160px] xl:max-w-[220px] mt-0.5 flex items-center gap-1">
                  <span className="truncate">{organizationDisplayName}</span>
                  <ChevronDown
                    className={`w-3 h-3 text-slate-700 shrink-0 transition-transform duration-150 ${
                      openMenu === 'org' ? 'rotate-180 text-slate-950' : ''
                    }`}
                  />
                </div>
              </div>
            </button>

            {openMenu === 'org' && (
              <div className="absolute left-0 top-full mt-1.5 w-72 bg-white text-slate-800 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50">
                <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {isOrganizationLocked
                      ? 'Assigned Organization'
                      : isMultiAssignedOrgs
                        ? 'Assigned Organizations'
                        : 'Organization Workspace'}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {isOrganizationLocked
                      ? 'Isolated'
                      : isMultiAssignedOrgs
                        ? `${organizations.length} assigned`
                        : `${organizations.length} total`}
                  </span>
                </div>
                <div className="max-h-60 overflow-y-auto py-1">
                  {!isOrganizationLocked && (
                    <button
                      type="button"
                      onClick={() => handleSelectOrg('ALL')}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                        selectedOrgId === 'ALL'
                          ? 'bg-blue-50 text-blue-700 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate">
                        {isMultiAssignedOrgs
                          ? `All Assigned Organizations (${organizations.length})`
                          : 'All Organizations'}
                      </span>
                      {selectedOrgId === 'ALL' && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  )}
                  {organizations.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-500">
                      No organizations created yet.
                    </div>
                  ) : (
                    organizations.map((org) => {
                      const active = selectedOrgId === org.id;
                      return (
                        <button
                          key={org.id}
                          type="button"
                          onClick={() => handleSelectOrg(org.id)}
                          disabled={isOrganizationLocked && !active}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-blue-50 text-blue-700 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium flex items-center gap-1.5">
                              <span className="truncate">{org.name}</span>
                              {isOrganizationLocked && active && (
                                <Lock className="w-3 h-3 text-blue-600 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {org.code} · {org.districtName}, {org.stateName}
                            </div>
                          </div>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
                {canManageProjects && (
                  <div className="border-t border-slate-100 pt-1 px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenProjectsManager();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-1.5 transition-colors"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>Manage Organizations &amp; Projects</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <span className="h-7 w-px bg-blue-900/20 shrink-0" aria-hidden="true" />

          {/* 2. Project Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'project' ? null : 'project'))}
              className={`group flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700/50 ${
                openMenu === 'project'
                  ? 'bg-blue-900/15 text-slate-950'
                  : 'hover:bg-blue-900/10 text-slate-900'
              }`}
              title="Switch Active Project"
            >
              <FolderKanban className="w-4 h-4 text-blue-800 shrink-0" />
              <div className="min-w-0">
                <div className="text-[10px] font-medium text-slate-700 leading-none">
                  Project
                </div>
                <div className="text-xs font-semibold text-slate-900 truncate max-w-[160px] xl:max-w-[230px] mt-0.5 flex items-center gap-1">
                  <span className="truncate">{projectDisplayName}</span>
                  <ChevronDown
                    className={`w-3 h-3 text-slate-700 shrink-0 transition-transform duration-150 ${
                      openMenu === 'project' ? 'rotate-180 text-slate-950' : ''
                    }`}
                  />
                </div>
              </div>
            </button>

            {openMenu === 'project' && (
              <div className="absolute left-0 top-full mt-1.5 w-80 bg-white text-slate-800 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50">
                <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {isProjectLocked ? 'Assigned Project' : 'Select Project'}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {isProjectLocked ? 'Isolated' : `${scopedProjects.length} active`}
                  </span>
                </div>
                <div className="max-h-64 overflow-y-auto py-1">
                  {!isProjectLocked && (
                    <button
                      type="button"
                      onClick={() => handleSelectProject('ALL')}
                      className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                        geoFilters.project === 'ALL'
                          ? 'bg-blue-50 text-blue-700 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>All Projects ({scopedProjects.length})</span>
                      {geoFilters.project === 'ALL' && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  )}
                  {scopedProjects.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-500">
                      No projects found for the selected organization.
                    </div>
                  ) : (
                    scopedProjects.map((proj) => {
                      const isSelected = geoFilters.project === proj.id;
                      const locSummary = [
                        proj.districtName,
                        proj.tehsil,
                        proj.blockName,
                        proj.clusterName,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => handleSelectProject(proj.id)}
                          disabled={isProjectLocked && !isSelected}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                            isSelected
                              ? 'bg-blue-50 text-blue-700 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium flex items-center gap-1.5">
                              <span className="truncate">
                                {proj.name}{' '}
                                {proj.code && (
                                  <span className="text-slate-400 font-normal">
                                    ({proj.code})
                                  </span>
                                )}
                              </span>
                              {isProjectLocked && isSelected && (
                                <Lock className="w-3 h-3 text-blue-600 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {locSummary || proj.stateName}
                            </div>
                          </div>
                          {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
                {canManageProjects && (
                  <div className="border-t border-slate-100 pt-1 px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenProjectsManager();
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 flex items-center gap-1.5 transition-colors"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>Create or Update Project Details</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <span className="h-7 w-px bg-blue-900/20 shrink-0" aria-hidden="true" />

          {/* 3. Total Working Clusters (Interactive Cluster Filter) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'clusters' ? null : 'clusters'))}
              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700/50 ${
                openMenu === 'clusters' || geoFilters.cluster !== 'ALL'
                  ? 'bg-blue-900/15 text-slate-950'
                  : 'hover:bg-blue-900/10 text-slate-900'
              }`}
              title="View or Filter by Working Cluster"
            >
              <Layers className="w-4 h-4 text-blue-800 shrink-0" />
              <div className="whitespace-nowrap">
                <div className="text-[10px] font-medium text-slate-700 leading-none">
                  Working Clusters
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <span className="font-mono tabular-nums">{workingClusters.length}</span>
                  {geoFilters.cluster !== 'ALL' && (
                    <>
                      <span className="text-slate-500 font-normal" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-blue-900 font-semibold truncate max-w-[100px] underline decoration-blue-700/60">
                        {geoFilters.cluster}
                      </span>
                    </>
                  )}
                  <ChevronDown
                    className={`w-3 h-3 text-slate-700 transition-transform duration-150 ${
                      openMenu === 'clusters' ? 'rotate-180 text-slate-950' : ''
                    }`}
                  />
                </div>
              </div>
            </button>

            {openMenu === 'clusters' && (
              <div className="absolute left-0 top-full mt-1.5 w-72 bg-white text-slate-800 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50">
                <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Working Clusters (Click to Filter)
                  </span>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-700">
                    {workingClusters.length} total
                  </span>
                </div>
                <div className="max-h-60 overflow-y-auto py-1">
                  <button
                    type="button"
                    onClick={() => handleSelectCluster('ALL')}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      geoFilters.cluster === 'ALL'
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>All Working Clusters ({workingClusters.length})</span>
                    {geoFilters.cluster === 'ALL' && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                  {workingClusters.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-500">
                      No clusters recorded under the current scope.
                    </div>
                  ) : (
                    workingClusters.map((c) => {
                      const active =
                        String(geoFilters.cluster ?? '').trim().toLowerCase() ===
                        String(c.name ?? '').trim().toLowerCase();
                      return (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => handleSelectCluster(c.name)}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-blue-50 text-blue-700 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold truncate">{c.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {c.villages.size} village{c.villages.size === 1 ? '' : 's'}
                            </div>
                          </div>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              {c.records}
                            </span>
                            {active && <Check className="w-3.5 h-3.5 text-blue-600" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <span className="h-7 w-px bg-blue-900/20 shrink-0" aria-hidden="true" />

          {/* 4. Total Working Villages (Interactive Village Filter) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'villages' ? null : 'villages'))}
              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700/50 ${
                openMenu === 'villages' || geoFilters.village !== 'ALL'
                  ? 'bg-blue-900/15 text-slate-950'
                  : 'hover:bg-blue-900/10 text-slate-900'
              }`}
              title="View or Filter by Working Village"
            >
              <MapPin className="w-4 h-4 text-blue-800 shrink-0" />
              <div className="whitespace-nowrap">
                <div className="text-[10px] font-medium text-slate-700 leading-none">
                  Working Villages
                </div>
                <div className="text-xs font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <span className="font-mono tabular-nums">{workingVillages.length}</span>
                  {geoFilters.village !== 'ALL' && (
                    <>
                      <span className="text-slate-500 font-normal" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-blue-900 font-semibold truncate max-w-[110px] underline decoration-blue-700/60">
                        {geoFilters.village}
                      </span>
                    </>
                  )}
                  <ChevronDown
                    className={`w-3 h-3 text-slate-700 transition-transform duration-150 ${
                      openMenu === 'villages' ? 'rotate-180 text-slate-950' : ''
                    }`}
                  />
                </div>
              </div>
            </button>

            {openMenu === 'villages' && (
              <div className="absolute left-0 top-full mt-1.5 w-72 bg-white text-slate-800 rounded-xl border border-slate-200 shadow-xl py-1.5 z-50">
                <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Working Villages (Click to Filter)
                  </span>
                  <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-700">
                    {workingVillages.length} total
                  </span>
                </div>
                <div className="max-h-64 overflow-y-auto py-1">
                  <button
                    type="button"
                    onClick={() => handleSelectVillage('ALL')}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                      geoFilters.village === 'ALL'
                        ? 'bg-blue-50 text-blue-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>All Working Villages ({workingVillages.length})</span>
                    {geoFilters.village === 'ALL' && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                  {workingVillages.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-slate-500">
                      No villages recorded under the current scope.
                    </div>
                  ) : (
                    workingVillages.map((v) => {
                      const active = geoFilters.village === v.name;
                      const clusterText = Array.from(v.clusters).join(', ');
                      return (
                        <button
                          key={v.name}
                          type="button"
                          onClick={() => handleSelectVillage(v.name)}
                          className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? 'bg-blue-50 text-blue-700 font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium">{v.name}</div>
                            {clusterText && (
                              <div className="text-[11px] text-slate-500 truncate">
                                {clusterText}
                              </div>
                            )}
                          </div>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">
                              {v.records}
                            </span>
                            {active && <Check className="w-3.5 h-3.5 text-blue-600" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <span className="h-6 w-px bg-blue-900/20 hidden sm:block shrink-0" />

          {/* 5. Form Categories Dropdown (Shifted from Sidebar to Header) */}
          <SidebarCategoryDropdown
            variant="header"
            isOpen={openMenu === 'category'}
            onToggleOpen={() => setOpenMenu((m) => (m === 'category' ? null : 'category'))}
            onClose={() => setOpenMenu(null)}
            activeTab={activeTab}
            activeTempFormId={activeTempFormId}
            tempFormInitialMode={tempFormInitialMode}
            predefinedItems={predefinedItems}
            tempForms={tempForms}
            canDesignTempForms={canDesignTempForms}
            allowedThemes={allowedThemes}
            onSelectTab={onSelectTab}
            onOpenTempForm={onOpenTempForm}
            onDesignNewTempForm={onDesignNewTempForm}
            activeCraSelection={activeCraSelection}
            onOpenCraRelatedForm={onOpenCraRelatedForm}
          />

          <span className="h-6 w-px bg-blue-900/20 hidden sm:block shrink-0" />

          {/* 6. My Favorite Forms Dropdown (Quick Open & Manage) */}
          <HeaderFavoriteFormsDropdown
            isOpen={openMenu === 'favorites'}
            onToggleOpen={() => setOpenMenu((m) => (m === 'favorites' ? null : 'favorites'))}
            onClose={() => setOpenMenu(null)}
            userUid={currentUserUid || ''}
            workspaceOwnerUid={workspaceOwnerUid || currentUserUid || ''}
            activeTab={activeTab}
            activeTempFormId={activeTempFormId}
            tempFormInitialMode={tempFormInitialMode}
            candidateItems={favoriteCandidateItems || predefinedItems}
            tempForms={tempForms}
            onSelectTab={onSelectTab}
            onOpenTempForm={onOpenTempForm}
            activeCraSelection={activeCraSelection}
            onOpenCraRelatedForm={onOpenCraRelatedForm}
          />

          {hasActiveScopeFilter && (
            <button
              type="button"
              onClick={handleResetScope}
              className="ml-1 px-2 py-1 rounded-md text-[11px] font-medium text-blue-900 hover:bg-blue-900/15 hover:text-slate-950 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              title="Reset Organization, Project & Village filter"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Right: Help (Live Data Flow Guide) + Live Date & Time */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              setIsHelpOpen(true);
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700/50 ${
              isHelpOpen
                ? 'bg-blue-900/20 text-slate-950'
                : 'hover:bg-blue-900/10 text-slate-900'
            }`}
            title="Help — All Forms & Cell-to-Cell Data Flow Diagram (PDF / Word Export)"
            aria-label="Open Help and Data Flow Architecture"
          >
            <HelpCircle className="w-4 h-4 text-blue-800 shrink-0" />
            <span>Help</span>
          </button>

          <span className="h-6 w-px bg-blue-900/20 shrink-0" aria-hidden="true" />

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'clock' ? null : 'clock'))}
              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-right transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700/50 ${
                openMenu === 'clock'
                  ? 'bg-blue-900/15 text-slate-950'
                  : 'hover:bg-blue-900/10 text-slate-900'
              }`}
              title="Live Date & Time — Click to switch 12h / 24h format"
            >
              <CalendarClock className="w-4 h-4 text-blue-800 shrink-0" />
              <div className="whitespace-nowrap leading-tight">
                <div className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                  {formattedTime}
                </div>
                <div className="text-[11px] text-slate-700 font-mono tabular-nums">
                  {formattedDate}
                </div>
              </div>
            </button>

            {openMenu === 'clock' && (
              <div className="absolute right-0 top-full mt-1.5 w-64 bg-white text-slate-800 rounded-xl border border-slate-200 shadow-xl p-3.5 z-50 space-y-3">
                <div>
                  <div className="text-[11px] font-semibold text-slate-500">
                    Current Date &amp; Time
                  </div>
                  <div className="text-lg font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                    {formattedTime}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {now.toLocaleDateString('en-IN', {
                      weekday: 'long',
                      day: '2-digit',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <span>Reporting Year</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {getFinancialYearLabel(now)}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-600">Clock Format</span>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        if (use24Hour) toggleClockFormat();
                      }}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        !use24Hour
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      12-Hour
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!use24Hour) toggleClockFormat();
                      }}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        use24Hour
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      24-Hour
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <PortalHelpDataFlowModal
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
        domainData={domainData}
        tempForms={tempForms}
        activeTab={activeTab}
        activeTempFormId={activeTempFormId}
        activeCraSelection={activeCraSelection}
      />
    </div>
  );
}
